#!/usr/bin/env python3
"""Tests for suite_duration_trend.py --json-out (#1014, stdlib only).

Run: python3 test_suite_duration_trend_json_out.py
Script under test: env SUITE_TREND_SCRIPT, else ../suite_duration_trend.py
relative to this file, else ./suite_duration_trend.py.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
CANDIDATES = [os.environ.get("SUITE_TREND_SCRIPT"),
              os.path.join(HERE, "..", "suite_duration_trend.py"),
              os.path.join(HERE, "suite_duration_trend.py")]
SCRIPT = next(p for p in CANDIDATES if p and os.path.exists(p))


def run(rows, extra=()):
    with tempfile.TemporaryDirectory() as d:
        summary = os.path.join(d, "run-summary.jsonl")
        out_json = os.path.join(d, "suite-duration-trend-latest.json")
        with open(summary, "w", encoding="utf-8") as f:
            for r in rows:
                f.write(r if isinstance(r, str) else json.dumps(r))
                f.write("\n")
        proc = subprocess.run(
            [sys.executable, SCRIPT, summary, "--json-out", out_json, *extra],
            capture_output=True, text=True, timeout=30)
        payload = None
        if os.path.exists(out_json):
            with open(out_json, encoding="utf-8") as f:
                payload = json.load(f)
        return proc.returncode, proc.stdout + proc.stderr, payload


def rows(suite, values):
    return [{"suite": suite, "elapsed_seconds": v} for v in values]


class TestJsonOut(unittest.TestCase):
    def test_warning_payload_fields_and_exit_1(self):
        rc, out, p = run(rows("tests-stubs", [100, 100, 100, 100, 155.5]))
        self.assertEqual(rc, 1, out)
        self.assertIn("verdict=warning", out)
        self.assertRegex(p["generatedAt"], r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
        self.assertEqual(p["window"], 20)
        (s,) = p["suites"]
        self.assertEqual(s["suite"], "tests-stubs")
        self.assertEqual(s["latest"], 155.5)
        self.assertEqual(s["median"], 100.0)
        self.assertAlmostEqual(s["pct"], 55.5)
        self.assertAlmostEqual(s["diff"], 55.5)
        self.assertEqual(s["prior_samples"], 4)
        self.assertEqual(s["total_samples"], 5)
        self.assertEqual(s["verdict"], "warning")
        self.assertEqual(p["summary"]["warning_suites"], 1)
        self.assertEqual(p["summary"]["valid_records"], 5)
        self.assertEqual(p["summary"]["bad_lines"], 0)

    def test_ok_and_unknown_nulls_exit_0(self):
        rc, out, p = run(rows("python", [100, 100, 100, 110]) +
                         rows("solo", [42]))
        self.assertEqual(rc, 0, out)
        by = {s["suite"]: s for s in p["suites"]}
        self.assertEqual(by["python"]["verdict"], "ok")
        self.assertEqual(by["solo"]["verdict"], "unknown")
        self.assertIsNone(by["solo"]["median"])
        self.assertIsNone(by["solo"]["pct"])
        self.assertIsNone(by["solo"]["diff"])
        self.assertEqual(p["summary"]["warning_suites"], 0)

    def test_inf_pct_written_as_string(self):
        rc, out, p = run(rows("zero", [0, 0, 0, 100]))
        self.assertEqual(rc, 1, out)
        self.assertEqual(p["suites"][0]["pct"], "inf")
        self.assertEqual(p["suites"][0]["verdict"], "warning")

    def test_bad_lines_counted_in_summary(self):
        rc, out, p = run(rows("python", [100, 100, 100, 110]) + ["{oops"])
        self.assertEqual(rc, 0, out)
        self.assertEqual(p["summary"]["bad_lines"], 1)
        self.assertEqual(p["summary"]["total_lines"], 5)

    def test_window_zero_written_as_all(self):
        rc, out, p = run(rows("python", [100, 100, 100, 110]),
                         extra=("--window", "0"))
        self.assertEqual(rc, 0, out)
        self.assertEqual(p["window"], "all")

    def test_json_out_write_failure_exit_2(self):
        with tempfile.TemporaryDirectory() as d:
            summary = os.path.join(d, "run-summary.jsonl")
            with open(summary, "w", encoding="utf-8") as f:
                for r in rows("python", [100, 100, 100, 110]):
                    f.write(json.dumps(r) + "\n")
            proc = subprocess.run(
                [sys.executable, SCRIPT, summary, "--json-out",
                 os.path.join(d, "no-such-dir", "x.json")],
                capture_output=True, text=True, timeout=30)
        self.assertEqual(proc.returncode, 2, proc.stdout + proc.stderr)
        self.assertIn("cannot write", proc.stderr)


if __name__ == "__main__":
    unittest.main(verbosity=2)
