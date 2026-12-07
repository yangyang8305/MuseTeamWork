#!/usr/bin/env python3
"""test_fleet_send_topic_dupcheck.py — 任务 #571 标题/主题查重测试。

覆盖 fleet_send.py 新增的标题/主题查重层：从标题提主题词（去停用词、
中文同义词映射到英文），查仓库现有同主题脚本（文件名或首行注释）
与近 30 天已派任务；命中拒绝建任务 exit 6，--force 越过；查重读
不到仓库或任务列表时 fail closed。
任务 #598：派发日志改道临时文件（FLEET_TRANSCRIPT_FILE），打桩派发
不写真实 dispatch-transcript.jsonl。
运行：在 task-571 目录下 python3 tests/test_fleet_send_topic_dupcheck.py，
或 python3 -m unittest discover -s tests -p 'test_fleet_send_topic_dupcheck.py'。
只用标准库；mcp 与三道守门均打桩，不联网、不读真实令牌（密钥用
临时目录里的打桩文件）、不动现网文件。测试按仓库布局跑：用临时
工作树模拟仓库（含 weekly_usage_report.py），不把实时数值写死。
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
        self.tmp = Path(tempfile.mkdtemp(prefix="fleet571-"))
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


class TestExtractTopicWords(TopicTestBase):
    def test_weekly_theme_words(self):
        terms = self.fleet_send.extract_topic_words("用量周报邮件脚本")
        self.assertIn("用量", terms)
        self.assertIn("周报", terms)
        self.assertIn("usage", terms)
        self.assertIn("weekly", terms)
        self.assertIn("report", terms)
        self.assertNotIn("脚本", terms)

    def test_stopwords_only_yields_empty(self):
        terms = self.fleet_send.extract_topic_words("做一个新任务改脚本")
        self.assertEqual(terms, set())

    def test_english_title_words(self):
        terms = self.fleet_send.extract_topic_words(
            "weekly usage report mailer")
        self.assertIn("weekly", terms)
        self.assertIn("usage", terms)
        self.assertIn("report", terms)
        self.assertNotIn("py", terms)

    def test_generic_test_word_yields_no_topic(self):
        # 总管 2026-12-07 补：单凭“测试”不算主题（仓库到处是 test* 文件），
        # 否则标题“写测试”会被 tests/test_watch2.py 误拦。
        terms = self.fleet_send.extract_topic_words("写测试")
        self.assertEqual(terms, set())
        terms = self.fleet_send.extract_topic_words("fix test_385 flaky")
        self.assertNotIn("test", terms)
        self.assertNotIn("测试", terms)
        self.assertIn("fix", terms)


class TestCheckTopicRepo(TopicTestBase):
    def test_weekly_theme_hits_repo_filename(self):
        self._write_repo_script("weekly_usage_report.py",
                                "#!/usr/bin/env python3\n")
        hits = self.fleet_send.check_topic_repo(
            self.fleet_send.extract_topic_words("用量周报邮件脚本"),
            str(self.work), set())
        self.assertEqual([h[0] for h in hits], ["weekly_usage_report.py"])
        self.assertEqual(hits[0][1], "工作树")
        self.assertIn("usage", hits[0][2])

    def test_shared_b64_name_counts_as_same_file(self):
        hits = self.fleet_send.check_topic_repo(
            self.fleet_send.extract_topic_words("用量周报邮件脚本"),
            str(self.work), {"weekly_usage_report.py.b64"})
        self.assertEqual([h[0] for h in hits],
                         ["weekly_usage_report.py.b64"])
        self.assertEqual(hits[0][1], "共享区")

    def test_unrelated_theme_passes(self):
        self._write_repo_script("weekly_usage_report.py",
                                "#!/usr/bin/env python3\n")
        hits = self.fleet_send.check_topic_repo(
            self.fleet_send.extract_topic_words("控制台成员头像"),
            str(self.work), set())
        self.assertEqual(hits, [])

    def test_docstring_comment_match(self):
        self._write_repo_script(
            "other_name.py",
            "#!/usr/bin/env python3\n# 用量周报：每周用量汇总\n")
        hits = self.fleet_send.check_topic_repo(
            self.fleet_send.extract_topic_words("用量周报邮件脚本"),
            str(self.work), set())
        self.assertEqual([h[0] for h in hits], ["other_name.py"])


class TestCheckTopicTasks(TopicTestBase):
    def test_recent_same_theme_task_hits(self):
        self.tasks = [self._task(567, "用量周报邮件脚本", 5)]
        recent = self.fleet_send.list_recent_tasks(now=NOW)
        hits = self.fleet_send.check_topic_tasks(
            self.fleet_send.extract_topic_words("用量周报邮件脚本"), recent)
        self.assertEqual([h[0] for h in hits], [567])

    def test_task_older_than_30_days_not_hit(self):
        self.tasks = [self._task(500, "用量周报邮件脚本", 40)]
        recent = self.fleet_send.list_recent_tasks(now=NOW)
        self.assertEqual(recent, [])
        hits = self.fleet_send.check_topic_tasks(
            self.fleet_send.extract_topic_words("用量周报邮件脚本"), recent)
        self.assertEqual(hits, [])

    def test_cancelled_task_not_hit(self):
        self.tasks = [self._task(568, "用量周报邮件脚本", 2,
                                 status="cancelled")]
        recent = self.fleet_send.list_recent_tasks(now=NOW)
        self.assertEqual(recent, [])
        hits = self.fleet_send.check_topic_tasks(
            self.fleet_send.extract_topic_words("用量周报邮件脚本"), recent)
        self.assertEqual(hits, [])


class TestMainTopicGate(TopicTestBase):
    def test_redispatch_weekly_theme_blocked_exit6(self):
        self._write_repo_script("weekly_usage_report.py",
                                "#!/usr/bin/env python3\n")
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "usage_weekly_report.py", "worker-02", "用量周报邮件脚本",
             "再派一次用量周报"])
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])
        self.assertIn("weekly_usage_report.py", out)
        self.assertIn("topic_hits", out)
        self.assertIn("同主题脚本已存在", err)

    def test_unrelated_theme_passes(self):
        self._write_repo_script("weekly_usage_report.py",
                                "#!/usr/bin/env python3\n")
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables", "new_avatar.py",
             "worker-02", "控制台成员头像", "做头像"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertEqual(self.created[0]["title"], "控制台成员头像")

    def test_force_bypasses_topic_check(self):
        self._write_repo_script("weekly_usage_report.py",
                                "#!/usr/bin/env python3\n")
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--force", "--deliverables",
             "usage_weekly_report.py", "worker-02", "用量周报邮件脚本",
             "总管显式越过"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)

    def test_modify_same_script_not_blocked(self):
        # 改脚本本身：仓库里的同名脚本是被改对象，不是重复实现。
        self._write_repo_script("fleet_send.py",
                                "#!/usr/bin/env python3\n")
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "task-999/fleet_send.py", "worker-02",
             "fleet_send.py 查重再升级", "改查重逻辑"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)

    def test_generic_test_title_allowed_despite_test_files(self):
        # 总管 2026-12-07 补：标题只有“测试”时，即使工作树里有 test 文件
        # 也不拦；具体词（385）仍可定位主题，不受影响。
        (self.work / "tests").mkdir(exist_ok=True)
        self._write_repo_script("tests/test_watch2.py", "# 已存在\n")
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "tests/test_new.py", "worker-01", "写测试", "写个新测试"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)

    def test_fail_closed_when_task_list_unreadable(self):
        self._write_repo_script("weekly_usage_report.py",
                                "#!/usr/bin/env python3\n")

        def _boom(name, args, timeout=30):
            raise RuntimeError("bus down")

        self.fleet_send.mcp = _boom
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "usage_weekly_report.py", "worker-02", "用量周报邮件脚本",
             "正文"])
        self.assertEqual(code, 1, out + err)
        self.assertEqual(self.created, [])
        self.assertIn("无法完成主题查重", out)


if __name__ == "__main__":
    unittest.main(verbosity=2)
