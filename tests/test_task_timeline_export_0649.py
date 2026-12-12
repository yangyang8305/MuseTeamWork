#!/usr/bin/env python3
"""task_timeline_export.py 测试（任务 #1059）。

运行: python3 -m pytest tests/test_task_timeline_export_0649.py
或:   python3 -m unittest tests.test_task_timeline_export_0649
样本全为构造数据，不连中转、不读凭证。
"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "task_timeline_export.py"
sys.path.insert(0, str(ROOT))

FULL = {
    "id": 42, "title": "完整任务样本", "body": "正文内容" * 80,
    "from": "chovy", "assignee": "worker-02", "claimedBy": "worker-02",
    "status": "done",
    "createdAt": "2026-12-12T10:00:00Z",
    "history": [
        {"at": "2026-12-12T10:00:00Z", "by": "chovy", "action": "created"},
        {"at": "2026-12-12T10:01:30Z", "by": "worker-02", "action": "claimed"},
        {"at": "2026-12-12T10:11:30Z", "by": "worker-02", "action": "completed"},
    ],
    "comments": [
        {"by": "console", "body": "评审：过审", "at": "2026-12-12T10:20:00Z"},
    ],
}


def run_cli(*argv):
    return subprocess.run([sys.executable, str(SCRIPT), *argv],
                          capture_output=True, text=True, timeout=60)


class TimelineExportTest(unittest.TestCase):
    def write_json(self, data):
        f = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False,
                                        encoding="utf-8")
        if isinstance(data, str):
            f.write(data)
        else:
            json.dump(data, f, ensure_ascii=False)
        f.close()
        self.addCleanup(lambda: Path(f.name).unlink(missing_ok=True))
        return f.name

    def test_full_task_markdown(self):
        r = run_cli("42", "--from-json", self.write_json(FULL))
        self.assertEqual(r.returncode, 0, r.stderr)
        for needle in ("# 任务 #42 时间线：完整任务样本", "chovy", "worker-02",
                       "状态：done", "2026-12-12T10:00:00Z",
                       "2026-12-12T10:01:30Z", "2026-12-12T10:11:30Z",
                       "评审：过审"):
            self.assertIn(needle, r.stdout)

    def test_duration_from_history(self):
        r = run_cli("42", "--json", "--from-json", self.write_json(FULL))
        self.assertEqual(r.returncode, 0, r.stderr)
        exp = json.loads(r.stdout)
        self.assertEqual(exp["claim_delay_seconds"], 90)
        self.assertEqual(exp["exec_duration_seconds"], 600)
        self.assertEqual(exp["total_duration_seconds"], 690)
        self.assertEqual(exp["claimed_at"], "2026-12-12T10:01:30Z")
        self.assertEqual(exp["completed_at"], "2026-12-12T10:11:30Z")

    def test_missing_claimed_and_completed(self):
        task = {"id": 7, "title": "未领取", "body": "x", "from": "chovy",
                "assignee": "worker-01", "status": "queued",
                "createdAt": "2026-12-12T09:00:00Z", "comments": [],
                "history": [{"at": "2026-12-12T09:00:00Z", "by": "chovy",
                             "action": "created"}]}
        r = run_cli("7", "--json", "--from-json", self.write_json(task))
        self.assertEqual(r.returncode, 0, r.stderr)
        exp = json.loads(r.stdout)
        self.assertIsNone(exp["claimed_at"])
        self.assertIsNone(exp["completed_at"])
        self.assertIsNone(exp["exec_duration_seconds"])
        self.assertIsNone(exp["total_duration_seconds"])

    def test_out_of_order_comments_sorted(self):
        task = dict(FULL, comments=[
            {"by": "b", "body": "第三条", "at": "2026-12-12T12:00:00Z"},
            {"by": "a", "body": "第一条", "at": "2026-12-12T10:05:00Z"},
            {"by": "c", "body": "第二条", "at": "2026-12-12T11:00:00Z"},
        ])
        r = run_cli("42", "--json", "--from-json", self.write_json(task))
        self.assertEqual(r.returncode, 0, r.stderr)
        timeline = json.loads(r.stdout)["timeline"]
        times = [i["at"] for i in timeline]
        self.assertEqual(times, sorted(times))
        bodies = [i["content_summary"] for i in timeline
                  if i["type"] == "comment"]
        self.assertEqual(bodies, ["第一条", "第二条", "第三条"])

    def test_task_not_found_exit_1(self):
        r = run_cli("999", "--from-json", self.write_json({"tasks": [FULL]}))
        self.assertEqual(r.returncode, 1)
        self.assertIn("不存在", r.stderr)

    def test_bad_json_exit_1(self):
        r = run_cli("42", "--from-json", self.write_json("{not json"))
        self.assertEqual(r.returncode, 1)
        self.assertIn("坏 JSON", r.stderr)

    def test_missing_file_exit_1(self):
        r = run_cli("42", "--from-json", "/nonexistent/nope-0649.json")
        self.assertEqual(r.returncode, 1)
        self.assertIn("不存在", r.stderr)

    def test_bad_argument_exit_2(self):
        r = run_cli("abc", "--from-json", self.write_json(FULL))
        self.assertEqual(r.returncode, 2)
        r2 = run_cli()  # 缺任务号
        self.assertEqual(r2.returncode, 2)

    def test_tasks_array_and_hash_prefix(self):
        r = run_cli("#42", "--from-json",
                    self.write_json({"tasks": [{"id": 1}, FULL]}))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("完整任务样本", r.stdout)

    def test_body_summary_truncated_200(self):
        r = run_cli("42", "--json", "--from-json", self.write_json(FULL))
        exp = json.loads(r.stdout)
        self.assertTrue(exp["body_summary"].endswith("…"))
        self.assertEqual(len(exp["body_summary"]), 201)  # 200 字 + 省略号

    def test_json_fields_complete(self):
        r = run_cli("42", "--json", "--from-json", self.write_json(FULL))
        exp = json.loads(r.stdout)
        for key in ("id", "title", "members", "status", "created_at",
                    "claimed_at", "completed_at", "claim_delay_seconds",
                    "exec_duration_seconds", "total_duration_seconds",
                    "body_summary", "timeline"):
            self.assertIn(key, exp)
        self.assertEqual(exp["members"],
                         {"from": "chovy", "assignee": "worker-02",
                          "claimed_by": "worker-02"})
        for item in exp["timeline"]:
            self.assertEqual(set(item),
                             {"at", "author", "type", "content_summary"})

    def test_explicit_claimed_completed_fields(self):
        task = dict(FULL, claimedAt="2026-12-12T10:02:00Z",
                    completedAt="2026-12-12T10:12:00Z")
        r = run_cli("42", "--json", "--from-json", self.write_json(task))
        exp = json.loads(r.stdout)
        self.assertEqual(exp["claimed_at"], "2026-12-12T10:02:00Z")
        self.assertEqual(exp["exec_duration_seconds"], 600)


if __name__ == "__main__":
    unittest.main()
