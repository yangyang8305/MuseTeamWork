#!/usr/bin/env python3
"""ws_quota_growth.py 测试（任务 #1114）。构造样本，不碰共享区。

运行：python3 -m unittest discover -s tests -v
基线对照：WS_QUOTA_GROWTH=/nonexistent/ws_quota_growth.py 同套应失败。
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

_HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get(
    "WS_QUOTA_GROWTH",
    os.path.join(os.path.dirname(_HERE), "ws_quota_growth.py"))

# 两快照相隔 10 天：件数 2000->2305（+30.5/天），
# 字节 1000000->1305000（+30500/天），均可手算。
HISTORY_2 = [
    {"at": "2026-12-03T00:00:00", "total_files": 2000,
     "total_bytes": 1000000},
    {"at": "2026-12-13T00:00:00", "total_files": 2305,
     "total_bytes": 1305000},
]

LISTING = {"files": [
    {"name": "task-1112/console-v168.html.b64", "size": 600000,
     "mtime": "2026-12-13T11:00:00"},
    {"path": "task-1113/report.md", "bytes": 3792},
    {"name": "inputs-20261213-2049/round_close_check.py",
     "size": 9643},
    {"name": "smoke-20261213t.txt.b64", "size": 320},
    {"name": "rules/standing.md", "size": 2973},
    {"name": "console-v167.html.b64", "size": 641012},
]}


class WsQuotaGrowthTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = self.tmp.name

    def write_json(self, name, data):
        path = os.path.join(self.root, name)
        with open(path, "w", encoding="utf-8") as f:
            if isinstance(data, str):
                f.write(data)
            else:
                json.dump(data, f)
        return path

    def run_cli(self, *args):
        return subprocess.run([sys.executable, SCRIPT, *args],
                              capture_output=True, text=True)

    def run_json(self, *args):
        r = self.run_cli("--json", *args)
        return r, json.loads(r.stdout)

    def test_two_snapshots_hand_computed_rate_and_days(self):
        hist = self.write_json("h.json", HISTORY_2)
        r, out = self.run_json("--history", hist,
                               "--quota-files", "2610",
                               "--quota-bytes", "1610000")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(out["current_files"], 2305)
        self.assertEqual(out["current_source"], "history-latest")
        self.assertAlmostEqual(out["rate_files_per_day"], 30.5)
        self.assertAlmostEqual(out["rate_bytes_per_day"], 30500)
        # (2610-2305)/30.5 = 10 天；(1610000-1305000)/30500 = 10 天
        self.assertAlmostEqual(out["days_to_quota_files"], 10.0)
        self.assertAlmostEqual(out["days_to_quota_bytes"], 10.0)

    def test_zero_rate_days_unknown_not_error(self):
        hist = self.write_json("h.json", [
            {"at": "2026-12-03T00:00:00", "total_files": 2305,
             "total_bytes": 1305000},
            {"at": "2026-12-13T00:00:00", "total_files": 2305,
             "total_bytes": 1305000}])
        r, out = self.run_json("--history", hist,
                               "--quota-files", "3000")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(out["rate_files_per_day"], 0.0)
        self.assertEqual(out["days_to_quota_files"], "unknown")

    def test_single_snapshot_rate_unknown(self):
        hist = self.write_json("h.json", HISTORY_2[:1])
        r, out = self.run_json("--history", hist,
                               "--quota-files", "3000",
                               "--quota-bytes", "2000000")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIsNone(out["rate_files_per_day"])
        self.assertEqual(out["days_to_quota_files"], "unknown")
        self.assertEqual(out["days_to_quota_bytes"], "unknown")

    def test_no_quota_no_prediction(self):
        hist = self.write_json("h.json", HISTORY_2)
        r, out = self.run_json("--history", hist)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIsNone(out["days_to_quota_files"])
        self.assertIsNone(out["days_to_quota_bytes"])
        self.assertAlmostEqual(out["rate_files_per_day"], 30.5)

    def test_already_over_quota_zero_days(self):
        hist = self.write_json("h.json", HISTORY_2)
        r, out = self.run_json("--history", hist,
                               "--quota-files", "2300")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(out["days_to_quota_files"], 0.0)

    def test_listing_top_dirs_and_totals(self):
        listing = self.write_json("l.json", LISTING)
        r, out = self.run_json("--from-json", listing)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(out["current_files"], 6)
        self.assertEqual(out["current_bytes"],
                         600000 + 3792 + 9643 + 320 + 2973 + 641012)
        self.assertEqual(out["current_source"], "listing")
        top = out["top_dirs"]
        self.assertEqual(top[0]["dir"], "(root)")
        self.assertEqual(top[0]["files"], 2)
        self.assertEqual(top[0]["bytes"], 641012 + 320)
        self.assertEqual(top[1]["dir"], "task-1112")
        self.assertLessEqual(len(top), 5)
        # 单份清单无历史，速率 unknown
        self.assertIsNone(out["rate_files_per_day"])

    def test_listing_time_counts_filename_and_unknown(self):
        listing = self.write_json("l.json", LISTING)
        r, out = self.run_json("--from-json", listing)
        self.assertEqual(r.returncode, 0, r.stderr)
        tc = out["time_counts"]
        self.assertEqual(tc["measured"], 1)
        # inputs-20261213-2049/... 与 smoke-20261213t... 文件名带日期
        self.assertEqual(tc["filename"], 2)
        self.assertEqual(tc["unknown"], 3)
        self.assertEqual(tc["injected"], 0)

    def test_listing_time_counts_now_injected(self):
        listing = self.write_json("l.json", LISTING)
        r, out = self.run_json("--from-json", listing,
                               "--now", "2026-12-13T20:49:00")
        self.assertEqual(r.returncode, 0, r.stderr)
        tc = out["time_counts"]
        self.assertEqual(tc["injected"], 3)
        self.assertEqual(tc["unknown"], 0)

    def test_listing_array_form_and_epoch_history(self):
        listing = self.write_json("l.json", [
            {"name": "a/x.txt", "size": 10},
            {"name": "a/y.txt", "size": 20}])
        hist = self.write_json("h.json", [
            {"at": 1764712800, "total_files": 100,
             "total_bytes": 1000},
            {"at": 1764712800 + 86400, "total_files": 110,
             "total_bytes": 2000}])
        r, out = self.run_json("--from-json", listing,
                               "--history", hist,
                               "--quota-files", "12")
        self.assertEqual(r.returncode, 0, r.stderr)
        # 现状取清单（2 件），速率取历史（10 件/天）
        self.assertEqual(out["current_files"], 2)
        self.assertAlmostEqual(out["rate_files_per_day"], 10.0)
        self.assertAlmostEqual(out["days_to_quota_files"], 1.0)
        self.assertEqual(out["top_dirs"][0],
                         {"dir": "a", "files": 2, "bytes": 30})

    def test_bad_inputs_exit_2(self):
        bad = self.write_json("bad.json", "{not json")
        self.assertEqual(
            self.run_cli("--from-json", bad).returncode, 2)
        missing_field = self.write_json("m.json", [
            {"name": "a.txt"}])
        self.assertEqual(
            self.run_cli("--from-json", missing_field).returncode, 2)
        negative = self.write_json("n.json", [
            {"name": "a.txt", "size": -1}])
        self.assertEqual(
            self.run_cli("--from-json", negative).returncode, 2)
        bad_hist = self.write_json("bh.json", [
            {"at": "2026-12-13T00:00:00", "total_files": 1}])
        self.assertEqual(
            self.run_cli("--history", bad_hist).returncode, 2)
        self.assertEqual(self.run_cli(
            "--from-json", os.path.join(self.root, "nope.json")
        ).returncode, 2)
        self.assertEqual(self.run_cli().returncode, 2)

    def test_human_output(self):
        hist = self.write_json("h.json", HISTORY_2)
        r = self.run_cli("--history", hist, "--quota-files", "2610")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("current_files: 2305", r.stdout)
        self.assertIn("rate_files_per_day: 30.5", r.stdout)
        self.assertIn("days_to_quota_files: 10", r.stdout)


if __name__ == "__main__":
    unittest.main()
