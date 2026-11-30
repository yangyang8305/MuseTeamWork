"""Unit tests for usage_history.py (append, dedup, cap, bad file, CLI)."""

import json
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import usage_history


def write_usage(directory, data):
    path = os.path.join(directory, "usage.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    return path


def read_usage(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


class TestRecord(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_append_adds_entry_with_fields(self):
        path = write_usage(self.tmp.name, {"members": []})
        self.assertTrue(
            usage_history.record(path, "worker-01", 4, "0% 已用", "2026-11-30 11:07")
        )
        data = read_usage(path)
        self.assertEqual(len(data["history"]), 1)
        entry = data["history"][0]
        self.assertEqual(entry["member"], "worker-01")
        self.assertEqual(entry["week_pct"], 4)
        self.assertEqual(entry["extra"], "0% 已用")
        self.assertEqual(entry["asof"], "2026-11-30 11:07")
        self.assertTrue(entry["recorded_at"].endswith("+09:00"))
        self.assertEqual(data["members"], [])

    def test_append_creates_history_when_missing(self):
        path = write_usage(self.tmp.name, {"alert_at_pct": 80})
        usage_history.record(path, "worker-02", 1, "x", "2026-11-30 08:59")
        data = read_usage(path)
        self.assertEqual(len(data["history"]), 1)
        self.assertEqual(data["alert_at_pct"], 80)

    def test_consecutive_duplicate_is_skipped(self):
        path = write_usage(self.tmp.name, {"members": []})
        args = (path, "worker-01", 4, "0% 已用", "2026-11-30 11:07")
        self.assertTrue(usage_history.record(*args))
        self.assertFalse(usage_history.record(*args))
        self.assertEqual(len(read_usage(path)["history"]), 1)

    def test_same_values_after_different_entry_are_recorded(self):
        path = write_usage(self.tmp.name, {"members": []})
        usage_history.record(path, "worker-01", 4, "e", "2026-11-30 11:07")
        usage_history.record(path, "worker-02", 1, "e", "2026-11-30 08:59")
        self.assertTrue(
            usage_history.record(path, "worker-01", 4, "e", "2026-11-30 11:07")
        )
        self.assertEqual(len(read_usage(path)["history"]), 3)

    def test_different_week_pct_is_not_a_duplicate(self):
        path = write_usage(self.tmp.name, {"members": []})
        usage_history.record(path, "worker-01", 4, "e", "2026-11-30 11:07")
        self.assertTrue(
            usage_history.record(path, "worker-01", 5, "e", "2026-11-30 11:07")
        )
        self.assertEqual(len(read_usage(path)["history"]), 2)

    def test_cap_keeps_only_newest_500(self):
        data = {"history": [
            {"member": "m", "week_pct": i, "asof": "2026-11-30 00:%02d" % (i % 60),
             "extra": "", "recorded_at": "2026-11-30T00:00:00+09:00"}
            for i in range(499)
        ]}
        path = write_usage(self.tmp.name, data)
        usage_history.record(path, "m", 500, "", "2026-11-30 01:00")
        usage_history.record(path, "m", 501, "", "2026-11-30 01:01")
        history = read_usage(path)["history"]
        self.assertEqual(len(history), 500)
        self.assertEqual(history[0]["week_pct"], 1)
        self.assertEqual(history[-1]["week_pct"], 501)

    def test_missing_file_raises(self):
        missing = os.path.join(self.tmp.name, "nope.json")
        with self.assertRaises(FileNotFoundError):
            usage_history.record(missing, "worker-01", 4, "e", "2026-11-30 11:07")

    def test_invalid_json_raises(self):
        path = os.path.join(self.tmp.name, "usage.json")
        with open(path, "w", encoding="utf-8") as f:
            f.write("{not json")
        with self.assertRaises(ValueError):
            usage_history.record(path, "worker-01", 4, "e", "2026-11-30 11:07")


class TestCli(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.script = os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            "usage_history.py",
        )

    def run_cli(self, *argv):
        return subprocess.run(
            [sys.executable, self.script, *argv],
            capture_output=True, text=True, timeout=30,
        )

    def test_cli_record_appends_and_prints_json(self):
        path = write_usage(self.tmp.name, {"members": []})
        proc = self.run_cli(
            "record", "--usage", path, "--name", "worker-01",
            "--week-pct", "4", "--extra", "0% 已用",
            "--asof", "2026-11-30 11:07",
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        out = json.loads(proc.stdout)
        self.assertTrue(out["appended"])
        self.assertEqual(out["history_len"], 1)

    def test_cli_duplicate_reports_not_appended(self):
        path = write_usage(self.tmp.name, {"members": []})
        argv = ["record", "--usage", path, "--name", "worker-01",
                "--week-pct", "4", "--extra", "e", "--asof", "2026-11-30 11:07"]
        self.run_cli(*argv)
        proc = self.run_cli(*argv)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        out = json.loads(proc.stdout)
        self.assertFalse(out["appended"])
        self.assertEqual(out["history_len"], 1)

    def test_cli_missing_file_exits_2(self):
        proc = self.run_cli(
            "record", "--usage", os.path.join(self.tmp.name, "nope.json"),
            "--name", "worker-01", "--week-pct", "4",
            "--extra", "e", "--asof", "2026-11-30 11:07",
        )
        self.assertEqual(proc.returncode, 2)


if __name__ == "__main__":
    unittest.main()
