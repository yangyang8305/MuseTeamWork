#!/usr/bin/env python3
"""test_fleet_send_title.py — 任务 #363 补充第 7 点桩测试。

覆盖 fleet_send.py 的标题截断防护：超 300 字截断并把完整标题写进
正文开头、300 字内原样通过、与停派守门不冲突（守门拦截时不建任务、
也不截断建任务；守门通过后才截断）。
运行：python3 tests/test_fleet_send_title.py
或 python3 -m unittest discover -s tests -p 'test_fleet_send_title.py'。
只用标准库；三道守门与 mcp 均打桩，不联网、不动现网文件。
注：成员 #404/#405 交付的原版测试是按其重写版 fleet_send.py 的
CLI（--to/--title、check_dispatch_gate、bus_create_task）写的；
总管未采纳重写版（命令行与密钥约定与现行脚本不兼容），只把
prepare_title_body 移植进现行脚本，因此本文件把 main 流程部分的
4 项按现行 CLI（fleet_send.py task <成员> <标题> <正文>）改写，
纯函数 4 项与验收意图原样保留。
"""
import contextlib
import importlib.util
import io
import json
import os
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK = HERE.parent


def _load_fleet_send():
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test", WORK / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


fleet_send = _load_fleet_send()
LONG_TITLE = "标" * 301
EXACT_TITLE = "题" * 300
SHORT_TITLE = "短标题"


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
    """main 流程：三道守门通过后才截断建任务；任一守门拦截则不建任务。"""

    def setUp(self):
        self.calls = []
        self._orig = {
            "usage_guard": fleet_send.usage_guard,
            "liveness_guard": fleet_send.liveness_guard,
            "pause_guard": fleet_send.pause_guard,
            "mcp": fleet_send.mcp,
        }
        fleet_send.usage_guard = lambda a: (False, {"agent": a})
        fleet_send.liveness_guard = lambda a: (False, {"agent": a})
        fleet_send.pause_guard = lambda a: (False, {"agent": a})
        fleet_send.mcp = self._fake_mcp

    def tearDown(self):
        for k, v in self._orig.items():
            setattr(fleet_send, k, v)

    def _fake_mcp(self, name, args, timeout=30):
        self.calls.append({"name": name, "args": args})
        return {"id": 777, "title": args.get("title")}

    def _run(self, argv):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            try:
                fleet_send.main(argv)
                code = 0
            except SystemExit as e:
                code = e.code
        return code, out.getvalue()

    def test_main_long_title_warns_and_creates_truncated(self):
        code, out = self._run(["fleet_send.py", "task", "worker-01",
                               LONG_TITLE, "原正文"])
        self.assertEqual(code, 0, out)
        self.assertEqual(len(self.calls), 1)
        created = self.calls[0]["args"]
        self.assertEqual(len(created["title"]), 300)
        self.assertIn(LONG_TITLE, created["body"])
        self.assertTrue(created["body"].endswith("原正文"))
        echoed = json.loads(out)
        self.assertTrue(echoed.get("title_truncated"))
        self.assertIn("警告", echoed.get("title_warning", ""))
        self.assertIn("301", echoed.get("title_warning", ""))

    def test_main_short_title_no_warning(self):
        code, out = self._run(["fleet_send.py", "task", "worker-01",
                               SHORT_TITLE, "原正文"])
        self.assertEqual(code, 0, out)
        self.assertEqual(len(self.calls), 1)
        created = self.calls[0]["args"]
        self.assertEqual(created["title"], SHORT_TITLE)
        self.assertEqual(created["body"], "原正文")
        echoed = json.loads(out)
        self.assertFalse(echoed.get("title_truncated"))
        self.assertNotIn("title_warning", echoed)

    def test_main_gate_blocked_no_create_no_truncation(self):
        # 停派守门优先：拦截时 exit 5、不建任务（标题再长也不截断建任务）。
        fleet_send.pause_guard = lambda a: (True, {"reason": "paused"})
        code, out = self._run(["fleet_send.py", "task", "worker-01",
                               LONG_TITLE, "原正文"])
        self.assertEqual(code, 5, out)
        self.assertEqual(self.calls, [])
        self.assertNotIn("标题共", out)

    def test_main_usage_blocked_no_create(self):
        fleet_send.usage_guard = lambda a: (True, {"reason": "over line"})
        code, out = self._run(["fleet_send.py", "task", "worker-01",
                               LONG_TITLE, "原正文"])
        self.assertEqual(code, 3, out)
        self.assertEqual(self.calls, [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
