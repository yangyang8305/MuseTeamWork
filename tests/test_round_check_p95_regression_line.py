#!/usr/bin/env python3
"""test_round_check_p95_regression_line.py — round_check2 p95 回归判定行测试。

离线跑：把 round_check2.py 与同目录 probe_p95_regression.py 暂存到临时
目录后按路径导入（模拟仓库根同目录布局），历史样本全部本地造，
main() 集成测试桩掉 Checker/run_all/落账/上传，不联网、不读凭证。

定位被测文件：$ROUND_CHECK2_PATH 优先，否则 tests/ 上一级的
round_check2.py；probe_p95_regression.py 取 $PROBE_P95_REGRESSION_PATH、
与 round_check2 同目录、或本任务 work/inputs/ 下的原件。
用法：python3 tests/test_round_check_p95_regression_line.py
"""
import contextlib
import importlib.util
import io
import json
import os
import shutil
import subprocess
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
        os.path.join(HERE, "..", "work", "inputs",
                     "probe_p95_regression.py"),
        os.path.join(HERE, "..", "probe_p95_regression.py"),
    ]
    for cand in cands:
        if cand and os.path.isfile(cand):
            return os.path.abspath(cand)
    raise FileNotFoundError("probe_p95_regression.py not found")


RC_PATH = _find_round_check2()
PROBE_PATH = _find_probe_module(RC_PATH)
_STAGE = tempfile.mkdtemp(prefix="rc1141-stage-")
shutil.copy(RC_PATH, os.path.join(_STAGE, "round_check2.py"))
shutil.copy(PROBE_PATH, os.path.join(_STAGE, "probe_p95_regression.py"))
_spec = importlib.util.spec_from_file_location(
    "round_check2_under_test", os.path.join(_STAGE, "round_check2.py"))
rc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(rc)


def write_history(path, spec, now=NOW):
    """spec: {service: (prev_ms_list, recent_ms_list)}，prev 在 now-25h，
    recent 在 now-1h（均落在对应 24h 窗口内）。"""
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


class RegressionLineTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="rc1141-")
        self.history = os.path.join(self.tmp, "probe-history.jsonl")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def status(self, spec, **kw):
        write_history(self.history, spec)
        return rc.probe_p95_regression_status(
            path=self.history, now=NOW, **kw)

    def test_no_regression_lists_three_ok(self):
        st = self.status({s: (flat(200), flat(210)) for s in SERVICES})
        self.assertEqual(st["status"], "ok")
        self.assertIs(st["regression"], False)
        self.assertEqual([s["service"] for s in st["services"]],
                         list(SERVICES))
        for name in SERVICES:
            self.assertIn(f"{name}=ok", st["line"])
        self.assertNotIn("regression ", st["line"].split(": ", 1)[1]
                         .replace("ok ", "", 1))

    def test_regression_names_service_and_rise(self):
        spec = {s: (flat(200), flat(210)) for s in SERVICES}
        spec["ghostbus"] = (flat(200), flat(440))  # +120%, +240ms
        st = self.status(spec)
        self.assertEqual(st["status"], "regression")
        self.assertIs(st["regression"], True)
        self.assertIn("ghostbus=regression +120.0% (+240.0ms", st["line"])
        self.assertIn("p95 200.0->440.0ms", st["line"])
        self.assertIn("fleet-ws=ok", st["line"])
        self.assertIn("fleet-console=ok", st["line"])

    def test_insufficient_service_listed_others_ok(self):
        spec = {s: (flat(200), flat(210)) for s in SERVICES}
        spec["fleet-ws"] = (flat(200), flat(210, n=3))  # recent 样本 <5
        st = self.status(spec)
        self.assertEqual(st["status"], "ok")
        self.assertIs(st["regression"], False)
        self.assertIn("fleet-ws=insufficient", st["line"])
        self.assertIn("ghostbus=ok", st["line"])

    def test_all_insufficient_empty_history(self):
        open(self.history, "w").close()
        st = rc.probe_p95_regression_status(path=self.history, now=NOW)
        self.assertEqual(st["status"], "insufficient")
        self.assertIs(st["regression"], False)
        for name in SERVICES:
            self.assertIn(f"{name}=insufficient", st["line"])

    def test_missing_module_unknown(self):
        st = self.status({s: (flat(200), flat(440)) for s in SERVICES},
                         module=None)
        self.assertEqual(st["status"], "unknown")
        self.assertIsNone(st["regression"])
        self.assertIn(": unknown", st["line"])

    def test_unreadable_history_unknown(self):
        st = rc.probe_p95_regression_status(
            path=os.path.join(self.tmp, "no-such.jsonl"), now=NOW)
        self.assertEqual(st["status"], "unknown")
        self.assertIsNone(st["regression"])
        self.assertIn(": unknown", st["line"])
        self.assertIn("history unreadable", st["line"])

    def test_skipped_line(self):
        st = rc.probe_p95_regression_status(skipped=True)
        self.assertEqual(st["status"], "skipped")
        self.assertIsNone(st["regression"])
        self.assertIn("skipped (--no-probe-history)", st["line"])
        self.assertEqual(
            rc.probe_p95_regression_line(skipped=True), st["line"])

    def test_regression_prev_zero_pct_na(self):
        spec = {s: (flat(200), flat(210)) for s in SERVICES}
        spec["fleet-console"] = (flat(0), flat(200))
        st = self.status(spec)
        self.assertEqual(st["status"], "regression")
        self.assertIn("fleet-console=regression pct=n/a (+200.0ms",
                      st["line"])

    def test_missing_module_real_import_unknown(self):
        # 真实缺失：临时目录只有 round_check2.py，子进程导入后判定。
        lone = os.path.join(self.tmp, "round_check2.py")
        shutil.copy(RC_PATH, lone)
        write_history(self.history,
                      {s: (flat(200), flat(440)) for s in SERVICES})
        code = (
            "import importlib.util, sys\n"
            "spec = importlib.util.spec_from_file_location("
            "'rc_lone', sys.argv[1])\n"
            "m = importlib.util.module_from_spec(spec)\n"
            "spec.loader.exec_module(m)\n"
            "from datetime import datetime, timezone\n"
            "print(m.probe_p95_regression_line(path=sys.argv[2], "
            "now=datetime(2026, 12, 14, tzinfo=timezone.utc)))\n")
        env = dict(os.environ, PYTHONPATH="")
        proc = subprocess.run(
            [sys.executable, "-c", code, lone, self.history],
            capture_output=True, text=True, cwd=self.tmp, env=env)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn(": unknown", proc.stdout)
        self.assertIn("module unavailable", proc.stdout)


class MainIntegrationTest(unittest.TestCase):
    """桩掉联网/落账部分，只验判定行接入、--json 字段与退出码不变。"""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="rc1141-main-")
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

    def test_main_json_carries_regression_field(self):
        spec = {s: (flat(200), flat(210)) for s in SERVICES}
        spec["ghostbus"] = (flat(200), flat(440))
        code, out = self.run_main(["--json"], spec)
        report = json.loads(out)
        field = report["probe_p95_regression"]
        self.assertEqual(field["status"], "regression")
        self.assertIs(field["regression"], True)
        self.assertIn("ghostbus=regression +120.0%", field["line"])
        self.assertEqual([s["service"] for s in field["services"]],
                         list(SERVICES))
        self.assertEqual(code, 0)

    def test_main_line_after_summary_line(self):
        spec = {s: (flat(200), flat(210)) for s in SERVICES}
        _code, out = self.run_main([], spec)
        lines = out.strip().splitlines()
        summary_idx = next(i for i, l in enumerate(lines)
                           if l.startswith("probe-history 24h:"))
        regression_idx = next(
            i for i, l in enumerate(lines)
            if l.startswith("probe p95 regression"))
        self.assertEqual(regression_idx, summary_idx + 1)
        self.assertIn(": ok ", lines[regression_idx])

    def test_main_no_probe_history_skipped(self):
        spec = {s: (flat(200), flat(440)) for s in SERVICES}
        code, out = self.run_main(["--no-probe-history"], spec)
        self.assertIn("probe p95 regression 24h vs prev 24h: "
                      "skipped (--no-probe-history)", out)
        self.assertEqual(code, 0)
        code, out = self.run_main(["--no-probe-history", "--json"], spec)
        field = json.loads(out)["probe_p95_regression"]
        self.assertEqual(field["status"], "skipped")
        self.assertIsNone(field["regression"])

    def test_exit_code_unchanged_by_regression(self):
        regressed = {s: (flat(200), flat(440)) for s in SERVICES}
        calm = {s: (flat(200), flat(210)) for s in SERVICES}
        # 十项全 PASS + regression -> 仍 0（只报行，不新增退出码变化）
        code, out = self.run_main([], regressed, passed=10)
        self.assertIn(": regression ", out)
        self.assertEqual(code, 0)
        # 有 FAIL 时无论 regression 与否都仍 1
        code, _ = self.run_main([], regressed, passed=9)
        self.assertEqual(code, 1)
        code, _ = self.run_main([], calm, passed=9)
        self.assertEqual(code, 1)
        code, _ = self.run_main([], calm, passed=10)
        self.assertEqual(code, 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
