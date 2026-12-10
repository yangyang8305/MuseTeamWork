#!/usr/bin/env python3
"""watch2.py 单体测试（任务 #354）。

覆盖：read_secret 三级优先级、auto_claim 的 MAX_HELD=3 上限、
心跳调用路径、无任务时不领取。全部用假 MCP，不联网、不碰真中转。

运行方式（从仓库根，即 work-354 目录）：
    python3 -m unittest discover -s tests -v
或直接：
    python3 tests/test_watch2.py

注意：import watch2 时模块会立即读 BUS_KEY/BUS_TOKEN（环境变量或
文件），所以本文件在 import 之前先注入假凭证；BUS_AGENT 也一样。
"""
import os
import sys
import tempfile
import unittest
from unittest import mock

# 把 tests/ 的父目录（仓库根）加入 sys.path，再 import watch2。
# 不硬编码绝对路径，这样测试在任何检出位置都能跑。
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

os.environ.setdefault("BUS_AGENT", "worker-02")
os.environ.setdefault("BUS_KEY", "test-bus-key")
os.environ.setdefault("BUS_TOKEN", "test-token")

import watch2  # noqa: E402


def _task(task_id, assignee="worker-02", status="queued", claimed_by=None):
    t = {"id": task_id, "assignee": assignee, "status": status}
    if claimed_by is not None:
        t["claimedBy"] = claimed_by
    return t


class FakeMCP:
    """记录调用、按预设行为应答的假 MCP。

    list_tasks：每次调用返回同一批任务（除非 fail_list）。
    claim：记录 id；fail_claim_ids 里的 id 会抛错，模拟单条领取失败。
    heartbeat：记录调用；fail_heartbeat 时抛错。
    """

    def __init__(self, tasks=(), fail_list=False, fail_claim_ids=(),
                 fail_heartbeat=False):
        self.tasks = list(tasks)
        self.fail_list = fail_list
        self.fail_claim_ids = set(fail_claim_ids)
        self.fail_heartbeat = fail_heartbeat
        self.calls = []          # (name, args) 按顺序
        self.claimed_ids = []    # 成功领取的 id

    def __call__(self, name, args, timeout=20):
        self.calls.append((name, dict(args)))
        if name == "bus_list_tasks":
            if self.fail_list:
                raise RuntimeError("list boom")
            return {"tasks": [dict(t) for t in self.tasks]}
        if name == "bus_claim_task":
            if args["id"] in self.fail_claim_ids:
                raise RuntimeError("claim boom")
            self.claimed_ids.append(args["id"])
            return {"ok": True}
        if name == "bus_heartbeat":
            if self.fail_heartbeat:
                raise RuntimeError("heartbeat boom")
            return {"ok": True}
        raise AssertionError("unexpected mcp call: %s" % name)

    def heartbeat_calls(self):
        return [a for n, a in self.calls if n == "bus_heartbeat"]


class ReadSecretTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.key_file = os.path.join(self.tmp.name, "key.txt")
        with open(self.key_file, "w") as f:
            f.write("  file-key\n")

    def test_env_var_wins_over_file(self):
        """环境变量优先于文件：两者都存在时返回环境变量的值。"""
        env = {"BUS_KEY": "env-key", "BUS_KEY_FILE": self.key_file}
        with mock.patch.dict(os.environ, env):
            self.assertEqual(watch2.read_secret("BUS_KEY", "BUS_KEY_FILE",
                                                "relay-key.txt"), "env-key")

    def test_file_env_points_to_file(self):
        """环境变量未设时，用 *_FILE 指定的文件。"""
        env = {"BUS_KEY_FILE": self.key_file}
        with mock.patch.dict(os.environ, env):
            with mock.patch.dict(os.environ, {}, clear=False):
                os.environ.pop("BUS_KEY", None)
                self.assertEqual(
                    watch2.read_secret("BUS_KEY", "BUS_KEY_FILE",
                                       "relay-key.txt"), "file-key")

    def test_default_file(self):
        """两级环境变量都未设时，读 HERE 下的默认文件。"""
        default_path = os.path.join(self.tmp.name, "relay-key.txt")
        with open(default_path, "w") as f:
            f.write("default-key")
        with mock.patch.dict(os.environ, {}, clear=True):
            os.environ["PATH"] = "/usr/bin:/bin"  # clear=True 后补一个无害变量
            with mock.patch.object(watch2, "HERE", self.tmp.name):
                self.assertEqual(
                    watch2.read_secret("BUS_KEY", "BUS_KEY_FILE",
                                       "relay-key.txt"), "default-key")

    def test_empty_env_var_falls_through_to_file(self):
        """环境变量为空串时视为未设，落到文件。"""
        env = {"BUS_KEY": "", "BUS_KEY_FILE": self.key_file}
        with mock.patch.dict(os.environ, env):
            self.assertEqual(watch2.read_secret("BUS_KEY", "BUS_KEY_FILE",
                                                "relay-key.txt"), "file-key")

    def test_value_is_stripped(self):
        """返回值去掉首尾空白（文件内容带空格换行时）。"""
        with mock.patch.dict(os.environ, {"BUS_KEY": "  spaced-key \n"}):
            self.assertEqual(watch2.read_secret("BUS_KEY", "BUS_KEY_FILE",
                                                "relay-key.txt"), "spaced-key")

    def test_missing_file_raises(self):
        """三级都找不到时，读文件抛 FileNotFoundError。"""
        with mock.patch.dict(os.environ, {}, clear=True):
            with mock.patch.object(watch2, "HERE", self.tmp.name):
                with self.assertRaises(FileNotFoundError):
                    watch2.read_secret("BUS_KEY", "BUS_KEY_FILE",
                                       "no-such-key.txt")


class AutoClaimTests(unittest.TestCase):
    def setUp(self):
        self.sleep_patch = mock.patch("time.sleep")
        self.sleep_patch.start()
        self.addCleanup(self.sleep_patch.stop)

    def run_claim(self, fake):
        with mock.patch.object(watch2, "mcp_call", fake):
            return watch2.auto_claim()

    def test_claims_queued_tasks_for_this_agent(self):
        """领取指派给本成员的 queued 任务，返回领取到的 id。"""
        fake = FakeMCP([_task(11), _task(12)])
        claimed = self.run_claim(fake)
        self.assertEqual(claimed, [11, 12])
        self.assertEqual(fake.claimed_ids, [11, 12])
        for name, args in fake.calls:
            if name == "bus_claim_task":
                self.assertEqual(args["agent"], "worker-02")
                self.assertEqual(args["token"], "test-token")

    def test_max_held_caps_claims_at_three(self):
        """MAX_HELD=3：5 个 queued 任务只领 3 个，剩下的不动。"""
        fake = FakeMCP([_task(i) for i in (21, 22, 23, 24, 25)])
        claimed = self.run_claim(fake)
        self.assertEqual(len(claimed), 3)
        self.assertEqual(claimed, [21, 22, 23])
        self.assertEqual(watch2.MAX_HELD, 3)

    def test_already_held_tasks_count_toward_cap(self):
        """已领取未完成的任务占额度：已持 2 个时只再领 1 个。"""
        tasks = [_task(31, status="claimed", claimed_by="worker-02"),
                 _task(32, status="claimed", claimed_by="worker-02"),
                 _task(33), _task(34), _task(35)]
        fake = FakeMCP(tasks)
        claimed = self.run_claim(fake)
        self.assertEqual(claimed, [33])

    def test_full_hold_claims_nothing(self):
        """已持满 3 个时一个也不领。"""
        tasks = [_task(i, status="claimed", claimed_by="worker-02")
                 for i in (41, 42, 43)] + [_task(44)]
        fake = FakeMCP(tasks)
        self.assertEqual(self.run_claim(fake), [])
        self.assertEqual(fake.claimed_ids, [])

    def test_other_agents_tasks_ignored(self):
        """指派给别人的任务、别人的已领取任务都不碰。"""
        tasks = [_task(51, assignee="worker-01"),
                 _task(52, status="claimed", claimed_by="worker-01"),
                 _task(53, status="done")]
        fake = FakeMCP(tasks)
        self.assertEqual(self.run_claim(fake), [])
        self.assertEqual(fake.claimed_ids, [])

    def test_no_tasks_claims_nothing(self):
        """无任务时不领取，返回空列表。"""
        fake = FakeMCP([])
        self.assertEqual(self.run_claim(fake), [])
        self.assertEqual(fake.claimed_ids, [])
        self.assertTrue(any(n == "bus_list_tasks" for n, _ in fake.calls))

    def test_list_failure_does_not_raise(self):
        """bus_list_tasks 抛错时不抛到外层，返回空列表。"""
        fake = FakeMCP(fail_list=True)
        self.assertEqual(self.run_claim(fake), [])

    def test_single_claim_failure_does_not_block_others(self):
        """某一条领取失败时继续领其余任务。"""
        fake = FakeMCP([_task(61), _task(62), _task(63)],
                       fail_claim_ids={62})
        claimed = self.run_claim(fake)
        self.assertEqual(claimed, [61, 63])
        self.assertEqual(fake.claimed_ids, [61, 63])


class HeartbeatAndMainTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.seq_file = os.path.join(self.tmp.name, "seq.txt")
        self.event_file = os.path.join(self.tmp.name, "last-event.json")
        with open(self.seq_file, "w") as f:
            f.write("7")

    def run_main_with_events(self, fake, events=None):
        """让 main() 走一轮：先心跳，再等到事件，返回退出码。"""
        if events is None:
            events = [{"seq": 8, "type": "test"}]
        http_resp = {"headSeq": 8, "events": events}
        # #853 单实例锁：每轮 main 用独立临时锁文件，并释放上一轮的锁 fd
        if getattr(watch2, "_lock_fd", None) is not None:
            os.close(watch2._lock_fd); watch2._lock_fd = None
        patches = [
            mock.patch.object(watch2, "LOCK_FILE",
                              os.path.join(self.tmp.name, "watch2.lock")),
            mock.patch.object(watch2, "SEQ_FILE", self.seq_file),
            mock.patch.object(watch2, "EVENT_FILE", self.event_file),
            mock.patch.object(watch2, "mcp_call", fake),
            mock.patch.object(watch2, "http_get",
                              return_value=http_resp),
            mock.patch("time.sleep"),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)
        return watch2.main()

    def test_heartbeat_called_on_event_loop(self):
        """有事件的一轮里调过 bus_heartbeat，带 agent 与 token。"""
        fake = FakeMCP([])
        self.assertEqual(self.run_main_with_events(fake), 10)
        beats = fake.heartbeat_calls()
        self.assertEqual(len(beats), 1)
        self.assertEqual(beats[0]["agent"], "worker-02")
        self.assertEqual(beats[0]["token"], "test-token")

    def test_heartbeat_failure_does_not_break_main(self):
        """心跳失败不抛错，主流程照常处理事件、返回 10。"""
        fake = FakeMCP([], fail_heartbeat=True)
        self.assertEqual(self.run_main_with_events(fake), 10)

    def test_event_writes_auto_claimed_and_seq(self):
        """事件落盘 last-event.json（含 autoClaimed），seq 前进。"""
        fake = FakeMCP([_task(71)])
        self.assertEqual(self.run_main_with_events(fake), 10)
        import json
        with open(self.event_file) as f:
            saved = json.load(f)
        self.assertEqual(saved["autoClaimed"], [71])
        with open(self.seq_file) as f:
            self.assertEqual(f.read(), "8")

    def test_no_agent_returns_2(self):
        """BUS_AGENT 未设时 main() 返回 2，不联网。"""
        with mock.patch.object(watch2, "AGENT", ""):
            self.assertEqual(watch2.main(), 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
