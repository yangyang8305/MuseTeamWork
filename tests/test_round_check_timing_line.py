#!/usr/bin/env python3
"""test_round_check_timing_line.py — round_check2 单项耗时报告行测试（任务 #1160）。

离线跑：假 Checker + 假 perf_counter 时钟构造已知慢项，核对
timing 行格式、最慢三项降序、total 为各项和、--json timing 字段、
判定行/p95/jitter 行位置与退出码不回归。
定位被测文件：$ROUND_CHECK2_PATH 优先，否则 tests/ 上一级 round_check2.py。
"""
import contextlib
import importlib.util
import io
import json
import os
import re
import types
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
RC_PATH = os.environ.get("ROUND_CHECK2_PATH") or os.path.join(
    HERE, "..", "round_check2.py")
_spec = importlib.util.spec_from_file_location("round_check2_under_test_1160",
                                               RC_PATH)
rc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(rc)

# 十项已知耗时（秒）：最慢依次 check_services 2.5 / check_tasks 1.25 /
# check_bus 0.75，其余递减；总和可手算复核。
DELAYS = {
    "check_bus": 0.75, "check_tasks": 1.25, "check_services": 2.5,
    "check_usage": 0.5, "check_alerts": 0.25, "check_seq_match": 0.125,
    "check_review": 0.062, "check_auto_reassign": 0.031,
    "check_tunnel_files": 0.016, "check_auto_reassign_toggle": 0.008,
}
TOTAL = round(sum(DELAYS.values()), 3)


class FakeChecker:
    probe_results = []

    def __init__(self, clock, delays=None, fail_methods=(), raise_methods=()):
        self.clock = clock
        self.delays = delays or DELAYS
        for _num, _name, method in rc.CHECKS:
            setattr(self, method, self._make(method, fail_methods,
                                             raise_methods))

    def _make(self, method, fail_methods, raise_methods):
        def run():
            self.clock[0] += self.delays.get(method, 0.0)
            if method in raise_methods:
                raise RuntimeError("boom")
            return method not in fail_methods, {}
        return run


class TimingLineTest(unittest.TestCase):
    def setUp(self):
        self.clock = [100.0]
        self._real_time = getattr(rc, "time", None)
        rc.time = types.SimpleNamespace(
            perf_counter=lambda: self.clock[0])

    def tearDown(self):
        if self._real_time is None:
            del rc.time
        else:
            rc.time = self._real_time

    def run_fake(self, **kw):
        return rc.run_all(FakeChecker(self.clock, **kw))

    def run_main(self, argv, **kw):
        clock = self.clock
        real_secret, real_checker = rc.read_secret, rc.Checker
        rc.read_secret = lambda *a, **k: "x"
        rc.Checker = lambda *a, **k: FakeChecker(clock, **kw)
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out):
                # #1168: 测试不写真实 timing 台账
                argv = list(argv) + ([] if '--no-timing-history' in argv else ['--no-timing-history'])
                code = rc.main(argv)
        finally:
            rc.read_secret, rc.Checker = real_secret, real_checker
        return code, out.getvalue()

    def test_each_check_timed_with_known_seconds(self):
        results = self.run_fake()
        self.assertEqual([r["seconds"] for r in results],
                         [DELAYS[m] for _n, _nm, m in rc.CHECKS])

    def test_slowest_three_descending(self):
        timing = rc.build_timing(self.run_fake())
        self.assertEqual([e["name"] for e in timing["slowest"]],
                         ["A7A 三服务与监听", "中转任务计数",
                          "中转 headSeq 与事件"])
        self.assertEqual([e["seconds"] for e in timing["slowest"]],
                         [2.5, 1.25, 0.75])

    def test_total_is_sum_of_per_check(self):
        timing = rc.build_timing(self.run_fake())
        self.assertEqual(timing["total_seconds"], TOTAL)
        self.assertEqual(
            round(sum(e["seconds"] for e in timing["per_check"]), 3),
            timing["total_seconds"])

    def test_per_check_covers_ten_in_order(self):
        timing = rc.build_timing(self.run_fake())
        self.assertEqual(len(timing["per_check"]), 10)
        self.assertEqual([e["name"] for e in timing["per_check"]],
                         [name for _n, name, _m in rc.CHECKS])
        self.assertEqual([e["num"] for e in timing["per_check"]],
                         [num for num, _nm, _m in rc.CHECKS])

    def test_timing_line_exact_format(self):
        line = rc.timing_line(rc.build_timing(self.run_fake()))
        self.assertEqual(
            line,
            f"round_check2 timing: total={TOTAL:.3f}s "
            "slowest=A7A 三服务与监听:2.500s,中转任务计数:1.250s,"
            "中转 headSeq 与事件:0.750s")
        self.assertRegex(line, r"^round_check2 timing: total=\d+\.\d{3}s "
                               r"slowest=.+:\d+\.\d{3}s,.+:\d+\.\d{3}s,"
                               r".+:\d+\.\d{3}s$")

    def test_exception_check_still_timed_and_failed(self):
        results = self.run_fake(raise_methods=("check_services",))
        bad = results[2]
        self.assertFalse(bad["ok"])
        self.assertEqual(bad["seconds"], 2.5)
        timing = rc.build_timing(results)
        self.assertEqual(timing["slowest"][0]["name"], "A7A 三服务与监听")
        self.assertEqual(timing["total_seconds"], TOTAL)

    def test_main_text_timing_is_last_line_exit_pass(self):
        # #1168 起 timing 行之后追加趋势行：timing 倒数第二、趋势末行。
        code, out = self.run_main(["--no-probe-history"])
        lines = out.strip().splitlines()
        self.assertEqual(code, rc.EXIT_PASS)
        self.assertTrue(lines[-2].startswith("round_check2 timing: total="))
        self.assertIn(f"total={TOTAL:.3f}s", lines[-2])
        self.assertTrue(lines[-1].startswith("round_check2 timing trend 24h:"))

    def test_main_text_judgement_and_regression_lines_unchanged(self):
        _code, out = self.run_main(["--no-probe-history"])
        lines = out.strip().splitlines()
        self.assertEqual(sum(bool(re.match(r"^[①-⑩] .*?: PASS", ln)) for ln in lines), 10)
        self.assertIn("round_check2: PASS 10/10", lines)
        p95 = next(i for i, ln in enumerate(lines)
                   if ln.startswith("probe p95 regression"))
        jitter = next(i for i, ln in enumerate(lines)
                      if ln.startswith("probe jitter regression"))
        summary = next(i for i, ln in enumerate(lines)
                       if ln.startswith("probe-summary:"))
        timing = next(i for i, ln in enumerate(lines)
                      if ln.startswith("round_check2 timing:"))
        self.assertLess(p95, jitter)
        self.assertLess(jitter, summary)
        self.assertLess(summary, timing)

    def test_main_json_timing_fields(self):
        code, out = self.run_main(["--json", "--no-probe-history"])
        report = json.loads(out)
        self.assertEqual(code, rc.EXIT_PASS)
        timing = report["timing"]
        self.assertEqual(timing["total_seconds"], TOTAL)
        self.assertEqual(len(timing["per_check"]), 10)
        self.assertEqual(len(timing["slowest"]), 3)
        self.assertEqual(timing["slowest"][0]["seconds"], 2.5)
        self.assertEqual(
            round(sum(e["seconds"] for e in timing["per_check"]), 3),
            timing["total_seconds"])
        self.assertIn("probe_p95_regression", report)
        self.assertIn("probe_jitter_regression", report)

    def test_main_exit_code_fail_unchanged_with_timing(self):
        code, out = self.run_main(["--no-probe-history"],
                                  fail_methods=("check_usage",))
        self.assertEqual(code, rc.EXIT_FAIL)
        self.assertIn("round_check2: FAIL 9/10", out)
        lines = out.strip().splitlines()
        self.assertTrue(lines[-2].startswith("round_check2 timing: total="))
        self.assertTrue(lines[-1].startswith("round_check2 timing trend 24h:"))


if __name__ == "__main__":
    unittest.main()
