#!/usr/bin/env python3
"""root_cleanup_plan.py 新测试（任务 #859）。

覆盖：分类、保留最近 3 版、dry-run 不删、--apply 缺确认拒绝、
令牌不出现在输出，另加本地桩 --apply 只删候选、现网 --apply 默认拒绝、
计划项字段完整。
运行：python3 -m unittest discover -s tests -v（在 task-859/ 下）
"""
import http.server
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
TOOL = os.path.join(os.path.dirname(HERE), "root_cleanup_plan.py")
sys.path.insert(0, os.path.dirname(HERE))
import root_cleanup_plan as rcp  # noqa: E402


def entries(*specs):
    out = []
    for s in specs:
        if s.endswith("/"):
            out.append({"name": s[:-1], "type": "dir", "size": 0})
        else:
            out.append({"name": s, "type": "file", "size": 100})
    return out


def paths(plan):
    return {c["path"] for c in plan["candidates"]}


class ClassificationTests(unittest.TestCase):
    def test_smoke_old_vs_recent(self):
        plan = rcp.build_plan(entries(
            "smoke-20261201a.txt", "smoke-20261201a-reply.txt",
            "smoke-20261210x.txt", "smoke-20261211a.txt"),
            today="20261210")
        self.assertEqual(paths(plan),
                         {"smoke-20261201a.txt", "smoke-20261201a-reply.txt"})

    def test_task_work_dirs_keep_latest(self):
        names = ["task-%d/" % n for n in range(800, 810)]
        names += ["work-%d/" % n for n in range(200, 208)]
        plan = rcp.build_plan(entries(*names), today="20261210",
                              keep_task_dirs=5)
        got = paths(plan)
        self.assertEqual(got, {"task-%d" % n for n in range(800, 805)}
                         | {"work-%d" % n for n in range(200, 203)})

    def test_keep_latest_3_baseline_versions_each_family(self):
        names = (["console-v%d.html.b64" % v for v in (103, 106, 107, 108, 109)]
                 + ["server-v%d.mjs.b64" % v for v in (100, 103, 105, 108, 109)])
        plan = rcp.build_plan(entries(*names), today="20261210")
        self.assertEqual(paths(plan), {"console-v103.html.b64",
                                       "console-v106.html.b64",
                                       "server-v100.mjs.b64",
                                       "server-v103.mjs.b64"})
        self.assertEqual(plan["keep_baseline_versions"],
                         {"console": ["v109", "v108", "v107"],
                          "server": ["v109", "v108", "v105"]})

    def test_secret_and_current_never_candidates(self):
        plan = rcp.build_plan(entries(
            ".scan-secret-hits.json", "fleet-ws-token.txt", "relay-key.txt",
            "fleet_ws.py", "console.html", "README.md", "test_x.py",
            "watch2.py.b64", "docs/", "scripts/", ".trash/"),
            today="20261210")
        self.assertEqual(plan["candidate_count"], 0)

    def test_plan_item_fields(self):
        plan = rcp.build_plan(entries("smoke-20260101a.txt"),
                              today="20261210")
        (item,) = plan["candidates"]
        self.assertEqual(item["path"], "smoke-20260101a.txt")
        self.assertEqual(item["category"], "smoke-old")
        self.assertEqual(item["bytes"], 100)
        self.assertIn("20260101", item["basis"])
        self.assertEqual(plan["by_category"]["smoke-old"]["count"], 1)


class CliStubTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = os.path.join(self.tmp.name, "stub")
        os.makedirs(self.root)
        for name in ("smoke-20260101a.txt", "smoke-20261210x.txt",
                     "console-v90.html.b64", "console-v107.html.b64",
                     "console-v108.html.b64", "console-v109.html.b64",
                     "fleet_ws.py"):
            with open(os.path.join(self.root, name), "w") as f:
                f.write("x" * 10)
        for n in range(800, 808):
            d = os.path.join(self.root, "task-%d" % n)
            os.makedirs(d)
            with open(os.path.join(d, "f.txt"), "w") as f:
                f.write("y")
        self.out = os.path.join(self.tmp.name, "plan.json")

    def tearDown(self):
        self.tmp.cleanup()

    def run_tool(self, *extra):
        return subprocess.run(
            [sys.executable, TOOL, "--local-dir", self.root,
             "--today", "20261210", "--out", self.out, *extra],
            capture_output=True, text=True)

    def test_dry_run_deletes_nothing(self):
        before = sorted(os.listdir(self.root))
        r = self.run_tool()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(sorted(os.listdir(self.root)), before)
        plan = json.load(open(self.out))
        self.assertTrue(plan["dry_run"])
        self.assertGreater(plan["candidate_count"], 0)
        self.assertIn("nothing deleted", r.stdout)

    def test_apply_without_confirmation_refused(self):
        before = sorted(os.listdir(self.root))
        r = self.run_tool("--apply")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("refused", r.stderr)
        self.assertEqual(sorted(os.listdir(self.root)), before)
        r2 = self.run_tool("--apply", "--confirm-apply", "yes")
        self.assertNotEqual(r2.returncode, 0)
        self.assertEqual(sorted(os.listdir(self.root)), before)

    def test_apply_with_confirmation_deletes_only_candidates(self):
        r = self.run_tool("--apply", "--confirm-apply", "DELETE-CANDIDATES")
        self.assertEqual(r.returncode, 0, r.stderr)
        remaining = set(os.listdir(self.root))
        self.assertEqual(remaining, {
            "smoke-20261210x.txt", "console-v107.html.b64",
            "console-v108.html.b64", "console-v109.html.b64",
            "fleet_ws.py",
            "task-803", "task-804", "task-805", "task-806", "task-807"})
        plan = json.load(open(self.out))
        self.assertFalse(plan["dry_run"])
        self.assertEqual(sorted(plan["deleted"]),
                         sorted(c["path"] for c in plan["candidates"]))

    def test_live_apply_refused_by_default(self):
        r = subprocess.run(
            [sys.executable, TOOL, "--fleet-ws", "--apply",
             "--confirm-apply", "DELETE-CANDIDATES", "--out", self.out],
            capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("allow-live-apply", r.stderr)


class TokenTests(unittest.TestCase):
    def test_token_not_in_output_or_plan(self):
        fake = "FAKE-TOKEN-DO-NOT-PRINT-859"
        seen = {}

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                seen["token"] = self.headers.get("x-fleet-token")
                body = json.dumps([
                    {"name": "smoke-20260101a.txt", "type": "file",
                     "size": 34},
                    {"name": "fleet_ws.py", "type": "file", "size": 10},
                ]).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *a):
                pass

        srv = http.server.HTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                token_file = os.path.join(tmp, "token.txt")
                with open(token_file, "w") as f:
                    f.write(fake + "\n")
                out = os.path.join(tmp, "plan.json")
                r = subprocess.run(
                    [sys.executable, TOOL, "--fleet-ws",
                     "--base-url", "http://127.0.0.1:%d" % srv.server_port,
                     "--token-file", token_file,
                     "--today", "20261210", "--out", out],
                    capture_output=True, text=True)
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertEqual(seen.get("token"), fake)
                self.assertNotIn(fake, r.stdout)
                self.assertNotIn(fake, r.stderr)
                self.assertNotIn(fake, open(out).read())
                plan = json.load(open(out))
                self.assertEqual(plan["candidate_count"], 1)
        finally:
            srv.shutdown()


if __name__ == "__main__":
    unittest.main()
