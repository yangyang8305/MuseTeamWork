#!/usr/bin/env python3
"""Tests for smoke_latest_freshness_check.py (#1161)."""
import json
import os
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.path.join(os.path.dirname(os.path.dirname(
    os.path.abspath(__file__))), "smoke_latest_freshness_check.py")
NOW = "2026-12-14T10:00:00+09:00"


def run(payload=None, extra=(), raw=None, path=None):
    """Run script; payload dict written to temp file unless path given."""
    tmp = None
    if path is None:
        fd, path = tempfile.mkstemp(suffix=".json")
        tmp = path
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(raw if raw is not None else json.dumps(payload))
    try:
        r = subprocess.run(
            [sys.executable, SCRIPT, path, "--now", NOW, *extra],
            capture_output=True, text=True)
        return r
    finally:
        if tmp:
            os.unlink(tmp)


def sample(at="2026-12-14T09:00:00+09:00", verdict="pass", name="20261214x"):
    return {"at": at, "name": name, "verdict": verdict}


class FreshnessCheckTest(unittest.TestCase):
    def test_fresh_pass_exit0(self):
        r = run(sample())
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("ok", r.stdout)
        self.assertIn("20261214x", r.stdout)

    def test_stale_exit3_names_name_and_age(self):
        # at 05:00, now 10:00 (+09) -> age 5h > default 3h
        r = run(sample(at="2026-12-14T05:00:00+09:00"))
        self.assertEqual(r.returncode, 3, r.stdout + r.stderr)
        self.assertIn("stale", r.stdout)
        self.assertIn("20261214x", r.stdout)
        self.assertIn("age_hours=5.000", r.stdout)

    def test_non_pass_verdict_exit3(self):
        r = run(sample(verdict="fail"))
        self.assertEqual(r.returncode, 3, r.stdout + r.stderr)
        self.assertIn("fail", r.stdout)

    def test_missing_field_exit2(self):
        for drop in ("at", "name", "verdict"):
            data = sample()
            del data[drop]
            r = run(data)
            self.assertEqual(r.returncode, 2, (drop, r.stdout))
            self.assertIn(drop, r.stdout)

    def test_bad_at_exit2(self):
        r = run(sample(at="not-a-time"))
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertIn("error", r.stdout)

    def test_missing_file_exit2(self):
        r = run(path="/nonexistent/smoke-latest.json")
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertIn("not found", r.stdout)

    def test_json_fields(self):
        r = run(sample(), extra=("--json",))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        d = json.loads(r.stdout)
        self.assertEqual(d["name"], "20261214x")
        self.assertEqual(d["at"], "2026-12-14T09:00:00+09:00")
        self.assertAlmostEqual(d["age_hours"], 1.0)
        self.assertEqual(d["verdict"], "pass")
        self.assertEqual(d["status"], "ok")

    def test_json_stale_status(self):
        r = run(sample(at="2026-12-14T01:00:00+09:00"),
                extra=("--json",))
        self.assertEqual(r.returncode, 3)
        d = json.loads(r.stdout)
        self.assertEqual(d["status"], "stale")
        self.assertAlmostEqual(d["age_hours"], 9.0)

    def test_threshold_boundary_exactly_max_is_fresh(self):
        # age exactly 3h, default threshold 3 -> not stale
        r = run(sample(at="2026-12-14T07:00:00+09:00"))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_threshold_boundary_just_over_is_stale(self):
        # age 3h + 1s -> stale
        r = run(sample(at="2026-12-14T06:59:59+09:00"))
        self.assertEqual(r.returncode, 3, r.stdout + r.stderr)

    def test_custom_max_age_hours(self):
        # age 5h passes with --max-age-hours 6, fails with 4
        data = sample(at="2026-12-14T05:00:00+09:00")
        self.assertEqual(
            run(data, extra=("--max-age-hours", "6")).returncode, 0)
        self.assertEqual(
            run(data, extra=("--max-age-hours", "4")).returncode, 3)

    def test_bad_json_exit2(self):
        r = run(raw="{not json")
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)

    def test_z_suffix_and_timezone_equivalence(self):
        # 2026-12-14T00:00Z == 09:00+09 -> age 1h at NOW
        r = run(sample(at="2026-12-14T00:00:00Z"), extra=("--json",))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertAlmostEqual(json.loads(r.stdout)["age_hours"], 1.0)


if __name__ == "__main__":
    unittest.main()
