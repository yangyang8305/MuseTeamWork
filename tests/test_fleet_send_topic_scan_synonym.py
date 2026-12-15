#!/usr/bin/env python3
"""任务 #1586 规格测试：中文「扫描」须有英文同义词 scan。

规格来源：fleet_send.py #724 注释明列「核心词（如扫描、心跳、
周报/report）仍可定位主题、真重复照样拦」——扫描是非通用核心
词；同义词表注释明说没有映射中文标题撞不上英文文件名。期望值
由此手算，不照实现输出出题。负面：纯通用词（控制台/console）
仍只记 generic 放行；无关标题不命中。只用标准库、不联网。
运行：python3 test_fleet_send_topic_scan_synonym.py（fleet_send.py
在本文件同目录或上一级）。
"""
import importlib.util
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
_CANDIDATES = [HERE / "fleet_send.py", HERE.parent / "fleet_send.py"]
_SRC = next(p for p in _CANDIDATES if p.exists())
_spec = importlib.util.spec_from_file_location("fleet_send_1586", _SRC)
fs = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(fs)


class TestScanSynonym(unittest.TestCase):
    def setUp(self):
        self.empty = tempfile.mkdtemp(prefix="scan1586-")

    def check(self, title, shared=(), recent=()):
        return fs.run_topic_check(title, self.empty,
                                  shared_names=set(shared),
                                  recent=list(recent))

    def test_extract_scan_synonym(self):
        terms = fs.extract_topic_words("控制台扫描")
        self.assertIn("扫描", terms)
        self.assertIn("scan", terms)
        self.assertIn("console", terms)

    def test_scan_is_core_not_generic(self):
        self.assertNotIn("scan", fs.TOPIC_GENERIC_TERMS)
        self.assertNotIn("扫描", fs.TOPIC_GENERIC_TERMS)

    def test_chinese_title_hits_english_scan_file(self):
        r = self.check("控制台扫描", shared={"console-scan.html"})
        self.assertEqual(len(r["repo_hits"]), 1)
        self.assertIn("scan", r["repo_hits"][0][2])

    def test_english_title_hits_chinese_scan_task(self):
        r = self.check("console scan 告警",
                       recent=[(714, "共享区写入内容密钥扫描告警", "")])
        self.assertEqual([h[0] for h in r["task_hits"]], [714])

    def test_pure_generic_still_allowed(self):
        # 负面：只有通用词控制台/console，对 console-scan.html
        # 只记 generic、不构成命中（放行）。
        r = self.check("控制台", shared={"console-scan.html"})
        self.assertEqual(r["repo_hits"], [])
        self.assertEqual(len(r["repo_generic"]), 1)

    def test_unrelated_title_no_hit(self):
        r = self.check("用量周报", shared={"console-scan.html"})
        self.assertEqual(r["repo_hits"], [])
        self.assertEqual(r["repo_generic"], [])

    def test_716_title_impact_is_explicit(self):
        # 已知影响（合并前须总管确认）：#716 标题含核心词扫描，
        # 补映射后对 fleet-ws-v82-scan.mjs 与 #714 旧任务均命中，
        # 不再是 #724 时的纯通用放行；generic3 的 716 放行断言
        # 若合并本候选须同步改规格。
        r = self.check(
            "返工 #714：控制台扫描告警补丁改到 v82",
            shared={"fleet-ws-v82-scan.mjs"},
            recent=[(714, "安全与权限：共享工作区写入内容密钥扫描告警", "")])
        self.assertEqual(len(r["repo_hits"]), 1)
        self.assertEqual([h[0] for h in r["task_hits"]], [714])


if __name__ == "__main__":
    unittest.main()
