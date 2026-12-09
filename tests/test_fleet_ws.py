#!/usr/bin/env python3
"""test_fleet_ws.py — 任务 #574 fleet_ws.py 测试。

覆盖 fleet-ws 三个操作（list/get/put）与 sha256 核对、令牌缺失报错、
读回不一致、服务端 404、--help、令牌请求头。只用标准库；用本机桩
HTTP 服务模拟 fleet-ws，不联网、不读真实令牌（令牌用临时文件里的
假值）、不动现网文件。测试按仓库布局跑：被测脚本从 work-574 根目录
（tests 的父目录）导入。

运行：在 work-574 目录下 python3 tests/test_fleet_ws.py，
或 python3 -m unittest discover -s tests -v。
"""
import hashlib
import http.server
import importlib.util
import json
import os
import socketserver
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path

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


if __name__ == "__main__":
    unittest.main(verbosity=2)
