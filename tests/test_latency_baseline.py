#!/usr/bin/env python3
"""Tests for latency_baseline.py. Stub HTTP only; no external network."""

import contextlib
import importlib.util
import io
import json
import socket
import socketserver
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location(
    "latency_baseline", ROOT / "latency_baseline.py")
lb = importlib.util.module_from_spec(spec)
sys.modules["latency_baseline"] = lb
spec.loader.exec_module(lb)

BASELINE = {"bus_ms": 570.0, "console_ms": 804.0}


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
