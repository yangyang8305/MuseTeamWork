#!/usr/bin/env python3
"""reject_regression 测试。脚本路径可用 REJECT_REGRESSION 覆盖做基线对照。"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.environ.get(
    "REJECT_REGRESSION",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..",
                 "reject_regression.py"))


def run(*args, env_extra=None):
    env = dict(os.environ)
    env.pop("REJECT_REGRESSION_RELAX", None)
    if env_extra:
        env.update(env_extra)
    return subprocess.run([sys.executable, SCRIPT, *args],
                          capture_output=True, text=True, env=env)


def check_input(sample_id, data):
    with tempfile.NamedTemporaryFile("w", suffix=".json",
                                     delete=False) as fh:
        json.dump(data, fh)
        path = fh.name
    try:
        return run("--check", sample_id, "--input", path, "--json")
    finally:
        os.unlink(path)


class RejectRegressionTest(unittest.TestCase):
    def test_list_at_least_five_with_fields(self):
        r = run("--list", "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        samples = json.loads(r.stdout)["samples"]
        self.assertGreaterEqual(len(samples), 5)
        for s in samples:
            for field in ("task", "reason", "method", "expected"):
                self.assertTrue(s[field], (s, field))
        tasks = {s["task"] for s in samples}
        for want in ("#1018", "#714", "#580", "#1125", "#1126"):
            self.assertIn(want, tasks)

    def test_all_samples_match_expected(self):
        r = run("--all", "--json")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        data = json.loads(r.stdout)
        self.assertTrue(data["ok"])
        self.assertTrue(all(x["match"] and x["verdict"] == "reject"
                            for x in data["results"]))

    def test_each_check_one_by_one(self):
        for sid in ("1018", "714", "baseline-dual", "580", "1125", "1126"):
            r = run("--check", sid, "--json")
            self.assertEqual(r.returncode, 0, (sid, r.stdout, r.stderr))
            self.assertEqual(json.loads(r.stdout)["verdict"], "reject")

    def test_smoke_missing_cell_rejected_good_accepted(self):
        bad = {"source_fleet": "present", "source_relay": "present",
               "reply_fleet": "present", "reply_relay": "missing"}
        self.assertEqual(check_input("1018", bad).returncode, 1)
        good = dict(bad, reply_relay="present")
        self.assertEqual(check_input("1018", good).returncode, 0)

    def test_self_report_mismatch_rejected(self):
        bad = {"reported": {"tests_passed": 12}, "rerun": {"tests_passed": 9}}
        r = check_input("714", bad)
        self.assertEqual(r.returncode, 1)
        self.assertIn("tests_passed", r.stdout)
        good = {"reported": {"tests_passed": 12},
                "rerun": {"tests_passed": 12}}
        self.assertEqual(check_input("714", good).returncode, 0)

    def test_baseline_one_route_missing_rejected(self):
        self.assertEqual(check_input(
            "baseline-dual",
            {"baseline_fleet": "a" * 64, "baseline_relay": None}).returncode, 1)
        self.assertEqual(check_input(
            "baseline-dual",
            {"baseline_fleet": "a" * 64,
             "baseline_relay": "b" * 64}).returncode, 1)
        self.assertEqual(check_input(
            "baseline-dual",
            {"baseline_fleet": "a" * 64,
             "baseline_relay": "a" * 64}).returncode, 0)

    def test_asof_free_text_rejected_iso_accepted(self):
        self.assertEqual(check_input("580", {"asof": "上周三左右"}).returncode, 1)
        self.assertEqual(check_input("580", {"asof": "NaN"}).returncode, 1)
        self.assertEqual(check_input(
            "580", {"asof": "2026-12-13T15:53:56+09:00"}).returncode, 0)
        self.assertEqual(check_input(
            "580", {"asof": "2026-12-13"}).returncode, 0)

    def test_credential_only_worker_rejected(self):
        bad = {"token_candidates": ["worker-token.txt"],
               "agent": "worker-01", "agent_alignment": False}
        r = check_input("1125", bad)
        self.assertEqual(r.returncode, 1)
        self.assertIn("chovy-agent-token.txt", r.stdout)
        good = {"token_candidates": ["worker-token.txt",
                                     "chovy-agent-token.txt"],
                "agent": "worker-01", "agent_alignment": True}
        self.assertEqual(check_input("1125", good).returncode, 0)
        self.assertEqual(check_input("1126", bad).returncode, 1)

    def test_relax_stub_turns_sample_red(self):
        # 故意放宽一处核对（测试内桩），对应样本应变红、其余仍绿。
        r = run("--check", "580", "--json",
                env_extra={"REJECT_REGRESSION_RELAX": "asof_parse"})
        self.assertEqual(r.returncode, 1)
        self.assertFalse(json.loads(r.stdout)["match"])
        r = run("--all", "--json",
                env_extra={"REJECT_REGRESSION_RELAX": "smoke_cells"})
        self.assertEqual(r.returncode, 1)
        results = {x["id"]: x for x in json.loads(r.stdout)["results"]}
        self.assertFalse(results["1018"]["match"])
        self.assertTrue(results["714"]["match"])

    def test_bad_params_exit_2(self):
        self.assertEqual(run().returncode, 2)
        self.assertEqual(run("--check", "9999").returncode, 2)
        self.assertEqual(run("--check", "580", "--input",
                             "/nonexistent/x.json").returncode, 2)
        self.assertEqual(run("--list", "--all").returncode, 2)

    def test_human_output(self):
        r = run("--all")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("RESULT: OK", r.stdout)


if __name__ == "__main__":
    unittest.main()
