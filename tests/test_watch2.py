#!/usr/bin/env python3
"""tests/test_watch2.py - watch2 模块合并测试（任务 #1710）。

按 #1680 test consolidation 合并计划第一批三件组：共享区 tests/ 中
watch2 相关 3 件（test_watch2.py /
test_watch2_single_instance_853.py /
test_watch2_heartbeat_lock_862.py）合并为一个模块文件候选，
只出候选、不删原件、不合入。原文件名作节名保追溯；测试类名、
方法名、断言与脚本型 check 项原文不变。

同名辅助隔离：853/862 两件脚本型套件各有一个顶层 _run，
合并后按节后缀改名为 _run_853 / _run_862，函数体逐字保留；
两包装类的子进程调用加 WATCH2_MERGED_SUITE 环境变量选节
（原件靠各自文件名区分），断言行不变。直接以脚本方式运行
本文件且带 WATCH2_MERGED_SUITE=853/862 时跑对应脚本套件
（可再带 watch2.py 路径参数，口径同原件）；无该变量时跑
unittest 全套。

分组（编码纪律卡第十二章单体/结合/系统）：
- 单体组：read_secret 三级优先级、auto_claim 上限与容错
  （假 MCP，不联网）。
- 结合组：心跳调用路径与 main 事件路径（假 MCP）、#862
  心跳锁状态字段与拒绝计数（子进程 + 临时锁文件）。
- 系统组：#853 单实例 flock 去重（子进程、kill -9 释放、
  第二实例 main 静默退出），真实进程/文件锁行为。

检查项对账：合并前 3 件共 20 例（18+1+1，853/862 为脚本
套件包装例）、断言调用 37 处（33+2+2）、脚本 check 项
30 项（14+16，AST 静态计数）；合并后同数（报告附实测）。

运行：python3 -m unittest discover -s tests -v
（watch2.py 须在仓库根；import 前注入假凭证，口径同原件。）
"""
import importlib.util
import io
import json
import os
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

os.environ.setdefault("BUS_AGENT", "worker-02")
os.environ.setdefault("BUS_KEY", "test-bus-key")
os.environ.setdefault("BUS_TOKEN", "test-token")

import watch2  # noqa: E402


# main 节辅助（原 test_watch2.py）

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


# =====================================================================
# 单体组（unit）：假 MCP，不联网。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_watch2.py（判定部分）
# read_secret 三级优先级、auto_claim MAX_HELD 上限与容错。
# ---------------------------------------------------------------------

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

# =====================================================================
# 结合组（integration）：心跳/main 接缝与锁状态字段。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_watch2.py（心跳与 main 部分）
# 心跳调用路径、心跳失败不打断、事件文件与无 agent 返回码。
# ---------------------------------------------------------------------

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

# ---------------------------------------------------------------------
# 节：test_watch2_heartbeat_lock_862.py
# #862 心跳 lockPid/lockRejected 字段、拒绝计数跨进程累积、损坏计数容错；脚本套件 _run_862 + 包装例。
# ---------------------------------------------------------------------

def _run_862():
    global passed, failed
    HERE = os.path.dirname(os.path.abspath(__file__))
    PATH = os.path.abspath(sys.argv[1] if len(sys.argv) > 1
                           else os.path.join(HERE, "..", "watch2.py"))
    os.environ["BUS_KEY"] = "dummy-key-862"
    os.environ["BUS_TOKEN"] = "dummy-token-862"
    os.environ["BUS_AGENT"] = "worker-test"

    spec = importlib.util.spec_from_file_location("watch2_under_test", PATH)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    passed = failed = 0


    def check(name, cond, extra=""):
        global passed, failed
        if cond:
            passed += 1
            print("PASS", name)
        else:
            failed += 1
            print("FAIL", name, (":: " + str(extra)) if extra else "")


    tmp = tempfile.mkdtemp(prefix="watch2-862-")
    lock = os.path.join(tmp, "watch2.lock")
    mod.LOCK_FILE = lock
    acquire = getattr(mod, "acquire_single_instance_lock", None)
    send_heartbeat = getattr(mod, "send_heartbeat", None)
    lock_status = getattr(mod, "lock_status", None)

    beats = []
    mod.mcp_call = lambda name, args, timeout=20: (
        beats.append((name, dict(args))), {"ok": True})[1]

    # 1) no lock information at all: fields unknown/null, no error
    status = lock_status(lock) if lock_status else None
    check("no lock info -> lockPid/lockRejected unknown, no error",
          status == {"lockPid": None, "lockRejected": None}, status)
    ok = send_heartbeat() if send_heartbeat else None
    check("heartbeat without lock info sends null fields, no error",
          ok is True and beats and beats[-1][0] == "bus_heartbeat"
          and beats[-1][1].get("lockPid") is None
          and beats[-1][1].get("lockRejected") is None,
          beats[-1] if beats else None)

    # 2) holder heartbeat carries both numeric fields
    fd1 = acquire(lock) if acquire else None
    check("first instance acquires lock", fd1 is not None)
    beats.clear()
    ok = send_heartbeat() if send_heartbeat else None
    args = beats[-1][1] if beats else {}
    check("heartbeat carries lockPid (holder pid, numeric)",
          ok is True and args.get("lockPid") == os.getpid(), args)
    check("heartbeat carries lockRejected (numeric, starts 0)",
          args.get("lockRejected") == 0
          and isinstance(args.get("lockRejected"), int), args)

    # 3) second instance refused -> counter increments by one, heartbeat sees it
    fd2 = acquire(lock) if acquire else "missing"
    check("second instance refused while first holds lock", fd2 is None, fd2)
    beats.clear()
    if send_heartbeat:
        send_heartbeat()
    args = beats[-1][1] if beats else {}
    check("rejected second instance increments lockRejected to 1",
          args.get("lockRejected") == 1, args)
    fd2b = acquire(lock) if acquire else "missing"
    status = lock_status(lock) if lock_status else {}
    check("another rejection increments lockRejected to 2",
          fd2b is None and status.get("lockRejected") == 2, status)

    # 4) counter accumulates across processes: a child second instance is
    #    refused and bumps the same counter file; the parent then reads 3.
    child_code = (
        "import importlib.util, os\n"
        "os.environ['BUS_KEY']='x'; os.environ['BUS_TOKEN']='y'\n"
        "os.environ['BUS_AGENT']='worker-test'\n"
        "spec = importlib.util.spec_from_file_location('w', %r)\n"
        "m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)\n"
        "fd = m.acquire_single_instance_lock(%r)\n"
        "print('locked' if fd is not None else 'refused', flush=True)\n"
        % (PATH, lock)
    )
    out = subprocess.run([sys.executable, "-c", child_code],
                         capture_output=True, text=True, timeout=30)
    status = lock_status(lock) if lock_status else {}
    check("counter accumulates across processes (child rejection -> 3)",
          out.stdout.strip() == "refused"
          and status.get("lockRejected") == 3,
          (out.stdout, out.stderr, status))

    # 5) counter survives holder exit: release, re-acquire, count unchanged
    if fd1 is not None:
        os.close(fd1)
        mod._lock_fd = None
    fd3 = acquire(lock) if acquire else None
    status = lock_status(lock) if lock_status else {}
    check("counter persists across holder restart",
          fd3 is not None and status.get("lockRejected") == 3
          and status.get("lockPid") == os.getpid(), status)

    # 6) heartbeat exception (e.g. old relay rejecting new fields) is
    #    swallowed: send_heartbeat reports False, main loop keeps watching.
    def boom(name, args, timeout=20):
        raise RuntimeError("relay exploded")

    mod.mcp_call = boom
    ok = send_heartbeat() if send_heartbeat else "missing"
    check("heartbeat exception swallowed, returns False", ok is False, ok)

    mod.SEQ_FILE = os.path.join(tmp, "seq.txt")
    mod.EVENT_FILE = os.path.join(tmp, "last-event.json")
    with open(mod.SEQ_FILE, "w") as f:
        f.write("7")
    mod.http_get = lambda url, timeout: {"headSeq": 8, "events": [{"seq": 8}]}
    if hasattr(mod, "auto_claim"):
        mod.auto_claim = lambda: []
    # main() re-acquires in-process and would be refused by fd3; release it
    # first so main() is the holder, with the heartbeat still exploding.
    if fd3 is not None:
        os.close(fd3)
        mod._lock_fd = None
    err = io.StringIO()
    with redirect_stderr(err):
        rc = mod.main()
    check("main() survives heartbeat failure, event path exits 10",
          rc == 10 and os.path.exists(mod.EVENT_FILE), (rc, err.getvalue()))

    # 7) corrupt counter / lock contents: unknown or 0, never an error
    bad_lock = os.path.join(tmp, "bad.lock")
    with open(bad_lock, "w") as f:
        f.write("not-a-pid\n")
    with open(bad_lock + ".rejected", "w") as f:
        f.write("garbage\n")
    status = lock_status(bad_lock) if lock_status else None
    check("corrupt lock/counter -> unknown fields, no error",
          status == {"lockPid": None, "lockRejected": None}, status)

    # 8) counter write failure does not affect rejection/watching: counter
    #    path is a directory, increment fails quietly, refusal still works.
    inc = getattr(mod, "increment_lock_rejected", None)
    dir_lock = os.path.join(tmp, "dir.lock")
    os.mkdir(dir_lock + ".rejected")
    result = inc(dir_lock) if inc else "missing"
    check("counter write failure returns None, no exception",
          result is None, result)

    # 9) output carries no token / no paths: lock_status and the second
    #    instance log line contain neither the dummy token nor tmp paths.
    status = lock_status(lock) if lock_status else {}
    blob = json.dumps(status)
    check("lock_status output has no token and no path",
          "dummy-token-862" not in blob and "dummy-key-862" not in blob
          and tmp not in blob, blob)
    holder = acquire(lock) if acquire else None
    # main() in-process is now the second instance (holder fd open above,
    # unless main() earlier left its fd open -- either way it must refuse).
    out_buf, err_buf = io.StringIO(), io.StringIO()
    with redirect_stdout(out_buf), redirect_stderr(err_buf):
        rc = mod.main()
    printed = out_buf.getvalue() + err_buf.getvalue()
    check("second main() exits 0, printed output has no token/path",
          rc == 0 and "dummy-token-862" not in printed
          and "dummy-key-862" not in printed and tmp not in printed,
          (rc, printed))
    if holder is not None:
        os.close(holder)

    print("\n%d passed, %d failed (%s)" % (passed, failed, PATH))
    sys.exit(1 if failed else 0)


class Watch2HeartbeatLock862Tests(unittest.TestCase):
    def test_script_suite(self):
        r = subprocess.run([sys.executable, os.path.abspath(__file__),
                            os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "watch2.py")],
                           capture_output=True, text=True, timeout=120,
                           env={**os.environ, "WATCH2_MERGED_SUITE": "862"})
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("16 passed, 0 failed", r.stdout)

# =====================================================================
# 系统组（system）：真实 flock 与子进程单实例行为。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_watch2_single_instance_853.py
# #853 单实例 flock 去重、kill -9 释放、第二实例静默退出；脚本套件 _run_853 + 包装例。
# ---------------------------------------------------------------------

def _run_853():
    global passed, failed
    PATH = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "watch2.py"))
    os.environ.setdefault("BUS_KEY", "dummy-key")
    os.environ.setdefault("BUS_TOKEN", "dummy-token")
    os.environ.setdefault("BUS_AGENT", "worker-test")

    spec = importlib.util.spec_from_file_location("watch2_under_test", PATH)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    passed = failed = 0


    def check(name, cond, extra=""):
        global passed, failed
        if cond:
            passed += 1
            print("PASS", name)
        else:
            failed += 1
            print("FAIL", name, (":: " + str(extra)) if extra else "")


    tmp = tempfile.mkdtemp(prefix="watch2-853-")
    lock = os.path.join(tmp, "watch2.lock")
    acquire = getattr(mod, "acquire_single_instance_lock", None)

    # 1) lock helper exists and first acquire succeeds, pid recorded
    fd1 = acquire(lock) if acquire else None
    check("first instance acquires lock", fd1 is not None)
    pid_in_file = open(lock).read().strip() if os.path.exists(lock) else ""
    check("lock file records holder pid", pid_in_file == str(os.getpid()), pid_in_file)

    # 2) second acquire while held is refused (no double instance)
    fd2 = acquire(lock) if acquire else "missing"
    check("second instance refused while first holds lock", fd2 is None, fd2)

    # 3) after the holder releases, a new instance can start
    if fd1 is not None:
        os.close(fd1)
    fd3 = acquire(lock) if acquire else None
    check("re-acquire after holder exits/releases", fd3 is not None)
    if fd3 is not None:
        os.close(fd3)

    # 4) stale lock file (dead pid, nobody holding) does not block
    with open(lock, "w") as f:
        f.write("999999\n")
    fd4 = acquire(lock) if acquire else None
    check("stale lock file does not block", fd4 is not None)
    if fd4 is not None:
        os.close(fd4)

    # 5) abnormal exit (kill -9) releases the lock: child holds, parent waits
    child_code = (
        "import importlib.util, os, time\n"
        "os.environ['BUS_KEY']='x'; os.environ['BUS_TOKEN']='y'; os.environ['BUS_AGENT']='worker-test'\n"
        "spec = importlib.util.spec_from_file_location('w', %r)\n"
        "m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)\n"
        "fd = m.acquire_single_instance_lock(%r)\n"
        "print('locked' if fd is not None else 'refused', flush=True)\n"
        "time.sleep(30)\n" % (PATH, lock)
    )
    child = subprocess.Popen([sys.executable, "-c", child_code],
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    line = child.stdout.readline().strip()
    check("child process acquires lock", line == "locked", line)
    fd_while_child = acquire(lock) if acquire else "missing"
    check("parent refused while child holds lock", fd_while_child is None, fd_while_child)
    child.send_signal(signal.SIGKILL)
    child.wait()
    fd_after_kill = acquire(lock) if acquire else None
    check("lock freed after kill -9 (no dead lock)", fd_after_kill is not None)
    if fd_after_kill is not None:
        os.close(fd_after_kill)

    # 6) main() as second instance: exits 0, one log line, never polls/claims
    mod.LOCK_FILE = lock
    mod.SEQ_FILE = os.path.join(tmp, "seq.txt")
    mod.EVENT_FILE = os.path.join(tmp, "last-event.json")
    with open(mod.SEQ_FILE, "w") as f:
        f.write("7")
    polls = []
    mod.http_get = lambda url, timeout: (polls.append(url), time.sleep(0.02),
                                         {"headSeq": 7, "events": []})[2]
    mod.mcp_call = lambda name, args, timeout=20: {"tasks": []}
    mod.HOLD_SECONDS = 0.3
    holder = acquire(lock) if acquire else None
    err = io.StringIO()
    with redirect_stderr(err):
        rc = mod.main()
    log_lines = [l for l in err.getvalue().splitlines() if l.strip()]
    check("second main() exits 0 quietly", rc == 0, rc)
    check("second main() leaves exactly one log line", len(log_lines) == 1, log_lines)
    check("second main() never long-polls", polls == [], polls)
    if holder is not None:
        os.close(holder)

    # 7) normal single instance unchanged: event -> exit 10 + event file
    polls.clear()
    mod.http_get = lambda url, timeout: {"headSeq": 8, "events": [{"seq": 8}]}
    if hasattr(mod, "auto_claim"):
        mod.auto_claim = lambda: []
    rc = mod.main()
    check("single instance event path exits 10", rc == 10, rc)
    check("single instance writes last-event.json",
          os.path.exists(mod.EVENT_FILE) and '"autoClaimed"' in open(mod.EVENT_FILE).read())
    fd_after_main = acquire(lock) if acquire else None
    # main() keeps its fd in-process, so a same-process re-acquire must refuse;
    # that proves the lock is held for the whole hold, not dropped early.
    check("lock held for process lifetime after main()",
          (fd_after_main is None) if acquire else False, fd_after_main)
    if fd_after_main is not None:
        os.close(fd_after_main)

    print("\n%d passed, %d failed (%s)" % (passed, failed, PATH))
    sys.exit(1 if failed else 0)


class Watch2SingleInstance853Tests(unittest.TestCase):
    def test_script_suite(self):
        r = subprocess.run([sys.executable, os.path.abspath(__file__)],
                           capture_output=True, text=True, timeout=120,
                           env={**os.environ, "WATCH2_MERGED_SUITE": "853"})
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("14 passed, 0 failed", r.stdout)


if __name__ == "__main__":
    _suite = os.environ.get("WATCH2_MERGED_SUITE")
    if _suite == "853":
        _run_853()
    elif _suite == "862":
        _run_862()
    else:
        unittest.main(verbosity=2)
