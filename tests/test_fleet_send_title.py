#!/usr/bin/env python3
"""test_fleet_send_title.py — 任务 #363 补充第 7 点桩测试，任务 #598 适配 v590。

覆盖 fleet_send.py 的标题截断防护：超 300 字截断并把完整标题写进
正文开头、300 字内原样通过、与停派守门不冲突（守门拦截时
不建任务；守门通过后才截断）。
任务 #598：按现行 CLI（fleet_send.py task <成员> <标题> <正文>）与
现行输出（stdout 为 JSON，含 title_warning）重写 main() 层测试；
被测脚本拷进临时目录（配打桩密钥文件）再导入，不再就地加载；
main() 层测试把 FLEET_TRANSCRIPT_FILE 指到临时文件，打桩派发
不写真实 dispatch-transcript.jsonl。
运行：python3 tests/test_fleet_send_title.py（在 task-598 目录下）
或 python3 -m unittest discover -s tests -p 'test_fleet_send_title.py'。
只用标准库；mcp、三道守门、headSeq 读取均打桩，不联网、不读
真实令牌文件。
"""
import contextlib
import importlib.util
import io
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK = HERE.parent
LONG_TITLE = "标" * 301
EXACT_TITLE = "题" * 300
SHORT_TITLE = "短标题"


def _load_fleet_send(tmpdir):
    """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
    模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
    shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
    (tmpdir / "relay-key.txt").write_text("test-bus-key")
    (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test_title", tmpdir / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_MODULE_TMPDIR = Path(tempfile.mkdtemp(prefix="fleet_send_test_title_"))
fleet_send = _load_fleet_send(_MODULE_TMPDIR)


class TestPrepareTitleBody(unittest.TestCase):
    def test_short_title_unchanged(self):
        title, body, truncated = fleet_send.prepare_title_body(
            SHORT_TITLE, "正文")
        self.assertEqual((title, body, truncated),
                         (SHORT_TITLE, "正文", False))

    def test_exact_300_unchanged(self):
        title, body, truncated = fleet_send.prepare_title_body(
            EXACT_TITLE, "正文")
        self.assertEqual(title, EXACT_TITLE)
        self.assertEqual(body, "正文")
        self.assertFalse(truncated)

    def test_long_title_truncated_to_300_and_full_title_in_body(self):
        title, body, truncated = fleet_send.prepare_title_body(
            LONG_TITLE, "原正文")
        self.assertTrue(truncated)
        self.assertEqual(len(title), 300)
        self.assertEqual(title, LONG_TITLE[:300])
        self.assertTrue(body.startswith(f"完整标题：{LONG_TITLE}\n\n"),
                        body[:80])
        self.assertTrue(body.endswith("原正文"))

    def test_long_title_empty_body(self):
        title, body, truncated = fleet_send.prepare_title_body(
            LONG_TITLE, "")
        self.assertTrue(truncated)
        self.assertEqual(len(title), 300)
        self.assertEqual(body, f"完整标题：{LONG_TITLE}")


class TestMainTitleGate(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.calls = []
        self._orig = {}
        for name in ("usage_guard", "liveness_guard", "pause_guard",
                     "list_shared_files", "mcp", "read_head_seq"):
            self._orig[name] = getattr(fleet_send, name)
        fleet_send.usage_guard = lambda a: (False, {"agent": a})
        fleet_send.liveness_guard = lambda a: (False, {"agent": a})
        fleet_send.pause_guard = lambda a: (False, {"agent": a})
        fleet_send.list_shared_files = lambda: set()
        fleet_send.mcp = self._fake_mcp
        fleet_send.read_head_seq = lambda: 12345
        # 任务 #598：派发日志改道临时文件，打桩派发不写真实日志。
        self.transcript_file = self.root / "dispatch-transcript.jsonl"
        self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
        os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)

    def tearDown(self):
        for name, fn in self._orig.items():
            setattr(fleet_send, name, fn)
        if self._old_transcript_env is None:
            os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
        else:
            os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
        self._tmp.cleanup()

    def _fake_mcp(self, name, args, timeout=30):
        if name == "bus_list_tasks":
            return {"tasks": []}
        assert name == "bus_create_task", name
        self.calls.append(dict(args))
        return {"id": 777, "status": "queued",
                "title": args.get("title"),
                "assignee": args.get("assignee")}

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

    def _argv(self, title, body="原正文"):
        return ["fleet_send.py", "task", "worker-01", title, body]

    def _transcript_records(self):
        raw = self.transcript_file.read_text(encoding="utf-8")
        return [json.loads(line) for line in raw.splitlines()
                if line.strip()]

    def test_main_long_title_warns_and_creates_truncated(self):
        code, out, err = self._run(self._argv(LONG_TITLE))
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(len(self.calls[0]["title"]), 300)
        self.assertTrue(self.calls[0]["body"].startswith(
            f"完整标题：{LONG_TITLE}\n\n"))
        self.assertTrue(self.calls[0]["body"].endswith("原正文"))
        data = json.loads(out)
        self.assertTrue(data["title_truncated"])
        self.assertIn("警告", data["title_warning"])
        self.assertIn("301", data["title_warning"])
        self.assertEqual(data["id"], 777)
        # 打桩派发只写临时日志：一条记录，任务号为桩号 777。
        records = self._transcript_records()
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["task_id"], 777)

    def test_main_short_title_no_warning(self):
        code, out, err = self._run(self._argv(SHORT_TITLE))
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.calls[0]["title"], SHORT_TITLE)
        self.assertEqual(self.calls[0]["body"], "原正文")
        data = json.loads(out)
        self.assertFalse(data["title_truncated"])
        self.assertNotIn("title_warning", data)
        records = self._transcript_records()
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["task_id"], 777)

    def test_main_pause_guard_blocked_no_create_no_truncation(self):
        # 第 5 点停派守门优先：拦截时 exit 5、不建任务（标题再长也不截断建任务）。
        fleet_send.pause_guard = lambda a: (
            True, {"agent": a, "dispatchPaused": True,
                   "reason": "member dispatch paused in console"})
        code, out, err = self._run(self._argv(LONG_TITLE))
        self.assertEqual(code, 5, out + err)
        self.assertEqual(self.calls, [])
        # 守门拦截不派发、不写日志。
        self.assertFalse(self.transcript_file.exists())

    def test_main_usage_guard_blocked_no_create(self):
        fleet_send.usage_guard = lambda a: (
            True, {"agent": a, "week_pct": 96, "pause_at_pct": 95,
                   "reason": "weekly usage at/over pause line"})
        code, out, err = self._run(self._argv(LONG_TITLE))
        self.assertEqual(code, 3, out + err)
        self.assertEqual(self.calls, [])
        self.assertFalse(self.transcript_file.exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
