#!/usr/bin/env python3
"""Tests for event_growth_report.py (task #1074).

Run: python3 -m unittest discover -s tests -v
EVENT_GROWTH_SCRIPT can point at another script for baseline comparison
(an unrelated script or a missing file must fail this suite).
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get(
    "EVENT_GROWTH_SCRIPT",
    os.path.join(HERE, "..", "event_growth_report.py"))


def run(payload=None, raw=None, extra=(), path=None):
    """Run the script; payload is dumped as JSON unless raw/path given."""
    tmp = None
    if path is None:
        fd, tmp = tempfile.mkstemp(suffix=".json")
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(raw if raw is not None else json.dumps(payload))
        path = tmp
    try:
        return subprocess.run(
            [sys.executable, SCRIPT, "--from-json", path, *extra],
            capture_output=True, text=True, timeout=30)
    finally:
        if tmp:
            os.unlink(tmp)


def run_json(payload):
    r = run(payload, extra=("--json",))
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


class EventGrowthReportTest(unittest.TestCase):
    def test_cross_day_jst_boundary(self):
        # UTC 14:59:59 -> JST 23:59:59 same day; UTC 15:00 -> JST next day.
        rep = run_json([
            {"seq": 1, "at": "2026-12-13T14:59:59Z", "type": "a"},
            {"seq": 2, "at": "2026-12-13T15:00:00Z", "type": "a"},
        ])
        self.assertEqual([(d["date"], d["count"]) for d in rep["days"]],
                         [("2026-12-13", 1), ("2026-12-14", 1)])
        self.assertEqual(rep["coverage_days"], 2)
        self.assertEqual(rep["daily_avg"], 1.0)

    def test_same_day_multi_type_top5_order(self):
        events = ([{"seq": i, "at": "2026-12-13T01:00:00Z", "type": "beta"}
                   for i in range(1, 4)]
                  + [{"seq": i, "at": "2026-12-13T02:00:00Z", "type": "alpha"}
                     for i in range(4, 7)]
                  + [{"seq": 7, "at": "2026-12-13T03:00:00Z", "type": "gamma"}])
        rep = run_json({"events": events})
        self.assertEqual(rep["total"], 7)
        self.assertEqual(rep["days"][0]["count"], 7)
        # count desc, name asc on ties
        self.assertEqual(rep["top_types"], [
            {"type": "alpha", "count": 3},
            {"type": "beta", "count": 3},
            {"type": "gamma", "count": 1}])
        self.assertEqual(rep["days"][0]["top_types"], rep["top_types"])

    def test_top5_truncates_to_five(self):
        events = [{"seq": i, "at": "2026-12-13T00:00:00Z",
                   "type": f"t{i}"} for i in range(1, 9)]
        rep = run_json(events)
        self.assertEqual(len(rep["top_types"]), 5)
        self.assertEqual([t["type"] for t in rep["top_types"]],
                         ["t1", "t2", "t3", "t4", "t5"])

    def test_empty_array(self):
        rep = run_json([])
        self.assertEqual(rep["total"], 0)
        self.assertEqual(rep["undated"], 0)
        self.assertIsNone(rep["seq_min"])
        self.assertIsNone(rep["seq_span"])
        self.assertEqual(rep["coverage_days"], 0)
        self.assertEqual(rep["daily_avg"], 0.0)
        self.assertEqual(rep["days"], [])

    def test_undated_counted_not_dropped(self):
        rep = run_json([
            {"seq": 10, "type": "a"},                       # no at/ts
            {"seq": 11, "at": "not-a-time", "type": "b"},   # unparseable
            {"seq": 12, "ts": "2026-12-13T00:00:00Z", "type": "a"},
        ])
        self.assertEqual(rep["total"], 3)
        self.assertEqual(rep["undated"], 2)
        self.assertEqual(rep["dated"], 1)
        self.assertEqual(rep["seq_min"], 10)
        self.assertEqual(rep["seq_max"], 12)
        self.assertEqual(rep["seq_span"], 2)

    def test_seq_span_and_daily_avg_rounding(self):
        rep = run_json([
            {"seq": 100, "at": "2026-12-10T00:00:00Z", "type": "a"},
            {"seq": 250, "at": "2026-12-12T00:00:00Z", "type": "a"},
        ])
        self.assertEqual(rep["seq_span"], 150)
        self.assertEqual(rep["coverage_days"], 3)   # 12-10..12-12 JST
        self.assertEqual(rep["daily_avg"], 0.7)     # 2/3, one decimal
        self.assertEqual([d["count"] for d in rep["days"]], [1, 0, 1])

    def test_epoch_ts_and_offset_at(self):
        rep = run_json([
            {"seq": 1, "ts": 1765584000, "type": "a"},        # 2025-12-13 UTC
            {"seq": 2, "at": "2026-12-14T00:30:00+09:00", "type": "a"},
        ])
        self.assertEqual(rep["undated"], 0)
        self.assertEqual(rep["last_day"], "2026-12-14")

    def test_text_output_mentions_key_numbers(self):
        r = run([{"seq": 5, "at": "2026-12-13T00:00:00Z", "type": "x"}])
        self.assertEqual(r.returncode, 0)
        self.assertIn("total: 1", r.stdout)
        self.assertIn("2026-12-13", r.stdout)
        self.assertIn("daily_avg: 1.0", r.stdout)

    def test_bad_inputs_exit_2(self):
        self.assertEqual(run(path="/nonexistent/export.json").returncode, 2)
        self.assertEqual(run(raw="{not json").returncode, 2)
        self.assertEqual(run({"nope": []}).returncode, 2)
        self.assertEqual(run({"events": "x"}).returncode, 2)
        self.assertEqual(run([{"seq": "7", "type": "a"}]).returncode, 2)
        self.assertEqual(run([{"type": "a"}]).returncode, 2)
        self.assertEqual(run([42]).returncode, 2)


if __name__ == "__main__":
    unittest.main()
