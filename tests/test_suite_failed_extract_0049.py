#!/usr/bin/env python3
"""test_suite_failed_extract_0049.py — suite_failed_extract.py 测试（任务 #1034）。

布局容忍：脚本可在同目录、父目录或仓库根（tests/ 上一级）。
运行：python3 -m unittest discover -s tests -v
基线对照：脚本不存在时本测试应失败（找不到脚本即断言失败）。
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
CANDIDATES = [
    os.path.join(HERE, "suite_failed_extract.py"),
    os.path.join(HERE, "..", "suite_failed_extract.py"),
]
SCRIPT = next((os.path.normpath(p) for p in CANDIDATES if os.path.exists(p)), None)


def run(args, **kw):
    return subprocess.run([sys.executable, SCRIPT] + args,
                          capture_output=True, text=True, **kw)


class SuiteFailedExtractTest(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(SCRIPT, "suite_failed_extract.py 未找到（基线缺失）")
        self.tmp = tempfile.mkdtemp(prefix="suite-extract-")

    def write_log(self, text, name="suite-sample.log"):
        p = os.path.join(self.tmp, name)
        with open(p, "w", encoding="utf-8") as f:
            f.write(text)
        return p

    def test_01_multi_suite_max_total_wins(self):
        log = self.write_log("\n".join([
            'run_tests: {"suite": "python", "total": 10, "passed": 9, "failed": 1, "skipped": 0, "failed_tests": ["子行红"]}',
            'run_tests: {"suite": "python", "total": 100, "passed": 98, "failed": 2, "skipped": 0, "failed_tests": ["全套红甲", "全套红乙"]}',
            'run_tests: {"suite": "tests-stubs", "total": 50, "passed": 50, "failed": 0, "skipped": 0}',
        ]))
        r = run([log])
        self.assertEqual(r.returncode, 0, r.stderr)
        d = json.loads(r.stdout)
        self.assertEqual(d["source"], "suite-sample.log")
        self.assertTrue(d["extracted_at"].endswith("Z"))
        self.assertEqual(d["bad_lines"], 0)
        self.assertEqual(d["suites"]["python"]["total"], 100)
        self.assertEqual(d["suites"]["python"]["failed_tests"],
                         ["全套红甲", "全套红乙"])
        self.assertEqual(d["suites"]["tests-stubs"]["failed"], 0)
        self.assertEqual(d["suites"]["tests-stubs"]["failed_tests"], [])

    def test_02_subline_after_full_line_ignored(self):
        log = self.write_log("\n".join([
            'run_tests: {"suite": "tests-stubs", "total": 916, "passed": 893, "failed": 22, "skipped": 1, "failed_tests": ["甲"]}',
            'run_tests: {"suite": "tests-stubs", "total": 1, "passed": 0, "failed": 1, "skipped": 0, "failed_tests": ["单文件子行"]}',
        ]))
        d = json.loads(run([log]).stdout)
        self.assertEqual(d["suites"]["tests-stubs"]["total"], 916)
        self.assertEqual(d["suites"]["tests-stubs"]["failed_tests"], ["甲"])

    def test_03_bad_lines_skipped_and_counted(self):
        log = self.write_log("\n".join([
            'run_tests: warning: RUN_TESTS_WORKERS=0 is not positive; using 4',
            'run_tests: {坏 JSON',
            'run_tests: {"total": 5}',
            'run_tests: {"suite": "python", "total": 3, "passed": 3, "failed": 0, "skipped": 0}',
        ]))
        r = run([log])
        self.assertEqual(r.returncode, 0, r.stderr)
        d = json.loads(r.stdout)
        self.assertEqual(d["bad_lines"], 2)
        self.assertIn("坏行 2", r.stderr)
        self.assertEqual(list(d["suites"]), ["python"])

    def test_04_timed_out_files_basenames(self):
        log = self.write_log(
            'run_tests: {"suite": "tests-stubs", "total": 10, "passed": 9, '
            '"failed": 1, "skipped": 0, "failed_tests": ["甲"], '
            '"timed_out_files": [{"file": "/x/y/test_a.mjs"}, "test_b.mjs"]}')
        d = json.loads(run([log]).stdout)
        self.assertEqual(d["suites"]["tests-stubs"]["timed_out_files"],
                         ["test_a.mjs", "test_b.mjs"])

    def test_05_out_file(self):
        log = self.write_log(
            'run_tests: {"suite": "python", "total": 2, "passed": 1, '
            '"failed": 1, "skipped": 0, "failed_tests": ["甲"]}')
        out = os.path.join(self.tmp, "red.json")
        r = run([log, "--out", out])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(r.stdout, "")
        d = json.load(open(out, encoding="utf-8"))
        self.assertEqual(d["suites"]["python"]["failed_tests"], ["甲"])

    def test_06_missing_log_nonzero(self):
        r = run([os.path.join(self.tmp, "不存在.log")])
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("日志读不到", r.stderr)
        self.assertEqual(r.stdout, "")

    def test_07_no_summary_lines_nonzero(self):
        log = self.write_log("普通日志行\nrun_tests: warning: x\n")
        r = run([log])
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("无合格", r.stderr)
        self.assertEqual(r.stdout, "")

    def test_08_realistic_22_failed_tests(self):
        names = [f"用例{i}" for i in range(21)]
        rec = {"suite": "tests-stubs", "total": 916, "passed": 893,
               "failed": 22, "skipped": 1,
               "failed_tests": ["/home/hatch/workspace/muse-fleet/tests/test_385_frontend_interaction.mjs"] + names,
               "timed_out_files": [{"file": "test_console_exception_zone_838.mjs"}]}
        log = self.write_log("前置输出\nrun_tests: " +
                             json.dumps(rec, ensure_ascii=False) + "\n尾行\n",
                             name="suite-20261212-2249.log")
        d = json.loads(run([log]).stdout)
        s = d["suites"]["tests-stubs"]
        self.assertEqual(len(s["failed_tests"]), 22)
        self.assertEqual(s["failed"], 22)
        self.assertEqual(s["timed_out_files"],
                         ["test_console_exception_zone_838.mjs"])
        self.assertEqual(d["source"], "suite-20261212-2249.log")


if __name__ == "__main__":
    unittest.main()
