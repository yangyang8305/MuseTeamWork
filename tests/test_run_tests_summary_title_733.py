#!/usr/bin/env python3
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

HERE = Path(__file__).resolve().parent
WORK = HERE.parent


def _load_run_tests():
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", WORK / "run_tests.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


run_tests = _load_run_tests()

SHORT_TIMEOUT = 3.0  # 短超时：挂住的桩永不 resolve，3 秒仍能区分；
# 1 秒在合跑负载下不够（node --test 单文件启动可超 1 秒，正常文件
# 也被误杀，2026-12-09 22:49 轮全套里本测试因此红过一次；
# 同款修法见 19:49 轮缺陷「测试时序偶发」）。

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


class TestSummaryTitle733(_TempRepo):
    def test_stubs_timeout_title_marks_excluded(self):
        # 验收 ①：人为挂住的桩测试文件超时，合跑标题含排除数
        # '1/2（1 项超时未计入）'，不得仍写 '1/1'；计数口径不变
        # （total/passed 仍只汇总已完成文件），超时不判整轮失败。
        self._write("tests/test_hang.mjs", HANG_MJS)
        self._write("tests/test_ok.mjs", OK_MJS)
        code = run_tests.run_all(
            ["tests-stubs"], str(self.root), self.summary,
            timeout=60, file_timeout=SHORT_TIMEOUT)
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
        self._write("tests/test_hang.py", HANG_PY)
        self._write("tests/test_ok.py", OK_PY)
        code = run_tests.run_all(
            ["python"], str(self.root), self.summary,
            timeout=60, file_timeout=SHORT_TIMEOUT)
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
            self.assertEqual(record["title"], "1/1")
            self.assertEqual(record["total"], 1)
            self.assertEqual(record["passed"], 1)
            self.assertEqual(record["failed"], 0)
            self.assertNotIn("timed_out_files", record)

    def test_title_helper_examples(self):
        # 标题拼法单测：无超时 '552/552'；9 项超时时分母含排除数
        # '552/561（9 项超时未计入）'；全超时时 '0/1（1 项超时未计入）'。
        self.assertEqual(
            run_tests.summary_title(
                {"total": 552, "passed": 552}), "552/552")
        self.assertEqual(
            run_tests.summary_title(
                {"total": 552, "passed": 552,
                 "timed_out_files": [
                     {"file": "test_%d.mjs" % i} for i in range(9)]}),
            "552/561（9 项超时未计入）")
        self.assertEqual(
            run_tests.summary_title(
                {"total": 0, "passed": 0,
                 "timed_out_files": [{"file": "test_hang.mjs"}]}),
            "0/1（1 项超时未计入）")

    def test_title_in_printed_line(self):
        # 打印行同样带标题：run_all 打出的 'run_tests: {...}' 行里
        # title 字段与摘要行一致，含排除数。
        self._write("tests/test_hang.mjs", HANG_MJS)
        self._write("tests/test_ok.mjs", OK_MJS)
        buf = io.StringIO()
        with redirect_stdout(buf):
            code = run_tests.run_all(
                ["tests-stubs"], str(self.root), self.summary,
                timeout=60, file_timeout=SHORT_TIMEOUT)
        self.assertEqual(code, 0)
        printed = [json.loads(line[len("run_tests: "):])
                   for line in buf.getvalue().splitlines()
                   if line.startswith("run_tests: {")]
        self.assertEqual(len(printed), 1)
        self.assertEqual(printed[0]["title"], "1/2（1 项超时未计入）")
        self.assertEqual(printed[0], self._read_lines()[0])


if __name__ == "__main__":
    unittest.main()
