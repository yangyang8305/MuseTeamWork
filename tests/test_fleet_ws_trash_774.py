#!/usr/bin/env python3
"""任务 #774：共享工作区文件回收站（fleet-ws 侧）测试。

跑真实服务逻辑：用临时 FLEET_WS_ROOT 与测试令牌启动 node 服务（不碰
真实令牌、不联网、不部署），经 HTTP 验收 DELETE 移入回收站、恢复、
彻底删除与 7 天清理。

用法：
  python3 tests/test_fleet_ws_trash_774.py [--server <fleet-ws.mjs>]
默认测本任务交付的 fleet-ws-trash-774.mjs；传基线
fleet-ws-v82-scan.mjs 则应失败（对照，证明测试能检出改动）。
"""
import argparse
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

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


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--server", default=DEFAULT_SERVER)
    args, rest = ap.parse_known_args()
    FleetWsTest.server_path = os.path.abspath(args.server)
    unittest.main(argv=[sys.argv[0]] + rest, verbosity=2)
