#!/usr/bin/env python3
"""Tests for suite_red_batches.py (task #1022). Run: python3 -m unittest -v"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "suite_red_batches.py")
if not os.path.exists(SCRIPT):  # repo layout: script at repo root
    SCRIPT = os.path.join(os.path.dirname(HERE), "suite_red_batches.py")
SAMPLE = os.path.join(HERE, "sample-run-summary.json")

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


class SuiteRedBatchesTest(unittest.TestCase):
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
        fd, path = tempfile.mkstemp(suffix=".log")
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write("FAIL /srv/repo/tests/test_x.mjs > renders header\n")
            fh.write("FAIL tests/test_x.mjs\n")
            fh.write("some bare case name\n")
            fh.write("FAIL tests/test_y.mjs:12 assertion failed\n")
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


if __name__ == "__main__":
    unittest.main()
