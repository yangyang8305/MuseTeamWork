#!/usr/bin/env python3
"""test_fleet_send_timeout_retry.py — 任务 #579 派发超时读回确认加一次重试测试。

覆盖 fleet_send.py 任务 #579 的改动：bus_create_task 调用超时/
响应丢失后读回确认失败时，睡几秒重试一次（与 #484 同法）；
重试成功找到已建出任务时打印任务号与状态并正常退出，不建
重复任务；两次读回都失败才报错退出，报错里写明需人工核对
中转任务表。只动读回确认相关处，不动用量守门、在岗预检、
停派守门、查重、标题截断五道守门。
任务 #598：派发日志改道临时文件（FLEET_TRANSCRIPT_FILE），打桩派发
不写真实 dispatch-transcript.jsonl。
运行：在 task-579 目录下 python3 tests/test_fleet_send_timeout_retry.py，
或 python3 -m unittest discover -s tests -p 'test_fleet_send_timeout_retry.py'。
只用标准库；mcp 与三道守门均打桩，不联网、不读真实令牌（密钥用
临时目录里的打桩文件）、不动现网文件；time.sleep 打桩，不真睡。
"""
import contextlib
import importlib.util
import io
import json
import os
import shutil
import sys
import tempfile
import types
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK = HERE.parent
TITLE = "派发超时读回重试演练标题"


def _load_fleet_send(tmpdir):
    """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
    模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
    shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
    (tmpdir / "relay-key.txt").write_text("test-bus-key")
    (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test_579", tmpdir / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


class TimeoutRetryTestBase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="fleet579-"))
        self.fleet_send = _load_fleet_send(self.tmp)
        self.work = self.tmp / "worktree"
        self.work.mkdir()
        self._old_cwd = os.getcwd()
        os.chdir(self.work)
        # 任务 #598：派发日志改道临时文件，打桩派发不写真实日志。
        self.transcript_file = self.tmp / "dispatch-transcript.jsonl"
        self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
        os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)
        self.created = []          # bus_create_task 收到过的调用参数
        self.create_mode = "timeout"  # ok | timeout
        self.list_plan = ["ok"]    # 每次 bus_list_tasks 的行为：ok | boom
        self.list_calls = 0
        self.sleep_calls = []      # time.sleep 收到过的秒数
        self.tasks = []            # bus_list_tasks 返回的任务表
        self._orig = {}
        for name in ("usage_guard", "liveness_guard", "pause_guard",
                     "list_shared_files", "mcp", "time"):
            self._orig[name] = getattr(self.fleet_send, name)
        self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
        self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
        self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
        self.fleet_send.list_shared_files = lambda: set()
        self.fleet_send.mcp = self._fake_mcp
        fake_time = types.SimpleNamespace(sleep=self._fake_sleep)
        self.fleet_send.time = fake_time

    def tearDown(self):
        for name, fn in self._orig.items():
            setattr(self.fleet_send, name, fn)
        if self._old_transcript_env is None:
            os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
        else:
            os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
        os.chdir(self._old_cwd)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _fake_sleep(self, seconds):
        self.sleep_calls.append(seconds)

    def _fake_mcp(self, name, args, timeout=30):
        if name == "bus_list_tasks":
            self.list_calls += 1
            mode = (self.list_plan[self.list_calls - 1]
                    if self.list_calls <= len(self.list_plan)
                    else self.list_plan[-1])
            if mode == "boom":
                raise RuntimeError("bus down")
            return {"tasks": list(self.tasks)}
        if name == "bus_create_task":
            self.created.append(args)
            if self.create_mode == "timeout":
                raise TimeoutError("timed out")
            return {"id": 999, "title": args.get("title"),
                    "status": "queued", "assignee": args.get("assignee")}
        raise AssertionError(f"unexpected mcp call: {name}")

    def _run_main(self, argv):
        out = io.StringIO()
        err = io.StringIO()
        code = 0
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                self.fleet_send.main(argv)
            except SystemExit as ex:
                code = ex.code or 0
        return code, out.getvalue(), err.getvalue()

    def _argv(self):
        return ["fleet_send.py", "task", "worker-02", TITLE, "正文"]

    def _task_now(self, task_id, title, offset_s=0, status="queued",
                  assignee="worker-02"):
        created = (datetime.now(timezone.utc)
                   + timedelta(seconds=offset_s))
        return {"id": task_id, "title": title, "status": status,
                "assignee": assignee, "createdAt": _iso(created)}


class TestTimeoutRetry(TimeoutRetryTestBase):
    def test_create_timeout_first_readback_boom_retry_finds_task(self):
        # 验收 1：模拟 #577 场景——创建超时＋首次读回超时，第二次
        # 读回找到任务且不建重复任务，正常退出。
        self.list_plan = ["boom", "ok"]
        self.tasks = [self._task_now(701, TITLE, offset_s=0)]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1, "只建一次任务，不重复建")
        self.assertEqual(self.list_calls, 2, "读回恰好两次")
        self.assertEqual(self.sleep_calls,
                         [self.fleet_send.CREATE_CONFIRM_RETRY_DELAY_S])
        self.assertIn("701", out)
        self.assertIn("queued", out)
        self.assertIn("timeout_confirmed", out)
        self.assertIn("#701", err)
        self.assertIn("未重复建任务", err)

    def test_both_readbacks_fail_errors_with_manual_check(self):
        # 验收 2：两次读回都失败，报错含人工核对提示，exit 1。
        self.list_plan = ["boom", "boom"]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 1, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertEqual(self.list_calls, 2, "读回恰好两次，不多不少")
        self.assertEqual(len(self.sleep_calls), 1)
        self.assertIn("读回失败两次", out)
        self.assertIn("请人工核对", out)
        self.assertIn("中转任务表", out)
        self.assertNotIn("timeout_confirmed", out)

    def test_retry_then_not_created_errors_not_created(self):
        # 首次读回失败、重试读回成功但表里没有任务：未建出，exit 1。
        self.list_plan = ["boom", "ok"]
        self.tasks = []
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 1, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertEqual(self.list_calls, 2)
        self.assertIn("未建出", out)
        self.assertNotIn("请人工核对", out)

    def test_first_readback_success_no_retry_no_sleep(self):
        # 首次读回就成功：不重试、不睡觉，只读一次表。
        self.list_plan = ["ok"]
        self.tasks = [self._task_now(702, TITLE, offset_s=0)]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertEqual(self.list_calls, 1)
        self.assertEqual(self.sleep_calls, [])
        self.assertIn("702", out)
        self.assertIn("timeout_confirmed", out)

    def test_retry_finds_latest_match(self):
        # 重试读回返回多条同标题任务时，取最新的那条。
        self.list_plan = ["boom", "ok"]
        self.tasks = [self._task_now(703, TITLE, offset_s=5),
                      self._task_now(704, TITLE, offset_s=15)]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertIn("704", out)
        self.assertIn("#704", err)

    def test_retry_delay_uses_configured_constant(self):
        # 重试间隔取自 CREATE_CONFIRM_RETRY_DELAY_S 常量，且为正数。
        delay = self.fleet_send.CREATE_CONFIRM_RETRY_DELAY_S
        self.assertIsInstance(delay, (int, float))
        self.assertGreater(delay, 0)
        self.list_plan = ["boom", "ok"]
        self.tasks = [self._task_now(705, TITLE, offset_s=0)]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        self.assertEqual(self.sleep_calls, [delay])

    def test_normal_create_never_reads_back(self):
        # 正常建任务成功时不读回、不重试、不睡觉。
        self.create_mode = "ok"
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertEqual(self.list_calls, 0)
        self.assertEqual(self.sleep_calls, [])
        self.assertIn("999", out)
        self.assertNotIn("timeout_confirmed", out)

    def test_second_readback_error_message_keeps_dispatch_context(self):
        # 两次读回都失败的报错 JSON 里保留派发错误与确认错误，
        # 便于人工核对时定位。
        self.list_plan = ["boom", "boom"]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 1, out + err)
        data = json.loads(out)
        self.assertIn("dispatch_error", data)
        self.assertIn("confirm_error", data)
        self.assertIn("bus down", data["confirm_error"])
        self.assertEqual(data["title"], TITLE)
        self.assertEqual(data["assignee"], "worker-02")


if __name__ == "__main__":
    unittest.main(verbosity=2)
