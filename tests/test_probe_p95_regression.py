#!/usr/bin/env python3
"""test_probe_p95_regression.py — probe_p95_regression.py 测试（标准库，不联网）。

脚本位于仓库根（tests/ 的上一级）。脚本不存在时全部测试失败。
运行：python3 tests/test_probe_p95_regression.py
或：  python3 -m unittest tests/test_probe_p95_regression.py
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SCRIPT = os.path.join(ROOT, "probe_p95_regression.py")
NOW = datetime(2026, 12, 13, 3, 0, 0, tzinfo=timezone.utc)


def row(hours_ago, service="ghostbus", ms=100.0, ok=True):
    ts = NOW - timedelta(hours=hours_ago)
    return json.dumps({"ts": ts.isoformat(), "service": service,
                       "ms": ms, "ok": ok})


def series(hours_ago, values, service="ghostbus"):
    return [row(hours_ago, service, float(v)) for v in values]


class ProbeP95RegressionTest(unittest.TestCase):
    def setUp(self):
        self.assertTrue(os.path.isfile(SCRIPT),
                        f"script missing: {SCRIPT}")

    def run_script(self, lines, extra_args=(), now=NOW):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "probe-history.jsonl")
            with open(path, "w", encoding="utf-8") as f:
                f.write("\n".join(lines) + ("\n" if lines else ""))
            return subprocess.run(
                [sys.executable, SCRIPT, "--input", path,
                 "--now", now.isoformat(), *extra_args],
                capture_output=True, text=True, timeout=30)

    def run_json(self, lines, **kw):
        r = self.run_script(lines, extra_args=("--json",), **kw)
        return r, json.loads(r.stdout)

    def service(self, report, name="ghostbus"):
        for s in report["services"]:
            if s["service"] == name:
                return s
        self.fail(f"service {name} not in report: {report}")

    def test_p95_hand_calc(self):
        # 20 个样本 10,20,...,200：rank=0.95*19=18.05，
        # p95 = 190*0.95 + 200*0.05 = 190.5（手算）
        values = [10 * i for i in range(1, 21)]
        lines = series(1, values) + series(30, values)
        r, report = self.run_json(lines)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        s = self.service(report)
        self.assertEqual(s["recent"]["p95_ms"], 190.5)
        self.assertEqual(s["previous"]["p95_ms"], 190.5)
        self.assertEqual(s["status"], "ok")
        self.assertEqual(s["delta_ms"], 0.0)
        self.assertFalse(report["regression"])

    def test_regression_both_conditions(self):
        # previous p95=100，recent p95=260：+160% 且 +160ms，双条件满足
        lines = series(30, [100] * 10) + series(1, [260] * 10)
        r, report = self.run_json(lines)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        s = self.service(report)
        self.assertEqual(s["status"], "regression")
        self.assertEqual(s["delta_ms"], 160.0)
        self.assertEqual(s["pct_change"], 160.0)
        self.assertTrue(report["regression"])

    def test_pct_only_no_regression(self):
        # +60% 但只涨 60ms（<=100ms）：不判 regression
        lines = series(30, [100] * 10) + series(1, [160] * 10)
        r, report = self.run_json(lines)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.service(report)["status"], "ok")

    def test_delta_only_no_regression(self):
        # 涨 200ms 但只涨 20%（<=50%）：不判 regression
        lines = series(30, [1000] * 10) + series(1, [1200] * 10)
        r, report = self.run_json(lines)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.service(report)["status"], "ok")

    def test_exact_thresholds_no_regression(self):
        # 恰好 +50% 且恰好 +100ms：严格超过才算，不判 regression
        lines = series(30, [200] * 10) + series(1, [300] * 10)
        r, report = self.run_json(lines)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        s = self.service(report)
        self.assertEqual(s["pct_change"], 50.0)
        self.assertEqual(s["delta_ms"], 100.0)
        self.assertEqual(s["status"], "ok")

    def test_insufficient_recent(self):
        lines = series(30, [100] * 10) + series(1, [900] * 4)
        r, report = self.run_json(lines)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        s = self.service(report)
        self.assertEqual(s["status"], "insufficient")
        self.assertIsNone(s["recent"]["p95_ms"])
        self.assertEqual(s["recent"]["ok_count"], 4)

    def test_insufficient_previous(self):
        lines = series(30, [100] * 3) + series(1, [900] * 10)
        r, report = self.run_json(lines)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        s = self.service(report)
        self.assertEqual(s["status"], "insufficient")
        self.assertIsNone(s["previous"]["p95_ms"])

    def test_bad_lines_counted_and_skipped(self):
        lines = series(30, [100] * 10) + series(1, [110] * 10) + [
            "not json",
            json.dumps({"ts": NOW.isoformat(), "service": "ghostbus"}),
            json.dumps({"ts": "2026-12-13T02:00:00",  # 无时区
                        "service": "ghostbus", "ms": 5, "ok": True}),
            json.dumps({"ts": NOW.isoformat(), "service": "ghostbus",
                        "ms": -1, "ok": True}),
            json.dumps({"ts": NOW.isoformat(), "service": "ghostbus",
                        "ms": True, "ok": True}),
            "",  # 空行忽略不计数
        ]
        r, report = self.run_json(lines)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(report["bad_lines"], 5)
        self.assertEqual(self.service(report)["status"], "ok")

    def test_failed_probes_excluded_from_p95(self):
        # ok=false 的大耗时不进 p95，但计入 count
        lines = (series(30, [100] * 10) + series(1, [110] * 10)
                 + [row(1, ms=99999.0, ok=False)] * 3)
        r, report = self.run_json(lines)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        s = self.service(report)
        self.assertEqual(s["recent"]["count"], 13)
        self.assertEqual(s["recent"]["ok_count"], 10)
        self.assertEqual(s["recent"]["p95_ms"], 110.0)
        self.assertEqual(s["status"], "ok")

    def test_window_boundary_partition(self):
        # 恰好 24h 前的样本落 previous；恰好 48h 前与未来样本忽略
        lines = (series(24, [100] * 10) + series(1, [110] * 10)
                 + series(48, [9999] * 10) + series(-1, [9999] * 10))
        r, report = self.run_json(lines)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        s = self.service(report)
        self.assertEqual(s["previous"]["ok_count"], 10)
        self.assertEqual(s["previous"]["p95_ms"], 100.0)
        self.assertEqual(s["recent"]["ok_count"], 10)
        self.assertEqual(s["status"], "ok")

    def test_multiple_services_independent(self):
        lines = (series(30, [100] * 10, "ghostbus")
                 + series(1, [300] * 10, "ghostbus")
                 + series(30, [50] * 10, "fleet-ws")
                 + series(1, [55] * 10, "fleet-ws")
                 + series(1, [80] * 2, "fleet-console"))
        r, report = self.run_json(lines)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertEqual(self.service(report, "ghostbus")["status"],
                         "regression")
        self.assertEqual(self.service(report, "fleet-ws")["status"], "ok")
        self.assertEqual(self.service(report, "fleet-console")["status"],
                         "insufficient")

    def test_json_fields_and_text_mode(self):
        lines = series(30, [100] * 10) + series(1, [260] * 10)
        r, report = self.run_json(lines)
        self.assertEqual(r.returncode, 1)
        for key in ("now", "input", "bad_lines", "services", "regression"):
            self.assertIn(key, report)
        s = self.service(report)
        for key in ("service", "status", "recent", "previous",
                    "delta_ms", "pct_change"):
            self.assertIn(key, s)
        for window in ("recent", "previous"):
            for key in ("count", "ok_count", "p95_ms"):
                self.assertIn(key, s[window])
        text = self.run_script(lines)
        self.assertEqual(text.returncode, 1)
        self.assertIn("ghostbus: regression", text.stdout)
        self.assertIn("bad_lines=0", text.stdout)

    def test_now_injection_shifts_windows(self):
        # 同一份数据，把 now 推后 24h：原 recent 变 previous，
        # 新 recent 无样本 -> insufficient，退出 0
        lines = series(30, [100] * 10) + series(1, [260] * 10)
        later = NOW + timedelta(hours=24)
        r, report = self.run_json(lines, now=later)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        s = self.service(report)
        self.assertEqual(s["status"], "insufficient")
        self.assertEqual(s["previous"]["p95_ms"], 260.0)

    def test_missing_input_exits_2(self):
        r = subprocess.run(
            [sys.executable, SCRIPT, "--input",
             os.path.join(tempfile.gettempdir(), "no-such-probe-1042.jsonl"),
             "--now", NOW.isoformat()],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)


if __name__ == "__main__":
    unittest.main(verbosity=2)
