#!/usr/bin/env python3
"""test_run_tests_failnames.py — 任务 #636 run_tests.py 失败用例名。

覆盖：有失败时摘要含用例名、全过时无该字段、多个失败全列出、
旧计数口径不变；另覆盖早期假摘要块里的名字不混入、无摘要行的
假 Ran 行不切掉真实段、run_all 端到端写行。只用标准库；命令执行层全部打桩，不跑真实测试、不联网、
不读令牌、不写真实 tests/run-summary.jsonl（摘要写进临时目录）。
运行：python3 tests/test_run_tests_failnames.py（在仓库根目录下）
或 python3 -m unittest discover -s tests -p 'test_run_tests_failnames.py'。
"""

import importlib.util
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK = HERE.parent


def _load_run_tests():
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", WORK / "run_tests.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


run_tests = _load_run_tests()

# 单个失败：详情段在 "Ran N tests" 之前，段首为 FAIL: 行。
UNIT_FAIL_ONE = (
    "test_a (tests.test_x.TestX) ... ok\n"
    "test_b (tests.test_x.TestX) ... FAIL\n"
    "test_c (tests.test_x.TestX) ... ok\n"
    "======================================================================\n"
    "FAIL: test_b (tests.test_x.TestX)\n"
    "----------------------------------------------------------------------\n"
    "Traceback (most recent call last):\n"
    '  File "...", line 1, in test_b\n'
    "AssertionError: 1 != 2\n"
    "\n"
    "----------------------------------------------------------------------\n"
    "Ran 3 tests in 0.012s\n\nFAILED (failures=1)\n"
)
# 两个 FAIL + 一个 ERROR，全列出。
UNIT_FAIL_MULTI = (
    "test_a (tests.test_x.TestX) ... FAIL\n"
    "test_b (tests.test_x.TestX) ... ERROR\n"
    "test_c (tests.test_y.TestY) ... FAIL\n"
    "test_d (tests.test_x.TestX) ... ok\n"
    "======================================================================\n"
    "FAIL: test_a (tests.test_x.TestX)\n"
    "----------------------------------------------------------------------\n"
    "AssertionError: 1 != 2\n"
    "======================================================================\n"
    "ERROR: test_b (tests.test_x.TestX)\n"
    "----------------------------------------------------------------------\n"
    "ValueError: boom\n"
    "======================================================================\n"
    "FAIL: test_c (tests.test_y.TestY)\n"
    "----------------------------------------------------------------------\n"
    "AssertionError: 3 != 4\n"
    "\n"
    "----------------------------------------------------------------------\n"
    "Ran 4 tests in 0.023s\n\nFAILED (failures=2, errors=1)\n"
)
# 全过：无 FAIL:/ERROR: 行。
UNIT_OK = (
    "test_a (tests.test_x.TestX) ... ok\n"
    "test_b (tests.test_x.TestX) ... skipped 'no network'\n"
    "----------------------------------------------------------------------\n"
    "Ran 21 tests in 0.123s\n\nOK (skipped=1)\n"
)
# 旧口径夹具：只有计数行、无详情段（与旧测试的 UNIT_FAILED 同形）。
UNIT_FAILED_NO_DETAIL = (
    "test_a (tests.test_x.TestX) ... FAIL\n"
    "test_b (tests.test_x.TestX) ... ERROR\n"
    "test_c (tests.test_x.TestX) ... skipped 'no network'\n"
    "----------------------------------------------------------------------\n"
    "Ran 10 tests in 0.456s\n\nFAILED (failures=2, errors=1, skipped=3)\n"
)
# 桩测试回显的假摘要块在前：它自己的 FAIL 名 + Ran + FAILED，
# 随后才是真实块；只取真实块的名字与计数。
UNIT_FAKE_BLOCK_FIRST = (
    "FAIL: test_stale (tests.test_old.TestOld)\n"
    "----------------------------------------------------------------------\n"
    "AssertionError: stale\n"
    "----------------------------------------------------------------------\n"
    "Ran 2 tests in 0.001s\n\nFAILED (failures=1)\n"
    + UNIT_FAIL_ONE
)


def _fake_runner(results):
    """Build a stub runner: results maps suite name -> (code, output)."""
    calls = []

    def runner(cmd, cwd):
        calls.append((cmd, cwd))
        for name, (code, output) in results.items():
            if name in " ".join(cmd):
                return code, output, 1.25
        return 0, "", 0.5

    runner.calls = calls
    return runner


class TestFailedNames(unittest.TestCase):
    def test_failed_run_lists_name(self):
        counts = run_tests.parse_unittest_output(UNIT_FAIL_ONE)
        self.assertEqual(counts["failed_tests"],
                         ["test_b (tests.test_x.TestX)"])
        self.assertEqual(counts["failed"], 1)
        self.assertEqual(counts["total"], 3)

    def test_passing_run_has_no_field(self):
        counts = run_tests.parse_unittest_output(UNIT_OK)
        self.assertNotIn("failed_tests", counts)
        self.assertEqual(counts, {"total": 21, "passed": 20,
                                  "failed": 0, "skipped": 1})

    def test_multiple_failures_all_listed(self):
        counts = run_tests.parse_unittest_output(UNIT_FAIL_MULTI)
        self.assertEqual(counts["failed_tests"], [
            "test_a (tests.test_x.TestX)",
            "test_b (tests.test_x.TestX)",
            "test_c (tests.test_y.TestY)",
        ])
        self.assertEqual(counts["failed"], 3)
        self.assertEqual(counts["total"], 4)
        self.assertEqual(counts["passed"], 1)

    def test_counts_unchanged_without_detail_section(self):
        # 无详情段时不添字段，计数与旧口径完全一致。
        counts = run_tests.parse_unittest_output(UNIT_FAILED_NO_DETAIL)
        self.assertEqual(counts, {"total": 10, "passed": 4,
                                  "failed": 3, "skipped": 3})

    def test_earlier_fake_block_names_ignored(self):
        counts = run_tests.parse_unittest_output(UNIT_FAKE_BLOCK_FIRST)
        self.assertEqual(counts["failed_tests"],
                         ["test_b (tests.test_x.TestX)"])
        self.assertEqual(counts["total"], 3)
        self.assertEqual(counts["failed"], 1)

    def test_fake_ran_line_without_summary(self):
        # 回归：前一块只有 "Ran N tests" 行、没有 OK/FAILED 摘要行时，
        # 摘要搜索不得越过最后一块去取最终摘要行，否则会把真实
        # FAIL: 行所在的段切掉、漏掉用例名。
        output = (
            "Ran 2 tests in 0.001s\n"
            + UNIT_FAIL_ONE
        )
        counts = run_tests.parse_unittest_output(output)
        self.assertEqual(counts["failed_tests"],
                         ["test_b (tests.test_x.TestX)"])
        self.assertEqual(counts["total"], 3)
        self.assertEqual(counts["failed"], 1)


class TestRunAllWritesNames(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.summary = os.path.join(self.tmp.name, "run-summary.jsonl")
        os.makedirs(os.path.join(self.tmp.name, "tests"), exist_ok=True)

    def tearDown(self):
        self.tmp.cleanup()

    def _read_lines(self):
        with open(self.summary, encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]

    def test_failed_python_suite_writes_failed_tests(self):
        runner = _fake_runner({"unittest": (1, UNIT_FAIL_MULTI)})
        code = run_tests.run_all(["python"], self.tmp.name, self.summary,
                                 runner=runner)
        self.assertEqual(code, 1)
        (record,) = self._read_lines()
        self.assertEqual(record["failed_tests"], [
            "test_a (tests.test_x.TestX)",
            "test_b (tests.test_x.TestX)",
            "test_c (tests.test_y.TestY)",
        ])
        self.assertEqual(record["failed"], 3)
        self.assertEqual(record["total"], 4)

    def test_passing_python_suite_writes_no_field(self):
        runner = _fake_runner({"unittest": (0, UNIT_OK)})
        code = run_tests.run_all(["python"], self.tmp.name, self.summary,
                                 runner=runner)
        self.assertEqual(code, 0)
        (record,) = self._read_lines()
        self.assertNotIn("failed_tests", record)
        self.assertEqual(record["total"], 21)


if __name__ == "__main__":
    unittest.main()
