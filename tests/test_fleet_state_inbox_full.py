#!/usr/bin/env python3
"""Tests for #679: fleet_state.py --full inbox output.

Runs fleet_state.py as a subprocess against a stub HTTP service that
returns canned /api/events and /mcp responses, so nothing touches the
live relay. The stub inbox is set per test via CONFIG["inbox_messages"].
Run: python3 -m unittest discover -s tests -v   (from the task-679 dir)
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
    "inbox_messages": [],
}

LONG_BODY = "A" * 120 + "TAIL-UNIQUE-12345" + "B" * 150
SHORT_BODY = "hello, short message"


def make_msg(msg_id, sender, created, body):
    return {"id": msg_id, "from": sender, "createdAt": created, "body": body}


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
            self._json({"events": []})
        else:
            self._json({"error": "not found"}, status=404)

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length).decode() or "{}")
        tool = body.get("params", {}).get("name", "")
        canned = {"bus_list_tasks": {"tasks": []},
                  "bus_inbox": {"messages": CONFIG["inbox_messages"]},
                  "bus_agents": {}}.get(tool, {})
        self._json({"jsonrpc": "2.0", "id": 1, "result": {"content": [
            {"type": "text", "text": json.dumps(canned)}]}})


class InboxFullTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), StubHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.tmp = tempfile.mkdtemp(prefix="inbox-full-test-")
        # Dummy credential files so the script can start.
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
        return env

    def _run(self, *args):
        return subprocess.run(
            [sys.executable, os.path.join(self.tmp, "fleet_state.py"), *args],
            capture_output=True, text=True, timeout=30, env=self._env())

    def test_1_default_truncates_long_message(self):
        """Default mode: long body is truncated, tail never appears."""
        CONFIG["inbox_messages"] = [
            make_msg(42, "chovy", "2026-12-09T07:00:00.000Z", LONG_BODY)]
        r = self._run()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("A" * 120, r.stdout)
        self.assertNotIn("TAIL-UNIQUE-12345", r.stdout)
        self.assertNotIn("B" * 150, r.stdout)

    def test_2_full_prints_entire_long_message(self):
        """--full: the whole long body appears, including its tail."""
        CONFIG["inbox_messages"] = [
            make_msg(42, "chovy", "2026-12-09T07:00:00.000Z", LONG_BODY)]
        r = self._run("--full")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn(LONG_BODY, r.stdout)
        self.assertIn("TAIL-UNIQUE-12345", r.stdout)

    def test_3_empty_inbox_default_no_error(self):
        """Empty inbox, default mode: header printed, exit 0, no traceback."""
        CONFIG["inbox_messages"] = []
        r = self._run()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("== inbox latest 5:", r.stdout)
        self.assertNotIn("Traceback", r.stdout + r.stderr)

    def test_4_empty_inbox_full_no_error(self):
        """Empty inbox, --full mode: header printed, exit 0, no traceback."""
        CONFIG["inbox_messages"] = []
        r = self._run("--full")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("== inbox latest 5:", r.stdout)
        self.assertNotIn("Traceback", r.stdout + r.stderr)

    def test_5_full_lines_carry_id_sender_time(self):
        """--full: every line carries id, sender and time."""
        CONFIG["inbox_messages"] = [
            make_msg(42, "chovy", "2026-12-09T07:00:00.000Z", LONG_BODY),
            make_msg(43, "worker-01", "2026-12-09T08:30:00.000Z", SHORT_BODY)]
        r = self._run("--full")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("#42 from chovy at 07:00:00Z", r.stdout)
        self.assertIn("#43 from worker-01 at 08:30:00Z", r.stdout)

    def test_6_default_lines_carry_id_sender_time(self):
        """Default mode: lines still carry id, sender and time."""
        CONFIG["inbox_messages"] = [
            make_msg(42, "chovy", "2026-12-09T07:00:00.000Z", LONG_BODY),
            make_msg(43, "worker-01", "2026-12-09T08:30:00.000Z", SHORT_BODY)]
        r = self._run()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("#42 from chovy at 07:00:00Z", r.stdout)
        self.assertIn("#43 from worker-01 at 08:30:00Z", r.stdout)

    def test_7_short_message_unchanged_in_both_modes(self):
        """A short body is printed whole in both default and --full mode."""
        CONFIG["inbox_messages"] = [
            make_msg(42, "chovy", "2026-12-09T07:00:00.000Z", SHORT_BODY)]
        for args in ((), ("--full",)):
            r = self._run(*args)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn(SHORT_BODY, r.stdout)

    def test_8_full_works_with_since_seq_arg(self):
        """--full works whether it comes before or after since_seq."""
        CONFIG["inbox_messages"] = [
            make_msg(42, "chovy", "2026-12-09T07:00:00.000Z", LONG_BODY)]
        for args in (("0", "--full"), ("--full", "0")):
            r = self._run(*args)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn(LONG_BODY, r.stdout)


if __name__ == "__main__":
    unittest.main(verbosity=2)
