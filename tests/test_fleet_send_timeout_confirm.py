#!/usr/bin/env python3
"""test_fleet_send_timeout_confirm.py — 任务 #573 派发超时自动读回确认测试。

覆盖 fleet_send.py 新增的派发超时读回确认层：bus_create_task 调用
超时或响应丢失时，按标题加创建时间窗口读中转任务表确认是否已建出；
已建出则打印任务号与状态并正常退出（不重复建任务），未建出才报错
退出；读回本身失败时报错并明确提示人工核对。只动派发调用与超时
处理，不动用量、在岗、停派、查重四道守门与标题截断。
任务 #598：派发日志改道临时文件（FLEET_TRANSCRIPT_FILE），打桩派发
不写真实 dispatch-transcript.jsonl。
运行：在 task-573 目录下 python3 tests/test_fleet_send_timeout_confirm.py，
或 python3 -m unittest discover -s tests -p 'test_fleet_send_timeout_confirm.py'。
只用标准库；mcp 与三道守门均打桩，不联网、不读真实令牌（密钥用
临时目录里的打桩文件）、不动现网文件。测试按仓库布局跑：用临时
工作树模拟仓库，不把实时数值写死——main 流程的任务创建时间以
调用时的当前时间为锚（前后偏移秒数），纯函数测试用固定时间锚。
"""
import contextlib
import importlib.util
import io
import json
import os
import shutil
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK = HERE.parent
NOW = datetime(2026, 12, 6, 15, 0, 0, tzinfo=timezone.utc)
TITLE = "派发超时读回确认演练标题"


def _load_fleet_send(tmpdir):
    """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
    模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
    shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
    (tmpdir / "relay-key.txt").write_text("test-bus-key")
    (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test_573", tmpdir / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


class TimeoutConfirmTestBase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="fleet573-"))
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
        self.create_mode = "ok"    # ok | timeout
        self.list_mode = "ok"      # ok | boom
        self.tasks = []            # bus_list_tasks 返回的任务表
        self._orig = {}
        for name in ("usage_guard", "liveness_guard", "pause_guard",
                     "list_shared_files", "mcp"):
            self._orig[name] = getattr(self.fleet_send, name)
        self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
        self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
        self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
        self.fleet_send.list_shared_files = lambda: set()
        self.fleet_send.mcp = self._fake_mcp

    def tearDown(self):
        for name, fn in self._orig.items():
            setattr(self.fleet_send, name, fn)
        if self._old_transcript_env is None:
            os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
        else:
            os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
        os.chdir(self._old_cwd)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _fake_mcp(self, name, args, timeout=30):
        if name == "bus_list_tasks":
            if self.list_mode == "boom":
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

    def _task(self, task_id, title, created_dt, status="queued",
              assignee="worker-02"):
        return {"id": task_id, "title": title, "status": status,
                "assignee": assignee, "createdAt": _iso(created_dt)}

    def _task_now(self, task_id, title, offset_s=0, **kw):
        return self._task(task_id, title,
                          datetime.now(timezone.utc)
                          + timedelta(seconds=offset_s), **kw)


class TestConfirmCreatedTask(TimeoutConfirmTestBase):
    def test_match_in_window(self):
        self.tasks = [self._task(601, TITLE, NOW + timedelta(seconds=10))]
        found = self.fleet_send.confirm_created_task(
            TITLE, "worker-02", NOW, now=NOW + timedelta(seconds=20))
        self.assertEqual(found["id"], 601)

    def test_old_same_title_outside_window_not_matched(self):
        # 10 分钟前的同标题任务不是本次建出的。
        self.tasks = [self._task(602, TITLE, NOW - timedelta(minutes=10))]
        found = self.fleet_send.confirm_created_task(
            TITLE, "worker-02", NOW, now=NOW + timedelta(seconds=20))
        self.assertIsNone(found)

    def test_other_assignee_not_matched(self):
        self.tasks = [self._task(603, TITLE, NOW + timedelta(seconds=10),
                                 assignee="worker-01")]
        found = self.fleet_send.confirm_created_task(
            TITLE, "worker-02", NOW, now=NOW + timedelta(seconds=20))
        self.assertIsNone(found)

    def test_cancelled_not_matched(self):
        self.tasks = [self._task(604, TITLE, NOW + timedelta(seconds=10),
                                 status="cancelled")]
        found = self.fleet_send.confirm_created_task(
            TITLE, "worker-02", NOW, now=NOW + timedelta(seconds=20))
        self.assertIsNone(found)

    def test_latest_match_wins(self):
        self.tasks = [self._task(605, TITLE, NOW + timedelta(seconds=5)),
                      self._task(606, TITLE, NOW + timedelta(seconds=15))]
        found = self.fleet_send.confirm_created_task(
            TITLE, "worker-02", NOW, now=NOW + timedelta(seconds=20))
        self.assertEqual(found["id"], 606)

    def test_list_failure_raises(self):
        self.list_mode = "boom"
        with self.assertRaises(RuntimeError):
            self.fleet_send.confirm_created_task(
                TITLE, "worker-02", NOW, now=NOW)


class TestMainTimeoutConfirm(TimeoutConfirmTestBase):
    def _argv(self):
        return ["fleet_send.py", "task", "worker-02", TITLE, "正文"]

    def test_timeout_then_already_created_exits_zero_no_duplicate(self):
        self.create_mode = "timeout"
        self.tasks = [self._task_now(607, TITLE, offset_s=0)]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        # 只调过一次建任务：超时后读回，不再重建。
        self.assertEqual(len(self.created), 1)
        self.assertIn("607", out)
        self.assertIn("queued", out)
        self.assertIn("timeout_confirmed", out)
        self.assertIn("#607", err)
        self.assertIn("未重复建任务", err)

    def test_timeout_then_not_created_errors_exit1(self):
        self.create_mode = "timeout"
        self.tasks = []
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 1, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertIn("未建出", out)
        self.assertNotIn("timeout_confirmed", out)

    def test_timeout_then_old_task_only_errors_exit1(self):
        self.create_mode = "timeout"
        # 窗口外的同标题旧任务不算本次建出。
        self.tasks = [self._task_now(608, TITLE, offset_s=-600)]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 1, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertIn("未建出", out)

    def test_timeout_then_readback_failure_prompts_manual_check(self):
        self.create_mode = "timeout"
        self.list_mode = "boom"
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 1, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertIn("请人工核对", out)
        self.assertIn("中转任务表", out)

    def test_normal_create_succeeds_without_readback(self):
        self.create_mode = "ok"
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertIn("999", out)
        self.assertNotIn("timeout_confirmed", out)
        # 正常成功不读任务表：即使任务表读不到也不影响。
        self.list_mode = "boom"
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)


if __name__ == "__main__":
    unittest.main(verbosity=2)
