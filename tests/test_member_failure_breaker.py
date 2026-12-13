import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get(
    "BREAKER_SCRIPT",
    os.path.join(os.path.dirname(HERE), "member_failure_breaker.py"))


def task(tid, status, member="worker-01", at=None, comments=None, claimed=True):
    at = at or f"2026-12-13T00:{tid:02d}:00.000Z"
    action = "completed" if status == "done" else "cancelled"
    return {
        "id": tid, "status": status, "assignee": member,
        "claimedBy": member if claimed else None,
        "updatedAt": at, "createdAt": at,
        "comments": [{"by": "console", "body": b, "at": at}
                     for b in (comments or [])],
        "history": [{"by": member, "action": action, "at": at}],
    }


def run(tasks, *extra):
    with tempfile.NamedTemporaryFile(
            "w", suffix=".json", delete=False, encoding="utf-8") as f:
        json.dump({"tasks": tasks}, f, ensure_ascii=False)
        path = f.name
    try:
        return subprocess.run(
            [sys.executable, SCRIPT, "--from-json", path, *extra],
            capture_output=True, text=True)
    finally:
        os.unlink(path)


def run_json(tasks, *extra):
    r = run(tasks, "--json", *extra)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def member(report, name="worker-01"):
    return next(m for m in report["members"] if m["member"] == name)


class BreakerTest(unittest.TestCase):
    def test_two_consecutive_no_recommendation(self):
        rep = run_json([task(1, "done"), task(2, "cancelled"), task(3, "cancelled")])
        m = member(rep)
        self.assertEqual(m["consecutive_failures"], 2)
        self.assertFalse(m["recommend_stop_dispatch"])
        self.assertEqual(rep["recommendations"], [])

    def test_three_consecutive_recommends_with_evidence(self):
        rep = run_json([task(1, "done"), task(2, "cancelled"),
                        task(3, "cancelled"), task(4, "cancelled")])
        m = member(rep)
        self.assertEqual(m["consecutive_failures"], 3)
        self.assertTrue(m["recommend_stop_dispatch"])
        self.assertEqual([e["id"] for e in m["evidence"]], [4, 3, 2])
        self.assertEqual(rep["recommendations"], ["worker-01"])

    def test_success_breaks_streak(self):
        rep = run_json([task(1, "cancelled"), task(2, "cancelled"),
                        task(3, "cancelled"), task(4, "done"),
                        task(5, "cancelled")])
        m = member(rep)
        self.assertEqual(m["consecutive_failures"], 1)
        self.assertFalse(m["recommend_stop_dispatch"])

    def test_threshold_parameter(self):
        tasks = [task(1, "cancelled"), task(2, "cancelled")]
        self.assertTrue(member(run_json(tasks, "--threshold", "2"))
                        ["recommend_stop_dispatch"])
        self.assertFalse(member(run_json(tasks, "--threshold", "5"))
                         ["recommend_stop_dispatch"])

    def test_review_rejection_counts_as_failure(self):
        rep = run_json([
            task(1, "done", comments=["评审：过审\n总管"]),
            task(2, "done", comments=["评审：驳回\n总管"]),
            task(3, "done", comments=["评审：驳回\n总管"]),
            task(4, "done", comments=["评审：驳回\n总管"]),
        ])
        m = member(rep)
        self.assertEqual(m["consecutive_failures"], 3)
        self.assertEqual({e["outcome"] for e in m["evidence"]}, {"rejected"})

    def test_silent_reassignment_subtype_and_assignee_attribution(self):
        body = "改派：成员 worker-02 超 40 分钟没动静，自动改派给 worker-01"
        rep = run_json([
            task(1, "cancelled", member="worker-02", claimed=False,
                 comments=[body]),
            task(2, "cancelled", member="worker-02", claimed=False,
                 comments=[body]),
            task(3, "cancelled", member="worker-02", claimed=False,
                 comments=[body]),
        ])
        m = member(rep, "worker-02")
        self.assertEqual(m["consecutive_failures"], 3)
        self.assertEqual({e["outcome"] for e in m["evidence"]},
                         {"silent_reassignment"})

    def test_unsettled_ignored_and_recent_window_caps(self):
        tasks = [task(i, "cancelled") for i in range(1, 6)]
        tasks.append(task(9, "claimed"))
        tasks.append(task(10, "queued"))
        rep = run_json(tasks, "--recent", "2")
        m = member(rep)
        self.assertEqual(m["settled_total"], 5)
        self.assertEqual(m["considered"], 2)
        self.assertEqual(m["consecutive_failures"], 2)
        self.assertFalse(m["recommend_stop_dispatch"])

    def test_members_independent(self):
        rep = run_json([
            task(1, "cancelled", member="worker-01"),
            task(2, "cancelled", member="worker-01"),
            task(3, "cancelled", member="worker-01"),
            task(4, "done", member="worker-02"),
        ])
        self.assertEqual(rep["recommendations"], ["worker-01"])
        self.assertEqual(member(rep, "worker-02")["consecutive_failures"], 0)

    def test_bad_input_missing_file_exit2(self):
        r = subprocess.run([sys.executable, SCRIPT, "--from-json",
                            "/nonexistent/tasks.json"],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 2)
        self.assertIn("not found", r.stderr)

    def test_bad_input_invalid_json_and_shape_exit2(self):
        for payload in ("{not json", json.dumps({"nope": []}),
                        json.dumps({"tasks": [{"id": 1}]})):
            with tempfile.NamedTemporaryFile(
                    "w", suffix=".json", delete=False) as f:
                f.write(payload)
                path = f.name
            try:
                r = subprocess.run([sys.executable, SCRIPT,
                                    "--from-json", path],
                                   capture_output=True, text=True)
                self.assertEqual(r.returncode, 2, payload)
            finally:
                os.unlink(path)

    def test_bad_threshold_exit2(self):
        for bad in ("0", "-1", "abc"):
            r = run([task(1, "done")], "--threshold", bad)
            self.assertEqual(r.returncode, 2, bad)

    def test_text_output_suggestion_only(self):
        r = run([task(1, "cancelled"), task(2, "cancelled"),
                 task(3, "cancelled")])
        self.assertEqual(r.returncode, 0)
        self.assertIn("RECOMMEND_STOP_DISPATCH", r.stdout)
        self.assertIn("suggestion only", r.stdout)


if __name__ == "__main__":
    unittest.main()
