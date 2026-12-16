# #1871 merged candidate test_fragments_batch1871.py: 40 alphabetical next fragments batch1871, original filenames as section names, assertions verbatim.
# Closure isolation per section (function), import union, TestCase subclasses registered with section prefix.
# Historical-fixture sections conditionally skipped when fixture missing, original retained. Candidate only.
# #1887: 9-red fix candidate (dispatch_log/transcript token accessor, dupcheck usage-guard live injection,
# topic_generic3 scan core-word) against repo fleet_send.py; see task-1887/report.md. Candidate only.
from contextlib import redirect_stderr, redirect_stdout
from contextlib import redirect_stdout
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock
from urllib.parse import unquote, urlparse
import base64
import contextlib
import hashlib
import http.server
import importlib.util
import io
import json
import os
import shutil
import socket
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
import types
import unittest
import urllib.error
import urllib.request
import warnings
import unittest

def _run_section(fn):
    _env = dict(os.environ); _cwd = os.getcwd()
    try: return fn()
    finally:
        os.environ.clear(); os.environ.update(_env); os.chdir(_cwd)
def _register(section, namespace):
    for _name, _obj in list(namespace.items()):
        if isinstance(_obj, type) and issubclass(_obj, unittest.TestCase) and _obj is not unittest.TestCase:
            globals()[section + '_' + _name] = _obj
def _skip_section(section):
    class _Skipped(unittest.TestCase):
        def test_retired_historical_fixture_missing(self):
            self.skipTest('[#1871 retired: historical fixture missing] ' + section)
    globals()[section + '_RetiredSkip'] = _Skipped
_HERE1871 = os.path.dirname(os.path.abspath(__file__))

# ===== section: test_fleet_file_double_b64.py =====
def _section_test_fleet_file_double_b64():
    """tests/test_fleet_file_double_b64.py - 双层编码容错（任务 #420）。

    #420 的交付文件 console-v42-fix420.html.b64 是 base64 套 base64：
    成员把 .b64 文本又编了一层再上传，fleet_file.py get 按回报的内层
    sha256 核对时首层失配而报错。修法：显式 sha 失配时，若解码后仍是
    严格 base64 文本、重编码能还原、且内层 sha 与给定值一致，则再解
    一层写盘并告警；否则仍按失配报错。查表模式不走这里（列表 sha 是
    所存文本的哈希，无法判定内层）。

    覆盖（全部离线：fleet_file.mcp 被替换为 FakeMcp，不碰现网中转）：
      1. 双层编码文件 + 内层 sha：成功写盘，内容为内层字节，JSON 含
         double_encoded true 与内层 sha
      2. 单层 .b64 仍按原路通过，JSON 里没有 double_encoded
      3. 内层 sha 也不符时报错且不写输出文件
      4. 解码后不是合法 base64 文本时报错且不写输出文件
      5. 内层 base64 非规范编码（重编码还原失败）时报错且不写文件
      6. 查表模式（不传 sha）对双层文件仍按原行为写盘一次解码结果
         （不做内层判定，见模块说明）
      7. 空 .b64 文件不触发容错、不写盘

    运行：python3 -m unittest discover -s tests -v
    （在 fleet_file.py 所在目录下；或 python3 tests/test_fleet_file_double_b64.py）
    """

    HERE = Path(__file__).resolve()
    ROOT = HERE.parent.parent
    SPEC = importlib.util.spec_from_file_location(
        "fleet_file_under_test_db64", ROOT / "fleet_file.py")
    fleet_file = importlib.util.module_from_spec(SPEC)
    SPEC.loader.exec_module(fleet_file)

    INNER = b"<!DOCTYPE html>\n<html>test \xe4\xb8\xad\xe6\x96\x87</html>\n"
    INNER_SHA = hashlib.sha256(INNER).hexdigest()
    INNER_B64 = base64.b64encode(INNER).decode()
    # 双层：把 .b64 文本再编一层
    DOUBLE_B64 = base64.b64encode(INNER_B64.encode()).decode()
    DOUBLE_OUTER_SHA = hashlib.sha256(
        base64.b64decode(DOUBLE_B64)).hexdigest()

    PLAIN = b"hello plain text, not base64 at all!!!"
    PLAIN_B64 = base64.b64encode(PLAIN).decode()

    # 非规范编码："AB==" 解码后重编码为 "AA=="，还原失败
    NONCANON_B64 = base64.b64encode(b"AB==").decode()


    class FakeMcp:
        """只实现 get/list 的假中转（与 test_fleet_file_raw.py 同款口径）。"""

        def __init__(self, files):
            self.files = dict(files)

        def __call__(self, name, args, timeout=120):
            if name == "workspace_list_files":
                return {"files": [
                    {"path": p, "bytes": len(t.encode("utf-8")),
                     "sha256": hashlib.sha256(t.encode("utf-8")).hexdigest(),
                     "updatedBy": "worker-02",
                     "updatedAt": "2026-12-02T19:09:23.713Z"}
                    for p, t in self.files.items()]}
            if name == "workspace_get_file":
                p = args["path"]
                if p not in self.files:
                    raise AssertionError(f"file not found: {p}")
                return {"path": p, "text": self.files[p],
                        "updatedBy": "worker-02",
                        "updatedAt": "2026-12-02T19:09:23.713Z"}
            raise AssertionError(f"unexpected tool {name}")


    class DoubleB64Tests(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.out = Path(self.tmp.name) / "out.html"
            self.bus = FakeMcp({
                "double.html.b64": DOUBLE_B64,
                "single.html.b64": INNER_B64,
                "plain.html.b64": PLAIN_B64,
                "noncanon.html.b64": NONCANON_B64,
                "empty.html.b64": "",
            })
            self.patch = mock.patch.object(fleet_file, "mcp", self.bus)
            self.patch.start()

        def tearDown(self):
            self.patch.stop()
            self.tmp.cleanup()

        def run_get(self, shared, sha):
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = fleet_file.do_get(shared, sha, str(self.out))
            return rc, buf.getvalue()

        def test_double_encoded_rescued(self):
            "1. 双层编码 + 内层 sha：成功写盘内层字节，JSON 标 double_encoded。"
            rc, printed = self.run_get("double.html.b64", INNER_SHA)
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_bytes(), INNER)
            ref = json.loads(printed)
            self.assertEqual(ref["sha256"], INNER_SHA)
            self.assertTrue(ref["double_encoded"])

        def test_single_layer_unchanged(self):
            "2. 单层 .b64 仍按原路通过，JSON 里没有 double_encoded。"
            rc, printed = self.run_get("single.html.b64", INNER_SHA)
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_bytes(), INNER)
            ref = json.loads(printed)
            self.assertNotIn("double_encoded", ref)

        def test_inner_sha_mismatch_errors_no_file(self):
            "3. 内层 sha 也不符时报错且不写输出文件。"
            rc, _ = self.run_get("double.html.b64", "0" * 64)
            self.assertEqual(rc, 1)
            self.assertFalse(self.out.exists())

        def test_decoded_not_base64_errors_no_file(self):
            "4. 解码后不是合法 base64 文本时报错且不写输出文件。"
            rc, _ = self.run_get("plain.html.b64", "0" * 64)
            self.assertEqual(rc, 1)
            self.assertFalse(self.out.exists())

        def test_noncanonical_inner_errors_no_file(self):
            "5. 内层 base64 非规范编码（重编码还原失败）时报错且不写文件。"
            rc, _ = self.run_get("noncanon.html.b64", "0" * 64)
            self.assertEqual(rc, 1)
            self.assertFalse(self.out.exists())

        def test_lookup_mode_unchanged(self):
            "6. 查表模式对双层文件仍按原行为写盘一次解码结果（不做内层判定）。"
            rc, _ = self.run_get("double.html.b64", None)
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_bytes(), INNER_B64.encode())

        def test_empty_b64_no_rescue(self):
            "7. 空 .b64 文件不触发容错、不写盘。"
            rc, _ = self.run_get("empty.html.b64", "0" * 64)
            self.assertEqual(rc, 1)
            self.assertFalse(self.out.exists())
    return locals()
_register('test_fleet_file_double_b64', _run_section(_section_test_fleet_file_double_b64))

# ===== section: test_fleet_file_force_overwrite.py =====
def _section_test_fleet_file_force_overwrite():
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
    return locals()
_register('test_fleet_file_force_overwrite', _run_section(_section_test_fleet_file_force_overwrite))

# ===== section: test_fleet_file_get_3arg.py =====
def _section_test_fleet_file_get_3arg():
    """tests/test_fleet_file_get_3arg.py - 任务 #518：get 三参数形式歧义修复。

    背景：总管实测 python3 fleet_file.py get tests/test_fleet_file_sha_prefix.py
    <64 位 sha>（三参数）时，脚本把 sha 当成输出文件名，写出一个以 sha 命名的
    文件——用法 get <shared> [sha256] <out> 含糊，三参数时 argv[2] 被当作 out。
    修法：get 三参数时若 argv[2] 是 64 位十六进制（大小写不敏感），按显式 sha
    处理，out 默认为共享名去 .b64 后缀的解码文件名（.b64 文件解码后写盘，
    非 .b64 原样写盘）；argv[2] 不是 64 位十六进制时保持现有查表模式
    （out=argv[2]）。四参数形式行为不变；用法文案同步改清。

    覆盖（全部离线：fleet_file.mcp 被替换为 FakeBus，不碰现网中转）：
      1. 三参数 64 位 sha 取回 .b64 成功且写到默认名
      2. 三参数 64 位 sha 取回原始文本成功，默认名即共享名
      3. 三参数非 sha 仍走查表（out=argv[2]，且查了列表）
      4. 四参数显式 sha 不变（out=argv[3]，不查列表）
      5. 默认名不含 .b64 后缀
      6. 用法文案含三参数说明
      7. 三参数大写 64 位 sha 同样按显式处理
      8. 三参数嵌套路径默认名（总管实测原样：tests/*.py.b64）

    运行（在 fleet_file.py 所在目录下）：
      python3 -m unittest discover -s tests -v
    或 python3 tests/test_fleet_file_get_3arg.py

    注意：基线 fleet_file.py 在导入时读同目录的 relay-key.txt /
    chovy-agent-token.txt；本测试若在该目录找不到这两个文件，会把
    fleet_file.py 拷进临时目录并写入仅供测试的占位密钥再导入，不动真凭证。
    """

    HERE = Path(__file__).resolve()
    ROOT = HERE.parent.parent


    def _load_fleet_file():
        """导入待测 fleet_file.py；缺凭证文件时用临时目录 + 占位密钥导入。"""
        src = ROOT / "fleet_file.py"
        key = ROOT / "relay-key.txt"
        tok = ROOT / "chovy-agent-token.txt"
        if key.exists() and tok.exists():
            load_dir = ROOT
        else:
            tmp = Path(tempfile.mkdtemp(prefix="fleet_file_518_"))
            shutil.copy(src, tmp / "fleet_file.py")
            (tmp / "relay-key.txt").write_text("dummy-key-for-test",
                                                encoding="utf-8")
            (tmp / "chovy-agent-token.txt").write_text("dummy-token-for-test",
                                                       encoding="utf-8")
            load_dir = tmp
        spec = importlib.util.spec_from_file_location(
            "fleet_file_under_test", load_dir / "fleet_file.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    fleet_file = _load_fleet_file()

    DECODED = b"#!/usr/bin/env python3\nprint('hello \xe4\xb8\xad\xe6\x96\x87')\n"
    B64_TEXT = base64.b64encode(DECODED).decode()
    B64_LIST_SHA = hashlib.sha256(B64_TEXT.encode("utf-8")).hexdigest()
    DECODED_SHA = hashlib.sha256(DECODED).hexdigest()

    RAW_MD = "# 评审报告\n\n中文内容：原始文本原样取回。\n"
    RAW_MD_SHA = hashlib.sha256(RAW_MD.encode("utf-8")).hexdigest()


    class FakeBus:
        """按 path 分发 workspace_get_file / workspace_list_files 的假中转。"""

        def __init__(self, files):
            self.files = dict(files)
            self.calls = []

        def __call__(self, name, args, timeout=120):
            self.calls.append((name, dict(args)))
            if name == "workspace_list_files":
                return {"files": [
                    {"path": p,
                     "bytes": len(t.encode("utf-8")),
                     "sha256": hashlib.sha256(t.encode("utf-8")).hexdigest(),
                     "updatedBy": "worker-01",
                     "updatedAt": "2026-12-05T01:00:00.000Z"}
                    for p, t in self.files.items()]}
            if name == "workspace_get_file":
                p = args["path"]
                if p not in self.files:
                    raise AssertionError(f"file not found: {p}")
                return {"path": p, "text": self.files[p],
                        "updatedBy": "worker-01",
                        "updatedAt": "2026-12-05T01:00:00.000Z"}
            raise AssertionError(f"unexpected tool {name}")


    class Get3ArgTests(unittest.TestCase):
        def setUp(self):
            self.workdir = tempfile.TemporaryDirectory()
            self.old_cwd = os.getcwd()
            os.chdir(self.workdir.name)

        def tearDown(self):
            os.chdir(self.old_cwd)
            self.workdir.cleanup()

        def run_main(self, fake, argv):
            with mock.patch.object(fleet_file, "mcp", fake):
                out_buf, err_buf = io.StringIO(), io.StringIO()
                with redirect_stdout(out_buf), redirect_stderr(err_buf):
                    rc = fleet_file.main(argv)
            return rc, out_buf.getvalue(), err_buf.getvalue()

        def test_3arg_full_sha_b64_default_name(self):
            """1. 三参数 64 位 sha 取回 .b64 成功且写到默认名。"""
            fake = FakeBus({"x.py.b64": B64_TEXT})
            rc, printed, _ = self.run_main(
                fake, ["get", "x.py.b64", DECODED_SHA])
            self.assertEqual(rc, 0)
            self.assertEqual(Path("x.py").read_bytes(), DECODED)
            self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA)
            # 没有写出以 sha 命名的文件（总管实测的 bug）。
            self.assertFalse(Path(DECODED_SHA).exists())

        def test_3arg_full_sha_raw_default_name(self):
            """2. 三参数 64 位 sha 取回原始文本成功，默认名即共享名。"""
            fake = FakeBus({"notes.md": RAW_MD})
            rc, printed, _ = self.run_main(
                fake, ["get", "notes.md", RAW_MD_SHA])
            self.assertEqual(rc, 0)
            self.assertEqual(Path("notes.md").read_text(encoding="utf-8"),
                             RAW_MD)
            self.assertTrue(json.loads(printed)["raw"])
            self.assertEqual(json.loads(printed)["sha256"], RAW_MD_SHA)

        def test_3arg_non_sha_still_lookup(self):
            """3. 三参数非 sha 仍走查表（out=argv[2]，且查了列表）。"""
            fake = FakeBus({"x.py.b64": B64_TEXT})
            rc, _, _ = self.run_main(fake, ["get", "x.py.b64", "out.bin"])
            self.assertEqual(rc, 0)
            self.assertEqual(Path("out.bin").read_bytes(), DECODED)
            self.assertIn("workspace_list_files",
                          [c[0] for c in fake.calls])

        def test_4arg_explicit_sha_unchanged(self):
            """4. 四参数显式 sha 不变（out=argv[3]，不查列表）。"""
            fake = FakeBus({"x.py.b64": B64_TEXT})
            rc, printed, _ = self.run_main(
                fake, ["get", "x.py.b64", DECODED_SHA, "custom.out"])
            self.assertEqual(rc, 0)
            self.assertEqual(Path("custom.out").read_bytes(), DECODED)
            self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA)
            self.assertEqual([c[0] for c in fake.calls],
                             ["workspace_get_file"])

        def test_default_name_has_no_b64_suffix(self):
            """5. 默认名不含 .b64 后缀。"""
            fake = FakeBus({"x.py.b64": B64_TEXT})
            rc, _, _ = self.run_main(fake, ["get", "x.py.b64", DECODED_SHA])
            self.assertEqual(rc, 0)
            self.assertTrue(Path("x.py").exists())
            self.assertFalse(Path("x.py.b64").exists())

        def test_usage_mentions_3arg_form(self):
            """6. 用法文案含三参数说明。"""
            out_buf, err_buf = io.StringIO(), io.StringIO()
            with redirect_stdout(out_buf), redirect_stderr(err_buf):
                rc = fleet_file.main([])
            self.assertEqual(rc, 2)
            usage = err_buf.getvalue()
            self.assertIn("三参数", usage)
            self.assertIn("64 位", usage)
            self.assertIn("get <shared> <sha256>", usage)

        def test_3arg_uppercase_sha_ok(self):
            """7. 三参数大写 64 位 sha 同样按显式处理。"""
            fake = FakeBus({"x.py.b64": B64_TEXT})
            rc, _, _ = self.run_main(
                fake, ["get", "x.py.b64", DECODED_SHA.upper()])
            self.assertEqual(rc, 0)
            self.assertEqual(Path("x.py").read_bytes(), DECODED)
            self.assertFalse(Path(DECODED_SHA.upper()).exists())

        def test_3arg_nested_default_name(self):
            """8. 三参数嵌套路径默认名（总管实测原样：tests/*.py.b64）。"""
            (Path(self.workdir.name) / "tests").mkdir()
            fake = FakeBus({"tests/test_fleet_file_sha_prefix.py.b64": B64_TEXT})
            rc, _, _ = self.run_main(
                fake,
                ["get", "tests/test_fleet_file_sha_prefix.py.b64",
                 DECODED_SHA])
            self.assertEqual(rc, 0)
            self.assertEqual(
                Path("tests/test_fleet_file_sha_prefix.py").read_bytes(),
                DECODED)
            self.assertFalse(Path(DECODED_SHA).exists())
    return locals()
_register('test_fleet_file_get_3arg', _run_section(_section_test_fleet_file_get_3arg))

# ===== section: test_fleet_file_get_b64_out.py =====
def _section_test_fleet_file_get_b64_out():
    """tests/test_fleet_file_get_b64_out.py - 任务 #671：get 取 .b64 文件时落盘名去 .b64 后缀。

    改动：get 写盘前，若本次实际写的是解码后字节（非 raw-text fallback），
    且 out 以 .b64 结尾，把 out 去掉 .b64 后缀再写；输出 JSON 的 written
    字段写实际落盘名，另附一行 stderr 提示原名与改后名；显式
    --keep-b64-name 可越过（保留原名）；raw-text fallback 与非 .b64 共享名
    行为不变；三参数显式 sha 的默认输出名本来就已去后缀，不变。

    覆盖（全部离线：fleet_file.mcp 被替换为 FakeBus，不碰现网中转）：
      1. 两参数 get 且 out 带 .b64 时落盘去后缀：解码字节写到去后缀名，
         原 .b64 名不存在
      2. written 字段为改后名：stdout JSON 的 written、size、sha256 均为
         实际落盘值
      3. stderr 有提示：提示行同时提到原名与改后名，并提到 --keep-b64-name
      4. --keep-b64-name 保留原名：标志放 get 参数前、后两种位置都保留原名，
         且不打印改名提示
      5. 三参数默认名行为不变：get <shared> <sha> 默认落盘名仍是共享名去
         .b64 后缀，不多出文件
      6. raw-text fallback 不改名：.b64 名存原始文本时原样写到 .b64 名，
         去后缀名不存在，JSON 带 raw_text_fallback
      7. 显式 sha 四参数 get 同样去后缀：get <shared> <sha> <out.b64>
         落盘去后缀、written 为改后名
      8. 非 .b64 的 out 不变：out 不带 .b64 时原样写盘，不打印改名提示

    运行（在 task-671/ 目录下，即 fleet_file.py 与 tests/ 并排）：
      python3 -m unittest discover -s tests -v
    或 python3 tests/test_fleet_file_get_b64_out.py

    注意：基线 fleet_file.py 在导入时读同目录的 relay-key.txt /
    chovy-agent-token.txt；本测试若在该目录找不到这两个文件，会把
    fleet_file.py 拷进临时目录并写入仅供测试的占位密钥再导入，不动真凭证。
    夹具直接传原文，不要把 .b64 文本再编一层。
    """

    HERE = Path(__file__).resolve()
    ROOT = HERE.parent.parent


    def _load_fleet_file():
        """导入待测 fleet_file.py；缺凭证文件时用临时目录 + 占位密钥导入。"""
        src = ROOT / "fleet_file.py"
        key = ROOT / "relay-key.txt"
        tok = ROOT / "chovy-agent-token.txt"
        if key.exists() and tok.exists():
            load_dir = ROOT
        else:
            tmp = Path(tempfile.mkdtemp(prefix="fleet_file_671_"))
            shutil.copy(src, tmp / "fleet_file.py")
            (tmp / "relay-key.txt").write_text("dummy-key-for-test",
                                               encoding="utf-8")
            (tmp / "chovy-agent-token.txt").write_text("dummy-token-for-test",
                                                       encoding="utf-8")
            load_dir = tmp
        spec = importlib.util.spec_from_file_location(
            "fleet_file_under_test", load_dir / "fleet_file.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    fleet_file = _load_fleet_file()

    # 原文与它的 base64 文本（直接传原文，不再编一层）。
    ORIGINAL = b"hello fleet 671\nsecond line\n"
    ORIGINAL_B64 = base64.b64encode(ORIGINAL).decode()
    ORIGINAL_SHA = hashlib.sha256(ORIGINAL).hexdigest()

    # 原始 .mjs 文本（不是有效 base64：含空格、花括号与中文，严格解码失败）。
    RAW_TEXT = "// 原始 .mjs 文本：含中文与 base64 非法字符 {a: 1}\n"


    class FakeBus:
        """离线替代 fleet_file.mcp：只记录调用，不碰现网中转。

        files: {共享名: 所存文本}；列表 sha256 按所存文本哈希（与中转口径一致）。
        """

        def __init__(self, files):
            self.files = dict(files)
            self.calls = []

        def __call__(self, name, args, timeout=120):
            self.calls.append((name, dict(args)))
            if name == "workspace_list_files":
                return {"files": [
                    {"path": p,
                     "sha256": hashlib.sha256(t.encode()).hexdigest()}
                    for p, t in self.files.items()]}
            if name == "workspace_get_file":
                path = args["path"]
                if path not in self.files:
                    raise AssertionError(f"unexpected get: {path}")
                return {"text": self.files[path]}
            raise AssertionError(f"unexpected bus call: {name}")


    class TestGetB64Out(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory(prefix="ff671_")
            self.dir = Path(self.tmp.name)
            self.bus = FakeBus({"data.txt.b64": ORIGINAL_B64,
                                "raw.mjs.b64": RAW_TEXT})
            self._orig_mcp = fleet_file.mcp
            fleet_file.mcp = self.bus

        def tearDown(self):
            fleet_file.mcp = self._orig_mcp
            self.tmp.cleanup()

        def _run_main(self, argv):
            out, err = io.StringIO(), io.StringIO()
            with redirect_stdout(out), redirect_stderr(err):
                rc = fleet_file.main(argv)
            return rc, out.getvalue(), err.getvalue()

        def test_1_two_arg_get_b64_out_stripped(self):
            """两参数 get 且 out 带 .b64 时落盘去后缀。"""
            out_b64 = str(self.dir / "data.txt.b64")
            rc, _out, _err = self._run_main(["get", "data.txt.b64", out_b64])
            self.assertEqual(rc, 0)
            stripped = str(self.dir / "data.txt")
            self.assertTrue(Path(stripped).exists())
            self.assertEqual(Path(stripped).read_bytes(), ORIGINAL)
            self.assertFalse(Path(out_b64).exists())

        def test_2_written_field_is_renamed(self):
            """written 字段为改后名。"""
            out_b64 = str(self.dir / "data.txt.b64")
            rc, out, _err = self._run_main(["get", "data.txt.b64", out_b64])
            self.assertEqual(rc, 0)
            ref = json.loads(out)
            self.assertEqual(ref["written"], str(self.dir / "data.txt"))
            self.assertEqual(ref["size"], len(ORIGINAL))
            self.assertEqual(ref["sha256"], ORIGINAL_SHA)
            self.assertNotIn("raw_text_fallback", ref)

        def test_3_stderr_hint_names_both(self):
            """stderr 有提示，同时提到原名与改后名。"""
            out_b64 = str(self.dir / "data.txt.b64")
            rc, _out, err = self._run_main(["get", "data.txt.b64", out_b64])
            self.assertEqual(rc, 0)
            self.assertIn("data.txt.b64", err)
            self.assertIn("data.txt", err)
            self.assertIn("--keep-b64-name", err)

        def test_4_keep_b64_name_keeps_original(self):
            """--keep-b64-name 保留原名（标志放前、放后两种位置）。"""
            cases = [
                ["get", "--keep-b64-name", "data.txt.b64",
                 str(self.dir / "keep0.txt.b64")],
                ["get", "data.txt.b64",
                 str(self.dir / "keep1.txt.b64"), "--keep-b64-name"],
            ]
            for i, argv in enumerate(cases):
                out_b64 = str(self.dir / f"keep{i}.txt.b64")
                rc, out, err = self._run_main(argv)
                self.assertEqual(rc, 0)
                self.assertTrue(Path(out_b64).exists())
                self.assertEqual(Path(out_b64).read_bytes(), ORIGINAL)
                self.assertFalse(Path(str(self.dir / f"keep{i}.txt")).exists())
                ref = json.loads(out)
                self.assertEqual(ref["written"], out_b64)
                self.assertNotIn("ends with .b64", err)

        def test_5_three_arg_default_name_unchanged(self):
            """三参数默认名行为不变：默认落盘名仍是共享名去 .b64 后缀。"""
            old_cwd = os.getcwd()
            try:
                os.chdir(self.dir)
                rc, out, _err = self._run_main(
                    ["get", "data.txt.b64", ORIGINAL_SHA])
            finally:
                os.chdir(old_cwd)
            self.assertEqual(rc, 0)
            self.assertTrue((self.dir / "data.txt").exists())
            self.assertEqual((self.dir / "data.txt").read_bytes(), ORIGINAL)
            self.assertFalse((self.dir / "data.txt.b64").exists())
            ref = json.loads(out)
            self.assertEqual(ref["written"], "data.txt")

        def test_6_raw_text_fallback_no_rename(self):
            """raw-text fallback 不改名：仍写到 .b64 名。"""
            out_b64 = str(self.dir / "raw.mjs.b64")
            rc, out, err = self._run_main(["get", "raw.mjs.b64", out_b64])
            self.assertEqual(rc, 0)
            self.assertTrue(Path(out_b64).exists())
            self.assertEqual(Path(out_b64).read_text(encoding="utf-8"), RAW_TEXT)
            self.assertFalse(Path(str(self.dir / "raw.mjs")).exists())
            ref = json.loads(out)
            self.assertEqual(ref["written"], out_b64)
            self.assertTrue(ref.get("raw_text_fallback"))
            self.assertNotIn("ends with .b64", err)

        def test_7_explicit_sha_four_arg_strips_suffix(self):
            """显式 sha 四参数 get 同样去后缀。"""
            out_b64 = str(self.dir / "data.txt.b64")
            rc, out, err = self._run_main(
                ["get", "data.txt.b64", ORIGINAL_SHA, out_b64])
            self.assertEqual(rc, 0)
            self.assertTrue(Path(str(self.dir / "data.txt")).exists())
            self.assertEqual(Path(str(self.dir / "data.txt")).read_bytes(),
                             ORIGINAL)
            self.assertFalse(Path(out_b64).exists())
            ref = json.loads(out)
            self.assertEqual(ref["written"], str(self.dir / "data.txt"))
            self.assertEqual(ref["sha256"], ORIGINAL_SHA)
            self.assertIn("data.txt.b64", err)

        def test_8_non_b64_out_unchanged(self):
            """非 .b64 的 out 不变，不打印改名提示。"""
            out_plain = str(self.dir / "plain.txt")
            rc, out, err = self._run_main(["get", "data.txt.b64", out_plain])
            self.assertEqual(rc, 0)
            self.assertTrue(Path(out_plain).exists())
            self.assertEqual(Path(out_plain).read_bytes(), ORIGINAL)
            ref = json.loads(out)
            self.assertEqual(ref["written"], out_plain)
            self.assertNotIn("ends with .b64", err)
    return locals()
_register('test_fleet_file_get_b64_out', _run_section(_section_test_fleet_file_get_b64_out))

# ===== section: test_fleet_file_listsha.py =====
def _section_test_fleet_file_listsha():
    """fleet_file.py get 不传 sha 时的列表查 sha 模式（任务 #394 移植）。

    用假 mcp 覆盖 fleet_file.mcp，不联网、不调真实中转。
    """

    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    import fleet_file

    DATA = b"hello fleet file"
    B64 = base64.b64encode(DATA).decode()
    SHA = hashlib.sha256(DATA).hexdigest()
    # 列表的 sha256 是所存文本（.b64 文件即 base64 文本本身）的哈希，
    # 与原文件字节的哈希不同（任务 #394 的口径）。
    TEXT_SHA = hashlib.sha256(B64.encode()).hexdigest()


    def fake_mcp_factory(list_result, file_text=B64):
        def fake_mcp(name, args, timeout=120):
            if name == "workspace_list_files":
                return list_result
            if name == "workspace_get_file":
                return {"text": file_text}
            raise AssertionError(f"unexpected tool {name}")
        return fake_mcp


    class TestGetWithoutSha(unittest.TestCase):
        def setUp(self):
            self._orig = fleet_file.mcp
            self.tmp = tempfile.mkdtemp()

        def tearDown(self):
            fleet_file.mcp = self._orig

        def out(self, name="out.bin"):
            return os.path.join(self.tmp, name)

        def test_lookup_sha_then_verify(self):
            """列表里有 sha256（所存文本的哈希）：不传 sha 也能取回并核对通过。"""
            fleet_file.mcp = fake_mcp_factory(
                {"files": [{"path": "a.txt.b64", "sha256": TEXT_SHA}]})
            out = self.out()
            self.assertEqual(fleet_file.do_get("a.txt.b64", None, out), 0)
            with open(out, "rb") as f:
                self.assertEqual(f.read(), DATA)

        def test_lookup_mismatch_fails(self):
            """列表 sha 与取回文本不符：核对失败、不写文件。"""
            fleet_file.mcp = fake_mcp_factory(
                {"files": [{"path": "a.txt.b64", "sha256": "0" * 64}]})
            out = self.out()
            self.assertEqual(fleet_file.do_get("a.txt.b64", None, out), 1)
            self.assertFalse(os.path.exists(out))

        def test_lookup_decoded_bytes_sha_is_not_the_list_sha(self):
            """列表 sha 是所存文本的哈希，不是解码后字节的哈希：传原文件字节
            的哈希当列表值时，查表模式必须报不匹配（口径不能混用）。"""
            fleet_file.mcp = fake_mcp_factory(
                {"files": [{"path": "a.txt.b64", "sha256": SHA}]})
            self.assertEqual(fleet_file.do_get("a.txt.b64", None, self.out()), 1)

        def test_lookup_missing_file_fails(self):
            """列表里没有该文件：明确失败。"""
            fleet_file.mcp = fake_mcp_factory({"files": []})
            self.assertEqual(fleet_file.do_get("nope.b64", None, self.out()), 1)

        def test_lookup_no_sha_field_fails(self):
            """旧版中转列表条目无 sha256 字段：明确失败，不静默跳过核对。"""
            fleet_file.mcp = fake_mcp_factory(
                {"files": [{"path": "a.txt.b64", "bytes": len(DATA)}]})
            self.assertEqual(fleet_file.do_get("a.txt.b64", None, self.out()), 1)

        def test_explicit_sha_still_works(self):
            """传 sha 时走原路，不查列表。"""
            def no_list(name, args, timeout=120):
                if name == "workspace_list_files":
                    raise AssertionError("list must not be called with explicit sha")
                return {"text": B64}
            fleet_file.mcp = no_list
            out = self.out()
            self.assertEqual(fleet_file.do_get("a.txt.b64", SHA, out), 0)
            with open(out, "rb") as f:
                self.assertEqual(f.read(), DATA)

        def test_explicit_sha_mismatch_fails(self):
            fleet_file.mcp = fake_mcp_factory({"files": []})
            self.assertEqual(
                fleet_file.do_get("a.txt.b64", "1" * 64, self.out()), 1)
    return locals()
_register('test_fleet_file_listsha', _run_section(_section_test_fleet_file_listsha))

# ===== section: test_fleet_file_put_conflict.py =====
def _section_test_fleet_file_put_conflict():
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
    return locals()
_register('test_fleet_file_put_conflict', _run_section(_section_test_fleet_file_put_conflict))

# ===== section: test_fleet_file_put_double_b64.py =====
def _section_test_fleet_file_put_double_b64():
    """tests/test_fleet_file_put_double_b64.py - 任务 #570：put 双层编码防护。

    背景：2026-12-06 总管传 server-v62.mjs.b64 时误把已编码文本当原文传，
    fleet_file.py 的 do_put 又编一层 base64，悄无声息产出双层编码文件
    server-v62.mjs.b64.b64（387816 字节），靠人工翻列表才发现并手动删除。
    改后：本地文件名以 .b64 结尾、且内容本身就是严格 base64 文本（去空白
    后 base64.b64decode(validate=True) 通过、且重编码后与原文一致，忽略
    末尾 = 填充差异）时，put 直接拒绝：打印明确错误、退出码非零、共享区
    不产生任何新文件。只有显式 --allow-double-b64 才放行；--force（同名
    覆盖）不能代替它。正常原文 put 不受影响。

    覆盖（全部离线：fleet_file.mcp 被替换为 FakeBus，不碰现网中转）：
      1. 已编码 .b64 拒绝且无新文件：退出 1、stderr 有 REFUSED、FakeBus
         未收到任何 workspace_put_file 调用（连列表都不查）
      2. --allow-double-b64 放行：退出 0、共享名是 <名>.b64.b64、所存文本
         为原文再编一层、参考块 sha 与原文一致
      3. 正常原文 put 不受影响：普通源码退出 0、正常上传、参考块正确
      4. 非 .b64 名的 base64 内容不受影响：data.txt 存严格 base64 文本
         仍正常上传
      5. --force 不绕过拒绝：已编码 .b64 加 --force 仍退出 1、无新文件
      6. 换行包裹的 base64 文本仍拒绝：多行折行的已编码文本照样拦截
      7. 末尾 = 填充差异仍拒绝：去掉填充符的已编码文本照样拦截
      8. .b64 名存非 base64 文本放行：含中文与非法字符的原文正常上传
      9. 命令行：main() 里 --allow-double-b64 放行、--force 单独仍拒绝

    运行（在 task-570/ 目录下，即 fleet_file.py 与 tests/ 并排）：
      python3 -m unittest discover -s tests -v
    或 python3 tests/test_fleet_file_double_b64.py

    注意：基线 fleet_file.py 在导入时读同目录的 relay-key.txt /
    chovy-agent-token.txt；本测试若在该目录找不到这两个文件，会把
    fleet_file.py 拷进临时目录并写入仅供测试的占位密钥再导入，不动真凭证。
    夹具直接传原文，不要把 .b64 文本再编一层。
    """

    HERE = Path(__file__).resolve()
    ROOT = HERE.parent.parent


    def _load_fleet_file():
        """导入待测 fleet_file.py；缺凭证文件时用临时目录 + 占位密钥导入。"""
        src = ROOT / "fleet_file.py"
        key = ROOT / "relay-key.txt"
        tok = ROOT / "chovy-agent-token.txt"
        if key.exists() and tok.exists():
            load_dir = ROOT
        else:
            tmp = Path(tempfile.mkdtemp(prefix="fleet_file_570_"))
            shutil.copy(src, tmp / "fleet_file.py")
            (tmp / "relay-key.txt").write_text("dummy-key-for-test",
                                               encoding="utf-8")
            (tmp / "chovy-agent-token.txt").write_text("dummy-token-for-test",
                                                       encoding="utf-8")
            load_dir = tmp
        spec = importlib.util.spec_from_file_location(
            "fleet_file_under_test", load_dir / "fleet_file.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    fleet_file = _load_fleet_file()

    # 原文与它的 base64 文本（直接传原文，不再编一层）。
    # 原文 46 字节（% 3 == 1），base64 文本带 == 填充，供填充差异测试用。
    ORIGINAL = b"#!/usr/bin/env python3\nprint('hello fleet!!')\n"
    ORIGINAL_B64 = base64.b64encode(ORIGINAL).decode()
    ORIGINAL_SHA = hashlib.sha256(ORIGINAL).hexdigest()

    # 普通源码原文（本身不是有效 base64：含空格、引号与换行外的字符组合，
    # 且 base64 字符集外的符号会使严格解码失败）。
    SOURCE = ("#!/usr/bin/env python3\n"
              "def greet(name):\n"
              "    return f'hello, {name}!'\n")
    SOURCE_SHA = hashlib.sha256(SOURCE.encode("utf-8")).hexdigest()


    class FakeBus:
        """离线替代 fleet_file.mcp：只记录调用，不碰现网中转。"""

        def __init__(self):
            self.calls = []
            self.put_calls = []

        def __call__(self, name, args, timeout=120):
            self.calls.append((name, dict(args)))
            if name == "workspace_list_files":
                return {"files": []}
            if name == "workspace_put_file":
                self.put_calls.append(dict(args))
                return {"ok": True}
            raise AssertionError(f"unexpected bus call: {name}")


    class TestDoubleB64Guard(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory(prefix="ff570_")
            self.dir = Path(self.tmp.name)
            self.bus = FakeBus()
            self._orig_mcp = fleet_file.mcp
            fleet_file.mcp = self.bus

        def tearDown(self):
            fleet_file.mcp = self._orig_mcp
            self.tmp.cleanup()

        def _write(self, name, data):
            p = self.dir / name
            if isinstance(data, str):
                data = data.encode("utf-8")
            p.write_bytes(data)
            return str(p)

        def _run_put(self, path, **kwargs):
            out, err = io.StringIO(), io.StringIO()
            with redirect_stdout(out), redirect_stderr(err):
                rc = fleet_file.do_put(path, **kwargs)
            return rc, out.getvalue(), err.getvalue()

        def test_1_encoded_b64_rejected_no_new_file(self):
            """已编码 .b64 拒绝且无新文件。"""
            p = self._write("server-v62.mjs.b64", ORIGINAL_B64)
            rc, _out, err = self._run_put(p)
            self.assertEqual(rc, 1)
            self.assertIn("REFUSED", err)
            self.assertIn("double-encoded", err)
            self.assertEqual(self.bus.put_calls, [])
            self.assertEqual(self.bus.calls, [])

        def test_2_allow_double_b64_permits(self):
            """--allow-double-b64 放行，共享名多一层 .b64。"""
            p = self._write("server-v62.mjs.b64", ORIGINAL_B64)
            rc, out, _err = self._run_put(p, allow_double_b64=True)
            self.assertEqual(rc, 0)
            self.assertEqual(len(self.bus.put_calls), 1)
            put = self.bus.put_calls[0]
            self.assertEqual(put["path"], "server-v62.mjs.b64.b64")
            self.assertEqual(put["text"],
                             base64.b64encode(ORIGINAL_B64.encode()).decode())
            ref = json.loads(out)
            self.assertEqual(ref["file"], "server-v62.mjs.b64.b64")
            self.assertEqual(ref["size"], len(ORIGINAL_B64.encode()))
            self.assertEqual(ref["sha256"],
                             hashlib.sha256(ORIGINAL_B64.encode()).hexdigest())

        def test_3_normal_source_put_unaffected(self):
            """正常原文 put 不受影响。"""
            p = self._write("hello.py", SOURCE)
            rc, out, _err = self._run_put(p)
            self.assertEqual(rc, 0)
            self.assertEqual(len(self.bus.put_calls), 1)
            put = self.bus.put_calls[0]
            self.assertEqual(put["path"], "hello.py.b64")
            self.assertEqual(put["text"],
                             base64.b64encode(SOURCE.encode()).decode())
            ref = json.loads(out)
            self.assertEqual(ref["sha256"], SOURCE_SHA)
            self.assertEqual(ref["size"], len(SOURCE.encode()))

        def test_4_non_b64_name_base64_content_unaffected(self):
            """非 .b64 名的 base64 内容不受影响。"""
            p = self._write("data.txt", ORIGINAL_B64)
            rc, _out, _err = self._run_put(p)
            self.assertEqual(rc, 0)
            self.assertEqual(len(self.bus.put_calls), 1)
            self.assertEqual(self.bus.put_calls[0]["path"], "data.txt.b64")

        def test_5_force_does_not_bypass(self):
            """--force 不绕过拒绝。"""
            p = self._write("server-v62.mjs.b64", ORIGINAL_B64)
            rc, _out, err = self._run_put(p, force=True)
            self.assertEqual(rc, 1)
            self.assertIn("REFUSED", err)
            self.assertEqual(self.bus.put_calls, [])

        def test_6_wrapped_base64_rejected(self):
            """换行包裹的 base64 文本仍拒绝。"""
            wrapped = "\n".join(ORIGINAL_B64[i:i + 16]
                                for i in range(0, len(ORIGINAL_B64), 16))
            p = self._write("wrapped.b64", wrapped + "\n")
            rc, _out, err = self._run_put(p)
            self.assertEqual(rc, 1)
            self.assertIn("REFUSED", err)
            self.assertEqual(self.bus.put_calls, [])

        def test_7_padding_difference_still_rejected(self):
            """去掉末尾 = 填充的已编码文本照样拦截。"""
            stripped = ORIGINAL_B64.rstrip("=")
            self.assertNotEqual(stripped, ORIGINAL_B64)  # 夹具有填充可去
            p = self._write("nopad.b64", stripped)
            rc, _out, err = self._run_put(p)
            self.assertEqual(rc, 1)
            self.assertIn("REFUSED", err)
            self.assertEqual(self.bus.put_calls, [])

        def test_8_b64_name_non_base64_content_allowed(self):
            """.b64 名存非 base64 文本放行。"""
            raw = "// 原始 .mjs 文本：含中文与 base64 非法字符 {a: 1}\n"
            p = self._write("raw.mjs.b64", raw)
            rc, _out, _err = self._run_put(p)
            self.assertEqual(rc, 0)
            self.assertEqual(len(self.bus.put_calls), 1)

        def test_9_cli_allow_flag_and_force(self):
            """命令行：--allow-double-b64 放行、--force 单独仍拒绝。"""
            p = self._write("cli.b64", ORIGINAL_B64)
            out, err = io.StringIO(), io.StringIO()
            with redirect_stdout(out), redirect_stderr(err):
                rc_allow = fleet_file.main(["put", "--allow-double-b64", p])
            self.assertEqual(rc_allow, 0)
            self.assertEqual(len(self.bus.put_calls), 1)
            self.bus.put_calls.clear()
            out, err = io.StringIO(), io.StringIO()
            with redirect_stdout(out), redirect_stderr(err):
                rc_force = fleet_file.main(["put", "--force", p])
            self.assertEqual(rc_force, 1)
            self.assertIn("REFUSED", err.getvalue())
            self.assertEqual(self.bus.put_calls, [])
    return locals()
_register('test_fleet_file_put_double_b64', _run_section(_section_test_fleet_file_put_double_b64))

# ===== section: test_fleet_file_put_retry.py =====
def _section_test_fleet_file_put_retry():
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
    return locals()
_register('test_fleet_file_put_retry', _run_section(_section_test_fleet_file_put_retry))

# ===== section: test_fleet_file_raw.py =====
def _section_test_fleet_file_raw():
    """tests/test_fleet_file_raw.py - 任务 #413：get 按共享名区分取回方式。

    仓库版 fleet_file.py 的 do_get/do_put 接口（成员 #413 交付的逻辑已由
    总管集成进仓库版，保留 put 与位置参数 CLI；成员原脚本是按 #394 基线
    重写的另一分支，不直接替换仓库版）。

    覆盖（全部离线：fleet_file.mcp 被替换为 FakeMcp，不碰现网中转）：
      1. 原始 .md 取回成功（显式传文本 sha256），内容原样写盘，打印的
         JSON 里 sha256 与文本 sha256 一致且 raw 为 true
      2. 原始 .md 不传 sha 时走列表取 sha 再核对，同样原样写盘
      3. 原始 .md 取回时打印取回文本的 sha256
      4. .b64 取回仍按原路核对解码后字节的 sha256 再写盘
      5. .b64 不传 sha 时走列表核对编码文本 sha256 后解码写盘
      6. 原始 .md 显式 sha 不符时报错且不写输出文件
      7. .b64 解码后 sha 不符时报错且不写输出文件
      8. .b64 内容损坏（非合法 base64）时按原始文本回退写盘（#453 改行为：
         查表模式 rc=0、内容原样、JSON 含 raw_text_fallback；显式 sha 不符
         时仍报错且不写输出文件）
      9. 列表中没有该文件时报错
     10. put 仍在：上传为 <名>.b64，参考块含原文件大小与 sha256
     11. CLI 用法守卫：无参数 / put 缺参数 / get 参数个数不对时退出 2

    验收锚点：reviews40/report-40review.md 内容 sha256
    e981d92e652e4be8918c352cf1067184475ac6227a2de7eb21fb450ed6f74757
    （实测命令：python3 fleet_file.py get reviews40/report-40review.md
    /tmp/raw-check.md，需联网，见本文件末尾注释）。

    运行：python3 -m unittest discover -s tests -v
    （在 fleet_file.py 所在目录下；或 python3 tests/test_fleet_file_raw.py）
    """

    HERE = Path(__file__).resolve()
    ROOT = HERE.parent.parent
    SPEC = importlib.util.spec_from_file_location(
        "fleet_file_under_test", ROOT / "fleet_file.py")
    fleet_file = importlib.util.module_from_spec(SPEC)
    SPEC.loader.exec_module(fleet_file)

    RAW_MD = "# 评审报告\n\n中文内容：原始文本原样取回，含中文标点，。\n"
    RAW_SHA = hashlib.sha256(RAW_MD.encode("utf-8")).hexdigest()
    # 验收命令给定的真实值（reviews40/report-40review.md 内容 sha256）
    ACCEPTANCE_SHA = "e981d92e652e4be8918c352cf1067184475ac6227a2de7eb21fb450ed6f74757"

    DECODED = b"#!/usr/bin/env python3\nprint('hello \xe4\xb8\xad\xe6\x96\x87')\n"
    B64_TEXT = base64.b64encode(DECODED).decode()
    B64_SHA = hashlib.sha256(B64_TEXT.encode("utf-8")).hexdigest()
    DECODED_SHA = hashlib.sha256(DECODED).hexdigest()


    class FakeMcp:
        """按 tool 分发 workspace_get_file / workspace_list_files 的假中转。"""

        def __init__(self, files):
            # files: {path: text}；列表 sha256 即 text 的 UTF-8 sha256
            self.files = dict(files)
            self.calls = []

        def __call__(self, name, args, timeout=120):
            self.calls.append((name, dict(args)))
            if name == "workspace_list_files":
                return {"files": [
                    {"path": p, "bytes": len(t.encode("utf-8")),
                     "sha256": hashlib.sha256(t.encode("utf-8")).hexdigest(),
                     "updatedBy": "worker-01",
                     "updatedAt": "2026-12-02T15:40:35.098Z"}
                    for p, t in self.files.items()]}
            if name == "workspace_get_file":
                p = args["path"]
                if p not in self.files:
                    raise AssertionError(f"file not found: {p}")
                return {"path": p, "text": self.files[p],
                        "updatedBy": "worker-01",
                        "updatedAt": "2026-12-02T15:40:35.098Z"}
            if name == "workspace_put_file":
                self.files[args["path"]] = args["text"]
                return {"ok": True}
            raise AssertionError(f"unexpected tool {name}")


    class GetRawTests(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.out = Path(self.tmp.name) / "out.md"
            self.bus = FakeMcp({
                "reviews40/report-40review.md": RAW_MD,
                "console-v40-fix408.html.b64": B64_TEXT,
                "bad.b64": "!!!not-base64!!!",
            })
            self.patch = mock.patch.object(fleet_file, "mcp", self.bus)
            self.patch.start()

        def tearDown(self):
            self.patch.stop()
            self.tmp.cleanup()

        def run_get(self, shared, sha):
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = fleet_file.do_get(shared, sha, str(self.out))
            return rc, buf.getvalue()

        def test_raw_md_get_ok_sha_matches(self):
            "1. 原始 .md 取回成功，内容 sha256 与给定值一致，含中文原样写盘。"
            rc, printed = self.run_get("reviews40/report-40review.md", RAW_SHA)
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MD)
            ref = json.loads(printed)
            self.assertEqual(ref["sha256"], RAW_SHA)
            self.assertTrue(ref["raw"])

        def test_raw_md_get_via_list(self):
            "2. 原始 .md 不传 sha 时走列表取 sha 再核对，同样原样写盘。"
            rc, _ = self.run_get("reviews40/report-40review.md", None)
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MD)
            tools = [c[0] for c in self.bus.calls]
            self.assertIn("workspace_list_files", tools)

        def test_raw_md_sha256_printed(self):
            "3. 原始 .md 取回时打印取回文本的 sha256 供核对。"
            _, printed = self.run_get("reviews40/report-40review.md", RAW_SHA)
            self.assertIn(RAW_SHA, printed)

        def test_b64_get_still_decodes(self):
            "4. .b64 取回仍按原路核对解码后字节的 sha256 再写盘。"
            rc, printed = self.run_get("console-v40-fix408.html.b64",
                                       DECODED_SHA)
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_bytes(), DECODED)
            ref = json.loads(printed)
            self.assertEqual(ref["sha256"], DECODED_SHA)
            self.assertNotIn("raw", ref)

        def test_b64_get_via_list(self):
            "5. .b64 不传 sha 时走列表核对编码文本 sha256 后解码写盘。"
            rc, _ = self.run_get("console-v40-fix408.html.b64", None)
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_bytes(), DECODED)

        def test_raw_sha_mismatch_errors_no_file(self):
            "6. 原始 .md 显式 sha 不符时报错且不写输出文件。"
            rc, _ = self.run_get("reviews40/report-40review.md", "0" * 64)
            self.assertEqual(rc, 1)
            self.assertFalse(self.out.exists())

        def test_b64_decoded_sha_mismatch_errors_no_file(self):
            "7. .b64 解码后 sha 不符时报错且不写输出文件。"
            rc, _ = self.run_get("console-v40-fix408.html.b64", "0" * 64)
            self.assertEqual(rc, 1)
            self.assertFalse(self.out.exists())

        def test_b64_invalid_base64_errors_no_file(self):
            "8. .b64 内容损坏（非合法 base64）时按原始文本回退写盘（#453 改行为）。"
            rc, printed = self.run_get("bad.b64", None)
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_text(encoding="utf-8"),
                             "!!!not-base64!!!")
            ref = json.loads(printed)
            self.assertTrue(ref["raw_text_fallback"])
            self.assertEqual(ref["sha256"],
                             hashlib.sha256("!!!not-base64!!!".encode()).hexdigest())
            # 显式 sha 不符时仍报错且不写输出文件。
            self.out.unlink()
            rc, _ = self.run_get("bad.b64", "0" * 64)
            self.assertEqual(rc, 1)
            self.assertFalse(self.out.exists())

        def test_list_missing_file_errors(self):
            "9. 列表中没有该文件时报错。"
            rc, _ = self.run_get("reviews40/no-such-file.md", None)
            self.assertEqual(rc, 1)
            self.assertFalse(self.out.exists())

        def test_put_still_works(self):
            "10. put 仍在：上传为 <名>.b64，参考块含原文件大小与 sha256。"
            src = Path(self.tmp.name) / "hello.py"
            src.write_bytes(DECODED)
            buf = io.StringIO()
            with redirect_stdout(buf):
                # #470 起 do_put 按 do_get 同款返回退出码（成功 0），参考块
                # 从打印的 JSON 取，不再从返回值取 dict。
                rc = fleet_file.do_put(str(src))
            self.assertEqual(rc, 0)
            ref = json.loads(buf.getvalue())
            self.assertEqual(ref["file"], "hello.py.b64")
            self.assertEqual(ref["size"], len(DECODED))
            self.assertEqual(ref["sha256"], DECODED_SHA)
            self.assertEqual(self.bus.files["hello.py.b64"], B64_TEXT)

        def test_cli_usage_guard(self):
            "11. CLI 用法守卫：无参数 / put 缺参数 / get 参数个数不对时退出 2。"
            script = str(ROOT / "fleet_file.py")
            for argv in ([script], [script, "put"], [script, "get", "x"],
                         [script, "get", "a", "b", "c", "d"], [script, "bogus"]):
                r = subprocess.run([sys.executable] + argv,
                                   capture_output=True, timeout=30)
                self.assertEqual(r.returncode, 2, argv)
    return locals()
_register('test_fleet_file_raw', _run_section(_section_test_fleet_file_raw))

# ===== section: test_fleet_file_rawb64.py =====
def _section_test_fleet_file_rawb64():
    """tests/test_fleet_file_rawb64.py - 任务 #453：.b64 名存原始文本时取回容错。

    背景：任务 #451 的测试文件以 tests/test_flaky_first_run_log.mjs.b64 之名
    存原始 .mjs 文本（不是 base64），fleet_file.py get 走 .b64 分支解码直接报
    INVALID base64 退出 1，取不回文件。改后：base64 解码失败时不再直接报错退出，
    改按原始文本原样写盘并打印 WARNING（含 raw-text fallback 字样与原始文本
    sha256）；查表模式（不传 sha）下列表 sha 即所存文本哈希，直接核对通过；
    显式 sha 模式下按原始文本哈希核对。

    覆盖（全部离线：fleet_file.mcp 被替换为 FakeBus，不碰现网中转）：
      1. .b64 名原始文本、显式 sha：取回成功、内容一致、stderr 有 WARNING
      2. .b64 名原始文本、查表模式：同样取回成功、内容一致、有 WARNING
      3. .b64 名原始文本、显式 sha 错误：报错且不写输出文件
      4. #451 同款文件（夹具 tests/fixtures/test_flaky_first_run_log.mjs，
         与测试同批交付）：查表模式取回成功、内容与夹具一致
      5. 有效 base64 仍解码：显式 sha、内容为解码后字节、无 raw-text fallback
      6. 有效 base64 查表模式仍解码（含换行包裹的 base64 文本）
      7. 双层编码仍容错（#420）：解码两次写盘、stderr 有 double-encoded
      8. 非 .b64 原始文本仍原样取回（#413）
      9. ASCII 原文恰好全由 base64 字符组成时：按原始文本哈希回退写盘

    运行（在 fleet_file.py 所在目录下）：
      python3 -m unittest discover -s tests -v
    或 python3 tests/test_fleet_file_rawb64.py

    注意：基线 fleet_file.py 在导入时读同目录的 relay-key.txt /
    chovy-agent-token.txt；本测试若在该目录找不到这两个文件，会把
    fleet_file.py 拷进临时目录并写入仅供测试的占位密钥再导入，不动真凭证。
    夹具直接传原文，不要把 .b64 文本再编一层。
    """

    HERE = Path(__file__).resolve()
    ROOT = HERE.parent.parent
    FIXTURE = HERE.parent / "fixtures" / "test_flaky_first_run_log.mjs"


    def _load_fleet_file():
        """导入待测 fleet_file.py；缺凭证文件时用临时目录 + 占位密钥导入。"""
        src = ROOT / "fleet_file.py"
        key = ROOT / "relay-key.txt"
        tok = ROOT / "chovy-agent-token.txt"
        if key.exists() and tok.exists():
            load_dir = ROOT
        else:
            tmp = Path(tempfile.mkdtemp(prefix="fleet_file_453_"))
            shutil.copy(src, tmp / "fleet_file.py")
            (tmp / "relay-key.txt").write_text("dummy-key-for-test",
                                                encoding="utf-8")
            (tmp / "chovy-agent-token.txt").write_text("dummy-token-for-test",
                                                       encoding="utf-8")
            load_dir = tmp
        spec = importlib.util.spec_from_file_location(
            "fleet_file_under_test", load_dir / "fleet_file.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    fleet_file = _load_fleet_file()

    # 原始 .mjs 文本（直接传原文，不再编一层 base64）：含中文与 base64 非法字符。
    RAW_MJS = ("// 任务 #451 同款：原始 .mjs 文本\n"
               "import test from 'node:test';\n"
               "const x = {a: 1, b: 'hello'}; // 中文注释：原始文本\n")
    RAW_SHA = hashlib.sha256(RAW_MJS.encode("utf-8")).hexdigest()

    DECODED = b"#!/usr/bin/env python3\nprint('hello \xe4\xb8\xad\xe6\x96\x87')\n"
    B64_TEXT = base64.b64encode(DECODED).decode()
    B64_SHA = hashlib.sha256(DECODED).hexdigest()
    DOUBLE_TEXT = base64.b64encode(B64_TEXT.encode()).decode()

    # ASCII 原文：全由 base64 字符组成，严格解码“成功”但解出垃圾字节。
    RAW_ASCII = "abcdabcdabcdabcd"
    RAW_ASCII_SHA = hashlib.sha256(RAW_ASCII.encode("utf-8")).hexdigest()

    RAW_MD = "# 评审报告\n\n中文内容：原始文本原样取回。\n"
    RAW_MD_SHA = hashlib.sha256(RAW_MD.encode("utf-8")).hexdigest()


    class FakeBus:
        """按 path 分发 workspace_get_file / workspace_list_files 的假中转。"""

        def __init__(self, files):
            # files: {path: text}；列表 sha256 即 text 的 UTF-8 sha256
            self.files = dict(files)
            self.calls = []

        def __call__(self, name, args, timeout=120):
            self.calls.append((name, dict(args)))
            if name == "workspace_list_files":
                return {"files": [
                    {"path": p, "bytes": len(t.encode("utf-8")),
                     "sha256": hashlib.sha256(t.encode("utf-8")).hexdigest(),
                     "updatedBy": "worker-02",
                     "updatedAt": "2026-12-03T11:04:13.837Z"}
                    for p, t in self.files.items()]}
            if name == "workspace_get_file":
                p = args["path"]
                if p not in self.files:
                    raise AssertionError(f"file not found: {p}")
                return {"path": p, "text": self.files[p],
                        "updatedBy": "worker-02",
                        "updatedAt": "2026-12-03T11:04:13.837Z"}
            raise AssertionError(f"unexpected tool {name}")


    class RawB64Tests(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.out = Path(self.tmp.name) / "out.bin"

        def tearDown(self):
            self.tmp.cleanup()

        def run_get(self, fake, path, sha=None):
            with mock.patch.object(fleet_file, "mcp", fake):
                out_buf, err_buf = io.StringIO(), io.StringIO()
                with redirect_stdout(out_buf), redirect_stderr(err_buf):
                    rc = fleet_file.do_get(path, sha, str(self.out))
            return rc, out_buf.getvalue(), err_buf.getvalue()

        def test_b64_raw_text_explicit_sha(self):
            """1. .b64 名原始文本、显式 sha：成功、内容一致、stderr 有 WARNING。"""
            fake = FakeBus({"x.mjs.b64": RAW_MJS})
            rc, printed, err = self.run_get(
                fake, "x.mjs.b64", sha=RAW_SHA)
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MJS)
            self.assertIn("raw-text fallback", err)
            self.assertIn(RAW_SHA, err)
            self.assertIn(RAW_SHA, printed)
            self.assertTrue(json.loads(printed)["raw_text_fallback"])
            self.assertEqual([c[0] for c in fake.calls], ["workspace_get_file"])

        def test_b64_raw_text_lookup(self):
            """2. .b64 名原始文本、查表模式：成功、内容一致、有 WARNING。"""
            fake = FakeBus({"x.mjs.b64": RAW_MJS})
            rc, printed, err = self.run_get(fake, "x.mjs.b64")
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MJS)
            self.assertIn("raw-text fallback", err)
            self.assertIn(RAW_SHA, err)
            self.assertEqual([c[0] for c in fake.calls],
                             ["workspace_list_files", "workspace_get_file"])

        def test_b64_raw_text_wrong_sha_errors_no_file(self):
            """3. .b64 名原始文本、显式 sha 错误：报错且不写输出文件。"""
            fake = FakeBus({"x.mjs.b64": RAW_MJS})
            rc, _, err = self.run_get(fake, "x.mjs.b64", sha="0" * 64)
            self.assertEqual(rc, 1)
            self.assertFalse(self.out.exists())
            self.assertIn("MISMATCH", err)
            self.assertNotIn("raw-text fallback", err)

        def test_flaky_fixture_lookup(self):
            """4. #451 同款文件（夹具）：查表模式取回成功、内容与夹具一致。"""
            fixture = FIXTURE.read_text(encoding="utf-8")
            fixture_sha = hashlib.sha256(fixture.encode("utf-8")).hexdigest()
            # 夹具即现网 #451 文件原文：8501 字节，sha 与中转列表一致。
            self.assertEqual(len(fixture.encode("utf-8")), 8501)
            self.assertEqual(
                fixture_sha,
                "e0a205b6c8a1a2e4f82f349aad19870ad6acfbbddc104c5ed219a256760b51b6")
            fake = FakeBus({"tests/test_flaky_first_run_log.mjs.b64": fixture})
            rc, _, err = self.run_get(
                fake, "tests/test_flaky_first_run_log.mjs.b64")
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_text(encoding="utf-8"), fixture)
            self.assertIn("raw-text fallback", err)
            self.assertIn(fixture_sha, err)

        def test_valid_b64_still_decodes_explicit(self):
            """5. 有效 base64 仍解码：内容为解码后字节，无 raw-text fallback。"""
            fake = FakeBus({"x.py.b64": B64_TEXT})
            rc, printed, err = self.run_get(fake, "x.py.b64", sha=B64_SHA)
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_bytes(), DECODED)
            self.assertNotIn("raw-text fallback", err)
            self.assertEqual(json.loads(printed)["sha256"], B64_SHA)

        def test_valid_b64_lookup_wrapped(self):
            """6. 有效 base64 查表模式仍解码（含换行包裹的 base64 文本）。"""
            wrapped = "\n".join(B64_TEXT[i:i + 76]
                                for i in range(0, len(B64_TEXT), 76))
            fake = FakeBus({"x.py.b64": wrapped})
            rc, _, err = self.run_get(fake, "x.py.b64")
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_bytes(), DECODED)
            self.assertNotIn("raw-text fallback", err)

        def test_double_encoded_still_fallback(self):
            """7. 双层编码仍容错（#420）：解码两次写盘、stderr 有 double-encoded。"""
            fake = FakeBus({"x.py.b64": DOUBLE_TEXT})
            rc, printed, err = self.run_get(fake, "x.py.b64", sha=B64_SHA)
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_bytes(), DECODED)
            self.assertIn("double-encoded", err)
            self.assertNotIn("raw-text fallback", err)
            self.assertTrue(json.loads(printed)["double_encoded"])

        def test_non_b64_raw_still_as_is(self):
            """8. 非 .b64 原始文本仍原样取回（#413）。"""
            fake = FakeBus({"reviews40/report.md": RAW_MD})
            rc, printed, err = self.run_get(
                fake, "reviews40/report.md", sha=RAW_MD_SHA)
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MD)
            self.assertTrue(json.loads(printed)["raw"])
            self.assertNotIn("raw-text fallback", err)

        def test_ascii_raw_text_falls_back_on_raw_sha(self):
            """9. ASCII 原文恰好全由 base64 字符组成时：按原始文本哈希回退。"""
            fake = FakeBus({"x.mjs.b64": RAW_ASCII})
            rc, _, err = self.run_get(fake, "x.mjs.b64", sha=RAW_ASCII_SHA)
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_ASCII)
            self.assertIn("raw-text fallback", err)
            self.assertIn(RAW_ASCII_SHA, err)
    return locals()
_register('test_fleet_file_rawb64', _run_section(_section_test_fleet_file_rawb64))

# ===== section: test_fleet_file_sha_prefix.py =====
def _section_test_fleet_file_sha_prefix():
    """tests/test_fleet_file_sha_prefix.py - 任务 #515：get 支持 sha256 前缀比对。

    背景：总管核对 #509/#510 交付时传 sha256 前缀（如 e03e24b5）给
    fleet_file.py get，脚本把它当完整值比对报 MISMATCH。改后：显式 sha
    参数只给前缀时（短于 64 位十六进制），按前缀匹配取回。

    解析顺序（见 fleet_file.py 模块说明）：
      1. 共享区列表 sha（所存文本的 sha256）以该前缀开头的唯一文件即命中，
         按查表模式核对所存文本 sha 再解码；
      2. 列表无匹配时，再试该文件自身的内容 sha 前缀（.b64 为解码后字节
         sha，原始文件为文本 sha）：命中则按完整 sha 重走显式取回；
      3. 前缀匹配到多个列表文件时报错并列出候选；无匹配时报错；
         非十六进制前缀在任何中转调用前报错；完整 64 位 sha 行为不变。

    覆盖（全部离线：fleet_file.mcp 被替换为 FakeBus，不碰现网中转）：
      1. 列表 sha 前缀 8 位取回 .b64 成功，写盘为解码后字节
      2. 列表 sha 前缀 16 位取回原始 .md 成功，内容原样写盘
      3. 完整 64 位 sha 仍走显式原路（不查列表），取回成功
      4. 前缀多义报错：列出全部候选路径与完整 sha，且不写输出文件
      5. 前缀无匹配报错，且不写输出文件
      6. 非十六进制前缀报错，且不发起任何中转调用
      7. 解码后文件 sha 前缀 8 位取回 .b64 成功（#509/#510 用法）
      8. 解码后文件 sha 前缀 16 位取回 .b64 成功
      9. 前缀唯一匹配的是另一个文件时报错，不取错文件
     10. 大写十六进制前缀同样可用（大小写不敏感）

    运行（在 fleet_file.py 所在目录下）：
      python3 -m unittest discover -s tests -v
    或 python3 tests/test_fleet_file_sha_prefix.py

    注意：基线 fleet_file.py 在导入时读同目录的 relay-key.txt /
    chovy-agent-token.txt；本测试若在该目录找不到这两个文件，会把
    fleet_file.py 拷进临时目录并写入仅供测试的占位密钥再导入，不动真凭证。
    """

    HERE = Path(__file__).resolve()
    ROOT = HERE.parent.parent


    def _load_fleet_file():
        """导入待测 fleet_file.py；缺凭证文件时用临时目录 + 占位密钥导入。"""
        src = ROOT / "fleet_file.py"
        key = ROOT / "relay-key.txt"
        tok = ROOT / "chovy-agent-token.txt"
        if key.exists() and tok.exists():
            load_dir = ROOT
        else:
            tmp = Path(tempfile.mkdtemp(prefix="fleet_file_515_"))
            shutil.copy(src, tmp / "fleet_file.py")
            (tmp / "relay-key.txt").write_text("dummy-key-for-test",
                                                encoding="utf-8")
            (tmp / "chovy-agent-token.txt").write_text("dummy-token-for-test",
                                                       encoding="utf-8")
            load_dir = tmp
        spec = importlib.util.spec_from_file_location(
            "fleet_file_under_test", load_dir / "fleet_file.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    fleet_file = _load_fleet_file()

    DECODED = b"#!/usr/bin/env python3\nprint('hello \xe4\xb8\xad\xe6\x96\x87')\n"
    B64_TEXT = base64.b64encode(DECODED).decode()
    # 列表 sha：所存文本（base64 文本本身）的 sha256；与解码后字节 sha 不同。
    B64_LIST_SHA = hashlib.sha256(B64_TEXT.encode("utf-8")).hexdigest()
    DECODED_SHA = hashlib.sha256(DECODED).hexdigest()

    RAW_MD = "# 评审报告\n\n中文内容：原始文本原样取回。\n"
    RAW_MD_SHA = hashlib.sha256(RAW_MD.encode("utf-8")).hexdigest()


    def text_sha(text):
        return hashlib.sha256(text.encode("utf-8")).hexdigest()


    class FakeBus:
        """按 path 分发 workspace_get_file / workspace_list_files 的假中转。

        files: {path: text}；列表 sha256 默认即 text 的 UTF-8 sha256，
        可用 list_shas 按路径覆盖（用于构造前缀多义等固定夹具）。
        """

        def __init__(self, files, list_shas=None):
            self.files = dict(files)
            self.list_shas = dict(list_shas or {})
            self.calls = []

        def __call__(self, name, args, timeout=120):
            self.calls.append((name, dict(args)))
            if name == "workspace_list_files":
                return {"files": [
                    {"path": p,
                     "bytes": len(t.encode("utf-8")),
                     "sha256": self.list_shas.get(
                         p, hashlib.sha256(t.encode("utf-8")).hexdigest()),
                     "updatedBy": "worker-01",
                     "updatedAt": "2026-12-05T01:00:00.000Z"}
                    for p, t in self.files.items()]}
            if name == "workspace_get_file":
                p = args["path"]
                if p not in self.files:
                    raise AssertionError(f"file not found: {p}")
                return {"path": p, "text": self.files[p],
                        "updatedBy": "worker-01",
                        "updatedAt": "2026-12-05T01:00:00.000Z"}
            raise AssertionError(f"unexpected tool {name}")


    class ShaPrefixTests(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.out = Path(self.tmp.name) / "out.bin"

        def tearDown(self):
            self.tmp.cleanup()

        def run_get(self, fake, path, sha=None):
            with mock.patch.object(fleet_file, "mcp", fake):
                out_buf, err_buf = io.StringIO(), io.StringIO()
                with redirect_stdout(out_buf), redirect_stderr(err_buf):
                    rc = fleet_file.do_get(path, sha, str(self.out))
            return rc, out_buf.getvalue(), err_buf.getvalue()

        def test_list_prefix_8_get_b64_ok(self):
            """1. 列表 sha 前缀 8 位取回 .b64 成功，写盘为解码后字节。"""
            fake = FakeBus({"x.py.b64": B64_TEXT})
            rc, printed, _ = self.run_get(fake, "x.py.b64",
                                          sha=B64_LIST_SHA[:8])
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_bytes(), DECODED)
            self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA)

        def test_list_prefix_16_get_raw_ok(self):
            """2. 列表 sha 前缀 16 位取回原始 .md 成功，内容原样写盘。"""
            fake = FakeBus({"notes.md": RAW_MD})
            rc, printed, _ = self.run_get(fake, "notes.md",
                                          sha=RAW_MD_SHA[:16])
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MD)
            self.assertTrue(json.loads(printed)["raw"])
            self.assertEqual(json.loads(printed)["sha256"], RAW_MD_SHA)

        def test_full_sha_still_explicit_no_list(self):
            """3. 完整 64 位 sha 仍走显式原路（不查列表），取回成功。"""
            fake = FakeBus({"x.py.b64": B64_TEXT})
            rc, printed, _ = self.run_get(fake, "x.py.b64", sha=DECODED_SHA)
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_bytes(), DECODED)
            self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA)
            self.assertEqual([c[0] for c in fake.calls],
                             ["workspace_get_file"])

        def test_ambiguous_prefix_errors_lists_candidates(self):
            """4. 前缀多义报错：列出全部候选，且不写输出文件。"""
            shared_prefix = "ab12cd34"
            fake = FakeBus(
                {"a.py.b64": B64_TEXT, "b.py.b64": B64_TEXT},
                list_shas={
                    "a.py.b64": shared_prefix + "0" * 56,
                    "b.py.b64": shared_prefix + "f" * 56})
            rc, _, err = self.run_get(fake, "a.py.b64", sha=shared_prefix)
            self.assertEqual(rc, 1)
            self.assertFalse(self.out.exists())
            self.assertIn("AMBIGUOUS", err)
            self.assertIn("a.py.b64", err)
            self.assertIn("b.py.b64", err)
            self.assertIn(shared_prefix + "0" * 56, err)
            self.assertIn(shared_prefix + "f" * 56, err)

        def test_no_match_prefix_errors_no_file(self):
            """5. 前缀无匹配报错，且不写输出文件。"""
            prefix = "deadbeef"
            # 夹具自洽：该前缀既不是列表 sha 前缀，也不是内容 sha 前缀。
            self.assertFalse(B64_LIST_SHA.startswith(prefix))
            self.assertFalse(DECODED_SHA.startswith(prefix))
            fake = FakeBus({"x.py.b64": B64_TEXT})
            rc, _, err = self.run_get(fake, "x.py.b64", sha=prefix)
            self.assertEqual(rc, 1)
            self.assertFalse(self.out.exists())
            self.assertIn("NO MATCH", err)
            self.assertIn(prefix, err)

        def test_non_hex_prefix_errors_before_any_call(self):
            """6. 非十六进制前缀报错，且不发起任何中转调用。"""
            fake = FakeBus({"x.py.b64": B64_TEXT})
            rc, _, err = self.run_get(fake, "x.py.b64", sha="e03e24g5")
            self.assertEqual(rc, 1)
            self.assertFalse(self.out.exists())
            self.assertIn("INVALID", err)
            self.assertEqual(fake.calls, [])

        def test_decoded_sha_prefix_8_get_b64_ok(self):
            """7. 解码后文件 sha 前缀 8 位取回 .b64 成功（#509/#510 用法）。"""
            # 前提：该前缀不是列表 sha 的前缀，否则走的是第 1 条分支。
            self.assertFalse(B64_LIST_SHA.startswith(DECODED_SHA[:8]))
            fake = FakeBus({"x.py.b64": B64_TEXT})
            rc, printed, _ = self.run_get(fake, "x.py.b64",
                                          sha=DECODED_SHA[:8])
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_bytes(), DECODED)
            self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA)

        def test_decoded_sha_prefix_16_get_b64_ok(self):
            """8. 解码后文件 sha 前缀 16 位取回 .b64 成功。"""
            self.assertFalse(B64_LIST_SHA.startswith(DECODED_SHA[:16]))
            fake = FakeBus({"x.py.b64": B64_TEXT})
            rc, printed, _ = self.run_get(fake, "x.py.b64",
                                          sha=DECODED_SHA[:16])
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_bytes(), DECODED)
            self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA)

        def test_prefix_matching_other_file_errors(self):
            """9. 前缀唯一匹配的是另一个文件时报错，不取错文件。"""
            fake = FakeBus(
                {"a.py.b64": B64_TEXT, "b.py.b64": B64_TEXT},
                list_shas={
                    "a.py.b64": "c0ffee" + "0" * 58,
                    "b.py.b64": "abcd1234" + "0" * 56})
            rc, _, err = self.run_get(fake, "a.py.b64", sha="abcd1234")
            self.assertEqual(rc, 1)
            self.assertFalse(self.out.exists())
            self.assertIn("b.py.b64", err)
            self.assertIn("not a.py.b64", err)

        def test_uppercase_prefix_ok(self):
            """10. 大写十六进制前缀同样可用（大小写不敏感）。"""
            fake = FakeBus({"x.py.b64": B64_TEXT})
            rc, _, _ = self.run_get(fake, "x.py.b64",
                                    sha=B64_LIST_SHA[:8].upper())
            self.assertEqual(rc, 0)
            self.assertEqual(self.out.read_bytes(), DECODED)
    return locals()
_register('test_fleet_file_sha_prefix', _run_section(_section_test_fleet_file_sha_prefix))

# ===== section: test_fleet_send_arg_guard.py =====
def _section_test_fleet_send_arg_guard():
    """任务 #628：fleet_send.py task 参数防串位测试。

    只测本地解析逻辑：模块从临时目录副本加载（附虚拟密钥文件），
    建任务调用（create_task）与三道守门全部 monkeypatch 掉，
    绝不向 GhostBus 真建任务、绝不联网。

    跑法（在 task-628 目录或任意目录）：
      python3 -m unittest tests.test_fleet_send_arg_guard -v
      python3 tests/test_fleet_send_arg_guard.py
    """

    # 基线模块 import 时用 open(...).read() 读密钥文件（v609 原样），
    # 会触发 ResourceWarning，与本次改动无关，测试输出里屏蔽掉。
    warnings.filterwarnings("ignore", category=ResourceWarning)

    HERE = Path(__file__).resolve().parent
    FLEET_SEND = HERE.parent / "fleet_send.py"


    def load_module():
        """把 fleet_send.py 拷到临时目录（附虚拟密钥文件）再加载，
        避免 import 时读真实 relay-key.txt / chovy-agent-token.txt。"""
        tmp = Path(tempfile.mkdtemp(prefix="fleet628-test-"))
        shutil.copy(FLEET_SEND, tmp / "fleet_send.py")
        (tmp / "relay-key.txt").write_text("dummy-key", encoding="utf-8")
        (tmp / "chovy-agent-token.txt").write_text("dummy-token",
                                                   encoding="utf-8")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test", tmp / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    class ArgGuardTest(unittest.TestCase):
        def setUp(self):
            self.mod = load_module()
            self.calls = []
            # 三道守门一律放行；建任务调用记下来但不真发。
            self.mod.usage_guard = lambda a: (False, {"agent": a})
            self.mod.liveness_guard = lambda a: (False, {"agent": a})
            self.mod.pause_guard = lambda a: (False, {"agent": a})
            self.mod.read_head_seq = lambda: None
            self.mod.append_transcript = lambda r: True
            self.mod.append_dispatch_log = lambda r: True

            def fake_create_task(title, body, assignee, since=None,
                                 transcript=None):
                self.calls.append({"title": title, "body": body,
                                   "assignee": assignee})
                if transcript is not None:
                    transcript["outcome"] = "created"
                    transcript["task_id"] = 7
                    transcript["status"] = "queued"
                return {"id": 7, "status": "queued"}

            self.mod.create_task = fake_create_task

        def run_main(self, argv):
            """跑 main，返回 (exit_code, stdout)。exit_code 为 None 表示正常返回。"""
            buf = io.StringIO()
            try:
                with contextlib.redirect_stdout(buf):
                    self.mod.main(argv)
                return None, buf.getvalue()
            except SystemExit as ex:
                return ex.code, buf.getvalue()

        def test_title_flag_after_member_rejected(self):
            """--title 在成员名之后：拒绝建任务，exit 非零。"""
            with self.assertRaises(SystemExit) as ctx:
                self.mod.parse_task_args(["worker-01", "--title", "x"])
            self.assertNotEqual(ctx.exception.code, 0)
            code, out = self.run_main(
                ["fleet_send.py", "task", "worker-01", "--title", "x"])
            self.assertNotEqual(code, 0)
            self.assertEqual(self.calls, [])  # 解析阶段即退出，未建任务

        def test_body_flag_after_member_rejected(self):
            """--body 在成员名之后：拒绝建任务，exit 非零。"""
            with self.assertRaises(SystemExit) as ctx:
                self.mod.parse_task_args(
                    ["worker-01", "标题", "--body", "正文"])
            self.assertNotEqual(ctx.exception.code, 0)
            code, out = self.run_main(
                ["fleet_send.py", "task", "worker-01", "标题", "--body", "正文"])
            self.assertNotEqual(code, 0)
            self.assertEqual(self.calls, [])  # 解析阶段即退出，未建任务

        def test_rejection_prints_correct_usage(self):
            """拒绝时打印正确用法：选项必须在成员名之前。"""
            try:
                self.mod.parse_task_args(["worker-01", "--title", "x"])
            except SystemExit as ex:
                msg = str(ex)
            self.assertIn(
                "fleet_send.py task [--force] [--high-risk] [--deliverables <路径,...>] "
                "[--baseline <共享区 .b64 文件名>] [--local-path <仓库内路径>] "
                "[--refresh-baseline] [--override-reason <文本>] <成员> <标题> <正文>", msg)
            self.assertIn("必须写在成员名之前", msg)

        def test_normal_dispatch_unaffected(self):
            """正常派发不受影响：解析通过，建任务调用拿到正确参数。"""
            force, dlvs, assignee, title, body = self.mod.parse_task_args(
                ["worker-01", "标题", "正文"])
            self.assertEqual((force, dlvs, assignee, title, body),
                             (False, [], "worker-01", "标题", "正文"))
            code, out = self.run_main(
                ["fleet_send.py", "task", "worker-01", "标题", "正文"])
            self.assertIsNone(code)
            self.assertEqual(len(self.calls), 1)
            self.assertEqual(self.calls[0], {"title": "标题", "body": "正文",
                                             "assignee": "worker-01"})

        def test_force_still_works(self):
            """--force 在成员名之前仍可用，且一路传到派发。"""
            force, dlvs, assignee, title, body = self.mod.parse_task_args(
                ["--force", "worker-01", "标题", "正文"])
            self.assertTrue(force)
            code, out = self.run_main(
                ["fleet_send.py", "task", "--force", "worker-01", "标题", "正文"])
            self.assertIsNone(code)
            self.assertEqual(len(self.calls), 1)
            self.assertIn('"forced": true', out)

        def test_deliverables_before_member_still_works(self):
            """--deliverables 在成员名之前仍可用。"""
            force, dlvs, assignee, title, body = self.mod.parse_task_args(
                ["--deliverables", "a.py,b.py", "worker-01", "标题", "正文"])
            self.assertEqual(dlvs, ["a.py", "b.py"])
            self.assertEqual(assignee, "worker-01")

        def test_body_with_dashes_inside_not_blocked(self):
            """正文中间含 -- 不拦截：只拦以 -- 开头的标题/正文。"""
            force, dlvs, assignee, title, body = self.mod.parse_task_args(
                ["worker-01", "标题", "正文 -- 补充"])
            self.assertEqual(body, "正文 -- 补充")
            code, out = self.run_main(
                ["fleet_send.py", "task", "worker-01", "标题", "正文 -- 补充"])
            self.assertIsNone(code)
            self.assertEqual(len(self.calls), 1)

        def test_help_contains_correct_format(self):
            """--help 含正确格式说明：完整用法行 + 选项必须在成员名之前。"""
            for argv in (["fleet_send.py", "--help"],
                         ["fleet_send.py", "task", "--help"]):
                code, out = self.run_main(argv)
                self.assertEqual(code, 0)
                self.assertIn(
                    "fleet_send.py task [--force] [--high-risk] [--deliverables <路径,...>] "
                    "[--baseline <共享区 .b64 文件名>] [--local-path <仓库内路径>] "
                    "[--refresh-baseline] [--override-reason <文本>] <成员> <标题> <正文>", out)
                self.assertIn("必须写在成员名之前", out)
                self.assertEqual(self.calls, [])  # --help 不建任务
    return locals()
_register('test_fleet_send_arg_guard', _run_section(_section_test_fleet_send_arg_guard))

# ===== section: test_fleet_send_baseline_freshness.py =====
def _section_test_fleet_send_baseline_freshness():
    """任务 #659：fleet_send.py 派发基线新鲜度核对测试。

    只测本地逻辑：模块从临时目录副本加载（附虚拟密钥文件），
    三道守门、建任务调用与共享区读写全部 monkeypatch 掉，
    绝不向 GhostBus 真建任务、绝不联网。共享区用内存 dict 桩化。

    跑法（在 task-659 目录）：
      python3 -m unittest tests.test_fleet_send_baseline_freshness -v
      python3 tests/test_fleet_send_baseline_freshness.py
    """

    # 基线模块 import 时用 open(...).read() 读密钥文件（v659 原样），
    # 会触发 ResourceWarning，与本次改动无关，测试输出里屏蔽掉。
    warnings.filterwarnings("ignore", category=ResourceWarning)

    HERE = Path(__file__).resolve().parent
    FLEET_SEND = HERE.parent / "fleet_send.py"


    def load_module():
        """把 fleet_send.py 拷到临时目录（附虚拟密钥文件）再加载，
        避免 import 时读真实 relay-key.txt / chovy-agent-token.txt。"""
        tmp = Path(tempfile.mkdtemp(prefix="fleet659-test-"))
        shutil.copy(FLEET_SEND, tmp / "fleet_send.py")
        (tmp / "relay-key.txt").write_text("dummy-key", encoding="utf-8")
        (tmp / "chovy-agent-token.txt").write_text("dummy-token",
                                                   encoding="utf-8")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test", tmp / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    def sha256_hex(data):
        return hashlib.sha256(data).hexdigest()


    class BaselineFreshnessTest(unittest.TestCase):
        def setUp(self):
            self.mod = load_module()
            self.calls = []          # 记下建任务调用（应为 0 或 1 次）
            self.puts = []           # 记下共享区写回（基线名，b64 文本）
            self.shared = {}         # 桩化的共享区：基线名 → b64 文本
            # 三道守门一律放行；建任务调用记下来但不真发。
            self.mod.usage_guard = lambda a: (False, {"agent": a})
            self.mod.liveness_guard = lambda a: (False, {"agent": a})
            self.mod.pause_guard = lambda a: (False, {"agent": a})
            self.mod.read_head_seq = lambda: None
            self.mod.append_transcript = lambda r: True
            self.mod.append_dispatch_log = lambda r: True

            def fake_create_task(title, body, assignee, since=None,
                                 transcript=None):
                self.calls.append({"title": title, "body": body,
                                   "assignee": assignee})
                return {"id": 123, "status": "queued"}

            self.mod.create_task = fake_create_task
            self.mod.read_shared_baseline = lambda name: self.shared[name]
            self.mod.put_shared_baseline = self._fake_put
            # 工作树根：放一份“仓库当前版”本地文件。
            self.work_root = Path(tempfile.mkdtemp(prefix="fleet659-work-"))
            self.local_bytes = b"print('some_tool v3, fixed')\n"
            (self.work_root / "some_tool.py").write_bytes(self.local_bytes)
            self.local_sha = sha256_hex(self.local_bytes)
            self.baseline_name = "some_tool-v3.py.b64"
            self.old_bytes = b"print('some_tool v2, stale')\n"
            self.old_sha = sha256_hex(self.old_bytes)
            self._old_cwd = os.getcwd()
            os.chdir(self.work_root)

        def _fake_put(self, name, b64_text):
            self.puts.append((name, b64_text))
            self.shared[name] = b64_text
            return {"path": name}

        def tearDown(self):
            os.chdir(self._old_cwd)

        def _run_main(self, argv):
            """跑 main()，返回 (exit_code_or_None, stdout, stderr)。
            exit_code 为 None 表示正常返回（派发成功）。"""
            out, err = io.StringIO(), io.StringIO()
            code = None
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    self.mod.main(argv)
                except SystemExit as ex:
                    code = ex.code if isinstance(ex.code, int) else 1
            return code, out.getvalue(), err.getvalue()

        # ---- 纯函数与参数解析 ----

        def test_baseline_local_name_strips_version_marker(self):
            self.assertEqual(
                self.mod.baseline_local_name("fleet_send-v659.py.b64"),
                "fleet_send.py")
            self.assertEqual(
                self.mod.baseline_local_name("fleet_send.py.b64"),
                "fleet_send.py")
            self.assertEqual(
                self.mod.baseline_local_name("run_tests-v651.py.b64"),
                "run_tests.py")
            self.assertEqual(
                self.mod.baseline_local_name("tools/some_tool-v3.py.b64"),
                "tools/some_tool.py")

        def test_parse_baseline_and_refresh_options(self):
            parsed = self.mod.parse_task_args(
                ["--baseline", "some_tool-v3.py.b64", "--refresh-baseline",
                 "worker-01", "标题", "正文"])
            # 5 元组解包保持与旧测试兼容。
            force, dlvs, assignee, title, body = parsed
            self.assertFalse(force)
            self.assertEqual(dlvs, [])
            self.assertEqual(assignee, "worker-01")
            self.assertEqual(title, "标题")
            self.assertEqual(body, "正文")
            self.assertEqual(parsed.baseline, "some_tool-v3.py.b64")
            self.assertTrue(parsed.refresh_baseline)
            # --baseline= 形式同样接受。
            parsed2 = self.mod.parse_task_args(
                ["--baseline=some_tool-v3.py.b64", "worker-01", "标题", "正文"])
            self.assertEqual(parsed2.baseline, "some_tool-v3.py.b64")
            self.assertFalse(parsed2.refresh_baseline)
            # 不带 --baseline 时两属性为默认值。
            parsed3 = self.mod.parse_task_args(["worker-01", "标题", "正文"])
            self.assertIsNone(parsed3.baseline)
            self.assertFalse(parsed3.refresh_baseline)

        def test_refresh_without_baseline_rejected(self):
            with self.assertRaises(SystemExit) as ctx:
                self.mod.parse_task_args(
                    ["--refresh-baseline", "worker-01", "标题", "正文"])
            self.assertNotEqual(ctx.exception.code, 0)

        # ---- 验收①：基线滞后时派发被拦、不建任务、提示写明两边 sha ----

        def test_stale_baseline_blocks_exit_7_no_task_created(self):
            self.shared[self.baseline_name] = base64.b64encode(
                self.old_bytes).decode("ascii")
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--baseline", self.baseline_name,
                 "worker-01", "some_tool 修复", "正文"])
            self.assertEqual(code, 7)
            self.assertEqual(self.calls, [])          # 未建任务
            self.assertEqual(self.puts, [])           # 未写回共享区
            self.assertIn(self.old_sha, out)          # 共享区基线 sha
            self.assertIn(self.local_sha, out)        # 仓库当前 sha
            self.assertIn(self.old_sha, err)
            self.assertIn(self.local_sha, err)

        def test_stale_baseline_not_bypassed_by_force(self):
            # --force 不越过基线新鲜度核对（#659 设计点：防的正是
            # 滞后基线被原样部署；--force 对既有守门的语义不动）。
            self.shared[self.baseline_name] = base64.b64encode(
                self.old_bytes).decode("ascii")
            code, _out, _err = self._run_main(
                ["fleet_send.py", "task", "--force", "--baseline",
                 self.baseline_name, "worker-01", "some_tool 修复", "正文"])
            self.assertEqual(code, 7)
            self.assertEqual(self.calls, [])

        # ---- 验收②：基线新鲜时正常派发 ----

        def test_fresh_baseline_dispatches_normally(self):
            self.shared[self.baseline_name] = base64.b64encode(
                self.local_bytes).decode("ascii")
            code, out, _err = self._run_main(
                ["fleet_send.py", "task", "--baseline", self.baseline_name,
                 "worker-01", "some_tool 修复", "正文"])
            self.assertIsNone(code)                  # 正常返回，未抛退出码
            self.assertEqual(len(self.calls), 1)      # 建出一个任务
            self.assertEqual(self.calls[0]["assignee"], "worker-01")
            self.assertEqual(self.puts, [])           # 未重放，不写共享区
            self.assertIn(self.local_sha, out)        # 成功输出带基线信息

        # ---- 验收③：--refresh-baseline 重放后 sha 与仓库一致 ----

        def test_refresh_baseline_replays_then_dispatches(self):
            self.shared[self.baseline_name] = base64.b64encode(
                self.old_bytes).decode("ascii")
            code, _out, _err = self._run_main(
                ["fleet_send.py", "task", "--baseline", self.baseline_name,
                 "--refresh-baseline", "worker-01", "some_tool 修复", "正文"])
            self.assertIsNone(code)
            self.assertEqual(len(self.calls), 1)
            self.assertEqual(len(self.puts), 1)
            put_name, put_b64 = self.puts[0]
            self.assertEqual(put_name, self.baseline_name)
            # 重放进共享区的正是仓库当前版：解码后 sha 与仓库一致。
            replayed = base64.b64decode(put_b64)
            self.assertEqual(replayed, self.local_bytes)
            self.assertEqual(sha256_hex(replayed), self.local_sha)
            self.assertEqual(
                sha256_hex(base64.b64decode(self.shared[self.baseline_name])),
                self.local_sha)

        # ---- fail closed：基线读不到时不建任务 ----

        def test_unreadable_baseline_fail_closed(self):
            # 共享区无此基线文件：拒绝建任务（exit 1），不走到派发。
            code, _out, _err = self._run_main(
                ["fleet_send.py", "task", "--baseline", self.baseline_name,
                 "worker-01", "some_tool 修复", "正文"])
            self.assertEqual(code, 1)
            self.assertEqual(self.calls, [])
    return locals()
_register('test_fleet_send_baseline_freshness', _run_section(_section_test_fleet_send_baseline_freshness))

# ===== section: test_fleet_send_baseline_local_path.py =====
def _section_test_fleet_send_baseline_local_path():
    """任务 #665：fleet_send.py 基线本地路径解析测试——子路径基线名、
    --local-path 与裸名多候选按内容消歧。

    只测本地逻辑：模块从临时目录副本加载（附虚拟密钥文件），
    三道守门、建任务调用与共享区读写全部 monkeypatch 掉，
    绝不向 GhostBus 真建任务、绝不联网。共享区用内存 dict 桩化。

    场景夹具（复现 #663 事故）：工作树根有 server.mjs（12 月 3 日
    旧夹具），console/server.mjs 为现行版；共享区基线内容即现行
    版。旧版行为会把裸名 server-v72.mjs.b64 映射到仓库根旧夹具
    误判滞后 exit 7；新版应按内容消歧到 console/server.mjs。

    跑法（在 task-665 目录）：
      python3 tests/test_fleet_send_baseline_local_path.py
      python3 -m unittest tests.test_fleet_send_baseline_local_path -v
    """

    # 基线模块 import 时用 open(...).read() 读密钥文件（v665 原样），
    # 会触发 ResourceWarning，与本次改动无关，测试输出里屏蔽掉。
    warnings.filterwarnings("ignore", category=ResourceWarning)

    HERE = Path(__file__).resolve().parent
    FLEET_SEND = HERE.parent / "fleet_send.py"


    def load_module():
        """把 fleet_send.py 拷到临时目录（附虚拟密钥文件）再加载，
        避免 import 时读真实 relay-key.txt / chovy-agent-token.txt。"""
        tmp = Path(tempfile.mkdtemp(prefix="fleet665-test-"))
        shutil.copy(FLEET_SEND, tmp / "fleet_send.py")
        (tmp / "relay-key.txt").write_text("dummy-key", encoding="utf-8")
        (tmp / "chovy-agent-token.txt").write_text("dummy-token",
                                                   encoding="utf-8")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test", tmp / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    def sha256_hex(data):
        return hashlib.sha256(data).hexdigest()


    def b64(data):
        return base64.b64encode(data).decode("ascii")


    class BaselineLocalPathTest(unittest.TestCase):
        def setUp(self):
            self.mod = load_module()
            self.calls = []          # 记下建任务调用（应为 0 或 1 次）
            self.puts = []           # 记下共享区写回（基线名，b64 文本）
            self.shared = {}         # 桩化的共享区：基线名 → b64 文本
            # 三道守门一律放行；建任务调用记下来但不真发。
            self.mod.usage_guard = lambda a: (False, {"agent": a})
            self.mod.liveness_guard = lambda a: (False, {"agent": a})
            self.mod.pause_guard = lambda a: (False, {"agent": a})
            self.mod.read_head_seq = lambda: None
            self.mod.append_transcript = lambda r: True
            self.mod.append_dispatch_log = lambda r: True

            def fake_create_task(title, body, assignee, since=None,
                                 transcript=None):
                self.calls.append({"title": title, "body": body,
                                   "assignee": assignee})
                return {"id": 123, "status": "queued"}

            self.mod.create_task = fake_create_task
            self.mod.read_shared_baseline = lambda name: self.shared[name]
            self.mod.put_shared_baseline = self._fake_put
            # 工作树：仓库根旧夹具 + console/ 现行版（#663 事故场景）。
            self.work_root = Path(tempfile.mkdtemp(prefix="fleet665-work-"))
            self.root_old = b"// server.mjs Dec 3 old fixture\n"
            self.console_current = b"// console server.mjs v72 current\n"
            self.console_old = b"// console server.mjs v71 stale\n"
            (self.work_root / "server.mjs").write_bytes(self.root_old)
            (self.work_root / "console").mkdir()
            (self.work_root / "console" / "server.mjs").write_bytes(
                self.console_current)
            self.root_sha = sha256_hex(self.root_old)
            self.console_sha = sha256_hex(self.console_current)
            self.console_old_sha = sha256_hex(self.console_old)
            self.bare_name = "server-v72.mjs.b64"
            self.subpath_name = "console/server-v72.mjs.b64"
            self._old_cwd = os.getcwd()
            os.chdir(self.work_root)

        def _fake_put(self, name, b64_text):
            self.puts.append((name, b64_text))
            self.shared[name] = b64_text
            return {"path": name}

        def tearDown(self):
            os.chdir(self._old_cwd)

        def _run_main(self, argv):
            """跑 main()，返回 (exit_code_or_None, stdout, stderr)。
            exit_code 为 None 表示正常返回（派发成功）。"""
            out, err = io.StringIO(), io.StringIO()
            code = None
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    self.mod.main(argv)
                except SystemExit as ex:
                    code = ex.code if isinstance(ex.code, int) else 1
            return code, out.getvalue(), err.getvalue()

        def _dispatch(self, *extra):
            return self._run_main(
                ["fleet_send.py", "task", *extra,
                 "worker-01", "console 服务端小修", "正文"])

        # ---- 纯函数：候选查找与消歧 ----

        def test_find_candidates_lists_root_and_console(self):
            cands = self.mod.find_baseline_candidates(
                "server.mjs", str(self.work_root))
            self.assertEqual(cands, ["server.mjs", "console/server.mjs"])

        def test_resolve_bare_name_matches_console_by_content(self):
            local = self.mod.resolve_baseline_local_path(
                self.bare_name, str(self.work_root),
                baseline_bytes=self.console_current)
            self.assertEqual(local, "console/server.mjs")

        def test_resolve_bare_name_matches_root_when_root_is_baseline(self):
            # 基线内容即仓库根旧夹具时，对应的是根文件本身（内容定
            # 胜负，不是“根文件一律禁用”）。
            local = self.mod.resolve_baseline_local_path(
                self.bare_name, str(self.work_root),
                baseline_bytes=self.root_old)
            self.assertEqual(local, "server.mjs")

        def test_resolve_subpath_name_uses_subpath(self):
            local = self.mod.resolve_baseline_local_path(
                self.subpath_name, str(self.work_root),
                baseline_bytes=self.console_current)
            self.assertEqual(local, "console/server.mjs")

        def test_resolve_ambiguous_no_match_raises_with_candidates(self):
            with self.assertRaises(self.mod.AmbiguousBaselineError) as ctx:
                self.mod.resolve_baseline_local_path(
                    self.bare_name, str(self.work_root),
                    baseline_bytes=self.console_old)
            paths = [c["path"] for c in ctx.exception.candidates]
            self.assertEqual(paths, ["server.mjs", "console/server.mjs"])

        # ---- 验收①：裸名按内容消歧到 console/，正常派发 ----

        def test_bare_name_dispatches_against_console_current(self):
            self.shared[self.bare_name] = b64(self.console_current)
            code, out, _err = self._dispatch("--baseline", self.bare_name)
            self.assertIsNone(code)
            self.assertEqual(len(self.calls), 1)
            self.assertIn(self.console_sha, out)
            # 回报的本地文件是 console/ 现行版，不是仓库根旧夹具。
            self.assertIn("console/server.mjs", out)
            self.assertNotIn(self.root_sha, out)

        # ---- 验收①（子路径形式）：基线名带 console/ 前缀 ----

        def test_subpath_baseline_dispatches(self):
            self.shared[self.subpath_name] = b64(self.console_current)
            code, out, _err = self._dispatch("--baseline", self.subpath_name)
            self.assertIsNone(code)
            self.assertEqual(len(self.calls), 1)
            self.assertIn("console/server.mjs", out)
            self.assertIn(self.console_sha, out)

        # ---- 验收③：--local-path 显式路径核对通过 ----

        def test_local_path_explicit_dispatches(self):
            self.shared[self.bare_name] = b64(self.console_current)
            code, out, _err = self._dispatch(
                "--baseline", self.bare_name,
                "--local-path", "console/server.mjs")
            self.assertIsNone(code)
            self.assertEqual(len(self.calls), 1)
            self.assertIn("console/server.mjs", out)

        def test_local_path_is_authoritative_over_content_match(self):
            # 显式 --local-path 指向仓库根旧夹具时，即使 console/
            # 有与基线一致的内容，也以显式路径为准 → 滞后 exit 7。
            self.shared[self.bare_name] = b64(self.console_current)
            code, _out, _err = self._dispatch(
                "--baseline", self.bare_name,
                "--local-path", "server.mjs")
            self.assertEqual(code, 7)
            self.assertEqual(self.calls, [])

        # ---- 验收④：滞后基线仍 exit 7、不建任务 ----

        def test_stale_baseline_single_candidate_exit_7(self):
            # 单候选工作树：只有仓库根一份 server.mjs，且与基线不一致。
            single = Path(tempfile.mkdtemp(prefix="fleet665-single-"))
            stale_local = b"// server.mjs local newer\n"
            (single / "server.mjs").write_bytes(stale_local)
            os.chdir(single)
            try:
                self.shared[self.bare_name] = b64(self.console_old)
                code, out, _err = self._dispatch("--baseline", self.bare_name)
            finally:
                os.chdir(self.work_root)
            self.assertEqual(code, 7)
            self.assertEqual(self.calls, [])
            self.assertEqual(self.puts, [])
            self.assertIn(self.console_old_sha, out)
            self.assertIn(sha256_hex(stale_local), out)

        def test_stale_baseline_multi_candidate_exit_7_lists_candidates(self):
            # 多候选、无一与基线一致：按滞后 exit 7，info 列出候选，
            # 不把仓库根旧夹具当成 console 文件的基线。
            self.shared[self.bare_name] = b64(self.console_old)
            code, out, err = self._dispatch("--baseline", self.bare_name)
            self.assertEqual(code, 7)
            self.assertEqual(self.calls, [])
            self.assertIn(self.console_old_sha, out)
            self.assertIn("server.mjs", out)
            self.assertIn("console/server.mjs", out)
            self.assertIn(self.root_sha, out)
            self.assertIn(self.console_sha, out)

        # ---- 重放：绝不把仓库根旧夹具重放进版本化基线 ----

        def test_refresh_bare_multi_candidate_no_match_fail_closed(self):
            self.shared[self.bare_name] = b64(self.console_old)
            code, _out, err = self._dispatch(
                "--baseline", self.bare_name, "--refresh-baseline")
            self.assertEqual(code, 1)       # fail closed，不是 exit 7
            self.assertEqual(self.calls, [])
            self.assertEqual(self.puts, [])  # 未重放任何内容
            self.assertIn("console/server-v72.mjs", err)

        def test_refresh_bare_name_content_match_replays_console(self):
            # 共享区基线已是现行版：裸名按内容定位到 console/，重放
            # 的正是 console/ 现行版（不是仓库根旧夹具）。
            self.shared[self.bare_name] = b64(self.console_current)
            code, _out, _err = self._dispatch(
                "--baseline", self.bare_name, "--refresh-baseline")
            self.assertIsNone(code)
            self.assertEqual(len(self.calls), 1)
            self.assertEqual(len(self.puts), 1)
            put_name, put_b64 = self.puts[0]
            self.assertEqual(put_name, self.bare_name)
            self.assertEqual(base64.b64decode(put_b64), self.console_current)

        def test_refresh_subpath_replays_console_file(self):
            self.shared[self.subpath_name] = b64(self.console_old)
            code, _out, _err = self._dispatch(
                "--baseline", self.subpath_name, "--refresh-baseline")
            self.assertIsNone(code)
            self.assertEqual(len(self.calls), 1)
            self.assertEqual(len(self.puts), 1)
            put_name, put_b64 = self.puts[0]
            self.assertEqual(put_name, self.subpath_name)
            self.assertEqual(base64.b64decode(put_b64), self.console_current)
            self.assertEqual(
                sha256_hex(base64.b64decode(self.shared[self.subpath_name])),
                self.console_sha)

        def test_refresh_local_path_replays_explicit_file(self):
            self.shared[self.bare_name] = b64(self.console_old)
            code, _out, _err = self._dispatch(
                "--baseline", self.bare_name,
                "--local-path", "console/server.mjs", "--refresh-baseline")
            self.assertIsNone(code)
            self.assertEqual(len(self.calls), 1)
            self.assertEqual(len(self.puts), 1)
            self.assertEqual(base64.b64decode(self.puts[0][1]),
                             self.console_current)

        # ---- 参数解析：--local-path ----

        def test_parse_local_path_forms(self):
            parsed = self.mod.parse_task_args(
                ["--baseline", self.bare_name,
                 "--local-path", "console/server.mjs",
                 "worker-01", "标题", "正文"])
            force, dlvs, assignee, title, body = parsed
            self.assertFalse(force)
            self.assertEqual(assignee, "worker-01")
            self.assertEqual(parsed.baseline, self.bare_name)
            self.assertEqual(parsed.local_path, "console/server.mjs")
            self.assertFalse(parsed.refresh_baseline)
            parsed2 = self.mod.parse_task_args(
                ["--baseline", self.bare_name,
                 "--local-path=console/server.mjs",
                 "worker-01", "标题", "正文"])
            self.assertEqual(parsed2.local_path, "console/server.mjs")
            parsed3 = self.mod.parse_task_args(
                ["--baseline", self.bare_name, "worker-01", "标题", "正文"])
            self.assertIsNone(parsed3.local_path)

        def test_local_path_without_baseline_rejected(self):
            with self.assertRaises(SystemExit) as ctx:
                self.mod.parse_task_args(
                    ["--local-path", "console/server.mjs",
                     "worker-01", "标题", "正文"])
            self.assertNotEqual(ctx.exception.code, 0)

        def test_local_path_escaping_repo_rejected(self):
            for bad in ("../server.mjs", "/abs/server.mjs",
                        "console/../../server.mjs"):
                with self.assertRaises(SystemExit) as ctx:
                    self.mod.parse_task_args(
                        ["--baseline", self.bare_name,
                         "--local-path", bad,
                         "worker-01", "标题", "正文"])
                self.assertNotEqual(ctx.exception.code, 0)
    return locals()
_register('test_fleet_send_baseline_local_path', _run_section(_section_test_fleet_send_baseline_local_path))

# ===== section: test_fleet_send_check_topic.py =====
def _section_test_fleet_send_check_topic():
    """test_fleet_send_check_topic.py — 任务 #718 --check-topic 干跑预检测试。

    覆盖 fleet_send.py 新增的 --check-topic <标题> 模式：只跑主题查重
    两路（仓库脚本 + 近 30 天任务），打印命中清单与放行／拦截判定，
    不建任务、不走用量／在岗／停派守门、不写中转、不写本地日志。
    运行：python3 tests/test_fleet_send_check_topic.py（在 task-718 目录下）
    或 python3 -m unittest discover -s tests -p 'test_fleet_send_check_topic.py'。
    只用标准库；mcp 与三道守门均打桩，不联网、不读真实密钥文件
    （被测脚本拷进临时目录，配打桩 relay-key.txt / chovy-agent-token.txt）、
    工作树用空临时目录模拟。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent

    _MODULE_TMPDIR = None


    def _load_fleet_send():
        global _MODULE_TMPDIR
        _MODULE_TMPDIR = tempfile.mkdtemp(prefix="fleet_send_check_topic_mod_")
        root = Path(_MODULE_TMPDIR)
        shutil.copy(WORK / "fleet_send.py", root / "fleet_send.py")
        (root / "relay-key.txt").write_text("test-relay-key\n")
        (root / "chovy-agent-token.txt").write_text("test-chovy-token\n")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_check_topic_under_test", root / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    def tearDownModule():
        if _MODULE_TMPDIR:
            shutil.rmtree(_MODULE_TMPDIR, ignore_errors=True)


    fleet_send = _load_fleet_send()

    TITLE_701 = "UI：总览页告警摘要区只留最高等级＋计数，其余折叠"
    TITLE_705 = "性能：控制台增量刷新（/api/state 差量或 SSE）"
    TITLE_NEW_PERF = "任务列表渲染虚拟滚动"
    TITLE_693_STYLE = "UI：成员卡用量行显示数据时间与过期标记"

    # 共享区文件名夹具：含 #701 的折叠测试、若干 console-* 文件、一个
    # 无关文件。文件名 token 即查重的仓库一路输入。
    SHARED_FIXTURE = {
        "tests/test_console_alert_summary_collapse.mjs",
        "console-overview-slim.html",
        "console-alert-history.html",
        "console-member-detail.html",
        "server-v81.mjs",
        "usage_weekly_report.py",
    }


    def _recent_fixture():
        """近 30 天任务夹具：#701、#588（折叠）、#705、#693 风格。"""
        now = datetime.now(timezone.utc)
        stamp = (now - timedelta(days=1)).isoformat().replace("+00:00", "Z")
        return [
            {"id": 701, "title": TITLE_701, "status": "done",
             "createdAt": stamp},
            {"id": 588, "title": "收件箱重复消息折叠", "status": "done",
             "createdAt": stamp},
            {"id": 705, "title": TITLE_705, "status": "done",
             "createdAt": stamp},
            {"id": 693, "title": "UI：成员卡用量行", "status": "done",
             "createdAt": stamp},
        ]


    class CheckTopicTestCase(unittest.TestCase):
        """--check-topic 干跑的 main 层测试：mcp 打桩、cwd 用空临时目录。"""

        def setUp(self):
            self._tmp = tempfile.TemporaryDirectory()
            self.root = Path(self._tmp.name)
            self._old_cwd = os.getcwd()
            os.chdir(self.root)
            self.mcp_calls = []
            self._orig_mcp = fleet_send.mcp
            self._orig_usage = fleet_send.usage_guard
            self._orig_live = fleet_send.liveness_guard
            self._orig_pause = fleet_send.pause_guard
            self._orig_create = fleet_send.create_task
            self.fail_mcp = False

            def _stub_mcp(name, args, timeout=30):
                self.mcp_calls.append(name)
                if self.fail_mcp:
                    raise RuntimeError("stub mcp down")
                if name == "workspace_list_files":
                    return {"files": [{"path": p} for p in SHARED_FIXTURE]}
                if name == "bus_list_tasks":
                    return {"tasks": _recent_fixture()}
                raise AssertionError(f"dry run must not call mcp {name!r}")

            fleet_send.mcp = _stub_mcp
            fleet_send.usage_guard = self._forbid("usage_guard")
            fleet_send.liveness_guard = self._forbid("liveness_guard")
            fleet_send.pause_guard = self._forbid("pause_guard")
            fleet_send.create_task = self._forbid("create_task")

        def tearDown(self):
            fleet_send.mcp = self._orig_mcp
            fleet_send.usage_guard = self._orig_usage
            fleet_send.liveness_guard = self._orig_live
            fleet_send.pause_guard = self._orig_pause
            fleet_send.create_task = self._orig_create
            os.chdir(self._old_cwd)
            self._tmp.cleanup()

        @staticmethod
        def _forbid(name):
            def _guard(*args, **kwargs):
                raise AssertionError(f"dry run must not call {name}")
            return _guard

        def _run(self, argv):
            """跑 main(argv)，返回 (exit_code, stdout_json, stderr_text)。"""
            out, err = io.StringIO(), io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    fleet_send.main(argv)
                except SystemExit as ex:
                    code = ex.code
                else:
                    code = 0
            text = out.getvalue().strip()
            data = json.loads(text) if text.startswith("{") else None
            return code, data, err.getvalue()

        def test_701_title_blocked_lists_hits(self):
            code, data, err = self._run(
                ["fleet_send.py", "--check-topic", TITLE_701])
            self.assertEqual(code, 6)
            self.assertEqual(data["verdict"], "block")
            self.assertEqual(data["verdict_zh"], "拦截")
            repo_paths = [h["path"] for h in data["repo_hits"]]
            self.assertIn("tests/test_console_alert_summary_collapse.mjs",
                          repo_paths)
            self.assertTrue(all("collapse" in h["matched"]
                                for h in data["repo_hits"]))
            task_ids = [h["id"] for h in data["task_hits"]]
            self.assertIn(701, task_ids)
            self.assertIn(588, task_ids)
            self.assertIn("拦截", err)
            self.assertIn("未建任务", err)

        def test_new_performance_title_allowed(self):
            # #705 同款（控制台性能类新主题）：仓库与任务两路均无命中。
            code, data, err = self._run(
                ["fleet_send.py", "--check-topic", TITLE_NEW_PERF])
            self.assertEqual(code, 0)
            self.assertEqual(data["verdict"], "allow")
            self.assertEqual(data["verdict_zh"], "放行")
            self.assertEqual(data["repo_hits"], [])
            self.assertEqual(data["task_hits"], [])
            self.assertIn("放行", err)

        def test_exact_duplicate_title_blocked(self):
            # 真实重复标题（#705 原标题）：任务一路命中 #705 自身（核心词
            # 增量刷/差量/性能/state/api/sse），仓库一路无命中——夹具里的
            # console-* 文件只含通用词 console（#724 起 console/控制台为
            # 通用词，只含通用词的匹配不构成命中），拦截靠任务一路成立。
            code, data, err = self._run(
                ["fleet_send.py", "--check-topic", TITLE_705])
            self.assertEqual(code, 6)
            self.assertEqual(data["verdict"], "block")
            task_ids = [h["id"] for h in data["task_hits"]]
            self.assertIn(705, task_ids)
            self.assertEqual(data["repo_hits"], [])
            self.assertNotIn("console-alert-history.html",
                             [h["path"] for h in data["repo_hits"]])
            self.assertNotIn("console-overview-slim.html",
                             [h["path"] for h in data["repo_hits"]])

        def test_dry_run_makes_no_writes_or_gates(self):
            code, data, err = self._run(
                ["fleet_send.py", "--check-topic", TITLE_NEW_PERF])
            self.assertEqual(code, 0)
            # 只调两路读接口，不调建任务／发消息；三道守门与建任务
            # 被打桩成“调用即失败”，能跑通即证明干跑没走它们。
            self.assertEqual(sorted(set(self.mcp_calls)),
                             ["bus_list_tasks", "workspace_list_files"])
            self.assertFalse((self.root / "dispatch-transcript.jsonl").exists())
            self.assertFalse((self.root / "dispatch-log.jsonl").exists())
            self.assertEqual(list(self.root.iterdir()), [])

        def test_read_failure_fail_closed(self):
            self.fail_mcp = True
            code, data, err = self._run(
                ["fleet_send.py", "--check-topic", TITLE_701])
            self.assertEqual(code, 1)
            self.assertEqual(data["verdict"], "error")
            self.assertIn("error", data)

        def test_no_topic_terms_allows(self):
            # 只有停用词的标题提不出主题词，无命中即放行。
            code, data, err = self._run(["fleet_send.py", "--check-topic", "测试"])
            self.assertEqual(code, 0)
            self.assertEqual(data["verdict"], "allow")
            self.assertEqual(data["topic_terms"], [])

        def test_generic_only_allows(self):
            # 只含通用词的标题（#693 同款）：不构成命中，放行，但
            # generic_only 记下放行候选数。
            code, data, err = self._run(
                ["fleet_send.py", "--check-topic", TITLE_693_STYLE])
            self.assertEqual(code, 0)
            self.assertEqual(data["verdict"], "allow")
            self.assertEqual(data["repo_hits"], [])
            self.assertEqual(data["task_hits"], [])
            self.assertGreater(data["generic_only"]["task_count"], 0)

        def test_missing_title_usage_error(self):
            code, data, err = self._run(["fleet_send.py", "--check-topic"])
            self.assertEqual(code, 2)
            self.assertIsNone(data)
            self.assertIn("--check-topic", err)

        def test_equals_form(self):
            code, data, err = self._run(
                ["fleet_send.py", f"--check-topic={TITLE_NEW_PERF}"])
            self.assertEqual(code, 0)
            self.assertEqual(data["verdict"], "allow")
            self.assertEqual(data["check_topic"], TITLE_NEW_PERF)
    return locals()
_register('test_fleet_send_check_topic', _run_section(_section_test_fleet_send_check_topic))

# ===== section: test_fleet_send_dispatch_log.py =====
def _section_test_fleet_send_dispatch_log():
    """test_fleet_send_dispatch_log.py — 任务 #609 派发调用全链路日志测试。

    覆盖 fleet_send.py 任务 #609 的改动：每次走到建任务一步的派发
    调用追加一条记录进本地 dispatch-log.jsonl（仓库根，不入库，
    .gitignore 补一行忽略规则），与 dispatch-transcript.jsonl 并行
    写同一条记录（复用同一条清洗+追加写入路径）。记录在 #590 字段
    基础上新增 guards（三道守门返回信息）与 exit_code（派发调用
    最终退出码）。守门拦截的调用仍不写日志（沿用 #590 行为）。
    运行：在 task-609 目录下 python3 tests/test_fleet_send_dispatch_log.py，
    或 python3 -m unittest discover -s tests -p 'test_fleet_send_dispatch_log.py'。
    只用标准库；mcp、三道守门、headSeq 读取均打桩，不联网、不读真
    实令牌（密钥用临时目录里的打桩文件）、不动现网文件；time.sleep
    打桩，不真睡。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent
    TITLE = "派发全链路日志演练标题"


    def _load_fleet_send(tmpdir):
        """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
        模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
        shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
        (tmpdir / "relay-key.txt").write_text("test-bus-key")
        (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test_609", tmpdir / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    def _iso(dt):
        return dt.isoformat().replace("+00:00", "Z")


    class DispatchLogTestBase(unittest.TestCase):
        def setUp(self):
            self.tmp = Path(tempfile.mkdtemp(prefix="fleet609-"))
            self.fleet_send = _load_fleet_send(self.tmp)
            self.work = self.tmp / "worktree"
            self.work.mkdir()
            self._old_cwd = os.getcwd()
            os.chdir(self.work)
            self.dispatch_log = self.tmp / "dispatch-log.jsonl"
            self.transcript_file = self.tmp / "dispatch-transcript.jsonl"
            self._old_dispatch_env = os.environ.get("FLEET_DISPATCH_LOG_FILE")
            self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
            os.environ["FLEET_DISPATCH_LOG_FILE"] = str(self.dispatch_log)
            os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)
            self.created = []          # bus_create_task 收到过的调用参数
            self.create_mode = "ok"    # ok | timeout
            self.list_plan = ["ok"]    # 每次 bus_list_tasks 的行为：ok | boom
            self.list_calls = 0
            self.sleep_calls = []      # time.sleep 收到过的秒数
            self.tasks = []            # bus_list_tasks 返回的任务表
            self.headseq_plan = []     # read_head_seq 依次返回的值
            self.headseq_calls = 0
            self._orig = {}
            for name in ("usage_guard", "liveness_guard", "pause_guard",
                         "list_shared_files", "mcp", "time", "read_head_seq"):
                self._orig[name] = getattr(self.fleet_send, name)
            self.fleet_send.usage_guard = lambda a: (
                False, {"agent": a, "week_pct": 10, "pause_at_pct": 95,
                        "asof": "2026-12-07"})
            self.fleet_send.liveness_guard = lambda a: (
                False, {"agent": a, "silent_seconds": 42})
            self.fleet_send.pause_guard = lambda a: (
                False, {"agent": a, "dispatchPaused": False})
            self.fleet_send.list_shared_files = lambda: set()
            self.fleet_send.mcp = self._fake_mcp
            self.fleet_send.read_head_seq = self._fake_head_seq
            fake_time = types.SimpleNamespace(sleep=self._fake_sleep)
            self.fleet_send.time = fake_time

        def tearDown(self):
            for name, fn in self._orig.items():
                setattr(self.fleet_send, name, fn)
            if self._old_dispatch_env is None:
                os.environ.pop("FLEET_DISPATCH_LOG_FILE", None)
            else:
                os.environ["FLEET_DISPATCH_LOG_FILE"] = self._old_dispatch_env
            if self._old_transcript_env is None:
                os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
            else:
                os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
            os.chdir(self._old_cwd)
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _fake_sleep(self, seconds):
            self.sleep_calls.append(seconds)

        def _fake_head_seq(self):
            self.headseq_calls += 1
            if self.headseq_calls <= len(self.headseq_plan):
                return self.headseq_plan[self.headseq_calls - 1]
            return self.headseq_plan[-1] if self.headseq_plan else None

        def _fake_mcp(self, name, args, timeout=30):
            if name == "bus_list_tasks":
                self.list_calls += 1
                mode = (self.list_plan[self.list_calls - 1]
                        if self.list_calls <= len(self.list_plan)
                        else self.list_plan[-1])
                if mode == "boom":
                    raise RuntimeError("bus down")
                return {"tasks": list(self.tasks)}
            if name == "bus_create_task":
                self.created.append(args)
                if self.create_mode == "timeout":
                    raise TimeoutError("timed out")
                return {"id": 999, "title": args.get("title"),
                        "status": "queued", "assignee": args.get("assignee")}
            raise AssertionError(f"unexpected mcp call: {name}")

        def _run_main(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            code = 0
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    self.fleet_send.main(argv)
                except SystemExit as ex:
                    code = ex.code or 0
            return code, out.getvalue(), err.getvalue()

        def _argv(self, title=TITLE, body="正文"):
            return ["fleet_send.py", "task", "worker-02", title, body]

        def _task_now(self, task_id, title, offset_s=0, status="queued",
                      assignee="worker-02"):
            created = (datetime.now(timezone.utc)
                       + timedelta(seconds=offset_s))
            return {"id": task_id, "title": title, "status": status,
                    "assignee": assignee, "createdAt": _iso(created)}

        def _records(self, path):
            if not path.exists():
                return []
            return [json.loads(line) for line in
                    path.read_text(encoding="utf-8").splitlines()
                    if line.strip()]


    class TestDispatchLogRecords(DispatchLogTestBase):
        def test_success_writes_complete_row(self):
            # 验收 1：成功建任务记完整行——开始时间、成员、标题、守门
            # 结果、任务号/原始响应、读回确认结果、退出码、前后 headSeq。
            self.headseq_plan = [100, 101]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            records = self._records(self.dispatch_log)
            self.assertEqual(len(records), 1, "一次派发恰好一条记录")
            rec = records[0]
            self.assertIn("T", rec["at"], "at 为 UTC ISO 时间")
            self.assertEqual(rec["args"]["assignee"], "worker-02")
            self.assertEqual(rec["args"]["title"], TITLE)
            self.assertEqual(rec["guards"]["usage_guard"]["week_pct"], 10)
            self.assertEqual(rec["guards"]["liveness_guard"]["silent_seconds"], 42)
            self.assertFalse(rec["guards"]["pause_guard"]["dispatchPaused"])
            self.assertEqual(rec["exit_code"], 0)
            self.assertEqual(rec["outcome"], "created")
            self.assertEqual(rec["task_id"], 999)
            self.assertEqual(rec["status"], "queued")
            self.assertEqual(rec["create_response"]["id"], 999)
            self.assertIsNone(rec["dispatch_error"])
            self.assertEqual(rec["confirm_attempts"], [])
            self.assertEqual(rec["head_seq_before"], 100)
            self.assertEqual(rec["head_seq_after"], 101)

        def test_timeout_then_readback_records_row(self):
            # 验收 2：超时后读回确认记行——读回各次尝试、已建出任务号、
            # 超时原文、退出码 0（不重复建任务）。
            self.create_mode = "timeout"
            self.list_plan = ["boom", "ok"]
            self.tasks = [self._task_now(701, TITLE, offset_s=0)]
            self.headseq_plan = [200, 201]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1, "只建一次任务，不重复建")
            records = self._records(self.dispatch_log)
            self.assertEqual(len(records), 1)
            rec = records[0]
            self.assertEqual(rec["outcome"], "timeout_confirmed")
            self.assertEqual(rec["task_id"], 701)
            self.assertEqual(rec["exit_code"], 0)
            self.assertIn("timed out", rec["dispatch_error"])
            self.assertEqual(len(rec["confirm_attempts"]), 2)
            self.assertFalse(rec["confirm_attempts"][0]["ok"])
            self.assertTrue(rec["confirm_attempts"][1]["ok"])
            self.assertEqual(rec["confirm_attempts"][1]["found_task_id"], 701)
            self.assertEqual(rec["guards"]["usage_guard"]["week_pct"], 10)

        def test_response_lost_still_has_row(self):
            # 验收 3：响应丢失场景仍有行可查——超时且读回未发现任务，
            # exit 1，但日志行已落盘，凭 dispatch_error / outcome /
            # confirm_attempts 可定位丢在哪一步（建任务调用超时、
            # 读回确认无匹配）。
            self.create_mode = "timeout"
            self.list_plan = ["ok"]
            self.tasks = []
            self.headseq_plan = [300, 301]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 1, out + err)
            records = self._records(self.dispatch_log)
            self.assertEqual(len(records), 1, "响应丢失也要留一行可查")
            rec = records[0]
            self.assertEqual(rec["outcome"], "not_created")
            self.assertIsNone(rec["task_id"])
            self.assertEqual(rec["exit_code"], 1)
            self.assertIn("timed out", rec["dispatch_error"])
            self.assertEqual(len(rec["confirm_attempts"]), 1)
            self.assertTrue(rec["confirm_attempts"][0]["ok"])
            self.assertIsNone(rec["confirm_attempts"][0]["found_task_id"])

        def test_readback_failure_row_has_manual_hint_and_exit_1(self):
            # 验收 3 补充：两次读回都失败，行里有人工核对提示与 exit 1。
            self.create_mode = "timeout"
            self.list_plan = ["boom", "boom"]
            self.headseq_plan = [310, 311]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 1, out + err)
            records = self._records(self.dispatch_log)
            self.assertEqual(len(records), 1)
            rec = records[0]
            self.assertEqual(rec["outcome"], "confirm_failed")
            self.assertEqual(rec["exit_code"], 1)
            self.assertIn("请人工核对", rec["manual_check_hint"])

        def test_token_values_never_enter_dispatch_log(self):
            # 验收 4：日志不含令牌值——标题/正文里夹带令牌原文也被清洗。
            # #1887: lazy secrets (#1557) renamed KEY/TOK to _KEY/_TOK
            # behind _secrets(); stub values still come from tmp files.
            bus_key, chovy_token = self.fleet_send._secrets()
            self.headseq_plan = [400, 401]
            sneaky_title = f"演练标题 {chovy_token}"
            sneaky_body = f"正文夹带 {bus_key} 与 {chovy_token}"
            code, out, err = self._run_main(self._argv(sneaky_title, sneaky_body))
            self.assertEqual(code, 0, out + err)
            raw = self.dispatch_log.read_text(encoding="utf-8")
            self.assertNotIn(bus_key, raw, "bus-key 原文不得进日志")
            self.assertNotIn(chovy_token, raw, "chovy token 原文不得进日志")
            self.assertIn("[REDACTED]", raw)
            rec = self._records(self.dispatch_log)[0]
            self.assertNotIn(chovy_token, rec["args"]["title"])
            self.assertNotIn(bus_key, rec["args"]["body"])
            self.assertEqual(rec["exit_code"], 0)

        def test_dispatch_log_and_transcript_same_record(self):
            # 并行选择：同一条记录同时写进 dispatch-log 与 transcript，
            # 内容一致；.gitignore 两行各补一次、不重复。
            self.headseq_plan = [500, 501]
            code, _, _ = self._run_main(self._argv())
            self.assertEqual(code, 0)
            log_records = self._records(self.dispatch_log)
            transcript_records = self._records(self.transcript_file)
            self.assertEqual(len(log_records), 1)
            self.assertEqual(log_records, transcript_records,
                             "并行两文件应为同一条记录")
            gitignore = self.tmp / ".gitignore"
            self.assertTrue(gitignore.exists())
            lines = gitignore.read_text(encoding="utf-8").splitlines()
            self.assertEqual(lines.count("dispatch-log.jsonl"), 1)
            self.assertEqual(lines.count("dispatch-transcript.jsonl"), 1)
            code, _, _ = self._run_main(self._argv("第二条演练标题", "正文二"))
            self.assertEqual(code, 0)
            lines = gitignore.read_text(encoding="utf-8").splitlines()
            self.assertEqual(lines.count("dispatch-log.jsonl"), 1,
                             "第二次派发不重复补行")
            self.assertEqual(len(self._records(self.dispatch_log)), 2,
                             "记录追加，不覆盖")
    return locals()
_register('test_fleet_send_dispatch_log', _run_section(_section_test_fleet_send_dispatch_log))

# ===== section: test_fleet_send_dupcheck.py =====
def _section_test_fleet_send_dupcheck():
    """test_fleet_send_dupcheck.py — 任务 #465 派发前查重测试，任务 #556 改线。

    覆盖现行 fleet_send.py 的 --deliverables 查重（位置参数 CLI 不变）：
    check_deliverables 纯函数照旧测（工作树已存在、共享区已存在含 .b64 名、
    不存在放行、多项混合）；main 层按现行 CLI（task 子命令）打桩
    bus_create_task（经 mcp）与三道守门；另加三项回归：用量守门 exit 3、
    在岗预检 exit 4、停派守门 exit 5 各按原行为触发。
    任务 #556：用量守门改线（80% 只告警，95% 才停派）——TestUsageGuard
    直接测真的 usage_guard：79%/80%/94% 放行、95%/96% 拦截、pause_at_pct
    缺失缺省 95、用量文件缺失/无记录时跳过守门。
    任务 #598：v590 的 main() 在 --deliverables 时做主题查重（#571），
    经 list_recent_tasks 调 bus_list_tasks——两处 _fake_mcp 补该桩；
    main() 层测试把 FLEET_TRANSCRIPT_FILE 指到临时文件，打桩派发
    不写真实日志。
    运行：python3 tests/test_fleet_send_dupcheck.py（在 work-465 目录下）
    或 python3 -m unittest discover -s tests -p 'test_fleet_send_dupcheck.py'。
    只用标准库；mcp、三道守门、list_shared_files 均打桩，不联网、
    不读真实密钥文件（被测脚本拷进临时目录，配打桩 relay-key.txt /
    chovy-agent-token.txt）、工作树用临时目录模拟。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent

    _MODULE_TMPDIR = None


    def _load_fleet_send():
        global _MODULE_TMPDIR
        _MODULE_TMPDIR = tempfile.mkdtemp(prefix="fleet_send_test_mod_")
        root = Path(_MODULE_TMPDIR)
        shutil.copy(WORK / "fleet_send.py", root / "fleet_send.py")
        (root / "relay-key.txt").write_text("test-relay-key\n")
        (root / "chovy-agent-token.txt").write_text("test-chovy-token\n")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test", root / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    def tearDownModule():
        if _MODULE_TMPDIR:
            shutil.rmtree(_MODULE_TMPDIR, ignore_errors=True)


    fleet_send = _load_fleet_send()


    class TestCheckDeliverables(unittest.TestCase):
        """纯函数 check_deliverables 的直接覆盖（取 #464 的实现思路）。"""

        def setUp(self):
            self._tmp = tempfile.TemporaryDirectory()
            self.root = Path(self._tmp.name)
            (self.root / "tests").mkdir()
            (self.root / "tests" / "test_watch2.py").write_text("# 已存在\n")

        def tearDown(self):
            self._tmp.cleanup()

        def test_worktree_existing(self):
            existing = fleet_send.check_deliverables(
                ["tests/test_watch2.py"], str(self.root), set())
            self.assertEqual(existing, [("tests/test_watch2.py", "工作树")])

        def test_shared_existing_exact(self):
            existing = fleet_send.check_deliverables(
                ["tests/test_x.py"], str(self.root),
                {"tests/test_x.py", "other.py"})
            self.assertEqual(existing, [("tests/test_x.py", "共享区")])

        def test_shared_existing_b64_name(self):
            # 共享区常以 .b64 名存放 base64 文本，也算同名已存在。
            existing = fleet_send.check_deliverables(
                ["tests/test_x.py"], str(self.root),
                {"tests/test_x.py.b64"})
            self.assertEqual(existing, [("tests/test_x.py", "共享区")])

        def test_not_existing_anywhere(self):
            existing = fleet_send.check_deliverables(
                ["tests/test_new.py", "scripts/y.py"], str(self.root),
                {"tests/test_other.py"})
            self.assertEqual(existing, [])

        def test_mixed_reports_only_existing(self):
            existing = fleet_send.check_deliverables(
                ["tests/test_watch2.py", "tests/test_new.py",
                 "scripts/y.py"], str(self.root),
                {"scripts/y.py.b64"})
            self.assertEqual(existing, [("tests/test_watch2.py", "工作树"),
                                        ("scripts/y.py", "共享区")])


    class TestMainDupCheck(unittest.TestCase):
        """经 main() 覆盖端到端行为：退出码、不建任务、--force、旧用法、
        三道守门回归、共享区列表失败 fail closed。"""

        def setUp(self):
            self._tmp = tempfile.TemporaryDirectory()
            self.root = Path(self._tmp.name)
            self._old_cwd = os.getcwd()
            os.chdir(self.root)
            (self.root / "tests").mkdir()
            (self.root / "tests" / "test_watch2.py").write_text("# 已存在\n")
            self.calls = []
            self.shared = set()
            self.list_calls = 0
            self.tasks = []            # bus_list_tasks 返回的任务表
            # 任务 #598：派发日志改道临时文件，打桩派发不写真实日志。
            self.transcript_file = self.root / "dispatch-transcript.jsonl"
            self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
            os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)
            self._orig_usage = fleet_send.usage_guard
            self._orig_live = fleet_send.liveness_guard
            self._orig_pause = fleet_send.pause_guard
            self._orig_mcp = fleet_send.mcp
            self._orig_list = fleet_send.list_shared_files
            fleet_send.usage_guard = lambda a: (False, {"agent": a})
            fleet_send.liveness_guard = lambda a: (False, {"agent": a})
            fleet_send.pause_guard = lambda a: (False, {"agent": a})
            fleet_send.mcp = self._fake_mcp
            fleet_send.list_shared_files = self._fake_list_shared

        def tearDown(self):
            fleet_send.usage_guard = self._orig_usage
            fleet_send.liveness_guard = self._orig_live
            fleet_send.pause_guard = self._orig_pause
            fleet_send.mcp = self._orig_mcp
            fleet_send.list_shared_files = self._orig_list
            if self._old_transcript_env is None:
                os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
            else:
                os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
            os.chdir(self._old_cwd)
            self._tmp.cleanup()

        def _fake_mcp(self, name, args, timeout=30):
            # 任务 #598：v590 的 main() 在 --deliverables 时做主题查重，
            # 经 list_recent_tasks 调 bus_list_tasks；打桩返回空表。
            if name == "bus_list_tasks":
                return {"tasks": list(self.tasks)}
            assert name == "bus_create_task", name
            self.calls.append(dict(args))
            return {"id": 888}

        def _fake_list_shared(self):
            self.list_calls += 1
            return set(self.shared)

        def _run(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    fleet_send.main(argv)
                    code = 0
                except SystemExit as ex:
                    code = ex.code if isinstance(ex.code, int) else 1
            return code, out.getvalue(), err.getvalue()

        def _task(self, extra):
            return ["fleet_send.py", "task"] + extra + [
                "worker-01", "写测试", "正文"]

        def test_worktree_existing_rejected_exit_6(self):
            code, out, err = self._run(self._task(
                ["--deliverables", "tests/test_watch2.py"]))
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.calls, [])
            self.assertIn("tests/test_watch2.py", err)
            self.assertIn("工作树", err)

        def test_shared_existing_b64_rejected_exit_6(self):
            self.shared = {"tests/test_x.py.b64"}
            code, out, err = self._run(self._task(
                ["--deliverables", "tests/test_x.py"]))
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.calls, [])
            self.assertIn("tests/test_x.py", err)
            self.assertIn("共享区", err)

        def test_not_existing_allowed(self):
            code, out, err = self._run(self._task(
                ["--deliverables", "tests/test_new.py,scripts/y.py"]))
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.calls), 1)
            self.assertEqual(self.calls[0]["assignee"], "worker-01")
            self.assertEqual(self.calls[0]["title"], "写测试")
            self.assertEqual(self.calls[0]["body"], "正文")
            self.assertIn("888", out)
            self.assertEqual(self.list_calls, 1)

        def test_force_bypasses_dupcheck(self):
            self.shared = {"tests/test_x.py"}
            for extra in (
                    ["--force", "--deliverables",
                     "tests/test_watch2.py,tests/test_x.py"],
                    ["--deliverables",
                     "tests/test_watch2.py,tests/test_x.py", "--force"]):
                self.calls.clear()
                self.list_calls = 0
                code, out, err = self._run(self._task(extra))
                self.assertEqual(code, 0, extra + [out + err])
                self.assertEqual(len(self.calls), 1)
                self.assertEqual(self.list_calls, 0)

        def test_deliverables_equals_form(self):
            self.shared = {"tests/test_x.py.b64"}
            code, out, err = self._run(self._task(
                ["--deliverables=tests/test_x.py"]))
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.calls, [])

        def test_mixed_list_rejected_lists_only_existing(self):
            self.shared = {"scripts/y.py"}
            code, out, err = self._run(self._task(
                ["--deliverables", "tests/test_watch2.py",
                 "--deliverables", "tests/test_new.py,scripts/y.py"]))
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.calls, [])
            self.assertIn("tests/test_watch2.py", err)
            self.assertIn("scripts/y.py", err)
            self.assertNotIn("tests/test_new.py", err)

        def test_old_usage_unaffected(self):
            # 不传 --deliverables：不查共享区、不拒绝，行为与旧版一致。
            self.shared = {"tests/test_watch2.py"}
            code, out, err = self._run(self._task([]))
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.calls), 1)
            self.assertEqual(self.list_calls, 0)

        def test_usage_guard_exit_3(self):
            fleet_send.usage_guard = lambda a: (
                True, {"agent": a, "week_pct": 96, "pause_at_pct": 95,
                       "reason": "weekly usage at/over pause line"})
            code, out, err = self._run(self._task(
                ["--deliverables", "tests/test_watch2.py"]))
            self.assertEqual(code, 3, out + err)
            self.assertEqual(self.calls, [])
            self.assertEqual(self.list_calls, 0)

        def test_liveness_guard_exit_4(self):
            fleet_send.liveness_guard = lambda a: (
                True, {"agent": a, "silent_seconds": 2000,
                       "reason": "member silent over 30 minutes"})
            code, out, err = self._run(self._task(
                ["--deliverables", "tests/test_watch2.py"]))
            self.assertEqual(code, 4, out + err)
            self.assertEqual(self.calls, [])
            self.assertEqual(self.list_calls, 0)

        def test_pause_guard_exit_5(self):
            fleet_send.pause_guard = lambda a: (
                True, {"agent": a, "dispatchPaused": True,
                       "reason": "member dispatch paused in console"})
            code, out, err = self._run(self._task(
                ["--deliverables", "tests/test_watch2.py"]))
            self.assertEqual(code, 5, out + err)
            self.assertEqual(self.calls, [])
            self.assertEqual(self.list_calls, 0)

        def test_shared_list_failure_fail_closed_exit_1(self):
            fleet_send.list_shared_files = lambda: (_ for _ in ()).throw(
                RuntimeError("workspace_list_files 失败：boom"))
            code, out, err = self._run(self._task(
                ["--deliverables", "tests/test_new.py"]))
            self.assertEqual(code, 1, out + err)
            self.assertEqual(self.calls, [])
            self.assertIn("无法确认共享区文件", out)


    class TestUsageGuard(unittest.TestCase):
        """真的 usage_guard（任务 #556 改线后）：读临时 usage.json，
        停派线取 pause_at_pct（缺省 95），80% 只告警、不拦派活。"""

        def setUp(self):
            self._tmp = tempfile.TemporaryDirectory()
            self.root = Path(self._tmp.name)
            self._orig_usage_file = fleet_send.USAGE_FILE

        def tearDown(self):
            fleet_send.USAGE_FILE = self._orig_usage_file
            self._tmp.cleanup()

        def _write_usage(self, members, alert_at=80, pause_at=95):
            usage = {"members": [
                {"name": name, "week_pct": pct} for name, pct in members]}
            if alert_at is not None:
                usage["alert_at_pct"] = alert_at
            if pause_at is not None:
                usage["pause_at_pct"] = pause_at
            path = self.root / "usage.json"
            path.write_text(json.dumps(usage), encoding="utf-8")
            fleet_send.USAGE_FILE = str(path)

        def _live_down(self):
            raise OSError("live usage unreachable (stub)")

        def _guard(self, pct, **kw):
            # #1887: usage_guard reads live history first (#1218); the
            # local usage.json assertions below are local-fallback spec,
            # so inject live-unreachable instead of depending on live data.
            self._write_usage([("worker-01", pct)], **kw)
            return fleet_send.usage_guard("worker-01",
                                          fetch_live=self._live_down)

        def test_79_pct_allowed(self):
            blocked, info = self._guard(79)
            self.assertFalse(blocked, info)
            self.assertEqual(info["pause_at_pct"], 95)

        def test_80_pct_allowed(self):
            # 任务 #556：80% 只告警，不再拦派活。
            blocked, info = self._guard(80)
            self.assertFalse(blocked, info)
            self.assertEqual(info["pause_at_pct"], 95)

        def test_94_pct_allowed(self):
            blocked, info = self._guard(94)
            self.assertFalse(blocked, info)
            self.assertEqual(info["pause_at_pct"], 95)

        def test_95_pct_blocked(self):
            blocked, info = self._guard(95)
            self.assertTrue(blocked, info)
            self.assertEqual(info["week_pct"], 95)
            self.assertEqual(info["pause_at_pct"], 95)
            self.assertIn("pause line", info["reason"])

        def test_96_pct_blocked(self):
            blocked, info = self._guard(96)
            self.assertTrue(blocked, info)
            self.assertEqual(info["week_pct"], 96)
            self.assertEqual(info["pause_at_pct"], 95)

        def test_missing_pause_defaults_95(self):
            # pause_at_pct 缺失时缺省 95：96% 拦、94% 放行。
            blocked, _ = self._guard(96, pause_at=None)
            self.assertTrue(blocked)
            blocked, _ = self._guard(94, pause_at=None)
            self.assertFalse(blocked)

        def test_missing_file_skips_guard(self):
            fleet_send.USAGE_FILE = str(self.root / "no-such-usage.json")
            blocked, info = fleet_send.usage_guard(
                "worker-01", fetch_live=self._live_down)
            self.assertFalse(blocked, info)
            self.assertIn("warning", info)

        def test_no_record_skips_guard(self):
            self._write_usage([("worker-02", 99)])
            blocked, info = fleet_send.usage_guard(
                "worker-01", fetch_live=self._live_down)
            self.assertFalse(blocked, info)
            self.assertIn("warning", info)

        def test_live_record_overrides_local_file(self):
            # #1887 spec: live history is the source of truth; a stale
            # local file must neither block nor unblock against live.
            from datetime import datetime, timedelta, timezone
            fresh = (datetime.now(timezone.utc)
                     - timedelta(minutes=5)).isoformat()
            self._write_usage([("worker-01", 10)])
            blocked, info = fleet_send.usage_guard(
                "worker-01",
                fetch_live=lambda: [{"member": "worker-01",
                                     "week_pct": 95, "asof": fresh}])
            self.assertTrue(blocked, info)
            self.assertEqual(info["source"], "live")
            self._write_usage([("worker-01", 99)])
            blocked, info = fleet_send.usage_guard(
                "worker-01",
                fetch_live=lambda: [{"member": "worker-01",
                                     "week_pct": 10, "asof": fresh}])
            self.assertFalse(blocked, info)
            self.assertEqual(info["source"], "live")

        def test_stale_live_record_does_not_block(self):
            # #1887 negative boundary: live data over 1h old is stale
            # and must not block dispatch, even at/over the pause line.
            from datetime import datetime, timedelta, timezone
            stale = (datetime.now(timezone.utc)
                     - timedelta(hours=2)).isoformat()
            blocked, info = fleet_send.usage_guard(
                "worker-01",
                fetch_live=lambda: [{"member": "worker-01",
                                     "week_pct": 99, "asof": stale}])
            self.assertFalse(blocked, info)
            self.assertTrue(info.get("stale"), info)
            self.assertIn("warning", info)


    class TestMainTitleStillWorks(unittest.TestCase):
        """main() 里标题截断（#363）不受查重改动影响。"""

        def setUp(self):
            self._tmp = tempfile.TemporaryDirectory()
            self.root = Path(self._tmp.name)
            self._old_cwd = os.getcwd()
            os.chdir(self.root)
            self.calls = []
            self.tasks = []            # bus_list_tasks 返回的任务表
            # 任务 #598：派发日志改道临时文件，打桩派发不写真实日志。
            self.transcript_file = self.root / "dispatch-transcript.jsonl"
            self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
            os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)
            self._orig_usage = fleet_send.usage_guard
            self._orig_live = fleet_send.liveness_guard
            self._orig_pause = fleet_send.pause_guard
            self._orig_mcp = fleet_send.mcp
            self._orig_list = fleet_send.list_shared_files
            fleet_send.usage_guard = lambda a: (False, {"agent": a})
            fleet_send.liveness_guard = lambda a: (False, {"agent": a})
            fleet_send.pause_guard = lambda a: (False, {"agent": a})
            fleet_send.mcp = self._fake_mcp
            fleet_send.list_shared_files = lambda: set()

        def tearDown(self):
            fleet_send.usage_guard = self._orig_usage
            fleet_send.liveness_guard = self._orig_live
            fleet_send.pause_guard = self._orig_pause
            fleet_send.mcp = self._orig_mcp
            fleet_send.list_shared_files = self._orig_list
            if self._old_transcript_env is None:
                os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
            else:
                os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
            os.chdir(self._old_cwd)
            self._tmp.cleanup()

        def _fake_mcp(self, name, args, timeout=30):
            # 任务 #598：v590 的 main() 在 --deliverables 时做主题查重，
            # 经 list_recent_tasks 调 bus_list_tasks；打桩返回空表。
            if name == "bus_list_tasks":
                return {"tasks": list(self.tasks)}
            assert name == "bus_create_task", name
            self.calls.append(dict(args))
            return {"id": 777}

        def _run(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    fleet_send.main(argv)
                    code = 0
                except SystemExit as ex:
                    code = ex.code if isinstance(ex.code, int) else 1
            return code, out.getvalue(), err.getvalue()

        def test_long_title_truncated_after_dupcheck(self):
            long_title = "标" * 301
            code, out, err = self._run(
                ["fleet_send.py", "task", "--deliverables", "tests/test_new.py",
                 "worker-01", long_title, "原正文"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.calls), 1)
            self.assertEqual(len(self.calls[0]["title"]), 300)
            self.assertTrue(
                self.calls[0]["body"].startswith(f"完整标题：{long_title}\n\n"))
            self.assertTrue(self.calls[0]["body"].endswith("原正文"))
            self.assertIn("警告", out)

        def test_short_title_unchanged(self):
            code, out, err = self._run(
                ["fleet_send.py", "task", "worker-01", "短标题", "原正文"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.calls), 1)
            self.assertEqual(self.calls[0]["title"], "短标题")
            self.assertEqual(self.calls[0]["body"], "原正文")
            self.assertNotIn("警告", out)
    return locals()
_register('test_fleet_send_dupcheck', _run_section(_section_test_fleet_send_dupcheck))

# ===== section: test_fleet_send_force_override.py =====
def _section_test_fleet_send_force_override():
    """test_fleet_send_force_override.py — 任务 #749 --force 越过审计记录测试。

    覆盖 fleet_send.py 新增的 --override-reason 与越过记录：
    (a) --force 建任务成功后 fleet_send_overrides.jsonl 多一行且字段齐全，
        stdout 打印同一条记录（JSON 单行）；
    (b) 同一标题再次 --check-topic 被拦时提示已有越过记录，判定与 exit 码不变；
    (c) 无记录的标题不提示；
    (d) 既有查重行为不变（不带 --force 的重复仍拦 exit 6、--force 越过 exit 0、
        --check-topic 放行 exit 0／拦截 exit 6、标题截断不受影响）。
    另覆盖：未传 --override-reason 时 reason 记空字符串；= 形式可用；
    非 --force 派发不写记录；理由里夹带令牌原文时文件与 stdout 均不含令牌。
    运行：python3 tests/test_fleet_send_force_override.py（在 task-749
    目录下）或 python3 -m unittest discover -s tests -p
    'test_fleet_send_force_override.py'。只用标准库；mcp 与三道守门均
    打桩，不联网、不读真实密钥文件（被测脚本拷进临时目录，配打桩
    relay-key.txt / chovy-agent-token.txt）、工作树用临时目录模拟；
    派发日志与越过记录均改道临时文件，不写真实仓库文件。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent

    # 命中夹具：标题「用量周报邮件脚本」在工作树（weekly_usage_report.py）
    # 与近 30 天任务（#567 同标题）两路都有命中（与 #724 测试同款）。
    TITLE = "用量周报邮件脚本"
    REASON = "命中全是周报通用词与旧任务 #567，无审计记录功能本身"


    def _load_fleet_send(tmpdir):
        shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
        (tmpdir / "relay-key.txt").write_text("test-bus-key")
        (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_force_override_under_test", tmpdir / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    class ForceOverrideTestBase(unittest.TestCase):
        def setUp(self):
            self.tmp = Path(tempfile.mkdtemp(prefix="fleet749-"))
            self.fleet_send = _load_fleet_send(self.tmp)
            self.work = self.tmp / "worktree"
            self.work.mkdir()
            (self.work / "weekly_usage_report.py").write_text(
                "#!/usr/bin/env python3\n", encoding="utf-8")
            self._old_cwd = os.getcwd()
            os.chdir(self.work)
            self._old_env = {}
            for key in ("FLEET_TRANSCRIPT_FILE", "FLEET_DISPATCH_LOG_FILE",
                        "FLEET_OVERRIDES_FILE"):
                self._old_env[key] = os.environ.get(key)
                os.environ[key] = str(self.tmp / (key.lower() + ".jsonl"))
            self.overrides_file = Path(os.environ["FLEET_OVERRIDES_FILE"])
            self.created = []
            self._orig = {}
            for name in ("usage_guard", "liveness_guard", "pause_guard",
                         "list_shared_files", "mcp", "read_head_seq"):
                self._orig[name] = getattr(self.fleet_send, name)
            self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
            self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
            self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
            self.fleet_send.list_shared_files = lambda: set()
            self.fleet_send.mcp = self._fake_mcp
            self.fleet_send.read_head_seq = lambda: None
            self.tasks = [(567, TITLE)]

        def tearDown(self):
            for name, fn in self._orig.items():
                setattr(self.fleet_send, name, fn)
            for key, val in self._old_env.items():
                if val is None:
                    os.environ.pop(key, None)
                else:
                    os.environ[key] = val
            os.chdir(self._old_cwd)
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _fake_mcp(self, name, args, timeout=30):
            if name == "bus_list_tasks":
                now = datetime.now(timezone.utc)
                return {"tasks": [
                    {"id": i, "title": t, "status": "done",
                     "createdAt": (now - timedelta(days=1)).isoformat()
                     .replace("+00:00", "Z")}
                    for i, t in self.tasks]}
            if name == "bus_create_task":
                self.created.append(args)
                return {"id": 999, "title": args.get("title")}
            raise AssertionError(f"unexpected mcp call: {name}")

        def _run(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            code = 0
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    self.fleet_send.main(argv)
                except SystemExit as ex:
                    code = ex.code if isinstance(ex.code, int) else 1
            return code, out.getvalue(), err.getvalue()

        def _force_dispatch(self, title=TITLE, reason=None, deliverables=True):
            argv = ["fleet_send.py", "task", "--force"]
            if reason is not None:
                argv += ["--override-reason", reason]
            if deliverables:
                argv += ["--deliverables", "tests/test_new_749.py"]
            argv += ["worker-02", title, "正文"]
            return self._run(argv)

        def _override_lines(self):
            if not self.overrides_file.exists():
                return []
            return [json.loads(line) for line in
                    self.overrides_file.read_text(encoding="utf-8")
                    .splitlines() if line.strip()]


    class TestForceDispatchAppendsRecord(ForceOverrideTestBase):
        """(a) --force 建任务成功后 overrides 文件多一行且字段齐全，
        stdout 打印同一条记录。"""

        def test_record_fields_complete(self):
            code, out, err = self._force_dispatch(reason=REASON)
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            lines = self._override_lines()
            self.assertEqual(len(lines), 1)
            rec = lines[0]
            self.assertEqual(set(rec), {"at", "title", "repo_hits",
                                        "task_hits", "reason"})
            # at 为 ISO 8601 时间。
            datetime.fromisoformat(rec["at"].replace("Z", "+00:00"))
            self.assertEqual(rec["title"], TITLE)
            self.assertEqual(rec["reason"], REASON)
            repo_paths = [h["path"] for h in rec["repo_hits"]]
            self.assertIn("weekly_usage_report.py", repo_paths)
            for h in rec["repo_hits"]:
                self.assertEqual(set(h), {"path", "where", "matched"})
                self.assertTrue(h["matched"])
            task_ids = [h["id"] for h in rec["task_hits"]]
            self.assertIn(567, task_ids)
            for h in rec["task_hits"]:
                self.assertEqual(set(h), {"id", "title", "matched"})
                self.assertEqual(h["title"], TITLE)
                self.assertTrue(h["matched"])
            # stdout 最后一行就是同一条记录（JSON 单行）。
            stdout_lines = [ln for ln in out.splitlines() if ln.strip()]
            self.assertEqual(json.loads(stdout_lines[-1]), rec)
            self.assertIn("999", out)

        def test_second_force_dispatch_appends_not_overwrites(self):
            self._force_dispatch(reason="第一次越过")
            code, out, err = self._force_dispatch(reason="第二次越过")
            self.assertEqual(code, 0, out + err)
            lines = self._override_lines()
            self.assertEqual(len(lines), 2)
            self.assertEqual(lines[0]["reason"], "第一次越过")
            self.assertEqual(lines[1]["reason"], "第二次越过")

        def test_reason_defaults_to_empty_string(self):
            code, out, err = self._force_dispatch(reason=None)
            self.assertEqual(code, 0, out + err)
            lines = self._override_lines()
            self.assertEqual(len(lines), 1)
            self.assertEqual(lines[0]["reason"], "")

        def test_reason_equals_form(self):
            code, out, err = self._run(
                ["fleet_send.py", "task", "--force",
                 f"--override-reason={REASON}",
                 "--deliverables", "tests/test_new_749.py",
                 "worker-02", TITLE, "正文"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(self._override_lines()[0]["reason"], REASON)

        def test_force_without_deliverables_records_empty_hits(self):
            # 无 --deliverables 时本次派发未跑主题查重：记录仍写，
            # 命中记空列表，不另调中转补查。
            code, out, err = self._force_dispatch(reason=REASON,
                                                  deliverables=False)
            self.assertEqual(code, 0, out + err)
            lines = self._override_lines()
            self.assertEqual(len(lines), 1)
            self.assertEqual(lines[0]["repo_hits"], [])
            self.assertEqual(lines[0]["task_hits"], [])
            self.assertEqual(lines[0]["reason"], REASON)

        def test_non_force_dispatch_writes_no_record(self):
            code, out, err = self._run(
                ["fleet_send.py", "task", "--deliverables",
                 "tests/test_new_749.py", "worker-02",
                 "全新不重复标题", "正文"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(self._override_lines(), [])

        def test_blocked_dispatch_writes_no_record(self):
            # 不带 --force 的重复标题被拦 exit 6，未建任务、不写记录。
            code, out, err = self._run(
                ["fleet_send.py", "task", "--deliverables",
                 "tests/test_new_749.py", "worker-02", TITLE, "正文"])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])
            self.assertEqual(self._override_lines(), [])

        def test_token_in_reason_is_redacted(self):
            code, out, err = self._force_dispatch(
                reason="越过，因为 test-chovy-token 在正文里")
            self.assertEqual(code, 0, out + err)
            rec = self._override_lines()[0]
            self.assertNotIn("test-chovy-token", rec["reason"])
            self.assertIn("[REDACTED]", rec["reason"])
            self.assertNotIn("test-chovy-token", out)
            self.assertNotIn("test-bus-key", out)


    class TestCheckTopicPriorOverrideHint(ForceOverrideTestBase):
        """(b)(c) --check-topic 被拦时提示既有越过记录；无记录不提示；
        提示不改判定与 exit 码。"""

        def test_blocked_title_hints_prior_override(self):
            self._force_dispatch(reason=REASON)
            code, out, err = self._run(
                ["fleet_send.py", "--check-topic", TITLE])
            self.assertEqual(code, 6, out + err)
            data = json.loads(out)
            self.assertEqual(data["verdict"], "block")
            self.assertEqual(data["prior_overrides"]["count"], 1)
            self.assertEqual(data["prior_overrides"]["latest_reason"], REASON)
            self.assertIn("该标题已有 1 条越过记录", err)
            self.assertIn("最近一次", err)
            self.assertIn(REASON, err)

        def test_hint_counts_multiple_and_uses_latest(self):
            self._force_dispatch(reason="第一次越过")
            self._force_dispatch(reason="第二次越过")
            code, out, err = self._run(
                ["fleet_send.py", "--check-topic", TITLE])
            self.assertEqual(code, 6, out + err)
            data = json.loads(out)
            self.assertEqual(data["prior_overrides"]["count"], 2)
            self.assertEqual(data["prior_overrides"]["latest_reason"],
                             "第二次越过")
            self.assertIn("该标题已有 2 条越过记录", err)
            self.assertIn("第二次越过", err)

        def test_no_hint_without_record(self):
            code, out, err = self._run(
                ["fleet_send.py", "--check-topic", TITLE])
            self.assertEqual(code, 6, out + err)
            data = json.loads(out)
            self.assertEqual(data["verdict"], "block")
            self.assertIsNone(data["prior_overrides"])
            # 注意：stderr 原有“近 30 天已有同主题任务”一句，故只断言
            # 特征短语“越过记录”不在输出里。
            self.assertNotIn("越过记录", err)

        def test_allowed_title_with_prior_record_shows_no_hint(self):
            # 同一标题已有记录、但本次查重已无命中（文件与旧任务都撤了）：
            # 放行 exit 0，不提示。
            self._force_dispatch(reason=REASON)
            (self.work / "weekly_usage_report.py").unlink()
            self.tasks = []
            code, out, err = self._run(
                ["fleet_send.py", "--check-topic", TITLE])
            self.assertEqual(code, 0, out + err)
            data = json.loads(out)
            self.assertEqual(data["verdict"], "allow")
            self.assertIsNone(data["prior_overrides"])
            self.assertNotIn("越过记录", err)


    class TestExistingDupcheckStillPasses(ForceOverrideTestBase):
        """(d) 既有查重行为不变：对照 test_fleet_send_dupcheck.py /
        test_fleet_send_topic_dupcheck.py / test_fleet_send_topic_generic2.py
        的关键断言，在改后模块上重跑。"""

        def test_duplicate_without_force_blocked_exit_6(self):
            code, out, err = self._run(
                ["fleet_send.py", "task", "--deliverables",
                 "tests/test_new_749.py", "worker-02", TITLE, "正文"])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])
            self.assertIn("topic_hits", out)

        def test_force_bypasses_topic_check_exit_0(self):
            code, out, err = self._force_dispatch(reason=REASON)
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)

        def test_check_topic_allow_exit_0(self):
            code, out, err = self._run(
                ["fleet_send.py", "--check-topic", "任务列表渲染虚拟滚动"])
            self.assertEqual(code, 0, out + err)
            data = json.loads(out)
            self.assertEqual(data["verdict"], "allow")
            self.assertEqual(data["repo_hits"], [])
            self.assertEqual(data["task_hits"], [])

        def test_check_topic_block_exit_6(self):
            code, out, err = self._run(
                ["fleet_send.py", "--check-topic", TITLE])
            self.assertEqual(code, 6, out + err)
            data = json.loads(out)
            self.assertEqual(data["verdict"], "block")
            self.assertTrue(data["repo_hits"] or data["task_hits"])

        def test_long_title_still_truncated(self):
            long_title = "标" * 301
            code, out, err = self._run(
                ["fleet_send.py", "task", "--deliverables",
                 "tests/test_new_749.py", "worker-01", long_title, "原正文"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertEqual(len(self.created[0]["title"]), 300)
            self.assertTrue(
                self.created[0]["body"].startswith(f"完整标题：{long_title}\n\n"))

        def test_parse_task_args_keeps_5_tuple(self):
            parsed = self.fleet_send.parse_task_args(
                ["--force", "--override-reason", REASON,
                 "worker-01", "标题", "正文"])
            force, dlvs, assignee, title, body = parsed
            self.assertTrue(force)
            self.assertEqual((assignee, title, body),
                             ("worker-01", "标题", "正文"))
            self.assertEqual(parsed.override_reason, REASON)
            parsed2 = self.fleet_send.parse_task_args(
                ["worker-01", "标题", "正文"])
            self.assertEqual(parsed2.override_reason, "")
    return locals()
_register('test_fleet_send_force_override', _run_section(_section_test_fleet_send_force_override))

# ===== section: test_fleet_send_override_stats_964.py =====
def _section_test_fleet_send_override_stats_964():
    """任务 #964：fleet_send.py --override-stats 误拦分类统计测试。

    跑法（新版）：
      python3 -m unittest tests.test_fleet_send_override_stats_964 -v
      或 python3 tests/test_fleet_send_override_stats_964.py
    基线对照：把基线 fleet_send.py 放到临时目录，用
      FLEET_SEND_PATH=<基线 fleet_send.py> python3 tests/test_fleet_send_override_stats_964.py
    基线无 --override-stats 模式与纯函数，至少 4 项失败。

    样本一律用临时 FLEET_OVERRIDES_FILE 构造，不碰真实 overrides 文件；
    凭证环境变量指临时假文件（模块导入时读），不读真实令牌。
    """

    HERE = os.path.dirname(os.path.abspath(__file__))
    FLEET_SEND = os.environ.get(
        "FLEET_SEND_PATH", os.path.join(HERE, "..", "fleet_send.py"))

    _TMP = tempfile.mkdtemp(prefix="override-stats-964-")
    for _name in ("key.txt", "token.txt"):
        with open(os.path.join(_TMP, _name), "w", encoding="utf-8") as _f:
            _f.write("dummy-964-not-a-real-secret\n")
    os.environ["FLEET_BUS_KEY_FILE"] = os.path.join(_TMP, "key.txt")
    os.environ["FLEET_BUS_TOKEN_FILE"] = os.path.join(_TMP, "token.txt")


    def load_module():
        spec = importlib.util.spec_from_file_location(
            "fleet_send_964", os.path.abspath(FLEET_SEND))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    FS = load_module()
    NOW = datetime(2026, 12, 12, 12, 0, 0, tzinfo=timezone.utc)


    def rec(days_ago, title="标题", repo_matched=None, task_matched=None,
            at=None):
        stamp = at if at is not None else (
            NOW - timedelta(days=days_ago)).isoformat().replace("+00:00", "Z")
        return {
            "at": stamp,
            "title": title,
            "repo_hits": ([{"path": "a.py", "where": "工作树",
                            "matched": repo_matched}]
                          if repo_matched is not None else []),
            "task_hits": ([{"id": 1, "title": "旧任务",
                            "matched": task_matched}]
                          if task_matched is not None else []),
            "reason": "测试样本",
        }


    class ClassifyTest(unittest.TestCase):
        def test_generic_terms_are_false_positive(self):
            r = rec(1, repo_matched=["ui", "控制台"], task_matched=["Console"])
            self.assertEqual(FS.classify_override_record(r),
                             FS.GENERIC_FALSE_POSITIVE)

        def test_generic_en_terms_are_false_positive(self):
            # TOPIC_GENERIC_EN 里的 test/bus 也算通用词（大小写不敏感）。
            r = rec(1, repo_matched=["TEST", "bus"])
            self.assertEqual(FS.classify_override_record(r),
                             FS.GENERIC_FALSE_POSITIVE)

        def test_non_generic_term_is_suspected_true_topic(self):
            r = rec(1, repo_matched=["ui"], task_matched=["心跳"])
            self.assertEqual(FS.classify_override_record(r),
                             FS.SUSPECTED_TRUE_TOPIC)

        def test_empty_matched_is_false_positive(self):
            self.assertEqual(FS.classify_override_record(rec(1)),
                             FS.GENERIC_FALSE_POSITIVE)
            r = rec(1, repo_matched=[], task_matched=[])
            self.assertEqual(FS.classify_override_record(r),
                             FS.GENERIC_FALSE_POSITIVE)


    class StatsTest(unittest.TestCase):
        def test_window_filter_seven_days(self):
            records = [rec(1, repo_matched=["ui"]),
                       rec(6, repo_matched=["ui"]),
                       rec(8, repo_matched=["ui"]),
                       rec(30, repo_matched=["心跳"])]
            stats = FS.override_stats(records, days=7, now=NOW)
            self.assertEqual(stats["days"], 7)
            self.assertEqual(stats["total"], 2)
            self.assertEqual(stats["false_positive_count"], 2)
            self.assertEqual(stats["suspected_true_topic_count"], 0)

        def test_top_terms_sort_and_tie_break(self):
            records = [
                rec(1, repo_matched=["ui", "console", "alert"]),
                rec(2, repo_matched=["UI", "console"]),
                rec(3, repo_matched=["ui", "alert", "用量"]),
                # 疑似真同主题的词不进高频误拦词。
                rec(1, repo_matched=["ui", "心跳"]),
            ]
            stats = FS.override_stats(records, days=7, now=NOW)
            self.assertEqual(stats["false_positive_count"], 3)
            self.assertEqual(stats["suspected_true_topic_count"], 1)
            self.assertEqual(
                stats["top_false_positive_terms"],
                [{"term": "ui", "count": 3},
                 {"term": "alert", "count": 2},
                 {"term": "console", "count": 2},
                 {"term": "用量", "count": 1}])

        def test_no_records_zero_output(self):
            stats = FS.override_stats([], days=7, now=NOW)
            self.assertEqual(stats["total"], 0)
            self.assertEqual(stats["false_positive_count"], 0)
            self.assertEqual(stats["suspected_true_topic_count"], 0)
            self.assertEqual(stats["skipped"], 0)
            self.assertEqual(stats["top_false_positive_terms"], [])
            self.assertIsNone(stats["latest_false_positive"])

        def test_bad_at_skipped_and_counted(self):
            records = [rec(1, repo_matched=["ui"]),
                       rec(1, at="不是时间"),
                       {"title": "缺 at", "repo_hits": [], "task_hits": []},
                       rec(1, at="")]
            stats = FS.override_stats(records, days=7, now=NOW)
            self.assertEqual(stats["total"], 1)
            self.assertEqual(stats["skipped"], 3)

        def test_latest_false_positive_and_title_truncation(self):
            long_title = "长" * 120
            records = [rec(3, title="旧误拦", repo_matched=["ui"]),
                       rec(1, title=long_title, repo_matched=["console"]),
                       rec(0, title="真同主题", repo_matched=["心跳"])]
            stats = FS.override_stats(records, days=7, now=NOW)
            latest = stats["latest_false_positive"]
            self.assertEqual(latest["at"], records[1]["at"])
            self.assertLessEqual(len(latest["title"]), 81)
            self.assertTrue(latest["title"].endswith("…"))


    class CliTest(unittest.TestCase):
        def run_cli(self, args, records):
            with tempfile.TemporaryDirectory() as tmp:
                path = os.path.join(tmp, "overrides.jsonl")
                with open(path, "w", encoding="utf-8") as f:
                    for r in records:
                        f.write(json.dumps(r, ensure_ascii=False) + "\n")
                env = dict(os.environ)
                env["FLEET_OVERRIDES_FILE"] = path
                return subprocess.run(
                    [sys.executable, os.path.abspath(FLEET_SEND)] + args,
                    capture_output=True, text=True, env=env, timeout=60)

        def recent(self, title, matched):
            stamp = datetime.now(timezone.utc).isoformat().replace(
                "+00:00", "Z")
            return {"at": stamp, "title": title,
                    "repo_hits": [{"path": "a.py", "where": "工作树",
                                   "matched": matched}],
                    "task_hits": [], "reason": ""}

        def test_cli_json_fields(self):
            proc = self.run_cli(
                ["--override-stats", "--days", "7", "--json"],
                [self.recent("误拦一", ["ui", "console"]),
                 self.recent("真同主题", ["心跳"]),
                 {"at": "坏", "title": "坏 at", "repo_hits": [],
                  "task_hits": []}])
            self.assertEqual(proc.returncode, 0, proc.stderr)
            stats = json.loads(proc.stdout)
            for field in ("days", "total", "false_positive_count",
                          "suspected_true_topic_count", "skipped",
                          "top_false_positive_terms",
                          "latest_false_positive"):
                self.assertIn(field, stats)
            self.assertEqual(stats["days"], 7)
            self.assertEqual(stats["total"], 2)
            self.assertEqual(stats["false_positive_count"], 1)
            self.assertEqual(stats["suspected_true_topic_count"], 1)
            self.assertEqual(stats["skipped"], 1)
            self.assertEqual(stats["latest_false_positive"]["title"], "误拦一")

        def test_cli_human_output_and_no_records(self):
            proc = self.run_cli(["--override-stats"], [])
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertIn("近 7 天", proc.stdout)
            self.assertIn("记录总数：0", proc.stdout)
            self.assertIn("通用词误拦：0", proc.stdout)

        def test_cli_illegal_days_exit_2(self):
            for args in (["--override-stats", "--days", "0"],
                         ["--override-stats", "--days", "-1"],
                         ["--override-stats", "--days", "abc"],
                         ["--override-stats", "--days", "1.5"],
                         ["--override-stats", "--days"],
                         ["--override-stats", "--bogus"]):
                proc = self.run_cli(args, [])
                self.assertEqual(proc.returncode, 2, (args, proc.stdout,
                                                      proc.stderr))
                self.assertIn("--override-stats", proc.stderr)
    return locals()
_register('test_fleet_send_override_stats_964', _run_section(_section_test_fleet_send_override_stats_964))

# ===== section: test_fleet_send_pause_retry.py =====
def _section_test_fleet_send_pause_retry():
    """test_fleet_send_pause_retry.py — 任务 #673 pause_guard 控制台读失败重试一次测试。

    覆盖 fleet_send.py 任务 #673 的改动：pause_guard 读控制台 /api/state
    失败（超时或连接错）时睡 2 秒重试一次，仍失败才按现有口径跳过并记
    warning；重试成功时按正常路径判定停派与否；重试只做一次，不改超时
    值（10 秒）、不改跳过口径；TOPIC_GENERIC_EN 去重后集合内容不变。
    运行：在 task-673 目录下 python3 tests/test_fleet_send_pause_retry.py，
    或 python3 -m unittest discover -s tests -p 'test_fleet_send_pause_retry.py'。
    只用标准库；OPENER 与 time.sleep 均打桩，不联网、不读真实令牌（密钥用
    临时目录里的打桩文件）、不真睡。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent

    EXPECTED_GENERIC_EN = {
        "py", "txt", "md", "js", "mjs", "sh", "html", "json", "yml", "yaml",
        "script", "file", "task", "the", "a", "an",
        "test", "automatic", "bus", "bus_list_tasks",
    }


    def _load_fleet_send(tmpdir):
        """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
        模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
        shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
        (tmpdir / "relay-key.txt").write_text("test-bus-key")
        (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test_673", tmpdir / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    class _FakeResp:
        """OPENER.open 返回的上下文管理器：read() 给出控制台 state 的 JSON。"""

        def __init__(self, state):
            self._payload = json.dumps(state).encode()

        def read(self):
            return self._payload

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False


    class _FakeOpener:
        """按脚本逐次决定 OPENER.open 的行为并记录调用。

        脚本元素：("timeout",) 抛 TimeoutError；("conn",) 抛 URLError；
        ("ok", state) 返回 _FakeResp(state)。"""

        def __init__(self, plan):
            self.plan = list(plan)
            self.calls = []  # 每次 open 收到的 timeout 值

        def open(self, req, timeout=None):
            self.calls.append(timeout)
            kind = self.plan.pop(0)
            if kind[0] == "timeout":
                raise TimeoutError("timed out")
            if kind[0] == "conn":
                raise urllib.error.URLError("connection refused")
            return _FakeResp(kind[1])


    def _state(paused, name="worker-02"):
        return {"agents": [{"name": name, "dispatchPaused": paused}]}


    class PauseRetryTest(unittest.TestCase):
        def setUp(self):
            self.tmp = Path(tempfile.mkdtemp(prefix="fleet673-"))
            self.fleet_send = _load_fleet_send(self.tmp)
            self.sleep_calls = []
            self.fleet_send.time = types.SimpleNamespace(
                sleep=lambda s: self.sleep_calls.append(s))

        def tearDown(self):
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _guard_with(self, plan):
            opener = _FakeOpener(plan)
            self.fleet_send.OPENER = opener
            return opener

        def test_retry_success_blocks_paused_member(self):
            """首次超时后重试成功，停派成员被拦；只睡 2 秒一次、共读两次。"""
            opener = self._guard_with(
                [("timeout",), ("ok", _state(True))])
            blocked, info = self.fleet_send.pause_guard("worker-02")
            self.assertTrue(blocked)
            self.assertEqual(info.get("dispatchPaused"), True)
            self.assertEqual(len(opener.calls), 2)
            self.assertEqual(opener.calls, [10, 10])
            self.assertEqual(self.sleep_calls, [2])

        def test_two_timeouts_skip_with_warning(self):
            """两次都超时：跳过并记 warning，不拦截；只睡 2 秒一次、共读两次。"""
            opener = self._guard_with([("timeout",), ("timeout",)])
            blocked, info = self.fleet_send.pause_guard("worker-02")
            self.assertFalse(blocked)
            self.assertIn("console state unreadable", info.get("warning", ""))
            self.assertIn("pause guard skipped", info.get("warning", ""))
            self.assertIn("timed out", info.get("warning", ""))
            self.assertEqual(len(opener.calls), 2)
            self.assertEqual(self.sleep_calls, [2])

        def test_single_success_allows_unpaused_member(self):
            """正常读一次成功，不停派成员放行；不重试、不睡，超时值仍为 10 秒。"""
            opener = self._guard_with([("ok", _state(False))])
            blocked, info = self.fleet_send.pause_guard("worker-02")
            self.assertFalse(blocked)
            self.assertEqual(info.get("dispatchPaused"), False)
            self.assertEqual(len(opener.calls), 1)
            self.assertEqual(opener.calls, [10])
            self.assertEqual(self.sleep_calls, [])

        def test_single_success_blocks_paused_member(self):
            """停派成员一次读成功即被拦；不重试、不睡。"""
            opener = self._guard_with([("ok", _state(True))])
            blocked, info = self.fleet_send.pause_guard("worker-02")
            self.assertTrue(blocked)
            self.assertEqual(info.get("reason"),
                             "member dispatch paused in console, dispatch blocked")
            self.assertEqual(len(opener.calls), 1)
            self.assertEqual(self.sleep_calls, [])

        def test_retry_only_once(self):
            """重试只做一次：脚本备了三次失败，第三次从未被消费。"""
            opener = self._guard_with(
                [("timeout",), ("timeout",), ("timeout",)])
            blocked, info = self.fleet_send.pause_guard("worker-02")
            self.assertFalse(blocked)
            self.assertIn("pause guard skipped", info.get("warning", ""))
            self.assertEqual(len(opener.calls), 2)
            self.assertEqual(len(opener.plan), 1)
            self.assertEqual(self.sleep_calls, [2])

        def test_connection_error_retried_then_success(self):
            """连接错同样重试一次：重试成功后停派成员被拦。"""
            opener = self._guard_with([("conn",), ("ok", _state(True))])
            blocked, info = self.fleet_send.pause_guard("worker-02")
            self.assertTrue(blocked)
            self.assertEqual(info.get("dispatchPaused"), True)
            self.assertEqual(len(opener.calls), 2)
            self.assertEqual(self.sleep_calls, [2])

        def test_member_missing_warns_without_blocking(self):
            """成员不在控制台列表时只告警、不拦截（既有口径，重构后不变）。"""
            opener = self._guard_with([("ok", {"agents": [
                {"name": "worker-01", "dispatchPaused": True}]})])
            blocked, info = self.fleet_send.pause_guard("worker-02")
            self.assertFalse(blocked)
            self.assertIn("no agent named worker-02", info.get("warning", ""))
            self.assertIn("pause guard skipped", info.get("warning", ""))
            self.assertEqual(len(opener.calls), 1)

        def test_dedup_set_content_unchanged(self):
            """去重后集合内容不变：bus 与 bus_list_tasks 各一项，集合与基线一致。"""
            self.assertEqual(self.fleet_send.TOPIC_GENERIC_EN,
                             EXPECTED_GENERIC_EN)
            self.assertEqual(len(self.fleet_send.TOPIC_GENERIC_EN), 20)
            self.assertIn("bus", self.fleet_send.TOPIC_GENERIC_EN)
            self.assertIn("bus_list_tasks", self.fleet_send.TOPIC_GENERIC_EN)
    return locals()
_register('test_fleet_send_pause_retry', _run_section(_section_test_fleet_send_pause_retry))

# ===== section: test_fleet_send_timeout_confirm.py =====
def _section_test_fleet_send_timeout_confirm():
    """test_fleet_send_timeout_confirm.py — 任务 #573 派发超时自动读回确认测试。

    覆盖 fleet_send.py 新增的派发超时读回确认层：bus_create_task 调用
    超时或响应丢失时，按标题加创建时间窗口读中转任务表确认是否已建出；
    已建出则打印任务号与状态并正常退出（不重复建任务），未建出才报错
    退出；读回本身失败时报错并明确提示人工核对。只动派发调用与超时
    处理，不动用量、在岗、停派、查重四道守门与标题截断。
    任务 #598：派发日志改道临时文件（FLEET_TRANSCRIPT_FILE），打桩派发
    不写真实 dispatch-transcript.jsonl。
    运行：在 task-573 目录下 python3 tests/test_fleet_send_timeout_confirm.py，
    或 python3 -m unittest discover -s tests -p 'test_fleet_send_timeout_confirm.py'。
    只用标准库；mcp 与三道守门均打桩，不联网、不读真实令牌（密钥用
    临时目录里的打桩文件）、不动现网文件。测试按仓库布局跑：用临时
    工作树模拟仓库，不把实时数值写死——main 流程的任务创建时间以
    调用时的当前时间为锚（前后偏移秒数），纯函数测试用固定时间锚。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent
    NOW = datetime(2026, 12, 6, 15, 0, 0, tzinfo=timezone.utc)
    TITLE = "派发超时读回确认演练标题"


    def _load_fleet_send(tmpdir):
        """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
        模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
        shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
        (tmpdir / "relay-key.txt").write_text("test-bus-key")
        (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test_573", tmpdir / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    def _iso(dt):
        return dt.isoformat().replace("+00:00", "Z")


    class TimeoutConfirmTestBase(unittest.TestCase):
        def setUp(self):
            self.tmp = Path(tempfile.mkdtemp(prefix="fleet573-"))
            self.fleet_send = _load_fleet_send(self.tmp)
            self.work = self.tmp / "worktree"
            self.work.mkdir()
            self._old_cwd = os.getcwd()
            os.chdir(self.work)
            # 任务 #598：派发日志改道临时文件，打桩派发不写真实日志。
            self.transcript_file = self.tmp / "dispatch-transcript.jsonl"
            self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
            os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)
            self.created = []          # bus_create_task 收到过的调用参数
            self.create_mode = "ok"    # ok | timeout
            self.list_mode = "ok"      # ok | boom
            self.tasks = []            # bus_list_tasks 返回的任务表
            self._orig = {}
            for name in ("usage_guard", "liveness_guard", "pause_guard",
                         "list_shared_files", "mcp"):
                self._orig[name] = getattr(self.fleet_send, name)
            self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
            self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
            self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
            self.fleet_send.list_shared_files = lambda: set()
            self.fleet_send.mcp = self._fake_mcp

        def tearDown(self):
            for name, fn in self._orig.items():
                setattr(self.fleet_send, name, fn)
            if self._old_transcript_env is None:
                os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
            else:
                os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
            os.chdir(self._old_cwd)
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _fake_mcp(self, name, args, timeout=30):
            if name == "bus_list_tasks":
                if self.list_mode == "boom":
                    raise RuntimeError("bus down")
                return {"tasks": list(self.tasks)}
            if name == "bus_create_task":
                self.created.append(args)
                if self.create_mode == "timeout":
                    raise TimeoutError("timed out")
                return {"id": 999, "title": args.get("title"),
                        "status": "queued", "assignee": args.get("assignee")}
            raise AssertionError(f"unexpected mcp call: {name}")

        def _run_main(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            code = 0
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    self.fleet_send.main(argv)
                except SystemExit as ex:
                    code = ex.code or 0
            return code, out.getvalue(), err.getvalue()

        def _task(self, task_id, title, created_dt, status="queued",
                  assignee="worker-02"):
            return {"id": task_id, "title": title, "status": status,
                    "assignee": assignee, "createdAt": _iso(created_dt)}

        def _task_now(self, task_id, title, offset_s=0, **kw):
            return self._task(task_id, title,
                              datetime.now(timezone.utc)
                              + timedelta(seconds=offset_s), **kw)


    class TestConfirmCreatedTask(TimeoutConfirmTestBase):
        def test_match_in_window(self):
            self.tasks = [self._task(601, TITLE, NOW + timedelta(seconds=10))]
            found = self.fleet_send.confirm_created_task(
                TITLE, "worker-02", NOW, now=NOW + timedelta(seconds=20))
            self.assertEqual(found["id"], 601)

        def test_old_same_title_outside_window_not_matched(self):
            # 10 分钟前的同标题任务不是本次建出的。
            self.tasks = [self._task(602, TITLE, NOW - timedelta(minutes=10))]
            found = self.fleet_send.confirm_created_task(
                TITLE, "worker-02", NOW, now=NOW + timedelta(seconds=20))
            self.assertIsNone(found)

        def test_other_assignee_not_matched(self):
            self.tasks = [self._task(603, TITLE, NOW + timedelta(seconds=10),
                                     assignee="worker-01")]
            found = self.fleet_send.confirm_created_task(
                TITLE, "worker-02", NOW, now=NOW + timedelta(seconds=20))
            self.assertIsNone(found)

        def test_cancelled_not_matched(self):
            self.tasks = [self._task(604, TITLE, NOW + timedelta(seconds=10),
                                     status="cancelled")]
            found = self.fleet_send.confirm_created_task(
                TITLE, "worker-02", NOW, now=NOW + timedelta(seconds=20))
            self.assertIsNone(found)

        def test_latest_match_wins(self):
            self.tasks = [self._task(605, TITLE, NOW + timedelta(seconds=5)),
                          self._task(606, TITLE, NOW + timedelta(seconds=15))]
            found = self.fleet_send.confirm_created_task(
                TITLE, "worker-02", NOW, now=NOW + timedelta(seconds=20))
            self.assertEqual(found["id"], 606)

        def test_list_failure_raises(self):
            self.list_mode = "boom"
            with self.assertRaises(RuntimeError):
                self.fleet_send.confirm_created_task(
                    TITLE, "worker-02", NOW, now=NOW)


    class TestMainTimeoutConfirm(TimeoutConfirmTestBase):
        def _argv(self):
            return ["fleet_send.py", "task", "worker-02", TITLE, "正文"]

        def test_timeout_then_already_created_exits_zero_no_duplicate(self):
            self.create_mode = "timeout"
            self.tasks = [self._task_now(607, TITLE, offset_s=0)]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            # 只调过一次建任务：超时后读回，不再重建。
            self.assertEqual(len(self.created), 1)
            self.assertIn("607", out)
            self.assertIn("queued", out)
            self.assertIn("timeout_confirmed", out)
            self.assertIn("#607", err)
            self.assertIn("未重复建任务", err)

        def test_timeout_then_not_created_errors_exit1(self):
            self.create_mode = "timeout"
            self.tasks = []
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 1, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertIn("未建出", out)
            self.assertNotIn("timeout_confirmed", out)

        def test_timeout_then_old_task_only_errors_exit1(self):
            self.create_mode = "timeout"
            # 窗口外的同标题旧任务不算本次建出。
            self.tasks = [self._task_now(608, TITLE, offset_s=-600)]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 1, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertIn("未建出", out)

        def test_timeout_then_readback_failure_prompts_manual_check(self):
            self.create_mode = "timeout"
            self.list_mode = "boom"
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 1, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertIn("请人工核对", out)
            self.assertIn("中转任务表", out)

        def test_normal_create_succeeds_without_readback(self):
            self.create_mode = "ok"
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertIn("999", out)
            self.assertNotIn("timeout_confirmed", out)
            # 正常成功不读任务表：即使任务表读不到也不影响。
            self.list_mode = "boom"
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
    return locals()
_register('test_fleet_send_timeout_confirm', _run_section(_section_test_fleet_send_timeout_confirm))

# ===== section: test_fleet_send_timeout_retry.py =====
def _section_test_fleet_send_timeout_retry():
    """test_fleet_send_timeout_retry.py — 任务 #579 派发超时读回确认加一次重试测试。

    覆盖 fleet_send.py 任务 #579 的改动：bus_create_task 调用超时/
    响应丢失后读回确认失败时，睡几秒重试一次（与 #484 同法）；
    重试成功找到已建出任务时打印任务号与状态并正常退出，不建
    重复任务；两次读回都失败才报错退出，报错里写明需人工核对
    中转任务表。只动读回确认相关处，不动用量守门、在岗预检、
    停派守门、查重、标题截断五道守门。
    任务 #598：派发日志改道临时文件（FLEET_TRANSCRIPT_FILE），打桩派发
    不写真实 dispatch-transcript.jsonl。
    运行：在 task-579 目录下 python3 tests/test_fleet_send_timeout_retry.py，
    或 python3 -m unittest discover -s tests -p 'test_fleet_send_timeout_retry.py'。
    只用标准库；mcp 与三道守门均打桩，不联网、不读真实令牌（密钥用
    临时目录里的打桩文件）、不动现网文件；time.sleep 打桩，不真睡。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent
    TITLE = "派发超时读回重试演练标题"


    def _load_fleet_send(tmpdir):
        """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
        模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
        shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
        (tmpdir / "relay-key.txt").write_text("test-bus-key")
        (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test_579", tmpdir / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    def _iso(dt):
        return dt.isoformat().replace("+00:00", "Z")


    class TimeoutRetryTestBase(unittest.TestCase):
        def setUp(self):
            self.tmp = Path(tempfile.mkdtemp(prefix="fleet579-"))
            self.fleet_send = _load_fleet_send(self.tmp)
            self.work = self.tmp / "worktree"
            self.work.mkdir()
            self._old_cwd = os.getcwd()
            os.chdir(self.work)
            # 任务 #598：派发日志改道临时文件，打桩派发不写真实日志。
            self.transcript_file = self.tmp / "dispatch-transcript.jsonl"
            self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
            os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)
            self.created = []          # bus_create_task 收到过的调用参数
            self.create_mode = "timeout"  # ok | timeout
            self.list_plan = ["ok"]    # 每次 bus_list_tasks 的行为：ok | boom
            self.list_calls = 0
            self.sleep_calls = []      # time.sleep 收到过的秒数
            self.tasks = []            # bus_list_tasks 返回的任务表
            self._orig = {}
            for name in ("usage_guard", "liveness_guard", "pause_guard",
                         "list_shared_files", "mcp", "time"):
                self._orig[name] = getattr(self.fleet_send, name)
            self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
            self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
            self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
            self.fleet_send.list_shared_files = lambda: set()
            self.fleet_send.mcp = self._fake_mcp
            fake_time = types.SimpleNamespace(sleep=self._fake_sleep)
            self.fleet_send.time = fake_time

        def tearDown(self):
            for name, fn in self._orig.items():
                setattr(self.fleet_send, name, fn)
            if self._old_transcript_env is None:
                os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
            else:
                os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
            os.chdir(self._old_cwd)
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _fake_sleep(self, seconds):
            self.sleep_calls.append(seconds)

        def _fake_mcp(self, name, args, timeout=30):
            if name == "bus_list_tasks":
                self.list_calls += 1
                mode = (self.list_plan[self.list_calls - 1]
                        if self.list_calls <= len(self.list_plan)
                        else self.list_plan[-1])
                if mode == "boom":
                    raise RuntimeError("bus down")
                return {"tasks": list(self.tasks)}
            if name == "bus_create_task":
                self.created.append(args)
                if self.create_mode == "timeout":
                    raise TimeoutError("timed out")
                return {"id": 999, "title": args.get("title"),
                        "status": "queued", "assignee": args.get("assignee")}
            raise AssertionError(f"unexpected mcp call: {name}")

        def _run_main(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            code = 0
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    self.fleet_send.main(argv)
                except SystemExit as ex:
                    code = ex.code or 0
            return code, out.getvalue(), err.getvalue()

        def _argv(self):
            return ["fleet_send.py", "task", "worker-02", TITLE, "正文"]

        def _task_now(self, task_id, title, offset_s=0, status="queued",
                      assignee="worker-02"):
            created = (datetime.now(timezone.utc)
                       + timedelta(seconds=offset_s))
            return {"id": task_id, "title": title, "status": status,
                    "assignee": assignee, "createdAt": _iso(created)}


    class TestTimeoutRetry(TimeoutRetryTestBase):
        def test_create_timeout_first_readback_boom_retry_finds_task(self):
            # 验收 1：模拟 #577 场景——创建超时＋首次读回超时，第二次
            # 读回找到任务且不建重复任务，正常退出。
            self.list_plan = ["boom", "ok"]
            self.tasks = [self._task_now(701, TITLE, offset_s=0)]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1, "只建一次任务，不重复建")
            self.assertEqual(self.list_calls, 2, "读回恰好两次")
            self.assertEqual(self.sleep_calls,
                             [self.fleet_send.CREATE_CONFIRM_RETRY_DELAY_S])
            self.assertIn("701", out)
            self.assertIn("queued", out)
            self.assertIn("timeout_confirmed", out)
            self.assertIn("#701", err)
            self.assertIn("未重复建任务", err)

        def test_both_readbacks_fail_errors_with_manual_check(self):
            # 验收 2：两次读回都失败，报错含人工核对提示，exit 1。
            self.list_plan = ["boom", "boom"]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 1, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertEqual(self.list_calls, 2, "读回恰好两次，不多不少")
            self.assertEqual(len(self.sleep_calls), 1)
            self.assertIn("读回失败两次", out)
            self.assertIn("请人工核对", out)
            self.assertIn("中转任务表", out)
            self.assertNotIn("timeout_confirmed", out)

        def test_retry_then_not_created_errors_not_created(self):
            # 首次读回失败、重试读回成功但表里没有任务：未建出，exit 1。
            self.list_plan = ["boom", "ok"]
            self.tasks = []
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 1, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertEqual(self.list_calls, 2)
            self.assertIn("未建出", out)
            self.assertNotIn("请人工核对", out)

        def test_first_readback_success_no_retry_no_sleep(self):
            # 首次读回就成功：不重试、不睡觉，只读一次表。
            self.list_plan = ["ok"]
            self.tasks = [self._task_now(702, TITLE, offset_s=0)]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertEqual(self.list_calls, 1)
            self.assertEqual(self.sleep_calls, [])
            self.assertIn("702", out)
            self.assertIn("timeout_confirmed", out)

        def test_retry_finds_latest_match(self):
            # 重试读回返回多条同标题任务时，取最新的那条。
            self.list_plan = ["boom", "ok"]
            self.tasks = [self._task_now(703, TITLE, offset_s=5),
                          self._task_now(704, TITLE, offset_s=15)]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertIn("704", out)
            self.assertIn("#704", err)

        def test_retry_delay_uses_configured_constant(self):
            # 重试间隔取自 CREATE_CONFIRM_RETRY_DELAY_S 常量，且为正数。
            delay = self.fleet_send.CREATE_CONFIRM_RETRY_DELAY_S
            self.assertIsInstance(delay, (int, float))
            self.assertGreater(delay, 0)
            self.list_plan = ["boom", "ok"]
            self.tasks = [self._task_now(705, TITLE, offset_s=0)]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            self.assertEqual(self.sleep_calls, [delay])

        def test_normal_create_never_reads_back(self):
            # 正常建任务成功时不读回、不重试、不睡觉。
            self.create_mode = "ok"
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertEqual(self.list_calls, 0)
            self.assertEqual(self.sleep_calls, [])
            self.assertIn("999", out)
            self.assertNotIn("timeout_confirmed", out)

        def test_second_readback_error_message_keeps_dispatch_context(self):
            # 两次读回都失败的报错 JSON 里保留派发错误与确认错误，
            # 便于人工核对时定位。
            self.list_plan = ["boom", "boom"]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 1, out + err)
            data = json.loads(out)
            self.assertIn("dispatch_error", data)
            self.assertIn("confirm_error", data)
            self.assertIn("bus down", data["confirm_error"])
            self.assertEqual(data["title"], TITLE)
            self.assertEqual(data["assignee"], "worker-02")
    return locals()
_register('test_fleet_send_timeout_retry', _run_section(_section_test_fleet_send_timeout_retry))

# ===== section: test_fleet_send_title.py =====
def _section_test_fleet_send_title():
    """test_fleet_send_title.py — 任务 #363 补充第 7 点桩测试，任务 #598 适配 v590。

    覆盖 fleet_send.py 的标题截断防护：超 300 字截断并把完整标题写进
    正文开头、300 字内原样通过、与停派守门不冲突（守门拦截时
    不建任务；守门通过后才截断）。
    任务 #598：按现行 CLI（fleet_send.py task <成员> <标题> <正文>）与
    现行输出（stdout 为 JSON，含 title_warning）重写 main() 层测试；
    被测脚本拷进临时目录（配打桩密钥文件）再导入，不再就地加载；
    main() 层测试把 FLEET_TRANSCRIPT_FILE 指到临时文件，打桩派发
    不写真实 dispatch-transcript.jsonl。
    运行：python3 tests/test_fleet_send_title.py（在 task-598 目录下）
    或 python3 -m unittest discover -s tests -p 'test_fleet_send_title.py'。
    只用标准库；mcp、三道守门、headSeq 读取均打桩，不联网、不读
    真实令牌文件。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent
    LONG_TITLE = "标" * 301
    EXACT_TITLE = "题" * 300
    SHORT_TITLE = "短标题"


    def _load_fleet_send(tmpdir):
        """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
        模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
        shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
        (tmpdir / "relay-key.txt").write_text("test-bus-key")
        (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test_title", tmpdir / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    _MODULE_TMPDIR = Path(tempfile.mkdtemp(prefix="fleet_send_test_title_"))
    fleet_send = _load_fleet_send(_MODULE_TMPDIR)


    class TestPrepareTitleBody(unittest.TestCase):
        def test_short_title_unchanged(self):
            title, body, truncated = fleet_send.prepare_title_body(
                SHORT_TITLE, "正文")
            self.assertEqual((title, body, truncated),
                             (SHORT_TITLE, "正文", False))

        def test_exact_300_unchanged(self):
            title, body, truncated = fleet_send.prepare_title_body(
                EXACT_TITLE, "正文")
            self.assertEqual(title, EXACT_TITLE)
            self.assertEqual(body, "正文")
            self.assertFalse(truncated)

        def test_long_title_truncated_to_300_and_full_title_in_body(self):
            title, body, truncated = fleet_send.prepare_title_body(
                LONG_TITLE, "原正文")
            self.assertTrue(truncated)
            self.assertEqual(len(title), 300)
            self.assertEqual(title, LONG_TITLE[:300])
            self.assertTrue(body.startswith(f"完整标题：{LONG_TITLE}\n\n"),
                            body[:80])
            self.assertTrue(body.endswith("原正文"))

        def test_long_title_empty_body(self):
            title, body, truncated = fleet_send.prepare_title_body(
                LONG_TITLE, "")
            self.assertTrue(truncated)
            self.assertEqual(len(title), 300)
            self.assertEqual(body, f"完整标题：{LONG_TITLE}")


    class TestMainTitleGate(unittest.TestCase):
        def setUp(self):
            self._tmp = tempfile.TemporaryDirectory()
            self.root = Path(self._tmp.name)
            self.calls = []
            self._orig = {}
            for name in ("usage_guard", "liveness_guard", "pause_guard",
                         "list_shared_files", "mcp", "read_head_seq"):
                self._orig[name] = getattr(fleet_send, name)
            fleet_send.usage_guard = lambda a: (False, {"agent": a})
            fleet_send.liveness_guard = lambda a: (False, {"agent": a})
            fleet_send.pause_guard = lambda a: (False, {"agent": a})
            fleet_send.list_shared_files = lambda: set()
            fleet_send.mcp = self._fake_mcp
            fleet_send.read_head_seq = lambda: 12345
            # 任务 #598：派发日志改道临时文件，打桩派发不写真实日志。
            self.transcript_file = self.root / "dispatch-transcript.jsonl"
            self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
            os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)

        def tearDown(self):
            for name, fn in self._orig.items():
                setattr(fleet_send, name, fn)
            if self._old_transcript_env is None:
                os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
            else:
                os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
            self._tmp.cleanup()

        def _fake_mcp(self, name, args, timeout=30):
            if name == "bus_list_tasks":
                return {"tasks": []}
            assert name == "bus_create_task", name
            self.calls.append(dict(args))
            return {"id": 777, "status": "queued",
                    "title": args.get("title"),
                    "assignee": args.get("assignee")}

        def _run(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    fleet_send.main(argv)
                    code = 0
                except SystemExit as ex:
                    code = ex.code if isinstance(ex.code, int) else 1
            return code, out.getvalue(), err.getvalue()

        def _argv(self, title, body="原正文"):
            return ["fleet_send.py", "task", "worker-01", title, body]

        def _transcript_records(self):
            raw = self.transcript_file.read_text(encoding="utf-8")
            return [json.loads(line) for line in raw.splitlines()
                    if line.strip()]

        def test_main_long_title_warns_and_creates_truncated(self):
            code, out, err = self._run(self._argv(LONG_TITLE))
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.calls), 1)
            self.assertEqual(len(self.calls[0]["title"]), 300)
            self.assertTrue(self.calls[0]["body"].startswith(
                f"完整标题：{LONG_TITLE}\n\n"))
            self.assertTrue(self.calls[0]["body"].endswith("原正文"))
            data = json.loads(out)
            self.assertTrue(data["title_truncated"])
            self.assertIn("警告", data["title_warning"])
            self.assertIn("301", data["title_warning"])
            self.assertEqual(data["id"], 777)
            # 打桩派发只写临时日志：一条记录，任务号为桩号 777。
            records = self._transcript_records()
            self.assertEqual(len(records), 1)
            self.assertEqual(records[0]["task_id"], 777)

        def test_main_short_title_no_warning(self):
            code, out, err = self._run(self._argv(SHORT_TITLE))
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.calls), 1)
            self.assertEqual(self.calls[0]["title"], SHORT_TITLE)
            self.assertEqual(self.calls[0]["body"], "原正文")
            data = json.loads(out)
            self.assertFalse(data["title_truncated"])
            self.assertNotIn("title_warning", data)
            records = self._transcript_records()
            self.assertEqual(len(records), 1)
            self.assertEqual(records[0]["task_id"], 777)

        def test_main_pause_guard_blocked_no_create_no_truncation(self):
            # 第 5 点停派守门优先：拦截时 exit 5、不建任务（标题再长也不截断建任务）。
            fleet_send.pause_guard = lambda a: (
                True, {"agent": a, "dispatchPaused": True,
                       "reason": "member dispatch paused in console"})
            code, out, err = self._run(self._argv(LONG_TITLE))
            self.assertEqual(code, 5, out + err)
            self.assertEqual(self.calls, [])
            # 守门拦截不派发、不写日志。
            self.assertFalse(self.transcript_file.exists())

        def test_main_usage_guard_blocked_no_create(self):
            fleet_send.usage_guard = lambda a: (
                True, {"agent": a, "week_pct": 96, "pause_at_pct": 95,
                       "reason": "weekly usage at/over pause line"})
            code, out, err = self._run(self._argv(LONG_TITLE))
            self.assertEqual(code, 3, out + err)
            self.assertEqual(self.calls, [])
            self.assertFalse(self.transcript_file.exists())
    return locals()
_register('test_fleet_send_title', _run_section(_section_test_fleet_send_title))

# ===== section: test_fleet_send_topic_auto_stopword.py =====
def _section_test_fleet_send_topic_auto_stopword():
    """test_fleet_send_topic_auto_stopword.py — 任务 #602 主题查重通用词
    「自动」误拦修复测试。

    背景：队列项标题「自动改派前先发进度问询」因主题词「自动」命中
    15 个仓库文件与 13 个近 30 天任务被拦 exit 6，全是自动改派相关
    旧活，无一是重复任务；与 #571 的「测试」/test 通用词误拦同款。
    修复（与 #571 同款停用词方案，未选多词相交）：「自动」进
    TOPIC_STOPWORDS，「automatic」进 TOPIC_GENERIC_EN；具体词
    （改派、进度问询等）仍可定位主题，真重复照样拦。
    运行：在 task-602 目录下
    python3 tests/test_fleet_send_topic_auto_stopword.py，
    或 python3 -m unittest discover -s tests
    -p 'test_fleet_send_topic_auto_stopword.py'。
    只用标准库；mcp 与三道守门均打桩，不联网、不读真实令牌（密钥用
    临时目录里的打桩文件）、不动现网文件。测试按仓库布局跑：用临时
    工作树模拟仓库，不把实时数值写死。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent
    NOW = datetime(2026, 12, 6, 15, 0, 0, tzinfo=timezone.utc)


    def _load_fleet_send(tmpdir):
        """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
        模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
        shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
        (tmpdir / "relay-key.txt").write_text("test-bus-key")
        (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test", tmpdir / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    class TopicTestBase(unittest.TestCase):
        def setUp(self):
            self.tmp = Path(tempfile.mkdtemp(prefix="fleet602-"))
            self.fleet_send = _load_fleet_send(self.tmp)
            self.work = self.tmp / "worktree"
            self.work.mkdir()
            self._old_cwd = os.getcwd()
            os.chdir(self.work)
            # 任务 #598：派发日志改道临时文件，打桩派发不写真实日志。
            self.transcript_file = self.tmp / "dispatch-transcript.jsonl"
            self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
            os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)
            self.created = []
            self._orig = {}
            for name in ("usage_guard", "liveness_guard", "pause_guard",
                         "list_shared_files", "mcp"):
                self._orig[name] = getattr(self.fleet_send, name)
            self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
            self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
            self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
            self.fleet_send.list_shared_files = lambda: set()
            self.fleet_send.mcp = self._fake_mcp
            self.tasks = []

        def tearDown(self):
            for name, fn in self._orig.items():
                setattr(self.fleet_send, name, fn)
            if self._old_transcript_env is None:
                os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
            else:
                os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
            os.chdir(self._old_cwd)
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _fake_mcp(self, name, args, timeout=30):
            if name == "bus_list_tasks":
                return {"tasks": self.tasks}
            if name == "bus_create_task":
                self.created.append(args)
                return {"id": 999, "title": args.get("title")}
            raise AssertionError(f"unexpected mcp call: {name}")

        def _task(self, task_id, title, days_ago, status="done"):
            created = (NOW - timedelta(days=days_ago)).isoformat().replace(
                "+00:00", "Z")
            return {"id": task_id, "title": title, "status": status,
                    "createdAt": created}

        def _run_main(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            code = 0
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    self.fleet_send.main(argv)
                except SystemExit as ex:
                    code = ex.code or 0
            return code, out.getvalue(), err.getvalue()

        def _write_repo_script(self, name, head):
            (self.work / name).write_text(head, encoding="utf-8")

        def _auto_old_tasks(self):
            # 只与新标题共享「自动」的旧活（取自真实任务表标题）：
            # 修复后它们都不应再命中。
            self.tasks = [
                self._task(534, "控制台自动改派走用量守门", 3),
                self._task(493, "自动改派取消步读回确认加固", 5),
                self._task(275, "控制台自动改派修缺陷：服务号不得当改派目标", 9),
                self._task(266, "控制台自动改派：服务端", 11),
            ]

        def _auto_repo_files(self):
            # 首行注释含「自动」但不含其他主题词的旧脚本。
            self._write_repo_script(
                "server-auto-reassign.mjs",
                "// 自动改派：服务端\n")
            self._write_repo_script(
                "server-auto-reassign-fix.mjs",
                "// 自动改派修缺陷\n")


    class TestAutoStopword(TopicTestBase):
        def test_auto_chinese_removed_but_specific_terms_kept(self):
            terms = self.fleet_send.extract_topic_words(
                "自动改派前先发进度问询")
            self.assertNotIn("自动", terms)
            # 具体词仍在：停用词只收通用词，不掏空主题。
            self.assertIn("进度问询", terms)

        def test_auto_only_title_yields_empty(self):
            terms = self.fleet_send.extract_topic_words("自动改派")
            self.assertEqual(terms, set())

        def test_automatic_english_removed_but_specific_terms_kept(self):
            terms = self.fleet_send.extract_topic_words(
                "automatic reassignment progress inquiry")
            self.assertNotIn("automatic", terms)
            self.assertIn("reassignment", terms)
            self.assertIn("progress", terms)
            self.assertIn("inquiry", terms)

        def test_auto_only_old_tasks_no_longer_hit(self):
            self._auto_old_tasks()
            recent = self.fleet_send.list_recent_tasks(now=NOW)
            hits = self.fleet_send.check_topic_tasks(
                self.fleet_send.extract_topic_words("自动改派前先发进度问询"),
                recent)
            self.assertEqual(hits, [])

        def test_auto_only_repo_files_no_longer_hit(self):
            self._auto_repo_files()
            hits = self.fleet_send.check_topic_repo(
                self.fleet_send.extract_topic_words("自动改派前先发进度问询"),
                str(self.work), set())
            self.assertEqual(hits, [])

        def test_english_auto_repo_head_no_longer_hit(self):
            # 首行只含通用词 automatic（不含 reassignment 等具体词），
            # 修复后不应再命中。
            self._write_repo_script(
                "server-auto-reassign.mjs",
                "// automatic dispatch\n")
            hits = self.fleet_send.check_topic_repo(
                self.fleet_send.extract_topic_words(
                    "automatic reassignment progress inquiry"),
                str(self.work), set())
            self.assertEqual(hits, [])


    class TestMainAutoGate(TopicTestBase):
        def test_redispatch_auto_theme_passes_exit0(self):
            self._auto_old_tasks()
            self._auto_repo_files()
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "server-auto-reassign-inquiry.py", "worker-02",
                 "自动改派前先发进度问询", "再派一次自动改派主题任务"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertEqual(self.created[0]["title"], "自动改派前先发进度问询")

        def test_specific_theme_still_blocked(self):
            # 守门未被掏空：真重复（用量周报）照样 exit 6。
            self._write_repo_script("weekly_usage_report.py",
                                    "#!/usr/bin/env python3\n")
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "usage_weekly_report.py", "worker-02", "用量周报邮件脚本",
                 "再派一次用量周报"])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])

        def test_identical_specific_title_still_blocked(self):
            # 同标题旧任务仍命中具体词（派前先/进度问询）：停用词只去
            # 通用词，不把真重复放过去。#599 本身就是同标题已完成任务。
            self.tasks = [self._task(599, "自动改派前先发进度问询", 1)]
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "server-auto-reassign-inquiry2.py", "worker-02",
                 "自动改派前先发进度问询", "原样再派一次"])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])
            self.assertIn("599", out)
    return locals()
_register('test_fleet_send_topic_auto_stopword', _run_section(_section_test_fleet_send_topic_auto_stopword))

# ===== section: test_fleet_send_topic_bus_stopword.py =====
def _section_test_fleet_send_topic_bus_stopword():
    """test_fleet_send_topic_bus_stopword.py — 任务 #645 主题查重通用词
    bus 误拦修复测试。

    背景：#644 派发标题「bus_list_tasks 分页：limit/offset 参数」时，
    主题词 bus 命中 #404（补齐 bus-call.sh）与 #375（bus_send 回
    chovy）两件旧任务被拦 exit 6，两件与分页任务主题不同；与 #602
    的「自动」/automatic 通用词误拦同款。
    修复（与 #602 同款停用词方案，未选多词相交）：bus 与
    bus_list_tasks 进 TOPIC_GENERIC_EN；具体词（分页、limit、offset
    等）仍可定位主题，真重复照样拦。bus 是 ASCII token，进不了中文
    TOPIC_STOPWORDS，故只动英文通用词一处。
    运行：在 task-645 目录下
    python3 tests/test_fleet_send_topic_bus_stopword.py，
    或 python3 -m unittest discover -s tests
    -p 'test_fleet_send_topic_bus_stopword.py'。
    只用标准库；mcp 与三道守门均打桩，不联网、不读真实令牌（密钥用
    临时目录里的打桩文件）、不动现网文件。测试按仓库布局跑：用临时
    工作树模拟仓库，不把实时数值写死。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent
    NOW = datetime(2026, 12, 8, 15, 0, 0, tzinfo=timezone.utc)

    TITLE_644 = "bus_list_tasks 分页：limit/offset 参数"
    TITLE_404 = "补齐 bus-call.sh，跑通 test_385 结合/系统层"
    TITLE_375 = ("冒烟：读文件算 sha256 回写（标题截断防护现网验证：本标题故意写到三百字以上，"
        "派发脚本应把它截断到三百字并把完整标题追加进任务正文开头；成员收到的任务正文开头应为"
        "完整标题、任务标题本身应为截断后的前三百字；总管随后会在中转上核对该任务的标题长度确为"
        "三百字且正文开头确为完整标题；另请注意存储是 fleet-ws（8378 /files/），不是中转共享区 "
        "workspace；回写文件与源文件都在 fleet-ws 根目录；读文件算 sha256 后写回结果文件，完成后 "
        "bus_send 回 chovy 并标完成；补充：若派发脚本未截断、标题原样超长入库，成员回报时请在正文"
        "第一句写明实际收到")


    def _load_fleet_send(tmpdir):
        """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
        模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
        shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
        (tmpdir / "relay-key.txt").write_text("test-bus-key")
        (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test", tmpdir / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    class TopicTestBase(unittest.TestCase):
        def setUp(self):
            self.tmp = Path(tempfile.mkdtemp(prefix="fleet645-"))
            self.fleet_send = _load_fleet_send(self.tmp)
            self.work = self.tmp / "worktree"
            self.work.mkdir()
            self._old_cwd = os.getcwd()
            os.chdir(self.work)
            # 任务 #598：派发日志改道临时文件，打桩派发不写真实日志。
            self.transcript_file = self.tmp / "dispatch-transcript.jsonl"
            self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
            os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)
            self.created = []
            self._orig = {}
            for name in ("usage_guard", "liveness_guard", "pause_guard",
                         "list_shared_files", "mcp"):
                self._orig[name] = getattr(self.fleet_send, name)
            self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
            self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
            self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
            self.fleet_send.list_shared_files = lambda: set()
            self.fleet_send.mcp = self._fake_mcp
            self.tasks = []

        def tearDown(self):
            for name, fn in self._orig.items():
                setattr(self.fleet_send, name, fn)
            if self._old_transcript_env is None:
                os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
            else:
                os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
            os.chdir(self._old_cwd)
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _fake_mcp(self, name, args, timeout=30):
            if name == "bus_list_tasks":
                return {"tasks": self.tasks}
            if name == "bus_create_task":
                self.created.append(args)
                return {"id": 999, "title": args.get("title")}
            raise AssertionError(f"unexpected mcp call: {name}")

        def _task(self, task_id, title, days_ago, status="done"):
            created = (NOW - timedelta(days=days_ago)).isoformat().replace(
                "+00:00", "Z")
            return {"id": task_id, "title": title, "status": status,
                    "createdAt": created}

        def _run_main(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            code = 0
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    self.fleet_send.main(argv)
                except SystemExit as ex:
                    code = ex.code or 0
            return code, out.getvalue(), err.getvalue()

        def _write_repo_script(self, name, head):
            (self.work / name).write_text(head, encoding="utf-8")

        def _bus_old_tasks(self):
            # 只与新标题共享「bus」的旧活（取自真实任务表标题）：
            # 修复后它们都不应再命中。
            self.tasks = [
                self._task(404, TITLE_404, 1),
                self._task(375, TITLE_375, 1),
            ]

        def _bus_repo_files(self):
            # 文件名与首行注释含 bus，但不含其他主题词的旧脚本。
            self._write_repo_script(
                "bus-call.sh",
                "#!/bin/bash\n# GhostBus MCP helper\n")


    class TestBusStopword(TopicTestBase):
        def test_bus_removed_but_specific_terms_kept(self):
            # 验收直验：标题 bus_list_tasks 分页的主题词不再含 bus。
            terms = self.fleet_send.extract_topic_words(TITLE_644)
            self.assertNotIn("bus", terms)
            self.assertNotIn("bus_list_tasks", terms)
            # 具体词仍在：停用词只收通用词，不掏空主题。
            self.assertIn("分页", terms)
            self.assertIn("limit", terms)
            self.assertIn("offset", terms)

        def test_bus_only_title_yields_no_bus(self):
            terms = self.fleet_send.extract_topic_words("bus_list_tasks")
            self.assertNotIn("bus", terms)
            self.assertEqual(self.fleet_send.extract_topic_words("bus"), set())

        def test_bus_in_generic_stopwords(self):
            self.assertIn("bus", self.fleet_send.TOPIC_GENERIC_EN)
            self.assertIn("bus_list_tasks", self.fleet_send.TOPIC_GENERIC_EN)

        def test_bus_only_old_tasks_no_longer_hit(self):
            self._bus_old_tasks()
            recent = self.fleet_send.list_recent_tasks(now=NOW)
            hits = self.fleet_send.check_topic_tasks(
                self.fleet_send.extract_topic_words(TITLE_644), recent)
            self.assertEqual(hits, [])

        def test_bus_only_repo_files_no_longer_hit(self):
            self._bus_repo_files()
            hits = self.fleet_send.check_topic_repo(
                self.fleet_send.extract_topic_words(TITLE_644),
                str(self.work), set())
            self.assertEqual(hits, [])

        def test_english_bus_repo_head_no_longer_hit(self):
            # 首行只含通用词 bus（不含分页等具体词），修复后不应再命中。
            self._write_repo_script(
                "bus-call.sh",
                "#!/bin/bash\n# bus send helper\n")
            hits = self.fleet_send.check_topic_repo(
                self.fleet_send.extract_topic_words(
                    "bus_list_tasks 分页：limit/offset 参数"),
                str(self.work), set())
            self.assertEqual(hits, [])


    class TestMainBusGate(TopicTestBase):
        def test_redispatch_bus_theme_passes_exit0(self):
            self._bus_old_tasks()
            self._bus_repo_files()
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "core-listtasks-page.patch", "worker-02",
                 TITLE_644, "重派一次 bus_list_tasks 分页任务"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertEqual(self.created[0]["title"], TITLE_644)

        def test_specific_theme_still_blocked(self):
            # 守门未被掏空：真重复（用量周报）照样 exit 6。
            self._write_repo_script("weekly_usage_report.py",
                                    "#!/usr/bin/env python3\n")
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "usage_weekly_report.py", "worker-02", "用量周报邮件脚本",
                 "再派一次用量周报"])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])

        def test_identical_specific_title_still_blocked(self):
            # 同标题旧任务仍命中具体词（分页、limit、offset）：停用词只去
            # 通用词，不把真重复放过去。#644 本身就是同标题已建任务。
            self.tasks = [self._task(644, TITLE_644, 0)]
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "core-listtasks-page2.patch", "worker-02",
                 TITLE_644, "原样再派一次"])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])
            self.assertIn("644", out)
    return locals()
_register('test_fleet_send_topic_bus_stopword', _run_section(_section_test_fleet_send_topic_bus_stopword))

# ===== section: test_fleet_send_topic_dupcheck.py =====
def _section_test_fleet_send_topic_dupcheck():
    """test_fleet_send_topic_dupcheck.py — 任务 #571 标题/主题查重测试。

    覆盖 fleet_send.py 新增的标题/主题查重层：从标题提主题词（去停用词、
    中文同义词映射到英文），查仓库现有同主题脚本（文件名或首行注释）
    与近 30 天已派任务；命中拒绝建任务 exit 6，--force 越过；查重读
    不到仓库或任务列表时 fail closed。
    任务 #598：派发日志改道临时文件（FLEET_TRANSCRIPT_FILE），打桩派发
    不写真实 dispatch-transcript.jsonl。
    运行：在 task-571 目录下 python3 tests/test_fleet_send_topic_dupcheck.py，
    或 python3 -m unittest discover -s tests -p 'test_fleet_send_topic_dupcheck.py'。
    只用标准库；mcp 与三道守门均打桩，不联网、不读真实令牌（密钥用
    临时目录里的打桩文件）、不动现网文件。测试按仓库布局跑：用临时
    工作树模拟仓库（含 weekly_usage_report.py），不把实时数值写死。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent
    NOW = datetime(2026, 12, 6, 15, 0, 0, tzinfo=timezone.utc)


    def _load_fleet_send(tmpdir):
        """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
        模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
        shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
        (tmpdir / "relay-key.txt").write_text("test-bus-key")
        (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test", tmpdir / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    class TopicTestBase(unittest.TestCase):
        def setUp(self):
            self.tmp = Path(tempfile.mkdtemp(prefix="fleet571-"))
            self.fleet_send = _load_fleet_send(self.tmp)
            self.work = self.tmp / "worktree"
            self.work.mkdir()
            self._old_cwd = os.getcwd()
            os.chdir(self.work)
            # 任务 #598：派发日志改道临时文件，打桩派发不写真实日志。
            self.transcript_file = self.tmp / "dispatch-transcript.jsonl"
            self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
            os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)
            self.created = []
            self._orig = {}
            for name in ("usage_guard", "liveness_guard", "pause_guard",
                         "list_shared_files", "mcp"):
                self._orig[name] = getattr(self.fleet_send, name)
            self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
            self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
            self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
            self.fleet_send.list_shared_files = lambda: set()
            self.fleet_send.mcp = self._fake_mcp
            self.tasks = []

        def tearDown(self):
            for name, fn in self._orig.items():
                setattr(self.fleet_send, name, fn)
            if self._old_transcript_env is None:
                os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
            else:
                os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
            os.chdir(self._old_cwd)
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _fake_mcp(self, name, args, timeout=30):
            if name == "bus_list_tasks":
                return {"tasks": self.tasks}
            if name == "bus_create_task":
                self.created.append(args)
                return {"id": 999, "title": args.get("title")}
            raise AssertionError(f"unexpected mcp call: {name}")

        def _task(self, task_id, title, days_ago, status="done"):
            created = (NOW - timedelta(days=days_ago)).isoformat().replace(
                "+00:00", "Z")
            return {"id": task_id, "title": title, "status": status,
                    "createdAt": created}

        def _run_main(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            code = 0
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    self.fleet_send.main(argv)
                except SystemExit as ex:
                    code = ex.code or 0
            return code, out.getvalue(), err.getvalue()

        def _write_repo_script(self, name, head):
            (self.work / name).write_text(head, encoding="utf-8")


    class TestExtractTopicWords(TopicTestBase):
        def test_weekly_theme_words(self):
            terms = self.fleet_send.extract_topic_words("用量周报邮件脚本")
            self.assertIn("用量", terms)
            self.assertIn("周报", terms)
            self.assertIn("usage", terms)
            self.assertIn("weekly", terms)
            self.assertIn("report", terms)
            self.assertNotIn("脚本", terms)

        def test_stopwords_only_yields_empty(self):
            terms = self.fleet_send.extract_topic_words("做一个新任务改脚本")
            self.assertEqual(terms, set())

        def test_english_title_words(self):
            terms = self.fleet_send.extract_topic_words(
                "weekly usage report mailer")
            self.assertIn("weekly", terms)
            self.assertIn("usage", terms)
            self.assertIn("report", terms)
            self.assertNotIn("py", terms)

        def test_generic_test_word_yields_no_topic(self):
            # 总管 2026-12-07 补：单凭“测试”不算主题（仓库到处是 test* 文件），
            # 否则标题“写测试”会被 tests/test_watch2.py 误拦。
            terms = self.fleet_send.extract_topic_words("写测试")
            self.assertEqual(terms, set())
            terms = self.fleet_send.extract_topic_words("fix test_385 flaky")
            self.assertNotIn("test", terms)
            self.assertNotIn("测试", terms)
            self.assertIn("fix", terms)


    class TestCheckTopicRepo(TopicTestBase):
        def test_weekly_theme_hits_repo_filename(self):
            self._write_repo_script("weekly_usage_report.py",
                                    "#!/usr/bin/env python3\n")
            hits = self.fleet_send.check_topic_repo(
                self.fleet_send.extract_topic_words("用量周报邮件脚本"),
                str(self.work), set())
            self.assertEqual([h[0] for h in hits], ["weekly_usage_report.py"])
            self.assertEqual(hits[0][1], "工作树")
            self.assertIn("usage", hits[0][2])

        def test_shared_b64_name_counts_as_same_file(self):
            hits = self.fleet_send.check_topic_repo(
                self.fleet_send.extract_topic_words("用量周报邮件脚本"),
                str(self.work), {"weekly_usage_report.py.b64"})
            self.assertEqual([h[0] for h in hits],
                             ["weekly_usage_report.py.b64"])
            self.assertEqual(hits[0][1], "共享区")

        def test_unrelated_theme_passes(self):
            self._write_repo_script("weekly_usage_report.py",
                                    "#!/usr/bin/env python3\n")
            hits = self.fleet_send.check_topic_repo(
                self.fleet_send.extract_topic_words("控制台成员头像"),
                str(self.work), set())
            self.assertEqual(hits, [])

        def test_docstring_comment_match(self):
            self._write_repo_script(
                "other_name.py",
                "#!/usr/bin/env python3\n# 用量周报：每周用量汇总\n")
            hits = self.fleet_send.check_topic_repo(
                self.fleet_send.extract_topic_words("用量周报邮件脚本"),
                str(self.work), set())
            self.assertEqual([h[0] for h in hits], ["other_name.py"])


    class TestCheckTopicTasks(TopicTestBase):
        def test_recent_same_theme_task_hits(self):
            self.tasks = [self._task(567, "用量周报邮件脚本", 5)]
            recent = self.fleet_send.list_recent_tasks(now=NOW)
            hits = self.fleet_send.check_topic_tasks(
                self.fleet_send.extract_topic_words("用量周报邮件脚本"), recent)
            self.assertEqual([h[0] for h in hits], [567])

        def test_task_older_than_30_days_not_hit(self):
            self.tasks = [self._task(500, "用量周报邮件脚本", 40)]
            recent = self.fleet_send.list_recent_tasks(now=NOW)
            self.assertEqual(recent, [])
            hits = self.fleet_send.check_topic_tasks(
                self.fleet_send.extract_topic_words("用量周报邮件脚本"), recent)
            self.assertEqual(hits, [])

        def test_cancelled_task_not_hit(self):
            self.tasks = [self._task(568, "用量周报邮件脚本", 2,
                                     status="cancelled")]
            recent = self.fleet_send.list_recent_tasks(now=NOW)
            self.assertEqual(recent, [])
            hits = self.fleet_send.check_topic_tasks(
                self.fleet_send.extract_topic_words("用量周报邮件脚本"), recent)
            self.assertEqual(hits, [])


    class TestMainTopicGate(TopicTestBase):
        def test_redispatch_weekly_theme_blocked_exit6(self):
            self._write_repo_script("weekly_usage_report.py",
                                    "#!/usr/bin/env python3\n")
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "usage_weekly_report.py", "worker-02", "用量周报邮件脚本",
                 "再派一次用量周报"])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])
            self.assertIn("weekly_usage_report.py", out)
            self.assertIn("topic_hits", out)
            self.assertIn("同主题脚本已存在", err)

        def test_unrelated_theme_passes(self):
            self._write_repo_script("weekly_usage_report.py",
                                    "#!/usr/bin/env python3\n")
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables", "new_avatar.py",
                 "worker-02", "控制台成员头像", "做头像"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertEqual(self.created[0]["title"], "控制台成员头像")

        def test_force_bypasses_topic_check(self):
            self._write_repo_script("weekly_usage_report.py",
                                    "#!/usr/bin/env python3\n")
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--force", "--deliverables",
                 "usage_weekly_report.py", "worker-02", "用量周报邮件脚本",
                 "总管显式越过"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)

        def test_modify_same_script_not_blocked(self):
            # 改脚本本身：仓库里的同名脚本是被改对象，不是重复实现。
            self._write_repo_script("fleet_send.py",
                                    "#!/usr/bin/env python3\n")
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "task-999/fleet_send.py", "worker-02",
                 "fleet_send.py 查重再升级", "改查重逻辑"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)

        def test_generic_test_title_allowed_despite_test_files(self):
            # 总管 2026-12-07 补：标题只有“测试”时，即使工作树里有 test 文件
            # 也不拦；具体词（385）仍可定位主题，不受影响。
            (self.work / "tests").mkdir(exist_ok=True)
            self._write_repo_script("tests/test_watch2.py", "# 已存在\n")
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "tests/test_new.py", "worker-01", "写测试", "写个新测试"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)

        def test_fail_closed_when_task_list_unreadable(self):
            self._write_repo_script("weekly_usage_report.py",
                                    "#!/usr/bin/env python3\n")

            def _boom(name, args, timeout=30):
                raise RuntimeError("bus down")

            self.fleet_send.mcp = _boom
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "usage_weekly_report.py", "worker-02", "用量周报邮件脚本",
                 "正文"])
            self.assertEqual(code, 1, out + err)
            self.assertEqual(self.created, [])
            self.assertIn("无法完成主题查重", out)
    return locals()
_register('test_fleet_send_topic_dupcheck', _run_section(_section_test_fleet_send_topic_dupcheck))

# ===== section: test_fleet_send_topic_generic.py =====
def _section_test_fleet_send_topic_generic():
    """test_fleet_send_topic_generic.py — 任务 #698 主题查重通用词
    ui/usage/member/agent 误拦修复测试。

    背景：10:49 轮 #693 首派时标题「UI：成员卡用量行显示数据时间
    与过期标记」被主题查重拦下 exit 6；实测基线下 108 个共享区文件
    命中与 102 个近 30 天任务命中全是只含通用词（ui/member/usage
    单项），无一含非通用主题词。修复：通用词（ui、usage、member、
    agent 及其同义词映射：界面→ui/frontend、用量→usage、成员→
    member/agent）不单独构成命中，命中须至少含一个非通用主题词；
    通用词只在与非通用词组合命中时才计入命中摘要。未选“多词通用
    组合也算命中”：实测 #693 与 #696/#694 等 21 个任务共享 2 个
    通用概念、与 #371/#363 共享全部 3 个通用概念，该口径仍会拦住
    #693，与验收矛盾。--force 越过时仍算一次主题查重（只查工作树
    与近 30 天任务，不拉共享区列表——沿用既有口径：--force 不调
    list_shared_files），把命中摘要写进派发日志的 topic_check 字段。
    运行：在 task-698 目录下
    python3 tests/test_fleet_send_topic_generic.py，
    或 python3 -m unittest discover -s tests
    -p 'test_fleet_send_topic_generic.py'。
    只用标准库；mcp 与三道守门均打桩，不联网、不读真实令牌（密钥用
    临时目录里的打桩文件）、不动现网文件。测试按仓库布局跑：用临时
    工作树模拟仓库，不把实时数值写死。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent
    NOW = datetime(2026, 12, 9, 3, 0, 0, tzinfo=timezone.utc)
    TITLE_693 = "UI：成员卡用量行显示数据时间与过期标记"
    TITLE_696 = "UI：总览页成员墙卡片信息层级"
    TITLE_WEEKLY = "用量周报邮件脚本"

    # 只与 #693 标题共享通用词的旧任务（取自真实任务表标题）：
    # 修复后它们都不应再命中。
    GENERIC_ONLY_TASKS = [
        (696, TITLE_696, 1),
        (694, "UI：用量三号迷你条加80与95两线标记", 1),
        (478, "成员详情页停滞诊断快照·界面", 5),
        (690, "用量自报回执自动写回台账", 3),
        (661, "自动改派前核对原成员近期进度", 7),
    ]
    # 只含通用词的共享区文件名（取自真实共享区）。
    GENERIC_ONLY_SHARED = {
        "console-member-uptime.html.b64",
        "console-member-detail.html.b64",
        "console-diagnosis-ui.html.b64",
        "console-ws-usage.html.b64",
        "member-protocol.md.b64",
        "server-member-profiles.mjs.b64",
    }
    EXISTING_TOPIC_SUITES = [
        "test_fleet_send_topic_dupcheck.py",
        "test_fleet_send_topic_auto_stopword.py",
        "test_fleet_send_topic_bus_stopword.py",
    ]


    def _load_fleet_send(tmpdir):
        """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
        模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
        shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
        (tmpdir / "relay-key.txt").write_text("test-bus-key")
        (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test_698", tmpdir / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    class TopicTestBase(unittest.TestCase):
        def setUp(self):
            self.tmp = Path(tempfile.mkdtemp(prefix="fleet698-"))
            self.fleet_send = _load_fleet_send(self.tmp)
            self.work = self.tmp / "worktree"
            self.work.mkdir()
            self._old_cwd = os.getcwd()
            os.chdir(self.work)
            # 任务 #598/#609：派发日志改道临时文件，打桩派发不写真实日志。
            self.transcript_file = self.tmp / "dispatch-transcript.jsonl"
            self.dispatch_log = self.tmp / "dispatch-log.jsonl"
            self._old_env = {}
            for key, path in (("FLEET_TRANSCRIPT_FILE", self.transcript_file),
                              ("FLEET_DISPATCH_LOG_FILE", self.dispatch_log)):
                self._old_env[key] = os.environ.get(key)
                os.environ[key] = str(path)
            self.created = []
            self.tasks = []
            self.shared = set()
            self.list_calls = 0
            self._orig = {}
            for name in ("usage_guard", "liveness_guard", "pause_guard",
                         "list_shared_files", "mcp", "read_head_seq"):
                self._orig[name] = getattr(self.fleet_send, name)
            self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
            self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
            self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
            self.fleet_send.list_shared_files = self._fake_list_shared
            self.fleet_send.mcp = self._fake_mcp
            self.fleet_send.read_head_seq = lambda: 4242

        def tearDown(self):
            for name, fn in self._orig.items():
                setattr(self.fleet_send, name, fn)
            for key, old in self._old_env.items():
                if old is None:
                    os.environ.pop(key, None)
                else:
                    os.environ[key] = old
            os.chdir(self._old_cwd)
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _fake_list_shared(self):
            self.list_calls += 1
            return set(self.shared)

        def _fake_mcp(self, name, args, timeout=30):
            if name == "bus_list_tasks":
                return {"tasks": self.tasks}
            if name == "bus_create_task":
                self.created.append(args)
                return {"id": 999, "title": args.get("title"),
                        "status": "queued", "assignee": args.get("assignee")}
            raise AssertionError(f"unexpected mcp call: {name}")

        def _task(self, task_id, title, days_ago, status="done"):
            created = (NOW - timedelta(days=days_ago)).isoformat().replace(
                "+00:00", "Z")
            return {"id": task_id, "title": title, "status": status,
                    "createdAt": created}

        def _generic_only_tasks(self):
            self.tasks = [self._task(i, t, d) for i, t, d in GENERIC_ONLY_TASKS]

        def _run_main(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            code = 0
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    self.fleet_send.main(argv)
                except SystemExit as ex:
                    code = ex.code or 0
            return code, out.getvalue(), err.getvalue()

        def _write_repo_script(self, name, head):
            path = self.work / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(head, encoding="utf-8")

        def _records(self, path):
            if not path.exists():
                return []
            return [json.loads(line) for line in
                    path.read_text(encoding="utf-8").splitlines()
                    if line.strip()]


    class TestGenericTermsNotHit(TopicTestBase):
        def test_pure_generic_title_repo_not_hit(self):
            # 1）纯通用词标题不拦（仓库）：#693 标题对一堆 ui/member/
            # usage 文件，基线下 108 个命中，新口径下 0 个。
            terms = self.fleet_send.extract_topic_words(TITLE_693)
            hits = self.fleet_send.check_topic_repo(
                terms, str(self.work), GENERIC_ONLY_SHARED)
            self.assertEqual(hits, [])
            generic = self.fleet_send.check_topic_repo_generic_only(
                terms, str(self.work), GENERIC_ONLY_SHARED)
            self.assertEqual(len(generic), len(GENERIC_ONLY_SHARED))
            for _path, _where, matched in generic:
                self.assertTrue(
                    set(matched) <= self.fleet_send.TOPIC_GENERIC_TERMS,
                    f"通用词专属候选只应含通用词：{matched}")

        def test_pure_generic_title_tasks_not_hit(self):
            # 2）纯通用词标题不拦（任务）：#693 标题对只共享通用词的
            # 5 个旧任务，基线下全命中，新口径下 0 个。
            self._generic_only_tasks()
            recent = self.fleet_send.list_recent_tasks(now=NOW)
            terms = self.fleet_send.extract_topic_words(TITLE_693)
            hits = self.fleet_send.check_topic_tasks(terms, recent)
            self.assertEqual(hits, [])
            generic = self.fleet_send.check_topic_tasks_generic_only(
                terms, recent)
            self.assertEqual([h[0] for h in generic],
                             [i for i, _t, _d in GENERIC_ONLY_TASKS])

        def test_generic_terms_still_extracted(self):
            # 3）通用词仍保留在主题词集里（extract 不动）：它们参与
            # 组合命中判定与摘要，只是不再单独构成命中。
            terms = self.fleet_send.extract_topic_words(TITLE_693)
            for word in ("ui", "usage", "member", "agent", "用量", "成员"):
                self.assertIn(word, terms)
            for word in ("ui", "frontend", "界面", "usage", "用量",
                         "member", "agent", "成员"):
                self.assertIn(word, self.fleet_send.TOPIC_GENERIC_TERMS)

        def test_multi_generic_combination_not_hit(self):
            # 4）多词通用组合也不拦：文件名同时含 member+usage、任
            # 务同时含 agent/member/ui/成员，都只是通用词组合。
            self._write_repo_script("member_usage.py",
                                    "#!/usr/bin/env python3\n")
            self._generic_only_tasks()
            recent = self.fleet_send.list_recent_tasks(now=NOW)
            terms = self.fleet_send.extract_topic_words(TITLE_693)
            self.assertEqual(
                self.fleet_send.check_topic_repo(terms, str(self.work), set()),
                [])
            self.assertEqual(
                self.fleet_send.check_topic_tasks(terms, recent), [])
            # 该文件确在通用词专属候选里（不是“没扫到”才放行）。
            generic = self.fleet_send.check_topic_repo_generic_only(
                terms, str(self.work), set())
            self.assertEqual([g[0] for g in generic], ["member_usage.py"])
            self.assertEqual(sorted(generic[0][2]), ["member", "usage"])


    class TestRealDuplicatesStillBlocked(TopicTestBase):
        def test_real_duplicate_repo_still_blocked(self):
            # 5）真实重复实现仍拦（仓库）：用量周报对
            # weekly_usage_report.py，命中含周报/weekly/report 等
            # 非通用词，exit 6。
            self._write_repo_script("weekly_usage_report.py",
                                    "#!/usr/bin/env python3\n")
            terms = self.fleet_send.extract_topic_words(TITLE_WEEKLY)
            hits = self.fleet_send.check_topic_repo(
                terms, str(self.work), set())
            self.assertEqual([h[0] for h in hits], ["weekly_usage_report.py"])
            self.assertIn("weekly", hits[0][2])
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "usage_weekly_report.py", "worker-02", TITLE_WEEKLY,
                 "再派一次用量周报"])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])

        def test_real_duplicate_task_still_blocked(self):
            # 6）真实重复实现仍拦（任务）：同标题旧任务 #567 在近
            # 30 天内，exit 6。
            self.tasks = [self._task(567, TITLE_WEEKLY, 5)]
            recent = self.fleet_send.list_recent_tasks(now=NOW)
            terms = self.fleet_send.extract_topic_words(TITLE_WEEKLY)
            hits = self.fleet_send.check_topic_tasks(terms, recent)
            self.assertEqual([h[0] for h in hits], [567])
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "usage_weekly_report2.py", "worker-02", TITLE_WEEKLY,
                 "再派一次用量周报"])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])
            self.assertIn("567", out)

        def test_identical_specific_title_still_blocked(self):
            # 7）逐字相同的标题仍是真重复：#693 原标题对 #693 自身，
            # 具体词（行显示数据时间/期标记）命中，exit 6。验收说的
            # “#693 同款标题”是同款新标题（具体词不同），不是逐字
            # 重派——逐字重派按既有口径（#602/#645 同款断言）本就该拦。
            self.tasks = [self._task(693, TITLE_693, 1)]
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "console-ui-693b.html", "worker-02", TITLE_693, "原样再派"])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])
            self.assertIn("693", out)
            self.assertIn("行显示数据时间", out)

        def test_multi_specific_combination_hits(self):
            # 8）多词组合命中：标题与文件/任务共享 ≥2 个非通用主题词
            # （控制台+头像），照样拦。
            self._write_repo_script("console-avatar.html", "<!-- console -->\n")
            terms = self.fleet_send.extract_topic_words("控制台成员头像")
            hits = self.fleet_send.check_topic_repo(
                terms, str(self.work), set())
            self.assertEqual([h[0] for h in hits], ["console-avatar.html"])
            self.assertIn("console", hits[0][2])
            self.assertIn("avatar", hits[0][2])
            self.tasks = [self._task(307, "成员头像：界面", 4)]
            recent = self.fleet_send.list_recent_tasks(now=NOW)
            task_hits = self.fleet_send.check_topic_tasks(terms, recent)
            self.assertEqual([h[0] for h in task_hits], [307])

        def test_single_specific_term_still_hits(self):
            # 9）单个非通用主题词命中也拦：规则不是“须 ≥2 个非通用
            # 词”，单个具体词（头像/avatar）已足够定位主题。
            self._write_repo_script("avatar_tool.py",
                                    "#!/usr/bin/env python3\n")
            terms = self.fleet_send.extract_topic_words("控制台成员头像")
            hits = self.fleet_send.check_topic_repo(
                terms, str(self.work), set())
            self.assertEqual([h[0] for h in hits], ["avatar_tool.py"])
            self.assertEqual(hits[0][2], ["avatar"])


    class TestMainGenericGate(TopicTestBase):
        def test_693_title_passes_main_exit0(self):
            # 10）#693 同款标题不带 --force 能建出任务：同款新标题
            # （具体词与 #693 不同）+ 通用词文件/任务在场，exit 0。
            # 注：此处标题把“过期标记”换成“过期徽标”，模拟总管复核
            # 用的同款新标题；逐字原标题见上一节第 7 项，仍属真重复。
            self.shared = set(GENERIC_ONLY_SHARED)
            self._generic_only_tasks()
            title = "UI：成员卡用量行显示数据时间与过期徽标"
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "console-ui-693.html", "worker-02", title, "同款新标题"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            records = self._records(self.dispatch_log)
            self.assertEqual(len(records), 1)
            topic_check = records[0]["topic_check"]
            self.assertFalse(topic_check["forced"])
            self.assertEqual(topic_check["topic_hits"], [])
            self.assertGreater(
                topic_check["generic_only"]["repo_count"], 0)
            self.assertGreater(
                topic_check["generic_only"]["task_count"], 0)

        def test_force_logs_topic_summary(self):
            # 11）--force 记录命中：真重复（用量周报）被 --force 越
            # 过时，派发日志里 topic_check.forced 为 True、topic_hits
            # 含周报命中；且 --force 不调 list_shared_files（既有口径）。
            self._write_repo_script("weekly_usage_report.py",
                                    "#!/usr/bin/env python3\n")
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--force", "--deliverables",
                 "usage_weekly_report.py", "worker-02", TITLE_WEEKLY,
                 "总管显式越过"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertEqual(self.list_calls, 0)
            self.assertIn("--force 已越过主题查重", err)
            records = self._records(self.dispatch_log)
            self.assertEqual(len(records), 1)
            topic_check = records[0]["topic_check"]
            self.assertTrue(topic_check["forced"])
            self.assertTrue(topic_check["topic_hits"])
            all_matched = [t for h in topic_check["topic_hits"]
                           for t in h["matched"]]
            # 仓库命中 matched 是文件名英文 token（weekly），任务命中
            # 才是中文原词（周报）；两者任一出现即证明命中被记下。
            self.assertTrue("周报" in all_matched or "weekly" in all_matched,
                            all_matched)
            self.assertIn("generic_only", topic_check)

        def test_force_generic_only_summary_logged(self):
            # 12）--force 下通用词专属候选也记摘要：#693 标题被越过
            # 时 topic_hits 为空、generic_only 记下工作树与任务条数。
            self._write_repo_script("console-member-detail.html",
                                    "<!-- member -->\n")
            self._generic_only_tasks()
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--force", "--deliverables",
                 "console-ui-693.html", "worker-02", TITLE_693,
                 "总管显式越过"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            records = self._records(self.dispatch_log)
            self.assertEqual(len(records), 1)
            topic_check = records[0]["topic_check"]
            self.assertTrue(topic_check["forced"])
            self.assertEqual(topic_check["topic_hits"], [])
            self.assertGreaterEqual(
                topic_check["generic_only"]["repo_count"], 1)
            self.assertEqual(
                topic_check["generic_only"]["task_count"],
                len(GENERIC_ONLY_TASKS))
            # transcript 与 dispatch-log 是同一条记录。
            self.assertEqual(self._records(self.transcript_file), records)

        def test_auto_bus_generic_words_still_excluded(self):
            # 13）既有通用词口径未动：#602 的“自动”/automatic 与
            # #645 的 bus 仍在提取阶段剔掉，具体词仍可定位主题。
            terms = self.fleet_send.extract_topic_words("自动改派前先发进度问询")
            self.assertNotIn("自动", terms)
            self.assertIn("进度问询", terms)
            terms = self.fleet_send.extract_topic_words(
                "bus_list_tasks 分页：limit/offset 参数")
            self.assertNotIn("bus", terms)
            self.assertIn("分页", terms)
            self.assertIn("limit", terms)
            self.assertIn("offset", terms)


    class TestExistingTopicSuites(TopicTestBase):
        def test_existing_topic_suites_pass(self):
            # 14）既有查重测试全过：仓库布局下直接跑三套既有主题查重
            # 测试文件（#571/#602/#645），须全过；本文件不在仓库布局
            # （既有测试文件不在 tests/ 下）时跳过，集成后复核。
            missing = [name for name in EXISTING_TOPIC_SUITES
                       if not (WORK / "tests" / name).exists()]
            if missing:
                self.skipTest(f"既有测试文件不在仓库布局：{missing}")
            for name in EXISTING_TOPIC_SUITES:
                proc = subprocess.run(
                    [sys.executable, str(WORK / "tests" / name)],
                    cwd=str(WORK), capture_output=True, text=True, timeout=300)
                self.assertEqual(proc.returncode, 0,
                                 f"{name} 失败：\n{proc.stdout}\n{proc.stderr}")
    return locals()
_register('test_fleet_send_topic_generic', _run_section(_section_test_fleet_send_topic_generic))

# ===== section: test_fleet_send_topic_generic2.py =====
def _section_test_fleet_send_topic_generic2():
    """test_fleet_send_topic_generic2.py — 任务 #708 主题查重领域通用词
    alert/overview/告警/总览/计数/摘要误拦修复测试（修法 a）。

    背景：#698 只收了 ui/usage/member/agent 四组通用词；12:49 轮
    #701 首派时标题「UI：总览页告警摘要区只留最高等级＋计数，其余
    折叠」仍被拦 exit 6，命中全是 alert/overview/告警/总览/计数这
    类单领域通用词——实测基线（v708）下 5 个共享区文件名只含
    alert/overview、近 30 天 #245/#246/#213 等只含 alert/告警，无
    一是“总览页告警摘要折叠”本身（共享区 69 个文件名含 alert、
    19 个含 overview）。修法 (a)：告警/总览/计数/摘要（中英三方写
    法，计数→count、摘要→summary 为本轮新补同义词映射）扩进
    TOPIC_GENERIC_TERMS，不单独构成命中；折叠/collapse 是区分动
    作，不进通用集、只补同义词映射以便分词切出干净主题词、改述重
    复仍能撞上；“其余”因分词切出后成泛指词，收进 TOPIC_STOPWORDS。
    未选修法 (b)（须含 ≥2 个不同非通用概念）：那会改动所有主题的
    命中语义、可能漏拦真重复（#698 同款理由），且本轮误拦纯属通用
    词表缺词，补表即够。extract_topic_words 与 _topic_match_is_hit
    不动；只改 TOPIC_SYNONYMS、TOPIC_GENERIC_TERMS、TOPIC_STOPWORDS
    三处集合与相关注释。
    运行：在 task-708 目录下
    python3 tests/test_fleet_send_topic_generic2.py，
    或 python3 -m unittest discover -s tests
    -p 'test_fleet_send_topic_generic2.py'。
    只用标准库；mcp 与三道守门均打桩，不联网、不读真实令牌（密钥用
    临时目录里的打桩文件）、不动现网文件。测试按仓库布局跑：用临时
    工作树模拟仓库，不把实时数值写死。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent
    NOW = datetime(2026, 12, 9, 3, 0, 0, tzinfo=timezone.utc)
    TITLE_701 = "UI：总览页告警摘要区只留最高等级＋计数，其余折叠"
    TITLE_701_REWORDED = "UI：总览页告警摘要只显示最高等级，其余折叠"
    TITLE_WEEKLY = "用量周报邮件脚本"

    # 只与 #701 标题共享领域通用词的旧任务（#245/#246/#213 取自真实
    # 任务表标题，#301 为同款构造）：修复后它们都不应再命中。
    GENERIC_ONLY_TASKS_701 = [
        (245, "告警推送静默规则", 3),
        (246, "总览页瘦身", 4),
        (213, "告警摘要", 5),
        (301, "告警计数展示", 2),
    ]
    # 只含领域通用词的共享区文件名（前 5 个取自真实共享区，后 2 个
    # 为同款构造，覆盖 count/summary 英文侧）。
    GENERIC_ONLY_SHARED_701 = {
        "alert_push.py",
        "alert_watchdog.py.b64",
        "alert_push-silence.py.b64",
        "console-overview-slim.html.b64",
        "test_console_overview_slim.mjs.b64",
        "alert_count.py",
        "overview_summary.html",
    }
    EXISTING_TOPIC_SUITES = [
        "test_fleet_send_topic_dupcheck.py",
        "test_fleet_send_topic_auto_stopword.py",
        "test_fleet_send_topic_bus_stopword.py",
        "test_fleet_send_topic_generic.py",
    ]


    def _load_fleet_send(tmpdir):
        """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
        模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
        shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
        (tmpdir / "relay-key.txt").write_text("test-bus-key")
        (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test_708", tmpdir / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    class TopicTestBase(unittest.TestCase):
        def setUp(self):
            self.tmp = Path(tempfile.mkdtemp(prefix="fleet708-"))
            self.fleet_send = _load_fleet_send(self.tmp)
            self.work = self.tmp / "worktree"
            self.work.mkdir()
            self._old_cwd = os.getcwd()
            os.chdir(self.work)
            # 任务 #598/#609：派发日志改道临时文件，打桩派发不写真实日志。
            self.transcript_file = self.tmp / "dispatch-transcript.jsonl"
            self.dispatch_log = self.tmp / "dispatch-log.jsonl"
            self._old_env = {}
            for key, path in (("FLEET_TRANSCRIPT_FILE", self.transcript_file),
                              ("FLEET_DISPATCH_LOG_FILE", self.dispatch_log)):
                self._old_env[key] = os.environ.get(key)
                os.environ[key] = str(path)
            self.created = []
            self.tasks = []
            self.shared = set()
            self.list_calls = 0
            self._orig = {}
            for name in ("usage_guard", "liveness_guard", "pause_guard",
                         "list_shared_files", "mcp", "read_head_seq"):
                self._orig[name] = getattr(self.fleet_send, name)
            self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
            self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
            self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
            self.fleet_send.list_shared_files = self._fake_list_shared
            self.fleet_send.mcp = self._fake_mcp
            self.fleet_send.read_head_seq = lambda: 4242

        def tearDown(self):
            for name, fn in self._orig.items():
                setattr(self.fleet_send, name, fn)
            for key, old in self._old_env.items():
                if old is None:
                    os.environ.pop(key, None)
                else:
                    os.environ[key] = old
            os.chdir(self._old_cwd)
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _fake_list_shared(self):
            self.list_calls += 1
            return set(self.shared)

        def _fake_mcp(self, name, args, timeout=30):
            if name == "bus_list_tasks":
                return {"tasks": self.tasks}
            if name == "bus_create_task":
                self.created.append(args)
                return {"id": 999, "title": args.get("title"),
                        "status": "queued", "assignee": args.get("assignee")}
            raise AssertionError(f"unexpected mcp call: {name}")

        def _task(self, task_id, title, days_ago, status="done"):
            created = (NOW - timedelta(days=days_ago)).isoformat().replace(
                "+00:00", "Z")
            return {"id": task_id, "title": title, "status": status,
                    "createdAt": created}

        def _generic_only_tasks_701(self):
            self.tasks = [self._task(i, t, d)
                          for i, t, d in GENERIC_ONLY_TASKS_701]

        def _run_main(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            code = 0
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    self.fleet_send.main(argv)
                except SystemExit as ex:
                    code = ex.code or 0
            return code, out.getvalue(), err.getvalue()

        def _write_repo_script(self, name, head):
            path = self.work / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(head, encoding="utf-8")

        def _records(self, path):
            if not path.exists():
                return []
            return [json.loads(line) for line in
                    path.read_text(encoding="utf-8").splitlines()
                    if line.strip()]


    class TestAlertOverviewGenericNotHit(TopicTestBase):
        def test_701_title_repo_not_hit(self):
            # 1）#701 标题不拦（仓库）：基线下 5 个共享区文件名只含
            # alert/overview 即命中，新口径下 0 个；且这 7 个文件确
            # 在通用词专属候选里（不是“没扫到”才放行）。
            terms = self.fleet_send.extract_topic_words(TITLE_701)
            hits = self.fleet_send.check_topic_repo(
                terms, str(self.work), GENERIC_ONLY_SHARED_701)
            self.assertEqual(hits, [])
            generic = self.fleet_send.check_topic_repo_generic_only(
                terms, str(self.work), GENERIC_ONLY_SHARED_701)
            self.assertEqual(len(generic), len(GENERIC_ONLY_SHARED_701))
            for _path, _where, matched in generic:
                self.assertTrue(
                    set(matched) <= self.fleet_send.TOPIC_GENERIC_TERMS,
                    f"通用词专属候选只应含通用词：{matched}")

        def test_701_title_tasks_not_hit(self):
            # 2）#701 标题不拦（任务）：#245/#246/#213/#301 只共享
            # alert/overview/告警/总览/计数，基线下全命中，新口径下
            # 0 个；通用词专属候选按 id 全在。
            self._generic_only_tasks_701()
            recent = self.fleet_send.list_recent_tasks(now=NOW)
            terms = self.fleet_send.extract_topic_words(TITLE_701)
            hits = self.fleet_send.check_topic_tasks(terms, recent)
            self.assertEqual(hits, [])
            generic = self.fleet_send.check_topic_tasks_generic_only(
                terms, recent)
            self.assertEqual([h[0] for h in generic],
                             [i for i, _t, _d in GENERIC_ONLY_TASKS_701])

        def test_generic_terms_expanded(self):
            # 3）通用词表确已扩进 alert/overview 领域：中英三方写法
            # 齐全；折叠/collapse 是区分动作，不进通用集。
            for word in ("alert", "overview", "告警", "总览",
                         "count", "计数", "summary", "摘要"):
                self.assertIn(word, self.fleet_send.TOPIC_GENERIC_TERMS)
            self.assertEqual(
                self.fleet_send.TOPIC_SYNONYMS.get("计数"), {"count"})
            self.assertEqual(
                self.fleet_send.TOPIC_SYNONYMS.get("摘要"), {"summary"})
            self.assertEqual(
                self.fleet_send.TOPIC_SYNONYMS.get("折叠"), {"collapse"})
            self.assertNotIn("折叠", self.fleet_send.TOPIC_GENERIC_TERMS)
            self.assertNotIn("collapse", self.fleet_send.TOPIC_GENERIC_TERMS)

        def test_synonym_mapping_applied(self):
            # 4）同义词映射生效：计数→count、摘要→summary、折叠→
            # collapse 均进主题词集；“其余”已是停用词，不再成词。
            terms = self.fleet_send.extract_topic_words("告警计数")
            self.assertIn("count", terms)
            self.assertIn("计数", terms)
            terms = self.fleet_send.extract_topic_words("告警摘要折叠")
            for word in ("摘要", "summary", "折叠", "collapse"):
                self.assertIn(word, terms)
            self.assertEqual(
                self.fleet_send.extract_topic_words("其余折叠"),
                {"折叠", "collapse"})
            self.assertIn("其余", self.fleet_send.TOPIC_STOPWORDS)

        def test_multi_generic_combination_not_hit(self):
            # 5）多词领域通用组合也不拦：文件名同时含 alert+count、
            # overview+summary，任务同时含告警+计数+总览，都只是通
            # 用词组合。
            self._write_repo_script("alert_count.py",
                                    "#!/usr/bin/env python3\n")
            self._write_repo_script("overview_summary.html",
                                    "<!-- overview -->\n")
            self._generic_only_tasks_701()
            recent = self.fleet_send.list_recent_tasks(now=NOW)
            terms = self.fleet_send.extract_topic_words(TITLE_701)
            self.assertEqual(
                self.fleet_send.check_topic_repo(terms, str(self.work), set()),
                [])
            self.assertEqual(
                self.fleet_send.check_topic_tasks(terms, recent), [])
            generic = self.fleet_send.check_topic_repo_generic_only(
                terms, str(self.work), set())
            self.assertEqual(sorted(g[0] for g in generic),
                             ["alert_count.py", "overview_summary.html"])

        def test_english_only_generic_title_not_hit(self):
            # 6）纯英文领域通用词标题也不拦：alert/overview/count/
            # summary/ui 全是通用词，对 alert/overview 文件与旧任务
            # 均不命中。
            terms = self.fleet_send.extract_topic_words(
                "alert overview count summary UI")
            self.assertTrue(
                terms <= self.fleet_send.TOPIC_GENERIC_TERMS,
                f"英文通用词标题的主题词应全是通用词：{terms}")
            hits = self.fleet_send.check_topic_repo(
                terms, str(self.work), GENERIC_ONLY_SHARED_701)
            self.assertEqual(hits, [])
            self._generic_only_tasks_701()
            recent = self.fleet_send.list_recent_tasks(now=NOW)
            self.assertEqual(
                self.fleet_send.check_topic_tasks(terms, recent), [])


    class TestRealDuplicatesStillBlocked(TopicTestBase):
        def test_exact_redispatch_701_blocked(self):
            # 7）逐字重派 #701 仍是真重复：#701 自身在近 30 天内，
            # 具体词（折叠/区只留最高等级）命中，exit 6。
            self.tasks = [self._task(701, TITLE_701, 1)]
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "console-overview-701b.html", "worker-02", TITLE_701,
                 "原样再派"])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])
            self.assertIn("701", out)

        def test_reworded_duplicate_still_blocked(self):
            # 8）改述重复仍拦：同款新标题与 #701 共享折叠/collapse
            # 区分动作，check 与派发口径都应命中，exit 6。
            self.tasks = [self._task(701, TITLE_701, 1)]
            recent = self.fleet_send.list_recent_tasks(now=NOW)
            terms = self.fleet_send.extract_topic_words(TITLE_701_REWORDED)
            hits = self.fleet_send.check_topic_tasks(terms, recent)
            self.assertEqual([h[0] for h in hits], [701])
            self.assertIn("折叠", hits[0][2])
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "console-overview-701c.html", "worker-02",
                 TITLE_701_REWORDED, "改述再派"])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])

        def test_real_duplicate_alert_theme_still_blocked(self):
            # 9）真实告警主题重复仍拦：通用词扩表不能把真重复也放
            # 行——新标题与 #245 共享推送/静默等非通用词，exit 6。
            self.tasks = [self._task(245, "告警推送静默规则", 3)]
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "alert_push_v2.py", "worker-02", "告警推送静默规则升级",
                 "再派一次告警静默"])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])
            self.assertIn("245", out)

        def test_single_specific_term_still_hits(self):
            # 10）单个非通用主题词命中也拦：规则不是“须 ≥2 个非通
            # 用词”——修法 (a) 不改命中语义，单个具体词（折叠）已足
            # 够定位主题。
            self._write_repo_script("alert_collapse.py",
                                    "#!/usr/bin/env python3\n")
            terms = self.fleet_send.extract_topic_words("告警折叠")
            hits = self.fleet_send.check_topic_repo(
                terms, str(self.work), set())
            self.assertEqual([h[0] for h in hits], ["alert_collapse.py"])
            self.assertIn("collapse", hits[0][2])


    class TestMainGeneric2Gate(TopicTestBase):
        def test_701_title_passes_main_exit0(self):
            # 11）#701 同款标题不带 --force 能建出任务：通用词文件/
            # 任务在场，exit 0；派发日志 topic_check 记命中为空、
            # generic_only 记下两路条数。
            self.shared = set(GENERIC_ONLY_SHARED_701)
            self._generic_only_tasks_701()
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "console-overview-701.html", "worker-02", TITLE_701,
                 "同款新标题"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            records = self._records(self.dispatch_log)
            self.assertEqual(len(records), 1)
            topic_check = records[0]["topic_check"]
            self.assertFalse(topic_check["forced"])
            self.assertEqual(topic_check["topic_hits"], [])
            self.assertGreater(
                topic_check["generic_only"]["repo_count"], 0)
            self.assertGreater(
                topic_check["generic_only"]["task_count"], 0)

        def test_force_generic_only_summary_logged(self):
            # 12）--force 下通用词专属候选也记摘要：#701 标题被越过
            # 时 topic_hits 为空、generic_only 记下工作树与任务条数；
            # 且 --force 不调 list_shared_files（既有口径）。
            self._write_repo_script("alert_overview.py",
                                    "#!/usr/bin/env python3\n")
            self._generic_only_tasks_701()
            code, out, err = self._run_main(
                ["fleet_send.py", "task", "--force", "--deliverables",
                 "console-overview-701.html", "worker-02", TITLE_701,
                 "总管显式越过"])
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertEqual(self.list_calls, 0)
            records = self._records(self.dispatch_log)
            self.assertEqual(len(records), 1)
            topic_check = records[0]["topic_check"]
            self.assertTrue(topic_check["forced"])
            self.assertEqual(topic_check["topic_hits"], [])
            self.assertGreaterEqual(
                topic_check["generic_only"]["repo_count"], 1)
            self.assertEqual(
                topic_check["generic_only"]["task_count"],
                len(GENERIC_ONLY_TASKS_701))


    class TestExistingTopicSuites(TopicTestBase):
        def test_existing_topic_suites_pass(self):
            # 13）既有查重测试全过：仓库布局下直接跑四套既有主题查重
            # 测试文件（#571/#602/#645/#698），须全过；本文件不在
            # 仓库布局（既有测试文件不在 tests/ 下）时跳过，集成后复核。
            missing = [name for name in EXISTING_TOPIC_SUITES
                       if not (WORK / "tests" / name).exists()]
            if missing:
                self.skipTest(f"既有测试文件不在仓库布局：{missing}")
            for name in EXISTING_TOPIC_SUITES:
                proc = subprocess.run(
                    [sys.executable, str(WORK / "tests" / name)],
                    cwd=str(WORK), capture_output=True, text=True, timeout=300)
                self.assertEqual(proc.returncode, 0,
                                 f"{name} 失败：\n{proc.stdout}\n{proc.stderr}")
    return locals()
_register('test_fleet_send_topic_generic2', _run_section(_section_test_fleet_send_topic_generic2))

# ===== section: test_fleet_send_topic_generic3.py =====
def _section_test_fleet_send_topic_generic3():
    """test_fleet_send_topic_generic3.py — 任务 #724 主题查重通用词再扩测试。

    覆盖 fleet_send.py 的 #724 修法（修法 a）：控制台/console、fleet/
    send/check/topic、precheck/预检、asof、台账、夹具、覆盖、返工扩进
    TOPIC_GENERIC_TERMS，版本号 token（v82/v83）提词时跳过。
    夹具模拟 #716/#717/#718/#719 四次首派时的状态：共享区与近 30 天
    任务里有那些标题当时撞上的通用词命中（console-* 文件、fleet-*
    文件、asof 文件、预检夹具文件、v82 文件、#700/#705/#714 等旧任
    务），但 #716-#719 本身尚未建出。断言四款标题不带 --force 能建出，
    真重复（旧任务原标题、改述后仍共享核心词）仍拦，既有核心词
    （周报/report）仍拦。
    运行：python3 tests/test_fleet_send_topic_generic3.py（在 task-724
    目录下）或 python3 -m unittest discover -s tests -p
    'test_fleet_send_topic_generic3.py'。只用标准库；mcp 与三道守门均
    打桩，不联网、不读真实密钥文件（被测脚本拷进临时目录，配打桩
    relay-key.txt / chovy-agent-token.txt）、工作树用临时目录模拟。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent

    TITLE_716 = "返工 #714：控制台扫描告警补丁改到 v82"
    TITLE_717 = "用量台账 asof 时区与格式校验"
    TITLE_718 = "fleet_send --check-topic 干跑预检"
    TITLE_719 = "夹具预检覆盖 .html 引用"

    # 首派时已存在的共享区文件：console-*、fleet-*、asof、预检夹具、
    # v82 版本文件、周报脚本（真重复对照）。
    SHARED_FIXTURE = {
        "console-alert-history.html.b64",
        "console-overview-slim.html",
        "console-member-detail.html",
        "console-inbox-page.html.b64",
        "fleet_send.py.b64",
        "fleet-ws-v82-scan.mjs",
        "fleet-watch2.py",
        "fleet_ws.py",
        "tests/test_console_usage_card_asof.mjs",
        "tests/test_run_tests_fixture_precheck.py",
        "server-review-precheck-fix.mjs.b64",
        "server-v82.mjs.b64",
        "task-714/fleet-ws-v82-scan.mjs.b64",
        "weekly_usage_report.py",
    }

    # 首派时已存在的近 30 天任务（#716-#719 本身尚未建出）。
    TASKS_FIXTURE = [
        (700, "返工 #696：成员卡两条规则补 margin-top 并订正回报数字"),
        (705, "性能：控制台增量刷新（/api/state 差量或 SSE）"),
        (711, "功能：控制台频道讨论服务端（频道列表／串读取／发串／串内回复）"),
        (712, "功能：控制台频道讨论界面（频道视图／新建讨论／串内回复）"),
        (714, "安全与权限：共享工作区写入内容密钥扫描告警"),
        (693, "UI：成员卡用量行显示数据时间与过期标记"),
        (581, "修复自动催报 asof 解析"),
        (339, "用量自报：更新用量台账"),
        (650, "测试夹具预检返工：基线错版误报"),
        (648, "测试夹具预检"),
        (367, "修复模板派发字段不一致：桩测试覆盖 agent、assignee 四种情况"),
        (362, "总览成员卡片显示真实头像：桩测试覆盖有头像无头像两分支"),
        (567, "用量周报邮件脚本"),
        (675, "控制台实时收件箱改读 journal 合并"),
    ]


    def _load_fleet_send(tmpdir):
        shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
        (tmpdir / "relay-key.txt").write_text("test-bus-key")
        (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_generic2_under_test", tmpdir / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    class Generic2TestBase(unittest.TestCase):
        def setUp(self):
            self.tmp = Path(tempfile.mkdtemp(prefix="fleet724-"))
            self.fleet_send = _load_fleet_send(self.tmp)
            self.work = self.tmp / "worktree"
            self.work.mkdir()
            self._old_cwd = os.getcwd()
            os.chdir(self.work)
            self._old_env = {}
            for key in ("FLEET_TRANSCRIPT_FILE", "FLEET_DISPATCH_LOG_FILE"):
                self._old_env[key] = os.environ.get(key)
                os.environ[key] = str(self.tmp / (key.lower() + ".jsonl"))
            self.created = []
            self._orig = {}
            for name in ("usage_guard", "liveness_guard", "pause_guard",
                         "list_shared_files", "mcp"):
                self._orig[name] = getattr(self.fleet_send, name)
            self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
            self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
            self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
            self.fleet_send.list_shared_files = lambda: set(SHARED_FIXTURE)
            self.fleet_send.mcp = self._fake_mcp
            self.tasks = list(TASKS_FIXTURE)

        def tearDown(self):
            for name, fn in self._orig.items():
                setattr(self.fleet_send, name, fn)
            for key, val in self._old_env.items():
                if val is None:
                    os.environ.pop(key, None)
                else:
                    os.environ[key] = val
            os.chdir(self._old_cwd)
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _fake_mcp(self, name, args, timeout=30):
            if name == "bus_list_tasks":
                now = datetime.now(timezone.utc)
                return {"tasks": [
                    {"id": i, "title": t, "status": "done",
                     "createdAt": (now - timedelta(days=1)).isoformat()
                     .replace("+00:00", "Z")}
                    for i, t in self.tasks]}
            if name == "bus_create_task":
                self.created.append(args)
                return {"id": 999, "title": args.get("title")}
            raise AssertionError(f"unexpected mcp call: {name}")

        def _run_main(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            code = 0
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    self.fleet_send.main(argv)
                except SystemExit as ex:
                    code = ex.code or 0
            text = out.getvalue().strip()
            data = json.loads(text) if text.startswith("{") else None
            return code, data, out.getvalue(), err.getvalue()

        def _dispatch(self, title):
            return self._run_main(
                ["fleet_send.py", "task", "--deliverables",
                 "tests/test_new_724.py", "worker-02", title, "正文"])


    class TestFourTitlesDispatch(Generic2TestBase):
        """#716/#717/#718/#719 四款标题不带 --force 能建出。"""

        def test_716_title_blocked_by_scan_core_word(self):
            # #1887: #1586 made scan a core-word synonym of the scan
            # term in TITLE_716, so it now legitimately hits the scan
            # fixture files / #714. The pre-#1586 allow assertion is
            # an obsolete snapshot and is retired; do not re-allow it.
            code, data, out, err = self._dispatch(TITLE_716)
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])
            self.assertIn("scan", out)

        def test_716_generic_words_without_scan_dispatch(self):
            # Live #724 spec retained: generic words alone (console /
            # alert / rework / version token) must not block dispatch.
            title = TITLE_716.replace("扫描", "")
            code, data, out, err = self._dispatch(title)
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            self.assertEqual(self.created[0]["title"], title)

        def test_717_title_dispatches(self):
            code, data, out, err = self._dispatch(TITLE_717)
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)

        def test_718_title_dispatches(self):
            code, data, out, err = self._dispatch(TITLE_718)
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)

        def test_719_title_dispatches(self):
            code, data, out, err = self._dispatch(TITLE_719)
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)


    class TestRealDuplicateStillBlocked(Generic2TestBase):
        """真重复仍拦：旧任务原标题、改述后仍共享核心词。"""

        def test_exact_repeat_of_old_task_blocked(self):
            code, data, out, err = self._dispatch(
                "返工 #696：成员卡两条规则补 margin-top 并订正回报数字")
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])
            self.assertIn("topic_hits", out)

        def test_reworded_repeat_blocked_by_core_word(self):
            # 与 #705 改述重复：共享性能/增量刷/SSE 等核心词，版本号
            # 不同不影响判定。
            code, data, out, err = self._dispatch(
                "性能：控制台增量刷新改走 SSE")
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])
            self.assertIn("705", out)

        def test_weekly_theme_still_blocked(self):
            (self.work / "weekly_usage_report.py").write_text(
                "#!/usr/bin/env python3\n", encoding="utf-8")
            code, data, out, err = self._dispatch("用量周报邮件脚本")
            self.assertEqual(code, 6, out + err)
            self.assertEqual(self.created, [])


    class TestCheckTopicDryRun(Generic2TestBase):
        """新版 --check-topic 对四款标题放行、对真重复拦截。"""

        def test_check_topic_three_titles_allow_716_blocks(self):
            # #1887: TITLE_716 blocks on the scan core word (#1586);
            # the other three #724 titles still allow.
            for title in (TITLE_717, TITLE_718, TITLE_719):
                code, data, out, err = self._run_main(
                    ["fleet_send.py", "--check-topic", title])
                self.assertEqual(code, 0, f"{title}: {out} {err}")
                self.assertEqual(data["verdict"], "allow")
                self.assertEqual(data["repo_hits"], [])
                self.assertEqual(data["task_hits"], [])
            code, data, out, err = self._run_main(
                ["fleet_send.py", "--check-topic", TITLE_716])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(data["verdict"], "block")
            matched = [w for hit in data["repo_hits"]
                       for w in hit["matched"]]
            self.assertIn("scan", matched)

        def test_check_topic_duplicate_blocked(self):
            code, data, out, err = self._run_main(
                ["fleet_send.py", "--check-topic",
                 "返工 #696：成员卡两条规则补 margin-top 并订正回报数字"])
            self.assertEqual(code, 6, out + err)
            self.assertEqual(data["verdict"], "block")


    class TestGenericTermsUnit(Generic2TestBase):
        """通用词与版本号 token 的单元口径。"""

        def test_version_token_not_a_topic_word(self):
            terms = self.fleet_send.extract_topic_words(TITLE_716)
            self.assertNotIn("v82", terms)
            self.assertIn("扫描", terms)
            self.assertNotIn(
                "v83", self.fleet_send.extract_topic_words("升级到 v83"))

        def test_console_only_is_generic_only(self):
            report = self.fleet_send.run_topic_check(
                "控制台", str(self.work), shared_names=set(SHARED_FIXTURE),
                recent=[(i, t, "") for i, t in self.tasks])
            self.assertEqual(report["repo_hits"], [])
            self.assertEqual(report["task_hits"], [])
            self.assertGreater(len(report["repo_generic"]), 0)
            self.assertGreater(len(report["task_generic"]), 0)
    return locals()
_register('test_fleet_send_topic_generic3', _run_section(_section_test_fleet_send_topic_generic3))

# ===== section: test_fleet_send_transcript.py =====
def _section_test_fleet_send_transcript():
    """test_fleet_send_transcript.py — 任务 #590 派发调用全量日志留存测试。

    覆盖 fleet_send.py 任务 #590 的改动：每次 task 派发调用追加一条
    记录进本地 dispatch-transcript.jsonl（仓库根，不入库，.gitignore
    补一行忽略规则），记录含 at、命令与参数（不含令牌值）、调用结
    果（建出的任务号或失败原因）、bus_create_task 原始响应或超时详
    情、读回确认各次尝试的结果与耗时、调用前后 headSeq。
    运行：在 task-590 目录下 python3 tests/test_fleet_send_transcript.py，
    或 python3 -m unittest discover -s tests -p 'test_fleet_send_transcript.py'。
    只用标准库；mcp、三道守门、headSeq 读取均打桩，不联网、不读真
    实令牌（密钥用临时目录里的打桩文件）、不动现网文件；time.sleep
    打桩，不真睡。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent
    TITLE = "派发日志留存演练标题"


    def _load_fleet_send(tmpdir):
        """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
        模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
        shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
        (tmpdir / "relay-key.txt").write_text("test-bus-key")
        (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test_590", tmpdir / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    def _iso(dt):
        return dt.isoformat().replace("+00:00", "Z")


    class TranscriptTestBase(unittest.TestCase):
        def setUp(self):
            self.tmp = Path(tempfile.mkdtemp(prefix="fleet590-"))
            self.fleet_send = _load_fleet_send(self.tmp)
            self.work = self.tmp / "worktree"
            self.work.mkdir()
            self._old_cwd = os.getcwd()
            os.chdir(self.work)
            self.transcript_file = self.tmp / "dispatch-transcript.jsonl"
            self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
            os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)
            self.created = []          # bus_create_task 收到过的调用参数
            self.create_mode = "ok"    # ok | timeout
            self.list_plan = ["ok"]    # 每次 bus_list_tasks 的行为：ok | boom
            self.list_calls = 0
            self.sleep_calls = []      # time.sleep 收到过的秒数
            self.tasks = []            # bus_list_tasks 返回的任务表
            self.headseq_plan = []     # read_head_seq 依次返回的值
            self.headseq_calls = 0
            self._orig = {}
            for name in ("usage_guard", "liveness_guard", "pause_guard",
                         "list_shared_files", "mcp", "time", "read_head_seq"):
                self._orig[name] = getattr(self.fleet_send, name)
            self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
            self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
            self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
            self.fleet_send.list_shared_files = lambda: set()
            self.fleet_send.mcp = self._fake_mcp
            self.fleet_send.read_head_seq = self._fake_head_seq
            fake_time = types.SimpleNamespace(sleep=self._fake_sleep)
            self.fleet_send.time = fake_time

        def tearDown(self):
            for name, fn in self._orig.items():
                setattr(self.fleet_send, name, fn)
            if self._old_transcript_env is None:
                os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
            else:
                os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
            os.chdir(self._old_cwd)
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _fake_sleep(self, seconds):
            self.sleep_calls.append(seconds)

        def _fake_head_seq(self):
            self.headseq_calls += 1
            if self.headseq_calls <= len(self.headseq_plan):
                return self.headseq_plan[self.headseq_calls - 1]
            return self.headseq_plan[-1] if self.headseq_plan else None

        def _fake_mcp(self, name, args, timeout=30):
            if name == "bus_list_tasks":
                self.list_calls += 1
                mode = (self.list_plan[self.list_calls - 1]
                        if self.list_calls <= len(self.list_plan)
                        else self.list_plan[-1])
                if mode == "boom":
                    raise RuntimeError("bus down")
                return {"tasks": list(self.tasks)}
            if name == "bus_create_task":
                self.created.append(args)
                if self.create_mode == "timeout":
                    raise TimeoutError("timed out")
                return {"id": 999, "title": args.get("title"),
                        "status": "queued", "assignee": args.get("assignee")}
            raise AssertionError(f"unexpected mcp call: {name}")

        def _run_main(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            code = 0
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    self.fleet_send.main(argv)
                except SystemExit as ex:
                    code = ex.code or 0
            return code, out.getvalue(), err.getvalue()

        def _argv(self, title=TITLE, body="正文"):
            return ["fleet_send.py", "task", "worker-02", title, body]

        def _task_now(self, task_id, title, offset_s=0, status="queued",
                      assignee="worker-02"):
            created = (datetime.now(timezone.utc)
                       + timedelta(seconds=offset_s))
            return {"id": task_id, "title": title, "status": status,
                    "assignee": assignee, "createdAt": _iso(created)}

        def _records(self):
            if not self.transcript_file.exists():
                return []
            return [json.loads(line) for line in
                    self.transcript_file.read_text(encoding="utf-8")
                    .splitlines() if line.strip()]


    class TestTranscriptRecords(TranscriptTestBase):
        def test_create_success_records_task_id_and_headseq(self):
            # 验收 1：建出成功记任务号与 headSeq 前后值、原始响应。
            self.headseq_plan = [100, 101]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            self.assertEqual(self.headseq_calls, 2, "调用前后各读一次 headSeq")
            records = self._records()
            self.assertEqual(len(records), 1, "一次派发恰好一条记录")
            rec = records[0]
            self.assertEqual(rec["outcome"], "created")
            self.assertEqual(rec["task_id"], 999)
            self.assertEqual(rec["status"], "queued")
            self.assertEqual(rec["head_seq_before"], 100)
            self.assertEqual(rec["head_seq_after"], 101)
            self.assertEqual(rec["create_response"]["id"], 999)
            self.assertIsNone(rec["dispatch_error"])
            self.assertEqual(rec["confirm_attempts"], [])
            self.assertEqual(rec["command"], "task")
            self.assertEqual(rec["args"]["assignee"], "worker-02")
            self.assertEqual(rec["args"]["title"], TITLE)
            self.assertIn("T", rec["at"], "at 为 UTC ISO 时间")

        def test_timeout_then_readback_records_retry_attempts(self):
            # 验收 2：超时后读回找到任务，记重试各次结果与耗时。
            self.create_mode = "timeout"
            self.list_plan = ["boom", "ok"]
            self.tasks = [self._task_now(701, TITLE, offset_s=0)]
            self.headseq_plan = [200, 201]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1, "只建一次任务，不重复建")
            records = self._records()
            self.assertEqual(len(records), 1)
            rec = records[0]
            self.assertEqual(rec["outcome"], "timeout_confirmed")
            self.assertEqual(rec["task_id"], 701)
            self.assertEqual(rec["status"], "queued")
            self.assertIn("timed out", rec["dispatch_error"])
            self.assertEqual(rec["head_seq_before"], 200)
            self.assertEqual(rec["head_seq_after"], 201)
            attempts = rec["confirm_attempts"]
            self.assertEqual(len(attempts), 2, "读回恰好两次")
            self.assertFalse(attempts[0]["ok"])
            self.assertEqual(attempts[0]["attempt"], 1)
            self.assertIn("bus down", attempts[0]["error"])
            self.assertTrue(attempts[1]["ok"])
            self.assertEqual(attempts[1]["found_task_id"], 701)
            self.assertEqual(attempts[1]["found_status"], "queued")
            for a in attempts:
                self.assertIsInstance(a["duration_s"], (int, float))
                self.assertGreaterEqual(a["duration_s"], 0)

        def test_readback_failure_records_manual_check_hint(self):
            # 验收 3：两次读回都失败，记录失败原因与人工核对提示，exit 1。
            self.create_mode = "timeout"
            self.list_plan = ["boom", "boom"]
            self.headseq_plan = [300, 300]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 1, out + err)
            self.assertIn("请人工核对", out)
            records = self._records()
            self.assertEqual(len(records), 1, "失败的派发调用也要留记录")
            rec = records[0]
            self.assertEqual(rec["outcome"], "confirm_failed")
            self.assertIsNone(rec["task_id"])
            self.assertIn("timed out", rec["dispatch_error"])
            self.assertEqual(len(rec["confirm_attempts"]), 2)
            self.assertTrue(all(not a["ok"] for a in rec["confirm_attempts"]))
            self.assertIn("请人工核对", rec["manual_check_hint"])
            self.assertIn("中转任务表", rec["manual_check_hint"])

        def test_headseq_unreadable_records_null_without_blocking(self):
            # 验收 4：headSeq 读不到记 null，不阻塞派发，正常退出。
            self.headseq_plan = [None, None]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            self.assertIn("999", out)
            records = self._records()
            self.assertEqual(len(records), 1)
            self.assertIsNone(records[0]["head_seq_before"])
            self.assertIsNone(records[0]["head_seq_after"])
            self.assertEqual(records[0]["outcome"], "created")

        def test_read_head_seq_returns_none_on_http_error(self):
            # 验收 4 补充：真实 read_head_seq 遇网络/解析失败返回 None，
            # 不抛异常（打桩 OPENER.open 抛错）。
            real_head_seq = self._orig["read_head_seq"]
            orig_opener = self.fleet_send.OPENER

            class _BoomOpener:
                def open(self, *a, **k):
                    raise RuntimeError("tunnel down")

            try:
                self.fleet_send.OPENER = _BoomOpener()
                self.assertIsNone(real_head_seq())
            finally:
                self.fleet_send.OPENER = orig_opener

        def test_token_values_never_enter_log(self):
            # 验收 5：令牌值不进日志——标题/正文里夹带令牌原文也被清洗。
            # #1887: lazy secrets (#1557) renamed KEY/TOK to _KEY/_TOK
            # behind _secrets(); stub values still come from tmp files.
            bus_key, chovy_token = self.fleet_send._secrets()
            self.headseq_plan = [400, 401]
            sneaky_title = f"演练标题 {chovy_token}"
            sneaky_body = f"正文夹带 {bus_key} 与 {chovy_token}"
            code, out, err = self._run_main(self._argv(sneaky_title, sneaky_body))
            self.assertEqual(code, 0, out + err)
            raw = self.transcript_file.read_text(encoding="utf-8")
            self.assertNotIn(bus_key, raw, "bus-key 原文不得进日志")
            self.assertNotIn(chovy_token, raw, "chovy token 原文不得进日志")
            self.assertIn("[REDACTED]", raw)
            rec = self._records()[0]
            self.assertNotIn(chovy_token, rec["args"]["title"])
            self.assertNotIn(bus_key, rec["args"]["body"])

        def test_guard_blocked_writes_no_record_and_keeps_exit_code(self):
            # 验收 6 回归：守门拦截时根本没有派发调用，不记日志、
            # 退出码与旧行为一致（用量守门 exit 3）。
            self.fleet_send.usage_guard = lambda a: (
                True, {"agent": a, "reason": "weekly usage at/over pause line"})
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 3, out + err)
            self.assertFalse(self.transcript_file.exists(),
                             "未发生派发调用，不应产生日志文件")
            self.assertEqual(self.headseq_calls, 0, "守门拦截不读 headSeq")
            self.assertEqual(self.created, [])

        def test_gitignore_line_added_once(self):
            # 验收 7：日志同目录 .gitignore 补一行忽略规则，多次派发不重复。
            self.headseq_plan = [500, 501]
            code, _, _ = self._run_main(self._argv())
            self.assertEqual(code, 0)
            gitignore = self.tmp / ".gitignore"
            self.assertTrue(gitignore.exists())
            lines = gitignore.read_text(encoding="utf-8").splitlines()
            self.assertEqual(lines.count("dispatch-transcript.jsonl"), 1)
            self.headseq_plan = [502, 503]
            code, _, _ = self._run_main(self._argv("第二条演练标题", "正文二"))
            self.assertEqual(code, 0)
            lines = gitignore.read_text(encoding="utf-8").splitlines()
            self.assertEqual(lines.count("dispatch-transcript.jsonl"), 1,
                             "第二次派发不重复补行")
            self.assertEqual(len(self._records()), 2, "记录追加，不覆盖")

        def test_normal_create_output_unchanged(self):
            # 验收 6 回归：正常建任务的 stdout/退出码与旧版一致，
            # 不含 timeout_confirmed，日志 outcome 为 created。
            self.headseq_plan = [600, 601]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            self.assertIn("999", out)
            self.assertNotIn("timeout_confirmed", out)
            data = json.loads(out)
            self.assertEqual(data["id"], 999)
            self.assertEqual(self.list_calls, 0, "正常建任务不读回")
            self.assertEqual(self.sleep_calls, [])
            rec = self._records()[0]
            self.assertEqual(rec["outcome"], "created")
    return locals()
_register('test_fleet_send_transcript', _run_section(_section_test_fleet_send_transcript))

# ===== section: test_fleet_send_transcript_isolation.py =====
def _section_test_fleet_send_transcript_isolation():
    """test_fleet_send_transcript_isolation.py — 任务 #598 派发日志污染隔离测试。

    回归上轮总管复跑旧派发路径测试时，两条 task_id 777 打桩记录写进
    真实 dispatch-transcript.jsonl 的问题。修法（任务 #598 选方案一）：
    旧派发路径测试跑前把 FLEET_TRANSCRIPT_FILE 指到临时文件（与 #590
    新测试同法），只动测试与日志路径，不动派发逻辑。
    运行：在 task-598 目录下
    python3 tests/test_fleet_send_transcript_isolation.py，或
    python3 -m unittest discover -s tests -p 'test_fleet_send_transcript_isolation.py'。
    只用标准库；mcp、三道守门、headSeq 读取均打桩，不联网、不读真
    实令牌（密钥用临时目录里的打桩文件）、不动现网文件；跑完后
    task-598/dispatch-transcript.jsonl 不应出现也不应多出记录。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent
    TITLE = "派发日志隔离演练标题"


    def _load_fleet_send(tmpdir):
        """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
        模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
        shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
        (tmpdir / "relay-key.txt").write_text("test-bus-key")
        (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
        spec = importlib.util.spec_from_file_location(
            "fleet_send_under_test_598", tmpdir / "fleet_send.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    def _read_bytes(path):
        return path.read_bytes() if path.exists() else None


    class TranscriptIsolationTestBase(unittest.TestCase):
        def setUp(self):
            self.tmp = Path(tempfile.mkdtemp(prefix="fleet598-"))
            self.fleet_send = _load_fleet_send(self.tmp)
            self.work = self.tmp / "worktree"
            self.work.mkdir()
            self._old_cwd = os.getcwd()
            os.chdir(self.work)
            # 真实日志：被测 checkout 根（task-598）下的文件，测试前后
            # 应一字不动；本测试跑前若不存在，跑后也不应出现。
            self.real_log = WORK / "dispatch-transcript.jsonl"
            self._real_before = _read_bytes(self.real_log)
            self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
            self.created = []
            self._orig = {}
            for name in ("usage_guard", "liveness_guard", "pause_guard",
                         "list_shared_files", "mcp", "read_head_seq"):
                self._orig[name] = getattr(self.fleet_send, name)
            self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
            self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
            self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
            self.fleet_send.list_shared_files = lambda: set()
            self.fleet_send.mcp = self._fake_mcp
            self.fleet_send.read_head_seq = lambda: 12345

        def tearDown(self):
            for name, fn in self._orig.items():
                setattr(self.fleet_send, name, fn)
            if self._old_transcript_env is None:
                os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
            else:
                os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
            os.chdir(self._old_cwd)
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _fake_mcp(self, name, args, timeout=30):
            if name == "bus_list_tasks":
                return {"tasks": []}
            if name == "bus_create_task":
                self.created.append(dict(args))
                return {"id": 777, "status": "queued",
                        "title": args.get("title"),
                        "assignee": args.get("assignee")}
            raise AssertionError(f"unexpected mcp call: {name}")

        def _run_main(self, argv):
            out = io.StringIO()
            err = io.StringIO()
            code = 0
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try:
                    self.fleet_send.main(argv)
                except SystemExit as ex:
                    code = ex.code if isinstance(ex.code, int) else 0
            return code, out.getvalue(), err.getvalue()

        def _argv(self):
            return ["fleet_send.py", "task", "worker-02", TITLE, "正文"]

        def assert_real_log_unchanged(self):
            self.assertEqual(_read_bytes(self.real_log), self._real_before,
                             "打桩派发写进了真实 dispatch-transcript.jsonl")


    class TestTranscriptIsolation(TranscriptIsolationTestBase):
        def test_stub_dispatch_does_not_write_real_log(self):
            # 打桩派发不写真实日志：FLEET_TRANSCRIPT_FILE 未设置时，
            # 记录只落在被测脚本副本所在目录（临时目录），真实日志不动。
            if "FLEET_TRANSCRIPT_FILE" in os.environ:
                del os.environ["FLEET_TRANSCRIPT_FILE"]
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            self.assert_real_log_unchanged()
            own_log = self.tmp / "dispatch-transcript.jsonl"
            records = [json.loads(line) for line in
                       own_log.read_text(encoding="utf-8").splitlines()
                       if line.strip()]
            self.assertEqual(len(records), 1)
            self.assertEqual(records[0]["task_id"], 777)
            self.assertEqual(records[0]["outcome"], "created")

        def test_transcript_env_redirect_writes_temp_file(self):
            # FLEET_TRANSCRIPT_FILE 指临时文件时，打桩派发只写临时文件：
            # 临时文件里恰好一条记录（任务号为桩号 777），脚本副本目录
            # 与真实日志里都不出现日志文件。
            temp_log = self.tmp / "temp-transcript.jsonl"
            os.environ["FLEET_TRANSCRIPT_FILE"] = str(temp_log)
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 0, out + err)
            self.assertEqual(len(self.created), 1)
            self.assert_real_log_unchanged()
            self.assertFalse((self.tmp / "dispatch-transcript.jsonl").exists())
            records = [json.loads(line) for line in
                       temp_log.read_text(encoding="utf-8").splitlines()
                       if line.strip()]
            self.assertEqual(len(records), 1)
            self.assertEqual(records[0]["task_id"], 777)
            self.assertEqual(records[0]["outcome"], "created")
            self.assertEqual(records[0]["command"], "task")

        def test_guard_blocked_dispatch_writes_no_log(self):
            # 守门拦截的派发不写任何日志：临时文件与真实日志都不变。
            self.fleet_send.usage_guard = lambda a: (
                True, {"agent": a, "week_pct": 96, "pause_at_pct": 95,
                       "reason": "weekly usage at/over pause line"})
            temp_log = self.tmp / "temp-transcript.jsonl"
            os.environ["FLEET_TRANSCRIPT_FILE"] = str(temp_log)
            code, out, err = self._run_main(self._argv())
            self.assertEqual(code, 3, out + err)
            self.assertEqual(self.created, [])
            self.assertFalse(temp_log.exists())
            self.assert_real_log_unchanged()
    return locals()
_register('test_fleet_send_transcript_isolation', _run_section(_section_test_fleet_send_transcript_isolation))

# ===== section: test_fleet_state_headseq.py =====
def _section_test_fleet_state_headseq():
    """Tests for #379: fleet_state.py headSeq printing + verify_headseq.py.

    Runs both scripts as subprocesses against a stub HTTP service that returns
    fake /api/events (with or without headSeq), /api/state and /mcp responses,
    so nothing touches the live relay or console.
    Run: python3 -m unittest discover -s tests -v   (from the work-379 dir)
    """

    HERE = os.path.dirname(os.path.abspath(__file__))
    WORK = os.path.dirname(HERE)

    # Mutable canned responses, set per test.
    CONFIG = {
        "events_payload": {"events": []},
        "console_seq": 0,
    }


    class StubHandler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _json(self, obj, status=200):
            body = json.dumps(obj).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path.startswith("/api/events"):
                self._json(CONFIG["events_payload"])
            elif self.path.startswith("/api/state"):
                self._json({"now": "2026-12-02T07:00:00.000Z",
                            "seq": CONFIG["console_seq"], "workspace": {}})
            else:
                self._json({"error": "not found"}, status=404)

        def do_POST(self):
            length = int(self.headers.get("Content-Length", 0))
            body = json.loads(self.rfile.read(length).decode() or "{}")
            tool = body.get("params", {}).get("name", "")
            canned = {"bus_list_tasks": {"tasks": []},
                      "bus_inbox": {"messages": []},
                      "bus_agents": {}}.get(tool, {})
            self._json({"jsonrpc": "2.0", "id": 1, "result": {"content": [
                {"type": "text", "text": json.dumps(canned)}]}})


    def events_with_headseq(head=2014, n=3):
        return {"headSeq": head,
                "events": [{"seq": head - n + 1 + i, "type": "task.create",
                            "actor": "chovy", "at": "2026-12-02T06:00:00.000Z",
                            "summary": f"task #{i}"} for i in range(n)]}


    class HeadSeqTests(unittest.TestCase):
        @classmethod
        def setUpClass(cls):
            cls.server = ThreadingHTTPServer(("127.0.0.1", 0), StubHandler)
            cls.port = cls.server.server_address[1]
            cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
            cls.thread.start()
            cls.tmp = tempfile.mkdtemp(prefix="headseq-test-")
            # Dummy credential files so the scripts can start.
            for name in ("relay-key.txt", "chovy-agent-token.txt"):
                open(os.path.join(cls.tmp, name), "w").write("dummy\n")
            # fleet_state.py reads its credentials from its own directory.
            shutil.copy(os.path.join(WORK, "fleet_state.py"),
                        os.path.join(cls.tmp, "fleet_state.py"))

        @classmethod
        def tearDownClass(cls):
            cls.server.shutdown()
            cls.server.server_close()
            shutil.rmtree(cls.tmp, ignore_errors=True)

        def _env(self):
            env = dict(os.environ)
            env["HTTPS_PROXY"] = ""  # stub is local; no tunnel proxy
            env["FLEET_BUS_BASE"] = f"http://127.0.0.1:{self.port}"
            env["FLEET_CONSOLE_BASE"] = f"http://127.0.0.1:{self.port}"
            env["FLEET_BUS_KEY_FILE"] = os.path.join(self.tmp, "relay-key.txt")
            env["FLEET_BUS_TOKEN_FILE"] = os.path.join(self.tmp, "chovy-agent-token.txt")
            return env

        def _run(self, script, env):
            return subprocess.run(
                [sys.executable, os.path.join(self.tmp if script == "fleet_state.py" else WORK, script)],
                capture_output=True, text=True, timeout=30, env=env)

        def test_1_fleet_state_prints_headseq_value(self):
            """fleet_state.py: response has headSeq -> prints the value."""
            CONFIG["events_payload"] = events_with_headseq(head=2014, n=3)
            r = self._run("fleet_state.py", self._env())
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("== headSeq 2014, events returned 3", r.stdout)

        def test_2_fleet_state_prints_none_when_field_missing(self):
            """fleet_state.py: no headSeq field -> prints None, no error."""
            CONFIG["events_payload"] = {"events": [
                {"seq": 2012, "type": "task.create", "actor": "chovy",
                 "at": "2026-12-02T06:00:00.000Z", "summary": "task #1"},
                {"seq": 2013, "type": "task.create", "actor": "chovy",
                 "at": "2026-12-02T06:00:00.000Z", "summary": "task #2"}]}
            r = self._run("fleet_state.py", self._env())
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("== headSeq None, events returned 2", r.stdout)
            self.assertNotIn("events error", r.stdout)

        def test_3_fleet_state_empty_events_headseq_still_read(self):
            """fleet_state.py: events empty but headSeq present -> still printed."""
            CONFIG["events_payload"] = {"headSeq": 2014, "events": []}
            r = self._run("fleet_state.py", self._env())
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("== headSeq 2014, events returned 0", r.stdout)

        def test_4_verify_all_agree_exits_0(self):
            """verify_headseq.py: headSeq == max event seq == console seq -> 0."""
            CONFIG["events_payload"] = events_with_headseq(head=2014, n=3)
            CONFIG["console_seq"] = 2014
            r = self._run("verify_headseq.py", self._env())
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            self.assertIn("headSeq=2014 maxEventSeq=2014 consoleSeq=2014", r.stdout)

        def test_5_verify_missing_headseq_exits_1(self):
            """verify_headseq.py: relay has no headSeq -> exit 1, prints 3 values."""
            CONFIG["events_payload"] = {"events": [
                {"seq": 2012, "type": "task.create", "actor": "chovy",
                 "at": "2026-12-02T06:00:00.000Z", "summary": "task #1"},
                {"seq": 2013, "type": "task.create", "actor": "chovy",
                 "at": "2026-12-02T06:00:00.000Z", "summary": "task #2"}]}
            CONFIG["console_seq"] = 2013
            r = self._run("verify_headseq.py", self._env())
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            self.assertIn("headSeq=None maxEventSeq=2013 consoleSeq=2013", r.stdout)

        def test_6_verify_max_event_seq_mismatch_exits_1(self):
            """verify_headseq.py: headSeq != max event seq -> exit 1."""
            CONFIG["events_payload"] = events_with_headseq(head=2014, n=3)
            CONFIG["console_seq"] = 2014
            # Corrupt one event seq so the max no longer matches headSeq.
            CONFIG["events_payload"]["events"][2]["seq"] = 2020
            r = self._run("verify_headseq.py", self._env())
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            self.assertIn("headSeq=2014 maxEventSeq=2020 consoleSeq=2014", r.stdout)

        def test_7_verify_console_seq_mismatch_exits_1(self):
            """verify_headseq.py: headSeq != console seq -> exit 1."""
            CONFIG["events_payload"] = events_with_headseq(head=2014, n=3)
            CONFIG["console_seq"] = 1999
            r = self._run("verify_headseq.py", self._env())
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            self.assertIn("headSeq=2014 maxEventSeq=2014 consoleSeq=1999", r.stdout)
    return locals()
_register('test_fleet_state_headseq', _run_section(_section_test_fleet_state_headseq))

# ===== section: test_fleet_state_inbox_full.py =====
def _section_test_fleet_state_inbox_full():
    """Tests for #679: fleet_state.py --full inbox output.

    Runs fleet_state.py as a subprocess against a stub HTTP service that
    returns canned /api/events and /mcp responses, so nothing touches the
    live relay. The stub inbox is set per test via CONFIG["inbox_messages"].
    Run: python3 -m unittest discover -s tests -v   (from the task-679 dir)
    """

    HERE = os.path.dirname(os.path.abspath(__file__))
    WORK = os.path.dirname(HERE)

    # Mutable canned responses, set per test.
    CONFIG = {
        "inbox_messages": [],
    }

    LONG_BODY = "A" * 120 + "TAIL-UNIQUE-12345" + "B" * 150
    SHORT_BODY = "hello, short message"


    def make_msg(msg_id, sender, created, body):
        return {"id": msg_id, "from": sender, "createdAt": created, "body": body}


    class StubHandler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _json(self, obj, status=200):
            body = json.dumps(obj).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path.startswith("/api/events"):
                self._json({"events": []})
            else:
                self._json({"error": "not found"}, status=404)

        def do_POST(self):
            length = int(self.headers.get("Content-Length", 0))
            body = json.loads(self.rfile.read(length).decode() or "{}")
            tool = body.get("params", {}).get("name", "")
            canned = {"bus_list_tasks": {"tasks": []},
                      "bus_inbox": {"messages": CONFIG["inbox_messages"]},
                      "bus_agents": {}}.get(tool, {})
            self._json({"jsonrpc": "2.0", "id": 1, "result": {"content": [
                {"type": "text", "text": json.dumps(canned)}]}})


    class InboxFullTests(unittest.TestCase):
        @classmethod
        def setUpClass(cls):
            cls.server = ThreadingHTTPServer(("127.0.0.1", 0), StubHandler)
            cls.port = cls.server.server_address[1]
            cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
            cls.thread.start()
            cls.tmp = tempfile.mkdtemp(prefix="inbox-full-test-")
            # Dummy credential files so the script can start.
            for name in ("relay-key.txt", "chovy-agent-token.txt"):
                open(os.path.join(cls.tmp, name), "w").write("dummy\n")
            # fleet_state.py reads its credentials from its own directory.
            shutil.copy(os.path.join(WORK, "fleet_state.py"),
                        os.path.join(cls.tmp, "fleet_state.py"))

        @classmethod
        def tearDownClass(cls):
            cls.server.shutdown()
            cls.server.server_close()
            shutil.rmtree(cls.tmp, ignore_errors=True)

        def _env(self):
            env = dict(os.environ)
            env["HTTPS_PROXY"] = ""  # stub is local; no tunnel proxy
            env["FLEET_BUS_BASE"] = f"http://127.0.0.1:{self.port}"
            return env

        def _run(self, *args):
            return subprocess.run(
                [sys.executable, os.path.join(self.tmp, "fleet_state.py"), *args],
                capture_output=True, text=True, timeout=30, env=self._env())

        def test_1_default_truncates_long_message(self):
            """Default mode: long body is truncated, tail never appears."""
            CONFIG["inbox_messages"] = [
                make_msg(42, "chovy", "2026-12-09T07:00:00.000Z", LONG_BODY)]
            r = self._run()
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("A" * 120, r.stdout)
            self.assertNotIn("TAIL-UNIQUE-12345", r.stdout)
            self.assertNotIn("B" * 150, r.stdout)

        def test_2_full_prints_entire_long_message(self):
            """--full: the whole long body appears, including its tail."""
            CONFIG["inbox_messages"] = [
                make_msg(42, "chovy", "2026-12-09T07:00:00.000Z", LONG_BODY)]
            r = self._run("--full")
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn(LONG_BODY, r.stdout)
            self.assertIn("TAIL-UNIQUE-12345", r.stdout)

        def test_3_empty_inbox_default_no_error(self):
            """Empty inbox, default mode: header printed, exit 0, no traceback."""
            CONFIG["inbox_messages"] = []
            r = self._run()
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("== inbox latest 5:", r.stdout)
            self.assertNotIn("Traceback", r.stdout + r.stderr)

        def test_4_empty_inbox_full_no_error(self):
            """Empty inbox, --full mode: header printed, exit 0, no traceback."""
            CONFIG["inbox_messages"] = []
            r = self._run("--full")
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("== inbox latest 5:", r.stdout)
            self.assertNotIn("Traceback", r.stdout + r.stderr)

        def test_5_full_lines_carry_id_sender_time(self):
            """--full: every line carries id, sender and time."""
            CONFIG["inbox_messages"] = [
                make_msg(42, "chovy", "2026-12-09T07:00:00.000Z", LONG_BODY),
                make_msg(43, "worker-01", "2026-12-09T08:30:00.000Z", SHORT_BODY)]
            r = self._run("--full")
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("#42 from chovy at 07:00:00Z", r.stdout)
            self.assertIn("#43 from worker-01 at 08:30:00Z", r.stdout)

        def test_6_default_lines_carry_id_sender_time(self):
            """Default mode: lines still carry id, sender and time."""
            CONFIG["inbox_messages"] = [
                make_msg(42, "chovy", "2026-12-09T07:00:00.000Z", LONG_BODY),
                make_msg(43, "worker-01", "2026-12-09T08:30:00.000Z", SHORT_BODY)]
            r = self._run()
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("#42 from chovy at 07:00:00Z", r.stdout)
            self.assertIn("#43 from worker-01 at 08:30:00Z", r.stdout)

        def test_7_short_message_unchanged_in_both_modes(self):
            """A short body is printed whole in both default and --full mode."""
            CONFIG["inbox_messages"] = [
                make_msg(42, "chovy", "2026-12-09T07:00:00.000Z", SHORT_BODY)]
            for args in ((), ("--full",)):
                r = self._run(*args)
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertIn(SHORT_BODY, r.stdout)

        def test_8_full_works_with_since_seq_arg(self):
            """--full works whether it comes before or after since_seq."""
            CONFIG["inbox_messages"] = [
                make_msg(42, "chovy", "2026-12-09T07:00:00.000Z", LONG_BODY)]
            for args in (("0", "--full"), ("--full", "0")):
                r = self._run(*args)
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertIn(LONG_BODY, r.stdout)
    return locals()
_register('test_fleet_state_inbox_full', _run_section(_section_test_fleet_state_inbox_full))

# ===== section: test_fleet_trash_cleanup_785.py =====
def _section_test_fleet_trash_cleanup_785():
    """任务 #785：回收站 7 天自动清理定时器测试。

    跑真实逻辑：用临时 FLEET_WS_ROOT 与测试令牌启动 #774 的 fleet-ws 服务，
    跑真实清理脚本 fleet-trash-cleanup.sh（curl + python3 标准库，不联网、
    不碰真实令牌、不部署）；再把 server-trash-cleanup-audit-785.patch 打到
    控制台 server.mjs 副本上起真控制台进程，查 /api/audit。

    用法：
      python3 tests/test_fleet_trash_cleanup_785.py
    环境变量可覆盖：
      FLEET_WS_SERVER          #774 服务文件（默认 ../fleet-ws.mjs，即仓库现行版）
      FLEET_CONSOLE_SERVER_SRC 控制台 server.mjs（默认 ../console/server.mjs，即仓库现行版；
                               v95 起已含本补丁，打补丁时检测到已应用则跳过）

    共 8 项：
      1. 干跑：不发任何请求、退出 0、输出不含令牌值
      2. 超 7 天条目被清理（回收站记录与条目文件都消失），7 天内条目保留
      3. 清理后 .trash/cleanup.log 有审计行（路径、deletedAt、sha256 齐全）
      4. 令牌文件缺失：退出 1，报错含路径、不含令牌值
      5. 令牌错误（403）：退出 2，不静默成功
      6. 只有 7 天内条目时：退出 0，removed=0
      7. 控制台 /api/audit 出现 ws.trash-cleanup 记录（每清理一条记一条）
      8. 无 cleanup.log 时：/api/audit 无 ws.trash-cleanup 记录且仍 200
    """

    HERE = os.path.dirname(os.path.abspath(__file__))
    TASK_DIR = os.path.dirname(HERE)
    SCRIPT = os.path.join(TASK_DIR, "fleet-trash-cleanup.sh")
    PATCH_FILE = os.path.join(TASK_DIR, "server-trash-cleanup-audit-785.patch")
    WS_SERVER = os.environ.get(
        "FLEET_WS_SERVER",
        os.path.join(TASK_DIR, "fleet-ws.mjs"))
    CONSOLE_SERVER = os.environ.get(
        "FLEET_CONSOLE_SERVER_SRC",
        os.path.join(TASK_DIR, "console", "server.mjs"))
    TOKEN = "test-token-785"
    ADMIN_TOKEN = "test-admin-785"


    def free_port():
        s = socket.socket()
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
        s.close()
        return port


    class FleetWsTest(unittest.TestCase):
        port = None
        root = None
        proc = None
        token_file = None

        @classmethod
        def setUpClass(cls):
            cls.port = free_port()
            cls.root = tempfile.mkdtemp(prefix="fleet-ws-trash-785-")
            cls.token_file = os.path.join(cls.root, "token.txt")
            cls.admin_token_file = os.path.join(cls.root, "admin-token.txt")
            with open(cls.admin_token_file, "w") as f:
                f.write(ADMIN_TOKEN + "\n")
            with open(cls.token_file, "w") as f:
                f.write(TOKEN + "\n")
            env = dict(os.environ)
            env["FLEET_WS_ROOT"] = cls.root
            env["FLEET_WS_TOKEN"] = TOKEN
            env["FLEET_WS_ADMIN_TOKEN"] = ADMIN_TOKEN
            env["FLEET_WS_PORT"] = str(cls.port)
            # #810 起 fleet-ws.mjs 默认绑 100.126.115.63（A7A 组网 IP），本机无此地址会
            # EADDRNOTAVAIL；本地起服务须显式绑回环（同 #786 nudge 测试修法口径）
            env["FLEET_WS_HOST"] = "127.0.0.1"
            env.pop("FLEET_WS_TOKEN_FILE", None)
            cls.proc = subprocess.Popen(
                ["node", WS_SERVER], env=env,
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            deadline = time.time() + 15
            while time.time() < deadline:
                try:
                    cls.req("GET", "/list")
                    break
                except Exception:
                    if cls.proc.poll() is not None:
                        raise RuntimeError(
                            "server exited early: " + cls.proc.stdout.read())
                    time.sleep(0.2)
            else:
                raise RuntimeError("server did not start in 15s")

        @classmethod
        def tearDownClass(cls):
            if cls.proc is not None:
                cls.proc.terminate()
                try:
                    cls.proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    cls.proc.kill()
                    cls.proc.wait(timeout=5)
                if cls.proc.stdout is not None:
                    cls.proc.stdout.close()
            if cls.root:
                shutil.rmtree(cls.root, ignore_errors=True)

        @classmethod
        def req(cls, method, path, body=None, raw=False):
            url = f"http://127.0.0.1:{cls.port}{path}"
            data = body if isinstance(body, bytes) else (
                json.dumps(body).encode() if body is not None else None)
            r = urllib.request.Request(url, data=data, method=method)
            r.add_header("x-fleet-token", TOKEN)
            try:
                with urllib.request.urlopen(r, timeout=10) as resp:
                    payload = resp.read()
                    return resp.status, payload if raw else json.loads(payload)
            except urllib.error.HTTPError as e:
                payload = e.read()
                return e.code, payload if raw else json.loads(payload)

        def run_script(self, extra_args=None, env_extra=None):
            env = dict(os.environ)
            env.pop("FLEET_WS_TOKEN", None)
            env["FLEET_WS_BASE_URL"] = f"http://127.0.0.1:{self.port}"
            env["FLEET_WS_TOKEN_FILE"] = self.token_file
            env.pop("FLEET_WS_ADMIN_TOKEN", None)
            env["FLEET_WS_ADMIN_TOKEN_FILE"] = self.admin_token_file
            if env_extra:
                env.update(env_extra)
            args = ["sh", SCRIPT] + (extra_args or [])
            return subprocess.run(args, env=env, capture_output=True, text=True,
                                  timeout=60)

        def put_delete(self, rel, content):
            status, _ = self.req("PUT", f"/files/{rel}", body=content)
            self.assertEqual(status, 200)
            status, _ = self.req("DELETE", f"/files/{rel}")
            self.assertEqual(status, 200)

        def trash_entries(self, rel=None):
            status, body = self.req("GET", "/trash")
            self.assertEqual(status, 200, body)
            if rel is None:
                return body
            return [e for e in body if e["path"] == rel]

        def age_entry(self, rel, days):
            idx_path = os.path.join(self.root, ".trash", "index.json")
            with open(idx_path) as f:
                idx = json.load(f)
            for e in idx:
                if e["path"] == rel:
                    e["deletedAt"] = (datetime.now(timezone.utc)
                                      - timedelta(days=days)).isoformat().replace("+00:00", "Z")
            with open(idx_path, "w") as f:
                json.dump(idx, f)

        # 1. 干跑：指向死端口也能退出 0（证明没发请求），输出不含令牌值
        def test_01_dry_run_sends_no_request(self):
            r = self.run_script(
                ["--dry-run", "--base-url", "http://127.0.0.1:1"],
                env_extra={"FLEET_WS_TOKEN_FILE": self.token_file})
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("dry-run", r.stdout)
            self.assertIn("http://127.0.0.1:1/trash/cleanup", r.stdout)
            self.assertNotIn(TOKEN, r.stdout)
            self.assertNotIn(TOKEN, r.stderr)

        # 2. 超 7 天条目被清理，7 天内条目保留
        def test_02_cleanup_removes_old_keeps_fresh(self):
            old, fresh = b"old entry 785-02", b"fresh entry 785-02"
            self.put_delete("t2/old.txt", old)
            self.put_delete("t2/fresh.txt", fresh)
            self.age_entry("t2/old.txt", 8)
            r = self.run_script()
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("removed=1 kept=1", r.stdout)
            self.assertIn("t2/old.txt", r.stdout)
            self.assertEqual(self.trash_entries("t2/old.txt"), [])
            status, _ = self.req("GET", "/files/.trash/t2/old.txt", raw=True)
            self.assertEqual(status, 404)
            self.assertEqual(len(self.trash_entries("t2/fresh.txt")), 1)

        # 3. 清理后 .trash/cleanup.log 有审计行
        def test_03_cleanup_log_audit_line(self):
            content = b"audit line 785-03"
            sha = hashlib.sha256(content).hexdigest()
            self.put_delete("t3/old.txt", content)
            self.age_entry("t3/old.txt", 8)
            r = self.run_script()
            self.assertEqual(r.returncode, 0, r.stderr)
            with open(os.path.join(self.root, ".trash", "cleanup.log")) as f:
                log = f.read()
            self.assertIn("removed", log)
            self.assertIn("path=t3/old.txt", log)
            self.assertIn("sha256=" + sha, log)
            self.assertIn("deletedAt=", log)

        # 4. 令牌文件缺失：退出 1，报错含路径、不含令牌值
        def test_04_missing_token_file(self):
            r = self.run_script(["--token-file", "/nonexistent/token-785.txt"])
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            self.assertIn("/nonexistent/token-785.txt", r.stderr)
            self.assertNotIn(TOKEN, r.stderr)

        # 5. 令牌错误（403）：退出 2，不静默成功
        def test_05_wrong_token_rejected(self):
            bad = os.path.join(self.root, "bad-token.txt")
            with open(bad, "w") as f:
                f.write("wrong-token-785\n")
            r = self.run_script(["--token-file", bad])
            self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
            self.assertIn("403", r.stderr)
            self.assertNotIn("wrong-token-785", r.stderr)

        # 6. 只有 7 天内条目时：退出 0，removed=0
        def test_06_nothing_old_is_noop(self):
            self.put_delete("t6/fresh.txt", b"fresh only 785-06")
            r = self.run_script()
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("removed=0", r.stdout)
            self.assertEqual(len(self.trash_entries("t6/fresh.txt")), 1)

        # 7. 管理令牌文件缺失（#849）：退出 1，报错含路径、不含令牌值
        def test_07_missing_admin_token_file(self):
            r = self.run_script(env_extra={
                "FLEET_WS_ADMIN_TOKEN_FILE": "/nonexistent/admin-785.txt"})
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            self.assertIn("/nonexistent/admin-785.txt", r.stderr)
            self.assertNotIn(ADMIN_TOKEN, r.stderr)


    def start_console(t, cleanup_log_text):
        """打补丁的控制台副本 + 假数据 + 假 WS_ROOT；返回 base URL。"""
        d = tempfile.mkdtemp(prefix="console-trash-785-")
        console_dir = os.path.join(d, "console")
        ws_root = os.path.join(d, "ws")
        os.makedirs(console_dir)
        os.makedirs(os.path.join(ws_root, ".trash"))
        shutil.copyfile(CONSOLE_SERVER, os.path.join(console_dir, "server.mjs"))
        # server.mjs 可能 import 同目录的兄弟模块（如 server-usage-nudge-writeback.mjs），一并复制。
        for name in os.listdir(os.path.dirname(CONSOLE_SERVER)):
            if name.endswith(".mjs") and name != os.path.basename(CONSOLE_SERVER):
                shutil.copyfile(os.path.join(os.path.dirname(CONSOLE_SERVER), name),
                                os.path.join(console_dir, name))
        # 控制台 server.mjs v95 起已含本补丁（见 CONSOLE_SERVER 默认值说明）：
        # patch 打不上时先核对目标是否已含补丁内容，已含则跳过，未含才报错。
        patched = subprocess.run(["patch", "-p1", "--quiet", "-i", PATCH_FILE],
                                 cwd=console_dir, capture_output=True, text=True)
        if patched.returncode != 0:
            already = False
            try:
                already = "TRASH_CLEANUP_LOG" in open(
                    os.path.join(console_dir, "server.mjs"), encoding="utf-8").read()
            except OSError:
                already = False
            assert already, f"patch failed: {patched.stderr}"
        data_file = os.path.join(d, "ghostbus-data.json")
        with open(data_file, "w") as f:
            json.dump({"agents": [], "tasks": [], "messages": [],
                       "events": [], "files": {}, "seq": 0}, f)
        if cleanup_log_text is not None:
            with open(os.path.join(ws_root, ".trash", "cleanup.log"), "w") as f:
                f.write(cleanup_log_text)
        port = free_port()
        proc = subprocess.Popen(
            ["node", "server.mjs"],
            cwd=console_dir,
            env={**os.environ, "GHOSTBUS_DATA": data_file,
                 "FLEET_WS_ROOT": ws_root, "FLEET_CONSOLE_PORT": str(port),
                 "FLEET_CONSOLE_HOST": "127.0.0.1"},
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        def stop_console():
            try:
                proc.terminate()
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=5)
            if proc.stdout is not None:
                proc.stdout.close()
        t.addCleanup(stop_console)
        t.addCleanup(lambda: shutil.rmtree(d, ignore_errors=True))
        base = f"http://127.0.0.1:{port}"
        deadline = time.time() + 15
        while time.time() < deadline:
            try:
                with urllib.request.urlopen(base + "/api/audit", timeout=5) as resp:
                    if resp.status == 200:
                        return base
            except Exception:
                if proc.poll() is not None:
                    raise RuntimeError("console exited early: " + proc.stdout.read())
                time.sleep(0.2)
        raise RuntimeError("console did not start in 15s")


    def get_audit(base):
        with urllib.request.urlopen(base + "/api/audit", timeout=10) as resp:
            return json.loads(resp.read())["audit"]


    class ConsoleAuditTest(unittest.TestCase):
        # 7. /api/audit 出现 ws.trash-cleanup 记录（每清理一条记一条；坏行跳过）
        def test_07_audit_has_ws_trash_cleanup(self):
            log = (
                "2026-12-09T03:30:01.000Z removed path=a/old.txt trash=a/old.txt "
                "deletedAt=2026-12-01T03:00:00.000Z size=11 "
                "sha256=" + "a" * 64 + "\n"
                "this line is malformed and must be skipped\n"
                "2026-12-09T03:30:02.000Z removed path=b/old.bin trash=b/old.bin "
                "deletedAt=2026-12-01T03:01:00.000Z size=22 "
                "sha256=" + "b" * 64 + "\n")
            base = start_console(self, log)
            found = [e for e in get_audit(base) if e.get("action") == "ws.trash-cleanup"]
            self.assertEqual(len(found), 2)
            by_target = {e["target"]: e for e in found}
            self.assertEqual(by_target["a/old.txt"]["actor"], "fleet-ws")
            self.assertEqual(by_target["a/old.txt"]["at"], "2026-12-09T03:30:01.000Z")
            self.assertIn("2026-12-01T03:00:00.000Z", by_target["a/old.txt"]["detail"])
            self.assertIn("11 字节", by_target["a/old.txt"]["detail"])
            self.assertIn("a" * 64, by_target["a/old.txt"]["detail"])
            self.assertEqual(by_target["b/old.bin"]["at"], "2026-12-09T03:30:02.000Z")

        # 8. 无 cleanup.log 时：无 ws.trash-cleanup 记录，/api/audit 仍 200
        def test_08_no_cleanup_log_no_audit_entries(self):
            base = start_console(self, None)
            with urllib.request.urlopen(base + "/api/audit", timeout=10) as resp:
                self.assertEqual(resp.status, 200)
                doc = json.loads(resp.read())
            found = [e for e in doc["audit"] if e.get("action") == "ws.trash-cleanup"]
            self.assertEqual(found, [])
    return locals()
_register('test_fleet_trash_cleanup_785', _run_section(_section_test_fleet_trash_cleanup_785))

# ===== section: test_fleet_ws.py =====
def _section_test_fleet_ws():
    """test_fleet_ws.py — 任务 #574 fleet_ws.py 测试。

    覆盖 fleet-ws 三个操作（list/get/put）与 sha256 核对、令牌缺失报错、
    读回不一致、服务端 404、--help、令牌请求头。只用标准库；用本机桩
    HTTP 服务模拟 fleet-ws，不联网、不读真实令牌（令牌用临时文件里的
    假值）、不动现网文件。测试按仓库布局跑：被测脚本从 work-574 根目录
    （tests 的父目录）导入。

    运行：在 work-574 目录下 python3 tests/test_fleet_ws.py，
    或 python3 -m unittest discover -s tests -v。
    """

    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent
    SCRIPT = WORK / "fleet_ws.py"
    FAKE_TOKEN = "test-token-123"


    def _load_module():
        spec = importlib.util.spec_from_file_location(
            "fleet_ws_under_test", SCRIPT)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    class StubHandler(http.server.BaseHTTPRequestHandler):
        """桩 fleet-ws：内存字典存文件；可配读回篡改与强制失败。"""
        store = {}
        list_body = b'[{"name": "a.txt", "size": 5}, {"name": "sub", "type": "dir"}]\n'
        tamper_get = False
        fail_get = 0  # 非 0 时 GET /files 返回该状态码
        seen_token = None

        def log_message(self, *args):
            pass

        def _check_token(self):
            StubHandler.seen_token = self.headers.get("x-fleet-token")
            if StubHandler.seen_token != FAKE_TOKEN:
                self.send_response(401)
                self.end_headers()
                self.wfile.write(b"bad token")
                return False
            return True

        def do_GET(self):
            if not self._check_token():
                return
            if self.path.startswith("/list"):
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(StubHandler.list_body)
                return
            if self.path.startswith("/files/"):
                if StubHandler.fail_get:
                    self.send_response(StubHandler.fail_get)
                    self.end_headers()
                    self.wfile.write(b"not here")
                    return
                name = self.path[len("/files/"):]
                if name not in StubHandler.store:
                    self.send_response(404)
                    self.end_headers()
                    self.wfile.write(b"file not found")
                    return
                data = StubHandler.store[name]
                if StubHandler.tamper_get:
                    data = data + b"tampered"
                self.send_response(200)
                self.end_headers()
                self.wfile.write(data)
                return
            self.send_response(404)
            self.end_headers()

        def do_PUT(self):
            if not self._check_token():
                return
            if self.path.startswith("/files/"):
                name = self.path[len("/files/"):]
                length = int(self.headers.get("Content-Length", 0))
                StubHandler.store[name] = self.rfile.read(length)
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b"ok")
                return
            self.send_response(404)
            self.end_headers()


    class FleetWsTestBase(unittest.TestCase):
        def setUp(self):
            self.tmp = Path(tempfile.mkdtemp(prefix="fleet574-"))
            self.fleet_ws = _load_module()
            StubHandler.store = {"a.txt": b"hello"}
            StubHandler.tamper_get = False
            StubHandler.fail_get = 0
            StubHandler.seen_token = None
            self.server = socketserver.ThreadingTCPServer(
                ("127.0.0.1", 0), StubHandler)
            self.port = self.server.server_address[1]
            self.thread = threading.Thread(target=self.server.serve_forever,
                                           daemon=True)
            self.thread.start()
            self.base_url = "http://127.0.0.1:%d" % self.port
            self.token_file = self.tmp / "fleet-ws-token.txt"
            self.token_file.write_text(FAKE_TOKEN + "\n")
            self.env = dict(os.environ)
            self.env["FLEET_WS_BASE_URL"] = self.base_url
            self.env["FLEET_WS_TOKEN_FILE"] = str(self.token_file)
            self.env.pop("HTTPS_PROXY", None)
            self.env.pop("https_proxy", None)

        def tearDown(self):
            self.server.shutdown()
            self.server.server_close()

        def run_cli(self, *args, **extra_env):
            env = dict(self.env)
            env.update(extra_env)
            proc = subprocess.run(
                [sys.executable, str(SCRIPT), *args],
                capture_output=True, env=env, timeout=30)
            return proc


    class TestFleetWs(FleetWsTestBase):
        def test_list_returns_entries(self):
            proc = self.run_cli("list", "--dir", "")
            self.assertEqual(proc.returncode, 0, proc.stderr)
            entries = json.loads(proc.stdout.decode())
            self.assertEqual(entries[0]["name"], "a.txt")
            self.assertEqual(StubHandler.seen_token, FAKE_TOKEN)

        def test_get_bytes_and_sha256(self):
            proc = self.run_cli("get", "a.txt")
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertEqual(proc.stdout, b"hello")
            expect = hashlib.sha256(b"hello").hexdigest()
            self.assertIn(("bytes: 5 sha256: %s" % expect).encode(),
                          proc.stderr)

        def test_get_sha256_match_ok(self):
            expect = hashlib.sha256(b"hello").hexdigest()
            proc = self.run_cli("get", "a.txt", "--sha256", expect)
            self.assertEqual(proc.returncode, 0, proc.stderr)

        def test_get_sha256_mismatch_fails(self):
            proc = self.run_cli("get", "a.txt", "--sha256", "0" * 64)
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn(b"sha256 mismatch", proc.stderr)

        def test_get_out_file(self):
            out = self.tmp / "out.txt"
            proc = self.run_cli("get", "a.txt", "--out", str(out))
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertEqual(out.read_bytes(), b"hello")

        def test_get_not_found_errors(self):
            proc = self.run_cli("get", "missing.txt")
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn(b"HTTP 404", proc.stderr)
            self.assertIn(b"error", proc.stderr)

        def test_put_writes_and_verifies_readback(self):
            local = self.tmp / "up.txt"
            local.write_bytes(b"payload-574")
            proc = self.run_cli("put", "up.txt", str(local))
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertEqual(StubHandler.store["up.txt"], b"payload-574")
            expect = hashlib.sha256(b"payload-574").hexdigest()
            self.assertIn(("bytes: 11 sha256: %s" % expect).encode(),
                          proc.stderr)

        def test_put_readback_mismatch_fails(self):
            StubHandler.tamper_get = True
            local = self.tmp / "up2.txt"
            local.write_bytes(b"abc")
            proc = self.run_cli("put", "up2.txt", str(local))
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn(b"readback mismatch", proc.stderr)

        def test_put_no_verify_skips_readback(self):
            StubHandler.tamper_get = True
            local = self.tmp / "up3.txt"
            local.write_bytes(b"abc")
            proc = self.run_cli("put", "up3.txt", str(local), "--no-verify")
            self.assertEqual(proc.returncode, 0, proc.stderr)

        def test_missing_token_file_errors_without_leak(self):
            proc = self.run_cli(
                "list", FLEET_WS_TOKEN_FILE=str(self.tmp / "no-such-token.txt"))
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn(b"token file", proc.stderr)
            self.assertNotIn(FAKE_TOKEN.encode(), proc.stderr)
            self.assertNotIn(FAKE_TOKEN.encode(), proc.stdout)

        def test_help_lists_commands(self):
            proc = self.run_cli("--help")
            self.assertEqual(proc.returncode, 0, proc.stderr)
            for word in (b"list", b"get", b"put", b"--token-file"):
                self.assertIn(word, proc.stdout)

        def test_unknown_command_fails(self):
            # #758 后 delete 已是合法子命令，改用仍不存在的子命令测未知命令路径。
            proc = self.run_cli("frobnicate", "a.txt")
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn(b"unknown command", proc.stderr)

        def test_server_error_is_clear(self):
            StubHandler.fail_get = 500
            proc = self.run_cli("get", "a.txt")
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn(b"HTTP 500", proc.stderr)
    return locals()
_register('test_fleet_ws', _run_section(_section_test_fleet_ws))

# ===== section: test_fleet_ws_delete.py =====
def _section_test_fleet_ws_delete():
    """tests/test_fleet_ws_delete.py — 任务 #758：fleet_ws.py 增加 delete 子命令。

    覆盖（全部离线：本地桩 fleet-ws 服务，不碰现网）：
      1. 删成功：退出 0，stderr 打印 "deleted <路径> (<N> bytes)"，
         删后清单里不再出现、再 GET 报 404
      2. 删不存在的文件：退出 1，报错含 "no such file" 与路径
      3. --help 含 "delete <路径>"
      4. delete 缺路径参数时退出 1
      5. delete 不接受 --fallback-bus（退出 1，提示只对 get/list 有效）
      6. 回归：get/put/list 行为不变（put 后 get 读回一致、list 可见）

    运行（仓库根目录下）：
      python3 tests/test_fleet_ws_delete.py
    或 python3 -m unittest discover -s tests -v
    待测 fleet_ws.py 定位：FLEET_WS_UNDER_TEST 环境变量优先；否则按仓库
    布局找 ../task-758/fleet_ws.py、../fleet_ws.py、同目录 fleet_ws.py。
    """

    HERE = Path(__file__).resolve()
    TESTS_DIR = HERE.parent

    DUMMY_TOKEN = "dummy-token-for-test"


    def _load_fleet_ws():
        """导入待测 fleet_ws.py。"""
        cands = []
        if os.environ.get("FLEET_WS_UNDER_TEST"):
            cands.append(Path(os.environ["FLEET_WS_UNDER_TEST"]))
        cands += [
            TESTS_DIR.parent / "task-758" / "fleet_ws.py",
            TESTS_DIR.parent / "fleet_ws.py",
            TESTS_DIR / "fleet_ws.py",
            Path.cwd() / "fleet_ws.py",
        ]
        for p in cands:
            if p.exists():
                spec = importlib.util.spec_from_file_location(
                    "fleet_ws_under_test", p)
                mod = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(mod)
                return mod
        raise FileNotFoundError(
            "找不到待测 fleet_ws.py，tried: " + ", ".join(map(str, cands)))


    fleet_ws = _load_fleet_ws()


    class _StubHandler(BaseHTTPRequestHandler):
        """内存版 fleet-ws：GET /list、GET/PUT/DELETE /files/<路径>。"""
        store = {}
        protocol_version = "HTTP/1.1"

        def log_message(self, *args):
            pass

        def _auth(self):
            return self.headers.get("x-fleet-token") == DUMMY_TOKEN

        def _send_json(self, code, obj):
            body = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _path(self):
            return unquote(urlparse(self.path).path)

        def do_GET(self):
            if not self._auth():
                return self._send_json(401, {"error": "unauthorized"})
            if self._path() == "/list":
                items = [{"name": k, "type": "file", "size": len(v)}
                         for k, v in sorted(self.store.items())]
                return self._send_json(200, items)
            if self._path().startswith("/files/"):
                key = self._path()[len("/files/"):]
                if key not in self.store:
                    return self._send_json(404, {"error": "not found"})
                body = self.store[key]
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            return self._send_json(404, {"error": "not found"})

        def do_PUT(self):
            if not self._auth():
                return self._send_json(401, {"error": "unauthorized"})
            if not self._path().startswith("/files/"):
                return self._send_json(404, {"error": "not found"})
            n = int(self.headers.get("Content-Length") or 0)
            self.store[self._path()[len("/files/"):]] = self.rfile.read(n)
            return self._send_json(200, {"ok": True})

        def do_DELETE(self):
            if not self._auth():
                return self._send_json(401, {"error": "unauthorized"})
            if not self._path().startswith("/files/"):
                return self._send_json(404, {"error": "not found"})
            key = self._path()[len("/files/"):]
            if key not in self.store:
                return self._send_json(404, {"error": "not found"})
            del self.store[key]
            return self._send_json(200, {"deleted": key})


    class DeleteTest(unittest.TestCase):
        @classmethod
        def setUpClass(cls):
            cls.tmp = tempfile.TemporaryDirectory(prefix="fleet_ws_delete_")
            cls.token_file = Path(cls.tmp.name) / "fleet-ws-token.txt"
            cls.token_file.write_text(DUMMY_TOKEN, encoding="utf-8")
            cls.server = ThreadingHTTPServer(("127.0.0.1", 0), _StubHandler)
            cls.port = cls.server.server_address[1]
            cls.thread = threading.Thread(target=cls.server.serve_forever,
                                          daemon=True)
            cls.thread.start()
            cls.base = "http://127.0.0.1:%d" % cls.port

        @classmethod
        def tearDownClass(cls):
            cls.server.shutdown()
            cls.server.server_close()
            cls.tmp.cleanup()

        def setUp(self):
            _StubHandler.store.clear()

        def _run(self, argv):
            out, err = io.StringIO(), io.StringIO()
            with redirect_stdout(out), redirect_stderr(err):
                code = fleet_ws.main(argv)
            return code, out.getvalue(), err.getvalue()

        def _argv(self, *args):
            return list(args) + ["--base-url", self.base,
                                 "--token-file", str(self.token_file)]

        def test_delete_success(self):
            data = b"delete-me-content"
            src = Path(self.tmp.name) / "src.bin"
            src.write_bytes(data)
            code, _, _ = self._run(self._argv(
                "put", "scratch/delete-me.bin", str(src)))
            self.assertEqual(code, 0)
            code, _, err = self._run(self._argv(
                "delete", "scratch/delete-me.bin"))
            self.assertEqual(code, 0)
            self.assertIn("deleted scratch/delete-me.bin (%d bytes)"
                          % len(data), err)
            code, out, _ = self._run(self._argv("list"))
            self.assertEqual(code, 0)
            self.assertNotIn("delete-me.bin", out)
            code, _, err = self._run(self._argv(
                "get", "scratch/delete-me.bin"))
            self.assertNotEqual(code, 0)
            self.assertIn("404", err)

        def test_delete_missing_errors(self):
            code, _, err = self._run(self._argv("delete", "no/such-file.txt"))
            self.assertNotEqual(code, 0)
            self.assertIn("no such file", err)
            self.assertIn("no/such-file.txt", err)

        def test_help_mentions_delete(self):
            code, out, _ = self._run(["--help"])
            self.assertEqual(code, 0)
            self.assertIn("delete <路径>", out)

        def test_delete_needs_path(self):
            code, _, err = self._run(self._argv("delete"))
            self.assertNotEqual(code, 0)
            self.assertIn("delete needs exactly one <path>", err)

        def test_delete_rejects_fallback_bus(self):
            code, _, err = self._run(self._argv(
                "delete", "x.txt", "--fallback-bus"))
            self.assertNotEqual(code, 0)
            self.assertIn("--fallback-bus is only for get/list", err)

        def test_get_put_list_regression(self):
            data = b"regression-roundtrip"
            src = Path(self.tmp.name) / "reg.bin"
            src.write_bytes(data)
            code, _, _ = self._run(self._argv(
                "put", "scratch/reg.bin", str(src)))
            self.assertEqual(code, 0)
            dst = Path(self.tmp.name) / "reg-out.bin"
            code, _, err = self._run(self._argv(
                "get", "scratch/reg.bin", "--out", str(dst)))
            self.assertEqual(code, 0)
            self.assertEqual(dst.read_bytes(), data)
            self.assertIn("bytes: %d" % len(data), err)
            code, out, _ = self._run(self._argv("list"))
            self.assertEqual(code, 0)
            self.assertIn("scratch/reg.bin", out)
    return locals()
_register('test_fleet_ws_delete', _run_section(_section_test_fleet_ws_delete))

# ===== section: test_fleet_ws_fallback_b64.py =====
def _section_test_fleet_ws_fallback_b64():
    """Tests for fleet_ws.py --fallback-bus .b64 decoding (task #685).

    任务 #830 更新：原第 7 项断言 fleet-ws 路径“原样返回”已过期——基线版
    fleet_ws.py docstring 已写明“.b64 结尾的文件在两路都先 base64 解码
    再写盘与打印；解码失败明确报错退出，不写坏文件”。第 7 项改为断言
    fleet-ws 路径自行解码且不调中转（核心意图不变），并新增第 7b 项
    断言 fleet-ws 路径非法 base64 时明确报错。本文件其余内容与 #685 版
    一字未动；改动与 #830 的凭证回落无关，只为让既有套件与现行文档行为一致。

    背景：fleet_ws.py get --fallback-bus 取只在中转存储的 .b64 文件时，
    bus 路径返回未解码的 base64 文本，而 fleet-ws 路径会解码，两路行为
    不一致。修法：--fallback-bus 的 get 路径里，文件名以 .b64 结尾时对
    中转返回的内容先 base64 解码再写盘与打印；非 .b64 文件行为不变；
    --sha256 核对对解码后字节生效；解码失败明确报错、不写坏文件。

    只用标准库与本地桩，不连现网、不读真实凭证文件：
    fleet-ws 一侧桩 fleet_ws.request，中转一侧桩 fleet_ws.bus_mcp；
    凭证用临时文件里的假值。
    运行：python3 -m unittest discover -s tests -v
    （在 task-685/work/ 目录下；或 python3 tests/test_fleet_ws_fallback_b64.py）
    """

    HERE = os.path.dirname(os.path.abspath(__file__))
    REPO = os.path.dirname(HERE)

    _SPEC = importlib.util.spec_from_file_location(
        "fleet_ws_under_test", os.path.join(REPO, "fleet_ws.py"))
    fleet_ws = importlib.util.module_from_spec(_SPEC)
    _SPEC.loader.exec_module(fleet_ws)

    FAKE_KEY = "FAKE-BUS-KEY-xyz-123"
    FAKE_TOKEN = "FAKE-AGENT-TOKEN-xyz-456"


    class CapOut:
        """可被 redirect_stdout 替换的 stdout：带 .buffer 供 get 写字节。"""

        def __init__(self):
            self.text = io.StringIO()
            self.buffer = io.BytesIO()

        def write(self, s):
            return self.text.write(s)

        def flush(self):
            pass


    class FallbackB64Test(unittest.TestCase):
        def setUp(self):
            self._orig_request = fleet_ws.request
            self._orig_bus_mcp = fleet_ws.bus_mcp
            self.bus_calls = []
            self._env = {}
            for var in ("FLEET_BUS_KEY_FILE", "FLEET_BUS_TOKEN_FILE",
                        "FLEET_BUS_BASE_URL"):
                self._env[var] = os.environ.pop(var, None)
            self._tmp = tempfile.TemporaryDirectory()
            self.key_file = os.path.join(self._tmp.name, "bus-key.txt")
            self.token_file = os.path.join(self._tmp.name, "worker-token.txt")
            with open(self.key_file, "w") as f:
                f.write(FAKE_KEY + "\n")
            with open(self.token_file, "w") as f:
                f.write(FAKE_TOKEN + "\n")
            os.environ["FLEET_BUS_KEY_FILE"] = self.key_file
            os.environ["FLEET_BUS_TOKEN_FILE"] = self.token_file

        def tearDown(self):
            fleet_ws.request = self._orig_request
            fleet_ws.bus_mcp = self._orig_bus_mcp
            for var, val in self._env.items():
                if val is None:
                    os.environ.pop(var, None)
                else:
                    os.environ[var] = val
            self._tmp.cleanup()

        def run_main(self, argv):
            out, err = CapOut(), io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                code = fleet_ws.main(argv)
            return code, out, err

        def stub_fleet_ws_404(self):
            def request(opener, base_url, token, method, url_path,
                        data=None, timeout=60):
                raise fleet_ws.FleetWsError(
                    "%s %s failed: HTTP 404 Not Found" % (method, url_path),
                    status=404)
            fleet_ws.request = request

        def stub_bus(self, handler):
            def bus_mcp(name, args, **kwargs):
                self.bus_calls.append((name, dict(args)))
                return handler(name, args)
            fleet_ws.bus_mcp = bus_mcp

        # 1. .b64 经 bus 取回为解码后原文：stdout 是解码后字节，stderr 仍
        #    注明 source: bus，bytes/sha256 行按解码后字节算。
        def test_b64_fallback_decodes(self):
            original = b"#!/usr/bin/env python3\nprint('hello fleet')\n"
            encoded = base64.b64encode(original).decode()
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "fleet_ws.py.b64",
                                        "text": encoded})
            code, out, err = self.run_main(
                ["get", "fleet_ws.py.b64", "--fallback-bus"])
            self.assertEqual(code, 0)
            self.assertEqual(out.buffer.getvalue(), original)
            self.assertIn("source: bus", err.getvalue())
            sha = hashlib.sha256(original).hexdigest()
            self.assertIn("bytes: %d sha256: %s" % (len(original), sha),
                          err.getvalue())
            self.assertEqual(self.bus_calls,
                             [("workspace_get_file",
                               {"path": "fleet_ws.py.b64"})])

        # 2. .b64 经 bus 取回写盘：--out 写出解码后字节。
        def test_b64_fallback_out_file(self):
            original = bytes(range(256))
            encoded = base64.b64encode(original).decode()
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "bin.dat.b64",
                                        "text": encoded})
            with tempfile.TemporaryDirectory() as d:
                target = os.path.join(d, "bin.dat")
                code, out, err = self.run_main(
                    ["get", "bin.dat.b64", "--fallback-bus", "--out", target])
                self.assertEqual(code, 0)
                with open(target, "rb") as f:
                    self.assertEqual(f.read(), original)
                self.assertIn("source: bus", err.getvalue())

        # 3. 非 .b64 文件行为不变：bus 返回的文本原样取回，不解码。
        def test_non_b64_unchanged(self):
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "hello.txt",
                                        "text": "hello-bus"})
            code, out, err = self.run_main(
                ["get", "hello.txt", "--fallback-bus"])
            self.assertEqual(code, 0)
            self.assertEqual(out.buffer.getvalue(), b"hello-bus")
            self.assertIn("source: bus", err.getvalue())
            sha = hashlib.sha256(b"hello-bus").hexdigest()
            self.assertIn("bytes: 9 sha256: %s" % sha, err.getvalue())

        # 4. 非法 base64 明确报错：退出非零，报错提到 base64，
        #    --out 目标文件不被写出（不写坏文件）。
        def test_b64_invalid_base64_errors_and_writes_nothing(self):
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "bad.py.b64",
                                        "text": "!!! not base64 !!!"})
            with tempfile.TemporaryDirectory() as d:
                target = os.path.join(d, "bad.py")
                code, out, err = self.run_main(
                    ["get", "bad.py.b64", "--fallback-bus", "--out", target])
                self.assertEqual(code, 1)
                self.assertIn("invalid base64", err.getvalue())
                self.assertFalse(os.path.exists(target))

        # 5. --sha256 对解码后字节核对：解码后 sha 通过；对未解码
        #    base64 文本算的 sha 不通过，报 mismatch。
        def test_b64_sha256_on_decoded_bytes(self):
            original = b"decoded-content-685"
            encoded = base64.b64encode(original).decode()
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "x.py.b64", "text": encoded})
            sha_decoded = hashlib.sha256(original).hexdigest()
            code, out, err = self.run_main(
                ["get", "x.py.b64", "--fallback-bus",
                 "--sha256", sha_decoded])
            self.assertEqual(code, 0)
            self.assertEqual(out.buffer.getvalue(), original)
            sha_raw = hashlib.sha256(encoded.encode()).hexdigest()
            code, out, err = self.run_main(
                ["get", "x.py.b64", "--fallback-bus", "--sha256", sha_raw])
            self.assertEqual(code, 1)
            self.assertIn("sha256 mismatch", err.getvalue())

        # 6. 带换行折行的 base64 文本也能解码（中转返回可能折行）。
        def test_b64_wrapped_base64_decodes(self):
            original = b"w" * 200
            encoded = base64.b64encode(original).decode()
            wrapped = "\n".join(
                encoded[i:i + 76] for i in range(0, len(encoded), 76)) + "\n"
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "w.py.b64", "text": wrapped})
            code, out, err = self.run_main(
                ["get", "w.py.b64", "--fallback-bus"])
            self.assertEqual(code, 0)
            self.assertEqual(out.buffer.getvalue(), original)

        # 7. fleet-ws 成功时不调中转：.b64 文件由 fleet-ws 路径自行解码后
        #    返回（两路都解码，见模块 docstring），不走中转。
        #    （任务 #830 更新：旧断言“原样返回”与现行文档行为不符，见文件头。）
        def test_b64_fleet_ws_path_untouched(self):
            original = b"already-decoded-by-fleet-ws"
            body = base64.b64encode(original)

            def request(opener, base_url, token, method, url_path,
                        data=None, timeout=60):
                return 200, body
            fleet_ws.request = request
            self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
            code, out, err = self.run_main(
                ["get", "x.py.b64", "--fallback-bus"])
            self.assertEqual(code, 0)
            self.assertEqual(out.buffer.getvalue(), original)
            self.assertNotIn("source: bus", err.getvalue())
            self.assertEqual(self.bus_calls, [])

        # 7b. fleet-ws 路径 .b64 非法 base64 时明确报错、不写坏文件、不调中转。
        def test_b64_fleet_ws_path_invalid_base64_errors(self):
            body = b"already-decoded-by-fleet-ws"  # 非法 base64（无填充、含 -）

            def request(opener, base_url, token, method, url_path,
                        data=None, timeout=60):
                return 200, body
            fleet_ws.request = request
            self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
            code, out, err = self.run_main(
                ["get", "x.py.b64", "--fallback-bus"])
            self.assertEqual(code, 1)
            self.assertEqual(out.buffer.getvalue(), b"")
            self.assertIn("invalid base64", err.getvalue())
            self.assertEqual(self.bus_calls, [])
    return locals()
_register('test_fleet_ws_fallback_b64', _run_section(_section_test_fleet_ws_fallback_b64))

# ===== section: test_fleet_ws_fallback_bus.py =====
def _section_test_fleet_ws_fallback_bus():
    """Tests for fleet_ws.py --fallback-bus (task #680).

    只用标准库与本地桩，不连现网、不读真实凭证文件：
    fleet-ws 一侧桩 fleet_ws.request，中转一侧桩 fleet_ws.bus_mcp
    （或在令牌测试里桩 build_opener）；凭证用临时文件里的假值。
    运行：python3 -m unittest discover -s tests -v
    （在 task-680/ 目录下；或 python3 tests/test_fleet_ws_fallback_bus.py）
    """

    HERE = os.path.dirname(os.path.abspath(__file__))
    REPO = os.path.dirname(HERE)

    _SPEC = importlib.util.spec_from_file_location(
        "fleet_ws_under_test", os.path.join(REPO, "fleet_ws.py"))
    fleet_ws = importlib.util.module_from_spec(_SPEC)
    _SPEC.loader.exec_module(fleet_ws)

    FAKE_KEY = "FAKE-BUS-KEY-xyz-123"
    FAKE_TOKEN = "FAKE-AGENT-TOKEN-xyz-456"


    class CapOut:
        """可被 redirect_stdout 替换的 stdout：带 .buffer 供 get 写字节。"""

        def __init__(self):
            self.text = io.StringIO()
            self.buffer = io.BytesIO()

        def write(self, s):
            return self.text.write(s)

        def flush(self):
            pass


    class FakeResponse:
        def __init__(self, payload, status=200):
            self._payload = payload
            self.status = status

        def read(self):
            return self._payload

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False


    class FakeOpener:
        def __init__(self, handler):
            self.handler = handler

        def open(self, req, timeout=None):
            return self.handler(req)


    def mcp_payload(result_text):
        return json.dumps({
            "jsonrpc": "2.0", "id": 1,
            "result": {"content": [{"text": result_text}]},
        }).encode()


    class FallbackBusTest(unittest.TestCase):
        def setUp(self):
            self._orig_request = fleet_ws.request
            self._orig_bus_mcp = fleet_ws.bus_mcp
            self._orig_build_opener = fleet_ws.build_opener
            self.bus_calls = []
            self._env = {}
            for var in ("FLEET_BUS_KEY_FILE", "FLEET_BUS_TOKEN_FILE",
                        "FLEET_BUS_BASE_URL", "FLEET_WS_TOKEN_FILE"):
                self._env[var] = os.environ.pop(var, None)
            self._tmp = tempfile.TemporaryDirectory()
            self.key_file = os.path.join(self._tmp.name, "bus-key.txt")
            self.token_file = os.path.join(self._tmp.name, "worker-token.txt")
            with open(self.key_file, "w") as f:
                f.write(FAKE_KEY + "\n")
            with open(self.token_file, "w") as f:
                f.write(FAKE_TOKEN + "\n")
            # main() 进 get/list 前先读共享区令牌（FLEET_WS_TOKEN_FILE，
            # 默认 ~/workspace/muse-fleet/fleet-ws-token.txt）；测试用
            # 临时假值，与既有 test_fleet_ws.py 同款做法。
            self.ws_token_file = os.path.join(self._tmp.name,
                                              "fleet-ws-token.txt")
            with open(self.ws_token_file, "w") as f:
                f.write(FAKE_TOKEN + "\n")
            os.environ["FLEET_BUS_KEY_FILE"] = self.key_file
            os.environ["FLEET_BUS_TOKEN_FILE"] = self.token_file
            os.environ["FLEET_WS_TOKEN_FILE"] = self.ws_token_file

        def tearDown(self):
            fleet_ws.request = self._orig_request
            fleet_ws.bus_mcp = self._orig_bus_mcp
            fleet_ws.build_opener = self._orig_build_opener
            for var, val in self._env.items():
                if val is None:
                    os.environ.pop(var, None)
                else:
                    os.environ[var] = val
            self._tmp.cleanup()

        def run_main(self, argv):
            out, err = CapOut(), io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                code = fleet_ws.main(argv)
            return code, out, err

        def stub_fleet_ws_404(self):
            def request(opener, base_url, token, method, url_path,
                        data=None, timeout=60):
                raise fleet_ws.FleetWsError(
                    "%s %s failed: HTTP 404 Not Found" % (method, url_path),
                    status=404)
            fleet_ws.request = request

        def stub_bus(self, handler):
            def bus_mcp(name, args, **kwargs):
                self.bus_calls.append((name, dict(args)))
                return handler(name, args)
            fleet_ws.bus_mcp = bus_mcp

        # 1. 桩 fleet-ws 404 + 桩中转返回文件时，get 取回并注明 bus。
        def test_get_fallback_bus_on_404(self):
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "hello.txt",
                                        "text": "hello-bus"})
            code, out, err = self.run_main(
                ["get", "hello.txt", "--fallback-bus"])
            self.assertEqual(code, 0)
            self.assertEqual(out.buffer.getvalue(), b"hello-bus")
            self.assertIn("source: bus", err.getvalue())
            sha = hashlib.sha256(b"hello-bus").hexdigest()
            self.assertIn("bytes: 9 sha256: %s" % sha, err.getvalue())
            self.assertEqual(self.bus_calls,
                             [("workspace_get_file", {"path": "hello.txt"})])

        # 2. fleet-ws 成功时不调中转。
        def test_get_no_bus_call_when_fleet_ws_ok(self):
            def request(opener, base_url, token, method, url_path,
                        data=None, timeout=60):
                return 200, b"from-fleet"
            fleet_ws.request = request
            self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
            code, out, err = self.run_main(
                ["get", "hello.txt", "--fallback-bus"])
            self.assertEqual(code, 0)
            self.assertEqual(out.buffer.getvalue(), b"from-fleet")
            self.assertNotIn("source: bus", err.getvalue())
            self.assertEqual(self.bus_calls, [])

        # 3. 不带 --fallback-bus 时 404 不走中转，直接报错。
        def test_get_404_without_flag_no_bus(self):
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
            code, out, err = self.run_main(["get", "hello.txt"])
            self.assertEqual(code, 1)
            self.assertIn("404", err.getvalue())
            self.assertEqual(self.bus_calls, [])

        # 4. 两路都 404 时退出非零。
        def test_get_both_404_nonzero(self):
            self.stub_fleet_ws_404()

            def bus_fail(name, args):
                raise fleet_ws.FleetWsError(
                    "bus workspace_get_file failed: file not found: hello.txt")
            self.stub_bus(bus_fail)
            code, out, err = self.run_main(
                ["get", "hello.txt", "--fallback-bus"])
            self.assertEqual(code, 1)
            self.assertIn("file not found", err.getvalue())

        # 5. list fallback：fleet-ws 失败时走中转，输出注明来源 bus。
        def test_list_fallback(self):
            def request(opener, base_url, token, method, url_path,
                        data=None, timeout=60):
                raise fleet_ws.FleetWsError("GET /list failed: HTTP 500")
            fleet_ws.request = request
            self.stub_bus(lambda n, a: {"files": [
                {"path": "a.txt", "bytes": 3, "sha256": "x"},
                {"path": "sub/b.txt", "bytes": 4, "sha256": "y"}]})
            code, out, err = self.run_main(["list", "--fallback-bus"])
            self.assertEqual(code, 0)
            listed = json.loads(out.text.getvalue())
            self.assertEqual([f["path"] for f in listed],
                             ["a.txt", "sub/b.txt"])
            self.assertIn("source: bus", err.getvalue())
            self.assertEqual(self.bus_calls[0][0], "workspace_list_files")

        # 6. --sha256 在 fallback 路径生效：一致通过，不一致报错退出 1。
        def test_get_fallback_sha256(self):
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "hello.txt",
                                        "text": "hello-bus"})
            sha = hashlib.sha256(b"hello-bus").hexdigest()
            with tempfile.TemporaryDirectory() as d:
                target = os.path.join(d, "hello.txt")
                code, out, err = self.run_main(
                    ["get", "hello.txt", "--fallback-bus",
                     "--out", target, "--sha256", sha])
                self.assertEqual(code, 0)
                with open(target, "rb") as f:
                    self.assertEqual(f.read(), b"hello-bus")
                self.assertIn("source: bus", err.getvalue())
                code, out, err = self.run_main(
                    ["get", "hello.txt", "--fallback-bus",
                     "--out", target, "--sha256", "0" * 64])
                self.assertEqual(code, 1)
                self.assertIn("sha256 mismatch", err.getvalue())

        # 7. 令牌不出现在输出/报错里：走真实 bus_mcp，桩 opener 返回
        #    "Error: file not found"，凭证读自临时假文件。
        def test_token_never_in_output_or_error(self):
            self.stub_fleet_ws_404()

            def handler(req):
                return FakeResponse(mcp_payload("Error: file not found: x.txt"))
            fleet_ws.build_opener = lambda base_url: FakeOpener(handler)
            code, out, err = self.run_main(
                ["get", "x.txt", "--fallback-bus"])
            self.assertEqual(code, 1)
            combined = out.text.getvalue() + err.getvalue()
            self.assertNotIn(FAKE_KEY, combined)
            self.assertNotIn(FAKE_TOKEN, combined)
            self.assertIn("file not found", err.getvalue())

        # 8. base64 形态的中转返回也能取回；put 不接受 --fallback-bus。
        def test_get_fallback_base64_and_put_rejects_flag(self):
            self.stub_fleet_ws_404()
            raw = bytes(range(256))
            self.stub_bus(lambda n, a: {"path": "bin.dat",
                                        "base64": base64.b64encode(raw).decode()})
            code, out, err = self.run_main(
                ["get", "bin.dat", "--fallback-bus"])
            self.assertEqual(code, 0)
            self.assertEqual(out.buffer.getvalue(), raw)
            self.assertIn("source: bus", err.getvalue())
            code, out, err = self.run_main(
                ["put", "x.txt", "y.txt", "--fallback-bus"])
            self.assertEqual(code, 1)
            self.assertIn("--fallback-bus is only for get/list",
                          err.getvalue())
    return locals()
_register('test_fleet_ws_fallback_bus', _run_section(_section_test_fleet_ws_fallback_bus))

# ===== section: test_fleet_ws_get_b64.py =====
def _section_test_fleet_ws_get_b64():
    """Tests for fleet_ws.py get .b64 decoding on the fleet-ws route
    (task #728).

    背景：fleet_ws.py get 的 --fallback-bus 路取 .b64 文件时先 base64
    解码再写盘与核对（任务 #685/#703），但 fleet-ws 路直接把 base64
    文本当文件字节写盘，两路行为不一致（#703 当年就是用内容本是原文
    的文件测漏了）。修法：fleet-ws 路取 .b64 文件同样先 base64 解码
    再写盘与核对；非法 base64 明确报错、不写坏文件；--sha256 失配时
    报错同时打印解码后 sha 与原文 sha。

    只用标准库与本地桩，不连现网、不读真实凭证文件：
    fleet-ws 一侧桩 fleet_ws.request，中转一侧桩 fleet_ws.bus_mcp；
    凭证用临时文件里的假值。
    运行：python3 -m unittest discover -s tests -v
    （在 task-728/repo/ 目录下；或 python3 tests/test_fleet_ws_get_b64.py）
    """

    HERE = os.path.dirname(os.path.abspath(__file__))
    REPO = os.path.dirname(HERE)

    _SPEC = importlib.util.spec_from_file_location(
        "fleet_ws_under_test", os.path.join(REPO, "fleet_ws.py"))
    fleet_ws = importlib.util.module_from_spec(_SPEC)
    _SPEC.loader.exec_module(fleet_ws)

    FAKE_KEY = "FAKE-BUS-KEY-xyz-123"
    FAKE_TOKEN = "FAKE-AGENT-TOKEN-xyz-456"


    class CapOut:
        """可被 redirect_stdout 替换的 stdout：带 .buffer 供 get 写字节。"""

        def __init__(self):
            self.text = io.StringIO()
            self.buffer = io.BytesIO()

        def write(self, s):
            return self.text.write(s)

        def flush(self):
            pass


    class FleetWsGetB64Test(unittest.TestCase):
        def setUp(self):
            self._orig_request = fleet_ws.request
            self._orig_bus_mcp = fleet_ws.bus_mcp
            self.bus_calls = []
            self._env = {}
            for var in ("FLEET_BUS_KEY_FILE", "FLEET_BUS_TOKEN_FILE",
                        "FLEET_BUS_BASE_URL", "FLEET_WS_TOKEN_FILE"):
                self._env[var] = os.environ.pop(var, None)
            self._tmp = tempfile.TemporaryDirectory()
            self.key_file = os.path.join(self._tmp.name, "bus-key.txt")
            self.token_file = os.path.join(self._tmp.name, "worker-token.txt")
            with open(self.key_file, "w") as f:
                f.write(FAKE_KEY + "\n")
            with open(self.token_file, "w") as f:
                f.write(FAKE_TOKEN + "\n")
            # main() 进 get/list 前先读共享区令牌（FLEET_WS_TOKEN_FILE，
            # 默认 ~/workspace/muse-fleet/fleet-ws-token.txt）；测试用
            # 临时假值，与既有 test_fleet_ws.py 同款做法。
            self.ws_token_file = os.path.join(self._tmp.name,
                                              "fleet-ws-token.txt")
            with open(self.ws_token_file, "w") as f:
                f.write(FAKE_TOKEN + "\n")
            os.environ["FLEET_BUS_KEY_FILE"] = self.key_file
            os.environ["FLEET_BUS_TOKEN_FILE"] = self.token_file
            os.environ["FLEET_WS_TOKEN_FILE"] = self.ws_token_file

        def tearDown(self):
            fleet_ws.request = self._orig_request
            fleet_ws.bus_mcp = self._orig_bus_mcp
            for var, val in self._env.items():
                if val is None:
                    os.environ.pop(var, None)
                else:
                    os.environ[var] = val
            self._tmp.cleanup()

        def run_main(self, argv):
            out, err = CapOut(), io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                code = fleet_ws.main(argv)
            return code, out, err

        def stub_fleet_ws_ok(self, body):
            def request(opener, base_url, token, method, url_path,
                        data=None, timeout=60):
                return 200, body
            fleet_ws.request = request

        def stub_fleet_ws_404(self):
            def request(opener, base_url, token, method, url_path,
                        data=None, timeout=60):
                raise fleet_ws.FleetWsError(
                    "%s %s failed: HTTP 404 Not Found" % (method, url_path),
                    status=404)
            fleet_ws.request = request

        def stub_bus(self, handler):
            def bus_mcp(name, args, **kwargs):
                self.bus_calls.append((name, dict(args)))
                return handler(name, args)
            fleet_ws.bus_mcp = bus_mcp

        # 1. fleet-ws 路 .b64 取回为解码后原文：stdout 是解码后字节，
        #    stderr 不注明 source: bus，bytes/sha256 行按解码后字节算，
        #    不调中转。
        def test_b64_fleet_ws_decodes_to_stdout(self):
            original = b"#!/usr/bin/env python3\nprint('hello fleet')\n"
            encoded = base64.b64encode(original).decode()
            self.stub_fleet_ws_ok(encoded.encode())
            self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
            code, out, err = self.run_main(["get", "fleet_ws.py.b64"])
            self.assertEqual(code, 0, err.getvalue())
            self.assertEqual(out.buffer.getvalue(), original)
            self.assertNotIn("source: bus", err.getvalue())
            sha = hashlib.sha256(original).hexdigest()
            self.assertIn("bytes: %d sha256: %s" % (len(original), sha),
                          err.getvalue())
            self.assertEqual(self.bus_calls, [])

        # 2. fleet-ws 路 .b64 取回写盘：--out 写出解码后字节。
        def test_b64_fleet_ws_out_file(self):
            original = bytes(range(256))
            encoded = base64.b64encode(original).decode()
            self.stub_fleet_ws_ok(encoded.encode())
            self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
            with tempfile.TemporaryDirectory() as d:
                target = os.path.join(d, "bin.dat")
                code, out, err = self.run_main(
                    ["get", "bin.dat.b64", "--out", target])
                self.assertEqual(code, 0, err.getvalue())
                with open(target, "rb") as f:
                    self.assertEqual(f.read(), original)
                self.assertEqual(self.bus_calls, [])

        # 3. 非 .b64 文件行为不变：fleet-ws 返回的字节原样取回，不解码。
        def test_non_b64_unchanged(self):
            self.stub_fleet_ws_ok(b"hello-fleet-ws")
            self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
            code, out, err = self.run_main(["get", "hello.txt"])
            self.assertEqual(code, 0, err.getvalue())
            self.assertEqual(out.buffer.getvalue(), b"hello-fleet-ws")
            sha = hashlib.sha256(b"hello-fleet-ws").hexdigest()
            self.assertIn("bytes: 14 sha256: %s" % sha, err.getvalue())
            self.assertEqual(self.bus_calls, [])

        # 4. 非法 base64 明确报错：退出非零，报错提到 fleet-ws 与 base64，
        #    --out 目标文件不被写出（不写坏文件）。
        def test_b64_invalid_base64_errors_and_writes_nothing(self):
            self.stub_fleet_ws_ok(b"!!! not base64 !!!")
            self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
            with tempfile.TemporaryDirectory() as d:
                target = os.path.join(d, "bad.py")
                code, out, err = self.run_main(
                    ["get", "bad.py.b64", "--out", target])
                self.assertEqual(code, 1)
                self.assertIn("invalid base64", err.getvalue())
                self.assertIn("fleet-ws", err.getvalue())
                self.assertFalse(os.path.exists(target))
                self.assertEqual(self.bus_calls, [])

        # 5. --sha256 对解码后字节核对：解码后 sha 通过；对未解码
        #    base64 文本算的 sha 不通过，报错同时给出解码后 sha
        #    与原文 base64 文本 sha。
        def test_b64_sha256_on_decoded_bytes(self):
            original = b"decoded-content-728"
            encoded = base64.b64encode(original).decode()
            self.stub_fleet_ws_ok(encoded.encode())
            self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
            sha_decoded = hashlib.sha256(original).hexdigest()
            code, out, err = self.run_main(
                ["get", "x.py.b64", "--sha256", sha_decoded])
            self.assertEqual(code, 0, err.getvalue())
            self.assertEqual(out.buffer.getvalue(), original)
            sha_raw = hashlib.sha256(encoded.encode()).hexdigest()
            code, out, err = self.run_main(
                ["get", "x.py.b64", "--sha256", sha_raw])
            self.assertEqual(code, 1)
            self.assertIn("sha256 mismatch", err.getvalue())
            self.assertIn("got %s (decoded bytes)" % sha_decoded,
                          err.getvalue())
            self.assertIn("raw .b64 text sha256 %s" % sha_raw, err.getvalue())
            self.assertIn("expected %s" % sha_raw, err.getvalue())

        # 6. 带换行折行的 base64 文本也能解码（服务端存的 .b64 可能折行）。
        def test_b64_wrapped_base64_decodes(self):
            original = b"w" * 200
            encoded = base64.b64encode(original).decode()
            wrapped = "\n".join(
                encoded[i:i + 76] for i in range(0, len(encoded), 76)) + "\n"
            self.stub_fleet_ws_ok(wrapped.encode())
            self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
            code, out, err = self.run_main(["get", "w.py.b64"])
            self.assertEqual(code, 0, err.getvalue())
            self.assertEqual(out.buffer.getvalue(), original)

        # 7. 两路取回同 sha：同一 .b64 内容，fleet-ws 路与 fallback 路
        #    （fleet-ws 404 后走中转）取回字节相同、sha 相同。
        def test_both_routes_same_decoded_sha(self):
            original = b"same file both routes 728\n"
            encoded = base64.b64encode(original).decode()
            sha_decoded = hashlib.sha256(original).hexdigest()
            self.stub_fleet_ws_ok(encoded.encode())
            self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
            code, out, err = self.run_main(
                ["get", "x.py.b64", "--sha256", sha_decoded])
            self.assertEqual(code, 0, err.getvalue())
            self.assertEqual(out.buffer.getvalue(), original)
            self.assertNotIn("source: bus", err.getvalue())
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "x.py.b64", "text": encoded})
            code, out, err = self.run_main(
                ["get", "x.py.b64", "--fallback-bus",
                 "--sha256", sha_decoded])
            self.assertEqual(code, 0, err.getvalue())
            self.assertEqual(out.buffer.getvalue(), original)
            self.assertIn("source: bus", err.getvalue())
            self.assertIn("sha256: %s" % sha_decoded, err.getvalue())

        # 8. 失配不写坏文件：fleet-ws 路 --sha256 失配时 --out 目标不被写出。
        def test_mismatch_writes_no_out_file(self):
            original = b"decoded-content-728"
            encoded = base64.b64encode(original).decode()
            self.stub_fleet_ws_ok(encoded.encode())
            self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
            with tempfile.TemporaryDirectory() as d:
                target = os.path.join(d, "x.py")
                code, out, err = self.run_main(
                    ["get", "x.py.b64", "--out", target,
                     "--sha256", "0" * 64])
                self.assertEqual(code, 1)
                self.assertIn("sha256 mismatch", err.getvalue())
                self.assertFalse(os.path.exists(target))
    return locals()
_register('test_fleet_ws_get_b64', _run_section(_section_test_fleet_ws_get_b64))
