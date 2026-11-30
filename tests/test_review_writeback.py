"""Unit tests for the review-writeback comment contract (task #234).

The relay's bus_comment_task writes a review comment onto a task record
(``comments`` array + a ``commented`` entry in ``history``); the console
(/api/review, task #235) must write comments in the same canonical format:

    line 1: 评审：过审  or  评审：驳回
    line 2: <reviewer> <time>            (e.g. "总管 2026-12-01 05:45")
    line 3: 原因：<reason>               (rejection only, required)

This file is self-contained (stdlib only, no network, no tokens): it defines
the format / parse / append helpers that both sides must follow, and tests
them, including a read-back parse of the real comment chovy wrote on task
#233. Run standalone:  python3 tests/test_review_writeback.py
"""

import re
import unittest

APPROVED = "过审"
REJECTED = "驳回"


def format_review(verdict, reviewer, at, reason=None):
    """Build a canonical review comment body.

    verdict: "过审" or "驳回". reviewer: e.g. "总管". at: time string,
    e.g. "2026-12-01 05:45". reason: required when verdict is "驳回".
    """
    if verdict not in (APPROVED, REJECTED):
        raise ValueError("verdict must be 过审 or 驳回, got %r" % (verdict,))
    if not reviewer or not str(reviewer).strip():
        raise ValueError("reviewer is required")
    if not at or not str(at).strip():
        raise ValueError("time is required")
    if verdict == REJECTED:
        if reason is None or not str(reason).strip():
            raise ValueError("驳回必须带原因")
        return "评审：驳回\n%s %s\n原因：%s" % (reviewer, at, str(reason).strip())
    return "评审：过审\n%s %s" % (reviewer, at)


def parse_review(body):
    """Parse a review comment body back into its fields.

    Returns {"verdict", "reviewer", "at", "reason"}. Accepts the canonical
    two/three-line format, and tolerates the one-line form chovy used on
    task #233 ("评审：过审（总管，2026-12-01）。..."), where reviewer and
    time ride in parentheses on the first line.
    Raises ValueError on a body that is not a review comment.
    """
    if not isinstance(body, str) or not body.strip():
        raise ValueError("empty comment body")
    lines = body.strip().splitlines()
    first = lines[0].strip()
    verdict = None
    for cand in (APPROVED, REJECTED):
        if first.startswith("评审：" + cand):
            verdict = cand
            break
    if verdict is None:
        raise ValueError("not a review comment: %r" % (first,))
    reviewer = None
    at = None
    reason = None
    rest = first[len("评审：" + verdict):].strip()
    paren = re.search(r"（([^）]+)）", rest)
    if paren:
        inner = paren.group(1)
        if "，" in inner:
            reviewer, at = (part.strip() for part in inner.split("，", 1))
        else:
            reviewer = inner.strip()
    if len(lines) >= 2:
        second = lines[1].strip()
        if second:
            m = re.match(
                r"^(.*?)\s+(\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}"
                r"(?::\d{2})?)?)\s*$", second)
            if m:
                reviewer, at = m.group(1).strip(), m.group(2)
            else:
                reviewer = second
    for line in lines[2:]:
        if line.startswith("原因："):
            reason = line[len("原因："):].strip()
    if verdict == REJECTED and not reason:
        raise ValueError("驳回留言缺少原因")
    return {"verdict": verdict, "reviewer": reviewer, "at": at,
            "reason": reason}


def append_review(task, verdict, reviewer, at, reason=None):
    """Append a review comment to a task record (dict with comments/history).

    Appends, never overwrites: existing comments stay in order, and a
    "commented" history entry is added. Returns the comment dict.
    """
    body = format_review(verdict, reviewer, at, reason)
    comment = {"by": reviewer, "body": body, "at": at}
    task.setdefault("comments", []).append(comment)
    task.setdefault("history", []).append(
        {"at": at, "by": reviewer, "action": "commented"})
    return comment


def new_task(task_id):
    return {"id": task_id, "status": "done", "comments": [], "history": []}


class TestFormatApproval(unittest.TestCase):
    def test_first_line_is_verdict(self):
        body = format_review("过审", "总管", "2026-12-01 05:45")
        lines = body.splitlines()
        self.assertEqual(lines[0], "评审：过审")
        self.assertEqual(lines[1], "总管 2026-12-01 05:45")
        self.assertEqual(len(lines), 2)

    def test_unknown_verdict_raises(self):
        with self.assertRaises(ValueError):
            format_review("通过", "总管", "2026-12-01 05:45")

    def test_missing_reviewer_or_time_raises(self):
        with self.assertRaises(ValueError):
            format_review("过审", "", "2026-12-01 05:45")
        with self.assertRaises(ValueError):
            format_review("过审", "总管", "")


class TestFormatRejection(unittest.TestCase):
    def test_rejection_carries_reason(self):
        body = format_review("驳回", "总管", "2026-12-01 05:45",
                             reason="测试未覆盖驳回分支")
        lines = body.splitlines()
        self.assertEqual(lines[0], "评审：驳回")
        self.assertEqual(lines[1], "总管 2026-12-01 05:45")
        self.assertEqual(lines[2], "原因：测试未覆盖驳回分支")

    def test_rejection_without_reason_raises(self):
        with self.assertRaises(ValueError):
            format_review("驳回", "总管", "2026-12-01 05:45")
        with self.assertRaises(ValueError):
            format_review("驳回", "总管", "2026-12-01 05:45", reason="   ")


class TestAppend(unittest.TestCase):
    def test_repeat_reviews_append_without_overwriting(self):
        task = new_task(233)
        append_review(task, "过审", "总管", "2026-12-01 05:45")
        append_review(task, "驳回", "总管", "2026-12-01 06:00",
                      reason="复核发现缺断言")
        self.assertEqual(len(task["comments"]), 2)
        self.assertTrue(
            task["comments"][0]["body"].startswith("评审：过审"))
        self.assertTrue(
            task["comments"][1]["body"].startswith("评审：驳回"))
        self.assertEqual(len(task["history"]), 2)
        self.assertTrue(all(
            entry["action"] == "commented" for entry in task["history"]))

    def test_append_preserves_preexisting_comments(self):
        task = new_task(233)
        task["comments"] = [{"by": "worker-02", "body": "已完成",
                             "at": "2026-11-30 20:29"}]
        append_review(task, "过审", "总管", "2026-12-01 05:45")
        self.assertEqual(len(task["comments"]), 2)
        self.assertEqual(task["comments"][0]["by"], "worker-02")
        self.assertEqual(task["comments"][1]["by"], "总管")


class TestParse(unittest.TestCase):
    def test_parse_approval_round_trip(self):
        body = format_review("过审", "总管", "2026-12-01 05:45")
        parsed = parse_review(body)
        self.assertEqual(parsed["verdict"], "过审")
        self.assertEqual(parsed["reviewer"], "总管")
        self.assertEqual(parsed["at"], "2026-12-01 05:45")
        self.assertIsNone(parsed["reason"])

    def test_parse_rejection_round_trip(self):
        body = format_review("驳回", "总管", "2026-12-01 06:00",
                             reason="缺断言")
        parsed = parse_review(body)
        self.assertEqual(parsed["verdict"], "驳回")
        self.assertEqual(parsed["reviewer"], "总管")
        self.assertEqual(parsed["at"], "2026-12-01 06:00")
        self.assertEqual(parsed["reason"], "缺断言")

    def test_parse_real_comment_from_task_233(self):
        # Read back from the relay: chovy's comment on completed task #233.
        body = ("评审：过审（总管，2026-12-01）。"
                "写回测试：控制台评审应与此同格式。")
        parsed = parse_review(body)
        self.assertEqual(parsed["verdict"], "过审")
        self.assertEqual(parsed["reviewer"], "总管")
        self.assertEqual(parsed["at"], "2026-12-01")

    def test_parse_non_review_raises(self):
        with self.assertRaises(ValueError):
            parse_review("已完成，请查收")
        with self.assertRaises(ValueError):
            parse_review("")

    def test_parse_rejection_without_reason_raises(self):
        with self.assertRaises(ValueError):
            parse_review("评审：驳回\n总管 2026-12-01 06:00")


if __name__ == "__main__":
    unittest.main()
