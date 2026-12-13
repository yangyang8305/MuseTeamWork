#!/usr/bin/env python3
"""member-weekly-report 用法文档测试（任务 #1071，>=6 项）。

运行: python3 -m unittest discover -s tests -v  或直接 python3 本文件。
布局按仓库相对路径: docs/member-weekly-report.md、docs/ops-index.md、
根目录 member_weekly_report.py。文档缺失（基线）时应有失败。
"""
import json
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOC = ROOT / "docs" / "member-weekly-report.md"
OPS_INDEX = ROOT / "docs" / "ops-index.md"
SCRIPT = ROOT / "member_weekly_report.py"
NOW = "2026-12-13T00:00:00Z"


def sample_tasks():
    # 与文档构造样本同源：两成员完成、一件取消、一件窗口外完成。
    return [
        {"id": 1, "title": "a", "status": "done", "assignee": "worker-02",
         "history": [{"type": "created", "at": "2026-12-10T00:00:00Z", "by": "chovy"},
                     {"type": "claimed", "at": "2026-12-10T00:01:00Z", "by": "worker-02"},
                     {"type": "completed", "at": "2026-12-10T01:01:00Z", "by": "worker-02"}]},
        {"id": 2, "title": "b", "status": "done", "assignee": "worker-02",
         "history": [{"action": "created", "at": "2026-12-11T00:00:00Z", "by": "chovy"},
                     {"action": "claimed", "at": "2026-12-11T00:03:00Z", "by": "worker-02"},
                     {"action": "completed", "at": "2026-12-11T02:03:00Z", "by": "worker-02"}]},
        {"id": 3, "title": "c", "status": "cancelled", "assignee": "worker-02",
         "history": [{"type": "created", "at": "2026-12-11T05:00:00Z", "by": "chovy"},
                     {"type": "cancelled", "at": "2026-12-11T06:00:00Z", "by": "chovy"}]},
        {"id": 4, "title": "d", "status": "done", "assignee": "worker-01",
         "history": [{"type": "created", "at": "2026-12-12T00:00:00Z", "by": "chovy"},
                     {"type": "claimed", "at": "2026-12-12T00:00:30Z", "by": "worker-01"},
                     {"type": "completed", "at": "2026-12-12T00:30:30Z", "by": "worker-01"}]},
        {"id": 5, "title": "old", "status": "done", "assignee": "worker-02",
         "history": [{"type": "created", "at": "2026-11-20T00:00:00Z", "by": "chovy"},
                     {"type": "claimed", "at": "2026-11-20T00:10:00Z", "by": "worker-02"},
                     {"type": "completed", "at": "2026-11-20T03:10:00Z", "by": "worker-02"}]},
    ]


def sample_usage():
    return {"members": {
        "worker-02": {"week_pct": 42, "asof": "2026-12-12T23:00:00Z"},
        "worker-01": {"week_pct": 17.5, "asof": "2026-12-12T22:00:00Z"},
        "worker-03": {"week_pct": 0, "asof": "2026-12-12T21:00:00Z"},
    }}


class DocsTest(unittest.TestCase):
    def doc_text(self):
        self.assertTrue(DOC.is_file(), f"文档缺失: {DOC}")
        return DOC.read_text(encoding="utf-8")

    def run_sample(self, extra=()):
        self.assertTrue(SCRIPT.is_file(), f"脚本缺失: {SCRIPT}")
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            (d / "tasks.json").write_text(json.dumps(sample_tasks()), encoding="utf-8")
            (d / "usage.json").write_text(json.dumps(sample_usage()), encoding="utf-8")
            r = subprocess.run(
                [sys.executable, str(SCRIPT), "--tasks", str(d / "tasks.json"),
                 "--usage", str(d / "usage.json"), "--days", "7",
                 "--now", NOW, *extra],
                capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout

    def test_doc_exists_and_purpose(self):
        text = self.doc_text()
        self.assertIn("member_weekly_report.py", text)
        self.assertIn("用途", text)

    def test_doc_lists_all_params(self):
        text = self.doc_text()
        for param in ("--tasks", "--usage", "--days", "--json", "--now"):
            self.assertIn(param, text, f"文档缺参数 {param}")

    def test_doc_input_shapes_and_median_rules(self):
        text = self.doc_text()
        for needle in ('{"tasks": [...]}', "type", "action", "members",
                       "week_pct", "[now-days, now]", "claimed - created",
                       "其前最近 claimed", "无数据"):
            self.assertIn(needle, text, f"文档缺口径 {needle}")

    def test_doc_exit_code_2_rules(self):
        text = self.doc_text()
        self.assertIn("退出码 2", text)
        for needle in ("不存在", "不是合法 JSON", "形状不对",
                       "--days", "不是正整数", "--now"):
            self.assertIn(needle, text, f"退出码清单缺 {needle}")

    def test_sample_text_output_matches_script(self):
        text = self.doc_text()
        for line in self.run_sample().strip().splitlines():
            self.assertIn(line, text, f"文档样本输出与实跑不一致: {line}")

    def test_sample_json_numbers_match_script(self):
        text = self.doc_text()
        report = json.loads(self.run_sample(("--json",)))
        self.assertEqual(report["window_start"], "2026-12-06T00:00:00Z")
        self.assertEqual(report["window_end"], NOW)
        by_name = {m["member"]: m for m in report["members"]}
        self.assertEqual(by_name["worker-02"]["completed"], 2)
        self.assertEqual(by_name["worker-02"]["cancelled"], 1)
        self.assertEqual(by_name["worker-02"]["claim_median_seconds"], 120)
        self.assertEqual(by_name["worker-02"]["exec_median_seconds"], 5400)
        self.assertEqual(by_name["worker-01"]["claim_median_seconds"], 30)
        self.assertFalse(by_name["worker-03"]["has_data"])
        for needle in ('"claim_median_seconds": 120',
                       '"exec_median_seconds": 5400',
                       '"window_start": "2026-12-06T00:00:00Z"',
                       '"has_data": false'):
            self.assertIn(needle, text, f"文档 JSON 样本缺 {needle}")

    def test_ops_index_references_doc(self):
        self.assertTrue(OPS_INDEX.is_file(), f"ops-index 缺失: {OPS_INDEX}")
        self.assertIn("docs/member-weekly-report.md",
                      OPS_INDEX.read_text(encoding="utf-8"))

    def test_no_credential_words_and_links_exist(self):
        text = self.doc_text()
        forbidden = ["tok" + "en", "sec" + "ret", "pass" + "word",
                     "令" + "牌", "密" + "钥", "凭" + "证"]
        lowered = text.lower()
        for word in forbidden:
            self.assertNotIn(word, lowered, f"文档含不应出现的字样: {word}")
        links = re.findall(r"\]\(([^)]+)\)", text)
        self.assertTrue(links, "文档应含相对链接")
        for link in links:
            if "://" in link or link.startswith("#"):
                continue
            target = (DOC.parent / link.split("#")[0]).resolve()
            self.assertTrue(target.exists(), f"相对链接目标不存在: {link}")

    def test_console_page_status_honest(self):
        text = self.doc_text()
        self.assertIn("第一步", text)
        self.assertIn("尚未做", text)


if __name__ == "__main__":
    unittest.main()
