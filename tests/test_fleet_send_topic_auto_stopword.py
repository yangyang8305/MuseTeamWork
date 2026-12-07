#!/usr/bin/env python3
"""test_fleet_send_topic_auto_stopword.py — 任务 #602 主题查重通用词
「自动」误拦修复测试。

背景：队列项标题「自动改派前先发进度问询」因主题词「自动」命中
15 个仓库文件与 13 个近 30 天任务被拦 exit 6，全是自动改派相关
旧活，无一是重复任务；与 #571 的「测试」/test 通用词误拦同款。
修复（与 #571 同款停用词方案，未选多词相交）：「自动」进
TOPIC_STOPWORDS，「automatic」进 TOPIC_GENERIC_EN；具体词
（改派、进度问询等）仍可定位主题，真重复照样拦。
运行：在 task-602 目录下
python3 tests/test_fleet_send_topic_auto_stopword.py，
或 python3 -m unittest discover -s tests
-p 'test_fleet_send_topic_auto_stopword.py'。
只用标准库；mcp 与三道守门均打桩，不联网、不读真实令牌（密钥用
临时目录里的打桩文件）、不动现网文件。测试按仓库布局跑：用临时
工作树模拟仓库，不把实时数值写死。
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


def _load_fleet_send(tmpdir):
    """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
    模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
    shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
    (tmpdir / "relay-key.txt").write_text("test-bus-key")
    (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test", tmpdir / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class TopicTestBase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="fleet602-"))
        self.fleet_send = _load_fleet_send(self.tmp)
        self.work = self.tmp / "worktree"
        self.work.mkdir()
        self._old_cwd = os.getcwd()
        os.chdir(self.work)
        # 任务 #598：派发日志改道临时文件，打桩派发不写真实日志。
        self.transcript_file = self.tmp / "dispatch-transcript.jsonl"
        self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
        os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)
        self.created = []
        self._orig = {}
        for name in ("usage_guard", "liveness_guard", "pause_guard",
                     "list_shared_files", "mcp"):
            self._orig[name] = getattr(self.fleet_send, name)
        self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
        self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
        self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
        self.fleet_send.list_shared_files = lambda: set()
        self.fleet_send.mcp = self._fake_mcp
        self.tasks = []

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
            return {"tasks": self.tasks}
        if name == "bus_create_task":
            self.created.append(args)
            return {"id": 999, "title": args.get("title")}
        raise AssertionError(f"unexpected mcp call: {name}")

    def _task(self, task_id, title, days_ago, status="done"):
        created = (NOW - timedelta(days=days_ago)).isoformat().replace(
            "+00:00", "Z")
        return {"id": task_id, "title": title, "status": status,
                "createdAt": created}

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

    def _write_repo_script(self, name, head):
        (self.work / name).write_text(head, encoding="utf-8")

    def _auto_old_tasks(self):
        # 只与新标题共享「自动」的旧活（取自真实任务表标题）：
        # 修复后它们都不应再命中。
        self.tasks = [
            self._task(534, "控制台自动改派走用量守门", 3),
            self._task(493, "自动改派取消步读回确认加固", 5),
            self._task(275, "控制台自动改派修缺陷：服务号不得当改派目标", 9),
            self._task(266, "控制台自动改派：服务端", 11),
        ]

    def _auto_repo_files(self):
        # 首行注释含「自动」但不含其他主题词的旧脚本。
        self._write_repo_script(
            "server-auto-reassign.mjs",
            "// 自动改派：服务端\n")
        self._write_repo_script(
            "server-auto-reassign-fix.mjs",
            "// 自动改派修缺陷\n")


class TestAutoStopword(TopicTestBase):
    def test_auto_chinese_removed_but_specific_terms_kept(self):
        terms = self.fleet_send.extract_topic_words(
            "自动改派前先发进度问询")
        self.assertNotIn("自动", terms)
        # 具体词仍在：停用词只收通用词，不掏空主题。
        self.assertIn("进度问询", terms)

    def test_auto_only_title_yields_empty(self):
        terms = self.fleet_send.extract_topic_words("自动改派")
        self.assertEqual(terms, set())

    def test_automatic_english_removed_but_specific_terms_kept(self):
        terms = self.fleet_send.extract_topic_words(
            "automatic reassignment progress inquiry")
        self.assertNotIn("automatic", terms)
        self.assertIn("reassignment", terms)
        self.assertIn("progress", terms)
        self.assertIn("inquiry", terms)

    def test_auto_only_old_tasks_no_longer_hit(self):
        self._auto_old_tasks()
        recent = self.fleet_send.list_recent_tasks(now=NOW)
        hits = self.fleet_send.check_topic_tasks(
            self.fleet_send.extract_topic_words("自动改派前先发进度问询"),
            recent)
        self.assertEqual(hits, [])

    def test_auto_only_repo_files_no_longer_hit(self):
        self._auto_repo_files()
        hits = self.fleet_send.check_topic_repo(
            self.fleet_send.extract_topic_words("自动改派前先发进度问询"),
            str(self.work), set())
        self.assertEqual(hits, [])

    def test_english_auto_repo_head_no_longer_hit(self):
        # 首行只含通用词 automatic（不含 reassignment 等具体词），
        # 修复后不应再命中。
        self._write_repo_script(
            "server-auto-reassign.mjs",
            "// automatic dispatch\n")
        hits = self.fleet_send.check_topic_repo(
            self.fleet_send.extract_topic_words(
                "automatic reassignment progress inquiry"),
            str(self.work), set())
        self.assertEqual(hits, [])


class TestMainAutoGate(TopicTestBase):
    def test_redispatch_auto_theme_passes_exit0(self):
        self._auto_old_tasks()
        self._auto_repo_files()
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "server-auto-reassign-inquiry.py", "worker-02",
             "自动改派前先发进度问询", "再派一次自动改派主题任务"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertEqual(self.created[0]["title"], "自动改派前先发进度问询")

    def test_specific_theme_still_blocked(self):
        # 守门未被掏空：真重复（用量周报）照样 exit 6。
        self._write_repo_script("weekly_usage_report.py",
                                "#!/usr/bin/env python3\n")
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "usage_weekly_report.py", "worker-02", "用量周报邮件脚本",
             "再派一次用量周报"])
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])

    def test_identical_specific_title_still_blocked(self):
        # 同标题旧任务仍命中具体词（派前先/进度问询）：停用词只去
        # 通用词，不把真重复放过去。#599 本身就是同标题已完成任务。
        self.tasks = [self._task(599, "自动改派前先发进度问询", 1)]
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "server-auto-reassign-inquiry2.py", "worker-02",
             "自动改派前先发进度问询", "原样再派一次"])
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])
        self.assertIn("599", out)


if __name__ == "__main__":
    unittest.main(verbosity=2)
