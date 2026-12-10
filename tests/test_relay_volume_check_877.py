#!/usr/bin/env python3
"""test_relay_volume_check_877.py — relay_volume_check.py 新测试（任务 #877）。

不连现网：桩 state / 注入取数函数。运行：
  python3 -m unittest tests/test_relay_volume_check_877.py
  或 python3 tests/test_relay_volume_check_877.py
"""
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

import relay_volume_check as rvc  # noqa: E402

THRESHOLDS = {
    "tasks_warn": rvc.DEFAULT_TASKS_WARN,
    "tasks_critical": rvc.DEFAULT_TASKS_CRITICAL,
    "seq_warn": rvc.DEFAULT_SEQ_WARN,
    "seq_critical": rvc.DEFAULT_SEQ_CRITICAL,
}


def stub_state(total=878, seq=7211):
    return {
        "seq": seq,
        "counts": {"queued": 1, "claimed": 1, "done": 788,
                   "cancelled": 88, "total": total},
        "messages": [{"id": 1080 + i} for i in range(10)],
        "agents": [{"name": "chovy"}, {"name": "worker-01"},
                   {"name": "worker-02"}],
    }


def run_main(state=None, argv=(), fetch_fn=None):
    out, err = io.StringIO(), io.StringIO()
    if fetch_fn is None:
        fetch_fn = lambda base, timeout: state  # noqa: E731
    code = rvc.main(list(argv), fetch_fn=fetch_fn, stdout=out, stderr=err)
    return code, out.getvalue(), err.getvalue()


class TestReport(unittest.TestCase):
    def test_counts_correct(self):
        rep = rvc.build_report(stub_state(), THRESHOLDS)
        self.assertEqual(rep["seq"], 7211)
        self.assertEqual(rep["tasks"], {"queued": 1, "claimed": 1,
                                        "done": 788, "cancelled": 88,
                                        "total": 878})
        self.assertEqual(rep["members"], 3)
        self.assertEqual(rep["level"], "ok")
        self.assertEqual(rep["warnings"], [])
        self.assertTrue(rep["collected_at"].endswith("Z"))

    def test_messages_recent_scope(self):
        rep = rvc.build_report(stub_state(), THRESHOLDS)
        self.assertEqual(rep["messages"]["count"], 10)
        self.assertEqual(rep["messages"]["scope"], "recent")
        self.assertEqual(rep["messages"]["max_id"], 1089)

    def test_missing_fields_null_and_warning(self):
        rep = rvc.build_report({"counts": {"total": 5}}, THRESHOLDS)
        self.assertIsNone(rep["seq"])
        self.assertIsNone(rep["tasks"]["done"])
        self.assertEqual(rep["tasks"]["total"], 5)
        self.assertIsNone(rep["messages"]["count"])
        self.assertIsNone(rep["members"])
        self.assertTrue(any("seq" in w for w in rep["warnings"]))
        self.assertTrue(any("counts.done" in w for w in rep["warnings"]))
        self.assertTrue(any("messages" in w for w in rep["warnings"]))

    def test_empty_state_does_not_crash(self):
        rep = rvc.build_report({}, THRESHOLDS)
        self.assertIsNone(rep["tasks"]["total"])
        self.assertEqual(rep["level"], "ok")
        self.assertTrue(rep["warnings"])


class TestExitCodes(unittest.TestCase):
    def test_ok_exit_0(self):
        code, out, _ = run_main(stub_state())
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out)["level"], "ok")

    def test_warn_exit_1_by_tasks(self):
        code, out, _ = run_main(stub_state(total=rvc.DEFAULT_TASKS_WARN))
        self.assertEqual(code, 1)
        self.assertEqual(json.loads(out)["level"], "warn")

    def test_warn_exit_1_by_seq(self):
        code, _, _ = run_main(stub_state(seq=rvc.DEFAULT_SEQ_WARN))
        self.assertEqual(code, 1)

    def test_critical_exit_2(self):
        code, out, _ = run_main(
            stub_state(total=rvc.DEFAULT_TASKS_CRITICAL))
        self.assertEqual(code, 2)
        self.assertEqual(json.loads(out)["level"], "critical")

    def test_critical_beats_warn(self):
        code, _, _ = run_main(stub_state(total=rvc.DEFAULT_TASKS_WARN,
                                         seq=rvc.DEFAULT_SEQ_CRITICAL))
        self.assertEqual(code, 2)

    def test_threshold_override(self):
        code, out, _ = run_main(stub_state(total=878),
                                argv=["--tasks-warn", "800",
                                      "--tasks-critical", "900"])
        self.assertEqual(code, 1)
        rep = json.loads(out)
        self.assertEqual(rep["thresholds"]["tasks_warn"], 800)

    def test_invalid_thresholds_exit_4(self):
        code, _, err = run_main(stub_state(),
                                argv=["--tasks-warn", "900",
                                      "--tasks-critical", "800"])
        self.assertEqual(code, 4)
        self.assertIn("thresholds invalid", err)

    def test_connection_failure_exit_3(self):
        def boom(base, timeout):
            raise rvc.FetchError("GET %s/api/state failed: refused" % base)
        code, out, err = run_main(argv=[], fetch_fn=boom)
        self.assertEqual(code, 3)
        self.assertEqual(out, "")
        self.assertIn("refused", err)


class TestHistoryAndOut(unittest.TestCase):
    def test_history_appends_one_parseable_line(self):
        with tempfile.TemporaryDirectory() as d:
            hist = os.path.join(d, "history.jsonl")
            code, _, _ = run_main(stub_state(), argv=["--history", hist])
            self.assertEqual(code, 0)
            code, _, _ = run_main(stub_state(seq=7300),
                                  argv=["--history", hist])
            self.assertEqual(code, 0)
            with open(hist, encoding="utf-8") as f:
                lines = f.read().splitlines()
            self.assertEqual(len(lines), 2)
            self.assertEqual(json.loads(lines[0])["seq"], 7211)
            self.assertEqual(json.loads(lines[1])["seq"], 7300)

    def test_history_failure_is_loud(self):
        code, _, err = run_main(
            stub_state(),
            argv=["--history", "/nonexistent-dir-877/history.jsonl"])
        self.assertEqual(code, 4)
        self.assertIn("appending history", err)

    def test_out_writes_file_not_stdout(self):
        with tempfile.TemporaryDirectory() as d:
            out_path = os.path.join(d, "report.json")
            code, out, _ = run_main(stub_state(), argv=["--out", out_path])
            self.assertEqual(code, 0)
            self.assertEqual(out, "")
            with open(out_path, encoding="utf-8") as f:
                rep = json.loads(f.read())
            self.assertEqual(rep["tasks"]["total"], 878)


class TestProxyAndCli(unittest.TestCase):
    def test_proxy_derivation_no_userinfo(self):
        proxy = rvc.derive_proxy(
            {"HTTPS_PROXY": "http://user:secret@proxy-host:3128"})
        self.assertEqual(proxy, "http://proxy-host:3130")
        self.assertNotIn("@", proxy)

    def test_proxy_none_without_env(self):
        self.assertIsNone(rvc.derive_proxy({}))

    def test_base_url_env_override(self):
        self.assertEqual(
            rvc.default_base_url({"RELAY_CONSOLE_BASE_URL": "http://x:1"}),
            "http://x:1")
        self.assertEqual(rvc.default_base_url({}), rvc.DEFAULT_BASE_URL)

    def test_help_runs(self):
        script = os.path.join(os.path.dirname(HERE),
                              "relay_volume_check.py")
        r = subprocess.run([sys.executable, script, "--help"],
                           capture_output=True, text=True, timeout=30)
        self.assertEqual(r.returncode, 0)
        self.assertIn("--history", r.stdout)
        self.assertIn("--tasks-warn", r.stdout)


if __name__ == "__main__":
    unittest.main(verbosity=2)
