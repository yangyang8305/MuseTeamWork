#!/usr/bin/env python3
"""任务 #966 测试：round_check2 探针历史自动落账。

跑法（仓库根）：python3 tests/test_round_check_probe_history_966.py
候选布局：ROUND_CHECK2_PATH=<round_check2.py> \
  PROBE_HISTORY_STATS_PATH=<probe_history_stats.py> \
  python3 tests/test_round_check_probe_history_966.py
基线对照：ROUND_CHECK2_PATH=<基线 round_check2.py> 同上跑（应 >=4 失败）。
只用临时文件与桩，不连真实中转、不碰真实 probe-history.jsonl。
"""
import importlib.util
import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import datetime, timedelta, timezone
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def _find(env_name, filename):
    if os.environ.get(env_name):
        return os.environ[env_name]
    for cand in (os.path.join(ROOT, filename),
                 os.path.join(HERE, filename),
                 os.path.join(os.getcwd(), filename)):
        if os.path.exists(cand):
            return cand
    return os.path.join(ROOT, filename)


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


RC_PATH = _find("ROUND_CHECK2_PATH", "round_check2.py")
PHS_PATH = _find("PROBE_HISTORY_STATS_PATH", "probe_history_stats.py")
# round_check2 汇总时按同目录导入 probe_history_stats；把其目录放进 sys.path，
# 并预载模块，保证复用同一口径。
sys.path.insert(0, os.path.dirname(os.path.abspath(PHS_PATH)))
sys.path.insert(0, os.path.dirname(os.path.abspath(RC_PATH)))
phs = _load("probe_history_stats", PHS_PATH)
rc = _load("round_check2_under_test", RC_PATH)

NOW = datetime(2026, 12, 12, 0, 0, tzinfo=timezone.utc)
RESULTS = [("ghostbus", 12, True), ("fleet-ws", 34.5, True),
           ("fleet-console", 56, False)]


class ProbeHistory966(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.tmp.name, "probe-history.jsonl")

    def tearDown(self):
        self.tmp.cleanup()

    def test_01_three_services_appended_loadable(self):
        ok, line = rc.record_probe_history(RESULTS, path=self.path, now=NOW)
        self.assertTrue(ok)
        rows, bad = phs.load_history(self.path)
        self.assertEqual(bad, 0)
        self.assertEqual([r[1] for r in rows],
                         ["ghostbus", "fleet-ws", "fleet-console"])
        self.assertEqual([r[2] for r in rows], [12.0, 34.5, 56.0])
        self.assertTrue(all(r[0].tzinfo is not None for r in rows))
        self.assertIn("probe-history 24h:", line)

    def test_02_ok_true_false_mapping(self):
        rc.record_probe_history(RESULTS, path=self.path, now=NOW)
        rows, _ = phs.load_history(self.path)
        self.assertEqual([r[3] for r in rows], [True, True, False])

    def test_03_checker_probe_results_ok_mapping(self):
        class Stub:
            def tcp_connect(self, host, port):
                return (port != 8378, 10 + port % 100)

            def get_json(self, url, headers=None):
                if "8378" in url or "fleet-ws" in url:
                    return {"_http_status": 404}
                return {"_http_status": 200}

        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("FLEET_A7A_SSH_USER", None)
            checker = rc.Checker(Stub(), "http://x:8377", "http://x:8380",
                                 "http://x:8378", "k", "t", "w")
            checker.check_services()
        self.assertEqual([r[0] for r in checker.probe_results],
                         ["ghostbus", "fleet-ws", "fleet-console"])
        # fleet-ws 端口 closed -> ok False；其余 True
        self.assertEqual([r[2] for r in checker.probe_results],
                         [True, False, True])

    def test_04_env_override_and_default_name(self):
        custom = os.path.join(self.tmp.name, "custom.jsonl")
        self.assertEqual(
            rc.probe_history_path({"PROBE_HISTORY_FILE": custom}), custom)
        default = rc.probe_history_path({})
        self.assertEqual(os.path.basename(default), "probe-history.jsonl")
        self.assertEqual(os.path.dirname(default),
                         os.path.dirname(os.path.abspath(RC_PATH)))

    def _run_main(self, argv, env_extra):
        # #970 起 main 默认还会上传 probe-summary；本套只测落账，关掉汇总避免真发请求
        if "--no-probe-summary" not in argv:
            argv = list(argv) + ["--no-probe-summary"]
        if "--no-timing-history" not in argv:
            argv = list(argv) + ["--no-timing-history"]
        def fake_run_all(checker):
            checker.probe_results = list(RESULTS)
            return [{"num": str(i), "name": "x", "ok": True, "detail": {}}
                    for i in range(10)]

        env = {"BUS_KEY": "dummy", "BUS_TOKEN": "dummy",
               "FLEET_WS_TOKEN": "dummy"}
        env.update(env_extra)
        out = io.StringIO()
        with mock.patch.dict(os.environ, env, clear=False), \
                mock.patch.object(rc, "run_all", fake_run_all), \
                mock.patch.object(rc, "LiveTransport", lambda timeout=30: object()):
            with redirect_stdout(out):
                code = rc.main(argv)
        return code, out.getvalue()

    def test_05_no_probe_history_flag_no_append(self):
        code, out = self._run_main(["--no-probe-history"],
                                   {"PROBE_HISTORY_FILE": self.path})
        self.assertEqual(code, 0)
        self.assertFalse(os.path.exists(self.path))
        self.assertNotIn("probe-history 24h:", out)

    def test_06_main_appends_and_summary_at_end(self):
        code, out = self._run_main([], {"PROBE_HISTORY_FILE": self.path})
        self.assertEqual(code, 0)
        rows, bad = phs.load_history(self.path)
        self.assertEqual((len(rows), bad), (3, 0))
        lines = out.strip().splitlines()
        # #1141/#1157/#1160/#1164/#1168 起汇总行后追加 p95、jitter、smoke freshness、timing 与趋势行，汇总行在末七行内
        self.assertTrue(any("probe-history 24h:" in ln for ln in lines[-7:]), lines[-7:])
        self.assertTrue(any("probe p95 regression" in ln for ln in lines[-7:]), lines[-7:])
        self.assertTrue(any("probe jitter regression" in ln for ln in lines[-7:]), lines[-7:])
        self.assertTrue(any("smoke freshness:" in ln for ln in lines[-7:]), lines[-7:])
        self.assertTrue(any("round_check2 timing:" in ln for ln in lines[-7:]), lines[-7:])
        self.assertTrue(lines[-1].startswith("round_check2 timing trend 24h:"), lines[-1])

    def test_07_append_failure_keeps_exit_code(self):
        # 路径指向目录 -> append 必失败，退出码仍为十项结果（0）
        code, out = self._run_main([], {"PROBE_HISTORY_FILE": self.tmp.name})
        self.assertEqual(code, 0)
        self.assertIn("append_failed=", out)

    def test_08_summary_p95_jitter_matches_stats(self):
        with open(self.path, "w", encoding="utf-8") as f:
            for i in range(10):
                for svc in phs.SERVICES:
                    f.write(json.dumps({
                        "ts": (NOW - timedelta(hours=1)).isoformat(),
                        "service": svc, "ms": 100 + i * 10, "ok": True}) + "\n")
        ok, line = rc.record_probe_history(
            [("ghostbus", 200, True), ("fleet-ws", 200, True),
             ("fleet-console", 200, True)], path=self.path, now=NOW)
        self.assertTrue(ok)
        rows, _ = phs.load_history(self.path)
        services, _, _ = phs.compute_stats(rows, NOW, 24, 2000.0, 1500.0)
        for svc in phs.SERVICES:
            self.assertIn(f"{svc} count=11 "
                          f"p95={services[svc]['p95_ms']:.1f}ms "
                          f"jitter={services[svc]['jitter_ms']:.1f}ms", line)

    def test_09_insufficient_marked(self):
        _, line = rc.record_probe_history(RESULTS, path=self.path, now=NOW)
        self.assertIn("ghostbus count=1 insufficient", line)
        self.assertNotIn("p95=", line)

    def test_10_missing_and_bad_history_summary_no_error(self):
        line = rc.probe_history_summary_line(path=self.path, now=NOW)
        self.assertIn("unknown", line)
        with open(self.path, "w", encoding="utf-8") as f:
            f.write("not json\n{\"bad\": 1}\n")
        line = rc.probe_history_summary_line(path=self.path, now=NOW)
        self.assertIn("unknown", line)

    def test_11_help_mentions_flag(self):
        out = io.StringIO()
        with redirect_stdout(out):
            with self.assertRaises(SystemExit):
                rc.main(["--help"])
        self.assertIn("--no-probe-history", out.getvalue())
        self.assertIn("PROBE_HISTORY_FILE", out.getvalue())

    def test_12_append_is_append_not_overwrite(self):
        rc.record_probe_history(RESULTS, path=self.path, now=NOW)
        rc.record_probe_history(RESULTS, path=self.path, now=NOW)
        rows, _ = phs.load_history(self.path)
        self.assertEqual(len(rows), 6)


if __name__ == "__main__":
    unittest.main(verbosity=2)
