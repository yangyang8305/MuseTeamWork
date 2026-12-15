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


class GateFixture:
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

class DeliveryGateTest(GateFixture, unittest.TestCase):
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


class DeliveryTypeBranchTest(GateFixture, unittest.TestCase):
    """#1797 规格：delivery_type 分支。

    non_ui（别名 non_ui_test_candidate，#1786 候选清单口径）校验
    screenshots_current 存在、实际 bytes>=1024 且与清单声明一致、
    sha256 与清单一致、data_asof 24h 内、tests failed=0；
    ui 仍强制 before/after 同页同视口且 sha 不同（显式 ui 须声明
    page/viewport）；缺 delivery_type 按旧清单走 ui 旧口径；
    未知 delivery_type 拒绝。期望值来自 #1797 任务规格，非实现输出。
    """

    def setUp(self):
        super().setUp()
        import hashlib
        self.current = b"C" * 2048
        self._write("shots/current.png", self.current)
        self.current_sha = hashlib.sha256(self.current).hexdigest()

    def non_ui_manifest(self, **over):
        m = {"delivery_type": "non_ui",
             "screenshots_current": [{
                 "path": "shots/current.png",
                 "viewport": "1600x900",
                 "bytes": len(self.current),
                 "sha256": self.current_sha}],
             "data_asof": asof_str(1),
             "max_data_age_hours": 24,
             "tests": {"passed": 39, "failed": 0, "timed_out": 0}}
        m.update(over)
        return m

    def test_non_ui_valid_passes_without_before_after(self):
        self.assertEqual(self.validate(self.non_ui_manifest()), [])

    def test_non_ui_alias_1786_passes(self):
        m = self.non_ui_manifest(delivery_type="non_ui_test_candidate")
        self.assertEqual(self.validate(m), [])

    def test_non_ui_missing_current_rejected(self):
        for bad in (None, [], "shots/current.png", [{}],
                    [{"path": "shots/current.png"}]):
            m = self.non_ui_manifest(screenshots_current=bad)
            self.assertTrue(self.validate(m), bad)

    def test_non_ui_current_file_missing_rejected(self):
        m = self.non_ui_manifest(screenshots_current=[{
            "path": "shots/nope.png", "bytes": 2048,
            "sha256": self.current_sha}])
        errors = self.validate(m)
        self.assertTrue(any("不存在" in e for e in errors), errors)

    def test_non_ui_sha_mismatch_rejected(self):
        m = self.non_ui_manifest(screenshots_current=[{
            "path": "shots/current.png", "bytes": 2048,
            "sha256": "0" * 64}])
        errors = self.validate(m)
        self.assertTrue(any("sha256" in e for e in errors), errors)

    def test_non_ui_bytes_mismatch_and_tiny_rejected(self):
        m = self.non_ui_manifest(screenshots_current=[{
            "path": "shots/current.png", "bytes": 9999,
            "sha256": self.current_sha}])
        self.assertTrue(any("bytes" in e
                            for e in self.validate(m)))
        import hashlib
        tiny = b"T" * 100
        self._write("shots/tiny.png", tiny)
        m = self.non_ui_manifest(screenshots_current=[{
            "path": "shots/tiny.png", "bytes": len(tiny),
            "sha256": hashlib.sha256(tiny).hexdigest()}])
        errors = self.validate(m)
        self.assertTrue(any("过小" in e for e in errors), errors)

    def test_non_ui_stale_over_24h_rejected_even_if_max_age_48(self):
        m = self.non_ui_manifest(data_asof=asof_str(25),
                                 max_data_age_hours=48)
        errors = self.validate(m)
        self.assertTrue(any("24" in e or "过期" in e
                            for e in errors), errors)

    def test_non_ui_failed_tests_rejected(self):
        m = self.non_ui_manifest(
            tests={"passed": 39, "failed": 1, "timed_out": 0})
        self.assertTrue(self.validate(m))

    def test_unknown_delivery_type_rejected(self):
        for bad in ("docs", "non-ui", "UI", "", 1, True, None):
            m = self.non_ui_manifest(delivery_type=bad)
            errors = self.validate(m)
            self.assertTrue(any("delivery_type" in e
                                for e in errors), bad)

    def test_ui_explicit_same_page_viewport_passes(self):
        m = self.manifest(delivery_type="ui", screenshots={
            "before": {"path": "shots/before.png", "page": "usage",
                       "viewport": "1600x900"},
            "after": {"path": "shots/after.png", "page": "usage",
                      "viewport": "1600x900"}})
        self.assertEqual(self.validate(m), [])

    def test_ui_missing_before_rejected(self):
        m = self.manifest(delivery_type="ui", screenshots={
            "after": {"path": "shots/after.png", "page": "usage",
                      "viewport": "1600x900"}})
        self.assertTrue(self.validate(m))
        m = self.manifest(delivery_type="ui",
                          screenshots_current=[{
                              "path": "shots/current.png",
                              "bytes": 2048,
                              "sha256": self.current_sha}])
        del m["screenshots"]
        self.assertTrue(self.validate(m))

    def test_ui_page_or_viewport_mismatch_rejected(self):
        for field, other in (("page", "overview"),
                             ("viewport", "390x844")):
            after = {"path": "shots/after.png", "page": "usage",
                     "viewport": "1600x900"}
            after[field] = other
            m = self.manifest(delivery_type="ui", screenshots={
                "before": {"path": "shots/before.png",
                           "page": "usage",
                           "viewport": "1600x900"},
                "after": after})
            errors = self.validate(m)
            self.assertTrue(any(field in e or "同页" in e
                                or "视口" in e for e in errors),
                            (field, errors))

    def test_ui_explicit_without_page_viewport_rejected(self):
        m = self.manifest(delivery_type="ui")
        errors = self.validate(m)
        self.assertTrue(any("page" in e or "viewport" in e
                            or "同页" in e for e in errors), errors)

    def test_legacy_no_delivery_type_still_passes(self):
        self.assertEqual(self.validate(self.manifest()), [])

    def test_screenshot_path_escape_rejected(self):
        m = self.non_ui_manifest(screenshots_current=[{
            "path": "../outside.png", "bytes": 2048,
            "sha256": self.current_sha}])
        errors = self.validate(m)
        self.assertTrue(any("路径" in e for e in errors), errors)
        m = self.manifest(screenshots={
            "before": "/etc/hostname", "after": "shots/after.png"})
        errors = self.validate(m)
        self.assertTrue(any("路径" in e for e in errors), errors)


if __name__ == "__main__":
    unittest.main()
