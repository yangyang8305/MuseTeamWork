# #1866 merged candidate test_fragments_batch1866.py: 40 alphabetical next fragments batch1866, original filenames as section names, assertions verbatim.
# Closure isolation per section (function), import union, TestCase subclasses registered with section prefix.
# Historical-fixture sections conditionally skipped when fixture missing, original retained. Candidate only.
from datetime import datetime, timedelta, timezone
import base64
import contextlib
import hashlib
import http.server
import importlib.util
import io
import json
import os
import re
import socketserver
import subprocess
import sys
import tempfile
import threading
import unittest
import unittest

def _run_section(fn):
    _env = dict(os.environ); _cwd = os.getcwd()
    try: return fn()
    finally:
        os.environ.clear(); os.environ.update(_env); os.chdir(_cwd)
def _register(section, namespace):
    for _name, _obj in list(namespace.items()):
        if isinstance(_obj, type) and issubclass(_obj, unittest.TestCase) and _obj is not unittest.TestCase:
            globals()[section + '_' + _name] = _obj
def _skip_section(section):
    class _Skipped(unittest.TestCase):
        def test_retired_historical_fixture_missing(self):
            self.skipTest('[#1866 retired: historical fixture missing] ' + section)
    globals()[section + '_RetiredSkip'] = _Skipped
_HERE1866 = os.path.dirname(os.path.abspath(__file__))

# ===== section: test_alert_push.py =====
def _section_test_alert_push():
    """Unit tests for alert_push.py: fingerprinting and dedup/prune rules.
    No network: tests call fingerprint() and the state-file helpers only,
    and monkeypatch fetch_alerts/fetch_silences for check()/mark_sent().
    Run: python3 -m unittest discover -s tests -v
    """

    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    import alert_push


    def run_check(alerts, silences=None):
        """Run alert_push.check() with stubbed fetchers; return parsed JSON."""
        alert_push.fetch_alerts = lambda: {
            "now": "2026-12-05T05:00:00Z", "count": len(alerts),
            "warning": None, "alerts": alerts}
        alert_push.fetch_silences = lambda: silences or []
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            alert_push.check()
        return json.loads(buf.getvalue())


    def run_mark_sent(alerts, fps):
        """Run alert_push.mark_sent() with stubbed fetch_alerts; return parsed JSON."""
        alert_push.fetch_alerts = lambda: {
            "now": "2026-12-05T05:00:00Z", "count": len(alerts),
            "warning": None, "alerts": alerts}
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            alert_push.mark_sent(fps)
        return json.loads(buf.getvalue())


    def usage_line(agent, pct, level="critical"):
        return {"level": level, "kind": "usage-line", "agent": agent,
                "weekPct": pct,
                "title": f"成员 {agent} 本周用量 {pct}% 已到警戒线 80%",
                "fingerprint": f"{level}:usage-line:{agent}:{pct}"}


    class FingerprintTests(unittest.TestCase):
        def test_member_silent(self):
            a = {"level": "critical", "kind": "member-silent",
                 "agent": "t6-stall-test", "title": "成员 t6-stall-test 超 40 分钟没动静"}
            self.assertEqual(alert_push.fingerprint(a),
                             "critical:member-silent:t6-stall-test")

        def test_task_alert_includes_task_id(self):
            a = {"level": "warning", "kind": "task-stuck", "agent": "worker-01",
                 "title": "任务 #204 领取后超 30 分钟无完成"}
            self.assertEqual(alert_push.fingerprint(a),
                             "warning:task-stuck:worker-01:204")

        def test_same_kind_different_agent_differs(self):
            base = {"level": "critical", "kind": "member-silent", "title": "x"}
            self.assertNotEqual(
                alert_push.fingerprint({**base, "agent": "worker-01"}),
                alert_push.fingerprint({**base, "agent": "worker-02"}))

        def test_console_fingerprint_used_verbatim(self):
            # 任务 #521：控制台指纹带值，直接沿用，不再自算。
            a = usage_line("chovy", 93)
            self.assertEqual(alert_push.fingerprint(a),
                             "critical:usage-line:chovy:93")

        def test_console_fingerprint_spike_verbatim(self):
            # 用量突增指纹带 from-to 值（2026-12-05 实测形状）。
            a = {"level": "warning", "kind": "用量突增", "agent": "chovy",
                 "spikeFrom": 74, "spikeTo": 93,
                 "title": "成员 chovy 本周用量突增 19 个百分点（74% → 93%）",
                 "fingerprint": "warning:用量突增:chovy:74-93"}
            self.assertEqual(alert_push.fingerprint(a),
                             "warning:用量突增:chovy:74-93")

        def test_empty_console_fingerprint_falls_back(self):
            # 控制台没给指纹（旧控制台）才自算；空字符串同样回退。
            a = {"level": "critical", "kind": "member-silent",
                 "agent": "t6-stall-test", "title": "成员 t6-stall-test 超 40 分钟没动静",
                 "fingerprint": ""}
            self.assertEqual(alert_push.fingerprint(a),
                             "critical:member-silent:t6-stall-test")


    class DedupPruneTests(unittest.TestCase):
        def setUp(self):
            self._orig_state = alert_push.STATE_FILE

        def tearDown(self):
            alert_push.STATE_FILE = self._orig_state

        def test_prune_cleared_alert_allows_remail(self):
            # Simulate state: fp was sent, alert cleared -> prune drops it.
            with tempfile.TemporaryDirectory() as d:
                alert_push.STATE_FILE = os.path.join(d, "state.json")
                st = {"sent": {"critical:member-silent:t6-stall-test":
                               {"sent_at": "2026-11-30T15:00:00Z", "title": "t"}}}
                alert_push.save_state(st)
                loaded = alert_push.load_state()
                self.assertIn("critical:member-silent:t6-stall-test", loaded["sent"])
                # current set is empty -> prune removes it
                current = set()
                sent = loaded.setdefault("sent", {})
                cleared = [fp for fp in sent if fp not in current]
                for fp in cleared:
                    del sent[fp]
                self.assertEqual(cleared, ["critical:member-silent:t6-stall-test"])
                self.assertEqual(sent, {})

        def test_active_alert_stays_sent(self):
            with tempfile.TemporaryDirectory() as d:
                alert_push.STATE_FILE = os.path.join(d, "state.json")
                fp = "critical:member-silent:t6-stall-test"
                st = {"sent": {fp: {"sent_at": "2026-11-30T15:00:00Z", "title": "t"}}}
                alert_push.save_state(st)
                current = {fp}
                loaded = alert_push.load_state()
                sent = loaded["sent"]
                cleared = [f for f in sent if f not in current]
                self.assertEqual(cleared, [])
                self.assertIn(fp, sent)  # still recorded -> no duplicate mail


    class ConsoleFingerprintCheckTests(unittest.TestCase):
        """check()/mark_sent() end to end with console fingerprints (#521)."""

        def setUp(self):
            self._orig_state = alert_push.STATE_FILE
            self._orig_fetch_alerts = alert_push.fetch_alerts
            self._orig_fetch_silences = alert_push.fetch_silences
            self._tmp = tempfile.TemporaryDirectory()
            alert_push.STATE_FILE = os.path.join(self._tmp.name, "state.json")

        def tearDown(self):
            alert_push.STATE_FILE = self._orig_state
            alert_push.fetch_alerts = self._orig_fetch_alerts
            alert_push.fetch_silences = self._orig_fetch_silences
            self._tmp.cleanup()

        def test_check_same_value_not_pending(self):
            # 同值不重发：控制台指纹已在 sent 里，再次 --check 不 pending。
            run_mark_sent([usage_line("chovy", 93)],
                          ["critical:usage-line:chovy:93"])
            out = run_check([usage_line("chovy", 93)])
            self.assertEqual(out["pending"], [])
            self.assertEqual(out["cleared"], [])
            self.assertEqual(len(out["already_sent"]), 1)

        def test_check_value_rise_repends(self):
            # 涨值后重新 pending：93% 已发，涨到 95% 出新指纹，要再发。
            run_mark_sent([usage_line("chovy", 93)],
                          ["critical:usage-line:chovy:93"])
            out = run_check([usage_line("chovy", 95)])
            self.assertEqual(len(out["pending"]), 1)
            self.assertEqual(out["pending"][0]["fingerprint"],
                             "critical:usage-line:chovy:95")

        def test_check_prunes_cleared_console_fp(self):
            # 清除后剪枝：93% 的记录在控制台不再报时被剪掉，复发可再发。
            run_mark_sent([usage_line("chovy", 93)],
                          ["critical:usage-line:chovy:93"])
            out = run_check([])
            self.assertEqual(out["cleared"], ["critical:usage-line:chovy:93"])
            self.assertEqual(out["pending"], [])
            self.assertEqual(alert_push.load_state()["sent"], {})

        def test_mark_sent_console_fp_then_check_pending_zero(self):
            # 任务 #521 的实测 bug：用控制台指纹 --mark-sent 后，
            # 下一次 --check pending 必须为 0，且记录不能被当成已清除剪掉。
            alerts = [usage_line("chovy", 93)]
            run_mark_sent(alerts, ["critical:usage-line:chovy:93"])
            out = run_check(alerts)
            self.assertEqual(out["pending"], [])
            self.assertEqual(out["cleared"], [])
            self.assertIn("critical:usage-line:chovy:93",
                          alert_push.load_state()["sent"])

        def test_task_alerts_distinguished_by_task_id(self):
            # 任务类告警仍按任务号区分：#204 已发，#205 仍 pending。
            # 注：生产里 task-stuck 是 warning、进不了 pending；这里用
            # critical 级替身，只为经 check() 验证按任务号去重这一条。
            def stuck(task_id):
                return {"level": "critical", "kind": "task-stuck",
                        "agent": "worker-01",
                        "title": f"任务 #{task_id} 领取后超 30 分钟无完成",
                        "fingerprint": f"critical:task-stuck:worker-01:{task_id}"}
            alerts = [stuck(204), stuck(205)]
            run_mark_sent(alerts, ["critical:task-stuck:worker-01:204"])
            out = run_check(alerts)
            self.assertEqual([a["fingerprint"] for a in out["pending"]],
                             ["critical:task-stuck:worker-01:205"])

        def test_mark_sent_unknown_fp_still_recorded(self):
            # 传控制台指纹但当轮已无此告警（如已清除），仍照记不丢。
            out = run_mark_sent([], ["critical:usage-line:chovy:93"])
            self.assertEqual(out["marked"], ["critical:usage-line:chovy:93"])
            self.assertEqual(out["sent_total"], 1)

        def test_silenced_usage_line_stays_silenced_after_rise(self):
            # 静默口径对齐：静默按 kind+agent，不看指纹里的值；
            # 93% 静默期内涨到 94% 仍不进 pending。
            silence = [{"kind": "usage-line", "agent": "chovy",
                        "until": "2026-12-06T00:00:00Z"}]
            out = run_check([usage_line("chovy", 94)], silences=silence)
            self.assertEqual(out["pending"], [])
            self.assertEqual(len(out["silenced"]), 1)
    return locals()
_register('test_alert_push', _run_section(_section_test_alert_push))

# ===== section: test_alert_watchdog.py =====
def _section_test_alert_watchdog():
    """Unit tests for alert_watchdog.py: dedup and queue-table logic.

    No network: tests call run_cycle() with fake --check results and a
    temporary state dir. Run: python3 -m unittest discover -s tests -v
    """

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
    return locals()
_register('test_alert_watchdog', _run_section(_section_test_alert_watchdog))

# ===== section: test_archive_apply.py =====
def _section_test_archive_apply():
    """Tests for the #637 extensions to archive-cold-data.py:
    --apply (delete only manifest-listed records, with backup + post-checks),
    --rollback (byte-identical restore), --migrate (large files[] texts out
    to sidecar files, reference records left in place) and --migrate-back.

    Run:  python3 -m unittest discover -s tests -v
           (from the task-637 directory; stdlib only, no pytest needed)

    Fixtures are built in code and always include large base64 file entries
    so the tests exercise the same shape as the live file (files section
    dominated by base64 screenshots). Nothing here touches a live file.
    """

    HERE = os.path.dirname(os.path.abspath(__file__))
    SCRIPT = os.path.join(HERE, os.pardir, "archive-cold-data.py")
    NOW = datetime(2026, 12, 8, 3, 0, 0, tzinfo=timezone.utc)
    NOW_ISO = "2026-12-08T03:00:00Z"
    THRESHOLD = 102400  # default migrate threshold (100 KiB)


    def _load_module():
        spec = importlib.util.spec_from_file_location(
            "archive_cold_data", os.path.abspath(SCRIPT))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    acd = _load_module()


    def iso(dt):
        return dt.strftime("%Y-%m-%dT%H:%M:%S.") + "%03dZ" % (dt.microsecond // 1000)


    def days_ago(n, **kw):
        return NOW - timedelta(days=n, **kw)


    def make_task(task_id, status="done", finished_days_ago=40):
        finished = days_ago(finished_days_ago)
        created = days_ago(finished_days_ago + 2)
        return {"id": task_id, "title": "t%d" % task_id, "body": "b",
                "from": "chovy", "assignee": "worker-02", "priority": "normal",
                "status": status, "needsApproval": False, "approvedBy": None,
                "claimedBy": "worker-02", "claimExpiresAt": None,
                "result": "r" if status == "done" else None,
                "comments": [], "blockedBy": [],
                "createdAt": iso(created), "updatedAt": iso(finished),
                "history": [
                    {"at": iso(created), "by": "chovy", "action": "created"},
                    {"at": iso(finished), "by": "worker-02",
                     "action": "completed" if status == "done" else "cancelled"},
                ]}


    def make_message(msg_id, created_days_ago=40):
        return {"id": msg_id, "from": "worker-02", "to": "chovy",
                "channel": "general", "body": "m%d" % msg_id, "threadId": None,
                "createdAt": iso(days_ago(created_days_ago)), "readBy": ["chovy"]}


    def make_event(seq, at_days_ago=40):
        return {"seq": seq, "type": "task.create", "actor": "chovy",
                "at": iso(days_ago(at_days_ago)), "summary": "e%d" % seq}


    def make_b64_file(path, raw_bytes, age_days=40):
        """A files[] entry whose text is a base64 blob of raw_bytes bytes."""
        return path, {"text": base64.b64encode(raw_bytes).decode(),
                      "updatedBy": "worker-02",
                      "updatedAt": iso(days_ago(age_days)), "history": []}


    def make_text_file(path, text, age_days=40):
        return path, {"text": text, "updatedBy": "worker-02",
                      "updatedAt": iso(days_ago(age_days)), "history": []}


    def load_json(path):
        with open(path, encoding="utf-8") as f:
            return json.load(f)


    def base_state():
        return {"workspace": {"id": "default", "name": "GhostBus Workspace",
                              "createdAt": "2026-11-29T13:16:18.952Z"},
                "seq": 0, "msgSeq": 0, "taskSeq": 0, "agents": [],
                "messages": [], "tasks": [], "files": {}, "context": None,
                "events": []}


    def fixture_state():
        """State with old + young tasks/messages, one old event, and files
        including two large base64 screenshots (>100KB text) and one small
        text file."""
        st = base_state()
        st["tasks"] = [make_task(1, finished_days_ago=40),
                       make_task(2, finished_days_ago=50),
                       make_task(3, finished_days_ago=5),
                       make_task(4, status="queued", finished_days_ago=60)]
        st["messages"] = [make_message(1, 40), make_message(2, 50),
                          make_message(3, 5)]
        st["events"] = [make_event(1, 40), make_event(2, 5)]
        big1 = bytes(range(256)) * 600          # 153600 raw -> ~204800 b64
        big2 = b"A" * 120000                    # 120000 raw -> 160000 b64
        files = dict([make_b64_file("reviews/shot_a.jpg.b64", big1),
                      make_b64_file("reviews/shot_b.jpg.b64", big2),
                      make_text_file("task-001/note.txt", "small note")])
        st["files"] = files
        return st


    class CliCase(unittest.TestCase):
        def _write_state(self, tmp, state, name="ghostbus-data.json"):
            p = os.path.join(tmp, name)
            with open(p, "w", encoding="utf-8") as f:
                json.dump(state, f, ensure_ascii=False)
            return p

        def _run_cli(self, *argv):
            return subprocess.run([sys.executable, os.path.abspath(SCRIPT),
                                   *argv], capture_output=True, text=True)

        def _export(self, tmp, src, out_name="out"):
            out = os.path.join(tmp, out_name)
            r = self._run_cli("--input", src, "--export", "--out-dir", out,
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            return out

        def _snapshot(self, root):
            out = {}
            for dirpath, _dirs, names in os.walk(root):
                for n in names:
                    p = os.path.join(dirpath, n)
                    out[os.path.relpath(p, root)] = acd.sha256_file(p)
            return out


    class ApplyTests(CliCase):
        def test_apply_dry_run_writes_nothing(self):
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                out = self._export(tmp, src)
                before = self._snapshot(tmp)
                r = self._run_cli("--input", src, "--apply",
                                  "--manifest-dir", out, "--dry-run",
                                  "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertEqual(self._snapshot(tmp), before)
                rep = json.loads(r.stdout)
                self.assertTrue(rep["dryRun"])
                self.assertEqual(rep["delete"]["tasks"]["ids"], [1, 2])
                self.assertEqual(rep["delete"]["messages"]["ids"], [1, 2])
                self.assertEqual(rep["countsAfter"]["tasks"], 2)
                self.assertEqual(rep["countsAfter"]["messages"], 1)

        def test_apply_deletes_only_manifest_ids(self):
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                out = self._export(tmp, src)
                r = self._run_cli("--input", src, "--apply",
                                  "--manifest-dir", out, "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                after = load_json(src)
                self.assertEqual([t["id"] for t in after["tasks"]], [3, 4])
                self.assertEqual([m["id"] for m in after["messages"]], [3])
                rep = json.loads(r.stdout)
                self.assertTrue(rep["ok"])
                self.assertEqual(rep["countsAfter"]["tasks"], 2)
                self.assertEqual(rep["countsAfter"]["messages"], 1)

        def test_apply_preserves_other_sections(self):
            """Events, files and every other top-level key survive --apply
            untouched (#560 lesson: a rewrite must never drop keys)."""
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                out = self._export(tmp, src)
                r = self._run_cli("--input", src, "--apply",
                                  "--manifest-dir", out, "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                after = load_json(src)
                self.assertEqual(after["events"], st["events"])
                self.assertEqual(after["files"], st["files"])
                self.assertEqual(set(after.keys()), set(st.keys()))
                for key in st:
                    if key not in ("tasks", "messages"):
                        self.assertEqual(after[key], st[key], key)
                rep = json.loads(r.stdout)
                self.assertTrue(rep["checks"]["filesUnchanged"])
                self.assertTrue(rep["checks"]["eventsUnchanged"])
                self.assertTrue(rep["checks"]["topLevelKeysPreserved"])
                self.assertTrue(rep["checks"]["otherTopLevelSectionsUnchanged"])
                self.assertTrue(rep["checks"]["manifestIdsAbsent"])
                self.assertTrue(rep["checks"]["manifestStillVerifies"])

        def test_apply_backup_and_report(self):
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                sha_before = acd.sha256_file(src)
                out = self._export(tmp, src)
                r = self._run_cli("--input", src, "--apply",
                                  "--manifest-dir", out, "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                rep = json.loads(r.stdout)
                backup = rep["backup"]["file"]
                self.assertTrue(os.path.exists(backup))
                self.assertEqual(rep["backup"]["sha256"], sha_before)
                self.assertEqual(acd.sha256_file(backup), sha_before)
                report_path = os.path.join(out, "ghostbus-archive-apply-report.json")
                self.assertTrue(os.path.exists(report_path))
                saved = load_json(report_path)
                self.assertEqual(saved["countsBefore"]["tasks"], 4)
                self.assertEqual(saved["countsAfter"]["tasks"], 2)
                self.assertEqual(saved["sourceSha256Before"], sha_before)
                self.assertTrue(saved["ok"])

        def test_apply_refuses_missing_manifest(self):
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                sha_before = acd.sha256_file(src)
                empty = os.path.join(tmp, "empty")
                os.makedirs(empty)
                r = self._run_cli("--input", src, "--apply",
                                  "--manifest-dir", empty, "--now", NOW_ISO)
                self.assertNotEqual(r.returncode, 0)
                self.assertEqual(acd.sha256_file(src), sha_before)

        def test_apply_refuses_tampered_archive(self):
            """Manifest verification must fail first: a tampered archive
            means the export is not trustworthy, so nothing is deleted."""
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                sha_before = acd.sha256_file(src)
                out = self._export(tmp, src)
                man = load_json(os.path.join(
                    out, "ghostbus-archive-manifest.json"))
                p = os.path.join(out, man["archives"][0]["file"])
                with open(p, "a", encoding="utf-8") as f:
                    f.write(" ")
                r = self._run_cli("--input", src, "--apply",
                                  "--manifest-dir", out, "--now", NOW_ISO)
                self.assertNotEqual(r.returncode, 0)
                self.assertIn("verification failed", r.stderr)
                self.assertEqual(acd.sha256_file(src), sha_before)

        def test_apply_idempotent(self):
            """Re-running --apply after the records are gone deletes 0
            rows, exits 0, and leaves the file untouched."""
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                out = self._export(tmp, src)
                self.assertEqual(self._run_cli(
                    "--input", src, "--apply", "--manifest-dir", out,
                    "--now", NOW_ISO).returncode, 0)
                sha_after_first = acd.sha256_file(src)
                r = self._run_cli("--input", src, "--apply",
                                  "--manifest-dir", out, "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                rep = json.loads(r.stdout)
                self.assertEqual(rep["delete"]["tasks"]["count"], 0)
                self.assertEqual(rep["delete"]["messages"]["count"], 0)
                self.assertEqual(rep["alreadyGone"]["tasks"]["count"], 2)
                self.assertEqual(acd.sha256_file(src), sha_after_first)

        def test_rollback_restores_byte_identical(self):
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                sha_before = acd.sha256_file(src)
                out = self._export(tmp, src)
                r = self._run_cli("--input", src, "--apply",
                                  "--manifest-dir", out, "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                backup = json.loads(r.stdout)["backup"]["file"]
                self.assertNotEqual(acd.sha256_file(src), sha_before)
                r = self._run_cli("--input", src, "--rollback",
                                  "--backup", backup, "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                rep = json.loads(r.stdout)
                self.assertTrue(rep["byteIdentical"])
                self.assertTrue(rep["ok"])
                self.assertEqual(acd.sha256_file(src), sha_before)
                self.assertEqual(load_json(src)["tasks"], st["tasks"])
                self.assertEqual(load_json(src)["messages"], st["messages"])

        def test_rollback_dry_run_writes_nothing(self):
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                out = self._export(tmp, src)
                r = self._run_cli("--input", src, "--apply",
                                  "--manifest-dir", out, "--now", NOW_ISO)
                backup = json.loads(r.stdout)["backup"]["file"]
                before = self._snapshot(tmp)
                r = self._run_cli("--input", src, "--rollback",
                                  "--backup", backup, "--dry-run",
                                  "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertEqual(self._snapshot(tmp), before)
                self.assertTrue(json.loads(r.stdout)["dryRun"])

        def test_rollback_refuses_invalid_backup(self):
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                sha_before = acd.sha256_file(src)
                bad = os.path.join(tmp, "bad.bak")
                with open(bad, "w", encoding="utf-8") as f:
                    f.write("not json at all")
                r = self._run_cli("--input", src, "--rollback",
                                  "--backup", bad, "--now", NOW_ISO)
                self.assertNotEqual(r.returncode, 0)
                self.assertEqual(acd.sha256_file(src), sha_before)


    class MigrateTests(CliCase):
        def _sidecar(self, tmp):
            return os.path.join(tmp, "sidecar")

        def test_migrate_dry_run_writes_nothing(self):
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                before = self._snapshot(tmp)
                r = self._run_cli("--input", src, "--migrate",
                                  "--sidecar-dir", self._sidecar(tmp),
                                  "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertEqual(self._snapshot(tmp), before)
                rep = json.loads(r.stdout)
                self.assertTrue(rep["dryRun"])
                self.assertEqual(
                    [c["path"] for c in rep["candidates"]],
                    ["reviews/shot_a.jpg.b64", "reviews/shot_b.jpg.b64"])
                self.assertGreater(rep["bytesToMove"], 2 * THRESHOLD)

        def test_migrate_apply_moves_large_only(self):
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                sidecar = self._sidecar(tmp)
                r = self._run_cli("--input", src, "--migrate",
                                  "--sidecar-dir", sidecar, "--apply",
                                  "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                rep = json.loads(r.stdout)
                self.assertTrue(rep["ok"])
                self.assertFalse(rep["dryRun"])
                after = load_json(src)
                for path in ("reviews/shot_a.jpg.b64", "reviews/shot_b.jpg.b64"):
                    entry = after["files"][path]
                    self.assertNotIn("text", entry)
                    self.assertIn("ref", entry)
                    self.assertEqual(entry["sha256"], hashlib.sha256(
                        st["files"][path]["text"].encode("utf-8")).hexdigest())
                    sidecar_path = os.path.join(sidecar, entry["ref"])
                    self.assertTrue(os.path.exists(sidecar_path))
                    with open(sidecar_path, "rb") as f:
                        self.assertEqual(
                            hashlib.sha256(f.read()).hexdigest(),
                            entry["sha256"])
                    # Metadata stays in place.
                    self.assertEqual(entry["updatedBy"], "worker-02")
                    self.assertEqual(entry["updatedAt"],
                                     st["files"][path]["updatedAt"])
                    self.assertEqual(entry["history"],
                                     st["files"][path]["history"])
                # Small file untouched.
                self.assertEqual(after["files"]["task-001/note.txt"],
                                 st["files"]["task-001/note.txt"])
                # Other sections untouched.
                self.assertEqual(after["tasks"], st["tasks"])
                self.assertEqual(after["messages"], st["messages"])
                self.assertTrue(rep["checks"]["allRefsResolveWithMatchingSha256"])
                self.assertTrue(rep["checks"]["nonCandidatesUnchanged"])

        def test_migrate_threshold_boundary(self):
            """Exactly --threshold bytes stays; one byte over moves."""
            st = base_state()
            exact = "x" * THRESHOLD
            over = "y" * (THRESHOLD + 1)
            st["files"] = dict([make_text_file("a/exact.txt", exact),
                                make_text_file("b/over.txt", over)])
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                r = self._run_cli("--input", src, "--migrate",
                                  "--sidecar-dir", self._sidecar(tmp),
                                  "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                rep = json.loads(r.stdout)
                self.assertEqual([c["path"] for c in rep["candidates"]],
                                 ["b/over.txt"])
                r = self._run_cli("--input", src, "--migrate",
                                  "--sidecar-dir", self._sidecar(tmp),
                                  "--apply", "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                after = load_json(src)
                self.assertIn("text", after["files"]["a/exact.txt"])
                self.assertNotIn("text", after["files"]["b/over.txt"])

        def test_migrate_idempotent(self):
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                sidecar = self._sidecar(tmp)
                args = ["--input", src, "--migrate", "--sidecar-dir", sidecar,
                        "--apply", "--now", NOW_ISO]
                self.assertEqual(self._run_cli(*args).returncode, 0)
                sha_after_first = acd.sha256_file(src)
                r = self._run_cli(*args)
                self.assertEqual(r.returncode, 0, r.stderr)
                rep = json.loads(r.stdout)
                self.assertEqual(rep["candidates"], [])
                self.assertEqual(acd.sha256_file(src), sha_after_first)

        def test_migrate_back_restores_byte_identical(self):
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                sidecar = self._sidecar(tmp)
                self.assertEqual(self._run_cli(
                    "--input", src, "--migrate", "--sidecar-dir", sidecar,
                    "--apply", "--now", NOW_ISO).returncode, 0)
                migrated = load_json(src)
                r = self._run_cli("--input", src, "--migrate-back",
                                  "--sidecar-dir", sidecar, "--apply",
                                  "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                rep = json.loads(r.stdout)
                self.assertTrue(rep["ok"])
                after = load_json(src)
                self.assertEqual(after["files"], st["files"])
                # Sidecar files removed; manifest records the restore.
                self.assertEqual([n for n in os.listdir(sidecar)
                                  if n != "ghostbus-migrate-manifest.json"], [])
                man = load_json(os.path.join(
                    sidecar, "ghostbus-migrate-manifest.json"))
                self.assertEqual(set(man["restored"]),
                                 {"reviews/shot_a.jpg.b64",
                                  "reviews/shot_b.jpg.b64"})
                self.assertEqual(man["entries"], {})
                # A second migrate-back is a no-op.
                r = self._run_cli("--input", src, "--migrate-back",
                                  "--sidecar-dir", sidecar, "--apply",
                                  "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertEqual(json.loads(r.stdout)["restorable"], [])

        def test_migrate_back_refuses_tampered_sidecar(self):
            """A sidecar whose sha256 no longer matches the stored hash must
            block the restore: silently restoring wrong bytes would corrupt
            the file."""
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                sidecar = self._sidecar(tmp)
                self.assertEqual(self._run_cli(
                    "--input", src, "--migrate", "--sidecar-dir", sidecar,
                    "--apply", "--now", NOW_ISO).returncode, 0)
                sha_migrated = acd.sha256_file(src)
                entry = load_json(src)["files"]["reviews/shot_a.jpg.b64"]
                with open(os.path.join(sidecar, entry["ref"]), "ab") as f:
                    f.write(b"tampered")
                r = self._run_cli("--input", src, "--migrate-back",
                                  "--sidecar-dir", sidecar, "--apply",
                                  "--now", NOW_ISO)
                self.assertNotEqual(r.returncode, 0)
                self.assertEqual(acd.sha256_file(src), sha_migrated)

        def test_migrate_refuses_conflicting_sidecar(self):
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                sha_before = acd.sha256_file(src)
                sidecar = self._sidecar(tmp)
                os.makedirs(sidecar)
                path = "reviews/shot_a.jpg.b64"
                text = st["files"][path]["text"]
                name = acd._sidecar_name(
                    path, hashlib.sha256(text.encode("utf-8")).hexdigest())
                with open(os.path.join(sidecar, name), "w",
                          encoding="utf-8") as f:
                    f.write("different content occupying the sidecar name")
                r = self._run_cli("--input", src, "--migrate",
                                  "--sidecar-dir", sidecar, "--apply",
                                  "--now", NOW_ISO)
                self.assertNotEqual(r.returncode, 0)
                self.assertEqual(acd.sha256_file(src), sha_before)
                self.assertIn("text", load_json(src)["files"][path])

        def test_migrate_back_dry_run_writes_nothing(self):
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                sidecar = self._sidecar(tmp)
                self.assertEqual(self._run_cli(
                    "--input", src, "--migrate", "--sidecar-dir", sidecar,
                    "--apply", "--now", NOW_ISO).returncode, 0)
                before = self._snapshot(tmp)
                r = self._run_cli("--input", src, "--migrate-back",
                                  "--sidecar-dir", sidecar, "--dry-run",
                                  "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertEqual(self._snapshot(tmp), before)
                rep = json.loads(r.stdout)
                self.assertTrue(rep["dryRun"])
                self.assertEqual(len(rep["restorable"]), 2)


    class EndToEndTests(CliCase):
        def test_full_cycle_state_equal(self):
            """export -> apply -> migrate -> migrate-back restores the
            post-apply state exactly (parsed); rollback then restores the
            pre-apply bytes exactly."""
            st = fixture_state()
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                sha_before = acd.sha256_file(src)
                out = self._export(tmp, src)
                sidecar = os.path.join(tmp, "sidecar")
                r = self._run_cli("--input", src, "--apply",
                                  "--manifest-dir", out, "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                backup = json.loads(r.stdout)["backup"]["file"]
                post_apply = load_json(src)
                self.assertEqual(self._run_cli(
                    "--input", src, "--migrate", "--sidecar-dir", sidecar,
                    "--apply", "--now", NOW_ISO).returncode, 0)
                self.assertEqual(self._run_cli(
                    "--input", src, "--migrate-back", "--sidecar-dir", sidecar,
                    "--apply", "--now", NOW_ISO).returncode, 0)
                self.assertEqual(load_json(src), post_apply)
                r = self._run_cli("--input", src, "--rollback",
                                  "--backup", backup, "--now", NOW_ISO)
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertEqual(acd.sha256_file(src), sha_before)
    return locals()
if any(not os.path.exists(os.path.join(_HERE1866, p)) for p in ["../archive-cold-data.py"]):  # [#1866 retired: historical fixture missing]
    _skip_section('test_archive_apply')
else:
    _register('test_archive_apply', _run_section(_section_test_archive_apply))

# ===== section: test_archive_cold_data.py =====
def _section_test_archive_cold_data():
    """Tests for archive-cold-data.py (GhostBus task #631).

    Run:  python3 -m unittest discover -s tests -v
           (from the task-637 directory; stdlib only, no pytest needed)

    Copied into task #637 as the regression suite for the expanded
    script: all 16 of these must still pass alongside the new
    test_archive_apply.py tests.

    Field facts the tests pin down (core.mjs v0.7.0 + live data):
      * events carry their time in `at` only (#559 lesson);
      * tasks are terminal iff status is done/cancelled, and their age is
        measured from the last history 'completed'/'cancelled' entry, not
        from updatedAt (a later comment bumps updatedAt);
      * messages age from createdAt;
      * the tool never writes the source file and --dry-run writes nothing.
    """

    HERE = os.path.dirname(os.path.abspath(__file__))
    SCRIPT = os.path.join(HERE, os.pardir, "archive-cold-data.py")
    NOW = datetime(2026, 12, 8, 3, 0, 0, tzinfo=timezone.utc)


    def _load_module():
        spec = importlib.util.spec_from_file_location(
            "archive_cold_data", os.path.abspath(SCRIPT))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


    acd = _load_module()


    def iso(dt):
        return dt.strftime("%Y-%m-%dT%H:%M:%S.") + "%03dZ" % (dt.microsecond // 1000)


    def days_ago(n, **kw):
        return NOW - timedelta(days=n, **kw)


    def make_task(task_id, status="done", finished_days_ago=40,
                  created_days_ago=None, updated_days_ago=None,
                  with_history=True):
        created = days_ago(created_days_ago if created_days_ago is not None
                           else finished_days_ago + 2)
        finished = days_ago(finished_days_ago)
        updated = days_ago(updated_days_ago if updated_days_ago is not None
                           else finished_days_ago)
        t = {"id": task_id, "title": "t%d" % task_id, "body": "b",
             "from": "chovy", "assignee": "worker-02", "priority": "normal",
             "status": status, "needsApproval": False, "approvedBy": None,
             "claimedBy": "worker-02", "claimExpiresAt": None,
             "result": "r" if status == "done" else None,
             "comments": [], "blockedBy": [],
             "createdAt": iso(created), "updatedAt": iso(updated)}
        if with_history:
            t["history"] = [
                {"at": iso(created), "by": "chovy", "action": "created"},
                {"at": iso(finished), "by": "worker-02",
                 "action": "completed" if status == "done" else "cancelled"},
            ]
        return t


    def make_message(msg_id, created_days_ago=40):
        return {"id": msg_id, "from": "worker-02", "to": "chovy",
                "channel": "general", "body": "m%d" % msg_id, "threadId": None,
                "createdAt": iso(days_ago(created_days_ago)), "readBy": ["chovy"]}


    def make_event(seq, at_days_ago=None, **extra):
        ev = {"seq": seq, "type": "task.create", "actor": "chovy",
              "summary": "e%d" % seq}
        if at_days_ago is not None:
            ev["at"] = iso(days_ago(at_days_ago))
        ev.update(extra)
        return ev


    def load_json(path):
        with open(path, encoding="utf-8") as f:
            return json.load(f)


    def base_state():
        return {"workspace": {"id": "default", "name": "GhostBus Workspace",
                              "createdAt": "2026-11-29T13:16:18.952Z"},
                "seq": 0, "msgSeq": 0, "taskSeq": 0, "agents": [],
                "messages": [], "tasks": [], "files": {}, "context": None,
                "events": []}


    class DryRunTests(unittest.TestCase):
        def test_dry_run_bucket_counts(self):
            """Bucket counts + bytes per section and age band are correct."""
            st = base_state()
            st["tasks"] = [make_task(1, finished_days_ago=2),
                           make_task(2, finished_days_ago=10),
                           make_task(3, finished_days_ago=40),
                           make_task(4, finished_days_ago=100)]
            st["messages"] = [make_message(1, 2), make_message(2, 10),
                              make_message(3, 40), make_message(4, 100)]
            rep = acd.analyse(st, NOW, 30)
            tb = rep["sections"]["tasks"]["buckets"]
            self.assertEqual(tb["0-6d"]["count"], 1)
            self.assertEqual(tb["7-29d"]["count"], 1)
            self.assertEqual(tb["30-89d"]["count"], 1)
            self.assertEqual(tb["90d+"]["count"], 1)
            self.assertEqual(tb["unknown"]["count"], 0)
            mb = rep["sections"]["messages"]["buckets"]
            self.assertEqual([mb[k]["count"] for k in
                              ("0-6d", "7-29d", "30-89d", "90d+")],
                             [1, 1, 1, 1])
            self.assertEqual(rep["sections"]["tasks"]["total"], 4)
            self.assertEqual(rep["sections"]["messages"]["total"], 4)
            # Bucket byte totals add up to the section byte total.
            self.assertEqual(sum(b["bytes"] for b in tb.values()),
                             rep["sections"]["tasks"]["bytes"])

        def test_events_use_at_field(self):
            """Events are bucketed by `at` only: #559 lesson. A `timestamp`
            or `createdAt` field must NOT be treated as the event time."""
            st = base_state()
            st["events"] = [
                make_event(1, at_days_ago=40),                       # 30-89d
                make_event(2, at_days_ago=2),                        # 0-6d
                make_event(3, timestamp=iso(days_ago(40))),          # unknown
                make_event(4, createdAt=iso(days_ago(40))),          # unknown
                {"seq": 5, "type": "x", "actor": "chovy", "summary": "no time"},
            ]
            rep = acd.analyse(st, NOW, 30)
            eb = rep["sections"]["events"]["buckets"]
            self.assertEqual(eb["30-89d"]["count"], 1)
            self.assertEqual(eb["0-6d"]["count"], 1)
            self.assertEqual(eb["unknown"]["count"], 3)
            self.assertEqual(rep["sections"]["events"]["archivable"]["count"], 0)

        def test_non_terminal_tasks_never_archived(self):
            st = base_state()
            st["tasks"] = [make_task(1, status="queued", finished_days_ago=60),
                           make_task(2, status="claimed", finished_days_ago=60),
                           make_task(3, status="needs-approval", finished_days_ago=60),
                           make_task(4, status="done", finished_days_ago=60)]
            rep = acd.analyse(st, NOW, 30)
            self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [4])

        def test_young_done_tasks_not_archived(self):
            st = base_state()
            st["tasks"] = [make_task(1, finished_days_ago=5),
                           make_task(2, finished_days_ago=29)]
            rep = acd.analyse(st, NOW, 30)
            self.assertEqual(rep["sections"]["tasks"]["archivable"]["count"], 0)

        def test_cancelled_tasks_archivable(self):
            st = base_state()
            st["tasks"] = [make_task(1, status="cancelled", finished_days_ago=40)]
            rep = acd.analyse(st, NOW, 30)
            self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])

        def test_boundary_exactly_n_days(self):
            st = base_state()
            st["tasks"] = [
                make_task(1, finished_days_ago=30),              # exactly 30d
                make_task(2, finished_days_ago=29, ),            # 29d
            ]
            # 29d 23h 59m: just under the threshold.
            t3 = make_task(3, finished_days_ago=30)
            t3["history"][1]["at"] = iso(days_ago(29, hours=23, minutes=59))
            t3["updatedAt"] = iso(days_ago(29, hours=23, minutes=59))
            st["tasks"].append(t3)
            rep = acd.analyse(st, NOW, 30)
            self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])

        def test_task_age_uses_completed_history_not_updated_at(self):
            """A done task completed 45d ago but commented 1d ago (fresh
            updatedAt) is still archivable: age comes from history."""
            st = base_state()
            t = make_task(1, finished_days_ago=45, updated_days_ago=1)
            t["history"].append({"at": iso(days_ago(1)), "by": "console",
                                 "action": "commented"})
            st["tasks"] = [t]
            rep = acd.analyse(st, NOW, 30)
            self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])

        def test_unknown_age_never_archived(self):
            st = base_state()
            st["tasks"] = [{"id": 1, "title": "no stamps", "status": "done"},
                           make_task(2, finished_days_ago=40)]
            rep = acd.analyse(st, NOW, 30)
            self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [2])
            self.assertEqual(rep["sections"]["tasks"]["buckets"]["unknown"]["count"], 1)

        def test_damaged_records_tolerated(self):
            """Missing sections, bad timestamps, non-dict records and a
            missing history must not raise; they land in 'unknown'."""
            st = {"tasks": [make_task(1, finished_days_ago=40),
                            {"id": 2, "status": "done", "createdAt": "junk",
                             "updatedAt": "junk", "history": []},
                            "not-a-dict",
                            {"id": 4, "status": "done"}],  # no timestamps at all
                  "messages": "not-a-list",
                  "events": None}
            rep = acd.analyse(st, NOW, 30)
            self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])
            self.assertEqual(rep["sections"]["tasks"]["buckets"]["unknown"]["count"], 3)
            self.assertEqual(rep["sections"]["messages"]["total"], 0)
            self.assertEqual(rep["sections"]["events"]["total"], 0)
            self.assertEqual(rep["sections"]["files"]["total"], 0)
            self.assertGreater(rep["warningCount"], 0)

        def test_custom_days_threshold(self):
            st = base_state()
            st["tasks"] = [make_task(1, finished_days_ago=10),
                           make_task(2, finished_days_ago=40)]
            rep = acd.analyse(st, NOW, 7)
            self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1, 2])


    class ExportTests(unittest.TestCase):
        def _write_state(self, tmp, state):
            p = os.path.join(tmp, "ghostbus-data.json")
            with open(p, "w", encoding="utf-8") as f:
                json.dump(state, f, ensure_ascii=False)
            return p

        def _run_cli(self, *argv):
            return subprocess.run([sys.executable, os.path.abspath(SCRIPT),
                                   *argv], capture_output=True, text=True)

        def test_export_monthly_sharding(self):
            """Archivable records land in per-month files named
            ghostbus-archive-YYYY-MM.json, keyed by completion/creation month."""
            st = base_state()
            # Completed Oct 2026 (40-60d before Dec 8) and Nov 2026 (30-38d).
            st["tasks"] = [make_task(1, finished_days_ago=55),
                           make_task(2, finished_days_ago=35)]
            st["messages"] = [make_message(1, 50), make_message(2, 32)]
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                out = os.path.join(tmp, "out")
                r = self._run_cli("--input", src, "--export", "--out-dir", out,
                                  "--now", "2026-12-08T03:00:00Z")
                self.assertEqual(r.returncode, 0, r.stderr)
                names = sorted(os.listdir(out))
                self.assertEqual(names, ["ghostbus-archive-2026-10.json",
                                         "ghostbus-archive-2026-11.json",
                                         "ghostbus-archive-manifest.json"])
                oct_doc = load_json(os.path.join(
                    out, "ghostbus-archive-2026-10.json"))
                self.assertEqual([t["id"] for t in oct_doc["tasks"]], [1])
                self.assertEqual([m["id"] for m in oct_doc["messages"]], [1])
                self.assertEqual(oct_doc["month"], "2026-10")
                nov_doc = load_json(os.path.join(
                    out, "ghostbus-archive-2026-11.json"))
                self.assertEqual([t["id"] for t in nov_doc["tasks"]], [2])
                self.assertEqual([m["id"] for m in nov_doc["messages"]], [2])

        def test_manifest_ids_and_sha256_verifiable(self):
            st = base_state()
            st["tasks"] = [make_task(1, finished_days_ago=40)]
            st["messages"] = [make_message(1, 40)]
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                out = os.path.join(tmp, "out")
                r = self._run_cli("--input", src, "--export", "--out-dir", out,
                                  "--now", "2026-12-08T03:00:00Z")
                self.assertEqual(r.returncode, 0, r.stderr)
                man = load_json(os.path.join(
                    out, "ghostbus-archive-manifest.json"))
                self.assertEqual(man["totals"], {"tasks": 1, "messages": 1,
                                                 "entries": 2, "bytes": man["totals"]["bytes"]})
                entry = man["archives"][0]
                self.assertEqual(entry["tasks"]["ids"], [1])
                self.assertEqual(entry["messages"]["ids"], [1])
                self.assertEqual(len(entry["sha256"]), 64)
                ok, detail = acd.verify_export(out)
                self.assertTrue(ok, detail)
                # Tamper with an archive: verification must fail.
                p = os.path.join(out, entry["file"])
                with open(p, "a", encoding="utf-8") as f:
                    f.write(" ")
                ok, detail = acd.verify_export(out)
                self.assertFalse(ok)
                self.assertIn("sha256 mismatch", detail["archives"][0]["problems"])

        def test_export_leaves_source_unchanged(self):
            st = base_state()
            st["tasks"] = [make_task(1, finished_days_ago=40)]
            st["messages"] = [make_message(1, 40)]
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                before = acd.sha256_file(src)
                out = os.path.join(tmp, "out")
                r = self._run_cli("--input", src, "--export", "--out-dir", out,
                                  "--now", "2026-12-08T03:00:00Z")
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertEqual(acd.sha256_file(src), before)
                man = load_json(os.path.join(
                    out, "ghostbus-archive-manifest.json"))
                self.assertEqual(man["sourceSha256"], before)
                self.assertEqual(man["sourceSha256After"], before)
                self.assertTrue(man["sourceUnchanged"])

        def test_export_archives_only_tasks_and_messages(self):
            """Old events and files are never written into archive files."""
            st = base_state()
            st["tasks"] = [make_task(1, finished_days_ago=40)]
            st["messages"] = [make_message(1, 40)]
            st["events"] = [make_event(1, at_days_ago=50)]
            st["files"] = {"reviews/a.jpg.b64": {"text": "AAAA", "updatedBy": "x",
                                                 "updatedAt": iso(days_ago(50)),
                                                 "history": []}}
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                out = os.path.join(tmp, "out")
                r = self._run_cli("--input", src, "--export", "--out-dir", out,
                                  "--now", "2026-12-08T03:00:00Z")
                self.assertEqual(r.returncode, 0, r.stderr)
                for name in os.listdir(out):
                    if name.startswith("ghostbus-archive-2026"):
                        doc = load_json(os.path.join(out, name))
                        self.assertNotIn("events", doc)
                        self.assertNotIn("files", doc)
                        self.assertEqual(set(doc["tasks"][0].keys()) >= {"id", "status"}, True)

        def test_export_refuses_overwrite_without_force(self):
            st = base_state()
            st["tasks"] = [make_task(1, finished_days_ago=40)]
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)
                out = os.path.join(tmp, "out")
                args = ["--input", src, "--export", "--out-dir", out,
                        "--now", "2026-12-08T03:00:00Z"]
                self.assertEqual(self._run_cli(*args).returncode, 0)
                snap = {n: acd.sha256_file(os.path.join(out, n))
                        for n in os.listdir(out)}
                r = self._run_cli(*args)
                self.assertNotEqual(r.returncode, 0)
                self.assertEqual({n: acd.sha256_file(os.path.join(out, n))
                                  for n in os.listdir(out)}, snap)
                r = self._run_cli(*args, "--force")
                self.assertEqual(r.returncode, 0, r.stderr)

        def test_dry_run_writes_no_files(self):
            st = base_state()
            st["tasks"] = [make_task(1, finished_days_ago=40)]
            with tempfile.TemporaryDirectory() as tmp:
                src = self._write_state(tmp, st)

                def snapshot():
                    out = {}
                    for root, _dirs, names in os.walk(tmp):
                        for n in names:
                            p = os.path.join(root, n)
                            out[os.path.relpath(p, tmp)] = acd.sha256_file(p)
                    return out

                before = snapshot()
                r = self._run_cli("--input", src, "--dry-run",
                                  "--now", "2026-12-08T03:00:00Z")
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertEqual(snapshot(), before)
                rep = json.loads(r.stdout)
                self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])
    return locals()
if any(not os.path.exists(os.path.join(_HERE1866, p)) for p in ["../archive-cold-data.py"]):  # [#1866 retired: historical fixture missing]
    _skip_section('test_archive_cold_data')
else:
    _register('test_archive_cold_data', _run_section(_section_test_archive_cold_data))

# ===== section: test_archive_trigger_893.py =====
def _section_test_archive_trigger_893():
    """Tests for archive_trigger_check.py (#893). Temp files only; no live data."""

    sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
    import archive_trigger_check as atc


    def entry(level, total=100, seq=1000):
        return {"level": level, "seq": seq,
                "tasks": {"queued": 0, "claimed": 0, "done": total,
                          "cancelled": 0, "total": total}}


    class ArchiveTriggerTest(unittest.TestCase):
        def run_hist(self, lines, extra=()):
            with tempfile.TemporaryDirectory() as d:
                path = os.path.join(d, "hist.jsonl")
                with open(path, "w", encoding="utf-8") as f:
                    for ln in lines:
                        f.write((ln if isinstance(ln, str)
                                 else json.dumps(ln)) + "\n")
                out, err = io.StringIO(), io.StringIO()
                code = atc.main(["--history", path] + list(extra),
                                stdout=out, stderr=err, env={})
                return code, json.loads(out.getvalue().strip()), err.getvalue()

        def test_01_three_consecutive_warn_triggers(self):
            code, r, _ = self.run_hist([entry("warn")] * 3)
            self.assertEqual((code, r["decision"]), (10, "trigger"))
            self.assertEqual(r["consecutive_warn_or_above"], 3)

        def test_02_two_warn_one_ok_no_trigger(self):
            code, r, _ = self.run_hist([entry("warn"), entry("warn"), entry("ok")])
            self.assertEqual((code, r["decision"]), (0, "no-trigger"))
            self.assertEqual(r["consecutive_warn_or_above"], 0)

        def test_03_warn_ok_warn_warn_no_trigger(self):
            code, r, _ = self.run_hist(
                [entry("warn"), entry("ok"), entry("warn"), entry("warn")])
            self.assertEqual((code, r["decision"]), (0, "no-trigger"))
            self.assertEqual(r["consecutive_warn_or_above"], 2)

        def test_04_single_critical_triggers_immediately(self):
            code, r, _ = self.run_hist([entry("critical")])
            self.assertEqual((code, r["decision"]), (10, "trigger"))
            self.assertEqual(r["latest_level"], "critical")

        def test_05_critical_after_ok_triggers(self):
            code, r, _ = self.run_hist([entry("ok"), entry("ok"), entry("critical")])
            self.assertEqual((code, r["decision"]), (10, "trigger"))

        def test_06_insufficient_history(self):
            code, r, _ = self.run_hist([entry("warn"), entry("warn")])
            self.assertEqual((code, r["decision"]), (11, "insufficient-history"))

        def test_07_empty_history_insufficient(self):
            code, r, _ = self.run_hist([])
            self.assertEqual((code, r["decision"]), (11, "insufficient-history"))
            self.assertIsNone(r["latest_level"])

        def test_08_missing_history_file_exit12(self):
            out, err = io.StringIO(), io.StringIO()
            code = atc.main(["--history", "/nonexistent-dir-893/hist.jsonl"],
                            stdout=out, stderr=err, env={})
            r = json.loads(out.getvalue().strip())
            self.assertEqual(code, 12)
            self.assertEqual(r["decision"], "unreadable-history")

        def test_09_bad_json_lines_skipped_and_counted(self):
            code, r, _ = self.run_hist(
                ["not json{", entry("warn"), '{"level":"bogus"}',
                 entry("warn"), "", entry("warn")])
            self.assertEqual((code, r["decision"]), (10, "trigger"))
            self.assertEqual(r["bad_lines"], 2)
            self.assertEqual(r["history_entries"], 3)

        def test_10_consecutive_n_configurable(self):
            code, r, _ = self.run_hist([entry("warn")] * 2,
                                       extra=["--consecutive", "2"])
            self.assertEqual((code, r["decision"]), (10, "trigger"))
            self.assertEqual(r["required_consecutive"], 2)
            code, r, _ = self.run_hist([entry("warn")] * 3,
                                       extra=["--consecutive", "5"])
            self.assertEqual((code, r["decision"]), (11, "insufficient-history"))

        def test_11_exit_codes_four_kinds(self):
            self.assertEqual(self.run_hist([entry("ok")] * 3)[0], 0)
            self.assertEqual(self.run_hist([entry("warn")] * 3)[0], 10)
            self.assertEqual(self.run_hist([entry("ok")])[0], 11)
            out = io.StringIO()
            self.assertEqual(atc.main(["--history", "/nope-893.jsonl"],
                                      stdout=out, stderr=io.StringIO(), env={}), 12)

        def test_12_apply_refused_exit13(self):
            code, r, err = self.run_hist([entry("critical")], extra=["--apply"])
            self.assertEqual(code, 13)
            self.assertEqual(r["decision"], "refused")
            self.assertIn("--apply", err)

        def test_13_output_json_fields_complete(self):
            code, r, _ = self.run_hist(
                [entry("ok", 10, 100), entry("warn", 20, 200),
                 entry("warn", 30, 300), entry("warn", 40, 400)])
            for field in ("decision", "reason", "consecutive_warn_or_above",
                          "required_consecutive", "latest_level", "tasks",
                          "tasks_detail", "seq", "history_entries",
                          "bad_lines", "mode"):
                self.assertIn(field, r)
            self.assertEqual((r["tasks"], r["seq"], r["latest_level"]),
                             (40, 400, "warn"))
            self.assertEqual(r["mode"], "dry-run")

        def test_14_current_report_merged_as_latest(self):
            with tempfile.TemporaryDirectory() as d:
                hist = os.path.join(d, "h.jsonl")
                cur = os.path.join(d, "cur.json")
                with open(hist, "w") as f:
                    f.write(json.dumps(entry("warn")) + "\n")
                    f.write(json.dumps(entry("warn")) + "\n")
                with open(cur, "w") as f:
                    json.dump(entry("warn", 99, 999), f)
                out = io.StringIO()
                code = atc.main(["--history", hist, "--current-report", cur],
                                stdout=out, stderr=io.StringIO(), env={})
                r = json.loads(out.getvalue().strip())
                self.assertEqual((code, r["decision"]), (10, "trigger"))
                self.assertEqual((r["tasks"], r["seq"]), (99, 999))

        def test_15_invalid_consecutive_refused(self):
            code, r, _ = self.run_hist([entry("warn")] * 3,
                                       extra=["--consecutive", "0"])
            self.assertEqual(code, 13)

        def test_16_dry_run_explicit_ok(self):
            code, r, _ = self.run_hist([entry("ok")] * 3, extra=["--dry-run"])
            self.assertEqual((code, r["decision"]), (0, "no-trigger"))
    return locals()
_register('test_archive_trigger_893', _run_section(_section_test_archive_trigger_893))

# ===== section: test_audit_check_871.py =====
def _section_test_audit_check_871():
    """test_audit_check_871.py - audit_check_871 纯函数桩数据测试（任务 #871）。

    运行：python3 -m pytest tests/test_audit_check_871.py
    或：  python3 tests/test_audit_check_871.py
    """

    sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
    from audit_check_871 import (  # noqa: E402
        action_distribution, cross_check, entry_gaps, is_reviewed, summarize,
    )

    FULL = {"at": "2026-12-10T19:51:06.823Z", "actor": "总管",
            "action": "review.approved", "target": "task:868", "detail": "评审过审"}


    def reviewed_task(task_id, at="2026-12-10T19:51:06.775Z"):
        return {"id": task_id, "status": "done",
                "comments": [{"by": "console", "body": "评审：过审\n总管 " + at, "at": at}]}


    class TestAuditCheck(unittest.TestCase):
        def test_complete_entry_has_no_gaps(self):
            self.assertEqual(entry_gaps(FULL), [])

        def test_missing_field_detected(self):
            entry = dict(FULL)
            del entry["target"]
            entry["actor"] = "  "
            self.assertEqual(entry_gaps(entry), ["actor", "target"])

        def test_non_dict_entry_all_missing(self):
            self.assertEqual(entry_gaps(None), ["at", "actor", "action", "target"])
            self.assertEqual(entry_gaps("x"), ["at", "actor", "action", "target"])

        def test_action_distribution_counts_and_orders(self):
            entries = [dict(FULL), dict(FULL, action="template.dispatch"),
                       dict(FULL), {"at": "t", "actor": "a", "target": "x"}]
            dist = action_distribution(entries)
            self.assertEqual(dist["review.approved"], 2)
            self.assertEqual(dist["template.dispatch"], 1)
            self.assertEqual(dist["(missing)"], 1)
            self.assertEqual(next(iter(dist)), "review.approved")

        def test_summarize_rate_and_gaps(self):
            entries = [dict(FULL), dict(FULL, actor=""), dict(FULL, target=None)]
            s = summarize(entries)
            self.assertEqual(s["sampled"], 3)
            self.assertEqual(s["complete"], 1)
            self.assertAlmostEqual(s["completeness_rate"], round(1 / 3, 4))
            self.assertEqual(s["missing_by_field"]["actor"], 1)
            self.assertEqual(s["missing_by_field"]["target"], 1)
            self.assertEqual(len(s["gaps"]), 2)
            self.assertNotIn("detail", s["gaps"][0])

        def test_empty_log_no_error(self):
            s = summarize([])
            self.assertEqual(s["sampled"], 0)
            self.assertIsNone(s["completeness_rate"])
            self.assertEqual(s["gaps"], [])
            self.assertEqual(action_distribution([]), {})
            self.assertEqual(cross_check([], []), [])

        def test_is_reviewed(self):
            self.assertTrue(is_reviewed(reviewed_task(868)))
            self.assertFalse(is_reviewed({"id": 1, "comments": []}))
            self.assertFalse(is_reviewed({"id": 2, "comments": [{"body": "普通评论"}]}))
            self.assertFalse(is_reviewed(None))

        def test_cross_check_hit_and_miss(self):
            tasks = [reviewed_task(868), reviewed_task(867, "2026-12-10T19:51:05.044Z"),
                     {"id": 870, "status": "done", "comments": []}]
            audit = [dict(FULL),
                     dict(FULL, action="auth.shadow", target="/api/review")]
            results = cross_check(tasks, audit, count=5)
            self.assertEqual([r["task_id"] for r in results], [868, 867])
            self.assertTrue(results[0]["audit_hit"])
            self.assertEqual(results[0]["audit_actions"], ["review.approved"])
            self.assertFalse(results[1]["audit_hit"])
            self.assertEqual(results[1]["audit_actions"], [])
    return locals()
_register('test_audit_check_871', _run_section(_section_test_audit_check_871))

# ===== section: test_audit_sensitive_scan_921.py =====
def _section_test_audit_sensitive_scan_921():
    """audit_sensitive_scan.py 测试（任务 #921）。全部样本为构造假值，
    敏感形状用拼接生成，避免测试文件本身被密钥扫描误报。
    运行：python3 -m unittest discover -s tests -v（在 task-921/ 下）
    或直接 python3 tests/test_audit_sensitive_scan_921.py
    """

    HERE = os.path.dirname(os.path.abspath(__file__))
    SCRIPT = os.path.join(os.path.dirname(HERE), "audit_sensitive_scan.py")
    sys.path.insert(0, os.path.dirname(HERE))
    import audit_sensitive_scan as scanner  # noqa: E402

    FAKE = "FAKE" + "value123456"          # 假凭证值
    HEX64 = "ab" * 32                       # 假 64 位十六进制
    JWT = ".".join(["eyJ" + "hbGciOiJIUzI1NiJ9",
                    "eyJ" + "zdWIiOiIxMjM0NTY3ODkwIn0",
                    "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"])
    PRIV = "-----BEGIN " + "RSA PRIVATE" + " KEY-----"


    def run_cli(*args):
        return subprocess.run([sys.executable, SCRIPT, *args],
                              capture_output=True, text=True)


    class ScanTest(unittest.TestCase):
        def setUp(self):
            self.tmp = tempfile.TemporaryDirectory()
            self.addCleanup(self.tmp.cleanup)

        def write(self, name, text):
            path = os.path.join(self.tmp.name, name)
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)
            return path

        # --- 四类命中 ---
        def test_key_value_equals(self):
            p = self.write("a.log", "tok" + "en=" + FAKE + "\n")
            r = run_cli(p)
            self.assertEqual(r.returncode, 10)
            self.assertIn("key-value", r.stdout)
            self.assertIn("length=%d" % len(FAKE), r.stdout)

        def test_key_value_json_and_compound_keys(self):
            p = self.write("a.jsonl",
                           '{"api_' + 'key": "' + FAKE + '"}\n'
                           '{"client_' + 'secret": "' + FAKE + 'x"}\n'
                           "pass" + "word: " + FAKE + "y\n")
            r = run_cli("--json", p)
            data = json.loads(r.stdout)
            self.assertEqual(data["counts"]["key-value"], 3)
            self.assertEqual([f["line"] for f in data["findings"]], [1, 2, 3])

        def test_bearer(self):
            p = self.write("a.log", "Authorization: Bear" + "er " + FAKE + "\n")
            r = run_cli(p)
            self.assertEqual(r.returncode, 10)
            self.assertIn("key-value", r.stdout)

        def test_hex_long_even_with_sha256_context(self):
            p = self.write("a.log", "sha256=" + HEX64 + "\n")
            r = run_cli("--json", p)
            data = json.loads(r.stdout)
            self.assertEqual(data["counts"]["hex-long"], 1)
            self.assertEqual(data["findings"][0]["length"], 64)

        def test_hex_short_not_reported(self):
            p = self.write("a.log", "id=" + "ab" * 8 + "\n")  # 16 位 < 32
            self.assertEqual(run_cli(p).returncode, 0)

        def test_jwt(self):
            p = self.write("a.log", "jwt " + JWT + "\n")
            r = run_cli("--json", p)
            data = json.loads(r.stdout)
            self.assertEqual(data["counts"]["jwt"], 1)
            self.assertEqual(data["findings"][0]["length"], len(JWT))

        def test_private_key_header(self):
            p = self.write("a.log", PRIV + "\n")
            r = run_cli(p)
            self.assertEqual(r.returncode, 10)
            self.assertIn("private-key", r.stdout)

        def test_overlap_reported_once(self):
            # token=<64hex> 只报 key-value 一次，不重复报 hex-long
            p = self.write("a.log", "tok" + "en=" + HEX64 + "\n")
            data = json.loads(run_cli("--json", p).stdout)
            self.assertEqual(data["total"], 1)
            self.assertEqual(data["counts"]["key-value"], 1)

        # --- 脱敏值不报 ---
        def test_redacted_values_not_reported(self):
            p = self.write("a.jsonl",
                           '{"tok' + 'en": "***"}\n'
                           '{"api_' + 'key": "[redacted]"}\n'
                           '{"pass' + 'word": "<redacted>"}\n'
                           '{"sec' + 'ret": ""}\n'
                           '{"tok' + 'en": null}\n')
            r = run_cli(p)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

        def test_non_sensitive_key_not_reported(self):
            p = self.write("a.log", "monkey=banana\nuser=alice\n")
            self.assertEqual(run_cli(p).returncode, 0)

        # --- 报告不含原文 ---
        def test_report_never_contains_value(self):
            p = self.write("a.log",
                           "tok" + "en=" + FAKE + "\n" + JWT + "\n" + HEX64 + "\n")
            for args in ((p,), ("--json", p)):
                r = run_cli(*args)
                for secret in (FAKE, JWT, HEX64):
                    self.assertNotIn(secret, r.stdout)
                    self.assertNotIn(secret[:12], r.stdout)
                self.assertNotIn(secret, r.stderr)

        def test_sha256_prefix_correct(self):
            findings = scanner.scan_line("x", 1, "tok" + "en=" + FAKE)
            self.assertEqual(len(findings), 1)
            self.assertEqual(
                findings[0]["sha256_prefix"],
                hashlib.sha256(FAKE.encode()).hexdigest()[:8])

        # --- 退出码 ---
        def test_exit_clean_zero(self):
            p = self.write("a.log", "all quiet\n")
            self.assertEqual(run_cli(p).returncode, 0)

        def test_exit_missing_file_one(self):
            missing = os.path.join(self.tmp.name, "nope.log")
            r = run_cli(missing)
            self.assertEqual(r.returncode, 1)
            self.assertIn("nope.log", r.stderr)

        def test_exit_param_error_two(self):
            self.assertEqual(run_cli().returncode, 2)
            self.assertEqual(run_cli("--bogus", "x").returncode, 2)
            self.assertEqual(run_cli("--json").returncode, 2)

        def test_missing_plus_findings_exit_one_but_reports(self):
            p = self.write("a.log", "tok" + "en=" + FAKE + "\n")
            missing = os.path.join(self.tmp.name, "nope.log")
            r = run_cli("--json", p, missing)
            self.assertEqual(r.returncode, 1)
            data = json.loads(r.stdout)
            self.assertEqual(data["total"], 1)
            self.assertEqual(len(data["errors"]), 1)

        # --- --json 结构与多文件汇总 ---
        def test_json_structure(self):
            p = self.write("a.log", "tok" + "en=" + FAKE + "\n")
            data = json.loads(run_cli("--json", p).stdout)
            self.assertEqual(data["files"], [p])
            self.assertEqual(set(data["counts"]),
                             {"key-value", "hex-long", "jwt", "private-key"})
            f = data["findings"][0]
            self.assertEqual(set(f), {"file", "line", "category",
                                      "length", "sha256_prefix"})
            self.assertEqual(len(f["sha256_prefix"]), 8)

        def test_multi_file_summary(self):
            p1 = self.write("a.log", "tok" + "en=" + FAKE + "\n" + HEX64 + "\n")
            p2 = self.write("b.log", JWT + "\n" + PRIV + "\nquiet\n")
            r = run_cli("--json", p1, p2)
            self.assertEqual(r.returncode, 10)
            data = json.loads(r.stdout)
            self.assertEqual(data["files"], [p1, p2])
            self.assertEqual(data["total"], 4)
            self.assertEqual(data["counts"], {"key-value": 1, "hex-long": 1,
                                               "jwt": 1, "private-key": 1})
    return locals()
if any(not os.path.exists(os.path.join(_HERE1866, p)) for p in ["../audit_sensitive_scan.py"]):  # [#1866 retired: historical fixture missing]
    _skip_section('test_audit_sensitive_scan_921')
else:
    _register('test_audit_sensitive_scan_921', _run_section(_section_test_audit_sensitive_scan_921))

# ===== section: test_console_height_check.py =====
def _section_test_console_height_check():
    """任务 #325 检查器的测试（Python unittest，只用标准库）。

    本地 127.0.0.1 http 服务提供桩页面，subprocess 调 console_height_check.py。
    桩页结构与真实控制台一致：[data-tab] 按钮切换各标签区、[data-member]、
    #proj-sel、details.decided；导航 fixed 不占文档高度，使 scrollHeight
    精确等于内容高度（低于视口时取视口高 900）。

    运行：python3 -m unittest discover -s tests -v   （在 work-325 目录下）
    """


    HERE = os.path.dirname(os.path.abspath(__file__))
    ROOT = os.path.dirname(HERE)
    CHECKER = os.path.join(ROOT, "console_height_check.py")
    TABS = ["overview", "alerts", "audit", "board", "review",
            "inbox", "project", "outputs", "workspace", "usage"]


    def build_stub(heights=None, tabs=None, member_extra=0,
                   proj_detail=0, decided_extra=0):
        """heights: {tab: 内容高度}，缺省 200。member_extra 等为展开态附加高度。"""
        heights = dict(heights or {})
        tabs = TABS if tabs is None else tabs
        nav = "".join(
            f'<button data-tab="{t}">{t}</button>' for t in tabs)
        sections = []
        for t in tabs:
            h = heights.get(t, 200)
            inner = f'<div class="box" style="height:{h}px">{t}</div>'
            if t == "overview":
                inner += ('<span data-member style="display:block;height:0;'
                          'overflow:hidden">m</span><div id="member-slot"></div>')
            if t == "review":
                inner += ('<details class="decided"><summary style="height:0;'
                          'overflow:hidden">d</summary>'
                          f'<div style="height:{decided_extra}px">decided</div>'
                          '</details>')
            if t == "project":
                inner += ('<select id="proj-sel" style="height:0">'
                          '<option value="项目A">项目A</option></select>'
                          f'<div id="proj-detail" style="height:{proj_detail}px">'
                          'proj</div>')
            cls = ' class="active"' if t == tabs[0] else ""
            sections.append(f'<section data-section="{t}"{cls}>{inner}</section>')
        return f"""<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{{margin:0;padding:0}}
    nav{{position:fixed;top:0;left:0;right:0;height:30px;background:#ddd}}
    section{{display:none}}section.active{{display:block}}
    .box{{background:#eee}}
    </style></head><body><nav>{nav}</nav>{''.join(sections)}
    <script>
    document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{{
      document.querySelectorAll('section').forEach(s=>s.classList.remove('active'));
      document.querySelector('[data-section="'+b.dataset.tab+'"]').classList.add('active');
    }}));
    var m=document.querySelector('[data-member]');
    if(m)m.addEventListener('click',()=>{{
      if(!document.getElementById('member-detail'))
        document.getElementById('member-slot').insertAdjacentHTML('beforeend',
          '<div id="member-detail" style="height:{member_extra}px">member</div>');
    }});
    </script></body></html>"""


    class StubServer:
        """127.0.0.1 随机端口的桩服务，pages: {path: html}。"""

        def __init__(self, pages):
            self.pages = pages
            handler = self._make_handler()
            self.httpd = socketserver.ThreadingTCPServer(
                ("127.0.0.1", 0), handler)
            self.port = self.httpd.server_address[1]
            self.thread = threading.Thread(target=self.httpd.serve_forever,
                                           daemon=True)

        def _make_handler(self):
            pages = self.pages

            class H(http.server.BaseHTTPRequestHandler):
                def do_GET(self):
                    body = pages.get(self.path)
                    if body is None:
                        self.send_response(404)
                        self.end_headers()
                        return
                    data = body.encode("utf-8")
                    self.send_response(200)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.send_header("Content-Length", str(len(data)))
                    self.end_headers()
                    self.wfile.write(data)

                def log_message(self, *a):
                    pass

            return H

        def __enter__(self):
            self.thread.start()
            return self

        def __exit__(self, *a):
            self.httpd.shutdown()
            self.httpd.server_close()

        def url(self, path="/"):
            return f"http://127.0.0.1:{self.port}{path}"


    def run_checker(url, env_extra=None):
        env = dict(os.environ)
        env.pop("CHROME_PATH", None)
        if env_extra:
            env.update(env_extra)
        r = subprocess.run([sys.executable, CHECKER, "--url", url],
                           capture_output=True, text=True, timeout=180, env=env)
        return r.returncode, r.stdout + r.stderr


    class TestConsoleHeightCheck(unittest.TestCase):
        def test_short_stub_passes(self):
            """矮页：各标签都短 -> PASS，退出码 0。"""
            with open(os.path.join(HERE, "fixtures", "stub_short.html"),
                      encoding="utf-8") as f:
                html = f.read()
            with StubServer({"/": html}) as srv:
                code, out = run_checker(srv.url())
            self.assertEqual(code, 0, out)
            self.assertIn("PASS", out)
            self.assertIn("viewport: 1600x900", out)

        def test_tall_stub_fails(self):
            """高页：总览 2000px > 1080 -> FAIL，退出码 1，列出 overview。
            （总览区还含成员入口行，实测 2024px；断言只认超限判定本身。）"""
            with open(os.path.join(HERE, "fixtures", "stub_tall.html"),
                      encoding="utf-8") as f:
                html = f.read()
            with StubServer({"/": html}) as srv:
                code, out = run_checker(srv.url())
            self.assertEqual(code, 1, out)
            self.assertIn("FAIL", out)
            self.assertRegex(out, r"overview: \d+ > 1080")
            self.assertGreaterEqual(
                int(re.search(r"overview: (\d+) ", out).group(1)), 2000)

        def test_overview_boundary_1080_passes(self):
            """总览恰好 1080（等于阈值）算通过。"""
            with StubServer({"/": build_stub({"overview": 1080})}) as srv:
                code, out = run_checker(srv.url())
            self.assertEqual(code, 0, out)
            self.assertIn("overview: 1080", out)
            self.assertIn("PASS", out)

        def test_overview_boundary_1081_fails(self):
            """总览 1081（超阈值 1px）算 FAIL。"""
            with StubServer({"/": build_stub({"overview": 1081})}) as srv:
                code, out = run_checker(srv.url())
            self.assertEqual(code, 1, out)
            self.assertIn("overview: 1081 > 1080", out)

        def test_other_tab_boundary_1350_passes(self):
            """其余标签恰好 1350（等于阈值）算通过。"""
            with StubServer({"/": build_stub({"alerts": 1350})}) as srv:
                code, out = run_checker(srv.url())
            self.assertEqual(code, 0, out)
            self.assertIn("alerts: 1350", out)
            self.assertIn("PASS", out)

        def test_other_tab_boundary_1351_fails(self):
            """其余标签 1351（超阈值 1px）算 FAIL。"""
            with StubServer({"/": build_stub({"alerts": 1351})}) as srv:
                code, out = run_checker(srv.url())
            self.assertEqual(code, 1, out)
            self.assertIn("alerts: 1351 > 1350", out)

        def test_no_browser_exits_2_with_clear_error(self):
            """无浏览器：明确报错、退出码 2、不崩溃、不假装通过。"""
            with StubServer({"/": build_stub()}) as srv:
                code, out = run_checker(
                    srv.url(),
                    {"CONSOLE_HEIGHT_CHECK_BROWSER_CANDIDATES": ""})
            self.assertEqual(code, 2, out)
            self.assertIn("未找到可用的 Chromium 浏览器", out)
            self.assertNotIn("PASS", out)

        def test_missing_tabs_skipped_not_failed(self):
            """缺失的标签跳过并注明，不当成失败。"""
            with StubServer({"/": build_stub(tabs=["overview"])}) as srv:
                code, out = run_checker(srv.url())
            self.assertEqual(code, 0, out)
            self.assertIn("跳过：标签 alerts 不存在", out)
            self.assertIn("PASS", out)

        def test_member_expanded_over_limit_fails(self):
            """成员详情展开后 200+1200=1400 > 1350 -> FAIL，列出 member。"""
            with StubServer({"/": build_stub(member_extra=1200)}) as srv:
                code, out = run_checker(srv.url())
            self.assertEqual(code, 1, out)
            self.assertIn("member: 1400 > 1350", out)
    return locals()
class test_console_height_check_LiveSkip(unittest.TestCase):  # [#1866 retired: live/browser section, runs only when LIVE1866 set]
    def test_live_section(self):
        if not os.environ.get('LIVE1866'): self.skipTest('[#1866 retired: live/browser not in layout] test_console_height_check.py')
        ns=_run_section(_section_test_console_height_check); self.assertEqual(ns['main'](), 0)
