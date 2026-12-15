#!/usr/bin/env python3
"""tests/test_round_check2.py - round_check2.py 的离线测试。

桩中转/桩服务：FakeTransport 按 URL 返回预设 JSON，不触网、不读真实
凭证。跑法：python3 tests/test_round_check2.py（仓库根目录）。
"""
import io
import json
import os
import socket
import sys
import tempfile
import threading
import unittest
from unittest import mock
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import round_check2 as rc

TZ = ZoneInfo("Asia/Tokyo")


def asof(hours_ago, now=None):
    now = now or datetime.now(TZ)
    return (now - timedelta(hours=hours_ago)).strftime("%Y-%m-%d %H:%M 自查")


class FakeTransport:
    """按 URL/方法返回预设数据；未预设的按 fail 模式抛错。"""

    def __init__(self, routes=None, mcp_tasks=None, tcp=None):
        self.routes = routes or {}
        self.mcp_tasks = mcp_tasks if mcp_tasks is not None else []
        self.tcp = tcp or {}
        self.calls = []

    def get_json(self, url, headers=None):
        self.calls.append(("GET", url))
        for needle, payload in self.routes.items():
            if needle in url:
                if isinstance(payload, Exception):
                    raise payload
                if isinstance(payload, list):
                    # 队列式桩：每次调用依次取一个，取完后重复最后一个，
                    # 供同一 URL 多次读数不同（如竞态检查）的用例使用。
                    item = payload.pop(0) if len(payload) > 1 else payload[0]
                    if isinstance(item, Exception):
                        raise item
                    return json.loads(json.dumps(item))
                return json.loads(json.dumps(payload))
        raise rc.CannotRun(f"桩未覆盖 URL: {url}")

    def mcp(self, base_url, name, args, key, token):
        self.calls.append(("MCP", name))
        if name == "bus_list_tasks":
            return {"tasks": json.loads(json.dumps(self.mcp_tasks))}
        raise rc.CannotRun(f"桩未覆盖 MCP: {name}")

    def tcp_connect(self, host, port):
        self.calls.append(("TCP", host, port))
        return self.tcp.get(port, (True, 3))


def healthy_routes(now=None):
    return {
        "/api/events": {"headSeq": 3084, "events": [
            {"seq": 3083, "type": "task.complete", "actor": "worker-02",
             "at": "2026-12-04T08:57:05.595Z", "summary": "task #486 completed"},
            {"seq": 3084, "type": "task.comment", "actor": "console",
             "at": "2026-12-04T09:00:40.252Z",
             "summary": "console commented on task #486"}]},
        "/api/state": {"seq": 3084, "usage": {"members": [
            {"name": "worker-01", "asof": asof(0.25, now)},
            {"name": "worker-02", "asof": asof(0.5, now)}]}},
        "/api/alerts/silence": {"silences": []},
        "/api/alerts": {"now": "2026-12-04T09:01:38.007Z", "count": 2,
                        "critical": 0, "warning": 2, "alerts": [
                            {"level": "warning", "kind": "usage-near",
                             "agent": "worker-02",
                             "title": "成员 worker-02 本周用量 71%"}]},
        "/api/review": {"pending": [], "decided": [],
                        "counts": {"pending": 0, "approved": 422,
                                   "rejected": 5}},
        "/api/auto-reassign": {"enabled": True, "history": [
            {"at": asof(1, now), "taskId": 490, "from": "worker-02",
             "to": "worker-01", "newTaskId": 493,
             "outcome": "reassigned"},
            {"at": asof(25, now), "taskId": 488, "from": "worker-02",
             "to": "worker-01", "newTaskId": None,
             "outcome": "failed", "step": "cancel"}]},
        "__round_check_probe__": {"_http_status": 404,
                                  "error": "not found"},
    }


def healthy_tasks():
    return [
        {"id": 485, "status": "claimed"},
        {"id": 486, "status": "done"},
        {"id": 484, "status": "claimed"},
        {"id": 1, "status": "done"},
        {"id": 2, "status": "cancelled"},
    ]


def make_checker(routes=None, tasks=None, tcp=None, usage_file=None):
    t = FakeTransport(routes=routes, mcp_tasks=tasks, tcp=tcp)
    return rc.Checker(t, "http://bus:8377", "http://console:8380",
                      "http://ws:8378", "KEY", "TOK", "WS-TOK",
                      usage_file=usage_file)


def tunnel_tmpdir(tunnel=True, askpass=True, askpass_mode=0o700):
    """#544 第 9 项桩：临时目录里按需放 tunnel.py / askpass.sh。"""
    td = tempfile.TemporaryDirectory()
    if tunnel:
        open(os.path.join(td.name, "tunnel.py"), "w").close()
    if askpass:
        path = os.path.join(td.name, "askpass.sh")
        open(path, "w").close()
        os.chmod(path, askpass_mode)
    return td


class TestBus(unittest.TestCase):
    def test_bus_ok(self):
        ok, d = make_checker(healthy_routes()).check_bus()
        self.assertTrue(ok)
        self.assertEqual(d["headSeq"], 3084)
        self.assertEqual(d["events"], 2)
        self.assertEqual(d["latest_seq"], 3084)

    def test_bus_missing_headseq_fails(self):
        routes = healthy_routes()
        routes["/api/events"] = {"events": []}
        ok, d = make_checker(routes).check_bus()
        self.assertFalse(ok)

    def test_bus_unreachable_fails(self):
        t = FakeTransport(routes={})
        c = rc.Checker(t, "http://bus:8377", "http://console:8380",
                       "http://ws:8378", "KEY", "TOK", "WS-TOK")
        ok, d = c.check_bus()
        self.assertFalse(ok)
        self.assertIn("error", d)


class TestTasks(unittest.TestCase):
    def test_task_counts(self):
        ok, d = make_checker(healthy_routes(),
                             tasks=healthy_tasks()).check_tasks()
        self.assertTrue(ok)
        self.assertEqual(d["open"], 2)
        self.assertEqual(d["done"], 2)
        self.assertEqual(d["cancelled"], 1)
        self.assertEqual(d["total"], 5)


class TestServices(unittest.TestCase):
    def test_all_up(self):
        c = make_checker(healthy_routes(), tasks=healthy_tasks(),
                         tcp={8377: (True, 5), 8378: (True, 4),
                              8380: (True, 6)})
        ok, d = c.check_services()
        self.assertTrue(ok, d)
        self.assertEqual(d["ghostbus_port"], "8377:open")
        self.assertEqual(d["fleet-ws_http"], 404)
        self.assertEqual(d["fleet-console_http"], 200)
        self.assertEqual(d["ssh"], "skipped")

    def test_port_closed_fails(self):
        c = make_checker(healthy_routes(), tasks=healthy_tasks(),
                         tcp={8377: (True, 5), 8378: (False, 9),
                              8380: (True, 6)})
        ok, d = c.check_services()
        self.assertFalse(ok)
        self.assertEqual(d["fleet-ws_port"], "8378:closed")

    def test_http_status_mismatch_fails(self):
        routes = healthy_routes()
        routes["__round_check_probe__"] = {"_http_status": 200}
        c = make_checker(routes, tasks=healthy_tasks())
        ok, d = c.check_services()
        self.assertFalse(ok)
        self.assertEqual(d["fleet-ws_http"], 200)


class TestUsage(unittest.TestCase):
    def test_fresh_passes(self):
        ok, d = make_checker(healthy_routes()).check_usage()
        self.assertTrue(ok, d)
        self.assertEqual(d["members"], 2)
        self.assertEqual(d["stale"], [])

    def test_stale_asof_fails(self):
        # 验收造红：假台账里一个成员 asof 超 1 小时（主人 2026-12-15 令）。
        data = {"members": [
            {"name": "worker-01", "asof": asof(0.25)},
            {"name": "worker-02", "asof": asof(2)}]}
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False) as f:
            json.dump(data, f)
            path = f.name
        try:
            ok, d = make_checker(healthy_routes(),
                                 usage_file=path).check_usage()
        finally:
            os.unlink(path)
        self.assertFalse(ok)
        self.assertEqual(d["stale"], ["worker-02"])

    def test_unparseable_asof_is_stale(self):
        data = {"members": [{"name": "worker-01", "asof": "未知"}]}
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False) as f:
            json.dump(data, f)
            path = f.name
        try:
            ok, d = make_checker(healthy_routes(),
                                 usage_file=path).check_usage()
        finally:
            os.unlink(path)
        self.assertFalse(ok)
        self.assertEqual(d["stale"], ["worker-01"])

    def test_parse_asof_formats(self):
        now = datetime(2026, 12, 4, 17, 12, tzinfo=TZ)
        self.assertIsNotNone(rc.parse_asof("2026-12-04 14:12 自查"))
        self.assertIsNotNone(rc.parse_asof("2026-12-02T11:51:38.499Z"))
        self.assertIsNone(rc.parse_asof("未知"))
        rep = rc.freshness_report(
            {"members": [{"name": "a", "asof": "2026-12-04 16:12 自查"}]},
            now=now)
        self.assertEqual(rep["stale_members"], [])
        rep = rc.freshness_report(
            {"members": [{"name": "a", "asof": "2026-12-03 16:11 自查"}]},
            now=now)
        self.assertEqual(rep["stale_members"], ["a"])


class TestAlerts(unittest.TestCase):
    def test_no_pending_critical_passes(self):
        ok, d = make_checker(healthy_routes()).check_alerts()
        self.assertTrue(ok, d)
        self.assertEqual(d["pending_critical"], 0)
        self.assertEqual(d["alerts_total"], 2)

    def test_pending_critical_fails(self):
        routes = healthy_routes()
        routes["/api/alerts"] = {"now": "2026-12-04T09:01:38.007Z",
                                 "count": 1, "critical": 1, "warning": 0,
                                 "alerts": [
                                     {"level": "critical",
                                      "kind": "member-silent",
                                      "agent": "worker-01",
                                      "title": "成员 worker-01 超 40 分钟无动静"}]}
        ok, d = make_checker(routes).check_alerts()
        self.assertFalse(ok)
        self.assertEqual(d["pending_critical"], 1)
        self.assertEqual(d["pending"],
                         ["critical:member-silent:worker-01"])

    def test_silenced_critical_not_pending(self):
        routes = healthy_routes()
        routes["/api/alerts"] = {"now": "2026-12-04T09:01:38.007Z",
                                 "count": 1, "critical": 1, "warning": 0,
                                 "alerts": [
                                     {"level": "critical",
                                      "kind": "member-silent",
                                      "agent": "worker-01",
                                      "title": "成员 worker-01 超 40 分钟无动静"}]}
        routes["/api/alerts/silence"] = {"silences": [
            {"kind": "member-silent", "agent": "worker-01",
             "until": "2999-01-01T00:00:00Z"}]}
        ok, d = make_checker(routes).check_alerts()
        self.assertTrue(ok, d)
        self.assertEqual(d["pending_critical"], 0)
        self.assertEqual(d["silenced_critical"], 1)

    def test_fingerprint_matches_alert_push(self):
        self.assertEqual(
            rc.alert_fingerprint({"level": "critical", "kind": "task-stuck",
                                  "agent": "worker-02",
                                  "title": "任务 #485 卡住"}),
            "critical:task-stuck:worker-02:485")
        self.assertEqual(
            rc.alert_fingerprint({"level": "warning", "kind": "usage-near",
                                  "agent": "worker-02", "title": "用量 71%"}),
            "warning:usage-near:worker-02")

    def test_console_fingerprint_hits_sent_not_pending(self):
        fingerprint = "critical:usage-line:worker-02:81"
        alerts = {"alerts": [
            {"level": "critical", "kind": "usage-line",
             "agent": "worker-02", "title": "成员 worker-02 用量越线",
             "fingerprint": fingerprint}]}
        sent = {"sent": {fingerprint: {"at": "2026-12-05T07:00:00Z"}}}
        pending, critical, silenced = rc.pending_critical(
            alerts, {"silences": []}, sent)
        self.assertEqual(pending, [])
        self.assertEqual([a["fingerprint"] for a in critical], [fingerprint])
        self.assertEqual(silenced, [])

    def test_missing_fingerprint_falls_back_and_hits_sent(self):
        alerts = {"alerts": [
            {"level": "critical", "kind": "task-stuck",
             "agent": "worker-02", "title": "任务 #485 卡住"}]}
        sent = {"sent": {"critical:task-stuck:worker-02:485": {}}}
        pending, critical, silenced = rc.pending_critical(
            alerts, {"silences": []}, sent)
        self.assertEqual(pending, [])
        self.assertEqual([a["fingerprint"] for a in critical],
                         ["critical:task-stuck:worker-02:485"])
        self.assertEqual(silenced, [])

    def test_empty_fingerprint_falls_back(self):
        self.assertEqual(
            rc.alert_fingerprint({"level": "critical", "kind": "task-stuck",
                                  "agent": "worker-02",
                                  "title": "任务 #485 卡住",
                                  "fingerprint": ""}),
            "critical:task-stuck:worker-02:485")

    def test_new_fingerprint_pending_when_state_has_only_old_key(self):
        fingerprint = "critical:usage-line:worker-02:81"
        alerts = {"alerts": [
            {"level": "critical", "kind": "usage-line",
             "agent": "worker-02", "title": "成员 worker-02 用量越线",
             "fingerprint": fingerprint}]}
        sent = {"sent": {"critical:usage-line:worker-02": {}}}
        pending, critical, silenced = rc.pending_critical(
            alerts, {"silences": []}, sent)
        self.assertEqual([a["fingerprint"] for a in pending], [fingerprint])
        self.assertEqual([a["fingerprint"] for a in critical], [fingerprint])
        self.assertEqual(silenced, [])


class TestSeqMatch(unittest.TestCase):
    def test_match_passes(self):
        ok, d = make_checker(healthy_routes()).check_seq_match()
        self.assertTrue(ok)
        self.assertEqual(d["diff"], 0)

    def test_mismatch_fails(self):
        routes = healthy_routes()
        routes["/api/state"] = dict(routes["/api/state"], seq=3080)
        ok, d = make_checker(routes).check_seq_match()
        self.assertFalse(ok)
        self.assertEqual(d["diff"], 4)

    def test_new_events_mid_check_passes(self):
        # 检查中途新增事件：before=3084，控制台读到 3086，
        # after=3087，seq 落在 [before, after] 内即 PASS。
        routes = healthy_routes()
        routes["/api/events"] = [
            dict(routes["/api/events"], headSeq=3084),
            dict(routes["/api/events"], headSeq=3087),
        ]
        routes["/api/state"] = dict(routes["/api/state"], seq=3086)
        checker = make_checker(routes)
        ok, d = checker.check_seq_match()
        self.assertTrue(ok)
        self.assertEqual(d["bus_headSeq"], 3087)
        self.assertEqual(d["console_seq"], 3086)
        self.assertEqual(d["diff"], 1)
        # 读序：中转 headSeq → 控制台 seq → 中转 headSeq。
        self.assertEqual(
            [url.split("?")[0].rsplit("/", 1)[-1]
             for _method, url in checker.t.calls],
            ["events", "state", "events"])

    def test_console_lagging_fails(self):
        # 控制台滞后：seq=3080 低于 before=3084，即使 after 已涨到
        # 3087 也判 FAIL。
        routes = healthy_routes()
        routes["/api/events"] = [
            dict(routes["/api/events"], headSeq=3084),
            dict(routes["/api/events"], headSeq=3087),
        ]
        routes["/api/state"] = dict(routes["/api/state"], seq=3080)
        ok, d = make_checker(routes).check_seq_match()
        self.assertFalse(ok)
        self.assertEqual(d["bus_headSeq"], 3087)
        self.assertEqual(d["console_seq"], 3080)
        self.assertEqual(d["diff"], 7)

    def test_console_ahead_fails(self):
        # 控制台超前：seq=3090 高于 after=3087，判 FAIL。
        routes = healthy_routes()
        routes["/api/events"] = [
            dict(routes["/api/events"], headSeq=3084),
            dict(routes["/api/events"], headSeq=3087),
        ]
        routes["/api/state"] = dict(routes["/api/state"], seq=3090)
        ok, d = make_checker(routes).check_seq_match()
        self.assertFalse(ok)
        self.assertEqual(d["bus_headSeq"], 3087)
        self.assertEqual(d["console_seq"], 3090)
        self.assertEqual(d["diff"], -3)


class TestReview(unittest.TestCase):
    def test_review_counts(self):
        ok, d = make_checker(healthy_routes()).check_review()
        self.assertTrue(ok)
        self.assertEqual(d["review_pending"], 0)
        self.assertEqual(d["alerts_total"], 2)
        self.assertEqual(d["alerts_critical"], 0)
        self.assertEqual(d["alerts_warning"], 2)


class TestRunAll(unittest.TestCase):
    def test_all_pass_exit_zero(self):
        c = make_checker(healthy_routes(), tasks=healthy_tasks())
        with tunnel_tmpdir() as td, mock.patch.dict(
                os.environ, {"FLEET_TMPDIR": td}):
            results = rc.run_all(c)
        self.assertEqual(len(results), 10)
        self.assertTrue(all(r["ok"] for r in results))

    def test_one_fail_makes_exit_one(self):
        routes = healthy_routes()
        routes["/api/state"] = dict(routes["/api/state"], seq=1)
        c = make_checker(routes, tasks=healthy_tasks())
        with tunnel_tmpdir() as td, mock.patch.dict(
                os.environ, {"FLEET_TMPDIR": td}):
            results = rc.run_all(c)
        failed = [r for r in results if not r["ok"]]
        self.assertEqual([r["num"] for r in failed], ["⑥"])
        self.assertEqual(len(results), 10)


class TestAutoReassign(unittest.TestCase):
    """#495/#540 第 8 项：最近 24 小时内改派 failed 且无替代、或
    alert-only 且任务未完成/无替代，判 FAIL。"""

    def _routes(self, history):
        routes = healthy_routes()
        routes["/api/auto-reassign"] = {"enabled": True, "history": history}
        return routes

    def _entry(self, task_id, hours_ago, outcome="failed",
               new_task_id=None):
        now = datetime.now(timezone.utc)
        at = (now - timedelta(hours=hours_ago)).strftime(
            "%Y-%m-%dT%H:%M:%SZ")
        return {"at": at, "taskId": task_id, "from": "worker-02",
                "to": "worker-01", "newTaskId": new_task_id,
                "outcome": outcome}

    def test_recent_failed_no_replacement_fails(self):
        routes = self._routes([self._entry(488, 1)])
        ok, d = make_checker(routes).check_auto_reassign()
        self.assertFalse(ok)
        self.assertEqual(d["failed_no_replacement"], 1)
        self.assertIn("#488@", d["failed_tasks"])

    def test_old_failed_no_replacement_passes(self):
        routes = self._routes([self._entry(488, 25)])
        ok, d = make_checker(routes).check_auto_reassign()
        self.assertTrue(ok, d)
        self.assertEqual(d["failed_no_replacement"], 0)

    def test_successful_reassign_passes(self):
        routes = self._routes(
            [self._entry(490, 1, outcome="reassigned", new_task_id=493)])
        ok, d = make_checker(routes).check_auto_reassign()
        self.assertTrue(ok, d)
        self.assertEqual(d["failed_no_replacement"], 0)

    def test_failed_with_replacement_passes(self):
        routes = self._routes(
            [self._entry(488, 1, outcome="failed", new_task_id=493)])
        ok, d = make_checker(routes).check_auto_reassign()
        self.assertTrue(ok, d)
        self.assertEqual(d["failed_no_replacement"], 0)

    def _task(self, task_id, title, frm, hours_ago, status="done"):
        now = datetime.now(timezone.utc)
        created = (now - timedelta(hours=hours_ago)).strftime(
            "%Y-%m-%dT%H:%M:%SZ")
        return {"id": task_id, "title": title, "from": frm,
                "status": status, "createdAt": created}

    def test_failed_with_console_replacement_passes(self):
        # #503 失败 1 小时前；#504 由 console 在失败后建出、同标题 → PASS
        routes = self._routes([self._entry(503, 1)])
        tasks = [self._task(503, "tests合跑计数口径固定", "chovy", 3),
                 self._task(504, "tests合跑计数口径固定", "console", 0.5)]
        ok, d = make_checker(routes, tasks=tasks).check_auto_reassign()
        self.assertTrue(ok, d)
        self.assertEqual(d["failed_no_replacement"], 0)
        self.assertEqual(d["replaced"], 1)

    def test_failed_without_console_replacement_fails(self):
        # #488 失败 1 小时前；#489 是人工补发（from 非 console 且标题不同）
        # → 不是 console 替代，仍判 FAIL
        routes = self._routes([self._entry(488, 1)])
        tasks = [self._task(488, "round_check2 修复", "chovy", 3),
                 self._task(489, "round_check2 修复接续", "chovy", 0.5)]
        ok, d = make_checker(routes, tasks=tasks).check_auto_reassign()
        self.assertFalse(ok)
        self.assertEqual(d["failed_no_replacement"], 1)
        self.assertIn("#488@", d["failed_tasks"])

    def test_failed_over_24h_passes(self):
        # 24 小时外的失败记录不判红（即使表里有 console 同标题任务）
        routes = self._routes([self._entry(488, 25)])
        tasks = [self._task(488, "round_check2 修复", "chovy", 30),
                 self._task(489, "round_check2 修复", "console", 24.5)]
        ok, d = make_checker(routes, tasks=tasks).check_auto_reassign()
        self.assertTrue(ok, d)
        self.assertEqual(d["failed_no_replacement"], 0)

    def test_successful_reassign_with_tasks_passes(self):
        # 成功改派（outcome=reassigned）不判红
        routes = self._routes(
            [self._entry(490, 1, outcome="reassigned", new_task_id=493)])
        tasks = [self._task(490, "旧任务", "worker-02", 3),
                 self._task(493, "旧任务", "console", 0.5)]
        ok, d = make_checker(routes, tasks=tasks).check_auto_reassign()
        self.assertTrue(ok, d)
        self.assertEqual(d["failed_no_replacement"], 0)

    def test_console_unreachable_with_tasks_fails(self):
        # 控制台 /api/auto-reassign 不可达判 FAIL
        routes = healthy_routes()
        del routes["/api/auto-reassign"]
        tasks = [self._task(488, "round_check2 修复", "chovy", 3)]
        ok, d = make_checker(routes, tasks=tasks).check_auto_reassign()
        self.assertFalse(ok)
        self.assertIn("/api/auto-reassign", d["error"])

    def test_empty_history_passes(self):
        routes = self._routes([])
        ok, d = make_checker(routes).check_auto_reassign()
        self.assertTrue(ok, d)
        self.assertEqual(d["failed_no_replacement"], 0)
        self.assertEqual(d["history_total"], 0)

    def test_console_unreachable_fails(self):
        routes = healthy_routes()
        del routes["/api/auto-reassign"]
        ok, d = make_checker(routes).check_auto_reassign()
        self.assertFalse(ok)
        self.assertIn("/api/auto-reassign", d["error"])

    def test_http_error_response_fails(self):
        # 采用并行轮次重做版的新行为：控制台回 HTTP 非 200 时判 FAIL，
        # 不再把错误响应当成空 history 静默放行（旧版该形状会误判 PASS）。
        routes = self._routes([self._entry(488, 1)])
        routes["/api/auto-reassign"] = {
            "_http_status": 500, "history": [self._entry(488, 1)]}
        ok, d = make_checker(routes).check_auto_reassign()
        self.assertFalse(ok)
        self.assertIn("不可达", d["error"])

    def test_alert_only_task_still_open_fails(self):
        # #540：alert-only 1 小时前、任务仍 claimed（卡住无人接手）→ FAIL
        routes = self._routes(
            [self._entry(537, 1, outcome="alert-only")])
        tasks = [self._task(537, "模板验收：算 17 加 25", "console", 3,
                            status="claimed")]
        ok, d = make_checker(routes, tasks=tasks).check_auto_reassign()
        self.assertFalse(ok)
        self.assertEqual(d["alert_only_no_replacement"], 1)
        self.assertIn("#537@", d["alert_only_tasks"])

    def test_alert_only_task_queued_fails(self):
        routes = self._routes(
            [self._entry(537, 1, outcome="alert-only")])
        tasks = [self._task(537, "模板验收：算 17 加 25", "console", 3,
                            status="queued")]
        ok, d = make_checker(routes, tasks=tasks).check_auto_reassign()
        self.assertFalse(ok)
        self.assertEqual(d["alert_only_no_replacement"], 1)
        self.assertIn("#537@", d["alert_only_tasks"])

    def test_alert_only_task_done_passes(self):
        # alert-only 后任务由原成员自己完成 → 不判红
        routes = self._routes(
            [self._entry(537, 1, outcome="alert-only")])
        tasks = [self._task(537, "模板验收：算 17 加 25", "console", 3,
                            status="done")]
        ok, d = make_checker(routes, tasks=tasks).check_auto_reassign()
        self.assertTrue(ok, d)
        self.assertEqual(d["alert_only_no_replacement"], 0)

    def test_alert_only_cancelled_with_replacement_passes(self):
        # 已取消且 console 在告警后建出同标题替代 → PASS
        routes = self._routes(
            [self._entry(537, 1, outcome="alert-only")])
        tasks = [self._task(537, "模板验收：算 17 加 25", "console", 3,
                            status="cancelled"),
                 self._task(538, "模板验收：算 17 加 25", "console", 0.5)]
        ok, d = make_checker(routes, tasks=tasks).check_auto_reassign()
        self.assertTrue(ok, d)
        self.assertEqual(d["alert_only_no_replacement"], 0)
        self.assertEqual(d["replaced"], 1)

    def test_alert_only_cancelled_without_replacement_fails(self):
        routes = self._routes(
            [self._entry(537, 1, outcome="alert-only")])
        tasks = [self._task(537, "模板验收：算 17 加 25", "console", 3,
                            status="cancelled")]
        ok, d = make_checker(routes, tasks=tasks).check_auto_reassign()
        self.assertFalse(ok)
        self.assertEqual(d["alert_only_no_replacement"], 1)
        self.assertIn("#537@", d["alert_only_tasks"])

    def test_alert_only_over_24h_passes(self):
        # 24 小时外的 alert-only 不判红（即使任务仍 open）
        routes = self._routes(
            [self._entry(537, 25, outcome="alert-only")])
        tasks = [self._task(537, "模板验收：算 17 加 25", "console", 30,
                            status="claimed")]
        ok, d = make_checker(routes, tasks=tasks).check_auto_reassign()
        self.assertTrue(ok, d)
        self.assertEqual(d["alert_only_no_replacement"], 0)

    def test_alert_only_console_unreachable_fails(self):
        # 控制台 /api/auto-reassign 不可达判 FAIL（alert-only 场景同款）
        routes = healthy_routes()
        del routes["/api/auto-reassign"]
        tasks = [self._task(537, "模板验收：算 17 加 25", "console", 3,
                            status="claimed")]
        ok, d = make_checker(routes, tasks=tasks).check_auto_reassign()
        self.assertFalse(ok)
        self.assertIn("/api/auto-reassign", d["error"])

    def test_run_all_reports_item_8_failure(self):
        routes = self._routes([self._entry(488, 1)])
        c = make_checker(routes, tasks=healthy_tasks())
        with tunnel_tmpdir() as td, mock.patch.dict(
                os.environ, {"FLEET_TMPDIR": td}):
            results = rc.run_all(c)
        self.assertEqual(len(results), 10)
        failed = [r for r in results if not r["ok"]]
        self.assertEqual([r["num"] for r in failed], ["⑧"])


class TestTunnelFiles(unittest.TestCase):
    """#544 第 9 项：本地隧道文件在位——$FLEET_TMPDIR（默认 /tmp）下
    tunnel.py 与 askpass.sh 须存在，askpass.sh 权限须为 700。"""

    def _check(self, td):
        with mock.patch.dict(os.environ, {"FLEET_TMPDIR": td}):
            return make_checker().check_tunnel_files()

    def test_both_present_passes(self):
        with tunnel_tmpdir() as td:
            ok, d = self._check(td)
        self.assertTrue(ok)
        self.assertEqual(d["tunnel.py"], "present")
        self.assertEqual(d["askpass.sh"], "present")
        self.assertEqual(d["askpass_mode"], "700")

    def test_tunnel_missing_fails(self):
        with tunnel_tmpdir(tunnel=False) as td:
            ok, d = self._check(td)
        self.assertFalse(ok)
        self.assertEqual(d["tunnel.py"], "missing")
        self.assertIn("tunnel.py", d["problems"])
        self.assertIn("ensure_tunnel.sh", d["hint"])

    def test_askpass_missing_fails(self):
        with tunnel_tmpdir(askpass=False) as td:
            ok, d = self._check(td)
        self.assertFalse(ok)
        self.assertEqual(d["askpass.sh"], "missing")
        self.assertIn("askpass.sh", d["problems"])
        self.assertIn("ensure_tunnel.sh", d["hint"])

    def test_askpass_wrong_mode_fails(self):
        with tunnel_tmpdir(askpass_mode=0o644) as td:
            ok, d = self._check(td)
        self.assertFalse(ok)
        self.assertEqual(d["askpass_mode"], "644")
        self.assertIn("644", d["problems"])
        self.assertIn("700", d["problems"])
        self.assertIn("ensure_tunnel.sh", d["hint"])

    def test_fleet_tmpdir_override_effective(self):
        with tunnel_tmpdir() as full, tunnel_tmpdir(
                tunnel=False, askpass=False) as empty:
            ok_full, d_full = self._check(full)
            ok_empty, d_empty = self._check(empty)
        self.assertTrue(ok_full)
        self.assertEqual(d_full["tmpdir"], full)
        self.assertFalse(ok_empty)
        self.assertEqual(d_empty["tmpdir"], empty)
        self.assertIn("tunnel.py", d_empty["problems"])
        self.assertIn("askpass.sh", d_empty["problems"])

    def test_run_all_reports_item_9_failure(self):
        c = make_checker(healthy_routes(), tasks=healthy_tasks())
        with tunnel_tmpdir(tunnel=False, askpass=False) as td, \
                mock.patch.dict(os.environ, {"FLEET_TMPDIR": td}):
            results = rc.run_all(c)
        self.assertEqual(len(results), 10)
        failed = [r for r in results if not r["ok"]]
        self.assertEqual([r["num"] for r in failed], ["⑨"])


class TestSshKeyFlag(unittest.TestCase):
    """#495：-i 回归——总管 -i 补丁保留：有密钥文件时 ssh 命令含 -i
    与密钥路径，无密钥文件时不含 -i。"""

    def _ssh_cmd(self, key_exists):
        fake_run = mock.Mock()
        fake_run.return_value = mock.Mock(
            returncode=0, stdout="active active active\n", stderr="")
        with mock.patch.dict(os.environ,
                             {"FLEET_A7A_SSH_USER": "radxa"}), \
                mock.patch("os.path.exists",
                           return_value=key_exists), \
                mock.patch.object(rc.subprocess, "run", fake_run):
            c = make_checker(healthy_routes())
            detail = c._ssh_service_status()
        self.assertEqual(detail["ssh"], "ok")
        return fake_run.call_args[0][0]

    def test_ssh_includes_i_with_key_path_when_key_exists(self):
        cmd = self._ssh_cmd(key_exists=True)
        self.assertIn("-i", cmd)
        key_arg = cmd[cmd.index("-i") + 1]
        self.assertTrue(key_arg.endswith(".ssh/id_ed25519"), key_arg)

    def test_ssh_omits_i_when_key_missing(self):
        cmd = self._ssh_cmd(key_exists=False)
        self.assertNotIn("-i", cmd)


class TestProxy(unittest.TestCase):
    def test_tunnel_proxy_port_3130(self):
        old = os.environ.get("HTTPS_PROXY")
        os.environ["HTTPS_PROXY"] = (
            "http://user:pass@hatch-egress-proxy:3128")
        try:
            # 3130 组网口不需 egress 凭证：只取 host，userinfo 须剥离
            # （2026-12-09 22:49 轮定位：urllib 把 userinfo 转成
            # Proxy-Authorization 头，凭证轮换过期后请求被拒）。
            self.assertEqual(rc.tunnel_proxy(),
                             "http://hatch-egress-proxy:3130")
        finally:
            if old is None:
                del os.environ["HTTPS_PROXY"]
            else:
                os.environ["HTTPS_PROXY"] = old

    def test_tunnel_proxy_strips_userinfo_other_port(self):
        old = os.environ.get("HTTPS_PROXY")
        os.environ["HTTPS_PROXY"] = (
            "http://u:p@hatch-egress-proxy:3129")
        try:
            self.assertEqual(rc.tunnel_proxy(),
                             "http://hatch-egress-proxy:3130")
        finally:
            if old is None:
                del os.environ["HTTPS_PROXY"]
            else:
                os.environ["HTTPS_PROXY"] = old

    def test_no_proxy_returns_none(self):
        old = os.environ.pop("HTTPS_PROXY", None)
        try:
            self.assertIsNone(rc.tunnel_proxy())
        finally:
            if old is not None:
                os.environ["HTTPS_PROXY"] = old


class TestConnectDispatch(unittest.TestCase):
    """main() 的 --connect 分发：argv 是 sys.argv[1:]，--connect 须在首位。"""

    def setUp(self):
        self._orig = rc.proxy_connect
        self.calls = []

        def fake(host, port):
            self.calls.append((host, port))
            return 0

        rc.proxy_connect = fake

    def tearDown(self):
        rc.proxy_connect = self._orig

    def test_connect_dispatches_to_proxy_connect(self):
        self.assertEqual(rc.main(["--connect", "10.0.0.1", "22"]), 0)
        self.assertEqual(self.calls, [("10.0.0.1", 22)])

    def test_connect_missing_args_returns_2(self):
        self.assertEqual(rc.main(["--connect"]), 2)
        self.assertEqual(self.calls, [])

    def test_connect_one_arg_returns_2(self):
        self.assertEqual(rc.main(["--connect", "10.0.0.1"]), 2)
        self.assertEqual(self.calls, [])

    def test_connect_extra_arg_returns_2(self):
        self.assertEqual(rc.main(["--connect", "10.0.0.1", "22", "x"]), 2)
        self.assertEqual(self.calls, [])

    def test_connect_bad_port_returns_2(self):
        self.assertEqual(rc.main(["--connect", "10.0.0.1", "abc"]), 2)
        self.assertEqual(self.calls, [])


class _FakePumpSocket:
    """proxy_connect 泵测试的桩 socket。

    握手阶段先回 CONNECT 200；泵阶段：gate_response_on_wr 为真时，
    响应只在 shutdown(SHUT_WR) 后才回来（模拟服务端等请求发完才回包），
    shutdown(SHUT_RDWR) 则直接断掉、响应不再回来。
    """

    def __init__(self, response=b"HTTP/1.1 403 Forbidden\r\n\r\n",
                 gate_response_on_wr=True, recv_error=None):
        self.sent = bytearray()
        self.shutdowns = []
        self.response = response
        self.gate_response_on_wr = gate_response_on_wr
        self.recv_error = recv_error
        self._handshake_done = False
        self._response_done = False
        self._torn_down = False
        self._wr_event = threading.Event()
        self._lock = threading.Lock()

    def sendall(self, data):
        with self._lock:
            self.sent += data

    def recv(self, n):
        if not self._handshake_done:
            self._handshake_done = True
            return b"HTTP/1.1 200 Connection Established\r\n\r\n"
        if self.recv_error is not None:
            raise self.recv_error
        if self._torn_down:
            return b""
        if self.gate_response_on_wr and not self._wr_event.wait(timeout=10):
            return b""
        if self._response_done:
            return b""
        self._response_done = True
        return self.response

    def shutdown(self, how):
        with self._lock:
            self.shutdowns.append(how)
        if how == socket.SHUT_WR:
            self._wr_event.set()
        elif how == socket.SHUT_RDWR:
            self._torn_down = True


class _FakeStdinBuffer:
    """桩 stdin：read1 立刻返回小块数据再 EOF；read() 被调用即失败，
    以此证明泵没有用“等满 65536 才返回”的阻塞式 read(n)。"""

    def __init__(self, chunks, error_after=None):
        self._chunks = list(chunks)
        self._error_after = error_after
        self._calls = 0

    def read1(self, n):
        self._calls += 1
        if self._error_after is not None and self._calls > self._error_after:
            raise RuntimeError("stdin 桩异常")
        if self._chunks:
            return self._chunks.pop(0)
        return b""

    def read(self, n=-1):
        raise AssertionError("泵不应调用阻塞式 read(n)：须用 read1/原始读")


class _FakeStdio:
    def __init__(self, buffer):
        self.buffer = buffer


class TestProxyConnectPump(unittest.TestCase):
    """#492：proxy_connect 的泵修复——小块数据立即转发、stdin EOF 半关、
    泵异常只记日志不全断。桩 socket/stdin/stdout，不触网。"""

    def setUp(self):
        self._orig_tunnel_proxy = rc.tunnel_proxy
        rc.tunnel_proxy = lambda: "http://proxy:3130"
        self._orig_create_connection = socket.create_connection
        self._orig_stdin = sys.stdin
        self._orig_stdout = sys.stdout
        self._orig_stderr = sys.stderr

    def tearDown(self):
        rc.tunnel_proxy = self._orig_tunnel_proxy
        socket.create_connection = self._orig_create_connection
        sys.stdin = self._orig_stdin
        sys.stdout = self._orig_stdout
        sys.stderr = self._orig_stderr

    def _run(self, sock, stdin_buffer):
        """在线程里跑 proxy_connect（防泵挂住拖垮套件），返回
        (退出码, stdout 字节, stderr 文本)。"""
        stdout_buffer = io.BytesIO()
        socket.create_connection = lambda *a, **k: sock
        sys.stdin = _FakeStdio(stdin_buffer)
        sys.stdout = _FakeStdio(stdout_buffer)
        err = io.StringIO()
        sys.stderr = err
        result = {}

        def target():
            result["rc"] = rc.proxy_connect("10.0.0.1", 80)

        t = threading.Thread(target=target, daemon=True)
        t.start()
        t.join(timeout=15)
        sys.stdin = self._orig_stdin
        sys.stdout = self._orig_stdout
        sys.stderr = self._orig_stderr
        self.assertFalse(t.is_alive(), "proxy_connect 15 秒未返回：泵可能挂住")
        return result["rc"], stdout_buffer.getvalue(), err.getvalue()

    def test_small_chunk_forwarded_and_response_after_stdin_eof(self):
        # 仅 26 字节的小块请求：旧代码 read(65536) 会等满才发；
        # 响应只在 stdin 半关后才回来：旧代码 SHUT_RDWR 会把它断掉。
        sock = _FakePumpSocket()
        chunk = b"GET / HTTP/1.0\r\nHost: x\r\n\r\n"
        code, out, err = self._run(sock, _FakeStdinBuffer([chunk]))
        self.assertEqual(code, 0)
        self.assertTrue(bytes(sock.sent).endswith(chunk),
                        "小块 stdin 数据应立即转发到 socket")
        self.assertEqual(out, b"HTTP/1.1 403 Forbidden\r\n\r\n")
        self.assertIn(socket.SHUT_WR, sock.shutdowns)
        self.assertNotIn(socket.SHUT_RDWR, sock.shutdowns)

    def test_socket_pump_error_only_logs_no_full_shutdown(self):
        sock = _FakePumpSocket(recv_error=RuntimeError("socket 桩异常"))
        code, out, err = self._run(
            sock, _FakeStdinBuffer([b"GET / HTTP/1.0\r\n\r\n"]))
        self.assertEqual(code, 0)
        self.assertIn("泵异常", err)
        self.assertIn(socket.SHUT_WR, sock.shutdowns)
        self.assertNotIn(socket.SHUT_RDWR, sock.shutdowns)

    def test_stdin_pump_error_only_logs_no_full_shutdown(self):
        sock = _FakePumpSocket(gate_response_on_wr=False)
        code, out, err = self._run(
            sock, _FakeStdinBuffer([b"GET / HTTP/1.0\r\n\r\n"],
                                   error_after=1))
        self.assertEqual(code, 0)
        self.assertIn("泵异常", err)
        self.assertNotIn(socket.SHUT_RDWR, sock.shutdowns)
        self.assertEqual(out, b"HTTP/1.1 403 Forbidden\r\n\r\n")


class TestCredentialDefaults(unittest.TestCase):
    """缺陷 2：默认凭证文件名改成 relay-key.txt / chovy-agent-token.txt，
    环境变量 BUS_KEY_FILE / BUS_TOKEN_FILE 仍优先。"""

    def setUp(self):
        self._saved_env = {}
        for name in ("BUS_KEY", "BUS_TOKEN", "BUS_KEY_FILE",
                     "BUS_TOKEN_FILE"):
            self._saved_env[name] = os.environ.pop(name, None)
        self._orig_here = rc.HERE
        self._tmp = tempfile.TemporaryDirectory()
        rc.HERE = self._tmp.name

    def tearDown(self):
        rc.HERE = self._orig_here
        self._tmp.cleanup()
        for name, value in self._saved_env.items():
            if value is None:
                os.environ.pop(name, None)
            else:
                os.environ[name] = value

    def _write(self, name, text):
        with open(os.path.join(self._tmp.name, name), "w") as f:
            f.write(text)

    def test_new_default_filenames_are_read(self):
        self._write("relay-key.txt", "RELAY-KEY\n")
        self._write("chovy-agent-token.txt", "AGENT-TOKEN\n")
        self.assertEqual(
            rc.read_secret("BUS_KEY", "BUS_KEY_FILE", "relay-key.txt"),
            "RELAY-KEY")
        self.assertEqual(
            rc.read_secret("BUS_TOKEN", "BUS_TOKEN_FILE",
                           "chovy-agent-token.txt"),
            "AGENT-TOKEN")

    def test_old_filenames_no_longer_default(self):
        self._write("bus-key.txt", "OLD-KEY\n")
        self._write("worker-token.txt", "OLD-TOKEN\n")
        with self.assertRaises(rc.CannotRun):
            rc.read_secret("BUS_KEY", "BUS_KEY_FILE", "relay-key.txt")
        with self.assertRaises(rc.CannotRun):
            rc.read_secret("BUS_TOKEN", "BUS_TOKEN_FILE",
                           "chovy-agent-token.txt")

    def test_env_file_override_still_wins(self):
        custom = os.path.join(self._tmp.name, "custom-key.txt")
        with open(custom, "w") as f:
            f.write("CUSTOM-KEY\n")
        os.environ["BUS_KEY_FILE"] = custom
        self.assertEqual(
            rc.read_secret("BUS_KEY", "BUS_KEY_FILE", "relay-key.txt"),
            "CUSTOM-KEY")
        os.environ["BUS_TOKEN"] = "ENV-TOKEN"
        self.assertEqual(
            rc.read_secret("BUS_TOKEN", "BUS_TOKEN_FILE",
                           "chovy-agent-token.txt"),
            "ENV-TOKEN")

    def test_docstring_names_new_defaults(self):
        self.assertIn("relay-key.txt", rc.__doc__)
        self.assertIn("chovy-agent-token.txt", rc.__doc__)
        self.assertNotIn("bus-key.txt", rc.__doc__)
        self.assertNotIn("worker-token.txt", rc.__doc__)

    def test_main_uses_new_default_filenames(self):
        import inspect
        src = inspect.getsource(rc.main)
        self.assertIn('"relay-key.txt"', src)
        self.assertIn('"chovy-agent-token.txt"', src)
        self.assertNotIn('"bus-key.txt"', src)
        self.assertNotIn('"worker-token.txt"', src)


if __name__ == "__main__":
    unittest.main(verbosity=2)
