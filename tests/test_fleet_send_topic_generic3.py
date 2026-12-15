#!/usr/bin/env python3
"""test_fleet_send_topic_generic3.py — 任务 #724 主题查重通用词再扩测试。

覆盖 fleet_send.py 的 #724 修法（修法 a）：控制台/console、fleet/
send/check/topic、precheck/预检、asof、台账、夹具、覆盖、返工扩进
TOPIC_GENERIC_TERMS，版本号 token（v82/v83）提词时跳过。
夹具模拟 #716/#717/#718/#719 四次首派时的状态：共享区与近 30 天
任务里有那些标题当时撞上的通用词命中（console-* 文件、fleet-*
文件、asof 文件、预检夹具文件、v82 文件、#700/#705/#714 等旧任
务），但 #716-#719 本身尚未建出。断言 #717/#718/#719 三款标题
不带 --force 能建出，真重复（旧任务原标题、改述后仍共享核心词）
仍拦，既有核心词（周报/report）仍拦。
#1590 规格变更（总管已定方案 a，认扫描为核心词）：#724 时 #716
标题靠「扫描」无英文同义词映射才放行，与 #724 注释「扫描是核心
词」自相矛盾；#1586 补扫描→scan 映射后，#716 标题以 scan 命中
fleet-ws-v82-scan.mjs 等文件与 #714 旧任务，应拦截，返工走
--force 或改述。故本件 #716 两处放行断言改为拦截断言（理由：
规格认扫描核心词，非为凑绿改断言），并锁定 --force 仍可派。
运行：python3 tests/test_fleet_send_topic_generic3.py（在 task-724
目录下）或 python3 -m unittest discover -s tests -p
'test_fleet_send_topic_generic3.py'。只用标准库；mcp 与三道守门均
打桩，不联网、不读真实密钥文件（被测脚本拷进临时目录，配打桩
relay-key.txt / chovy-agent-token.txt）、工作树用临时目录模拟。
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

TITLE_716 = "返工 #714：控制台扫描告警补丁改到 v82"
TITLE_717 = "用量台账 asof 时区与格式校验"
TITLE_718 = "fleet_send --check-topic 干跑预检"
TITLE_719 = "夹具预检覆盖 .html 引用"

# 首派时已存在的共享区文件：console-*、fleet-*、asof、预检夹具、
# v82 版本文件、周报脚本（真重复对照）。
SHARED_FIXTURE = {
    "console-alert-history.html.b64",
    "console-overview-slim.html",
    "console-member-detail.html",
    "console-inbox-page.html.b64",
    "fleet_send.py.b64",
    "fleet-ws-v82-scan.mjs",
    "fleet-watch2.py",
    "fleet_ws.py",
    "tests/test_console_usage_card_asof.mjs",
    "tests/test_run_tests_fixture_precheck.py",
    "server-review-precheck-fix.mjs.b64",
    "server-v82.mjs.b64",
    "task-714/fleet-ws-v82-scan.mjs.b64",
    "weekly_usage_report.py",
}

# 首派时已存在的近 30 天任务（#716-#719 本身尚未建出）。
TASKS_FIXTURE = [
    (700, "返工 #696：成员卡两条规则补 margin-top 并订正回报数字"),
    (705, "性能：控制台增量刷新（/api/state 差量或 SSE）"),
    (711, "功能：控制台频道讨论服务端（频道列表／串读取／发串／串内回复）"),
    (712, "功能：控制台频道讨论界面（频道视图／新建讨论／串内回复）"),
    (714, "安全与权限：共享工作区写入内容密钥扫描告警"),
    (693, "UI：成员卡用量行显示数据时间与过期标记"),
    (581, "修复自动催报 asof 解析"),
    (339, "用量自报：更新用量台账"),
    (650, "测试夹具预检返工：基线错版误报"),
    (648, "测试夹具预检"),
    (367, "修复模板派发字段不一致：桩测试覆盖 agent、assignee 四种情况"),
    (362, "总览成员卡片显示真实头像：桩测试覆盖有头像无头像两分支"),
    (567, "用量周报邮件脚本"),
    (675, "控制台实时收件箱改读 journal 合并"),
]


def _load_fleet_send(tmpdir):
    shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
    (tmpdir / "relay-key.txt").write_text("test-bus-key")
    (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_generic2_under_test", tmpdir / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class Generic2TestBase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="fleet724-"))
        self.fleet_send = _load_fleet_send(self.tmp)
        self.work = self.tmp / "worktree"
        self.work.mkdir()
        self._old_cwd = os.getcwd()
        os.chdir(self.work)
        self._old_env = {}
        for key in ("FLEET_TRANSCRIPT_FILE", "FLEET_DISPATCH_LOG_FILE"):
            self._old_env[key] = os.environ.get(key)
            os.environ[key] = str(self.tmp / (key.lower() + ".jsonl"))
        self.created = []
        self._orig = {}
        for name in ("usage_guard", "liveness_guard", "pause_guard",
                     "list_shared_files", "mcp"):
            self._orig[name] = getattr(self.fleet_send, name)
        self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
        self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
        self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
        self.fleet_send.list_shared_files = lambda: set(SHARED_FIXTURE)
        self.fleet_send.mcp = self._fake_mcp
        self.tasks = list(TASKS_FIXTURE)

    def tearDown(self):
        for name, fn in self._orig.items():
            setattr(self.fleet_send, name, fn)
        for key, val in self._old_env.items():
            if val is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = val
        os.chdir(self._old_cwd)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _fake_mcp(self, name, args, timeout=30):
        if name == "bus_list_tasks":
            now = datetime.now(timezone.utc)
            return {"tasks": [
                {"id": i, "title": t, "status": "done",
                 "createdAt": (now - timedelta(days=1)).isoformat()
                 .replace("+00:00", "Z")}
                for i, t in self.tasks]}
        if name == "bus_create_task":
            self.created.append(args)
            return {"id": 999, "title": args.get("title")}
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
        text = out.getvalue().strip()
        # --force 成功时首行 JSON 后还跟人类可读行，只解析首行。
        first = text.splitlines()[0] if text else ""
        data = json.loads(first) if first.startswith("{") else None
        return code, data, out.getvalue(), err.getvalue()

    def _dispatch(self, title):
        return self._run_main(
            ["fleet_send.py", "task", "--deliverables",
             "tests/test_new_724.py", "worker-02", title, "正文"])


class TestFourTitlesDispatch(Generic2TestBase):
    """#717/#718/#719 不带 --force 能建出；#716 按 #1590 规格拦截。

    #716 标题含核心词扫描（#1586 补扫描→scan 映射），对共享区
    scan 文件与 #714 旧任务真命中：不带 --force 应 exit 6 拦截，
    返工走 --force 或改述（总管 #1590 定方案 a）。"""

    def test_716_title_blocked_by_scan_core_word(self):
        code, data, out, err = self._dispatch(TITLE_716)
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])
        self.assertIn("topic_hits", out)
        self.assertIn("714", out)

    def test_716_title_dispatches_with_force(self):
        # 返工路径：--force 越过主题查重仍可建出（打桩 mcp，
        # 不建真任务）。
        code, data, out, err = self._run_main(
            ["fleet_send.py", "task", "--force", "--deliverables",
             "tests/test_new_724.py", "worker-02", TITLE_716, "正文"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertEqual(self.created[0]["title"], TITLE_716)

    def test_717_title_dispatches(self):
        code, data, out, err = self._dispatch(TITLE_717)
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)

    def test_718_title_dispatches(self):
        code, data, out, err = self._dispatch(TITLE_718)
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)

    def test_719_title_dispatches(self):
        code, data, out, err = self._dispatch(TITLE_719)
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)


class TestRealDuplicateStillBlocked(Generic2TestBase):
    """真重复仍拦：旧任务原标题、改述后仍共享核心词。"""

    def test_exact_repeat_of_old_task_blocked(self):
        code, data, out, err = self._dispatch(
            "返工 #696：成员卡两条规则补 margin-top 并订正回报数字")
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])
        self.assertIn("topic_hits", out)

    def test_reworded_repeat_blocked_by_core_word(self):
        # 与 #705 改述重复：共享性能/增量刷/SSE 等核心词，版本号
        # 不同不影响判定。
        code, data, out, err = self._dispatch(
            "性能：控制台增量刷新改走 SSE")
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])
        self.assertIn("705", out)

    def test_weekly_theme_still_blocked(self):
        (self.work / "weekly_usage_report.py").write_text(
            "#!/usr/bin/env python3\n", encoding="utf-8")
        code, data, out, err = self._dispatch("用量周报邮件脚本")
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])


class TestCheckTopicDryRun(Generic2TestBase):
    """--check-topic 对 #717-#719 放行、对 #716（扫描核心词）与
    真重复拦截（#1590 规格，理由见模块 docstring）。"""

    def test_check_topic_three_titles_allow(self):
        for title in (TITLE_717, TITLE_718, TITLE_719):
            code, data, out, err = self._run_main(
                ["fleet_send.py", "--check-topic", title])
            self.assertEqual(code, 0, f"{title}: {out} {err}")
            self.assertEqual(data["verdict"], "allow")
            self.assertEqual(data["repo_hits"], [])
            self.assertEqual(data["task_hits"], [])

    def test_check_topic_716_blocked_by_scan_core_word(self):
        code, data, out, err = self._run_main(
            ["fleet_send.py", "--check-topic", TITLE_716])
        self.assertEqual(code, 6, out + err)
        self.assertEqual(data["verdict"], "block")
        self.assertIn(714, [h["id"] for h in data["task_hits"]])
        self.assertTrue(data["repo_hits"])

    def test_check_topic_duplicate_blocked(self):
        code, data, out, err = self._run_main(
            ["fleet_send.py", "--check-topic",
             "返工 #696：成员卡两条规则补 margin-top 并订正回报数字"])
        self.assertEqual(code, 6, out + err)
        self.assertEqual(data["verdict"], "block")


class TestGenericTermsUnit(Generic2TestBase):
    """通用词与版本号 token 的单元口径。"""

    def test_version_token_not_a_topic_word(self):
        terms = self.fleet_send.extract_topic_words(TITLE_716)
        self.assertNotIn("v82", terms)
        self.assertIn("扫描", terms)
        self.assertNotIn(
            "v83", self.fleet_send.extract_topic_words("升级到 v83"))

    def test_console_only_is_generic_only(self):
        report = self.fleet_send.run_topic_check(
            "控制台", str(self.work), shared_names=set(SHARED_FIXTURE),
            recent=[(i, t, "") for i, t in self.tasks])
        self.assertEqual(report["repo_hits"], [])
        self.assertEqual(report["task_hits"], [])
        self.assertGreater(len(report["repo_generic"]), 0)
        self.assertGreater(len(report["task_generic"]), 0)



class TestGeneric3StrengthenedBoundaries(Generic2TestBase):
    """补强（#1578 审计）：规格负面边界，原件未覆盖。"""

    def test_version_token_boundaries(self):
        # 规格：v+纯数字是版本号跳过（大小写不敏感）；带字母后缀
        # 的 token 不是纯版本号，是可定位主题的词，必须保留。
        self.assertEqual(
            self.fleet_send.extract_topic_words("V99"), set())
        terms = self.fleet_send.extract_topic_words("v82x 扫描")
        self.assertIn("v82x", terms)
        self.assertIn("扫描", terms)
        self.assertIn(
            "version82",
            self.fleet_send.extract_topic_words("version82"))

    def test_digits_single_letter_and_stopwords_only(self):
        # 纯数字、单字母、停用词（测试/自动）都不构成主题词。
        self.assertEqual(
            self.fleet_send.extract_topic_words("714 a"), set())
        self.assertEqual(
            self.fleet_send.extract_topic_words("测试自动"), set())
        self.assertEqual(self.fleet_send.extract_topic_words(""), set())
        self.assertEqual(
            self.fleet_send.extract_topic_words(None), set())

    def test_version_only_title_never_hits(self):
        # 只有版本号的标题无主题词：共享区与旧任务里都有 v82
        # 也不命中、不记 generic。
        report = self.fleet_send.run_topic_check(
            "v82", str(self.work),
            shared_names={"server-v82.mjs"},
            recent=[(2, "升级 v82", "")])
        self.assertEqual(report["repo_hits"], [])
        self.assertEqual(report["task_hits"], [])
        self.assertEqual(report["repo_generic"], [])
        self.assertEqual(report["task_generic"], [])

    def test_multi_generic_only_still_allow(self):
        # 多个通用词组合仍只是 generic，不升级为命中。
        report = self.fleet_send.run_topic_check(
            "控制台预检夹具", str(self.work),
            shared_names={"console-precheck.html"},
            recent=[(1, "夹具预检", "")])
        self.assertEqual(report["repo_hits"], [])
        self.assertEqual(report["task_hits"], [])
        self.assertGreater(len(report["repo_generic"]), 0)
        self.assertGreater(len(report["task_generic"]), 0)

    def test_generic_plus_core_word_still_hit(self):
        # 通用词+核心词（周报/report）组合：核心词使匹配成为
        # 真命中，仓库与任务两路都拦。
        report = self.fleet_send.run_topic_check(
            "控制台周报", str(self.work),
            shared_names={"console-weekly-report.py"},
            recent=[(3, "用量周报", "")])
        self.assertEqual(len(report["repo_hits"]), 1)
        self.assertEqual(len(report["task_hits"]), 1)

if __name__ == "__main__":
    unittest.main()
