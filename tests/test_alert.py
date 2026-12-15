#!/usr/bin/env python3
"""tests/test_alert.py - alert 模块合并测试（任务 #1712）。

按 #1680 test consolidation 合并计划第一批两件组：共享区 tests/ 中
alert 相关 2 件（test_alert_push.py / test_alert_watchdog.py）
合并为一个模块文件候选，只出候选、不删原件、不合入。原文件名作
节名保追溯；测试类名、方法名与断言原文不变；两件均为 unittest
框架型、无脚本型 check 项，无需转框架（本轮 AST 实查）；
顶层符号无同名冲突（AST 核对），辅助原名保留；导入合并一份。

分组（编码纪律卡第十二章单体/结合/系统）：
- 单体组：alert_push 指纹判定（fingerprint 纯函数）。
- 结合组：alert_push 去重/清理与 console 指纹 check/mark-sent
  状态文件接缝；alert_watchdog 队列去重、已发同步与复发
  （run_cycle + 假 check 结果 + 临时状态目录）。
- 系统组：alert_watchdog dry-run 与 check 失败退出
  （整轮 run_cycle 行为，仍为假 check、非现网，明说）。

检查项对账：合并前 2 件共 26 例（15+11）、断言调用 69 处
（27+42，AST 静态计数）；合并后同数（报告附实测）。

运行：python3 -m unittest discover -s tests -v
（alert_push.py / alert_watchdog.py 须在仓库根。不联网。）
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
import alert_watchdog


# 辅助（原 test_alert_push.py / test_alert_watchdog.py）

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


def alert(fp, **kw):
    a = {"fingerprint": fp, "level": "critical", "kind": "member-silent",
         "agent": "t6-stall-test", "title": "member silent"}
    a.update(kw)
    return a


# =====================================================================
# 单体组（unit）：指纹纯判定，不联网。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_alert_push.py（指纹部分）
# member 静默、task 告警含 task id、console 指纹原样/回退。
# ---------------------------------------------------------------------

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

# =====================================================================
# 结合组（integration）：状态文件与 run_cycle 接缝。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_alert_push.py（去重与 console 指纹部分）
# 清理后可重发、活跃告警保持已发、console 指纹 check/mark-sent、静默用量行。
# ---------------------------------------------------------------------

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

# ---------------------------------------------------------------------
# 节：test_alert_watchdog.py（队列与同步部分）
# 新告警建队触发、同指纹去重、已发同步、复发新一轮。
# ---------------------------------------------------------------------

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

# =====================================================================
# 系统组（system）：整轮 run_cycle dry-run/失败（假 check，非现网）。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_alert_watchdog.py（dry-run 与失败部分）
# dry-run 打印 pending=0 且不写状态、check 失败非零退出。
# ---------------------------------------------------------------------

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
