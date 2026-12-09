#!/usr/bin/env python3
"""任务 #628：fleet_send.py task 参数防串位测试。

只测本地解析逻辑：模块从临时目录副本加载（附虚拟密钥文件），
建任务调用（create_task）与三道守门全部 monkeypatch 掉，
绝不向 GhostBus 真建任务、绝不联网。

跑法（在 task-628 目录或任意目录）：
  python3 -m unittest tests.test_fleet_send_arg_guard -v
  python3 tests/test_fleet_send_arg_guard.py
"""
import contextlib
import importlib.util
import io
import os
import shutil
import sys
import tempfile
import unittest
import warnings
from pathlib import Path

# 基线模块 import 时用 open(...).read() 读密钥文件（v609 原样），
# 会触发 ResourceWarning，与本次改动无关，测试输出里屏蔽掉。
warnings.filterwarnings("ignore", category=ResourceWarning)

HERE = Path(__file__).resolve().parent
FLEET_SEND = HERE.parent / "fleet_send.py"


def load_module():
    """把 fleet_send.py 拷到临时目录（附虚拟密钥文件）再加载，
    避免 import 时读真实 relay-key.txt / chovy-agent-token.txt。"""
    tmp = Path(tempfile.mkdtemp(prefix="fleet628-test-"))
    shutil.copy(FLEET_SEND, tmp / "fleet_send.py")
    (tmp / "relay-key.txt").write_text("dummy-key", encoding="utf-8")
    (tmp / "chovy-agent-token.txt").write_text("dummy-token",
                                               encoding="utf-8")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test", tmp / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class ArgGuardTest(unittest.TestCase):
    def setUp(self):
        self.mod = load_module()
        self.calls = []
        # 三道守门一律放行；建任务调用记下来但不真发。
        self.mod.usage_guard = lambda a: (False, {"agent": a})
        self.mod.liveness_guard = lambda a: (False, {"agent": a})
        self.mod.pause_guard = lambda a: (False, {"agent": a})
        self.mod.read_head_seq = lambda: None
        self.mod.append_transcript = lambda r: True
        self.mod.append_dispatch_log = lambda r: True

        def fake_create_task(title, body, assignee, since=None,
                             transcript=None):
            self.calls.append({"title": title, "body": body,
                               "assignee": assignee})
            if transcript is not None:
                transcript["outcome"] = "created"
                transcript["task_id"] = 7
                transcript["status"] = "queued"
            return {"id": 7, "status": "queued"}

        self.mod.create_task = fake_create_task

    def run_main(self, argv):
        """跑 main，返回 (exit_code, stdout)。exit_code 为 None 表示正常返回。"""
        buf = io.StringIO()
        try:
            with contextlib.redirect_stdout(buf):
                self.mod.main(argv)
            return None, buf.getvalue()
        except SystemExit as ex:
            return ex.code, buf.getvalue()

    def test_title_flag_after_member_rejected(self):
        """--title 在成员名之后：拒绝建任务，exit 非零。"""
        with self.assertRaises(SystemExit) as ctx:
            self.mod.parse_task_args(["worker-01", "--title", "x"])
        self.assertNotEqual(ctx.exception.code, 0)
        code, out = self.run_main(
            ["fleet_send.py", "task", "worker-01", "--title", "x"])
        self.assertNotEqual(code, 0)
        self.assertEqual(self.calls, [])  # 解析阶段即退出，未建任务

    def test_body_flag_after_member_rejected(self):
        """--body 在成员名之后：拒绝建任务，exit 非零。"""
        with self.assertRaises(SystemExit) as ctx:
            self.mod.parse_task_args(
                ["worker-01", "标题", "--body", "正文"])
        self.assertNotEqual(ctx.exception.code, 0)
        code, out = self.run_main(
            ["fleet_send.py", "task", "worker-01", "标题", "--body", "正文"])
        self.assertNotEqual(code, 0)
        self.assertEqual(self.calls, [])  # 解析阶段即退出，未建任务

    def test_rejection_prints_correct_usage(self):
        """拒绝时打印正确用法：选项必须在成员名之前。"""
        try:
            self.mod.parse_task_args(["worker-01", "--title", "x"])
        except SystemExit as ex:
            msg = str(ex)
        self.assertIn(
            "fleet_send.py task [--force] [--high-risk] [--deliverables <路径,...>] "
            "[--baseline <共享区 .b64 文件名>] [--local-path <仓库内路径>] "
            "[--refresh-baseline] [--override-reason <文本>] <成员> <标题> <正文>", msg)
        self.assertIn("必须写在成员名之前", msg)

    def test_normal_dispatch_unaffected(self):
        """正常派发不受影响：解析通过，建任务调用拿到正确参数。"""
        force, dlvs, assignee, title, body = self.mod.parse_task_args(
            ["worker-01", "标题", "正文"])
        self.assertEqual((force, dlvs, assignee, title, body),
                         (False, [], "worker-01", "标题", "正文"))
        code, out = self.run_main(
            ["fleet_send.py", "task", "worker-01", "标题", "正文"])
        self.assertIsNone(code)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.calls[0], {"title": "标题", "body": "正文",
                                         "assignee": "worker-01"})

    def test_force_still_works(self):
        """--force 在成员名之前仍可用，且一路传到派发。"""
        force, dlvs, assignee, title, body = self.mod.parse_task_args(
            ["--force", "worker-01", "标题", "正文"])
        self.assertTrue(force)
        code, out = self.run_main(
            ["fleet_send.py", "task", "--force", "worker-01", "标题", "正文"])
        self.assertIsNone(code)
        self.assertEqual(len(self.calls), 1)
        self.assertIn('"forced": true', out)

    def test_deliverables_before_member_still_works(self):
        """--deliverables 在成员名之前仍可用。"""
        force, dlvs, assignee, title, body = self.mod.parse_task_args(
            ["--deliverables", "a.py,b.py", "worker-01", "标题", "正文"])
        self.assertEqual(dlvs, ["a.py", "b.py"])
        self.assertEqual(assignee, "worker-01")

    def test_body_with_dashes_inside_not_blocked(self):
        """正文中间含 -- 不拦截：只拦以 -- 开头的标题/正文。"""
        force, dlvs, assignee, title, body = self.mod.parse_task_args(
            ["worker-01", "标题", "正文 -- 补充"])
        self.assertEqual(body, "正文 -- 补充")
        code, out = self.run_main(
            ["fleet_send.py", "task", "worker-01", "标题", "正文 -- 补充"])
        self.assertIsNone(code)
        self.assertEqual(len(self.calls), 1)

    def test_help_contains_correct_format(self):
        """--help 含正确格式说明：完整用法行 + 选项必须在成员名之前。"""
        for argv in (["fleet_send.py", "--help"],
                     ["fleet_send.py", "task", "--help"]):
            code, out = self.run_main(argv)
            self.assertEqual(code, 0)
            self.assertIn(
                "fleet_send.py task [--force] [--high-risk] [--deliverables <路径,...>] "
                "[--baseline <共享区 .b64 文件名>] [--local-path <仓库内路径>] "
                "[--refresh-baseline] [--override-reason <文本>] <成员> <标题> <正文>", out)
            self.assertIn("必须写在成员名之前", out)
            self.assertEqual(self.calls, [])  # --help 不建任务


if __name__ == "__main__":
    unittest.main(verbosity=2)
