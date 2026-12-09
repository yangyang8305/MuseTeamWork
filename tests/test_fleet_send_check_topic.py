#!/usr/bin/env python3
"""test_fleet_send_check_topic.py — 任务 #718 --check-topic 干跑预检测试。

覆盖 fleet_send.py 新增的 --check-topic <标题> 模式：只跑主题查重
两路（仓库脚本 + 近 30 天任务），打印命中清单与放行／拦截判定，
不建任务、不走用量／在岗／停派守门、不写中转、不写本地日志。
运行：python3 tests/test_fleet_send_check_topic.py（在 task-718 目录下）
或 python3 -m unittest discover -s tests -p 'test_fleet_send_check_topic.py'。
只用标准库；mcp 与三道守门均打桩，不联网、不读真实密钥文件
（被测脚本拷进临时目录，配打桩 relay-key.txt / chovy-agent-token.txt）、
工作树用空临时目录模拟。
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

_MODULE_TMPDIR = None


def _load_fleet_send():
    global _MODULE_TMPDIR
    _MODULE_TMPDIR = tempfile.mkdtemp(prefix="fleet_send_check_topic_mod_")
    root = Path(_MODULE_TMPDIR)
    shutil.copy(WORK / "fleet_send.py", root / "fleet_send.py")
    (root / "relay-key.txt").write_text("test-relay-key\n")
    (root / "chovy-agent-token.txt").write_text("test-chovy-token\n")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_check_topic_under_test", root / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def tearDownModule():
    if _MODULE_TMPDIR:
        shutil.rmtree(_MODULE_TMPDIR, ignore_errors=True)


fleet_send = _load_fleet_send()

TITLE_701 = "UI：总览页告警摘要区只留最高等级＋计数，其余折叠"
TITLE_705 = "性能：控制台增量刷新（/api/state 差量或 SSE）"
TITLE_NEW_PERF = "任务列表渲染虚拟滚动"
TITLE_693_STYLE = "UI：成员卡用量行显示数据时间与过期标记"

# 共享区文件名夹具：含 #701 的折叠测试、若干 console-* 文件、一个
# 无关文件。文件名 token 即查重的仓库一路输入。
SHARED_FIXTURE = {
    "tests/test_console_alert_summary_collapse.mjs",
    "console-overview-slim.html",
    "console-alert-history.html",
    "console-member-detail.html",
    "server-v81.mjs",
    "usage_weekly_report.py",
}


def _recent_fixture():
    """近 30 天任务夹具：#701、#588（折叠）、#705、#693 风格。"""
    now = datetime.now(timezone.utc)
    stamp = (now - timedelta(days=1)).isoformat().replace("+00:00", "Z")
    return [
        {"id": 701, "title": TITLE_701, "status": "done",
         "createdAt": stamp},
        {"id": 588, "title": "收件箱重复消息折叠", "status": "done",
         "createdAt": stamp},
        {"id": 705, "title": TITLE_705, "status": "done",
         "createdAt": stamp},
        {"id": 693, "title": "UI：成员卡用量行", "status": "done",
         "createdAt": stamp},
    ]


class CheckTopicTestCase(unittest.TestCase):
    """--check-topic 干跑的 main 层测试：mcp 打桩、cwd 用空临时目录。"""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self._old_cwd = os.getcwd()
        os.chdir(self.root)
        self.mcp_calls = []
        self._orig_mcp = fleet_send.mcp
        self._orig_usage = fleet_send.usage_guard
        self._orig_live = fleet_send.liveness_guard
        self._orig_pause = fleet_send.pause_guard
        self._orig_create = fleet_send.create_task
        self.fail_mcp = False

        def _stub_mcp(name, args, timeout=30):
            self.mcp_calls.append(name)
            if self.fail_mcp:
                raise RuntimeError("stub mcp down")
            if name == "workspace_list_files":
                return {"files": [{"path": p} for p in SHARED_FIXTURE]}
            if name == "bus_list_tasks":
                return {"tasks": _recent_fixture()}
            raise AssertionError(f"dry run must not call mcp {name!r}")

        fleet_send.mcp = _stub_mcp
        fleet_send.usage_guard = self._forbid("usage_guard")
        fleet_send.liveness_guard = self._forbid("liveness_guard")
        fleet_send.pause_guard = self._forbid("pause_guard")
        fleet_send.create_task = self._forbid("create_task")

    def tearDown(self):
        fleet_send.mcp = self._orig_mcp
        fleet_send.usage_guard = self._orig_usage
        fleet_send.liveness_guard = self._orig_live
        fleet_send.pause_guard = self._orig_pause
        fleet_send.create_task = self._orig_create
        os.chdir(self._old_cwd)
        self._tmp.cleanup()

    @staticmethod
    def _forbid(name):
        def _guard(*args, **kwargs):
            raise AssertionError(f"dry run must not call {name}")
        return _guard

    def _run(self, argv):
        """跑 main(argv)，返回 (exit_code, stdout_json, stderr_text)。"""
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                fleet_send.main(argv)
            except SystemExit as ex:
                code = ex.code
            else:
                code = 0
        text = out.getvalue().strip()
        data = json.loads(text) if text.startswith("{") else None
        return code, data, err.getvalue()

    def test_701_title_blocked_lists_hits(self):
        code, data, err = self._run(
            ["fleet_send.py", "--check-topic", TITLE_701])
        self.assertEqual(code, 6)
        self.assertEqual(data["verdict"], "block")
        self.assertEqual(data["verdict_zh"], "拦截")
        repo_paths = [h["path"] for h in data["repo_hits"]]
        self.assertIn("tests/test_console_alert_summary_collapse.mjs",
                      repo_paths)
        self.assertTrue(all("collapse" in h["matched"]
                            for h in data["repo_hits"]))
        task_ids = [h["id"] for h in data["task_hits"]]
        self.assertIn(701, task_ids)
        self.assertIn(588, task_ids)
        self.assertIn("拦截", err)
        self.assertIn("未建任务", err)

    def test_new_performance_title_allowed(self):
        # #705 同款（控制台性能类新主题）：仓库与任务两路均无命中。
        code, data, err = self._run(
            ["fleet_send.py", "--check-topic", TITLE_NEW_PERF])
        self.assertEqual(code, 0)
        self.assertEqual(data["verdict"], "allow")
        self.assertEqual(data["verdict_zh"], "放行")
        self.assertEqual(data["repo_hits"], [])
        self.assertEqual(data["task_hits"], [])
        self.assertIn("放行", err)

    def test_exact_duplicate_title_blocked(self):
        # 真实重复标题（#705 原标题）：任务一路命中 #705 自身（核心词
        # 增量刷/差量/性能/state/api/sse），仓库一路无命中——夹具里的
        # console-* 文件只含通用词 console（#724 起 console/控制台为
        # 通用词，只含通用词的匹配不构成命中），拦截靠任务一路成立。
        code, data, err = self._run(
            ["fleet_send.py", "--check-topic", TITLE_705])
        self.assertEqual(code, 6)
        self.assertEqual(data["verdict"], "block")
        task_ids = [h["id"] for h in data["task_hits"]]
        self.assertIn(705, task_ids)
        self.assertEqual(data["repo_hits"], [])
        self.assertNotIn("console-alert-history.html",
                         [h["path"] for h in data["repo_hits"]])
        self.assertNotIn("console-overview-slim.html",
                         [h["path"] for h in data["repo_hits"]])

    def test_dry_run_makes_no_writes_or_gates(self):
        code, data, err = self._run(
            ["fleet_send.py", "--check-topic", TITLE_NEW_PERF])
        self.assertEqual(code, 0)
        # 只调两路读接口，不调建任务／发消息；三道守门与建任务
        # 被打桩成“调用即失败”，能跑通即证明干跑没走它们。
        self.assertEqual(sorted(set(self.mcp_calls)),
                         ["bus_list_tasks", "workspace_list_files"])
        self.assertFalse((self.root / "dispatch-transcript.jsonl").exists())
        self.assertFalse((self.root / "dispatch-log.jsonl").exists())
        self.assertEqual(list(self.root.iterdir()), [])

    def test_read_failure_fail_closed(self):
        self.fail_mcp = True
        code, data, err = self._run(
            ["fleet_send.py", "--check-topic", TITLE_701])
        self.assertEqual(code, 1)
        self.assertEqual(data["verdict"], "error")
        self.assertIn("error", data)

    def test_no_topic_terms_allows(self):
        # 只有停用词的标题提不出主题词，无命中即放行。
        code, data, err = self._run(["fleet_send.py", "--check-topic", "测试"])
        self.assertEqual(code, 0)
        self.assertEqual(data["verdict"], "allow")
        self.assertEqual(data["topic_terms"], [])

    def test_generic_only_allows(self):
        # 只含通用词的标题（#693 同款）：不构成命中，放行，但
        # generic_only 记下放行候选数。
        code, data, err = self._run(
            ["fleet_send.py", "--check-topic", TITLE_693_STYLE])
        self.assertEqual(code, 0)
        self.assertEqual(data["verdict"], "allow")
        self.assertEqual(data["repo_hits"], [])
        self.assertEqual(data["task_hits"], [])
        self.assertGreater(data["generic_only"]["task_count"], 0)

    def test_missing_title_usage_error(self):
        code, data, err = self._run(["fleet_send.py", "--check-topic"])
        self.assertEqual(code, 2)
        self.assertIsNone(data)
        self.assertIn("--check-topic", err)

    def test_equals_form(self):
        code, data, err = self._run(
            ["fleet_send.py", f"--check-topic={TITLE_NEW_PERF}"])
        self.assertEqual(code, 0)
        self.assertEqual(data["verdict"], "allow")
        self.assertEqual(data["check_topic"], TITLE_NEW_PERF)


if __name__ == "__main__":
    unittest.main()
