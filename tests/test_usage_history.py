"""Unit tests for usage_history.py (append, dedup, cap, bad file, CLI)."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import usage_history


# asof 须是近期东京墙钟：#717 起 record() 校验 asof（不得早于 7 天前、
# 不得晚于当前 1 小时以上），冻结旧日期的用例会随时间失效，改用相对时间。
_TOKYO = timezone(timedelta(hours=9))


def _recent(minutes_ago=60):
    return (datetime.now(_TOKYO) - timedelta(minutes=minutes_ago)).strftime(
        "%Y-%m-%d %H:%M")


RECENT = _recent(60)
RECENT2 = _recent(90)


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
            usage_history.record(path, "worker-01", 4, "0% 已用", RECENT)
        )
        data = read_usage(path)
        self.assertEqual(len(data["history"]), 1)
        entry = data["history"][0]
        self.assertEqual(entry["member"], "worker-01")
        self.assertEqual(entry["week_pct"], 4)
        self.assertEqual(entry["extra"], "0% 已用")
        self.assertEqual(entry["asof"], RECENT)
        self.assertTrue(entry["recorded_at"].endswith("+09:00"))
        self.assertEqual(data["members"], [])

    def test_append_creates_history_when_missing(self):
        path = write_usage(self.tmp.name, {"alert_at_pct": 80})
        usage_history.record(path, "worker-02", 1, "x", RECENT2)
        data = read_usage(path)
        self.assertEqual(len(data["history"]), 1)
        self.assertEqual(data["alert_at_pct"], 80)

    def test_consecutive_duplicate_is_skipped(self):
        path = write_usage(self.tmp.name, {"members": []})
        args = (path, "worker-01", 4, "0% 已用", RECENT)
        self.assertTrue(usage_history.record(*args))
        self.assertFalse(usage_history.record(*args))
        self.assertEqual(len(read_usage(path)["history"]), 1)

    def test_same_values_after_different_entry_are_recorded(self):
        path = write_usage(self.tmp.name, {"members": []})
        usage_history.record(path, "worker-01", 4, "e", RECENT)
        usage_history.record(path, "worker-02", 1, "e", RECENT2)
        self.assertTrue(
            usage_history.record(path, "worker-01", 4, "e", RECENT)
        )
        self.assertEqual(len(read_usage(path)["history"]), 3)

    def test_different_week_pct_is_not_a_duplicate(self):
        path = write_usage(self.tmp.name, {"members": []})
        usage_history.record(path, "worker-01", 4, "e", RECENT)
        self.assertTrue(
            usage_history.record(path, "worker-01", 5, "e", RECENT)
        )
        self.assertEqual(len(read_usage(path)["history"]), 2)

    def test_cap_keeps_only_newest_500(self):
        data = {"history": [
            {"member": "m", "week_pct": i, "asof": "2026-11-30 00:%02d" % (i % 60),
             "extra": "", "recorded_at": "2026-11-30T00:00:00+09:00"}
            for i in range(499)
        ]}
        path = write_usage(self.tmp.name, data)
        usage_history.record(path, "m", 500, "", RECENT)
        usage_history.record(path, "m", 501, "", RECENT)
        history = read_usage(path)["history"]
        self.assertEqual(len(history), 500)
        self.assertEqual(history[0]["week_pct"], 1)
        self.assertEqual(history[-1]["week_pct"], 501)

    def test_missing_file_raises(self):
        missing = os.path.join(self.tmp.name, "nope.json")
        with self.assertRaises(FileNotFoundError):
            usage_history.record(missing, "worker-01", 4, "e", RECENT)

    def test_invalid_json_raises(self):
        path = os.path.join(self.tmp.name, "usage.json")
        with open(path, "w", encoding="utf-8") as f:
            f.write("{not json")
        with self.assertRaises(ValueError):
            usage_history.record(path, "worker-01", 4, "e", RECENT)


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
            "--asof", RECENT,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        out = json.loads(proc.stdout)
        self.assertTrue(out["appended"])
        self.assertEqual(out["history_len"], 1)

    def test_cli_duplicate_reports_not_appended(self):
        path = write_usage(self.tmp.name, {"members": []})
        argv = ["record", "--usage", path, "--name", "worker-01",
                "--week-pct", "4", "--extra", "e", "--asof", RECENT]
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
            "--extra", "e", "--asof", RECENT,
        )
        self.assertEqual(proc.returncode, 2)


if __name__ == "__main__":
    unittest.main()
