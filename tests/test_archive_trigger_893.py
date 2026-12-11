#!/usr/bin/env python3
"""Tests for archive_trigger_check.py (#893). Temp files only; no live data."""
import io
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import archive_trigger_check as atc


def entry(level, total=100, seq=1000):
    return {"level": level, "seq": seq,
            "tasks": {"queued": 0, "claimed": 0, "done": total,
                      "cancelled": 0, "total": total}}


class ArchiveTriggerTest(unittest.TestCase):
    def run_hist(self, lines, extra=()):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "hist.jsonl")
            with open(path, "w", encoding="utf-8") as f:
                for ln in lines:
                    f.write((ln if isinstance(ln, str)
                             else json.dumps(ln)) + "\n")
            out, err = io.StringIO(), io.StringIO()
            code = atc.main(["--history", path] + list(extra),
                            stdout=out, stderr=err, env={})
            return code, json.loads(out.getvalue().strip()), err.getvalue()

    def test_01_three_consecutive_warn_triggers(self):
        code, r, _ = self.run_hist([entry("warn")] * 3)
        self.assertEqual((code, r["decision"]), (10, "trigger"))
        self.assertEqual(r["consecutive_warn_or_above"], 3)

    def test_02_two_warn_one_ok_no_trigger(self):
        code, r, _ = self.run_hist([entry("warn"), entry("warn"), entry("ok")])
        self.assertEqual((code, r["decision"]), (0, "no-trigger"))
        self.assertEqual(r["consecutive_warn_or_above"], 0)

    def test_03_warn_ok_warn_warn_no_trigger(self):
        code, r, _ = self.run_hist(
            [entry("warn"), entry("ok"), entry("warn"), entry("warn")])
        self.assertEqual((code, r["decision"]), (0, "no-trigger"))
        self.assertEqual(r["consecutive_warn_or_above"], 2)

    def test_04_single_critical_triggers_immediately(self):
        code, r, _ = self.run_hist([entry("critical")])
        self.assertEqual((code, r["decision"]), (10, "trigger"))
        self.assertEqual(r["latest_level"], "critical")

    def test_05_critical_after_ok_triggers(self):
        code, r, _ = self.run_hist([entry("ok"), entry("ok"), entry("critical")])
        self.assertEqual((code, r["decision"]), (10, "trigger"))

    def test_06_insufficient_history(self):
        code, r, _ = self.run_hist([entry("warn"), entry("warn")])
        self.assertEqual((code, r["decision"]), (11, "insufficient-history"))

    def test_07_empty_history_insufficient(self):
        code, r, _ = self.run_hist([])
        self.assertEqual((code, r["decision"]), (11, "insufficient-history"))
        self.assertIsNone(r["latest_level"])

    def test_08_missing_history_file_exit12(self):
        out, err = io.StringIO(), io.StringIO()
        code = atc.main(["--history", "/nonexistent-dir-893/hist.jsonl"],
                        stdout=out, stderr=err, env={})
        r = json.loads(out.getvalue().strip())
        self.assertEqual(code, 12)
        self.assertEqual(r["decision"], "unreadable-history")

    def test_09_bad_json_lines_skipped_and_counted(self):
        code, r, _ = self.run_hist(
            ["not json{", entry("warn"), '{"level":"bogus"}',
             entry("warn"), "", entry("warn")])
        self.assertEqual((code, r["decision"]), (10, "trigger"))
        self.assertEqual(r["bad_lines"], 2)
        self.assertEqual(r["history_entries"], 3)

    def test_10_consecutive_n_configurable(self):
        code, r, _ = self.run_hist([entry("warn")] * 2,
                                   extra=["--consecutive", "2"])
        self.assertEqual((code, r["decision"]), (10, "trigger"))
        self.assertEqual(r["required_consecutive"], 2)
        code, r, _ = self.run_hist([entry("warn")] * 3,
                                   extra=["--consecutive", "5"])
        self.assertEqual((code, r["decision"]), (11, "insufficient-history"))

    def test_11_exit_codes_four_kinds(self):
        self.assertEqual(self.run_hist([entry("ok")] * 3)[0], 0)
        self.assertEqual(self.run_hist([entry("warn")] * 3)[0], 10)
        self.assertEqual(self.run_hist([entry("ok")])[0], 11)
        out = io.StringIO()
        self.assertEqual(atc.main(["--history", "/nope-893.jsonl"],
                                  stdout=out, stderr=io.StringIO(), env={}), 12)

    def test_12_apply_refused_exit13(self):
        code, r, err = self.run_hist([entry("critical")], extra=["--apply"])
        self.assertEqual(code, 13)
        self.assertEqual(r["decision"], "refused")
        self.assertIn("--apply", err)

    def test_13_output_json_fields_complete(self):
        code, r, _ = self.run_hist(
            [entry("ok", 10, 100), entry("warn", 20, 200),
             entry("warn", 30, 300), entry("warn", 40, 400)])
        for field in ("decision", "reason", "consecutive_warn_or_above",
                      "required_consecutive", "latest_level", "tasks",
                      "tasks_detail", "seq", "history_entries",
                      "bad_lines", "mode"):
            self.assertIn(field, r)
        self.assertEqual((r["tasks"], r["seq"], r["latest_level"]),
                         (40, 400, "warn"))
        self.assertEqual(r["mode"], "dry-run")

    def test_14_current_report_merged_as_latest(self):
        with tempfile.TemporaryDirectory() as d:
            hist = os.path.join(d, "h.jsonl")
            cur = os.path.join(d, "cur.json")
            with open(hist, "w") as f:
                f.write(json.dumps(entry("warn")) + "\n")
                f.write(json.dumps(entry("warn")) + "\n")
            with open(cur, "w") as f:
                json.dump(entry("warn", 99, 999), f)
            out = io.StringIO()
            code = atc.main(["--history", hist, "--current-report", cur],
                            stdout=out, stderr=io.StringIO(), env={})
            r = json.loads(out.getvalue().strip())
            self.assertEqual((code, r["decision"]), (10, "trigger"))
            self.assertEqual((r["tasks"], r["seq"]), (99, 999))

    def test_15_invalid_consecutive_refused(self):
        code, r, _ = self.run_hist([entry("warn")] * 3,
                                   extra=["--consecutive", "0"])
        self.assertEqual(code, 13)

    def test_16_dry_run_explicit_ok(self):
        code, r, _ = self.run_hist([entry("ok")] * 3, extra=["--dry-run"])
        self.assertEqual((code, r["decision"]), (0, "no-trigger"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
