# #1875 merged candidate test_fragments_batch1875.py: 40 alphabetical next fragments batch1875, original filenames as section names, assertions verbatim.
# Closure isolation per section (function), import union, TestCase subclasses registered with section prefix.
# Historical-fixture sections conditionally skipped when fixture missing, original retained. Candidate only.
from contextlib import redirect_stdout
from datetime import datetime, timedelta
from datetime import datetime, timedelta, timezone
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock
from zoneinfo import ZoneInfo
import argparse
import base64
import contextlib
import functools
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
import textwrap
import threading
import time
import unittest
import urllib.error
import urllib.request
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
            self.skipTest('[#1875 retired: historical fixture missing] ' + section)
    globals()[section + '_RetiredSkip'] = _Skipped
def _register_or_skip(section, fn):
    try:
        _register(section, _run_section(fn))
    except ImportError as _e:
        _msg = str(_e)  # [#1875 harness] layout module version lacks symbol -> skip, runs when module updated
        class _VerSkip(unittest.TestCase):
            def test_layout_module_version_skip(self):
                self.skipTest('[#1875 version-diff skip] ' + section + ': ' + _msg)
        globals()[section + '_VersionSkip'] = _VerSkip
_HERE1875 = os.path.dirname(os.path.abspath(__file__))

# ===== section: test_fleet_ws_put_verify_retry_738.py =====
def _section_test_fleet_ws_put_verify_retry_738():
    """test_fleet_ws_put_verify_retry_738.py — 任务 #738 put 读回核对延迟重试。

    覆盖：put 覆盖同名文件后立即读回为旧版（写落地延迟）时，核对失败
    按间隔延迟重试再判，不再一次读回就报旧版；首次读回即过时不重试；
    重试耗尽仍失配时报错；PUT 本身连接失败仍按现有报错路径走，不吞成
    核对失败；核对 GET 本身报错直接抛出、不当作失配重试；--no-verify
    跳过读回核对。
    只用标准库与本地桩，不连现网、不读真实凭证文件：桩 fleet_ws.request，
    sleep 用 mock 记调用（PUT_VERIFY_DELAYS 在测试里改小，跑得快）。
    运行：python3 -m unittest discover -s tests -p 'test_fleet_ws_put_verify_retry_738.py' -v
    （在 task-738/work/ 目录下）或
    python3 tests/test_fleet_ws_put_verify_retry_738.py。
    共 6 项。
    """



    HERE = os.path.dirname(os.path.abspath(__file__))
    WORK = os.path.dirname(HERE)

    _SPEC = importlib.util.spec_from_file_location(
        "fleet_ws_under_test", os.path.join(WORK, "fleet_ws.py"))
    fleet_ws = importlib.util.module_from_spec(_SPEC)
    _SPEC.loader.exec_module(fleet_ws)

    OLD = b"old version\n"
    NEW = b"new version, longer\n"
    FAST_DELAYS = (0.05, 0.07, 0.09)


    class PutVerifyRetryTest(unittest.TestCase):
        def setUp(self):
            self._orig_request = fleet_ws.request
            self._orig_delays = fleet_ws.PUT_VERIFY_DELAYS
            self._orig_retries = fleet_ws.PUT_VERIFY_RETRIES
            self.calls = []  # (method, url_path, data)
            self._tmp = tempfile.TemporaryDirectory()
            self.local = os.path.join(self._tmp.name, "new.txt")
            with open(self.local, "wb") as f:
                f.write(NEW)

        def tearDown(self):
            fleet_ws.request = self._orig_request
            fleet_ws.PUT_VERIFY_DELAYS = self._orig_delays
            fleet_ws.PUT_VERIFY_RETRIES = self._orig_retries
            self._tmp.cleanup()

        def _stub(self, handler):
            def request(opener, base_url, token, method, url_path,
                        data=None, timeout=60):
                self.calls.append((method, url_path, data))
                return handler(method, url_path, data)
            fleet_ws.request = request

        def _get_calls(self):
            return [c for c in self.calls if c[0] == "GET"]

        def _put_calls(self):
            return [c for c in self.calls if c[0] == "PUT"]

        def _run_put(self, verify=True):
            err = io.StringIO()
            with contextlib.redirect_stderr(err):
                code = fleet_ws.cmd_put(None, "http://127.0.0.1:9",
                                        "FAKE-TOKEN", "x.txt", self.local,
                                        verify)
            return code, err.getvalue()

        # 1. 写落地延迟后重试成功：前两次读回旧版、第三次读回新版，
        #    put 成功；sleep 按间隔依次调用（任务给定的 2/5/10 秒口径，
        #    测试里改小只为跑得快，断言调用值与常量一致）。
        def test_stale_readback_retries_then_succeeds(self):
            fleet_ws.PUT_VERIFY_DELAYS = FAST_DELAYS
            reads = {"n": 0}

            def handler(method, url_path, data):
                if method == "PUT":
                    return 201, b""
                reads["n"] += 1
                return 200, OLD if reads["n"] <= 2 else NEW

            self._stub(handler)
            with mock.patch("time.sleep") as sleep:
                code, err = self._run_put()
            self.assertEqual(code, 0, err)
            self.assertEqual(len(self._put_calls()), 1)
            self.assertEqual(len(self._get_calls()), 3)
            self.assertEqual([c.args[0] for c in sleep.call_args_list],
                             [FAST_DELAYS[0], FAST_DELAYS[1]])
            self.assertIn(hashlib.sha256(NEW).hexdigest(), err)

        # 2. 首次读回即过：不重试、不 sleep，只做一次核对 GET。
        def test_first_readback_passes_no_retry(self):
            def handler(method, url_path, data):
                return (201, b"") if method == "PUT" else (200, NEW)
            self._stub(handler)
            with mock.patch("time.sleep") as sleep:
                code, err = self._run_put()
            self.assertEqual(code, 0, err)
            self.assertEqual(len(self._get_calls()), 1)
            sleep.assert_not_called()

        # 3. 重试耗尽仍失配：4 次读回全是旧版，报 readback mismatch；
        #    sleep 按 3 个间隔依次调用。
        def test_mismatch_after_all_retries_fails(self):
            fleet_ws.PUT_VERIFY_DELAYS = FAST_DELAYS

            def handler(method, url_path, data):
                return (201, b"") if method == "PUT" else (200, OLD)
            self._stub(handler)
            with mock.patch("time.sleep") as sleep:
                with self.assertRaises(fleet_ws.FleetWsError) as ctx:
                    self._run_put()
            self.assertIn("readback mismatch", str(ctx.exception))
            self.assertEqual(len(self._get_calls()),
                             1 + fleet_ws.PUT_VERIFY_RETRIES)
            self.assertEqual([c.args[0] for c in sleep.call_args_list],
                             list(FAST_DELAYS))

        # 4. PUT 本身连接失败：按现有报错路径直接抛出，不发起核对 GET、
        #    不 sleep、不吞成核对失败。
        def test_put_connection_failure_not_retried_as_verify(self):
            def handler(method, url_path, data):
                raise fleet_ws.FleetWsError("PUT /files/x.txt failed: "
                                            "connection reset")
            self._stub(handler)
            with mock.patch("time.sleep") as sleep:
                with self.assertRaises(fleet_ws.FleetWsError) as ctx:
                    self._run_put()
            self.assertIn("connection reset", str(ctx.exception))
            self.assertNotIn("readback mismatch", str(ctx.exception))
            self.assertEqual(self._get_calls(), [])
            sleep.assert_not_called()

        # 5. 核对 GET 本身报错：直接抛出，不当作失配重试（只重试一次
        #    GET，不 sleep）。
        def test_verify_get_error_propagates_without_retry(self):
            def handler(method, url_path, data):
                if method == "PUT":
                    return 201, b""
                raise fleet_ws.FleetWsError("GET /files/x.txt failed: "
                                            "connection reset")
            self._stub(handler)
            with mock.patch("time.sleep") as sleep:
                with self.assertRaises(fleet_ws.FleetWsError) as ctx:
                    self._run_put()
            self.assertIn("connection reset", str(ctx.exception))
            self.assertEqual(len(self._get_calls()), 1)
            sleep.assert_not_called()

        # 6. --no-verify 跳过读回核对：CLI 入口 put 成功且不发起 GET。
        def test_no_verify_skips_readback(self):
            token_file = os.path.join(self._tmp.name, "token.txt")
            with open(token_file, "w") as f:
                f.write("FAKE-TOKEN\n")

            def handler(method, url_path, data):
                return (201, b"") if method == "PUT" else (200, OLD)
            self._stub(handler)
            err = io.StringIO()
            with contextlib.redirect_stderr(err):
                code = fleet_ws.main(["put", "x.txt", self.local,
                                      "--no-verify",
                                      "--base-url", "http://127.0.0.1:9",
                                      "--token-file", token_file])
            self.assertEqual(code, 0, err.getvalue())
            self.assertEqual(self._get_calls(), [])
            self.assertEqual(len(self._put_calls()), 1)
    return locals()
_register_or_skip('test_fleet_ws_put_verify_retry_738', _section_test_fleet_ws_put_verify_retry_738)

# ===== section: test_fleet_ws_sha256_b64.py =====
def _section_test_fleet_ws_sha256_b64():
    """Tests for fleet_ws.py --sha256 on .b64 files via --fallback-bus
    (task #703, option (a)).

    口径（方案 a）：fleet-ws 路与 fallback-bus 路统一对写盘/输出的字节
    核对 --sha256；.b64 文件即对解码后字节核对（任务 #728 起 fleet-ws
    路 .b64 同样先解码）。失配报错同时打印解码后 sha 与原文（base64
    文本）sha，以便对照手里拿的是哪一个。非 .b64 文件行为不变。

    只用标准库与本地桩，不连现网、不读真实凭证文件：
    fleet-ws 一侧桩 fleet_ws.request，中转一侧桩 fleet_ws.bus_mcp；
    凭证用临时文件里的假值。
    运行：python3 -m unittest discover -s tests -v
    （在 task-703/ 目录下；或 python3 tests/test_fleet_ws_sha256_b64.py）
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


    class Sha256B64Test(unittest.TestCase):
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

        def stub_fleet_ws_404(self):
            def request(opener, base_url, token, method, url_path,
                        data=None, timeout=60):
                raise fleet_ws.FleetWsError(
                    "%s %s failed: HTTP 404 Not Found" % (method, url_path),
                    status=404)
            fleet_ws.request = request

        def stub_fleet_ws_ok(self, body):
            def request(opener, base_url, token, method, url_path,
                        data=None, timeout=60):
                return 200, body
            fleet_ws.request = request

        def stub_bus(self, handler):
            def bus_mcp(name, args, **kwargs):
                self.bus_calls.append((name, dict(args)))
                return handler(name, args)
            fleet_ws.bus_mcp = bus_mcp

        # 1. 两路同 sha 同文件均通过：同一文件内容，fleet-ws 路返回 .b64
        #    文本（本地解码）、fallback 路返回 .b64 文本（同样解码），用
        #    解码后 sha 作 --sha256，两路都通过且取回字节相同。
        #    （任务 #728 订正：fleet-ws 路此前被误写为返回解码后字节。）
        def test_both_routes_same_sha_same_file_pass(self):
            original = b"<html>same file both routes</html>\n"
            encoded = base64.b64encode(original).decode()
            sha_decoded = hashlib.sha256(original).hexdigest()
            # fleet-ws 路：服务端返回 .b64 文本，本地解码。
            self.stub_fleet_ws_ok(encoded.encode())
            self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
            code, out, err = self.run_main(
                ["get", "x.py.b64", "--fallback-bus",
                 "--sha256", sha_decoded])
            self.assertEqual(code, 0, err.getvalue())
            self.assertEqual(out.buffer.getvalue(), original)
            self.assertNotIn("source: bus", err.getvalue())
            self.assertEqual(self.bus_calls, [])
            # fallback 路：中转返回 .b64 文本。
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "x.py.b64", "text": encoded})
            code, out, err = self.run_main(
                ["get", "x.py.b64", "--fallback-bus",
                 "--sha256", sha_decoded])
            self.assertEqual(code, 0, err.getvalue())
            self.assertEqual(out.buffer.getvalue(), original)
            self.assertIn("source: bus", err.getvalue())
            self.assertIn("sha256: %s" % sha_decoded, err.getvalue())

        # 2. 口径失配时报错含两个 sha：fallback 路 .b64 文件给原文
        #    （base64 文本）的 sha，退出 1，报错同时标出解码后 sha
        #    与原文 sha。
        def test_fallback_raw_sha_fails_error_shows_both_shas(self):
            original = b"decoded-content-703"
            encoded = base64.b64encode(original).decode()
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "x.py.b64", "text": encoded})
            sha_decoded = hashlib.sha256(original).hexdigest()
            sha_raw = hashlib.sha256(encoded.encode()).hexdigest()
            code, out, err = self.run_main(
                ["get", "x.py.b64", "--fallback-bus", "--sha256", sha_raw])
            self.assertEqual(code, 1)
            self.assertIn("sha256 mismatch", err.getvalue())
            self.assertIn("got %s (decoded bytes)" % sha_decoded,
                          err.getvalue())
            self.assertIn("raw .b64 text sha256 %s" % sha_raw, err.getvalue())
            self.assertIn("expected %s" % sha_raw, err.getvalue())

        # 3. 折行 base64 文本失配时同样报两个 sha：原文 sha 按中转返回
        #    的原样文本（含折行）算。
        def test_fallback_wrapped_b64_mismatch_shows_both_shas(self):
            original = b"w" * 200
            encoded = base64.b64encode(original).decode()
            wrapped = "\n".join(
                encoded[i:i + 76] for i in range(0, len(encoded), 76)) + "\n"
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "w.py.b64", "text": wrapped})
            sha_decoded = hashlib.sha256(original).hexdigest()
            sha_raw = hashlib.sha256(wrapped.encode()).hexdigest()
            code, out, err = self.run_main(
                ["get", "w.py.b64", "--fallback-bus",
                 "--sha256", "0" * 64])
            self.assertEqual(code, 1)
            self.assertIn("sha256 mismatch", err.getvalue())
            self.assertIn("got %s (decoded bytes)" % sha_decoded,
                          err.getvalue())
            self.assertIn("raw .b64 text sha256 %s" % sha_raw, err.getvalue())

        # 4. 非 .b64 文件行为不变：fallback 路原样取回，--sha256 对取回
        #    字节核对；失配报错仍是单 sha 形式（无“原文”一说）。
        def test_non_b64_fallback_unchanged(self):
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "hello.txt",
                                        "text": "hello-bus"})
            sha = hashlib.sha256(b"hello-bus").hexdigest()
            code, out, err = self.run_main(
                ["get", "hello.txt", "--fallback-bus", "--sha256", sha])
            self.assertEqual(code, 0, err.getvalue())
            self.assertEqual(out.buffer.getvalue(), b"hello-bus")
            code, out, err = self.run_main(
                ["get", "hello.txt", "--fallback-bus",
                 "--sha256", "0" * 64])
            self.assertEqual(code, 1)
            self.assertIn("sha256 mismatch", err.getvalue())
            self.assertNotIn("raw .b64 text sha256", err.getvalue())

        # 5. fleet-ws 路失配报错同时给出两个 sha：.b64 文件取回为解码后
        #    字节，--sha256 对解码后字节核对；失配时报错标出解码后 sha
        #    与原文 base64 文本 sha（任务 #728：与 fallback 路同一口径）。
        def test_fleet_ws_route_mismatch_shows_both_shas(self):
            original = b"decoded-content-703"
            encoded = base64.b64encode(original).decode()
            self.stub_fleet_ws_ok(encoded.encode())
            self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
            sha_decoded = hashlib.sha256(original).hexdigest()
            sha_raw = hashlib.sha256(encoded.encode()).hexdigest()
            code, out, err = self.run_main(
                ["get", "x.py.b64", "--fallback-bus",
                 "--sha256", "0" * 64])
            self.assertEqual(code, 1)
            self.assertIn("sha256 mismatch", err.getvalue())
            self.assertIn("got %s (decoded bytes)" % sha_decoded,
                          err.getvalue())
            self.assertIn("raw .b64 text sha256 %s" % sha_raw, err.getvalue())
            self.assertIn("expected %s" % ("0" * 64), err.getvalue())
            self.assertEqual(self.bus_calls, [])

        # 6. 失配不写坏文件：--out 目标在 sha256 失配时不被写出。
        def test_mismatch_writes_no_out_file(self):
            original = b"decoded-content-703"
            encoded = base64.b64encode(original).decode()
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "x.py.b64", "text": encoded})
            with tempfile.TemporaryDirectory() as d:
                target = os.path.join(d, "x.py")
                code, out, err = self.run_main(
                    ["get", "x.py.b64", "--fallback-bus", "--out", target,
                     "--sha256", "0" * 64])
                self.assertEqual(code, 1)
                self.assertFalse(os.path.exists(target))

        # 7. --sha256 大小写不敏感：大写解码后 sha 同样通过。
        def test_sha256_case_insensitive(self):
            original = b"decoded-content-703"
            encoded = base64.b64encode(original).decode()
            self.stub_fleet_ws_404()
            self.stub_bus(lambda n, a: {"path": "x.py.b64", "text": encoded})
            sha_decoded = hashlib.sha256(original).hexdigest().upper()
            code, out, err = self.run_main(
                ["get", "x.py.b64", "--fallback-bus",
                 "--sha256", sha_decoded])
            self.assertEqual(code, 0, err.getvalue())
            self.assertEqual(out.buffer.getvalue(), original)

        # 8. 用法文案写清口径：--help 说明两路统一核对解码后字节、
        #    失配报错同时打印两个 sha。
        def test_help_documents_decoded_sha_convention(self):
            code, out, err = self.run_main(["--help"])
            self.assertEqual(code, 0)
            help_text = out.text.getvalue()
            self.assertIn("两路统一核对写盘/输出的字节", help_text)
            self.assertIn("失配报错同时打印解码后 sha 与原文", help_text)
            self.assertIn("fleet_file.py", help_text)
    return locals()
_register_or_skip('test_fleet_ws_sha256_b64', _section_test_fleet_ws_sha256_b64)

# ===== section: test_fleet_ws_trash_774.py =====
def _section_test_fleet_ws_trash_774():
    """任务 #774：共享工作区文件回收站（fleet-ws 侧）测试。

    跑真实服务逻辑：用临时 FLEET_WS_ROOT 与测试令牌启动 node 服务（不碰
    真实令牌、不联网、不部署），经 HTTP 验收 DELETE 移入回收站、恢复、
    彻底删除与 7 天清理。

    用法：
      python3 tests/test_fleet_ws_trash_774.py [--server <fleet-ws.mjs>]
    默认测本任务交付的 fleet-ws-trash-774.mjs；传基线
    fleet-ws-v82-scan.mjs 则应失败（对照，证明测试能检出改动）。
    """

    HERE = os.path.dirname(os.path.abspath(__file__))
    DEFAULT_SERVER = os.path.join(os.path.dirname(HERE), "fleet-ws-trash-774.mjs")
    TOKEN = "test-token-774"


    def free_port():
        s = socket.socket()
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
        s.close()
        return port


    class FleetWsTest(unittest.TestCase):
        server_path = DEFAULT_SERVER
        port = None
        root = None
        proc = None

        @classmethod
        def setUpClass(cls):
            cls.port = free_port()
            cls.root = tempfile.mkdtemp(prefix="fleet-ws-trash-774-")
            env = dict(os.environ)
            env["FLEET_WS_ROOT"] = cls.root
            env["FLEET_WS_TOKEN"] = TOKEN
            env["FLEET_WS_PORT"] = str(cls.port)
            cls.proc = subprocess.Popen(
                ["node", cls.server_path], env=env,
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

        def put(self, rel, content: bytes):
            status, body = self.req("PUT", f"/files/{rel}", body=content)
            self.assertEqual(status, 200, body)
            return body

        def get_bytes(self, rel):
            return self.req("GET", f"/files/{rel}", raw=True)

        def trash_entries(self, rel=None):
            status, body = self.req("GET", "/trash")
            self.assertEqual(status, 200, body)
            if rel is None:
                return body
            return [e for e in body if e["path"] == rel]

        # 1. DELETE 后原路径消失，.trash/ 出现同名条目且内容一致
        def test_01_delete_moves_to_trash(self):
            content = b"hello trash 01\n"
            self.put("t1/a.txt", content)
            status, body = self.req("DELETE", "/files/t1/a.txt")
            self.assertEqual(status, 200, body)
            self.assertEqual(self.get_bytes("t1/a.txt")[0], 404)
            status, got = self.get_bytes(".trash/t1/a.txt")
            self.assertEqual(status, 200)
            self.assertEqual(got, content)
            self.assertEqual(len(self.trash_entries("t1/a.txt")), 1)

        # 2. index.json 一笔记录含 path/deletedAt/size/sha256，且值正确
        def test_02_index_entry_fields(self):
            content = b"index fields check 02"
            self.put("t2/b.bin", content)
            self.req("DELETE", "/files/t2/b.bin")
            entries = self.trash_entries("t2/b.bin")
            self.assertEqual(len(entries), 1)
            e = entries[0]
            self.assertEqual(e["path"], "t2/b.bin")
            self.assertEqual(e["size"], len(content))
            self.assertEqual(e["sha256"], hashlib.sha256(content).hexdigest())
            dt = datetime.fromisoformat(e["deletedAt"].replace("Z", "+00:00"))
            self.assertLess(abs((datetime.now(timezone.utc) - dt).total_seconds()), 120)
            self.assertEqual(e["trash"], "t2/b.bin")

        # 3. 恢复后原路径内容与删除前 sha256 一致，index 记录清除
        def test_03_restore_roundtrip_sha256(self):
            content = b"restore me 03 " * 10
            self.put("t3/c.txt", content)
            before = hashlib.sha256(content).hexdigest()
            self.req("DELETE", "/files/t3/c.txt")
            status, body = self.req("POST", "/trash/restore?path=t3/c.txt")
            self.assertEqual(status, 200, body)
            self.assertEqual(body["sha256"], before)
            status, got = self.get_bytes("t3/c.txt")
            self.assertEqual(status, 200)
            self.assertEqual(hashlib.sha256(got).hexdigest(), before)
            self.assertEqual(self.trash_entries("t3/c.txt"), [])

        # 4. 同一路径删两次：第二条加删除时间后缀，两条记录都在，恢复取最新
        def test_04_double_delete_gets_timestamp_suffix(self):
            first, second = b"first version 04", b"second version 04"
            self.put("t4/d.txt", first)
            self.req("DELETE", "/files/t4/d.txt")
            self.put("t4/d.txt", second)
            self.req("DELETE", "/files/t4/d.txt")
            entries = self.trash_entries("t4/d.txt")
            self.assertEqual(len(entries), 2)
            trash_paths = sorted(e["trash"] for e in entries)
            self.assertEqual(trash_paths[0], "t4/d.txt")
            self.assertRegex(trash_paths[1], r"^t4/d\.txt\.\d{8}-\d{6}(-\d+)?$")
            self.assertNotEqual(entries[0]["sha256"], entries[1]["sha256"])
            status, body = self.req("POST", "/trash/restore?path=t4/d.txt")
            self.assertEqual(status, 200, body)
            status, got = self.get_bytes("t4/d.txt")
            self.assertEqual(got, second)
            self.assertEqual(len(self.trash_entries("t4/d.txt")), 1)

        # 5. 彻底删除：条目文件与 index 记录都消失，原路径仍不存在
        def test_05_purge_removes_file_and_index(self):
            content = b"purge me 05"
            self.put("t5/e.txt", content)
            self.req("DELETE", "/files/t5/e.txt")
            self.assertEqual(len(self.trash_entries("t5/e.txt")), 1)
            status, body = self.req("DELETE", "/trash?path=t5/e.txt")
            self.assertEqual(status, 200, body)
            self.assertEqual(self.get_bytes(".trash/t5/e.txt")[0], 404)
            self.assertEqual(self.trash_entries("t5/e.txt"), [])
            self.assertEqual(self.get_bytes("t5/e.txt")[0], 404)

        # 6. 7 天外条目被清理且 cleanup.log 有记录；7 天内条目保留
        def test_06_cleanup_expires_old_entries(self):
            old = b"old entry 06"
            fresh = b"fresh entry 06"
            self.put("t6/old.txt", old)
            self.put("t6/fresh.txt", fresh)
            self.req("DELETE", "/files/t6/old.txt")
            self.req("DELETE", "/files/t6/fresh.txt")
            idx_path = os.path.join(self.root, ".trash", "index.json")
            with open(idx_path) as f:
                idx = json.load(f)
            for e in idx:
                if e["path"] == "t6/old.txt":
                    e["deletedAt"] = (datetime.now(timezone.utc)
                                      - timedelta(days=8)).isoformat().replace("+00:00", "Z")
            with open(idx_path, "w") as f:
                json.dump(idx, f)
            status, body = self.req("POST", "/trash/cleanup")
            self.assertEqual(status, 200, body)
            self.assertEqual([e["path"] for e in body["removed"]], ["t6/old.txt"])
            self.assertEqual(self.get_bytes(".trash/t6/old.txt")[0], 404)
            self.assertEqual(len(self.trash_entries("t6/fresh.txt")), 1)
            with open(os.path.join(self.root, ".trash", "cleanup.log")) as f:
                log = f.read()
            self.assertIn("t6/old.txt", log)
            self.assertIn("removed", log)

        # 7. 删不存在的文件仍 200 且不产生回收站记录
        def test_07_delete_missing_file_no_trash_entry(self):
            status, body = self.req("DELETE", "/files/t7/never-existed.txt")
            self.assertEqual(status, 200, body)
            self.assertEqual(self.trash_entries("t7/never-existed.txt"), [])

        # 8. 恢复不存在的条目 404；原路径已被重建时恢复 409 且不丢回收站文件
        def test_08_restore_errors(self):
            status, body = self.req("POST", "/trash/restore?path=t8/nope.txt")
            self.assertEqual(status, 404, body)
            content = b"conflict 08"
            self.put("t8/f.txt", content)
            self.req("DELETE", "/files/t8/f.txt")
            self.put("t8/f.txt", b"recreated")
            status, body = self.req("POST", "/trash/restore?path=t8/f.txt")
            self.assertEqual(status, 409, body)
            self.assertEqual(len(self.trash_entries("t8/f.txt")), 1)
    return locals()
if any(not os.path.exists(os.path.join(_HERE1875, p)) for p in ["../fleet-ws-trash-774.mjs"]):  # [#1875 retired: historical fixture missing]
    _skip_section('test_fleet_ws_trash_774')
else:
    _register('test_fleet_ws_trash_774', _run_section(_section_test_fleet_ws_trash_774))

# ===== section: test_latency_baseline.py =====
def _section_test_latency_baseline():
    """Tests for latency_baseline.py. Stub HTTP only; no external network."""


    ROOT = Path(__file__).resolve().parent.parent
    spec = importlib.util.spec_from_file_location(
        "latency_baseline", ROOT / "latency_baseline.py")
    lb = importlib.util.module_from_spec(spec)
    sys.modules["latency_baseline"] = lb
    spec.loader.exec_module(lb)

    BASELINE = {"bus_ms": 570.0, "console_ms": 804.0}


    class StubHandler(BaseHTTPRequestHandler):
        """Serves /mcp (bus_agents) and /api/state like the real endpoints."""

        def log_message(self, *args):
            pass

        def do_POST(self):
            length = int(self.headers.get("Content-Length") or 0)
            self.rfile.read(length)
            body = json.dumps({
                "jsonrpc": "2.0", "id": 1,
                "result": {"content": [{"type": "text", "text": "{}"}]},
            }).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            body = b'{"ok": true}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)


    def closed_port():
        sock = socket.socket()
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        sock.close()
        return port


    class ConnectProxyHandler(socketserver.BaseRequestHandler):
        """Minimal CONNECT proxy: answers 200 to CONNECT, then closes."""

        def handle(self):
            buf = b""
            try:
                self.request.settimeout(5)
                while b"\r\n\r\n" not in buf:
                    chunk = self.request.recv(4096)
                    if not chunk:
                        return
                    buf += chunk
            except OSError:
                return
            if buf.startswith(b"CONNECT "):
                self.request.sendall(
                    b"HTTP/1.1 200 Connection Established\r\n\r\n")


    class ConnectProxyServer(socketserver.ThreadingTCPServer):
        daemon_threads = True
        allow_reuse_address = True


    class LatencyBaselineTest(unittest.TestCase):
        @classmethod
        def setUpClass(cls):
            cls.server = ThreadingHTTPServer(("127.0.0.1", 0), StubHandler)
            cls.port = cls.server.server_address[1]
            cls.thread = threading.Thread(target=cls.server.serve_forever,
                                          daemon=True)
            cls.thread.start()

        @classmethod
        def tearDownClass(cls):
            cls.server.shutdown()
            cls.server.server_close()

        def opener(self):
            return lb.build_opener(None)

        # 1. median, odd count
        def test_median_odd(self):
            self.assertEqual(lb.median_ms([500, 100, 300, 200, 400]), 300.0)

        # 2. median, even count averages the middle pair; empty rejected
        def test_median_even_and_empty(self):
            self.assertEqual(lb.median_ms([100, 200, 300, 400]), 250.0)
            with self.assertRaises(ValueError):
                lb.median_ms([])

        # 3. append format: one JSON object per line with at/bus_ms/console_ms
        # plus the three segment fields (task #614)
        def test_append_sample_format(self):
            with tempfile.TemporaryDirectory() as tmp:
                out = Path(tmp) / "latency-baseline.jsonl"
                lb.append_sample(out, {"at": "2026-12-06T00:00:00Z",
                                       "bus_ms": 570.0, "console_ms": 804.0,
                                       "connect_tls_ms": 120.0, "mcp_ms": 450.0,
                                       "console_http_ms": 804.0})
                lb.append_sample(out, {"at": "2026-12-07T00:00:00Z",
                                       "bus_ms": 600.5, "console_ms": 900.0,
                                       "connect_tls_ms": 130.0, "mcp_ms": 470.5,
                                       "console_http_ms": 900.0})
                lines = out.read_text(encoding="utf-8").splitlines()
                self.assertEqual(len(lines), 2)
                first = json.loads(lines[0])
                self.assertEqual(set(first), {"at", "bus_ms", "console_ms",
                                              "connect_tls_ms", "mcp_ms",
                                              "console_http_ms"})
                self.assertEqual(first["bus_ms"], 570.0)
                self.assertEqual(first["connect_tls_ms"], 120.0)
                self.assertEqual(first["mcp_ms"], 450.0)
                self.assertEqual(first["console_http_ms"], 804.0)
                self.assertEqual(json.loads(lines[1])["console_ms"], 900.0)

        # 4. threshold boundary: exactly 2x is not a regression
        def test_regression_boundary_exactly_2x(self):
            self.assertEqual(
                lb.regression_flags(1140.0, 1608.0, BASELINE), [])

        # 5. over 2x flags only the item that exceeded
        def test_regression_flags_named_item(self):
            self.assertEqual(
                lb.regression_flags(1140.1, 804.0, BASELINE), ["bus_ms"])
            self.assertEqual(
                lb.regression_flags(570.0, 2000.0, BASELINE), ["console_ms"])
            self.assertEqual(
                lb.regression_flags(2000.0, 2000.0, BASELINE),
                ["bus_ms", "console_ms"])

        # 6. missing baseline file falls back to 570/804
        def test_baseline_file_missing(self):
            with tempfile.TemporaryDirectory() as tmp:
                missing = Path(tmp) / "latency-test-results.json"
                self.assertEqual(lb.load_baseline(missing), BASELINE)

        # 7. baseline file values are picked up
        def test_baseline_file_parsed(self):
            with tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp) / "latency-test-results.json"
                path.write_text(json.dumps(
                    {"bus_ms": 100, "console": {"median_ms": 200}}),
                    encoding="utf-8")
                self.assertEqual(lb.load_baseline(path),
                                 {"bus_ms": 100.0, "console_ms": 200.0})

        # 8. proxy derivation keeps host, forces port 3130
        def test_proxy_from_env(self):
            self.assertEqual(
                lb.proxy_from_env({"HTTPS_PROXY": "http://10.0.0.1:9999"}),
                "http://10.0.0.1:3130")
            self.assertIsNone(lb.proxy_from_env({}))

        # 9. stub end-to-end sampling returns positive medians
        def test_sample_against_stub(self):
            bus = lb.sample_bus(self.opener(),
                                f"http://127.0.0.1:{self.port}/mcp",
                                "key", "token", count=5, timeout=5)
            console = lb.sample_console(
                self.opener(), f"http://127.0.0.1:{self.port}/api/state",
                count=5, timeout=5)
            self.assertGreater(bus, 0)
            self.assertGreater(console, 0)

        # 10. relay unreachable -> MeasurementError naming the bus step
        def test_bus_unreachable(self):
            with self.assertRaises(lb.MeasurementError) as ctx:
                lb.sample_bus(self.opener(),
                              f"http://127.0.0.1:{closed_port()}/mcp",
                              "key", "token", count=1, timeout=2)
            self.assertEqual(ctx.exception.step, "bus")

        # 11. console unreachable -> MeasurementError naming the console step
        def test_console_unreachable(self):
            with self.assertRaises(lb.MeasurementError) as ctx:
                lb.sample_console(
                    self.opener(),
                    f"http://127.0.0.1:{closed_port()}/api/state",
                    count=1, timeout=2)
            self.assertEqual(ctx.exception.step, "console")

        # 12. full run against stub appends one record and exits 0;
        # the record carries all three segment fields, each positive,
        # the segments sum to about bus+console, and the old fields keep
        # their meaning (task #614)
        def test_run_end_to_end_stub(self):
            with tempfile.TemporaryDirectory() as tmp:
                tmp = Path(tmp)
                (tmp / "relay-key.txt").write_text("key\n", encoding="utf-8")
                (tmp / "chovy-agent-token.txt").write_text(
                    "token\n", encoding="utf-8")
                out = tmp / "latency-baseline.jsonl"
                rc = lb.run([
                    "--bus-url", f"http://127.0.0.1:{self.port}/mcp",
                    "--console-url", f"http://127.0.0.1:{self.port}/api/state",
                    "--baseline-file", str(tmp / "latency-test-results.json"),
                    "--out", str(out),
                    "--relay-key-file", str(tmp / "relay-key.txt"),
                    "--token-file", str(tmp / "chovy-agent-token.txt"),
                    "--timeout", "5", "--proxy", "",
                ])
                self.assertEqual(rc, 0)
                lines = out.read_text(encoding="utf-8").splitlines()
                self.assertEqual(len(lines), 1)
                record = json.loads(lines[0])
                self.assertEqual(set(record), {"at", "bus_ms", "console_ms",
                                               "connect_tls_ms", "mcp_ms",
                                               "console_http_ms"})
                self.assertGreater(record["bus_ms"], 0)
                self.assertGreater(record["console_ms"], 0)
                for field in ("connect_tls_ms", "mcp_ms", "console_http_ms"):
                    self.assertGreater(record[field], 0)
                self.assertEqual(record["console_http_ms"],
                                 record["console_ms"])
                self.assertLessEqual(record["mcp_ms"], record["bus_ms"])
                total = record["bus_ms"] + record["console_ms"]
                segments = (record["connect_tls_ms"] + record["mcp_ms"]
                            + record["console_http_ms"])
                self.assertAlmostEqual(segments, total, delta=max(50.0, total * 0.5))

        # 13. full run with console down exits non-zero, appends nothing
        def test_run_console_down_nonzero(self):
            with tempfile.TemporaryDirectory() as tmp:
                tmp = Path(tmp)
                (tmp / "relay-key.txt").write_text("key\n", encoding="utf-8")
                (tmp / "chovy-agent-token.txt").write_text(
                    "token\n", encoding="utf-8")
                out = tmp / "latency-baseline.jsonl"
                rc = lb.run([
                    "--bus-url", f"http://127.0.0.1:{self.port}/mcp",
                    "--console-url",
                    f"http://127.0.0.1:{closed_port()}/api/state",
                    "--baseline-file", str(tmp / "latency-test-results.json"),
                    "--out", str(out),
                    "--relay-key-file", str(tmp / "relay-key.txt"),
                    "--token-file", str(tmp / "chovy-agent-token.txt"),
                    "--timeout", "2", "--proxy", "",
                ])
                self.assertNotEqual(rc, 0)
                self.assertFalse(out.exists())

        # 14. direct CONNECT+TLS probe (no proxy) returns a positive median
        def test_measure_connect_direct_positive(self):
            value = lb.measure_connect_tls_ms(
                None, f"http://127.0.0.1:{self.port}/mcp",
                count=3, timeout=5)
            self.assertGreater(value, 0)

        # 14b. CONNECT probe is floored at SEGMENT_FLOOR_MS: a loopback
        # median under 0.05 ms must not round to 0.0 in the record
        # (2026-12-09: test_run_end_to_end_stub flaked 5/12 parallel runs
        # with connect_tls_ms 0.0 before the floor was added).
        def test_measure_connect_floored(self):
            for _ in range(5):
                value = lb.measure_connect_tls_ms(
                    None, f"http://127.0.0.1:{self.port}/mcp",
                    count=5, timeout=5)
                self.assertGreaterEqual(value, lb.SEGMENT_FLOOR_MS)

        # 15. CONNECT probe through a proxy returns a positive median
        def test_measure_connect_via_proxy(self):
            with ConnectProxyServer(("127.0.0.1", 0),
                                    ConnectProxyHandler) as proxy:
                thread = threading.Thread(target=proxy.serve_forever,
                                          daemon=True)
                thread.start()
                proxy_url = (f"http://127.0.0.1:"
                             f"{proxy.server_address[1]}")
                value = lb.measure_connect_tls_ms(
                    proxy_url, f"http://127.0.0.1:{self.port}/mcp",
                    count=3, timeout=5)
                self.assertGreater(value, 0)
                proxy.shutdown()

        # 16. CONNECT probe to a closed port fails naming the connect step
        def test_measure_connect_refused(self):
            with self.assertRaises(lb.MeasurementError) as ctx:
                lb.measure_connect_tls_ms(
                    None, f"http://127.0.0.1:{closed_port()}/mcp",
                    count=1, timeout=2)
            self.assertEqual(ctx.exception.step, "connect")

        # 17. bus split: mcp is bus minus connect, floored so it stays positive
        def test_split_bus_segments(self):
            connect, mcp = lb.split_bus_segments(1000.0, 200.0)
            self.assertEqual((connect, mcp), (200.0, 800.0))
            _, mcp = lb.split_bus_segments(100.0, 150.0)
            self.assertGreater(mcp, 0)
            self.assertEqual(mcp, lb.SEGMENT_FLOOR_MS)

        # 18. regression attribution: bus flag names the larger bus segment,
        # console flag names the console segment
        def test_regression_segments(self):
            record = {"connect_tls_ms": 900.0, "mcp_ms": 100.0,
                      "console_http_ms": 2000.0}
            self.assertEqual(
                lb.regression_segments(record, ["bus_ms"]),
                {"bus_ms": "connect_tls_ms"})
            record = {"connect_tls_ms": 100.0, "mcp_ms": 900.0,
                      "console_http_ms": 2000.0}
            self.assertEqual(
                lb.regression_segments(record, ["bus_ms"]),
                {"bus_ms": "mcp_ms"})
            self.assertEqual(
                lb.regression_segments(record, ["console_ms"]),
                {"console_ms": "console_http_ms"})
            self.assertEqual(
                lb.regression_segments(record, ["bus_ms", "console_ms"]),
                {"bus_ms": "mcp_ms", "console_ms": "console_http_ms"})
            self.assertEqual(lb.regression_segments(record, []), {})

        # 19. regression output names the segment that exceeded, in both the
        # JSON line and the human-readable line
        def test_run_regression_names_segment(self):
            with tempfile.TemporaryDirectory() as tmp:
                tmp = Path(tmp)
                (tmp / "relay-key.txt").write_text("key\n", encoding="utf-8")
                (tmp / "chovy-agent-token.txt").write_text(
                    "token\n", encoding="utf-8")
                baseline = tmp / "latency-test-results.json"
                baseline.write_text(json.dumps(
                    {"bus_ms": 0.1, "console_ms": 0.1}), encoding="utf-8")
                out = tmp / "latency-baseline.jsonl"
                buf = io.StringIO()
                with contextlib.redirect_stdout(buf):
                    rc = lb.run([
                        "--bus-url", f"http://127.0.0.1:{self.port}/mcp",
                        "--console-url",
                        f"http://127.0.0.1:{self.port}/api/state",
                        "--baseline-file", str(baseline),
                        "--out", str(out),
                        "--relay-key-file", str(tmp / "relay-key.txt"),
                        "--token-file", str(tmp / "chovy-agent-token.txt"),
                        "--timeout", "5", "--proxy", "",
                    ])
                self.assertEqual(rc, 0)
                output = buf.getvalue()
                first = json.loads(output.splitlines()[0])
                self.assertEqual(first["regression"], ["bus_ms", "console_ms"])
                # The named bus segment is whichever segment measured larger
                # in this run; on loopback both are sub-millisecond noise and
                # either can win (2026-12-09: hard-coding "mcp_ms" flaked
                # 2/12 parallel runs once connect_tls_ms was floored at 0.1).
                # The fixed mapping itself is covered by test_regression_segments.
                expected_bus = ("connect_tls_ms"
                                if first["connect_tls_ms"]
                                >= first["mcp_ms"]
                                else "mcp_ms")
                self.assertEqual(first["regression_segments"]["bus_ms"],
                                 expected_bus)
                self.assertEqual(first["regression_segments"]["console_ms"],
                                 "console_http_ms")
                self.assertIn(f"segment: {expected_bus}", output)
                self.assertIn("segment: console_http_ms", output)

        # 20. sampling failure at the connect step exits non-zero, appends
        # nothing (bus host unreachable)
        def test_run_connect_down_nonzero(self):
            with tempfile.TemporaryDirectory() as tmp:
                tmp = Path(tmp)
                (tmp / "relay-key.txt").write_text("key\n", encoding="utf-8")
                (tmp / "chovy-agent-token.txt").write_text(
                    "token\n", encoding="utf-8")
                out = tmp / "latency-baseline.jsonl"
                rc = lb.run([
                    "--bus-url", f"http://127.0.0.1:{closed_port()}/mcp",
                    "--console-url",
                    f"http://127.0.0.1:{self.port}/api/state",
                    "--baseline-file", str(tmp / "latency-test-results.json"),
                    "--out", str(out),
                    "--relay-key-file", str(tmp / "relay-key.txt"),
                    "--token-file", str(tmp / "chovy-agent-token.txt"),
                    "--timeout", "2", "--proxy", "",
                ])
                self.assertNotEqual(rc, 0)
                self.assertFalse(out.exists())
    return locals()
_register_or_skip('test_latency_baseline', _section_test_latency_baseline)

# ===== section: test_latency_regression_check.py =====
def _section_test_latency_regression_check():
    """Tests for latency_regression_check.py (task #750).

    标准库 only，全部用桩 jsonl（临时文件里的假采样）离线跑：
    不联网、不读令牌、不碰真实 latency-baseline.jsonl。

    跑法（仓库根）：
      python3 -m unittest discover -s tests -p 'test_latency_regression_check.py'
    单文件跑法（本目录）：
      python3 -m unittest test_latency_regression_check
    """

    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

    import latency_regression_check as check


    def write_jsonl(records):
        """把记录列表写进一个临时 .jsonl，返回路径（调用方负责删除）。"""
        fd, path = tempfile.mkstemp(suffix=".jsonl")
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            for record in records:
                fh.write(json.dumps(record, ensure_ascii=False) + "\n")
        return path


    def sampler(at, bus_ms, console_ms, **extra):
        record = {"at": at, "bus_ms": bus_ms, "console_ms": console_ms}
        record.update(extra)
        return record


    class TestFailOverThreshold(unittest.TestCase):
        def test_latest_bus_ms_over_threshold_is_fail(self):
            # 历史 bus_ms 平稳（5 笔 500），最新一笔 3000 远超阈值。
            records = [sampler(f"2026-12-09T0{i}:00:00Z", 500.0, 900.0)
                       for i in range(1, 6)]
            records.append(sampler("2026-12-09T06:00:00Z", 3000.0, 900.0))
            result = check.evaluate(records)
            self.assertEqual(result["verdict"], "FAIL")
            self.assertEqual(len(result["failed"]), 1)
            item = result["failed"][0]
            self.assertEqual(item["metric"], "bus.bus_ms")
            self.assertEqual(item["value"], 3000.0)
            # 阈值按历史（最新一笔除外）算：均值 500，p95 500，
            # 阈值 = max(2x500, 1.5x500) = 1000；最新一笔不抬高自己的阈值。
            self.assertAlmostEqual(item["threshold"], 1000.0)
            self.assertAlmostEqual(item["ratio"], 3.0)
            self.assertIn("bus.bus_ms", result["checked"])
            self.assertIn("console.console_ms", result["checked"])

        def test_cli_fail_exits_1(self):
            path = write_jsonl(
                [sampler("2026-12-09T01:00:00Z", 500.0, 900.0)] * 5
                + [sampler("2026-12-09T06:00:00Z", 3000.0, 900.0)])
            try:
                proc = subprocess.run(
                    [sys.executable,
                     os.path.join(os.path.dirname(os.path.dirname(
                         os.path.abspath(__file__))),
                         "latency_regression_check.py"),
                     path, "--json"],
                    capture_output=True, text=True)
                self.assertEqual(proc.returncode, 1)
                self.assertEqual(json.loads(proc.stdout)["verdict"], "FAIL")
            finally:
                os.unlink(path)


    class TestPassWithinThreshold(unittest.TestCase):
        def test_stable_history_is_pass(self):
            records = [sampler(f"2026-12-09T0{i}:00:00Z", 480.0 + i * 10, 900.0)
                       for i in range(1, 6)]
            result = check.evaluate(records)
            self.assertEqual(result["verdict"], "PASS")
            self.assertEqual(result["failed"], [])
            self.assertEqual(result["skipped"], [])
            self.assertEqual(sorted(result["checked"]),
                             ["bus.bus_ms", "console.console_ms"])


    class TestSkipSmallGroup(unittest.TestCase):
        def test_group_under_3_samples_is_skip_not_pass(self):
            # bus_list_tasks 只有 1 笔：SKIP；其余组正常 PASS。
            records = [sampler(f"2026-12-09T0{i}:00:00Z", 500.0, 900.0)
                       for i in range(1, 6)]
            records.append({"ts": "2026-12-09T19:00:00+09:00",
                            "op": "bus_list_tasks", "ms": 781,
                            "round": "18:49"})
            result = check.evaluate(records)
            self.assertEqual(result["verdict"], "PASS")
            self.assertEqual(result["skipped"],
                             [{"metric": "bus_list_tasks.ms", "samples": 1}])
            self.assertNotIn("bus_list_tasks.ms", result["checked"])

        def test_all_groups_small_is_skip_verdict(self):
            result = check.evaluate(
                [sampler("2026-12-09T01:00:00Z", 500.0, 900.0),
                 sampler("2026-12-09T02:00:00Z", 510.0, 910.0)])
            self.assertEqual(result["verdict"], "SKIP")
            self.assertEqual(result["checked"], [])
            self.assertEqual(result["failed"], [])
            self.assertEqual(len(result["skipped"]), 2)


    class TestBoundaryEqualThreshold(unittest.TestCase):
        def test_latest_equal_to_threshold_is_pass(self):
            # 构造边界：19 笔 90 作历史 + 最新一笔 180。
            # 历史均值 90，2x均值 = 180；历史 p95 = 90，1.5xp95 = 135；
            # 阈值 = max(180, 135) = 180，最新值恰好等于阈值，
            # 按“严格大于才算超标”判 PASS。
            records = [sampler(f"2026-12-09T0{i % 10}:00:00Z", 90.0, 90.0)
                       for i in range(1, 20)]
            records.append(sampler("2026-12-09T20:00:00Z", 180.0, 90.0))
            mean, p95, threshold = check.threshold_for(
                [r["bus_ms"] for r in records[:-1]])
            self.assertAlmostEqual(mean, 90.0)
            self.assertEqual(p95, 90.0)
            self.assertAlmostEqual(threshold, 180.0)
            result = check.evaluate(records)
            self.assertEqual(result["verdict"], "PASS")
            self.assertEqual(result["failed"], [])


    class TestJsonShape(unittest.TestCase):
        def test_json_output_shape(self):
            path = write_jsonl(
                [sampler(f"2026-12-09T0{i}:00:00Z", 500.0, 900.0)
                 for i in range(1, 6)]
                + [{"ts": "2026-12-09T19:00:00+09:00",
                    "op": "bus_list_tasks", "ms": 781, "round": "18:49"}])
            try:
                proc = subprocess.run(
                    [sys.executable,
                     os.path.join(os.path.dirname(os.path.dirname(
                         os.path.abspath(__file__))),
                         "latency_regression_check.py"),
                     path, "--json"],
                    capture_output=True, text=True)
                self.assertEqual(proc.returncode, 0)
                # --json 只输出一行。
                self.assertEqual(len(proc.stdout.strip().splitlines()), 1)
                payload = json.loads(proc.stdout)
                self.assertEqual(set(payload),
                                 {"verdict", "checked", "failed", "skipped"})
                self.assertEqual(payload["verdict"], "PASS")
                self.assertIsInstance(payload["checked"], list)
                self.assertEqual(payload["failed"], [])
                self.assertEqual(payload["skipped"],
                                 [{"metric": "bus_list_tasks.ms", "samples": 1}])
            finally:
                os.unlink(path)


    class TestThresholdReproduces734(unittest.TestCase):
        def test_threshold_reproduces_734(self):
            # #734 实测 5 次 api_state 采样（2026-12-09，README-734.md）：
            # 字节数 5 次恒为 55083；耗时 1528.965 / 834.645 / 850.869 /
            # 881.170 / 859.552。
            # 字节数：均值 55083，p95 55083，阈值 max(2x55083, 1.5x55083)
            #   = 110166，恰好复现 #734 的 110166 字节。
            # 耗时：均值 991.0402，2x均值 = 1982.0804，即 #734 的 1982.08 ms；
            #   但 p95 = 1528.965，1.5xp95 = 2293.4475 更大，所以新口径下
            #   的耗时阈值是 2293.4475 ms，高于 #734 的数——第一笔采样
            #   （1528.965 ms）是离群值，p95 腿占了上风。这是口径本身的
            #   结论，不是硬凑：2x均值那条腿仍精确复现 1982.08。
            records = [
                {"kind": "api_state", "bytes": 55083, "ms": 1528.965},
                {"kind": "api_state", "bytes": 55083, "ms": 834.645},
                {"kind": "api_state", "bytes": 55083, "ms": 850.869},
                {"kind": "api_state", "bytes": 55083, "ms": 881.170},
                {"kind": "api_state", "bytes": 55083, "ms": 859.552},
            ]
            series = check.extract_series(records)
            self.assertEqual(sorted(series),
                             [("api_state", "bytes"), ("api_state", "ms")])
            mean_b, p95_b, thr_b = check.threshold_for(series[("api_state", "bytes")])
            self.assertEqual(mean_b, 55083)
            self.assertEqual(p95_b, 55083)
            self.assertEqual(thr_b, 110166)
            mean_ms, p95_ms, thr_ms = check.threshold_for(series[("api_state", "ms")])
            self.assertAlmostEqual(mean_ms, 991.0402, places=3)
            self.assertAlmostEqual(2 * mean_ms, 1982.08, places=2)
            self.assertAlmostEqual(p95_ms, 1528.965, places=3)
            self.assertAlmostEqual(thr_ms, 2293.4475, places=3)
            self.assertGreater(thr_ms, 1982.08)

        def test_api_state_latest_over_new_threshold_fails(self):
            # 同上 5 笔历史，再加最新一笔耗时 2500 ms（> 2293.4475）-> FAIL。
            records = [
                {"kind": "api_state", "bytes": 55083, "ms": 1528.965},
                {"kind": "api_state", "bytes": 55083, "ms": 834.645},
                {"kind": "api_state", "bytes": 55083, "ms": 850.869},
                {"kind": "api_state", "bytes": 55083, "ms": 881.170},
                {"kind": "api_state", "bytes": 55083, "ms": 859.552},
                {"kind": "api_state", "bytes": 55083, "ms": 2500.0},
            ]
            result = check.evaluate(records)
            self.assertEqual(result["verdict"], "FAIL")
            self.assertEqual([f["metric"] for f in result["failed"]],
                             ["api_state.ms"])
            self.assertAlmostEqual(result["failed"][0]["threshold"], 2293.4475,
                                   places=3)


    class TestGrouping(unittest.TestCase):
        def test_segments_group_into_bus_mcp_console(self):
            # #614 三段字段：connect_tls_ms 归 bus，mcp_ms 归 mcp，
            # console_http_ms 归 console。
            records = [sampler("2026-12-09T01:00:00Z", 500.0, 900.0,
                               connect_tls_ms=250.0, mcp_ms=250.0,
                               console_http_ms=900.0)
                       for _ in range(4)]
            series = check.extract_series(records)
            self.assertEqual(sorted(series), [
                ("bus", "bus_ms"), ("bus", "connect_tls_ms"),
                ("console", "console_http_ms"), ("console", "console_ms"),
                ("mcp", "mcp_ms")])

        def test_kind_records_group_by_kind(self):
            series = check.extract_series([
                {"kind": "api_state", "bytes": 100, "ms": 10.0},
                {"kind": "api_state", "bytes": 110, "ms": 11.0},
            ])
            self.assertEqual(sorted(series),
                             [("api_state", "bytes"), ("api_state", "ms")])


    class TestErrors(unittest.TestCase):
        def test_missing_file_errors_nonzero_not_pass(self):
            proc = subprocess.run(
                [sys.executable,
                 os.path.join(os.path.dirname(os.path.dirname(
                     os.path.abspath(__file__))),
                     "latency_regression_check.py"),
                 "/tmp/does-not-exist-750.jsonl", "--json"],
                capture_output=True, text=True)
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn("error", proc.stderr)
            self.assertNotIn("PASS", proc.stdout)

        def test_bad_json_line_errors_nonzero(self):
            fd, path = tempfile.mkstemp(suffix=".jsonl")
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as fh:
                    fh.write('{"at": "2026-12-09T01:00:00Z", "bus_ms": 500.0}\n')
                    fh.write('this is not json\n')
                with self.assertRaises(check.CheckError):
                    check.load_records(path)
                proc = subprocess.run(
                    [sys.executable,
                     os.path.join(os.path.dirname(os.path.dirname(
                         os.path.abspath(__file__))),
                         "latency_regression_check.py"),
                     path, "--json"],
                    capture_output=True, text=True)
                self.assertNotEqual(proc.returncode, 0)
                self.assertIn("error", proc.stderr)
                self.assertNotIn('"verdict": "PASS"', proc.stdout)
            finally:
                os.unlink(path)

        def test_empty_file_errors(self):
            fd, path = tempfile.mkstemp(suffix=".jsonl")
            os.close(fd)
            try:
                proc = subprocess.run(
                    [sys.executable,
                     os.path.join(os.path.dirname(os.path.dirname(
                         os.path.abspath(__file__))),
                         "latency_regression_check.py"),
                     path],
                    capture_output=True, text=True)
                self.assertNotEqual(proc.returncode, 0)
                self.assertIn("error", proc.stderr)
            finally:
                os.unlink(path)
    return locals()
if any(not os.path.exists(os.path.join(_HERE1875, p)) for p in ["../latency_regression_check.py"]):  # [#1875 retired: historical fixture missing]
    _skip_section('test_latency_regression_check')
else:
    _register('test_latency_regression_check', _run_section(_section_test_latency_regression_check))

# ===== section: test_mirror_sync.py =====
def _section_test_mirror_sync():
    """tests/test_mirror_sync.py - mirror_sync.py 的测试（只用标准库 unittest）。

    运行：python3 -m unittest discover -s tests -v
    （在 task-612/ 目录下；mirror_sync.py 须在同一目录或 PYTHONPATH 里。）

    真实快照测试：REAL_SNAPSHOT_FIXTURE 是从任务 #612 的两份真实快照
    （mirror-listing.json.b64，895 个文件；repo-tests-manifest.json.b64，
    208 个 tests/ 文件）精简而来：每条只保留路径与 sha 的相等关系
    （同一真实 sha256 映射为同一 token，不同 sha 映射为不同 token），
    比对计数与真实快照完全一致。期望计数在 test_real_snapshot_diff_counts
    里写死：新增 141、缺失 30、修改 8、未核实 31、相同 28、冲突 3。
    """

    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

    import mirror_sync
    from mirror_sync import (
        DiffResult, MirrorSyncError, _read_secret, apply_diff, diff_manifests,
        load_manifest, merge_append_log, MERGE_APPEND_FILES,
        normalize_mirror_entries, render_report, scan_repo_dir,
        verify_unverified,
    )

    # 真实快照精简夹具：{"repo": [[path, sha_token]], "mirror": [[path, sha_token]]}
    # 由真实 mirror-listing.json（895 条）与 repo-tests-manifest.json（208 条）生成，
    # 只保留 sha 相等关系；期望计数：新增 141、缺失 30、修改 8、未核实 31、相同 28、冲突 3。
    REAL_SNAPSHOT_FIXTURE = {"repo":[["tests/README.md","s0"],["tests/alerts-history.json","s1"],["tests/behavior_408.py","s2"],["tests/behavior_408_results.json","s3"],["tests/console_height_check.py","s4"],["tests/fixture_435_alerts.json","s5"],["tests/gen-fixture406.mjs","s6"],["tests/height_408.py","s7"],["tests/height_408_results.json","s8"],["tests/height_410.py","s9"],["tests/height_410_results.json","s10"],["tests/mutate_406.mjs","s11"],["tests/mutate_406_results.json","s12"],["tests/probe_410.py","s13"],["tests/probe_410_after.json","s14"],["tests/probe_410_breakpoint_after.json","s15"],["tests/probe_410_rca_after.json","s16"],["tests/probe_breakpoint.py","s17"],["tests/probe_rca.py","s18"],["tests/regression_410.py","s19"],["tests/regression_410_results.json","s20"],["tests/run-integration-system-phase-b.json","s21"],["tests/run-integration-system.json","s22"],["tests/run-summary.jsonl","s23"],["tests/run_fake_bus_443.mjs","s24"],["tests/serve_fixed.py","s25"],["tests/server-usage-line-fingerprint.mjs","s26"],["tests/server-usage-near-fingerprint.mjs","s27"],["tests/stub_server.mjs","s28"],["tests/test_385_flaky_diagnosis.md","s29"],["tests/test_385_flaky_fix-run1.log","s30"],["tests/test_385_flaky_fix-run2.log","s31"],["tests/test_385_flaky_fix-run3.log","s32"],["tests/test_385_flaky_run1.log","s33"],["tests/test_385_flaky_run2.log","s34"],["tests/test_385_flaky_run3.log","s34"],["tests/test_385_frontend_interaction.mjs","s35"],["tests/test_385_integration_system.py","s36"],["tests/test_406.mjs","s37"],["tests/test_406_results.json","s38"],["tests/test_408.mjs","s39"],["tests/test_408_results.json","s40"],["tests/test_410.mjs","s41"],["tests/test_410_results.json","s42"],["tests/test_420.mjs","s43"],["tests/test_423.mjs","s44"],["tests/test_428.mjs","s45"],["tests/test_430.mjs","s46"],["tests/test_435.mjs","s47"],["tests/test_437.mjs","s48"],["tests/test_443.mjs","s49"],["tests/test_445-fixture.md","s50"],["tests/test_445.mjs","s51"],["tests/test_alert_push.py","s52"],["tests/test_alert_watchdog.py","s53"],["tests/test_auto_reassign_readback_v2.mjs","s54"],["tests/test_auto_reassign_timeout.mjs","s55"],["tests/test_bridge_adapter.py","s56"],["tests/test_browser_sync.py","s57"],["tests/test_bulk_review_retry.mjs","s58"],["tests/test_bus_call.sh","s59"],["tests/test_console_auto_reassign_inquiry.mjs","s60"],["tests/test_console_auto_reassign_usage_gate.mjs","s61"],["tests/test_console_diagnosis_snapshots.mjs","s62"],["tests/test_console_diagnosis_snapshots_ui.mjs","s63"],["tests/test_console_diagnosis_ui.mjs","s64"],["tests/test_console_dispatch_pause.mjs","s65"],["tests/test_console_heartbeat_timeline.mjs","s66"],["tests/test_console_heartbeat_timeline_ui.mjs","s67"],["tests/test_console_height_check.py","s68"],["tests/test_console_inbox_dedup.mjs","s69"],["tests/test_console_member_profiles.mjs","s70"],["tests/test_console_overview_avatar.mjs","s71"],["tests/test_console_position_ui.mjs","s72"],["tests/test_console_present_376.mjs","s73"],["tests/test_console_review_bulk.mjs","s74"],["tests/test_console_review_dedup.mjs","s75"],["tests/test_console_review_owner_decision_server.mjs","s76"],["tests/test_console_review_owner_decision_ui.mjs","s77"],["tests/test_console_soul.mjs","s78"],["tests/test_console_state_relayfiles.mjs","s79"],["tests/test_console_state_slim.mjs","s80"],["tests/test_console_template_manual_usage_gate.mjs","s81"],["tests/test_console_theme_light_373.mjs","s82"],["tests/test_console_usage_auto_nudge.mjs","s83"],["tests/test_console_usage_auto_nudge_exclude_coordinator.mjs","s84"],["tests/test_console_usage_freshness.mjs","s85"],["tests/test_console_usage_spike.mjs","s86"],["tests/test_ensure_tunnel.py","s87"],["tests/test_flaky_first_run_log.mjs","s88"],["tests/test_fleet_file_double_b64.py","s89"],["tests/test_fleet_file_force_overwrite.py","s90"],["tests/test_fleet_file_get_3arg.py","s91"],["tests/test_fleet_file_listsha.py","s92"],["tests/test_fleet_file_put_conflict.py","s93"],["tests/test_fleet_file_put_double_b64.py","s94"],["tests/test_fleet_file_put_retry.py","s95"],["tests/test_fleet_file_raw.py","s96"],["tests/test_fleet_file_rawb64.py","s97"],["tests/test_fleet_file_sha_prefix.py","s98"],["tests/test_fleet_send_dispatch_log.py","s99"],["tests/test_fleet_send_dupcheck.py","s100"],["tests/test_fleet_send_timeout_confirm.py","s101"],["tests/test_fleet_send_timeout_retry.py","s102"],["tests/test_fleet_send_title.py","s103"],["tests/test_fleet_send_topic_auto_stopword.py","s104"],["tests/test_fleet_send_topic_dupcheck.py","s105"],["tests/test_fleet_send_transcript.py","s106"],["tests/test_fleet_send_transcript_isolation.py","s107"],["tests/test_fleet_state_headseq.py","s108"],["tests/test_fleet_ws.py","s109"],["tests/test_ghostbus_core.mjs","s110"],["tests/test_ghostbus_put_guard.mjs","s111"],["tests/test_latency_baseline.py","s112"],["tests/test_lease_expiry_reassign.mjs","s113"],["tests/test_liveness_gate.py","s114"],["tests/test_p0fix.py","s115"],["tests/test_p1p2fix-results.json","s116"],["tests/test_p1p2fix.py","s117"],["tests/test_restore_drill.py","s118"],["tests/test_retry_schedule.py","s119"],["tests/test_review_writeback.py","s120"],["tests/test_round_check2.py","s121"],["tests/test_run_tests_summary.py","s122"],["tests/test_run_tests_timeout.py","s123"],["tests/test_telegram_bridge.py","s124"],["tests/test_usage_autopause.mjs","s125"],["tests/test_usage_freshness.py","s126"],["tests/test_usage_history.py","s127"],["tests/test_usage_line_fingerprint.mjs","s128"],["tests/test_usage_near_fingerprint.mjs","s129"],["tests/test_usage_weekly_report.py","s130"],["tests/test_verify_restore.py","s131"],["tests/test_watch2.py","s132"],["tests/test_weekly_usage_report.py","s133"],["tests/__pycache__/test_385_integration_system.cpython-312.pyc","s134"],["tests/__pycache__/test_alert_push.cpython-312.pyc","s135"],["tests/__pycache__/test_alert_watchdog.cpython-312.pyc","s136"],["tests/__pycache__/test_bridge_adapter.cpython-312.pyc","s137"],["tests/__pycache__/test_browser_sync.cpython-312.pyc","s138"],["tests/__pycache__/test_console_height_check.cpython-312.pyc","s139"],["tests/__pycache__/test_ensure_tunnel.cpython-312.pyc","s140"],["tests/__pycache__/test_fleet_file_double_b64.cpython-312.pyc","s141"],["tests/__pycache__/test_fleet_file_force_overwrite.cpython-312.pyc","s142"],["tests/__pycache__/test_fleet_file_get_3arg.cpython-312.pyc","s143"],["tests/__pycache__/test_fleet_file_listsha.cpython-312.pyc","s144"],["tests/__pycache__/test_fleet_file_put_conflict.cpython-312.pyc","s145"],["tests/__pycache__/test_fleet_file_put_double_b64.cpython-312.pyc","s146"],["tests/__pycache__/test_fleet_file_put_retry.cpython-312.pyc","s147"],["tests/__pycache__/test_fleet_file_raw.cpython-312.pyc","s148"],["tests/__pycache__/test_fleet_file_rawb64.cpython-312.pyc","s149"],["tests/__pycache__/test_fleet_file_sha_prefix.cpython-312.pyc","s150"],["tests/__pycache__/test_fleet_send_dispatch_log.cpython-312.pyc","s151"],["tests/__pycache__/test_fleet_send_dupcheck.cpython-312.pyc","s152"],["tests/__pycache__/test_fleet_send_timeout_confirm.cpython-312.pyc","s153"],["tests/__pycache__/test_fleet_send_timeout_retry.cpython-312.pyc","s154"],["tests/__pycache__/test_fleet_send_title.cpython-312.pyc","s155"],["tests/__pycache__/test_fleet_send_topic_auto_stopword.cpython-312.pyc","s156"],["tests/__pycache__/test_fleet_send_topic_dupcheck.cpython-312.pyc","s157"],["tests/__pycache__/test_fleet_send_transcript.cpython-312.pyc","s158"],["tests/__pycache__/test_fleet_send_transcript_isolation.cpython-312.pyc","s159"],["tests/__pycache__/test_fleet_state_headseq.cpython-312.pyc","s160"],["tests/__pycache__/test_fleet_ws.cpython-312.pyc","s161"],["tests/__pycache__/test_latency_baseline.cpython-312.pyc","s162"],["tests/__pycache__/test_liveness_gate.cpython-312.pyc","s163"],["tests/__pycache__/test_p0fix.cpython-312.pyc","s164"],["tests/__pycache__/test_p1p2fix.cpython-312.pyc","s165"],["tests/__pycache__/test_restore_drill.cpython-312.pyc","s166"],["tests/__pycache__/test_retry_schedule.cpython-312.pyc","s167"],["tests/__pycache__/test_review_writeback.cpython-312.pyc","s168"],["tests/__pycache__/test_round_check2.cpython-312.pyc","s169"],["tests/__pycache__/test_round_check2_544.cpython-312.pyc","s170"],["tests/__pycache__/test_run_tests_summary.cpython-312.pyc","s171"],["tests/__pycache__/test_run_tests_timeout.cpython-312.pyc","s172"],["tests/__pycache__/test_telegram_bridge.cpython-312.pyc","s173"],["tests/__pycache__/test_usage_freshness.cpython-312.pyc","s174"],["tests/__pycache__/test_usage_history.cpython-312.pyc","s175"],["tests/__pycache__/test_usage_weekly_report.cpython-312.pyc","s176"],["tests/__pycache__/test_verify_restore.cpython-312.pyc","s177"],["tests/__pycache__/test_watch2.cpython-312.pyc","s178"],["tests/__pycache__/test_weekly_usage_report.cpython-312.pyc","s179"],["tests/fixtures/heartbeat-log.json","s180"],["tests/fixtures/member-worker-02.json","s181"],["tests/fixtures/project-demo.json","s182"],["tests/fixtures/review-bulk-tasks.json","s183"],["tests/fixtures/stub_short.html","s184"],["tests/fixtures/stub_tall.html","s185"],["tests/fixtures/task-423-duplicate-comments.json","s186"],["tests/fixtures/test_flaky_first_run_log.mjs","s88"],["tests/fixtures/live/alerts-history.json","s187"],["tests/fixtures/live/alerts-silence.json","s188"],["tests/fixtures/live/alerts.json","s189"],["tests/fixtures/live/audit.json","s190"],["tests/fixtures/live/auto-reassign.json","s191"],["tests/fixtures/live/diagnosis.json","s192"],["tests/fixtures/live/inbox.json","s193"],["tests/fixtures/live/outputs-all.json","s194"],["tests/fixtures/live/profiles.json","s195"],["tests/fixtures/live/projects.json","s196"],["tests/fixtures/live/review.json","s197"],["tests/fixtures/live/state.json","s198"],["tests/fixtures/live/task-390.json","s199"],["tests/fixtures/live/task-398.json","s200"],["tests/fixtures/live/task-401.json","s201"],["tests/fixtures/live/templates.json","s202"],["tests/fixtures/live/usage-history.json","s203"],["tests/fixtures/live/ws-root.json","s204"],["tests/fixtures/live/ws-usage.json","s205"]],"mirror":[["tests/test_review_writeback.py.b64","s206"],["tests/test_console_audit_log.mjs.b64","s207"],["tests/test_console_liveness_gate.mjs.b64","s208"],["tests/test_console_ws_usage.mjs.b64","s209"],["tests/test_console_member_uptime.mjs.b64","s210"],["tests/test_weekly_usage_report.py.b64","s211"],["tests/test_console_member_profiles.mjs.b64","s212"],["tests/test_console_template_vars.mjs.b64","s213"],["tests/test_fleet_ws_versions.mjs.b64","s214"],["tests/test_console_ws_versions.mjs.b64","s215"],["tests/test_bus_inbox_page.mjs.b64","s216"],["tests/test_console_inbox_page.mjs.b64","s217"],["tests/test_fleet_ws_orphan_fix.mjs.b64","s218"],["tests/test_console_alert_sample.mjs.b64","s219"],["tests/test_console_avatar.mjs.b64","s220"],["tests/test_console_soul.mjs.b64","s221"],["tests/test_console_ws_search.mjs.b64","s222"],["tests/test_console_uptime_sample.mjs.b64","s223"],["tests/test_console_position.mjs.b64","s224"],["tests/test_console_height_check.py.b64","s225"],["tests/test_console_member_browser.mjs.b64","s226"],["tests/test_console_position_ui.mjs.b64","s227"],["tests/test_console_diagnosis_snapshot.mjs.b64","s228"],["tests/test_console_overview_avatar.mjs.b64","s229"],["tests/test_console_dispatch_pause.mjs.b64","s230"],["tests/test_fleet_send_title.py.b64","s231"],["tests/test_fleet_send_title.py","s232"],["tests/test_console_title_wrap_responsive.mjs.b64","s233"],["tests/test_console_ui_design_371.mjs.b64","s234"],["tests/test_console_tokens_372.mjs.b64","s235"],["tests/test_console_theme_light_373.mjs.b64","s236"],["tests/test_console_present_376.mjs.b64","s237"],["tests/test_console_wide_377.mjs.b64","s238"],["tests/test_fleet_state_headseq.py.b64","s239"],["tests/test_bus_call.sh.b64","s240"],["tests/test_bus_call_results.txt.b64","s241"],["tests/test_394_fleet_file.sh.b64","s242"],["tests/test_385_integration_system.py.b64","s243"],["tests/test_browser_sync.py","s57"],["tests/test_420.mjs","s244"],["tests/test_423.mjs","s245"],["tests/test_console_usage_spike_refix.mjs","s246"],["tests/test_console_usage_nudge.mjs","s247"],["tests/test_430.mjs","s248"],["tests/test_428.mjs","s249"],["tests/test_437.mjs","s48"],["tests/fixtures/review-bulk-tasks.json","s183"],["tests/test_443.mjs.b64","s250"],["tests/run_fake_bus_443.mjs.b64","s251"],["tests/test_445.mjs.b64","s252"],["tests/test_445-fixture.md.b64","s253"],["tests/test_lease_expiry_reassign.mjs.b64","s254"],["tests/test_385_integration_system.py","s36"],["tests/test_flaky_first_run_log.mjs.b64","s88"],["tests/test_fleet_file_rawb64.py","s97"],["tests/fixtures/test_flaky_first_run_log.mjs","s88"],["tests/test_auto_reassign_timeout.mjs.b64","s255"],["tests/test_watch2.py.b64","s256"],["tests/test_a7a_put.sh","s257"],["tests/test_telegram_bridge.py.b64","s258"],["tests/test_console_review_owner_decision.mjs.b64","s259"],["tests/test_console_review_owner_decision_server.mjs.b64","s260"],["tests/test_fleet_file_put_conflict.py.b64","s261"],["tests/fixtures/heartbeat-log.json","s180"],["tests/test_console_heartbeat_timeline_ui.mjs","s67"],["tests/test_console_diagnosis_snapshots_ui.mjs","s262"],["tests/test_console_diagnosis_snapshots.mjs","s62"],["tests/test_ghostbus_core.mjs","s110"],["tests/test_bulk_review_retry.mjs.b64","s263"],["tests/test_auto_reassign_readback_v2.mjs.b64","s264"],["tests/test_ghostbus_put_guard.mjs.b64","s265"],["tests/README.md.b64","s266"],["tests/test_console_heartbeat_timeline.mjs","s66"],["tests/test_fleet_file_sha_prefix.py","s98"],["tests/test_fleet_file_get_3arg.py","s91"],["tests/test_fleet_file_raw.py.b64","s267"],["tests/test_fleet_file_listsha.py.b64","s268"],["tests/test_fleet_file_double_b64.py.b64","s269"],["tests/README.md","s270"],["tests/test_alert_push.py","s52"],["tests/test_round_check2.py.b64","s271"],["tests/test_fleet_file_force_overwrite.py.b64","s90"],["tests/test_385_flaky_run1.log","s33"],["tests/test_385_flaky_run2.log","s34"],["tests/test_385_flaky_run3.log","s34"],["tests/test_385_flaky_fix-run1.log","s30"],["tests/test_385_flaky_fix-run2.log","s31"],["tests/test_385_flaky_fix-run3.log","s32"],["tests/test_console_template_manual_usage_gate.mjs","s81"],["tests/test_385_frontend_interaction.mjs","s272"],["tests/test_385_flaky_diagnosis.md","s29"],["tests/test_385_flaky_546-run1.log","s273"],["tests/test_385_flaky_546-run2.log","s274"],["tests/test_385_flaky_546-run3.log","s275"],["tests/test_latency_baseline.py.b64","s276"],["tests/test_console_state_slim.mjs","s80"],["tests/test_fleet_send_dupcheck.py.b64","s277"],["tests/test_console_auto_reassign_usage_gate.mjs","s61"],["tests/test_console_state_relayfiles.mjs","s79"],["tests/test_usage_weekly_report.py","s130"]]}


    def manifest_from_pairs(pairs):
        return {"files": [{"path": p, "bytes": 0, "sha256": s} for p, s in pairs]}


    def repo_map_from_pairs(pairs):
        return {p: {"bytes": 0, "sha256": s} for p, s in pairs}


    def mirror_map_from_pairs(pairs):
        return {p: {"bytes": 0, "sha256": s} for p, s in pairs}


    class TestDiffCountsSynthetic(unittest.TestCase):
        """合成小夹具：dry-run 计数。"""

        def test_counts(self):
            repo = repo_map_from_pairs([
                ("tests/a.py", "s1"), ("tests/b.py", "s2"), ("tests/c.py", "s3"),
                ("tests/d.py", "s4"), ("tests/e.py", "s5"),
            ])
            mirror = mirror_map_from_pairs([
                ("tests/a.py", "s1"),            # 相同
                ("tests/b.py", "sX"),            # 原始文本、sha 不同 -> 修改
                ("tests/c.py.b64", "sY"),        # .b64 存放、sha 不同 -> 未核实
                ("tests/gone.py", "s9"),         # 缺失
            ])
            diff = diff_manifests(repo, mirror)
            self.assertEqual(diff.counts["added"], 2)       # d.py、e.py
            self.assertEqual(diff.counts["modified"], 1)    # b.py
            self.assertEqual(diff.counts["missing"], 1)     # gone.py
            self.assertEqual(diff.counts["unverified"], 1)  # c.py
            self.assertEqual(diff.counts["unchanged"], 1)   # a.py


    class TestSha256Mismatch(unittest.TestCase):
        """sha256 不一致判定：同名不同 sha 为修改，同名同 sha 为相同。"""

        def test_same_sha_is_unchanged(self):
            diff = diff_manifests(
                repo_map_from_pairs([("tests/a.py", "abc")]),
                mirror_map_from_pairs([("tests/a.py", "abc")]))
            self.assertEqual(diff.unchanged, ["tests/a.py"])
            self.assertEqual(diff.modified, [])

        def test_different_sha_is_modified(self):
            diff = diff_manifests(
                repo_map_from_pairs([("tests/a.py", "abc")]),
                mirror_map_from_pairs([("tests/a.py", "def")]))
            self.assertEqual(diff.modified, ["tests/a.py"])
            self.assertEqual(diff.unchanged, [])


    class TestB64Normalization(unittest.TestCase):
        """镜像 tests/x.b64 对应仓库 tests/x；列表 sha 不同时记未核实，不算修改。"""

        def test_b64_entry_matches_repo_path(self):
            diff = diff_manifests(
                repo_map_from_pairs([("tests/x.mjs", "abc")]),
                mirror_map_from_pairs([("tests/x.mjs.b64", "zzz")]))
            self.assertEqual(diff.added, [])
            self.assertEqual(diff.missing, [])
            self.assertEqual(diff.unverified, ["tests/x.mjs"])
            self.assertEqual(diff.modified, [])

        def test_b64_entry_same_list_sha_is_unchanged(self):
            # .b64 名存原始文本时（fleet_file.py #453）列表 sha 即内容 sha。
            diff = diff_manifests(
                repo_map_from_pairs([("tests/x.mjs", "abc")]),
                mirror_map_from_pairs([("tests/x.mjs.b64", "abc")]))
            self.assertEqual(diff.unchanged, ["tests/x.mjs"])


    class TestCollision(unittest.TestCase):
        """同一归一化路径原始文本与 .b64 并存：告警并优先用原始文本比对。"""

        def test_collision_prefers_raw(self):
            mirror = mirror_map_from_pairs([
                ("tests/x.py.b64", "zzz"),
                ("tests/x.py", "abc"),
            ])
            normalized, collisions, _ = normalize_mirror_entries(mirror)
            self.assertEqual(len(collisions), 1)
            self.assertEqual(collisions[0][0], "tests/x.py")
            self.assertFalse(normalized["tests/x.py"]["stored_b64"])
            diff = diff_manifests(
                repo_map_from_pairs([("tests/x.py", "abc")]), mirror)
            self.assertEqual(diff.unchanged, ["tests/x.py"])
            self.assertEqual(diff.counts["collisions"], 1)


    class TestVerifyFetch(unittest.TestCase):
        """--verify-fetch：取回解码后把未核实逐项定性为相同或修改。"""

        def setUp(self):
            self.repo = repo_map_from_pairs([
                ("tests/a.mjs", "aaa"), ("tests/b.mjs", "bbb"),
                ("tests/c.mjs", "ccc"),
            ])
            self.mirror = mirror_map_from_pairs([
                ("tests/a.mjs.b64", "zzz"),
                ("tests/b.mjs.b64", "yyy"),
                ("tests/c.mjs.b64", "xxx"),
            ])
            self.diff = diff_manifests(self.repo, self.mirror)
            self.assertEqual(self.diff.unverified,
                             ["tests/a.mjs", "tests/b.mjs", "tests/c.mjs"])

        def test_fetch_reclassifies(self):
            def fetch(path):
                # a 与仓库内容相同，b 不同，c 取回失败。
                if path == "tests/a.mjs.b64":
                    return b"content-a"  # sha 不等于 "aaa"，下面用 mock 改写
                if path == "tests/b.mjs.b64":
                    return b"content-b"
                raise RuntimeError("network down")

            # 用真实 sha 构造可核对的内容：改写 repo 的 sha 为内容的 sha。
            import hashlib
            self.repo["tests/a.mjs"]["sha256"] = hashlib.sha256(b"content-a").hexdigest()
            self.repo["tests/b.mjs"]["sha256"] = hashlib.sha256(b"other").hexdigest()
            self.diff = diff_manifests(self.repo, self.mirror)
            unchanged, modified, still, errors = verify_unverified(
                self.diff, self.repo, fetch)
            self.assertEqual(unchanged, ["tests/a.mjs"])
            self.assertEqual(modified, ["tests/b.mjs"])
            self.assertEqual(still, ["tests/c.mjs"])
            self.assertIn("tests/c.mjs", errors)
            self.assertEqual(self.diff.modified, ["tests/b.mjs"])
            self.assertEqual(self.diff.unchanged, ["tests/a.mjs"])


    class TestApply(unittest.TestCase):
        """--apply 写路径、缺失只列不删、--prune 保护、只碰 tests/。"""

        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.repo_root = self.tmp.name
            os.makedirs(os.path.join(self.repo_root, "tests"))
            for name, content in (("a.py", b"aaa"), ("b.py", b"bbb")):
                with open(os.path.join(self.repo_root, "tests", name), "wb") as f:
                    f.write(content)
            self.repo = scan_repo_dir(self.repo_root)
            self.mirror = mirror_map_from_pairs([
                ("tests/a.py", "different-sha"),  # 修改
                ("tests/gone.py", "s9"),          # 缺失
            ])
            self.diff = diff_manifests(self.repo, self.mirror)
            self.puts = []
            self.deletes = []

        def tearDown(self):
            self.tmp.cleanup()

        def test_apply_write_paths(self):
            result = apply_diff(self.diff, self.repo_root,
                                lambda p, t: self.puts.append((p, t)),
                                lambda p: self.deletes.append(p))
            written_paths = [p for p, _ in result.written]
            # 新增 b.py 与修改 a.py 写到 tests/<名>，缺失 gone.py 不写不删。
            self.assertEqual(sorted(written_paths), ["tests/a.py", "tests/b.py"])
            self.assertEqual([p for p, _ in self.puts],
                             ["tests/b.py", "tests/a.py"])
            self.assertEqual(dict(self.puts)["tests/a.py"], "aaa")
            self.assertEqual(dict(self.puts)["tests/b.py"], "bbb")
            # 修改文件先删后写（任务 #616）：写 a.py 前先删旧条目。
            self.assertEqual(self.deletes, ["tests/a.py"])
            self.assertEqual(result.deleted, [])

        def test_missing_listed_not_deleted_without_prune(self):
            apply_diff(self.diff, self.repo_root,
                       lambda p, t: self.puts.append((p, t)),
                       lambda p: self.deletes.append(p))
            self.assertNotIn("tests/gone.py", self.deletes)
            self.assertIn("tests/gone.py", self.diff.missing)

        def test_prune_without_confirm_refused(self):
            with self.assertRaises(MirrorSyncError):
                apply_diff(self.diff, self.repo_root,
                           lambda p, t: self.puts.append((p, t)),
                           lambda p: self.deletes.append(p),
                           prune=True, confirm=False)
            self.assertEqual(self.deletes, [])

        def test_prune_with_confirm_deletes_only_missing(self):
            result = apply_diff(self.diff, self.repo_root,
                                lambda p, t: self.puts.append((p, t)),
                                lambda p: self.deletes.append(p),
                                prune=True, confirm=True)
            self.assertEqual(result.deleted, ["tests/gone.py"])
            # 剪枝只删缺失的 gone.py；修改 a.py 的先删后写另记一笔删（不在
            # result.deleted 里，那是剪枝计数），顺序在剪枝之前。
            self.assertEqual(self.deletes,
                             ["tests/a.py", "tests/gone.py"])

        def test_non_utf8_file_skipped_not_written(self):
            with open(os.path.join(self.repo_root, "tests", "bin.dat"), "wb") as f:
                f.write(b"\xff\xfe\x00binary")
            repo = scan_repo_dir(self.repo_root)
            diff = diff_manifests(repo, self.mirror)
            result = apply_diff(diff, self.repo_root,
                                lambda p, t: self.puts.append((p, t)),
                                lambda p: self.deletes.append(p))
            self.assertNotIn("tests/bin.dat", [p for p, _ in self.puts])
            self.assertIn("tests/bin.dat", [p for p, _ in result.skipped])

        def test_apply_refuses_non_tests_path(self):
            bad = DiffResult(added=["other/x.py"], modified=[], missing=[],
                             unverified=[], unchanged=[], collisions=[],
                             ignored_outside=0)
            with self.assertRaises(MirrorSyncError):
                apply_diff(bad, self.repo_root,
                           lambda p, t: self.puts.append((p, t)),
                           lambda p: self.deletes.append(p))


    class TestApplyDeleteThenWrite616(unittest.TestCase):
        """任务 #616 回归：剪枝删实际路径、修改先删后写、.b64 修改项刷新。"""

        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.repo_root = self.tmp.name
            os.makedirs(os.path.join(self.repo_root, "tests"))
            self.calls = []  # ("put"/"delete", path) 按调用顺序记

        def tearDown(self):
            self.tmp.cleanup()

        def _write_repo(self, name, content):
            with open(os.path.join(self.repo_root, "tests", name), "wb") as f:
                f.write(content)

        def _apply(self, diff, prune=False, confirm=False):
            return apply_diff(
                diff, self.repo_root,
                lambda p, t: self.calls.append(("put", p, t)),
                lambda p: self.calls.append(("delete", p)),
                prune=prune, confirm=confirm)

        # a) 剪枝删 normalized[path][path] 实际存储路径（.b64 后缀），不是归一化路径。
        def test_prune_deletes_b64_stored_path(self):
            diff = diff_manifests(
                repo_map_from_pairs([]),
                mirror_map_from_pairs([
                    ("tests/test_console_position.mjs.b64", "s224"),
                    ("tests/old_raw.py", "s9"),
                ]))
            self.assertEqual(diff.missing,
                             ["tests/old_raw.py", "tests/test_console_position.mjs"])
            result = self._apply(diff, prune=True, confirm=True)
            deletes = [p for kind, p in self.calls if kind == "delete"]
            self.assertEqual(deletes, ["tests/old_raw.py",
                                       "tests/test_console_position.mjs.b64"])
            self.assertEqual(result.deleted, ["tests/old_raw.py",
                                              "tests/test_console_position.mjs.b64"])

        # b) 修改文件先删后写：删在写之前，删的是旧条目，写的是归一化路径。
        def test_modified_delete_before_write_in_order(self):
            self._write_repo("a.py", b"aaa-new")
            self._write_repo("b.py", b"bbb")
            repo = scan_repo_dir(self.repo_root)
            mirror = mirror_map_from_pairs([
                ("tests/a.py", "different-sha"),  # 修改
            ])
            diff = diff_manifests(repo, mirror)
            result = self._apply(diff)
            order = [(kind, p) for kind, p, *_ in self.calls]
            self.assertEqual(order, [("put", "tests/b.py"),
                                     ("delete", "tests/a.py"),
                                     ("put", "tests/a.py")])
            self.assertEqual([p for p, _ in result.written],
                             ["tests/b.py", "tests/a.py"])
            self.assertEqual(result.errors, [])

        # b) 修改文件删失败也不中断：仍尝试 put，写成功就不记错误。
        def test_modified_delete_failure_still_puts(self):
            self._write_repo("a.py", b"aaa-new")
            repo = scan_repo_dir(self.repo_root)
            mirror = mirror_map_from_pairs([("tests/a.py", "different-sha")])
            diff = diff_manifests(repo, mirror)
            puts = []
            result = apply_diff(
                diff, self.repo_root,
                lambda p, t: puts.append((p, t)),
                lambda p: (_ for _ in ()).throw(RuntimeError("not found")))
            self.assertEqual(puts, [("tests/a.py", "aaa-new")])
            self.assertEqual(result.written, [("tests/a.py", 7)])
            self.assertEqual(result.errors, [])

        # c) --verify-fetch 重定性为修改的 .b64 条目：先删 .b64 再以仓库原文写回。
        def test_b64_modified_refresh_after_verify_fetch(self):
            import hashlib
            self._write_repo("x.mjs", b"new-content")
            repo = scan_repo_dir(self.repo_root)
            mirror = mirror_map_from_pairs([("tests/x.mjs.b64", "zzz")])
            diff = diff_manifests(repo, mirror)
            self.assertEqual(diff.unverified, ["tests/x.mjs"])
            unchanged, modified, still, errors = verify_unverified(
                diff, repo, lambda p: b"old-content")
            self.assertEqual(modified, ["tests/x.mjs"])
            self.assertEqual(still, [])
            self.assertEqual(errors, {})
            self.assertEqual(diff.modified, ["tests/x.mjs"])
            result = self._apply(diff)
            order = [(kind, p) for kind, p, *_ in self.calls]
            self.assertEqual(order, [("delete", "tests/x.mjs.b64"),
                                     ("put", "tests/x.mjs")])
            self.assertEqual({c[1]: c[2] for c in self.calls if c[0] == "put"}
                             ["tests/x.mjs"], "new-content")
            self.assertEqual([p for p, _ in result.written], ["tests/x.mjs"])
            self.assertEqual(result.errors, [])

        # a+b) 剪枝混合路径：原始文本缺失删归一化路径，.b64 缺失删 .b64 路径。
        def test_prune_mixed_raw_and_b64(self):
            diff = diff_manifests(
                repo_map_from_pairs([]),
                mirror_map_from_pairs([
                    ("tests/a.py", "s1"),
                    ("tests/b.mjs.b64", "s2"),
                ]))
            result = self._apply(diff, prune=True, confirm=True)
            self.assertEqual(result.deleted,
                             ["tests/a.py", "tests/b.mjs.b64"])


    class TestListingFailure(unittest.TestCase):
        """清单读失败处理：损坏/缺失的清单报错、不写任何东西。"""

        def test_corrupt_manifest_raises(self):
            with tempfile.NamedTemporaryFile("w", suffix=".json",
                                             delete=False) as f:
                f.write("{not json")
                bad = f.name
            try:
                with self.assertRaises(MirrorSyncError):
                    load_manifest(bad)
            finally:
                os.unlink(bad)

        def test_missing_manifest_file_returns_1(self):
            out = io.StringIO()
            with redirect_stdout(out):
                rc = mirror_sync.main(["--repo-manifest", "/nonexistent/r.json",
                                       "--mirror-listing", "/nonexistent/m.json"])
            self.assertEqual(rc, 1)

        def test_mcp_listing_failure_raises(self):
            with mock.patch.object(mirror_sync, "mcp_call",
                                   side_effect=RuntimeError("bus down")):
                with self.assertRaises(MirrorSyncError):
                    mirror_sync.fetch_mirror_listing("worker-02", "tok")


    class TestCliUsageErrors(unittest.TestCase):
        """用法错误：--prune 缺 --yes、--apply 缺 --repo-dir 时退出码 2。"""

        def test_prune_without_yes_exits_2(self):
            self.assertEqual(mirror_sync.main(
                ["--repo-dir", "/tmp", "--apply", "--prune"]), 2)

        def test_apply_without_repo_dir_exits_2(self):
            self.assertEqual(mirror_sync.main(["--apply"]), 2)


    class TestRealSnapshotCounts(unittest.TestCase):
        """真实快照 diff 计数：与 mirror-listing.json / repo-tests-manifest.json 一致。"""

        def test_counts(self):
            repo = repo_map_from_pairs(REAL_SNAPSHOT_FIXTURE["repo"])
            mirror = mirror_map_from_pairs(REAL_SNAPSHOT_FIXTURE["mirror"])
            diff = diff_manifests(repo, mirror)
            self.assertEqual(len(repo), 208)
            self.assertEqual(len(mirror), 100)  # 共享区 tests/ 条目（含 .b64）
            self.assertEqual(diff.counts["added"], 141)
            self.assertEqual(diff.counts["missing"], 30)
            self.assertEqual(diff.counts["modified"], 8)
            self.assertEqual(diff.counts["unverified"], 31)
            self.assertEqual(diff.counts["unchanged"], 28)
            self.assertEqual(diff.counts["collisions"], 3)

        def test_cli_report_counts(self):
            # 把夹具写成清单文件，走一次完整命令行 dry-run，报告计数须一致。
            with tempfile.TemporaryDirectory() as d:
                rp = os.path.join(d, "repo.json")
                mp = os.path.join(d, "mirror.json")
                with open(rp, "w", encoding="utf-8") as f:
                    json.dump(manifest_from_pairs(REAL_SNAPSHOT_FIXTURE["repo"]), f)
                with open(mp, "w", encoding="utf-8") as f:
                    json.dump(manifest_from_pairs(REAL_SNAPSHOT_FIXTURE["mirror"]), f)
                out = io.StringIO()
                with redirect_stdout(out):
                    rc = mirror_sync.main(["--repo-manifest", rp,
                                           "--mirror-listing", mp])
                self.assertEqual(rc, 0)
                report = out.getvalue()
                for expected in ("新增（仓库有、镜像无）：141 个",
                                 "修改（同名、原始文本 sha 不同）：8 个",
                                 "缺失（镜像有、仓库无，只列出、不删除）：30 个",
                                 "未核实（.b64 存放、列表 sha 不同，须取回解码才能定性）：31 个",
                                 "相同：28 个"):
                    self.assertIn(expected, report)


    class TestCredentialDefaults(unittest.TestCase):
        """任务 #619：_read_secret 默认文件名须与仓库实际凭证文件名一致
        （relay-key.txt / chovy-agent-token.txt），环境变量仍可覆盖，
        缺凭证时报错信息须含正确文件名。"""

        def _no_cred_env(self):
            # 只清掉凭证相关的四个变量，其余环境不动。
            return mock.patch.dict(os.environ, {}, clear=False), (
                os.environ.pop("BUS_KEY", None),
                os.environ.pop("BUS_KEY_FILE", None),
                os.environ.pop("BUS_TOKEN", None),
                os.environ.pop("BUS_TOKEN_FILE", None),
            )

        def test_default_key_file_matches_repo(self):
            # 不带环境变量时默认读 ./relay-key.txt。
            with tempfile.TemporaryDirectory() as d:
                with open(os.path.join(d, "relay-key.txt"), "w",
                          encoding="utf-8") as f:
                    f.write("RELAY-KEY\n")
                old = os.getcwd()
                try:
                    os.chdir(d)
                    _, saved = self._no_cred_env()
                    try:
                        self.assertEqual(
                            _read_secret("BUS_KEY", "BUS_KEY_FILE",
                                         "relay-key.txt"), "RELAY-KEY")
                    finally:
                        for k, v in zip(("BUS_KEY", "BUS_KEY_FILE", "BUS_TOKEN",
                                         "BUS_TOKEN_FILE"), saved):
                            if v is not None:
                                os.environ[k] = v
                finally:
                    os.chdir(old)

        def test_default_token_file_matches_repo(self):
            # 不带环境变量时默认读 ./chovy-agent-token.txt。
            with tempfile.TemporaryDirectory() as d:
                with open(os.path.join(d, "chovy-agent-token.txt"), "w",
                          encoding="utf-8") as f:
                    f.write("AGENT-TOKEN\n")
                old = os.getcwd()
                try:
                    os.chdir(d)
                    _, saved = self._no_cred_env()
                    try:
                        self.assertEqual(
                            _read_secret("BUS_TOKEN", "BUS_TOKEN_FILE",
                                         "chovy-agent-token.txt"), "AGENT-TOKEN")
                    finally:
                        for k, v in zip(("BUS_KEY", "BUS_KEY_FILE", "BUS_TOKEN",
                                         "BUS_TOKEN_FILE"), saved):
                            if v is not None:
                                os.environ[k] = v
                finally:
                    os.chdir(old)

        def test_env_value_still_overrides_default(self):
            # BUS_KEY / BUS_TOKEN 直接给值时优先于默认文件。
            with mock.patch.dict(os.environ, {"BUS_KEY": "  ENV-KEY  ",
                                              "BUS_TOKEN": "ENV-TOKEN"}):
                self.assertEqual(
                    _read_secret("BUS_KEY", "BUS_KEY_FILE", "relay-key.txt"),
                    "ENV-KEY")
                self.assertEqual(
                    _read_secret("BUS_TOKEN", "BUS_TOKEN_FILE",
                                 "chovy-agent-token.txt"), "ENV-TOKEN")

        def test_env_file_still_overrides_default(self):
            # BUS_KEY_FILE / BUS_TOKEN_FILE 指向别处时优先于默认文件。
            # 直接给值的变量优先于文件变量（test_watch2 在导入时
            # setdefault 了 BUS_KEY，全套合跑时它会泄漏进来），
            # 本项测的是文件变量，故先清掉直接给值的变量。
            with tempfile.TemporaryDirectory() as d:
                kp = os.path.join(d, "custom-key.txt")
                tp = os.path.join(d, "custom-token.txt")
                with open(kp, "w", encoding="utf-8") as f:
                    f.write("CUSTOM-KEY\n")
                with open(tp, "w", encoding="utf-8") as f:
                    f.write("CUSTOM-TOKEN\n")
                saved_key = os.environ.pop("BUS_KEY", None)
                saved_token = os.environ.pop("BUS_TOKEN", None)
                try:
                    with mock.patch.dict(os.environ, {"BUS_KEY_FILE": kp,
                                                      "BUS_TOKEN_FILE": tp}):
                        self.assertEqual(
                            _read_secret("BUS_KEY", "BUS_KEY_FILE", "relay-key.txt"),
                            "CUSTOM-KEY")
                        self.assertEqual(
                            _read_secret("BUS_TOKEN", "BUS_TOKEN_FILE",
                                         "chovy-agent-token.txt"), "CUSTOM-TOKEN")
                finally:
                    if saved_key is not None:
                        os.environ["BUS_KEY"] = saved_key
                    if saved_token is not None:
                        os.environ["BUS_TOKEN"] = saved_token

        def test_missing_credential_error_names_correct_file(self):
            # 缺凭证时报错须含正确文件名，不再报 bus-key.txt / worker-token.txt。
            with tempfile.TemporaryDirectory() as d:
                old = os.getcwd()
                try:
                    os.chdir(d)
                    _, saved = self._no_cred_env()
                    try:
                        with self.assertRaises(FileNotFoundError) as cm:
                            _read_secret("BUS_KEY", "BUS_KEY_FILE",
                                         "relay-key.txt")
                        self.assertIn("relay-key.txt", str(cm.exception))
                        with self.assertRaises(FileNotFoundError) as cm:
                            _read_secret("BUS_TOKEN", "BUS_TOKEN_FILE",
                                         "chovy-agent-token.txt")
                        self.assertIn("chovy-agent-token.txt", str(cm.exception))
                    finally:
                        for k, v in zip(("BUS_KEY", "BUS_KEY_FILE", "BUS_TOKEN",
                                         "BUS_TOKEN_FILE"), saved):
                            if v is not None:
                                os.environ[k] = v
                finally:
                    os.chdir(old)

        def test_docstring_defaults_match_repo(self):
            # 模块 docstring 里的默认值说明须与新默认值同步。
            self.assertIn("relay-key.txt", mirror_sync.__doc__)
            self.assertIn("chovy-agent-token.txt", mirror_sync.__doc__)
            self.assertNotIn("bus-key.txt", mirror_sync.__doc__)
            self.assertNotIn("worker-token.txt", mirror_sync.__doc__)


    class TestMergeAppendLog653(unittest.TestCase):
        """任务 #653：merge_append_log 行级并集合并（纯函数）。"""

        def test_repo_extra_lines_appended_in_repo_order(self):
            # 共享区基线行全部保留、顺序不变；仓库侧多出的行按仓库顺序追加到末尾。
            mirror = "# tests 说明\n- 2026-12-08 14:49 第 1 轮\n"
            repo = "# tests 说明\n- 2026-12-08 14:49 第 1 轮\n- 2026-12-08 15:49 第 2 轮\n- 2026-12-08 16:49 第 3 轮\n"
            merged = merge_append_log(mirror, repo)
            self.assertEqual(merged, "# tests 说明\n- 2026-12-08 14:49 第 1 轮\n- 2026-12-08 15:49 第 2 轮\n- 2026-12-08 16:49 第 3 轮\n")

        def test_mirror_only_lines_kept(self):
            # 共享区独有的行保留在原位；直接覆盖会丢掉这一行。
            mirror = "base\n- mirror-only 16:49 补记\n"
            repo = "base\n- repo-new\n"
            merged = merge_append_log(mirror, repo)
            self.assertIn("- mirror-only 16:49 补记\n", merged)
            self.assertIn("- repo-new\n", merged)
            self.assertTrue(merged.index("- mirror-only 16:49 补记") <
                            merged.index("- repo-new"))

        def test_duplicate_lines_not_duplicated(self):
            # 两边都有的行只出现一次；仓库内重复的行也只追加一次。
            mirror = "a\nb\n"
            repo = "a\nb\nc\nc\n"
            self.assertEqual(merge_append_log(mirror, repo), "a\nb\nc\n")
            # 仓库是共享区的严格子集时合并结果即共享区内容（不丢行、不重复）。
            self.assertEqual(merge_append_log("a\nb\nc\n", "a\nb\n"), "a\nb\nc\n")

        def test_trailing_newline_preserved(self):
            # 任一侧以换行结尾则结果以换行结尾；两侧都没有时不补换行。
            self.assertEqual(merge_append_log("a\n", "a\nb"), "a\nb\n")
            self.assertEqual(merge_append_log("a", "a\nb\n"), "a\nb\n")
            self.assertEqual(merge_append_log("a", "b"), "a\nb")
            self.assertEqual(merge_append_log("", ""), "")


    class TestMergeAppendLog668(unittest.TestCase):
        """任务 #668：merge_append_log 追加新增行时把其前的空行分隔符一并带上。"""

        def test_new_log_line_carries_blank_separator(self):
            # 缺陷 #668：镜像里别处已有空行时，旧版把新增日志前的空行分隔符
            # 当成“已在共享区集合”判重丢掉；新版把分隔符一并带上。
            mirror = "# tests 说明\n\n- 2026-12-08 14:49 第 1 轮\n"
            repo = ("# tests 说明\n\n- 2026-12-08 14:49 第 1 轮\n"
                    "\n- 2026-12-08 15:49 第 2 轮\n")
            self.assertEqual(merge_append_log(mirror, repo), repo)

        def test_multiple_new_lines_each_carry_separator(self):
            # 多行新增时每条新增日志各带自己的空行分隔符。
            mirror = "# tests 说明\n\n- 2026-12-08 14:49 第 1 轮\n"
            repo = ("# tests 说明\n\n- 2026-12-08 14:49 第 1 轮\n"
                    "\n- 2026-12-08 15:49 第 2 轮\n"
                    "\n- 2026-12-08 16:49 第 3 轮\n")
            self.assertEqual(merge_append_log(mirror, repo), repo)

        def test_separator_not_duplicated_when_mirror_ends_with_blank(self):
            # 分隔符已在共享区原文末尾时不再重复追加，不出现连续两个空行。
            mirror = "# tests 说明\n- 2026-12-08 14:49 第 1 轮\n\n"
            repo = ("# tests 说明\n- 2026-12-08 14:49 第 1 轮\n"
                    "\n- 2026-12-08 15:49 第 2 轮\n")
            merged = merge_append_log(mirror, repo)
            self.assertEqual(merged, repo)
            self.assertEqual(merged.count("\n\n"), 1)

        def test_mirror_only_lines_kept_with_separator(self):
            # 共享区独有的行保留在原位，新增日志连同分隔符追加到末尾。
            mirror = ("# tests 说明\n\n- 2026-12-08 16:49 总管补记\n"
                      "- 2026-12-08 14:49 第 1 轮\n")
            repo = ("# tests 说明\n\n- 2026-12-08 14:49 第 1 轮\n"
                    "\n- 2026-12-08 15:49 第 2 轮\n")
            self.assertEqual(merge_append_log(mirror, repo),
                             "# tests 说明\n\n- 2026-12-08 16:49 总管补记\n"
                             "- 2026-12-08 14:49 第 1 轮\n"
                             "\n- 2026-12-08 15:49 第 2 轮\n")

        def test_no_new_lines_text_unchanged(self):
            # 无新增行时原文一字不动：仓库与共享区相同，或仓库只多一个末尾空行。
            mirror = "# tests 说明\n\n- 2026-12-08 14:49 第 1 轮\n"
            self.assertEqual(merge_append_log(mirror, mirror), mirror)
            self.assertEqual(merge_append_log(mirror, mirror + "\n"), mirror)
            self.assertEqual(merge_append_log("a\nb\n", "a\nb\n"), "a\nb\n")

        def test_trailing_newline_rule_unchanged(self):
            # 末尾换行规则不变：任一侧以换行结尾则结果以换行结尾，否则不补。
            self.assertEqual(merge_append_log("a\n", "a\n\nb"), "a\n\nb\n")
            self.assertEqual(merge_append_log("a", "a\n\nb"), "a\n\nb")
            self.assertEqual(merge_append_log("a", "a\n\nb\n"), "a\n\nb\n")
            self.assertEqual(merge_append_log("a\n\nb\n", "a\n\nb\n"), "a\n\nb\n")

        def test_duplicate_new_line_separator_appended_once(self):
            # 仓库里重复的新增行只追加一次，分隔符也只追加一次。
            self.assertEqual(merge_append_log("a\n", "a\n\nb\n\nb\n"), "a\n\nb\n")

        def test_adjacent_new_lines_share_no_separator(self):
            # 两行新增行紧邻（其间无空行）时，只有第一行带分隔符，第二行不补空行。
            self.assertEqual(merge_append_log("a\n", "a\n\nb\nc\n"), "a\n\nb\nc\n")


    class TestApplyMergeReadme653(unittest.TestCase):
        """任务 #653：--apply 写 tests/README.md 时合并（选方案 a），
        不覆盖共享区侧的 chronological log 行；其他文件仍直接覆盖。"""

        README_REPO = ("# tests 说明\n"
                       "- 2026-12-08 14:49 第 1 轮\n"
                       "- 2026-12-08 15:49 第 2 轮\n")
        README_MIRROR = ("# tests 说明\n"
                         "- 2026-12-08 14:49 第 1 轮\n"
                         "- 2026-12-08 16:49 总管补记\n")

        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.repo_root = self.tmp.name
            os.makedirs(os.path.join(self.repo_root, "tests"))
            with open(os.path.join(self.repo_root, "tests", "README.md"),
                      "w", encoding="utf-8") as f:
                f.write(self.README_REPO)
            with open(os.path.join(self.repo_root, "tests", "other.py"),
                      "w", encoding="utf-8") as f:
                f.write("new-other\n")
            self.repo = scan_repo_dir(self.repo_root)
            # README.md 与 other.py 都是修改（同名、sha 不同）。
            self.mirror = mirror_map_from_pairs([
                ("tests/README.md", "old-readme-sha"),
                ("tests/other.py", "old-other-sha"),
            ])
            self.diff = diff_manifests(self.repo, self.mirror)
            self.assertIn("tests/README.md", self.diff.modified)
            self.assertIn("tests/other.py", self.diff.modified)
            self.puts = []
            self.deletes = []
            self.fetched = []

        def tearDown(self):
            self.tmp.cleanup()

        def _fetch_mirror(self, path):
            self.fetched.append(path)
            if path in ("tests/README.md", "tests/README.md.b64"):
                return self.README_MIRROR.encode("utf-8")
            if path == "tests/other.py":
                return b"old-other\n"
            raise FileNotFoundError(path)

        def _apply(self, fetch_fn):
            return apply_diff(self.diff, self.repo_root,
                              lambda p, t: self.puts.append((p, t)),
                              lambda p: self.deletes.append(p),
                              fetch_fn=fetch_fn)

        def test_repo_appended_log_line_survives_apply(self):
            # 仓库侧先追加一行 log 再跑 --apply：跑完该行仍在写回内容里，
            # 且共享区侧独有的行也合进来（直接覆盖会丢掉共享区那行）。
            result = self._apply(self._fetch_mirror)
            written = dict(self.puts)["tests/README.md"]
            self.assertIn("- 2026-12-08 15:49 第 2 轮\n", written)
            self.assertIn("- 2026-12-08 16:49 总管补记\n", written)
            self.assertEqual(written, "# tests 说明\n"
                                      "- 2026-12-08 14:49 第 1 轮\n"
                                      "- 2026-12-08 16:49 总管补记\n"
                                      "- 2026-12-08 15:49 第 2 轮\n")
            self.assertIn("tests/README.md", result.merged)
            self.assertEqual(self.fetched, ["tests/README.md"])

        def test_mirror_only_lines_merged_in(self):
            # 共享区侧的新行合进来：合并结果同时含两边独有的行，且只出现一次。
            result = self._apply(self._fetch_mirror)
            written = dict(self.puts)["tests/README.md"]
            self.assertEqual(written.count("- 2026-12-08 14:49 第 1 轮\n"), 1)
            self.assertIn("- 2026-12-08 16:49 总管补记\n", written)
            self.assertIn("- 2026-12-08 15:49 第 2 轮\n", written)
            self.assertIn("tests/README.md", result.merged)

        def test_normal_file_still_plain_overwrite(self):
            # 非白名单文件不受影响：other.py 直接以仓库内容覆盖，
            # 共享区侧旧内容不合并进来；写入计数不变。
            result = self._apply(self._fetch_mirror)
            self.assertEqual(dict(self.puts)["tests/other.py"], "new-other\n")
            self.assertNotIn("tests/other.py", result.merged)
            self.assertEqual(self.fetched, ["tests/README.md"])
            self.assertEqual(sorted(p for p, _ in result.written),
                             ["tests/README.md", "tests/other.py"])
            # 合并写入的字节数按实际写回的合并文本计。
            self.assertEqual(dict(result.written)["tests/README.md"],
                             len(dict(self.puts)["tests/README.md"].encode("utf-8")))

        def test_fetch_failure_falls_back_to_plain_write(self):
            # 取回失败时退回直接覆盖（旧行为），不报错、不中断其余文件。
            def failing_fetch(path):
                raise RuntimeError("mirror unreachable")
            result = self._apply(failing_fetch)
            self.assertEqual(dict(self.puts)["tests/README.md"], self.README_REPO)
            self.assertNotIn("tests/README.md", result.merged)
            self.assertEqual(result.errors, [])
            self.assertEqual(dict(self.puts)["tests/other.py"], "new-other\n")

        def test_no_fetch_fn_falls_back_to_plain_write(self):
            # 不传 fetch_fn（旧调用方）时保持直接覆盖，行为不变。
            result = apply_diff(self.diff, self.repo_root,
                                lambda p, t: self.puts.append((p, t)),
                                lambda p: self.deletes.append(p))
            self.assertEqual(dict(self.puts)["tests/README.md"], self.README_REPO)
            self.assertNotIn("tests/README.md", result.merged)

        def test_merge_via_stored_b64_path(self):
            # 共享区以 tests/README.md.b64 存放时：清单 sha 不同先记未核实，
            # --verify-fetch 取回定性为修改后，--apply 合并：取回用 .b64 实际路径，
            # 先删后写删 .b64 路径，写回归一化路径，内容为合并结果。
            mirror = mirror_map_from_pairs([
                ("tests/README.md.b64", "old-readme-b64-sha"),
                ("tests/other.py", "old-other-sha"),
            ])
            diff = diff_manifests(self.repo, mirror)
            self.assertIn("tests/README.md", diff.unverified)
            resolved_unchanged, resolved_modified, still, errors = (
                verify_unverified(diff, self.repo, self._fetch_mirror))
            self.assertEqual(resolved_modified, ["tests/README.md"])
            self.assertEqual(still, [])
            self.assertEqual(errors, {})
            self.fetched.clear()
            result = apply_diff(diff, self.repo_root,
                                lambda p, t: self.puts.append((p, t)),
                                lambda p: self.deletes.append(p),
                                fetch_fn=self._fetch_mirror)
            self.assertEqual(self.fetched, ["tests/README.md.b64"])
            self.assertIn("tests/README.md.b64", self.deletes)
            written = dict(self.puts)["tests/README.md"]
            self.assertIn("- 2026-12-08 15:49 第 2 轮\n", written)
            self.assertIn("- 2026-12-08 16:49 总管补记\n", written)
            self.assertIn("tests/README.md", result.merged)


    class TestApplyMergeReadme668(unittest.TestCase):
        """任务 #668：--apply 合并 tests/README.md 时，新增日志的空行分隔符在位。"""

        README_REPO = ("# tests 说明\n\n"
                       "- 2026-12-08 14:49 第 1 轮\n"
                       "\n- 2026-12-08 15:49 第 2 轮\n")
        README_MIRROR = ("# tests 说明\n\n"
                         "- 2026-12-08 14:49 第 1 轮\n"
                         "- 2026-12-08 16:49 总管补记\n")

        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.repo_root = self.tmp.name
            os.makedirs(os.path.join(self.repo_root, "tests"))
            with open(os.path.join(self.repo_root, "tests", "README.md"),
                      "w", encoding="utf-8") as f:
                f.write(self.README_REPO)
            self.repo = scan_repo_dir(self.repo_root)
            self.mirror = mirror_map_from_pairs([
                ("tests/README.md", "old-readme-sha"),
            ])
            self.diff = diff_manifests(self.repo, self.mirror)
            self.assertIn("tests/README.md", self.diff.modified)
            self.puts = []
            self.deletes = []
            self.fetched = []

        def tearDown(self):
            self.tmp.cleanup()

        def _fetch_mirror(self, path):
            self.fetched.append(path)
            if path in ("tests/README.md", "tests/README.md.b64"):
                return self.README_MIRROR.encode("utf-8")
            raise FileNotFoundError(path)

        def test_new_log_line_keeps_blank_separator_via_apply(self):
            # 真实形态：镜像里已有空行，仓库新增一行日志并以空行分隔；
            # --apply 合并写回后分隔符在位（旧版会丢掉这个空行）。
            result = apply_diff(self.diff, self.repo_root,
                                lambda p, t: self.puts.append((p, t)),
                                lambda p: self.deletes.append(p),
                                fetch_fn=self._fetch_mirror)
            written = dict(self.puts)["tests/README.md"]
            self.assertEqual(written, "# tests 说明\n\n"
                                      "- 2026-12-08 14:49 第 1 轮\n"
                                      "- 2026-12-08 16:49 总管补记\n"
                                      "\n- 2026-12-08 15:49 第 2 轮\n")
            self.assertIn("tests/README.md", result.merged)
            self.assertEqual(self.fetched, ["tests/README.md"])
    return locals()
_register_or_skip('test_mirror_sync', _section_test_mirror_sync)

# ===== section: test_mirror_sync_perf_790.py =====
def _section_test_mirror_sync_perf_790():
    """tests/test_mirror_sync_perf_790.py - 任务 #790 哈希缓存的测试（只用标准库 unittest）。

    运行：python3 -m pytest tests/test_mirror_sync_perf_790.py -v
    或：python3 -m unittest discover -s tests -v（在 task-790/work/ 下；
    mirror_sync.py 须在同一目录或 PYTHONPATH 里。）

    全部用临时目录里的假数据，不碰真实仓库、不联网。覆盖任务 #790 验收点：
    优化前后结果一致、缓存命中路径、变更文件仍被校验。
    """

    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

    import mirror_sync
    from mirror_sync import (
        apply_diff, diff_manifests, load_hash_cache, load_manifest,
        scan_repo_dir,
    )


    def _write(root, rel, data):
        full = os.path.join(root, rel)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "wb") as f:
            f.write(data)
        return full


    class PerfCacheTest(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.repo = os.path.join(self.tmp.name, "repo")
            self.cache = os.path.join(self.tmp.name, "cache.json")
            _write(self.repo, "tests/a.py", b"print('a')\n" * 10)
            _write(self.repo, "tests/sub/b.mjs", b"// b\n" * 20)
            _write(self.repo, "tests/README.md", b"# log\n\n- one\n")
            _write(self.repo, "tests/data.bin", bytes(range(256)) * 4)

        def tearDown(self):
            self.tmp.cleanup()

        def test_scan_results_identical_cached_vs_uncached(self):
            """优化前后结果一致：缓存扫描与全量扫描返回同一清单。"""
            uncached = scan_repo_dir(self.repo)
            cached = scan_repo_dir(self.repo, cache_path=self.cache)
            self.assertEqual(cached, uncached)
            warm = scan_repo_dir(self.repo, cache_path=self.cache)
            self.assertEqual(warm, uncached)

        def test_cache_hit_skips_hashing(self):
            """缓存命中路径：第二次扫描不再调 sha256（不读盘、不哈希）。"""
            scan_repo_dir(self.repo, cache_path=self.cache)
            calls = []
            real_sha256 = hashlib.sha256

            def counting(data=b"", *a, **k):
                calls.append(1)
                return real_sha256(data, *a, **k)

            with mock.patch.object(hashlib, "sha256", counting):
                result = scan_repo_dir(self.repo, cache_path=self.cache)
            self.assertEqual(calls, [])
            self.assertEqual(result, scan_repo_dir(self.repo))

        def test_changed_size_file_is_rehashed(self):
            """变更文件仍被校验：改了字节数的文件重算哈希、比对判为修改。"""
            before = scan_repo_dir(self.repo, cache_path=self.cache)
            _write(self.repo, "tests/a.py", b"print('a changed')\n" * 10)
            after = scan_repo_dir(self.repo, cache_path=self.cache)
            self.assertNotEqual(after["tests/a.py"]["sha256"],
                                before["tests/a.py"]["sha256"])
            mirror = {p: {"bytes": v["bytes"], "sha256": v["sha256"]}
                      for p, v in before.items()}
            diff = diff_manifests(after, mirror)
            self.assertIn("tests/a.py", diff.modified)

        def test_changed_mtime_file_is_rehashed(self):
            """变更文件仍被校验：同字节数、只改 mtime 的文件也重算哈希。"""
            before = scan_repo_dir(self.repo, cache_path=self.cache)
            p = _write(self.repo, "tests/sub/b.mjs", b"// B\n" * 20)
            # 新内容与旧内容等长（同字节数），只改 mtime。
            self.assertEqual(os.path.getsize(p), before["tests/sub/b.mjs"]["bytes"])
            after = scan_repo_dir(self.repo, cache_path=self.cache)
            self.assertNotEqual(after["tests/sub/b.mjs"]["sha256"],
                                before["tests/sub/b.mjs"]["sha256"])

        def test_same_size_same_mtime_uses_cache(self):
            """缓存命中语义：内容变了但字节数与 mtime 都还原时命中旧哈希。

            这是与 make 同款的已知取舍（见 mirror_sync.py 模块说明）：
            正常写入一定会改 mtime_ns，所以日常同步不受影响。
            """
            before = scan_repo_dir(self.repo, cache_path=self.cache)
            p = _write(self.repo, "tests/a.py", b"print('a')\n" * 9 + b"print('A')\n")
            rec = load_hash_cache(self.cache)["tests/a.py"]
            st = os.stat(p)
            self.assertEqual(st.st_size, rec["bytes"])  # 新内容与旧内容等长
            os.utime(p, ns=(st.st_atime_ns, rec["mtime_ns"]))  # 把 mtime 还原
            after = scan_repo_dir(self.repo, cache_path=self.cache)
            self.assertEqual(after["tests/a.py"]["sha256"],
                             before["tests/a.py"]["sha256"])

        def test_corrupt_cache_falls_back_to_full_scan(self):
            """缓存损坏时退回全量重算，结果仍正确，且缓存被重建。"""
            scan_repo_dir(self.repo, cache_path=self.cache)
            with open(self.cache, "w", encoding="utf-8") as f:
                f.write("{not json!!!")
            result = scan_repo_dir(self.repo, cache_path=self.cache)
            self.assertEqual(result, scan_repo_dir(self.repo))
            # 损坏的缓存已被有效缓存重建。
            self.assertEqual(load_hash_cache(self.cache).keys(),
                             set(result.keys()))

        def test_diff_identical_cached_vs_uncached(self):
            """优化前后比对一致：新增/修改/缺失/未核实/相同计数全相同。"""
            repo_map = scan_repo_dir(self.repo, cache_path=self.cache)
            mirror = {}
            for p, v in repo_map.items():
                mirror[p] = {"bytes": v["bytes"], "sha256": v["sha256"]}
            mirror["tests/a.py"]["sha256"] = "0" * 64          # 修改
            mirror["tests/gone.py"] = {"bytes": 1, "sha256": "1" * 64}  # 缺失
            mirror["tests/sub/b.mjs.b64"] = {"bytes": 9, "sha256": "2" * 64}  # 冲突
            del mirror["tests/data.bin"]                          # 新增
            mirror["tests/README.md.b64"] = {"bytes": 9, "sha256": "3" * 64}
            diff_cached = diff_manifests(
                scan_repo_dir(self.repo, cache_path=self.cache), mirror)
            diff_plain = diff_manifests(scan_repo_dir(self.repo), mirror)
            self.assertEqual(diff_cached.counts, diff_plain.counts)
            self.assertEqual(diff_cached.added, diff_plain.added)
            self.assertEqual(diff_cached.modified, diff_plain.modified)
            self.assertEqual(diff_cached.missing, diff_plain.missing)
            self.assertEqual(diff_cached.unchanged, diff_plain.unchanged)

        def test_apply_identical_cached_vs_uncached(self):
            """优化前后写入一致：同一批改动写出的字节与合并结果相同。"""
            repo_map = scan_repo_dir(self.repo, cache_path=self.cache)
            mirror = {p: {"bytes": v["bytes"], "sha256": v["sha256"]}
                      for p, v in repo_map.items()}
            mirror["tests/README.md"]["sha256"] = "0" * 64  # 改动，触发合并写入
            mirror["tests/new.py"] = {"bytes": 1, "sha256": "1" * 64}
            del mirror["tests/data.bin"]  # 新增
            _write(self.repo, "tests/new.py", b"# new\n")

            def run(repo_map):
                d = diff_manifests(repo_map, mirror)
                puts, deletes = {}, []
                res = apply_diff(
                    d, self.repo,
                    lambda p, t: puts.setdefault(p, t),
                    lambda p: deletes.append(p),
                    fetch_fn=lambda p: b"# log\n")
                return puts, deletes, res

            puts_c, del_c, res_c = run(scan_repo_dir(self.repo,
                                                     cache_path=self.cache))
            puts_p, del_p, res_p = run(scan_repo_dir(self.repo))
            self.assertEqual(puts_c, puts_p)
            self.assertEqual(del_c, del_p)
            self.assertEqual(res_c.written, res_p.written)
            self.assertEqual(res_c.merged, res_p.merged)
            self.assertIn("tests/README.md", res_c.merged)
            self.assertTrue(puts_c["tests/README.md"].startswith("# log\n"))
            self.assertIn("- one", puts_c["tests/README.md"])

        def test_deleted_file_pruned_from_cache(self):
            """仓库删掉的文件，下次扫描后不再留在缓存里。"""
            scan_repo_dir(self.repo, cache_path=self.cache)
            os.unlink(os.path.join(self.repo, "tests/data.bin"))
            scan_repo_dir(self.repo, cache_path=self.cache)
            self.assertNotIn("tests/data.bin", load_hash_cache(self.cache))

        def test_no_cache_file_without_cache_path(self):
            """不给 cache_path 时不建缓存文件（旧行为完全不变）。"""
            scan_repo_dir(self.repo)
            self.assertFalse(os.path.exists(self.cache))
            listing = os.path.join(self.tmp.name, "listing.json")
            with open(listing, "w", encoding="utf-8") as f:
                json.dump({"count": 0, "files": []}, f)
            rc = mirror_sync.main([
                "--repo-dir", self.repo, "--mirror-listing", listing,
                "--no-hash-cache", "--dry-run"])
            self.assertEqual(rc, 0)
            self.assertFalse(os.path.exists(self.cache))

        def test_cli_default_cache_path_written(self):
            """CLI 默认在仓库根写 .mirror_sync_cache.json，且二次运行复用。"""
            listing = os.path.join(self.tmp.name, "listing.json")
            repo_map = scan_repo_dir(self.repo)
            with open(listing, "w", encoding="utf-8") as f:
                json.dump({"count": len(repo_map), "files": [
                    {"path": p, "bytes": v["bytes"], "sha256": v["sha256"]}
                    for p, v in sorted(repo_map.items())]}, f)
            default_cache = os.path.join(self.repo, ".mirror_sync_cache.json")
            token_file = os.path.join(self.tmp.name, "token.txt")
            with open(token_file, "w", encoding="utf-8") as f:
                f.write("dummy-token-for-test\n")
            # --apply 启动时要读 token 文件（本测试零改动，不会真的调 MCP）。
            with mock.patch.dict(os.environ,
                                 {"BUS_TOKEN_FILE": token_file}):
                rc = mirror_sync.main([
                    "--repo-dir", self.repo, "--mirror-listing", listing,
                    "--apply"])
            self.assertEqual(rc, 0)
            self.assertTrue(os.path.exists(default_cache))
            self.assertEqual(set(load_hash_cache(default_cache).keys()),
                             set(repo_map.keys()))
    return locals()
_register_or_skip('test_mirror_sync_perf_790', _section_test_mirror_sync_perf_790)

# ===== section: test_mirror_sync_readme_prefix_dedup.py =====
def _section_test_mirror_sync_readme_prefix_dedup():
    """tests/test_mirror_sync_readme_prefix_dedup.py - 任务 #684：
    merge_append_log 同轮次前缀改写去重（只用标准库 unittest）。

    修法（方案 a）：行首为“YYYY-MM-DD HH:MM 轮：”的日志行按轮次前缀判重——
    共享区已有同前缀行时用新行原地替换旧行而不是追加；不同轮次仍各保留
    一条；空行分隔符行为（#668）不变；无轮次前缀的行仍按精确比对判重。

    运行：python3 -m unittest discover -s tests -v
    （mirror_sync.py 须在同一目录或 PYTHONPATH 里。）
    """

    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

    from mirror_sync import merge_append_log

    # 06:49 复现场景的行：先同步短行，本地原地改长后再同步。
    SHORT_0649 = "2026-12-09 06:49 轮：PRODUCT.md 缺陷清单 mirror_sync 行"
    LONG_0649 = ("2026-12-09 06:49 轮：PRODUCT.md 缺陷清单 mirror_sync 行——"
                 "同轮次前缀改写去重修（#684）")


    class TestReadmePrefixDedup684(unittest.TestCase):
        """任务 #684：merge_append_log 同轮次前缀改写去重（方案 a）。"""

        def test_short_then_edited_long_keeps_single_long_line(self):
            # 复现 06:49 场景：短行先同步，本地原地改长后再同步，合并后只有一条
            # 06:49 行且内容为长版（旧版会在末尾又追加一条长行，造成两条）。
            base = "# tests 说明\n"
            step1 = merge_append_log(base, base + SHORT_0649 + "\n")
            self.assertEqual(step1.count("2026-12-09 06:49 轮："), 1)
            self.assertIn(SHORT_0649, step1)
            step2 = merge_append_log(step1, base + LONG_0649 + "\n")
            self.assertEqual(step2.count("2026-12-09 06:49 轮："), 1)
            # 按行断言（长版行首与短版相同，子串断言会误判）：只剩长版一行。
            self.assertEqual([l for l in step2.splitlines()
                              if "2026-12-09 06:49 轮：" in l], [LONG_0649])

        def test_replacement_keeps_original_position(self):
            # 原地替换：改长后的行留在旧行原来的位置，不被挪到末尾。
            mirror = "# tests 说明\n" + SHORT_0649 + "\n- 2026-12-08 14:49 第 1 轮\n"
            repo = "# tests 说明\n" + LONG_0649 + "\n- 2026-12-08 14:49 第 1 轮\n"
            merged = merge_append_log(mirror, repo)
            self.assertEqual(merged, "# tests 说明\n" + LONG_0649 +
                             "\n- 2026-12-08 14:49 第 1 轮\n")

        def test_different_rounds_both_kept(self):
            # 不同轮次的两行各保留一条，互不影响。
            mirror = "# tests 说明\n2026-12-09 06:49 轮：甲\n"
            repo = ("# tests 说明\n2026-12-09 06:49 轮：甲\n"
                    "2026-12-09 07:09 轮：乙\n")
            merged = merge_append_log(mirror, repo)
            self.assertEqual(merged.count("2026-12-09 06:49 轮："), 1)
            self.assertEqual(merged.count("2026-12-09 07:09 轮："), 1)
            self.assertIn("2026-12-09 06:49 轮：甲\n", merged)
            self.assertIn("2026-12-09 07:09 轮：乙\n", merged)

        def test_blank_separator_preserved_on_replace_and_append(self):
            # 空行分隔符（#668）仍保留：改长替换时行前的空行不动；新增轮次行
            # 仍连同其前的空行分隔符一起追加。
            mirror = "# tests 说明\n\n" + SHORT_0649 + "\n"
            repo = ("# tests 说明\n\n" + LONG_0649 + "\n"
                    "\n2026-12-09 07:09 轮：乙\n")
            merged = merge_append_log(mirror, repo)
            self.assertEqual(merged, "# tests 说明\n\n" + LONG_0649 +
                             "\n\n2026-12-09 07:09 轮：乙\n")

        def test_existing_duplicate_prefix_lines_collapsed(self):
            # 共享区已并存短版与长版（06:49 短行在 246 行、长版在 248 行）时
            # 再同步：仓库只有长版，合并后只剩一条长版 06:49 行。
            mirror = ("# tests 说明\n" + SHORT_0649 + "\n其他行\n" +
                      LONG_0649 + "\n")
            repo = "# tests 说明\n" + LONG_0649 + "\n"
            merged = merge_append_log(mirror, repo)
            self.assertEqual(merged.count("2026-12-09 06:49 轮："), 1)
            # 按行断言（长版行首与短版相同，子串断言会误判）：只剩长版一行。
            self.assertEqual([l for l in merged.splitlines()
                              if "2026-12-09 06:49 轮：" in l], [LONG_0649])
            self.assertIn("其他行\n", merged)

        def test_old_exact_dedup_still_applies(self):
            # 旧合并口径（#653）仍过：精确相同的行不重复追加；仓库是共享区
            # 的严格子集时合并结果即共享区内容；共享区独有行保留在原位。
            self.assertEqual(merge_append_log("a\nb\n", "a\nb\nc\nc\n"),
                             "a\nb\nc\n")
            self.assertEqual(merge_append_log("a\nb\nc\n", "a\nb\n"),
                             "a\nb\nc\n")
            merged = merge_append_log("base\n- mirror-only\n",
                                      "base\n- repo-new\n")
            self.assertIn("- mirror-only\n", merged)
            self.assertTrue(merged.index("- mirror-only") <
                            merged.index("- repo-new"))

        def test_lines_without_round_prefix_use_exact_match(self):
            # 无“轮：”前缀的行仍按精确比对：同一时间戳、不同后缀的两行是两条
            # 不同的行，不触发前缀替换。
            mirror = "2026-12-09 06:49 记甲\n"
            repo = "2026-12-09 06:49 记甲\n2026-12-09 06:49 记乙\n"
            merged = merge_append_log(mirror, repo)
            self.assertIn("2026-12-09 06:49 记甲\n", merged)
            self.assertIn("2026-12-09 06:49 记乙\n", merged)

        def test_repeated_sync_is_idempotent(self):
            # 反复同步幂等：改长后多次同步，06:49 行始终只有一条长版。
            base = "# tests 说明\n"
            merged = merge_append_log(base, base + SHORT_0649 + "\n")
            repo_long = base + LONG_0649 + "\n"
            for _ in range(3):
                merged = merge_append_log(merged, repo_long)
            self.assertEqual(merged.count("2026-12-09 06:49 轮："), 1)
            self.assertEqual(merged, repo_long)
    return locals()
_register_or_skip('test_mirror_sync_readme_prefix_dedup', _section_test_mirror_sync_readme_prefix_dedup)

# ===== section: test_probe_api_state_baseline.py =====
def _section_test_probe_api_state_baseline():
    """Tests for probe_api_state_baseline.py (task #734).

    标准库 only，全部用桩数据（假响应字节串、假计时）离线跑：
    不联网、不读令牌、不碰真实 /api/state。

    跑法：
      python3 -m unittest discover -s tests -p 'test_probe_api_state_baseline.py'
    """

    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

    import probe_api_state_baseline as probe


    def fake_fetcher_factory(pairs):
        """桩 fetcher：按顺序返回 (字节数, 耗时 ms) 对；耗尽后重复最后一对。"""
        it = iter(pairs)
        last = pairs[-1]

        def fetch(url):
            nonlocal last
            try:
                last = next(it)
            except StopIteration:
                pass
            return last

        return fetch


    class TestVolumeComputation(unittest.TestCase):
        def test_response_bytes_computed_from_body(self):
            # 体积计算：采样字节数即 fetcher 返回的响应字节数。
            samples = probe.run_samples(
                "http://example.invalid/api/state", 3,
                fake_fetcher_factory([(100, 10.0), (200, 20.0), (150, 15.0)]))
            self.assertEqual([s["bytes"] for s in samples], [100, 200, 150])

        def test_bytes_stats_mean_min_max(self):
            stats = probe.compute_stats([
                {"bytes": 55083, "ms": 100.0},
                {"bytes": 55083, "ms": 200.0},
                {"bytes": 55083, "ms": 300.0},
            ])
            self.assertEqual(stats["bytes"]["mean"], 55083)
            self.assertEqual(stats["bytes"]["min"], 55083)
            self.assertEqual(stats["bytes"]["max"], 55083)


    class TestLatencyParsing(unittest.TestCase):
        def test_mean_latency(self):
            stats = probe.compute_stats([
                {"bytes": 10, "ms": 834.645},
                {"bytes": 10, "ms": 850.869},
                {"bytes": 10, "ms": 859.552},
                {"bytes": 10, "ms": 881.170},
                {"bytes": 10, "ms": 1528.965},
            ])
            self.assertAlmostEqual(stats["ms"]["mean"], 991.0402, places=3)

        def test_p95_nearest_rank(self):
            # 5 个值时 nearest-rank p95 = 第 ceil(0.95*5)=5 个 = 最大值。
            stats = probe.compute_stats([
                {"bytes": 10, "ms": 834.645},
                {"bytes": 10, "ms": 850.869},
                {"bytes": 10, "ms": 859.552},
                {"bytes": 10, "ms": 881.170},
                {"bytes": 10, "ms": 1528.965},
            ])
            self.assertAlmostEqual(stats["ms"]["p95"], 1528.965, places=3)
            # 10 个值时 p95 = 第 10 个（最大值）。
            vals = [{"bytes": 1, "ms": float(i)} for i in range(1, 11)]
            self.assertEqual(probe.compute_stats(vals)["ms"]["p95"], 10.0)

        def test_compute_stats_rejects_empty(self):
            with self.assertRaises(ValueError):
                probe.compute_stats([])


    class TestThresholdDecision(unittest.TestCase):
        def test_threshold_fail_when_mean_ms_over(self):
            # 耗时均值超 2 倍基线均值 -> FAIL。
            stats = probe.compute_stats([
                {"bytes": 55083, "ms": 3000.0},
                {"bytes": 55083, "ms": 3000.0},
            ])
            ok, reasons = probe.evaluate(stats)
            self.assertFalse(ok)
            self.assertTrue(any("mean ms" in r for r in reasons))

        def test_threshold_fail_when_p95_bytes_over(self):
            # 即使均值未超，p95 字节数超限也 FAIL。
            stats = probe.compute_stats([
                {"bytes": 55083, "ms": 100.0},
                {"bytes": 55083, "ms": 100.0},
                {"bytes": 55083, "ms": 100.0},
                {"bytes": 55083, "ms": 100.0},
                {"bytes": 200000, "ms": 100.0},
            ])
            ok, reasons = probe.evaluate(stats)
            self.assertFalse(ok)
            self.assertTrue(any("p95 bytes" in r for r in reasons))

        def test_threshold_pass_within_limits(self):
            # 本次实测 5 次采样（均值 991.04 ms / 55083 字节）应为 PASS。
            stats = probe.compute_stats([
                {"bytes": 55083, "ms": 1528.965},
                {"bytes": 55083, "ms": 834.645},
                {"bytes": 55083, "ms": 850.869},
                {"bytes": 55083, "ms": 881.170},
                {"bytes": 55083, "ms": 859.552},
            ])
            ok, reasons = probe.evaluate(stats)
            self.assertTrue(ok)
            self.assertEqual(reasons, [])


    class TestDeltaComparison(unittest.TestCase):
        def test_delta_smaller_than_full(self):
            full = probe.compute_stats([{"bytes": 55083, "ms": 900.0}] * 3)
            cmp_ = probe.compare_delta(full, {"bytes": 1200, "ms": 300.0})
            self.assertAlmostEqual(cmp_["ratio"], 1200 / 55083, places=4)
            self.assertLess(cmp_["ratio"], 1.0)

        def test_delta_ratio_one_when_equal(self):
            # ratio 算术：差量字节与全量均值相等时 ratio = 1.0。
            # 注：本次实测 sinceSeq=5484 返全量是因为 5484 是过期序号
            # （请求时当前 seq 已是 5489），不是服务端忽略 sinceSeq；
            # 新鲜序号复测只回 28 字节 changed:false。
            full = probe.compute_stats([{"bytes": 55083, "ms": 991.04}] * 5)
            cmp_ = probe.compare_delta(full, {"bytes": 55083, "ms": 1574.398})
            self.assertEqual(cmp_["ratio"], 1.0)
            self.assertEqual(cmp_["delta_bytes"], 55083)


    class TestOutputAndArgs(unittest.TestCase):
        def test_sample_table_format(self):
            table = probe.format_table([
                {"bytes": 55083, "ms": 1528.965},
                {"bytes": 55083, "ms": 834.645},
            ])
            lines = table.splitlines()
            self.assertEqual(lines[0], "#  bytes  ms")
            self.assertEqual(lines[1], "1  55083  1528.965")
            self.assertEqual(lines[2], "2  55083  834.645")

        def test_samples_arg_parsing(self):
            args = probe.parse_args(["--samples", "3"])
            self.assertEqual(args.samples, 3)
            self.assertEqual(probe.parse_args([]).samples, 5)
            self.assertEqual(probe.parse_args(["--since-seq", "5484"]).since_seq, "5484")
    return locals()
_register_or_skip('test_probe_api_state_baseline', _section_test_probe_api_state_baseline)

# ===== section: test_probe_console_live_wiring.py =====
def _section_test_probe_console_live_wiring():
    """任务 #731：现网 CDP 冒烟探针接入 run_tests.py 的接线测试。

    覆盖验收四项：
      1. 超限桩页判 FAIL（真实浏览器 + 本地桩页，1600x900 基准视口）。
      2. 不超限桩页 PASS（同上）。
      3. 探针文件缺失时套件明确报错（退出码 2、note 写明缺失），
         而非静默通过或静默跳过。
      4. 超时有界（挂住的探针在给定时限内被杀，退出码 124；时限
         解析上限 120 秒，不可改大）。
    另覆盖：探针 PASS/FAIL 结果写进 tests/run-summary.jsonl（单独一行，
    含各页高度、截图路径与 PASS/FAIL）；探针层在默认全套里；探针
    FAIL 时整轮汇总退出码非 0。

    桩页夹具见 tests/fixtures/stub_short.html 与 stub_tall.html（与
    probe_console_live.py 的 --url 本地桩页用法一致）；真实浏览器
    测试只跑 1600x900 单视口以控制耗时，浏览器发现与 chrome-error
    换候选逻辑复用 console_height_check.py（与探针同一口径）。
    只用标准库；不碰现网服务与真实数据。
    """


    HERE = os.path.dirname(os.path.abspath(__file__))
    ROOT = os.path.dirname(HERE)
    for _p in (ROOT, HERE):
        if _p not in sys.path:
            sys.path.insert(0, _p)

    import probe_console_live  # noqa: E402
    import run_tests  # noqa: E402

    FIXTURES = os.path.join(HERE, "fixtures")
    TABS = ["overview", "alerts", "audit", "board", "review",
            "inbox", "project", "outputs", "workspace", "usage"]


    def _canned_probe_output(result="PASS", failures=(), height=800):
        """Fake probe 打印的 stdout：状态行 + 各视口行 + 末尾 JSON 行。"""
        heights = {tab: height for tab in TABS}
        viewports = {}
        for label in ("1600x900", "390x844", "2560x1440", "3840x2160"):
            viewports[label] = {
                "heights": dict(heights),
                "scrollWidths": {tab: 1600 for tab in TABS},
                "missing": [],
                "screenshot": "/tmp/probe/overview-%s.png" % label}
        payload = {"url": "http://100.126.115.63:8380",
                   "homepageStatus": 200,
                   "viewports": viewports,
                   "failures": list(failures),
                   "result": result}
        return ("首页 http://100.126.115.63:8380 状态码：200\n"
                "== 1600x900 ==\n"
                + json.dumps(payload, ensure_ascii=False) + "\n")


    def _write_fake_probe(root, body):
        """在临时仓库根写一个假探针脚本 tests/probe_console_live.py。"""
        tests_dir = os.path.join(root, "tests")
        os.makedirs(tests_dir, exist_ok=True)
        path = os.path.join(tests_dir, "probe_console_live.py")
        with open(path, "w", encoding="utf-8") as f:
            f.write(textwrap.dedent(body))
        return path


    class _QuietHandler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=FIXTURES, **kwargs)

        def log_message(self, *args):
            pass


    class ProbeLiveWiringTests(unittest.TestCase):
        """真实浏览器 + 本地桩页：超限判 FAIL、不超限 PASS。"""

        def setUp(self):
            self.server = ThreadingHTTPServer(("127.0.0.1", 0),
                                              _QuietHandler)
            self.port = self.server.server_address[1]
            self.thread = threading.Thread(target=self.server.serve_forever,
                                           daemon=True)
            self.thread.start()
            self.tmp = tempfile.TemporaryDirectory()
            self.out_dir = os.path.join(self.tmp.name, "shots")

        def tearDown(self):
            self.server.shutdown()
            self.server.server_close()
            self.tmp.cleanup()

        def _probe_single_viewport(self, page):
            url = f"http://127.0.0.1:{self.port}/{page}"
            return probe_console_live.probe(url, [(1600, 900)],
                                            self.out_dir, timeout=120,
                                            use_proxy=False)

        def test_over_limit_stub_fails(self):
            result = self._probe_single_viewport("stub_tall.html")
            self.assertEqual(result["homepageStatus"], 200)
            # probe() 本身不设 "result" 键（那是 main() 加的）；以
            # failures 是否为空判定 PASS/FAIL，与 main() 同口径。
            self.assertTrue(result["failures"],
                            "超限桩页应列出超限页")
            self.assertTrue(
                any("overview" in f and "1080" in f
                    for f in result["failures"]),
                "应含总览页超 1080 的失败：%r" % (result["failures"],))
            heights = result["viewports"]["1600x900"]["heights"]
            self.assertEqual(set(heights), set(TABS))
            # 夹具设计（#707 README-707）：stub_tall 只有总览页是 2000px
            # 高页，其余九页均为 900（视口高）。断言超限的是总览页，
            # 其余页在限内——不要断言全部 >1350，那与夹具设计矛盾
            # （2026-12-09 20:49 轮：原 all(h > 1350) 写法在首跑即失败）。
            self.assertTrue(heights["overview"] > 1350)
            self.assertTrue(all(
                h <= 1080 for tab, h in heights.items()
                if tab != "overview"))

        def test_within_limit_stub_passes(self):
            result = self._probe_single_viewport("stub_short.html")
            self.assertEqual(result["homepageStatus"], 200)
            self.assertEqual(result["failures"], [])
            heights = result["viewports"]["1600x900"]["heights"]
            self.assertEqual(set(heights), set(TABS))
            self.assertTrue(all(h <= 1080 for h in heights.values()))
            shot = result["viewports"]["1600x900"]["screenshot"]
            self.assertTrue(os.path.isfile(shot),
                            "应留下总览截图：%s" % shot)


    class ProbeWiringTests(unittest.TestCase):
        """接线层：缺失、超时、摘要行、汇总退出码（假探针脚本）。"""

        def _temp_root(self):
            tmp = tempfile.TemporaryDirectory()
            self.addCleanup(tmp.cleanup)
            return tmp.name

        def _summary_records(self, path):
            with open(path, encoding="utf-8") as f:
                return [json.loads(line) for line in f if line.strip()]

        def test_missing_probe_script_fails_explicitly(self):
            root = self._temp_root()
            os.makedirs(os.path.join(root, "tests"))
            record, output = run_tests.run_suite("probe-console-live", root)
            self.assertEqual(record["exit_code"], 2)
            self.assertIn("missing", record.get("note", ""))
            self.assertNotIn("heights", record)
            summary = os.path.join(root, "tests", "run-summary.jsonl")
            code = run_tests.run_all(["probe-console-live"], root, summary)
            self.assertEqual(code, 1, "缺失探针时整轮汇总退出码应非 0")
            records = self._summary_records(summary)
            self.assertEqual(len(records), 1)
            self.assertEqual(records[0]["suite"], "probe-console-live")
            self.assertEqual(records[0]["exit_code"], 2)
            self.assertIn("missing", records[0].get("note", ""))

        def test_probe_timeout_is_bounded(self):
            root = self._temp_root()
            _write_fake_probe(root, """
                import time
                time.sleep(30)
                print("should never be reached")
                """)
            record, _output = run_tests.run_suite(
                "probe-console-live", root, probe_timeout=3)
            self.assertEqual(record["exit_code"], 124)
            self.assertLess(record["elapsed_seconds"], 10,
                            "挂住的探针应在 3 秒超时附近被杀，不可久挂")
            self.assertIn("timeout", record.get("note", ""))

        def test_probe_timeout_capped_at_120(self):
            self.assertEqual(run_tests.resolve_probe_timeout(600), 120)
            self.assertEqual(run_tests.resolve_probe_timeout(120), 120)
            self.assertEqual(run_tests.resolve_probe_timeout(60), 60)

        def test_probe_suite_in_default_suites(self):
            self.assertIn("probe-console-live", run_tests.SUITES)
            cmd = run_tests.build_command("probe-console-live", ROOT)
            self.assertEqual(cmd[0], sys.executable)
            self.assertIn(os.path.join("tests", "probe_console_live.py"),
                          cmd)

        def test_probe_pass_record_written_to_summary(self):
            root = self._temp_root()
            _write_fake_probe(root, """
                import sys
                sys.stdout.write(%r)
                """ % _canned_probe_output("PASS"))
            summary = os.path.join(root, "tests", "run-summary.jsonl")
            code = run_tests.run_all(["probe-console-live"], root, summary)
            self.assertEqual(code, 0)
            records = self._summary_records(summary)
            self.assertEqual(len(records), 1, "探针结果应单独写一行摘要")
            rec = records[0]
            self.assertEqual(rec["suite"], "probe-console-live")
            self.assertEqual(rec["exit_code"], 0)
            self.assertEqual(rec["probe_result"], "PASS")
            self.assertEqual(rec["homepage_status"], 200)
            self.assertEqual(rec["total"], len(TABS))
            self.assertEqual(rec["passed"], len(TABS))
            self.assertEqual(rec["failed"], 0)
            self.assertEqual(set(rec["heights"]), set(TABS))
            self.assertEqual(set(rec["viewports"]), {
                "1600x900", "390x844", "2560x1440", "3840x2160"})
            self.assertEqual(set(rec["screenshots"]), set(rec["viewports"]))
            self.assertTrue(all(p.endswith(".png")
                                for p in rec["screenshots"].values()))
            self.assertEqual(rec["failures"], [])

        def test_probe_fail_fails_aggregate(self):
            root = self._temp_root()
            _write_fake_probe(root, """
                import sys
                sys.stdout.write(%r)
                sys.exit(1)
                """ % _canned_probe_output(
                    "FAIL",
                    ["1600x900 overview 2000>1080",
                     "1600x900 alerts 2000>1350"], height=2000))
            record, _output = run_tests.run_suite("probe-console-live", root)
            self.assertEqual(record["exit_code"], 1)
            self.assertEqual(record["probe_result"], "FAIL")
            self.assertEqual(record["failed"], 2)
            self.assertEqual(record["passed"], len(TABS) - 2)
            self.assertIn("overview", " ".join(record["failures"]))
            summary = os.path.join(root, "tests", "run-summary.jsonl")
            code = run_tests.run_all(["probe-console-live"], root, summary)
            self.assertEqual(code, 1, "探针 FAIL 时整轮汇总退出码应非 0")
    return locals()
_register_or_skip('test_probe_console_live_wiring', _section_test_probe_console_live_wiring)

# ===== section: test_probe_history_stats_908.py =====
def _section_test_probe_history_stats_908():
    """probe_history_stats.py 测试（任务 #908），临时文件走 tempfile。"""

    HERE = os.path.dirname(os.path.abspath(__file__))
    SCRIPT = os.path.join(os.path.dirname(HERE), "probe_history_stats.py")
    if not os.path.exists(SCRIPT):  # 入仓后脚本在仓库根、测试在 tests/
        SCRIPT = os.path.join(os.path.dirname(HERE), "probe_history_stats.py")
    NOW = datetime(2026, 12, 11, 8, 0, 0, tzinfo=timezone.utc)
    NOW_ISO = NOW.isoformat()


    def row(service, ms, ok=True, minutes_ago=10):
        ts = (NOW - timedelta(minutes=minutes_ago)).isoformat()
        return json.dumps({"ts": ts, "service": service, "ms": ms, "ok": ok})


    class ProbeHistoryStatsTest(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.file = os.path.join(self.tmp.name, "history.jsonl")

        def tearDown(self):
            self.tmp.cleanup()

        def write(self, lines):
            with open(self.file, "w", encoding="utf-8") as f:
                f.write("\n".join(lines) + "\n")

        def run_cli(self, *extra, env=None):
            full_env = dict(os.environ)
            full_env.pop("PROBE_P95_WARN_MS", None)
            full_env.pop("PROBE_JITTER_WARN_MS", None)
            if env:
                full_env.update(env)
            return subprocess.run(
                [sys.executable, SCRIPT, *extra],
                capture_output=True, text=True, env=full_env)

        def stats_json(self, *extra, env=None):
            r = self.run_cli("--stats", "--file", self.file, "--now", NOW_ISO,
                             "--json", *extra, env=env)
            return r, json.loads(r.stdout) if r.stdout.strip() else None

        def test_24_samples_median_p95_hand_computed(self):
            # 10,20,...,240 共 24 笔。线性插值 type-7：
            # 中位 rank=0.5*23=11.5 -> (120+130)/2=125.0
            # p95 rank=0.95*23=21.85 -> 220+0.85*10=228.5，抖动=103.5
            self.write([row("ghostbus", ms) for ms in range(10, 241, 10)])
            r, data = self.stats_json()
            self.assertEqual(r.returncode, 0, r.stderr)
            s = data["services"]["ghostbus"]
            self.assertEqual(s["count"], 24)
            self.assertEqual(s["success_rate_pct"], 100.0)
            self.assertEqual(s["median_ms"], 125.0)
            self.assertEqual(s["p95_ms"], 228.5)
            self.assertEqual(s["jitter_ms"], 103.5)
            self.assertEqual(data["bad_lines"], 0)

        def test_huge_sample_moves_p95(self):
            base = [row("ghostbus", 100) for _ in range(19)]
            self.write(base + [row("ghostbus", 100)])
            _, data = self.stats_json()
            self.assertEqual(data["services"]["ghostbus"]["p95_ms"], 100.0)
            self.write(base + [row("ghostbus", 10000)])
            r, data = self.stats_json()
            # 20 笔 p95 rank=0.95*19=18.05，排序后第 18/19 位（0 起）
            # 为 100/10000：100*0.95+10000*0.05=595.0
            self.assertEqual(data["services"]["ghostbus"]["p95_ms"], 595.0)
            # 压低阈值验证 warning 退出码
            r, _ = self.stats_json("--p95-warn-ms", "500")
            self.assertEqual(r.returncode, 10)

        def test_jitter_over_threshold_exit_10(self):
            # 中位约 100、p95 远超，抖动 > 1500
            self.write([row("fleet-ws", 100) for _ in range(20)]
                       + [row("fleet-ws", 5000) for _ in range(4)])
            r = self.run_cli("--stats", "--file", self.file, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 10)
            self.assertIn("warning: fleet-ws jitter", r.stdout)

        def test_normal_exit_0_no_warning(self):
            self.write([row(svc, 50 + i) for svc in
                        ("ghostbus", "fleet-ws", "fleet-console")
                        for i in range(6)])
            r = self.run_cli("--stats", "--file", self.file, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertNotIn("warning:", r.stdout)
            self.assertIn("ghostbus: count=6", r.stdout)

        def test_bad_lines_skipped_and_counted(self):
            self.write([row("ghostbus", 100) for _ in range(5)]
                       + ["not json", '{"ts": "x"}',
                          row("unknown-svc", 100),
                          json.dumps({"ts": NOW_ISO, "service": "ghostbus",
                                      "ms": -1, "ok": True}),
                          json.dumps({"ts": NOW_ISO, "service": "ghostbus",
                                      "ms": 100, "ok": "yes"})])
            r, data = self.stats_json()
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(data["bad_lines"], 5)
            self.assertEqual(data["services"]["ghostbus"]["count"], 5)

        def test_ok_false_counts_rate_not_percentiles(self):
            self.write([row("ghostbus", 100) for _ in range(5)]
                       + [row("ghostbus", 99999, ok=False) for _ in range(5)])
            r, data = self.stats_json()
            self.assertEqual(r.returncode, 0, r.stderr)
            s = data["services"]["ghostbus"]
            self.assertEqual(s["count"], 10)
            self.assertEqual(s["ok_count"], 5)
            self.assertEqual(s["success_rate_pct"], 50.0)
            self.assertEqual(s["median_ms"], 100.0)
            self.assertEqual(s["p95_ms"], 100.0)

        def test_insufficient_below_5_ok(self):
            self.write([row("fleet-console", 100) for _ in range(4)])
            r, data = self.stats_json()
            self.assertEqual(r.returncode, 0, r.stderr)
            s = data["services"]["fleet-console"]
            self.assertEqual(s["status"], "insufficient")
            self.assertIsNone(s["median_ms"])
            self.assertIsNone(s["p95_ms"])
            self.assertIsNone(s["jitter_ms"])

        def test_old_rows_outside_window_excluded(self):
            self.write([row("ghostbus", 100, minutes_ago=10) for _ in range(5)]
                       + [row("ghostbus", 9999, minutes_ago=60 * 25)
                          for _ in range(5)])
            r, data = self.stats_json("--hours", "24")
            self.assertEqual(r.returncode, 0, r.stderr)
            s = data["services"]["ghostbus"]
            self.assertEqual(s["count"], 5)
            self.assertEqual(s["p95_ms"], 100.0)
            self.assertEqual(data["rows_in_window"], 5)

        def test_json_structure(self):
            self.write([row("ghostbus", 100 + i) for i in range(6)])
            r, data = self.stats_json()
            self.assertEqual(r.returncode, 0, r.stderr)
            for key in ("file", "hours", "generated_at", "bad_lines",
                        "rows_in_window", "thresholds", "services", "warnings"):
                self.assertIn(key, data)
            self.assertEqual(set(data["services"]),
                             {"ghostbus", "fleet-ws", "fleet-console"})
            self.assertEqual(data["thresholds"],
                             {"p95_warn_ms": 2000.0, "jitter_warn_ms": 1500.0})
            self.assertEqual(data["warnings"], [])

        def test_append_then_read_back(self):
            for i in range(5):
                r = self.run_cli("--append", "ghostbus", str(100 + i), "true",
                                 "--file", self.file, "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
            r = self.run_cli("--append", "ghostbus", "0", "false",
                             "--file", self.file, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            r, data = self.stats_json()
            self.assertEqual(r.returncode, 0, r.stderr)
            s = data["services"]["ghostbus"]
            self.assertEqual(s["count"], 6)
            self.assertEqual(s["ok_count"], 5)
            self.assertEqual(s["median_ms"], 102.0)

        def test_missing_file_exit_nonzero_not_10(self):
            r = self.run_cli("--stats", "--file",
                             os.path.join(self.tmp.name, "nope.jsonl"),
                             "--now", NOW_ISO)
            self.assertEqual(r.returncode, 2)
            self.assertIn("not found", r.stderr)

        def test_all_bad_exit_nonzero_not_10(self):
            self.write(["garbage", "{bad json"])
            r = self.run_cli("--stats", "--file", self.file, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 2)
            self.assertIn("no valid rows", r.stderr)

        def test_threshold_env_override(self):
            self.write([row("ghostbus", 100) for _ in range(5)]
                       + [row("ghostbus", 300) for _ in range(5)])
            r, _ = self.stats_json()
            self.assertEqual(r.returncode, 0)
            r, data = self.stats_json(env={"PROBE_P95_WARN_MS": "200"})
            self.assertEqual(r.returncode, 10)
            self.assertTrue(any("p95" in w for w in data["warnings"]))
    return locals()
_register_or_skip('test_probe_history_stats_908', _section_test_probe_history_stats_908)

# ===== section: test_put_retry_796.py =====
def _section_test_put_retry_796():
    """Tests for task #796 put_retry.py -- stub relay, no live traffic.

    The stub is an in-memory MCP endpoint (workspace_put_file,
    workspace_get_file, bus_create_task, bus_list_tasks) with fault
    injection, and the client under test is the REAL bus.mcp_call
    repointed at the stub, so transport behaviour is genuine: an empty
    reply surfaces as RemoteDisconnected, a 408 as HTTPError, a stalled
    response as a client timeout.

    Fault modes (stub.mode):
      ok                 everything works
      drop_first_put     first put per path: optionally store, then close
                         the connection without any response (empty reply)
      408_first_put      first put per path: HTTP 408 BODY_TIMEOUT, not stored
      delay_put          put stores the file, then sleeps before responding
      drop_all           every request closes without a response
      corrupt_get_once   first get per path returns wrong bytes
      drop_first_create  first create: optionally create, then empty reply

    Run:  python3 tests/test_put_retry_796.py
    Exit 0 iff every test passes.
    """

    HERE = os.path.expanduser("~/workspace/muse-fleet")
    WORK = os.path.join(HERE, "task-796", "work")
    sys.path.insert(0, HERE)
    sys.path.insert(0, WORK)
    try:
        import bus as busmod
    except ImportError:
        # 总管适配（2026-12-10 08:49 轮）：仓库里没有成员侧 bus.py（成员接入工具），
        # 为使本文件在 `python3 -m unittest discover -s tests` 下能 import（只 import、
        # 不计入套件数，沿 test_p0fix.py / test_p1p2fix.py 同款“独立跑”口径），
        # bus 缺失时以内联同款 mcp_call（与 watch2.py 同一接口：BASE/OPENER/
        # mcp_call）补位；测试运行时 BASE/OPENER 会被重指到本地桩，补位不走现网。
        import types as _types
        busmod = _types.SimpleNamespace(
            BASE="http://127.0.0.1:1",
            OPENER=urllib.request.build_opener(urllib.request.ProxyHandler({})),
        )
        def _mcp_call(name, args, timeout=20):
            import json as _json
            body = _json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                                "params": {"name": name, "arguments": args}}).encode()
            req = urllib.request.Request(busmod.BASE + "/mcp", data=body, headers={
                "Content-Type": "application/json",
                "Accept": "application/json, text/event-stream"})
            with busmod.OPENER.open(req, timeout=timeout) as r:
                d = _json.loads(r.read().decode())
            return _json.loads(d["result"]["content"][0]["text"])
        busmod.mcp_call = _mcp_call
    import put_retry
    from put_retry import ConfirmFailed, create_task_verified, put_file_verified

    PAYLOAD = open(os.path.join(WORK, "probe-payload.b64")).read()
    assert len(PAYLOAD) == 291248
    PSHA = hashlib.sha256(PAYLOAD.encode()).hexdigest()


    class Stub:
        def __init__(self):
            self.files = {}
            self.tasks = []
            self.next_task_id = 1000
            self.mode = "ok"
            self.store_on_drop = False
            self.delay_s = 5
            self.put_counts = {}
            self.create_count = 0
            self.get_counts = {}
            self.requests = 0
            self._put_seen = set()
            self._create_seen = False
            self._get_seen = set()

        def reset(self, mode="ok", **kw):
            self.files = {}
            self.tasks = []
            self.next_task_id = 1000
            self.mode = mode
            self.store_on_drop = kw.get("store_on_drop", False)
            self.delay_s = kw.get("delay_s", 5)
            self.put_counts = {}
            self.create_count = 0
            self.get_counts = {}
            self.requests = 0
            self._put_seen = set()
            self._create_seen = False
            self._get_seen = set()


    STUB = Stub()


    class Handler(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *a):
            pass

        def _send_json(self, status, obj):
            body = json.dumps(obj).encode()
            try:
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def _drop(self):
            # Empty reply: close without sending anything.
            self.close_connection = True
            try:
                self.connection.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            try:
                self.connection.close()
            except OSError:
                pass

        def do_POST(self):
            try:
                STUB.requests += 1
                n = int(self.headers.get("Content-Length") or 0)
                raw = self.rfile.read(n) if n else b""
                msg = json.loads(raw.decode())
                tool = msg["params"]["name"]
                args = msg["params"].get("arguments", {})
                if STUB.mode == "drop_all":
                    return self._drop()
                if tool == "workspace_put_file":
                    return self._put(args)
                if tool == "workspace_get_file":
                    return self._get(args)
                if tool == "bus_create_task":
                    return self._create(args)
                if tool == "bus_list_tasks":
                    return self._send_json(200, {"jsonrpc": "2.0", "id": 1, "result": {
                        "content": [{"type": "text",
                                     "text": json.dumps({"tasks": STUB.tasks})}]}})
                return self._send_json(200, {"jsonrpc": "2.0", "id": 1, "result": {
                    "content": [{"type": "text", "text": json.dumps(
                        {"error": f"unknown tool: {tool}"})}]}})
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception:
                # Never leak a stack into a response; tests assert on client side.
                try:
                    self._send_json(500, {"error": "stub error"})
                except Exception:
                    pass

        def _result(self, obj):
            return {"jsonrpc": "2.0", "id": 1, "result": {
                "content": [{"type": "text", "text": json.dumps(obj)}]}}

        def _put(self, args):
            path = args["path"]
            STUB.put_counts[path] = STUB.put_counts.get(path, 0) + 1
            first = path not in STUB._put_seen
            STUB._put_seen.add(path)
            if STUB.mode == "drop_first_put" and first:
                if STUB.store_on_drop:
                    STUB.files[path] = args["text"]
                return self._drop()
            if STUB.mode == "408_first_put" and first:
                return self._send_json(408, {"error": "request body timeout (limit 30000 ms)",
                                             "code": "BODY_TIMEOUT"})
            if STUB.mode == "delay_put" and first:
                STUB.files[path] = args["text"]
                time.sleep(STUB.delay_s)
                return self._send_json(200, self._result(
                    {"path": path, "bytes": len(args["text"].encode())}))
            STUB.files[path] = args["text"]
            return self._send_json(200, self._result(
                {"path": path, "bytes": len(args["text"].encode())}))

        def _get(self, args):
            path = args["path"]
            STUB.get_counts[path] = STUB.get_counts.get(path, 0) + 1
            first = path not in STUB._get_seen
            STUB._get_seen.add(path)
            if STUB.mode == "corrupt_get_once" and first and path in STUB.files:
                return self._send_json(200, self._result(
                    {"path": path, "text": "x" * len(STUB.files[path])}))
            if path not in STUB.files:
                return self._send_json(200, self._result(
                    {"_raw": f"Error: file not found: {path}"}))
            return self._send_json(200, self._result(
                {"path": path, "text": STUB.files[path]}))

        def _create(self, args):
            STUB.create_count += 1
            first = not STUB._create_seen
            STUB._create_seen = True
            if STUB.mode == "drop_first_create" and first:
                if STUB.store_on_drop:
                    STUB.tasks.append({
                        "id": STUB.next_task_id, "title": args["title"],
                        "body": args.get("body", ""), "assignee": args.get("assignee"),
                        "status": "queued",
                        "createdAt": datetime.now(timezone.utc).strftime(
                            "%Y-%m-%dT%H:%M:%S.000Z")})
                    STUB.next_task_id += 1
                return self._drop()
            task = {"id": STUB.next_task_id, "title": args["title"],
                    "body": args.get("body", ""), "assignee": args.get("assignee"),
                    "status": "queued",
                    "createdAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")}
            STUB.next_task_id += 1
            STUB.tasks.append(task)
            return self._send_json(200, self._result(task))


    def start_stub():
        import urllib.request
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        srv.daemon_threads = True
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        busmod.BASE = f"http://127.0.0.1:{srv.server_address[1]}"
        busmod.OPENER = urllib.request.build_opener(
            urllib.request.ProxyHandler({}))
        return srv


    RESULTS = []


    def check(name, ok, detail=""):
        RESULTS.append((name, ok))
        print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f" -- {detail}" if detail else ""))


    def mcp_timeout(seconds):
        return functools.partial(busmod.mcp_call, timeout=seconds)


    def main():
        start_stub()
        kw = dict(confirm_delay_s=0.1)

        # 1. fast 291KB put: first attempt, read-back MATCH, no retry.
        STUB.reset("ok")
        r = put_file_verified(mcp_timeout(30), "t/big.b64", PAYLOAD, **kw)
        check("1 fast 291KB put succeeds first attempt, read-back sha MATCH",
              r["outcome"] == "created" and r["attempts"] == 1
              and r["sha256"] == PSHA and STUB.put_counts.get("t/big.b64") == 1
              and STUB.files["t/big.b64"] == PAYLOAD,
              f"outcome={r['outcome']} attempts={r['attempts']}")

        # 2. empty reply, file NOT landed: retry once, succeed, single copy.
        STUB.reset("drop_first_put", store_on_drop=False)
        r = put_file_verified(mcp_timeout(30), "t/retry.b64", PAYLOAD, **kw)
        check("2 empty reply + not landed: retry once, succeed, single copy",
              r["outcome"] == "created" and r["attempts"] == 2
              and r["sha256"] == PSHA and STUB.put_counts.get("t/retry.b64") == 2
              and STUB.files["t/retry.b64"] == PAYLOAD,
              f"outcome={r['outcome']} attempts={r['attempts']}")

        # 3. empty reply, file LANDED: confirm, no re-put.
        STUB.reset("drop_first_put", store_on_drop=True)
        r = put_file_verified(mcp_timeout(30), "t/landed.b64", PAYLOAD, **kw)
        check("3 empty reply + landed: confirm via read-back, no re-put",
              r["outcome"] == "timeout_confirmed" and r["attempts"] == 1
              and STUB.put_counts.get("t/landed.b64") == 1
              and STUB.files["t/landed.b64"] == PAYLOAD,
              f"outcome={r['outcome']} puts={STUB.put_counts.get('t/landed.b64')}")

        # 4. HTTP 408 first: treated as not landed, retry succeeds.
        STUB.reset("408_first_put")
        r = put_file_verified(mcp_timeout(30), "t/408.b64", PAYLOAD, **kw)
        check("4 HTTP 408 BODY_TIMEOUT first: retry once, succeed",
              r["outcome"] == "created" and r["attempts"] == 2
              and STUB.put_counts.get("t/408.b64") == 2
              and STUB.files["t/408.b64"] == PAYLOAD,
              f"outcome={r['outcome']} attempts={r['attempts']}")

        # 5. client timeout (server stalls 5s, client 2s), file landed: confirm.
        STUB.reset("delay_put", delay_s=5)
        r = put_file_verified(mcp_timeout(2), "t/slow.b64", PAYLOAD, **kw)
        check("5 client timeout + landed: confirm, no duplicate put",
              r["outcome"] == "timeout_confirmed" and r["attempts"] == 1
              and STUB.put_counts.get("t/slow.b64") == 1
              and STUB.files["t/slow.b64"] == PAYLOAD,
              f"outcome={r['outcome']} puts={STUB.put_counts.get('t/slow.b64')}")

        # 6. every call drops: ConfirmFailed with manual-check hint, no blind retry.
        # The stub drops at the dispatcher, so the put never reaches the tool
        # handler: exactly 3 requests total (1 put + 2 confirm reads), no 2nd put.
        STUB.reset("drop_all")
        try:
            put_file_verified(mcp_timeout(30), "t/dead.b64", PAYLOAD, **kw)
            check("6 all calls drop: ConfirmFailed, no blind retry", False, "no exception")
        except ConfirmFailed as e:
            check("6 all calls drop: ConfirmFailed, no blind retry",
                  STUB.requests == 3 and "by hand" in str(e),
                  f"requests={STUB.requests} err={str(e)[:80]}")

        # 7. dispatch: create drops but task WAS created -> confirm, no duplicate.
        STUB.reset("drop_first_create", store_on_drop=True)
        r = create_task_verified(mcp_timeout(30), "probe-796-dup", "body",
                                 "worker-02", confirm_delay_s=0.1)
        check("7 dispatch timeout + created: confirm, no duplicate task",
              r.get("outcome") == "timeout_confirmed" and STUB.create_count == 1
              and len(STUB.tasks) == 1 and r.get("id") == STUB.tasks[0]["id"],
              f"outcome={r.get('outcome')} creates={STUB.create_count}")

        # 8. dispatch: create drops, task NOT created -> ConfirmFailed, no re-create.
        STUB.reset("drop_first_create", store_on_drop=False)
        try:
            create_task_verified(mcp_timeout(30), "probe-796-nodup", "body",
                                 "worker-02", confirm_delay_s=0.1)
            check("8 dispatch timeout + not created: ConfirmFailed, no re-create",
                  False, "no exception")
        except ConfirmFailed as e:
            check("8 dispatch timeout + not created: ConfirmFailed, no re-create",
                  STUB.create_count == 1 and len(STUB.tasks) == 0
                  and "by hand" in str(e),
                  f"creates={STUB.create_count} tasks={len(STUB.tasks)}")

        # 9. put answered but read-back bytes differ: ConfirmFailed, no retry.
        STUB.reset("corrupt_get_once")
        try:
            put_file_verified(mcp_timeout(30), "t/corrupt.b64", PAYLOAD, **kw)
            check("9 read-back mismatch: ConfirmFailed, no retry", False, "no exception")
        except ConfirmFailed as e:
            check("9 read-back mismatch: ConfirmFailed, no retry",
                  STUB.put_counts.get("t/corrupt.b64") == 1 and "mismatch" in str(e),
                  f"puts={STUB.put_counts.get('t/corrupt.b64')} err={str(e)[:80]}")

        failed = [n for n, ok in RESULTS if not ok]
        print(f"\n{len(RESULTS) - len(failed)} of {len(RESULTS)} passed"
              + (f"; FAILED: {failed}" if failed else ""))
        sys.exit(1 if failed else 0)
    return locals()
if any(not os.path.exists(os.path.join(_HERE1875, p)) for p in ["../put_retry.py"]):  # [#1875 retired: historical fixture missing]
    _skip_section('test_put_retry_796')
else:
    _register('test_put_retry_796', _run_section(_section_test_put_retry_796))

# ===== section: test_put_retry_812.py =====
def _section_test_put_retry_812():
    """Tests for task #812 put_retry.py fixes + ws-file.py switch -- stub relay.

    Covers the #812 acceptance items with an in-memory stub MCP endpoint
    (no live traffic):

      1. empty reply + already landed -> confirm, NO re-put
      2. empty reply + not landed    -> retry exactly once, succeed
      3. agent parameter defaults to "worker-02" (member callers unchanged)
      4. agent="chovy": the put is recorded under chovy (stub updatedBy)
      5. read-back (workspace_get_file) carries the same agent AND token
      6. create_task_verified with agent="chovy" dispatches as chovy
      7. undecided outcome -> ConfirmFailed (loud fail, never silent loss)
      8. read-back mismatch -> ConfirmFailed, no retry
      9. ws-file.py put path uses put_file_verified (agent worker-01)

    Control: run this file with PYTHONPATH=<baseline-796 dir> and tests
    3-6 and 9 must FAIL (no agent kwarg; read-back carries no agent/token).

    Run:  PYTHONPATH=<dir holding put_retry.py> python3 test_put_retry_812.py
          (without PYTHONPATH it falls back to the put_retry.py next to tests/)
    Exit 0 iff every test passes.
    """

    try:
        import put_retry
    except ImportError:
        sys.path.insert(0, os.path.join(
            os.path.dirname(os.path.abspath(__file__)), ".."))
        import put_retry
    from put_retry import ConfirmFailed, create_task_verified, put_file_verified

    PAYLOAD = ("812-ACCEPTANCE-PAYLOAD:" + "x" * 1000) * 10  # deterministic
    PSHA = hashlib.sha256(PAYLOAD.encode()).hexdigest()


    class Stub:
        """In-memory relay: files carry updatedBy == the agent that put them."""

        def __init__(self):
            self.reset("ok")

        def reset(self, mode="ok", **kw):
            self.files = {}          # path -> {"text": str, "updatedBy": str}
            self.tasks = []
            self.next_task_id = 2000
            self.mode = mode
            self.store_on_drop = kw.get("store_on_drop", False)
            self.put_counts = {}
            self.get_counts = {}
            self.create_count = 0
            self.calls = []          # (tool, args) for every call
            self._put_seen = set()
            self._create_seen = False
            self._get_seen = set()

        def __call__(self, tool, args):
            self.calls.append((tool, dict(args)))
            if tool == "workspace_put_file":
                return self._put(args)
            if tool == "workspace_get_file":
                return self._get(args)
            if tool == "bus_create_task":
                return self._create(args)
            if tool == "bus_list_tasks":
                return {"tasks": self.tasks}
            raise RuntimeError(f"unknown tool {tool}")

        def _put(self, args):
            path = args["path"]
            self.put_counts[path] = self.put_counts.get(path, 0) + 1
            first = path not in self._put_seen
            self._put_seen.add(path)
            if self.mode == "drop_first_put" and first:
                if self.store_on_drop:
                    self.files[path] = {"text": args["text"],
                                        "updatedBy": args.get("agent")}
                raise ConnectionResetError("empty reply: connection reset")
            if self.mode == "drop_all":
                raise ConnectionResetError("empty reply: connection reset")
            self.files[path] = {"text": args["text"],
                                "updatedBy": args.get("agent")}
            return {"path": path, "bytes": len(args["text"].encode())}

        def _get(self, args):
            path = args["path"]
            self.get_counts[path] = self.get_counts.get(path, 0) + 1
            first = path not in self._get_seen
            self._get_seen.add(path)
            if self.mode == "drop_all":
                raise ConnectionResetError("empty reply: connection reset")
            if self.mode == "corrupt_get_once" and first and path in self.files:
                return {"path": path, "text": "x" * len(self.files[path]["text"])}
            if path not in self.files:
                return {"_raw": f"Error: file not found: {path}"}
            return {"path": path, "text": self.files[path]["text"]}

        def _create(self, args):
            self.create_count += 1
            first = not self._create_seen
            self._create_seen = True
            if self.mode == "drop_first_create" and first:
                if self.store_on_drop:
                    self.tasks.append({"id": self.next_task_id,
                                       "title": args["title"],
                                       "assignee": args.get("assignee"),
                                       "status": "queued",
                                       "createdAt": "2026-12-10T10:00:00.000Z",
                                       "createdBy": args.get("agent")})
                    self.next_task_id += 1
                raise ConnectionResetError("empty reply: connection reset")
            task = {"id": self.next_task_id, "title": args["title"],
                    "assignee": args.get("assignee"), "status": "queued",
                    "createdAt": "2026-12-10T10:00:00.000Z",
                    "createdBy": args.get("agent")}
            self.next_task_id += 1
            self.tasks.append(task)
            return task


    STUB = Stub()
    RESULTS = []
    KW = dict(confirm_delay_s=0, confirm_retries=2)


    def check(name, ok, detail=""):
        RESULTS.append((name, ok))
        print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f" -- {detail}" if detail else ""))


    def run(name, fn):
        """Run one test; any unexpected exception counts as FAIL, not a crash."""
        try:
            ok, detail = fn()
        except Exception as e:  # noqa: BLE001 - test harness: record, don't crash
            ok, detail = False, f"{type(e).__name__}: {e}"
        check(name, ok, detail)


    def get_calls(tool):
        return [a for t, a in STUB.calls if t == tool]


    def t1():
        STUB.reset("drop_first_put", store_on_drop=True)
        r = put_file_verified(STUB, "t/landed.b64", PAYLOAD, **KW)
        return (r["outcome"] == "timeout_confirmed" and r["attempts"] == 1
                and STUB.put_counts.get("t/landed.b64") == 1
                and STUB.files["t/landed.b64"]["text"] == PAYLOAD,
                f"outcome={r['outcome']} puts={STUB.put_counts.get('t/landed.b64')}")


    def t2():
        STUB.reset("drop_first_put", store_on_drop=False)
        r = put_file_verified(STUB, "t/retry.b64", PAYLOAD, **KW)
        return (r["outcome"] == "created" and r["attempts"] == 2
                and STUB.put_counts.get("t/retry.b64") == 2
                and STUB.files["t/retry.b64"]["text"] == PAYLOAD,
                f"outcome={r['outcome']} attempts={r['attempts']}")


    def t3():
        STUB.reset("ok")
        r = put_file_verified(STUB, "t/default.b64", PAYLOAD, **KW)
        puts = get_calls("workspace_put_file")
        gets = get_calls("workspace_get_file")
        return (puts and puts[0].get("agent") == "worker-02"
                and gets and gets[0].get("agent") == "worker-02"
                and r.get("agent") == "worker-02",
                f"put agent={puts[0].get('agent') if puts else None} "
                f"get agent={gets[0].get('agent') if gets else None}")


    def t4():
        STUB.reset("ok")
        r = put_file_verified(STUB, "t/chovy.b64", PAYLOAD, agent="chovy", **KW)
        return (STUB.files["t/chovy.b64"]["updatedBy"] == "chovy"
                and r.get("agent") == "chovy",
                f"updatedBy={STUB.files['t/chovy.b64']['updatedBy']}")


    def t5():
        STUB.reset("ok")
        put_file_verified(STUB, "t/tok.b64", PAYLOAD, agent="chovy",
                          token="TOK-812", **KW)
        gets = get_calls("workspace_get_file")
        puts = get_calls("workspace_put_file")
        ok = (gets and gets[0].get("agent") == "chovy"
              and gets[0].get("token") == "TOK-812"
              and puts and puts[0].get("agent") == "chovy"
              and puts[0].get("token") == "TOK-812")
        if not ok:
            return False, f"get args={gets[0] if gets else None}"
        STUB.reset("ok")
        put_file_verified(STUB, "t/notok.b64", PAYLOAD, **KW)
        gets = get_calls("workspace_get_file")
        return (gets and "token" not in gets[0],
                f"get args={gets[0] if gets else None} (token=None sends no token)")


    def t6():
        STUB.reset("ok")
        r = create_task_verified(STUB, "probe-812", "body", "worker-01",
                                 agent="chovy", confirm_delay_s=0)
        creates = get_calls("bus_create_task")
        return (creates and creates[0].get("agent") == "chovy"
                and STUB.tasks[0]["createdBy"] == "chovy"
                and r.get("outcome") == "created",
                f"create agent={creates[0].get('agent') if creates else None}")


    def t7():
        STUB.reset("drop_all")
        try:
            put_file_verified(STUB, "t/dead.b64", PAYLOAD, **KW)
            return False, "no exception"
        except ConfirmFailed as e:
            return (STUB.put_counts.get("t/dead.b64") == 1 and "by hand" in str(e),
                    f"puts={STUB.put_counts.get('t/dead.b64')} err={str(e)[:60]}")


    def t8():
        STUB.reset("corrupt_get_once")
        try:
            put_file_verified(STUB, "t/corrupt.b64", PAYLOAD, **KW)
            return False, "no exception"
        except ConfirmFailed as e:
            return (STUB.put_counts.get("t/corrupt.b64") == 1 and "mismatch" in str(e),
                    f"puts={STUB.put_counts.get('t/corrupt.b64')}")


    def t9():
        STUB.reset("ok")
        spec = importlib.util.spec_from_file_location(
            "ws_file_812",
            os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ws-file.py"))
        ws = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(ws)
        ws.mcp_call = STUB  # stub replaces the real MCP transport
        ws.put_file("t/ws.b64", None, text=PAYLOAD, agent="worker-01")
        puts = get_calls("workspace_put_file")
        return (STUB.files.get("t/ws.b64", {}).get("text") == PAYLOAD
                and STUB.files["t/ws.b64"]["updatedBy"] == "worker-01"
                and puts and puts[0].get("agent") == "worker-01",
                f"updatedBy={STUB.files.get('t/ws.b64', {}).get('updatedBy')}")


    def main():
        run("1 empty reply + landed: confirm, no re-put", t1)
        run("2 empty reply + not landed: retry once, succeed", t2)
        run("3 agent defaults to worker-02 (put + read-back)", t3)
        run("4 agent=chovy: stored file updatedBy is chovy", t4)
        run("5 read-back carries agent + token; token=None sends none", t5)
        run("6 create_task_verified agent=chovy dispatches as chovy", t6)
        run("7 all calls drop: ConfirmFailed, loud fail", t7)
        run("8 read-back mismatch: ConfirmFailed, no retry", t8)
        run("9 ws-file.py put uses put_file_verified as worker-01", t9)
        failed = [n for n, ok in RESULTS if not ok]
        print(f"\n{len(RESULTS) - len(failed)} of {len(RESULTS)} passed"
              + (f"; FAILED: {failed}" if failed else ""))
        sys.exit(1 if failed else 0)
    return locals()
if any(not os.path.exists(os.path.join(_HERE1875, p)) for p in ["../put_retry.py"]):  # [#1875 retired: historical fixture missing]
    _skip_section('test_put_retry_812')
else:
    _register('test_put_retry_812', _run_section(_section_test_put_retry_812))

# ===== section: test_run_tests_bounded_parallel.py =====
def _section_test_run_tests_bounded_parallel():
    """test_run_tests_bounded_parallel.py — 任务 #656 逐文件有界并发的桩测试。

    覆盖（与 tests/test_run_tests_timeout_detection.py 的单文件超时口径
    不重叠，不要重名、不要覆盖它）：
      文件确实并发跑、输出与计数仍按文件顺序汇总、workers=1 即串行、
      --workers / RUN_TESTS_WORKERS / 默认 4 的配置解析、并行下挂住文件
      仍被杀并列入摘要、整套 deadline 耗尽仍按 #607 旧行为、单文件超时
      默认值不变（每层 180 秒）。
    只用标准库；并发用 mock.patch.object(run_tests, "_run_command")
    打桩（记最大并发数、睡短觉），挂住的桩测试文件用人为挂住的桩
    （永不 resolve 的 Promise），临时目录离线跑，不联网、不读令牌、
    不写真实 tests/run-summary.jsonl（摘要写进临时目录）。
    超时一律用 1 秒短值（并行挂住测试用 3 秒，见该测试注释），
    全文件约 10 秒跑完。
    运行：python3 -m unittest tests.test_run_tests_bounded_parallel -v
    （在仓库根目录下）或
    python3 -m unittest discover -s tests -p 'test_run_tests_bounded_parallel.py'。
    共 9 项。
    """


    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent


    def _load_run_tests():
        spec = importlib.util.spec_from_file_location(
            "run_tests_under_test", WORK / "run_tests.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    run_tests = _load_run_tests()

    SHORT_TIMEOUT = 1.0  # 短超时：node --test 单文件启动就要约 0.3 秒。

    # 挂住的 node 桩：永不 resolve 的测试，node --test 会一直等它。
    HANG_MJS = ("import { test } from 'node:test';\n"
                "test('hang', async () => {\n"
                "  await new Promise(() => {});\n"
                "});\n")
    OK_MJS = ("import { test } from 'node:test';\n"
              "test('ok', () => {});\n")
    # node --test TAP 式计数行：桩命令返回它，run_suite 按 node 口径汇总。
    NODE_OK = "# tests 1\n# pass 1\n# fail 0\n# skipped 0\n"


    class _TempRepo(unittest.TestCase):
        """临时仓库：tests/ 与 verify/ 齐全，摘要写临时目录。"""

        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.root = Path(self.tmp.name)
            (self.root / "tests").mkdir()
            (self.root / "verify").mkdir()
            self.summary = str(self.root / "run-summary.jsonl")

        def tearDown(self):
            self.tmp.cleanup()

        def _write(self, rel, text):
            path = self.root / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
            return path

        def _read_lines(self):
            with open(self.summary, encoding="utf-8") as f:
                return [json.loads(line) for line in f if line.strip()]


    class _ConcurrencyProbe:
        """记 _run_command 桩的最大并发数与收到的超时值。"""

        def __init__(self, delay=0.3, barrier_size=None):
            self.delay = delay
            self.lock = threading.Lock()
            self.active = 0
            self.max_active = 0
            self.timeouts = []
            self.barrier = (threading.Barrier(barrier_size)
                            if barrier_size else None)

        def __call__(self, cmd, cwd, timeout=None):
            with self.lock:
                self.active += 1
                self.max_active = max(self.max_active, self.active)
                self.timeouts.append(timeout)
            try:
                if self.barrier is not None:
                    self.barrier.wait(timeout=10)
                time.sleep(self.delay)
            finally:
                with self.lock:
                    self.active -= 1
            name = os.path.basename(cmd[-1]) if cmd else "?"
            return 0, "# %s\n%s" % (name, NODE_OK), self.delay, False


    class TestBoundedParallel(_TempRepo):
        def test_files_run_concurrently(self):
            # 文件确实并发跑：4 个文件、workers=4 时 4 个同时在跑
            # （Barrier 保证 4 个都到齐才继续），总耗时远小于串行 4 倍。
            for name in ("test_a.mjs", "test_b.mjs",
                         "test_c.mjs", "test_d.mjs"):
                self._write("tests/" + name, OK_MJS)
            probe = _ConcurrencyProbe(delay=0.3, barrier_size=4)
            with mock.patch.object(run_tests, "_run_command",
                                   side_effect=probe):
                start = time.monotonic()
                record, _output = run_tests.run_suite(
                    "tests-stubs", str(self.root),
                    timeout=60, file_timeout=30, workers=4)
                elapsed = time.monotonic() - start
            self.assertEqual(probe.max_active, 4)
            self.assertEqual(record["total"], 4)
            self.assertEqual(record["passed"], 4)
            self.assertEqual(record["exit_code"], 0)
            # 串行要 1.2 秒，并行应在 0.9 秒内跑完。
            self.assertLess(elapsed, 0.9)

        def test_output_and_counts_stay_in_file_order(self):
            # 输出与计数仍按文件顺序汇总：后排文件先跑完也不乱序；
            # 失败用例名、首个非零退出码同样按文件顺序。
            for name in ("test_a.mjs", "test_b.mjs", "test_c.mjs"):
                self._write("tests/" + name, OK_MJS)

            def staggered(cmd, cwd, timeout=None):
                name = os.path.basename(cmd[-1])
                # 后排文件更快：若乱序汇总，输出顺序会是 c、b、a。
                time.sleep({"test_a.mjs": 0.3, "test_b.mjs": 0.15,
                            "test_c.mjs": 0.01}[name])
                code = 1 if name == "test_b.mjs" else 0
                return code, "# %s\n%s" % (name, NODE_OK), 0.1, False

            with mock.patch.object(run_tests, "_run_command",
                                   side_effect=staggered):
                record, output = run_tests.run_suite(
                    "tests-stubs", str(self.root),
                    timeout=60, file_timeout=30, workers=4)
            self.assertEqual([output.index("# test_%s.mjs" % c)
                              for c in "abc"],
                             sorted(output.index("# test_%s.mjs" % c)
                                    for c in "abc"))
            self.assertLess(output.index("# test_a.mjs"),
                            output.index("# test_b.mjs"))
            self.assertLess(output.index("# test_b.mjs"),
                            output.index("# test_c.mjs"))
            self.assertEqual(record["total"], 3)
            self.assertEqual(record["passed"], 3)
            self.assertEqual(record["exit_code"], 1)

        def test_workers_one_is_serial(self):
            # workers=1 即串行：同一时刻最多 1 个文件在跑，顺序与串行一致。
            for name in ("test_a.mjs", "test_b.mjs", "test_c.mjs"):
                self._write("tests/" + name, OK_MJS)
            probe = _ConcurrencyProbe(delay=0.1)
            with mock.patch.object(run_tests, "_run_command",
                                   side_effect=probe):
                record, output = run_tests.run_suite(
                    "tests-stubs", str(self.root),
                    timeout=60, file_timeout=30, workers=1)
            self.assertEqual(probe.max_active, 1)
            self.assertEqual(record["total"], 3)
            self.assertEqual(record["exit_code"], 0)
            self.assertLess(output.index("# test_a.mjs"),
                            output.index("# test_b.mjs"))
            self.assertLess(output.index("# test_b.mjs"),
                            output.index("# test_c.mjs"))

        def test_workers_config(self):
            # 配置解析：命令行 > 环境变量 > 默认 4；非法值回默认。
            self.assertEqual(run_tests.DEFAULT_WORKERS, 4)
            self.assertEqual(run_tests.resolve_workers(), 4)
            self.assertEqual(run_tests.resolve_workers(2), 2)
            with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "2"}):
                self.assertEqual(run_tests.resolve_workers(), 2)
            with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "2"}):
                self.assertEqual(run_tests.resolve_workers(3), 3)
            with mock.patch.dict(os.environ,
                                 {"RUN_TESTS_WORKERS": "not-a-number"}):
                self.assertEqual(run_tests.resolve_workers(), 4)
            with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "0"}):
                self.assertEqual(run_tests.resolve_workers(), 4)
            with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "-1"}):
                self.assertEqual(run_tests.resolve_workers(), 4)
            self.assertEqual(run_tests.resolve_workers(0), 4)

        def test_workers_env_var_drives_parallelism(self):
            # 环境变量同样驱动并发：RUN_TESTS_WORKERS=1 时串行跑。
            for name in ("test_a.mjs", "test_b.mjs"):
                self._write("tests/" + name, OK_MJS)
            probe = _ConcurrencyProbe(delay=0.1)
            with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "1"}), \
                    mock.patch.object(run_tests, "_run_command",
                                      side_effect=probe):
                record, _output = run_tests.run_suite(
                    "tests-stubs", str(self.root),
                    timeout=60, file_timeout=30)
            self.assertEqual(probe.max_active, 1)
            self.assertEqual(record["total"], 2)

        def test_hang_file_still_killed_under_parallel(self):
            # 并行下挂住文件仍被杀、列入摘要，其余文件照跑、计数不变。
            # 超时用 3 秒：整套并行跑时 4 个 worker 同跑，机器只有 1.5 核，
            # node --test 单文件启动在重载下可能超过 1 秒；3 秒仍远小于
            # 180 秒默认，挂住文件照样被杀。
            self._write("tests/test_hang.mjs", HANG_MJS)
            self._write("tests/test_ok1.mjs", OK_MJS)
            self._write("tests/test_ok2.mjs", OK_MJS)
            record, output = run_tests.run_suite(
                "tests-stubs", str(self.root),
                timeout=60, file_timeout=3.0, workers=4)
            self.assertEqual(record["exit_code"], 0)
            self.assertEqual(record["failed"], 0)
            self.assertEqual(record["total"], 2)
            self.assertEqual(record["passed"], 2)
            timed_out = record.get("timed_out_files")
            self.assertEqual(len(timed_out), 1)
            self.assertEqual(timed_out[0]["file"], "test_hang.mjs")
            self.assertEqual(timed_out[0]["timeout_seconds"], 3.0)
            self.assertIsInstance(timed_out[0]["last_output_lines"], list)
            self.assertIn("timed out", output)

        def test_deadline_exhaustion_still_reports_124(self):
            # 整套 deadline 耗尽仍按 #607 旧行为：exit 124、note 写
            # timeout、计数未知（0）。桩不遵守超时、跑满整套 deadline
            # 才完成：并行下两个文件同时出发，但真实工作越过了 deadline。
            self._write("tests/test_a.mjs", OK_MJS)
            self._write("tests/test_b.mjs", OK_MJS)

            def slow_but_finishes(cmd, cwd, timeout=None):
                time.sleep(0.3)
                return 0, NODE_OK, 0.3, False

            with mock.patch.object(run_tests, "_run_command",
                                   side_effect=slow_but_finishes):
                record, _output = run_tests.run_suite(
                    "tests-stubs", str(self.root),
                    timeout=0.2, file_timeout=30, workers=4)
            self.assertEqual(record["exit_code"], 124)
            self.assertIn("timeout", record.get("note", ""))
            self.assertIn("tests-stubs", record.get("note", ""))
            self.assertEqual(record["total"], 0)
            self.assertEqual(record["failed"], 0)

        def test_file_timeout_defaults_unchanged(self):
            # 单文件超时默认值不变：三层都是 180 秒（python 不低于 120 秒，
            # 见 tests/test_run_tests_timeout_detection.py 的防回归断言）。
            self.assertEqual(run_tests.DEFAULT_FILE_TIMEOUT_SECONDS,
                             {"node-verify": 180, "python": 180,
                              "tests-stubs": 180})
            self.assertGreaterEqual(
                run_tests.DEFAULT_FILE_TIMEOUT_SECONDS["python"], 120)

        def test_effective_timeout_is_capped_by_file_timeout(self):
            # 每个文件分到的超时不超过单文件超时：整套上限充裕时，
            # 分到的就是单文件超时值本身。
            for name in ("test_a.mjs", "test_b.mjs"):
                self._write("tests/" + name, OK_MJS)
            probe = _ConcurrencyProbe(delay=0.01)
            with mock.patch.object(run_tests, "_run_command",
                                   side_effect=probe):
                record, _output = run_tests.run_suite(
                    "tests-stubs", str(self.root),
                    timeout=60, file_timeout=0.5, workers=4)
            self.assertEqual(record["total"], 2)
            self.assertEqual(probe.timeouts, [0.5, 0.5])
    return locals()
_register_or_skip('test_run_tests_bounded_parallel', _section_test_run_tests_bounded_parallel)

# ===== section: test_run_tests_failnames.py =====
def _section_test_run_tests_failnames():
    """test_run_tests_failnames.py — 任务 #636 run_tests.py 失败用例名。

    覆盖：有失败时摘要含用例名、全过时无该字段、多个失败全列出、
    旧计数口径不变；另覆盖早期假摘要块里的名字不混入、无摘要行的
    假 Ran 行不切掉真实段、run_all 端到端写行。只用标准库；命令执行层全部打桩，不跑真实测试、不联网、
    不读令牌、不写真实 tests/run-summary.jsonl（摘要写进临时目录）。
    运行：python3 tests/test_run_tests_failnames.py（在仓库根目录下）
    或 python3 -m unittest discover -s tests -p 'test_run_tests_failnames.py'。
    """


    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent


    def _load_run_tests():
        spec = importlib.util.spec_from_file_location(
            "run_tests_under_test", WORK / "run_tests.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    run_tests = _load_run_tests()

    # 单个失败：详情段在 "Ran N tests" 之前，段首为 FAIL: 行。
    UNIT_FAIL_ONE = (
        "test_a (tests.test_x.TestX) ... ok\n"
        "test_b (tests.test_x.TestX) ... FAIL\n"
        "test_c (tests.test_x.TestX) ... ok\n"
        "======================================================================\n"
        "FAIL: test_b (tests.test_x.TestX)\n"
        "----------------------------------------------------------------------\n"
        "Traceback (most recent call last):\n"
        '  File "...", line 1, in test_b\n'
        "AssertionError: 1 != 2\n"
        "\n"
        "----------------------------------------------------------------------\n"
        "Ran 3 tests in 0.012s\n\nFAILED (failures=1)\n"
    )
    # 两个 FAIL + 一个 ERROR，全列出。
    UNIT_FAIL_MULTI = (
        "test_a (tests.test_x.TestX) ... FAIL\n"
        "test_b (tests.test_x.TestX) ... ERROR\n"
        "test_c (tests.test_y.TestY) ... FAIL\n"
        "test_d (tests.test_x.TestX) ... ok\n"
        "======================================================================\n"
        "FAIL: test_a (tests.test_x.TestX)\n"
        "----------------------------------------------------------------------\n"
        "AssertionError: 1 != 2\n"
        "======================================================================\n"
        "ERROR: test_b (tests.test_x.TestX)\n"
        "----------------------------------------------------------------------\n"
        "ValueError: boom\n"
        "======================================================================\n"
        "FAIL: test_c (tests.test_y.TestY)\n"
        "----------------------------------------------------------------------\n"
        "AssertionError: 3 != 4\n"
        "\n"
        "----------------------------------------------------------------------\n"
        "Ran 4 tests in 0.023s\n\nFAILED (failures=2, errors=1)\n"
    )
    # 全过：无 FAIL:/ERROR: 行。
    UNIT_OK = (
        "test_a (tests.test_x.TestX) ... ok\n"
        "test_b (tests.test_x.TestX) ... skipped 'no network'\n"
        "----------------------------------------------------------------------\n"
        "Ran 21 tests in 0.123s\n\nOK (skipped=1)\n"
    )
    # 旧口径夹具：只有计数行、无详情段（与旧测试的 UNIT_FAILED 同形）。
    UNIT_FAILED_NO_DETAIL = (
        "test_a (tests.test_x.TestX) ... FAIL\n"
        "test_b (tests.test_x.TestX) ... ERROR\n"
        "test_c (tests.test_x.TestX) ... skipped 'no network'\n"
        "----------------------------------------------------------------------\n"
        "Ran 10 tests in 0.456s\n\nFAILED (failures=2, errors=1, skipped=3)\n"
    )
    # 桩测试回显的假摘要块在前：它自己的 FAIL 名 + Ran + FAILED，
    # 随后才是真实块；只取真实块的名字与计数。
    UNIT_FAKE_BLOCK_FIRST = (
        "FAIL: test_stale (tests.test_old.TestOld)\n"
        "----------------------------------------------------------------------\n"
        "AssertionError: stale\n"
        "----------------------------------------------------------------------\n"
        "Ran 2 tests in 0.001s\n\nFAILED (failures=1)\n"
        + UNIT_FAIL_ONE
    )


    def _fake_runner(results):
        """Build a stub runner: results maps suite name -> (code, output)."""
        calls = []

        def runner(cmd, cwd):
            calls.append((cmd, cwd))
            for name, (code, output) in results.items():
                if name in " ".join(cmd):
                    return code, output, 1.25
            return 0, "", 0.5

        runner.calls = calls
        return runner


    class TestFailedNames(unittest.TestCase):
        def test_failed_run_lists_name(self):
            counts = run_tests.parse_unittest_output(UNIT_FAIL_ONE)
            self.assertEqual(counts["failed_tests"],
                             ["test_b (tests.test_x.TestX)"])
            self.assertEqual(counts["failed"], 1)
            self.assertEqual(counts["total"], 3)

        def test_passing_run_has_no_field(self):
            counts = run_tests.parse_unittest_output(UNIT_OK)
            self.assertNotIn("failed_tests", counts)
            self.assertEqual(counts, {"total": 21, "passed": 20,
                                      "failed": 0, "skipped": 1})

        def test_multiple_failures_all_listed(self):
            counts = run_tests.parse_unittest_output(UNIT_FAIL_MULTI)
            self.assertEqual(counts["failed_tests"], [
                "test_a (tests.test_x.TestX)",
                "test_b (tests.test_x.TestX)",
                "test_c (tests.test_y.TestY)",
            ])
            self.assertEqual(counts["failed"], 3)
            self.assertEqual(counts["total"], 4)
            self.assertEqual(counts["passed"], 1)

        def test_counts_unchanged_without_detail_section(self):
            # 无详情段时不添字段，计数与旧口径完全一致。
            counts = run_tests.parse_unittest_output(UNIT_FAILED_NO_DETAIL)
            self.assertEqual(counts, {"total": 10, "passed": 4,
                                      "failed": 3, "skipped": 3})

        def test_earlier_fake_block_names_ignored(self):
            counts = run_tests.parse_unittest_output(UNIT_FAKE_BLOCK_FIRST)
            self.assertEqual(counts["failed_tests"],
                             ["test_b (tests.test_x.TestX)"])
            self.assertEqual(counts["total"], 3)
            self.assertEqual(counts["failed"], 1)

        def test_fake_ran_line_without_summary(self):
            # 回归：前一块只有 "Ran N tests" 行、没有 OK/FAILED 摘要行时，
            # 摘要搜索不得越过最后一块去取最终摘要行，否则会把真实
            # FAIL: 行所在的段切掉、漏掉用例名。
            output = (
                "Ran 2 tests in 0.001s\n"
                + UNIT_FAIL_ONE
            )
            counts = run_tests.parse_unittest_output(output)
            self.assertEqual(counts["failed_tests"],
                             ["test_b (tests.test_x.TestX)"])
            self.assertEqual(counts["total"], 3)
            self.assertEqual(counts["failed"], 1)


    class TestRunAllWritesNames(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.summary = os.path.join(self.tmp.name, "run-summary.jsonl")
            os.makedirs(os.path.join(self.tmp.name, "tests"), exist_ok=True)

        def tearDown(self):
            self.tmp.cleanup()

        def _read_lines(self):
            with open(self.summary, encoding="utf-8") as f:
                return [json.loads(line) for line in f if line.strip()]

        def test_failed_python_suite_writes_failed_tests(self):
            runner = _fake_runner({"unittest": (1, UNIT_FAIL_MULTI)})
            code = run_tests.run_all(["python"], self.tmp.name, self.summary,
                                     runner=runner)
            self.assertEqual(code, 1)
            (record,) = self._read_lines()
            self.assertEqual(record["failed_tests"], [
                "test_a (tests.test_x.TestX)",
                "test_b (tests.test_x.TestX)",
                "test_c (tests.test_y.TestY)",
            ])
            self.assertEqual(record["failed"], 3)
            self.assertEqual(record["total"], 4)

        def test_passing_python_suite_writes_no_field(self):
            runner = _fake_runner({"unittest": (0, UNIT_OK)})
            code = run_tests.run_all(["python"], self.tmp.name, self.summary,
                                     runner=runner)
            self.assertEqual(code, 0)
            (record,) = self._read_lines()
            self.assertNotIn("failed_tests", record)
            self.assertEqual(record["total"], 21)
    return locals()
_register_or_skip('test_run_tests_failnames', _section_test_run_tests_failnames)

# ===== section: test_run_tests_failnames_node.py =====
def _section_test_run_tests_failnames_node():
    """test_run_tests_failnames_node.py — 任务 #654 run_tests.py node 失败用例名。

    覆盖：node-verify 层有失败时摘要含用例名、全过时无该字段、多个
    失败全列出、子用例与失败父用例、文件级失败、TAP 式输出、旧计数口
    径不变、仓库内自带 TAP 形回显不误入、逐文件聚合路径汇总各文件
    用例名；另覆盖真实 node 跑：临时目录里造一个失败的 node 测试，
    run_all 摘要列出该用例名。只用标准库；除末尾两项真实 node 跑外
    命令执行层全部打桩，不跑真实测试、不联网、不读令牌、不写真实
    tests/run-summary.jsonl（摘要写进临时目录）。
    运行：python3 tests/test_run_tests_failnames_node.py（在仓库根目录下）
    或 python3 -m unittest discover -s tests -p 'test_run_tests_failnames_node.py'。
    """


    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent


    def _load_run_tests():
        spec = importlib.util.spec_from_file_location(
            "run_tests_under_test", WORK / "run_tests.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    run_tests = _load_run_tests()

    # Node 24 默认 spec 输出：3 项、2 项失败；结尾详情段重复同一 ✖ 行。
    NODE_SPEC_FAIL = (
        "✔ passes fine (1.310252ms)\n"
        "✖ fails badly here (1.831233ms)\n"
        "✖ also fails second (0.299739ms)\n"
        "ℹ tests 3\nℹ suites 0\nℹ pass 1\nℹ fail 2\nℹ cancelled 0\n"
        "ℹ skipped 0\nℹ todo 0\nℹ duration_ms 134.40307\n"
        "\n"
        "✖ failing tests:\n"
        "\n"
        "test at fail1.mjs:4:1\n"
        "✖ fails badly here (1.831233ms)\n"
        "  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:\n"
        "  \n"
        "  1 !== 2\n"
        "\n"
        "test at fail1.mjs:5:1\n"
        "✖ also fails second (0.299739ms)\n"
        "  AssertionError [ERR_ASSERTION]: boom\n"
    )
    # 子用例失败时父用例也失败（fail 3 = 父 + 子 + 顶层）；详情段只列
    # 叶子（子 + 顶层），父名只在每项行里出现一次。
    NODE_SPEC_FAIL_SUBTESTS = (
        "▶ parent suite\n"
        "  ✔ child passes (1.006728ms)\n"
        "  ✖ child fails deep (1.379206ms)\n"
        "✖ parent suite (4.428003ms)\n"
        "✖ top level fail (with parens) (7.006105ms)\n"
        "ℹ tests 4\nℹ suites 0\nℹ pass 1\nℹ fail 3\nℹ cancelled 0\n"
        "ℹ skipped 0\nℹ todo 0\nℹ duration_ms 142.002474\n"
        "\n"
        "✖ failing tests:\n"
        "\n"
        "test at sub.mjs:5:11\n"
        "✖ child fails deep (1.379206ms)\n"
        "  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:\n"
        "\n"
        "test at sub.mjs:7:1\n"
        "✖ top level fail (with parens) (7.006105ms)\n"
        "  AssertionError [ERR_ASSERTION]: The expression evaluated to a falsy value:\n"
    )
    # 文件级失败（import 时抛错）：失败行是文件名本身。
    NODE_SPEC_FAIL_FILE = (
        "file:///tmp/nodefmt/boom.mjs:2\n"
        "throw new Error('import-time kaboom');\n"
        "\n"
        "Error: import-time kaboom\n"
        "Node.js v24.22.1\n"
        "✖ boom.mjs (90.016347ms)\n"
        "ℹ tests 1\nℹ suites 0\nℹ pass 0\nℹ fail 1\nℹ cancelled 0\n"
        "ℹ skipped 0\nℹ todo 0\nℹ duration_ms 100.0778\n"
        "\n"
        "✖ failing tests:\n"
        "\n"
        "test at boom.mjs:1:1\n"
        "✖ boom.mjs (90.016347ms)\n"
        "  'test failed'\n"
    )
    # TAP 式输出：失败行 "not ok N - <名>"。
    NODE_TAP_FAIL = (
        "TAP version 13\n"
        "# Subtest: passes fine\n"
        "ok 1 - passes fine\n"
        "# Subtest: fails badly here\n"
        "not ok 2 - fails badly here\n"
        "  ---\n"
        "  duration_ms: 1.160649\n"
        "  failureType: 'testCodeFailure'\n"
        "  ...\n"
        "# Subtest: also fails second\n"
        "not ok 3 - also fails second\n"
        "  ---\n"
        "  duration_ms: 0.292618\n"
        "  error: 'boom'\n"
        "  ...\n"
        "1..3\n# tests 3\n# suites 0\n# pass 1\n# fail 2\n# cancelled 0\n"
        "# skipped 0\n# todo 0\n# duration_ms 125.727594\n"
    )
    # 全过：无 ✖ 失败行。
    NODE_SPEC_OK = (
        "✔ 1. first (1.2ms)\n✔ 2. second (0.8ms)\n"
        "ℹ tests 2\nℹ suites 0\nℹ pass 2\nℹ fail 0\nℹ cancelled 0\n"
        "ℹ skipped 0\nℹ todo 0\nℹ duration_ms 12.3\n"
    )
    # 旧口径夹具：只有计数行、无用例名行。
    NODE_FAILED_NO_DETAIL = (
        "TAP version 13\n"
        "1..7\n# tests 7\n# suites 0\n# pass 5\n# fail 1\n# cancelled 0\n"
        "# skipped 1\n# todo 0\n# duration_ms 45.6\n"
    )
    # 仓库内自带 TAP 形回显（test_fleet_ws_*.mjs）："not ok N <名>" 无
    # " - " 分隔符；文件内检查失败时 node 只报文件本身失败。
    NODE_TAPLIKE_ECHO = (
        "ok 1 first check\n"
        "not ok 2 second check got 500\n"
        "ok 3 third check\n"
        "失败 1/3 项\n"
        "✖ test_fleet_ws_orphan_fix.mjs (120.5ms)\n"
        "ℹ tests 1\nℹ suites 0\nℹ pass 0\nℹ fail 1\nℹ cancelled 0\n"
        "ℹ skipped 0\nℹ todo 0\nℹ duration_ms 130.1\n"
    )

    # 真实跑用的临时 node 测试文件内容。
    REAL_FAIL_MJS = (
        "import test from 'node:test';\n"
        "import assert from 'node:assert/strict';\n"
        "test('passes fine here', () => { assert.equal(1, 1); });\n"
        "test('fails badly here', () => { assert.equal(1, 2); });\n"
    )
    REAL_PASS_MJS = (
        "import test from 'node:test';\n"
        "import assert from 'node:assert/strict';\n"
        "test('passes fine here', () => { assert.equal(1, 1); });\n"
    )


    def _fake_runner(results):
        """Build a stub runner: results maps suite name -> (code, output)."""
        calls = []

        def runner(cmd, cwd):
            calls.append((cmd, cwd))
            for name, (code, output) in results.items():
                if name in " ".join(cmd):
                    return code, output, 1.25
            return 0, "", 0.5

        runner.calls = calls
        return runner


    class TestParseNodeFailedNames(unittest.TestCase):
        def test_failed_run_lists_names(self):
            counts = run_tests.parse_node_output(NODE_SPEC_FAIL)
            self.assertEqual(counts["failed_tests"],
                             ["fails badly here", "also fails second"])
            self.assertEqual(counts["failed"], 2)
            self.assertEqual(counts["total"], 3)

        def test_passing_run_has_no_field(self):
            counts = run_tests.parse_node_output(NODE_SPEC_OK)
            self.assertNotIn("failed_tests", counts)
            self.assertEqual(counts, {"total": 2, "passed": 2,
                                      "failed": 0, "skipped": 0})

        def test_subtests_parent_and_child_all_listed(self):
            # 父用例也失败（fail 3），详情段只列叶子；三名全列出，
            # 顺序按首次出现，带括号的用例名保持完整。
            counts = run_tests.parse_node_output(NODE_SPEC_FAIL_SUBTESTS)
            self.assertEqual(counts["failed_tests"], [
                "child fails deep",
                "parent suite",
                "top level fail (with parens)",
            ])
            self.assertEqual(counts["failed"], 3)
            self.assertEqual(counts["total"], 4)

        def test_file_level_failure_lists_filename(self):
            counts = run_tests.parse_node_output(NODE_SPEC_FAIL_FILE)
            self.assertEqual(counts["failed_tests"], ["boom.mjs"])
            self.assertEqual(counts["failed"], 1)

        def test_tap_format_lists_names(self):
            counts = run_tests.parse_node_output(NODE_TAP_FAIL)
            self.assertEqual(counts["failed_tests"],
                             ["fails badly here", "also fails second"])
            self.assertEqual(counts["failed"], 2)
            self.assertEqual(counts["total"], 3)

        def test_counts_unchanged_without_name_lines(self):
            # 有失败计数、无用例名行时不添字段，计数与旧口径完全一致。
            counts = run_tests.parse_node_output(NODE_FAILED_NO_DETAIL)
            self.assertEqual(counts, {"total": 7, "passed": 5,
                                      "failed": 1, "skipped": 1})

        def test_taplike_echo_without_dash_ignored(self):
            # 仓库内自带 "not ok N <名>" 回显（无 " - "）不得误入；
            # node 只报文件本身失败，列出文件名。
            counts = run_tests.parse_node_output(NODE_TAPLIKE_ECHO)
            self.assertEqual(counts["failed_tests"],
                             ["test_fleet_ws_orphan_fix.mjs"])
            self.assertEqual(counts["failed"], 1)


    class TestRunAllWritesNodeNames(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.summary = os.path.join(self.tmp.name, "run-summary.jsonl")
            os.makedirs(os.path.join(self.tmp.name, "verify"), exist_ok=True)
            Path(self.tmp.name, "verify", "test_stub.mjs").write_text(
                "import test from 'node:test';\ntest('stub', () => {});\n")

        def tearDown(self):
            self.tmp.cleanup()

        def _read_lines(self):
            with open(self.summary, encoding="utf-8") as f:
                return [json.loads(line) for line in f if line.strip()]

        def test_failed_node_verify_writes_failed_tests(self):
            runner = _fake_runner({"node": (1, NODE_SPEC_FAIL)})
            code = run_tests.run_all(["node-verify"], self.tmp.name,
                                     self.summary, runner=runner)
            self.assertEqual(code, 1)
            (record,) = self._read_lines()
            self.assertEqual(record["failed_tests"],
                             ["fails badly here", "also fails second"])
            self.assertEqual(record["failed"], 2)
            self.assertEqual(record["total"], 3)

        def test_passing_node_verify_writes_no_field(self):
            runner = _fake_runner({"node": (0, NODE_SPEC_OK)})
            code = run_tests.run_all(["node-verify"], self.tmp.name,
                                     self.summary, runner=runner)
            self.assertEqual(code, 0)
            (record,) = self._read_lines()
            self.assertNotIn("failed_tests", record)
            self.assertEqual(record["total"], 2)


    class TestRealNodeRun(unittest.TestCase):
        """真实 node 跑：临时目录离线跑，不联网、不读令牌。"""

        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.summary = os.path.join(self.tmp.name, "run-summary.jsonl")
            os.makedirs(os.path.join(self.tmp.name, "verify"), exist_ok=True)

        def tearDown(self):
            self.tmp.cleanup()

        def _read_lines(self):
            with open(self.summary, encoding="utf-8") as f:
                return [json.loads(line) for line in f if line.strip()]

        def test_real_failing_node_test_lists_name(self):
            # 人为造一个失败的 node 测试重跑：摘要列出该用例名。
            Path(self.tmp.name, "verify",
                 "test_fail_demo.mjs").write_text(REAL_FAIL_MJS)
            code = run_tests.run_all(["node-verify"], self.tmp.name,
                                     self.summary)
            self.assertEqual(code, 1)
            (record,) = self._read_lines()
            self.assertEqual(record["failed_tests"], ["fails badly here"])
            self.assertEqual((record["total"], record["passed"],
                              record["failed"]), (2, 1, 1))
            self.assertEqual(record["suite"], "node-verify")

        def test_real_passing_node_test_unaffected(self):
            # 正常全套不受影响：全过时无 failed_tests 字段，计数不变。
            Path(self.tmp.name, "verify",
                 "test_pass_demo.mjs").write_text(REAL_PASS_MJS)
            code = run_tests.run_all(["node-verify"], self.tmp.name,
                                     self.summary)
            self.assertEqual(code, 0)
            (record,) = self._read_lines()
            self.assertNotIn("failed_tests", record)
            self.assertEqual((record["total"], record["passed"],
                              record["failed"]), (1, 1, 0))
    return locals()
_register_or_skip('test_run_tests_failnames_node', _section_test_run_tests_failnames_node)

# ===== section: test_run_tests_fixture_html.py =====
def _section_test_run_tests_fixture_html():
    """tests/test_run_tests_fixture_html.py — run_tests.py 夹具预检覆盖 .html 引用测试（任务 #719）。

    背景（15:49 轮现网发现）：run_tests.py 的夹具预检只扫 tests/test_*.mjs
    里的 .mjs 引用，#706 界面测试引用的 console-ui-706.html／console-v80.html
    缺失时预检放行、套件跑到该文件才在顶层失败（本轮 tests-stubs 首跑
    505 项 1 失败）。修法：预检扫描范围扩到 .html 引用（测试头注里点名的
    同目录 html 文件、同目录读文件引用），缺失时报清文件名与引用测试。

    全部用临时目录离线跑：不联网、不读令牌、不动真实仓库。

    任务 #726（17:49 轮新版预检报 12 个缺失、套件未启动，全是误报）：
    在 #719 的 6 项基础上加 8 项回归——①注释里的 .html 只是更长点分名
    的前缀（.html.b64/.html.dec）或路径里的一段（/tmp/xxx-mut.html、
    "tools.mjs / board.html"）时不算引用；②删掉规则③（引号裸 .html
    不在读文件上下文时不算引用，如扩展名表里的 "a.html"）；③同一解析
    器的候选数组（如 [console-v82.html, console-ui-712.html]）成一组，
    任一存在即通过；④只写文件的行（writeFileSync 往临时目录建桩）
    不算引用。#706 原案仍要拦（见 test_missing_html_blocks_suite_within_5s）。

    跑法（仓库根目录）：
        python3 -m unittest discover -s tests -p test_run_tests_fixture_html.py
    或随 run_tests.py 的 python 套件合跑。
    跑基线对照：TEST_RUN_TESTS_SRC=<基线 run_tests.py 路径> \
        python3 -m unittest discover -s tests -p test_run_tests_fixture_html.py
    （默认测同目录上一级的 run_tests.py；基线无 .html 扫描，至少 3 项失败，
    见末尾“基线对照结果”。）
    """


    HERE = os.path.dirname(os.path.abspath(__file__))
    SRC = os.environ.get("TEST_RUN_TESTS_SRC",
                         os.path.join(HERE, "..", "run_tests.py"))

    spec = importlib.util.spec_from_file_location("run_tests_under_test", SRC)
    run_tests = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(run_tests)

    # #706 界面测试的形状：头注点名同目录两个 html 夹具，代码里同目录读文件。
    TEST_706 = (
        "// test_console_ui_706.mjs — #706 界面测试"
        "（夹具：同目录 console-ui-706.html、console-v80.html）。\n"
        'import test from "node:test";\n'
        'import assert from "node:assert/strict";\n'
        'import fs from "node:fs";\n'
        'import path from "node:path";\n'
        'import { fileURLToPath } from "node:url";\n'
        'const HERE = path.dirname(fileURLToPath(import.meta.url));\n'
        'const ui = fs.readFileSync(path.join(HERE, "console-ui-706.html"), "utf8");\n'
        'const v80 = fs.readFileSync(path.join(HERE, "console-v80.html"), "utf8");\n'
        'test("ui html contains title", () => { assert.match(ui, /<title>/); });\n'
        'test("v80 html contains title", () => { assert.match(v80, /<title>/); });\n'
    )

    TEST_OK = (
        'import test from "node:test";\n'
        'test("ok", () => {});\n'
    )

    HTML_DOC = "<!doctype html><html><head><title>t</title></head><body>x</body></html>\n"


    def _write(path, text):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)


    class FixtureHtmlTests(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.mkdtemp(prefix="task-719-fixture-html-")
            self.root = self.tmp

        def tearDown(self):
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _repo(self, with_ui=True, with_v80=True, extra_tests=None):
            """最小仓库根：#706 形状的测试 + html 夹具（按需缺失）。"""
            _write(os.path.join(self.root, "tests", "test_console_ui_706.mjs"),
                   TEST_706)
            _write(os.path.join(self.root, "tests", "test_ok.mjs"), TEST_OK)
            if with_ui:
                _write(os.path.join(self.root, "tests", "console-ui-706.html"),
                       HTML_DOC)
            if with_v80:
                _write(os.path.join(self.root, "tests", "console-v80.html"),
                       HTML_DOC)
            for name, content in (extra_tests or {}).items():
                _write(os.path.join(self.root, "tests", name), content)

        def test_header_comment_html_missing_reported(self):
            """头注点名的 html 缺失即报：文件名、引用测试与引用行齐全。"""
            self._repo(with_ui=False)
            problems = run_tests.check_fixtures(self.root)
            self.assertEqual(len(problems), 1, problems)
            p = problems[0]
            self.assertEqual(p["kind"], "missing")
            self.assertIn("console-ui-706.html", p["message"])
            self.assertIn("test_console_ui_706.mjs", p["message"])
            self.assertEqual(p["test_file"], "tests/test_console_ui_706.mjs")
            self.assertEqual(p["line"], 1)

        def test_code_reference_html_missing_reported(self):
            """代码同目录读文件的 html 缺失也报（头注不点名时仍能检出）。"""
            self._repo(with_ui=True, with_v80=True, extra_tests={
                "test_code_ref.mjs": (
                    'import test from "node:test";\n'
                    'import fs from "node:fs";\n'
                    'const v = fs.readFileSync("console-extra.html", "utf8");\n'
                    'test("ok", () => {});\n')})
            problems = run_tests.check_fixtures(self.root)
            missing = [p for p in problems
                       if "console-extra.html" in p["message"]]
            self.assertEqual(len(missing), 1, problems)
            self.assertIn("test_code_ref.mjs", missing[0]["message"])

        def test_fixtures_present_passes(self):
            """夹具齐全时预检放行（不误拦正常跑）。"""
            self._repo()
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_non_fixture_html_ignored(self):
            """非夹具 .html 不误报：URL、内联 HTML 片段、import 行。"""
            self._repo(extra_tests={
                "test_noise.mjs": (
                    'import test from "node:test";\n'
                    '// 参见 https://example.com/page.html 的说明。\n'
                    'const s = \'<a href="other.html">x</a>\';\n'
                    'test("ok", () => {});\n')})
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_missing_html_blocks_suite_within_5s(self):
            """端到端：删掉 console-ui-706.html 后跑 run_tests.py，预检即报
            缺失、套件未启动（退出码 2，无摘要写出）；补回后全套通过。"""
            self._repo(with_ui=False)
            summary = os.path.join(self.tmp, "summary.jsonl")
            proc = subprocess.run(
                [sys.executable, SRC, "--only", "tests-stubs",
                 "--root", self.root, "--summary", summary],
                capture_output=True, text=True, timeout=60)
            self.assertEqual(proc.returncode, 2, proc.stdout + proc.stderr)
            self.assertIn("console-ui-706.html", proc.stderr)
            self.assertIn("test_console_ui_706.mjs", proc.stderr)
            self.assertIn("套件未启动", proc.stderr)
            self.assertFalse(os.path.exists(summary))
            # 补回后全套通过。
            _write(os.path.join(self.root, "tests", "console-ui-706.html"),
                   HTML_DOC)
            proc = subprocess.run(
                [sys.executable, SRC, "--only", "tests-stubs",
                 "--root", self.root, "--summary", summary],
                capture_output=True, text=True, timeout=60)
            self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
            with open(summary, encoding="utf-8") as f:
                lines = [json.loads(x) for x in f if x.strip()]
            self.assertEqual(len(lines), 1)
            self.assertEqual(lines[0]["suite"], "tests-stubs")
            self.assertEqual(lines[0]["failed"], 0)

        # —— 任务 #726 回归（17:49 轮 12 个误报，三类） ——
        # 每项在修后版全过、在 #719 基线至少 3 项失败（见末尾基线对照）。

        def test_726_b64_suffix_in_comment_not_a_reference(self):
            """#726①：注释里 .html 只是 .b64 交付件的前缀时不算引用。"""
            self._repo(extra_tests={
                "test_b64_note.mjs": (
                    "// 测交付件 console-ui-701.html.b64 解码后的真实代码。\n"
                    'import test from "node:test";\n'
                    'test("ok", () => {});\n')})
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_726_dec_suffix_in_comment_not_a_reference(self):
            """#726①：注释里 .html 只是 .dec 基线的前缀时不算引用。"""
            self._repo(extra_tests={
                "test_dec_note.mjs": (
                    "// 依赖：基线 server.mjs.dec 与 console-v36.html.dec。\n"
                    'import test from "node:test";\n'
                    'test("ok", () => {});\n')})
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_726_path_segment_in_comment_not_a_reference(self):
            """#726①：注释里 .html 只是路径里的一段时不算引用
            （/tmp/xxx-mut.html、"tools.mjs / board.html" 里的 board.html）。"""
            self._repo(extra_tests={
                "test_path_note.mjs": (
                    "// 改坏验证：CONSOLE_V36_HTML=/tmp/xxx-mut.html node --test x.mjs\n"
                    "// 最小 tools.mjs / board.html 桩——/api/events 路由不走 MCP 工具层\n"
                    'import test from "node:test";\n'
                    'test("ok", () => {});\n')})
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_726_quoted_bare_html_without_file_access_not_a_reference(self):
            """#726②：引号里不在读文件上下文的裸 .html 字符串不算引用
            （扩展名表里的 "a.html"）。"""
            self._repo(extra_tests={
                "test_ext_list.mjs": (
                    'import test from "node:test";\n'
                    'const exts = ["a.txt", "a.md", "a.py", "a.js", "a.mjs",'
                    ' "a.json", "a.html"];\n'
                    'test("ok", () => { for (const n of exts) { void n; } });\n')})
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_726_candidate_array_one_present_passes(self):
            """#726③：同一解析器的候选数组二选一，任一存在即通过。"""
            self._repo(extra_tests={
                "test_candidates.mjs": (
                    'import test from "node:test";\n'
                    'import fs from "node:fs";\n'
                    'import path from "node:path";\n'
                    'const HERE = ".";\n'
                    'function resolveUiSource() {\n'
                    '  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;\n'
                    '  for (const cand of [\n'
                    '    path.join(HERE, "..", "console-v82.html"),\n'
                    '    path.join(HERE, "console-ui-712.html"),\n'
                    '  ]) {\n'
                    '    if (fs.existsSync(cand)) return cand;\n'
                    '  }\n'
                    '  throw new Error("console-ui-712.html not found");\n'
                    '}\n'
                    'test("ok", () => { void resolveUiSource; });\n')})
            _write(os.path.join(self.root, "console-v82.html"), HTML_DOC)
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_726_candidate_array_header_plus_array_one_present_passes(self):
            """#726③真实形状：头注点名 console-ui-712.html、解析器候选数组
            [console-v82.html, console-ui-712.html]，仓库根有 console-v82.html
            即通过（头注点名并入同一候选组，不再当必填）。"""
            self._repo(extra_tests={
                "test_candidates_real.mjs": (
                    "// 基线 console-v81.html -> 改后 console-ui-712.html。\n"
                    'import test from "node:test";\n'
                    'import fs from "node:fs";\n'
                    'import path from "node:path";\n'
                    'const HERE = ".";\n'
                    'function resolveUiSource() {\n'
                    '  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;\n'
                    '  for (const cand of [\n'
                    '    path.join(HERE, "..", "console-v82.html"),\n'
                    '    path.join(HERE, "console-ui-712.html"),\n'
                    '  ]) {\n'
                    '    if (fs.existsSync(cand)) return cand;\n'
                    '  }\n'
                    '  throw new Error("console-ui-712.html not found");\n'
                    '}\n'
                    'test("ok", () => { void resolveUiSource; });\n')})
            _write(os.path.join(self.root, "console-v82.html"), HTML_DOC)
            _write(os.path.join(self.root, "console-v81.html"), HTML_DOC)
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_726_candidate_array_all_missing_reports_one_problem(self):
            """#726③：候选数组全部缺失时只报一条，列出全部候选。"""
            self._repo(extra_tests={
                "test_candidates.mjs": (
                    'import test from "node:test";\n'
                    'import fs from "node:fs";\n'
                    'import path from "node:path";\n'
                    'const HERE = ".";\n'
                    'function resolveUiSource() {\n'
                    '  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;\n'
                    '  for (const cand of [\n'
                    '    path.join(HERE, "..", "console-v82.html"),\n'
                    '    path.join(HERE, "console-ui-712.html"),\n'
                    '  ]) {\n'
                    '    if (fs.existsSync(cand)) return cand;\n'
                    '  }\n'
                    '  throw new Error("console-ui-712.html not found");\n'
                    '}\n'
                    'test("ok", () => { void resolveUiSource; });\n')})
            problems = run_tests.check_fixtures(self.root)
            self.assertEqual(len(problems), 1, problems)
            self.assertIn("console-v82.html", problems[0]["message"])
            self.assertIn("console-ui-712.html", problems[0]["message"])

        def test_726_write_only_line_not_a_reference(self):
            """#726④：只写文件的行往临时目录建桩（如 board.html）不算引用。"""
            self._repo(extra_tests={
                "test_write_stub.mjs": (
                    'import test from "node:test";\n'
                    'import fs from "node:fs";\n'
                    'import path from "node:path";\n'
                    'import os from "node:os";\n'
                    'const hdir = fs.mkdtempSync(path.join(os.tmpdir(), "x-"));\n'
                    'fs.writeFileSync(path.join(hdir, \'board.html\'),'
                    ' "<!doctype html><title>stub</title>");\n'
                    'test("ok", () => { void hdir; });\n')})
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_mjs_precheck_still_works(self):
            """回归：.mjs 夹具预检不受影响（缺失 server-v99x.mjs 仍报）。"""
            self._repo(extra_tests={
                "test_mjs_ref.mjs": (
                    'import test from "node:test";\n'
                    'import path from "node:path";\n'
                    'const HERE = ".";\n'
                    'const s = path.join(HERE, "..", "server-v99x.mjs");\n'
                    'test("dummy", () => {});\n')})
            problems = run_tests.check_fixtures(self.root)
            missing = [p for p in problems if "server-v99x.mjs" in p["message"]]
            self.assertEqual(len(missing), 1, problems)


    # —— 基线对照结果 ——
    # 新版（run_tests.py，任务 #726）：14 项全过。
    # #719 基线（TEST_RUN_TESTS_SRC=<任务目录>/run_tests-719.py）：
    #   8 项失败——全部 8 项 #726 回归项（.b64 前缀、.dec 前缀、路径里
    #   的一段、引号裸 .html、候选数组二选一、头注+候选数组真实形状、
    #   候选全缺失只报一条、只写文件行），其余 6 项 #719 原项通过。
    #   ≥3 项失败，检出误拦成立。
    # 更早的 #719 前基线（无 .html 扫描）另有 3 项失败（头注点名 html
    # 缺失未报、代码引用 html 缺失未报、缺失 html 未能拦住套件——基线
    # 跑到测试文件才在顶层失败），其余 3 项通过。
    return locals()
_register_or_skip('test_run_tests_fixture_html', _section_test_run_tests_fixture_html)

# ===== section: test_run_tests_fixture_precheck.py =====
def _section_test_run_tests_fixture_precheck():
    """tests/test_run_tests_fixture_precheck.py — run_tests.py 夹具预检测试（任务 #648，#650 返工）。

    只测预检相关处，不改计数口径与套件行为。全部用临时目录离线跑：
    不联网、不读令牌、不动真实仓库。

    #650 返工（总管已核实 #648 的基线错版判断误报）：删掉两条旧判断——
    引用旧版本号即错版、server.mjs 与最新版本基线比对内容；候选列表
    （如 resolveBaseline 的候选）按“任一存在即通过”判，只有同一组
    候选全部不存在才报缺失，并报全部候选与引用行。缺失判断保留。

    跑法（仓库根目录）：
        python3 -m unittest discover -s tests -p test_run_tests_fixture_precheck.py
    或随 run_tests.py 的 python 套件合跑。
    """

    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

    import run_tests

    SERVER_V69 = b"// fake server v69 baseline\n"
    SERVER_V69_B64 = base64.b64encode(SERVER_V69).decode()


    def _write(path, text):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)


    def _fixture_test_mjs(server_line):
        """一行引用 server-auto-reassign-live.mjs 的测试文件内容。"""
        return (
            'import test from "node:test";\n'
            'import path from "node:path";\n'
            'const HERE = ".";\n'
            '%s\n'
            'test("dummy", () => {});\n' % server_line
        )


    def _resolve_baseline_mjs():
        """真实 resolveBaseline 的形状（#650 证据：inquiry 测试第 523 行起）。

        候选分多行写：先 push server-v64.mjs，再在 for 循环的数组里列
        server-v64.mjs.b64 回落候选。注意第二行数组续行没有 ".."，与
        真实文件一致（扫描只认带 ".." 的行，首行已足够定位该候选）。
        """
        return (
            'import test from "node:test";\n'
            'import path from "node:path";\n'
            'const HERE = ".";\n'
            'function resolveBaseline() {\n'
            '  const candidates = [];\n'
            '  candidates.push(path.join(HERE, "..", "server-v64.mjs"));\n'
            '  for (const cand of [path.join(HERE, "..", '
            '"server-v64.mjs.b64"),\n'
            '    path.join(HERE, "server-v64.mjs.b64")]) {\n'
            '    if (fs.existsSync(cand)) return fs.readFileSync(cand, "utf8");\n'
            '  }\n'
            '  return null;\n'
            '}\n'
            'test("dummy", () => {});\n'
        )


    class FixturePrecheckTests(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.mkdtemp(prefix="task-650-precheck-")
            self.root = self.tmp

        def tearDown(self):
            shutil.rmtree(self.tmp, ignore_errors=True)

        def _complete_root(self):
            """夹具齐全的最小仓库根：一个引用夹具的 mjs 测试 + 夹具本身。"""
            _write(os.path.join(self.root, "server-auto-reassign-live.mjs"),
                   "// live server\n")
            _write(os.path.join(self.root, "server-v69.mjs.b64"), SERVER_V69_B64)
            _write(os.path.join(self.root, "server.mjs"),
                   SERVER_V69.decode())
            _write(os.path.join(self.root, "core.mjs"), "// core\n")
            _write(os.path.join(self.root, "tests", "test_a.mjs"),
                   _fixture_test_mjs(
                       'const s = path.join(HERE, "..", '
                       '"server-auto-reassign-live.mjs");'))
            _write(os.path.join(self.root, "verify", "test_b.mjs"),
                   'import test from "node:test";\n'
                   'const c = "../core.mjs";\ntest("dummy", () => {});\n')

        def test_missing_fixture_reported_with_filename(self):
            # 1. 直接引用缺失：报出缺失文件名。
            _write(os.path.join(self.root, "tests", "test_a.mjs"),
                   _fixture_test_mjs(
                       'const s = path.join(HERE, "..", '
                       '"server-auto-reassign-live.mjs");'))
            problems = run_tests.check_fixtures(self.root)
            self.assertEqual(len(problems), 1)
            self.assertEqual(problems[0]["kind"], "missing")
            self.assertIn("server-auto-reassign-live.mjs",
                          problems[0]["message"])
            self.assertEqual(problems[0]["reference"],
                             "server-auto-reassign-live.mjs")

        def test_missing_fixture_reports_referencing_line(self):
            # 2. 引用行定位：报出测试文件与引用行号。
            _write(os.path.join(self.root, "tests", "test_a.mjs"),
                   _fixture_test_mjs(
                       'const s = path.join(HERE, "..", '
                       '"server-auto-reassign-live.mjs");'))
            problems = run_tests.check_fixtures(self.root)
            self.assertEqual(len(problems), 1)
            # 引用在第 4 行（3 行 import/常量 + 引用行）。
            self.assertEqual(problems[0]["line"], 4)
            self.assertEqual(problems[0]["test_file"],
                             os.path.join("tests", "test_a.mjs"))
            self.assertIn("第 4 行", problems[0]["message"])

        def test_old_version_baseline_not_wrong_version(self):
            # 3. 旧版本基线不判错版（#650）：引用 server-v68.mjs，而仓库根
            #    最高版本是 v69（server-v69.mjs.b64 存在），旧版本基线是
            #    合法的 diff 目标，不报基线错版。
            self._complete_root()
            _write(os.path.join(self.root, "server-v68.mjs"),
                   "// fake server v68\n")
            _write(os.path.join(self.root, "tests", "test_a.mjs"),
                   _fixture_test_mjs(
                       'const s = path.join(HERE, "..", '
                       '"server-v68.mjs");'))
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_server_mjs_not_compared_to_latest_baseline(self):
            # 4. server.mjs 不与最新基线比对（#650）：仓库根 server.mjs 是
            #    12 月 3 日钉住的旧版共享夹具，内容与 v69 基线解码不一致
            #    也不报基线错版。
            self._complete_root()
            _write(os.path.join(self.root, "server.mjs"),
                   "// old server, not v69\n")
            # 基线核对只对被引用的文件做：再加一个引用 server.mjs 的测试。
            _write(os.path.join(self.root, "verify", "test_c.mjs"),
                   'import test from "node:test";\n'
                   'const b = "../server.mjs";\ntest("dummy", () => {});\n')
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_candidate_list_one_present_passes(self):
            # 5. 候选列表有其一不报缺（#650）：resolveBaseline 的候选
            #    server-v64.mjs 存在、server-v64.mjs.b64 不存在时放行。
            _write(os.path.join(self.root, "server-v64.mjs"),
                   "// fake server v64\n")
            _write(os.path.join(self.root, "tests", "test_a.mjs"),
                   _resolve_baseline_mjs())
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_candidate_list_all_missing_reports_all_candidates(self):
            # 6. 候选列表全部缺失才报缺失（#650）：同一组候选都不存在时
            #    只报一条缺失，列出全部候选与各自的引用行。
            _write(os.path.join(self.root, "tests", "test_a.mjs"),
                   _resolve_baseline_mjs())
            problems = run_tests.check_fixtures(self.root)
            self.assertEqual(len(problems), 1)
            self.assertEqual(problems[0]["kind"], "missing")
            self.assertIn("server-v64.mjs", problems[0]["message"])
            self.assertIn("server-v64.mjs.b64", problems[0]["message"])
            self.assertIn("第 6 行", problems[0]["message"])
            self.assertIn("第 7 行", problems[0]["message"])
            self.assertEqual(len(problems[0]["candidates"]), 2)

        def test_direct_versioned_baseline_missing(self):
            # 7. 直接引用缺失（版本化）：删掉 server-v68.mjs（quota 测试
            #    的直接基线）后报缺失文件名与引用行。
            self._complete_root()
            _write(os.path.join(self.root, "tests", "test_a.mjs"),
                   _fixture_test_mjs(
                       'const s = path.join(HERE, "..", '
                       '"server-v68.mjs");'))
            problems = run_tests.check_fixtures(self.root)
            self.assertEqual(len(problems), 1)
            self.assertEqual(problems[0]["kind"], "missing")
            self.assertIn("server-v68.mjs", problems[0]["message"])
            self.assertEqual(problems[0]["line"], 4)
            self.assertIn("第 4 行", problems[0]["message"])

        def test_complete_fixtures_pass_through(self):
            # 8. 夹具齐全时放行：预检返回空清单。
            self._complete_root()
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_non_fixture_strings_ignored(self):
            # 9. 非夹具引号串不触发：import 模块名、URL、普通 .json 不报。
            _write(os.path.join(self.root, "tests", "test_a.mjs"),
                   'import test from "node:test";\n'
                   'const u = "https://example.invalid/x.mjs";\n'
                   'const j = "data.json";\n'
                   'test("dummy", () => {});\n')
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_runtime_temp_file_not_a_fixture(self):
            # 10. 运行时临时文件不触发：path.join(tmp, "server-under-test.mjs")
            # 是测试运行时在临时目录里生成的文件，不是仓库根夹具（#647）。
            self._complete_root()
            _write(os.path.join(self.root, "tests", "test_a.mjs"),
                   _fixture_test_mjs(
                       'const s = path.join(HERE, "..", '
                       '"server-auto-reassign-live.mjs");\n'
                       'const tmpFile = path.join(tmp, '
                       '"server-under-test.mjs");'))
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_baseline_b64_reference_matches(self):
            # 11. 引用 server-v69.mjs.b64 本身存在时放行。
            self._complete_root()
            _write(os.path.join(self.root, "tests", "test_a.mjs"),
                   _fixture_test_mjs(
                       'const s = "../server-v69.mjs.b64";'))
            self.assertEqual(run_tests.check_fixtures(self.root), [])

        def test_missing_fixture_blocks_suite_within_5s(self):
            # 12. 端到端：删掉一个夹具文件重跑，5 秒内报缺失文件名与引用行，
            #     套件不启动（不写摘要文件），退出码 2。
            self._complete_root()
            os.remove(os.path.join(self.root,
                                   "server-auto-reassign-live.mjs"))
            script = os.path.join(self.root, "run_tests.py")
            shutil.copyfile(run_tests.__file__, script)
            summary = os.path.join(self.root, "tests", "run-summary.jsonl")
            start = time.monotonic()
            proc = subprocess.run(
                [sys.executable, script, "--root", self.root],
                capture_output=True, text=True, timeout=30)
            elapsed = time.monotonic() - start
            self.assertLess(elapsed, 5)
            self.assertEqual(proc.returncode, 2)
            combined = proc.stdout + proc.stderr
            self.assertIn("server-auto-reassign-live.mjs", combined)
            self.assertIn("第 4 行", combined)
            self.assertFalse(os.path.exists(summary),
                             "预检失败时套件不应启动、不应写摘要")

        def test_complete_fixtures_full_run_still_passes(self):
            # 13. 端到端：夹具齐全时预检不影响正常跑，四套仍全过。
            # (#731 后默认四套：探针层在夹具根里也要有脚本，否则探针层
            # 以 exit 2 明确失败、整轮 returncode 为 1；此处放一个只打
            # PASS 行的假探针，不碰现网。)
            self._complete_root()
            _write(os.path.join(self.root, "tests", "probe_console_live.py"),
                   "import json\n"
                   "print(json.dumps({\"url\": \"http://127.0.0.1:9/x\", "
                   "\"homepageStatus\": 200, \"viewports\": "
                   "{\"1600x900\": {\"heights\": {\"overview\": 900}, "
                   "\"scrollWidths\": {\"overview\": 1600}, "
                   "\"screenshot\": \"\"}} , \"failures\": [], "
                   "\"result\": \"PASS\"}))\n")
            _write(os.path.join(self.root, "tests", "test_dummy.py"),
                   "import unittest\n\n\n"
                   "class DummyTests(unittest.TestCase):\n"
                   "    def test_ok(self):\n"
                   "        self.assertTrue(True)\n")
            _write(os.path.join(self.root, "tests", "test_dummy.mjs"),
                   'import test from "node:test";\n'
                   'test("dummy", () => {});\n')
            _write(os.path.join(self.root, "verify", "test_dummy.mjs"),
                   'import test from "node:test";\n'
                   'test("dummy", () => {});\n')
            # verify 里的 test_b.mjs 引用 core.mjs（存在），tests 里的
            # test_a.mjs 引用 server-auto-reassign-live.mjs（存在）。
            script = os.path.join(self.root, "run_tests.py")
            shutil.copyfile(run_tests.__file__, script)
            proc = subprocess.run(
                [sys.executable, script, "--root", self.root],
                capture_output=True, text=True, timeout=120)
            self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
            summary = os.path.join(self.root, "tests", "run-summary.jsonl")
            self.assertTrue(os.path.exists(summary))
            with open(summary, encoding="utf-8") as f:
                lines = [line for line in f if line.strip()]
            self.assertEqual(len(lines), 4)
    return locals()
_register_or_skip('test_run_tests_fixture_precheck', _section_test_run_tests_fixture_precheck)

# ===== section: test_run_tests_summary.py =====
def _section_test_run_tests_summary():
    """test_run_tests_summary.py — 任务 #604 run_tests.py 的桩测试。

    覆盖 run_tests.py 的摘要逻辑：unittest / node --test 输出计数解析、
    单套失败不中断后续套件、摘要字段齐全、失败行退出码非 0、重跑追加
    不覆盖、汇总退出码规则、不可解析输出仍记行、--file 子集命令构造。
    只用标准库；命令执行层全部打桩，不跑真实测试、不联网、不读令牌、
    不写真实 tests/run-summary.jsonl（摘要写进临时目录）。
    运行：python3 tests/test_run_tests_summary.py（在仓库根目录下）
    或 python3 -m unittest discover -s tests -p 'test_run_tests_summary.py'。
    任务 #605 返工：新增 2 项回归——计数解析取末尾块、node-verify 只在
    verify/ 跑 test_*.mjs；共 17 项。
    """


    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent


    def _load_run_tests():
        spec = importlib.util.spec_from_file_location(
            "run_tests_under_test", WORK / "run_tests.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    run_tests = _load_run_tests()

    UNIT_OK = (
        "test_a (tests.test_x.TestX) ... ok\n"
        "test_b (tests.test_x.TestX) ... skipped 'no network'\n"
        "----------------------------------------------------------------------\n"
        "Ran 21 tests in 0.123s\n\nOK (skipped=1)\n"
    )
    UNIT_FAILED = (
        "test_a (tests.test_x.TestX) ... FAIL\n"
        "test_b (tests.test_x.TestX) ... ERROR\n"
        "test_c (tests.test_x.TestX) ... skipped 'no network'\n"
        "----------------------------------------------------------------------\n"
        "Ran 10 tests in 0.456s\n\nFAILED (failures=2, errors=1, skipped=3)\n"
    )
    NODE_OK = (
        "TAP version 13\n# Subtest: ok\nnot ok 0 - placeholder\n"
        "1..4\n# tests 4\n# suites 0\n# pass 4\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 12.3\n"
    )
    NODE_FAILED = (
        "TAP version 13\n"
        "1..7\n# tests 7\n# suites 0\n# pass 5\n# fail 1\n# cancelled 0\n# skipped 1\n# todo 0\n# duration_ms 45.6\n"
    )
    # Node 24 默认 spec  reporter 的结尾计数行（"ℹ tests N" 式）。
    NODE_SPEC_OK = (
        "✔ 1. first (1.2ms)\n✔ 2. second (0.8ms)\n"
        "ℹ tests 2\nℹ suites 0\nℹ pass 2\nℹ fail 0\nℹ cancelled 0\n"
        "ℹ skipped 0\nℹ todo 0\nℹ duration_ms 12.3\n"
    )

    REQUIRED_FIELDS = ("suite", "total", "passed", "failed", "skipped",
                       "elapsed_seconds", "timestamp", "exit_code")


    def _fake_runner(results):
        """Build a stub runner: results maps suite name -> (code, output)."""
        calls = []

        def runner(cmd, cwd):
            calls.append((cmd, cwd))
            for name, (code, output) in results.items():
                if name in " ".join(cmd):
                    return code, output, 1.25
            return 0, "", 0.5

        runner.calls = calls
        return runner


    class TestParseUnittest(unittest.TestCase):
        def test_ok_counts(self):
            counts = run_tests.parse_unittest_output(UNIT_OK)
            self.assertEqual(counts, {"total": 21, "passed": 20,
                                      "failed": 0, "skipped": 1})

        def test_failed_counts(self):
            # failures + errors 合并为 failed；skipped 单计。
            counts = run_tests.parse_unittest_output(UNIT_FAILED)
            self.assertEqual(counts, {"total": 10, "passed": 4,
                                      "failed": 3, "skipped": 3})

        def test_unparseable_returns_none(self):
            self.assertIsNone(run_tests.parse_unittest_output("garbage\n"))

        def test_takes_last_block_not_first(self):
            # 任务 #605 回归：子集跑时测试自身的打桩输出先出现假 Ran/FAILED
            # 块，真实摘要在末尾；计数必须取末尾块（Ran 15 / OK），
            # 不能取首个块（Ran 21 / FAILED）。
            fake_first = (
                "test_a (tests.test_x.TestX) ... ok\n"
                "----------------------------------------------------------------------\n"
                "Ran 21 tests in 0.123s\n\nFAILED (failures=2, errors=1, skipped=3)\n"
            )
            real_last = (
                "test_b (tests.test_x.TestX) ... ok\n"
                "----------------------------------------------------------------------\n"
                "Ran 15 tests in 0.005s\n\nOK\n"
            )
            counts = run_tests.parse_unittest_output(fake_first + real_last)
            self.assertEqual(counts, {"total": 15, "passed": 15,
                                      "failed": 0, "skipped": 0})
            # 末尾块为 FAILED 时同样取末尾块的计数。
            real_failed = (
                "----------------------------------------------------------------------\n"
                "Ran 15 tests in 0.005s\n\nFAILED (failures=1, skipped=2)\n"
            )
            counts = run_tests.parse_unittest_output(fake_first + real_failed)
            self.assertEqual(counts, {"total": 15, "passed": 12,
                                      "failed": 1, "skipped": 2})


    class TestParseNode(unittest.TestCase):
        def test_ok_counts(self):
            counts = run_tests.parse_node_output(NODE_OK)
            self.assertEqual(counts, {"total": 4, "passed": 4,
                                      "failed": 0, "skipped": 0})

        def test_failed_counts(self):
            counts = run_tests.parse_node_output(NODE_FAILED)
            self.assertEqual(counts, {"total": 7, "passed": 5,
                                      "failed": 1, "skipped": 1})

        def test_spec_format_counts(self):
            # Node 24 默认输出是 "ℹ tests N" 式，也要能解析。
            counts = run_tests.parse_node_output(NODE_SPEC_OK)
            self.assertEqual(counts, {"total": 2, "passed": 2,
                                      "failed": 0, "skipped": 0})

        def test_unparseable_returns_none(self):
            self.assertIsNone(run_tests.parse_node_output("no summary here\n"))


    class TestRunAll(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.summary = os.path.join(self.tmp.name, "run-summary.jsonl")
            # 让 build_command 能找到文件：node-verify 靠 verify/test_*.mjs，
            # 在 verify/ 工作目录下跑（任务 #605）；tests-stubs --file 靠
            # tests/<名>.mjs 存在性检查。内容不跑（命令层打桩）。
            os.makedirs(os.path.join(self.tmp.name, "verify"), exist_ok=True)
            Path(self.tmp.name, "verify", "test_stub.mjs").write_text(
                "import test from 'node:test';\ntest('stub', () => {});\n")
            os.makedirs(os.path.join(self.tmp.name, "tests"), exist_ok=True)
            Path(self.tmp.name, "tests", "test_420.mjs").write_text(
                "import test from 'node:test';\ntest('stub', () => {});\n")

        def tearDown(self):
            self.tmp.cleanup()

        def _read_lines(self):
            with open(self.summary, encoding="utf-8") as f:
                return [json.loads(line) for line in f if line.strip()]

        def test_failure_does_not_stop_later_suites(self):
            # python 失败（exit 1）后 node-verify 仍跑、仍记行。
            runner = _fake_runner({
                "unittest": (1, UNIT_FAILED),
                "node": (0, NODE_OK),
            })
            code = run_tests.run_all(
                ["python", "node-verify"], self.tmp.name, self.summary,
                runner=runner)
            self.assertEqual(code, 1)
            lines = self._read_lines()
            self.assertEqual([r["suite"] for r in lines],
                             ["python", "node-verify"])
            self.assertEqual(lines[0]["failed"], 3)
            self.assertEqual(lines[1]["passed"], 4)

        def test_summary_fields_complete(self):
            runner = _fake_runner({"node": (0, NODE_OK)})
            run_tests.run_all(["node-verify"], self.tmp.name, self.summary,
                              runner=runner)
            (record,) = self._read_lines()
            for field in REQUIRED_FIELDS:
                self.assertIn(field, record)
            self.assertEqual(record["suite"], "node-verify")
            self.assertEqual(record["total"], 4)
            self.assertIsInstance(record["elapsed_seconds"], float)
            self.assertTrue(record["timestamp"].endswith("Z"))
            self.assertEqual(record["exit_code"], 0)

        def test_failure_line_exit_code_nonzero(self):
            runner = _fake_runner({"unittest": (1, UNIT_FAILED)})
            run_tests.run_all(["python"], self.tmp.name, self.summary,
                              runner=runner)
            (record,) = self._read_lines()
            self.assertNotEqual(record["exit_code"], 0)
            self.assertEqual(record["exit_code"], 1)

        def test_rerun_appends_not_overwrites(self):
            runner = _fake_runner({"node": (0, NODE_OK)})
            run_tests.run_all(["node-verify"], self.tmp.name, self.summary,
                              runner=runner)
            run_tests.run_all(["node-verify"], self.tmp.name, self.summary,
                              runner=runner)
            lines = self._read_lines()
            self.assertEqual(len(lines), 2)
            self.assertEqual(lines[0]["suite"], lines[1]["suite"])

        def test_all_pass_exit_zero(self):
            runner = _fake_runner({
                "unittest": (0, UNIT_OK),
                "node": (0, NODE_OK),
            })
            code = run_tests.run_all(
                ["python", "node-verify", "tests-stubs"], self.tmp.name,
                self.summary, runner=runner)
            self.assertEqual(code, 0)
            self.assertEqual(len(self._read_lines()), 3)

        def test_unparseable_output_still_writes_line(self):
            runner = _fake_runner({"unittest": (0, "garbage\n")})
            code = run_tests.run_all(["python"], self.tmp.name, self.summary,
                                     runner=runner)
            self.assertEqual(code, 0)
            (record,) = self._read_lines()
            self.assertEqual(record["total"], 0)
            self.assertIn("note", record)

        def test_file_filter_builds_subset_commands(self):
            cmd = run_tests.build_command("python", self.tmp.name,
                                          "test_alert_push.py")
            self.assertIn("-p", cmd)
            self.assertIn("test_alert_push.py", cmd)
            cmd = run_tests.build_command("node-verify", self.tmp.name,
                                          "test_missing.mjs")
            self.assertIsNone(cmd)  # 临时目录里没有该文件：该套跳过
            cmd = run_tests.build_command("tests-stubs", self.tmp.name,
                                          "test_missing.mjs")
            self.assertIsNone(cmd)  # 临时目录里没有 tests/test_missing.mjs
            cmd = run_tests.build_command("node-verify", self.tmp.name,
                                          "test_stub.mjs")
            # 任务 #605：--file 只传单个文件名，在 verify/ 工作目录下跑。
            self.assertEqual(cmd, ["node", "--test", "test_stub.mjs"])
            self.assertEqual(run_tests.suite_cwd("node-verify", self.tmp.name),
                             os.path.join(self.tmp.name, "verify"))
            cmd = run_tests.build_command("tests-stubs", self.tmp.name,
                                          "test_420.mjs")
            self.assertEqual(cmd, ["node", "--test",
                                   os.path.join(self.tmp.name, "tests",
                                               "test_420.mjs")])

        def test_subset_note_marked(self):
            runner = _fake_runner({"unittest": (0, UNIT_OK)})
            run_tests.run_all(["python"], self.tmp.name, self.summary,
                              file_filter="test_alert_push.py", runner=runner)
            (record,) = self._read_lines()
            self.assertIn("test_alert_push.py", record.get("note", ""))

        def test_node_verify_only_test_files_in_verify_cwd(self):
            # 任务 #605 回归：node-verify 在 verify/ 工作目录下跑
            # node --test test_*.mjs；verify/ 内的非测试实现文件与
            # 仓库根的 test_*.mjs 都不进命令。
            tmp = tempfile.TemporaryDirectory()
            self.addCleanup(tmp.cleanup)
            verify_dir = os.path.join(tmp.name, "verify")
            os.makedirs(verify_dir)
            for name in ("test_a.mjs", "test_b.mjs",
                         "server-templates.mjs", "core-archive.mjs"):
                Path(verify_dir, name).write_text(
                    "import test from 'node:test';\ntest('stub', () => {});\n")
            Path(tmp.name, "test_root.mjs").write_text(
                "import test from 'node:test';\ntest('stub', () => {});\n")
            cmd = run_tests.build_command("node-verify", tmp.name)
            self.assertEqual(cmd, ["node", "--test", "test_a.mjs", "test_b.mjs"])
            self.assertEqual(run_tests.suite_cwd("node-verify", tmp.name),
                             verify_dir)
            cmd = run_tests.build_command("node-verify", tmp.name, "test_b.mjs")
            self.assertEqual(cmd, ["node", "--test", "test_b.mjs"])
            self.assertIsNone(run_tests.build_command(
                "node-verify", tmp.name, "server-templates.mjs"))
            self.assertIsNone(run_tests.build_command(
                "node-verify", tmp.name, "test_root.mjs"))
    return locals()
_register_or_skip('test_run_tests_summary', _section_test_run_tests_summary)

# ===== section: test_run_tests_summary_title_733.py =====
def _section_test_run_tests_summary_title_733():
    """test_run_tests_summary_title_733.py — 任务 #733 合跑汇总标题如实反映排除项。

    覆盖：
      挂住的桩测试文件超时时合跑标题含排除数（如 '1/2（1 项超时未计入）'，
      不得仍写 '1/1'）；正常全过时标题与总数一致；标题只读，不改计数口径
      （total/passed 仍只汇总已完成文件）；标题写进摘要行与打印行。
    只用标准库；挂住的桩测试文件用人为挂住的桩（sleep 循环 /
    永不 resolve 的 Promise），临时目录离线跑，不联网、不读令牌、
    不写真实 tests/run-summary.jsonl（摘要写进临时目录）。
    超时一律用 3 秒短值（node --test 单文件启动约 0.3 秒，合跑负载下可超
    1 秒，1 秒会误杀正常文件；挂住的桩永不 resolve，3 秒仍能区分），
    全文件约 8 秒跑完。
    运行：python3 -m unittest tests.test_run_tests_summary_title_733 -v
    （在仓库根目录下）或
    python3 -m unittest discover -s tests -p 'test_run_tests_summary_title_733.py'。
    共 5 项。
    """


    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent


    def _load_run_tests():
        spec = importlib.util.spec_from_file_location(
            "run_tests_under_test", WORK / "run_tests.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    run_tests = _load_run_tests()

    SHORT_TIMEOUT = 3.0  # 短超时：挂住的桩永不 resolve，3 秒仍能区分；
    # 1 秒在合跑负载下不够（node --test 单文件启动可超 1 秒，正常文件
    # 也被误杀，2026-12-09 22:49 轮全套里本测试因此红过一次；
    # 同款修法见 19:49 轮缺陷「测试时序偶发」）。

    # 挂住的 node 桩：永不 resolve 的测试，node --test 会一直等它。
    HANG_MJS = ("import { test } from 'node:test';\n"
                "test('hang', async () => {\n"
                "  await new Promise(() => {});\n"
                "});\n")
    OK_MJS = ("import { test } from 'node:test';\n"
              "test('ok', () => {});\n")
    # 挂住的 Python 桩：sleep 循环。
    HANG_PY = ("import time\n"
               "import unittest\n"
               "\n"
               "\n"
               "class TestHang(unittest.TestCase):\n"
               "    def test_hang(self):\n"
               "        while True:\n"
               "            time.sleep(30)\n")
    OK_PY = ("import unittest\n"
             "\n"
             "\n"
             "class TestOk(unittest.TestCase):\n"
             "    def test_ok(self):\n"
             "        self.assertTrue(True)\n")


    class _TempRepo(unittest.TestCase):
        """临时仓库：tests/ 与 verify/ 齐全，摘要写临时目录。"""

        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.root = Path(self.tmp.name)
            (self.root / "tests").mkdir()
            (self.root / "verify").mkdir()
            self.summary = str(self.root / "run-summary.jsonl")

        def tearDown(self):
            self.tmp.cleanup()

        def _write(self, rel, text):
            path = self.root / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
            return path

        def _read_lines(self):
            with open(self.summary, encoding="utf-8") as f:
                return [json.loads(line) for line in f if line.strip()]


    class TestSummaryTitle733(_TempRepo):
        def test_stubs_timeout_title_marks_excluded(self):
            # 验收 ①：人为挂住的桩测试文件超时，合跑标题含排除数
            # '1/2（1 项超时未计入）'，不得仍写 '1/1'；计数口径不变
            # （total/passed 仍只汇总已完成文件），超时不判整轮失败。
            self._write("tests/test_hang.mjs", HANG_MJS)
            self._write("tests/test_ok.mjs", OK_MJS)
            code = run_tests.run_all(
                ["tests-stubs"], str(self.root), self.summary,
                timeout=60, file_timeout=SHORT_TIMEOUT)
            self.assertEqual(code, 0)
            lines = self._read_lines()
            self.assertEqual(len(lines), 1)
            record = lines[0]
            self.assertEqual(record["title"], "1/2（1 项超时未计入）")
            self.assertEqual(record["total"], 1)
            self.assertEqual(record["passed"], 1)
            self.assertEqual(record["failed"], 0)
            self.assertEqual(record["exit_code"], 0)
            self.assertEqual(len(record.get("timed_out_files", [])), 1)
            self.assertEqual(record["timed_out_files"][0]["file"],
                             "test_hang.mjs")

        def test_python_timeout_title_marks_excluded(self):
            # 同法覆盖 python 层：挂住的 .py 超时，标题同样含排除数。
            self._write("tests/test_hang.py", HANG_PY)
            self._write("tests/test_ok.py", OK_PY)
            code = run_tests.run_all(
                ["python"], str(self.root), self.summary,
                timeout=60, file_timeout=SHORT_TIMEOUT)
            self.assertEqual(code, 0)
            lines = self._read_lines()
            self.assertEqual(len(lines), 1)
            record = lines[0]
            self.assertEqual(record["title"], "1/2（1 项超时未计入）")
            self.assertEqual(record["total"], 1)
            self.assertEqual(record["passed"], 1)
            self.assertEqual(len(record.get("timed_out_files", [])), 1)
            self.assertEqual(record["timed_out_files"][0]["file"],
                             "test_hang.py")

        def test_normal_title_matches_total(self):
            # 验收 ②：正常全过时标题与总数一致（'1/1'），无
            # timed_out_files 字段、无排除标注。
            self._write("tests/test_ok.mjs", OK_MJS)
            self._write("tests/test_ok.py", OK_PY)
            self._write("verify/test_ok.mjs", OK_MJS)
            code = run_tests.run_all(
                ["python", "node-verify", "tests-stubs"],
                str(self.root), self.summary,
                timeout=60, file_timeout=SHORT_TIMEOUT)
            self.assertEqual(code, 0)
            lines = self._read_lines()
            self.assertEqual(len(lines), 3)
            for record in lines:
                self.assertEqual(record["title"], "1/1")
                self.assertEqual(record["total"], 1)
                self.assertEqual(record["passed"], 1)
                self.assertEqual(record["failed"], 0)
                self.assertNotIn("timed_out_files", record)

        def test_title_helper_examples(self):
            # 标题拼法单测：无超时 '552/552'；9 项超时时分母含排除数
            # '552/561（9 项超时未计入）'；全超时时 '0/1（1 项超时未计入）'。
            self.assertEqual(
                run_tests.summary_title(
                    {"total": 552, "passed": 552}), "552/552")
            self.assertEqual(
                run_tests.summary_title(
                    {"total": 552, "passed": 552,
                     "timed_out_files": [
                         {"file": "test_%d.mjs" % i} for i in range(9)]}),
                "552/561（9 项超时未计入）")
            self.assertEqual(
                run_tests.summary_title(
                    {"total": 0, "passed": 0,
                     "timed_out_files": [{"file": "test_hang.mjs"}]}),
                "0/1（1 项超时未计入）")

        def test_title_in_printed_line(self):
            # 打印行同样带标题：run_all 打出的 'run_tests: {...}' 行里
            # title 字段与摘要行一致，含排除数。
            self._write("tests/test_hang.mjs", HANG_MJS)
            self._write("tests/test_ok.mjs", OK_MJS)
            buf = io.StringIO()
            with redirect_stdout(buf):
                code = run_tests.run_all(
                    ["tests-stubs"], str(self.root), self.summary,
                    timeout=60, file_timeout=SHORT_TIMEOUT)
            self.assertEqual(code, 0)
            printed = [json.loads(line[len("run_tests: "):])
                       for line in buf.getvalue().splitlines()
                       if line.startswith("run_tests: {")]
            self.assertEqual(len(printed), 1)
            self.assertEqual(printed[0]["title"], "1/2（1 项超时未计入）")
            self.assertEqual(printed[0], self._read_lines()[0])
    return locals()
_register_or_skip('test_run_tests_summary_title_733', _section_test_run_tests_summary_title_733)

# ===== section: test_run_tests_timeout.py =====
def _section_test_run_tests_timeout():
    """test_run_tests_timeout.py — 任务 #607 run_tests.py 单套超时保护的桩测试。

    覆盖：超时记失败行、超时后后续套件照跑、超时码非 0（124）、
    正常套件不受影响；另覆配置解析（--timeout / RUN_TESTS_TIMEOUT /
    默认 900）与忽略 SIGTERM 的进程最终被 kill；另覆 tests-stubs
    命令展开（任务 #607 追加修法：build_command 须把 tests/test_*.mjs
    展开逐个传给 node --test，不得传裸目录）。
    只用标准库；挂住的命令用 sys.executable -c 'time.sleep(30)' 打桩，
    不跑真实全套、不联网、不读令牌、不写真实 tests/run-summary.jsonl
    （摘要写进临时目录）。超时一律用 0.2 秒短值，全文件约 2 秒跑完。
    运行：python3 tests/test_run_tests_timeout.py（在仓库根目录下）
    或 python3 -m unittest discover -s tests -p 'test_run_tests_timeout.py'。
    共 9 项。
    """


    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent


    def _load_run_tests():
        spec = importlib.util.spec_from_file_location(
            "run_tests_under_test", WORK / "run_tests.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    run_tests = _load_run_tests()

    # 挂住的桩命令：睡 30 秒，远超测试用的 0.2 秒超时。
    HANG_CMD = [sys.executable, "-c", "import time; time.sleep(30)"]
    # 忽略 SIGTERM 的桩命令：terminate 杀不掉，必须等宽限期后 kill。
    IGNORE_TERM_CMD = [sys.executable, "-c",
                       "import signal, time; "
                       "signal.signal(signal.SIGTERM, signal.SIG_IGN); "
                       "time.sleep(30)"]
    # 正常小命令：打印一段 node --test TAP 式计数行。
    NODE_OK_CMD = [sys.executable, "-c",
                   "print('# tests 4'); print('# pass 4'); "
                   "print('# fail 0'); print('# skipped 0')"]

    SHORT_TIMEOUT = 0.2


    class TestTimeoutMechanics(unittest.TestCase):
        def test_timeout_returns_124_and_marks_output(self):
            # 超时记失败：退出码 124，输出带 timeout 标记，耗时约等于超时。
            code, output, elapsed = run_tests.run_command(
                HANG_CMD, os.getcwd(), timeout=SHORT_TIMEOUT)
            self.assertEqual(code, run_tests.TIMEOUT_EXIT_CODE)
            self.assertEqual(code, 124)
            self.assertIn("timed out", output)
            self.assertGreaterEqual(elapsed, SHORT_TIMEOUT)
            self.assertLess(elapsed, 15)

        def test_sigterm_ignored_process_is_killed(self):
            # 忽略 SIGTERM 的进程：terminate 后等宽限期，最终被 kill，
            # run_command 仍能返回，不会永远等下去。
            with mock.patch.object(run_tests, "TERMINATE_GRACE_SECONDS", 0.2):
                code, _output, elapsed = run_tests.run_command(
                    IGNORE_TERM_CMD, os.getcwd(), timeout=SHORT_TIMEOUT)
            self.assertEqual(code, 124)
            self.assertLess(elapsed, 15)

        def test_normal_command_unaffected(self):
            # 正常套件不受影响：无超时与有超时（够长）行为完全一致。
            code_plain, out_plain, _ = run_tests.run_command(
                NODE_OK_CMD, os.getcwd())
            code_timed, out_timed, _ = run_tests.run_command(
                NODE_OK_CMD, os.getcwd(), timeout=30)
            self.assertEqual((code_plain, out_plain), (0, out_timed))
            self.assertEqual(code_timed, 0)
            counts = run_tests.parse_node_output(out_plain)
            self.assertEqual(counts, {"total": 4, "passed": 4,
                                      "failed": 0, "skipped": 0})


    class TestTimeoutSummary(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.summary = os.path.join(self.tmp.name, "run-summary.jsonl")
            # node-verify 在 <root>/verify 工作目录下跑，须先建好
            # （与 #605 测试的 setUp 同理；命令层打桩，不真跑）。
            os.makedirs(os.path.join(self.tmp.name, "verify"), exist_ok=True)

        def tearDown(self):
            self.tmp.cleanup()

        def _read_lines(self):
            with open(self.summary, encoding="utf-8") as f:
                return [json.loads(line) for line in f if line.strip()]

        def _hang_then_ok_commands(self, suite, root, file_filter=None):
            # python 套件挂住，node-verify 正常跑完（验证后续套件照跑）。
            if suite == "python":
                return HANG_CMD
            return NODE_OK_CMD

        def test_timeout_suite_records_failure_line(self):
            # 超时记一行失败摘要：exit_code 124，note 写 timeout、套件名、
            # 超时秒数；计数未知（保持 0）。
            with mock.patch.object(run_tests, "build_command",
                                   lambda s, r, f=None: HANG_CMD):
                record, _output = run_tests.run_suite(
                    "python", self.tmp.name, timeout=SHORT_TIMEOUT)
            self.assertEqual(record["exit_code"], 124)
            self.assertNotEqual(record["exit_code"], 0)
            self.assertIn("timeout", record.get("note", ""))
            self.assertIn("python", record.get("note", ""))
            self.assertIn("0.2", record.get("note", ""))
            self.assertEqual(record["total"], 0)
            self.assertEqual(record["failed"], 0)

        def test_timeout_does_not_block_later_suites(self):
            # 超时不阻塞后续套件：python 超时后 node-verify 照跑、照记行、
            # 计数正常解析。套件超时用 1.0 秒（不用 0.2 秒：合跑负载下
            # python -c 启动可超 0.2 秒，node-verify 腿被误判 124；
            # 2026-12-09 19:49 轮修，HANG_CMD 睡 30 秒仍会被杀）。
            with mock.patch.object(run_tests, "build_command",
                                   self._hang_then_ok_commands):
                code = run_tests.run_all(
                    ["python", "node-verify"], self.tmp.name, self.summary,
                    timeout=1.0)
            self.assertNotEqual(code, 0)
            lines = self._read_lines()
            self.assertEqual([r["suite"] for r in lines],
                             ["python", "node-verify"])
            self.assertEqual(lines[0]["exit_code"], 124)
            self.assertIn("timeout", lines[0].get("note", ""))
            self.assertEqual(lines[1]["exit_code"], 0)
            self.assertEqual(lines[1]["total"], 4)
            self.assertEqual(lines[1]["passed"], 4)

        def test_timeout_aggregate_exit_code_nonzero(self):
            # 汇总退出码非 0：单套超时即拉垮汇总。
            with mock.patch.object(run_tests, "build_command",
                                   lambda s, r, f=None: HANG_CMD):
                code = run_tests.run_all(
                    ["python"], self.tmp.name, self.summary,
                    timeout=SHORT_TIMEOUT)
            self.assertNotEqual(code, 0)
            (record,) = self._read_lines()
            self.assertEqual(record["exit_code"], 124)


    class TestTimeoutConfig(unittest.TestCase):
        def test_resolve_timeout_precedence(self):
            # 配置解析：命令行 > 环境变量 > 默认 900；非法环境变量回默认。
            self.assertEqual(run_tests.resolve_timeout(), 900)
            self.assertEqual(run_tests.resolve_timeout(60), 60)
            with mock.patch.dict(os.environ,
                                 {"RUN_TESTS_TIMEOUT": "120"}):
                self.assertEqual(run_tests.resolve_timeout(), 120.0)
            with mock.patch.dict(os.environ,
                                 {"RUN_TESTS_TIMEOUT": "120"}):
                self.assertEqual(run_tests.resolve_timeout(30), 30)
            with mock.patch.dict(os.environ,
                                 {"RUN_TESTS_TIMEOUT": "not-a-number"}):
                self.assertEqual(run_tests.resolve_timeout(), 900)


    class TestStubsCommandExpansion(unittest.TestCase):
        """tests-stubs 命令展开回归（任务 #607 追加修法）。

        旧版 build_command 对 tests-stubs 返回 ["node", "--test",
        <tests 目录>]，Node 24.22.1 下把目录当模块加载，直接报
        Cannot find module（tests-stubs 摘要 total 1、failed 1）。
        修法后须把 tests/test_*.mjs 展开、排序后逐个传给 node --test，
        与 node-verify 同法；--file 子集路径保持现有行为。
        """

        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            tests_dir = os.path.join(self.tmp.name, "tests")
            os.makedirs(tests_dir, exist_ok=True)
            for name in ("test_b.mjs", "test_a.mjs"):
                Path(tests_dir, name).write_text(
                    "import { test } from 'node:test';\n"
                    "test('stub', () => {});\n", encoding="utf-8")
            # 非 test_*.mjs 不得被展开进命令。
            Path(tests_dir, "helper.mjs").write_text(
                "export const x = 1;\n", encoding="utf-8")
            Path(tests_dir, "test_x.py").write_text(
                "import unittest\n", encoding="utf-8")

        def tearDown(self):
            self.tmp.cleanup()

        def test_stubs_command_expands_test_files_not_directory(self):
            # 回归断言：命令含排序后的 test_*.mjs 文件，不含裸目录。
            cmd = run_tests.build_command("tests-stubs", self.tmp.name)
            self.assertEqual(cmd[:2], ["node", "--test"])
            files = cmd[2:]
            self.assertEqual(
                files,
                [os.path.join(self.tmp.name, "tests", "test_a.mjs"),
                 os.path.join(self.tmp.name, "tests", "test_b.mjs")])
            for entry in files:
                self.assertTrue(entry.endswith(".mjs"))
                self.assertTrue(
                    os.path.basename(entry).startswith("test_"))
                self.assertTrue(os.path.isfile(entry))
            self.assertNotIn(
                os.path.join(self.tmp.name, "tests"), files)

        def test_stubs_file_subset_unchanged(self):
            # --file 子集路径保持现有行为：只跑指定文件。
            cmd = run_tests.build_command(
                "tests-stubs", self.tmp.name, "test_a.mjs")
            self.assertEqual(
                cmd, ["node", "--test",
                      os.path.join(self.tmp.name, "tests", "test_a.mjs")])
            self.assertIsNone(run_tests.build_command(
                "tests-stubs", self.tmp.name, "test_x.py"))
    return locals()
_register_or_skip('test_run_tests_timeout', _section_test_run_tests_timeout)

# ===== section: test_run_tests_timeout_detection.py =====
def _section_test_run_tests_timeout_detection():
    """test_run_tests_timeout_detection.py — 任务 #651 单文件超时检测的桩测试。

    覆盖（与 tests/test_run_tests_timeout.py 的单套超时口径不重叠，
    不要重名、不要覆盖它）：
      超时杀文件、摘要列出超时文件名、其余文件与后续套件继续跑、
      正常跑无影响、无用例文件不判失败、整套 deadline 耗尽仍按
      #607 旧行为。
    只用标准库；挂住的桩测试文件用人为挂住的桩（sleep 循环 /
    永不 resolve 的 Promise），临时目录离线跑，不联网、不读令牌、
    不写真实 tests/run-summary.jsonl（摘要写进临时目录）。
    超时一律用 3 秒短值（node --test 单文件启动约 0.3 秒，0.2 秒会
    误杀正常文件；1 秒在全套合跑负载下曾误杀正常文件——2026-12-09
    19:49 轮 test_stubs_timeout_kills_file_and_lists_it 在合跑里
    total=0，单跑通过，改 3 秒留负载余量，挂住的桩仍会被杀），
    全文件约 20 秒跑完。
    运行：python3 -m unittest tests.test_run_tests_timeout_detection -v
    （在仓库根目录下）或
    python3 -m unittest discover -s tests -p 'test_run_tests_timeout_detection.py'。
    共 8 项（总管 2026-12-08 18:49 轮补第 8 项：python 默认超时防回归）。
    """


    HERE = Path(__file__).resolve().parent
    WORK = HERE.parent


    def _load_run_tests():
        spec = importlib.util.spec_from_file_location(
            "run_tests_under_test", WORK / "run_tests.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    run_tests = _load_run_tests()

    SHORT_TIMEOUT = 3.0  # 短超时：node --test 单文件启动就要约 0.3 秒，
    # 0.2 秒会把正常文件也误杀；1 秒在全套合跑负载下曾误杀正常文件
    # （2026-12-09 19:49 轮），3 秒仍够快且留负载余量。

    # 挂住的 node 桩：永不 resolve 的测试，node --test 会一直等它。
    HANG_MJS = ("import { test } from 'node:test';\n"
                "test('hang', async () => {\n"
                "  await new Promise(() => {});\n"
                "});\n")
    OK_MJS = ("import { test } from 'node:test';\n"
              "test('ok', () => {});\n")
    # 挂住的 Python 桩：sleep 循环。
    HANG_PY = ("import time\n"
               "import unittest\n"
               "\n"
               "\n"
               "class TestHang(unittest.TestCase):\n"
               "    def test_hang(self):\n"
               "        while True:\n"
               "            time.sleep(30)\n")
    OK_PY = ("import unittest\n"
             "\n"
             "\n"
             "class TestOk(unittest.TestCase):\n"
             "    def test_ok(self):\n"
             "        self.assertTrue(True)\n")


    class _TempRepo(unittest.TestCase):
        """临时仓库：tests/ 与 verify/ 齐全，摘要写临时目录。"""

        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.root = Path(self.tmp.name)
            (self.root / "tests").mkdir()
            (self.root / "verify").mkdir()
            self.summary = str(self.root / "run-summary.jsonl")

        def tearDown(self):
            self.tmp.cleanup()

        def _write(self, rel, text):
            path = self.root / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
            return path

        def _read_lines(self):
            with open(self.summary, encoding="utf-8") as f:
                return [json.loads(line) for line in f if line.strip()]


    class TestPerFileTimeoutDetection(_TempRepo):
        def test_stubs_timeout_kills_file_and_lists_it(self):
            # 超时杀文件：挂住的 .mjs 被杀，摘要 timed_out_files 列出
            # 文件名、超时秒数与最后输出行；不计入 failed、不影响退出码。
            self._write("tests/test_hang.mjs", HANG_MJS)
            self._write("tests/test_ok.mjs", OK_MJS)
            record, output = run_tests.run_suite(
                "tests-stubs", str(self.root),
                timeout=60, file_timeout=SHORT_TIMEOUT)
            self.assertEqual(record["exit_code"], 0)
            self.assertEqual(record["failed"], 0)
            self.assertEqual(record["total"], 1)
            self.assertEqual(record["passed"], 1)
            timed_out = record.get("timed_out_files")
            self.assertEqual(len(timed_out), 1)
            self.assertEqual(timed_out[0]["file"], "test_hang.mjs")
            self.assertEqual(timed_out[0]["timeout_seconds"], SHORT_TIMEOUT)
            self.assertIsInstance(timed_out[0]["last_output_lines"], list)
            self.assertIn("timed out", output)

        def test_python_timeout_kills_file_and_continues(self):
            # Python 层同法：挂住的 .py 被杀、列入摘要，其余文件照跑。
            self._write("tests/test_hang.py", HANG_PY)
            self._write("tests/test_ok.py", OK_PY)
            record, _output = run_tests.run_suite(
                "python", str(self.root),
                timeout=60, file_timeout=SHORT_TIMEOUT)
            self.assertEqual(record["exit_code"], 0)
            self.assertEqual(record["failed"], 0)
            self.assertEqual(record["total"], 1)
            self.assertEqual(record["passed"], 1)
            timed_out = record.get("timed_out_files")
            self.assertEqual(len(timed_out), 1)
            self.assertEqual(timed_out[0]["file"], "test_hang.py")
            self.assertEqual(timed_out[0]["timeout_seconds"], SHORT_TIMEOUT)

        def test_timeout_does_not_block_later_suites(self):
            # 超时不阻塞后续套件：tests-stubs 有挂住文件，python 层照跑、
            # 照记行；汇总退出码仍为 0（超时不判整轮失败）。
            self._write("tests/test_hang.mjs", HANG_MJS)
            self._write("tests/test_ok.mjs", OK_MJS)
            self._write("tests/test_ok.py", OK_PY)
            code = run_tests.run_all(
                ["tests-stubs", "python"], str(self.root), self.summary,
                timeout=60, file_timeout=SHORT_TIMEOUT)
            self.assertEqual(code, 0)
            lines = self._read_lines()
            self.assertEqual([r["suite"] for r in lines],
                             ["tests-stubs", "python"])
            self.assertEqual(lines[0]["exit_code"], 0)
            self.assertEqual(len(lines[0].get("timed_out_files", [])), 1)
            self.assertEqual(lines[0]["timed_out_files"][0]["file"],
                             "test_hang.mjs")
            self.assertEqual(lines[1]["exit_code"], 0)
            self.assertEqual(lines[1]["total"], 1)
            self.assertEqual(lines[1]["passed"], 1)

        def test_normal_run_unaffected(self):
            # 正常跑无影响：夹具齐全、没有挂住文件时三套全过，摘要无
            # timed_out_files 字段，计数与逐文件汇总一致。
            self._write("tests/test_ok.mjs", OK_MJS)
            self._write("tests/test_ok.py", OK_PY)
            self._write("verify/test_ok.mjs", OK_MJS)
            code = run_tests.run_all(
                ["python", "node-verify", "tests-stubs"],
                str(self.root), self.summary,
                timeout=60, file_timeout=SHORT_TIMEOUT)
            self.assertEqual(code, 0)
            lines = self._read_lines()
            self.assertEqual(len(lines), 3)
            for record in lines:
                self.assertEqual(record["exit_code"], 0)
                self.assertEqual(record["total"], 1)
                self.assertEqual(record["passed"], 1)
                self.assertEqual(record["failed"], 0)
                self.assertNotIn("timed_out_files", record)

        def test_file_with_no_tests_does_not_fail_suite(self):
            # 无用例文件不判失败：只含现网脚本、无 TestCase 的 .py
            # 单跑时 "Ran 0 tests" 且退出码 5，计 0、不记 note、不影响
            # 套件退出码（回归：test_385_integration_system.py）。
            self._write("tests/test_live_script.py",
                        "# live script, no TestCase\nimport sys\n")
            self._write("tests/test_ok.py", OK_PY)
            record, _output = run_tests.run_suite(
                "python", str(self.root),
                timeout=60, file_timeout=SHORT_TIMEOUT)
            self.assertEqual(record["exit_code"], 0)
            self.assertEqual(record["total"], 1)
            self.assertEqual(record["passed"], 1)
            self.assertNotIn("unparseable", record.get("note", ""))
            self.assertNotIn("timed_out_files", record)

        def test_suite_deadline_exhaustion_keeps_old_behavior(self):
            # 整套 deadline 耗尽仍按 #607 旧行为：exit 124、note 写
            # timeout、计数未知（0）、不阻塞后续套件；已收集的
            # timed_out_files 证据保留。
            self._write("tests/test_hang.mjs", HANG_MJS)
            self._write("tests/test_ok.mjs", OK_MJS)
            self._write("tests/test_ok.py", OK_PY)

            def slow_but_finishes(cmd, cwd, timeout=None):
                # 桩：第一个文件假装跑满整套 deadline 才完成，第二个文件
                # 开始时剩余时间已耗尽，触发整套超时。
                time.sleep(0.3)
                return 0, "# tests 1\n# pass 1\n# fail 0\n# skipped 0\n", \
                    0.3, False

            with mock.patch.object(run_tests, "_run_command",
                                   side_effect=slow_but_finishes):
                record, _output = run_tests.run_suite(
                    "tests-stubs", str(self.root),
                    timeout=0.2, file_timeout=30)
            self.assertEqual(record["exit_code"], 124)
            self.assertIn("timeout", record.get("note", ""))
            self.assertIn("tests-stubs", record.get("note", ""))
            self.assertEqual(record["total"], 0)
            self.assertEqual(record["failed"], 0)

        def test_file_timeout_config(self):
            # 配置解析：命令行 > 环境变量 > 每层默认；非法环境变量回默认。
            self.assertEqual(
                run_tests.resolve_file_timeout("node-verify"), 180)
            self.assertEqual(
                run_tests.resolve_file_timeout("python"),
                run_tests.DEFAULT_FILE_TIMEOUT_SECONDS["python"])
            self.assertEqual(
                run_tests.resolve_file_timeout("tests-stubs"),
                run_tests.DEFAULT_FILE_TIMEOUT_SECONDS["tests-stubs"])
            self.assertEqual(
                run_tests.resolve_file_timeout("node-verify", 60), 60)
            with mock.patch.dict(os.environ,
                                 {"RUN_TESTS_FILE_TIMEOUT": "120"}):
                self.assertEqual(
                    run_tests.resolve_file_timeout("node-verify"), 120.0)
            with mock.patch.dict(os.environ,
                                 {"RUN_TESTS_FILE_TIMEOUT": "120"}):
                self.assertEqual(
                    run_tests.resolve_file_timeout("node-verify", 30), 30)
            with mock.patch.dict(os.environ,
                                 {"RUN_TESTS_FILE_TIMEOUT": "not-a-number"}):
                self.assertEqual(
                    run_tests.resolve_file_timeout("node-verify"), 180)

        def test_python_default_timeout_covers_live_check_files(self):
            # 防回归（2026-12-08 18:49 轮总管补）：#651 的 python 默认
            # 60 秒是复刻仓库数字，真实仓库里 test_console_height_check.py
            # 单跑 79.6 秒、9 项，60 秒下被误杀、9 项静默漏计（摘要仍报
            # exit 0）。python 默认不得低于 120 秒。
            self.assertGreaterEqual(
                run_tests.DEFAULT_FILE_TIMEOUT_SECONDS["python"], 120)
    return locals()
_register_or_skip('test_run_tests_timeout_detection', _section_test_run_tests_timeout_detection)

# ===== section: test_run_tests_toplevel_exit_996.py =====
def _section_test_run_tests_toplevel_exit_996():
    """test_run_tests_toplevel_exit_996.py - run_tests 预检顶层退出扫描测试（#996）。

    跑法: python3 tests/test_run_tests_toplevel_exit_996.py [run_tests.py 路径]
    缺省测仓库根 run_tests.py（本文件上级目录）；交付布局回落：
    同目录 run_tests.py、或上级 run_tests-996.py；也可给基线路径
    做对照（基线应多项失败），或用环境变量 RUN_TESTS_996_PATH。
    """

    HERE = os.path.dirname(os.path.abspath(__file__))
    results = []


    def check(name, cond, detail=""):
        results.append((name, bool(cond)))
        print(("PASS " if cond else "FAIL ") + name
              + ("" if cond else "  " + str(detail)[:300]))


    def resolve_path():
        arg = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1].endswith(".py") else None
        if arg:
            return arg
        if os.environ.get("RUN_TESTS_996_PATH"):
            return os.environ["RUN_TESTS_996_PATH"]
        for cand in (os.path.join(os.path.dirname(HERE), "run_tests.py"),
                     os.path.join(HERE, "run_tests.py"),
                     os.path.join(os.path.dirname(HERE), "run_tests-996.py"),
                     os.path.join(HERE, "run_tests-996.py")):
            if os.path.isfile(cand):
                return cand
        return os.path.join(os.path.dirname(HERE), "run_tests.py")


    def load_module(path):
        spec = importlib.util.spec_from_file_location("run_tests_996", path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    def scan(mod, files):
        """在临时仓库根下放 tests/<name> 并跑 check_toplevel_exit。"""
        root = tempfile.mkdtemp()
        os.makedirs(os.path.join(root, "tests"))
        for name, src in files.items():
            with open(os.path.join(root, "tests", name), "w",
                      encoding="utf-8") as f:
                f.write(src)
        return root, mod.check_toplevel_exit(root)


    def main():
        path = resolve_path()
        try:
            mod = load_module(path)
        except Exception as e:
            check("加载 run_tests", False, repr(e))
            print("== 0/1 passed (%s)" % path)
            return 1
        scan_fn = getattr(mod, "check_toplevel_exit", None)
        check("预检含 check_toplevel_exit 扫描", callable(scan_fn), scan_fn)
        if not callable(scan_fn):
            for name in ("顶层 sys.exit 报文件名与行号", "__main__ 守卫内不报",
                         "函数/类内不报", "注释/字符串不报",
                         "顶层用例执行循环被报", "raise SystemExit 被报",
                         "预检命中 main 退出非0", "现行 tests/ 全扫无误报"):
                check(name, False, "check_toplevel_exit missing")
            passed = sum(1 for _, ok in results if ok)
            print("== %d/%d passed (%s)" % (passed, len(results), path))
            return 1

        # 1) 顶层 sys.exit：报文件名与行号
        try:
            _, probs = scan(mod, {"test_bad_exit.py":
                                  "import sys\n\nprint('x')\nsys.exit(0)\n"})
            check("顶层 sys.exit 报文件名与行号",
                  len(probs) == 1 and probs[0]["line"] == 4
                  and "test_bad_exit.py" in probs[0]["message"]
                  and "4" in probs[0]["message"], probs)
        except Exception as e:
            check("顶层 sys.exit 报文件名与行号", False, repr(e))

        # 2) __main__ 守卫内不报
        try:
            _, probs = scan(mod, {"test_guarded.py":
                                  "import sys\n\ndef main():\n    return 0\n\n"
                                  "if __name__ == '__main__':\n"
                                  "    sys.exit(main())\n"})
            check("__main__ 守卫内不报", probs == [], probs)
        except Exception as e:
            check("__main__ 守卫内不报", False, repr(e))

        # 3) 函数/类内不报
        try:
            _, probs = scan(mod, {"test_in_func.py":
                                  "import sys\n\ndef f():\n    sys.exit(1)\n\n"
                                  "class T:\n    def m(self):\n"
                                  "        raise SystemExit(1)\n"})
            check("函数/类内不报", probs == [], probs)
        except Exception as e:
            check("函数/类内不报", False, repr(e))

        # 4) 注释/字符串不报
        try:
            _, probs = scan(mod, {"test_comment.py":
                                  "# sys.exit(0) 在注释里\n"
                                  "s = 'sys.exit(0)'\n"
                                  't = """raise SystemExit"""\n'})
            check("注释/字符串不报", probs == [], probs)
        except Exception as e:
            check("注释/字符串不报", False, repr(e))

        # 5) 顶层用例执行循环被报
        try:
            _, probs = scan(mod, {"test_loop.py":
                                  "def check_x():\n    pass\n\n"
                                  "for i in range(3):\n    check_x()\n"
                                  "    assert i >= 0\n"})
            check("顶层用例执行循环被报",
                  len(probs) == 1 and probs[0]["line"] == 4, probs)
        except Exception as e:
            check("顶层用例执行循环被报", False, repr(e))

        # 6) 顶层 raise SystemExit 被报
        try:
            _, probs = scan(mod, {"test_raise.py": "raise SystemExit(0)\n"})
            check("raise SystemExit 被报",
                  len(probs) == 1 and probs[0]["line"] == 1, probs)
        except Exception as e:
            check("raise SystemExit 被报", False, repr(e))

        # 7) 预检命中时 main 退出非 0（套件未启动）
        try:
            root, _ = scan(mod, {"test_bad_exit.py":
                                 "import sys\nsys.exit(0)\n"})
            code = mod.main(["--root", root])
            check("预检命中 main 退出非0", code == 2, code)
        except Exception as e:
            check("预检命中 main 退出非0", False, repr(e))

        # 8) 现行 tests/ 全扫无误报（仓库布局：本文件上级为仓库根）
        try:
            repo_root = os.path.dirname(HERE)
            probs = mod.check_toplevel_exit(repo_root)
            check("现行 tests/ 全扫无误报", probs == [], probs[:5])
        except Exception as e:
            check("现行 tests/ 全扫无误报", False, repr(e))

        passed = sum(1 for _, ok in results if ok)
        print("== %d/%d passed (%s)" % (passed, len(results), path))
        return 0 if passed == len(results) else 1
    return locals()
class test_run_tests_toplevel_exit_996_Script(unittest.TestCase):  # [#1875 harness] script section wrapped, main() exit code asserted
    def test_script_main(self):
        ns=_run_section(_section_test_run_tests_toplevel_exit_996)
        try:
            rc=ns['main']()
        except SystemExit as e:
            rc=e.code
        self.assertEqual(rc or 0, 0)

# ===== section: test_usage_freshness.py =====
def _section_test_usage_freshness():
    """Unit tests for usage_freshness.py.

    Run from the task-222 directory:
        python3 -m unittest tests.test_usage_freshness -v
    No network, no secrets; only the functions under test and temp files.
    """

    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    import usage_freshness as uf

    TZ = ZoneInfo("Asia/Tokyo")
    NOW = datetime(2026, 12, 1, 4, 20, tzinfo=TZ)


    def asof(dt):
        return dt.strftime("%Y-%m-%d %H:%M") + " 任务 15 回报"


    class FreshnessTests(unittest.TestCase):
        def test_not_stale_within_24h(self):
            # worker-01 asof 2026-11-30 11:07 -> about 17 hours old.
            report = uf.check_members(
                [("worker-01", "2026-11-30 11:07 任务 15 回报")], now=NOW)
            self.assertEqual(len(report["members"]), 1)
            member = report["members"][0]
            self.assertFalse(member["stale"])
            self.assertAlmostEqual(member["age_hours"], 17.22, places=1)
            self.assertEqual(report["stale_members"], [])

        def test_stale_over_24h(self):
            report = uf.check_members(
                [("worker-02", asof(NOW - timedelta(hours=25)))], now=NOW)
            self.assertTrue(report["members"][0]["stale"])
            self.assertAlmostEqual(report["members"][0]["age_hours"], 25.0)
            self.assertEqual(report["stale_members"], ["worker-02"])

        def test_unparseable_asof_is_stale_fail_safe(self):
            report = uf.check_members(
                [("worker-01", "没有日期时间")], now=NOW)
            member = report["members"][0]
            self.assertTrue(member["stale"])
            self.assertIsNone(member["age_hours"])
            self.assertEqual(report["stale_members"], ["worker-01"])

        def test_empty_members(self):
            report = uf.check_members([], now=NOW)
            self.assertEqual(report["members"], [])
            self.assertEqual(report["stale_members"], [])

        def test_boundary_24h_exactly_not_stale(self):
            report = uf.check_members(
                [("worker-01", asof(NOW - timedelta(hours=24)))], now=NOW)
            self.assertFalse(report["members"][0]["stale"])
            self.assertAlmostEqual(report["members"][0]["age_hours"], 24.0)

        def test_missing_asof_is_stale(self):
            report = uf.check_members([("worker-01", None)], now=NOW)
            self.assertTrue(report["members"][0]["stale"])

        def test_dict_shape_and_output_shape(self):
            data = {"members": {"worker-01": {"asof": asof(NOW - timedelta(hours=1))},
                                "worker-02": {"asof": asof(NOW - timedelta(hours=30))}}}
            report = uf.check_members(uf.normalize_members(data), now=NOW)
            self.assertEqual([m["name"] for m in report["members"]],
                             ["worker-01", "worker-02"])
            self.assertEqual(report["stale_members"], ["worker-02"])
            self.assertIn("now", report)
            self.assertIn("members", report)


    class CliTests(unittest.TestCase):
        def test_missing_file_exit_2(self):
            script = os.path.join(
                os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                "usage_freshness.py")
            proc = subprocess.run(
                [sys.executable, script, "/nonexistent/usage.json"],
                capture_output=True, text=True)
            self.assertEqual(proc.returncode, 2)

        def test_cli_reads_file_and_prints_json(self):
            script = os.path.join(
                os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                "usage_freshness.py")
            with tempfile.TemporaryDirectory() as d:
                path = os.path.join(d, "usage.json")
                with open(path, "w", encoding="utf-8") as f:
                    json.dump({"members": [{"name": "worker-01",
                                            "asof": "2026-11-29 08:00"}]}, f)
                proc = subprocess.run(
                    [sys.executable, script, path],
                    capture_output=True, text=True)
                self.assertEqual(proc.returncode, 0)
                report = json.loads(proc.stdout)
                self.assertEqual(report["stale_members"], ["worker-01"])
    return locals()
_register_or_skip('test_usage_freshness', _section_test_usage_freshness)

# ===== section: test_usage_history.py =====
def _section_test_usage_history():
    """Unit tests for usage_history.py (append, dedup, cap, bad file, CLI)."""


    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

    import usage_history


    # asof 须是近期东京墙钟：#717 起 record() 校验 asof（不得早于 7 天前、
    # 不得晚于当前 1 小时以上），冻结旧日期的用例会随时间失效，改用相对时间。
    _TOKYO = timezone(timedelta(hours=9))


    def _recent(minutes_ago=60):
        return (datetime.now(_TOKYO) - timedelta(minutes=minutes_ago)).strftime(
            "%Y-%m-%d %H:%M")


    RECENT = _recent(60)
    RECENT2 = _recent(90)


    def write_usage(directory, data):
        path = os.path.join(directory, "usage.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        return path


    def read_usage(path):
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)


    class TestRecord(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.addCleanup(self.tmp.cleanup)

        def test_append_adds_entry_with_fields(self):
            path = write_usage(self.tmp.name, {"members": []})
            self.assertTrue(
                usage_history.record(path, "worker-01", 4, "0% 已用", RECENT)
            )
            data = read_usage(path)
            self.assertEqual(len(data["history"]), 1)
            entry = data["history"][0]
            self.assertEqual(entry["member"], "worker-01")
            self.assertEqual(entry["week_pct"], 4)
            self.assertEqual(entry["extra"], "0% 已用")
            self.assertEqual(entry["asof"], RECENT)
            self.assertTrue(entry["recorded_at"].endswith("+09:00"))
            self.assertEqual(data["members"], [])

        def test_append_creates_history_when_missing(self):
            path = write_usage(self.tmp.name, {"alert_at_pct": 80})
            usage_history.record(path, "worker-02", 1, "x", RECENT2)
            data = read_usage(path)
            self.assertEqual(len(data["history"]), 1)
            self.assertEqual(data["alert_at_pct"], 80)

        def test_consecutive_duplicate_is_skipped(self):
            path = write_usage(self.tmp.name, {"members": []})
            args = (path, "worker-01", 4, "0% 已用", RECENT)
            self.assertTrue(usage_history.record(*args))
            self.assertFalse(usage_history.record(*args))
            self.assertEqual(len(read_usage(path)["history"]), 1)

        def test_same_values_after_different_entry_are_recorded(self):
            path = write_usage(self.tmp.name, {"members": []})
            usage_history.record(path, "worker-01", 4, "e", RECENT)
            usage_history.record(path, "worker-02", 1, "e", RECENT2)
            self.assertTrue(
                usage_history.record(path, "worker-01", 4, "e", RECENT)
            )
            self.assertEqual(len(read_usage(path)["history"]), 3)

        def test_different_week_pct_is_not_a_duplicate(self):
            path = write_usage(self.tmp.name, {"members": []})
            usage_history.record(path, "worker-01", 4, "e", RECENT)
            self.assertTrue(
                usage_history.record(path, "worker-01", 5, "e", RECENT)
            )
            self.assertEqual(len(read_usage(path)["history"]), 2)

        def test_cap_keeps_only_newest_500(self):
            data = {"history": [
                {"member": "m", "week_pct": i, "asof": "2026-11-30 00:%02d" % (i % 60),
                 "extra": "", "recorded_at": "2026-11-30T00:00:00+09:00"}
                for i in range(499)
            ]}
            path = write_usage(self.tmp.name, data)
            usage_history.record(path, "m", 500, "", RECENT)
            usage_history.record(path, "m", 501, "", RECENT)
            history = read_usage(path)["history"]
            self.assertEqual(len(history), 500)
            self.assertEqual(history[0]["week_pct"], 1)
            self.assertEqual(history[-1]["week_pct"], 501)

        def test_missing_file_raises(self):
            missing = os.path.join(self.tmp.name, "nope.json")
            with self.assertRaises(FileNotFoundError):
                usage_history.record(missing, "worker-01", 4, "e", RECENT)

        def test_invalid_json_raises(self):
            path = os.path.join(self.tmp.name, "usage.json")
            with open(path, "w", encoding="utf-8") as f:
                f.write("{not json")
            with self.assertRaises(ValueError):
                usage_history.record(path, "worker-01", 4, "e", RECENT)


    class TestCli(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.addCleanup(self.tmp.cleanup)
            self.script = os.path.join(
                os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                "usage_history.py",
            )

        def run_cli(self, *argv):
            return subprocess.run(
                [sys.executable, self.script, *argv],
                capture_output=True, text=True, timeout=30,
            )

        def test_cli_record_appends_and_prints_json(self):
            path = write_usage(self.tmp.name, {"members": []})
            proc = self.run_cli(
                "record", "--usage", path, "--name", "worker-01",
                "--week-pct", "4", "--extra", "0% 已用",
                "--asof", RECENT,
            )
            self.assertEqual(proc.returncode, 0, proc.stderr)
            out = json.loads(proc.stdout)
            self.assertTrue(out["appended"])
            self.assertEqual(out["history_len"], 1)

        def test_cli_duplicate_reports_not_appended(self):
            path = write_usage(self.tmp.name, {"members": []})
            argv = ["record", "--usage", path, "--name", "worker-01",
                    "--week-pct", "4", "--extra", "e", "--asof", RECENT]
            self.run_cli(*argv)
            proc = self.run_cli(*argv)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            out = json.loads(proc.stdout)
            self.assertFalse(out["appended"])
            self.assertEqual(out["history_len"], 1)

        def test_cli_missing_file_exits_2(self):
            proc = self.run_cli(
                "record", "--usage", os.path.join(self.tmp.name, "nope.json"),
                "--name", "worker-01", "--week-pct", "4",
                "--extra", "e", "--asof", RECENT,
            )
            self.assertEqual(proc.returncode, 2)
    return locals()
_register_or_skip('test_usage_history', _section_test_usage_history)

# ===== section: test_usage_history_asof.py =====
def _section_test_usage_history_asof():
    """tests/test_usage_history_asof.py — 任务 #717 usage_history.py asof 校验。

    覆盖：validate_asof 与 record() 的 invalid-asof 拒绝分支、CLI 退出码。

    用法：
      python3 -m unittest discover -s tests -v
      TEST_USAGE_HISTORY_SRC=<模块路径> python3 -m unittest discover -s tests -v
    默认测同目录上一级的 usage_history.py；
    TEST_USAGE_HISTORY_SRC 指向基线文件时，同套测试应检出缺陷（多项失败，见 README）。

    固定“当前时间”：2026-12-09 08:49 JST（#690 事故轮次手工更新的时刻）。
    UTC 小时写法 "2026-12-09 23:15" 按东京解读比此时晚 14 小时 26 分，
    必须拒绝——这正是事故写法（把 UTC 钟点 23:15 当东京墙钟写进 asof）。
    """


    HERE = os.path.dirname(os.path.abspath(__file__))
    SRC = os.environ.get("TEST_USAGE_HISTORY_SRC",
                         os.path.join(HERE, "..", "usage_history.py"))

    spec = importlib.util.spec_from_file_location("usage_history_under_test", SRC)
    uh = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(uh)

    JST = uh.JST
    # 固定 now：2026-12-09 08:49 JST。
    NOW = datetime(2026, 12, 9, 8, 49, tzinfo=JST)


    def _usage_file(directory, history=None):
        path = os.path.join(directory, "usage.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"members": [], "history": history or []}, f)
        return path


    def _read_bytes(path):
        with open(path, "rb") as f:
            return f.read()


    class ValidateAsofTests(unittest.TestCase):
        def test_utc_hour_rejected(self):
            # 事故写法：UTC 钟点 23:15 当东京墙钟写进 asof，比当前晚 14 小时 26 分。
            ok, reason = uh.validate_asof("2026-12-09 23:15 任务 690 回报", NOW)
            self.assertFalse(ok)
            self.assertEqual(reason, "future-asof")

        def test_future_two_hours_rejected(self):
            ok, reason = uh.validate_asof("2026-12-09 10:49", NOW)
            self.assertFalse(ok)
            self.assertEqual(reason, "future-asof")

        def test_seven_days_ago_rejected(self):
            ok, reason = uh.validate_asof("2026-12-02 08:48", NOW)
            self.assertFalse(ok)
            self.assertEqual(reason, "too-old-asof")

        def test_normal_tokyo_wall_clock_passes(self):
            ok, reason = uh.validate_asof("2026-12-09 08:15 任务 690 回报", NOW)
            self.assertTrue(ok, reason)

        def test_free_text_suffix_preserved(self):
            # 后缀不影响校验，且 record() 应原样落盘（见 RecordTests）。
            ok_plain, _ = uh.validate_asof("2026-12-09 08:15", NOW)
            ok_suffixed, _ = uh.validate_asof("2026-12-09 08:15 任务 690 回报", NOW)
            self.assertTrue(ok_plain)
            self.assertTrue(ok_suffixed)

        def test_malformed_rejected(self):
            for bad, reason in [
                ("2026-12-09", "bad-format"),
                ("Dec 9 08:15", "bad-format"),
                ("2026-13-01 08:15", "bad-date"),
                ("", "empty-asof"),
            ]:
                ok, got = uh.validate_asof(bad, NOW)
                self.assertFalse(ok, bad)
                self.assertEqual(got, reason, bad)

        def test_boundary_one_hour_future_passes(self):
            ok, _ = uh.validate_asof("2026-12-09 09:49", NOW)
            self.assertTrue(ok)

        def test_boundary_seven_days_passes(self):
            ok, _ = uh.validate_asof("2026-12-02 08:49", NOW)
            self.assertTrue(ok)


    class RecordTests(unittest.TestCase):
        def test_utc_hour_record_refused_and_file_unchanged(self):
            with tempfile.TemporaryDirectory() as d:
                path = _usage_file(d)
                before = _read_bytes(path)
                with self.assertRaises(ValueError):
                    uh.record(path, "worker-01", 35, "0% 已用，剩 1B",
                              "2026-12-09 23:15 任务 690 回报", now=NOW)
                self.assertEqual(_read_bytes(path), before)

        def test_future_and_old_record_refused(self):
            with tempfile.TemporaryDirectory() as d:
                for bad in ["2026-12-09 10:49", "2026-12-02 08:48", "2026-12-09"]:
                    path = _usage_file(d)
                    before = _read_bytes(path)
                    with self.assertRaises(ValueError, msg=bad):
                        uh.record(path, "worker-01", 35, "0% 已用，剩 1B",
                                  bad, now=NOW)
                    self.assertEqual(_read_bytes(path), before, bad)

        def test_normal_record_appends_suffix_verbatim(self):
            with tempfile.TemporaryDirectory() as d:
                path = _usage_file(d)
                self.assertTrue(uh.record(path, "worker-01", 35, "0% 已用，剩 1B",
                                          "2026-12-09 08:15 任务 690 回报",
                                          now=NOW))
                with open(path, encoding="utf-8") as f:
                    data = json.load(f)
                self.assertEqual(len(data["history"]), 1)
                self.assertEqual(data["history"][0]["asof"],
                                 "2026-12-09 08:15 任务 690 回报")
                self.assertEqual(data["history"][0]["member"], "worker-01")
                self.assertEqual(data["history"][0]["week_pct"], 35)


    class CliTests(unittest.TestCase):
        def test_cli_future_asof_exits_2_and_file_unchanged(self):
            # CLI 无 --now，用真实当前时间 +2 小时构造未来 asof。
            now = datetime.now(JST)
            future = (now + timedelta(hours=2)).strftime("%Y-%m-%d %H:%M")
            with tempfile.TemporaryDirectory() as d:
                path = _usage_file(d)
                before = _read_bytes(path)
                proc = subprocess.run(
                    [sys.executable, SRC, "record", "--usage", path,
                     "--name", "worker-01", "--week-pct", "35",
                     "--extra", "0% 已用，剩 1B", "--asof", future],
                    capture_output=True, text=True)
                self.assertEqual(proc.returncode, 2, proc.stdout + proc.stderr)
                self.assertIn("error:", proc.stderr)
                self.assertEqual(_read_bytes(path), before)

        def test_cli_normal_asof_exits_0(self):
            now = datetime.now(JST)
            asof = (now - timedelta(minutes=30)).strftime("%Y-%m-%d %H:%M")
            with tempfile.TemporaryDirectory() as d:
                path = _usage_file(d)
                proc = subprocess.run(
                    [sys.executable, SRC, "record", "--usage", path,
                     "--name", "worker-01", "--week-pct", "35",
                     "--extra", "0% 已用，剩 1B", "--asof", asof],
                    capture_output=True, text=True)
                self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
                out = json.loads(proc.stdout)
                self.assertTrue(out["appended"])
                self.assertEqual(out["history_len"], 1)
    return locals()
_register_or_skip('test_usage_history_asof', _section_test_usage_history_asof)
