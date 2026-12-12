#!/usr/bin/env python3
"""baseline_sync.py 新测试（任务 #1016）。桩两路内存存储，不碰真网。

运行：python3 -m unittest test_baseline_sync_1016 -v
（与 baseline_sync.py 同目录；基线对照：无脚本时 import 失败即红。）
"""
import hashlib
import io
import json
import os
import tempfile
import unittest
from contextlib import redirect_stdout

import sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); import baseline_sync as bs

LOCAL = b"baseline-content-v146\n"
LOCAL_SHA = hashlib.sha256(LOCAL).hexdigest()
NAME = "console-v146.html.b64"


class FakeRoute:
    """内存一路：store=None 表示缺失；可注入 get/put 故障。"""

    def __init__(self, store=None, get_error=None, put_error=None,
                 corrupt_put=False):
        self.store = store
        self.get_error = get_error
        self.put_error = put_error
        self.corrupt_put = corrupt_put
        self.put_calls = 0

    def get(self, name):
        if self.get_error is not None:
            raise self.get_error
        if self.store is None:
            raise bs.RouteMissing("file not found: %s" % name)
        return self.store

    def put(self, name, data):
        self.put_calls += 1
        if self.put_error is not None:
            raise self.put_error
        self.store = b"corrupted" if self.corrupt_put else data


def routes(fleet, relay):
    return {bs.ROUTE_FLEET: fleet, bs.ROUTE_RELAY: relay}


class TestBaselineSync(unittest.TestCase):

    def test_missing_one_route_is_synced(self):
        fleet = FakeRoute(store=LOCAL)
        relay = FakeRoute(store=None)
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay))
        self.assertTrue(report["ok"], report)
        self.assertEqual(relay.store, LOCAL)
        self.assertEqual(relay.put_calls, 1)
        self.assertEqual(fleet.put_calls, 0)
        r = report["routes"][bs.ROUTE_RELAY]
        self.assertEqual(r["action"], "written")
        self.assertEqual(r["sha256"], LOCAL_SHA)
        self.assertEqual(r["bytes"], len(LOCAL))

    def test_mismatched_route_is_resynced(self):
        fleet = FakeRoute(store=b"stale-old-version")
        relay = FakeRoute(store=LOCAL)
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay))
        self.assertTrue(report["ok"], report)
        self.assertEqual(fleet.store, LOCAL)
        self.assertEqual(report["routes"][bs.ROUTE_FLEET]["action"],
                         "written")

    def test_both_present_and_equal_no_write(self):
        fleet = FakeRoute(store=LOCAL)
        relay = FakeRoute(store=LOCAL)
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay))
        self.assertTrue(report["ok"], report)
        self.assertEqual(fleet.put_calls + relay.put_calls, 0)
        for r in report["routes"].values():
            self.assertEqual(r["action"], "none")

    def test_dry_run_writes_nothing_and_reports(self):
        fleet = FakeRoute(store=None)
        relay = FakeRoute(store=b"stale")
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay),
                                  dry_run=True)
        self.assertFalse(report["ok"], report)
        self.assertEqual(fleet.put_calls + relay.put_calls, 0)
        self.assertIsNone(fleet.store)
        self.assertEqual(relay.store, b"stale")
        for r in report["routes"].values():
            self.assertEqual(r["action"], "would-write")

    def test_dry_run_both_ok_exits_ok(self):
        fleet = FakeRoute(store=LOCAL)
        relay = FakeRoute(store=LOCAL)
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay),
                                  dry_run=True)
        self.assertTrue(report["ok"], report)

    def test_put_failure_names_route_and_fails(self):
        fleet = FakeRoute(store=LOCAL)
        relay = FakeRoute(store=None,
                          put_error=bs.RouteUnknown("relay HTTP 500"))
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay))
        self.assertFalse(report["ok"], report)
        r = report["routes"][bs.ROUTE_RELAY]
        self.assertEqual(r["action"], "write-failed")
        self.assertIn("relay HTTP 500", r["detail"])
        text = bs.format_human(report)
        self.assertIn("relay route not in sync", text)
        self.assertIn("RESULT: FAIL", text)

    def test_unknown_route_not_written_and_fails(self):
        fleet = FakeRoute(get_error=bs.RouteUnknown("cannot reach"))
        relay = FakeRoute(store=LOCAL)
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay))
        self.assertFalse(report["ok"], report)
        self.assertEqual(fleet.put_calls, 0)
        r = report["routes"][bs.ROUTE_FLEET]
        self.assertEqual(r["status"], "unknown")
        self.assertEqual(r["action"], "none")

    def test_readback_mismatch_fails(self):
        fleet = FakeRoute(store=None, corrupt_put=True)
        relay = FakeRoute(store=LOCAL)
        report = bs.sync_baseline(NAME, LOCAL, routes(fleet, relay))
        self.assertFalse(report["ok"], report)
        self.assertEqual(report["routes"][bs.ROUTE_FLEET]["action"],
                         "write-mismatch")

    def test_decide_logic(self):
        self.assertEqual(bs.decide("present", LOCAL_SHA, LOCAL_SHA), "ok")
        self.assertEqual(bs.decide("present", "0" * 64, LOCAL_SHA),
                         "write")
        self.assertEqual(bs.decide("missing", None, LOCAL_SHA), "write")
        self.assertEqual(bs.decide("unknown", None, LOCAL_SHA), "fail")

    def test_main_json_and_exit_codes(self):
        with tempfile.TemporaryDirectory() as td:
            local = os.path.join(td, "x.txt")
            with open(local, "wb") as f:
                f.write(LOCAL)
            fleet = FakeRoute(store=None)
            relay = FakeRoute(store=LOCAL)
            out = io.StringIO()
            with redirect_stdout(out):
                code = bs.main(["x.txt", "--local-path", local, "--json"],
                               routes=routes(fleet, relay))
            self.assertEqual(code, 0)
            report = json.loads(out.getvalue())
            self.assertTrue(report["ok"])
            self.assertEqual(report["local"]["sha256"], LOCAL_SHA)
            # dry-run 待补齐退出 1
            fleet2 = FakeRoute(store=None)
            out = io.StringIO()
            with redirect_stdout(out):
                code = bs.main(["x.txt", "--local-path", local,
                                "--dry-run"],
                               routes=routes(fleet2, FakeRoute(LOCAL)))
            self.assertEqual(code, 1)
            self.assertEqual(fleet2.put_calls, 0)
            # 本地文件不存在退出 2
            code = bs.main(["x.txt", "--local-path",
                            os.path.join(td, "nope.txt")],
                           routes=routes(FakeRoute(LOCAL),
                                         FakeRoute(LOCAL)))
            self.assertEqual(code, 2)


if __name__ == "__main__":
    unittest.main()
