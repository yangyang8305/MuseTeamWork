#!/usr/bin/env python3
"""probe_history_stats.py 测试（任务 #908），临时文件走 tempfile。"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(os.path.dirname(HERE), "probe_history_stats.py")
if not os.path.exists(SCRIPT):  # 入仓后脚本在仓库根、测试在 tests/
    SCRIPT = os.path.join(os.path.dirname(HERE), "probe_history_stats.py")
NOW = datetime(2026, 12, 11, 8, 0, 0, tzinfo=timezone.utc)
NOW_ISO = NOW.isoformat()


def row(service, ms, ok=True, minutes_ago=10):
    ts = (NOW - timedelta(minutes=minutes_ago)).isoformat()
    return json.dumps({"ts": ts, "service": service, "ms": ms, "ok": ok})


class ProbeHistoryStatsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.file = os.path.join(self.tmp.name, "history.jsonl")

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, lines):
        with open(self.file, "w", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")

    def run_cli(self, *extra, env=None):
        full_env = dict(os.environ)
        full_env.pop("PROBE_P95_WARN_MS", None)
        full_env.pop("PROBE_JITTER_WARN_MS", None)
        if env:
            full_env.update(env)
        return subprocess.run(
            [sys.executable, SCRIPT, *extra],
            capture_output=True, text=True, env=full_env)

    def stats_json(self, *extra, env=None):
        r = self.run_cli("--stats", "--file", self.file, "--now", NOW_ISO,
                         "--json", *extra, env=env)
        return r, json.loads(r.stdout) if r.stdout.strip() else None

    def test_24_samples_median_p95_hand_computed(self):
        # 10,20,...,240 共 24 笔。线性插值 type-7：
        # 中位 rank=0.5*23=11.5 -> (120+130)/2=125.0
        # p95 rank=0.95*23=21.85 -> 220+0.85*10=228.5，抖动=103.5
        self.write([row("ghostbus", ms) for ms in range(10, 241, 10)])
        r, data = self.stats_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        s = data["services"]["ghostbus"]
        self.assertEqual(s["count"], 24)
        self.assertEqual(s["success_rate_pct"], 100.0)
        self.assertEqual(s["median_ms"], 125.0)
        self.assertEqual(s["p95_ms"], 228.5)
        self.assertEqual(s["jitter_ms"], 103.5)
        self.assertEqual(data["bad_lines"], 0)

    def test_huge_sample_moves_p95(self):
        base = [row("ghostbus", 100) for _ in range(19)]
        self.write(base + [row("ghostbus", 100)])
        _, data = self.stats_json()
        self.assertEqual(data["services"]["ghostbus"]["p95_ms"], 100.0)
        self.write(base + [row("ghostbus", 10000)])
        r, data = self.stats_json()
        # 20 笔 p95 rank=0.95*19=18.05，排序后第 18/19 位（0 起）
        # 为 100/10000：100*0.95+10000*0.05=595.0
        self.assertEqual(data["services"]["ghostbus"]["p95_ms"], 595.0)
        # 压低阈值验证 warning 退出码
        r, _ = self.stats_json("--p95-warn-ms", "500")
        self.assertEqual(r.returncode, 10)

    def test_jitter_over_threshold_exit_10(self):
        # 中位约 100、p95 远超，抖动 > 1500
        self.write([row("fleet-ws", 100) for _ in range(20)]
                   + [row("fleet-ws", 5000) for _ in range(4)])
        r = self.run_cli("--stats", "--file", self.file, "--now", NOW_ISO)
        self.assertEqual(r.returncode, 10)
        self.assertIn("warning: fleet-ws jitter", r.stdout)

    def test_normal_exit_0_no_warning(self):
        self.write([row(svc, 50 + i) for svc in
                    ("ghostbus", "fleet-ws", "fleet-console")
                    for i in range(6)])
        r = self.run_cli("--stats", "--file", self.file, "--now", NOW_ISO)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNotIn("warning:", r.stdout)
        self.assertIn("ghostbus: count=6", r.stdout)

    def test_bad_lines_skipped_and_counted(self):
        self.write([row("ghostbus", 100) for _ in range(5)]
                   + ["not json", '{"ts": "x"}',
                      row("unknown-svc", 100),
                      json.dumps({"ts": NOW_ISO, "service": "ghostbus",
                                  "ms": -1, "ok": True}),
                      json.dumps({"ts": NOW_ISO, "service": "ghostbus",
                                  "ms": 100, "ok": "yes"})])
        r, data = self.stats_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(data["bad_lines"], 5)
        self.assertEqual(data["services"]["ghostbus"]["count"], 5)

    def test_ok_false_counts_rate_not_percentiles(self):
        self.write([row("ghostbus", 100) for _ in range(5)]
                   + [row("ghostbus", 99999, ok=False) for _ in range(5)])
        r, data = self.stats_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        s = data["services"]["ghostbus"]
        self.assertEqual(s["count"], 10)
        self.assertEqual(s["ok_count"], 5)
        self.assertEqual(s["success_rate_pct"], 50.0)
        self.assertEqual(s["median_ms"], 100.0)
        self.assertEqual(s["p95_ms"], 100.0)

    def test_insufficient_below_5_ok(self):
        self.write([row("fleet-console", 100) for _ in range(4)])
        r, data = self.stats_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        s = data["services"]["fleet-console"]
        self.assertEqual(s["status"], "insufficient")
        self.assertIsNone(s["median_ms"])
        self.assertIsNone(s["p95_ms"])
        self.assertIsNone(s["jitter_ms"])

    def test_old_rows_outside_window_excluded(self):
        self.write([row("ghostbus", 100, minutes_ago=10) for _ in range(5)]
                   + [row("ghostbus", 9999, minutes_ago=60 * 25)
                      for _ in range(5)])
        r, data = self.stats_json("--hours", "24")
        self.assertEqual(r.returncode, 0, r.stderr)
        s = data["services"]["ghostbus"]
        self.assertEqual(s["count"], 5)
        self.assertEqual(s["p95_ms"], 100.0)
        self.assertEqual(data["rows_in_window"], 5)

    def test_json_structure(self):
        self.write([row("ghostbus", 100 + i) for i in range(6)])
        r, data = self.stats_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        for key in ("file", "hours", "generated_at", "bad_lines",
                    "rows_in_window", "thresholds", "services", "warnings"):
            self.assertIn(key, data)
        self.assertEqual(set(data["services"]),
                         {"ghostbus", "fleet-ws", "fleet-console"})
        self.assertEqual(data["thresholds"],
                         {"p95_warn_ms": 2000.0, "jitter_warn_ms": 1500.0})
        self.assertEqual(data["warnings"], [])

    def test_append_then_read_back(self):
        for i in range(5):
            r = self.run_cli("--append", "ghostbus", str(100 + i), "true",
                             "--file", self.file, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
        r = self.run_cli("--append", "ghostbus", "0", "false",
                         "--file", self.file, "--now", NOW_ISO)
        self.assertEqual(r.returncode, 0, r.stderr)
        r, data = self.stats_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        s = data["services"]["ghostbus"]
        self.assertEqual(s["count"], 6)
        self.assertEqual(s["ok_count"], 5)
        self.assertEqual(s["median_ms"], 102.0)

    def test_missing_file_exit_nonzero_not_10(self):
        r = self.run_cli("--stats", "--file",
                         os.path.join(self.tmp.name, "nope.jsonl"),
                         "--now", NOW_ISO)
        self.assertEqual(r.returncode, 2)
        self.assertIn("not found", r.stderr)

    def test_all_bad_exit_nonzero_not_10(self):
        self.write(["garbage", "{bad json"])
        r = self.run_cli("--stats", "--file", self.file, "--now", NOW_ISO)
        self.assertEqual(r.returncode, 2)
        self.assertIn("no valid rows", r.stderr)

    def test_threshold_env_override(self):
        self.write([row("ghostbus", 100) for _ in range(5)]
                   + [row("ghostbus", 300) for _ in range(5)])
        r, _ = self.stats_json()
        self.assertEqual(r.returncode, 0)
        r, data = self.stats_json(env={"PROBE_P95_WARN_MS": "200"})
        self.assertEqual(r.returncode, 10)
        self.assertTrue(any("p95" in w for w in data["warnings"]))


if __name__ == "__main__":
    unittest.main()
