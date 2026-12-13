#!/usr/bin/env python3
"""Tests for claimed_age_check.py (task #1144). Run: python3 -m unittest."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "claimed_age_check.py"
NOW = "2026-12-14T05:00:00Z"


def task(**kw):
    base = {"id": 1, "title": "t", "assignee": "worker-01",
            "status": "claimed", "createdAt": "2026-12-14T03:00:00Z",
            "updatedAt": "2026-12-14T03:00:00Z",
            "claimedBy": "worker-01",
            "claimExpiresAt": "2026-12-14T06:30:00Z"}
    base.update(kw)
    return base


class ClaimedAgeCheckTest(unittest.TestCase):
    def run_cli(self, payload, *extra, raw=None):
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False) as f:
            f.write(raw if raw is not None else json.dumps(payload))
            path = f.name
        return subprocess.run(
            [sys.executable, str(SCRIPT), path, "--now", NOW, *extra],
            capture_output=True, text=True)

    def test_overdue_exit1_text(self):
        r = self.run_cli([task(id=7, title="stuck one")])
        self.assertEqual(r.returncode, 1, r.stderr)
        self.assertIn("#7", r.stdout)
        self.assertIn("member=worker-01", r.stdout)
        self.assertIn("ageMin=120", r.stdout)
        self.assertIn("stuck one", r.stdout)

    def test_not_overdue_exit0(self):
        r = self.run_cli([task(updatedAt="2026-12-14T04:50:00Z")])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("overdue=0", r.stdout)

    def test_exactly_threshold_exit0(self):
        # updated 40 min before now, default threshold 40: not overdue.
        r = self.run_cli([task(updatedAt="2026-12-14T04:20:00Z")])
        self.assertEqual(r.returncode, 0, r.stderr)

    def test_bad_json_exit2(self):
        r = self.run_cli(None, raw="{not json")
        self.assertEqual(r.returncode, 2)

    def test_bad_structure_exit2(self):
        r = self.run_cli({"nope": []})
        self.assertEqual(r.returncode, 2)

    def test_json_overdue_fields(self):
        r = self.run_cli([task(id=9)], "--json")
        self.assertEqual(r.returncode, 1, r.stderr)
        d = json.loads(r.stdout)
        self.assertEqual(d["overdueCount"], 1)
        row = d["overdue"][0]
        self.assertEqual(row["id"], 9)
        self.assertEqual(row["member"], "worker-01")
        self.assertEqual(row["ageMinutes"], 120.0)
        self.assertEqual(row["leaseRemainingMinutes"], 90.0)

    def test_json_none_exit0(self):
        r = self.run_cli([], "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        d = json.loads(r.stdout)
        self.assertEqual(d["claimedCount"], 0)
        self.assertEqual(d["overdue"], [])

    def test_tasks_key_and_created_fallback(self):
        t = task(id=3)
        del t["updatedAt"]  # age from createdAt (120 min) -> overdue
        r = self.run_cli({"tasks": [t]}, "--json")
        self.assertEqual(r.returncode, 1, r.stderr)
        self.assertEqual(json.loads(r.stdout)["overdue"][0]["id"], 3)

    def test_custom_threshold(self):
        payload = [task(updatedAt="2026-12-14T04:30:00Z")]  # 30 min old
        self.assertEqual(self.run_cli(payload).returncode, 0)
        r = self.run_cli(payload, "--threshold-min", "10")
        self.assertEqual(r.returncode, 1, r.stderr)

    def test_bad_threshold_exit2(self):
        r = self.run_cli([task()], "--threshold-min", "-5")
        self.assertEqual(r.returncode, 2)

    def test_bad_now_exit2(self):
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False) as f:
            f.write("[]")
            path = f.name
        r = subprocess.run([sys.executable, str(SCRIPT), path,
                            "--now", "not-a-time"],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 2)

    def test_non_claimed_ignored_and_lease_null(self):
        old_done = task(id=4, status="done")
        no_lease = task(id=5, claimExpiresAt=None)
        r = self.run_cli([old_done, no_lease], "--json")
        self.assertEqual(r.returncode, 1, r.stderr)
        d = json.loads(r.stdout)
        self.assertEqual([row["id"] for row in d["overdue"]], [5])
        self.assertIsNone(d["overdue"][0]["leaseRemainingMinutes"])

    def test_missing_file_exit2(self):
        r = subprocess.run([sys.executable, str(SCRIPT),
                            "/nonexistent/tasks.json", "--now", NOW],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 2)


if __name__ == "__main__":
    unittest.main()
