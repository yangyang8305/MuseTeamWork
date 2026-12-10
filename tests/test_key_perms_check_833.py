#!/usr/bin/env python3
"""Tests for key_perms_check.py (task #833).

Run: python3 -m unittest discover -s tests -v   (from task-833/)
or:  python3 tests/test_key_perms_check_833.py
"""

import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "..", "key_perms_check.py")


def run(*paths, cwd=None):
    proc = subprocess.run(
        [sys.executable, SCRIPT, *paths],
        capture_output=True, text=True, cwd=cwd)
    try:
        data = json.loads(proc.stdout) if proc.stdout.strip() else None
    except json.JSONDecodeError:
        data = None
    return proc, data


def touch(path, content="FAKE-SECRET-CONTENT-12345\n", mode=None):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        f.write(content)
    if mode is not None:
        os.chmod(path, mode)


class TestKeyPermsCheck(unittest.TestCase):
    def test_600_file_passes(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "relay-key.txt")
            touch(p, mode=0o600)
            proc, data = run(p)
            self.assertEqual(proc.returncode, 0)
            self.assertEqual(data["summary"], {"total": 1, "passed": 1,
                                               "failed": 0, "skipped": 0})
            item = data["checked"][0]
            self.assertEqual((item["expected"], item["actual"], item["ok"]),
                             ("600", "600", True))

    def test_644_file_fails(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "relay-key.txt")
            touch(p, mode=0o644)
            proc, data = run(p)
            self.assertEqual(proc.returncode, 1)
            item = data["checked"][0]
            self.assertEqual((item["expected"], item["actual"], item["ok"]),
                             ("600", "644", False))

    def test_directory_700_passes(self):
        with tempfile.TemporaryDirectory() as d:
            sub = os.path.join(d, "my-keys")
            os.makedirs(sub)
            os.chmod(sub, 0o700)
            proc, data = run(sub)
            self.assertEqual(proc.returncode, 0)
            item = data["checked"][0]
            self.assertEqual((item["kind"], item["expected"],
                              item["actual"], item["ok"]),
                             ("directory", "700", "700", True))

    def test_directory_755_fails(self):
        with tempfile.TemporaryDirectory() as d:
            sub = os.path.join(d, "my-keys")
            os.makedirs(sub)
            os.chmod(sub, 0o755)
            proc, data = run(sub)
            self.assertEqual(proc.returncode, 1)
            item = data["checked"][0]
            self.assertEqual((item["kind"], item["actual"], item["ok"]),
                             ("directory", "755", False))

    def test_missing_file_errors(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "no-such-token.txt")
            proc, data = run(p)
            self.assertEqual(proc.returncode, 1)
            item = data["checked"][0]
            self.assertFalse(item["ok"])
            self.assertEqual(item["error"], "missing")
            self.assertIsNone(item["actual"])

    def test_non_roster_file_skipped(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "notes.txt")
            touch(p, mode=0o644)
            proc, data = run(p)
            self.assertEqual(proc.returncode, 0)
            self.assertEqual(data["summary"]["total"], 0)
            self.assertEqual(data["summary"]["skipped"], 1)
            self.assertEqual(data["skipped"][0]["reason"], "not in roster")

    def test_json_structure(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "worker-token.txt")
            touch(p, mode=0o600)
            proc, data = run(p)
            self.assertIsNotNone(data)
            self.assertEqual(set(data), {"tool", "checked", "skipped",
                                         "summary"})
            self.assertEqual(data["tool"], "key_perms_check")
            self.assertEqual(set(data["checked"][0]),
                             {"path", "kind", "expected", "actual", "ok",
                              "error"})
            self.assertEqual(set(data["summary"]),
                             {"total", "passed", "failed", "skipped"})

    def test_token_txt_name_detected(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "fleet-ws-token.txt")
            touch(p, mode=0o640)
            proc, data = run(p)
            self.assertEqual(proc.returncode, 1)
            self.assertEqual(len(data["checked"]), 1)
            self.assertEqual(data["checked"][0]["actual"], "640")

    def test_pem_file_detected(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "server.pem")
            touch(p, mode=0o600)
            proc, data = run(p)
            self.assertEqual(proc.returncode, 0)
            self.assertEqual(len(data["checked"]), 1)

    def test_id_file_detected(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "id_ed25519")
            touch(p, mode=0o644)
            proc, data = run(p)
            self.assertEqual(proc.returncode, 1)
            self.assertEqual(data["checked"][0]["actual"], "644")

    def test_no_credential_content_leaked(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "chovy-agent-token.txt")
            touch(p, content="TOPSECRET-VALUE-98765\n", mode=0o600)
            proc, data = run(p)
            self.assertNotIn("TOPSECRET-VALUE-98765", proc.stdout)
            self.assertNotIn("TOPSECRET-VALUE-98765", proc.stderr)

    def test_recursive_walk_finds_nested_credential(self):
        with tempfile.TemporaryDirectory() as d:
            nested = os.path.join(d, "repo", "live406", "relay-key.txt")
            touch(nested, mode=0o660)
            touch(os.path.join(d, "repo", "README.md"), mode=0o644)
            proc, data = run(os.path.join(d, "repo"))
            self.assertEqual(proc.returncode, 1)
            self.assertEqual(len(data["checked"]), 1)
            self.assertTrue(data["checked"][0]["path"].endswith(
                "live406/relay-key.txt"))
            self.assertEqual(data["checked"][0]["actual"], "660")

    def test_no_args_usage_error(self):
        proc = subprocess.run([sys.executable, SCRIPT],
                              capture_output=True, text=True)
        self.assertEqual(proc.returncode, 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
