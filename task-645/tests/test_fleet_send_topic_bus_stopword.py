#!/usr/bin/env python3
"""test_fleet_send_topic_bus_stopword.py — 任务 #645 主题查重通用词
bus 误拦修复测试。

背景：#644 派发标题「bus_list_tasks 分页：limit/offset 参数」时，
主题词 bus 命中 #404（补齐 bus-call.sh）与 #375（bus_send 回
chovy）两件旧任务被拦 exit 6，两件与分页任务主题不同；与 #602
的「自动」/automatic 通用词误拦同款。
修复（与 #602 同款停用词方案，未选多词相交）：bus 与
bus_list_tasks 进 TOPIC_GENERIC_EN；具体词（分页、limit、offset
等）仍可定位主题，真重复照样拦。bus 是 ASCII token，进不了中文
TOPIC_STOPWORDS，故只动英文通用词一处。
运行：在 task-645 目录下
python3 tests/test_fleet_send_topic_bus_stopword.py，
或 python3 -m unittest discover -s tests
-p 'test_fleet_send_topic_bus_stopword.py'。
只用标准库；mcp 与三道守门均打桩，不联网、不读真实令牌（密钥用
临时目录里的打桩文件）、不动现网文件。测试按仓库布局跑：用临时
工作树模拟仓库，不把实时数值写死。
"""
import contextlib
import importlib.util
import io
import os
import shutil
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK = HERE.parent
NOW = datetime(2026, 12, 8, 15, 0, 0, tzinfo=timezone.utc)

TITLE_644 = "bus_list_tasks 分页：limit/offset 参数"
TITLE_404 = "补齐 bus-call.sh，跑通 test_385 结合/系统层"
TITLE_375 = ("冒烟：读文件算 sha256 回写（标题截断防护现网验证：本标题故意写到三百字以上，"
    "派发脚本应把它截断到三百字并把完整标题追加进任务正文开头；成员收到的任务正文开头应为"
    "完整标题、任务标题本身应为截断后的前三百字；总管随后会在中转上核对该任务的标题长度确为"
    "三百字且正文开头确为完整标题；另请注意存储是 fleet-ws（8378 /files/），不是中转共享区 "
    "workspace；回写文件与源文件都在 fleet-ws 根目录；读文件算 sha256 后写回结果文件，完成后 "
    "bus_send 回 chovy 并标完成；补充：若派发脚本未截断、标题原样超长入库，成员回报时请在正文"
    "第一句写明实际收到")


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
        self.tmp = Path(tempfile.mkdtemp(prefix="fleet645-"))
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

    def _bus_old_tasks(self):
        # 只与新标题共享「bus」的旧活（取自真实任务表标题）：
        # 修复后它们都不应再命中。
        self.tasks = [
            self._task(404, TITLE_404, 1),
            self._task(375, TITLE_375, 1),
        ]

    def _bus_repo_files(self):
        # 文件名与首行注释含 bus，但不含其他主题词的旧脚本。
        self._write_repo_script(
            "bus-call.sh",
            "#!/bin/bash\n# GhostBus MCP helper\n")


class TestBusStopword(TopicTestBase):
    def test_bus_removed_but_specific_terms_kept(self):
        # 验收直验：标题 bus_list_tasks 分页的主题词不再含 bus。
        terms = self.fleet_send.extract_topic_words(TITLE_644)
        self.assertNotIn("bus", terms)
        self.assertNotIn("bus_list_tasks", terms)
        # 具体词仍在：停用词只收通用词，不掏空主题。
        self.assertIn("分页", terms)
        self.assertIn("limit", terms)
        self.assertIn("offset", terms)

    def test_bus_only_title_yields_no_bus(self):
        terms = self.fleet_send.extract_topic_words("bus_list_tasks")
        self.assertNotIn("bus", terms)
        self.assertEqual(self.fleet_send.extract_topic_words("bus"), set())

    def test_bus_in_generic_stopwords(self):
        self.assertIn("bus", self.fleet_send.TOPIC_GENERIC_EN)
        self.assertIn("bus_list_tasks", self.fleet_send.TOPIC_GENERIC_EN)

    def test_bus_only_old_tasks_no_longer_hit(self):
        self._bus_old_tasks()
        recent = self.fleet_send.list_recent_tasks(now=NOW)
        hits = self.fleet_send.check_topic_tasks(
            self.fleet_send.extract_topic_words(TITLE_644), recent)
        self.assertEqual(hits, [])

    def test_bus_only_repo_files_no_longer_hit(self):
        self._bus_repo_files()
        hits = self.fleet_send.check_topic_repo(
            self.fleet_send.extract_topic_words(TITLE_644),
            str(self.work), set())
        self.assertEqual(hits, [])

    def test_english_bus_repo_head_no_longer_hit(self):
        # 首行只含通用词 bus（不含分页等具体词），修复后不应再命中。
        self._write_repo_script(
            "bus-call.sh",
            "#!/bin/bash\n# bus send helper\n")
        hits = self.fleet_send.check_topic_repo(
            self.fleet_send.extract_topic_words(
                "bus_list_tasks 分页：limit/offset 参数"),
            str(self.work), set())
        self.assertEqual(hits, [])


class TestMainBusGate(TopicTestBase):
    def test_redispatch_bus_theme_passes_exit0(self):
        self._bus_old_tasks()
        self._bus_repo_files()
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "core-listtasks-page.patch", "worker-02",
             TITLE_644, "重派一次 bus_list_tasks 分页任务"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertEqual(self.created[0]["title"], TITLE_644)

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
        # 同标题旧任务仍命中具体词（分页、limit、offset）：停用词只去
        # 通用词，不把真重复放过去。#644 本身就是同标题已建任务。
        self.tasks = [self._task(644, TITLE_644, 0)]
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "core-listtasks-page2.patch", "worker-02",
             TITLE_644, "原样再派一次"])
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])
        self.assertIn("644", out)


if __name__ == "__main__":
    unittest.main(verbosity=2)
