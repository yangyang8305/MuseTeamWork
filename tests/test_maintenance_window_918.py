#!/usr/bin/env python3
"""任务 #918 测试：构造数据，纯函数与 CLI 各覆盖。"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import maintenance_window as mw

HERE = os.path.dirname(os.path.abspath(__file__))
MODULE = os.path.join(HERE, "..", "maintenance_window.py")

WIN = {
    "id": "w1", "target": "host-a",
    "startsAt": "2026-12-11T10:00:00+09:00",
    "endsAt": "2026-12-11T12:00:00+09:00",
    "reason": "deploy", "createdBy": "chovy",
    "createdAt": "2026-12-11T09:00:00+09:00",
}


def alert(target="host-a", kind="down", at="2026-12-11T11:00:00+09:00"):
    return {"target": target, "kind": kind, "at": at}


class TestPure(unittest.TestCase):
    def test_active_window_suppresses(self):
        self.assertEqual(mw.is_suppressed(alert(), [WIN]), "w1")

    def test_after_expiry_not_suppressed(self):
        self.assertIsNone(mw.is_suppressed(
            alert(at="2026-12-11T12:00:00+09:00"), [WIN]))
        self.assertIsNone(mw.is_suppressed(
            alert(at="2026-12-11T13:00:00+09:00"), [WIN]))

    def test_before_start_not_suppressed(self):
        self.assertIsNone(mw.is_suppressed(
            alert(at="2026-12-11T09:59:59+09:00"), [WIN]))

    def test_target_mismatch_not_suppressed(self):
        self.assertIsNone(mw.is_suppressed(alert(target="host-b"), [WIN]))

    def test_star_suppresses_all_targets(self):
        win = dict(WIN, id="w-all", target="*")
        self.assertEqual(mw.is_suppressed(alert(target="anything"), [win]),
                         "w-all")

    def test_kinds_filter(self):
        win = dict(WIN, kinds=["down"])
        self.assertEqual(mw.is_suppressed(alert(kind="down"), [win]), "w1")
        self.assertIsNone(mw.is_suppressed(alert(kind="latency"), [win]))

    def test_no_kinds_suppresses_all_kinds(self):
        self.assertEqual(mw.is_suppressed(alert(kind="latency"), [WIN]), "w1")

    def test_status(self):
        self.assertEqual(mw.window_status(
            WIN, "2026-12-11T09:00:00+09:00"), "upcoming")
        self.assertEqual(mw.window_status(
            WIN, "2026-12-11T11:00:00+09:00"), "active")
        self.assertEqual(mw.window_status(
            WIN, "2026-12-11T12:00:00+09:00"), "expired")

    def test_summary_counts(self):
        records = [{"windowId": "w1"}, {"windowId": "w1"},
                   {"windowId": "w2"}]
        self.assertEqual(mw.summarize(records, [WIN]),
                         {"w1": 2, "w2": 1})
        win2 = dict(WIN, id="w2")
        self.assertEqual(mw.summarize([], [WIN, win2]),
                         {"w1": 0, "w2": 0})

    def test_bad_registry_errors(self):
        with self.assertRaises(mw.RegistryError):
            mw.validate_registry({"nope": []})
        with self.assertRaises(mw.RegistryError):
            mw.validate_registry([{"id": "x"}])
        with self.assertRaises(mw.RegistryError):
            mw.validate_registry([dict(WIN, endsAt=WIN["startsAt"])])

    def test_naive_time_rejected(self):
        with self.assertRaises(mw.RegistryError):
            mw.parse_time("2026-12-11T11:00:00")
        with self.assertRaises(mw.RegistryError):
            mw.is_suppressed(alert(at="2026-12-11T11:00:00"), [WIN])
        with self.assertRaises(mw.RegistryError):
            mw.validate_window(dict(WIN, startsAt="2026-12-11T10:00:00"))

    def test_load_save_roundtrip_and_bad_file(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "reg.json")
            self.assertEqual(mw.load_registry(path), [])
            mw.add_window(path, dict(WIN))
            self.assertEqual(mw.load_registry(path)[0]["id"], "w1")
            with self.assertRaises(mw.RegistryError):
                mw.add_window(path, dict(WIN))
            with open(path, "w") as f:
                f.write("{not json")
            with self.assertRaises(mw.RegistryError):
                mw.load_registry(path)


class TestCli(unittest.TestCase):
    def run_cli(self, *args):
        return subprocess.run(
            [sys.executable, MODULE, *args],
            capture_output=True, text=True)

    def test_cli_add_list_check_summary(self):
        with tempfile.TemporaryDirectory() as d:
            reg = os.path.join(d, "reg.json")
            r = self.run_cli("--file", reg, "add", "--id", "w1",
                             "--target", "host-a",
                             "--starts-at", "2026-12-11T10:00:00+09:00",
                             "--ends-at", "2026-12-11T12:00:00+09:00",
                             "--reason", "deploy", "--created-by", "chovy",
                             "--created-at", "2026-12-11T09:00:00+09:00")
            self.assertEqual(r.returncode, 0, r.stderr)
            r = self.run_cli("--file", reg, "list",
                             "--now", "2026-12-11T11:00:00+09:00")
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("w1\tactive", r.stdout)
            r = self.run_cli("--file", reg, "check", "--target", "host-a",
                             "--kind", "down",
                             "--at", "2026-12-11T11:00:00+09:00")
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("suppressed by w1", r.stdout)
            r = self.run_cli("--file", reg, "check", "--target", "host-a",
                             "--kind", "down",
                             "--at", "2026-12-11T13:00:00+09:00")
            self.assertEqual(r.returncode, 1, r.stderr)
            rec = os.path.join(d, "records.json")
            with open(rec, "w") as f:
                json.dump([{"windowId": "w1"}, {"windowId": "w1"}], f)
            r = self.run_cli("--file", reg, "summary", "--records", rec)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("w1\t2", r.stdout)

    def test_cli_naive_time_exit_2(self):
        with tempfile.TemporaryDirectory() as d:
            reg = os.path.join(d, "reg.json")
            r = self.run_cli("--file", reg, "check", "--target", "host-a",
                             "--at", "2026-12-11T11:00:00")
            self.assertEqual(r.returncode, 2)
            self.assertIn("时区", r.stderr)


if __name__ == "__main__":
    unittest.main()
