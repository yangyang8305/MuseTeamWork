#!/usr/bin/env python3
"""test_usage.py — #1746 test consolidation usage 批合并候选（py 件，只出候选不合入）。
由共享区 tests/ 非 console usage py 6 件按 #1680 第三批（usage py/mjs 拆双件）合并，
原文件名作节名；同名顶层符号（NOW/CliTests/HERE/SCRIPT/member）加节后缀隔离，
测试方法名与断言原文不变。布局前提同原件：本文件在 tests/，被测
usage_freshness.py/usage_history.py/usage_weekly_report.py/weekly_usage_report.py/
usage_stale_report.py 在上一级。运行：python3 -m unittest discover -s tests -p 'test_usage.py'
"""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)
import usage_freshness as uf  # noqa: E402
import usage_history  # noqa: E402
import usage_weekly_report as uwr  # noqa: E402


# ---- 原件节：tests/test_usage_freshness.py ----
#!/usr/bin/env python3
"""Unit tests for usage_freshness.py.

Run from the task-222 directory:
    python3 -m unittest tests.test_usage_freshness -v
No network, no secrets; only the functions under test and temp files.
"""


TZ = ZoneInfo("Asia/Tokyo")
NOW_1 = datetime(2026, 12, 1, 4, 20, tzinfo=TZ)


def asof(dt):
    return dt.strftime("%Y-%m-%d %H:%M") + " 任务 15 回报"


class FreshnessTests(unittest.TestCase):
    # #1777 仓库真相：主人 2026-12-15 令用量超 1 小时过期（24 小时
    # 口径作废，与 usage_stale_report 缺省阈值、writeback
    # USAGE_STALE_MS 同口径）；#1773 候选仍按 24 小时写夹具，仓库
    # 复跑本节 2 红。以下按 1 小时规格改夹具年龄，断言强度不变。
    def test_not_stale_within_1h(self):
        report = uf.check_members(
            [("worker-01", asof(NOW_1 - timedelta(minutes=30)))], now=NOW_1)
        self.assertEqual(len(report["members"]), 1)
        member = report["members"][0]
        self.assertFalse(member["stale"])
        self.assertAlmostEqual(member["age_hours"], 0.5, places=1)
        self.assertEqual(report["stale_members"], [])

    def test_stale_over_1h(self):
        report = uf.check_members(
            [("worker-02", asof(NOW_1 - timedelta(hours=2)))], now=NOW_1)
        self.assertTrue(report["members"][0]["stale"])
        self.assertAlmostEqual(report["members"][0]["age_hours"], 2.0)
        self.assertEqual(report["stale_members"], ["worker-02"])

    def test_unparseable_asof_is_stale_fail_safe(self):
        report = uf.check_members(
            [("worker-01", "没有日期时间")], now=NOW_1)
        member = report["members"][0]
        self.assertTrue(member["stale"])
        self.assertIsNone(member["age_hours"])
        self.assertEqual(report["stale_members"], ["worker-01"])

    def test_empty_members(self):
        report = uf.check_members([], now=NOW_1)
        self.assertEqual(report["members"], [])
        self.assertEqual(report["stale_members"], [])

    def test_boundary_1h_exactly_not_stale(self):
        # 恰好 1 小时不算 stale；多 1 分钟算 stale（严格超过才过期）。
        report = uf.check_members(
            [("worker-01", asof(NOW_1 - timedelta(hours=1)))], now=NOW_1)
        self.assertFalse(report["members"][0]["stale"])
        self.assertAlmostEqual(report["members"][0]["age_hours"], 1.0)
        over = uf.check_members(
            [("worker-01", asof(NOW_1 - timedelta(minutes=61)))], now=NOW_1)
        self.assertTrue(over["members"][0]["stale"])

    def test_missing_asof_is_stale(self):
        report = uf.check_members([("worker-01", None)], now=NOW_1)
        self.assertTrue(report["members"][0]["stale"])

    def test_dict_shape_and_output_shape(self):
        data = {"members": {"worker-01": {"asof": asof(NOW_1 - timedelta(minutes=30))},
                            "worker-02": {"asof": asof(NOW_1 - timedelta(hours=2))}}}
        report = uf.check_members(uf.normalize_members(data), now=NOW_1)
        self.assertEqual([m["name"] for m in report["members"]],
                         ["worker-01", "worker-02"])
        self.assertEqual(report["stale_members"], ["worker-02"])
        self.assertIn("now", report)
        self.assertIn("members", report)


class CliTests_1(unittest.TestCase):
    def test_missing_file_exit_2(self):
        script = os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            "usage_freshness.py")
        proc = subprocess.run(
            [sys.executable, script, "/nonexistent/usage.json"],
            capture_output=True, text=True)
        self.assertEqual(proc.returncode, 2)

    def test_cli_reads_file_and_prints_json(self):
        script = os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            "usage_freshness.py")
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "usage.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"members": [{"name": "worker-01",
                                        "asof": "2026-11-29 08:00"}]}, f)
            proc = subprocess.run(
                [sys.executable, script, path],
                capture_output=True, text=True)
            self.assertEqual(proc.returncode, 0)
            report = json.loads(proc.stdout)
            self.assertEqual(report["stale_members"], ["worker-01"])


# ---- 原件节：tests/test_usage_history.py ----
"""Unit tests for usage_history.py (append, dedup, cap, bad file, CLI)."""





# asof 须是近期东京墙钟：#717 起 record() 校验 asof（不得早于 7 天前、
# 不得晚于当前 1 小时以上），冻结旧日期的用例会随时间失效，改用相对时间。
_TOKYO = timezone(timedelta(hours=9))


def _recent(minutes_ago=60):
    return (datetime.now(_TOKYO) - timedelta(minutes=minutes_ago)).strftime(
        "%Y-%m-%d %H:%M")


RECENT = _recent(60)
RECENT2 = _recent(90)


def write_usage(directory, data):
    path = os.path.join(directory, "usage.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    return path


def read_usage(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


class TestRecord(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_append_adds_entry_with_fields(self):
        path = write_usage(self.tmp.name, {"members": []})
        self.assertTrue(
            usage_history.record(path, "worker-01", 4, "0% 已用", RECENT)
        )
        data = read_usage(path)
        self.assertEqual(len(data["history"]), 1)
        entry = data["history"][0]
        self.assertEqual(entry["member"], "worker-01")
        self.assertEqual(entry["week_pct"], 4)
        self.assertEqual(entry["extra"], "0% 已用")
        self.assertEqual(entry["asof"], RECENT)
        self.assertTrue(entry["recorded_at"].endswith("+09:00"))
        self.assertEqual(data["members"], [])

    def test_append_creates_history_when_missing(self):
        path = write_usage(self.tmp.name, {"alert_at_pct": 80})
        usage_history.record(path, "worker-02", 1, "x", RECENT2)
        data = read_usage(path)
        self.assertEqual(len(data["history"]), 1)
        self.assertEqual(data["alert_at_pct"], 80)

    def test_consecutive_duplicate_is_skipped(self):
        path = write_usage(self.tmp.name, {"members": []})
        args = (path, "worker-01", 4, "0% 已用", RECENT)
        self.assertTrue(usage_history.record(*args))
        self.assertFalse(usage_history.record(*args))
        self.assertEqual(len(read_usage(path)["history"]), 1)

    def test_same_values_after_different_entry_are_recorded(self):
        path = write_usage(self.tmp.name, {"members": []})
        usage_history.record(path, "worker-01", 4, "e", RECENT)
        usage_history.record(path, "worker-02", 1, "e", RECENT2)
        self.assertTrue(
            usage_history.record(path, "worker-01", 4, "e", RECENT)
        )
        self.assertEqual(len(read_usage(path)["history"]), 3)

    def test_different_week_pct_is_not_a_duplicate(self):
        path = write_usage(self.tmp.name, {"members": []})
        usage_history.record(path, "worker-01", 4, "e", RECENT)
        self.assertTrue(
            usage_history.record(path, "worker-01", 5, "e", RECENT)
        )
        self.assertEqual(len(read_usage(path)["history"]), 2)

    def test_cap_keeps_only_newest_500(self):
        data = {"history": [
            {"member": "m", "week_pct": i, "asof": "2026-11-30 00:%02d" % (i % 60),
             "extra": "", "recorded_at": "2026-11-30T00:00:00+09:00"}
            for i in range(499)
        ]}
        path = write_usage(self.tmp.name, data)
        usage_history.record(path, "m", 500, "", RECENT)
        usage_history.record(path, "m", 501, "", RECENT)
        history = read_usage(path)["history"]
        self.assertEqual(len(history), 500)
        self.assertEqual(history[0]["week_pct"], 1)
        self.assertEqual(history[-1]["week_pct"], 501)

    def test_missing_file_raises(self):
        missing = os.path.join(self.tmp.name, "nope.json")
        with self.assertRaises(FileNotFoundError):
            usage_history.record(missing, "worker-01", 4, "e", RECENT)

    def test_invalid_json_raises(self):
        path = os.path.join(self.tmp.name, "usage.json")
        with open(path, "w", encoding="utf-8") as f:
            f.write("{not json")
        with self.assertRaises(ValueError):
            usage_history.record(path, "worker-01", 4, "e", RECENT)


class TestCli(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.script = os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            "usage_history.py",
        )

    def run_cli(self, *argv):
        return subprocess.run(
            [sys.executable, self.script, *argv],
            capture_output=True, text=True, timeout=30,
        )

    def test_cli_record_appends_and_prints_json(self):
        path = write_usage(self.tmp.name, {"members": []})
        proc = self.run_cli(
            "record", "--usage", path, "--name", "worker-01",
            "--week-pct", "4", "--extra", "0% 已用",
            "--asof", RECENT,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        out = json.loads(proc.stdout)
        self.assertTrue(out["appended"])
        self.assertEqual(out["history_len"], 1)

    def test_cli_duplicate_reports_not_appended(self):
        path = write_usage(self.tmp.name, {"members": []})
        argv = ["record", "--usage", path, "--name", "worker-01",
                "--week-pct", "4", "--extra", "e", "--asof", RECENT]
        self.run_cli(*argv)
        proc = self.run_cli(*argv)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        out = json.loads(proc.stdout)
        self.assertFalse(out["appended"])
        self.assertEqual(out["history_len"], 1)

    def test_cli_missing_file_exits_2(self):
        proc = self.run_cli(
            "record", "--usage", os.path.join(self.tmp.name, "nope.json"),
            "--name", "worker-01", "--week-pct", "4",
            "--extra", "e", "--asof", RECENT,
        )
        self.assertEqual(proc.returncode, 2)


# ---- 原件节：tests/test_usage_history_asof.py ----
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


HERE_3 = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get("TEST_USAGE_HISTORY_SRC",
                     os.path.join(HERE_3, "..", "usage_history.py"))

spec = importlib.util.spec_from_file_location("usage_history_under_test", SRC)
uh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(uh)

JST = uh.JST
# 固定 now：2026-12-09 08:49 JST。
NOW_3 = datetime(2026, 12, 9, 8, 49, tzinfo=JST)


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
        ok, reason = uh.validate_asof("2026-12-09 23:15 任务 690 回报", NOW_3)
        self.assertFalse(ok)
        self.assertEqual(reason, "future-asof")

    def test_future_two_hours_rejected(self):
        ok, reason = uh.validate_asof("2026-12-09 10:49", NOW_3)
        self.assertFalse(ok)
        self.assertEqual(reason, "future-asof")

    def test_seven_days_ago_rejected(self):
        ok, reason = uh.validate_asof("2026-12-02 08:48", NOW_3)
        self.assertFalse(ok)
        self.assertEqual(reason, "too-old-asof")

    def test_normal_tokyo_wall_clock_passes(self):
        ok, reason = uh.validate_asof("2026-12-09 08:15 任务 690 回报", NOW_3)
        self.assertTrue(ok, reason)

    def test_free_text_suffix_preserved(self):
        # 后缀不影响校验，且 record() 应原样落盘（见 RecordTests）。
        ok_plain, _ = uh.validate_asof("2026-12-09 08:15", NOW_3)
        ok_suffixed, _ = uh.validate_asof("2026-12-09 08:15 任务 690 回报", NOW_3)
        self.assertTrue(ok_plain)
        self.assertTrue(ok_suffixed)

    def test_malformed_rejected(self):
        for bad, reason in [
            ("2026-12-09", "bad-format"),
            ("Dec 9 08:15", "bad-format"),
            ("2026-13-01 08:15", "bad-date"),
            ("", "empty-asof"),
        ]:
            ok, got = uh.validate_asof(bad, NOW_3)
            self.assertFalse(ok, bad)
            self.assertEqual(got, reason, bad)

    def test_boundary_one_hour_future_passes(self):
        ok, _ = uh.validate_asof("2026-12-09 09:49", NOW_3)
        self.assertTrue(ok)

    def test_boundary_seven_days_passes(self):
        ok, _ = uh.validate_asof("2026-12-02 08:49", NOW_3)
        self.assertTrue(ok)


class RecordTests(unittest.TestCase):
    def test_utc_hour_record_refused_and_file_unchanged(self):
        with tempfile.TemporaryDirectory() as d:
            path = _usage_file(d)
            before = _read_bytes(path)
            with self.assertRaises(ValueError):
                uh.record(path, "worker-01", 35, "0% 已用，剩 1B",
                          "2026-12-09 23:15 任务 690 回报", now=NOW_3)
            self.assertEqual(_read_bytes(path), before)

    def test_future_and_old_record_refused(self):
        with tempfile.TemporaryDirectory() as d:
            for bad in ["2026-12-09 10:49", "2026-12-02 08:48", "2026-12-09"]:
                path = _usage_file(d)
                before = _read_bytes(path)
                with self.assertRaises(ValueError, msg=bad):
                    uh.record(path, "worker-01", 35, "0% 已用，剩 1B",
                              bad, now=NOW_3)
                self.assertEqual(_read_bytes(path), before, bad)

    def test_normal_record_appends_suffix_verbatim(self):
        with tempfile.TemporaryDirectory() as d:
            path = _usage_file(d)
            self.assertTrue(uh.record(path, "worker-01", 35, "0% 已用，剩 1B",
                                      "2026-12-09 08:15 任务 690 回报",
                                      now=NOW_3))
            with open(path, encoding="utf-8") as f:
                data = json.load(f)
            self.assertEqual(len(data["history"]), 1)
            self.assertEqual(data["history"][0]["asof"],
                             "2026-12-09 08:15 任务 690 回报")
            self.assertEqual(data["history"][0]["member"], "worker-01")
            self.assertEqual(data["history"][0]["week_pct"], 35)


class CliTests_3(unittest.TestCase):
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


# ---- 原件节：tests/test_usage_weekly_report.py ----
#!/usr/bin/env python3
"""Tests for usage_weekly_report.py (task #567).

Run: python3 tests/test_usage_weekly_report.py
  or: python3 -m unittest tests.test_usage_weekly_report -v
Stdlib only, no network, no mail sent. Fixtures are inline so the file
runs standalone from the shared area.
"""

HERE_4 = os.path.dirname(os.path.abspath(__file__))
SCRIPT_4 = os.path.join(HERE_4, os.pardir, "usage_weekly_report.py")


MARK = "\u3010\u63d0\u9192\uff1a\u7528\u91cf\u226570%\u3011"
MARK_PREFIX = "\u3010\u63d0\u9192\u3011"


# Real ledger numbers, shared-area usage.json (task-538 copy,
# updated 2026-12-05): chovy 93, worker-01 68, worker-02 81.
REAL_LEDGER = {
    "alert_at_pct": 80,
    "pause_at_pct": 95,
    "updated": "2026-12-05",
    "members": [
        {"name": "chovy", "role": "\u603b\u7ba1", "week_pct": 93,
         "extra": "\u5df2\u7528 6%\uff0c\u5269 3.7B",
         "reset": "2026-12-06 14:06 JST",
         "asof": "2026-12-05 13:55 \u81ea\u67e5"},
        {"name": "worker-01", "role": "\u6210\u5458", "week_pct": 68,
         "extra": "0% \u5df2\u7528\uff0c\u5269 1B",
         "reset": "2026-12-06 23:09 JST",
         "asof": "2026-12-05 06:05 \u4efb\u52a1 462 \u56de\u62a5"},
        {"name": "worker-02", "role": "\u6210\u5458", "week_pct": 81,
         "extra": "0% \u5df2\u7528\uff0c\u5269 1B",
         "reset": "2026-12-07 00:45 JST",
         "asof": "2026-12-05 03:59 \u4efb\u52a1 457 \u56de\u62a5"},
    ],
    "history": [
        {"member": "chovy", "week_pct": 67,
         "extra": "\u5df2\u7528 6%\uff0c\u5269 3.7B",
         "asof": "2026-12-03 14:11 \u81ea\u67e5",
         "recorded_at": "2026-12-03T14:11:00+09:00"},
        {"member": "worker-01", "week_pct": 59,
         "extra": "0% \u5df2\u7528\uff0c\u5269 1B",
         "asof": "2026-12-04 06:05 \u4efb\u52a1 462 \u56de\u62a5",
         "recorded_at": "2026-12-04T06:09:08+09:00"},
        {"member": "worker-02", "week_pct": 71,
         "extra": "0% \u5df2\u7528\uff0c\u5269 1B",
         "asof": "2026-12-04 03:59 \u4efb\u52a1 457 \u56de\u62a5",
         "recorded_at": "2026-12-04T04:08:56+09:00"},
    ],
}


def ledger(members, history=None, updated="2026-12-05"):
    return {"members": members, "history": history or [],
            "updated": updated}


def member_4(name, pct, extra="0% \u5df2\u7528\uff0c\u5269 1B",
           reset="2026-12-07 00:45 JST", role="\u6210\u5458"):
    return {"name": name, "role": role, "week_pct": pct,
            "extra": extra, "reset": reset,
            "asof": "2026-12-05 \u81ea\u67e5"}


class TestBodyMatchesLedger(unittest.TestCase):
    def test_body_numbers_match_ledger(self):
        rep = uwr.build_report(REAL_LEDGER)
        body = rep["body"]
        for name, pct, extra, reset in [
                ("chovy", 93, "\u5df2\u7528 6%\uff0c\u5269 3.7B",
                 "2026-12-06 14:06 JST"),
                ("worker-01", 68, "0% \u5df2\u7528\uff0c\u5269 1B",
                 "2026-12-06 23:09 JST"),
                ("worker-02", 81, "0% \u5df2\u7528\uff0c\u5269 1B",
                 "2026-12-07 00:45 JST")]:
            self.assertIn(name, body)
            self.assertIn(f"\u672c\u5468 {pct}%", body)
            self.assertIn(extra, body)
            self.assertIn(reset, body)
        self.assertIn("chovy 93%", rep["subject"])
        self.assertIn("worker-02 81%", rep["subject"])

    def test_week_change_from_history(self):
        # worker-01: current 68, last history snapshot 59 -> +9pp.
        rep = uwr.build_report(REAL_LEDGER)
        rows = {r["name"]: r for r in rep["members"]}
        self.assertEqual(rows["worker-01"]["prev_week_pct"], 59)
        self.assertEqual(rows["worker-01"]["change_pp"], 9)
        self.assertIn("\u8f83\u4e0a\u5468 +9 \u4e2a\u767e\u5206\u70b9"
                      "\uff08\u4e0a\u5468 59%\uff09", rep["body"])
        # chovy: current 93, history only has 67 -> +26pp.
        self.assertEqual(rows["chovy"]["change_pp"], 26)

    def test_change_uses_snapshot_before_current(self):
        # Newest history snapshot equals current (71); previous is 61.
        data = ledger(
            [member_4("worker-02", 71)],
            [{"member": "worker-02", "week_pct": 61,
              "recorded_at": "2026-12-03T03:59:16+09:00"},
             {"member": "worker-02", "week_pct": 71,
              "recorded_at": "2026-12-04T04:08:56+09:00"}])
        rep = uwr.build_report(data)
        row = rep["members"][0]
        self.assertEqual(row["prev_week_pct"], 61)
        self.assertEqual(row["change_pp"], 10)

    def test_no_history_means_change_unknown(self):
        rep = uwr.build_report(ledger([member_4("worker-02", 40)]))
        self.assertIsNone(rep["members"][0]["prev_week_pct"])
        self.assertIn("\u8f83\u4e0a\u5468\u53d8\u5316\u672a\u77e5", rep["body"])


class TestAlertMarker(unittest.TestCase):
    def test_alert_at_70_or_above(self):
        rep = uwr.build_report(REAL_LEDGER)
        self.assertEqual(rep["alerts"], ["chovy", "worker-02"])
        self.assertIn(MARK, rep["body"])
        self.assertTrue(rep["subject"].startswith(MARK_PREFIX))
        self.assertIn("\u63d0\u9192\uff1a\u4ee5\u4e0b\u6210\u5458\u672c\u5468"
                      "\u7528\u91cf\u226570%\uff0c\u8bf7\u5173\u6ce8\uff1a"
                      "chovy\u3001worker-02", rep["body"])

    def test_exactly_70_alerts(self):
        rep = uwr.build_report(ledger([member_4("worker-01", 70)]))
        self.assertEqual(rep["alerts"], ["worker-01"])
        self.assertIn(MARK, rep["body"])

    def test_69_does_not_alert(self):
        rep = uwr.build_report(ledger([member_4("worker-01", 69)]))
        self.assertEqual(rep["alerts"], [])
        self.assertNotIn(MARK, rep["body"])
        self.assertNotIn(MARK_PREFIX, rep["subject"])


class TestMissingData(unittest.TestCase):
    def test_missing_member_does_not_crash(self):
        # Ledger with only two of the three members.
        data = ledger([member_4("chovy", 55), member_4("worker-02", 81)])
        rep = uwr.build_report(data)
        self.assertEqual(len(rep["members"]), 2)
        self.assertEqual(rep["alerts"], ["worker-02"])
        self.assertIn("chovy", rep["body"])

    def test_missing_fields_do_not_crash(self):
        rep = uwr.build_report(ledger([{"name": "worker-01"},
                                       {"name": "worker-02",
                                        "week_pct": "bad"}]))
        self.assertEqual(len(rep["members"]), 2)
        self.assertIsNone(rep["members"][0]["week_pct"])
        self.assertIsNone(rep["members"][1]["week_pct"])
        self.assertIn("\u672c\u5468\u7528\u91cf\u672a\u77e5", rep["body"])
        self.assertEqual(rep["alerts"], [])

    def test_empty_members_and_missing_history(self):
        rep = uwr.build_report({})
        self.assertEqual(rep["members"], [])
        self.assertEqual(rep["alerts"], [])
        self.assertIn("\u8230\u961f\u7528\u91cf\u5468\u62a5", rep["body"])
        rep2 = uwr.build_report({"members": [], "history": None})
        self.assertEqual(rep2["members"], [])


class TestDedupAndCli(unittest.TestCase):
    def _write_ledger(self, tmpdir, data=None):
        path = os.path.join(tmpdir, "usage.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data or REAL_LEDGER, f, ensure_ascii=False)
        return path

    def _run(self, *args):
        return subprocess.run(
            [sys.executable, SCRIPT_4, *args],
            capture_output=True, text=True, timeout=30)

    def test_dedup_same_week_not_twice(self):
        with tempfile.TemporaryDirectory() as tmp:
            usage = self._write_ledger(tmp)
            state = os.path.join(tmp, "state.json")
            # First --send hands off; then --mark-sent records the week.
            r1 = self._run("--send", "--file", usage,
                           "--state-file", state)
            self.assertEqual(r1.returncode, 0)
            self.assertIsNotNone(json.loads(r1.stdout)["handoff"])
            r2 = self._run("--mark-sent", "--file", usage,
                           "--state-file", state)
            self.assertEqual(r2.returncode, 0)
            self.assertEqual(json.loads(r2.stdout)["marked"], "2026-W49")
            # Second --send in the same week produces no handoff.
            r3 = self._run("--send", "--file", usage,
                           "--state-file", state)
            out3 = json.loads(r3.stdout)
            self.assertTrue(out3["already_sent"])
            self.assertIsNone(out3["handoff"])
            # Re-marking the same week does not duplicate the record.
            r4 = self._run("--mark-sent", "--file", usage,
                           "--state-file", state)
            self.assertEqual(json.loads(r4.stdout)["sent_total"], 1)
            # --check agrees: not pending.
            r5 = self._run("--check", "--file", usage,
                           "--state-file", state)
            out5 = json.loads(r5.stdout)
            self.assertTrue(out5["already_sent"])
            self.assertFalse(out5["pending"])

    def test_dedup_next_week_sends_again(self):
        with tempfile.TemporaryDirectory() as tmp:
            usage = self._write_ledger(tmp)
            state = os.path.join(tmp, "state.json")
            self._run("--mark-sent", "2026-W49", "--file", usage,
                      "--state-file", state)
            # A ledger updated in the next week is pending again.
            data = dict(REAL_LEDGER)
            data["updated"] = "2026-12-07"
            usage2 = self._write_ledger(tmp, data)
            r = self._run("--check", "--file", usage2,
                          "--state-file", state)
            out = json.loads(r.stdout)
            self.assertEqual(out["week"], "2026-W50")
            self.assertTrue(out["pending"])

    def test_dry_run_prints_body_without_touching_state(self):
        with tempfile.TemporaryDirectory() as tmp:
            usage = self._write_ledger(tmp)
            state = os.path.join(tmp, "state.json")
            r = self._run("--dry-run", "--file", usage,
                          "--state-file", state)
            self.assertEqual(r.returncode, 0)
            self.assertIn("To: chovy@muse.ai", r.stdout)
            self.assertIn("\u672c\u5468 93%", r.stdout)
            self.assertIn(MARK, r.stdout)
            self.assertFalse(os.path.exists(state))

    def test_check_cli_prints_valid_json(self):
        with tempfile.TemporaryDirectory() as tmp:
            usage = self._write_ledger(tmp)
            state = os.path.join(tmp, "state.json")
            r = self._run("--check", "--file", usage,
                          "--state-file", state)
            self.assertEqual(r.returncode, 0)
            out = json.loads(r.stdout)
            self.assertEqual(out["week"], "2026-W49")
            self.assertTrue(out["pending"])
            self.assertEqual(out["report"]["alerts"],
                             ["chovy", "worker-02"])


# ---- 原件节：tests/test_weekly_usage_report.py ----
#!/usr/bin/env python3
"""Tests for weekly_usage_report.py (task #283).

Run: python3 tests/test_weekly_usage_report.py
"""

HERE_5 = os.path.dirname(os.path.abspath(__file__))
SCRIPT_5 = os.path.join(HERE_5, "..", "weekly_usage_report.py")
REAL_USAGE = os.path.join(HERE_5, "..", "usage.json")


def load_module():
    spec = importlib.util.spec_from_file_location(
        "weekly_usage_report", os.path.abspath(SCRIPT_5))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


MOD = load_module()


def synthetic(members, history=None):
    return {"updated": "2026-12-01", "members": members,
            "history": history or []}


# #1773 修复：仓库根 usage.json 是运行期台账，sim/干净检出里不存在，
# 原四项因此预存红。台账在则照旧读真台账；缺失时按 weekly_usage_report
# 规格构造等价夹具（worker-01/worker-02 + history 前后两点），断言
# 仍逐项核对“周报数字与台账一致”，不写死台账数值、不改断言凑绿。
_CONSTRUCTED_LEDGER = {
    "updated": "2026-12-01",
    "members": [
        {"name": "worker-01", "role": "成员", "week_pct": 56,
         "extra": "0% 已用，剩 1B", "reset": "2026-12-06 23:09 JST"},
        {"name": "worker-02", "role": "成员", "week_pct": 42,
         "extra": "0% 已用，剩 1B", "reset": "2026-12-07 00:45 JST"},
    ],
    "history": [
        {"member": "worker-01", "week_pct": 35,
         "recorded_at": "2026-11-24T00:00:00+09:00"},
        {"member": "worker-01", "week_pct": 56,
         "recorded_at": "2026-12-01T00:00:00+09:00"},
        {"member": "worker-02", "week_pct": 27,
         "recorded_at": "2026-11-24T00:00:00+09:00"},
        {"member": "worker-02", "week_pct": 42,
         "recorded_at": "2026-12-01T00:00:00+09:00"},
    ],
}
_LEDGER_PATH = None


def _ledger_path():
    global _LEDGER_PATH
    if os.path.exists(REAL_USAGE):
        return os.path.abspath(REAL_USAGE)
    if _LEDGER_PATH is None:
        fd, _LEDGER_PATH = tempfile.mkstemp(
            prefix="weekly-usage-ledger-", suffix=".json")
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(_CONSTRUCTED_LEDGER, f, ensure_ascii=False)
    return _LEDGER_PATH


def _real_ledger():
    with open(_ledger_path(), encoding="utf-8") as f:
        data = json.load(f)
    return data, {m["name"]: m for m in data.get("members", [])
                  if isinstance(m, dict)}


class TestWeeklyUsageReport(unittest.TestCase):
    def test_real_usage_numbers_match_ledger(self):
        # 断言只看“周报数字与台账一致”，不把台账数值写死——台账每次
        # 成员自报都会变，写死数值会让测试随台账更新而误红。
        data, ledger = _real_ledger()
        report = MOD.build_report(data)
        by_name = {m["name"]: m for m in report["members"]}
        for name in ("worker-01", "worker-02"):
            pct = ledger[name]["week_pct"]
            self.assertEqual(by_name[name]["week_pct"], pct)
            self.assertIn(f"{name} {pct}%", report["subject"])
        self.assertIn("worker-01", report["body"])
        self.assertIn(f"{ledger['worker-01']['week_pct']}%", report["body"])

    def test_week_change_from_history(self):
        data, ledger = _real_ledger()
        report = MOD.build_report(data)
        by_name = {m["name"]: m for m in report["members"]}
        for name in ("worker-01", "worker-02"):
            current = ledger[name]["week_pct"]
            prev = MOD._prev_pct(name, data.get("history") or [], current)
            self.assertEqual(by_name[name]["prev_week_pct"], prev)
            self.assertEqual(by_name[name]["change_pp"],
                             current - prev if prev is not None else None)

    def test_alert_at_70_or_above(self):
        data = synthetic(
            [{"name": "worker-01", "role": "成员", "week_pct": 75,
              "extra": "0% 已用，剩 1B", "reset": "2026-12-06 23:09 JST"}],
            [{"member": "worker-01", "week_pct": 40,
              "recorded_at": "2026-11-30T00:00:00+09:00"}])
        report = MOD.build_report(data)
        self.assertTrue(report["members"][0]["alert"])
        self.assertIn("worker-01", report["alerts"])
        self.assertIn("提醒", report["body"])
        self.assertIn("≥70%", report["body"])
        self.assertTrue(report["subject"].startswith("【提醒】"))

    def test_exactly_70_alerts(self):
        data = synthetic([{"name": "a", "week_pct": 70}])
        self.assertTrue(MOD.build_report(data)["members"][0]["alert"])

    def test_69_does_not_alert(self):
        data = synthetic([{"name": "a", "week_pct": 69}])
        report = MOD.build_report(data)
        self.assertFalse(report["members"][0]["alert"])
        self.assertEqual(report["alerts"], [])

    def test_missing_fields_do_not_crash(self):
        data = {"members": [
            {"name": "ghost"},
            {"name": "partial", "week_pct": "42"},
            "not-a-dict",
            {},
        ]}
        report = MOD.build_report(data)
        self.assertEqual(len(report["members"]), 3)
        self.assertIsNone(report["members"][0]["week_pct"])
        self.assertEqual(report["members"][1]["week_pct"], 42)
        self.assertIsNone(report["members"][1]["change_pp"])

    def test_empty_members_and_missing_history(self):
        report = MOD.build_report({})
        self.assertEqual(report["members"], [])
        self.assertEqual(report["alerts"], [])
        self.assertIn("用量周报", report["subject"])
        report2 = MOD.build_report({"members": [{"name": "a",
                                                 "week_pct": 5}]})
        self.assertIsNone(report2["members"][0]["prev_week_pct"])
        self.assertIsNone(report2["members"][0]["change_pp"])

    def test_check_cli_prints_valid_json(self):
        out = subprocess.run(
            [sys.executable, os.path.abspath(SCRIPT_5), "--check",
             "--file", _ledger_path()],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(out.returncode, 0, out.stderr)
        report = json.loads(out.stdout)
        self.assertIn("subject", report)
        self.assertIn("body", report)
        _, ledger = _real_ledger()
        self.assertIn(f"worker-01 {ledger['worker-01']['week_pct']}%",
                      report["subject"])

    def test_send_cli_hands_off_without_sending(self):
        out = subprocess.run(
            [sys.executable, os.path.abspath(SCRIPT_5), "--send",
             "--file", _ledger_path()],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(out.returncode, 0, out.stderr)
        payload = json.loads(out.stdout)
        self.assertEqual(payload["handoff"], "to mail worker")
        _, ledger = _real_ledger()
        self.assertIn(f"worker-01 {ledger['worker-01']['week_pct']}%",
                      payload["report"]["subject"])

    def test_synthetic_high_usage_end_to_end(self):
        data = synthetic(
            [{"name": "worker-02", "role": "成员", "week_pct": 81,
              "extra": "50% 已用，剩 0.5B",
              "reset": "2026-12-07 00:45 JST"}],
            [{"member": "worker-02", "week_pct": 12,
              "recorded_at": "2026-12-01T04:59:21+09:00"}])
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False) as f:
            json.dump(data, f)
            path = f.name
        try:
            out = subprocess.run(
                [sys.executable, os.path.abspath(SCRIPT_5), "--check",
                 "--file", path], capture_output=True, text=True,
                timeout=30)
        finally:
            os.unlink(path)
        self.assertEqual(out.returncode, 0, out.stderr)
        report = json.loads(out.stdout)
        self.assertEqual(report["members"][0]["change_pp"], 69)
        self.assertIn("worker-02", report["alerts"])
        self.assertIn("提醒", report["body"])


# ---- 原件节：tests/test_usage_stale_report_0349.py ----
#!/usr/bin/env python3
"""test_usage_stale_report_0349.py — usage_stale_report.py 测试（标准库，不联网）。

脚本位于仓库根（tests/ 的上一级）。脚本不存在时全部测试失败。
运行：python3 tests/test_usage_stale_report_0349.py
"""

HERE_6 = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE_6)
SCRIPT_6 = os.path.join(ROOT, "usage_stale_report.py")
NOW_6 = "2026-12-13T04:00:00+09:00"


def member_6(name, asof, week_pct=50, reset="2026-12-14 00:00 JST"):
    return {"name": name, "week_pct": week_pct, "asof": asof,
            "reset": reset, "role": "成员", "extra": "0% 已用"}


class UsageStaleReportTest(unittest.TestCase):
    def setUp(self):
        self.assertTrue(os.path.isfile(SCRIPT_6),
                        f"script missing: {SCRIPT_6}")

    def run_script(self, data, extra_args=(), now=NOW_6, raw=None):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "usage.json")
            with open(path, "w", encoding="utf-8") as f:
                f.write(raw if raw is not None else json.dumps(
                    data, ensure_ascii=False))
            return subprocess.run(
                [sys.executable, SCRIPT_6, "--usage", path,
                 "--now", now, *extra_args],
                capture_output=True, text=True, timeout=30)

    def run_json(self, members, **kw):
        r = self.run_script({"members": members},
                            extra_args=("--json",), **kw)
        return r, json.loads(r.stdout)

    def by_name(self, report, name):
        for m in report["members"]:
            if m["name"] == name:
                return m
        self.fail(f"{name} not in report: {report}")

    def test_stale_member_exits_1(self):
        # asof 2026-12-11 18:02 JST，now 12-13 04:00 JST，年龄 33.97h
        r, report = self.run_json([
            member_6("chovy", "2026-12-11 18:02 自查", week_pct=84)])
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        m = self.by_name(report, "chovy")
        self.assertEqual(m["status"], "stale")
        self.assertTrue(m["stale"])
        self.assertEqual(m["age_hours"], 34.0)
        self.assertEqual(m["week_pct"], 84)
        self.assertEqual(report["stale_members"], ["chovy"])

    def test_fresh_member_exits_0(self):
        # #1777：缺省阈值已改 1 小时（主人 2026-12-15 令，24 小时
        # 口径作废）；fresh 夹具年龄须在 1 小时内（now 12-13 04:00）。
        r, report = self.run_json([
            member_6("worker-02", "2026-12-13 03:41 任务 1011 回报")])
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        m = self.by_name(report, "worker-02")
        self.assertEqual(m["status"], "fresh")
        self.assertFalse(m["stale"])
        self.assertEqual(m["age_hours"], 0.3)
        self.assertEqual(report["stale_members"], [])

    def test_mixed_members(self):
        r, report = self.run_json([
            member_6("chovy", "2026-12-11 18:02 自查"),
            member_6("worker-01", "2026-12-11 18:50 任务 916 回报"),
            member_6("worker-02", "2026-12-13 03:41 任务 1011 回报"),
        ])
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertEqual(report["stale_members"], ["chovy", "worker-01"])
        self.assertEqual(self.by_name(report, "worker-02")["status"],
                         "fresh")

    def test_unknown_asof_not_guessed(self):
        r, report = self.run_json([
            member_6("ghost", "上周某时自查"),
            member_6("bad-date", "2026-02-30 10:00 自查"),
            member_6("empty", ""),
        ])
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        for name in ("ghost", "bad-date", "empty"):
            m = self.by_name(report, name)
            self.assertEqual(m["status"], "unknown")
            self.assertIsNone(m["age_hours"])
            self.assertFalse(m["stale"])
        self.assertEqual(report["unknown_members"],
                         ["ghost", "bad-date", "empty"])

    def test_threshold_boundary_exactly_1h(self):
        # 缺省阈值 1 小时：恰好 1 小时不算 stale；多 1 分钟算 stale
        r, report = self.run_json([
            member_6("exact", "2026-12-13 03:00 自查"),
            member_6("over", "2026-12-13 02:59 自查"),
        ])
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertEqual(report["threshold_hours"], 1.0)
        self.assertEqual(self.by_name(report, "exact")["status"], "fresh")
        self.assertEqual(self.by_name(report, "exact")["age_hours"], 1.0)
        self.assertEqual(self.by_name(report, "over")["status"], "stale")

    def test_custom_threshold(self):
        members = [member_6("worker-02", "2026-12-12 19:41 任务 1011 回报")]
        r = self.run_script({"members": members},
                            extra_args=("--threshold-hours", "8"))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        r = self.run_script({"members": members},
                            extra_args=("--threshold-hours", "9"))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_iso_asof_with_timezone(self):
        # 2026-12-11T09:02:00Z = 12-11 18:02 JST，与自由文本同龄
        r, report = self.run_json([
            member_6("chovy", "2026-12-11T09:02:00Z")])
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertEqual(self.by_name(report, "chovy")["age_hours"], 34.0)

    def test_bad_json_exits_2(self):
        r = self.run_script(None, raw="{not json")
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertIn("error", r.stderr)

    def test_missing_file_exits_2(self):
        r = subprocess.run(
            [sys.executable, SCRIPT_6, "--usage",
             os.path.join(tempfile.gettempdir(), "no-usage-1046.json"),
             "--now", NOW_6],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertIn("error", r.stderr)

    def test_missing_members_exits_2(self):
        r = self.run_script({"alert_at_pct": 80})
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)

    def test_json_fields_and_text_mode(self):
        members = [member_6("chovy", "2026-12-11 18:02 自查", week_pct=84,
                          reset="2026-12-13 14:06 JST")]
        r, report = self.run_json(members)
        self.assertEqual(r.returncode, 1)
        for key in ("now", "usage", "threshold_hours", "members",
                    "stale_members", "unknown_members"):
            self.assertIn(key, report)
        m = self.by_name(report, "chovy")
        for key in ("name", "week_pct", "asof", "asof_parsed",
                    "age_hours", "reset", "stale", "status"):
            self.assertIn(key, m)
        self.assertEqual(m["reset"], "2026-12-13 14:06 JST")
        text = self.run_script({"members": members})
        self.assertEqual(text.returncode, 1)
        self.assertIn("chovy: stale", text.stdout)
        self.assertIn("week_pct=84", text.stdout)


if __name__ == '__main__':
    unittest.main()
