#!/usr/bin/env python3
"""Unit tests for alert_watchdog.py: dedup and queue-table logic.

No network: tests call run_cycle() with fake --check results and a
temporary state dir. Run: python3 -m unittest discover -s tests -v
"""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import alert_watchdog


def alert(fp, **kw):
    a = {"fingerprint": fp, "level": "critical", "kind": "member-silent",
         "agent": "t6-stall-test", "title": "member silent"}
    a.update(kw)
    return a


class QueueDedupTests(unittest.TestCase):
    def cycle(self, pending, already_sent=None, state_dir=None):
        result = {"pending": pending,
                  "already_sent": already_sent or [], "cleared": []}
        return alert_watchdog.run_cycle(lambda: result, state_dir,
                                        now="2026-11-30T18:00:00Z")

    def test_new_alert_creates_queued_row_and_triggers(self):
        with tempfile.TemporaryDirectory() as d:
            s = self.cycle([alert("critical:member-silent:t6-stall-test")], state_dir=d)
            self.assertEqual(s["pending"], 1)
            self.assertEqual(s["queued_new"], 1)
            self.assertEqual(s["triggered"], ["critical:member-silent:t6-stall-test"])
            rows = alert_watchdog.load_queue(d)
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["status"], "queued")
            self.assertEqual(rows[0]["first_seen"], "2026-11-30T18:00:00Z")
            with open(os.path.join(d, "alert_mail_trigger.json")) as f:
                trig = json.load(f)
            self.assertTrue(trig["needs_mail"])
            self.assertEqual(trig["fingerprints"],
                             ["critical:member-silent:t6-stall-test"])

    def test_same_fingerprint_twice_one_row_no_retrigger(self):
        with tempfile.TemporaryDirectory() as d:
            fp = "critical:member-silent:t6-stall-test"
            self.cycle([alert(fp)], state_dir=d)
            s = self.cycle([alert(fp)], state_dir=d)
            self.assertEqual(s["queued_new"], 0)
            self.assertEqual(s["triggered"], [])
            rows = alert_watchdog.load_queue(d)
            self.assertEqual(len(rows), 1)  # dedup: still one row
            with open(os.path.join(d, "alert_mail_trigger.json")) as f:
                trig = json.load(f)
            self.assertFalse(trig["needs_mail"])  # no new trigger

    def test_two_fingerprints_two_rows(self):
        with tempfile.TemporaryDirectory() as d:
            s = self.cycle([alert("critical:member-silent:a"),
                            alert("critical:task-stuck:worker-01:204")], state_dir=d)
            self.assertEqual(s["queued_new"], 2)
            self.assertEqual(len(alert_watchdog.load_queue(d)), 2)

    def test_empty_pending_no_row_no_trigger(self):
        with tempfile.TemporaryDirectory() as d:
            s = self.cycle([], state_dir=d)
            self.assertEqual(s["pending"], 0)
            self.assertEqual(s["triggered"], [])
            self.assertEqual(alert_watchdog.load_queue(d), [])
            with open(os.path.join(d, "alert_mail_trigger.json")) as f:
                trig = json.load(f)
            self.assertFalse(trig["needs_mail"])

    def test_cleared_alert_keeps_queued_row(self):
        # Alert was queued, then cleared before mail: the row stays
        # queued for the mail worker to dispose of; no new trigger.
        with tempfile.TemporaryDirectory() as d:
            fp = "critical:member-silent:t6-stall-test"
            self.cycle([alert(fp)], state_dir=d)
            s = self.cycle([], state_dir=d)
            self.assertEqual(s["triggered"], [])
            rows = alert_watchdog.load_queue(d)
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["status"], "queued")


class SentSyncAndRecurrenceTests(unittest.TestCase):
    def test_already_sent_flips_queued_row_to_sent(self):
        with tempfile.TemporaryDirectory() as d:
            fp = "critical:member-silent:t6-stall-test"
            alert_watchdog.run_cycle(
                lambda: {"pending": [alert(fp)], "already_sent": [],
                         "cleared": []}, d, now="2026-11-30T18:00:00Z")
            s = alert_watchdog.run_cycle(
                lambda: {"pending": [], "already_sent": [
                    {"fingerprint": fp, "sent_at": "2026-11-30T18:01:00Z"}],
                    "cleared": []}, d, now="2026-11-30T18:02:00Z")
            rows = alert_watchdog.load_queue(d)
            self.assertEqual(rows[0]["status"], "sent")
            self.assertEqual(rows[0]["sent_at"], "2026-11-30T18:01:00Z")
            self.assertEqual(s["triggered"], [])

    def test_recurrence_after_sent_opens_new_episode(self):
        with tempfile.TemporaryDirectory() as d:
            fp = "critical:member-silent:t6-stall-test"
            alert_watchdog.run_cycle(
                lambda: {"pending": [alert(fp)], "already_sent": [],
                         "cleared": []}, d, now="2026-11-30T18:00:00Z")
            alert_watchdog.run_cycle(
                lambda: {"pending": [], "already_sent": [
                    {"fingerprint": fp, "sent_at": "2026-11-30T18:01:00Z"}],
                    "cleared": []}, d, now="2026-11-30T18:02:00Z")
            # Alert cleared, then recurs: --check lists it pending again.
            s = alert_watchdog.run_cycle(
                lambda: {"pending": [alert(fp)], "already_sent": [],
                         "cleared": []}, d, now="2026-11-30T18:05:00Z")
            rows = alert_watchdog.load_queue(d)
            self.assertEqual(len(rows), 2)  # old sent row + new queued row
            self.assertEqual([r["status"] for r in rows], ["sent", "queued"])
            self.assertEqual(s["triggered"], [fp])  # triggers once more

    def test_sent_row_not_requeued_while_still_sent(self):
        # Fingerprint marked sent and still in already_sent: no new row.
        with tempfile.TemporaryDirectory() as d:
            fp = "critical:member-silent:t6-stall-test"
            alert_watchdog.run_cycle(
                lambda: {"pending": [alert(fp)], "already_sent": [],
                         "cleared": []}, d, now="2026-11-30T18:00:00Z")
            s = alert_watchdog.run_cycle(
                lambda: {"pending": [], "already_sent": [
                    {"fingerprint": fp, "sent_at": "2026-11-30T18:01:00Z"}],
                    "cleared": []}, d, now="2026-11-30T18:02:00Z")
            self.assertEqual(len(alert_watchdog.load_queue(d)), 1)
            self.assertEqual(s["triggered"], [])

    def test_cleared_then_recurs_opens_new_row(self):
        # Full episode: queued -> sent -> cleared -> recurs pending
        # again. The cleared cycle leaves the sent row alone; the
        # recurrence opens a NEW queued row and triggers once more.
        with tempfile.TemporaryDirectory() as d:
            fp = "critical:member-silent:t6-stall-test"
            alert_watchdog.run_cycle(
                lambda: {"pending": [alert(fp)], "already_sent": [],
                         "cleared": []}, d, now="2026-11-30T18:00:00Z")
            alert_watchdog.run_cycle(
                lambda: {"pending": [], "already_sent": [
                    {"fingerprint": fp, "sent_at": "2026-11-30T18:01:00Z"}],
                    "cleared": []}, d, now="2026-11-30T18:02:00Z")
            s = alert_watchdog.run_cycle(
                lambda: {"pending": [], "already_sent": [],
                         "cleared": [{"fingerprint": fp}]},
                d, now="2026-11-30T18:03:00Z")
            self.assertEqual(s["triggered"], [])
            rows = alert_watchdog.load_queue(d)
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["status"], "sent")
            s = alert_watchdog.run_cycle(
                lambda: {"pending": [alert(fp)], "already_sent": [],
                         "cleared": []}, d, now="2026-11-30T18:05:00Z")
            rows = alert_watchdog.load_queue(d)
            self.assertEqual(len(rows), 2)  # old sent row + new queued row
            self.assertEqual([r["status"] for r in rows], ["sent", "queued"])
            self.assertEqual(s["triggered"], [fp])


class DryRunAndFailureTests(unittest.TestCase):
    def test_dry_run_prints_pending_zero_and_writes_nothing(self):
        with tempfile.TemporaryDirectory() as d:
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = alert_watchdog.main(
                    ["--dry-run", "--state-dir", d])
            out = buf.getvalue()
            self.assertEqual(rc, 0)
            self.assertIn('"pending": 0', out)
            self.assertIn("pending 0", out)
            self.assertEqual(os.listdir(d), [])  # no files written

    def test_check_failure_exits_nonzero(self):
        import io
        from contextlib import redirect_stderr, redirect_stdout
        with tempfile.TemporaryDirectory() as d:
            def boom():
                raise RuntimeError("console unreachable")
            with self.assertRaises(RuntimeError):
                alert_watchdog.run_cycle(boom, d)
            # main() maps a failing --check to exit 1
            out, err = io.StringIO(), io.StringIO()
            with redirect_stdout(out), redirect_stderr(err):
                rc = alert_watchdog.main(
                    ["--state-dir", d, "--alert-push", "/nonexistent/x.py"])
            self.assertEqual(rc, 1)
            self.assertIn("error", err.getvalue())


if __name__ == "__main__":
    unittest.main()
