#!/usr/bin/env python3
"""test_round_check_smoke_freshness.py — round_check2 冒烟新鲜度判定行测试（任务 #1164）。

离线跑：临时 smoke-latest.json + 注入 now，核对新鲜 ok / 超龄 stale /
边界 / 缺失与坏字段 unknown / verdict 非 pass / --json 字段 /
判定行位置（timing 行之前）/ 退出码不变。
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
    "round_check2_under_test_1164", RC_PATH)
rc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(rc)

NOW = "2026-12-14T10:49:00+09:00"


class FakeChecker:
    probe_results = []

    def __init__(self, fail_methods=()):
        for _num, _name, method in rc.CHECKS:
            setattr(self, method,
                    lambda m=method: (m not in fail_methods, {}))


class SmokeFreshnessTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.tmp.name, "smoke-latest.json")

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, data):
        with open(self.path, "w", encoding="utf-8") as f:
            if isinstance(data, str):
                f.write(data)
            else:
                json.dump(data, f)

    def status(self, **kw):
        kw.setdefault("now", NOW)
        return rc.smoke_freshness_status(path=self.path, **kw)

    def run_main(self, argv, fail_methods=()):
        real_secret, real_checker = rc.read_secret, rc.Checker
        rc.read_secret = lambda *a, **k: "x"
        rc.Checker = lambda *a, **k: FakeChecker(fail_methods)
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out):
                # #1168: 测试不写真实 timing 台账
                argv = list(argv) + ([] if '--no-timing-history' in argv else ['--no-timing-history'])
                code = rc.main(argv)
        finally:
            rc.read_secret, rc.Checker = real_secret, real_checker
        return code, out.getvalue()

    def test_fresh_pass_is_ok_with_name_and_age(self):
        self.write({"name": "20261214i",
                    "at": "2026-12-14T09:49:00+09:00",
                    "verdict": "pass"})
        s = self.status()
        self.assertEqual(s["status"], "ok")
        self.assertEqual(s["name"], "20261214i")
        self.assertEqual(s["age_hours"], 1.0)
        self.assertIn("smoke freshness: ok name=20261214i age_hours=1.000",
                      s["line"])

    def test_over_age_is_stale(self):
        self.write({"name": "old", "at": "2026-12-14T06:49:00+09:00",
                    "verdict": "pass"})
        s = self.status()
        self.assertEqual(s["status"], "stale")
        self.assertEqual(s["age_hours"], 4.0)
        self.assertIn("smoke freshness: stale name=old age_hours=4.000",
                      s["line"])

    def test_exactly_max_age_is_not_stale(self):
        self.write({"name": "edge", "at": "2026-12-14T07:49:00+09:00",
                    "verdict": "pass"})
        self.assertEqual(self.status()["status"], "ok")
        self.assertEqual(self.status()["age_hours"], 3.0)

    def test_missing_file_is_unknown(self):
        s = self.status()
        self.assertEqual(s["status"], "unknown")
        self.assertIsNone(s["age_hours"])
        self.assertIn("file not found", s["error"])
        self.assertIn("smoke freshness: unknown", s["line"])

    def test_bad_json_is_unknown(self):
        self.write("{not json")
        s = self.status()
        self.assertEqual(s["status"], "unknown")
        self.assertIn("cannot read/parse", s["error"])

    def test_missing_field_is_unknown(self):
        self.write({"name": "x", "at": "2026-12-14T09:49:00+09:00"})
        s = self.status()
        self.assertEqual(s["status"], "unknown")
        self.assertIn("verdict", s["error"])
        self.assertEqual(s["name"], "x")

    def test_unparseable_at_is_unknown(self):
        self.write({"name": "x", "at": "not-a-time", "verdict": "pass"})
        s = self.status()
        self.assertEqual(s["status"], "unknown")
        self.assertIn("not a parseable timestamp", s["error"])

    def test_non_pass_verdict_is_fail(self):
        self.write({"name": "x", "at": "2026-12-14T09:49:00+09:00",
                    "verdict": "fail"})
        s = self.status()
        self.assertEqual(s["status"], "fail")
        self.assertIn("smoke freshness: fail name=x age_hours=1.000",
                      s["line"])

    def test_stale_takes_precedence_over_fail(self):
        self.write({"name": "x", "at": "2026-12-14T01:49:00+09:00",
                    "verdict": "fail"})
        self.assertEqual(self.status()["status"], "stale")

    def test_future_at_is_fresh(self):
        self.write({"name": "x", "at": "2026-12-14T11:49:00+09:00",
                    "verdict": "pass"})
        s = self.status()
        self.assertEqual(s["status"], "ok")
        self.assertEqual(s["age_hours"], -1.0)

    def test_custom_max_age_hours(self):
        self.write({"name": "x", "at": "2026-12-14T09:49:00+09:00",
                    "verdict": "pass"})
        self.assertEqual(self.status(max_age_hours=0.5)["status"], "stale")

    def test_main_line_before_timing_and_exit_unchanged(self):
        # stale 只报行：十项全 PASS 时退出码仍 0，行在 timing 行之前。
        self.write({"name": "old", "at": "2026-12-14T01:49:00+09:00",
                    "verdict": "pass"})
        code, out = self.run_main(
            ["--no-probe-history", "--smoke-latest-file", self.path,
             "--smoke-now", NOW])
        self.assertEqual(code, 0)
        lines = out.strip().splitlines()
        # #1168 起 timing 后追加趋势行：smoke/timing/趋势为末三行。
        self.assertTrue(lines[-1].startswith("round_check2 timing trend 24h:"))
        self.assertTrue(lines[-2].startswith("round_check2 timing:"))
        self.assertTrue(lines[-3].startswith(
            "smoke freshness: stale name=old age_hours=9.000"))
        # 既有 p95/jitter 行位置不回归（在 smoke 行之前）。
        joined = "\n".join(lines)
        self.assertLess(joined.index("probe p95 regression"),
                        joined.index("probe jitter regression"))
        self.assertLess(joined.index("probe jitter regression"),
                        joined.index("smoke freshness:"))

    def test_main_json_field_and_unknown_exit_unchanged(self):
        code, out = self.run_main(
            ["--json", "--no-probe-history",
             "--smoke-latest-file", self.path, "--smoke-now", NOW],
            fail_methods=("check_bus",))
        self.assertEqual(code, 1)  # 只由十项 FAIL 决定
        report = json.loads(out)
        sf = report["smoke_freshness"]
        self.assertEqual(sf["status"], "unknown")
        self.assertIsNone(sf["age_hours"])
        self.assertIn("error", sf)
        self.assertIn("timing", report)
        self.assertIn("probe_p95_regression", report)
        self.assertIn("probe_jitter_regression", report)


if __name__ == "__main__":
    unittest.main()
