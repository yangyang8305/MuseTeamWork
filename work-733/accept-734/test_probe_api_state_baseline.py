#!/usr/bin/env python3
"""Tests for probe_api_state_baseline.py (task #734).

标准库 only，全部用桩数据（假响应字节串、假计时）离线跑：
不联网、不读令牌、不碰真实 /api/state。

跑法：
  python3 -m unittest discover -s tests -p 'test_probe_api_state_baseline.py'
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import probe_api_state_baseline as probe


def fake_fetcher_factory(pairs):
    """桩 fetcher：按顺序返回 (字节数, 耗时 ms) 对；耗尽后重复最后一对。"""
    it = iter(pairs)
    last = pairs[-1]

    def fetch(url):
        nonlocal last
        try:
            last = next(it)
        except StopIteration:
            pass
        return last

    return fetch


class TestVolumeComputation(unittest.TestCase):
    def test_response_bytes_computed_from_body(self):
        # 体积计算：采样字节数即 fetcher 返回的响应字节数。
        samples = probe.run_samples(
            "http://example.invalid/api/state", 3,
            fake_fetcher_factory([(100, 10.0), (200, 20.0), (150, 15.0)]))
        self.assertEqual([s["bytes"] for s in samples], [100, 200, 150])

    def test_bytes_stats_mean_min_max(self):
        stats = probe.compute_stats([
            {"bytes": 55083, "ms": 100.0},
            {"bytes": 55083, "ms": 200.0},
            {"bytes": 55083, "ms": 300.0},
        ])
        self.assertEqual(stats["bytes"]["mean"], 55083)
        self.assertEqual(stats["bytes"]["min"], 55083)
        self.assertEqual(stats["bytes"]["max"], 55083)


class TestLatencyParsing(unittest.TestCase):
    def test_mean_latency(self):
        stats = probe.compute_stats([
            {"bytes": 10, "ms": 834.645},
            {"bytes": 10, "ms": 850.869},
            {"bytes": 10, "ms": 859.552},
            {"bytes": 10, "ms": 881.170},
            {"bytes": 10, "ms": 1528.965},
        ])
        self.assertAlmostEqual(stats["ms"]["mean"], 991.0402, places=3)

    def test_p95_nearest_rank(self):
        # 5 个值时 nearest-rank p95 = 第 ceil(0.95*5)=5 个 = 最大值。
        stats = probe.compute_stats([
            {"bytes": 10, "ms": 834.645},
            {"bytes": 10, "ms": 850.869},
            {"bytes": 10, "ms": 859.552},
            {"bytes": 10, "ms": 881.170},
            {"bytes": 10, "ms": 1528.965},
        ])
        self.assertAlmostEqual(stats["ms"]["p95"], 1528.965, places=3)
        # 10 个值时 p95 = 第 10 个（最大值）。
        vals = [{"bytes": 1, "ms": float(i)} for i in range(1, 11)]
        self.assertEqual(probe.compute_stats(vals)["ms"]["p95"], 10.0)

    def test_compute_stats_rejects_empty(self):
        with self.assertRaises(ValueError):
            probe.compute_stats([])


class TestThresholdDecision(unittest.TestCase):
    def test_threshold_fail_when_mean_ms_over(self):
        # 耗时均值超 2 倍基线均值 -> FAIL。
        stats = probe.compute_stats([
            {"bytes": 55083, "ms": 3000.0},
            {"bytes": 55083, "ms": 3000.0},
        ])
        ok, reasons = probe.evaluate(stats)
        self.assertFalse(ok)
        self.assertTrue(any("mean ms" in r for r in reasons))

    def test_threshold_fail_when_p95_bytes_over(self):
        # 即使均值未超，p95 字节数超限也 FAIL。
        stats = probe.compute_stats([
            {"bytes": 55083, "ms": 100.0},
            {"bytes": 55083, "ms": 100.0},
            {"bytes": 55083, "ms": 100.0},
            {"bytes": 55083, "ms": 100.0},
            {"bytes": 200000, "ms": 100.0},
        ])
        ok, reasons = probe.evaluate(stats)
        self.assertFalse(ok)
        self.assertTrue(any("p95 bytes" in r for r in reasons))

    def test_threshold_pass_within_limits(self):
        # 本次实测 5 次采样（均值 991.04 ms / 55083 字节）应为 PASS。
        stats = probe.compute_stats([
            {"bytes": 55083, "ms": 1528.965},
            {"bytes": 55083, "ms": 834.645},
            {"bytes": 55083, "ms": 850.869},
            {"bytes": 55083, "ms": 881.170},
            {"bytes": 55083, "ms": 859.552},
        ])
        ok, reasons = probe.evaluate(stats)
        self.assertTrue(ok)
        self.assertEqual(reasons, [])


class TestDeltaComparison(unittest.TestCase):
    def test_delta_smaller_than_full(self):
        full = probe.compute_stats([{"bytes": 55083, "ms": 900.0}] * 3)
        cmp_ = probe.compare_delta(full, {"bytes": 1200, "ms": 300.0})
        self.assertAlmostEqual(cmp_["ratio"], 1200 / 55083, places=4)
        self.assertLess(cmp_["ratio"], 1.0)

    def test_delta_ratio_one_when_equal(self):
        # ratio 算术：差量字节与全量均值相等时 ratio = 1.0。
        # 注：本次实测 sinceSeq=5484 返全量是因为 5484 是过期序号
        # （请求时当前 seq 已是 5489），不是服务端忽略 sinceSeq；
        # 新鲜序号复测只回 28 字节 changed:false。
        full = probe.compute_stats([{"bytes": 55083, "ms": 991.04}] * 5)
        cmp_ = probe.compare_delta(full, {"bytes": 55083, "ms": 1574.398})
        self.assertEqual(cmp_["ratio"], 1.0)
        self.assertEqual(cmp_["delta_bytes"], 55083)


class TestOutputAndArgs(unittest.TestCase):
    def test_sample_table_format(self):
        table = probe.format_table([
            {"bytes": 55083, "ms": 1528.965},
            {"bytes": 55083, "ms": 834.645},
        ])
        lines = table.splitlines()
        self.assertEqual(lines[0], "#  bytes  ms")
        self.assertEqual(lines[1], "1  55083  1528.965")
        self.assertEqual(lines[2], "2  55083  834.645")

    def test_samples_arg_parsing(self):
        args = probe.parse_args(["--samples", "3"])
        self.assertEqual(args.samples, 3)
        self.assertEqual(probe.parse_args([]).samples, 5)
        self.assertEqual(probe.parse_args(["--since-seq", "5484"]).since_seq, "5484")


if __name__ == "__main__":
    unittest.main()
