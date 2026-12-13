#!/usr/bin/env python3
"""review_ledger_check.py 测试（任务 #1118）。

脚本路径可用环境变量 REVIEW_LEDGER_CHECK_SCRIPT 覆盖（基线对照
时指向不存在的路径，多数用例应失败）。
运行：python3 tests/test_review_ledger_check.py
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get(
    "REVIEW_LEDGER_CHECK_SCRIPT",
    os.path.join(os.path.dirname(HERE), "review_ledger_check.py"))


class LedgerCheckTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.ledger = os.path.join(self.dir, "ledger.json")
        self.relay = os.path.join(self.dir, "relay.json")

    def write(self, path, obj):
        with open(path, "w", encoding="utf-8") as f:
            f.write(obj if isinstance(obj, str) else json.dumps(obj))

    def run_check(self, *extra):
        return subprocess.run(
            [sys.executable, SCRIPT, "--ledger", self.ledger,
             "--relay", self.relay, *extra],
            capture_output=True, text=True)

    def run_json(self):
        r = self.run_check("--json")
        return r, json.loads(r.stdout) if r.stdout.strip() else {}

    def test_consistent_exit0(self):
        self.write(self.ledger, [{"taskId": 1, "status": "approved"},
                                 {"taskId": 2, "decision": "rejected"}])
        self.write(self.relay, [{"id": 1, "reviewStatus": "approved"},
                                {"task_id": 2, "status": "rejected"}])
        r, out = self.run_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(out["ok"])
        self.assertEqual(out["consistent"], [1, 2])
        self.assertEqual(out["counts"]["consistent"], 2)

    def test_only_in_ledger_exit1(self):
        self.write(self.ledger, {"reviews": [
            {"taskId": 1, "status": "approved"},
            {"taskId": 3, "status": "approved"}]})
        self.write(self.relay, {"tasks": [
            {"id": 1, "comments": [{"body": "评审通过 approved"}]}]})
        r, out = self.run_json()
        self.assertEqual(r.returncode, 1)
        self.assertEqual(out["only_in_ledger"],
                         [{"task_id": 3, "ledger": "approved"}])
        self.assertEqual(out["counts"]["only_in_ledger"], 1)

    def test_only_in_relay_exit1(self):
        self.write(self.ledger, [{"taskId": 1, "status": "approved"}])
        self.write(self.relay, {"comments": [
            {"taskId": 1, "body": "approved"},
            {"taskId": 9, "body": "console 评审驳回 rejected"}]})
        r, out = self.run_json()
        self.assertEqual(r.returncode, 1)
        self.assertEqual(out["only_in_relay"],
                         [{"task_id": 9, "relay": "rejected"}])

    def test_status_conflict_exit1(self):
        self.write(self.ledger, [{"taskId": 5, "status": "approved"}])
        self.write(self.relay, [{"id": 5, "comments": [
            {"body": "先 approved"}, {"body": "复核后 rejected"}]}])
        r, out = self.run_json()
        self.assertEqual(r.returncode, 1)
        self.assertEqual(out["status_conflicts"],
                         [{"task_id": 5, "ledger": "approved",
                           "relay": "rejected"}])

    def test_duplicate_records(self):
        # 台账同任务同状态重复去重；中转评论多条以最后一条为准
        self.write(self.ledger, [{"taskId": 1, "status": "approved"},
                                 {"taskId": 1, "status": "approved"},
                                 {"taskId": 2, "status": "rejected"}])
        self.write(self.relay, [{"taskId": 1, "body": "rejected"},
                                {"taskId": 1, "body": "改判 approved"},
                                {"taskId": 2, "body": "rejected"}])
        r, out = self.run_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(out["counts"]["ledger_tasks"], 2)
        self.assertEqual(out["consistent"], [1, 2])

    def test_ledger_internal_conflict(self):
        self.write(self.ledger, [{"taskId": 7, "status": "approved"},
                                 {"taskId": 7, "status": "rejected"}])
        self.write(self.relay, [{"taskId": 7, "body": "approved"}])
        r, out = self.run_json()
        self.assertEqual(r.returncode, 1)
        self.assertEqual(out["status_conflicts"][0]["task_id"], 7)
        self.assertEqual(out["status_conflicts"][0]["ledger"],
                         ["approved", "rejected"])

    def test_empty_inputs_exit0(self):
        self.write(self.ledger, [])
        self.write(self.relay, {"tasks": []})
        r, out = self.run_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(out["ok"])
        self.assertEqual(out["counts"]["ledger_tasks"], 0)

    def test_non_review_comments_ignored(self):
        # 中转任务状态 done 与普通评论不算评审记录
        self.write(self.ledger, [{"taskId": 1, "status": "approved"}])
        self.write(self.relay, {"tasks": [
            {"id": 1, "status": "done",
             "comments": [{"body": "已完成"}, {"body": "approved"}]},
            {"id": 2, "status": "done",
             "comments": [{"body": "普通进展"}]}]})
        r, out = self.run_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(out["counts"]["relay_tasks"], 1)

    def test_bad_input_exit2(self):
        good_relay = [{"taskId": 1, "body": "approved"}]
        for bad_ledger in ('{not json',
                           [{"status": "approved"}],          # 缺任务号
                           [{"taskId": 1}],                   # 缺状态
                           [{"taskId": 1, "status": "maybe"}],
                           {"nope": []}):
            self.write(self.ledger, bad_ledger)
            self.write(self.relay, good_relay)
            r = self.run_check()
            self.assertEqual(r.returncode, 2, (bad_ledger, r.stdout))
        self.write(self.ledger, [{"taskId": 1, "status": "approved"}])
        self.write(self.relay, "{bad")
        self.assertEqual(self.run_check().returncode, 2)
        os.unlink(self.relay)  # 文件缺失
        self.assertEqual(self.run_check().returncode, 2)

    def test_json_fields_and_human_output(self):
        self.write(self.ledger, [{"taskId": 1, "status": "通过"},
                                 {"taskId": 2, "status": "approved"}])
        self.write(self.relay, [{"taskId": 1, "body": "评审通过"},
                                {"taskId": 3, "body": "rejected"}])
        r, out = self.run_json()
        self.assertEqual(r.returncode, 1)
        for key in ("only_in_ledger", "only_in_relay",
                    "status_conflicts", "consistent", "counts", "ok"):
            self.assertIn(key, out)
        self.assertEqual(out["consistent"], [1])
        r2 = self.run_check()
        self.assertEqual(r2.returncode, 1)
        self.assertIn("only_in_ledger #2", r2.stdout)
        self.assertIn("only_in_relay #3", r2.stdout)
        self.assertIn("RESULT DIFF", r2.stdout)


if __name__ == "__main__":
    unittest.main(verbosity=2)
