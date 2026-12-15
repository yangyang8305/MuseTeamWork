#!/usr/bin/env python3
"""test_delivery_gate.py — 任务 #1762 交付门合并候选测试。

规格：顶层对象、max_data_age_hours (0,72]、tests 严格整数 +
timed_out=0、截图存在/非小图/改前改后不同、坏清单退出码 2。
时间一律相对真实时钟生成（asof = now-1h，过期 = now-49h），
validate 注入同一 NOW，CLI 用真实时钟亦不绑历史日期。
运行：python3 -m unittest test_delivery_gate.py（与 delivery_gate.py
同目录，或放 tests/ 下）；只用临时目录桩文件。
"""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
_CANDIDATES = [os.path.join(HERE, "delivery_gate.py"),
               os.path.join(HERE, "..", "delivery_gate.py")]
SRC = os.environ.get("DELIVERY_GATE_SRC") or next(
    (p for p in _CANDIDATES if os.path.isfile(p)), _CANDIDATES[0])
_spec = importlib.util.spec_from_file_location("delivery_gate_1762", SRC)
gate = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gate)

JST = timezone(timedelta(hours=9))
NOW = datetime.now(timezone.utc)


def asof_str(hours_ago):
    """相对 NOW 的 data_asof 字符串（JST），不绑历史日期。"""
    return (NOW - timedelta(hours=hours_ago)).astimezone(JST).strftime(
        "%Y-%m-%d %H:%M JST")


class DeliveryGateTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        os.makedirs(os.path.join(self.tmp.name, "shots"))
        self._write("shots/before.png", b"B" * 2048)
        self._write("shots/after.png", b"A" * 2048)

    def _write(self, rel, data):
        with open(os.path.join(self.tmp.name, rel), "wb") as f:
            f.write(data)

    def manifest(self, **over):
        m = {"screenshots": {"before": "shots/before.png",
                             "after": "shots/after.png"},
             "data_asof": asof_str(1),
             "max_data_age_hours": 24,
             "tests": {"passed": 42, "failed": 0, "timed_out": 0}}
        m.update(over)
        return m

    def validate(self, m):
        return gate.validate_manifest(m, base_dir=self.tmp.name, now=NOW)

    def test_valid_manifest_passes(self):
        self.assertEqual(self.validate(self.manifest()), [])

    def test_top_level_not_object(self):
        self.assertTrue(self.validate([]))
        self.assertTrue(self.validate("x"))

    def test_max_age_bypass_rejected(self):
        for bad in (999999, 73, 0, -1, "24", True, None):
            errors = self.validate(self.manifest(max_data_age_hours=bad))
            self.assertTrue(any("max_data_age_hours" in e for e in errors),
                            bad)

    def test_stale_data_rejected(self):
        errors = self.validate(self.manifest(
            data_asof=asof_str(49)))
        self.assertTrue(any("过期" in e for e in errors), errors)

    def test_unparseable_asof_rejected(self):
        self.assertTrue(self.validate(self.manifest(data_asof="未知")))

    def test_bool_counts_rejected(self):
        errors = self.validate(self.manifest(
            tests={"passed": True, "failed": 0}))
        self.assertTrue(any("整数" in e for e in errors), errors)

    def test_string_counts_rejected_no_crash(self):
        errors = self.validate(self.manifest(
            tests={"passed": "42", "failed": "0"}))
        self.assertTrue(any("整数" in e for e in errors), errors)

    def test_failed_and_zero_passed_rejected(self):
        self.assertTrue(self.validate(self.manifest(
            tests={"passed": 10, "failed": 1})))
        self.assertTrue(self.validate(self.manifest(
            tests={"passed": 0, "failed": 0})))

    def test_timed_out_rejected(self):
        for bad in (1, "0", True):
            errors = self.validate(self.manifest(
                tests={"passed": 10, "failed": 0, "timed_out": bad}))
            self.assertTrue(any("超时" in e for e in errors), bad)

    def test_missing_tests_rejected(self):
        m = self.manifest()
        del m["tests"]
        self.assertTrue(self.validate(m))

    def test_same_screenshot_rejected(self):
        self._write("shots/after.png", b"B" * 2048)
        errors = self.validate(self.manifest())
        self.assertTrue(any("sha256 相同" in e for e in errors), errors)

    def test_tiny_screenshot_rejected(self):
        self._write("shots/after.png", b"A" * 100)
        errors = self.validate(self.manifest())
        self.assertTrue(any("过小" in e for e in errors), errors)

    def test_missing_screenshot_rejected(self):
        errors = self.validate(self.manifest(screenshots={
            "before": "shots/nope.png", "after": "shots/after.png"}))
        self.assertTrue(any("不存在" in e for e in errors), errors)

    def test_run_summary_mismatch_rejected(self):
        self._write("run-summary.jsonl",
                    json.dumps({"passed": 1, "failed": 0,
                                "timed_out": 0}).encode() + b"\n")
        errors = self.validate(self.manifest(tests={
            "passed": 42, "failed": 0, "timed_out": 0,
            "run_summary": "run-summary.jsonl"}))
        self.assertTrue(any("run-summary" in e for e in errors), errors)

    def _run_cli(self, content, name="manifest.json"):
        path = os.path.join(self.tmp.name, name)
        with open(path, "w", encoding="utf-8") as f:
            f.write(content)
        return subprocess.run([sys.executable, SRC, path],
                              capture_output=True, text=True)

    def test_cli_ok_exit_0(self):
        r = self._run_cli(json.dumps(self.manifest()))
        self.assertEqual(r.returncode, 0, r.stderr)

    def test_cli_bad_json_exit_2_no_traceback(self):
        r = self._run_cli("{not json")
        self.assertEqual(r.returncode, 2)
        self.assertNotIn("Traceback", r.stderr)

    def test_cli_missing_file_exit_2(self):
        r = subprocess.run(
            [sys.executable, SRC, os.path.join(self.tmp.name, "no.json")],
            capture_output=True, text=True)
        self.assertEqual(r.returncode, 2)
        self.assertNotIn("Traceback", r.stderr)

    def test_cli_gate_failure_exit_1(self):
        r = self._run_cli(json.dumps(self.manifest(
            tests={"passed": 1, "failed": 1})))
        self.assertEqual(r.returncode, 1)
        self.assertNotIn("Traceback", r.stderr)

    def test_cli_missing_screenshot_exit_1(self):
        r = self._run_cli(json.dumps(self.manifest(screenshots={
            "before": "shots/nope.png", "after": "shots/after.png"})))
        self.assertEqual(r.returncode, 1)
        self.assertIn("不存在", r.stderr)
        self.assertNotIn("Traceback", r.stderr)

    def test_cli_stale_data_exit_1(self):
        r = self._run_cli(json.dumps(self.manifest(
            data_asof=asof_str(49))))
        self.assertEqual(r.returncode, 1)
        self.assertIn("过期", r.stderr)
        self.assertNotIn("Traceback", r.stderr)


if __name__ == "__main__":
    unittest.main()
