#!/usr/bin/env python3
"""Tests for latency_regression_check.py (task #750).

标准库 only，全部用桩 jsonl（临时文件里的假采样）离线跑：
不联网、不读令牌、不碰真实 latency-baseline.jsonl。

跑法（仓库根）：
  python3 -m unittest discover -s tests -p 'test_latency_regression_check.py'
单文件跑法（本目录）：
  python3 -m unittest test_latency_regression_check
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import latency_regression_check as check


def write_jsonl(records):
    """把记录列表写进一个临时 .jsonl，返回路径（调用方负责删除）。"""
    fd, path = tempfile.mkstemp(suffix=".jsonl")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        for record in records:
            fh.write(json.dumps(record, ensure_ascii=False) + "\n")
    return path


def sampler(at, bus_ms, console_ms, **extra):
    record = {"at": at, "bus_ms": bus_ms, "console_ms": console_ms}
    record.update(extra)
    return record


class TestFailOverThreshold(unittest.TestCase):
    def test_latest_bus_ms_over_threshold_is_fail(self):
        # 历史 bus_ms 平稳（5 笔 500），最新一笔 3000 远超阈值。
        records = [sampler(f"2026-12-09T0{i}:00:00Z", 500.0, 900.0)
                   for i in range(1, 6)]
        records.append(sampler("2026-12-09T06:00:00Z", 3000.0, 900.0))
        result = check.evaluate(records)
        self.assertEqual(result["verdict"], "FAIL")
        self.assertEqual(len(result["failed"]), 1)
        item = result["failed"][0]
        self.assertEqual(item["metric"], "bus.bus_ms")
        self.assertEqual(item["value"], 3000.0)
        # 阈值按历史（最新一笔除外）算：均值 500，p95 500，
        # 阈值 = max(2x500, 1.5x500) = 1000；最新一笔不抬高自己的阈值。
        self.assertAlmostEqual(item["threshold"], 1000.0)
        self.assertAlmostEqual(item["ratio"], 3.0)
        self.assertIn("bus.bus_ms", result["checked"])
        self.assertIn("console.console_ms", result["checked"])

    def test_cli_fail_exits_1(self):
        path = write_jsonl(
            [sampler("2026-12-09T01:00:00Z", 500.0, 900.0)] * 5
            + [sampler("2026-12-09T06:00:00Z", 3000.0, 900.0)])
        try:
            proc = subprocess.run(
                [sys.executable,
                 os.path.join(os.path.dirname(os.path.dirname(
                     os.path.abspath(__file__))),
                     "latency_regression_check.py"),
                 path, "--json"],
                capture_output=True, text=True)
            self.assertEqual(proc.returncode, 1)
            self.assertEqual(json.loads(proc.stdout)["verdict"], "FAIL")
        finally:
            os.unlink(path)


class TestPassWithinThreshold(unittest.TestCase):
    def test_stable_history_is_pass(self):
        records = [sampler(f"2026-12-09T0{i}:00:00Z", 480.0 + i * 10, 900.0)
                   for i in range(1, 6)]
        result = check.evaluate(records)
        self.assertEqual(result["verdict"], "PASS")
        self.assertEqual(result["failed"], [])
        self.assertEqual(result["skipped"], [])
        self.assertEqual(sorted(result["checked"]),
                         ["bus.bus_ms", "console.console_ms"])


class TestSkipSmallGroup(unittest.TestCase):
    def test_group_under_3_samples_is_skip_not_pass(self):
        # bus_list_tasks 只有 1 笔：SKIP；其余组正常 PASS。
        records = [sampler(f"2026-12-09T0{i}:00:00Z", 500.0, 900.0)
                   for i in range(1, 6)]
        records.append({"ts": "2026-12-09T19:00:00+09:00",
                        "op": "bus_list_tasks", "ms": 781,
                        "round": "18:49"})
        result = check.evaluate(records)
        self.assertEqual(result["verdict"], "PASS")
        self.assertEqual(result["skipped"],
                         [{"metric": "bus_list_tasks.ms", "samples": 1}])
        self.assertNotIn("bus_list_tasks.ms", result["checked"])

    def test_all_groups_small_is_skip_verdict(self):
        result = check.evaluate(
            [sampler("2026-12-09T01:00:00Z", 500.0, 900.0),
             sampler("2026-12-09T02:00:00Z", 510.0, 910.0)])
        self.assertEqual(result["verdict"], "SKIP")
        self.assertEqual(result["checked"], [])
        self.assertEqual(result["failed"], [])
        self.assertEqual(len(result["skipped"]), 2)


class TestBoundaryEqualThreshold(unittest.TestCase):
    def test_latest_equal_to_threshold_is_pass(self):
        # 构造边界：19 笔 90 作历史 + 最新一笔 180。
        # 历史均值 90，2x均值 = 180；历史 p95 = 90，1.5xp95 = 135；
        # 阈值 = max(180, 135) = 180，最新值恰好等于阈值，
        # 按“严格大于才算超标”判 PASS。
        records = [sampler(f"2026-12-09T0{i % 10}:00:00Z", 90.0, 90.0)
                   for i in range(1, 20)]
        records.append(sampler("2026-12-09T20:00:00Z", 180.0, 90.0))
        mean, p95, threshold = check.threshold_for(
            [r["bus_ms"] for r in records[:-1]])
        self.assertAlmostEqual(mean, 90.0)
        self.assertEqual(p95, 90.0)
        self.assertAlmostEqual(threshold, 180.0)
        result = check.evaluate(records)
        self.assertEqual(result["verdict"], "PASS")
        self.assertEqual(result["failed"], [])


class TestJsonShape(unittest.TestCase):
    def test_json_output_shape(self):
        path = write_jsonl(
            [sampler(f"2026-12-09T0{i}:00:00Z", 500.0, 900.0)
             for i in range(1, 6)]
            + [{"ts": "2026-12-09T19:00:00+09:00",
                "op": "bus_list_tasks", "ms": 781, "round": "18:49"}])
        try:
            proc = subprocess.run(
                [sys.executable,
                 os.path.join(os.path.dirname(os.path.dirname(
                     os.path.abspath(__file__))),
                     "latency_regression_check.py"),
                 path, "--json"],
                capture_output=True, text=True)
            self.assertEqual(proc.returncode, 0)
            # --json 只输出一行。
            self.assertEqual(len(proc.stdout.strip().splitlines()), 1)
            payload = json.loads(proc.stdout)
            self.assertEqual(set(payload),
                             {"verdict", "checked", "failed", "skipped"})
            self.assertEqual(payload["verdict"], "PASS")
            self.assertIsInstance(payload["checked"], list)
            self.assertEqual(payload["failed"], [])
            self.assertEqual(payload["skipped"],
                             [{"metric": "bus_list_tasks.ms", "samples": 1}])
        finally:
            os.unlink(path)


class TestThresholdReproduces734(unittest.TestCase):
    def test_threshold_reproduces_734(self):
        # #734 实测 5 次 api_state 采样（2026-12-09，README-734.md）：
        # 字节数 5 次恒为 55083；耗时 1528.965 / 834.645 / 850.869 /
        # 881.170 / 859.552。
        # 字节数：均值 55083，p95 55083，阈值 max(2x55083, 1.5x55083)
        #   = 110166，恰好复现 #734 的 110166 字节。
        # 耗时：均值 991.0402，2x均值 = 1982.0804，即 #734 的 1982.08 ms；
        #   但 p95 = 1528.965，1.5xp95 = 2293.4475 更大，所以新口径下
        #   的耗时阈值是 2293.4475 ms，高于 #734 的数——第一笔采样
        #   （1528.965 ms）是离群值，p95 腿占了上风。这是口径本身的
        #   结论，不是硬凑：2x均值那条腿仍精确复现 1982.08。
        records = [
            {"kind": "api_state", "bytes": 55083, "ms": 1528.965},
            {"kind": "api_state", "bytes": 55083, "ms": 834.645},
            {"kind": "api_state", "bytes": 55083, "ms": 850.869},
            {"kind": "api_state", "bytes": 55083, "ms": 881.170},
            {"kind": "api_state", "bytes": 55083, "ms": 859.552},
        ]
        series = check.extract_series(records)
        self.assertEqual(sorted(series),
                         [("api_state", "bytes"), ("api_state", "ms")])
        mean_b, p95_b, thr_b = check.threshold_for(series[("api_state", "bytes")])
        self.assertEqual(mean_b, 55083)
        self.assertEqual(p95_b, 55083)
        self.assertEqual(thr_b, 110166)
        mean_ms, p95_ms, thr_ms = check.threshold_for(series[("api_state", "ms")])
        self.assertAlmostEqual(mean_ms, 991.0402, places=3)
        self.assertAlmostEqual(2 * mean_ms, 1982.08, places=2)
        self.assertAlmostEqual(p95_ms, 1528.965, places=3)
        self.assertAlmostEqual(thr_ms, 2293.4475, places=3)
        self.assertGreater(thr_ms, 1982.08)

    def test_api_state_latest_over_new_threshold_fails(self):
        # 同上 5 笔历史，再加最新一笔耗时 2500 ms（> 2293.4475）-> FAIL。
        records = [
            {"kind": "api_state", "bytes": 55083, "ms": 1528.965},
            {"kind": "api_state", "bytes": 55083, "ms": 834.645},
            {"kind": "api_state", "bytes": 55083, "ms": 850.869},
            {"kind": "api_state", "bytes": 55083, "ms": 881.170},
            {"kind": "api_state", "bytes": 55083, "ms": 859.552},
            {"kind": "api_state", "bytes": 55083, "ms": 2500.0},
        ]
        result = check.evaluate(records)
        self.assertEqual(result["verdict"], "FAIL")
        self.assertEqual([f["metric"] for f in result["failed"]],
                         ["api_state.ms"])
        self.assertAlmostEqual(result["failed"][0]["threshold"], 2293.4475,
                               places=3)


class TestGrouping(unittest.TestCase):
    def test_segments_group_into_bus_mcp_console(self):
        # #614 三段字段：connect_tls_ms 归 bus，mcp_ms 归 mcp，
        # console_http_ms 归 console。
        records = [sampler("2026-12-09T01:00:00Z", 500.0, 900.0,
                           connect_tls_ms=250.0, mcp_ms=250.0,
                           console_http_ms=900.0)
                   for _ in range(4)]
        series = check.extract_series(records)
        self.assertEqual(sorted(series), [
            ("bus", "bus_ms"), ("bus", "connect_tls_ms"),
            ("console", "console_http_ms"), ("console", "console_ms"),
            ("mcp", "mcp_ms")])

    def test_kind_records_group_by_kind(self):
        series = check.extract_series([
            {"kind": "api_state", "bytes": 100, "ms": 10.0},
            {"kind": "api_state", "bytes": 110, "ms": 11.0},
        ])
        self.assertEqual(sorted(series),
                         [("api_state", "bytes"), ("api_state", "ms")])


class TestErrors(unittest.TestCase):
    def test_missing_file_errors_nonzero_not_pass(self):
        proc = subprocess.run(
            [sys.executable,
             os.path.join(os.path.dirname(os.path.dirname(
                 os.path.abspath(__file__))),
                 "latency_regression_check.py"),
             "/tmp/does-not-exist-750.jsonl", "--json"],
            capture_output=True, text=True)
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("error", proc.stderr)
        self.assertNotIn("PASS", proc.stdout)

    def test_bad_json_line_errors_nonzero(self):
        fd, path = tempfile.mkstemp(suffix=".jsonl")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write('{"at": "2026-12-09T01:00:00Z", "bus_ms": 500.0}\n')
                fh.write('this is not json\n')
            with self.assertRaises(check.CheckError):
                check.load_records(path)
            proc = subprocess.run(
                [sys.executable,
                 os.path.join(os.path.dirname(os.path.dirname(
                     os.path.abspath(__file__))),
                     "latency_regression_check.py"),
                 path, "--json"],
                capture_output=True, text=True)
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn("error", proc.stderr)
            self.assertNotIn('"verdict": "PASS"', proc.stdout)
        finally:
            os.unlink(path)

    def test_empty_file_errors(self):
        fd, path = tempfile.mkstemp(suffix=".jsonl")
        os.close(fd)
        try:
            proc = subprocess.run(
                [sys.executable,
                 os.path.join(os.path.dirname(os.path.dirname(
                     os.path.abspath(__file__))),
                     "latency_regression_check.py"),
                 path],
                capture_output=True, text=True)
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn("error", proc.stderr)
        finally:
            os.unlink(path)


if __name__ == "__main__":
    unittest.main()
