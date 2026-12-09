#!/usr/bin/env python3
"""tests/test_usage_history_asof.py — 任务 #717 usage_history.py asof 校验。

覆盖：validate_asof 与 record() 的 invalid-asof 拒绝分支、CLI 退出码。

用法：
  python3 -m unittest discover -s tests -v
  TEST_USAGE_HISTORY_SRC=<模块路径> python3 -m unittest discover -s tests -v
默认测同目录上一级的 usage_history.py；
TEST_USAGE_HISTORY_SRC 指向基线文件时，同套测试应检出缺陷（多项失败，见 README）。

固定“当前时间”：2026-12-09 08:49 JST（#690 事故轮次手工更新的时刻）。
UTC 小时写法 "2026-12-09 23:15" 按东京解读比此时晚 14 小时 26 分，
必须拒绝——这正是事故写法（把 UTC 钟点 23:15 当东京墙钟写进 asof）。
"""

import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get("TEST_USAGE_HISTORY_SRC",
                     os.path.join(HERE, "..", "usage_history.py"))

spec = importlib.util.spec_from_file_location("usage_history_under_test", SRC)
uh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(uh)

JST = uh.JST
# 固定 now：2026-12-09 08:49 JST。
NOW = datetime(2026, 12, 9, 8, 49, tzinfo=JST)


def _usage_file(directory, history=None):
    path = os.path.join(directory, "usage.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"members": [], "history": history or []}, f)
    return path


def _read_bytes(path):
    with open(path, "rb") as f:
        return f.read()


class ValidateAsofTests(unittest.TestCase):
    def test_utc_hour_rejected(self):
        # 事故写法：UTC 钟点 23:15 当东京墙钟写进 asof，比当前晚 14 小时 26 分。
        ok, reason = uh.validate_asof("2026-12-09 23:15 任务 690 回报", NOW)
        self.assertFalse(ok)
        self.assertEqual(reason, "future-asof")

    def test_future_two_hours_rejected(self):
        ok, reason = uh.validate_asof("2026-12-09 10:49", NOW)
        self.assertFalse(ok)
        self.assertEqual(reason, "future-asof")

    def test_seven_days_ago_rejected(self):
        ok, reason = uh.validate_asof("2026-12-02 08:48", NOW)
        self.assertFalse(ok)
        self.assertEqual(reason, "too-old-asof")

    def test_normal_tokyo_wall_clock_passes(self):
        ok, reason = uh.validate_asof("2026-12-09 08:15 任务 690 回报", NOW)
        self.assertTrue(ok, reason)

    def test_free_text_suffix_preserved(self):
        # 后缀不影响校验，且 record() 应原样落盘（见 RecordTests）。
        ok_plain, _ = uh.validate_asof("2026-12-09 08:15", NOW)
        ok_suffixed, _ = uh.validate_asof("2026-12-09 08:15 任务 690 回报", NOW)
        self.assertTrue(ok_plain)
        self.assertTrue(ok_suffixed)

    def test_malformed_rejected(self):
        for bad, reason in [
            ("2026-12-09", "bad-format"),
            ("Dec 9 08:15", "bad-format"),
            ("2026-13-01 08:15", "bad-date"),
            ("", "empty-asof"),
        ]:
            ok, got = uh.validate_asof(bad, NOW)
            self.assertFalse(ok, bad)
            self.assertEqual(got, reason, bad)

    def test_boundary_one_hour_future_passes(self):
        ok, _ = uh.validate_asof("2026-12-09 09:49", NOW)
        self.assertTrue(ok)

    def test_boundary_seven_days_passes(self):
        ok, _ = uh.validate_asof("2026-12-02 08:49", NOW)
        self.assertTrue(ok)


class RecordTests(unittest.TestCase):
    def test_utc_hour_record_refused_and_file_unchanged(self):
        with tempfile.TemporaryDirectory() as d:
            path = _usage_file(d)
            before = _read_bytes(path)
            with self.assertRaises(ValueError):
                uh.record(path, "worker-01", 35, "0% 已用，剩 1B",
                          "2026-12-09 23:15 任务 690 回报", now=NOW)
            self.assertEqual(_read_bytes(path), before)

    def test_future_and_old_record_refused(self):
        with tempfile.TemporaryDirectory() as d:
            for bad in ["2026-12-09 10:49", "2026-12-02 08:48", "2026-12-09"]:
                path = _usage_file(d)
                before = _read_bytes(path)
                with self.assertRaises(ValueError, msg=bad):
                    uh.record(path, "worker-01", 35, "0% 已用，剩 1B",
                              bad, now=NOW)
                self.assertEqual(_read_bytes(path), before, bad)

    def test_normal_record_appends_suffix_verbatim(self):
        with tempfile.TemporaryDirectory() as d:
            path = _usage_file(d)
            self.assertTrue(uh.record(path, "worker-01", 35, "0% 已用，剩 1B",
                                      "2026-12-09 08:15 任务 690 回报",
                                      now=NOW))
            with open(path, encoding="utf-8") as f:
                data = json.load(f)
            self.assertEqual(len(data["history"]), 1)
            self.assertEqual(data["history"][0]["asof"],
                             "2026-12-09 08:15 任务 690 回报")
            self.assertEqual(data["history"][0]["member"], "worker-01")
            self.assertEqual(data["history"][0]["week_pct"], 35)


class CliTests(unittest.TestCase):
    def test_cli_future_asof_exits_2_and_file_unchanged(self):
        # CLI 无 --now，用真实当前时间 +2 小时构造未来 asof。
        now = datetime.now(JST)
        future = (now + timedelta(hours=2)).strftime("%Y-%m-%d %H:%M")
        with tempfile.TemporaryDirectory() as d:
            path = _usage_file(d)
            before = _read_bytes(path)
            proc = subprocess.run(
                [sys.executable, SRC, "record", "--usage", path,
                 "--name", "worker-01", "--week-pct", "35",
                 "--extra", "0% 已用，剩 1B", "--asof", future],
                capture_output=True, text=True)
            self.assertEqual(proc.returncode, 2, proc.stdout + proc.stderr)
            self.assertIn("error:", proc.stderr)
            self.assertEqual(_read_bytes(path), before)

    def test_cli_normal_asof_exits_0(self):
        now = datetime.now(JST)
        asof = (now - timedelta(minutes=30)).strftime("%Y-%m-%d %H:%M")
        with tempfile.TemporaryDirectory() as d:
            path = _usage_file(d)
            proc = subprocess.run(
                [sys.executable, SRC, "record", "--usage", path,
                 "--name", "worker-01", "--week-pct", "35",
                 "--extra", "0% 已用，剩 1B", "--asof", asof],
                capture_output=True, text=True)
            self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
            out = json.loads(proc.stdout)
            self.assertTrue(out["appended"])
            self.assertEqual(out["history_len"], 1)


if __name__ == "__main__":
    unittest.main()
