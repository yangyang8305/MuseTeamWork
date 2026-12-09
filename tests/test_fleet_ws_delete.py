#!/usr/bin/env python3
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
import importlib.util
import io
import json
import os
import sys
import tempfile
import threading
import unittest
from contextlib import redirect_stderr, redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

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


if __name__ == "__main__":
    unittest.main(verbosity=2)
