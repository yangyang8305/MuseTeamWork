#!/usr/bin/env python3
"""daily_category_count.py 测试（#1032）。

单跑：python3 tests/test_daily_category_count_2349.py
脚本路径缺省取本文件上级目录的 daily_category_count.py，可用
DAILY_CATEGORY_COUNT 环境变量覆盖（基线对照时指向缺失路径应失败）。
"""
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get(
    "DAILY_CATEGORY_COUNT",
    os.path.join(os.path.dirname(HERE), "daily_category_count.py"),
)

GOOD = """# STATUS

## 2026-12-11 23:49 轮
- 当日类别计数：UI 5、功能 6、可靠性与缺陷 9、测试 20、性能 4、安全与权限 4、文档与接入 4

## 2026-12-12 09:49 轮
- 当日类别计数：UI 6（+1）、功能 7（+1）、可靠性与缺陷 10（+1）、测试 24（+4）、性能 5（+1）、安全与权限 5（+1）、文档与接入 5（+1）

## 2026-12-12 22:49 轮
- 当日类别计数：UI 7（+1）、功能 8（+1）、可靠性与缺陷 12（+2）、测试 30（+6）、性能 5、安全与权限 5、文档与接入 5
"""

BAD = GOOD.replace("测试 30（+6）", "测试 30（+5）")


def run(status_text, *extra):
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "STATUS.md")
        if status_text is not None:
            with open(path, "w", encoding="utf-8") as f:
                f.write(status_text)
        return subprocess.run(
            [sys.executable, SCRIPT, "--status", path, *extra],
            capture_output=True, text=True, timeout=30,
        )


class DailyCategoryCountTest(unittest.TestCase):
    def test_latest_counts_match_2249_round(self):
        r = run(GOOD, "--date", "2026-12-12")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("UI 7、功能 8、可靠性与缺陷 12、测试 30、性能 5、"
                      "安全与权限 5、文档与接入 5", r.stdout)

    def test_only_target_date_rounds_counted(self):
        r = run(GOOD, "--date", "2026-12-12")
        self.assertIn("共 2 轮", r.stdout)
        self.assertNotIn("2026-12-11", r.stdout)

    def test_increment_table_shown(self):
        r = run(GOOD, "--date", "2026-12-12")
        self.assertIn("22:49", r.stdout)
        self.assertIn("测试 30（+6）", r.stdout)

    def test_mismatch_reports_round_category_and_diff(self):
        r = run(BAD, "--date", "2026-12-12")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("不一致：22:49 轮 测试", r.stdout)
        self.assertIn("差 +1", r.stdout)

    def test_no_data_for_date_exits_nonzero(self):
        r = run(GOOD, "--date", "2026-12-13")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("无数据", r.stderr)
        self.assertNotIn("UI 0", r.stdout)

    def test_missing_status_file_exits_nonzero(self):
        r = run(None, "--date", "2026-12-12")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("读不到", r.stderr)

    def test_unannotated_change_is_unknown_not_mismatch(self):
        # 真 STATUS 多数轮无增量标注（2026-12-12 实测）：无标注=未知跳过，
        # 不冒充增量 0 报假不一致。
        text = GOOD.replace("UI 7（+1）", "UI 7")
        r = run(text, "--date", "2026-12-12")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_real_status_annotation_formats(self):
        # 真 STATUS 写法：（6/6 达标）非增量；（＋#953 冒烟，#952 完成后再计）
        # 只计逗号前；（＋#1026、#1028；冒烟另计）计两个。
        text = (
            "## 2026-12-12 21:49 轮\n"
            "- 当日类别计数（2026-12-12，轮末）：UI 7（6/6 达标）、功能 8、"
            "可靠性与缺陷 12、测试 28、性能 4、安全与权限 5、文档与接入 5。\n"
            "## 2026-12-12 22:49 轮\n"
            "- 当日类别计数（2026-12-12，轮末）：UI 7（6/6 达标）、功能 8、"
            "可靠性与缺陷 12、测试 30（＋#1026、#1028；冒烟 #1027 另计）、"
            "性能 5（＋#1025）、安全与权限 5、文档与接入 5。\n"
        )
        r = run(text, "--date", "2026-12-12")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("测试 30", r.stdout)

    def test_json_output(self):
        import json
        r = run(GOOD, "--date", "2026-12-12", "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        d = json.loads(r.stdout)
        self.assertEqual(d["latest"]["测试"], 30)
        self.assertEqual(d["mismatches"], [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
