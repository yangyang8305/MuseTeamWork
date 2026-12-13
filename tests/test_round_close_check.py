#!/usr/bin/env python3
"""round_close_check.py 测试（任务 #1109）。构造样本，不碰真实仓库。

运行：python3 -m unittest discover -s tests -v
基线对照：ROUND_CLOSE_CHECK=/nonexistent/round_close_check.py 同套应失败。
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

_HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get(
    "ROUND_CLOSE_CHECK",
    os.path.join(os.path.dirname(_HERE), "round_close_check.py"))

STATUS_OK = """# STATUS

## 2026-12-13 18:49 轮
- 派 #1101、#1104，验收 #1101。
- 类别计数：UI 18 / 功能 7 / 性能 5 / 可靠性 6 / 安全 5 / 文档 5 / 其他 2

## 2026-12-13 19:49 轮
- 派 #1108、#1109、#1110、#1111；验收 #1104。
- 类别计数：UI 19 / 功能 8 / 性能 5 / 可靠性 7 / 安全 6 / 文档 6 / 其他 3
"""

DELIVERIES_OK = """# v167 交付清单
- [x] #1104 凭证权限巡检 过审
- [x] #1108 控制台 v167 候选
- [ ] #1109 轮次收尾核对 交下一轮验收
- [ ] #1110 基线重试 遗留待评审
- [ ] #1111 冒烟核对 仍未回报
"""


class RoundCloseCheckTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = self.tmp.name
        self.status = os.path.join(self.root, "STATUS.md")
        self.deliveries = os.path.join(self.root, "deliveries")
        os.makedirs(self.deliveries)

    def write(self, status=STATUS_OK, deliveries=DELIVERIES_OK,
              version=167):
        with open(self.status, "w", encoding="utf-8") as f:
            f.write(status)
        if deliveries is not None:
            with open(os.path.join(self.deliveries,
                                   "v%d.md" % version),
                      "w", encoding="utf-8") as f:
                f.write(deliveries)

    def run_cli(self, *extra):
        return subprocess.run(
            [sys.executable, SCRIPT, "--status", self.status,
             "--deliveries-dir", self.deliveries, *extra],
            capture_output=True, text=True)

    def run_json(self, *extra):
        r = self.run_cli("--json", *extra)
        return r, json.loads(r.stdout)

    def test_aligned_round_exits_0(self):
        self.write()
        r, out = self.run_json()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertTrue(out["ok"])
        self.assertEqual(out["round_time"], "2026-12-13 19:49")
        self.assertEqual(out["status_tasks"],
                         [1104, 1108, 1109, 1110, 1111])
        self.assertEqual(out["delivery_tasks"],
                         [1104, 1108, 1109, 1110, 1111])
        self.assertEqual(out["only_in_status"], [])
        self.assertEqual(out["only_in_deliveries"], [])

    def test_category_counts_seven(self):
        self.write()
        _r, out = self.run_json()
        self.assertEqual(out["category_counts"], {
            "UI": 19, "功能": 8, "性能": 5, "可靠性": 7,
            "安全": 6, "文档": 6, "其他": 3})
        self.assertEqual(out["category_count_total"], 54)

    def test_unchecked_items_listed_with_handover_ok(self):
        self.write()
        _r, out = self.run_json()
        self.assertEqual(out["unchecked_count"], 3)
        self.assertEqual(len(out["unchecked_items"]), 3)
        self.assertIn("#1109", out["unchecked_items"][0])
        self.assertEqual(out["unchecked_without_handover"], [])

    def test_diff_both_ways_exits_1(self):
        self.write(deliveries=DELIVERIES_OK.replace("#1111", "#1112"))
        r, out = self.run_json()
        self.assertEqual(r.returncode, 1)
        self.assertEqual(out["only_in_status"], [1111])
        self.assertEqual(out["only_in_deliveries"], [1112])
        self.assertFalse(out["ok"])

    def test_unchecked_without_handover_exits_1(self):
        self.write(deliveries=DELIVERIES_OK.replace(
            "#1109 轮次收尾核对 交下一轮验收", "#1109 轮次收尾核对"))
        r, out = self.run_json()
        self.assertEqual(r.returncode, 1)
        self.assertEqual(len(out["unchecked_without_handover"]), 1)
        self.assertIn("#1109", out["unchecked_without_handover"][0])

    def test_latest_version_wins(self):
        self.write(version=166, deliveries="- [x] #9999 旧清单\n")
        with open(os.path.join(self.deliveries, "v167.md"),
                  "w", encoding="utf-8") as f:
            f.write(DELIVERIES_OK)
        r, out = self.run_json()
        self.assertEqual(r.returncode, 0, out)
        self.assertEqual(out["deliveries_version"], 167)

    def test_round_selector_picks_earlier_round(self):
        self.write(deliveries=(
            "- [x] #1101 a\n- [x] #1104 b\n"))
        r, out = self.run_json("--round", "18:49")
        self.assertEqual(r.returncode, 0, out)
        self.assertEqual(out["round_time"], "2026-12-13 18:49")
        self.assertEqual(out["category_counts"]["UI"], 18)

    def test_missing_status_exits_2(self):
        self.write()
        os.unlink(self.status)
        r = self.run_cli()
        self.assertEqual(r.returncode, 2)

    def test_missing_deliveries_exits_2(self):
        self.write(deliveries=None)
        r, out = self.run_json()
        self.assertEqual(r.returncode, 2)
        self.assertIn("error", out)

    def test_no_round_entry_exits_2(self):
        self.write(status="# STATUS\n\n没有轮次条目。\n")
        r = self.run_cli()
        self.assertEqual(r.returncode, 2)

    def test_round_selector_not_found_exits_2(self):
        self.write()
        r = self.run_cli("--round", "23:59")
        self.assertEqual(r.returncode, 2)

    def test_human_output(self):
        self.write()
        r = self.run_cli()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("RESULT: OK", r.stdout)
        self.assertIn("unchecked_count: 3", r.stdout)
        self.assertIn("UI=19", r.stdout)


if __name__ == "__main__":
    unittest.main()
