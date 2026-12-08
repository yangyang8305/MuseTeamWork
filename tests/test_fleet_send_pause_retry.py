#!/usr/bin/env python3
"""test_fleet_send_pause_retry.py — 任务 #673 pause_guard 控制台读失败重试一次测试。

覆盖 fleet_send.py 任务 #673 的改动：pause_guard 读控制台 /api/state
失败（超时或连接错）时睡 2 秒重试一次，仍失败才按现有口径跳过并记
warning；重试成功时按正常路径判定停派与否；重试只做一次，不改超时
值（10 秒）、不改跳过口径；TOPIC_GENERIC_EN 去重后集合内容不变。
运行：在 task-673 目录下 python3 tests/test_fleet_send_pause_retry.py，
或 python3 -m unittest discover -s tests -p 'test_fleet_send_pause_retry.py'。
只用标准库；OPENER 与 time.sleep 均打桩，不联网、不读真实令牌（密钥用
临时目录里的打桩文件）、不真睡。
"""
import importlib.util
import json
import os
import shutil
import tempfile
import types
import unittest
import urllib.error
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK = HERE.parent

EXPECTED_GENERIC_EN = {
    "py", "txt", "md", "js", "mjs", "sh", "html", "json", "yml", "yaml",
    "script", "file", "task", "the", "a", "an",
    "test", "automatic", "bus", "bus_list_tasks",
}


def _load_fleet_send(tmpdir):
    """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
    模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
    shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
    (tmpdir / "relay-key.txt").write_text("test-bus-key")
    (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test_673", tmpdir / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class _FakeResp:
    """OPENER.open 返回的上下文管理器：read() 给出控制台 state 的 JSON。"""

    def __init__(self, state):
        self._payload = json.dumps(state).encode()

    def read(self):
        return self._payload

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


class _FakeOpener:
    """按脚本逐次决定 OPENER.open 的行为并记录调用。

    脚本元素：("timeout",) 抛 TimeoutError；("conn",) 抛 URLError；
    ("ok", state) 返回 _FakeResp(state)。"""

    def __init__(self, plan):
        self.plan = list(plan)
        self.calls = []  # 每次 open 收到的 timeout 值

    def open(self, req, timeout=None):
        self.calls.append(timeout)
        kind = self.plan.pop(0)
        if kind[0] == "timeout":
            raise TimeoutError("timed out")
        if kind[0] == "conn":
            raise urllib.error.URLError("connection refused")
        return _FakeResp(kind[1])


def _state(paused, name="worker-02"):
    return {"agents": [{"name": name, "dispatchPaused": paused}]}


class PauseRetryTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="fleet673-"))
        self.fleet_send = _load_fleet_send(self.tmp)
        self.sleep_calls = []
        self.fleet_send.time = types.SimpleNamespace(
            sleep=lambda s: self.sleep_calls.append(s))

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _guard_with(self, plan):
        opener = _FakeOpener(plan)
        self.fleet_send.OPENER = opener
        return opener

    def test_retry_success_blocks_paused_member(self):
        """首次超时后重试成功，停派成员被拦；只睡 2 秒一次、共读两次。"""
        opener = self._guard_with(
            [("timeout",), ("ok", _state(True))])
        blocked, info = self.fleet_send.pause_guard("worker-02")
        self.assertTrue(blocked)
        self.assertEqual(info.get("dispatchPaused"), True)
        self.assertEqual(len(opener.calls), 2)
        self.assertEqual(opener.calls, [10, 10])
        self.assertEqual(self.sleep_calls, [2])

    def test_two_timeouts_skip_with_warning(self):
        """两次都超时：跳过并记 warning，不拦截；只睡 2 秒一次、共读两次。"""
        opener = self._guard_with([("timeout",), ("timeout",)])
        blocked, info = self.fleet_send.pause_guard("worker-02")
        self.assertFalse(blocked)
        self.assertIn("console state unreadable", info.get("warning", ""))
        self.assertIn("pause guard skipped", info.get("warning", ""))
        self.assertIn("timed out", info.get("warning", ""))
        self.assertEqual(len(opener.calls), 2)
        self.assertEqual(self.sleep_calls, [2])

    def test_single_success_allows_unpaused_member(self):
        """正常读一次成功，不停派成员放行；不重试、不睡，超时值仍为 10 秒。"""
        opener = self._guard_with([("ok", _state(False))])
        blocked, info = self.fleet_send.pause_guard("worker-02")
        self.assertFalse(blocked)
        self.assertEqual(info.get("dispatchPaused"), False)
        self.assertEqual(len(opener.calls), 1)
        self.assertEqual(opener.calls, [10])
        self.assertEqual(self.sleep_calls, [])

    def test_single_success_blocks_paused_member(self):
        """停派成员一次读成功即被拦；不重试、不睡。"""
        opener = self._guard_with([("ok", _state(True))])
        blocked, info = self.fleet_send.pause_guard("worker-02")
        self.assertTrue(blocked)
        self.assertEqual(info.get("reason"),
                         "member dispatch paused in console, dispatch blocked")
        self.assertEqual(len(opener.calls), 1)
        self.assertEqual(self.sleep_calls, [])

    def test_retry_only_once(self):
        """重试只做一次：脚本备了三次失败，第三次从未被消费。"""
        opener = self._guard_with(
            [("timeout",), ("timeout",), ("timeout",)])
        blocked, info = self.fleet_send.pause_guard("worker-02")
        self.assertFalse(blocked)
        self.assertIn("pause guard skipped", info.get("warning", ""))
        self.assertEqual(len(opener.calls), 2)
        self.assertEqual(len(opener.plan), 1)
        self.assertEqual(self.sleep_calls, [2])

    def test_connection_error_retried_then_success(self):
        """连接错同样重试一次：重试成功后停派成员被拦。"""
        opener = self._guard_with([("conn",), ("ok", _state(True))])
        blocked, info = self.fleet_send.pause_guard("worker-02")
        self.assertTrue(blocked)
        self.assertEqual(info.get("dispatchPaused"), True)
        self.assertEqual(len(opener.calls), 2)
        self.assertEqual(self.sleep_calls, [2])

    def test_member_missing_warns_without_blocking(self):
        """成员不在控制台列表时只告警、不拦截（既有口径，重构后不变）。"""
        opener = self._guard_with([("ok", {"agents": [
            {"name": "worker-01", "dispatchPaused": True}]})])
        blocked, info = self.fleet_send.pause_guard("worker-02")
        self.assertFalse(blocked)
        self.assertIn("no agent named worker-02", info.get("warning", ""))
        self.assertIn("pause guard skipped", info.get("warning", ""))
        self.assertEqual(len(opener.calls), 1)

    def test_dedup_set_content_unchanged(self):
        """去重后集合内容不变：bus 与 bus_list_tasks 各一项，集合与基线一致。"""
        self.assertEqual(self.fleet_send.TOPIC_GENERIC_EN,
                         EXPECTED_GENERIC_EN)
        self.assertEqual(len(self.fleet_send.TOPIC_GENERIC_EN), 20)
        self.assertIn("bus", self.fleet_send.TOPIC_GENERIC_EN)
        self.assertIn("bus_list_tasks", self.fleet_send.TOPIC_GENERIC_EN)


if __name__ == "__main__":
    unittest.main(verbosity=2)
