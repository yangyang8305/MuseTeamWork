#!/usr/bin/env python3
"""tests/test_fleet_file_put_retry.py - 任务 #523：put 前列表读失败重试一次。

覆盖（全部离线：fleet_file.mcp 被替换为 FakeMcp，不碰现网中转；
time.sleep 被打桩，不真等 2 秒）：
  1. 第一次列表读失败、第二次成功时 put 正常写入（新文件）
  2. 第一次失败、第二次成功且同内容时放行（幂等重传不变）
  3. 第一次失败、第二次成功且异内容时仍拒绝（旧冲突逻辑不变）
  4. 两次列表读都失败时仍拒绝且不写文件（fail closed 不变）
  5. 重试间隔 2 秒：失败一次后 sleep(2) 被恰好调用一次
  6. 第一次成功时只查一次列表、不 sleep（既有行为不变）
  7. --force 仍完全跳过列表检查（既有行为不变）
  8. 经 main() CLI 走重试路径同样写入成功

运行：python3 -m unittest discover -s tests -v
（在 fleet_file.py 所在目录下；或 python3 tests/test_fleet_file_put_retry.py）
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
    """假中转：记录调用；按 files 字典回答列表与取文件。

    fail_list_times: workspace_list_files 开头连续抛错的次数
    （0 = 从不失败；1 = 第一次失败、第二次成功；>=2 = 两次都失败）。
    """

    def __init__(self, files=None, fail_list_times=0):
        # files: {shared-path: stored-text}
        self.files = dict(files or {})
        self.list_failures_left = fail_list_times
        self.calls = []

    def __call__(self, tool, arguments):
        self.calls.append((tool, dict(arguments)))
        if tool == "workspace_list_files":
            if self.list_failures_left > 0:
                self.list_failures_left -= 1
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

    def list_calls(self):
        return [c for c in self.calls if c[0] == "workspace_list_files"]


def load_script():
    """把 fleet_file.py 拷到临时目录并导入（模块顶层读密钥文件，
    临时目录里放假密钥；mcp 全程打桩，不联网）。"""
    tmp = tempfile.mkdtemp(prefix="fleet523-")
    shutil.copy(SCRIPT, os.path.join(tmp, "fleet_file.py"))
    Path(tmp, "relay-key.txt").write_text("TESTKEY")
    Path(tmp, "chovy-agent-token.txt").write_text("TESTTOKEN")
    spec = importlib.util.spec_from_file_location(
        "fleet_file_under_test", os.path.join(tmp, "fleet_file.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module._tmpdir = tmp
    return module


class PutRetryTests(unittest.TestCase):
    def setUp(self):
        self.ff = load_script()
        self.tmp = tempfile.TemporaryDirectory()
        self.local = Path(self.tmp.name) / "demo.py"
        self.local.write_bytes(CONTENT_V1)

    def tearDown(self):
        self.tmp.cleanup()
        shutil.rmtree(self.ff._tmpdir, ignore_errors=True)

    def run_put(self, fake, force=False):
        with mock.patch.object(self.ff, "mcp", fake), \
                mock.patch.object(self.ff.time, "sleep") as sleep_mock:
            err = io.StringIO()
            out = io.StringIO()
            with redirect_stderr(err), redirect_stdout(out):
                rc = self.ff.do_put(str(self.local), force=force)
        return rc, out.getvalue(), err.getvalue(), sleep_mock

    def run_main(self, fake, argv):
        with mock.patch.object(self.ff, "mcp", fake), \
                mock.patch.object(self.ff.time, "sleep") as sleep_mock:
            err = io.StringIO()
            out = io.StringIO()
            with redirect_stderr(err), redirect_stdout(out):
                rc = self.ff.main(argv)
        return rc, out.getvalue(), err.getvalue(), sleep_mock

    def test_first_list_failure_then_success_writes(self):
        """1. 第一次列表读失败、第二次成功时 put 正常写入。"""
        fake = FakeMcp({}, fail_list_times=1)
        rc, printed, _, sleep_mock = self.run_put(fake)
        self.assertEqual(rc, 0)
        self.assertEqual(len(fake.put_calls()), 1)
        self.assertEqual(len(fake.list_calls()), 2)
        ref = json.loads(printed)
        self.assertEqual(ref["file"], "demo.py.b64")
        self.assertEqual(ref["size"], len(CONTENT_V1))
        self.assertEqual(ref["sha256"],
                         hashlib.sha256(CONTENT_V1).hexdigest())

    def test_retry_then_same_content_allowed(self):
        """2. 第一次失败、第二次成功且同内容时放行（幂等重传不变）。"""
        fake = FakeMcp({"demo.py.b64": b64_text(CONTENT_V1)},
                       fail_list_times=1)
        rc, _, _, _ = self.run_put(fake)
        self.assertEqual(rc, 0)
        self.assertEqual(len(fake.put_calls()), 1)
        self.assertEqual(len(fake.list_calls()), 2)

    def test_retry_then_conflict_still_refused(self):
        """3. 第一次失败、第二次成功且异内容时仍拒绝（旧冲突逻辑不变）。"""
        existing = b64_text(CONTENT_V2)
        fake = FakeMcp({"demo.py.b64": existing}, fail_list_times=1)
        rc, _, err, _ = self.run_put(fake)
        self.assertNotEqual(rc, 0)
        self.assertEqual(fake.put_calls(), [])
        self.assertEqual(len(fake.list_calls()), 2)
        self.assertIn("CONFLICT", err)
        self.assertIn(text_sha(existing), err)

    def test_both_list_failures_still_refuse(self):
        """4. 两次列表读都失败时仍拒绝且不写文件（fail closed 不变）。"""
        fake = FakeMcp({}, fail_list_times=2)
        rc, _, err, _ = self.run_put(fake)
        self.assertNotEqual(rc, 0)
        self.assertEqual(fake.put_calls(), [])
        self.assertEqual(len(fake.list_calls()), 2)
        self.assertIn("fail closed", err)

    def test_retry_sleeps_two_seconds(self):
        """5. 重试间隔 2 秒：失败一次后 sleep(2) 被恰好调用一次。"""
        fake = FakeMcp({}, fail_list_times=1)
        rc, _, _, sleep_mock = self.run_put(fake)
        self.assertEqual(rc, 0)
        sleep_mock.assert_called_once_with(2)

    def test_no_failure_means_single_list_call_no_sleep(self):
        """6. 第一次成功时只查一次列表、不 sleep（既有行为不变）。"""
        fake = FakeMcp({})
        rc, _, _, sleep_mock = self.run_put(fake)
        self.assertEqual(rc, 0)
        self.assertEqual(len(fake.list_calls()), 1)
        sleep_mock.assert_not_called()

    def test_force_still_skips_list(self):
        """7. --force 仍完全跳过列表检查（既有行为不变）。"""
        fake = FakeMcp({"demo.py.b64": b64_text(CONTENT_V2)},
                       fail_list_times=2)
        rc, _, _, sleep_mock = self.run_put(fake, force=True)
        self.assertEqual(rc, 0)
        self.assertEqual(len(fake.put_calls()), 1)
        self.assertEqual(fake.list_calls(), [])
        sleep_mock.assert_not_called()

    def test_retry_via_main_cli(self):
        """8. 经 main() CLI 走重试路径同样写入成功。"""
        fake = FakeMcp({}, fail_list_times=1)
        rc, printed, _, sleep_mock = self.run_main(fake, ["put", str(self.local)])
        self.assertEqual(rc, 0)
        self.assertEqual(len(fake.put_calls()), 1)
        self.assertEqual(len(fake.list_calls()), 2)
        sleep_mock.assert_called_once_with(2)
        ref = json.loads(printed)
        self.assertEqual(ref["sha256"],
                         hashlib.sha256(CONTENT_V1).hexdigest())


if __name__ == "__main__":
    unittest.main(verbosity=2)
