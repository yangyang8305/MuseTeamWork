#!/usr/bin/env python3
"""Tests for fleet_ws.py --fallback-bus (task #680).

只用标准库与本地桩，不连现网、不读真实凭证文件：
fleet-ws 一侧桩 fleet_ws.request，中转一侧桩 fleet_ws.bus_mcp
（或在令牌测试里桩 build_opener）；凭证用临时文件里的假值。
运行：python3 -m unittest discover -s tests -v
（在 task-680/ 目录下；或 python3 tests/test_fleet_ws_fallback_bus.py）
"""
import base64
import contextlib
import hashlib
import io
import json
import os
import sys
import tempfile
import unittest
import urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)

import importlib.util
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


if __name__ == "__main__":
    unittest.main()
