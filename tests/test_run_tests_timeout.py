#!/usr/bin/env python3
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

HERE = Path(__file__).resolve().parent
WORK = HERE.parent


def _load_run_tests():
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", WORK / "run_tests.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


run_tests = _load_run_tests()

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

SHORT_TIMEOUT = 0.2


class TestTimeoutMechanics(unittest.TestCase):
    def test_timeout_returns_124_and_marks_output(self):
        # 超时记失败：退出码 124，输出带 timeout 标记，耗时约等于超时。
        code, output, elapsed = run_tests.run_command(
            HANG_CMD, os.getcwd(), timeout=SHORT_TIMEOUT)
        self.assertEqual(code, run_tests.TIMEOUT_EXIT_CODE)
        self.assertEqual(code, 124)
        self.assertIn("timed out", output)
        self.assertGreaterEqual(elapsed, SHORT_TIMEOUT)
        self.assertLess(elapsed, 15)

    def test_sigterm_ignored_process_is_killed(self):
        # 忽略 SIGTERM 的进程：terminate 后等宽限期，最终被 kill，
        # run_command 仍能返回，不会永远等下去。
        with mock.patch.object(run_tests, "TERMINATE_GRACE_SECONDS", 0.2):
            code, _output, elapsed = run_tests.run_command(
                IGNORE_TERM_CMD, os.getcwd(), timeout=SHORT_TIMEOUT)
        self.assertEqual(code, 124)
        self.assertLess(elapsed, 15)

    def test_normal_command_unaffected(self):
        # 正常套件不受影响：无超时与有超时（够长）行为完全一致。
        code_plain, out_plain, _ = run_tests.run_command(
            NODE_OK_CMD, os.getcwd())
        code_timed, out_timed, _ = run_tests.run_command(
            NODE_OK_CMD, os.getcwd(), timeout=30)
        self.assertEqual((code_plain, out_plain), (0, out_timed))
        self.assertEqual(code_timed, 0)
        counts = run_tests.parse_node_output(out_plain)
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
        with mock.patch.object(run_tests, "build_command",
                               lambda s, r, f=None: HANG_CMD):
            record, _output = run_tests.run_suite(
                "python", self.tmp.name, timeout=SHORT_TIMEOUT)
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
        with mock.patch.object(run_tests, "build_command",
                               self._hang_then_ok_commands):
            code = run_tests.run_all(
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
        with mock.patch.object(run_tests, "build_command",
                               lambda s, r, f=None: HANG_CMD):
            code = run_tests.run_all(
                ["python"], self.tmp.name, self.summary,
                timeout=SHORT_TIMEOUT)
        self.assertNotEqual(code, 0)
        (record,) = self._read_lines()
        self.assertEqual(record["exit_code"], 124)


class TestTimeoutConfig(unittest.TestCase):
    def test_resolve_timeout_precedence(self):
        # 配置解析：命令行 > 环境变量 > 默认 900；非法环境变量回默认。
        self.assertEqual(run_tests.resolve_timeout(), 900)
        self.assertEqual(run_tests.resolve_timeout(60), 60)
        with mock.patch.dict(os.environ,
                             {"RUN_TESTS_TIMEOUT": "120"}):
            self.assertEqual(run_tests.resolve_timeout(), 120.0)
        with mock.patch.dict(os.environ,
                             {"RUN_TESTS_TIMEOUT": "120"}):
            self.assertEqual(run_tests.resolve_timeout(30), 30)
        with mock.patch.dict(os.environ,
                             {"RUN_TESTS_TIMEOUT": "not-a-number"}):
            self.assertEqual(run_tests.resolve_timeout(), 900)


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
        cmd = run_tests.build_command("tests-stubs", self.tmp.name)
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
        cmd = run_tests.build_command(
            "tests-stubs", self.tmp.name, "test_a.mjs")
        self.assertEqual(
            cmd, ["node", "--test",
                  os.path.join(self.tmp.name, "tests", "test_a.mjs")])
        self.assertIsNone(run_tests.build_command(
            "tests-stubs", self.tmp.name, "test_x.py"))


if __name__ == "__main__":
    unittest.main()
