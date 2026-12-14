#!/usr/bin/env python3
"""test_fleet_send_force_override.py — 任务 #749 --force 越过审计记录测试。

覆盖 fleet_send.py 新增的 --override-reason 与越过记录：
(a) --force 建任务成功后 fleet_send_overrides.jsonl 多一行且字段齐全，
    stdout 打印同一条记录（JSON 单行）；
(b) 同一标题再次 --check-topic 被拦时提示已有越过记录，判定与 exit 码不变；
(c) 无记录的标题不提示；
(d) 既有查重行为不变（不带 --force 的重复仍拦 exit 6、--force 越过 exit 0、
    --check-topic 放行 exit 0／拦截 exit 6、标题截断不受影响）。
另覆盖：未传 --override-reason 时 reason 记空字符串；= 形式可用；
非 --force 派发不写记录；理由里夹带令牌原文时文件与 stdout 均不含令牌。
运行：python3 tests/test_fleet_send_force_override.py（在 task-749
目录下）或 python3 -m unittest discover -s tests -p
'test_fleet_send_force_override.py'。只用标准库；mcp 与三道守门均
打桩，不联网、不读真实密钥文件（被测脚本拷进临时目录，配打桩
relay-key.txt / chovy-agent-token.txt）、工作树用临时目录模拟；
派发日志与越过记录均改道临时文件，不写真实仓库文件。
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

# 命中夹具：标题「用量周报邮件脚本」在工作树（weekly_usage_report.py）
# 与近 30 天任务（#567 同标题）两路都有命中（与 #724 测试同款）。
TITLE = "用量周报邮件脚本"
REASON = "命中全是周报通用词与旧任务 #567，无审计记录功能本身"


def _load_fleet_send(tmpdir):
    shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
    (tmpdir / "relay-key.txt").write_text("test-bus-key")
    (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_force_override_under_test", tmpdir / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    # 环境隔离（#1237）：凭证环境变量优先于脚本旁文件，加载前显式
    # 指向临时凭证、加载后恢复，不受同进程其他测试污染。
    cred_env = {"FLEET_BUS_KEY_FILE": str(tmpdir / "relay-key.txt"),
                "FLEET_BUS_TOKEN_FILE": str(tmpdir / "chovy-agent-token.txt")}
    saved = {k: os.environ.get(k) for k in cred_env}
    os.environ.update(cred_env)
    try:
        spec.loader.exec_module(mod)
    finally:
        for k, v in saved.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
    return mod


class ForceOverrideTestBase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="fleet749-"))
        self.fleet_send = _load_fleet_send(self.tmp)
        self.work = self.tmp / "worktree"
        self.work.mkdir()
        (self.work / "weekly_usage_report.py").write_text(
            "#!/usr/bin/env python3\n", encoding="utf-8")
        self._old_cwd = os.getcwd()
        os.chdir(self.work)
        self._old_env = {}
        for key in ("FLEET_TRANSCRIPT_FILE", "FLEET_DISPATCH_LOG_FILE",
                    "FLEET_OVERRIDES_FILE"):
            self._old_env[key] = os.environ.get(key)
            os.environ[key] = str(self.tmp / (key.lower() + ".jsonl"))
        self.overrides_file = Path(os.environ["FLEET_OVERRIDES_FILE"])
        self.created = []
        self._orig = {}
        for name in ("usage_guard", "liveness_guard", "pause_guard",
                     "list_shared_files", "mcp", "read_head_seq"):
            self._orig[name] = getattr(self.fleet_send, name)
        self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
        self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
        self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
        self.fleet_send.list_shared_files = lambda: set()
        self.fleet_send.mcp = self._fake_mcp
        self.fleet_send.read_head_seq = lambda: None
        self.tasks = [(567, TITLE)]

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

    def _run(self, argv):
        out = io.StringIO()
        err = io.StringIO()
        code = 0
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                self.fleet_send.main(argv)
            except SystemExit as ex:
                code = ex.code if isinstance(ex.code, int) else 1
        return code, out.getvalue(), err.getvalue()

    def _force_dispatch(self, title=TITLE, reason=None, deliverables=True):
        argv = ["fleet_send.py", "task", "--force"]
        if reason is not None:
            argv += ["--override-reason", reason]
        if deliverables:
            argv += ["--deliverables", "tests/test_new_749.py"]
        argv += ["worker-02", title, "正文"]
        return self._run(argv)

    def _override_lines(self):
        if not self.overrides_file.exists():
            return []
        return [json.loads(line) for line in
                self.overrides_file.read_text(encoding="utf-8")
                .splitlines() if line.strip()]


class TestForceDispatchAppendsRecord(ForceOverrideTestBase):
    """(a) --force 建任务成功后 overrides 文件多一行且字段齐全，
    stdout 打印同一条记录。"""

    def test_record_fields_complete(self):
        code, out, err = self._force_dispatch(reason=REASON)
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        lines = self._override_lines()
        self.assertEqual(len(lines), 1)
        rec = lines[0]
        self.assertEqual(set(rec), {"at", "title", "repo_hits",
                                    "task_hits", "reason"})
        # at 为 ISO 8601 时间。
        datetime.fromisoformat(rec["at"].replace("Z", "+00:00"))
        self.assertEqual(rec["title"], TITLE)
        self.assertEqual(rec["reason"], REASON)
        repo_paths = [h["path"] for h in rec["repo_hits"]]
        self.assertIn("weekly_usage_report.py", repo_paths)
        for h in rec["repo_hits"]:
            self.assertEqual(set(h), {"path", "where", "matched"})
            self.assertTrue(h["matched"])
        task_ids = [h["id"] for h in rec["task_hits"]]
        self.assertIn(567, task_ids)
        for h in rec["task_hits"]:
            self.assertEqual(set(h), {"id", "title", "matched"})
            self.assertEqual(h["title"], TITLE)
            self.assertTrue(h["matched"])
        # stdout 最后一行就是同一条记录（JSON 单行）。
        stdout_lines = [ln for ln in out.splitlines() if ln.strip()]
        self.assertEqual(json.loads(stdout_lines[-1]), rec)
        self.assertIn("999", out)

    def test_second_force_dispatch_appends_not_overwrites(self):
        self._force_dispatch(reason="第一次越过")
        code, out, err = self._force_dispatch(reason="第二次越过")
        self.assertEqual(code, 0, out + err)
        lines = self._override_lines()
        self.assertEqual(len(lines), 2)
        self.assertEqual(lines[0]["reason"], "第一次越过")
        self.assertEqual(lines[1]["reason"], "第二次越过")

    def test_reason_defaults_to_empty_string(self):
        code, out, err = self._force_dispatch(reason=None)
        self.assertEqual(code, 0, out + err)
        lines = self._override_lines()
        self.assertEqual(len(lines), 1)
        self.assertEqual(lines[0]["reason"], "")

    def test_reason_equals_form(self):
        code, out, err = self._run(
            ["fleet_send.py", "task", "--force",
             f"--override-reason={REASON}",
             "--deliverables", "tests/test_new_749.py",
             "worker-02", TITLE, "正文"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(self._override_lines()[0]["reason"], REASON)

    def test_force_without_deliverables_records_empty_hits(self):
        # 无 --deliverables 时本次派发未跑主题查重：记录仍写，
        # 命中记空列表，不另调中转补查。
        code, out, err = self._force_dispatch(reason=REASON,
                                              deliverables=False)
        self.assertEqual(code, 0, out + err)
        lines = self._override_lines()
        self.assertEqual(len(lines), 1)
        self.assertEqual(lines[0]["repo_hits"], [])
        self.assertEqual(lines[0]["task_hits"], [])
        self.assertEqual(lines[0]["reason"], REASON)

    def test_non_force_dispatch_writes_no_record(self):
        code, out, err = self._run(
            ["fleet_send.py", "task", "--deliverables",
             "tests/test_new_749.py", "worker-02",
             "全新不重复标题", "正文"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(self._override_lines(), [])

    def test_blocked_dispatch_writes_no_record(self):
        # 不带 --force 的重复标题被拦 exit 6，未建任务、不写记录。
        code, out, err = self._run(
            ["fleet_send.py", "task", "--deliverables",
             "tests/test_new_749.py", "worker-02", TITLE, "正文"])
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])
        self.assertEqual(self._override_lines(), [])

    def test_token_in_reason_is_redacted(self):
        code, out, err = self._force_dispatch(
            reason="越过，因为 test-chovy-token 在正文里")
        self.assertEqual(code, 0, out + err)
        rec = self._override_lines()[0]
        self.assertNotIn("test-chovy-token", rec["reason"])
        self.assertIn("[REDACTED]", rec["reason"])
        self.assertNotIn("test-chovy-token", out)
        self.assertNotIn("test-bus-key", out)


class TestCheckTopicPriorOverrideHint(ForceOverrideTestBase):
    """(b)(c) --check-topic 被拦时提示既有越过记录；无记录不提示；
    提示不改判定与 exit 码。"""

    def test_blocked_title_hints_prior_override(self):
        self._force_dispatch(reason=REASON)
        code, out, err = self._run(
            ["fleet_send.py", "--check-topic", TITLE])
        self.assertEqual(code, 6, out + err)
        data = json.loads(out)
        self.assertEqual(data["verdict"], "block")
        self.assertEqual(data["prior_overrides"]["count"], 1)
        self.assertEqual(data["prior_overrides"]["latest_reason"], REASON)
        self.assertIn("该标题已有 1 条越过记录", err)
        self.assertIn("最近一次", err)
        self.assertIn(REASON, err)

    def test_hint_counts_multiple_and_uses_latest(self):
        self._force_dispatch(reason="第一次越过")
        self._force_dispatch(reason="第二次越过")
        code, out, err = self._run(
            ["fleet_send.py", "--check-topic", TITLE])
        self.assertEqual(code, 6, out + err)
        data = json.loads(out)
        self.assertEqual(data["prior_overrides"]["count"], 2)
        self.assertEqual(data["prior_overrides"]["latest_reason"],
                         "第二次越过")
        self.assertIn("该标题已有 2 条越过记录", err)
        self.assertIn("第二次越过", err)

    def test_no_hint_without_record(self):
        code, out, err = self._run(
            ["fleet_send.py", "--check-topic", TITLE])
        self.assertEqual(code, 6, out + err)
        data = json.loads(out)
        self.assertEqual(data["verdict"], "block")
        self.assertIsNone(data["prior_overrides"])
        # 注意：stderr 原有“近 30 天已有同主题任务”一句，故只断言
        # 特征短语“越过记录”不在输出里。
        self.assertNotIn("越过记录", err)

    def test_allowed_title_with_prior_record_shows_no_hint(self):
        # 同一标题已有记录、但本次查重已无命中（文件与旧任务都撤了）：
        # 放行 exit 0，不提示。
        self._force_dispatch(reason=REASON)
        (self.work / "weekly_usage_report.py").unlink()
        self.tasks = []
        code, out, err = self._run(
            ["fleet_send.py", "--check-topic", TITLE])
        self.assertEqual(code, 0, out + err)
        data = json.loads(out)
        self.assertEqual(data["verdict"], "allow")
        self.assertIsNone(data["prior_overrides"])
        self.assertNotIn("越过记录", err)


class TestExistingDupcheckStillPasses(ForceOverrideTestBase):
    """(d) 既有查重行为不变：对照 test_fleet_send_dupcheck.py /
    test_fleet_send_topic_dupcheck.py / test_fleet_send_topic_generic2.py
    的关键断言，在改后模块上重跑。"""

    def test_duplicate_without_force_blocked_exit_6(self):
        code, out, err = self._run(
            ["fleet_send.py", "task", "--deliverables",
             "tests/test_new_749.py", "worker-02", TITLE, "正文"])
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.created, [])
        self.assertIn("topic_hits", out)

    def test_force_bypasses_topic_check_exit_0(self):
        code, out, err = self._force_dispatch(reason=REASON)
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)

    def test_check_topic_allow_exit_0(self):
        code, out, err = self._run(
            ["fleet_send.py", "--check-topic", "任务列表渲染虚拟滚动"])
        self.assertEqual(code, 0, out + err)
        data = json.loads(out)
        self.assertEqual(data["verdict"], "allow")
        self.assertEqual(data["repo_hits"], [])
        self.assertEqual(data["task_hits"], [])

    def test_check_topic_block_exit_6(self):
        code, out, err = self._run(
            ["fleet_send.py", "--check-topic", TITLE])
        self.assertEqual(code, 6, out + err)
        data = json.loads(out)
        self.assertEqual(data["verdict"], "block")
        self.assertTrue(data["repo_hits"] or data["task_hits"])

    def test_long_title_still_truncated(self):
        long_title = "标" * 301
        code, out, err = self._run(
            ["fleet_send.py", "task", "--deliverables",
             "tests/test_new_749.py", "worker-01", long_title, "原正文"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        self.assertEqual(len(self.created[0]["title"]), 300)
        self.assertTrue(
            self.created[0]["body"].startswith(f"完整标题：{long_title}\n\n"))

    def test_parse_task_args_keeps_5_tuple(self):
        parsed = self.fleet_send.parse_task_args(
            ["--force", "--override-reason", REASON,
             "worker-01", "标题", "正文"])
        force, dlvs, assignee, title, body = parsed
        self.assertTrue(force)
        self.assertEqual((assignee, title, body),
                         ("worker-01", "标题", "正文"))
        self.assertEqual(parsed.override_reason, REASON)
        parsed2 = self.fleet_send.parse_task_args(
            ["worker-01", "标题", "正文"])
        self.assertEqual(parsed2.override_reason, "")


if __name__ == "__main__":
    unittest.main(verbosity=2)
