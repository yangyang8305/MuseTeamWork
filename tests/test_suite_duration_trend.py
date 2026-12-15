#!/usr/bin/env python3
"""Tests for suite_duration_trend.py (spec-driven, stdlib only).

Run: python3 test_suite_duration_trend.py
The script under test is taken from the repo root (parent of tests/),
falling back to the same directory as this file (delivery layout);
override with env SUITE_TREND_SCRIPT.
"""
import json
import os
import statistics
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
_ROOT_SCRIPT = os.path.join(os.path.dirname(HERE), "suite_duration_trend.py")
SCRIPT = os.environ.get(
    "SUITE_TREND_SCRIPT",
    _ROOT_SCRIPT if os.path.exists(_ROOT_SCRIPT)
    else os.path.join(HERE, "suite_duration_trend.py"))


def run_script(rows, extra_args=(), script=SCRIPT):
    """rows: list of dicts (JSON-encoded) or raw strings. Returns (rc, stdout)."""
    with tempfile.NamedTemporaryFile("w", suffix=".jsonl", delete=False) as f:
        for r in rows:
            f.write(r if isinstance(r, str) else json.dumps(r))
            f.write("\n")
        path = f.name
    try:
        proc = subprocess.run([sys.executable, script, path, *extra_args],
                              capture_output=True, text=True, timeout=30)
        return proc.returncode, proc.stdout + proc.stderr
    finally:
        os.unlink(path)


def suite_rows(suite, elapsed_list):
    return [{"suite": suite, "elapsed_seconds": e} for e in elapsed_list]


class TestSuiteDurationTrend(unittest.TestCase):
    def test_doubling_is_warning_and_nonzero_exit(self):
        # prior median 100s, latest 200s: +100% and +100s -> warning
        rc, out = run_script(suite_rows("python", [100, 100, 100, 100, 200]))
        self.assertNotEqual(rc, 0, out)
        self.assertIn("suite=python", out)
        self.assertIn("verdict=warning", out)
        self.assertIn("warning_suites=1", out)

    def test_pct_over_30_but_abs_within_20_not_warning(self):
        # prior median 10s, latest 14s: +40% but only +4s -> ok, exit 0
        rc, out = run_script(suite_rows("node-verify", [10, 10, 10, 14]))
        self.assertEqual(rc, 0, out)
        self.assertIn("verdict=ok", out)
        self.assertIn("warning_suites=0", out)

    def test_abs_over_20_but_pct_within_30_not_warning(self):
        # prior median 100s, latest 125s: +25s but only +25% -> ok, exit 0
        rc, out = run_script(suite_rows("python", [100, 100, 100, 125]))
        self.assertEqual(rc, 0, out)
        self.assertIn("verdict=ok", out)

    def test_exactly_at_thresholds_not_warning(self):
        # +30% exactly and +30s: pct is not >30 -> ok.
        # +40% and exactly +20s: diff is not >20 -> ok.
        rc, out = run_script(suite_rows("a", [100, 100, 100, 130]) +
                             suite_rows("b", [50, 50, 50, 70]))
        self.assertEqual(rc, 0, out)
        self.assertNotIn("verdict=warning", out)

    def test_insufficient_prior_samples_unknown_exit_zero(self):
        # only 2 prior samples, huge jump: unknown, not warning, exit 0
        rc, out = run_script(suite_rows("probe", [10, 10, 500]))
        self.assertEqual(rc, 0, out)
        self.assertIn("verdict=unknown", out)
        self.assertIn("prior_samples=2", out)
        # single sample at all: also unknown
        rc, out = run_script(suite_rows("solo", [42]))
        self.assertEqual(rc, 0, out)
        self.assertIn("verdict=unknown", out)
        self.assertIn("prior_samples=0", out)

    def test_bad_lines_skipped_and_counted(self):
        rows = suite_rows("python", [100, 100, 100, 110])
        rows += ["not json at all",
                 '{"suite": "python"}',                       # missing elapsed
                 '{"elapsed_seconds": 5}',                    # missing suite
                 '{"suite": "python", "elapsed_seconds": "x"}',
                 '{"suite": "python", "elapsed_seconds": -3}',
                 ""]
        rc, out = run_script(rows)
        self.assertEqual(rc, 0, out)
        self.assertIn("bad_lines=6", out)
        self.assertIn("verdict=ok", out)

    def test_normal_samples_exit_zero(self):
        rows = (suite_rows("python", [170, 175, 180, 172, 178]) +
                suite_rows("node-verify", [20, 21, 19, 20, 22]))
        rc, out = run_script(rows)
        self.assertEqual(rc, 0, out)
        self.assertIn("warning_suites=0", out)
        self.assertEqual(out.count("verdict=ok"), 2, out)

    def test_median_is_reproducible(self):
        prior = [90, 100, 110, 120]          # median = 105
        latest = 105
        rc, out = run_script(suite_rows("python", prior + [latest]))
        self.assertEqual(rc, 0, out)
        self.assertIn("prior_median_seconds=%.3f" % statistics.median(prior), out)
        self.assertIn("change_pct=0.000", out)
        self.assertIn("diff_seconds=0.000", out)
        self.assertIn("prior_samples=4", out)

    def test_window_limits_prior_samples(self):
        # 30 old samples at 1000s, then 3 at 100s, latest 200s.
        # Default window=20 still includes old 1000s samples -> median 1000, ok.
        # --window 3 uses only the three 100s priors -> +100%/+100s warning.
        rows = suite_rows("python", [1000] * 30 + [100, 100, 100, 200])
        rc, out = run_script(rows)
        self.assertEqual(rc, 0, out)
        rc, out = run_script(rows, extra_args=("--window", "3"))
        self.assertNotEqual(rc, 0, out)
        self.assertIn("verdict=warning", out)
        self.assertIn("prior_samples=3", out)

    def test_broken_threshold_copy_goes_red(self):
        # Baseline control: a copy with deliberately broken thresholds
        # must FAIL the doubling-warning expectation (i.e. not warn),
        # proving the warning test above can actually catch a regression.
        with open(SCRIPT, encoding="utf-8") as f:
            src = f.read()
        broken = src.replace("WARNING_PCT = 30.0", "WARNING_PCT = 100000.0")
        self.assertNotEqual(broken, src, "threshold constant not found to break")
        with tempfile.NamedTemporaryFile("w", suffix=".py", delete=False) as f:
            f.write(broken)
            broken_path = f.name
        try:
            rows = suite_rows("python", [100, 100, 100, 100, 200])
            rc_good, out_good = run_script(rows)
            rc_broken, out_broken = run_script(rows, script=broken_path)
        finally:
            os.unlink(broken_path)
        self.assertNotEqual(rc_good, 0, out_good)
        self.assertIn("verdict=warning", out_good)
        # The broken copy does not warn: the warning assertion would go red on it.
        self.assertEqual(rc_broken, 0, out_broken)
        self.assertNotIn("verdict=warning", out_broken)


class TestSuiteDurationTrendSpecBoundaries(unittest.TestCase):
    """Task 1591 spec additions, hand-derived from the module docstring:
    exit 0 no warning / 1 warning / 2 usage-or-read error; warning needs
    pct > 30 AND diff > 20s (strict); bad lines skipped and counted."""

    def test_missing_file_and_negative_window_exit_2(self):
        proc = subprocess.run(
            [sys.executable, SCRIPT, "/nonexistent/run-summary.jsonl"],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(proc.returncode, 2)
        rc, out = run_script(suite_rows("python", [100, 100, 100, 110]),
                             extra_args=("--window", "-1"))
        self.assertEqual(rc, 2, out)

    def test_zero_prior_median(self):
        # Median 0, latest 25s: pct is infinite, diff 25 > 20 -> warning.
        rc, out = run_script(suite_rows("python", [0, 0, 0, 25]))
        self.assertEqual(rc, 1, out)
        self.assertIn("verdict=warning", out)
        self.assertIn("change_pct=inf", out)
        # Latest exactly 20s: diff is not > 20 -> ok despite infinite pct.
        rc, out = run_script(suite_rows("python", [0, 0, 0, 20]))
        self.assertEqual(rc, 0, out)
        self.assertIn("verdict=ok", out)
        # All zero: pct 0, diff 0 -> ok.
        rc, out = run_script(suite_rows("python", [0, 0, 0, 0]))
        self.assertEqual(rc, 0, out)
        self.assertIn("change_pct=0.000", out)

    def test_bool_empty_suite_and_non_dict_lines_are_bad(self):
        rows = suite_rows("python", [100, 100, 100, 110])
        rows += ['{"suite": "python", "elapsed_seconds": true}',
                 '{"suite": "", "elapsed_seconds": 5}',
                 '[1, 2, 3]', '"just a string"', '42']
        rc, out = run_script(rows)
        self.assertEqual(rc, 0, out)
        self.assertIn("bad_lines=5", out)
        self.assertIn("valid_records=4", out)
        self.assertIn("verdict=ok", out)

    def test_big_decrease_is_not_warning(self):
        # -90% and -90s: a speedup is not a regression.
        rc, out = run_script(suite_rows("python", [100, 100, 100, 10]))
        self.assertEqual(rc, 0, out)
        self.assertIn("verdict=ok", out)
        self.assertIn("change_pct=-90.000", out)
        self.assertIn("diff_seconds=-90.000", out)

    def test_window_zero_uses_all_prior_and_interleaved_latest(self):
        # 25 priors (22x100 then 3x1000 interleaved with another suite):
        # --window 0 median of all 25 = 100 -> latest 200 warns, and the
        # per-suite latest is that suite's last record, not the file's.
        rows = []
        for _ in range(22):
            rows.append({"suite": "python", "elapsed_seconds": 100})
            rows.append({"suite": "probe", "elapsed_seconds": 5})
        rows += suite_rows("python", [1000, 1000, 1000])
        rows.append({"suite": "python", "elapsed_seconds": 200})
        rows.append({"suite": "probe", "elapsed_seconds": 5})
        rc, out = run_script(rows, extra_args=("--window", "0"))
        self.assertEqual(rc, 1, out)
        self.assertIn("suite=python latest_seconds=200.000", out)
        self.assertIn("prior_samples=25", out)
        self.assertIn("prior_median_seconds=100.000", out)
        self.assertIn("window=all", out)


if __name__ == "__main__":
    unittest.main(verbosity=2)
