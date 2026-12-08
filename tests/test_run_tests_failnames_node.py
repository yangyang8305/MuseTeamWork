#!/usr/bin/env python3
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

HERE = Path(__file__).resolve().parent
WORK = HERE.parent


def _load_run_tests():
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", WORK / "run_tests.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


run_tests = _load_run_tests()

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
NODE_SPEC_OK = (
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


class TestParseNodeFailedNames(unittest.TestCase):
    def test_failed_run_lists_names(self):
        counts = run_tests.parse_node_output(NODE_SPEC_FAIL)
        self.assertEqual(counts["failed_tests"],
                         ["fails badly here", "also fails second"])
        self.assertEqual(counts["failed"], 2)
        self.assertEqual(counts["total"], 3)

    def test_passing_run_has_no_field(self):
        counts = run_tests.parse_node_output(NODE_SPEC_OK)
        self.assertNotIn("failed_tests", counts)
        self.assertEqual(counts, {"total": 2, "passed": 2,
                                  "failed": 0, "skipped": 0})

    def test_subtests_parent_and_child_all_listed(self):
        # 父用例也失败（fail 3），详情段只列叶子；三名全列出，
        # 顺序按首次出现，带括号的用例名保持完整。
        counts = run_tests.parse_node_output(NODE_SPEC_FAIL_SUBTESTS)
        self.assertEqual(counts["failed_tests"], [
            "child fails deep",
            "parent suite",
            "top level fail (with parens)",
        ])
        self.assertEqual(counts["failed"], 3)
        self.assertEqual(counts["total"], 4)

    def test_file_level_failure_lists_filename(self):
        counts = run_tests.parse_node_output(NODE_SPEC_FAIL_FILE)
        self.assertEqual(counts["failed_tests"], ["boom.mjs"])
        self.assertEqual(counts["failed"], 1)

    def test_tap_format_lists_names(self):
        counts = run_tests.parse_node_output(NODE_TAP_FAIL)
        self.assertEqual(counts["failed_tests"],
                         ["fails badly here", "also fails second"])
        self.assertEqual(counts["failed"], 2)
        self.assertEqual(counts["total"], 3)

    def test_counts_unchanged_without_name_lines(self):
        # 有失败计数、无用例名行时不添字段，计数与旧口径完全一致。
        counts = run_tests.parse_node_output(NODE_FAILED_NO_DETAIL)
        self.assertEqual(counts, {"total": 7, "passed": 5,
                                  "failed": 1, "skipped": 1})

    def test_taplike_echo_without_dash_ignored(self):
        # 仓库内自带 "not ok N <名>" 回显（无 " - "）不得误入；
        # node 只报文件本身失败，列出文件名。
        counts = run_tests.parse_node_output(NODE_TAPLIKE_ECHO)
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
        runner = _fake_runner({"node": (1, NODE_SPEC_FAIL)})
        code = run_tests.run_all(["node-verify"], self.tmp.name,
                                 self.summary, runner=runner)
        self.assertEqual(code, 1)
        (record,) = self._read_lines()
        self.assertEqual(record["failed_tests"],
                         ["fails badly here", "also fails second"])
        self.assertEqual(record["failed"], 2)
        self.assertEqual(record["total"], 3)

    def test_passing_node_verify_writes_no_field(self):
        runner = _fake_runner({"node": (0, NODE_SPEC_OK)})
        code = run_tests.run_all(["node-verify"], self.tmp.name,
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
        code = run_tests.run_all(["node-verify"], self.tmp.name,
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
        code = run_tests.run_all(["node-verify"], self.tmp.name,
                                 self.summary)
        self.assertEqual(code, 0)
        (record,) = self._read_lines()
        self.assertNotIn("failed_tests", record)
        self.assertEqual((record["total"], record["passed"],
                          record["failed"]), (1, 1, 0))


if __name__ == "__main__":
    unittest.main()
