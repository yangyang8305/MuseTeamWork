#!/usr/bin/env python3
"""test_fleet_ws_put_verify_retry_738.py — 任务 #738 put 读回核对延迟重试。

覆盖：put 覆盖同名文件后立即读回为旧版（写落地延迟）时，核对失败
按间隔延迟重试再判，不再一次读回就报旧版；首次读回即过时不重试；
重试耗尽仍失配时报错；PUT 本身连接失败仍按现有报错路径走，不吞成
核对失败；核对 GET 本身报错直接抛出、不当作失配重试；--no-verify
跳过读回核对。
只用标准库与本地桩，不连现网、不读真实凭证文件：桩 fleet_ws.request，
sleep 用 mock 记调用（PUT_VERIFY_DELAYS 在测试里改小，跑得快）。
运行：python3 -m unittest discover -s tests -p 'test_fleet_ws_put_verify_retry_738.py' -v
（在 task-738/work/ 目录下）或
python3 tests/test_fleet_ws_put_verify_retry_738.py。
共 6 项。
"""

import contextlib
import hashlib
import io
import os
import tempfile
import unittest
from unittest import mock

import importlib.util

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.dirname(HERE)

_SPEC = importlib.util.spec_from_file_location(
    "fleet_ws_under_test", os.path.join(WORK, "fleet_ws.py"))
fleet_ws = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(fleet_ws)

OLD = b"old version\n"
NEW = b"new version, longer\n"
FAST_DELAYS = (0.05, 0.07, 0.09)


class PutVerifyRetryTest(unittest.TestCase):
    def setUp(self):
        self._orig_request = fleet_ws.request
        self._orig_delays = fleet_ws.PUT_VERIFY_DELAYS
        self._orig_retries = fleet_ws.PUT_VERIFY_RETRIES
        self.calls = []  # (method, url_path, data)
        self._tmp = tempfile.TemporaryDirectory()
        self.local = os.path.join(self._tmp.name, "new.txt")
        with open(self.local, "wb") as f:
            f.write(NEW)

    def tearDown(self):
        fleet_ws.request = self._orig_request
        fleet_ws.PUT_VERIFY_DELAYS = self._orig_delays
        fleet_ws.PUT_VERIFY_RETRIES = self._orig_retries
        self._tmp.cleanup()

    def _stub(self, handler):
        def request(opener, base_url, token, method, url_path,
                    data=None, timeout=60):
            self.calls.append((method, url_path, data))
            return handler(method, url_path, data)
        fleet_ws.request = request

    def _get_calls(self):
        return [c for c in self.calls if c[0] == "GET"]

    def _put_calls(self):
        return [c for c in self.calls if c[0] == "PUT"]

    def _run_put(self, verify=True):
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            code = fleet_ws.cmd_put(None, "http://127.0.0.1:9",
                                    "FAKE-TOKEN", "x.txt", self.local,
                                    verify)
        return code, err.getvalue()

    # 1. 写落地延迟后重试成功：前两次读回旧版、第三次读回新版，
    #    put 成功；sleep 按间隔依次调用（任务给定的 2/5/10 秒口径，
    #    测试里改小只为跑得快，断言调用值与常量一致）。
    def test_stale_readback_retries_then_succeeds(self):
        fleet_ws.PUT_VERIFY_DELAYS = FAST_DELAYS
        reads = {"n": 0}

        def handler(method, url_path, data):
            if method == "PUT":
                return 201, b""
            reads["n"] += 1
            return 200, OLD if reads["n"] <= 2 else NEW

        self._stub(handler)
        with mock.patch("time.sleep") as sleep:
            code, err = self._run_put()
        self.assertEqual(code, 0, err)
        self.assertEqual(len(self._put_calls()), 1)
        self.assertEqual(len(self._get_calls()), 3)
        self.assertEqual([c.args[0] for c in sleep.call_args_list],
                         [FAST_DELAYS[0], FAST_DELAYS[1]])
        self.assertIn(hashlib.sha256(NEW).hexdigest(), err)

    # 2. 首次读回即过：不重试、不 sleep，只做一次核对 GET。
    def test_first_readback_passes_no_retry(self):
        def handler(method, url_path, data):
            return (201, b"") if method == "PUT" else (200, NEW)
        self._stub(handler)
        with mock.patch("time.sleep") as sleep:
            code, err = self._run_put()
        self.assertEqual(code, 0, err)
        self.assertEqual(len(self._get_calls()), 1)
        sleep.assert_not_called()

    # 3. 重试耗尽仍失配：4 次读回全是旧版，报 readback mismatch；
    #    sleep 按 3 个间隔依次调用。
    def test_mismatch_after_all_retries_fails(self):
        fleet_ws.PUT_VERIFY_DELAYS = FAST_DELAYS

        def handler(method, url_path, data):
            return (201, b"") if method == "PUT" else (200, OLD)
        self._stub(handler)
        with mock.patch("time.sleep") as sleep:
            with self.assertRaises(fleet_ws.FleetWsError) as ctx:
                self._run_put()
        self.assertIn("readback mismatch", str(ctx.exception))
        self.assertEqual(len(self._get_calls()),
                         1 + fleet_ws.PUT_VERIFY_RETRIES)
        self.assertEqual([c.args[0] for c in sleep.call_args_list],
                         list(FAST_DELAYS))

    # 4. PUT 本身连接失败：按现有报错路径直接抛出，不发起核对 GET、
    #    不 sleep、不吞成核对失败。
    def test_put_connection_failure_not_retried_as_verify(self):
        def handler(method, url_path, data):
            raise fleet_ws.FleetWsError("PUT /files/x.txt failed: "
                                        "connection reset")
        self._stub(handler)
        with mock.patch("time.sleep") as sleep:
            with self.assertRaises(fleet_ws.FleetWsError) as ctx:
                self._run_put()
        self.assertIn("connection reset", str(ctx.exception))
        self.assertNotIn("readback mismatch", str(ctx.exception))
        self.assertEqual(self._get_calls(), [])
        sleep.assert_not_called()

    # 5. 核对 GET 本身报错：直接抛出，不当作失配重试（只重试一次
    #    GET，不 sleep）。
    def test_verify_get_error_propagates_without_retry(self):
        def handler(method, url_path, data):
            if method == "PUT":
                return 201, b""
            raise fleet_ws.FleetWsError("GET /files/x.txt failed: "
                                        "connection reset")
        self._stub(handler)
        with mock.patch("time.sleep") as sleep:
            with self.assertRaises(fleet_ws.FleetWsError) as ctx:
                self._run_put()
        self.assertIn("connection reset", str(ctx.exception))
        self.assertEqual(len(self._get_calls()), 1)
        sleep.assert_not_called()

    # 6. --no-verify 跳过读回核对：CLI 入口 put 成功且不发起 GET。
    def test_no_verify_skips_readback(self):
        token_file = os.path.join(self._tmp.name, "token.txt")
        with open(token_file, "w") as f:
            f.write("FAKE-TOKEN\n")

        def handler(method, url_path, data):
            return (201, b"") if method == "PUT" else (200, OLD)
        self._stub(handler)
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            code = fleet_ws.main(["put", "x.txt", self.local,
                                  "--no-verify",
                                  "--base-url", "http://127.0.0.1:9",
                                  "--token-file", token_file])
        self.assertEqual(code, 0, err.getvalue())
        self.assertEqual(self._get_calls(), [])
        self.assertEqual(len(self._put_calls()), 1)


if __name__ == "__main__":
    unittest.main()
