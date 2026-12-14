#!/usr/bin/env python3
"""核对 docs/round-check-ops.md 五节、退出码/字段名与 ops-index 互链。

文档路径默认取本文件上级目录的 docs/round-check-ops.md，
可用环境变量 ROUND_CHECK_OPS_DOC_PATH 覆盖（基线核对用）。
文档缺失时读作空文本，各项断言应失败（基线至少 6 项失败）。
"""
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
DOC_PATH = os.environ.get(
    "ROUND_CHECK_OPS_DOC_PATH",
    os.path.join(HERE, "..", "docs", "round-check-ops.md"))
OPS_INDEX_PATH = os.environ.get(
    "OPS_INDEX_PATH",
    os.path.join(HERE, "..", "docs", "ops-index.md"))


def read_text(path):
    try:
        with open(path, encoding="utf-8") as f:
            return f.read()
    except OSError:
        return ""


class RoundCheckOpsDocTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = read_text(DOC_PATH)
        cls.ops_index = read_text(OPS_INDEX_PATH)

    def test_five_sections_present(self):
        for heading in ("## 1. timing 行读法",
                        "## 2. 哪项慢的常见成因与处置",
                        "## 3. smoke freshness 判定与退出码 0/2/3",
                        "## 4. stale / unknown 处置",
                        "## 5. 与 ops-index 互链"):
            self.assertIn(heading, self.doc)

    def test_timing_line_format(self):
        self.assertIn("round_check2 timing: total=", self.doc)
        self.assertIn("slowest=", self.doc)
        self.assertIn("最慢三项", self.doc)
        self.assertIn("降序", self.doc)

    def test_timing_json_fields(self):
        for field in ("total_seconds", "per_check", "slowest",
                      "seconds", "num", "name"):
            self.assertIn(field, self.doc)

    def test_total_is_sum_of_per_check(self):
        self.assertIn("十项耗时之和", self.doc)
        self.assertIn("可复算", self.doc)

    def test_slow_check_causes_cover_check_names(self):
        for name in ("中转 headSeq 与事件", "A7A 三服务与监听",
                     "用量新鲜度", "待审与告警条数",
                     "本地隧道文件在位"):
            self.assertIn(name, self.doc)

    def test_smoke_exit_codes(self):
        for token in ("退出码", "`ok`", "`stale`", "`fail`",
                      "`error`", "| 0 |", "| 3 |", "| 2 |"):
            self.assertIn(token, self.doc)

    def test_smoke_json_fields(self):
        for field in ("name", "at", "age_hours", "verdict",
                      "status", "error", "smoke-latest.json"):
            self.assertIn(field, self.doc)

    def test_smoke_params_and_threshold(self):
        for token in ("--max-age-hours", "默认 3", "--now",
                      "--json", "严格大于"):
            self.assertIn(token, self.doc)

    def test_stale_and_unknown_disposition(self):
        self.assertIn("stale", self.doc)
        self.assertIn("unknown", self.doc)
        self.assertIn("不要靠", self.doc)
        self.assertIn("冒烟状态未知", self.doc)

    def test_mutual_link_with_ops_index(self):
        # 文档回指索引，索引候选指向本文档。
        self.assertIn("docs/ops-index.md", self.doc)
        self.assertIn("docs/round-check-ops.md", self.ops_index)
        self.assertIn("互链", self.ops_index)


if __name__ == "__main__":
    unittest.main()
