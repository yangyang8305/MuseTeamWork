#!/usr/bin/env python3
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
import base64
import contextlib
import hashlib
import io
import os
import sys
import tempfile
import unittest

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


if __name__ == "__main__":
    unittest.main()
