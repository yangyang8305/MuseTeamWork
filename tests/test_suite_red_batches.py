#!/usr/bin/env python3
"""Tests for suite_red_batches.py (tasks #1022 + #1028). Run: python3 -m unittest -v

Layout-tolerant: the script may sit beside this file or in the parent
directory (delivered as task-1028/suite_red_batches.py with tests under
task-1028/tests/). The #1022 sample run-summary is embedded below and
materialised to a temp file when no sample file is present, so the suite
is self-contained.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))


def _find(name):
    for base in (HERE, os.path.dirname(HERE)):
        path = os.path.join(base, name)
        if os.path.isfile(path):
            return path
    return None


SCRIPT = _find("suite_red_batches.py") or os.path.join(HERE, "suite_red_batches.py")

SAMPLE_DATA = {"failed_tests": [
    "/home/chovy/repo/tests/test_443.mjs",
    "/home/chovy/repo/tests/test_445.mjs",
    "console accent scope applies to header",
    "/home/chovy/repo/tests/test_console_accent_scope_861.mjs",
    "/home/chovy/repo/tests/test_console_preview_fingerprint_898.mjs",
    "/home/chovy/repo/tests/test_console_search_highlight_850.mjs",
    "/home/chovy/repo/tests/test_console_table_rows_864.mjs",
    "/home/chovy/repo/tests/test_385_frontend_interaction.mjs",
    "/home/chovy/repo/tests/test_console_archive_trigger_0949.mjs",
    "archive trigger shows confirmation dialog",
    "/home/chovy/repo/tests/test_console_saved_views_recent.mjs",
    "/home/chovy/repo/tests/test_console_trash_admin_hint_855.mjs",
    "/home/chovy/repo/tests/test_console_usage_forecast_alert_834.mjs",
    "/home/chovy/repo/tests/test_console_write_auth_808.mjs",
    "tests/test_385_frontend_interaction.mjs",
    "/home/chovy/repo/tests/test_443.mjs",
    "tests/test_console_write_auth_808.mjs",
    "usage forecast alert threshold",
]}


def _sample_path():
    found = _find("sample-run-summary.json")
    if found:
        return found
    fd, path = tempfile.mkstemp(suffix=".json")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(SAMPLE_DATA, fh)
    return path


SAMPLE = _sample_path()

THIRD = [
    "tests/test_443.mjs",
    "tests/test_445.mjs",
    "tests/test_console_accent_scope_861.mjs",
    "tests/test_console_preview_fingerprint_898.mjs",
    "tests/test_console_search_highlight_850.mjs",
    "tests/test_console_table_rows_864.mjs",
]
FOURTH = [
    "tests/test_385_frontend_interaction.mjs",
    "tests/test_console_archive_trigger_0949.mjs",
    "tests/test_console_saved_views_recent.mjs",
    "tests/test_console_trash_admin_hint_855.mjs",
    "tests/test_console_usage_forecast_alert_834.mjs",
    "tests/test_console_write_auth_808.mjs",
]


def run(args, **kw):
    return subprocess.run([sys.executable, SCRIPT] + args,
                          capture_output=True, text=True, **kw)


def run_json(args):
    r = run(args + ["--json"])
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def tmp_json(obj):
    fd, path = tempfile.mkstemp(suffix=".json")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(obj, fh)
    return path


def tmp_log(text):
    fd, path = tempfile.mkstemp(suffix=".log")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write(text)
    return path


def summary_line(suite, failed_tests, total=100, passed=None, failed=None,
                 skipped=0, timestamp="2026-12-12T21:49:00Z", exit_code=1,
                 elapsed=12.5):
    """A full-shape run_tests.py summary record as a `run_tests:` log line."""
    if failed is None:
        failed = len(failed_tests or [])
    if passed is None:
        passed = total - failed - skipped
    record = {"suite": suite, "total": total, "passed": passed,
              "failed": failed, "skipped": skipped,
              "elapsed_seconds": elapsed, "timestamp": timestamp,
              "exit_code": exit_code}
    if failed_tests is not None:
        record["failed_tests"] = failed_tests
    return "run_tests: " + json.dumps(record) + "\n"


class SuiteRedBatchesTest(unittest.TestCase):
    # ---- #1022 existing tests (unchanged semantics) ----
    def test_01_acceptance_exclude_third_batch_next_is_fourth(self):
        args = [SAMPLE]
        for p in THIRD:
            args += ["--exclude", p]
        out = run_json(args)
        self.assertEqual(out["next_batch"], FOURTH)
        self.assertEqual(set(out["next_batch"]), set(FOURTH))
        self.assertEqual(out["remaining_total"], 6)
        self.assertEqual(out["remaining_after_batch"], 0)

    def test_02_absolute_paths_normalised_and_deduped(self):
        path = tmp_json({"failed_tests": [
            "/srv/repo/tests/test_a.mjs", "tests/test_a.mjs",
            "./tests/test_b.mjs", "/srv/repo/tests/test_b.mjs"]})
        try:
            out = run_json([path])
        finally:
            os.unlink(path)
        self.assertEqual(out["unique_files"], 2)
        self.assertEqual(out["next_batch"],
                         ["tests/test_a.mjs", "tests/test_b.mjs"])

    def test_03_non_file_entries_counted_not_batched(self):
        out = run_json([SAMPLE])
        self.assertEqual(out["non_file_count"], 3)
        for entry in out["non_file_entries"]:
            self.assertNotIn(entry, out["next_batch"])
        self.assertTrue(all(p.startswith("tests/") for p in out["next_batch"]))

    def test_04_batch_size_and_remaining(self):
        path = tmp_json({"failed_tests": [f"tests/test_{i}.mjs" for i in range(14)]})
        try:
            out = run_json([path])
            out4 = run_json([path, "--batch-size", "4"])
        finally:
            os.unlink(path)
        self.assertEqual(len(out["next_batch"]), 6)
        self.assertEqual(out["remaining_total"], 14)
        self.assertEqual(out["remaining_after_batch"], 8)
        self.assertEqual(len(out4["next_batch"]), 4)
        self.assertEqual(out4["remaining_after_batch"], 10)

    def test_05_exclude_file_with_comments_and_absolute(self):
        fd, ex = tempfile.mkstemp(suffix=".txt")
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write("# third batch\n")
            for p in THIRD:
                fh.write(f"/home/chovy/repo/{p}\n")
        try:
            out = run_json([SAMPLE, "--exclude-file", ex])
        finally:
            os.unlink(ex)
        self.assertEqual(out["next_batch"], FOURTH)
        self.assertEqual(out["excluded_count"], 6)

    def test_06_plain_log_lines_and_embedded_paths(self):
        path = tmp_log(
            "FAIL /srv/repo/tests/test_x.mjs > renders header\n"
            "FAIL tests/test_x.mjs\n"
            "some bare case name\n"
            "FAIL tests/test_y.mjs:12 assertion failed\n")
        try:
            out = run_json([path])
        finally:
            os.unlink(path)
        self.assertEqual(out["next_batch"],
                         ["tests/test_x.mjs", "tests/test_y.mjs"])
        self.assertEqual(out["non_file_count"], 1)

    def test_07_text_output_and_readonly_input(self):
        with open(SAMPLE, "rb") as fh:
            before = fh.read()
        r = run([SAMPLE, "--exclude", THIRD[0]])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("remaining_total: 11", r.stdout)
        self.assertIn("next_batch (6):", r.stdout)
        with open(SAMPLE, "rb") as fh:
            self.assertEqual(fh.read(), before)

    def test_08_empty_and_all_excluded(self):
        path = tmp_json({"failed_tests": []})
        try:
            out = run_json([path])
        finally:
            os.unlink(path)
        self.assertEqual(out["next_batch"], [])
        self.assertEqual(out["remaining_total"], 0)
        args = [SAMPLE]
        for p in THIRD + FOURTH:
            args += ["--exclude", p]
        out = run_json(args)
        self.assertEqual(out["next_batch"], [])
        self.assertEqual(out["remaining_total"], 0)

    # ---- #1028: run_tests: summary lines in a full suite log ----
    def test_09_true_summaries_win_over_fixture_echoes(self):
        # Fixture echoes (small JSON, bare names and file-shaped) before,
        # between and after the real per-leg summaries; only the real
        # summaries' failed_tests may be batched. This is the reported
        # gap: the old parser took the first failed_tests array in the
        # log (a fixture) and reported unique_files=0 / non_file=3.
        log = (
            "running python leg\n"
            'run_tests: {"failed_tests": ["test_x", "test_y", "test_z"]}\n'
            "FAIL tests/test_should_not_mine.mjs\n"
            + summary_line("python", [
                "/home/chovy/repo/tests/test_py_red.mjs",
                "a bare python case name",
                "tests/test_py_red.mjs",
            ], timestamp="2026-12-12T21:40:00Z")
            + "running tests-stubs leg\n"
            'run_tests: {"failed_tests": ["tests/test_fake_a.mjs", '
            '"tests/test_fake_b.mjs"]}\n'
            + summary_line("tests-stubs", [
                "tests/test_stub_one.mjs",
                "tests/test_*.mjs",
                "/home/chovy/repo/tests/test_stub_two.mjs",
                "stub case name here",
            ], timestamp="2026-12-12T21:49:00Z")
            + 'run_tests: {"failed_tests": ["test_x"]}\n'
        )
        path = tmp_log(log)
        try:
            out = run_json([path])
        finally:
            os.unlink(path)
        self.assertEqual(out["summary_suites"], ["python", "tests-stubs"])
        self.assertEqual(out["unique_files"], 3)
        self.assertEqual(out["next_batch"], [
            "tests/test_py_red.mjs",
            "tests/test_stub_one.mjs",
            "tests/test_stub_two.mjs",
        ])
        self.assertEqual(out["non_file_count"], 2)
        self.assertEqual(out["glob_count"], 1)
        self.assertEqual(out["glob_entries"], ["tests/test_*.mjs"])
        self.assertNotIn("tests/test_fake_a.mjs", out["next_batch"])
        self.assertNotIn("tests/test_should_not_mine.mjs", out["next_batch"])

    def test_10_full_shape_fixture_with_old_timestamp_rejected(self):
        # A fixture echoing a full-shape record for an already-reported
        # suite, with its fixed older sample timestamp, must not replace
        # the real summary; one echoed before the real summary is
        # overwritten by it.
        log = (
            summary_line("python", ["tests/test_fixture_early.mjs"],
                         timestamp="2026-12-08T04:16:23Z")
            + summary_line("python", ["tests/test_real_py.mjs"],
                           timestamp="2026-12-12T21:40:00Z")
            + summary_line("tests-stubs", ["tests/test_real_stub.mjs"],
                           timestamp="2026-12-12T21:49:00Z")
            # echoed during a later leg, after both real summaries
            + summary_line("python", ["tests/test_fixture_late.mjs"],
                           timestamp="2026-12-08T04:16:23Z")
            + summary_line("tests-stubs", ["tests/test_fixture_late2.mjs"],
                           timestamp="2026-01-01T00:00:00Z")
        )
        path = tmp_log(log)
        try:
            out = run_json([path])
        finally:
            os.unlink(path)
        self.assertEqual(out["next_batch"], [
            "tests/test_real_py.mjs", "tests/test_real_stub.mjs"])
        self.assertEqual(out["unique_files"], 2)

    def test_11_last_summary_per_suite_only_rerun_clears_fixed(self):
        # Same suite summarised twice (rerun appended to the log): only
        # the last summary counts, so a fixed red is not re-dispatched;
        # the other suite's last summary still contributes.
        log = (
            summary_line("python", ["tests/test_fixed.mjs",
                                    "tests/test_still_red.mjs"],
                         timestamp="2026-12-12T20:00:00Z")
            + summary_line("tests-stubs", ["tests/test_stub_red.mjs"],
                           timestamp="2026-12-12T20:10:00Z")
            + summary_line("python", ["tests/test_still_red.mjs",
                                      "tests/test_new_red.mjs"],
                           timestamp="2026-12-12T21:00:00Z")
        )
        path = tmp_log(log)
        try:
            out = run_json([path])
        finally:
            os.unlink(path)
        self.assertNotIn("tests/test_fixed.mjs", out["next_batch"])
        self.assertEqual(out["next_batch"], [
            "tests/test_stub_red.mjs",
            "tests/test_still_red.mjs",
            "tests/test_new_red.mjs",
        ])
        self.assertEqual(out["remaining_total"], 3)

    def test_12_passing_last_summary_clears_earlier_reds(self):
        log = (
            summary_line("python", ["tests/test_was_red.mjs"],
                         timestamp="2026-12-12T20:00:00Z")
            + summary_line("python", None, total=100, passed=99, failed=0,
                           skipped=1, timestamp="2026-12-12T21:00:00Z",
                           exit_code=0)
            + summary_line("tests-stubs", ["tests/test_stub_red.mjs"],
                           timestamp="2026-12-12T21:05:00Z")
        )
        path = tmp_log(log)
        try:
            out = run_json([path])
        finally:
            os.unlink(path)
        self.assertEqual(out["next_batch"], ["tests/test_stub_red.mjs"])
        self.assertEqual(out["unique_files"], 1)
        self.assertEqual(out["summary_suites"], ["python", "tests-stubs"])

    def test_13_glob_entries_excluded_everywhere(self):
        # Glob entries never enter a batch and are not non-file case
        # names, in summary lines and in plain JSON input alike.
        path = tmp_json({"failed_tests": [
            "tests/test_*.mjs",
            "/home/chovy/repo/tests/test_*.mjs",
            "verify/test_*.mjs",
            "tests/test_real.mjs",
            "renders * stars [and] brackets",
        ]})
        try:
            out = run_json([path])
        finally:
            os.unlink(path)
        self.assertEqual(out["next_batch"], ["tests/test_real.mjs"])
        self.assertEqual(out["unique_files"], 1)
        self.assertEqual(out["glob_count"], 3)
        self.assertEqual(out["non_file_count"], 1)

    def test_14_inconsistent_or_incomplete_summaries_rejected(self):
        # Counts that do not add up, failed=0 with failed_tests, and
        # missing record fields are fixtures, not summaries; with no
        # qualifying summary the plain-log fallback still applies and
        # the fixture lines themselves are not mined.
        bad_counts = summary_line(
            "python", ["tests/test_bad_counts.mjs"], total=10, passed=9,
            failed=5, skipped=0, timestamp="2026-12-12T21:40:00Z")
        zero_failed = summary_line(
            "python", ["tests/test_zero_failed.mjs"], total=10, passed=10,
            failed=0, skipped=0, timestamp="2026-12-12T21:41:00Z",
            exit_code=0)
        log = (
            bad_counts + zero_failed
            + 'run_tests: {"suite": "python", "failed_tests": '
              '["tests/test_no_counts.mjs"]}\n'
            + "FAIL tests/test_plain_log.mjs\n"
        )
        path = tmp_log(log)
        try:
            out = run_json([path])
        finally:
            os.unlink(path)
        self.assertEqual(out["summary_suites"], [])
        self.assertEqual(out["next_batch"], ["tests/test_plain_log.mjs"])
        self.assertEqual(out["unique_files"], 1)

    def test_15_trimmed_summary_tier_b_last_only(self):
        # No full-shape record anywhere: a trimmed summary carrying
        # consistent total/failed counts is accepted, last one only,
        # and a counts-free fixture line is still ignored.
        log = (
            'run_tests: {"failed_tests": ["tests/test_fixture.mjs"]}\n'
            'run_tests: {"total": 50, "passed": 48, "failed": 2, '
            '"failed_tests": ["tests/test_old_red.mjs", "old case"]}\n'
            'run_tests: {"total": 50, "passed": 49, "failed": 1, '
            '"failed_tests": ["tests/test_current_red.mjs"]}\n'
        )
        path = tmp_log(log)
        try:
            out = run_json([path])
        finally:
            os.unlink(path)
        self.assertEqual(out["next_batch"], ["tests/test_current_red.mjs"])
        self.assertEqual(out["unique_files"], 1)
        self.assertEqual(out["non_file_count"], 0)

    def test_16_summary_log_exclude_batch_and_dedupe(self):
        # Summary entries go through the existing pipeline: absolute /
        # relative dedupe across legs, --exclude, --batch-size.
        reds_a = [f"/home/chovy/repo/tests/test_red_{i}.mjs" for i in range(5)]
        reds_b = [f"tests/test_red_{i}.mjs" for i in range(3, 9)]
        log = (summary_line("python", reds_a,
                            timestamp="2026-12-12T21:40:00Z")
               + summary_line("tests-stubs", reds_b + ["a stub case"],
                              timestamp="2026-12-12T21:49:00Z"))
        path = tmp_log(log)
        try:
            out = run_json([path, "--exclude", "tests/test_red_0.mjs",
                            "--batch-size", "4"])
        finally:
            os.unlink(path)
        self.assertEqual(out["unique_files"], 9)
        self.assertEqual(out["excluded_count"], 1)
        self.assertEqual(out["remaining_total"], 8)
        self.assertEqual(out["next_batch"],
                         [f"tests/test_red_{i}.mjs" for i in range(1, 5)])
        self.assertEqual(out["remaining_after_batch"], 4)
        self.assertEqual(out["non_file_count"], 1)


if __name__ == "__main__":
    unittest.main()
