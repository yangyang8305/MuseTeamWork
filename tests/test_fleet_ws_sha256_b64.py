#!/usr/bin/env python3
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


if __name__ == "__main__":
    unittest.main(verbosity=2)
