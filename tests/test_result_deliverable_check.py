#!/usr/bin/env python3
"""result_deliverable_check.py 测试：一致/缺失/字节不符/坏输入等。

脚本定位：环境变量 RESULT_CHECK_SCRIPT，或本文件上级目录的
result_deliverable_check.py。对原件基线（脚本不存在）运行时全部失败。
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.environ.get(
    "RESULT_CHECK_SCRIPT",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..",
                 "result_deliverable_check.py"))


def task(tid, result, status="done"):
    return {"id": tid, "status": status, "result": result}


class CheckTest(unittest.TestCase):
    def run_check(self, tasks, files, *extra):
        with tempfile.TemporaryDirectory() as td:
            tp = os.path.join(td, "tasks.json")
            fp = os.path.join(td, "files.json")
            with open(tp, "w", encoding="utf-8") as f:
                if isinstance(tasks, str):
                    f.write(tasks)
                else:
                    json.dump(tasks, f, ensure_ascii=False)
            with open(fp, "w", encoding="utf-8") as f:
                if isinstance(files, str):
                    f.write(files)
                else:
                    json.dump(files, f, ensure_ascii=False)
            return subprocess.run(
                [sys.executable, SCRIPT, tp, fp, *extra],
                capture_output=True, text=True, timeout=30)

    def test_consistent_exit0(self):
        r = self.run_check(
            {"tasks": [task(1, "交付 task-1/a.py 100B，report.md 50 字节")]},
            [{"name": "task-1/a.py", "size": 100},
             {"name": "task-1/report.md", "size": 50}])
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("ok=2 missing=0 size_mismatch=0", r.stdout)

    def test_missing_exit1(self):
        r = self.run_check(
            [task(2, "回写 smoke-reply.txt 48 字节")],
            [{"name": "other.txt", "size": 48}])
        self.assertEqual(r.returncode, 1)
        self.assertIn("missing=1", r.stdout)
        self.assertIn("smoke-reply.txt", r.stdout)

    def test_size_mismatch_exit1(self):
        r = self.run_check(
            [task(3, "交付 a.py 100B")],
            [{"name": "task-3/a.py", "size": 90}])
        self.assertEqual(r.returncode, 1)
        self.assertIn("size_mismatch=1", r.stdout)
        self.assertIn("expected 100B", r.stdout)
        self.assertIn("actual 90B", r.stdout)

    def test_bad_json_exit2(self):
        r = self.run_check("{not json", [])
        self.assertEqual(r.returncode, 2)

    def test_bad_structure_exit2(self):
        r = self.run_check({"nope": 1}, [])
        self.assertEqual(r.returncode, 2)
        r = self.run_check([], [{"size": 1}])
        self.assertEqual(r.returncode, 2)

    def test_missing_input_file_exit2(self):
        r = subprocess.run(
            [sys.executable, SCRIPT, "/nonexistent-tasks.json",
             "/nonexistent-files.json"],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(r.returncode, 2)

    def test_json_output(self):
        r = self.run_check(
            [task(4, "交付 a.py 10B、b.html 20 bytes")],
            {"task-4/a.py": 10, "task-4/b.html": 21}, "--json")
        self.assertEqual(r.returncode, 1)
        out = json.loads(r.stdout)
        self.assertEqual(out["ok"], 1)
        self.assertEqual(out["size_mismatch"], 1)
        self.assertEqual(out["missing"], 0)
        self.assertEqual(out["tasks_checked"], [4])
        statuses = {d["file"]: d["status"] for d in out["details"]}
        self.assertEqual(statuses, {"a.py": "ok", "b.html": "size_mismatch"})

    def test_task_filter_and_unknown(self):
        tasks = [task(5, "交付 a.py 10B"), task(6, "交付 gone.py 10B")]
        files = [{"name": "a.py", "size": 10}]
        r = self.run_check(tasks, files, "--task", "5")
        self.assertEqual(r.returncode, 0, r.stdout)
        r = self.run_check(tasks, files, "--task", "6")
        self.assertEqual(r.returncode, 1)
        r = self.run_check(tasks, files, "--task", "999")
        self.assertEqual(r.returncode, 2)

    def test_dict_and_files_wrapper_formats(self):
        r = self.run_check(
            [task(7, "交付 a.txt 5B")], {"files": [{"path": "a.txt", "bytes": 5}]})
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        r = self.run_check([task(7, "交付 a.txt 5B")], {"a.txt": {"size": 5}})
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_suffix_and_basename_match(self):
        r = self.run_check(
            [task(8, "交付 tests/test_a.py 30B 与 report.md 40B")],
            [{"name": "task-8/tests/test_a.py", "size": 30},
             {"name": "task-8/report.md", "size": 40}])
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_input_and_baseline_mentions_excluded(self):
        result = ("输入核对：base-20261214.py 999B 一致。\n"
                  "未改 helper.py。\n"
                  "交付：\n- a.py 10B")
        r = self.run_check([task(9, result)],
                           [{"name": "task-9/a.py", "size": 10}])
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn("ok=1", r.stdout)

    def test_b64_size_not_confused_with_raw(self):
        result = "交付 a.py 100B、a.py.b64 136B"
        r = self.run_check(
            [task(10, result)],
            [{"name": "task-10/a.py", "size": 100},
             {"name": "task-10/a.py.b64", "size": 136}])
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn("ok=2", r.stdout)

    def test_non_completed_skipped_and_no_size_ok(self):
        r = self.run_check(
            [task(11, "交付 gone.py 10B", status="claimed"),
             task(12, "交付 present.md（无字节数）")],
            [{"name": "present.md", "size": 123}])
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn("ok=1", r.stdout)

    def test_duplicate_mention_merged(self):
        r = self.run_check(
            [task(13, "交付 a.py。a.py 10B 读回一致。")],
            [{"name": "a.py", "size": 10}])
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn("ok=1", r.stdout)


if __name__ == "__main__":
    unittest.main()
