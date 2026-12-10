#!/usr/bin/env python3
"""test_audit_check_871.py - audit_check_871 纯函数桩数据测试（任务 #871）。

运行：python3 -m pytest tests/test_audit_check_871.py
或：  python3 tests/test_audit_check_871.py
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from audit_check_871 import (  # noqa: E402
    action_distribution, cross_check, entry_gaps, is_reviewed, summarize,
)

FULL = {"at": "2026-12-10T19:51:06.823Z", "actor": "总管",
        "action": "review.approved", "target": "task:868", "detail": "评审过审"}


def reviewed_task(task_id, at="2026-12-10T19:51:06.775Z"):
    return {"id": task_id, "status": "done",
            "comments": [{"by": "console", "body": "评审：过审\n总管 " + at, "at": at}]}


class TestAuditCheck(unittest.TestCase):
    def test_complete_entry_has_no_gaps(self):
        self.assertEqual(entry_gaps(FULL), [])

    def test_missing_field_detected(self):
        entry = dict(FULL)
        del entry["target"]
        entry["actor"] = "  "
        self.assertEqual(entry_gaps(entry), ["actor", "target"])

    def test_non_dict_entry_all_missing(self):
        self.assertEqual(entry_gaps(None), ["at", "actor", "action", "target"])
        self.assertEqual(entry_gaps("x"), ["at", "actor", "action", "target"])

    def test_action_distribution_counts_and_orders(self):
        entries = [dict(FULL), dict(FULL, action="template.dispatch"),
                   dict(FULL), {"at": "t", "actor": "a", "target": "x"}]
        dist = action_distribution(entries)
        self.assertEqual(dist["review.approved"], 2)
        self.assertEqual(dist["template.dispatch"], 1)
        self.assertEqual(dist["(missing)"], 1)
        self.assertEqual(next(iter(dist)), "review.approved")

    def test_summarize_rate_and_gaps(self):
        entries = [dict(FULL), dict(FULL, actor=""), dict(FULL, target=None)]
        s = summarize(entries)
        self.assertEqual(s["sampled"], 3)
        self.assertEqual(s["complete"], 1)
        self.assertAlmostEqual(s["completeness_rate"], round(1 / 3, 4))
        self.assertEqual(s["missing_by_field"]["actor"], 1)
        self.assertEqual(s["missing_by_field"]["target"], 1)
        self.assertEqual(len(s["gaps"]), 2)
        self.assertNotIn("detail", s["gaps"][0])

    def test_empty_log_no_error(self):
        s = summarize([])
        self.assertEqual(s["sampled"], 0)
        self.assertIsNone(s["completeness_rate"])
        self.assertEqual(s["gaps"], [])
        self.assertEqual(action_distribution([]), {})
        self.assertEqual(cross_check([], []), [])

    def test_is_reviewed(self):
        self.assertTrue(is_reviewed(reviewed_task(868)))
        self.assertFalse(is_reviewed({"id": 1, "comments": []}))
        self.assertFalse(is_reviewed({"id": 2, "comments": [{"body": "普通评论"}]}))
        self.assertFalse(is_reviewed(None))

    def test_cross_check_hit_and_miss(self):
        tasks = [reviewed_task(868), reviewed_task(867, "2026-12-10T19:51:05.044Z"),
                 {"id": 870, "status": "done", "comments": []}]
        audit = [dict(FULL),
                 dict(FULL, action="auth.shadow", target="/api/review")]
        results = cross_check(tasks, audit, count=5)
        self.assertEqual([r["task_id"] for r in results], [868, 867])
        self.assertTrue(results[0]["audit_hit"])
        self.assertEqual(results[0]["audit_actions"], ["review.approved"])
        self.assertFalse(results[1]["audit_hit"])
        self.assertEqual(results[1]["audit_actions"], [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
