#!/usr/bin/env python3
"""Unit tests for usage_freshness.py.

Run from the task-222 directory:
    python3 -m unittest tests.test_usage_freshness -v
No network, no secrets; only the functions under test and temp files.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import usage_freshness as uf

TZ = ZoneInfo("Asia/Tokyo")
NOW = datetime(2026, 12, 1, 4, 20, tzinfo=TZ)


def asof(dt):
    return dt.strftime("%Y-%m-%d %H:%M") + " 任务 15 回报"


class FreshnessTests(unittest.TestCase):
    def test_not_stale_within_1h(self):
        # 规格（主人 2026-12-15 令）：超 1 小时过期。30 分钟前 fresh；
        # 17 小时前的旧样本按新规格是 stale（见下）。
        report = uf.check_members(
            [("worker-01", asof(NOW - timedelta(minutes=30)))], now=NOW)
        self.assertEqual(len(report["members"]), 1)
        member = report["members"][0]
        self.assertFalse(member["stale"])
        self.assertAlmostEqual(member["age_hours"], 0.5, places=1)
        self.assertEqual(report["stale_members"], [])
        old = uf.check_members(
            [("worker-01", "2026-11-30 11:07 任务 15 回报")], now=NOW)
        self.assertTrue(old["members"][0]["stale"])

    def test_stale_over_24h(self):
        report = uf.check_members(
            [("worker-02", asof(NOW - timedelta(hours=25)))], now=NOW)
        self.assertTrue(report["members"][0]["stale"])
        self.assertAlmostEqual(report["members"][0]["age_hours"], 25.0)
        self.assertEqual(report["stale_members"], ["worker-02"])

    def test_unparseable_asof_is_stale_fail_safe(self):
        report = uf.check_members(
            [("worker-01", "没有日期时间")], now=NOW)
        member = report["members"][0]
        self.assertTrue(member["stale"])
        self.assertIsNone(member["age_hours"])
        self.assertEqual(report["stale_members"], ["worker-01"])

    def test_empty_members(self):
        report = uf.check_members([], now=NOW)
        self.assertEqual(report["members"], [])
        self.assertEqual(report["stale_members"], [])

    def test_boundary_1h_exactly_not_stale(self):
        report = uf.check_members(
            [("worker-01", asof(NOW - timedelta(hours=1)))], now=NOW)
        self.assertFalse(report["members"][0]["stale"])
        self.assertAlmostEqual(report["members"][0]["age_hours"], 1.0)
        over = uf.check_members(
            [("worker-01", asof(NOW - timedelta(minutes=61)))], now=NOW)
        self.assertTrue(over["members"][0]["stale"])

    def test_missing_asof_is_stale(self):
        report = uf.check_members([("worker-01", None)], now=NOW)
        self.assertTrue(report["members"][0]["stale"])

    def test_dict_shape_and_output_shape(self):
        data = {"members": {"worker-01": {"asof": asof(NOW - timedelta(hours=1))},
                            "worker-02": {"asof": asof(NOW - timedelta(hours=30))}}}
        report = uf.check_members(uf.normalize_members(data), now=NOW)
        self.assertEqual([m["name"] for m in report["members"]],
                         ["worker-01", "worker-02"])
        self.assertEqual(report["stale_members"], ["worker-02"])
        self.assertIn("now", report)
        self.assertIn("members", report)


class CliTests(unittest.TestCase):
    def test_missing_file_exit_2(self):
        script = os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            "usage_freshness.py")
        proc = subprocess.run(
            [sys.executable, script, "/nonexistent/usage.json"],
            capture_output=True, text=True)
        self.assertEqual(proc.returncode, 2)

    def test_cli_reads_file_and_prints_json(self):
        script = os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            "usage_freshness.py")
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "usage.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"members": [{"name": "worker-01",
                                        "asof": "2026-11-29 08:00"}]}, f)
            proc = subprocess.run(
                [sys.executable, script, path],
                capture_output=True, text=True)
            self.assertEqual(proc.returncode, 0)
            report = json.loads(proc.stdout)
            self.assertEqual(report["stale_members"], ["worker-01"])


if __name__ == "__main__":
    unittest.main()
