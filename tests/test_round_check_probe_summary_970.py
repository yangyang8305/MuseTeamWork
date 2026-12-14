#!/usr/bin/env python3
"""tests for probe-summary publishing in round_check2.py (task #970).

Default target: repo-root round_check2.py (parent of tests/);
override with $ROUND_CHECK2_PATH (used for baseline comparison).
Run: python3 tests/test_round_check_probe_summary_970.py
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

HERE = os.path.dirname(os.path.abspath(__file__))
TARGET = os.environ.get(
    "ROUND_CHECK2_PATH",
    os.path.join(os.path.dirname(HERE), "round_check2.py"))
spec = importlib.util.spec_from_file_location("round_check2_under_test", TARGET)
rc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rc)

NOW = datetime(2026, 12, 12, 0, 0, tzinfo=timezone.utc)
SERVICES = ("ghostbus", "fleet-ws", "fleet-console")


def write_history(path, per_service=10):
    rows = []
    for svc in SERVICES:
        for i in range(per_service):
            rows.append({"ts": (NOW - timedelta(minutes=i)).isoformat(),
                         "service": svc, "ms": 100.0 + i * 10, "ok": True})
    with open(path, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r) + "\n")


class FakeResponse:
    status = 200

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class FakeOpener:
    def __init__(self, fail=False):
        self.requests = []
        self.fail = fail

    def open(self, req, timeout=None):
        self.requests.append(req)
        if self.fail:
            raise OSError("mock upload failure")
        return FakeResponse()


class FakeChecker:
    def __init__(self, *a, **kw):
        self.probe_results = [(s, 100.0, True) for s in SERVICES]

    def __getattr__(self, name):
        return lambda: (True, {})


class ProbeSummaryTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.history = os.path.join(self.tmp.name, "probe-history.jsonl")
        self.summary_path = os.path.join(self.tmp.name, "probe-summary.json")
        write_history(self.history)

    def tearDown(self):
        self.tmp.cleanup()

    def run_main(self, argv, publish_result=(True, "probe-summary: uploaded probe-summary.json", {})):
        calls = {"publish": 0, "record": 0}
        orig = (rc.Checker, rc.read_secret,
                getattr(rc, "record_probe_history", None),
                getattr(rc, "publish_probe_summary", None))

        def fake_record(results, path=None, now=None):
            calls["record"] += 1
            return True, "probe-history 24h: ok"

        def fake_publish(**kw):
            calls["publish"] += 1
            return publish_result

        rc.Checker = FakeChecker
        rc.read_secret = lambda *a: "dummy"
        rc.record_probe_history = fake_record
        rc.publish_probe_summary = fake_publish
        out = io.StringIO()
        try:
            with redirect_stdout(out):
                argv = list(argv) + ([] if '--no-timing-history' in argv else ['--no-timing-history'])
                code = rc.main(argv)
        finally:
            rc.Checker, rc.read_secret = orig[0], orig[1]
            rc.record_probe_history = orig[2]
            if orig[3] is None:
                del rc.publish_probe_summary
            else:
                rc.publish_probe_summary = orig[3]
        return code, out.getvalue(), calls

    def test_summary_fields_complete(self):
        s = rc.build_probe_summary(path=self.history, now=NOW)
        self.assertEqual(s["windowHours"], 24)
        self.assertTrue(datetime.fromisoformat(s["generatedAt"]).tzinfo)
        self.assertEqual(set(s["services"]), set(SERVICES))
        for svc in SERVICES:
            self.assertEqual(set(s["services"][svc]),
                             {"count", "p95Ms", "jitterMs", "insufficient"})

    def test_p95_jitter_match_existing_stats(self):
        s = rc.build_probe_summary(path=self.history, now=NOW)
        stats = rc._load_probe_stats(self.history, NOW)
        for svc in SERVICES:
            self.assertEqual(s["services"][svc]["count"], stats[svc]["count"])
            self.assertEqual(s["services"][svc]["p95Ms"], stats[svc]["p95_ms"])
            self.assertEqual(s["services"][svc]["jitterMs"],
                             stats[svc]["jitter_ms"])
            self.assertFalse(s["services"][svc]["insufficient"])

    def test_insufficient_marks_nulls(self):
        write_history(self.history, per_service=2)
        s = rc.build_probe_summary(path=self.history, now=NOW)
        for svc in SERVICES:
            self.assertTrue(s["services"][svc]["insufficient"])
            self.assertIsNone(s["services"][svc]["p95Ms"])
            self.assertIsNone(s["services"][svc]["jitterMs"])

    def test_missing_history_all_insufficient(self):
        s = rc.build_probe_summary(
            path=os.path.join(self.tmp.name, "nope.jsonl"), now=NOW)
        for svc in SERVICES:
            self.assertEqual(s["services"][svc]["count"], 0)
            self.assertTrue(s["services"][svc]["insufficient"])
            self.assertIsNone(s["services"][svc]["p95Ms"])

    def test_upload_mock_path_and_payload(self):
        opener = FakeOpener()
        ok, line, summary = rc.publish_probe_summary(
            history_path=self.history, summary_path=self.summary_path,
            now=NOW, fleet_ws_url="http://example.invalid:8378",
            ws_token="dummy-token", opener=opener)
        self.assertTrue(ok, line)
        self.assertEqual(len(opener.requests), 1)
        req = opener.requests[0]
        self.assertEqual(req.get_method(), "PUT")
        self.assertTrue(req.full_url.endswith("/files/probe-summary.json"),
                        req.full_url)
        payload = json.loads(req.data.decode("utf-8"))
        self.assertEqual(payload, summary)

    def test_summary_json_parseable_local_copy(self):
        opener = FakeOpener()
        ok, line, summary = rc.publish_probe_summary(
            history_path=self.history, summary_path=self.summary_path,
            now=NOW, ws_token="dummy-token", opener=opener)
        self.assertTrue(ok, line)
        with open(self.summary_path, encoding="utf-8") as f:
            self.assertEqual(json.load(f), summary)

    def test_upload_failure_warns_not_raises(self):
        opener = FakeOpener(fail=True)
        ok, line, _summary = rc.publish_probe_summary(
            history_path=self.history, summary_path=self.summary_path,
            now=NOW, ws_token="dummy-token", opener=opener)
        self.assertFalse(ok)
        self.assertIn("warning", line)
        self.assertNotIn("dummy-token", line)

    def test_upload_failure_exit_code_unchanged(self):
        code, out, calls = self.run_main(
            [], publish_result=(False, "probe-summary: warning upload_failed=x", {}))
        self.assertEqual(code, 0)
        self.assertEqual(calls["publish"], 1)
        self.assertIn("probe-summary: warning", out)

    def test_no_probe_summary_switch_skips_upload(self):
        code, out, calls = self.run_main(["--no-probe-summary"])
        self.assertEqual(code, 0)
        self.assertEqual(calls["publish"], 0)
        self.assertIn("probe-summary: skipped (--no-probe-summary)", out)

    def test_no_probe_history_skips_summary(self):
        code, out, calls = self.run_main(["--no-probe-history"])
        self.assertEqual(code, 0)
        self.assertEqual(calls["record"], 0)
        self.assertEqual(calls["publish"], 0)
        self.assertIn("probe-summary: skipped (--no-probe-history)", out)

    def test_summary_path_env_override_and_default_dir(self):
        self.assertEqual(
            rc.probe_summary_path(env={"PROBE_SUMMARY_FILE": "/tmp/x.json"},
                                  history_path=self.history),
            "/tmp/x.json")
        self.assertEqual(
            rc.probe_summary_path(env={}, history_path=self.history),
            os.path.join(self.tmp.name, "probe-summary.json"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
