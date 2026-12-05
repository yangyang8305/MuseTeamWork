#!/usr/bin/env python3
"""tests/test_fleet_file_force_overwrite.py - 任务 #525。

--force 异内容覆盖修复，选方案 (a)：--force 先直传；中转同名异内容
拒绝时返回空响应，mcp() 改抛 RelayResponseError（清晰报错、不抛
traceback），do_put 随即查列表确认异内容 -> 删旧 -> 查列表核对不存在
-> 再传。同内容 --force 与新文件 put 直传成功，行为不变（不查列表、
不删文件）。全部离线：fleet_file.mcp 被替换为模拟中转拒绝语义的
FakeRelay，time.sleep 打桩，不碰现网。

覆盖：
  1. --force 异内容：删旧、核对不存在、再传成功，调用顺序正确
  2. --force 同内容：直传一次，不查列表、不删（行为不变）
  3. --force 新文件：直传一次，不查列表、不删（行为不变）
  4. 非 --force 异内容：仍被客户端守门拒绝，不删不传（旧逻辑不变）
  5. --force 直传被拒但旧内容相同：不删，清晰报错退出非零
  6. --force 直传被拒且列表无此文件：不删，清晰报错退出非零
  7. 删旧后列表里仍存在：不再传，报错退出非零
  8. 删旧抛错：不再传，报错退出非零
  9. 删旧核对后重传仍被拒：报错退出非零，无 traceback
 10. 经 main() CLI 走 --force 异内容覆盖同样成功
 11. mcp() 遇空响应抛 RelayResponseError，信息清晰（非 JSONDecodeError）
 12. mcp() 遇非 JSON 响应抛 RelayResponseError
 13. main() 遇 RelayResponseError 清晰报错返回 1，不抛 traceback

运行：python3 -m unittest discover -s tests -v
（在 fleet_file.py 所在目录下；或直接跑本文件）
"""
import base64
import hashlib
import importlib.util
import io
import json
import os
import shutil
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


def load_script():
    """把 fleet_file.py 拷到临时目录并导入（模块顶层读密钥文件，
    临时目录里放假密钥；mcp 全程打桩，不联网）。"""
    tmp = tempfile.mkdtemp(prefix="fleet525-")
    shutil.copy(SCRIPT, os.path.join(tmp, "fleet_file.py"))
    Path(tmp, "relay-key.txt").write_text("TESTKEY")
    Path(tmp, "chovy-agent-token.txt").write_text("TESTTOKEN")
    spec = importlib.util.spec_from_file_location(
        "fleet_file_under_test_525", os.path.join(tmp, "fleet_file.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module._tmpdir = tmp
    return module


class FakeRelay:
    """模拟中转语义：同名异内容 workspace_put_file 拒绝（空响应，
    即 mcp 层抛 RelayResponseError）；同内容/新文件放行。

    always_refuse_put: put 一律拒绝（测直传被拒但非异内容的分支）
    delete_noop: delete 返回成功但文件还在（测核对不存在分支）
    delete_fails: delete 抛错
    refuse_put_after_delete: 删旧后的重传仍拒绝
    """

    def __init__(self, ff, files=None, always_refuse_put=False,
                 delete_noop=False, delete_fails=False,
                 refuse_put_after_delete=False):
        self.ff = ff
        self.files = dict(files or {})
        self.always_refuse_put = always_refuse_put
        self.delete_noop = delete_noop
        self.delete_fails = delete_fails
        self.refuse_put_after_delete = refuse_put_after_delete
        self.deleted = False
        self.calls = []

    def __call__(self, tool, arguments):
        self.calls.append((tool, dict(arguments)))
        if tool == "workspace_list_files":
            return {"files": [
                {"path": p, "bytes": len(t.encode("utf-8")),
                 "sha256": text_sha(t)}
                for p, t in self.files.items()]}
        if tool == "workspace_put_file":
            p, text = arguments["path"], arguments["text"]
            if self.always_refuse_put or (
                    self.deleted and self.refuse_put_after_delete) or (
                    p in self.files and self.files[p] != text):
                raise self.ff.RelayResponseError(
                    "empty response from relay for workspace_put_file")
            self.files[p] = text
            return {"ok": True}
        if tool == "workspace_delete_file":
            if self.delete_fails:
                raise self.ff.RelayResponseError(
                    "relay error for workspace_delete_file: boom")
            self.deleted = True
            if not self.delete_noop:
                self.files.pop(arguments["path"], None)
            return {"ok": True}
        raise AssertionError(f"unexpected tool {tool}")

    def tools(self):
        return [c[0] for c in self.calls]


class ForceOverwriteTests(unittest.TestCase):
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
                mock.patch.object(self.ff.time, "sleep"):
            err, out = io.StringIO(), io.StringIO()
            with redirect_stderr(err), redirect_stdout(out):
                rc = self.ff.do_put(str(self.local), force=force)
        return rc, out.getvalue(), err.getvalue()

    def test_force_different_content_deletes_then_reuploads(self):
        """1. --force 异内容：删旧、核对不存在、再传成功。"""
        fake = FakeRelay(self.ff, {"demo.py.b64": b64_text(CONTENT_V2)})
        rc, printed, err = self.run_put(fake, force=True)
        self.assertEqual(rc, 0, err)
        self.assertEqual(fake.files["demo.py.b64"], b64_text(CONTENT_V1))
        self.assertEqual(fake.tools(), [
            "workspace_put_file",      # 直传被中转拒绝
            "workspace_list_files",    # 确认异内容
            "workspace_delete_file",   # 删旧
            "workspace_list_files",    # 核对不存在
            "workspace_put_file",      # 再传
        ])
        ref = json.loads(printed)
        self.assertEqual(ref["sha256"],
                         hashlib.sha256(CONTENT_V1).hexdigest())

    def test_force_same_content_unchanged(self):
        """2. --force 同内容：直传一次，不查列表、不删。"""
        fake = FakeRelay(self.ff, {"demo.py.b64": b64_text(CONTENT_V1)})
        rc, _, err = self.run_put(fake, force=True)
        self.assertEqual(rc, 0, err)
        self.assertEqual(fake.tools(), ["workspace_put_file"])

    def test_force_new_file_unchanged(self):
        """3. --force 新文件：直传一次，不查列表、不删。"""
        fake = FakeRelay(self.ff, {})
        rc, _, err = self.run_put(fake, force=True)
        self.assertEqual(rc, 0, err)
        self.assertEqual(fake.tools(), ["workspace_put_file"])
        self.assertEqual(fake.files["demo.py.b64"], b64_text(CONTENT_V1))

    def test_non_force_conflict_still_refused(self):
        """4. 非 --force 异内容仍被守门拒绝，不删不传。"""
        fake = FakeRelay(self.ff, {"demo.py.b64": b64_text(CONTENT_V2)})
        rc, _, err = self.run_put(fake, force=False)
        self.assertNotEqual(rc, 0)
        self.assertIn("CONFLICT", err)
        self.assertEqual(fake.tools(), ["workspace_list_files"])
        self.assertEqual(fake.files["demo.py.b64"], b64_text(CONTENT_V2))

    def test_force_refused_but_same_content_does_not_delete(self):
        """5. 直传被拒但旧内容相同：不删，清晰报错退出非零。"""
        fake = FakeRelay(self.ff, {"demo.py.b64": b64_text(CONTENT_V1)},
                         always_refuse_put=True)
        rc, _, err = self.run_put(fake, force=True)
        self.assertNotEqual(rc, 0)
        self.assertNotIn("workspace_delete_file", fake.tools())
        self.assertIn("identical", err)
        self.assertNotIn("Traceback", err)
        self.assertEqual(fake.files["demo.py.b64"], b64_text(CONTENT_V1))

    def test_force_refused_and_missing_does_not_delete(self):
        """6. 直传被拒且列表无此文件：不删，清晰报错退出非零。"""
        fake = FakeRelay(self.ff, {}, always_refuse_put=True)
        rc, _, err = self.run_put(fake, force=True)
        self.assertNotEqual(rc, 0)
        self.assertNotIn("workspace_delete_file", fake.tools())
        self.assertIn("not in the workspace list", err)
        self.assertNotIn("Traceback", err)

    def test_still_present_after_delete_does_not_reupload(self):
        """7. 删旧后仍存在：不再传，报错退出非零。"""
        fake = FakeRelay(self.ff, {"demo.py.b64": b64_text(CONTENT_V2)},
                         delete_noop=True)
        rc, _, err = self.run_put(fake, force=True)
        self.assertNotEqual(rc, 0)
        self.assertIn("still present after delete", err)
        self.assertEqual(fake.tools().count("workspace_put_file"), 1)
        self.assertEqual(fake.files["demo.py.b64"], b64_text(CONTENT_V2))

    def test_delete_failure_does_not_reupload(self):
        """8. 删旧抛错：不再传，报错退出非零。"""
        fake = FakeRelay(self.ff, {"demo.py.b64": b64_text(CONTENT_V2)},
                         delete_fails=True)
        rc, _, err = self.run_put(fake, force=True)
        self.assertNotEqual(rc, 0)
        self.assertIn("deleting the old file failed", err)
        self.assertEqual(fake.tools().count("workspace_put_file"), 1)
        self.assertNotIn("Traceback", err)

    def test_reupload_refused_after_delete_errors_clearly(self):
        """9. 删旧核对后重传仍被拒：报错退出非零，无 traceback。"""
        fake = FakeRelay(self.ff, {"demo.py.b64": b64_text(CONTENT_V2)},
                         refuse_put_after_delete=True)
        rc, _, err = self.run_put(fake, force=True)
        self.assertNotEqual(rc, 0)
        self.assertIn("re-upload failed", err)
        self.assertNotIn("Traceback", err)
        self.assertNotIn("demo.py.b64", fake.files)

    def test_force_overwrite_via_main_cli(self):
        """10. 经 main() CLI 走 --force 异内容覆盖同样成功。"""
        fake = FakeRelay(self.ff, {"demo.py.b64": b64_text(CONTENT_V2)})
        with mock.patch.object(self.ff, "mcp", fake), \
                mock.patch.object(self.ff.time, "sleep"):
            err, out = io.StringIO(), io.StringIO()
            with redirect_stderr(err), redirect_stdout(out):
                rc = self.ff.main(["put", "--force", str(self.local)])
        self.assertEqual(rc, 0, err.getvalue())
        self.assertEqual(fake.files["demo.py.b64"], b64_text(CONTENT_V1))

    def _mcp_with_raw_response(self, raw):
        resp = mock.MagicMock()
        resp.read.return_value = raw
        opener = mock.MagicMock()
        opener.open.return_value.__enter__.return_value = resp
        with mock.patch.object(self.ff, "OPENER", opener):
            return self.ff.mcp("workspace_put_file", {"path": "x.b64"})

    def test_mcp_empty_response_raises_clear_error(self):
        """11. mcp() 遇空响应抛 RelayResponseError，非 JSONDecodeError。"""
        with self.assertRaises(self.ff.RelayResponseError) as cm:
            self._mcp_with_raw_response(b"")
        self.assertIn("empty response", str(cm.exception))
        self.assertNotIsInstance(cm.exception, ValueError)

    def test_mcp_non_json_response_raises_clear_error(self):
        """12. mcp() 遇非 JSON 响应抛 RelayResponseError。"""
        with self.assertRaises(self.ff.RelayResponseError) as cm:
            self._mcp_with_raw_response(b"<html>bad gateway</html>")
        self.assertIn("malformed response", str(cm.exception))

    def test_main_relay_error_returns_1_without_traceback(self):
        """13. main() 遇 RelayResponseError 清晰报错返回 1。"""
        def boom(tool, arguments):
            raise self.ff.RelayResponseError(
                "empty response from relay for workspace_list_files")
        with mock.patch.object(self.ff, "mcp", boom), \
                mock.patch.object(self.ff.time, "sleep"):
            err, out = io.StringIO(), io.StringIO()
            with redirect_stderr(err), redirect_stdout(out):
                rc = self.ff.main(["get", "demo.py.b64", "out.py"])
        self.assertEqual(rc, 1)
        self.assertIn("ERROR:", err.getvalue())
        self.assertNotIn("Traceback", err.getvalue())


if __name__ == "__main__":
    unittest.main(verbosity=2)
