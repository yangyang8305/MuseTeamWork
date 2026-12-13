#!/usr/bin/env python3
"""member_weekly_report.py 测试（任务 #1067，>=8 项）。
运行: python3 -m unittest discover -s tests -v  或直接 python3 本文件。
脚本缺失（基线）时应有失败。"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "member_weekly_report.py"
NOW = "2026-12-13T00:00:00Z"


def sample_tasks():
    # 两成员；worker-02 两件完成（一件 type 形状、一件 action 形状）、一件取消；
    # worker-01 一件完成；另有一件窗口外完成应排除。
    return [
        {"id": 1, "title": "a", "status": "done", "assignee": "worker-02",
         "history": [{"type": "created", "at": "2026-12-10T00:00:00Z", "by": "chovy"},
                     {"type": "claimed", "at": "2026-12-10T00:01:00Z", "by": "worker-02"},
                     {"type": "completed", "at": "2026-12-10T01:01:00Z", "by": "worker-02"}]},
        {"id": 2, "title": "b", "status": "done", "assignee": "worker-02",
         "history": [{"action": "created", "at": "2026-12-11T00:00:00Z", "by": "chovy"},
                     {"action": "claimed", "at": "2026-12-11T00:03:00Z", "by": "worker-02"},
                     {"action": "completed", "at": "2026-12-11T02:03:00Z", "by": "worker-02"}]},
        {"id": 3, "title": "c", "status": "cancelled", "assignee": "worker-02",
         "history": [{"type": "created", "at": "2026-12-11T05:00:00Z", "by": "chovy"},
                     {"type": "cancelled", "at": "2026-12-11T06:00:00Z", "by": "chovy"}]},
        {"id": 4, "title": "d", "status": "done", "assignee": "worker-01",
         "history": [{"type": "created", "at": "2026-12-12T00:00:00Z", "by": "chovy"},
                     {"type": "claimed", "at": "2026-12-12T00:00:30Z", "by": "worker-01"},
                     {"type": "completed", "at": "2026-12-12T00:30:30Z", "by": "worker-01"}]},
        {"id": 5, "title": "old", "status": "done", "assignee": "worker-02",
         "history": [{"type": "created", "at": "2026-11-20T00:00:00Z", "by": "chovy"},
                     {"type": "claimed", "at": "2026-11-20T00:10:00Z", "by": "worker-02"},
                     {"type": "completed", "at": "2026-11-20T03:10:00Z", "by": "worker-02"}]},
    ]


def sample_usage():
    return {"members": {
        "worker-02": {"week_pct": 42, "asof": "2026-12-12T23:00:00Z"},
        "worker-01": {"week_pct": 17.5, "asof": "2026-12-12T22:00:00Z"},
        "worker-03": {"week_pct": 0, "asof": "2026-12-12T21:00:00Z"},
    }}


class WeeklyReportTest(unittest.TestCase):
    def run_script(self, tasks, usage, extra=()):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        d = Path(tmp.name)
        (d / "tasks.json").write_text(
            tasks if isinstance(tasks, str) else json.dumps(tasks), encoding="utf-8")
        (d / "usage.json").write_text(
            usage if isinstance(usage, str) else json.dumps(usage), encoding="utf-8")
        return subprocess.run(
            [sys.executable, str(SCRIPT), "--tasks", str(d / "tasks.json"),
             "--usage", str(d / "usage.json"), "--now", NOW, *extra],
            capture_output=True, text=True)

    def report(self, tasks=None, usage=None, extra=("--json",)):
        r = self.run_script(sample_tasks() if tasks is None else tasks,
                            sample_usage() if usage is None else usage, extra)
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)

    def member(self, report, name):
        return next(m for m in report["members"] if m["member"] == name)

    def test_two_members_counts(self):
        rep = self.report()
        self.assertEqual(self.member(rep, "worker-02")["completed"], 2)
        self.assertEqual(self.member(rep, "worker-02")["cancelled"], 1)
        self.assertEqual(self.member(rep, "worker-01")["completed"], 1)

    def test_history_type_and_action_shapes(self):
        # id1 用 type、id2 用 action，两件都计入完成（见上）且中位数可算
        w2 = self.member(self.report(), "worker-02")
        self.assertIsNotNone(w2["claim_median_seconds"])
        self.assertIsNotNone(w2["exec_median_seconds"])

    def test_medians_recomputable(self):
        w2 = self.member(self.report(), "worker-02")
        self.assertEqual(w2["claim_median_seconds"], 120)   # (60+180)/2
        self.assertEqual(w2["exec_median_seconds"], 5400)   # (3600+7200)/2
        w1 = self.member(self.report(), "worker-01")
        self.assertEqual(w1["claim_median_seconds"], 30)
        self.assertEqual(w1["exec_median_seconds"], 1800)

    def test_window_excludes_old_task(self):
        # 窗口外 id5 不计：完成仍为 2；--days 30 时变为 3
        self.assertEqual(self.member(self.report(), "worker-02")["completed"], 2)
        rep30 = self.report(extra=("--json", "--days", "30"))
        self.assertEqual(self.member(rep30, "worker-02")["completed"], 3)

    def test_no_data_member_marked(self):
        rep = self.report()
        w3 = self.member(rep, "worker-03")
        self.assertFalse(w3["has_data"])
        self.assertIsNone(w3["claim_median_seconds"])
        r = self.run_script(sample_tasks(), sample_usage())
        self.assertEqual(r.returncode, 0, r.stderr)
        line = next(x for x in r.stdout.splitlines() if x.startswith("worker-03"))
        self.assertIn("无数据", line)

    def test_json_fields(self):
        rep = self.report()
        self.assertEqual(rep["days"], 7)
        self.assertIn("window_start", rep)
        self.assertIn("window_end", rep)
        w2 = self.member(rep, "worker-02")
        for field in ("member", "completed", "cancelled",
                      "claim_median_seconds", "exec_median_seconds",
                      "week_pct", "usage_asof", "has_data"):
            self.assertIn(field, w2)
        self.assertEqual(w2["week_pct"], 42)
        self.assertEqual(w2["usage_asof"], "2026-12-12T23:00:00Z")

    def test_text_one_line_per_member(self):
        r = self.run_script(sample_tasks(), sample_usage())
        self.assertEqual(r.returncode, 0, r.stderr)
        lines = [x for x in r.stdout.splitlines() if x.strip()]
        self.assertEqual(len(lines), 3)
        self.assertIn("完成2", next(x for x in lines if x.startswith("worker-02")))
        self.assertIn("42%", next(x for x in lines if x.startswith("worker-02")))

    def test_bad_json_exits_2(self):
        r = self.run_script("{not json", sample_usage())
        self.assertEqual(r.returncode, 2)
        self.assertIn("错误", r.stderr)

    def test_missing_file_exits_2(self):
        r = subprocess.run(
            [sys.executable, str(SCRIPT), "--tasks", "/nonexistent/tasks.json",
             "--usage", "/nonexistent/usage.json"],
            capture_output=True, text=True)
        self.assertEqual(r.returncode, 2)
        self.assertIn("不存在", r.stderr)

    def test_bad_shape_and_days_exit_2(self):
        self.assertEqual(self.run_script({"nope": 1}, sample_usage()).returncode, 2)
        self.assertEqual(
            self.run_script(sample_tasks(), sample_usage(),
                            ("--days", "0")).returncode, 2)

    def test_usage_alternate_shapes(self):
        rep = self.report(usage={"worker-02": {"week_pct": 9, "asof": "2026-12-12T00:00:00Z"}})
        self.assertEqual(self.member(rep, "worker-02")["week_pct"], 9)
        rep2 = self.report(usage=[{"member": "worker-01", "week_pct": 3,
                                   "asof": "2026-12-12T00:00:00Z"}])
        self.assertEqual(self.member(rep2, "worker-01")["week_pct"], 3)


if __name__ == "__main__":
    unittest.main(verbosity=2)
