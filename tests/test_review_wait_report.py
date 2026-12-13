#!/usr/bin/env python3
"""review_wait_report.py 测试：样本数字均可手算。

主样本 decided 等待（分钟）: 10, 20, 30, 40, -5（负等待），
另 3 件缺/坏时间戳。有效样本升序 [-5, 10, 20, 30, 40]，
中位 20，p95 nearest-rank 第 ceil(0.95*5)=5 个 = 40。
"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "review_wait_report.py"


def item(id_, completed, at, assignee="worker-02", status="approved"):
    return {"id": id_, "assignee": assignee, "completedAt": completed,
            "at": at, "status": status}


MAIN = {
    "pending": [{"id": 201}, {"id": 202}],
    "ownerDecision": [],
    "decided": [
        item(1, "2026-12-13T00:00:00Z", "2026-12-13T00:10:00Z"),
        item(2, "2026-12-13T00:00:00Z", "2026-12-13T00:20:00Z",
             assignee="worker-01"),
        item(3, "2026-12-13T00:00:00Z", "2026-12-13T00:30:00Z",
             status="rejected"),
        item(4, "2026-12-13T00:00:00Z", "2026-12-13T00:40:00Z"),
        item(5, "2026-12-13T00:05:00Z", "2026-12-13T00:00:00Z"),
        item(6, "2026-12-13T00:00:00Z", None),
        item(7, None, "2026-12-13T00:00:00Z"),
        item(8, "not-a-time", "2026-12-13T00:00:00Z"),
    ],
    "counts": {"pending": 2},
}


class ReviewWaitReportTest(unittest.TestCase):
    def run_script(self, data=None, *extra, raw=None, path=None):
        self.assertTrue(SCRIPT.is_file(), f"脚本缺失: {SCRIPT}")
        if path is None:
            tmp = tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False, encoding="utf-8")
            tmp.write(raw if raw is not None
                      else json.dumps(data, ensure_ascii=False))
            tmp.close()
            path = tmp.name
        return subprocess.run(
            [sys.executable, str(SCRIPT), path, *extra],
            capture_output=True, text=True)

    def run_json(self, data=MAIN, *extra):
        proc = self.run_script(data, "--json", *extra)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        return json.loads(proc.stdout)

    def test_counts_and_pending_separate(self):
        r = self.run_json()
        self.assertEqual(r["pending_count"], 2)
        self.assertEqual(r["decided_count"], 8)
        self.assertEqual(r["valid_count"], 5)

    def test_median_and_p95_hand_calc(self):
        r = self.run_json()
        self.assertEqual(r["median_minutes"], 20)
        self.assertEqual(r["p95_minutes"], 40)

    def test_top_order_and_fields(self):
        r = self.run_json()
        self.assertEqual([e["id"] for e in r["top"]], [4, 3, 2, 1, 5])
        self.assertEqual(r["top"][0]["wait_minutes"], 40)
        self.assertEqual(r["top"][1]["status"], "rejected")
        self.assertEqual(r["top"][2]["assignee"], "worker-01")

    def test_top_n_limit(self):
        r = self.run_json(MAIN, "--top", "2")
        self.assertEqual([e["id"] for e in r["top"]], [4, 3])
        r0 = self.run_json(MAIN, "--top", "0")
        self.assertEqual(r0["top"], [])

    def test_anomaly_counts_not_swallowed(self):
        r = self.run_json()
        self.assertEqual(r["negative_wait_count"], 1)
        self.assertEqual(r["negative_wait_ids"], [5])
        self.assertEqual(r["missing_timestamp_count"], 3)
        self.assertEqual(r["missing_timestamp_ids"], [6, 7, 8])

    def test_even_count_median(self):
        # 等待 0,10,20,60：中位 (10+20)/2=15，p95 第 ceil(3.8)=4 个=60
        data = {"pending": [], "decided": [
            item(1, "2026-12-13T00:00:00Z", "2026-12-13T00:00:00Z"),
            item(2, "2026-12-13T00:00:00Z", "2026-12-13T00:10:00Z"),
            item(3, "2026-12-13T00:00:00Z", "2026-12-13T00:20:00Z"),
            item(4, "2026-12-13T00:00:00Z", "2026-12-13T01:00:00Z"),
        ]}
        r = self.run_json(data)
        self.assertEqual(r["median_minutes"], 15)
        self.assertEqual(r["p95_minutes"], 60)

    def test_timezone_offset(self):
        # 09:00+09:00 = 00:00Z，到 00:30Z 等待 30 分钟
        data = {"pending": [], "decided": [
            item(1, "2026-12-13T09:00:00+09:00", "2026-12-13T00:30:00Z")]}
        r = self.run_json(data)
        self.assertEqual(r["median_minutes"], 30)

    def test_empty_decided(self):
        r = self.run_json({"pending": [{"id": 1}], "decided": []})
        self.assertEqual(r["pending_count"], 1)
        self.assertEqual(r["valid_count"], 0)
        self.assertIsNone(r["median_minutes"])
        self.assertIsNone(r["p95_minutes"])
        self.assertEqual(r["top"], [])

    def test_text_output(self):
        proc = self.run_script(MAIN)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("pending 件数: 2", proc.stdout)
        self.assertIn("负等待异常: 1 件", proc.stdout)
        self.assertIn("#4 worker-02 40.000 分钟 approved", proc.stdout)

    def test_missing_file_exit_2(self):
        proc = self.run_script(path="/nonexistent/review.json")
        self.assertEqual(proc.returncode, 2)

    def test_bad_json_exit_2(self):
        proc = self.run_script(raw="{not json")
        self.assertEqual(proc.returncode, 2)

    def test_bad_structure_exit_2(self):
        for data in ([], {"pending": []},
                     {"pending": [], "decided": {}},
                     {"pending": [], "decided": [42]}):
            proc = self.run_script(data)
            self.assertEqual(proc.returncode, 2, data)


if __name__ == "__main__":
    unittest.main()
