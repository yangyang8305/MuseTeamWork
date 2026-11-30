#!/usr/bin/env python3
"""Unit tests for alert_push.py: fingerprinting and dedup/prune rules.
No network: tests call fingerprint() and the state-file helpers only.
Run: python3 -m unittest discover -s tests -v
"""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import alert_push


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


class DedupPruneTests(unittest.TestCase):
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


if __name__ == "__main__":
    unittest.main()
