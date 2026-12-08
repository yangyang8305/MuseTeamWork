#!/usr/bin/env python3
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

HERE = Path(__file__).resolve().parent
WORK = HERE.parent


def _load_run_tests():
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", WORK / "run_tests.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


run_tests = _load_run_tests()

UNIT_OK = (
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
NODE_OK = (
    "TAP version 13\n# Subtest: ok\nnot ok 0 - placeholder\n"
    "1..4\n# tests 4\n# suites 0\n# pass 4\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 12.3\n"
)
NODE_FAILED = (
    "TAP version 13\n"
    "1..7\n# tests 7\n# suites 0\n# pass 5\n# fail 1\n# cancelled 0\n# skipped 1\n# todo 0\n# duration_ms 45.6\n"
)
# Node 24 默认 spec  reporter 的结尾计数行（"ℹ tests N" 式）。
NODE_SPEC_OK = (
    "✔ 1. first (1.2ms)\n✔ 2. second (0.8ms)\n"
    "ℹ tests 2\nℹ suites 0\nℹ pass 2\nℹ fail 0\nℹ cancelled 0\n"
    "ℹ skipped 0\nℹ todo 0\nℹ duration_ms 12.3\n"
)

REQUIRED_FIELDS = ("suite", "total", "passed", "failed", "skipped",
                   "elapsed_seconds", "timestamp", "exit_code")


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


class TestParseUnittest(unittest.TestCase):
    def test_ok_counts(self):
        counts = run_tests.parse_unittest_output(UNIT_OK)
        self.assertEqual(counts, {"total": 21, "passed": 20,
                                  "failed": 0, "skipped": 1})

    def test_failed_counts(self):
        # failures + errors 合并为 failed；skipped 单计。
        counts = run_tests.parse_unittest_output(UNIT_FAILED)
        self.assertEqual(counts, {"total": 10, "passed": 4,
                                  "failed": 3, "skipped": 3})

    def test_unparseable_returns_none(self):
        self.assertIsNone(run_tests.parse_unittest_output("garbage\n"))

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
        counts = run_tests.parse_unittest_output(fake_first + real_last)
        self.assertEqual(counts, {"total": 15, "passed": 15,
                                  "failed": 0, "skipped": 0})
        # 末尾块为 FAILED 时同样取末尾块的计数。
        real_failed = (
            "----------------------------------------------------------------------\n"
            "Ran 15 tests in 0.005s\n\nFAILED (failures=1, skipped=2)\n"
        )
        counts = run_tests.parse_unittest_output(fake_first + real_failed)
        self.assertEqual(counts, {"total": 15, "passed": 12,
                                  "failed": 1, "skipped": 2})


class TestParseNode(unittest.TestCase):
    def test_ok_counts(self):
        counts = run_tests.parse_node_output(NODE_OK)
        self.assertEqual(counts, {"total": 4, "passed": 4,
                                  "failed": 0, "skipped": 0})

    def test_failed_counts(self):
        counts = run_tests.parse_node_output(NODE_FAILED)
        self.assertEqual(counts, {"total": 7, "passed": 5,
                                  "failed": 1, "skipped": 1})

    def test_spec_format_counts(self):
        # Node 24 默认输出是 "ℹ tests N" 式，也要能解析。
        counts = run_tests.parse_node_output(NODE_SPEC_OK)
        self.assertEqual(counts, {"total": 2, "passed": 2,
                                  "failed": 0, "skipped": 0})

    def test_unparseable_returns_none(self):
        self.assertIsNone(run_tests.parse_node_output("no summary here\n"))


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
        runner = _fake_runner({
            "unittest": (1, UNIT_FAILED),
            "node": (0, NODE_OK),
        })
        code = run_tests.run_all(
            ["python", "node-verify"], self.tmp.name, self.summary,
            runner=runner)
        self.assertEqual(code, 1)
        lines = self._read_lines()
        self.assertEqual([r["suite"] for r in lines],
                         ["python", "node-verify"])
        self.assertEqual(lines[0]["failed"], 3)
        self.assertEqual(lines[1]["passed"], 4)

    def test_summary_fields_complete(self):
        runner = _fake_runner({"node": (0, NODE_OK)})
        run_tests.run_all(["node-verify"], self.tmp.name, self.summary,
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
        runner = _fake_runner({"unittest": (1, UNIT_FAILED)})
        run_tests.run_all(["python"], self.tmp.name, self.summary,
                          runner=runner)
        (record,) = self._read_lines()
        self.assertNotEqual(record["exit_code"], 0)
        self.assertEqual(record["exit_code"], 1)

    def test_rerun_appends_not_overwrites(self):
        runner = _fake_runner({"node": (0, NODE_OK)})
        run_tests.run_all(["node-verify"], self.tmp.name, self.summary,
                          runner=runner)
        run_tests.run_all(["node-verify"], self.tmp.name, self.summary,
                          runner=runner)
        lines = self._read_lines()
        self.assertEqual(len(lines), 2)
        self.assertEqual(lines[0]["suite"], lines[1]["suite"])

    def test_all_pass_exit_zero(self):
        runner = _fake_runner({
            "unittest": (0, UNIT_OK),
            "node": (0, NODE_OK),
        })
        code = run_tests.run_all(
            ["python", "node-verify", "tests-stubs"], self.tmp.name,
            self.summary, runner=runner)
        self.assertEqual(code, 0)
        self.assertEqual(len(self._read_lines()), 3)

    def test_unparseable_output_still_writes_line(self):
        runner = _fake_runner({"unittest": (0, "garbage\n")})
        code = run_tests.run_all(["python"], self.tmp.name, self.summary,
                                 runner=runner)
        self.assertEqual(code, 0)
        (record,) = self._read_lines()
        self.assertEqual(record["total"], 0)
        self.assertIn("note", record)

    def test_file_filter_builds_subset_commands(self):
        cmd = run_tests.build_command("python", self.tmp.name,
                                      "test_alert_push.py")
        self.assertIn("-p", cmd)
        self.assertIn("test_alert_push.py", cmd)
        cmd = run_tests.build_command("node-verify", self.tmp.name,
                                      "test_missing.mjs")
        self.assertIsNone(cmd)  # 临时目录里没有该文件：该套跳过
        cmd = run_tests.build_command("tests-stubs", self.tmp.name,
                                      "test_missing.mjs")
        self.assertIsNone(cmd)  # 临时目录里没有 tests/test_missing.mjs
        cmd = run_tests.build_command("node-verify", self.tmp.name,
                                      "test_stub.mjs")
        # 任务 #605：--file 只传单个文件名，在 verify/ 工作目录下跑。
        self.assertEqual(cmd, ["node", "--test", "test_stub.mjs"])
        self.assertEqual(run_tests.suite_cwd("node-verify", self.tmp.name),
                         os.path.join(self.tmp.name, "verify"))
        cmd = run_tests.build_command("tests-stubs", self.tmp.name,
                                      "test_420.mjs")
        self.assertEqual(cmd, ["node", "--test",
                               os.path.join(self.tmp.name, "tests",
                                           "test_420.mjs")])

    def test_subset_note_marked(self):
        runner = _fake_runner({"unittest": (0, UNIT_OK)})
        run_tests.run_all(["python"], self.tmp.name, self.summary,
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
        cmd = run_tests.build_command("node-verify", tmp.name)
        self.assertEqual(cmd, ["node", "--test", "test_a.mjs", "test_b.mjs"])
        self.assertEqual(run_tests.suite_cwd("node-verify", tmp.name),
                         verify_dir)
        cmd = run_tests.build_command("node-verify", tmp.name, "test_b.mjs")
        self.assertEqual(cmd, ["node", "--test", "test_b.mjs"])
        self.assertIsNone(run_tests.build_command(
            "node-verify", tmp.name, "server-templates.mjs"))
        self.assertIsNone(run_tests.build_command(
            "node-verify", tmp.name, "test_root.mjs"))


if __name__ == "__main__":
    unittest.main()
