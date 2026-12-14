#!/usr/bin/env python3
"""test_round_check_timing_trend.py — timing 历史落账与慢项趋势行（#1168）。

离线跑：临时 timing-history.jsonl + 注入时刻，核对落账一行可解析 /
关落账不写 / 中位可手算 / Top1 计数 / 样本不足 insufficient /
趋势行位置在 timing 行后 / --json 字段 / 落账失败不改退出码 /
24h 窗口边界 / 坏行跳过。
定位被测文件：$ROUND_CHECK2_PATH 优先，否则 tests/ 上一级 round_check2.py。
"""
import contextlib
import importlib.util
import io
import json
import os
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
RC_PATH = os.environ.get("ROUND_CHECK2_PATH") or os.path.join(
    HERE, "..", "round_check2.py")
_spec = importlib.util.spec_from_file_location(
    "round_check2_under_test_1168", RC_PATH)
rc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(rc)

NOW = "2026-12-14T10:49:00+09:00"


def timing(total, top):
    return {"total_seconds": total,
            "per_check": [{"num": "①", "name": top, "seconds": total}],
            "slowest": [{"num": "①", "name": top, "seconds": total}]}


class FakeChecker:
    probe_results = []

    def __init__(self, fail_methods=()):
        for _num, _name, method in rc.CHECKS:
            setattr(self, method,
                    lambda m=method: (m not in fail_methods, {}))


class TimingTrendTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.tmp.name, "timing-history.jsonl")

    def tearDown(self):
        self.tmp.cleanup()

    def seed(self, rows):
        with open(self.path, "w", encoding="utf-8") as f:
            for at, total, top in rows:
                f.write(json.dumps(
                    {"at": at, "total_seconds": total,
                     "per_check": [], "slowest": [{"name": top}]},
                    ensure_ascii=False) + "\n")

    def run_main(self, argv, fail_methods=()):
        real_secret, real_checker = rc.read_secret, rc.Checker
        rc.read_secret = lambda *a, **k: "x"
        rc.Checker = lambda *a, **k: FakeChecker(fail_methods)
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out):
                code = rc.main(argv)
        finally:
            rc.read_secret, rc.Checker = real_secret, real_checker
        return code, out.getvalue()

    def base_argv(self, extra=()):
        return ["--no-probe-history", "--timing-history-file", self.path,
                "--timing-now", NOW, *extra]

    def test_record_appends_one_parseable_line(self):
        ok, err = rc.record_timing_history(
            timing(36.136, "待审与告警条数"), path=self.path, now=NOW)
        self.assertTrue(ok)
        self.assertIsNone(err)
        lines = open(self.path, encoding="utf-8").read().splitlines()
        self.assertEqual(len(lines), 1)
        row = json.loads(lines[0])
        self.assertEqual(row["at"], "2026-12-14T10:49:00+09:00")
        self.assertEqual(row["total_seconds"], 36.136)
        self.assertEqual(row["per_check"][0]["name"], "待审与告警条数")
        self.assertEqual(row["slowest"][0]["name"], "待审与告警条数")

    def test_record_disabled_writes_nothing(self):
        ok, err = rc.record_timing_history(
            timing(1.0, "A"), path=self.path, now=NOW, enabled=False)
        self.assertFalse(ok)
        self.assertIsNone(err)
        self.assertFalse(os.path.exists(self.path))

    def test_median_hand_computed_odd_and_even(self):
        self.seed([("2026-12-14T08:49:00+09:00", 10.0, "A"),
                   ("2026-12-14T09:49:00+09:00", 30.0, "B"),
                   ("2026-12-14T10:49:00+09:00", 20.0, "A")])
        s = rc.timing_trend_status(path=self.path, now=NOW)
        self.assertEqual(s["samples"], 3)
        self.assertEqual(s["median_total_seconds"], 20.0)
        self.assertEqual(s["status"], "ok")
        self.seed([("2026-12-14T07:49:00+09:00", 10.0, "A"),
                   ("2026-12-14T08:49:00+09:00", 20.0, "A"),
                   ("2026-12-14T09:49:00+09:00", 30.0, "B"),
                   ("2026-12-14T10:49:00+09:00", 41.0, "B")])
        s = rc.timing_trend_status(path=self.path, now=NOW)
        self.assertEqual(s["median_total_seconds"], 25.0)

    def test_top_slow_counts(self):
        self.seed([("2026-12-14T08:49:00+09:00", 10.0, "慢甲"),
                   ("2026-12-14T09:49:00+09:00", 30.0, "慢乙"),
                   ("2026-12-14T10:49:00+09:00", 20.0, "慢甲")])
        s = rc.timing_trend_status(path=self.path, now=NOW)
        self.assertEqual(s["top_slow"], {"name": "慢甲", "count": 2})
        self.assertIn("top_slow=慢甲:2", s["line"])

    def test_insufficient_under_three_samples(self):
        self.seed([("2026-12-14T09:49:00+09:00", 10.0, "A"),
                   ("2026-12-14T10:49:00+09:00", 20.0, "A")])
        s = rc.timing_trend_status(path=self.path, now=NOW)
        self.assertEqual(s["status"], "insufficient")
        self.assertIn("samples=2", s["line"])
        self.assertIn("status=insufficient", s["line"])

    def test_window_24h_boundary_and_bad_rows_skipped(self):
        with open(self.path, "w", encoding="utf-8") as f:
            f.write("{bad json\n")
            for at, total in [("2026-12-13T10:48:59+09:00", 99.0),
                              ("2026-12-13T10:49:00+09:00", 10.0),
                              ("2026-12-14T10:49:00+09:00", 20.0),
                              ("2026-12-14T11:49:00+09:00", 99.0)]:
                f.write(json.dumps({"at": at, "total_seconds": total,
                                    "slowest": [{"name": "A"}]}) + "\n")
        s = rc.timing_trend_status(path=self.path, now=NOW)
        self.assertEqual(s["samples"], 2)  # 恰 24h 前含、超窗与未来不含
        self.assertEqual(s["median_total_seconds"], 15.0)

    def test_main_trend_line_after_timing_and_records(self):
        self.seed([("2026-12-14T08:49:00+09:00", 10.0, "A"),
                   ("2026-12-14T09:49:00+09:00", 30.0, "A")])
        code, out = self.run_main(self.base_argv())
        self.assertEqual(code, 0)
        lines = out.strip().splitlines()
        timing_i = next(i for i, ln in enumerate(lines)
                        if ln.startswith("round_check2 timing:"))
        trend_i = next(i for i, ln in enumerate(lines)
                       if ln.startswith("round_check2 timing trend"))
        self.assertEqual(trend_i, timing_i + 1)
        self.assertIn("samples=3", lines[trend_i])  # 含当轮
        self.assertIn("status=ok", lines[trend_i])
        rows = open(self.path, encoding="utf-8").read().splitlines()
        self.assertEqual(len(rows), 3)
        self.assertIn("total_seconds", json.loads(rows[-1]))

    def test_main_no_timing_history_writes_nothing_but_trend_has_current(self):
        code, out = self.run_main(self.base_argv(["--no-timing-history"]))
        self.assertEqual(code, 0)
        self.assertFalse(os.path.exists(self.path))
        self.assertIn("samples=1", out)
        self.assertIn("status=insufficient", out)

    def test_main_json_timing_trend_fields(self):
        self.seed([("2026-12-14T08:49:00+09:00", 10.0, "A"),
                   ("2026-12-14T09:49:00+09:00", 30.0, "B")])
        code, out = self.run_main(self.base_argv(["--json"]))
        self.assertEqual(code, 0)
        trend = json.loads(out)["timing_trend"]
        self.assertEqual(trend["samples"], 3)
        self.assertIn("median_total_seconds", trend)
        self.assertEqual(set(trend["top_slow"]), {"name", "count"})
        self.assertEqual(trend["status"], "ok")
        self.assertTrue(trend["line"].startswith(
            "round_check2 timing trend 24h:"))

    def test_append_failure_reports_but_exit_unchanged(self):
        bad = os.path.join(self.tmp.name, "no-such-dir", "h.jsonl")
        code, out = self.run_main(
            ["--no-probe-history", "--timing-history-file", bad,
             "--timing-now", NOW])
        self.assertEqual(code, 0)  # 十项全 PASS，落账失败不改退出码
        self.assertIn("history_error=", out)
        self.assertIn("samples=1", out)

    def test_append_failure_with_fail_checks_exit_still_one(self):
        bad = os.path.join(self.tmp.name, "no-such-dir", "h.jsonl")
        code, out = self.run_main(
            ["--json", "--no-probe-history", "--timing-history-file", bad,
             "--timing-now", NOW], fail_methods=("check_bus",))
        self.assertEqual(code, 1)
        trend = json.loads(out)["timing_trend"]
        self.assertIn("history_error", trend)

    def test_env_var_path_override(self):
        old = os.environ.get("TIMING_HISTORY_FILE")
        os.environ["TIMING_HISTORY_FILE"] = self.path
        try:
            self.assertEqual(rc.timing_history_path(), self.path)
            self.assertEqual(rc.timing_history_path("/x/y.jsonl"),
                             "/x/y.jsonl")
        finally:
            if old is None:
                del os.environ["TIMING_HISTORY_FILE"]
            else:
                os.environ["TIMING_HISTORY_FILE"] = old


if __name__ == "__main__":
    unittest.main()
