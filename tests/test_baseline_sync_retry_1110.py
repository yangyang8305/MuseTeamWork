#!/usr/bin/env python3
"""baseline_sync.py 中转路瞬断重试测试（任务 #1110）。桩两路，不碰真网。

运行：python3 -m unittest discover -s tests -v
基线对照：BASELINE_SYNC=<现行版路径> 跑同一套，重试类用例应失败。
"""
import http.client
import importlib.util
import os
import unittest
from unittest import mock

_HERE = os.path.dirname(os.path.abspath(__file__))
_PATH = os.environ.get(
    "BASELINE_SYNC",
    os.path.join(os.path.dirname(_HERE), "baseline_sync.py"))
_spec = importlib.util.spec_from_file_location("baseline_sync", _PATH)
bs = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bs)

LOCAL = b"baseline-content-v166\n"
NAME = "console-v166.html.b64"


class FlakyRoute:
    """内存一路：get/put 可按序注入故障，故障耗尽后正常。"""

    def __init__(self, store=None, get_errors=(), put_errors=()):
        self.store = store
        self.get_errors = list(get_errors)
        self.put_errors = list(put_errors)
        self.get_calls = 0
        self.put_calls = 0

    def get(self, name):
        self.get_calls += 1
        if self.get_errors:
            raise self.get_errors.pop(0)
        if self.store is None:
            raise bs.RouteMissing("file not found: %s" % name)
        return self.store

    def put(self, name, data):
        self.put_calls += 1
        if self.put_errors:
            raise self.put_errors.pop(0)
        self.store = data


def routes(fleet, relay):
    return {bs.ROUTE_FLEET: fleet, bs.ROUTE_RELAY: relay}


class TestRelayRetry(unittest.TestCase):
    def setUp(self):
        if hasattr(bs, "time"):
            patcher = mock.patch.object(bs.time, "sleep")
            self.sleep = patcher.start()
            self.addCleanup(patcher.stop)
        else:  # 基线版无重试实现，sleep 不存在
            self.sleep = mock.Mock()

    def test_constants(self):
        self.assertEqual(bs.RELAY_RETRY_COUNT, 1)
        self.assertEqual(bs.RELAY_RETRY_DELAY_SECONDS, 3)

    def test_relay_get_disconnect_once_then_ok_writes_once(self):
        fleet = FlakyRoute(store=LOCAL)
        relay = FlakyRoute(store=None, get_errors=[
            http.client.RemoteDisconnected("Remote end closed")])
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay))
        self.assertTrue(report["ok"], report)
        self.assertIn("RESULT: OK", bs.format_human(report))
        self.assertEqual(relay.put_calls, 1)
        self.assertEqual(fleet.put_calls, 0)
        self.assertEqual(report["routes"][bs.ROUTE_RELAY]["retries"], 1)
        self.sleep.assert_called_once_with(3)

    def test_relay_get_disconnect_twice_fails_unknown(self):
        fleet = FlakyRoute(store=LOCAL)
        relay = FlakyRoute(store=None, get_errors=[
            ConnectionResetError("reset"), ConnectionResetError("reset")])
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay))
        self.assertFalse(report["ok"], report)
        r = report["routes"][bs.ROUTE_RELAY]
        self.assertEqual(r["status"], "unknown")
        self.assertEqual(r["retries"], 1)
        self.assertEqual(relay.get_calls, 2)
        self.assertEqual(relay.put_calls, 0)
        human = bs.format_human(report)
        self.assertIn("RESULT: FAIL", human)
        self.assertIn("PROBLEM", human)
        self.assertIn(bs.ROUTE_RELAY, human)

    def test_relay_put_timeout_once_then_ok(self):
        fleet = FlakyRoute(store=LOCAL)
        relay = FlakyRoute(store=None, put_errors=[TimeoutError("timed out")])
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay))
        self.assertTrue(report["ok"], report)
        self.assertEqual(relay.store, LOCAL)
        self.assertEqual(relay.put_calls, 2)  # 首调断连未写成，重试才写成
        self.assertEqual(report["routes"][bs.ROUTE_RELAY]["retries"], 1)

    def test_readback_disconnect_retries_read_not_rewrite(self):
        fleet = FlakyRoute(store=LOCAL)
        # 首读 missing 触发写；写后读回首调断连、次调成功
        relay = FlakyRoute(store=None)
        orig_get = relay.get
        state = {"n": 0}

        def get(name):
            state["n"] += 1
            if state["n"] == 2:
                relay.get_calls += 1
                raise ConnectionResetError("reset on read-back")
            return orig_get(name)

        relay.get = get
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay))
        self.assertTrue(report["ok"], report)
        self.assertEqual(relay.put_calls, 1)  # 已写成功不重复写

    def test_non_connection_error_not_retried(self):
        fleet = FlakyRoute(store=LOCAL)
        relay = FlakyRoute(store=None,
                           get_errors=[bs.RouteUnknown("relay HTTP 500")])
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay))
        self.assertFalse(report["ok"], report)
        self.assertEqual(relay.get_calls, 1)
        self.assertEqual(report["routes"][bs.ROUTE_RELAY]["retries"], 0)
        self.sleep.assert_not_called()

    def test_fleet_connection_error_not_retried(self):
        fleet = FlakyRoute(store=None,
                           get_errors=[ConnectionResetError("reset")])
        relay = FlakyRoute(store=LOCAL)
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay))
        self.assertFalse(report["ok"], report)
        self.assertEqual(fleet.get_calls, 1)
        self.assertEqual(report["routes"][bs.ROUTE_FLEET]["retries"], 0)
        self.sleep.assert_not_called()

    def test_missing_not_retried(self):
        fleet = FlakyRoute(store=LOCAL)
        relay = FlakyRoute(store=None)
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay))
        self.assertTrue(report["ok"], report)
        self.assertEqual(report["routes"][bs.ROUTE_RELAY]["retries"], 0)
        self.sleep.assert_not_called()

    def test_is_connection_error_classification(self):
        self.assertTrue(bs._is_connection_error(
            http.client.RemoteDisconnected("x")))
        self.assertTrue(bs._is_connection_error(TimeoutError("x")))
        self.assertTrue(bs._is_connection_error(
            bs.RouteConnectionError("x")))
        self.assertFalse(bs._is_connection_error(
            bs.RouteUnknown("relay HTTP 500")))
        self.assertFalse(bs._is_connection_error(
            bs.RouteMissing("file not found")))
        self.assertFalse(bs._is_connection_error(ValueError("bad")))

    def test_put_disconnect_twice_write_failed(self):
        fleet = FlakyRoute(store=LOCAL)
        relay = FlakyRoute(store=None, put_errors=[
            ConnectionResetError("reset"), ConnectionResetError("reset")])
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay))
        self.assertFalse(report["ok"], report)
        r = report["routes"][bs.ROUTE_RELAY]
        self.assertEqual(r["action"], "write-failed")
        self.assertEqual(r["retries"], 1)
        self.assertEqual(relay.put_calls, 2)


if __name__ == "__main__":
    unittest.main()
