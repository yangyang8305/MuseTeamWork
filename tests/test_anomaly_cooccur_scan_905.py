#!/usr/bin/env python3
"""test_anomaly_cooccur_scan_905.py — 任务 #905 测试（>=8 项）。
临时文件走 tempfile，不写死固定路径。运行：
  python3 -m unittest tests.test_anomaly_cooccur_scan_905
或直接 python3 tests/test_anomaly_cooccur_scan_905.py
脚本路径：同目录上级 anomaly_cooccur_scan.py（仓库根/交付根均可）。
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(os.path.dirname(HERE), "anomaly_cooccur_scan.py")
sys.path.insert(0, os.path.dirname(HERE))
import anomaly_cooccur_scan as scan_mod  # noqa: E402

T0 = "2026-12-11T00:00:00Z"  # JST 09:00


def alert(kind, at, title="t"):
    return {"kind": kind, "at": at, "title": title,
            "fingerprint": f"warning:{kind}:x:1", "level": "warning"}


def task_cancelled(at, tid=1, by="system"):
    return {"id": tid, "title": f"task {tid}", "status": "cancelled",
            "history": [{"at": at, "by": by, "action": "cancelled"}]}


class ScanTest(unittest.TestCase):
    def run_cli(self, alerts, tasks, extra=()):
        with tempfile.TemporaryDirectory() as d:
            ap = os.path.join(d, "alerts.json")
            tp = os.path.join(d, "tasks.json")
            with open(ap, "w", encoding="utf-8") as f:
                json.dump(alerts, f)
            with open(tp, "w", encoding="utf-8") as f:
                json.dump(tasks, f)
            return subprocess.run(
                [sys.executable, SCRIPT, "--alerts", ap, "--tasks", tp,
                 *extra], capture_output=True, text=True)

    def test_three_kinds_cooccur_first(self):
        alerts = {"alerts": [alert("usage-forecast", T0),
                             alert("member-silent", "2026-12-11T00:03:00Z")]}
        tasks = {"tasks": [task_cancelled("2026-12-11T00:05:00Z")]}
        r = self.run_cli(alerts, tasks, ["--json"])
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout)
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["kind_count"], 3)
        self.assertIn("alert:usage-forecast", out[0]["kinds"])
        self.assertIn("task:cancelled", out[0]["kinds"])
        self.assertTrue(out[0]["start"].startswith("2026-12-11T09:00"))

    def test_no_cooccur_empty_exit0(self):
        r = self.run_cli({"alerts": [alert("usage-near", T0)]},
                         {"tasks": []}, ["--json"])
        self.assertEqual(r.returncode, 0)
        self.assertEqual(json.loads(r.stdout), [])
        r2 = self.run_cli({"alerts": []}, {"tasks": []})
        self.assertEqual(r2.returncode, 0)
        self.assertIn("无共现", r2.stdout)

    def test_two_kinds_below_min(self):
        alerts = {"alerts": [alert("usage-near", T0),
                             alert("task-stuck", "2026-12-11T00:02:00Z")]}
        r = self.run_cli(alerts, {"tasks": []}, ["--json"])
        self.assertEqual(json.loads(r.stdout), [])

    def test_outside_window_not_counted(self):
        # 第三类恰在窗外边界（+10 分钟，左闭右开）不算共现
        alerts = {"alerts": [alert("a-kind", T0),
                             alert("b-kind", "2026-12-11T00:05:00Z"),
                             alert("c-kind", "2026-12-11T00:10:00Z")]}
        r = self.run_cli(alerts, {"tasks": []}, ["--json"])
        self.assertEqual(json.loads(r.stdout), [])

    def test_overlapping_windows_merged(self):
        alerts = {"alerts": [
            alert("a-kind", T0), alert("b-kind", "2026-12-11T00:04:00Z"),
            alert("c-kind", "2026-12-11T00:08:00Z"),
            alert("d-kind", "2026-12-11T00:12:00Z")]}
        r = self.run_cli(alerts, {"tasks": []}, ["--json"])
        out = json.loads(r.stdout)
        self.assertEqual(len(out), 1)  # 两个重叠命中窗合并为一
        self.assertEqual(out[0]["kind_count"], 4)
        self.assertEqual(out[0]["event_count"], 4)

    def test_unknown_kind_other(self):
        self.assertEqual(scan_mod.classify_alert({}), "alert:other")
        self.assertEqual(
            scan_mod.classify_alert({"fingerprint": "warning:stall:x"}),
            "alert:stall")
        ev = scan_mod.classify_task_events(
            {"id": 9, "status": "weird-state", "updatedAt": T0})
        self.assertEqual(ev[0][0], "task:other")

    def test_missing_input_nonzero(self):
        with tempfile.TemporaryDirectory() as d:
            r = subprocess.run(
                [sys.executable, SCRIPT, "--alerts",
                 os.path.join(d, "nope.json"), "--tasks",
                 os.path.join(d, "nope2.json")],
                capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("error", r.stderr)

    def test_bad_format_nonzero(self):
        with tempfile.TemporaryDirectory() as d:
            ap = os.path.join(d, "a.json")
            tp = os.path.join(d, "t.json")
            with open(ap, "w") as f:
                f.write("{not json\n{also bad")
            with open(tp, "w") as f:
                f.write('{"tasks": []}')
            r = subprocess.run([sys.executable, SCRIPT, "--alerts", ap,
                                "--tasks", tp],
                               capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)

    def test_json_structure(self):
        alerts = {"history": [
            {"kind": "task-stuck", "firstSeen": T0,
             "fingerprint": "warning:task-stuck:1"},
            {"kind": "lease-expiring",
             "firstSeen": "2026-12-11T00:01:00Z"}]}
        tasks = {"tasks": [{"id": 2, "title": "x", "status": "claimed",
                            "history": [{"at": "2026-12-11T00:02:00Z",
                                         "by": "system",
                                         "action": "claim lease expired "
                                                   "— returned to queue"}]}]}
        r = self.run_cli(alerts, tasks, ["--json"])
        out = json.loads(r.stdout)
        self.assertEqual(len(out), 1)
        for key in ("start", "end", "kind_count", "event_count", "kinds",
                    "counts", "representatives"):
            self.assertIn(key, out[0])
        self.assertIn("task:lease-expired", out[0]["kinds"])

    def test_summary_sanitized_truncated(self):
        long_title = "token=supersecretvalue123 " + "x" * 200
        alerts = {"alerts": [alert("a-kind", T0, long_title),
                             alert("b-kind", "2026-12-11T00:01:00Z"),
                             alert("c-kind", "2026-12-11T00:02:00Z")]}
        r = self.run_cli(alerts, {"tasks": []}, ["--json"])
        self.assertNotIn("supersecretvalue123", r.stdout)
        out = json.loads(r.stdout)
        for rep in out[0]["representatives"]:
            self.assertLessEqual(len(rep["summary"]), 80)

    def test_manual_cancelled_excluded(self):
        ev = scan_mod.classify_task_events(task_cancelled(T0, by="manual"))
        self.assertEqual(ev, [])
        ev2 = scan_mod.classify_task_events(task_cancelled(T0, by="system"))
        self.assertEqual(ev2[0][0], "task:cancelled")

    def test_jsonl_and_sorting(self):
        with tempfile.TemporaryDirectory() as d:
            ap = os.path.join(d, "a.jsonl")
            tp = os.path.join(d, "t.json")
            rows = [alert("a-kind", T0),
                    alert("b-kind", "2026-12-11T00:01:00Z"),
                    alert("c-kind", "2026-12-11T00:02:00Z"),
                    alert("d-kind", "2026-12-11T00:03:00Z"),
                    alert("a-kind", "2026-12-11T02:00:00Z"),
                    alert("b-kind", "2026-12-11T02:01:00Z"),
                    alert("c-kind", "2026-12-11T02:02:00Z")]
            with open(ap, "w", encoding="utf-8") as f:
                for row in rows:
                    f.write(json.dumps(row) + "\n")
            with open(tp, "w", encoding="utf-8") as f:
                json.dump({"tasks": []}, f)
            r = subprocess.run([sys.executable, SCRIPT, "--alerts", ap,
                                "--tasks", tp, "--json"],
                               capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout)
        self.assertEqual(len(out), 2)
        self.assertEqual(out[0]["kind_count"], 4)  # 种类多者排第一
        self.assertEqual(out[1]["kind_count"], 3)


if __name__ == "__main__":
    unittest.main()
