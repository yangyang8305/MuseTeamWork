#!/usr/bin/env python3
"""task_duration_report.py 测试。脚本不存在时本测试失败（基线对照）。"""
import json
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "task_duration_report.py"
BASE = datetime(2026, 12, 12, 0, 0, 0, tzinfo=timezone.utc)


def iso(seconds):
    return (BASE + timedelta(seconds=seconds)).strftime("%Y-%m-%dT%H:%M:%SZ")


def task(tid, assignee="worker-02", status="done", created=0, claim_delay=10, exec_dur=100):
    t = {"id": tid, "assignee": assignee, "status": status, "createdAt": iso(created)}
    if claim_delay is not None:
        t["claimedAt"] = iso(created + claim_delay)
        if exec_dur is not None:
            t["completedAt"] = iso(created + claim_delay + exec_dur)
    return t


class TaskDurationReportTest(unittest.TestCase):
    def setUp(self):
        self.assertTrue(SCRIPT.exists(), f"script missing: {SCRIPT}")
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def run_report(self, data, extra=()):
        path = Path(self.tmp.name) / "tasks.json"
        if isinstance(data, str):
            path.write_text(data, encoding="utf-8")
        else:
            path.write_text(json.dumps(data), encoding="utf-8")
        return subprocess.run(
            [sys.executable, str(SCRIPT), "--input", str(path), *extra],
            capture_output=True, text=True, timeout=30)

    def run_json(self, data):
        r = self.run_report(data, ["--json"])
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)["members"]

    def test_median_p95_hand_calc_and_over_1800(self):
        # claim [10,20,30,40] 中位 25, p95 最近秩第4个=40
        # exec [100,200,300,4000] 中位 250, p95=4000, 超1800 只有 id4
        tasks = [task(1, claim_delay=10, exec_dur=100),
                 task(2, claim_delay=20, exec_dur=200),
                 task(3, claim_delay=30, exec_dur=300),
                 task(4, claim_delay=40, exec_dur=4000)]
        (m,) = self.run_json(tasks)
        self.assertEqual(m["done"], 4)
        self.assertEqual(m["claim_median_seconds"], 25)
        self.assertEqual(m["claim_p95_seconds"], 40)
        self.assertEqual(m["exec_median_seconds"], 250)
        self.assertEqual(m["exec_p95_seconds"], 4000)
        self.assertEqual(m["over_1800"], [4])
        self.assertEqual(m["skipped"], 0)

    def test_p95_twenty_samples(self):
        # claim 1..20: 中位 (10+11)/2=10.5, p95 第 ceil(19)=19 个 =19
        tasks = [task(i, claim_delay=i, exec_dur=60) for i in range(1, 21)]
        (m,) = self.run_json(tasks)
        self.assertEqual(m["claim_median_seconds"], 10.5)
        self.assertEqual(m["claim_p95_seconds"], 19)
        self.assertEqual(m["exec_median_seconds"], 60)

    def test_skipped_missing_fields(self):
        tasks = [task(1, claim_delay=10, exec_dur=100),
                 task(2, claim_delay=20, exec_dur=None),   # 缺 completedAt
                 task(3, claim_delay=None)]               # 缺 claimedAt
        (m,) = self.run_json(tasks)
        self.assertEqual(m["done"], 3)
        self.assertEqual(m["claim_samples"], 2)
        self.assertEqual(m["exec_samples"], 1)
        self.assertEqual(m["skipped_claim"], 1)
        self.assertEqual(m["skipped_exec"], 2)
        self.assertEqual(m["skipped"], 3)

    def test_insufficient_single_sample(self):
        (m,) = self.run_json([task(1, claim_delay=10, exec_dur=100)])
        self.assertEqual(m["claim_median_seconds"], "insufficient")
        self.assertEqual(m["claim_p95_seconds"], "insufficient")
        self.assertEqual(m["exec_median_seconds"], "insufficient")
        self.assertEqual(m["exec_p95_seconds"], "insufficient")

    def test_insufficient_no_samples(self):
        (m,) = self.run_json([task(1, claim_delay=None), task(2, claim_delay=None)])
        self.assertEqual(m["done"], 2)
        self.assertEqual(m["claim_samples"], 0)
        self.assertEqual(m["claim_median_seconds"], "insufficient")
        self.assertEqual(m["skipped"], 4)

    def test_bad_json_exit_nonzero(self):
        r = self.run_report("{not json")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("error", r.stderr)

    def test_missing_input_exit_nonzero(self):
        r = subprocess.run(
            [sys.executable, str(SCRIPT), "--input", str(Path(self.tmp.name) / "nope.json")],
            capture_output=True, text=True, timeout=30)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("error", r.stderr)

    def test_wrong_structure_exit_nonzero(self):
        r = self.run_report({"nope": []})
        self.assertNotEqual(r.returncode, 0)

    def test_json_fields_and_wrapper_and_non_done_excluded(self):
        tasks = {"tasks": [task(1, assignee="worker-01", claim_delay=10, exec_dur=100),
                           task(2, assignee="worker-01", claim_delay=30, exec_dur=300),
                           task(3, assignee="worker-01", status="claimed",
                                claim_delay=999, exec_dur=9999),
                           task(4, assignee="worker-02", claim_delay=5, exec_dur=50),
                           task(5, assignee="worker-02", claim_delay=15, exec_dur=150)]}
        members = self.run_json(tasks)
        self.assertEqual([m["assignee"] for m in members], ["worker-01", "worker-02"])
        w1, w2 = members
        for key in ("done", "claim_median_seconds", "claim_p95_seconds",
                    "exec_median_seconds", "exec_p95_seconds", "over_1800", "skipped"):
            self.assertIn(key, w1)
        self.assertEqual(w1["done"], 2)  # claimed 状态不计
        self.assertEqual(w1["claim_median_seconds"], 20)
        self.assertEqual(w2["exec_median_seconds"], 100)

    def test_text_output(self):
        tasks = [task(1, claim_delay=10, exec_dur=2000),
                 task(2, claim_delay=20, exec_dur=100)]
        r = self.run_report(tasks)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("worker-02: done=2", r.stdout)
        self.assertIn("over_1800=[1]", r.stdout)
        self.assertIn("skipped=0", r.stdout)

    def test_history_fallback_real_shape(self):
        # 真实中转形状：无 claimedAt/completedAt，时刻在 history
        def real(tid, claim_at, done_at):
            return {"id": tid, "assignee": "worker-01", "status": "done",
                    "createdAt": "2026-12-13T00:00:00.000Z",
                    "history": [{"action": "created", "at": "2026-12-13T00:00:00.000Z"},
                                {"action": "claimed", "at": claim_at},
                                {"action": "completed", "at": done_at}]}
        tasks = [real(1, "2026-12-13T00:00:10.000Z", "2026-12-13T00:01:10.000Z"),
                 real(2, "2026-12-13T00:00:30.000Z", "2026-12-13T00:03:30.000Z")]
        m = self.run_json(tasks)[0]
        self.assertEqual(m["claim_median_seconds"], 20)
        self.assertEqual(m["exec_median_seconds"], 120)
        self.assertEqual(m["skipped"], 0)

    def test_empty_input(self):
        r = self.run_report([])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("no done tasks", r.stdout)
        self.assertEqual(self.run_json([]), [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
