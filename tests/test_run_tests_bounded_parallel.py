#!/usr/bin/env python3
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

HERE = Path(__file__).resolve().parent
WORK = HERE.parent


def _load_run_tests():
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", WORK / "run_tests.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


run_tests = _load_run_tests()

SHORT_TIMEOUT = 1.0  # 短超时：node --test 单文件启动就要约 0.3 秒。

# 挂住的 node 桩：永不 resolve 的测试，node --test 会一直等它。
HANG_MJS = ("import { test } from 'node:test';\n"
            "test('hang', async () => {\n"
            "  await new Promise(() => {});\n"
            "});\n")
OK_MJS = ("import { test } from 'node:test';\n"
          "test('ok', () => {});\n")
# node --test TAP 式计数行：桩命令返回它，run_suite 按 node 口径汇总。
NODE_OK = "# tests 1\n# pass 1\n# fail 0\n# skipped 0\n"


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
        return 0, "# %s\n%s" % (name, NODE_OK), self.delay, False


class TestBoundedParallel(_TempRepo):
    def test_files_run_concurrently(self):
        # 文件确实并发跑：4 个文件、workers=4 时 4 个同时在跑
        # （Barrier 保证 4 个都到齐才继续），总耗时远小于串行 4 倍。
        for name in ("test_a.mjs", "test_b.mjs",
                     "test_c.mjs", "test_d.mjs"):
            self._write("tests/" + name, OK_MJS)
        probe = _ConcurrencyProbe(delay=0.3, barrier_size=4)
        with mock.patch.object(run_tests, "_run_command",
                               side_effect=probe):
            start = time.monotonic()
            record, _output = run_tests.run_suite(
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
            self._write("tests/" + name, OK_MJS)

        def staggered(cmd, cwd, timeout=None):
            name = os.path.basename(cmd[-1])
            # 后排文件更快：若乱序汇总，输出顺序会是 c、b、a。
            time.sleep({"test_a.mjs": 0.3, "test_b.mjs": 0.15,
                        "test_c.mjs": 0.01}[name])
            code = 1 if name == "test_b.mjs" else 0
            return code, "# %s\n%s" % (name, NODE_OK), 0.1, False

        with mock.patch.object(run_tests, "_run_command",
                               side_effect=staggered):
            record, output = run_tests.run_suite(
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
            self._write("tests/" + name, OK_MJS)
        probe = _ConcurrencyProbe(delay=0.1)
        with mock.patch.object(run_tests, "_run_command",
                               side_effect=probe):
            record, output = run_tests.run_suite(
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
        self.assertEqual(run_tests.DEFAULT_WORKERS, 4)
        self.assertEqual(run_tests.resolve_workers(), 4)
        self.assertEqual(run_tests.resolve_workers(2), 2)
        with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "2"}):
            self.assertEqual(run_tests.resolve_workers(), 2)
        with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "2"}):
            self.assertEqual(run_tests.resolve_workers(3), 3)
        with mock.patch.dict(os.environ,
                             {"RUN_TESTS_WORKERS": "not-a-number"}):
            self.assertEqual(run_tests.resolve_workers(), 4)
        with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "0"}):
            self.assertEqual(run_tests.resolve_workers(), 4)
        with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "-1"}):
            self.assertEqual(run_tests.resolve_workers(), 4)
        self.assertEqual(run_tests.resolve_workers(0), 4)

    def test_workers_env_var_drives_parallelism(self):
        # 环境变量同样驱动并发：RUN_TESTS_WORKERS=1 时串行跑。
        for name in ("test_a.mjs", "test_b.mjs"):
            self._write("tests/" + name, OK_MJS)
        probe = _ConcurrencyProbe(delay=0.1)
        with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "1"}), \
                mock.patch.object(run_tests, "_run_command",
                                  side_effect=probe):
            record, _output = run_tests.run_suite(
                "tests-stubs", str(self.root),
                timeout=60, file_timeout=30)
        self.assertEqual(probe.max_active, 1)
        self.assertEqual(record["total"], 2)

    def test_hang_file_still_killed_under_parallel(self):
        # 并行下挂住文件仍被杀、列入摘要，其余文件照跑、计数不变。
        # 超时用 3 秒：整套并行跑时 4 个 worker 同跑，机器只有 1.5 核，
        # node --test 单文件启动在重载下可能超过 1 秒；3 秒仍远小于
        # 180 秒默认，挂住文件照样被杀。
        self._write("tests/test_hang.mjs", HANG_MJS)
        self._write("tests/test_ok1.mjs", OK_MJS)
        self._write("tests/test_ok2.mjs", OK_MJS)
        record, output = run_tests.run_suite(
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
        self._write("tests/test_a.mjs", OK_MJS)
        self._write("tests/test_b.mjs", OK_MJS)

        def slow_but_finishes(cmd, cwd, timeout=None):
            time.sleep(0.3)
            return 0, NODE_OK, 0.3, False

        with mock.patch.object(run_tests, "_run_command",
                               side_effect=slow_but_finishes):
            record, _output = run_tests.run_suite(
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
        self.assertEqual(run_tests.DEFAULT_FILE_TIMEOUT_SECONDS,
                         {"node-verify": 180, "python": 180,
                          "tests-stubs": 180})
        self.assertGreaterEqual(
            run_tests.DEFAULT_FILE_TIMEOUT_SECONDS["python"], 120)

    def test_effective_timeout_is_capped_by_file_timeout(self):
        # 每个文件分到的超时不超过单文件超时：整套上限充裕时，
        # 分到的就是单文件超时值本身。
        for name in ("test_a.mjs", "test_b.mjs"):
            self._write("tests/" + name, OK_MJS)
        probe = _ConcurrencyProbe(delay=0.01)
        with mock.patch.object(run_tests, "_run_command",
                               side_effect=probe):
            record, _output = run_tests.run_suite(
                "tests-stubs", str(self.root),
                timeout=60, file_timeout=0.5, workers=4)
        self.assertEqual(record["total"], 2)
        self.assertEqual(probe.timeouts, [0.5, 0.5])



class TestBoundedParallelStrengthened(_TempRepo):
    """补强（#1578 审计）：规格负面边界，原件未覆盖。"""

    def test_workers_config_more_invalid_values(self):
        # 空白/空串按未设置回默认；小数串不是整数回默认；
        # 带空格的整数可解析；命令行负数回默认。
        with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": ""}):
            self.assertEqual(run_tests.resolve_workers(), 4)
        with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": "2.5"}):
            self.assertEqual(run_tests.resolve_workers(), 4)
        with mock.patch.dict(os.environ, {"RUN_TESTS_WORKERS": " 3 "}):
            self.assertEqual(run_tests.resolve_workers(), 3)
        self.assertEqual(run_tests.resolve_workers(-2), 4)

    def test_workers_more_than_files_is_bounded_by_files(self):
        # workers 大于文件数：并发不超过文件数，计数照常。
        for name in ("test_a.mjs", "test_b.mjs"):
            self._write("tests/" + name, OK_MJS)
        probe = _ConcurrencyProbe(delay=0.1)
        with mock.patch.object(run_tests, "_run_command",
                               side_effect=probe):
            record, _output = run_tests.run_suite(
                "tests-stubs", str(self.root),
                timeout=60, file_timeout=30, workers=8)
        self.assertLessEqual(probe.max_active, 2)
        self.assertEqual(record["total"], 2)
        self.assertEqual(record["exit_code"], 0)

    def test_first_nonzero_exit_code_by_file_order(self):
        # 首个非零退出码按文件顺序取，不按完成顺序：
        # a 慢且码 2，b 快且码 3，套件码应为 2。
        for name in ("test_a.mjs", "test_b.mjs"):
            self._write("tests/" + name, OK_MJS)

        def staggered(cmd, cwd, timeout=None):
            name = os.path.basename(cmd[-1])
            if name == "test_a.mjs":
                time.sleep(0.2)
                return 2, NODE_OK, 0.2, False
            return 3, NODE_OK, 0.01, False

        with mock.patch.object(run_tests, "_run_command",
                               side_effect=staggered):
            record, _output = run_tests.run_suite(
                "tests-stubs", str(self.root),
                timeout=60, file_timeout=30, workers=4)
        self.assertEqual(record["exit_code"], 2)
        self.assertEqual(record["total"], 2)

    def test_empty_suite_is_explicit_skip_not_pass(self):
        # 无匹配文件：exit 2、计数 0、note 明说 skipped，
        # 不许假绿成通过。
        record, output = run_tests.run_suite(
            "tests-stubs", str(self.root),
            timeout=60, file_timeout=30, workers=4)
        self.assertEqual(record["exit_code"], 2)
        self.assertEqual(record["total"], 0)
        self.assertIn("no matching test files", record.get("note", ""))
        self.assertIsNone(output)

    def test_effective_timeout_capped_by_suite_remaining(self):
        # 整套剩余时间小于单文件超时：每文件分到的超时
        # 不超过整套上限（min 口径的另一侧）。
        for name in ("test_a.mjs", "test_b.mjs"):
            self._write("tests/" + name, OK_MJS)
        probe = _ConcurrencyProbe(delay=0.01)
        with mock.patch.object(run_tests, "_run_command",
                               side_effect=probe):
            record, _output = run_tests.run_suite(
                "tests-stubs", str(self.root),
                timeout=5, file_timeout=30, workers=4)
        self.assertEqual(record["total"], 2)
        self.assertEqual(len(probe.timeouts), 2)
        for t in probe.timeouts:
            self.assertLessEqual(t, 5)
            self.assertGreater(t, 4)

if __name__ == "__main__":
    unittest.main()
