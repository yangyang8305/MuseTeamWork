#!/usr/bin/env python3
"""test_fleet_send_topic_generic2.py — 任务 #708 主题查重领域通用词
alert/overview/告警/总览/计数/摘要误拦修复测试（修法 a）。

背景：#698 只收了 ui/usage/member/agent 四组通用词；12:49 轮
#701 首派时标题「UI：总览页告警摘要区只留最高等级＋计数，其余
折叠」仍被拦 exit 6，命中全是 alert/overview/告警/总览/计数这
类单领域通用词——实测基线（v708）下 5 个共享区文件名只含
alert/overview、近 30 天 #245/#246/#213 等只含 alert/告警，无
一是“总览页告警摘要折叠”本身（共享区 69 个文件名含 alert、
19 个含 overview）。修法 (a)：告警/总览/计数/摘要（中英三方写
法，计数→count、摘要→summary 为本轮新补同义词映射）扩进
TOPIC_GENERIC_TERMS，不单独构成命中；折叠/collapse 是区分动
作，不进通用集、只补同义词映射以便分词切出干净主题词、改述重
复仍能撞上；“其余”因分词切出后成泛指词，收进 TOPIC_STOPWORDS。
未选修法 (b)（须含 ≥2 个不同非通用概念）：那会改动所有主题的
命中语义、可能漏拦真重复（#698 同款理由），且本轮误拦纯属通用
词表缺词，补表即够。extract_topic_words 与 _topic_match_is_hit
不动；只改 TOPIC_SYNONYMS、TOPIC_GENERIC_TERMS、TOPIC_STOPWORDS
三处集合与相关注释。
运行：在 task-708 目录下
python3 tests/test_fleet_send_topic_generic2.py，
或 python3 -m unittest discover -s tests
-p 'test_fleet_send_topic_generic2.py'。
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
TITLE_701 = "UI：总览页告警摘要区只留最高等级＋计数，其余折叠"
TITLE_701_REWORDED = "UI：总览页告警摘要只显示最高等级，其余折叠"
TITLE_WEEKLY = "用量周报邮件脚本"

# 只与 #701 标题共享领域通用词的旧任务（#245/#246/#213 取自真实
# 任务表标题，#301 为同款构造）：修复后它们都不应再命中。
GENERIC_ONLY_TASKS_701 = [
    (245, "告警推送静默规则", 3),
    (246, "总览页瘦身", 4),
    (213, "告警摘要", 5),
    (301, "告警计数展示", 2),
]
# 只含领域通用词的共享区文件名（前 5 个取自真实共享区，后 2 个
# 为同款构造，覆盖 count/summary 英文侧）。
GENERIC_ONLY_SHARED_701 = {
    "alert_push.py",
    "alert_watchdog.py.b64",
    "alert_push-silence.py.b64",
    "console-overview-slim.html.b64",
    "test_console_overview_slim.mjs.b64",
    "alert_count.py",
    "overview_summary.html",
}
EXISTING_TOPIC_SUITES = [
    "test_fleet_send_topic_dupcheck.py",
    "test_fleet_send_topic_auto_stopword.py",
    "test_fleet_send_topic_bus_stopword.py",
    "test_fleet_send_topic_generic.py",
]


def _load_fleet_send(tmpdir):
    """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
    模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
    shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
    (tmpdir / "relay-key.txt").write_text("test-bus-key")
    (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test_708", tmpdir / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class TopicTestBase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="fleet708-"))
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

    def _generic_only_tasks_701(self):
        self.tasks = [self._task(i, t, d)
                      for i, t, d in GENERIC_ONLY_TASKS_701]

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


class TestAlertOverviewGenericNotHit(TopicTestBase):
    def test_701_title_repo_not_hit(self):
        # 1）#701 标题不拦（仓库）：基线下 5 个共享区文件名只含
        # alert/overview 即命中，新口径下 0 个；且这 7 个文件确
        # 在通用词专属候选里（不是“没扫到”才放行）。
        terms = self.fleet_send.extract_topic_words(TITLE_701)
        hits = self.fleet_send.check_topic_repo(
            terms, str(self.work), GENERIC_ONLY_SHARED_701)
        self.assertEqual(hits, [])
        generic = self.fleet_send.check_topic_repo_generic_only(
            terms, str(self.work), GENERIC_ONLY_SHARED_701)
        self.assertEqual(len(generic), len(GENERIC_ONLY_SHARED_701))
        for _path, _where, matched in generic:
            self.assertTrue(
                set(matched) <= self.fleet_send.TOPIC_GENERIC_TERMS,
                f"通用词专属候选只应含通用词：{matched}")

    def test_701_title_tasks_not_hit(self):
        # 2）#701 标题不拦（任务）：#245/#246/#213/#301 只共享
        # alert/overview/告警/总览/计数，基线下全命中，新口径下
        # 0 个；通用词专属候选按 id 全在。
        self._generic_only_tasks_701()
        recent = self.fleet_send.list_recent_tasks(now=NOW)
        terms = self.fleet_send.extract_topic_words(TITLE_701)
        hits = self.fleet_send.check_topic_tasks(terms, recent)
        self.assertEqual(hits, [])
        generic = self.fleet_send.check_topic_tasks_generic_only(
            terms, recent)
        self.assertEqual([h[0] for h in generic],
                         [i for i, _t, _d in GENERIC_ONLY_TASKS_701])

    def test_generic_terms_expanded(self):
        # 3）通用词表确已扩进 alert/overview 领域：中英三方写法
        # 齐全；折叠/collapse 是区分动作，不进通用集。
        for word in ("alert", "overview", "告警", "总览",
                     "count", "计数", "summary", "摘要"):
            self.assertIn(word, self.fleet_send.TOPIC_GENERIC_TERMS)
        self.assertEqual(
            self.fleet_send.TOPIC_SYNONYMS.get("计数"), {"count"})
        self.assertEqual(
            self.fleet_send.TOPIC_SYNONYMS.get("摘要"), {"summary"})
        self.assertEqual(
            self.fleet_send.TOPIC_SYNONYMS.get("折叠"), {"collapse"})
        self.assertNotIn("折叠", self.fleet_send.TOPIC_GENERIC_TERMS)
        self.assertNotIn("collapse", self.fleet_send.TOPIC_GENERIC_TERMS)

    def test_synonym_mapping_applied(self):
        # 4）同义词映射生效：计数→count、摘要→summary、折叠→
        # collapse 均进主题词集；“其余”已是停用词，不再成词。
        terms = self.fleet_send.extract_topic_words("告警计数")
        self.assertIn("count", terms)
        self.assertIn("计数", terms)
        terms = self.fleet_send.extract_topic_words("告警摘要折叠")
        for word in ("摘要", "summary", "折叠", "collapse"):
            self.assertIn(word, terms)
        self.assertEqual(
            self.fleet_send.extract_topic_words("其余折叠"),
            {"折叠", "collapse"})
        self.assertIn("其余", self.fleet_send.TOPIC_STOPWORDS)

    def test_multi_generic_combination_not_hit(self):
        # 5）多词领域通用组合也不拦：文件名同时含 alert+count、
        # overview+summary，任务同时含告警+计数+总览，都只是通
        # 用词组合。
        self._write_repo_script("alert_count.py",
                                "#!/usr/bin/env python3\n")
        self._write_repo_script("overview_summary.html",
                                "<!-- overview -->\n")
        self._generic_only_tasks_701()
        recent = self.fleet_send.list_recent_tasks(now=NOW)
        terms = self.fleet_send.extract_topic_words(TITLE_701)
        self.assertEqual(
            self.fleet_send.check_topic_repo(terms, str(self.work), set()),
            [])
        self.assertEqual(
            self.fleet_send.check_topic_tasks(terms, recent), [])
        generic = self.fleet_send.check_topic_repo_generic_only(
            terms, str(self.work), set())
        self.assertEqual(sorted(g[0] for g in generic),
                         ["alert_count.py", "overview_summary.html"])

    def test_english_only_generic_title_not_hit(self):
        # 6）纯英文领域通用词标题也不拦：alert/overview/count/
        # summary/ui 全是通用词，对 alert/overview 文件与旧任务
        # 均不命中。
        terms = self.fleet_send.extract_topic_words(
            "alert overview count summary UI")
        self.assertTrue(
            terms <= self.fleet_send.TOPIC_GENERIC_TERMS,
            f"英文通用词标题的主题词应全是通用词：{terms}")
        hits = self.fleet_send.check_topic_repo(
            terms, str(self.work), GENERIC_ONLY_SHARED_701)
        self.assertEqual(hits, [])
        self._generic_only_tasks_701()
        recent = self.fleet_send.list_recent_tasks(now=NOW)
        self.assertEqual(
            self.fleet_send.check_topic_tasks(terms, recent), [])


class TestRealDuplicatesStillBlocked(TopicTestBase):
    def test_exact_redispatch_701_blocked(self):
        # 7）逐字重派 #701 仍是真重复：#701 自身在近 30 天内，
        # 具体词（折叠/区只留最高等级）命中，exit 6。
        self.tasks = [self._task(701, TITLE_701, 1)]
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "console-overview-701b.html", "worker-02", TITLE_701,
             "原样再派"])
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])
        self.assertIn("701", out)

    def test_reworded_duplicate_still_blocked(self):
        # 8）改述重复仍拦：同款新标题与 #701 共享折叠/collapse
        # 区分动作，check 与派发口径都应命中，exit 6。
        self.tasks = [self._task(701, TITLE_701, 1)]
        recent = self.fleet_send.list_recent_tasks(now=NOW)
        terms = self.fleet_send.extract_topic_words(TITLE_701_REWORDED)
        hits = self.fleet_send.check_topic_tasks(terms, recent)
        self.assertEqual([h[0] for h in hits], [701])
        self.assertIn("折叠", hits[0][2])
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "console-overview-701c.html", "worker-02",
             TITLE_701_REWORDED, "改述再派"])
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])

    def test_real_duplicate_alert_theme_still_blocked(self):
        # 9）真实告警主题重复仍拦：通用词扩表不能把真重复也放
        # 行——新标题与 #245 共享推送/静默等非通用词，exit 6。
        self.tasks = [self._task(245, "告警推送静默规则", 3)]
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "alert_push_v2.py", "worker-02", "告警推送静默规则升级",
             "再派一次告警静默"])
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])
        self.assertIn("245", out)

    def test_single_specific_term_still_hits(self):
        # 10）单个非通用主题词命中也拦：规则不是“须 ≥2 个非通
        # 用词”——修法 (a) 不改命中语义，单个具体词（折叠）已足
        # 够定位主题。
        self._write_repo_script("alert_collapse.py",
                                "#!/usr/bin/env python3\n")
        terms = self.fleet_send.extract_topic_words("告警折叠")
        hits = self.fleet_send.check_topic_repo(
            terms, str(self.work), set())
        self.assertEqual([h[0] for h in hits], ["alert_collapse.py"])
        self.assertIn("collapse", hits[0][2])


class TestMainGeneric2Gate(TopicTestBase):
    def test_701_title_passes_main_exit0(self):
        # 11）#701 同款标题不带 --force 能建出任务：通用词文件/
        # 任务在场，exit 0；派发日志 topic_check 记命中为空、
        # generic_only 记下两路条数。
        self.shared = set(GENERIC_ONLY_SHARED_701)
        self._generic_only_tasks_701()
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "console-overview-701.html", "worker-02", TITLE_701,
             "同款新标题"])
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

    def test_force_generic_only_summary_logged(self):
        # 12）--force 下通用词专属候选也记摘要：#701 标题被越过
        # 时 topic_hits 为空、generic_only 记下工作树与任务条数；
        # 且 --force 不调 list_shared_files（既有口径）。
        self._write_repo_script("alert_overview.py",
                                "#!/usr/bin/env python3\n")
        self._generic_only_tasks_701()
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--force", "--deliverables",
             "console-overview-701.html", "worker-02", TITLE_701,
             "总管显式越过"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertEqual(self.list_calls, 0)
        records = self._records(self.dispatch_log)
        self.assertEqual(len(records), 1)
        topic_check = records[0]["topic_check"]
        self.assertTrue(topic_check["forced"])
        self.assertEqual(topic_check["topic_hits"], [])
        self.assertGreaterEqual(
            topic_check["generic_only"]["repo_count"], 1)
        self.assertEqual(
            topic_check["generic_only"]["task_count"],
            len(GENERIC_ONLY_TASKS_701))


class TestExistingTopicSuites(TopicTestBase):
    def test_existing_topic_suites_pass(self):
        # 13）既有查重测试全过：仓库布局下直接跑四套既有主题查重
        # 测试文件（#571/#602/#645/#698），须全过；本文件不在
        # 仓库布局（既有测试文件不在 tests/ 下）时跳过，集成后复核。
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
