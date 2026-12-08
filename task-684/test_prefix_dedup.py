#!/usr/bin/env python3
"""tests/test_mirror_sync_readme_prefix_dedup.py - 任务 #684：
merge_append_log 同轮次前缀改写去重（只用标准库 unittest）。

修法（方案 a）：行首为“YYYY-MM-DD HH:MM 轮：”的日志行按轮次前缀判重——
共享区已有同前缀行时用新行原地替换旧行而不是追加；不同轮次仍各保留
一条；空行分隔符行为（#668）不变；无轮次前缀的行仍按精确比对判重。

运行：python3 -m unittest discover -s tests -v
（mirror_sync.py 须在同一目录或 PYTHONPATH 里。）
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from mirror_sync import merge_append_log

# 06:49 复现场景的行：先同步短行，本地原地改长后再同步。
SHORT_0649 = "2026-12-09 06:49 轮：PRODUCT.md 缺陷清单 mirror_sync 行"
LONG_0649 = ("2026-12-09 06:49 轮：PRODUCT.md 缺陷清单 mirror_sync 行——"
             "同轮次前缀改写去重修（#684）")


class TestReadmePrefixDedup684(unittest.TestCase):
    """任务 #684：merge_append_log 同轮次前缀改写去重（方案 a）。"""

    def test_short_then_edited_long_keeps_single_long_line(self):
        # 复现 06:49 场景：短行先同步，本地原地改长后再同步，合并后只有一条
        # 06:49 行且内容为长版（旧版会在末尾又追加一条长行，造成两条）。
        base = "# tests 说明\n"
        step1 = merge_append_log(base, base + SHORT_0649 + "\n")
        self.assertEqual(step1.count("2026-12-09 06:49 轮："), 1)
        self.assertIn(SHORT_0649, step1)
        step2 = merge_append_log(step1, base + LONG_0649 + "\n")
        self.assertEqual(step2.count("2026-12-09 06:49 轮："), 1)
        # 按行断言（长版行首与短版相同，子串断言会误判）：只剩长版一行。
        self.assertEqual([l for l in step2.splitlines()
                          if "2026-12-09 06:49 轮：" in l], [LONG_0649])

    def test_replacement_keeps_original_position(self):
        # 原地替换：改长后的行留在旧行原来的位置，不被挪到末尾。
        mirror = "# tests 说明\n" + SHORT_0649 + "\n- 2026-12-08 14:49 第 1 轮\n"
        repo = "# tests 说明\n" + LONG_0649 + "\n- 2026-12-08 14:49 第 1 轮\n"
        merged = merge_append_log(mirror, repo)
        self.assertEqual(merged, "# tests 说明\n" + LONG_0649 +
                         "\n- 2026-12-08 14:49 第 1 轮\n")

    def test_different_rounds_both_kept(self):
        # 不同轮次的两行各保留一条，互不影响。
        mirror = "# tests 说明\n2026-12-09 06:49 轮：甲\n"
        repo = ("# tests 说明\n2026-12-09 06:49 轮：甲\n"
                "2026-12-09 07:09 轮：乙\n")
        merged = merge_append_log(mirror, repo)
        self.assertEqual(merged.count("2026-12-09 06:49 轮："), 1)
        self.assertEqual(merged.count("2026-12-09 07:09 轮："), 1)
        self.assertIn("2026-12-09 06:49 轮：甲\n", merged)
        self.assertIn("2026-12-09 07:09 轮：乙\n", merged)

    def test_blank_separator_preserved_on_replace_and_append(self):
        # 空行分隔符（#668）仍保留：改长替换时行前的空行不动；新增轮次行
        # 仍连同其前的空行分隔符一起追加。
        mirror = "# tests 说明\n\n" + SHORT_0649 + "\n"
        repo = ("# tests 说明\n\n" + LONG_0649 + "\n"
                "\n2026-12-09 07:09 轮：乙\n")
        merged = merge_append_log(mirror, repo)
        self.assertEqual(merged, "# tests 说明\n\n" + LONG_0649 +
                         "\n\n2026-12-09 07:09 轮：乙\n")

    def test_existing_duplicate_prefix_lines_collapsed(self):
        # 共享区已并存短版与长版（06:49 短行在 246 行、长版在 248 行）时
        # 再同步：仓库只有长版，合并后只剩一条长版 06:49 行。
        mirror = ("# tests 说明\n" + SHORT_0649 + "\n其他行\n" +
                  LONG_0649 + "\n")
        repo = "# tests 说明\n" + LONG_0649 + "\n"
        merged = merge_append_log(mirror, repo)
        self.assertEqual(merged.count("2026-12-09 06:49 轮："), 1)
        # 按行断言（长版行首与短版相同，子串断言会误判）：只剩长版一行。
        self.assertEqual([l for l in merged.splitlines()
                          if "2026-12-09 06:49 轮：" in l], [LONG_0649])
        self.assertIn("其他行\n", merged)

    def test_old_exact_dedup_still_applies(self):
        # 旧合并口径（#653）仍过：精确相同的行不重复追加；仓库是共享区
        # 的严格子集时合并结果即共享区内容；共享区独有行保留在原位。
        self.assertEqual(merge_append_log("a\nb\n", "a\nb\nc\nc\n"),
                         "a\nb\nc\n")
        self.assertEqual(merge_append_log("a\nb\nc\n", "a\nb\n"),
                         "a\nb\nc\n")
        merged = merge_append_log("base\n- mirror-only\n",
                                  "base\n- repo-new\n")
        self.assertIn("- mirror-only\n", merged)
        self.assertTrue(merged.index("- mirror-only") <
                        merged.index("- repo-new"))

    def test_lines_without_round_prefix_use_exact_match(self):
        # 无“轮：”前缀的行仍按精确比对：同一时间戳、不同后缀的两行是两条
        # 不同的行，不触发前缀替换。
        mirror = "2026-12-09 06:49 记甲\n"
        repo = "2026-12-09 06:49 记甲\n2026-12-09 06:49 记乙\n"
        merged = merge_append_log(mirror, repo)
        self.assertIn("2026-12-09 06:49 记甲\n", merged)
        self.assertIn("2026-12-09 06:49 记乙\n", merged)

    def test_repeated_sync_is_idempotent(self):
        # 反复同步幂等：改长后多次同步，06:49 行始终只有一条长版。
        base = "# tests 说明\n"
        merged = merge_append_log(base, base + SHORT_0649 + "\n")
        repo_long = base + LONG_0649 + "\n"
        for _ in range(3):
            merged = merge_append_log(merged, repo_long)
        self.assertEqual(merged.count("2026-12-09 06:49 轮："), 1)
        self.assertEqual(merged, repo_long)


if __name__ == "__main__":
    unittest.main()
