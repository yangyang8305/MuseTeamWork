#!/usr/bin/env python3
"""tests/test_fleet_file_put_conflict.py - 任务 #470：put 同名上传冲突防护。

覆盖（全部离线：fleet_file.mcp 被替换为 FakeMcp，不碰现网中转）：
  1. 新文件放行：列表中无同名时写，退出 0，打印的参考块含原文件字节 sha256
  2. 同内容放行：同名已存在且所存文本 sha256 与待传一致（幂等重传），写，退出 0
  3. 异内容拒绝：同名已存在且 sha 不同，退出非零、不调用 put、stderr 含已有文件 sha
  4. --force 越过：异内容加 force 时写，退出 0
  5. 列表失败不写：workspace_list_files 抛错时 fail closed，不写，退出非零
  6. 列表项无 sha256 时 fail closed：同名已存在但无 sha 字段，不写，退出非零
  7. main() 冲突时返回非零退出码，stderr 含已有文件 sha
  8. main() 的 --force 两种写法（put --force <file> 与 put <file> --force）均越过
  9. put 先查列表再写：调用顺序为 workspace_list_files 在 workspace_put_file 之前
 10. get 不受影响：.b64 名存原始文本时 raw-text fallback 仍写盘（#453 行为不变）

运行：python3 -m unittest discover -s tests -v
（在 fleet_file.py 所在目录下；或 python3 tests/test_fleet_file_put_conflict.py）
"""
import base64
import hashlib
import importlib.util
import io
import json
import os
import shutil
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve()
ROOT = HERE.parent.parent
SCRIPT = ROOT / "fleet_file.py"

CONTENT_V1 = b"#!/usr/bin/env python3\nprint('version one')\n"
CONTENT_V2 = b"#!/usr/bin/env python3\nprint('version two, different')\n"


def b64_text(data):
    return base64.b64encode(data).decode()


def text_sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


class FakeMcp:
    """假中转：记录调用；按 files 字典回答列表与取文件。"""

    def __init__(self, files=None, fail_list=False):
        # files: {shared-path: stored-text}
        self.files = dict(files or {})
        self.fail_list = fail_list
        self.calls = []

    def __call__(self, tool, arguments):
        self.calls.append((tool, dict(arguments)))
        if tool == "workspace_list_files":
            if self.fail_list:
                raise ConnectionError("simulated list failure")
            return {"files": [
                {"path": p, "bytes": len(t.encode("utf-8")),
                 "sha256": text_sha(t),
                 "updatedBy": "worker-02",
                 "updatedAt": "2026-12-04T01:00:00.000Z"}
                for p, t in self.files.items()]}
        if tool == "workspace_put_file":
            self.files[arguments["path"]] = arguments["text"]
            return {"ok": True}
        if tool == "workspace_get_file":
            p = arguments["path"]
            if p not in self.files:
                raise ValueError(f"file not found: {p}")
            return {"path": p, "text": self.files[p]}
        raise AssertionError(f"unexpected tool {tool}")

    def put_calls(self):
        return [c for c in self.calls if c[0] == "workspace_put_file"]


def load_script():
    """把 fleet_file.py 拷到临时目录并导入（模块顶层读密钥文件，
    临时目录里放假密钥；mcp 全程打桩，不联网）。"""
    tmp = tempfile.mkdtemp(prefix="fleet470-")
    shutil.copy(SCRIPT, os.path.join(tmp, "fleet_file.py"))
    Path(tmp, "relay-key.txt").write_text("TESTKEY")
    Path(tmp, "chovy-agent-token.txt").write_text("TESTTOKEN")
    spec = importlib.util.spec_from_file_location(
        "fleet_file_under_test", os.path.join(tmp, "fleet_file.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module._tmpdir = tmp
    return module


class PutConflictTests(unittest.TestCase):
    def setUp(self):
        self.ff = load_script()
        self.tmp = tempfile.TemporaryDirectory()
        self.local = Path(self.tmp.name) / "demo.py"
        self.local.write_bytes(CONTENT_V1)

    def tearDown(self):
        self.tmp.cleanup()
        shutil.rmtree(self.ff._tmpdir, ignore_errors=True)

    def run_put(self, fake, force=False):
        with mock.patch.object(self.ff, "mcp", fake):
            err = io.StringIO()
            out = io.StringIO()
            with redirect_stderr(err), redirect_stdout(out):
                rc = self.ff.do_put(str(self.local), force=force)
        return rc, out.getvalue(), err.getvalue()

    def run_main(self, fake, argv):
        with mock.patch.object(self.ff, "mcp", fake):
            err = io.StringIO()
            out = io.StringIO()
            with redirect_stderr(err), redirect_stdout(out):
                rc = self.ff.main(argv)
        return rc, out.getvalue(), err.getvalue()

    def test_new_file_allowed(self):
        """1. 新文件放行：列表无同名时写，退出 0，参考块含原文件字节 sha256。"""
        fake = FakeMcp({})
        rc, printed, _ = self.run_put(fake)
        self.assertEqual(rc, 0)
        self.assertEqual(len(fake.put_calls()), 1)
        ref = json.loads(printed)
        self.assertEqual(ref["file"], "demo.py.b64")
        self.assertEqual(ref["size"], len(CONTENT_V1))
        self.assertEqual(ref["sha256"],
                         hashlib.sha256(CONTENT_V1).hexdigest())

    def test_same_content_allowed(self):
        """2. 同内容放行：同名已存在且所存文本 sha 与待传一致，写，退出 0。"""
        fake = FakeMcp({"demo.py.b64": b64_text(CONTENT_V1)})
        rc, _, _ = self.run_put(fake)
        self.assertEqual(rc, 0)
        self.assertEqual(len(fake.put_calls()), 1)

    def test_different_content_refused(self):
        """3. 异内容拒绝：同名已存在且 sha 不同，退出非零、不写、stderr 含已有 sha。"""
        existing = b64_text(CONTENT_V2)
        fake = FakeMcp({"demo.py.b64": existing})
        rc, _, err = self.run_put(fake)
        self.assertNotEqual(rc, 0)
        self.assertEqual(fake.put_calls(), [])
        self.assertIn("CONFLICT", err)
        self.assertIn(text_sha(existing), err)  # 打印已有文件 sha
        self.assertIn("demo.py.b64", err)

    def test_force_overrides(self):
        """4. --force 越过：异内容加 force 时写，退出 0。"""
        fake = FakeMcp({"demo.py.b64": b64_text(CONTENT_V2)})
        rc, _, _ = self.run_put(fake, force=True)
        self.assertEqual(rc, 0)
        self.assertEqual(len(fake.put_calls()), 1)

    def test_list_failure_fails_closed(self):
        """5. 列表失败不写：workspace_list_files 抛错时 fail closed，不写。"""
        fake = FakeMcp({}, fail_list=True)
        rc, _, err = self.run_put(fake)
        self.assertNotEqual(rc, 0)
        self.assertEqual(fake.put_calls(), [])
        self.assertIn("fail closed", err)

    def test_missing_sha_in_entry_fails_closed(self):
        """6. 列表项无 sha256 时 fail closed：同名已存在但无 sha 字段，不写。"""
        fake = FakeMcp({})

        def list_no_sha(tool, arguments):
            if tool == "workspace_list_files":
                return {"files": [{"path": "demo.py.b64", "bytes": 10,
                                   "updatedBy": "worker-01",
                                   "updatedAt": "2026-12-04T01:00:00.000Z"}]}
            return fake(tool, arguments)

        with mock.patch.object(self.ff, "mcp", list_no_sha):
            err = io.StringIO()
            with redirect_stderr(err):
                rc = self.ff.do_put(str(self.local))
        self.assertNotEqual(rc, 0)
        self.assertEqual(fake.put_calls(), [])
        self.assertIn("no sha256", err.getvalue())

    def test_main_conflict_exit_code(self):
        """7. main() 冲突时返回非零退出码，stderr 含已有文件 sha。"""
        existing = b64_text(CONTENT_V2)
        fake = FakeMcp({"demo.py.b64": existing})
        rc, _, err = self.run_main(fake, ["put", str(self.local)])
        self.assertNotEqual(rc, 0)
        self.assertEqual(fake.put_calls(), [])
        self.assertIn(text_sha(existing), err)

    def test_main_force_flag_forms(self):
        """8. main() 的 --force 两种写法均越过冲突。"""
        for argv in (["put", "--force", str(self.local)],
                     ["put", str(self.local), "--force"]):
            fake = FakeMcp({"demo.py.b64": b64_text(CONTENT_V2)})
            rc, _, _ = self.run_main(fake, argv)
            self.assertEqual(rc, 0, argv)
            self.assertEqual(len(fake.put_calls()), 1, argv)

    def test_list_checked_before_write(self):
        """9. put 先查列表再写：列表调用在 put 调用之前。"""
        fake = FakeMcp({})
        self.run_put(fake)
        tools = [c[0] for c in fake.calls]
        self.assertEqual(tools, ["workspace_list_files",
                                 "workspace_put_file"])

    def test_get_raw_text_fallback_unchanged(self):
        """10. get 不受影响：.b64 名存原始文本时 raw-text fallback 仍写盘。"""
        raw = "print('raw text, not base64: \\u4e2d\\u6587')\n"
        raw_sha = text_sha(raw)
        fake = FakeMcp({"notes.py.b64": raw})
        out = Path(self.tmp.name) / "notes.py"
        with mock.patch.object(self.ff, "mcp", fake):
            err = io.StringIO()
            with redirect_stderr(err):
                rc = self.ff.do_get("notes.py.b64", raw_sha, str(out))
        self.assertEqual(rc, 0)
        self.assertEqual(out.read_text(encoding="utf-8"), raw)
        self.assertIn("WARNING", err.getvalue())


if __name__ == "__main__":
    unittest.main(verbosity=2)
