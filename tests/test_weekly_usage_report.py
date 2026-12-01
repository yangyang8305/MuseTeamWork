#!/usr/bin/env python3
"""Tests for weekly_usage_report.py (task #283).

Run: python3 tests/test_weekly_usage_report.py
"""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "..", "weekly_usage_report.py")
REAL_USAGE = os.path.join(HERE, "..", "usage.json")


def load_module():
    spec = importlib.util.spec_from_file_location(
        "weekly_usage_report", os.path.abspath(SCRIPT))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


MOD = load_module()


def synthetic(members, history=None):
    return {"updated": "2026-12-01", "members": members,
            "history": history or []}


def _real_ledger():
    with open(REAL_USAGE, encoding="utf-8") as f:
        data = json.load(f)
    return data, {m["name"]: m for m in data.get("members", [])
                  if isinstance(m, dict)}


class TestWeeklyUsageReport(unittest.TestCase):
    def test_real_usage_numbers_match_ledger(self):
        # 断言只看“周报数字与台账一致”，不把台账数值写死——台账每次
        # 成员自报都会变，写死数值会让测试随台账更新而误红。
        data, ledger = _real_ledger()
        report = MOD.build_report(data)
        by_name = {m["name"]: m for m in report["members"]}
        for name in ("worker-01", "worker-02"):
            pct = ledger[name]["week_pct"]
            self.assertEqual(by_name[name]["week_pct"], pct)
            self.assertIn(f"{name} {pct}%", report["subject"])
        self.assertIn("worker-01", report["body"])
        self.assertIn(f"{ledger['worker-01']['week_pct']}%", report["body"])

    def test_week_change_from_history(self):
        data, ledger = _real_ledger()
        report = MOD.build_report(data)
        by_name = {m["name"]: m for m in report["members"]}
        for name in ("worker-01", "worker-02"):
            current = ledger[name]["week_pct"]
            prev = MOD._prev_pct(name, data.get("history") or [], current)
            self.assertEqual(by_name[name]["prev_week_pct"], prev)
            self.assertEqual(by_name[name]["change_pp"],
                             current - prev if prev is not None else None)

    def test_alert_at_70_or_above(self):
        data = synthetic(
            [{"name": "worker-01", "role": "成员", "week_pct": 75,
              "extra": "0% 已用，剩 1B", "reset": "2026-12-06 23:09 JST"}],
            [{"member": "worker-01", "week_pct": 40,
              "recorded_at": "2026-11-30T00:00:00+09:00"}])
        report = MOD.build_report(data)
        self.assertTrue(report["members"][0]["alert"])
        self.assertIn("worker-01", report["alerts"])
        self.assertIn("提醒", report["body"])
        self.assertIn("≥70%", report["body"])
        self.assertTrue(report["subject"].startswith("【提醒】"))

    def test_exactly_70_alerts(self):
        data = synthetic([{"name": "a", "week_pct": 70}])
        self.assertTrue(MOD.build_report(data)["members"][0]["alert"])

    def test_69_does_not_alert(self):
        data = synthetic([{"name": "a", "week_pct": 69}])
        report = MOD.build_report(data)
        self.assertFalse(report["members"][0]["alert"])
        self.assertEqual(report["alerts"], [])

    def test_missing_fields_do_not_crash(self):
        data = {"members": [
            {"name": "ghost"},
            {"name": "partial", "week_pct": "42"},
            "not-a-dict",
            {},
        ]}
        report = MOD.build_report(data)
        self.assertEqual(len(report["members"]), 3)
        self.assertIsNone(report["members"][0]["week_pct"])
        self.assertEqual(report["members"][1]["week_pct"], 42)
        self.assertIsNone(report["members"][1]["change_pp"])

    def test_empty_members_and_missing_history(self):
        report = MOD.build_report({})
        self.assertEqual(report["members"], [])
        self.assertEqual(report["alerts"], [])
        self.assertIn("用量周报", report["subject"])
        report2 = MOD.build_report({"members": [{"name": "a",
                                                 "week_pct": 5}]})
        self.assertIsNone(report2["members"][0]["prev_week_pct"])
        self.assertIsNone(report2["members"][0]["change_pp"])

    def test_check_cli_prints_valid_json(self):
        out = subprocess.run(
            [sys.executable, os.path.abspath(SCRIPT), "--check",
             "--file", os.path.abspath(REAL_USAGE)],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(out.returncode, 0, out.stderr)
        report = json.loads(out.stdout)
        self.assertIn("subject", report)
        self.assertIn("body", report)
        _, ledger = _real_ledger()
        self.assertIn(f"worker-01 {ledger['worker-01']['week_pct']}%",
                      report["subject"])

    def test_send_cli_hands_off_without_sending(self):
        out = subprocess.run(
            [sys.executable, os.path.abspath(SCRIPT), "--send",
             "--file", os.path.abspath(REAL_USAGE)],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(out.returncode, 0, out.stderr)
        payload = json.loads(out.stdout)
        self.assertEqual(payload["handoff"], "to mail worker")
        _, ledger = _real_ledger()
        self.assertIn(f"worker-01 {ledger['worker-01']['week_pct']}%",
                      payload["report"]["subject"])

    def test_synthetic_high_usage_end_to_end(self):
        data = synthetic(
            [{"name": "worker-02", "role": "成员", "week_pct": 81,
              "extra": "50% 已用，剩 0.5B",
              "reset": "2026-12-07 00:45 JST"}],
            [{"member": "worker-02", "week_pct": 12,
              "recorded_at": "2026-12-01T04:59:21+09:00"}])
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False) as f:
            json.dump(data, f)
            path = f.name
        try:
            out = subprocess.run(
                [sys.executable, os.path.abspath(SCRIPT), "--check",
                 "--file", path], capture_output=True, text=True,
                timeout=30)
        finally:
            os.unlink(path)
        self.assertEqual(out.returncode, 0, out.stderr)
        report = json.loads(out.stdout)
        self.assertEqual(report["members"][0]["change_pp"], 69)
        self.assertIn("worker-02", report["alerts"])
        self.assertIn("提醒", report["body"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
