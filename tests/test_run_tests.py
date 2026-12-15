#!/usr/bin/env python3
"""test_run_tests.py — #1694 test consolidation run_tests 批合并候选（只出候选，不合入、不部署）。

由共享区 tests/ 下 9 件 test_run_tests*.py（合计 105520B）合并：
单体 3 件 / 结合 3 件 / 系统 3 件，原文件名作节名保追溯；
同名顶层符号加 __<原文件后缀> 后缀隔离（HERE/WORK/_load_run_tests/run_tests/
_TempRepo/_fake_runner/_write/SHORT_TIMEOUT/HANG_MJS/OK_MJS/HANG_PY/OK_PY/
NODE_OK/NODE_SPEC_OK/UNIT_OK）；测试类名、方法名、断言调用原文不变
（仅上述同名符号标识符加后缀）；各原件的 __main__ 入口合并为文件末尾一处。
被测对象仍按 tests/ 布局取上一级 run_tests.py（fixture_html 节仍认
TEST_RUN_TESTS_SRC 环境变量）。运行：python3 tests/test_run_tests.py
或 python3 -m unittest discover -s tests -p 'test_run_tests.py'。
共 94 项用例、322 处 assert* 断言调用（与原件逐件统计对账相等，见 task-1694/report.md）。
"""

# ========================================================================
# 【单体（解析/计数/摘要字段，命令执行层打桩为主）】
# ========================================================================

# ---- 原件节：tests/test_run_tests_summary.py（符号后缀 __summary）----
"""test_run_tests_summary.py — 任务 #604 run_tests.py 的桩测试。

覆盖 run_tests.py 的摘要逻辑：unittest / node --test 输出计数解析、
单套失败不中断后续套件、摘要字段齐全、失败行退出码非 0、重跑追加
不覆盖、汇总退出码规则、不可解析输出仍记行、--file 子集命令构造。
只用标准库；命令执行层全部打桩，不跑真实测试、不联网、不读令牌、
不写真实 tests/run-summary.jsonl（摘要写进临时目录）。
运行：python3 tests/test_run_tests_summary.py（在仓库根目录下）
或 python3 -m unittest discover -s tests -p 'test_run_tests_summary.py'。
任务 #605 返工：新增 2 项回归——计数解析取末尾块、node-verify 只在
verify/ 跑 test_*.mjs；共 17 项。
"""

import importlib.util
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

HERE__summary = Path(__file__).resolve().parent
WORK__summary = HERE__summary.parent


def _load_run_tests__summary():
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", WORK__summary / "run_tests.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


run_tests__summary = _load_run_tests__summary()

UNIT_OK__summary = (
    "test_a (tests.test_x.TestX) ... ok\n"
    "test_b (tests.test_x.TestX) ... skipped 'no network'\n"
    "----------------------------------------------------------------------\n"
    "Ran 21 tests in 0.123s\n\nOK (skipped=1)\n"
)
UNIT_FAILED = (
    "test_a (tests.test_x.TestX) ... FAIL\n"
    "test_b (tests.test_x.TestX) ... ERROR\n"
    "test_c (tests.test_x.TestX) ... skipped 'no network'\n"
    "----------------------------------------------------------------------\n"
    "Ran 10 tests in 0.456s\n\nFAILED (failures=2, errors=1, skipped=3)\n"
)
NODE_OK__summary = (
    "TAP version 13\n# Subtest: ok\nnot ok 0 - placeholder\n"
    "1..4\n# tests 4\n# suites 0\n# pass 4\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 12.3\n"
)
NODE_FAILED = (
    "TAP version 13\n"
    "1..7\n# tests 7\n# suites 0\n# pass 5\n# fail 1\n# cancelled 0\n# skipped 1\n# todo 0\n# duration_ms 45.6\n"
)
# Node 24 默认 spec  reporter 的结尾计数行（"ℹ tests N" 式）。
NODE_SPEC_OK__summary = (
    "✔ 1. first (1.2ms)\n✔ 2. second (0.8ms)\n"
    "ℹ tests 2\nℹ suites 0\nℹ pass 2\nℹ fail 0\nℹ cancelled 0\n"
    "ℹ skipped 0\nℹ todo 0\nℹ duration_ms 12.3\n"
)

REQUIRED_FIELDS = ("suite", "total", "passed", "failed", "skipped",
                   "elapsed_seconds", "timestamp", "exit_code")


def _fake_runner__summary(results):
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


class TestParseUnittest(unittest.TestCase):
    def test_ok_counts(self):
        counts = run_tests__summary.parse_unittest_output(UNIT_OK__summary)
        self.assertEqual(counts, {"total": 21, "passed": 20,
                                  "failed": 0, "skipped": 1})

    def test_failed_counts(self):
        # failures + errors 合并为 failed；skipped 单计。
        counts = run_tests__summary.parse_unittest_output(UNIT_FAILED)
        self.assertEqual(counts, {"total": 10, "passed": 4,
                                  "failed": 3, "skipped": 3})

    def test_unparseable_returns_none(self):
        self.assertIsNone(run_tests__summary.parse_unittest_output("garbage\n"))

    def test_takes_last_block_not_first(self):
        # 任务 #605 回归：子集跑时测试自身的打桩输出先出现假 Ran/FAILED
        # 块，真实摘要在末尾；计数必须取末尾块（Ran 15 / OK），
        # 不能取首个块（Ran 21 / FAILED）。
        fake_first = (
            "test_a (tests.test_x.TestX) ... ok\n"
            "----------------------------------------------------------------------\n"
            "Ran 21 tests in 0.123s\n\nFAILED (failures=2, errors=1, skipped=3)\n"
        )
        real_last = (
            "test_b (tests.test_x.TestX) ... ok\n"
            "----------------------------------------------------------------------\n"
            "Ran 15 tests in 0.005s\n\nOK\n"
        )
        counts = run_tests__summary.parse_unittest_output(fake_first + real_last)
        self.assertEqual(counts, {"total": 15, "passed": 15,
                                  "failed": 0, "skipped": 0})
        # 末尾块为 FAILED 时同样取末尾块的计数。
        real_failed = (
            "----------------------------------------------------------------------\n"
            "Ran 15 tests in 0.005s\n\nFAILED (failures=1, skipped=2)\n"
        )
        counts = run_tests__summary.parse_unittest_output(fake_first + real_failed)
        self.assertEqual(counts, {"total": 15, "passed": 12,
                                  "failed": 1, "skipped": 2})


class TestParseNode(unittest.TestCase):
    def test_ok_counts(self):
        counts = run_tests__summary.parse_node_output(NODE_OK__summary)
        self.assertEqual(counts, {"total": 4, "passed": 4,
                                  "failed": 0, "skipped": 0})

    def test_failed_counts(self):
        counts = run_tests__summary.parse_node_output(NODE_FAILED)
        self.assertEqual(counts, {"total": 7, "passed": 5,
                                  "failed": 1, "skipped": 1})

    def test_spec_format_counts(self):
        # Node 24 默认输出是 "ℹ tests N" 式，也要能解析。
        counts = run_tests__summary.parse_node_output(NODE_SPEC_OK__summary)
        self.assertEqual(counts, {"total": 2, "passed": 2,
                                  "failed": 0, "skipped": 0})

    def test_unparseable_returns_none(self):
        self.assertIsNone(run_tests__summary.parse_node_output("no summary here\n"))


class TestRunAll(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.summary = os.path.join(self.tmp.name, "run-summary.jsonl")
        # 让 build_command 能找到文件：node-verify 靠 verify/test_*.mjs，
        # 在 verify/ 工作目录下跑（任务 #605）；tests-stubs --file 靠
        # tests/<名>.mjs 存在性检查。内容不跑（命令层打桩）。
        os.makedirs(os.path.join(self.tmp.name, "verify"), exist_ok=True)
        Path(self.tmp.name, "verify", "test_stub.mjs").write_text(
            "import test from 'node:test';\ntest('stub', () => {});\n")
        os.makedirs(os.path.join(self.tmp.name, "tests"), exist_ok=True)
        Path(self.tmp.name, "tests", "test_420.mjs").write_text(
            "import test from 'node:test';\ntest('stub', () => {});\n")

    def tearDown(self):
        self.tmp.cleanup()

    def _read_lines(self):
        with open(self.summary, encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]

    def test_failure_does_not_stop_later_suites(self):
        # python 失败（exit 1）后 node-verify 仍跑、仍记行。
        runner = _fake_runner__summary({
            "unittest": (1, UNIT_FAILED),
            "node": (0, NODE_OK__summary),
        })
        code = run_tests__summary.run_all(
            ["python", "node-verify"], self.tmp.name, self.summary,
            runner=runner)
        self.assertEqual(code, 1)
        lines = self._read_lines()
        self.assertEqual([r["suite"] for r in lines],
                         ["python", "node-verify"])
        self.assertEqual(lines[0]["failed"], 3)
        self.assertEqual(lines[1]["passed"], 4)

    def test_summary_fields_complete(self):
        runner = _fake_runner__summary({"node": (0, NODE_OK__summary)})
        run_tests__summary.run_all(["node-verify"], self.tmp.name, self.summary,
                          runner=runner)
        (record,) = self._read_lines()
        for field in REQUIRED_FIELDS:
            self.assertIn(field, record)
        self.assertEqual(record["suite"], "node-verify")
        self.assertEqual(record["total"], 4)
        self.assertIsInstance(record["elapsed_seconds"], float)
        self.assertTrue(record["timestamp"].endswith("Z"))
        self.assertEqual(record["exit_code"], 0)

    def test_failure_line_exit_code_nonzero(self):
        runner = _fake_runner__summary({"unittest": (1, UNIT_FAILED)})
        run_tests__summary.run_all(["python"], self.tmp.name, self.summary,
                          runner=runner)
        (record,) = self._read_lines()
        self.assertNotEqual(record["exit_code"], 0)
        self.assertEqual(record["exit_code"], 1)

    def test_rerun_appends_not_overwrites(self):
        runner = _fake_runner__summary({"node": (0, NODE_OK__summary)})
        run_tests__summary.run_all(["node-verify"], self.tmp.name, self.summary,
                          runner=runner)
        run_tests__summary.run_all(["node-verify"], self.tmp.name, self.summary,
                          runner=runner)
        lines = self._read_lines()
        self.assertEqual(len(lines), 2)
        self.assertEqual(lines[0]["suite"], lines[1]["suite"])

    def test_all_pass_exit_zero(self):
        runner = _fake_runner__summary({
            "unittest": (0, UNIT_OK__summary),
            "node": (0, NODE_OK__summary),
        })
        code = run_tests__summary.run_all(
            ["python", "node-verify", "tests-stubs"], self.tmp.name,
            self.summary, runner=runner)
        self.assertEqual(code, 0)
        self.assertEqual(len(self._read_lines()), 3)

    def test_unparseable_output_still_writes_line(self):
        runner = _fake_runner__summary({"unittest": (0, "garbage\n")})
        code = run_tests__summary.run_all(["python"], self.tmp.name, self.summary,
                                 runner=runner)
        self.assertEqual(code, 0)
        (record,) = self._read_lines()
        self.assertEqual(record["total"], 0)
        self.assertIn("note", record)

    def test_file_filter_builds_subset_commands(self):
        cmd = run_tests__summary.build_command("python", self.tmp.name,
                                      "test_alert_push.py")
        self.assertIn("-p", cmd)
        self.assertIn("test_alert_push.py", cmd)
        cmd = run_tests__summary.build_command("node-verify", self.tmp.name,
                                      "test_missing.mjs")
        self.assertIsNone(cmd)  # 临时目录里没有该文件：该套跳过
        cmd = run_tests__summary.build_command("tests-stubs", self.tmp.name,
                                      "test_missing.mjs")
        self.assertIsNone(cmd)  # 临时目录里没有 tests/test_missing.mjs
        cmd = run_tests__summary.build_command("node-verify", self.tmp.name,
                                      "test_stub.mjs")
        # 任务 #605：--file 只传单个文件名，在 verify/ 工作目录下跑。
        self.assertEqual(cmd, ["node", "--test", "test_stub.mjs"])
        self.assertEqual(run_tests__summary.suite_cwd("node-verify", self.tmp.name),
                         os.path.join(self.tmp.name, "verify"))
        cmd = run_tests__summary.build_command("tests-stubs", self.tmp.name,
                                      "test_420.mjs")
        self.assertEqual(cmd, ["node", "--test",
                               os.path.join(self.tmp.name, "tests",
                                           "test_420.mjs")])

    def test_subset_note_marked(self):
        runner = _fake_runner__summary({"unittest": (0, UNIT_OK__summary)})
        run_tests__summary.run_all(["python"], self.tmp.name, self.summary,
                          file_filter="test_alert_push.py", runner=runner)
        (record,) = self._read_lines()
        self.assertIn("test_alert_push.py", record.get("note", ""))

    def test_node_verify_only_test_files_in_verify_cwd(self):
        # 任务 #605 回归：node-verify 在 verify/ 工作目录下跑
        # node --test test_*.mjs；verify/ 内的非测试实现文件与
        # 仓库根的 test_*.mjs 都不进命令。
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        verify_dir = os.path.join(tmp.name, "verify")
        os.makedirs(verify_dir)
        for name in ("test_a.mjs", "test_b.mjs",
                     "server-templates.mjs", "core-archive.mjs"):
            Path(verify_dir, name).write_text(
                "import test from 'node:test';\ntest('stub', () => {});\n")
        Path(tmp.name, "test_root.mjs").write_text(
            "import test from 'node:test';\ntest('stub', () => {});\n")
        cmd = run_tests__summary.build_command("node-verify", tmp.name)
        self.assertEqual(cmd, ["node", "--test", "test_a.mjs", "test_b.mjs"])
        self.assertEqual(run_tests__summary.suite_cwd("node-verify", tmp.name),
                         verify_dir)
        cmd = run_tests__summary.build_command("node-verify", tmp.name, "test_b.mjs")
        self.assertEqual(cmd, ["node", "--test", "test_b.mjs"])
        self.assertIsNone(run_tests__summary.build_command(
            "node-verify", tmp.name, "server-templates.mjs"))
        self.assertIsNone(run_tests__summary.build_command(
            "node-verify", tmp.name, "test_root.mjs"))

# ---- 原件节：tests/test_run_tests_failnames.py（符号后缀 __failnames）----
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

HERE__failnames = Path(__file__).resolve().parent
WORK__failnames = HERE__failnames.parent


def _load_run_tests__failnames():
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", WORK__failnames / "run_tests.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


run_tests__failnames = _load_run_tests__failnames()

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
UNIT_OK__failnames = (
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


def _fake_runner__failnames(results):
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
        counts = run_tests__failnames.parse_unittest_output(UNIT_FAIL_ONE)
        self.assertEqual(counts["failed_tests"],
                         ["test_b (tests.test_x.TestX)"])
        self.assertEqual(counts["failed"], 1)
        self.assertEqual(counts["total"], 3)

    def test_passing_run_has_no_field(self):
        counts = run_tests__failnames.parse_unittest_output(UNIT_OK__failnames)
        self.assertNotIn("failed_tests", counts)
        self.assertEqual(counts, {"total": 21, "passed": 20,
                                  "failed": 0, "skipped": 1})

    def test_multiple_failures_all_listed(self):
        counts = run_tests__failnames.parse_unittest_output(UNIT_FAIL_MULTI)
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
        counts = run_tests__failnames.parse_unittest_output(UNIT_FAILED_NO_DETAIL)
        self.assertEqual(counts, {"total": 10, "passed": 4,
                                  "failed": 3, "skipped": 3})

    def test_earlier_fake_block_names_ignored(self):
        counts = run_tests__failnames.parse_unittest_output(UNIT_FAKE_BLOCK_FIRST)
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
        counts = run_tests__failnames.parse_unittest_output(output)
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
        runner = _fake_runner__failnames({"unittest": (1, UNIT_FAIL_MULTI)})
        code = run_tests__failnames.run_all(["python"], self.tmp.name, self.summary,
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
        runner = _fake_runner__failnames({"unittest": (0, UNIT_OK__failnames)})
        code = run_tests__failnames.run_all(["python"], self.tmp.name, self.summary,
                                 runner=runner)
        self.assertEqual(code, 0)
        (record,) = self._read_lines()
        self.assertNotIn("failed_tests", record)
        self.assertEqual(record["total"], 21)

# ---- 原件节：tests/test_run_tests_failnames_node.py（符号后缀 __failnames_node）----
"""test_run_tests_failnames_node.py — 任务 #654 run_tests.py node 失败用例名。

覆盖：node-verify 层有失败时摘要含用例名、全过时无该字段、多个
失败全列出、子用例与失败父用例、文件级失败、TAP 式输出、旧计数口
径不变、仓库内自带 TAP 形回显不误入、逐文件聚合路径汇总各文件
用例名；另覆盖真实 node 跑：临时目录里造一个失败的 node 测试，
run_all 摘要列出该用例名。只用标准库；除末尾两项真实 node 跑外
命令执行层全部打桩，不跑真实测试、不联网、不读令牌、不写真实
tests/run-summary.jsonl（摘要写进临时目录）。
运行：python3 tests/test_run_tests_failnames_node.py（在仓库根目录下）
或 python3 -m unittest discover -s tests -p 'test_run_tests_failnames_node.py'。
"""

import importlib.util
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

HERE__failnames_node = Path(__file__).resolve().parent
WORK__failnames_node = HERE__failnames_node.parent


def _load_run_tests__failnames_node():
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", WORK__failnames_node / "run_tests.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


run_tests__failnames_node = _load_run_tests__failnames_node()

# Node 24 默认 spec 输出：3 项、2 项失败；结尾详情段重复同一 ✖ 行。
NODE_SPEC_FAIL = (
    "✔ passes fine (1.310252ms)\n"
    "✖ fails badly here (1.831233ms)\n"
    "✖ also fails second (0.299739ms)\n"
    "ℹ tests 3\nℹ suites 0\nℹ pass 1\nℹ fail 2\nℹ cancelled 0\n"
    "ℹ skipped 0\nℹ todo 0\nℹ duration_ms 134.40307\n"
    "\n"
    "✖ failing tests:\n"
    "\n"
    "test at fail1.mjs:4:1\n"
    "✖ fails badly here (1.831233ms)\n"
    "  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:\n"
    "  \n"
    "  1 !== 2\n"
    "\n"
    "test at fail1.mjs:5:1\n"
    "✖ also fails second (0.299739ms)\n"
    "  AssertionError [ERR_ASSERTION]: boom\n"
)
# 子用例失败时父用例也失败（fail 3 = 父 + 子 + 顶层）；详情段只列
# 叶子（子 + 顶层），父名只在每项行里出现一次。
NODE_SPEC_FAIL_SUBTESTS = (
    "▶ parent suite\n"
    "  ✔ child passes (1.006728ms)\n"
    "  ✖ child fails deep (1.379206ms)\n"
    "✖ parent suite (4.428003ms)\n"
    "✖ top level fail (with parens) (7.006105ms)\n"
    "ℹ tests 4\nℹ suites 0\nℹ pass 1\nℹ fail 3\nℹ cancelled 0\n"
    "ℹ skipped 0\nℹ todo 0\nℹ duration_ms 142.002474\n"
    "\n"
    "✖ failing tests:\n"
    "\n"
    "test at sub.mjs:5:11\n"
    "✖ child fails deep (1.379206ms)\n"
    "  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:\n"
    "\n"
    "test at sub.mjs:7:1\n"
    "✖ top level fail (with parens) (7.006105ms)\n"
    "  AssertionError [ERR_ASSERTION]: The expression evaluated to a falsy value:\n"
)
# 文件级失败（import 时抛错）：失败行是文件名本身。
NODE_SPEC_FAIL_FILE = (
    "file:///tmp/nodefmt/boom.mjs:2\n"
    "throw new Error('import-time kaboom');\n"
    "\n"
    "Error: import-time kaboom\n"
    "Node.js v24.22.1\n"
    "✖ boom.mjs (90.016347ms)\n"
    "ℹ tests 1\nℹ suites 0\nℹ pass 0\nℹ fail 1\nℹ cancelled 0\n"
    "ℹ skipped 0\nℹ todo 0\nℹ duration_ms 100.0778\n"
    "\n"
    "✖ failing tests:\n"
    "\n"
    "test at boom.mjs:1:1\n"
    "✖ boom.mjs (90.016347ms)\n"
    "  'test failed'\n"
)
# TAP 式输出：失败行 "not ok N - <名>"。
NODE_TAP_FAIL = (
    "TAP version 13\n"
    "# Subtest: passes fine\n"
    "ok 1 - passes fine\n"
    "# Subtest: fails badly here\n"
    "not ok 2 - fails badly here\n"
    "  ---\n"
    "  duration_ms: 1.160649\n"
    "  failureType: 'testCodeFailure'\n"
    "  ...\n"
    "# Subtest: also fails second\n"
    "not ok 3 - also fails second\n"
    "  ---\n"
    "  duration_ms: 0.292618\n"
    "  error: 'boom'\n"
    "  ...\n"
    "1..3\n# tests 3\n# suites 0\n# pass 1\n# fail 2\n# cancelled 0\n"
    "# skipped 0\n# todo 0\n# duration_ms 125.727594\n"
)
# 全过：无 ✖ 失败行。
NODE_SPEC_OK__failnames_node = (
    "✔ 1. first (1.2ms)\n✔ 2. second (0.8ms)\n"
    "ℹ tests 2\nℹ suites 0\nℹ pass 2\nℹ fail 0\nℹ cancelled 0\n"
    "ℹ skipped 0\nℹ todo 0\nℹ duration_ms 12.3\n"
)
# 旧口径夹具：只有计数行、无用例名行。
NODE_FAILED_NO_DETAIL = (
    "TAP version 13\n"
    "1..7\n# tests 7\n# suites 0\n# pass 5\n# fail 1\n# cancelled 0\n"
    "# skipped 1\n# todo 0\n# duration_ms 45.6\n"
)
# 仓库内自带 TAP 形回显（test_fleet_ws_*.mjs）："not ok N <名>" 无
# " - " 分隔符；文件内检查失败时 node 只报文件本身失败。
NODE_TAPLIKE_ECHO = (
    "ok 1 first check\n"
    "not ok 2 second check got 500\n"
    "ok 3 third check\n"
    "失败 1/3 项\n"
    "✖ test_fleet_ws_orphan_fix.mjs (120.5ms)\n"
    "ℹ tests 1\nℹ suites 0\nℹ pass 0\nℹ fail 1\nℹ cancelled 0\n"
    "ℹ skipped 0\nℹ todo 0\nℹ duration_ms 130.1\n"
)

# 真实跑用的临时 node 测试文件内容。
REAL_FAIL_MJS = (
    "import test from 'node:test';\n"
    "import assert from 'node:assert/strict';\n"
    "test('passes fine here', () => { assert.equal(1, 1); });\n"
    "test('fails badly here', () => { assert.equal(1, 2); });\n"
)
REAL_PASS_MJS = (
    "import test from 'node:test';\n"
    "import assert from 'node:assert/strict';\n"
    "test('passes fine here', () => { assert.equal(1, 1); });\n"
)


def _fake_runner__failnames_node(results):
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


class TestParseNodeFailedNames(unittest.TestCase):
    def test_failed_run_lists_names(self):
        counts = run_tests__failnames_node.parse_node_output(NODE_SPEC_FAIL)
        self.assertEqual(counts["failed_tests"],
                         ["fails badly here", "also fails second"])
        self.assertEqual(counts["failed"], 2)
        self.assertEqual(counts["total"], 3)

    def test_passing_run_has_no_field(self):
        counts = run_tests__failnames_node.parse_node_output(NODE_SPEC_OK__failnames_node)
        self.assertNotIn("failed_tests", counts)
        self.assertEqual(counts, {"total": 2, "passed": 2,
                                  "failed": 0, "skipped": 0})

    def test_subtests_parent_and_child_all_listed(self):
        # 父用例也失败（fail 3），详情段只列叶子；三名全列出，
        # 顺序按首次出现，带括号的用例名保持完整。
        counts = run_tests__failnames_node.parse_node_output(NODE_SPEC_FAIL_SUBTESTS)
        self.assertEqual(counts["failed_tests"], [
            "child fails deep",
            "parent suite",
            "top level fail (with parens)",
        ])
        self.assertEqual(counts["failed"], 3)
        self.assertEqual(counts["total"], 4)

    def test_file_level_failure_lists_filename(self):
        counts = run_tests__failnames_node.parse_node_output(NODE_SPEC_FAIL_FILE)
        self.assertEqual(counts["failed_tests"], ["boom.mjs"])
        self.assertEqual(counts["failed"], 1)

    def test_tap_format_lists_names(self):
        counts = run_tests__failnames_node.parse_node_output(NODE_TAP_FAIL)
        self.assertEqual(counts["failed_tests"],
                         ["fails badly here", "also fails second"])
        self.assertEqual(counts["failed"], 2)
        self.assertEqual(counts["total"], 3)

    def test_counts_unchanged_without_name_lines(self):
        # 有失败计数、无用例名行时不添字段，计数与旧口径完全一致。
        counts = run_tests__failnames_node.parse_node_output(NODE_FAILED_NO_DETAIL)
        self.assertEqual(counts, {"total": 7, "passed": 5,
                                  "failed": 1, "skipped": 1})

    def test_taplike_echo_without_dash_ignored(self):
        # 仓库内自带 "not ok N <名>" 回显（无 " - "）不得误入；
        # node 只报文件本身失败，列出文件名。
        counts = run_tests__failnames_node.parse_node_output(NODE_TAPLIKE_ECHO)
        self.assertEqual(counts["failed_tests"],
                         ["test_fleet_ws_orphan_fix.mjs"])
        self.assertEqual(counts["failed"], 1)


class TestRunAllWritesNodeNames(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.summary = os.path.join(self.tmp.name, "run-summary.jsonl")
        os.makedirs(os.path.join(self.tmp.name, "verify"), exist_ok=True)
        Path(self.tmp.name, "verify", "test_stub.mjs").write_text(
            "import test from 'node:test';\ntest('stub', () => {});\n")

    def tearDown(self):
        self.tmp.cleanup()

    def _read_lines(self):
        with open(self.summary, encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]

    def test_failed_node_verify_writes_failed_tests(self):
        runner = _fake_runner__failnames_node({"node": (1, NODE_SPEC_FAIL)})
        code = run_tests__failnames_node.run_all(["node-verify"], self.tmp.name,
                                 self.summary, runner=runner)
        self.assertEqual(code, 1)
        (record,) = self._read_lines()
        self.assertEqual(record["failed_tests"],
                         ["fails badly here", "also fails second"])
        self.assertEqual(record["failed"], 2)
        self.assertEqual(record["total"], 3)

    def test_passing_node_verify_writes_no_field(self):
        runner = _fake_runner__failnames_node({"node": (0, NODE_SPEC_OK__failnames_node)})
        code = run_tests__failnames_node.run_all(["node-verify"], self.tmp.name,
                                 self.summary, runner=runner)
        self.assertEqual(code, 0)
        (record,) = self._read_lines()
        self.assertNotIn("failed_tests", record)
        self.assertEqual(record["total"], 2)


class TestRealNodeRun(unittest.TestCase):
    """真实 node 跑：临时目录离线跑，不联网、不读令牌。"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.summary = os.path.join(self.tmp.name, "run-summary.jsonl")
        os.makedirs(os.path.join(self.tmp.name, "verify"), exist_ok=True)

    def tearDown(self):
        self.tmp.cleanup()

    def _read_lines(self):
        with open(self.summary, encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]

    def test_real_failing_node_test_lists_name(self):
        # 人为造一个失败的 node 测试重跑：摘要列出该用例名。
        Path(self.tmp.name, "verify",
             "test_fail_demo.mjs").write_text(REAL_FAIL_MJS)
        code = run_tests__failnames_node.run_all(["node-verify"], self.tmp.name,
                                 self.summary)
        self.assertEqual(code, 1)
        (record,) = self._read_lines()
        self.assertEqual(record["failed_tests"], ["fails badly here"])
        self.assertEqual((record["total"], record["passed"],
                          record["failed"]), (2, 1, 1))
        self.assertEqual(record["suite"], "node-verify")

    def test_real_passing_node_test_unaffected(self):
        # 正常全套不受影响：全过时无 failed_tests 字段，计数不变。
        Path(self.tmp.name, "verify",
             "test_pass_demo.mjs").write_text(REAL_PASS_MJS)
        code = run_tests__failnames_node.run_all(["node-verify"], self.tmp.name,
                                 self.summary)
        self.assertEqual(code, 0)
        (record,) = self._read_lines()
        self.assertNotIn("failed_tests", record)
        self.assertEqual((record["total"], record["passed"],
                          record["failed"]), (1, 1, 0))

# ========================================================================
# 【结合（临时仓库内预检与合跑标题，run_all/预检集成）】
# ========================================================================

# ---- 原件节：tests/test_run_tests_fixture_precheck.py（符号后缀 __fixture_precheck）----
"""tests/test_run_tests_fixture_precheck.py — run_tests.py 夹具预检测试（任务 #648，#650 返工）。

只测预检相关处，不改计数口径与套件行为。全部用临时目录离线跑：
不联网、不读令牌、不动真实仓库。

#650 返工（总管已核实 #648 的基线错版判断误报）：删掉两条旧判断——
引用旧版本号即错版、server.mjs 与最新版本基线比对内容；候选列表
（如 resolveBaseline 的候选）按“任一存在即通过”判，只有同一组
候选全部不存在才报缺失，并报全部候选与引用行。缺失判断保留。

跑法（仓库根目录）：
    python3 -m unittest discover -s tests -p test_run_tests_fixture_precheck.py
或随 run_tests.py 的 python 套件合跑。
"""
import base64
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import run_tests as run_tests__fixture_precheck

SERVER_V69 = b"// fake server v69 baseline\n"
SERVER_V69_B64 = base64.b64encode(SERVER_V69).decode()


def _write__fixture_precheck(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def _fixture_test_mjs(server_line):
    """一行引用 server-auto-reassign-live.mjs 的测试文件内容。"""
    return (
        'import test from "node:test";\n'
        'import path from "node:path";\n'
        'const HERE = ".";\n'
        '%s\n'
        'test("dummy", () => {});\n' % server_line
    )


def _resolve_baseline_mjs():
    """真实 resolveBaseline 的形状（#650 证据：inquiry 测试第 523 行起）。

    候选分多行写：先 push server-v64.mjs，再在 for 循环的数组里列
    server-v64.mjs.b64 回落候选。注意第二行数组续行没有 ".."，与
    真实文件一致（扫描只认带 ".." 的行，首行已足够定位该候选）。
    """
    return (
        'import test from "node:test";\n'
        'import path from "node:path";\n'
        'const HERE = ".";\n'
        'function resolveBaseline() {\n'
        '  const candidates = [];\n'
        '  candidates.push(path.join(HERE, "..", "server-v64.mjs"));\n'
        '  for (const cand of [path.join(HERE, "..", '
        '"server-v64.mjs.b64"),\n'
        '    path.join(HERE, "server-v64.mjs.b64")]) {\n'
        '    if (fs.existsSync(cand)) return fs.readFileSync(cand, "utf8");\n'
        '  }\n'
        '  return null;\n'
        '}\n'
        'test("dummy", () => {});\n'
    )


class FixturePrecheckTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="task-650-precheck-")
        self.root = self.tmp

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _complete_root(self):
        """夹具齐全的最小仓库根：一个引用夹具的 mjs 测试 + 夹具本身。"""
        _write__fixture_precheck(os.path.join(self.root, "server-auto-reassign-live.mjs"),
               "// live server\n")
        _write__fixture_precheck(os.path.join(self.root, "server-v69.mjs.b64"), SERVER_V69_B64)
        _write__fixture_precheck(os.path.join(self.root, "server.mjs"),
               SERVER_V69.decode())
        _write__fixture_precheck(os.path.join(self.root, "core.mjs"), "// core\n")
        _write__fixture_precheck(os.path.join(self.root, "tests", "test_a.mjs"),
               _fixture_test_mjs(
                   'const s = path.join(HERE, "..", '
                   '"server-auto-reassign-live.mjs");'))
        _write__fixture_precheck(os.path.join(self.root, "verify", "test_b.mjs"),
               'import test from "node:test";\n'
               'const c = "../core.mjs";\ntest("dummy", () => {});\n')

    def test_missing_fixture_reported_with_filename(self):
        # 1. 直接引用缺失：报出缺失文件名。
        _write__fixture_precheck(os.path.join(self.root, "tests", "test_a.mjs"),
               _fixture_test_mjs(
                   'const s = path.join(HERE, "..", '
                   '"server-auto-reassign-live.mjs");'))
        problems = run_tests__fixture_precheck.check_fixtures(self.root)
        self.assertEqual(len(problems), 1)
        self.assertEqual(problems[0]["kind"], "missing")
        self.assertIn("server-auto-reassign-live.mjs",
                      problems[0]["message"])
        self.assertEqual(problems[0]["reference"],
                         "server-auto-reassign-live.mjs")

    def test_missing_fixture_reports_referencing_line(self):
        # 2. 引用行定位：报出测试文件与引用行号。
        _write__fixture_precheck(os.path.join(self.root, "tests", "test_a.mjs"),
               _fixture_test_mjs(
                   'const s = path.join(HERE, "..", '
                   '"server-auto-reassign-live.mjs");'))
        problems = run_tests__fixture_precheck.check_fixtures(self.root)
        self.assertEqual(len(problems), 1)
        # 引用在第 4 行（3 行 import/常量 + 引用行）。
        self.assertEqual(problems[0]["line"], 4)
        self.assertEqual(problems[0]["test_file"],
                         os.path.join("tests", "test_a.mjs"))
        self.assertIn("第 4 行", problems[0]["message"])

    def test_old_version_baseline_not_wrong_version(self):
        # 3. 旧版本基线不判错版（#650）：引用 server-v68.mjs，而仓库根
        #    最高版本是 v69（server-v69.mjs.b64 存在），旧版本基线是
        #    合法的 diff 目标，不报基线错版。
        self._complete_root()
        _write__fixture_precheck(os.path.join(self.root, "server-v68.mjs"),
               "// fake server v68\n")
        _write__fixture_precheck(os.path.join(self.root, "tests", "test_a.mjs"),
               _fixture_test_mjs(
                   'const s = path.join(HERE, "..", '
                   '"server-v68.mjs");'))
        self.assertEqual(run_tests__fixture_precheck.check_fixtures(self.root), [])

    def test_server_mjs_not_compared_to_latest_baseline(self):
        # 4. server.mjs 不与最新基线比对（#650）：仓库根 server.mjs 是
        #    12 月 3 日钉住的旧版共享夹具，内容与 v69 基线解码不一致
        #    也不报基线错版。
        self._complete_root()
        _write__fixture_precheck(os.path.join(self.root, "server.mjs"),
               "// old server, not v69\n")
        # 基线核对只对被引用的文件做：再加一个引用 server.mjs 的测试。
        _write__fixture_precheck(os.path.join(self.root, "verify", "test_c.mjs"),
               'import test from "node:test";\n'
               'const b = "../server.mjs";\ntest("dummy", () => {});\n')
        self.assertEqual(run_tests__fixture_precheck.check_fixtures(self.root), [])

    def test_candidate_list_one_present_passes(self):
        # 5. 候选列表有其一不报缺（#650）：resolveBaseline 的候选
        #    server-v64.mjs 存在、server-v64.mjs.b64 不存在时放行。
        _write__fixture_precheck(os.path.join(self.root, "server-v64.mjs"),
               "// fake server v64\n")
        _write__fixture_precheck(os.path.join(self.root, "tests", "test_a.mjs"),
               _resolve_baseline_mjs())
        self.assertEqual(run_tests__fixture_precheck.check_fixtures(self.root), [])

    def test_candidate_list_all_missing_reports_all_candidates(self):
        # 6. 候选列表全部缺失才报缺失（#650）：同一组候选都不存在时
        #    只报一条缺失，列出全部候选与各自的引用行。
        _write__fixture_precheck(os.path.join(self.root, "tests", "test_a.mjs"),
               _resolve_baseline_mjs())
        problems = run_tests__fixture_precheck.check_fixtures(self.root)
        self.assertEqual(len(problems), 1)
        self.assertEqual(problems[0]["kind"], "missing")
        self.assertIn("server-v64.mjs", problems[0]["message"])
        self.assertIn("server-v64.mjs.b64", problems[0]["message"])
        self.assertIn("第 6 行", problems[0]["message"])
        self.assertIn("第 7 行", problems[0]["message"])
        self.assertEqual(len(problems[0]["candidates"]), 2)

    def test_direct_versioned_baseline_missing(self):
        # 7. 直接引用缺失（版本化）：删掉 server-v68.mjs（quota 测试
        #    的直接基线）后报缺失文件名与引用行。
        self._complete_root()
        _write__fixture_precheck(os.path.join(self.root, "tests", "test_a.mjs"),
               _fixture_test_mjs(
                   'const s = path.join(HERE, "..", '
                   '"server-v68.mjs");'))
        problems = run_tests__fixture_precheck.check_fixtures(self.root)
        self.assertEqual(len(problems), 1)
        self.assertEqual(problems[0]["kind"], "missing")
        self.assertIn("server-v68.mjs", problems[0]["message"])
        self.assertEqual(problems[0]["line"], 4)
        self.assertIn("第 4 行", problems[0]["message"])

    def test_complete_fixtures_pass_through(self):
        # 8. 夹具齐全时放行：预检返回空清单。
        self._complete_root()
        self.assertEqual(run_tests__fixture_precheck.check_fixtures(self.root), [])

    def test_non_fixture_strings_ignored(self):
        # 9. 非夹具引号串不触发：import 模块名、URL、普通 .json 不报。
        _write__fixture_precheck(os.path.join(self.root, "tests", "test_a.mjs"),
               'import test from "node:test";\n'
               'const u = "https://example.invalid/x.mjs";\n'
               'const j = "data.json";\n'
               'test("dummy", () => {});\n')
        self.assertEqual(run_tests__fixture_precheck.check_fixtures(self.root), [])

    def test_runtime_temp_file_not_a_fixture(self):
        # 10. 运行时临时文件不触发：path.join(tmp, "server-under-test.mjs")
        # 是测试运行时在临时目录里生成的文件，不是仓库根夹具（#647）。
        self._complete_root()
        _write__fixture_precheck(os.path.join(self.root, "tests", "test_a.mjs"),
               _fixture_test_mjs(
                   'const s = path.join(HERE, "..", '
                   '"server-auto-reassign-live.mjs");\n'
                   'const tmpFile = path.join(tmp, '
                   '"server-under-test.mjs");'))
        self.assertEqual(run_tests__fixture_precheck.check_fixtures(self.root), [])

    def test_baseline_b64_reference_matches(self):
        # 11. 引用 server-v69.mjs.b64 本身存在时放行。
        self._complete_root()
        _write__fixture_precheck(os.path.join(self.root, "tests", "test_a.mjs"),
               _fixture_test_mjs(
                   'const s = "../server-v69.mjs.b64";'))
        self.assertEqual(run_tests__fixture_precheck.check_fixtures(self.root), [])

    def test_missing_fixture_blocks_suite_within_5s(self):
        # 12. 端到端：删掉一个夹具文件重跑，5 秒内报缺失文件名与引用行，
        #     套件不启动（不写摘要文件），退出码 2。
        self._complete_root()
        os.remove(os.path.join(self.root,
                               "server-auto-reassign-live.mjs"))
        script = os.path.join(self.root, "run_tests.py")
        shutil.copyfile(run_tests__fixture_precheck.__file__, script)
        summary = os.path.join(self.root, "tests", "run-summary.jsonl")
        start = time.monotonic()
        proc = subprocess.run(
            [sys.executable, script, "--root", self.root],
            capture_output=True, text=True, timeout=30)
        elapsed = time.monotonic() - start
        self.assertLess(elapsed, 5)
        self.assertEqual(proc.returncode, 2)
        combined = proc.stdout + proc.stderr
        self.assertIn("server-auto-reassign-live.mjs", combined)
        self.assertIn("第 4 行", combined)
        self.assertFalse(os.path.exists(summary),
                         "预检失败时套件不应启动、不应写摘要")

    def test_complete_fixtures_full_run_still_passes(self):
        # 13. 端到端：夹具齐全时预检不影响正常跑，四套仍全过。
        # (#731 后默认四套：探针层在夹具根里也要有脚本，否则探针层
        # 以 exit 2 明确失败、整轮 returncode 为 1；此处放一个只打
        # PASS 行的假探针，不碰现网。)
        self._complete_root()
        _write__fixture_precheck(os.path.join(self.root, "tests", "probe_console_live.py"),
               "import json\n"
               "print(json.dumps({\"url\": \"http://127.0.0.1:9/x\", "
               "\"homepageStatus\": 200, \"viewports\": "
               "{\"1600x900\": {\"heights\": {\"overview\": 900}, "
               "\"scrollWidths\": {\"overview\": 1600}, "
               "\"screenshot\": \"\"}} , \"failures\": [], "
               "\"result\": \"PASS\"}))\n")
        _write__fixture_precheck(os.path.join(self.root, "tests", "test_dummy.py"),
               "import unittest\n\n\n"
               "class DummyTests(unittest.TestCase):\n"
               "    def test_ok(self):\n"
               "        self.assertTrue(True)\n")
        _write__fixture_precheck(os.path.join(self.root, "tests", "test_dummy.mjs"),
               'import test from "node:test";\n'
               'test("dummy", () => {});\n')
        _write__fixture_precheck(os.path.join(self.root, "verify", "test_dummy.mjs"),
               'import test from "node:test";\n'
               'test("dummy", () => {});\n')
        # verify 里的 test_b.mjs 引用 core.mjs（存在），tests 里的
        # test_a.mjs 引用 server-auto-reassign-live.mjs（存在）。
        script = os.path.join(self.root, "run_tests.py")
        shutil.copyfile(run_tests__fixture_precheck.__file__, script)
        proc = subprocess.run(
            [sys.executable, script, "--root", self.root],
            capture_output=True, text=True, timeout=120)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        summary = os.path.join(self.root, "tests", "run-summary.jsonl")
        self.assertTrue(os.path.exists(summary))
        with open(summary, encoding="utf-8") as f:
            lines = [line for line in f if line.strip()]
        self.assertEqual(len(lines), 4)

# ---- 原件节：tests/test_run_tests_fixture_html.py（符号后缀 __fixture_html）----
"""tests/test_run_tests_fixture_html.py — run_tests.py 夹具预检覆盖 .html 引用测试（任务 #719）。

背景（15:49 轮现网发现）：run_tests.py 的夹具预检只扫 tests/test_*.mjs
里的 .mjs 引用，#706 界面测试引用的 console-ui-706.html／console-v80.html
缺失时预检放行、套件跑到该文件才在顶层失败（本轮 tests-stubs 首跑
505 项 1 失败）。修法：预检扫描范围扩到 .html 引用（测试头注里点名的
同目录 html 文件、同目录读文件引用），缺失时报清文件名与引用测试。

全部用临时目录离线跑：不联网、不读令牌、不动真实仓库。

任务 #726（17:49 轮新版预检报 12 个缺失、套件未启动，全是误报）：
在 #719 的 6 项基础上加 8 项回归——①注释里的 .html 只是更长点分名
的前缀（.html.b64/.html.dec）或路径里的一段（/tmp/xxx-mut.html、
"tools.mjs / board.html"）时不算引用；②删掉规则③（引号裸 .html
不在读文件上下文时不算引用，如扩展名表里的 "a.html"）；③同一解析
器的候选数组（如 [console-v82.html, console-ui-712.html]）成一组，
任一存在即通过；④只写文件的行（writeFileSync 往临时目录建桩）
不算引用。#706 原案仍要拦（见 test_missing_html_blocks_suite_within_5s）。

跑法（仓库根目录）：
    python3 -m unittest discover -s tests -p test_run_tests_fixture_html.py
或随 run_tests.py 的 python 套件合跑。
跑基线对照：TEST_RUN_TESTS_SRC=<基线 run_tests.py 路径> \
    python3 -m unittest discover -s tests -p test_run_tests_fixture_html.py
（默认测同目录上一级的 run_tests.py；基线无 .html 扫描，至少 3 项失败，
见末尾“基线对照结果”。）
"""

import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE__fixture_html = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get("TEST_RUN_TESTS_SRC",
                     os.path.join(HERE__fixture_html, "..", "run_tests.py"))

spec = importlib.util.spec_from_file_location("run_tests_under_test", SRC)
run_tests__fixture_html = importlib.util.module_from_spec(spec)
spec.loader.exec_module(run_tests__fixture_html)

# #706 界面测试的形状：头注点名同目录两个 html 夹具，代码里同目录读文件。
TEST_706 = (
    "// test_console_ui_706.mjs — #706 界面测试"
    "（夹具：同目录 console-ui-706.html、console-v80.html）。\n"
    'import test from "node:test";\n'
    'import assert from "node:assert/strict";\n'
    'import fs from "node:fs";\n'
    'import path from "node:path";\n'
    'import { fileURLToPath } from "node:url";\n'
    'const HERE = path.dirname(fileURLToPath(import.meta.url));\n'
    'const ui = fs.readFileSync(path.join(HERE, "console-ui-706.html"), "utf8");\n'
    'const v80 = fs.readFileSync(path.join(HERE, "console-v80.html"), "utf8");\n'
    'test("ui html contains title", () => { assert.match(ui, /<title>/); });\n'
    'test("v80 html contains title", () => { assert.match(v80, /<title>/); });\n'
)

TEST_OK = (
    'import test from "node:test";\n'
    'test("ok", () => {});\n'
)

HTML_DOC = "<!doctype html><html><head><title>t</title></head><body>x</body></html>\n"


def _write__fixture_html(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


class FixtureHtmlTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="task-719-fixture-html-")
        self.root = self.tmp

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _repo(self, with_ui=True, with_v80=True, extra_tests=None):
        """最小仓库根：#706 形状的测试 + html 夹具（按需缺失）。"""
        _write__fixture_html(os.path.join(self.root, "tests", "test_console_ui_706.mjs"),
               TEST_706)
        _write__fixture_html(os.path.join(self.root, "tests", "test_ok.mjs"), TEST_OK)
        if with_ui:
            _write__fixture_html(os.path.join(self.root, "tests", "console-ui-706.html"),
                   HTML_DOC)
        if with_v80:
            _write__fixture_html(os.path.join(self.root, "tests", "console-v80.html"),
                   HTML_DOC)
        for name, content in (extra_tests or {}).items():
            _write__fixture_html(os.path.join(self.root, "tests", name), content)

    def test_header_comment_html_missing_reported(self):
        """头注点名的 html 缺失即报：文件名、引用测试与引用行齐全。"""
        self._repo(with_ui=False)
        problems = run_tests__fixture_html.check_fixtures(self.root)
        self.assertEqual(len(problems), 1, problems)
        p = problems[0]
        self.assertEqual(p["kind"], "missing")
        self.assertIn("console-ui-706.html", p["message"])
        self.assertIn("test_console_ui_706.mjs", p["message"])
        self.assertEqual(p["test_file"], "tests/test_console_ui_706.mjs")
        self.assertEqual(p["line"], 1)

    def test_code_reference_html_missing_reported(self):
        """代码同目录读文件的 html 缺失也报（头注不点名时仍能检出）。"""
        self._repo(with_ui=True, with_v80=True, extra_tests={
            "test_code_ref.mjs": (
                'import test from "node:test";\n'
                'import fs from "node:fs";\n'
                'const v = fs.readFileSync("console-extra.html", "utf8");\n'
                'test("ok", () => {});\n')})
        problems = run_tests__fixture_html.check_fixtures(self.root)
        missing = [p for p in problems
                   if "console-extra.html" in p["message"]]
        self.assertEqual(len(missing), 1, problems)
        self.assertIn("test_code_ref.mjs", missing[0]["message"])

    def test_fixtures_present_passes(self):
        """夹具齐全时预检放行（不误拦正常跑）。"""
        self._repo()
        self.assertEqual(run_tests__fixture_html.check_fixtures(self.root), [])

    def test_non_fixture_html_ignored(self):
        """非夹具 .html 不误报：URL、内联 HTML 片段、import 行。"""
        self._repo(extra_tests={
            "test_noise.mjs": (
                'import test from "node:test";\n'
                '// 参见 https://example.com/page.html 的说明。\n'
                'const s = \'<a href="other.html">x</a>\';\n'
                'test("ok", () => {});\n')})
        self.assertEqual(run_tests__fixture_html.check_fixtures(self.root), [])

    def test_missing_html_blocks_suite_within_5s(self):
        """端到端：删掉 console-ui-706.html 后跑 run_tests.py，预检即报
        缺失、套件未启动（退出码 2，无摘要写出）；补回后全套通过。"""
        self._repo(with_ui=False)
        summary = os.path.join(self.tmp, "summary.jsonl")
        proc = subprocess.run(
            [sys.executable, SRC, "--only", "tests-stubs",
             "--root", self.root, "--summary", summary],
            capture_output=True, text=True, timeout=60)
        self.assertEqual(proc.returncode, 2, proc.stdout + proc.stderr)
        self.assertIn("console-ui-706.html", proc.stderr)
        self.assertIn("test_console_ui_706.mjs", proc.stderr)
        self.assertIn("套件未启动", proc.stderr)
        self.assertFalse(os.path.exists(summary))
        # 补回后全套通过。
        _write__fixture_html(os.path.join(self.root, "tests", "console-ui-706.html"),
               HTML_DOC)
        proc = subprocess.run(
            [sys.executable, SRC, "--only", "tests-stubs",
             "--root", self.root, "--summary", summary],
            capture_output=True, text=True, timeout=60)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        with open(summary, encoding="utf-8") as f:
            lines = [json.loads(x) for x in f if x.strip()]
        self.assertEqual(len(lines), 1)
        self.assertEqual(lines[0]["suite"], "tests-stubs")
        self.assertEqual(lines[0]["failed"], 0)

    # —— 任务 #726 回归（17:49 轮 12 个误报，三类） ——
    # 每项在修后版全过、在 #719 基线至少 3 项失败（见末尾基线对照）。

    def test_726_b64_suffix_in_comment_not_a_reference(self):
        """#726①：注释里 .html 只是 .b64 交付件的前缀时不算引用。"""
        self._repo(extra_tests={
            "test_b64_note.mjs": (
                "// 测交付件 console-ui-701.html.b64 解码后的真实代码。\n"
                'import test from "node:test";\n'
                'test("ok", () => {});\n')})
        self.assertEqual(run_tests__fixture_html.check_fixtures(self.root), [])

    def test_726_dec_suffix_in_comment_not_a_reference(self):
        """#726①：注释里 .html 只是 .dec 基线的前缀时不算引用。"""
        self._repo(extra_tests={
            "test_dec_note.mjs": (
                "// 依赖：基线 server.mjs.dec 与 console-v36.html.dec。\n"
                'import test from "node:test";\n'
                'test("ok", () => {});\n')})
        self.assertEqual(run_tests__fixture_html.check_fixtures(self.root), [])

    def test_726_path_segment_in_comment_not_a_reference(self):
        """#726①：注释里 .html 只是路径里的一段时不算引用
        （/tmp/xxx-mut.html、"tools.mjs / board.html" 里的 board.html）。"""
        self._repo(extra_tests={
            "test_path_note.mjs": (
                "// 改坏验证：CONSOLE_V36_HTML=/tmp/xxx-mut.html node --test x.mjs\n"
                "// 最小 tools.mjs / board.html 桩——/api/events 路由不走 MCP 工具层\n"
                'import test from "node:test";\n'
                'test("ok", () => {});\n')})
        self.assertEqual(run_tests__fixture_html.check_fixtures(self.root), [])

    def test_726_quoted_bare_html_without_file_access_not_a_reference(self):
        """#726②：引号里不在读文件上下文的裸 .html 字符串不算引用
        （扩展名表里的 "a.html"）。"""
        self._repo(extra_tests={
            "test_ext_list.mjs": (
                'import test from "node:test";\n'
                'const exts = ["a.txt", "a.md", "a.py", "a.js", "a.mjs",'
                ' "a.json", "a.html"];\n'
                'test("ok", () => { for (const n of exts) { void n; } });\n')})
        self.assertEqual(run_tests__fixture_html.check_fixtures(self.root), [])

    def test_726_candidate_array_one_present_passes(self):
        """#726③：同一解析器的候选数组二选一，任一存在即通过。"""
        self._repo(extra_tests={
            "test_candidates.mjs": (
                'import test from "node:test";\n'
                'import fs from "node:fs";\n'
                'import path from "node:path";\n'
                'const HERE = ".";\n'
                'function resolveUiSource() {\n'
                '  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;\n'
                '  for (const cand of [\n'
                '    path.join(HERE, "..", "console-v82.html"),\n'
                '    path.join(HERE, "console-ui-712.html"),\n'
                '  ]) {\n'
                '    if (fs.existsSync(cand)) return cand;\n'
                '  }\n'
                '  throw new Error("console-ui-712.html not found");\n'
                '}\n'
                'test("ok", () => { void resolveUiSource; });\n')})
        _write__fixture_html(os.path.join(self.root, "console-v82.html"), HTML_DOC)
        self.assertEqual(run_tests__fixture_html.check_fixtures(self.root), [])

    def test_726_candidate_array_header_plus_array_one_present_passes(self):
        """#726③真实形状：头注点名 console-ui-712.html、解析器候选数组
        [console-v82.html, console-ui-712.html]，仓库根有 console-v82.html
        即通过（头注点名并入同一候选组，不再当必填）。"""
        self._repo(extra_tests={
            "test_candidates_real.mjs": (
                "// 基线 console-v81.html -> 改后 console-ui-712.html。\n"
                'import test from "node:test";\n'
                'import fs from "node:fs";\n'
                'import path from "node:path";\n'
                'const HERE = ".";\n'
                'function resolveUiSource() {\n'
                '  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;\n'
                '  for (const cand of [\n'
                '    path.join(HERE, "..", "console-v82.html"),\n'
                '    path.join(HERE, "console-ui-712.html"),\n'
                '  ]) {\n'
                '    if (fs.existsSync(cand)) return cand;\n'
                '  }\n'
                '  throw new Error("console-ui-712.html not found");\n'
                '}\n'
                'test("ok", () => { void resolveUiSource; });\n')})
        _write__fixture_html(os.path.join(self.root, "console-v82.html"), HTML_DOC)
        _write__fixture_html(os.path.join(self.root, "console-v81.html"), HTML_DOC)
        self.assertEqual(run_tests__fixture_html.check_fixtures(self.root), [])

    def test_726_candidate_array_all_missing_reports_one_problem(self):
        """#726③：候选数组全部缺失时只报一条，列出全部候选。"""
        self._repo(extra_tests={
            "test_candidates.mjs": (
                'import test from "node:test";\n'
                'import fs from "node:fs";\n'
                'import path from "node:path";\n'
                'const HERE = ".";\n'
                'function resolveUiSource() {\n'
                '  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;\n'
                '  for (const cand of [\n'
                '    path.join(HERE, "..", "console-v82.html"),\n'
                '    path.join(HERE, "console-ui-712.html"),\n'
                '  ]) {\n'
                '    if (fs.existsSync(cand)) return cand;\n'
                '  }\n'
                '  throw new Error("console-ui-712.html not found");\n'
                '}\n'
                'test("ok", () => { void resolveUiSource; });\n')})
        problems = run_tests__fixture_html.check_fixtures(self.root)
        self.assertEqual(len(problems), 1, problems)
        self.assertIn("console-v82.html", problems[0]["message"])
        self.assertIn("console-ui-712.html", problems[0]["message"])

    def test_726_write_only_line_not_a_reference(self):
        """#726④：只写文件的行往临时目录建桩（如 board.html）不算引用。"""
        self._repo(extra_tests={
            "test_write_stub.mjs": (
                'import test from "node:test";\n'
                'import fs from "node:fs";\n'
                'import path from "node:path";\n'
                'import os from "node:os";\n'
                'const hdir = fs.mkdtempSync(path.join(os.tmpdir(), "x-"));\n'
                'fs.writeFileSync(path.join(hdir, \'board.html\'),'
                ' "<!doctype html><title>stub</title>");\n'
                'test("ok", () => { void hdir; });\n')})
        self.assertEqual(run_tests__fixture_html.check_fixtures(self.root), [])

    def test_mjs_precheck_still_works(self):
        """回归：.mjs 夹具预检不受影响（缺失 server-v99x.mjs 仍报）。"""
        self._repo(extra_tests={
            "test_mjs_ref.mjs": (
                'import test from "node:test";\n'
                'import path from "node:path";\n'
                'const HERE = ".";\n'
                'const s = path.join(HERE, "..", "server-v99x.mjs");\n'
                'test("dummy", () => {});\n')})
        problems = run_tests__fixture_html.check_fixtures(self.root)
        missing = [p for p in problems if "server-v99x.mjs" in p["message"]]
        self.assertEqual(len(missing), 1, problems)




# —— 基线对照结果 ——
# 新版（run_tests.py，任务 #726）：14 项全过。
# #719 基线（TEST_RUN_TESTS_SRC=<任务目录>/run_tests-719.py）：
#   8 项失败——全部 8 项 #726 回归项（.b64 前缀、.dec 前缀、路径里
#   的一段、引号裸 .html、候选数组二选一、头注+候选数组真实形状、
#   候选全缺失只报一条、只写文件行），其余 6 项 #719 原项通过。
#   ≥3 项失败，检出误拦成立。
# 更早的 #719 前基线（无 .html 扫描）另有 3 项失败（头注点名 html
# 缺失未报、代码引用 html 缺失未报、缺失 html 未能拦住套件——基线
# 跑到测试文件才在顶层失败），其余 3 项通过。

# ---- 原件节：tests/test_run_tests_summary_title_733.py（符号后缀 __summary_title_733）----
"""test_run_tests_summary_title_733.py — 任务 #733 合跑汇总标题如实反映排除项。

覆盖：
  挂住的桩测试文件超时时合跑标题含排除数（如 '1/2（1 项超时未计入）'，
  不得仍写 '1/1'）；正常全过时标题与总数一致；标题只读，不改计数口径
  （total/passed 仍只汇总已完成文件）；标题写进摘要行与打印行。
只用标准库；挂住的桩测试文件用人为挂住的桩（sleep 循环 /
永不 resolve 的 Promise），临时目录离线跑，不联网、不读令牌、
不写真实 tests/run-summary.jsonl（摘要写进临时目录）。
超时一律用 3 秒短值（node --test 单文件启动约 0.3 秒，合跑负载下可超
1 秒，1 秒会误杀正常文件；挂住的桩永不 resolve，3 秒仍能区分），
全文件约 8 秒跑完。
运行：python3 -m unittest tests.test_run_tests_summary_title_733 -v
（在仓库根目录下）或
python3 -m unittest discover -s tests -p 'test_run_tests_summary_title_733.py'。
共 5 项。
"""

import importlib.util
import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

HERE__summary_title_733 = Path(__file__).resolve().parent
WORK__summary_title_733 = HERE__summary_title_733.parent


def _load_run_tests__summary_title_733():
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", WORK__summary_title_733 / "run_tests.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


run_tests__summary_title_733 = _load_run_tests__summary_title_733()

SHORT_TIMEOUT__summary_title_733 = 3.0  # 短超时：挂住的桩永不 resolve，3 秒仍能区分；
# 1 秒在合跑负载下不够（node --test 单文件启动可超 1 秒，正常文件
# 也被误杀，2026-12-09 22:49 轮全套里本测试因此红过一次；
# 同款修法见 19:49 轮缺陷「测试时序偶发」）。

# 挂住的 node 桩：永不 resolve 的测试，node --test 会一直等它。
HANG_MJS__summary_title_733 = ("import { test } from 'node:test';\n"
            "test('hang', async () => {\n"
            "  await new Promise(() => {});\n"
            "});\n")
OK_MJS__summary_title_733 = ("import { test } from 'node:test';\n"
          "test('ok', () => {});\n")
# 挂住的 Python 桩：sleep 循环。
HANG_PY__summary_title_733 = ("import time\n"
           "import unittest\n"
           "\n"
           "\n"
           "class TestHang(unittest.TestCase):\n"
           "    def test_hang(self):\n"
           "        while True:\n"
           "            time.sleep(30)\n")
OK_PY__summary_title_733 = ("import unittest\n"
         "\n"
         "\n"
         "class TestOk(unittest.TestCase):\n"
         "    def test_ok(self):\n"
         "        self.assertTrue(True)\n")


class _TempRepo__summary_title_733(unittest.TestCase):
    """临时仓库：tests/ 与 verify/ 齐全，摘要写临时目录。"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / "tests").mkdir()
        (self.root / "verify").mkdir()
        self.summary = str(self.root / "run-summary.jsonl")

    def tearDown(self):
        self.tmp.cleanup()

    def _write(self, rel, text):
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path

    def _read_lines(self):
        with open(self.summary, encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]


class TestSummaryTitle733(_TempRepo__summary_title_733):
    def test_stubs_timeout_title_marks_excluded(self):
        # 验收 ①：人为挂住的桩测试文件超时，合跑标题含排除数
        # '1/2（1 项超时未计入）'，不得仍写 '1/1'；计数口径不变
        # （total/passed 仍只汇总已完成文件），超时不判整轮失败。
        self._write("tests/test_hang.mjs", HANG_MJS__summary_title_733)
        self._write("tests/test_ok.mjs", OK_MJS__summary_title_733)
        code = run_tests__summary_title_733.run_all(
            ["tests-stubs"], str(self.root), self.summary,
            timeout=60, file_timeout=SHORT_TIMEOUT__summary_title_733)
        self.assertEqual(code, 0)
        lines = self._read_lines()
        self.assertEqual(len(lines), 1)
        record = lines[0]
        self.assertEqual(record["title"], "1/2（1 项超时未计入）")
        self.assertEqual(record["total"], 1)
        self.assertEqual(record["passed"], 1)
        self.assertEqual(record["failed"], 0)
        self.assertEqual(record["exit_code"], 0)
        self.assertEqual(len(record.get("timed_out_files", [])), 1)
        self.assertEqual(record["timed_out_files"][0]["file"],
                         "test_hang.mjs")

    def test_python_timeout_title_marks_excluded(self):
        # 同法覆盖 python 层：挂住的 .py 超时，标题同样含排除数。
        self._write("tests/test_hang.py", HANG_PY__summary_title_733)
        self._write("tests/test_ok.py", OK_PY__summary_title_733)
        code = run_tests__summary_title_733.run_all(
            ["python"], str(self.root), self.summary,
            timeout=60, file_timeout=SHORT_TIMEOUT__summary_title_733)
        self.assertEqual(code, 0)
        lines = self._read_lines()
        self.assertEqual(len(lines), 1)
        record = lines[0]
        self.assertEqual(record["title"], "1/2（1 项超时未计入）")
        self.assertEqual(record["total"], 1)
        self.assertEqual(record["passed"], 1)
        self.assertEqual(len(record.get("timed_out_files", [])), 1)
        self.assertEqual(record["timed_out_files"][0]["file"],
                         "test_hang.py")

    def test_normal_title_matches_total(self):
        # 验收 ②：正常全过时标题与总数一致（'1/1'），无
        # timed_out_files 字段、无排除标注。
        self._write("tests/test_ok.mjs", OK_MJS__summary_title_733)
        self._write("tests/test_ok.py", OK_PY__summary_title_733)
        self._write("verify/test_ok.mjs", OK_MJS__summary_title_733)
        code = run_tests__summary_title_733.run_all(
            ["python", "node-verify", "tests-stubs"],
            str(self.root), self.summary,
            timeout=60, file_timeout=SHORT_TIMEOUT__summary_title_733)
        self.assertEqual(code, 0)
        lines = self._read_lines()
        self.assertEqual(len(lines), 3)
        for record in lines:
            self.assertEqual(record["title"], "1/1")
            self.assertEqual(record["total"], 1)
            self.assertEqual(record["passed"], 1)
            self.assertEqual(record["failed"], 0)
            self.assertNotIn("timed_out_files", record)

    def test_title_helper_examples(self):
        # 标题拼法单测：无超时 '552/552'；9 项超时时分母含排除数
        # '552/561（9 项超时未计入）'；全超时时 '0/1（1 项超时未计入）'。
        self.assertEqual(
            run_tests__summary_title_733.summary_title(
                {"total": 552, "passed": 552}), "552/552")
        self.assertEqual(
            run_tests__summary_title_733.summary_title(
                {"total": 552, "passed": 552,
                 "timed_out_files": [
                     {"file": "test_%d.mjs" % i} for i in range(9)]}),
            "552/561（9 项超时未计入）")
        self.assertEqual(
            run_tests__summary_title_733.summary_title(
                {"total": 0, "passed": 0,
                 "timed_out_files": [{"file": "test_hang.mjs"}]}),
            "0/1（1 项超时未计入）")

    def test_title_in_printed_line(self):
        # 打印行同样带标题：run_all 打出的 'run_tests: {...}' 行里
        # title 字段与摘要行一致，含排除数。
        self._write("tests/test_hang.mjs", HANG_MJS__summary_title_733)
        self._write("tests/test_ok.mjs", OK_MJS__summary_title_733)
        buf = io.StringIO()
        with redirect_stdout(buf):
            code = run_tests__summary_title_733.run_all(
                ["tests-stubs"], str(self.root), self.summary,
                timeout=60, file_timeout=SHORT_TIMEOUT__summary_title_733)
        self.assertEqual(code, 0)
        printed = [json.loads(line[len("run_tests: "):])
                   for line in buf.getvalue().splitlines()
                   if line.startswith("run_tests: {")]
        self.assertEqual(len(printed), 1)
        self.assertEqual(printed[0]["title"], "1/2（1 项超时未计入）")
        self.assertEqual(printed[0], self._read_lines()[0])

# ========================================================================
# 【系统（真实子进程超时/逐文件检测/有界并发端到端）】
# ========================================================================

# ---- 原件节：tests/test_run_tests_timeout.py（符号后缀 __timeout）----
"""test_run_tests_timeout.py — 任务 #607 run_tests.py 单套超时保护的桩测试。

覆盖：超时记失败行、超时后后续套件照跑、超时码非 0（124）、
正常套件不受影响；另覆配置解析（--timeout / RUN_TESTS_TIMEOUT /
默认 900）与忽略 SIGTERM 的进程最终被 kill；另覆 tests-stubs
命令展开（任务 #607 追加修法：build_command 须把 tests/test_*.mjs
展开逐个传给 node --test，不得传裸目录）。
只用标准库；挂住的命令用 sys.executable -c 'time.sleep(30)' 打桩，
不跑真实全套、不联网、不读令牌、不写真实 tests/run-summary.jsonl
（摘要写进临时目录）。超时一律用 0.2 秒短值，全文件约 2 秒跑完。
运行：python3 tests/test_run_tests_timeout.py（在仓库根目录下）
或 python3 -m unittest discover -s tests -p 'test_run_tests_timeout.py'。
共 9 项。
"""

import importlib.util
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE__timeout = Path(__file__).resolve().parent
WORK__timeout = HERE__timeout.parent


def _load_run_tests__timeout():
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", WORK__timeout / "run_tests.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


run_tests__timeout = _load_run_tests__timeout()

# 挂住的桩命令：睡 30 秒，远超测试用的 0.2 秒超时。
HANG_CMD = [sys.executable, "-c", "import time; time.sleep(30)"]
# 忽略 SIGTERM 的桩命令：terminate 杀不掉，必须等宽限期后 kill。
IGNORE_TERM_CMD = [sys.executable, "-c",
                   "import signal, time; "
                   "signal.signal(signal.SIGTERM, signal.SIG_IGN); "
                   "time.sleep(30)"]
# 正常小命令：打印一段 node --test TAP 式计数行。
NODE_OK_CMD = [sys.executable, "-c",
               "print('# tests 4'); print('# pass 4'); "
               "print('# fail 0'); print('# skipped 0')"]

SHORT_TIMEOUT__timeout = 0.2


class TestTimeoutMechanics(unittest.TestCase):
    def test_timeout_returns_124_and_marks_output(self):
        # 超时记失败：退出码 124，输出带 timeout 标记，耗时约等于超时。
        code, output, elapsed = run_tests__timeout.run_command(
            HANG_CMD, os.getcwd(), timeout=SHORT_TIMEOUT__timeout)
        self.assertEqual(code, run_tests__timeout.TIMEOUT_EXIT_CODE)
        self.assertEqual(code, 124)
        self.assertIn("timed out", output)
        self.assertGreaterEqual(elapsed, SHORT_TIMEOUT__timeout)
        self.assertLess(elapsed, 15)

    def test_sigterm_ignored_process_is_killed(self):
        # 忽略 SIGTERM 的进程：terminate 后等宽限期，最终被 kill，
        # run_command 仍能返回，不会永远等下去。
        with mock.patch.object(run_tests__timeout, "TERMINATE_GRACE_SECONDS", 0.2):
            code, _output, elapsed = run_tests__timeout.run_command(
                IGNORE_TERM_CMD, os.getcwd(), timeout=SHORT_TIMEOUT__timeout)
        self.assertEqual(code, 124)
        self.assertLess(elapsed, 15)

    def test_normal_command_unaffected(self):
        # 正常套件不受影响：无超时与有超时（够长）行为完全一致。
        code_plain, out_plain, _ = run_tests__timeout.run_command(
            NODE_OK_CMD, os.getcwd())
        code_timed, out_timed, _ = run_tests__timeout.run_command(
            NODE_OK_CMD, os.getcwd(), timeout=30)
        self.assertEqual((code_plain, out_plain), (0, out_timed))
        self.assertEqual(code_timed, 0)
        counts = run_tests__timeout.parse_node_output(out_plain)
        self.assertEqual(counts, {"total": 4, "passed": 4,
                                  "failed": 0, "skipped": 0})


class TestTimeoutSummary(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.summary = os.path.join(self.tmp.name, "run-summary.jsonl")
        # node-verify 在 <root>/verify 工作目录下跑，须先建好
        # （与 #605 测试的 setUp 同理；命令层打桩，不真跑）。
        os.makedirs(os.path.join(self.tmp.name, "verify"), exist_ok=True)

    def tearDown(self):
        self.tmp.cleanup()

    def _read_lines(self):
        with open(self.summary, encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]

    def _hang_then_ok_commands(self, suite, root, file_filter=None):
        # python 套件挂住，node-verify 正常跑完（验证后续套件照跑）。
        if suite == "python":
            return HANG_CMD
        return NODE_OK_CMD

    def test_timeout_suite_records_failure_line(self):
        # 超时记一行失败摘要：exit_code 124，note 写 timeout、套件名、
        # 超时秒数；计数未知（保持 0）。
        with mock.patch.object(run_tests__timeout, "build_command",
                               lambda s, r, f=None: HANG_CMD):
            record, _output = run_tests__timeout.run_suite(
                "python", self.tmp.name, timeout=SHORT_TIMEOUT__timeout)
        self.assertEqual(record["exit_code"], 124)
        self.assertNotEqual(record["exit_code"], 0)
        self.assertIn("timeout", record.get("note", ""))
        self.assertIn("python", record.get("note", ""))
        self.assertIn("0.2", record.get("note", ""))
        self.assertEqual(record["total"], 0)
        self.assertEqual(record["failed"], 0)

    def test_timeout_does_not_block_later_suites(self):
        # 超时不阻塞后续套件：python 超时后 node-verify 照跑、照记行、
        # 计数正常解析。套件超时用 1.0 秒（不用 0.2 秒：合跑负载下
        # python -c 启动可超 0.2 秒，node-verify 腿被误判 124；
        # 2026-12-09 19:49 轮修，HANG_CMD 睡 30 秒仍会被杀）。
        with mock.patch.object(run_tests__timeout, "build_command",
                               self._hang_then_ok_commands):
            code = run_tests__timeout.run_all(
                ["python", "node-verify"], self.tmp.name, self.summary,
                timeout=1.0)
        self.assertNotEqual(code, 0)
        lines = self._read_lines()
        self.assertEqual([r["suite"] for r in lines],
                         ["python", "node-verify"])
        self.assertEqual(lines[0]["exit_code"], 124)
        self.assertIn("timeout", lines[0].get("note", ""))
        self.assertEqual(lines[1]["exit_code"], 0)
        self.assertEqual(lines[1]["total"], 4)
        self.assertEqual(lines[1]["passed"], 4)

    def test_timeout_aggregate_exit_code_nonzero(self):
        # 汇总退出码非 0：单套超时即拉垮汇总。
        with mock.patch.object(run_tests__timeout, "build_command",
                               lambda s, r, f=None: HANG_CMD):
            code = run_tests__timeout.run_all(
                ["python"], self.tmp.name, self.summary,
                timeout=SHORT_TIMEOUT__timeout)
        self.assertNotEqual(code, 0)
        (record,) = self._read_lines()
        self.assertEqual(record["exit_code"], 124)


class TestTimeoutConfig(unittest.TestCase):
    def test_resolve_timeout_precedence(self):
        # 配置解析：命令行 > 环境变量 > 默认 900；非法环境变量回默认。
        self.assertEqual(run_tests__timeout.resolve_timeout(), 900)
        self.assertEqual(run_tests__timeout.resolve_timeout(60), 60)
        with mock.patch.dict(os.environ,
                             {"RUN_TESTS_TIMEOUT": "120"}):
            self.assertEqual(run_tests__timeout.resolve_timeout(), 120.0)
        with mock.patch.dict(os.environ,
                             {"RUN_TESTS_TIMEOUT": "120"}):
            self.assertEqual(run_tests__timeout.resolve_timeout(30), 30)
        with mock.patch.dict(os.environ,
                             {"RUN_TESTS_TIMEOUT": "not-a-number"}):
            self.assertEqual(run_tests__timeout.resolve_timeout(), 900)


class TestStubsCommandExpansion(unittest.TestCase):
    """tests-stubs 命令展开回归（任务 #607 追加修法）。

    旧版 build_command 对 tests-stubs 返回 ["node", "--test",
    <tests 目录>]，Node 24.22.1 下把目录当模块加载，直接报
    Cannot find module（tests-stubs 摘要 total 1、failed 1）。
    修法后须把 tests/test_*.mjs 展开、排序后逐个传给 node --test，
    与 node-verify 同法；--file 子集路径保持现有行为。
    """

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        tests_dir = os.path.join(self.tmp.name, "tests")
        os.makedirs(tests_dir, exist_ok=True)
        for name in ("test_b.mjs", "test_a.mjs"):
            Path(tests_dir, name).write_text(
                "import { test } from 'node:test';\n"
                "test('stub', () => {});\n", encoding="utf-8")
        # 非 test_*.mjs 不得被展开进命令。
        Path(tests_dir, "helper.mjs").write_text(
            "export const x = 1;\n", encoding="utf-8")
        Path(tests_dir, "test_x.py").write_text(
            "import unittest\n", encoding="utf-8")

    def tearDown(self):
        self.tmp.cleanup()

    def test_stubs_command_expands_test_files_not_directory(self):
        # 回归断言：命令含排序后的 test_*.mjs 文件，不含裸目录。
        cmd = run_tests__timeout.build_command("tests-stubs", self.tmp.name)
        self.assertEqual(cmd[:2], ["node", "--test"])
        files = cmd[2:]
        self.assertEqual(
            files,
            [os.path.join(self.tmp.name, "tests", "test_a.mjs"),
             os.path.join(self.tmp.name, "tests", "test_b.mjs")])
        for entry in files:
            self.assertTrue(entry.endswith(".mjs"))
            self.assertTrue(
                os.path.basename(entry).startswith("test_"))
            self.assertTrue(os.path.isfile(entry))
        self.assertNotIn(
            os.path.join(self.tmp.name, "tests"), files)

    def test_stubs_file_subset_unchanged(self):
        # --file 子集路径保持现有行为：只跑指定文件。
        cmd = run_tests__timeout.build_command(
            "tests-stubs", self.tmp.name, "test_a.mjs")
        self.assertEqual(
            cmd, ["node", "--test",
                  os.path.join(self.tmp.name, "tests", "test_a.mjs")])
        self.assertIsNone(run_tests__timeout.build_command(
            "tests-stubs", self.tmp.name, "test_x.py"))

# ---- 原件节：tests/test_run_tests_timeout_detection.py（符号后缀 __timeout_detection）----
"""test_run_tests_timeout_detection.py — 任务 #651 单文件超时检测的桩测试。

覆盖（与 tests/test_run_tests_timeout.py 的单套超时口径不重叠，
不要重名、不要覆盖它）：
  超时杀文件、摘要列出超时文件名、其余文件与后续套件继续跑、
  正常跑无影响、无用例文件不判失败、整套 deadline 耗尽仍按
  #607 旧行为。
只用标准库；挂住的桩测试文件用人为挂住的桩（sleep 循环 /
永不 resolve 的 Promise），临时目录离线跑，不联网、不读令牌、
不写真实 tests/run-summary.jsonl（摘要写进临时目录）。
超时一律用 3 秒短值（node --test 单文件启动约 0.3 秒，0.2 秒会
误杀正常文件；1 秒在全套合跑负载下曾误杀正常文件——2026-12-09
19:49 轮 test_stubs_timeout_kills_file_and_lists_it 在合跑里
total=0，单跑通过，改 3 秒留负载余量，挂住的桩仍会被杀），
全文件约 20 秒跑完。
运行：python3 -m unittest tests.test_run_tests_timeout_detection -v
（在仓库根目录下）或
python3 -m unittest discover -s tests -p 'test_run_tests_timeout_detection.py'。
共 8 项（总管 2026-12-08 18:49 轮补第 8 项：python 默认超时防回归）。
"""

import importlib.util
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

HERE__timeout_detection = Path(__file__).resolve().parent
WORK__timeout_detection = HERE__timeout_detection.parent


def _load_run_tests__timeout_detection():
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", WORK__timeout_detection / "run_tests.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


run_tests__timeout_detection = _load_run_tests__timeout_detection()

SHORT_TIMEOUT__timeout_detection = 3.0  # 短超时：node --test 单文件启动就要约 0.3 秒，
# 0.2 秒会把正常文件也误杀；1 秒在全套合跑负载下曾误杀正常文件
# （2026-12-09 19:49 轮），3 秒仍够快且留负载余量。

# 挂住的 node 桩：永不 resolve 的测试，node --test 会一直等它。
HANG_MJS__timeout_detection = ("import { test } from 'node:test';\n"
            "test('hang', async () => {\n"
            "  await new Promise(() => {});\n"
            "});\n")
OK_MJS__timeout_detection = ("import { test } from 'node:test';\n"
          "test('ok', () => {});\n")
# 挂住的 Python 桩：sleep 循环。
HANG_PY__timeout_detection = ("import time\n"
           "import unittest\n"
           "\n"
           "\n"
           "class TestHang(unittest.TestCase):\n"
           "    def test_hang(self):\n"
           "        while True:\n"
           "            time.sleep(30)\n")
OK_PY__timeout_detection = ("import unittest\n"
         "\n"
         "\n"
         "class TestOk(unittest.TestCase):\n"
         "    def test_ok(self):\n"
         "        self.assertTrue(True)\n")


class _TempRepo__timeout_detection(unittest.TestCase):
    """临时仓库：tests/ 与 verify/ 齐全，摘要写临时目录。"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / "tests").mkdir()
        (self.root / "verify").mkdir()
        self.summary = str(self.root / "run-summary.jsonl")

    def tearDown(self):
        self.tmp.cleanup()

    def _write(self, rel, text):
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path

    def _read_lines(self):
        with open(self.summary, encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]


class TestPerFileTimeoutDetection(_TempRepo__timeout_detection):
    def test_stubs_timeout_kills_file_and_lists_it(self):
        # 超时杀文件：挂住的 .mjs 被杀，摘要 timed_out_files 列出
        # 文件名、超时秒数与最后输出行；不计入 failed、不影响退出码。
        self._write("tests/test_hang.mjs", HANG_MJS__timeout_detection)
        self._write("tests/test_ok.mjs", OK_MJS__timeout_detection)
        record, output = run_tests__timeout_detection.run_suite(
            "tests-stubs", str(self.root),
            timeout=60, file_timeout=SHORT_TIMEOUT__timeout_detection)
        self.assertEqual(record["exit_code"], 0)
        self.assertEqual(record["failed"], 0)
        self.assertEqual(record["total"], 1)
        self.assertEqual(record["passed"], 1)
        timed_out = record.get("timed_out_files")
        self.assertEqual(len(timed_out), 1)
        self.assertEqual(timed_out[0]["file"], "test_hang.mjs")
        self.assertEqual(timed_out[0]["timeout_seconds"], SHORT_TIMEOUT__timeout_detection)
        self.assertIsInstance(timed_out[0]["last_output_lines"], list)
        self.assertIn("timed out", output)

    def test_python_timeout_kills_file_and_continues(self):
        # Python 层同法：挂住的 .py 被杀、列入摘要，其余文件照跑。
        self._write("tests/test_hang.py", HANG_PY__timeout_detection)
        self._write("tests/test_ok.py", OK_PY__timeout_detection)
        record, _output = run_tests__timeout_detection.run_suite(
            "python", str(self.root),
            timeout=60, file_timeout=SHORT_TIMEOUT__timeout_detection)
        self.assertEqual(record["exit_code"], 0)
        self.assertEqual(record["failed"], 0)
        self.assertEqual(record["total"], 1)
        self.assertEqual(record["passed"], 1)
        timed_out = record.get("timed_out_files")
        self.assertEqual(len(timed_out), 1)
        self.assertEqual(timed_out[0]["file"], "test_hang.py")
        self.assertEqual(timed_out[0]["timeout_seconds"], SHORT_TIMEOUT__timeout_detection)

    def test_timeout_does_not_block_later_suites(self):
        # 超时不阻塞后续套件：tests-stubs 有挂住文件，python 层照跑、
        # 照记行；汇总退出码仍为 0（超时不判整轮失败）。
        self._write("tests/test_hang.mjs", HANG_MJS__timeout_detection)
        self._write("tests/test_ok.mjs", OK_MJS__timeout_detection)
        self._write("tests/test_ok.py", OK_PY__timeout_detection)
        code = run_tests__timeout_detection.run_all(
            ["tests-stubs", "python"], str(self.root), self.summary,
            timeout=60, file_timeout=SHORT_TIMEOUT__timeout_detection)
        self.assertEqual(code, 0)
        lines = self._read_lines()
        self.assertEqual([r["suite"] for r in lines],
                         ["tests-stubs", "python"])
        self.assertEqual(lines[0]["exit_code"], 0)
        self.assertEqual(len(lines[0].get("timed_out_files", [])), 1)
        self.assertEqual(lines[0]["timed_out_files"][0]["file"],
                         "test_hang.mjs")
        self.assertEqual(lines[1]["exit_code"], 0)
        self.assertEqual(lines[1]["total"], 1)
        self.assertEqual(lines[1]["passed"], 1)

    def test_normal_run_unaffected(self):
        # 正常跑无影响：夹具齐全、没有挂住文件时三套全过，摘要无
        # timed_out_files 字段，计数与逐文件汇总一致。
        self._write("tests/test_ok.mjs", OK_MJS__timeout_detection)
        self._write("tests/test_ok.py", OK_PY__timeout_detection)
        self._write("verify/test_ok.mjs", OK_MJS__timeout_detection)
        code = run_tests__timeout_detection.run_all(
            ["python", "node-verify", "tests-stubs"],
            str(self.root), self.summary,
            timeout=60, file_timeout=SHORT_TIMEOUT__timeout_detection)
        self.assertEqual(code, 0)
        lines = self._read_lines()
        self.assertEqual(len(lines), 3)
        for record in lines:
            self.assertEqual(record["exit_code"], 0)
            self.assertEqual(record["total"], 1)
            self.assertEqual(record["passed"], 1)
            self.assertEqual(record["failed"], 0)
            self.assertNotIn("timed_out_files", record)

    def test_file_with_no_tests_does_not_fail_suite(self):
        # 无用例文件不判失败：只含现网脚本、无 TestCase 的 .py
        # 单跑时 "Ran 0 tests" 且退出码 5，计 0、不记 note、不影响
        # 套件退出码（回归：test_385_integration_system.py）。
        self._write("tests/test_live_script.py",
                    "# live script, no TestCase\nimport sys\n")
        self._write("tests/test_ok.py", OK_PY__timeout_detection)
        record, _output = run_tests__timeout_detection.run_suite(
            "python", str(self.root),
            timeout=60, file_timeout=SHORT_TIMEOUT__timeout_detection)
        self.assertEqual(record["exit_code"], 0)
        self.assertEqual(record["total"], 1)
        self.assertEqual(record["passed"], 1)
        self.assertNotIn("unparseable", record.get("note", ""))
        self.assertNotIn("timed_out_files", record)

    def test_suite_deadline_exhaustion_keeps_old_behavior(self):
        # 整套 deadline 耗尽仍按 #607 旧行为：exit 124、note 写
        # timeout、计数未知（0）、不阻塞后续套件；已收集的
        # timed_out_files 证据保留。
        self._write("tests/test_hang.mjs", HANG_MJS__timeout_detection)
        self._write("tests/test_ok.mjs", OK_MJS__timeout_detection)
        self._write("tests/test_ok.py", OK_PY__timeout_detection)

        def slow_but_finishes(cmd, cwd, timeout=None):
            # 桩：第一个文件假装跑满整套 deadline 才完成，第二个文件
            # 开始时剩余时间已耗尽，触发整套超时。
            time.sleep(0.3)
            return 0, "# tests 1\n# pass 1\n# fail 0\n# skipped 0\n", \
                0.3, False

        with mock.patch.object(run_tests__timeout_detection, "_run_command",
                               side_effect=slow_but_finishes):
            record, _output = run_tests__timeout_detection.run_suite(
                "tests-stubs", str(self.root),
                timeout=0.2, file_timeout=30)
        self.assertEqual(record["exit_code"], 124)
        self.assertIn("timeout", record.get("note", ""))
        self.assertIn("tests-stubs", record.get("note", ""))
        self.assertEqual(record["total"], 0)
        self.assertEqual(record["failed"], 0)

    def test_file_timeout_config(self):
        # 配置解析：命令行 > 环境变量 > 每层默认；非法环境变量回默认。
        self.assertEqual(
            run_tests__timeout_detection.resolve_file_timeout("node-verify"), 180)
        self.assertEqual(
            run_tests__timeout_detection.resolve_file_timeout("python"),
            run_tests__timeout_detection.DEFAULT_FILE_TIMEOUT_SECONDS["python"])
        self.assertEqual(
            run_tests__timeout_detection.resolve_file_timeout("tests-stubs"),
            run_tests__timeout_detection.DEFAULT_FILE_TIMEOUT_SECONDS["tests-stubs"])
        self.assertEqual(
            run_tests__timeout_detection.resolve_file_timeout("node-verify", 60), 60)
        with mock.patch.dict(os.environ,
                             {"RUN_TESTS_FILE_TIMEOUT": "120"}):
            self.assertEqual(
                run_tests__timeout_detection.resolve_file_timeout("node-verify"), 120.0)
        with mock.patch.dict(os.environ,
                             {"RUN_TESTS_FILE_TIMEOUT": "120"}):
            self.assertEqual(
                run_tests__timeout_detection.resolve_file_timeout("node-verify", 30), 30)
        with mock.patch.dict(os.environ,
                             {"RUN_TESTS_FILE_TIMEOUT": "not-a-number"}):
            self.assertEqual(
                run_tests__timeout_detection.resolve_file_timeout("node-verify"), 180)

    def test_python_default_timeout_covers_live_check_files(self):
        # 防回归（2026-12-08 18:49 轮总管补）：#651 的 python 默认
        # 60 秒是复刻仓库数字，真实仓库里 test_console_height_check.py
        # 单跑 79.6 秒、9 项，60 秒下被误杀、9 项静默漏计（摘要仍报
        # exit 0）。python 默认不得低于 120 秒。
        self.assertGreaterEqual(
            run_tests__timeout_detection.DEFAULT_FILE_TIMEOUT_SECONDS["python"], 120)

# ---- 原件节：tests/test_run_tests_bounded_parallel.py（符号后缀 __bounded_parallel）----
"""test_run_tests_bounded_parallel.py — 任务 #656 逐文件有界并发的桩测试。

覆盖（与 tests/test_run_tests_timeout_detection.py 的单文件超时口径
不重叠，不要重名、不要覆盖它）：
  文件确实并发跑、输出与计数仍按文件顺序汇总、workers=1 即串行、
  --workers / RUN_TESTS_WORKERS / 默认 4 的配置解析、并行下挂住文件
  仍被杀并列入摘要、整套 deadline 耗尽仍按 #607 旧行为、单文件超时
  默认值不变（每层 180 秒）。
只用标准库；并发用 mock.patch.object(run_tests, "_run_command")
打桩（记最大并发数、睡短觉），挂住的桩测试文件用人为挂住的桩
（永不 resolve 的 Promise），临时目录离线跑，不联网、不读令牌、
不写真实 tests/run-summary.jsonl（摘要写进临时目录）。
超时一律用 1 秒短值（并行挂住测试用 3 秒，见该测试注释），
全文件约 10 秒跑完。
运行：python3 -m unittest tests.test_run_tests_bounded_parallel -v
（在仓库根目录下）或
python3 -m unittest discover -s tests -p 'test_run_tests_bounded_parallel.py'。
共 9 项。
"""

import importlib.util
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

HERE__bounded_parallel = Path(__file__).resolve().parent
WORK__bounded_parallel = HERE__bounded_parallel.parent


def _load_run_tests__bounded_parallel():
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", WORK__bounded_parallel / "run_tests.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


run_tests__bounded_parallel = _load_run_tests__bounded_parallel()

SHORT_TIMEOUT__bounded_parallel = 1.0  # 短超时：node --test 单文件启动就要约 0.3 秒。

# 挂住的 node 桩：永不 resolve 的测试，node --test 会一直等它。
HANG_MJS__bounded_parallel = ("import { test } from 'node:test';\n"
            "test('hang', async () => {\n"
            "  await new Promise(() => {});\n"
            "});\n")
OK_MJS__bounded_parallel = ("import { test } from 'node:test';\n"
          "test('ok', () => {});\n")
# node --test TAP 式计数行：桩命令返回它，run_suite 按 node 口径汇总。
NODE_OK__bounded_parallel = "# tests 1\n# pass 1\n# fail 0\n# skipped 0\n"


class _TempRepo__bounded_parallel(unittest.TestCase):
    """临时仓库：tests/ 与 verify/ 齐全，摘要写临时目录。"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / "tests").mkdir()
        (self.root / "verify").mkdir()
        self.summary = str(self.root / "run-summary.jsonl")

    def tearDown(self):
        self.tmp.cleanup()

    def _write(self, rel, text):
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path

    def _read_lines(self):
        with open(self.summary, encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]


class _ConcurrencyProbe:
    """记 _run_command 桩的最大并发数与收到的超时值。"""

    def __init__(self, delay=0.3, barrier_size=None):
        self.delay = delay
        self.lock = threading.Lock()
        self.active = 0
        self.max_active = 0
        self.timeouts = []
        self.barrier = (threading.Barrier(barrier_size)
                        if barrier_size else None)

    def __call__(self, cmd, cwd, timeout=None):
        with self.lock:
            self.active += 1
            self.max_active = max(self.max_active, self.active)
            self.timeouts.append(timeout)
        try:
            if self.barrier is not None:
                self.barrier.wait(timeout=10)
            time.sleep(self.delay)
        finally:
            with self.lock:
                self.active -= 1
        name = os.path.basename(cmd[-1]) if cmd else "?"
        return 0, "# %s\n%s" % (name, NODE_OK__bounded_parallel), self.delay, False


class TestBoundedParallel(_TempRepo__bounded_parallel):
    def test_files_run_concurrently(self):
        # 文件确实并发跑：4 个文件、workers=4 时 4 个同时在跑
        # （Barrier 保证 4 个都到齐才继续），总耗时远小于串行 4 倍。
        for name in ("test_a.mjs", "test_b.mjs",
                     "test_c.mjs", "test_d.mjs"):
            self._write("tests/" + name, OK_MJS__bounded_parallel)
        probe = _ConcurrencyProbe(delay=0.3, barrier_size=4)
        with mock.patch.object(run_tests__bounded_parallel, "_run_command",
                               side_effect=probe):
            start = time.monotonic()
            record, _output = run_tests__bounded_parallel.run_suite(
                "tests-stubs", str(self.root),
                timeout=60, file_timeout=30, workers=4)
            elapsed = time.monotonic() - start
        self.assertEqual(probe.max_active, 4)
        self.assertEqual(record["total"], 4)
        self.assertEqual(record["passed"], 4)
        self.assertEqual(record["exit_code"], 0)
        # 串行要 1.2 秒，并行应在 0.9 秒内跑完。
        self.assertLess(elapsed, 0.9)

    def test_output_and_counts_stay_in_file_order(self):
        # 输出与计数仍按文件顺序汇总：后排文件先跑完也不乱序；
        # 失败用例名、首个非零退出码同样按文件顺序。
        for name in ("test_a.mjs", "test_b.mjs", "test_c.mjs"):
            self._write("tests/" + name, OK_MJS__bounded_parallel)

        def staggered(cmd, cwd, timeout=None):
            name = os.path.basename(cmd[-1])
            # 后排文件更快：若乱序汇总，输出顺序会是 c、b、a。
            time.sleep({"test_a.mjs": 0.3, "test_b.mjs": 0.15,
                        "test_c.mjs": 0.01}[name])
            code = 1 if name == "test_b.mjs" else 0
            return code, "# %s\n%s" % (name, NODE_OK__bounded_parallel), 0.1, False

        with mock.patch.object(run_tests__bounded_parallel, "_run_command",
                               side_effect=staggered):
            record, output = run_tests__bounded_parallel.run_suite(
                "tests-stubs", str(self.root),
                timeout=60, file_timeout=30, workers=4)
        self.assertEqual([output.index("# test_%s.mjs" % c)
                          for c in "abc"],
                         sorted(output.index("# test_%s.mjs" % c)
                                for c in "abc"))
        self.assertLess(output.index("# test_a.mjs"),
                        output.index("# test_b.mjs"))
        self.assertLess(output.index("# test_b.mjs"),
                        output.index("# test_c.mjs"))
        self.assertEqual(record["total"], 3)
        self.assertEqual(record["passed"], 3)
        self.assertEqual(record["exit_code"], 1)

    def test_workers_one_is_serial(self):
        # workers=1 即串行：同一时刻最多 1 个文件在跑，顺序与串行一致。
        for name in ("test_a.mjs", "test_b.mjs", "test_c.mjs"):
            self._write("tests/" + name, OK_MJS__bounded_parallel)
        probe = _ConcurrencyProbe(delay=0.1)
        with mock.patch.object(run_tests__bounded_parallel, "_run_command",
                               side_effect=probe):
            record, output = run_tests__bounded_parallel.run_suite(
                "tests-stubs", str(self.root),
                timeout=60, file_timeout=30, workers=1)
        self.assertEqual(probe.max_active, 1)
        self.assertEqual(record["total"], 3)
        self.assertEqual(record["exit_code"], 0)
        self.assertLess(output.index("# test_a.mjs"),
                        output.index("# test_b.mjs"))
        self.assertLess(output.index("# test_b.mjs"),
                        output.index("# test_c.mjs"))

    def test_workers_config(self):
        # 配置解析：命令行 > 环境变量 > 默认 4；非法值回默认。
        self.assertEqual(run_tests__bounded_parallel.DEFAULT_WORKERS, 4)
        self.assertEqual(run_tests__bounded_parallel.resolve_workers(), 4)
        self.assertEqual(run_tests__bounded_parallel.resolve_workers(2), 2)
        with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "2"}):
            self.assertEqual(run_tests__bounded_parallel.resolve_workers(), 2)
        with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "2"}):
            self.assertEqual(run_tests__bounded_parallel.resolve_workers(3), 3)
        with mock.patch.dict(os.environ,
                             {"RUN_TESTS_WORKERS": "not-a-number"}):
            self.assertEqual(run_tests__bounded_parallel.resolve_workers(), 4)
        with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "0"}):
            self.assertEqual(run_tests__bounded_parallel.resolve_workers(), 4)
        with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "-1"}):
            self.assertEqual(run_tests__bounded_parallel.resolve_workers(), 4)
        self.assertEqual(run_tests__bounded_parallel.resolve_workers(0), 4)

    def test_workers_env_var_drives_parallelism(self):
        # 环境变量同样驱动并发：RUN_TESTS_WORKERS=1 时串行跑。
        for name in ("test_a.mjs", "test_b.mjs"):
            self._write("tests/" + name, OK_MJS__bounded_parallel)
        probe = _ConcurrencyProbe(delay=0.1)
        with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "1"}), \
                mock.patch.object(run_tests__bounded_parallel, "_run_command",
                                  side_effect=probe):
            record, _output = run_tests__bounded_parallel.run_suite(
                "tests-stubs", str(self.root),
                timeout=60, file_timeout=30)
        self.assertEqual(probe.max_active, 1)
        self.assertEqual(record["total"], 2)

    def test_hang_file_still_killed_under_parallel(self):
        # 并行下挂住文件仍被杀、列入摘要，其余文件照跑、计数不变。
        # 超时用 3 秒：整套并行跑时 4 个 worker 同跑，机器只有 1.5 核，
        # node --test 单文件启动在重载下可能超过 1 秒；3 秒仍远小于
        # 180 秒默认，挂住文件照样被杀。
        self._write("tests/test_hang.mjs", HANG_MJS__bounded_parallel)
        self._write("tests/test_ok1.mjs", OK_MJS__bounded_parallel)
        self._write("tests/test_ok2.mjs", OK_MJS__bounded_parallel)
        record, output = run_tests__bounded_parallel.run_suite(
            "tests-stubs", str(self.root),
            timeout=60, file_timeout=3.0, workers=4)
        self.assertEqual(record["exit_code"], 0)
        self.assertEqual(record["failed"], 0)
        self.assertEqual(record["total"], 2)
        self.assertEqual(record["passed"], 2)
        timed_out = record.get("timed_out_files")
        self.assertEqual(len(timed_out), 1)
        self.assertEqual(timed_out[0]["file"], "test_hang.mjs")
        self.assertEqual(timed_out[0]["timeout_seconds"], 3.0)
        self.assertIsInstance(timed_out[0]["last_output_lines"], list)
        self.assertIn("timed out", output)

    def test_deadline_exhaustion_still_reports_124(self):
        # 整套 deadline 耗尽仍按 #607 旧行为：exit 124、note 写
        # timeout、计数未知（0）。桩不遵守超时、跑满整套 deadline
        # 才完成：并行下两个文件同时出发，但真实工作越过了 deadline。
        self._write("tests/test_a.mjs", OK_MJS__bounded_parallel)
        self._write("tests/test_b.mjs", OK_MJS__bounded_parallel)

        def slow_but_finishes(cmd, cwd, timeout=None):
            time.sleep(0.3)
            return 0, NODE_OK__bounded_parallel, 0.3, False

        with mock.patch.object(run_tests__bounded_parallel, "_run_command",
                               side_effect=slow_but_finishes):
            record, _output = run_tests__bounded_parallel.run_suite(
                "tests-stubs", str(self.root),
                timeout=0.2, file_timeout=30, workers=4)
        self.assertEqual(record["exit_code"], 124)
        self.assertIn("timeout", record.get("note", ""))
        self.assertIn("tests-stubs", record.get("note", ""))
        self.assertEqual(record["total"], 0)
        self.assertEqual(record["failed"], 0)

    def test_file_timeout_defaults_unchanged(self):
        # 单文件超时默认值不变：三层都是 180 秒（python 不低于 120 秒，
        # 见 tests/test_run_tests_timeout_detection.py 的防回归断言）。
        self.assertEqual(run_tests__bounded_parallel.DEFAULT_FILE_TIMEOUT_SECONDS,
                         {"node-verify": 180, "python": 180,
                          "tests-stubs": 180})
        self.assertGreaterEqual(
            run_tests__bounded_parallel.DEFAULT_FILE_TIMEOUT_SECONDS["python"], 120)

    def test_effective_timeout_is_capped_by_file_timeout(self):
        # 每个文件分到的超时不超过单文件超时：整套上限充裕时，
        # 分到的就是单文件超时值本身。
        for name in ("test_a.mjs", "test_b.mjs"):
            self._write("tests/" + name, OK_MJS__bounded_parallel)
        probe = _ConcurrencyProbe(delay=0.01)
        with mock.patch.object(run_tests__bounded_parallel, "_run_command",
                               side_effect=probe):
            record, _output = run_tests__bounded_parallel.run_suite(
                "tests-stubs", str(self.root),
                timeout=60, file_timeout=0.5, workers=4)
        self.assertEqual(record["total"], 2)
        self.assertEqual(probe.timeouts, [0.5, 0.5])


if __name__ == "__main__":
    unittest.main()
