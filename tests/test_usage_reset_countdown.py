#!/usr/bin/env python3
"""Tests for usage_reset_countdown.py (task #1086).

Default script path is ../usage_reset_countdown.py relative to this
tests/ directory (repository layout); USAGE_RESET_COUNTDOWN overrides
it, e.g. to point at a missing file for the baseline comparison.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get(
    "USAGE_RESET_COUNTDOWN",
    os.path.join(HERE, "..", "usage_reset_countdown.py"))
NOW = "2026-12-13T14:49:00+09:00"


def run(payload=None, raw=None, now=NOW, as_json=True, path=None):
    tmp = None
    if path is None:
        fd, tmp = tempfile.mkstemp(suffix=".json")
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(raw if raw is not None else json.dumps(payload))
        path = tmp
    cmd = [sys.executable, SCRIPT, "--from-json", path]
    if as_json:
        cmd.append("--json")
    if now:
        cmd += ["--now", now]
    try:
        return subprocess.run(cmd, capture_output=True, text=True)
    finally:
        if tmp:
            os.unlink(tmp)


def member(**kw):
    base = {"name": "worker-01", "week_pct": 75,
            "reset": "2026-12-13 23:11 JST",
            "asof": "2026-12-11 18:50 任务 916 回报"}
    base.update(kw)
    return base


class CountdownTest(unittest.TestCase):
    def rows(self, payload, **kw):
        r = run(payload, **kw)
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)["members"]

    def test_pending_reset_hours_and_asof_age(self):
        # 14:49 -> 23:11 = 8h22m = 8.4h; asof age 43h59m = 44.0h.
        row = self.rows({"members": [member()]})[0]
        self.assertEqual(row["name"], "worker-01")
        self.assertEqual(row["week_pct"], 75)
        self.assertEqual(row["hours_to_reset"], 8.4)
        self.assertEqual(row["status"], "pending")
        self.assertFalse(row["overdue"])
        self.assertEqual(row["asof_age_hours"], 44.0)

    def test_overdue_reset_is_negative_and_flagged(self):
        # chovy: reset 14:06, now 14:49 -> -43m = -0.7h overdue.
        row = self.rows({"members": [member(
            name="chovy", week_pct=84,
            reset="2026-12-13 14:06 JST",
            asof="2026-12-11 18:02 自查")]})[0]
        self.assertEqual(row["hours_to_reset"], -0.7)
        self.assertEqual(row["status"], "overdue")
        self.assertTrue(row["overdue"])
        self.assertEqual(row["asof_age_hours"], 44.8)

    def test_unparseable_reset_is_unknown_not_crash(self):
        row = self.rows({"members": [member(reset="下周一")]})[0]
        self.assertIsNone(row["hours_to_reset"])
        self.assertEqual(row["status"], "unknown")
        self.assertFalse(row["overdue"])
        self.assertEqual(row["asof_age_hours"], 44.0)

    def test_missing_reset_and_bad_asof_are_unknown(self):
        row = self.rows({"members": [
            {"name": "x", "week_pct": 1, "asof": "刚刚"}]})[0]
        self.assertIsNone(row["hours_to_reset"])
        self.assertIsNone(row["asof_age_hours"])

    def test_bad_json_exits_2(self):
        r = run(raw="{not json")
        self.assertEqual(r.returncode, 2)

    def test_missing_file_exits_2(self):
        r = run(path="/nonexistent/usage.json")
        self.assertEqual(r.returncode, 2)

    def test_members_not_a_list_exits_2(self):
        r = run({"members": {"a": 1}})
        self.assertEqual(r.returncode, 2)

    def test_now_without_timezone_exits_2(self):
        r = run({"members": [member()]}, now="2026-12-13T14:49:00")
        self.assertEqual(r.returncode, 2)

    def test_now_in_utc_gives_same_hours(self):
        # 14:49 JST == 05:49 UTC; JST reset must not shift.
        row = self.rows({"members": [member()]},
                        now="2026-12-13T05:49:00+00:00")[0]
        self.assertEqual(row["hours_to_reset"], 8.4)

    def test_text_output_marks_overdue_and_unknown(self):
        r = run({"members": [
            member(name="chovy", reset="2026-12-13 14:06 JST"),
            member(name="ghost", reset="???")]}, as_json=False)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("chovy week_pct=75", r.stdout)
        self.assertIn("hours_to_reset=-0.7 overdue", r.stdout)
        self.assertIn("hours_to_reset=unknown unknown", r.stdout)

    def test_member_order_preserved(self):
        rows = self.rows({"members": [member(name="a"),
                                      member(name="b"),
                                      member(name="c")]})
        self.assertEqual([r["name"] for r in rows], ["a", "b", "c"])


if __name__ == "__main__":
    unittest.main()
