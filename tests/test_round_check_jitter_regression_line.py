#!/usr/bin/env python3
"""test_round_check_jitter_regression_line.py — jitter 回归判定行测试。

离线跑：暂存 round_check2.py 与同目录 probe_p95_regression.py 后按路径
导入，历史样本本地造，main() 集成桩掉联网/落账/上传，不读凭证。
定位：$ROUND_CHECK2_PATH 优先，否则 tests/ 上一级 round_check2.py；
probe_p95_regression.py 取 $PROBE_P95_REGRESSION_PATH、与 round_check2
同目录、或 ../work/ 下原件。

手算口径：spread(x) = 十个 100 + 一个 x（n=11）：median=100，
p95 为第 10/11 个平均 =(100+x)/2，jitter=p95-median=(x-100)/2。
spread(300) jitter=100，spread(520) jitter=210（+110ms，+110%）。
"""
import contextlib
import importlib.util
import io
import json
import os
import shutil
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
NOW = datetime(2026, 12, 14, 0, 0, tzinfo=timezone.utc)
SERVICES = ("ghostbus", "fleet-ws", "fleet-console")


def _find_round_check2():
    env = os.environ.get("ROUND_CHECK2_PATH")
    if env:
        return env
    for cand in (os.path.join(HERE, "..", "round_check2.py"),
                 os.path.join(os.getcwd(), "round_check2.py")):
        if os.path.isfile(cand):
            return os.path.abspath(cand)
    raise FileNotFoundError("round_check2.py not found")


def _find_probe_module(round_check2_path):
    env = os.environ.get("PROBE_P95_REGRESSION_PATH")
    cands = [env] if env else []
    cands += [
        os.path.join(os.path.dirname(round_check2_path),
                     "probe_p95_regression.py"),
        os.path.join(HERE, "..", "work", "probe_p95_regression.py"),
        os.path.join(HERE, "..", "probe_p95_regression.py"),
    ]
    for cand in cands:
        if cand and os.path.isfile(cand):
            return os.path.abspath(cand)
    raise FileNotFoundError("probe_p95_regression.py not found")


RC_PATH = _find_round_check2()
PROBE_PATH = _find_probe_module(RC_PATH)
_STAGE = tempfile.mkdtemp(prefix="rc1157-stage-")
shutil.copy(RC_PATH, os.path.join(_STAGE, "round_check2.py"))
shutil.copy(PROBE_PATH, os.path.join(_STAGE, "probe_p95_regression.py"))
_spec = importlib.util.spec_from_file_location(
    "round_check2_under_test_1157", os.path.join(_STAGE, "round_check2.py"))
rc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(rc)


def write_history(path, spec, now=NOW):
    """spec: {service: (prev_ms_list, recent_ms_list)}。"""
    rows = []
    for service, (prev, recent) in spec.items():
        for ms in prev:
            rows.append({"ts": (now - timedelta(hours=25)).isoformat(),
                         "service": service, "ms": ms, "ok": True})
        for ms in recent:
            rows.append({"ts": (now - timedelta(hours=1)).isoformat(),
                         "service": service, "ms": ms, "ok": True})
    with open(path, "w", encoding="utf-8") as f:
        for row in rows:
            f.write(json.dumps(row) + "\n")
    return path


def flat(ms, n=6):
    return [float(ms)] * n


def spread(x):
    """十个 100 + x：median 100，jitter=(x-100)/2。"""
    return [100.0] * 10 + [float(x)]


class JitterRegressionLineTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="rc1157-")
        self.history = os.path.join(self.tmp, "probe-history.jsonl")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def status(self, spec, **kw):
        write_history(self.history, spec)
        return rc.probe_jitter_regression_status(
            path=self.history, now=NOW, **kw)

    def test_regression_names_service_and_rise(self):
        spec = {s: (spread(300), spread(320)) for s in SERVICES}
        spec["ghostbus"] = (spread(300), spread(520))  # jitter 100->210
        st = self.status(spec)
        self.assertEqual(st["status"], "regression")
        self.assertIs(st["regression"], True)
        self.assertIn("ghostbus=regression +110.0% (+110.0ms, "
                      "jitter 100.0->210.0ms)", st["line"])
        self.assertIn("fleet-ws=ok", st["line"])
        ghost = st["services"][0]
        self.assertEqual(ghost["previous"]["jitter_ms"], 100.0)
        self.assertEqual(ghost["recent"]["jitter_ms"], 210.0)
        self.assertEqual(ghost["recent"]["median_ms"], 100.0)
        self.assertEqual(ghost["delta_ms"], 110.0)
        self.assertEqual(ghost["pct_change"], 110.0)

    def test_no_regression_lists_three_ok(self):
        # jitter 100->110（+10ms，+10%）不超阈值
        st = self.status({s: (spread(300), spread(320)) for s in SERVICES})
        self.assertEqual(st["status"], "ok")
        self.assertIs(st["regression"], False)
        self.assertEqual([s["service"] for s in st["services"]],
                         list(SERVICES))
        for name in SERVICES:
            self.assertIn(f"{name}=ok", st["line"])

    def test_flat_no_jitter_ok(self):
        st = self.status({s: (flat(200), flat(400)) for s in SERVICES})
        self.assertEqual(st["status"], "ok")  # p95 涨但 jitter 恒 0
        self.assertEqual(st["services"][0]["recent"]["jitter_ms"], 0.0)

    def test_threshold_boundary_not_regression(self):
        # delta 恰 100ms（jitter 100->200，+100%）不严格超阈值
        spec = {s: (spread(300), spread(500)) for s in SERVICES}
        st = self.status(spec)
        self.assertEqual(st["status"], "ok")
        # pct 恰 50% 且 delta 恰 100ms（jitter 200->300）同样不判
        spec = {s: (spread(500), spread(700)) for s in SERVICES}
        st = self.status(spec)
        self.assertEqual(st["status"], "ok")

    def test_insufficient_service_listed_others_ok(self):
        spec = {s: (spread(300), spread(320)) for s in SERVICES}
        spec["fleet-ws"] = (spread(300), flat(210, n=3))
        st = self.status(spec)
        self.assertEqual(st["status"], "ok")
        self.assertIn("fleet-ws=insufficient", st["line"])
        self.assertIn("ghostbus=ok", st["line"])
        self.assertIsNone(st["services"][1]["recent"]["jitter_ms"])

    def test_all_insufficient_empty_history(self):
        open(self.history, "w").close()
        st = rc.probe_jitter_regression_status(path=self.history, now=NOW)
        self.assertEqual(st["status"], "insufficient")
        self.assertIs(st["regression"], False)
        for name in SERVICES:
            self.assertIn(f"{name}=insufficient", st["line"])

    def test_missing_module_unknown(self):
        st = self.status({s: (spread(300), spread(520)) for s in SERVICES},
                         module=None)
        self.assertEqual(st["status"], "unknown")
        self.assertIsNone(st["regression"])
        self.assertIn(": unknown", st["line"])
        self.assertIn("module unavailable", st["line"])

    def test_unreadable_history_unknown(self):
        st = rc.probe_jitter_regression_status(
            path=os.path.join(self.tmp, "no-such.jsonl"), now=NOW)
        self.assertEqual(st["status"], "unknown")
        self.assertIsNone(st["regression"])
        self.assertIn("history unreadable", st["line"])

    def test_skipped_line(self):
        st = rc.probe_jitter_regression_status(skipped=True)
        self.assertEqual(st["status"], "skipped")
        self.assertIsNone(st["regression"])
        self.assertIn("probe jitter regression 24h vs prev 24h: "
                      "skipped (--no-probe-history)", st["line"])
        self.assertEqual(
            rc.probe_jitter_regression_line(skipped=True), st["line"])

    def test_regression_prev_zero_pct_na(self):
        spec = {s: (spread(300), spread(320)) for s in SERVICES}
        spec["fleet-console"] = (flat(200), spread(520))  # jitter 0->210
        st = self.status(spec)
        self.assertEqual(st["status"], "regression")
        self.assertIn("fleet-console=regression pct=n/a (+210.0ms, "
                      "jitter 0.0->210.0ms)", st["line"])

    def test_failed_samples_not_counted(self):
        # recent 只有 4 个 ok 样本 + 10 个 ok=false 大耗时：insufficient
        write_history(self.history,
                      {s: (spread(300), spread(320)) for s in SERVICES})
        with open(self.history, "a", encoding="utf-8") as f:
            for _ in range(10):
                f.write(json.dumps({
                    "ts": (NOW - timedelta(hours=1)).isoformat(),
                    "service": "ghostbus", "ms": 9999, "ok": False}) + "\n")
        # ghostbus recent ok 仍为 11 个（spread），jitter 不受失败样本影响
        st = rc.probe_jitter_regression_status(path=self.history, now=NOW)
        ghost = st["services"][0]
        self.assertEqual(ghost["recent"]["ok_count"], 11)
        self.assertEqual(ghost["recent"]["count"], 21)
        self.assertEqual(ghost["recent"]["jitter_ms"], 110.0)
        self.assertEqual(st["status"], "ok")


class MainIntegrationTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="rc1157-main-")
        self.history = os.path.join(self.tmp, "probe-history.jsonl")
        self._saved = {}

    def tearDown(self):
        for name, value in self._saved.items():
            setattr(rc, name, value)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _patch(self, name, value):
        if name not in self._saved:
            self._saved[name] = getattr(rc, name)
        setattr(rc, name, value)

    def run_main(self, argv, spec, passed=10):
        write_history(self.history, spec,
                      now=datetime.now(timezone.utc))
        results = [{"num": str(i), "name": f"check{i}",
                    "ok": i < passed, "detail": {}} for i in range(10)]

        class FakeChecker:
            def __init__(self, *a, **kw):
                self.probe_results = [(s, 1.0, True) for s in SERVICES]

        self._patch("LiveTransport", lambda **kw: object())
        self._patch("Checker", FakeChecker)
        self._patch("read_secret", lambda *a, **kw: "dummy")
        self._patch("run_all", lambda checker: results)
        self._patch("record_probe_history",
                    lambda results_, **kw: (True, "probe-history 24h: stub"))
        self._patch("publish_probe_summary",
                    lambda **kw: (True, "probe-summary: stub", {}))
        self._patch("probe_history_path", lambda env=None: self.history)
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            argv = list(argv) + ([] if '--no-timing-history' in argv else ['--no-timing-history'])
            code = rc.main(argv)
        return code, buf.getvalue()

    def regressed_spec(self):
        spec = {s: (spread(300), spread(320)) for s in SERVICES}
        spec["ghostbus"] = (spread(300), spread(520))
        return spec

    def test_main_json_carries_jitter_field(self):
        code, out = self.run_main(["--json"], self.regressed_spec())
        report = json.loads(out)
        field = report["probe_jitter_regression"]
        self.assertEqual(field["status"], "regression")
        self.assertIs(field["regression"], True)
        self.assertIn("ghostbus=regression +110.0%", field["line"])
        self.assertEqual([s["service"] for s in field["services"]],
                         list(SERVICES))
        # p95 判定字段仍在（不回归）
        self.assertIn("probe_p95_regression", report)
        self.assertEqual(code, 0)

    def test_main_line_after_p95_line(self):
        _code, out = self.run_main([], self.regressed_spec())
        lines = out.strip().splitlines()
        p95_idx = next(i for i, l in enumerate(lines)
                       if l.startswith("probe p95 regression"))
        jitter_idx = next(i for i, l in enumerate(lines)
                          if l.startswith("probe jitter regression"))
        self.assertEqual(jitter_idx, p95_idx + 1)
        self.assertIn(": regression ", lines[jitter_idx])

    def test_main_no_probe_history_skipped(self):
        code, out = self.run_main(["--no-probe-history"],
                                  self.regressed_spec())
        self.assertIn("probe jitter regression 24h vs prev 24h: "
                      "skipped (--no-probe-history)", out)
        self.assertEqual(code, 0)
        code, out = self.run_main(["--no-probe-history", "--json"],
                                  self.regressed_spec())
        field = json.loads(out)["probe_jitter_regression"]
        self.assertEqual(field["status"], "skipped")
        self.assertIsNone(field["regression"])

    def test_exit_code_unchanged_by_jitter_regression(self):
        code, out = self.run_main([], self.regressed_spec(), passed=10)
        self.assertIn("probe jitter regression", out)
        self.assertEqual(code, 0)
        code, _ = self.run_main([], self.regressed_spec(), passed=9)
        self.assertEqual(code, 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
