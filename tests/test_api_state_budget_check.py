#!/usr/bin/env python3
"""api_state_budget_check.py 测试（不少于 6 项）。

运行：python3 -m pytest tests/test_api_state_budget_check.py
或：  python3 tests/test_api_state_budget_check.py
"""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(os.path.dirname(HERE), "api_state_budget_check.py")


def load_module():
    spec = importlib.util.spec_from_file_location(
        "api_state_budget_check", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def run_script(args):
    return subprocess.run([sys.executable, SCRIPT] + args,
                          capture_output=True, text=True, timeout=60)


class BudgetCheckTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def write_sample(self, content, name="sample.json"):
        path = os.path.join(self.tmp.name, name)
        mode = "wb" if isinstance(content, bytes) else "w"
        with open(path, mode) as fh:
            fh.write(content)
        return path

    def test_small_sample_within_budget_exit_0(self):
        path = self.write_sample(json.dumps(
            {"tasks": [1, 2], "messages": [], "alerts": []}))
        proc = run_script(["--file", path])
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("OK: within budget", proc.stdout)
        self.assertIn("total_bytes:", proc.stdout)

    def test_over_budget_sample_exit_1_names_largest_section(self):
        big = {"tasks": ["x" * 5000], "messages": ["y"], "alerts": []}
        path = self.write_sample(json.dumps(big))
        proc = run_script(["--file", path, "--max-bytes", "1000"])
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        self.assertIn("OVER BUDGET", proc.stdout)
        self.assertIn("largest section: tasks", proc.stdout)

    def test_json_output_fields_and_shares(self):
        payload = {"tasks": ["a" * 300], "messages": ["b" * 100]}
        path = self.write_sample(json.dumps(payload))
        proc = run_script(["--file", path, "--json"])
        self.assertEqual(proc.returncode, 0, proc.stderr)
        report = json.loads(proc.stdout)
        self.assertEqual(report["total_bytes"],
                         len(json.dumps(payload).encode()))
        self.assertIsNone(report["median_ms"])
        self.assertEqual(report["largest_section"], "tasks")
        shares = {row["name"]: row["share_pct"]
                  for row in report["sections"]}
        self.assertGreater(shares["tasks"], shares["messages"])
        self.assertFalse(report["over_budget"])

    def test_non_json_sample_exit_3(self):
        path = self.write_sample(b"<html>not json</html>")
        proc = run_script(["--file", path])
        self.assertEqual(proc.returncode, 3)

    def test_top_level_not_object_exit_3(self):
        path = self.write_sample(json.dumps([1, 2, 3]))
        proc = run_script(["--file", path])
        self.assertEqual(proc.returncode, 3)

    def test_missing_sample_file_exit_2(self):
        proc = run_script(["--file",
                           os.path.join(self.tmp.name, "nope.json")])
        self.assertEqual(proc.returncode, 2)

    def test_latency_over_budget_is_violation(self):
        module = load_module()
        violations, largest = module.evaluate(
            total_bytes=100, median_ms=9000.0,
            sections={"tasks": 80, "messages": 20},
            max_bytes=262144, max_median_ms=3000.0)
        self.assertEqual(len(violations), 1)
        self.assertIn("median_ms", violations[0])
        self.assertEqual(largest, "tasks")

    def test_within_both_budgets_no_violation(self):
        module = load_module()
        violations, _ = module.evaluate(
            total_bytes=87000, median_ms=1200.0,
            sections={"wsRoot": 60000, "done": 9000},
            max_bytes=262144, max_median_ms=3000.0)
        self.assertEqual(violations, [])

    def test_token_value_never_printed(self):
        secret = "test-secret-token-value-12345"
        token_path = self.write_sample(secret, name="token.txt")
        sample_path = self.write_sample(json.dumps({"tasks": []}))
        proc = run_script(["--file", sample_path,
                           "--token-file", token_path, "--json"])
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertNotIn(secret, proc.stdout + proc.stderr)


if __name__ == "__main__":
    unittest.main(verbosity=2)
