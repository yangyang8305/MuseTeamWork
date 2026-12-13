#!/usr/bin/env python3
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get(
    "DEAD_LETTER_SCRIPT",
    os.path.join(HERE, "..", "task_dead_letter.py"))


def run(tasks, extra=()):
    with tempfile.NamedTemporaryFile(
            "w", suffix=".json", delete=False, encoding="utf-8") as f:
        json.dump({"tasks": tasks}, f, ensure_ascii=False)
        path = f.name
    try:
        return subprocess.run(
            [sys.executable, SCRIPT, "--from-json", path, "--json", *extra],
            capture_output=True, text=True)
    finally:
        os.unlink(path)


def task(i, title, status="cancelled", member="worker-01"):
    return {"id": i, "title": title, "status": status, "assignee": member}


class DeadLetterTest(unittest.TestCase):
    def result(self, tasks, extra=()):
        r = run(tasks, extra)
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)

    def test_two_attempts_below_threshold(self):
        d = self.result([task(1, "甲"), task(2, "甲（重派）")])
        self.assertEqual(d["candidate_count"], 0)

    def test_three_attempts_is_candidate(self):
        d = self.result([task(1, "甲"), task(2, "甲（重派）"),
                         task(3, "重派：甲", member="worker-02")])
        self.assertEqual(d["candidate_count"], 1)
        c = d["candidates"][0]
        self.assertEqual(c["attempts"], 3)
        self.assertEqual([a["id"] for a in c["attempt_list"]], [1, 2, 3])
        self.assertEqual(c["attempt_list"][2]["member"], "worker-02")

    def test_four_attempts_is_candidate(self):
        d = self.result([task(i, "乙") for i in (1, 2, 3, 4)])
        self.assertEqual(d["candidates"][0]["attempts"], 4)

    def test_final_done_excluded(self):
        d = self.result([task(1, "丙"), task(2, "丙（改派自 #1）"),
                         task(3, "丙", status="done")])
        self.assertEqual(d["candidate_count"], 0)

    def test_queued_final_counts(self):
        d = self.result([task(1, "丁"), task(2, "丁"),
                         task(3, "丁", status="queued")])
        self.assertEqual(d["candidates"][0]["final_status"], "queued")

    def test_threshold_override(self):
        tasks = [task(1, "戊"), task(2, "戊")]
        self.assertEqual(self.result(tasks, ("--threshold", "2"))
                         ["candidate_count"], 1)
        self.assertEqual(self.result(tasks, ("--threshold", "5"))
                         ["candidate_count"], 0)

    def test_mid_title_marker_not_stripped(self):
        # 功能名本身含“自动改派”不应与别题误并
        d = self.result([task(1, "自动改派开关"), task(2, "自动改派开关"),
                         task(3, "开关")])
        self.assertEqual(d["lineages"], 2)
        self.assertEqual(d["candidate_count"], 0)

    def test_suffix_and_bracket_prefix(self):
        d = self.result([task(1, "己"), task(2, "【重派】己"),
                         task(3, "己 - 重试")])
        self.assertEqual(d["candidate_count"], 1)

    def test_bad_json_exit_2(self):
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False) as f:
            f.write("{not json")
            path = f.name
        try:
            r = subprocess.run([sys.executable, SCRIPT, "--from-json", path],
                               capture_output=True, text=True)
        finally:
            os.unlink(path)
        self.assertEqual(r.returncode, 2)

    def test_missing_file_exit_2(self):
        r = subprocess.run(
            [sys.executable, SCRIPT, "--from-json", "/nonexistent/x.json"],
            capture_output=True, text=True)
        self.assertEqual(r.returncode, 2)

    def test_bad_threshold_exit_2(self):
        r = run([task(1, "庚")], ("--threshold", "0"))
        self.assertEqual(r.returncode, 2)

    def test_text_output(self):
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False, encoding="utf-8") as f:
            json.dump([task(1, "辛"), task(2, "辛"), task(3, "辛")], f)
            path = f.name
        try:
            r = subprocess.run([sys.executable, SCRIPT, "--from-json", path],
                               capture_output=True, text=True)
        finally:
            os.unlink(path)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("candidates: 1", r.stdout)
        self.assertIn("#3 worker-01 cancelled", r.stdout)


if __name__ == "__main__":
    unittest.main()
