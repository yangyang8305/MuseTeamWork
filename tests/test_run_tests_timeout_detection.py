#!/usr/bin/env python3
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

HERE = Path(__file__).resolve().parent
WORK = HERE.parent


def _load_run_tests():
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", WORK / "run_tests.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


run_tests = _load_run_tests()

SHORT_TIMEOUT = 3.0  # 短超时：node --test 单文件启动就要约 0.3 秒，
# 0.2 秒会把正常文件也误杀；1 秒在全套合跑负载下曾误杀正常文件
# （2026-12-09 19:49 轮），3 秒仍够快且留负载余量。

# 挂住的 node 桩：永不 resolve 的测试，node --test 会一直等它。
HANG_MJS = ("import { test } from 'node:test';\n"
            "test('hang', async () => {\n"
            "  await new Promise(() => {});\n"
            "});\n")
OK_MJS = ("import { test } from 'node:test';\n"
          "test('ok', () => {});\n")
# 挂住的 Python 桩：sleep 循环。
HANG_PY = ("import time\n"
           "import unittest\n"
           "\n"
           "\n"
           "class TestHang(unittest.TestCase):\n"
           "    def test_hang(self):\n"
           "        while True:\n"
           "            time.sleep(30)\n")
OK_PY = ("import unittest\n"
         "\n"
         "\n"
         "class TestOk(unittest.TestCase):\n"
         "    def test_ok(self):\n"
         "        self.assertTrue(True)\n")


class _TempRepo(unittest.TestCase):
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


class TestPerFileTimeoutDetection(_TempRepo):
    def test_stubs_timeout_kills_file_and_lists_it(self):
        # 超时杀文件：挂住的 .mjs 被杀，摘要 timed_out_files 列出
        # 文件名、超时秒数与最后输出行；不计入 failed、不影响退出码。
        self._write("tests/test_hang.mjs", HANG_MJS)
        self._write("tests/test_ok.mjs", OK_MJS)
        record, output = run_tests.run_suite(
            "tests-stubs", str(self.root),
            timeout=60, file_timeout=SHORT_TIMEOUT)
        self.assertEqual(record["exit_code"], 0)
        self.assertEqual(record["failed"], 0)
        self.assertEqual(record["total"], 1)
        self.assertEqual(record["passed"], 1)
        timed_out = record.get("timed_out_files")
        self.assertEqual(len(timed_out), 1)
        self.assertEqual(timed_out[0]["file"], "test_hang.mjs")
        self.assertEqual(timed_out[0]["timeout_seconds"], SHORT_TIMEOUT)
        self.assertIsInstance(timed_out[0]["last_output_lines"], list)
        self.assertIn("timed out", output)

    def test_python_timeout_kills_file_and_continues(self):
        # Python 层同法：挂住的 .py 被杀、列入摘要，其余文件照跑。
        self._write("tests/test_hang.py", HANG_PY)
        self._write("tests/test_ok.py", OK_PY)
        record, _output = run_tests.run_suite(
            "python", str(self.root),
            timeout=60, file_timeout=SHORT_TIMEOUT)
        self.assertEqual(record["exit_code"], 0)
        self.assertEqual(record["failed"], 0)
        self.assertEqual(record["total"], 1)
        self.assertEqual(record["passed"], 1)
        timed_out = record.get("timed_out_files")
        self.assertEqual(len(timed_out), 1)
        self.assertEqual(timed_out[0]["file"], "test_hang.py")
        self.assertEqual(timed_out[0]["timeout_seconds"], SHORT_TIMEOUT)

    def test_timeout_does_not_block_later_suites(self):
        # 超时不阻塞后续套件：tests-stubs 有挂住文件，python 层照跑、
        # 照记行；汇总退出码仍为 0（超时不判整轮失败）。
        self._write("tests/test_hang.mjs", HANG_MJS)
        self._write("tests/test_ok.mjs", OK_MJS)
        self._write("tests/test_ok.py", OK_PY)
        code = run_tests.run_all(
            ["tests-stubs", "python"], str(self.root), self.summary,
            timeout=60, file_timeout=SHORT_TIMEOUT)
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
        self._write("tests/test_ok.mjs", OK_MJS)
        self._write("tests/test_ok.py", OK_PY)
        self._write("verify/test_ok.mjs", OK_MJS)
        code = run_tests.run_all(
            ["python", "node-verify", "tests-stubs"],
            str(self.root), self.summary,
            timeout=60, file_timeout=SHORT_TIMEOUT)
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
        self._write("tests/test_ok.py", OK_PY)
        record, _output = run_tests.run_suite(
            "python", str(self.root),
            timeout=60, file_timeout=SHORT_TIMEOUT)
        self.assertEqual(record["exit_code"], 0)
        self.assertEqual(record["total"], 1)
        self.assertEqual(record["passed"], 1)
        self.assertNotIn("unparseable", record.get("note", ""))
        self.assertNotIn("timed_out_files", record)

    def test_suite_deadline_exhaustion_keeps_old_behavior(self):
        # 整套 deadline 耗尽仍按 #607 旧行为：exit 124、note 写
        # timeout、计数未知（0）、不阻塞后续套件；已收集的
        # timed_out_files 证据保留。
        self._write("tests/test_hang.mjs", HANG_MJS)
        self._write("tests/test_ok.mjs", OK_MJS)
        self._write("tests/test_ok.py", OK_PY)

        def slow_but_finishes(cmd, cwd, timeout=None):
            # 桩：第一个文件假装跑满整套 deadline 才完成，第二个文件
            # 开始时剩余时间已耗尽，触发整套超时。
            time.sleep(0.3)
            return 0, "# tests 1\n# pass 1\n# fail 0\n# skipped 0\n", \
                0.3, False

        with mock.patch.object(run_tests, "_run_command",
                               side_effect=slow_but_finishes):
            record, _output = run_tests.run_suite(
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
            run_tests.resolve_file_timeout("node-verify"), 180)
        self.assertEqual(
            run_tests.resolve_file_timeout("python"),
            run_tests.DEFAULT_FILE_TIMEOUT_SECONDS["python"])
        self.assertEqual(
            run_tests.resolve_file_timeout("tests-stubs"),
            run_tests.DEFAULT_FILE_TIMEOUT_SECONDS["tests-stubs"])
        self.assertEqual(
            run_tests.resolve_file_timeout("node-verify", 60), 60)
        with mock.patch.dict(os.environ,
                             {"RUN_TESTS_FILE_TIMEOUT": "120"}):
            self.assertEqual(
                run_tests.resolve_file_timeout("node-verify"), 120.0)
        with mock.patch.dict(os.environ,
                             {"RUN_TESTS_FILE_TIMEOUT": "120"}):
            self.assertEqual(
                run_tests.resolve_file_timeout("node-verify", 30), 30)
        with mock.patch.dict(os.environ,
                             {"RUN_TESTS_FILE_TIMEOUT": "not-a-number"}):
            self.assertEqual(
                run_tests.resolve_file_timeout("node-verify"), 180)

    def test_python_default_timeout_covers_live_check_files(self):
        # 防回归（2026-12-08 18:49 轮总管补）：#651 的 python 默认
        # 60 秒是复刻仓库数字，真实仓库里 test_console_height_check.py
        # 单跑 79.6 秒、9 项，60 秒下被误杀、9 项静默漏计（摘要仍报
        # exit 0）。python 默认不得低于 120 秒。
        self.assertGreaterEqual(
            run_tests.DEFAULT_FILE_TIMEOUT_SECONDS["python"], 120)


if __name__ == "__main__":
    unittest.main()
