#!/usr/bin/env python3
"""Unit tests for alert_push.py: fingerprinting and dedup/prune rules.
No network: tests call fingerprint() and the state-file helpers only,
and monkeypatch fetch_alerts/fetch_silences for check()/mark_sent().
Run: python3 -m unittest discover -s tests -v
"""
import contextlib
import io
import json
import os
import sys
import tempfile
import unittest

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


if __name__ == "__main__":
    unittest.main()
