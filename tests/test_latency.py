#!/usr/bin/env python3
"""Tests for latency modules (merged candidate, task #1714).

合并自 tests/test_latency_baseline.py 与
tests/test_latency_regression_check.py（#1680 latency 两件组）。
内分单体/结合/系统三组，原文件名作节名保追溯；断言原文不改。
单体/结合节为 regression_check 的纯判定类与 CLI 类（原类整段搬运）；
系统节为 latency_baseline 整类（桩 HTTP 服务 + run 端到端，类内含
median/阈值等单体方法，未拆类以保类名/方法名/断言原文）。
Stub HTTP only; no external network.
"""

import contextlib
import importlib.util
import io
import json
import os
import socket
import socketserver
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import latency_regression_check as check

spec = importlib.util.spec_from_file_location(
    "latency_baseline", ROOT / "latency_baseline.py")
lb = importlib.util.module_from_spec(spec)
sys.modules["latency_baseline"] = lb
spec.loader.exec_module(lb)

BASELINE = {"bus_ms": 570.0, "console_ms": 804.0}


# ============================================================
# 单体组（unit）
# ============================================================

# ---- tests/test_latency_regression_check.py（纯判定类）----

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


# ============================================================
# 结合组（integration）
# ============================================================

# ---- tests/test_latency_regression_check.py（CLI 子进程类）----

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


# ============================================================
# 系统组（system）
# ============================================================

# ---- tests/test_latency_baseline.py ----

class StubHandler(BaseHTTPRequestHandler):
    """Serves /mcp (bus_agents) and /api/state like the real endpoints."""

    def log_message(self, *args):
        pass

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        self.rfile.read(length)
        body = json.dumps({
            "jsonrpc": "2.0", "id": 1,
            "result": {"content": [{"type": "text", "text": "{}"}]},
        }).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        body = b'{"ok": true}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def closed_port():
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return port


class ConnectProxyHandler(socketserver.BaseRequestHandler):
    """Minimal CONNECT proxy: answers 200 to CONNECT, then closes."""

    def handle(self):
        buf = b""
        try:
            self.request.settimeout(5)
            while b"\r\n\r\n" not in buf:
                chunk = self.request.recv(4096)
                if not chunk:
                    return
                buf += chunk
        except OSError:
            return
        if buf.startswith(b"CONNECT "):
            self.request.sendall(
                b"HTTP/1.1 200 Connection Established\r\n\r\n")


class ConnectProxyServer(socketserver.ThreadingTCPServer):
    daemon_threads = True
    allow_reuse_address = True


class LatencyBaselineTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), StubHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever,
                                      daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def opener(self):
        return lb.build_opener(None)

    # 1. median, odd count
    def test_median_odd(self):
        self.assertEqual(lb.median_ms([500, 100, 300, 200, 400]), 300.0)

    # 2. median, even count averages the middle pair; empty rejected
    def test_median_even_and_empty(self):
        self.assertEqual(lb.median_ms([100, 200, 300, 400]), 250.0)
        with self.assertRaises(ValueError):
            lb.median_ms([])

    # 3. append format: one JSON object per line with at/bus_ms/console_ms
    # plus the three segment fields (task #614)
    def test_append_sample_format(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "latency-baseline.jsonl"
            lb.append_sample(out, {"at": "2026-12-06T00:00:00Z",
                                   "bus_ms": 570.0, "console_ms": 804.0,
                                   "connect_tls_ms": 120.0, "mcp_ms": 450.0,
                                   "console_http_ms": 804.0})
            lb.append_sample(out, {"at": "2026-12-07T00:00:00Z",
                                   "bus_ms": 600.5, "console_ms": 900.0,
                                   "connect_tls_ms": 130.0, "mcp_ms": 470.5,
                                   "console_http_ms": 900.0})
            lines = out.read_text(encoding="utf-8").splitlines()
            self.assertEqual(len(lines), 2)
            first = json.loads(lines[0])
            self.assertEqual(set(first), {"at", "bus_ms", "console_ms",
                                          "connect_tls_ms", "mcp_ms",
                                          "console_http_ms"})
            self.assertEqual(first["bus_ms"], 570.0)
            self.assertEqual(first["connect_tls_ms"], 120.0)
            self.assertEqual(first["mcp_ms"], 450.0)
            self.assertEqual(first["console_http_ms"], 804.0)
            self.assertEqual(json.loads(lines[1])["console_ms"], 900.0)

    # 4. threshold boundary: exactly 2x is not a regression
    def test_regression_boundary_exactly_2x(self):
        self.assertEqual(
            lb.regression_flags(1140.0, 1608.0, BASELINE), [])

    # 5. over 2x flags only the item that exceeded
    def test_regression_flags_named_item(self):
        self.assertEqual(
            lb.regression_flags(1140.1, 804.0, BASELINE), ["bus_ms"])
        self.assertEqual(
            lb.regression_flags(570.0, 2000.0, BASELINE), ["console_ms"])
        self.assertEqual(
            lb.regression_flags(2000.0, 2000.0, BASELINE),
            ["bus_ms", "console_ms"])

    # 6. missing baseline file falls back to 570/804
    def test_baseline_file_missing(self):
        with tempfile.TemporaryDirectory() as tmp:
            missing = Path(tmp) / "latency-test-results.json"
            self.assertEqual(lb.load_baseline(missing), BASELINE)

    # 7. baseline file values are picked up
    def test_baseline_file_parsed(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "latency-test-results.json"
            path.write_text(json.dumps(
                {"bus_ms": 100, "console": {"median_ms": 200}}),
                encoding="utf-8")
            self.assertEqual(lb.load_baseline(path),
                             {"bus_ms": 100.0, "console_ms": 200.0})

    # 8. proxy derivation keeps host, forces port 3130
    def test_proxy_from_env(self):
        self.assertEqual(
            lb.proxy_from_env({"HTTPS_PROXY": "http://10.0.0.1:9999"}),
            "http://10.0.0.1:3130")
        self.assertIsNone(lb.proxy_from_env({}))

    # 9. stub end-to-end sampling returns positive medians
    def test_sample_against_stub(self):
        bus = lb.sample_bus(self.opener(),
                            f"http://127.0.0.1:{self.port}/mcp",
                            "key", "token", count=5, timeout=5)
        console = lb.sample_console(
            self.opener(), f"http://127.0.0.1:{self.port}/api/state",
            count=5, timeout=5)
        self.assertGreater(bus, 0)
        self.assertGreater(console, 0)

    # 10. relay unreachable -> MeasurementError naming the bus step
    def test_bus_unreachable(self):
        with self.assertRaises(lb.MeasurementError) as ctx:
            lb.sample_bus(self.opener(),
                          f"http://127.0.0.1:{closed_port()}/mcp",
                          "key", "token", count=1, timeout=2)
        self.assertEqual(ctx.exception.step, "bus")

    # 11. console unreachable -> MeasurementError naming the console step
    def test_console_unreachable(self):
        with self.assertRaises(lb.MeasurementError) as ctx:
            lb.sample_console(
                self.opener(),
                f"http://127.0.0.1:{closed_port()}/api/state",
                count=1, timeout=2)
        self.assertEqual(ctx.exception.step, "console")

    # 12. full run against stub appends one record and exits 0;
    # the record carries all three segment fields, each positive,
    # the segments sum to about bus+console, and the old fields keep
    # their meaning (task #614)
    def test_run_end_to_end_stub(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            (tmp / "relay-key.txt").write_text("key\n", encoding="utf-8")
            (tmp / "chovy-agent-token.txt").write_text(
                "token\n", encoding="utf-8")
            out = tmp / "latency-baseline.jsonl"
            rc = lb.run([
                "--bus-url", f"http://127.0.0.1:{self.port}/mcp",
                "--console-url", f"http://127.0.0.1:{self.port}/api/state",
                "--baseline-file", str(tmp / "latency-test-results.json"),
                "--out", str(out),
                "--relay-key-file", str(tmp / "relay-key.txt"),
                "--token-file", str(tmp / "chovy-agent-token.txt"),
                "--timeout", "5", "--proxy", "",
            ])
            self.assertEqual(rc, 0)
            lines = out.read_text(encoding="utf-8").splitlines()
            self.assertEqual(len(lines), 1)
            record = json.loads(lines[0])
            self.assertEqual(set(record), {"at", "bus_ms", "console_ms",
                                           "connect_tls_ms", "mcp_ms",
                                           "console_http_ms"})
            self.assertGreater(record["bus_ms"], 0)
            self.assertGreater(record["console_ms"], 0)
            for field in ("connect_tls_ms", "mcp_ms", "console_http_ms"):
                self.assertGreater(record[field], 0)
            self.assertEqual(record["console_http_ms"],
                             record["console_ms"])
            self.assertLessEqual(record["mcp_ms"], record["bus_ms"])
            total = record["bus_ms"] + record["console_ms"]
            segments = (record["connect_tls_ms"] + record["mcp_ms"]
                        + record["console_http_ms"])
            self.assertAlmostEqual(segments, total, delta=max(50.0, total * 0.5))

    # 13. full run with console down exits non-zero, appends nothing
    def test_run_console_down_nonzero(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            (tmp / "relay-key.txt").write_text("key\n", encoding="utf-8")
            (tmp / "chovy-agent-token.txt").write_text(
                "token\n", encoding="utf-8")
            out = tmp / "latency-baseline.jsonl"
            rc = lb.run([
                "--bus-url", f"http://127.0.0.1:{self.port}/mcp",
                "--console-url",
                f"http://127.0.0.1:{closed_port()}/api/state",
                "--baseline-file", str(tmp / "latency-test-results.json"),
                "--out", str(out),
                "--relay-key-file", str(tmp / "relay-key.txt"),
                "--token-file", str(tmp / "chovy-agent-token.txt"),
                "--timeout", "2", "--proxy", "",
            ])
            self.assertNotEqual(rc, 0)
            self.assertFalse(out.exists())

    # 14. direct CONNECT+TLS probe (no proxy) returns a positive median
    def test_measure_connect_direct_positive(self):
        value = lb.measure_connect_tls_ms(
            None, f"http://127.0.0.1:{self.port}/mcp",
            count=3, timeout=5)
        self.assertGreater(value, 0)

    # 14b. CONNECT probe is floored at SEGMENT_FLOOR_MS: a loopback
    # median under 0.05 ms must not round to 0.0 in the record
    # (2026-12-09: test_run_end_to_end_stub flaked 5/12 parallel runs
    # with connect_tls_ms 0.0 before the floor was added).
    def test_measure_connect_floored(self):
        for _ in range(5):
            value = lb.measure_connect_tls_ms(
                None, f"http://127.0.0.1:{self.port}/mcp",
                count=5, timeout=5)
            self.assertGreaterEqual(value, lb.SEGMENT_FLOOR_MS)

    # 15. CONNECT probe through a proxy returns a positive median
    def test_measure_connect_via_proxy(self):
        with ConnectProxyServer(("127.0.0.1", 0),
                                ConnectProxyHandler) as proxy:
            thread = threading.Thread(target=proxy.serve_forever,
                                      daemon=True)
            thread.start()
            proxy_url = (f"http://127.0.0.1:"
                         f"{proxy.server_address[1]}")
            value = lb.measure_connect_tls_ms(
                proxy_url, f"http://127.0.0.1:{self.port}/mcp",
                count=3, timeout=5)
            self.assertGreater(value, 0)
            proxy.shutdown()

    # 16. CONNECT probe to a closed port fails naming the connect step
    def test_measure_connect_refused(self):
        with self.assertRaises(lb.MeasurementError) as ctx:
            lb.measure_connect_tls_ms(
                None, f"http://127.0.0.1:{closed_port()}/mcp",
                count=1, timeout=2)
        self.assertEqual(ctx.exception.step, "connect")

    # 17. bus split: mcp is bus minus connect, floored so it stays positive
    def test_split_bus_segments(self):
        connect, mcp = lb.split_bus_segments(1000.0, 200.0)
        self.assertEqual((connect, mcp), (200.0, 800.0))
        _, mcp = lb.split_bus_segments(100.0, 150.0)
        self.assertGreater(mcp, 0)
        self.assertEqual(mcp, lb.SEGMENT_FLOOR_MS)

    # 18. regression attribution: bus flag names the larger bus segment,
    # console flag names the console segment
    def test_regression_segments(self):
        record = {"connect_tls_ms": 900.0, "mcp_ms": 100.0,
                  "console_http_ms": 2000.0}
        self.assertEqual(
            lb.regression_segments(record, ["bus_ms"]),
            {"bus_ms": "connect_tls_ms"})
        record = {"connect_tls_ms": 100.0, "mcp_ms": 900.0,
                  "console_http_ms": 2000.0}
        self.assertEqual(
            lb.regression_segments(record, ["bus_ms"]),
            {"bus_ms": "mcp_ms"})
        self.assertEqual(
            lb.regression_segments(record, ["console_ms"]),
            {"console_ms": "console_http_ms"})
        self.assertEqual(
            lb.regression_segments(record, ["bus_ms", "console_ms"]),
            {"bus_ms": "mcp_ms", "console_ms": "console_http_ms"})
        self.assertEqual(lb.regression_segments(record, []), {})

    # 19. regression output names the segment that exceeded, in both the
    # JSON line and the human-readable line
    def test_run_regression_names_segment(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            (tmp / "relay-key.txt").write_text("key\n", encoding="utf-8")
            (tmp / "chovy-agent-token.txt").write_text(
                "token\n", encoding="utf-8")
            baseline = tmp / "latency-test-results.json"
            baseline.write_text(json.dumps(
                {"bus_ms": 0.1, "console_ms": 0.1}), encoding="utf-8")
            out = tmp / "latency-baseline.jsonl"
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                rc = lb.run([
                    "--bus-url", f"http://127.0.0.1:{self.port}/mcp",
                    "--console-url",
                    f"http://127.0.0.1:{self.port}/api/state",
                    "--baseline-file", str(baseline),
                    "--out", str(out),
                    "--relay-key-file", str(tmp / "relay-key.txt"),
                    "--token-file", str(tmp / "chovy-agent-token.txt"),
                    "--timeout", "5", "--proxy", "",
                ])
            self.assertEqual(rc, 0)
            output = buf.getvalue()
            first = json.loads(output.splitlines()[0])
            self.assertEqual(first["regression"], ["bus_ms", "console_ms"])
            # The named bus segment is whichever segment measured larger
            # in this run; on loopback both are sub-millisecond noise and
            # either can win (2026-12-09: hard-coding "mcp_ms" flaked
            # 2/12 parallel runs once connect_tls_ms was floored at 0.1).
            # The fixed mapping itself is covered by test_regression_segments.
            expected_bus = ("connect_tls_ms"
                            if first["connect_tls_ms"]
                            >= first["mcp_ms"]
                            else "mcp_ms")
            self.assertEqual(first["regression_segments"]["bus_ms"],
                             expected_bus)
            self.assertEqual(first["regression_segments"]["console_ms"],
                             "console_http_ms")
            self.assertIn(f"segment: {expected_bus}", output)
            self.assertIn("segment: console_http_ms", output)

    # 20. sampling failure at the connect step exits non-zero, appends
    # nothing (bus host unreachable)
    def test_run_connect_down_nonzero(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            (tmp / "relay-key.txt").write_text("key\n", encoding="utf-8")
            (tmp / "chovy-agent-token.txt").write_text(
                "token\n", encoding="utf-8")
            out = tmp / "latency-baseline.jsonl"
            rc = lb.run([
                "--bus-url", f"http://127.0.0.1:{closed_port()}/mcp",
                "--console-url",
                f"http://127.0.0.1:{self.port}/api/state",
                "--baseline-file", str(tmp / "latency-test-results.json"),
                "--out", str(out),
                "--relay-key-file", str(tmp / "relay-key.txt"),
                "--token-file", str(tmp / "chovy-agent-token.txt"),
                "--timeout", "2", "--proxy", "",
            ])
            self.assertNotEqual(rc, 0)
            self.assertFalse(out.exists())


if __name__ == "__main__":
    unittest.main()
