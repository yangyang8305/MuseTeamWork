#!/usr/bin/env python3
"""Tests for #379: fleet_state.py headSeq printing + verify_headseq.py.

Runs both scripts as subprocesses against a stub HTTP service that returns
fake /api/events (with or without headSeq), /api/state and /mcp responses,
so nothing touches the live relay or console.
Run: python3 -m unittest discover -s tests -v   (from the work-379 dir)
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.dirname(HERE)

# Mutable canned responses, set per test.
CONFIG = {
    "events_payload": {"events": []},
    "console_seq": 0,
}


class StubHandler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _json(self, obj, status=200):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/api/events"):
            self._json(CONFIG["events_payload"])
        elif self.path.startswith("/api/state"):
            self._json({"now": "2026-12-02T07:00:00.000Z",
                        "seq": CONFIG["console_seq"], "workspace": {}})
        else:
            self._json({"error": "not found"}, status=404)

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length).decode() or "{}")
        tool = body.get("params", {}).get("name", "")
        canned = {"bus_list_tasks": {"tasks": []},
                  "bus_inbox": {"messages": []},
                  "bus_agents": {}}.get(tool, {})
        self._json({"jsonrpc": "2.0", "id": 1, "result": {"content": [
            {"type": "text", "text": json.dumps(canned)}]}})


def events_with_headseq(head=2014, n=3):
    return {"headSeq": head,
            "events": [{"seq": head - n + 1 + i, "type": "task.create",
                        "actor": "chovy", "at": "2026-12-02T06:00:00.000Z",
                        "summary": f"task #{i}"} for i in range(n)]}


class HeadSeqTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), StubHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.tmp = tempfile.mkdtemp(prefix="headseq-test-")
        # Dummy credential files so the scripts can start.
        for name in ("relay-key.txt", "chovy-agent-token.txt"):
            open(os.path.join(cls.tmp, name), "w").write("dummy\n")
        # fleet_state.py reads its credentials from its own directory.
        shutil.copy(os.path.join(WORK, "fleet_state.py"),
                    os.path.join(cls.tmp, "fleet_state.py"))

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def _env(self):
        env = dict(os.environ)
        env["HTTPS_PROXY"] = ""  # stub is local; no tunnel proxy
        env["FLEET_BUS_BASE"] = f"http://127.0.0.1:{self.port}"
        env["FLEET_CONSOLE_BASE"] = f"http://127.0.0.1:{self.port}"
        env["FLEET_BUS_KEY_FILE"] = os.path.join(self.tmp, "relay-key.txt")
        env["FLEET_BUS_TOKEN_FILE"] = os.path.join(self.tmp, "chovy-agent-token.txt")
        return env

    def _run(self, script, env):
        return subprocess.run(
            [sys.executable, os.path.join(self.tmp if script == "fleet_state.py" else WORK, script)],
            capture_output=True, text=True, timeout=30, env=env)

    def test_1_fleet_state_prints_headseq_value(self):
        """fleet_state.py: response has headSeq -> prints the value."""
        CONFIG["events_payload"] = events_with_headseq(head=2014, n=3)
        r = self._run("fleet_state.py", self._env())
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("== headSeq 2014, events returned 3", r.stdout)

    def test_2_fleet_state_prints_none_when_field_missing(self):
        """fleet_state.py: no headSeq field -> prints None, no error."""
        CONFIG["events_payload"] = {"events": [
            {"seq": 2012, "type": "task.create", "actor": "chovy",
             "at": "2026-12-02T06:00:00.000Z", "summary": "task #1"},
            {"seq": 2013, "type": "task.create", "actor": "chovy",
             "at": "2026-12-02T06:00:00.000Z", "summary": "task #2"}]}
        r = self._run("fleet_state.py", self._env())
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("== headSeq None, events returned 2", r.stdout)
        self.assertNotIn("events error", r.stdout)

    def test_3_fleet_state_empty_events_headseq_still_read(self):
        """fleet_state.py: events empty but headSeq present -> still printed."""
        CONFIG["events_payload"] = {"headSeq": 2014, "events": []}
        r = self._run("fleet_state.py", self._env())
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("== headSeq 2014, events returned 0", r.stdout)

    def test_4_verify_all_agree_exits_0(self):
        """verify_headseq.py: headSeq == max event seq == console seq -> 0."""
        CONFIG["events_payload"] = events_with_headseq(head=2014, n=3)
        CONFIG["console_seq"] = 2014
        r = self._run("verify_headseq.py", self._env())
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("headSeq=2014 maxEventSeq=2014 consoleSeq=2014", r.stdout)

    def test_5_verify_missing_headseq_exits_1(self):
        """verify_headseq.py: relay has no headSeq -> exit 1, prints 3 values."""
        CONFIG["events_payload"] = {"events": [
            {"seq": 2012, "type": "task.create", "actor": "chovy",
             "at": "2026-12-02T06:00:00.000Z", "summary": "task #1"},
            {"seq": 2013, "type": "task.create", "actor": "chovy",
             "at": "2026-12-02T06:00:00.000Z", "summary": "task #2"}]}
        CONFIG["console_seq"] = 2013
        r = self._run("verify_headseq.py", self._env())
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("headSeq=None maxEventSeq=2013 consoleSeq=2013", r.stdout)

    def test_6_verify_max_event_seq_mismatch_exits_1(self):
        """verify_headseq.py: headSeq != max event seq -> exit 1."""
        CONFIG["events_payload"] = events_with_headseq(head=2014, n=3)
        CONFIG["console_seq"] = 2014
        # Corrupt one event seq so the max no longer matches headSeq.
        CONFIG["events_payload"]["events"][2]["seq"] = 2020
        r = self._run("verify_headseq.py", self._env())
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("headSeq=2014 maxEventSeq=2020 consoleSeq=2014", r.stdout)

    def test_7_verify_console_seq_mismatch_exits_1(self):
        """verify_headseq.py: headSeq != console seq -> exit 1."""
        CONFIG["events_payload"] = events_with_headseq(head=2014, n=3)
        CONFIG["console_seq"] = 1999
        r = self._run("verify_headseq.py", self._env())
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("headSeq=2014 maxEventSeq=2014 consoleSeq=1999", r.stdout)


if __name__ == "__main__":
    unittest.main(verbosity=2)
