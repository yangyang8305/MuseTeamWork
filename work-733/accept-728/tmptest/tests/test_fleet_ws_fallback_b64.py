#!/usr/bin/env python3
"""Tests for fleet_ws.py --fallback-bus .b64 decoding (task #685).

背景：fleet_ws.py get --fallback-bus 取只在中转存储的 .b64 文件时，
bus 路径返回未解码的 base64 文本，而 fleet-ws 路径会解码，两路行为
不一致。修法：--fallback-bus 的 get 路径里，文件名以 .b64 结尾时对
中转返回的内容先 base64 解码再写盘与打印；非 .b64 文件行为不变；
--sha256 核对对解码后字节生效；解码失败明确报错、不写坏文件。
任务 #728 把同一口径扩到 fleet-ws 路：fleet-ws 返回的 .b64 文本
同样先解码（见第 7 项，现断言解码后取回）。

只用标准库与本地桩，不连现网、不读真实凭证文件：
fleet-ws 一侧桩 fleet_ws.request，中转一侧桩 fleet_ws.bus_mcp；
凭证用临时文件里的假值。
运行：python3 -m unittest discover -s tests -v
（在 task-685/work/ 目录下；或 python3 tests/test_fleet_ws_fallback_b64.py）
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


class FallbackB64Test(unittest.TestCase):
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

    # 7. 任务 #728 改口径：fleet-ws 路 .b64 同样先解码再写盘与打印，
    #    与 fallback 路一致；仍不调中转。旧断言（原样返回）随 #728 作废。
    def test_b64_fleet_ws_path_decodes_now(self):
        original = b"decoded-by-fleet-ws-now"
        encoded = base64.b64encode(original).decode()

        def request(opener, base_url, token, method, url_path,
                    data=None, timeout=60):
            return 200, encoded.encode()
        fleet_ws.request = request
        self.stub_bus(lambda n, a: {"path": "x", "text": "nope"})
        code, out, err = self.run_main(
            ["get", "x.py.b64", "--fallback-bus"])
        self.assertEqual(code, 0, err.getvalue())
        self.assertEqual(out.buffer.getvalue(), original)
        self.assertNotIn("source: bus", err.getvalue())
        sha = hashlib.sha256(original).hexdigest()
        self.assertIn("bytes: %d sha256: %s" % (len(original), sha),
                      err.getvalue())
        self.assertEqual(self.bus_calls, [])


if __name__ == "__main__":
    unittest.main()
