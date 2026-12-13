#!/usr/bin/env python3
"""task_failure_classify.py 测试（样本计数均可手算）。

样本 8 件（见 sample_tasks）：
  #1 cancelled 改派+无完成        worker-01 -> 静默改派/静默
  #2 cancelled 重复件取消          worker-02 -> 取消/其他
  #3 done 评审：驳回 基线错版      worker-02 -> 评审驳回/基线问题
  #4 done 评审：驳回 未写回写      worker-01 -> 评审驳回/产出缺失
  #5 cancelled 改派+没动静+安全拦截 worker-02 -> 静默改派/安全拦截（优先级）
  #6 cancelled 用量停派取消        worker-01 -> 取消/用量停派
  #7 done 评审：过审               -> 非失败
  #8 queued                        -> 非失败
失败共 6 件，三类各 2 件（33.3%），六种原因各 1 件（16.7%）；
worker-01 与 worker-02 各 3 件。
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..",
                      "task_failure_classify.py")


def task(tid, status, member, body=None, at="2026-12-12T01:00:00Z",
         history_action=None, history_at=None):
    t = {"id": tid, "status": status, "assignee": member,
         "claimedBy": member, "comments": [], "history": [],
         "updatedAt": at}
    if body is not None:
        t["comments"] = [{"by": "console", "body": body, "at": at}]
    if history_action:
        t["history"] = [{"action": history_action, "at": history_at or at,
                         "by": "console"}]
    return t


def sample_tasks():
    return [
        # 结局 2026-12-12T15:30Z = JST 2026-12-13 00:30
        task(1, "cancelled", "worker-01",
             "改派：任务 #1 领取后超 30 分钟无完成，自动改派",
             history_action="cancelled", history_at="2026-12-12T15:30:00Z"),
        task(2, "cancelled", "worker-02", "取消原因：重复件，取消本件",
             history_action="cancelled", history_at="2026-12-12T02:00:00Z"),
        task(3, "done", "worker-02", "评审：驳回\n原因：基线错版判断误报",
             at="2026-12-11T02:00:00Z"),
        task(4, "done", "worker-01", "评审：驳回\n原因：未写回写文件",
             at="2026-12-11T03:00:00Z"),
        task(5, "cancelled", "worker-02", "改派：安全拦截后成员没动静",
             history_action="cancelled", history_at="2026-12-10T02:00:00Z"),
        task(6, "cancelled", "worker-01", "取消原因：用量停派，暂停派发",
             history_action="cancelled", history_at="2026-12-10T03:00:00Z"),
        task(7, "done", "worker-01", "评审：过审"),
        task(8, "queued", "worker-02"),
    ]


class ClassifyTest(unittest.TestCase):
    def run_script(self, payload, *extra):
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False, encoding="utf-8") as fh:
            if isinstance(payload, str):
                fh.write(payload)
            else:
                json.dump(payload, fh, ensure_ascii=False)
            path = fh.name
        try:
            return subprocess.run(
                [sys.executable, SCRIPT, "--from-json", path, *extra],
                capture_output=True, text=True)
        finally:
            os.unlink(path)

    def run_json(self, payload, *extra):
        r = self.run_script(payload, "--json", *extra)
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)

    def test_three_categories_counts(self):
        s = self.run_json({"tasks": sample_tasks()})
        self.assertEqual(s["total_tasks"], 8)
        self.assertEqual(s["total_failures"], 6)
        self.assertEqual(s["by_category"]["cancelled"]["count"], 2)
        self.assertEqual(s["by_category"]["rejected"]["count"], 2)
        self.assertEqual(s["by_category"]["silent_reassignment"]["count"], 2)

    def test_reason_counts_and_priority(self):
        s = self.run_json({"tasks": sample_tasks()})
        for reason in ("静默", "其他", "基线问题", "产出缺失",
                       "安全拦截", "用量停派"):
            self.assertEqual(s["by_reason"][reason]["count"], 1, reason)
        by_id = {f["id"]: f for f in s["failures"]}
        # #5 同时含安全拦截与没动静，优先级取安全拦截
        self.assertEqual(by_id[5]["reason"], "安全拦截")
        self.assertEqual(by_id[5]["category"], "silent_reassignment")

    def test_percentages(self):
        s = self.run_json({"tasks": sample_tasks()})
        for c in ("cancelled", "rejected", "silent_reassignment"):
            self.assertEqual(s["by_category"][c]["pct"], 33.3)
        self.assertEqual(s["by_reason"]["静默"]["pct"], 16.7)

    def test_per_member_distribution(self):
        s = self.run_json({"tasks": sample_tasks()})
        self.assertEqual(s["by_member"]["worker-01"]["total"], 3)
        self.assertEqual(s["by_member"]["worker-02"]["total"], 3)
        self.assertEqual(
            s["by_member"]["worker-01"]["by_category"]["silent_reassignment"], 1)
        self.assertEqual(
            s["by_member"]["worker-02"]["by_category"]["rejected"], 1)

    def test_trend_7d_jst_dates_and_zero_fill(self):
        s = self.run_json({"tasks": sample_tasks()}, "--as-of", "2026-12-13")
        trend = s["trend_7d"]
        self.assertEqual(len(trend), 7)
        self.assertEqual(trend[0]["date"], "2026-12-07")
        self.assertEqual(trend[-1]["date"], "2026-12-13")
        by_date = {d["date"]: d["total"] for d in trend}
        # #1 结局 UTC 12-12 15:30 -> JST 12-13；#2 JST 12-12；#3/#4 JST 12-11
        self.assertEqual(by_date["2026-12-13"], 1)
        self.assertEqual(by_date["2026-12-12"], 1)
        self.assertEqual(by_date["2026-12-11"], 2)
        self.assertEqual(by_date["2026-12-10"], 2)
        self.assertEqual(by_date["2026-12-07"], 0)

    def test_trend_default_end_is_latest_failure(self):
        s = self.run_json({"tasks": sample_tasks()})
        self.assertEqual(s["trend_7d"][-1]["date"], "2026-12-13")

    def test_status_rejected_direct_and_top_level_list(self):
        s = self.run_json([task(1, "rejected", "worker-01", "评审：驳回")])
        self.assertEqual(s["by_category"]["rejected"]["count"], 1)

    def test_no_failures(self):
        s = self.run_json({"tasks": [task(1, "done", "worker-01", "评审：过审")]})
        self.assertEqual(s["total_failures"], 0)
        self.assertEqual(s["trend_7d"], [])

    def test_text_output(self):
        r = self.run_script({"tasks": sample_tasks()})
        self.assertEqual(r.returncode, 0, r.stderr)
        for needle in ("失败总数 6", "静默改派", "评审驳回", "worker-01",
                       "近 7 日趋势"):
            self.assertIn(needle, r.stdout)

    def test_bad_input_missing_file(self):
        r = subprocess.run([sys.executable, SCRIPT, "--from-json",
                            "/nonexistent/tasks.json"],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 2)

    def test_bad_input_invalid_json(self):
        r = self.run_script("{not json", "--json")
        self.assertEqual(r.returncode, 2)

    def test_bad_input_structure(self):
        for payload in ({"nope": []}, {"tasks": "x"},
                        {"tasks": [{"id": 1}]}, {"tasks": [42]}):
            r = self.run_script(payload, "--json")
            self.assertEqual(r.returncode, 2, payload)

    def test_bad_as_of(self):
        r = self.run_script({"tasks": []}, "--json", "--as-of", "2026-13-99")
        self.assertEqual(r.returncode, 2)


if __name__ == "__main__":
    unittest.main()
