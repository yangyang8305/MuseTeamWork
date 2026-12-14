#!/usr/bin/env python3
"""test_fleet_send_dupcheck.py — 任务 #465 派发前查重测试，任务 #556 改线。

覆盖现行 fleet_send.py 的 --deliverables 查重（位置参数 CLI 不变）：
check_deliverables 纯函数照旧测（工作树已存在、共享区已存在含 .b64 名、
不存在放行、多项混合）；main 层按现行 CLI（task 子命令）打桩
bus_create_task（经 mcp）与三道守门；另加三项回归：用量守门 exit 3、
在岗预检 exit 4、停派守门 exit 5 各按原行为触发。
任务 #556：用量守门改线（80% 只告警，95% 才停派）——TestUsageGuard
直接测真的 usage_guard：79%/80%/94% 放行、95%/96% 拦截、pause_at_pct
缺失缺省 95、用量文件缺失/无记录时跳过守门。
任务 #1218：守门改读现网台账、本地仅回落后，TestUsageGuard 经
fetch_live 注入台账来源（默认注入“现网不可达”走本地夹具），不再依赖
现网真实用量；另加现网不可达回落拦截与注入台账恰 95 边界两件。
任务 #598：v590 的 main() 在 --deliverables 时做主题查重（#571），
经 list_recent_tasks 调 bus_list_tasks——两处 _fake_mcp 补该桩；
main() 层测试把 FLEET_TRANSCRIPT_FILE 指到临时文件，打桩派发
不写真实日志。
运行：python3 tests/test_fleet_send_dupcheck.py（在 work-465 目录下）
或 python3 -m unittest discover -s tests -p 'test_fleet_send_dupcheck.py'。
只用标准库；mcp、三道守门、list_shared_files 均打桩，不联网、
不读真实密钥文件（被测脚本拷进临时目录，配打桩 relay-key.txt /
chovy-agent-token.txt）、工作树用临时目录模拟。
"""
import contextlib
import importlib.util
import json
import io
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK = HERE.parent

_MODULE_TMPDIR = None


def _load_fleet_send():
    global _MODULE_TMPDIR
    _MODULE_TMPDIR = tempfile.mkdtemp(prefix="fleet_send_test_mod_")
    root = Path(_MODULE_TMPDIR)
    shutil.copy(WORK / "fleet_send.py", root / "fleet_send.py")
    (root / "relay-key.txt").write_text("test-relay-key\n")
    (root / "chovy-agent-token.txt").write_text("test-chovy-token\n")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test", root / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def tearDownModule():
    if _MODULE_TMPDIR:
        shutil.rmtree(_MODULE_TMPDIR, ignore_errors=True)


fleet_send = _load_fleet_send()


class TestCheckDeliverables(unittest.TestCase):
    """纯函数 check_deliverables 的直接覆盖（取 #464 的实现思路）。"""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        (self.root / "tests").mkdir()
        (self.root / "tests" / "test_watch2.py").write_text("# 已存在\n")

    def tearDown(self):
        self._tmp.cleanup()

    def test_worktree_existing(self):
        existing = fleet_send.check_deliverables(
            ["tests/test_watch2.py"], str(self.root), set())
        self.assertEqual(existing, [("tests/test_watch2.py", "工作树")])

    def test_shared_existing_exact(self):
        existing = fleet_send.check_deliverables(
            ["tests/test_x.py"], str(self.root),
            {"tests/test_x.py", "other.py"})
        self.assertEqual(existing, [("tests/test_x.py", "共享区")])

    def test_shared_existing_b64_name(self):
        # 共享区常以 .b64 名存放 base64 文本，也算同名已存在。
        existing = fleet_send.check_deliverables(
            ["tests/test_x.py"], str(self.root),
            {"tests/test_x.py.b64"})
        self.assertEqual(existing, [("tests/test_x.py", "共享区")])

    def test_not_existing_anywhere(self):
        existing = fleet_send.check_deliverables(
            ["tests/test_new.py", "scripts/y.py"], str(self.root),
            {"tests/test_other.py"})
        self.assertEqual(existing, [])

    def test_mixed_reports_only_existing(self):
        existing = fleet_send.check_deliverables(
            ["tests/test_watch2.py", "tests/test_new.py",
             "scripts/y.py"], str(self.root),
            {"scripts/y.py.b64"})
        self.assertEqual(existing, [("tests/test_watch2.py", "工作树"),
                                    ("scripts/y.py", "共享区")])


class TestMainDupCheck(unittest.TestCase):
    """经 main() 覆盖端到端行为：退出码、不建任务、--force、旧用法、
    三道守门回归、共享区列表失败 fail closed。"""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self._old_cwd = os.getcwd()
        os.chdir(self.root)
        (self.root / "tests").mkdir()
        (self.root / "tests" / "test_watch2.py").write_text("# 已存在\n")
        self.calls = []
        self.shared = set()
        self.list_calls = 0
        self.tasks = []            # bus_list_tasks 返回的任务表
        # 任务 #598：派发日志改道临时文件，打桩派发不写真实日志。
        self.transcript_file = self.root / "dispatch-transcript.jsonl"
        self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
        os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)
        self._orig_usage = fleet_send.usage_guard
        self._orig_live = fleet_send.liveness_guard
        self._orig_pause = fleet_send.pause_guard
        self._orig_mcp = fleet_send.mcp
        self._orig_list = fleet_send.list_shared_files
        fleet_send.usage_guard = lambda a: (False, {"agent": a})
        fleet_send.liveness_guard = lambda a: (False, {"agent": a})
        fleet_send.pause_guard = lambda a: (False, {"agent": a})
        fleet_send.mcp = self._fake_mcp
        fleet_send.list_shared_files = self._fake_list_shared

    def tearDown(self):
        fleet_send.usage_guard = self._orig_usage
        fleet_send.liveness_guard = self._orig_live
        fleet_send.pause_guard = self._orig_pause
        fleet_send.mcp = self._orig_mcp
        fleet_send.list_shared_files = self._orig_list
        if self._old_transcript_env is None:
            os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
        else:
            os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
        os.chdir(self._old_cwd)
        self._tmp.cleanup()

    def _fake_mcp(self, name, args, timeout=30):
        # 任务 #598：v590 的 main() 在 --deliverables 时做主题查重，
        # 经 list_recent_tasks 调 bus_list_tasks；打桩返回空表。
        if name == "bus_list_tasks":
            return {"tasks": list(self.tasks)}
        assert name == "bus_create_task", name
        self.calls.append(dict(args))
        return {"id": 888}

    def _fake_list_shared(self):
        self.list_calls += 1
        return set(self.shared)

    def _run(self, argv):
        out = io.StringIO()
        err = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                fleet_send.main(argv)
                code = 0
            except SystemExit as ex:
                code = ex.code if isinstance(ex.code, int) else 1
        return code, out.getvalue(), err.getvalue()

    def _task(self, extra):
        return ["fleet_send.py", "task"] + extra + [
            "worker-01", "写测试", "正文"]

    def test_worktree_existing_rejected_exit_6(self):
        code, out, err = self._run(self._task(
            ["--deliverables", "tests/test_watch2.py"]))
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.calls, [])
        self.assertIn("tests/test_watch2.py", err)
        self.assertIn("工作树", err)

    def test_shared_existing_b64_rejected_exit_6(self):
        self.shared = {"tests/test_x.py.b64"}
        code, out, err = self._run(self._task(
            ["--deliverables", "tests/test_x.py"]))
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.calls, [])
        self.assertIn("tests/test_x.py", err)
        self.assertIn("共享区", err)

    def test_not_existing_allowed(self):
        code, out, err = self._run(self._task(
            ["--deliverables", "tests/test_new.py,scripts/y.py"]))
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.calls[0]["assignee"], "worker-01")
        self.assertEqual(self.calls[0]["title"], "写测试")
        self.assertEqual(self.calls[0]["body"], "正文")
        self.assertIn("888", out)
        self.assertEqual(self.list_calls, 1)

    def test_force_bypasses_dupcheck(self):
        self.shared = {"tests/test_x.py"}
        for extra in (
                ["--force", "--deliverables",
                 "tests/test_watch2.py,tests/test_x.py"],
                ["--deliverables",
                 "tests/test_watch2.py,tests/test_x.py", "--force"]):
            self.calls.clear()
            self.list_calls = 0
            code, out, err = self._run(self._task(extra))
            self.assertEqual(code, 0, extra + [out + err])
            self.assertEqual(len(self.calls), 1)
            self.assertEqual(self.list_calls, 0)

    def test_deliverables_equals_form(self):
        self.shared = {"tests/test_x.py.b64"}
        code, out, err = self._run(self._task(
            ["--deliverables=tests/test_x.py"]))
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.calls, [])

    def test_mixed_list_rejected_lists_only_existing(self):
        self.shared = {"scripts/y.py"}
        code, out, err = self._run(self._task(
            ["--deliverables", "tests/test_watch2.py",
             "--deliverables", "tests/test_new.py,scripts/y.py"]))
        self.assertEqual(code, 6, out + err)
        self.assertEqual(self.calls, [])
        self.assertIn("tests/test_watch2.py", err)
        self.assertIn("scripts/y.py", err)
        self.assertNotIn("tests/test_new.py", err)

    def test_old_usage_unaffected(self):
        # 不传 --deliverables：不查共享区、不拒绝，行为与旧版一致。
        self.shared = {"tests/test_watch2.py"}
        code, out, err = self._run(self._task([]))
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.list_calls, 0)

    def test_usage_guard_exit_3(self):
        fleet_send.usage_guard = lambda a: (
            True, {"agent": a, "week_pct": 96, "pause_at_pct": 95,
                   "reason": "weekly usage at/over pause line"})
        code, out, err = self._run(self._task(
            ["--deliverables", "tests/test_watch2.py"]))
        self.assertEqual(code, 3, out + err)
        self.assertEqual(self.calls, [])
        self.assertEqual(self.list_calls, 0)

    def test_liveness_guard_exit_4(self):
        fleet_send.liveness_guard = lambda a: (
            True, {"agent": a, "silent_seconds": 2000,
                   "reason": "member silent over 30 minutes"})
        code, out, err = self._run(self._task(
            ["--deliverables", "tests/test_watch2.py"]))
        self.assertEqual(code, 4, out + err)
        self.assertEqual(self.calls, [])
        self.assertEqual(self.list_calls, 0)

    def test_pause_guard_exit_5(self):
        fleet_send.pause_guard = lambda a: (
            True, {"agent": a, "dispatchPaused": True,
                   "reason": "member dispatch paused in console"})
        code, out, err = self._run(self._task(
            ["--deliverables", "tests/test_watch2.py"]))
        self.assertEqual(code, 5, out + err)
        self.assertEqual(self.calls, [])
        self.assertEqual(self.list_calls, 0)

    def test_shared_list_failure_fail_closed_exit_1(self):
        fleet_send.list_shared_files = lambda: (_ for _ in ()).throw(
            RuntimeError("workspace_list_files 失败：boom"))
        code, out, err = self._run(self._task(
            ["--deliverables", "tests/test_new.py"]))
        self.assertEqual(code, 1, out + err)
        self.assertEqual(self.calls, [])
        self.assertIn("无法确认共享区文件", out)


class TestUsageGuard(unittest.TestCase):
    """真的 usage_guard（任务 #556 改线后）：经 fetch_live 注入台账来源，
    默认注入“现网不可达”后读临时 usage.json 回落夹具（任务 #1218，
    不依赖现网真实用量），停派线取 pause_at_pct（缺省 95），
    80% 只告警、不拦派活。"""

    @staticmethod
    def _live_unreachable():
        raise OSError("FAKE live ledger unreachable")

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self._orig_usage_file = fleet_send.USAGE_FILE

    def tearDown(self):
        fleet_send.USAGE_FILE = self._orig_usage_file
        self._tmp.cleanup()

    def _write_usage(self, members, alert_at=80, pause_at=95):
        usage = {"members": [
            {"name": name, "week_pct": pct} for name, pct in members]}
        if alert_at is not None:
            usage["alert_at_pct"] = alert_at
        if pause_at is not None:
            usage["pause_at_pct"] = pause_at
        path = self.root / "usage.json"
        path.write_text(json.dumps(usage), encoding="utf-8")
        fleet_send.USAGE_FILE = str(path)

    def _guard(self, pct, **kw):
        self._write_usage([("worker-01", pct)], **kw)
        return fleet_send.usage_guard(
            "worker-01", fetch_live=self._live_unreachable)

    def test_79_pct_allowed(self):
        blocked, info = self._guard(79)
        self.assertFalse(blocked, info)
        self.assertEqual(info["pause_at_pct"], 95)

    def test_80_pct_allowed(self):
        # 任务 #556：80% 只告警，不再拦派活。
        blocked, info = self._guard(80)
        self.assertFalse(blocked, info)
        self.assertEqual(info["pause_at_pct"], 95)

    def test_94_pct_allowed(self):
        blocked, info = self._guard(94)
        self.assertFalse(blocked, info)
        self.assertEqual(info["pause_at_pct"], 95)

    def test_95_pct_blocked(self):
        blocked, info = self._guard(95)
        self.assertTrue(blocked, info)
        self.assertEqual(info["week_pct"], 95)
        self.assertEqual(info["pause_at_pct"], 95)
        self.assertIn("pause line", info["reason"])

    def test_96_pct_blocked(self):
        blocked, info = self._guard(96)
        self.assertTrue(blocked, info)
        self.assertEqual(info["week_pct"], 96)
        self.assertEqual(info["pause_at_pct"], 95)

    def test_missing_pause_defaults_95(self):
        # pause_at_pct 缺失时缺省 95：96% 拦、94% 放行。
        blocked, _ = self._guard(96, pause_at=None)
        self.assertTrue(blocked)
        blocked, _ = self._guard(94, pause_at=None)
        self.assertFalse(blocked)

    def test_missing_file_skips_guard(self):
        fleet_send.USAGE_FILE = str(self.root / "no-such-usage.json")
        blocked, info = fleet_send.usage_guard(
            "worker-01", fetch_live=self._live_unreachable)
        self.assertFalse(blocked, info)
        self.assertIn("warning", info)

    def test_no_record_skips_guard(self):
        self._write_usage([("worker-02", 99)])
        blocked, info = fleet_send.usage_guard(
            "worker-01", fetch_live=self._live_unreachable)
        self.assertFalse(blocked, info)
        self.assertIn("warning", info)

    def test_live_unreachable_falls_back_to_local_95_blocked(self):
        # 任务 #1218 新增：现网不可达时回落本地台账，本地 95% 必须拦截；
        # 同一回落路径下 94% 放行，证明不是“不可达就一律拦”。
        self._write_usage([("worker-01", 95)])
        blocked, info = fleet_send.usage_guard(
            "worker-01", fetch_live=self._live_unreachable)
        self.assertTrue(blocked, info)
        self.assertEqual(info["week_pct"], 95)
        self.assertEqual(info["pause_at_pct"], 95)
        self._write_usage([("worker-01", 94)])
        blocked, info = fleet_send.usage_guard(
            "worker-01", fetch_live=self._live_unreachable)
        self.assertFalse(blocked, info)
        self.assertEqual(info["week_pct"], 94)

    def test_injected_live_ledger_exactly_95_blocked(self):
        # 任务 #1218 新增：注入台账恰等于 95 边界必须拦截（>= 停派线），
        # 且注入值盖过本地夹具的 8%；注入 94 时放行，边界两侧都钉住。
        self._write_usage([("worker-01", 8)])
        history = [
            {"member": "worker-01", "week_pct": 8, "asof": "FAKE-old"},
            {"member": "worker-01", "week_pct": 95, "asof": "FAKE-new"},
        ]
        blocked, info = fleet_send.usage_guard(
            "worker-01", fetch_live=lambda: history)
        self.assertTrue(blocked, info)
        self.assertEqual(info["week_pct"], 95)
        self.assertEqual(info["pause_at_pct"], 95)
        history[-1] = {"member": "worker-01", "week_pct": 94,
                       "asof": "FAKE-new"}
        blocked, info = fleet_send.usage_guard(
            "worker-01", fetch_live=lambda: history)
        self.assertFalse(blocked, info)
        self.assertEqual(info["week_pct"], 94)


class TestMainTitleStillWorks(unittest.TestCase):
    """main() 里标题截断（#363）不受查重改动影响。"""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self._old_cwd = os.getcwd()
        os.chdir(self.root)
        self.calls = []
        self.tasks = []            # bus_list_tasks 返回的任务表
        # 任务 #598：派发日志改道临时文件，打桩派发不写真实日志。
        self.transcript_file = self.root / "dispatch-transcript.jsonl"
        self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
        os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)
        self._orig_usage = fleet_send.usage_guard
        self._orig_live = fleet_send.liveness_guard
        self._orig_pause = fleet_send.pause_guard
        self._orig_mcp = fleet_send.mcp
        self._orig_list = fleet_send.list_shared_files
        fleet_send.usage_guard = lambda a: (False, {"agent": a})
        fleet_send.liveness_guard = lambda a: (False, {"agent": a})
        fleet_send.pause_guard = lambda a: (False, {"agent": a})
        fleet_send.mcp = self._fake_mcp
        fleet_send.list_shared_files = lambda: set()

    def tearDown(self):
        fleet_send.usage_guard = self._orig_usage
        fleet_send.liveness_guard = self._orig_live
        fleet_send.pause_guard = self._orig_pause
        fleet_send.mcp = self._orig_mcp
        fleet_send.list_shared_files = self._orig_list
        if self._old_transcript_env is None:
            os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
        else:
            os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
        os.chdir(self._old_cwd)
        self._tmp.cleanup()

    def _fake_mcp(self, name, args, timeout=30):
        # 任务 #598：v590 的 main() 在 --deliverables 时做主题查重，
        # 经 list_recent_tasks 调 bus_list_tasks；打桩返回空表。
        if name == "bus_list_tasks":
            return {"tasks": list(self.tasks)}
        assert name == "bus_create_task", name
        self.calls.append(dict(args))
        return {"id": 777}

    def _run(self, argv):
        out = io.StringIO()
        err = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                fleet_send.main(argv)
                code = 0
            except SystemExit as ex:
                code = ex.code if isinstance(ex.code, int) else 1
        return code, out.getvalue(), err.getvalue()

    def test_long_title_truncated_after_dupcheck(self):
        long_title = "标" * 301
        code, out, err = self._run(
            ["fleet_send.py", "task", "--deliverables", "tests/test_new.py",
             "worker-01", long_title, "原正文"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(len(self.calls[0]["title"]), 300)
        self.assertTrue(
            self.calls[0]["body"].startswith(f"完整标题：{long_title}\n\n"))
        self.assertTrue(self.calls[0]["body"].endswith("原正文"))
        self.assertIn("警告", out)

    def test_short_title_unchanged(self):
        code, out, err = self._run(
            ["fleet_send.py", "task", "worker-01", "短标题", "原正文"])
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.calls[0]["title"], "短标题")
        self.assertEqual(self.calls[0]["body"], "原正文")
        self.assertNotIn("警告", out)


if __name__ == "__main__":
    unittest.main(verbosity=2)
