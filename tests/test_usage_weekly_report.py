#!/usr/bin/env python3
"""Tests for usage_weekly_report.py (task #567).

Run: python3 tests/test_usage_weekly_report.py
  or: python3 -m unittest tests.test_usage_weekly_report -v
Stdlib only, no network, no mail sent. Fixtures are inline so the file
runs standalone from the shared area.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, os.pardir, "usage_weekly_report.py")
sys.path.insert(0, os.path.dirname(SCRIPT))

import usage_weekly_report as uwr  # noqa: E402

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


def member(name, pct, extra="0% \u5df2\u7528\uff0c\u5269 1B",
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
            [member("worker-02", 71)],
            [{"member": "worker-02", "week_pct": 61,
              "recorded_at": "2026-12-03T03:59:16+09:00"},
             {"member": "worker-02", "week_pct": 71,
              "recorded_at": "2026-12-04T04:08:56+09:00"}])
        rep = uwr.build_report(data)
        row = rep["members"][0]
        self.assertEqual(row["prev_week_pct"], 61)
        self.assertEqual(row["change_pp"], 10)

    def test_no_history_means_change_unknown(self):
        rep = uwr.build_report(ledger([member("worker-02", 40)]))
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
        rep = uwr.build_report(ledger([member("worker-01", 70)]))
        self.assertEqual(rep["alerts"], ["worker-01"])
        self.assertIn(MARK, rep["body"])

    def test_69_does_not_alert(self):
        rep = uwr.build_report(ledger([member("worker-01", 69)]))
        self.assertEqual(rep["alerts"], [])
        self.assertNotIn(MARK, rep["body"])
        self.assertNotIn(MARK_PREFIX, rep["subject"])


class TestMissingData(unittest.TestCase):
    def test_missing_member_does_not_crash(self):
        # Ledger with only two of the three members.
        data = ledger([member("chovy", 55), member("worker-02", 81)])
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
            [sys.executable, SCRIPT, *args],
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


if __name__ == "__main__":
    unittest.main(verbosity=2)
