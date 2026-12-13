#!/usr/bin/env python3
"""round_close_check.py 测试（任务 #1109，#1113 增误报样本）。构造样本，不碰真实仓库。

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


STATUS_MESSY = """# STATUS

## 2026-12-13 19:49 轮
- 派 #1108；验收 #1104。
- 当日类别计数：UI=19、功能=8、可靠性与缺陷=7、测试=3、性能=5、安全与权限=6、文档与接入=5

## 2026-12-13 20:49 轮
- 02:80 这一轮的说明 bullet，不是轮次标题。
- 验收 #1110、#1109 过审（对照任务#700）；新派 #1112、#1113。
- 测试说明：历史任务#700 与纯提及 #701 都不算本轮任务；派生样本 #702 也不算。
- 控制台自动派用量自报 #1106、#1107。
- 当日类别计数：UI=20、功能=8、可靠性与缺陷=7、测试=4、性能=5、安全与权限=6、文档与接入=6（v21=5、（=6、安全=99、其他=3）
"""

DELIVERIES_MESSY = """# v168 交付清单
- [x] #1109 轮次收尾核对 过审
- [x] #1110 基线重试 过审
- [ ] #1112 窄屏导航 交下一轮验收
- [ ] #1113 解析口径修正 仍未回报
"""


class RoundCloseCheck1113Test(unittest.TestCase):
    """#1113 四类误报样本：标题行/垃圾计数键/纯提及/--ignore。"""

    def setUp(self):
        RoundCloseCheckTest.setUp(self)

    def write(self, **kw):
        RoundCloseCheckTest.write(self, **kw)

    def run_cli(self, *extra):
        return RoundCloseCheckTest.run_cli(self, *extra)

    def run_json(self, *extra):
        return RoundCloseCheckTest.run_json(self, *extra)

    def test_round_title_and_time_from_heading_not_bullet(self):
        self.write(status=STATUS_MESSY, deliveries=DELIVERIES_MESSY)
        _r, out = self.run_json("--ignore", "1106,1107")
        self.assertEqual(out["round_title"], "## 2026-12-13 20:49 轮")
        self.assertEqual(out["round_time"], "2026-12-13 20:49")

    def test_daily_counts_fixed_seven_garbage_ignored(self):
        self.write(status=STATUS_MESSY, deliveries=DELIVERIES_MESSY)
        _r, out = self.run_json("--ignore", "1106,1107")
        self.assertEqual(out["category_counts"], {
            "UI": 20, "功能": 8, "可靠性与缺陷": 7, "测试": 4,
            "性能": 5, "安全与权限": 6, "文档与接入": 6})
        self.assertEqual(out["category_count_total"], 56)

    def test_pure_mentions_not_in_status_tasks(self):
        self.write(status=STATUS_MESSY, deliveries=DELIVERIES_MESSY)
        r, out = self.run_json("--ignore", "1106,1107")
        self.assertEqual(r.returncode, 0, out)
        self.assertEqual(out["status_tasks"],
                         [1109, 1110, 1112, 1113])
        for mention in (700, 701, 702):
            self.assertNotIn(mention, out["only_in_status"])

    def test_without_ignore_usage_tasks_are_the_only_diff(self):
        self.write(status=STATUS_MESSY, deliveries=DELIVERIES_MESSY)
        r, out = self.run_json()
        self.assertEqual(r.returncode, 1)
        self.assertEqual(out["only_in_status"], [1106, 1107])
        self.assertEqual(out["only_in_deliveries"], [])

    def test_ignore_excludes_both_sides_and_unchecked(self):
        deliveries = DELIVERIES_MESSY + "- [ ] #1106 用量自报\n"
        self.write(status=STATUS_MESSY, deliveries=deliveries)
        r, out = self.run_json("--ignore", "#1106", "--ignore", "1107")
        self.assertEqual(r.returncode, 0, out)
        self.assertEqual(out["ignored_tasks"], [1106, 1107])
        self.assertNotIn(1106, out["delivery_tasks"])
        self.assertEqual(out["unchecked_without_handover"], [])

    def test_leading_subitem_tasks_collected(self):
        status = ("# STATUS\n\n## 2026-12-13 20:49 轮\n"
                  "- 新派：\n  - #1112 窄屏导航\n  - #1113 解析修正\n"
                  "- 验收 #1110 过审。\n"
                  "- 说明里提及任务#700 不算。\n")
        deliveries = "- [x] #1110 a\n- [x] #1112 b\n- [x] #1113 c\n"
        self.write(status=status, deliveries=deliveries)
        r, out = self.run_json()
        self.assertEqual(r.returncode, 0, out)
        self.assertEqual(out["status_tasks"], [1110, 1112, 1113])

    def test_invalid_time_not_reported_as_round_time(self):
        status = ("# STATUS\n\n## 某轮\n"
                  "- 02:80 说明 bullet 含轮字。\n"
                  "- 派 #1112。\n")
        self.write(status=status, deliveries="- [x] #1112 a\n")
        _r, out = self.run_json()
        self.assertNotEqual(out["round_time"], "02:80")
        self.assertEqual(out["status_tasks"], [1112])

    def test_ignore_invalid_value_exits_2(self):
        self.write()
        r = self.run_cli("--ignore", "abc")
        self.assertEqual(r.returncode, 2)


if __name__ == "__main__":
    unittest.main()
