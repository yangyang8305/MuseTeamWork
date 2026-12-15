#!/usr/bin/env python3
"""test_usage_stale_report_0349.py — usage_stale_report.py 测试（标准库，不联网）。

脚本位于仓库根（tests/ 的上一级）。脚本不存在时全部测试失败。
运行：python3 tests/test_usage_stale_report_0349.py
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SCRIPT = os.path.join(ROOT, "usage_stale_report.py")
NOW = "2026-12-13T04:00:00+09:00"


def member(name, asof, week_pct=50, reset="2026-12-14 00:00 JST"):
    return {"name": name, "week_pct": week_pct, "asof": asof,
            "reset": reset, "role": "成员", "extra": "0% 已用"}


class UsageStaleReportTest(unittest.TestCase):
    def setUp(self):
        self.assertTrue(os.path.isfile(SCRIPT),
                        f"script missing: {SCRIPT}")

    def run_script(self, data, extra_args=(), now=NOW, raw=None):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "usage.json")
            with open(path, "w", encoding="utf-8") as f:
                f.write(raw if raw is not None else json.dumps(
                    data, ensure_ascii=False))
            return subprocess.run(
                [sys.executable, SCRIPT, "--usage", path,
                 "--now", now, *extra_args],
                capture_output=True, text=True, timeout=30)

    def run_json(self, members, **kw):
        r = self.run_script({"members": members},
                            extra_args=("--json",), **kw)
        return r, json.loads(r.stdout)

    def by_name(self, report, name):
        for m in report["members"]:
            if m["name"] == name:
                return m
        self.fail(f"{name} not in report: {report}")

    def test_stale_member_exits_1(self):
        # asof 2026-12-11 18:02 JST，now 12-13 04:00 JST，年龄 33.97h
        r, report = self.run_json([
            member("chovy", "2026-12-11 18:02 自查", week_pct=84)])
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        m = self.by_name(report, "chovy")
        self.assertEqual(m["status"], "stale")
        self.assertTrue(m["stale"])
        self.assertEqual(m["age_hours"], 34.0)
        self.assertEqual(m["week_pct"], 84)
        self.assertEqual(report["stale_members"], ["chovy"])

    def test_fresh_member_exits_0(self):
        r, report = self.run_json([
            member("worker-02", "2026-12-13 03:30 任务回报")])
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        m = self.by_name(report, "worker-02")
        self.assertEqual(m["status"], "fresh")
        self.assertFalse(m["stale"])
        self.assertEqual(m["age_hours"], 0.5)
        self.assertEqual(report["stale_members"], [])

    def test_mixed_members(self):
        r, report = self.run_json([
            member("chovy", "2026-12-11 18:02 自查"),
            member("worker-01", "2026-12-11 18:50 任务 916 回报"),
            member("worker-02", "2026-12-13 03:30 任务回报"),
        ])
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertEqual(report["stale_members"], ["chovy", "worker-01"])
        self.assertEqual(self.by_name(report, "worker-02")["status"],
                         "fresh")

    def test_unknown_asof_not_guessed(self):
        r, report = self.run_json([
            member("ghost", "上周某时自查"),
            member("bad-date", "2026-02-30 10:00 自查"),
            member("empty", ""),
        ])
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        for name in ("ghost", "bad-date", "empty"):
            m = self.by_name(report, name)
            self.assertEqual(m["status"], "unknown")
            self.assertIsNone(m["age_hours"])
            self.assertFalse(m["stale"])
        self.assertEqual(report["unknown_members"],
                         ["ghost", "bad-date", "empty"])

    def test_threshold_boundary_exactly_1h(self):
        # 规格（主人 2026-12-15 令）：超 1 小时过期。恰好 1 小时
        # 不算 stale；多 1 分钟算 stale。旧 24 小时边界作废。
        r, report = self.run_json([
            member("exact", "2026-12-13 03:00 自查"),
            member("over", "2026-12-13 02:59 自查"),
        ])
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertEqual(self.by_name(report, "exact")["status"], "fresh")
        self.assertEqual(self.by_name(report, "exact")["age_hours"], 1.0)
        self.assertEqual(self.by_name(report, "over")["status"], "stale")

    def test_custom_threshold(self):
        members = [member("worker-02", "2026-12-12 19:41 任务 1011 回报")]
        r = self.run_script({"members": members},
                            extra_args=("--threshold-hours", "8"))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        r = self.run_script({"members": members},
                            extra_args=("--threshold-hours", "9"))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_iso_asof_with_timezone(self):
        # 2026-12-11T09:02:00Z = 12-11 18:02 JST，与自由文本同龄
        r, report = self.run_json([
            member("chovy", "2026-12-11T09:02:00Z")])
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertEqual(self.by_name(report, "chovy")["age_hours"], 34.0)

    def test_bad_json_exits_2(self):
        r = self.run_script(None, raw="{not json")
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertIn("error", r.stderr)

    def test_missing_file_exits_2(self):
        r = subprocess.run(
            [sys.executable, SCRIPT, "--usage",
             os.path.join(tempfile.gettempdir(), "no-usage-1046.json"),
             "--now", NOW],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertIn("error", r.stderr)

    def test_missing_members_exits_2(self):
        r = self.run_script({"alert_at_pct": 80})
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)

    def test_json_fields_and_text_mode(self):
        members = [member("chovy", "2026-12-11 18:02 自查", week_pct=84,
                          reset="2026-12-13 14:06 JST")]
        r, report = self.run_json(members)
        self.assertEqual(r.returncode, 1)
        for key in ("now", "usage", "threshold_hours", "members",
                    "stale_members", "unknown_members"):
            self.assertIn(key, report)
        m = self.by_name(report, "chovy")
        for key in ("name", "week_pct", "asof", "asof_parsed",
                    "age_hours", "reset", "stale", "status"):
            self.assertIn(key, m)
        self.assertEqual(m["reset"], "2026-12-13 14:06 JST")
        text = self.run_script({"members": members})
        self.assertEqual(text.returncode, 1)
        self.assertIn("chovy: stale", text.stdout)
        self.assertIn("week_pct=84", text.stdout)


if __name__ == "__main__":
    unittest.main(verbosity=2)
