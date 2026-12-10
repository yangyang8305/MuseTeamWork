#!/usr/bin/env python3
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


if __name__ == "__main__":
    unittest.main(verbosity=2)
