#!/usr/bin/env python3
"""test_fleet_send_topic_generic.py — 任务 #698 主题查重通用词
ui/usage/member/agent 误拦修复测试。

背景：10:49 轮 #693 首派时标题「UI：成员卡用量行显示数据时间
与过期标记」被主题查重拦下 exit 6；实测基线下 108 个共享区文件
命中与 102 个近 30 天任务命中全是只含通用词（ui/member/usage
单项），无一含非通用主题词。修复：通用词（ui、usage、member、
agent 及其同义词映射：界面→ui/frontend、用量→usage、成员→
member/agent）不单独构成命中，命中须至少含一个非通用主题词；
通用词只在与非通用词组合命中时才计入命中摘要。未选“多词通用
组合也算命中”：实测 #693 与 #696/#694 等 21 个任务共享 2 个
通用概念、与 #371/#363 共享全部 3 个通用概念，该口径仍会拦住
#693，与验收矛盾。--force 越过时仍算一次主题查重（只查工作树
与近 30 天任务，不拉共享区列表——沿用既有口径：--force 不调
list_shared_files），把命中摘要写进派发日志的 topic_check 字段。
运行：在 task-698 目录下
python3 tests/test_fleet_send_topic_generic.py，
或 python3 -m unittest discover -s tests
-p 'test_fleet_send_topic_generic.py'。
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
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK = HERE.parent
NOW = datetime(2026, 12, 9, 3, 0, 0, tzinfo=timezone.utc)
TITLE_693 = "UI：成员卡用量行显示数据时间与过期标记"
TITLE_696 = "UI：总览页成员墙卡片信息层级"
TITLE_WEEKLY = "用量周报邮件脚本"

# 只与 #693 标题共享通用词的旧任务（取自真实任务表标题）：
# 修复后它们都不应再命中。
GENERIC_ONLY_TASKS = [
    (696, TITLE_696, 1),
    (694, "UI：用量三号迷你条加80与95两线标记", 1),
    (478, "成员详情页停滞诊断快照·界面", 5),
    (690, "用量自报回执自动写回台账", 3),
    (661, "自动改派前核对原成员近期进度", 7),
]
# 只含通用词的共享区文件名（取自真实共享区）。
GENERIC_ONLY_SHARED = {
    "console-member-uptime.html.b64",
    "console-member-detail.html.b64",
    "console-diagnosis-ui.html.b64",
    "console-ws-usage.html.b64",
    "member-protocol.md.b64",
    "server-member-profiles.mjs.b64",
}
EXISTING_TOPIC_SUITES = [
    "test_fleet_send_topic_dupcheck.py",
    "test_fleet_send_topic_auto_stopword.py",
    "test_fleet_send_topic_bus_stopword.py",
]


def _load_fleet_send(tmpdir):
    """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
    模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
    shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
    (tmpdir / "relay-key.txt").write_text("test-bus-key")
    (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test_698", tmpdir / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class TopicTestBase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="fleet698-"))
        self.fleet_send = _load_fleet_send(self.tmp)
        self.work = self.tmp / "worktree"
        self.work.mkdir()
        self._old_cwd = os.getcwd()
        os.chdir(self.work)
        # 任务 #598/#609：派发日志改道临时文件，打桩派发不写真实日志。
        self.transcript_file = self.tmp / "dispatch-transcript.jsonl"
        self.dispatch_log = self.tmp / "dispatch-log.jsonl"
        self._old_env = {}
        for key, path in (("FLEET_TRANSCRIPT_FILE", self.transcript_file),
                          ("FLEET_DISPATCH_LOG_FILE", self.dispatch_log)):
            self._old_env[key] = os.environ.get(key)
            os.environ[key] = str(path)
        self.created = []
        self.tasks = []
        self.shared = set()
        self.list_calls = 0
        self._orig = {}
        for name in ("usage_guard", "liveness_guard", "pause_guard",
                     "list_shared_files", "mcp", "read_head_seq"):
            self._orig[name] = getattr(self.fleet_send, name)
        self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
        self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
        self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
        self.fleet_send.list_shared_files = self._fake_list_shared
        self.fleet_send.mcp = self._fake_mcp
        self.fleet_send.read_head_seq = lambda: 4242

    def tearDown(self):
        for name, fn in self._orig.items():
            setattr(self.fleet_send, name, fn)
        for key, old in self._old_env.items():
            if old is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = old
        os.chdir(self._old_cwd)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _fake_list_shared(self):
        self.list_calls += 1
        return set(self.shared)

    def _fake_mcp(self, name, args, timeout=30):
        if name == "bus_list_tasks":
            return {"tasks": self.tasks}
        if name == "bus_create_task":
            self.created.append(args)
            return {"id": 999, "title": args.get("title"),
                    "status": "queued", "assignee": args.get("assignee")}
        raise AssertionError(f"unexpected mcp call: {name}")

    def _task(self, task_id, title, days_ago, status="done"):
        created = (NOW - timedelta(days=days_ago)).isoformat().replace(
            "+00:00", "Z")
        return {"id": task_id, "title": title, "status": status,
                "createdAt": created}

    def _generic_only_tasks(self):
        self.tasks = [self._task(i, t, d) for i, t, d in GENERIC_ONLY_TASKS]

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
        path = self.work / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(head, encoding="utf-8")

    def _records(self, path):
        if not path.exists():
            return []
        return [json.loads(line) for line in
                path.read_text(encoding="utf-8").splitlines()
                if line.strip()]


class TestGenericTermsNotHit(TopicTestBase):
    def test_pure_generic_title_repo_not_hit(self):
        # 1）纯通用词标题不拦（仓库）：#693 标题对一堆 ui/member/
        # usage 文件，基线下 108 个命中，新口径下 0 个。
        terms = self.fleet_send.extract_topic_words(TITLE_693)
        hits = self.fleet_send.check_topic_repo(
            terms, str(self.work), GENERIC_ONLY_SHARED)
        self.assertEqual(hits, [])
        generic = self.fleet_send.check_topic_repo_generic_only(
            terms, str(self.work), GENERIC_ONLY_SHARED)
        self.assertEqual(len(generic), len(GENERIC_ONLY_SHARED))
        for _path, _where, matched in generic:
            self.assertTrue(
                set(matched) <= self.fleet_send.TOPIC_GENERIC_TERMS,
                f"通用词专属候选只应含通用词：{matched}")

    def test_pure_generic_title_tasks_not_hit(self):
        # 2）纯通用词标题不拦（任务）：#693 标题对只共享通用词的
        # 5 个旧任务，基线下全命中，新口径下 0 个。
        self._generic_only_tasks()
        recent = self.fleet_send.list_recent_tasks(now=NOW)
        terms = self.fleet_send.extract_topic_words(TITLE_693)
        hits = self.fleet_send.check_topic_tasks(terms, recent)
        self.assertEqual(hits, [])
        generic = self.fleet_send.check_topic_tasks_generic_only(
            terms, recent)
        self.assertEqual([h[0] for h in generic],
                         [i for i, _t, _d in GENERIC_ONLY_TASKS])

    def test_generic_terms_still_extracted(self):
        # 3）通用词仍保留在主题词集里（extract 不动）：它们参与
        # 组合命中判定与摘要，只是不再单独构成命中。
        terms = self.fleet_send.extract_topic_words(TITLE_693)
        for word in ("ui", "usage", "member", "agent", "用量", "成员"):
            self.assertIn(word, terms)
        for word in ("ui", "frontend", "界面", "usage", "用量",
                     "member", "agent", "成员"):
            self.assertIn(word, self.fleet_send.TOPIC_GENERIC_TERMS)

    def test_multi_generic_combination_not_hit(self):
        # 4）多词通用组合也不拦：文件名同时含 member+usage、任
        # 务同时含 agent/member/ui/成员，都只是通用词组合。
        self._write_repo_script("member_usage.py",
                                "#!/usr/bin/env python3\n")
        self._generic_only_tasks()
        recent = self.fleet_send.list_recent_tasks(now=NOW)
        terms = self.fleet_send.extract_topic_words(TITLE_693)
        self.assertEqual(
            self.fleet_send.check_topic_repo(terms, str(self.work), set()),
            [])
        self.assertEqual(
            self.fleet_send.check_topic_tasks(terms, recent), [])
        # 该文件确在通用词专属候选里（不是“没扫到”才放行）。
        generic = self.fleet_send.check_topic_repo_generic_only(
            terms, str(self.work), set())
        self.assertEqual([g[0] for g in generic], ["member_usage.py"])
        self.assertEqual(sorted(generic[0][2]), ["member", "usage"])


class TestRealDuplicatesStillBlocked(TopicTestBase):
    def test_real_duplicate_repo_still_blocked(self):
        # 5）真实重复实现仍拦（仓库）：用量周报对
        # weekly_usage_report.py，命中含周报/weekly/report 等
        # 非通用词，exit 6。
        self._write_repo_script("weekly_usage_report.py",
                                "#!/usr/bin/env python3\n")
        terms = self.fleet_send.extract_topic_words(TITLE_WEEKLY)
        hits = self.fleet_send.check_topic_repo(
            terms, str(self.work), set())
        self.assertEqual([h[0] for h in hits], ["weekly_usage_report.py"])
        self.assertIn("weekly", hits[0][2])
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "usage_weekly_report.py", "worker-02", TITLE_WEEKLY,
             "再派一次用量周报"])
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])

    def test_real_duplicate_task_still_blocked(self):
        # 6）真实重复实现仍拦（任务）：同标题旧任务 #567 在近
        # 30 天内，exit 6。
        self.tasks = [self._task(567, TITLE_WEEKLY, 5)]
        recent = self.fleet_send.list_recent_tasks(now=NOW)
        terms = self.fleet_send.extract_topic_words(TITLE_WEEKLY)
        hits = self.fleet_send.check_topic_tasks(terms, recent)
        self.assertEqual([h[0] for h in hits], [567])
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "usage_weekly_report2.py", "worker-02", TITLE_WEEKLY,
             "再派一次用量周报"])
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])
        self.assertIn("567", out)

    def test_identical_specific_title_still_blocked(self):
        # 7）逐字相同的标题仍是真重复：#693 原标题对 #693 自身，
        # 具体词（行显示数据时间/期标记）命中，exit 6。验收说的
        # “#693 同款标题”是同款新标题（具体词不同），不是逐字
        # 重派——逐字重派按既有口径（#602/#645 同款断言）本就该拦。
        self.tasks = [self._task(693, TITLE_693, 1)]
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "console-ui-693b.html", "worker-02", TITLE_693, "原样再派"])
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])
        self.assertIn("693", out)
        self.assertIn("行显示数据时间", out)

    def test_multi_specific_combination_hits(self):
        # 8）多词组合命中：标题与文件/任务共享 ≥2 个非通用主题词
        # （控制台+头像），照样拦。
        self._write_repo_script("console-avatar.html", "<!-- console -->\n")
        terms = self.fleet_send.extract_topic_words("控制台成员头像")
        hits = self.fleet_send.check_topic_repo(
            terms, str(self.work), set())
        self.assertEqual([h[0] for h in hits], ["console-avatar.html"])
        self.assertIn("console", hits[0][2])
        self.assertIn("avatar", hits[0][2])
        self.tasks = [self._task(307, "成员头像：界面", 4)]
        recent = self.fleet_send.list_recent_tasks(now=NOW)
        task_hits = self.fleet_send.check_topic_tasks(terms, recent)
        self.assertEqual([h[0] for h in task_hits], [307])

    def test_single_specific_term_still_hits(self):
        # 9）单个非通用主题词命中也拦：规则不是“须 ≥2 个非通用
        # 词”，单个具体词（头像/avatar）已足够定位主题。
        self._write_repo_script("avatar_tool.py",
                                "#!/usr/bin/env python3\n")
        terms = self.fleet_send.extract_topic_words("控制台成员头像")
        hits = self.fleet_send.check_topic_repo(
            terms, str(self.work), set())
        self.assertEqual([h[0] for h in hits], ["avatar_tool.py"])
        self.assertEqual(hits[0][2], ["avatar"])


class TestMainGenericGate(TopicTestBase):
    def test_693_title_passes_main_exit0(self):
        # 10）#693 同款标题不带 --force 能建出任务：同款新标题
        # （具体词与 #693 不同）+ 通用词文件/任务在场，exit 0。
        # 注：此处标题把“过期标记”换成“过期徽标”，模拟总管复核
        # 用的同款新标题；逐字原标题见上一节第 7 项，仍属真重复。
        self.shared = set(GENERIC_ONLY_SHARED)
        self._generic_only_tasks()
        title = "UI：成员卡用量行显示数据时间与过期徽标"
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "console-ui-693.html", "worker-02", title, "同款新标题"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        records = self._records(self.dispatch_log)
        self.assertEqual(len(records), 1)
        topic_check = records[0]["topic_check"]
        self.assertFalse(topic_check["forced"])
        self.assertEqual(topic_check["topic_hits"], [])
        self.assertGreater(
            topic_check["generic_only"]["repo_count"], 0)
        self.assertGreater(
            topic_check["generic_only"]["task_count"], 0)

    def test_force_logs_topic_summary(self):
        # 11）--force 记录命中：真重复（用量周报）被 --force 越
        # 过时，派发日志里 topic_check.forced 为 True、topic_hits
        # 含周报命中；且 --force 不调 list_shared_files（既有口径）。
        self._write_repo_script("weekly_usage_report.py",
                                "#!/usr/bin/env python3\n")
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--force", "--deliverables",
             "usage_weekly_report.py", "worker-02", TITLE_WEEKLY,
             "总管显式越过"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertEqual(self.list_calls, 0)
        self.assertIn("--force 已越过主题查重", err)
        records = self._records(self.dispatch_log)
        self.assertEqual(len(records), 1)
        topic_check = records[0]["topic_check"]
        self.assertTrue(topic_check["forced"])
        self.assertTrue(topic_check["topic_hits"])
        all_matched = [t for h in topic_check["topic_hits"]
                       for t in h["matched"]]
        # 仓库命中 matched 是文件名英文 token（weekly），任务命中
        # 才是中文原词（周报）；两者任一出现即证明命中被记下。
        self.assertTrue("周报" in all_matched or "weekly" in all_matched,
                        all_matched)
        self.assertIn("generic_only", topic_check)

    def test_force_generic_only_summary_logged(self):
        # 12）--force 下通用词专属候选也记摘要：#693 标题被越过
        # 时 topic_hits 为空、generic_only 记下工作树与任务条数。
        self._write_repo_script("console-member-detail.html",
                                "<!-- member -->\n")
        self._generic_only_tasks()
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--force", "--deliverables",
             "console-ui-693.html", "worker-02", TITLE_693,
             "总管显式越过"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        records = self._records(self.dispatch_log)
        self.assertEqual(len(records), 1)
        topic_check = records[0]["topic_check"]
        self.assertTrue(topic_check["forced"])
        self.assertEqual(topic_check["topic_hits"], [])
        self.assertGreaterEqual(
            topic_check["generic_only"]["repo_count"], 1)
        self.assertEqual(
            topic_check["generic_only"]["task_count"],
            len(GENERIC_ONLY_TASKS))
        # transcript 与 dispatch-log 是同一条记录。
        self.assertEqual(self._records(self.transcript_file), records)

    def test_auto_bus_generic_words_still_excluded(self):
        # 13）既有通用词口径未动：#602 的“自动”/automatic 与
        # #645 的 bus 仍在提取阶段剔掉，具体词仍可定位主题。
        terms = self.fleet_send.extract_topic_words("自动改派前先发进度问询")
        self.assertNotIn("自动", terms)
        self.assertIn("进度问询", terms)
        terms = self.fleet_send.extract_topic_words(
            "bus_list_tasks 分页：limit/offset 参数")
        self.assertNotIn("bus", terms)
        self.assertIn("分页", terms)
        self.assertIn("limit", terms)
        self.assertIn("offset", terms)


class TestExistingTopicSuites(TopicTestBase):
    def test_existing_topic_suites_pass(self):
        # 14）既有查重测试全过：仓库布局下直接跑三套既有主题查重
        # 测试文件（#571/#602/#645），须全过；本文件不在仓库布局
        # （既有测试文件不在 tests/ 下）时跳过，集成后复核。
        missing = [name for name in EXISTING_TOPIC_SUITES
                   if not (WORK / "tests" / name).exists()]
        if missing:
            self.skipTest(f"既有测试文件不在仓库布局：{missing}")
        for name in EXISTING_TOPIC_SUITES:
            proc = subprocess.run(
                [sys.executable, str(WORK / "tests" / name)],
                cwd=str(WORK), capture_output=True, text=True, timeout=300)
            self.assertEqual(proc.returncode, 0,
                             f"{name} 失败：\n{proc.stdout}\n{proc.stderr}")


if __name__ == "__main__":
    unittest.main(verbosity=2)
