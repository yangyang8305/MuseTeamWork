#!/usr/bin/env python3
"""test_fleet_send_dispatch_log.py — 任务 #609 派发调用全链路日志测试。

覆盖 fleet_send.py 任务 #609 的改动：每次走到建任务一步的派发
调用追加一条记录进本地 dispatch-log.jsonl（仓库根，不入库，
.gitignore 补一行忽略规则），与 dispatch-transcript.jsonl 并行
写同一条记录（复用同一条清洗+追加写入路径）。记录在 #590 字段
基础上新增 guards（三道守门返回信息）与 exit_code（派发调用
最终退出码）。守门拦截的调用仍不写日志（沿用 #590 行为）。
运行：在 task-609 目录下 python3 tests/test_fleet_send_dispatch_log.py，
或 python3 -m unittest discover -s tests -p 'test_fleet_send_dispatch_log.py'。
只用标准库；mcp、三道守门、headSeq 读取均打桩，不联网、不读真
实令牌（密钥用临时目录里的打桩文件）、不动现网文件；time.sleep
打桩，不真睡。
"""
import contextlib
import importlib.util
import io
import json
import os
import shutil
import sys
import tempfile
import types
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK = HERE.parent
TITLE = "派发全链路日志演练标题"


def _load_fleet_send(tmpdir):
    """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
    模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
    shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
    (tmpdir / "relay-key.txt").write_text("test-bus-key")
    (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test_609", tmpdir / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


class DispatchLogTestBase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="fleet609-"))
        self.fleet_send = _load_fleet_send(self.tmp)
        self.work = self.tmp / "worktree"
        self.work.mkdir()
        self._old_cwd = os.getcwd()
        os.chdir(self.work)
        self.dispatch_log = self.tmp / "dispatch-log.jsonl"
        self.transcript_file = self.tmp / "dispatch-transcript.jsonl"
        self._old_dispatch_env = os.environ.get("FLEET_DISPATCH_LOG_FILE")
        self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
        os.environ["FLEET_DISPATCH_LOG_FILE"] = str(self.dispatch_log)
        os.environ["FLEET_TRANSCRIPT_FILE"] = str(self.transcript_file)
        self.created = []          # bus_create_task 收到过的调用参数
        self.create_mode = "ok"    # ok | timeout
        self.list_plan = ["ok"]    # 每次 bus_list_tasks 的行为：ok | boom
        self.list_calls = 0
        self.sleep_calls = []      # time.sleep 收到过的秒数
        self.tasks = []            # bus_list_tasks 返回的任务表
        self.headseq_plan = []     # read_head_seq 依次返回的值
        self.headseq_calls = 0
        self._orig = {}
        for name in ("usage_guard", "liveness_guard", "pause_guard",
                     "list_shared_files", "mcp", "time", "read_head_seq"):
            self._orig[name] = getattr(self.fleet_send, name)
        self.fleet_send.usage_guard = lambda a: (
            False, {"agent": a, "week_pct": 10, "pause_at_pct": 95,
                    "asof": "2026-12-07"})
        self.fleet_send.liveness_guard = lambda a: (
            False, {"agent": a, "silent_seconds": 42})
        self.fleet_send.pause_guard = lambda a: (
            False, {"agent": a, "dispatchPaused": False})
        self.fleet_send.list_shared_files = lambda: set()
        self.fleet_send.mcp = self._fake_mcp
        self.fleet_send.read_head_seq = self._fake_head_seq
        fake_time = types.SimpleNamespace(sleep=self._fake_sleep)
        self.fleet_send.time = fake_time

    def tearDown(self):
        for name, fn in self._orig.items():
            setattr(self.fleet_send, name, fn)
        if self._old_dispatch_env is None:
            os.environ.pop("FLEET_DISPATCH_LOG_FILE", None)
        else:
            os.environ["FLEET_DISPATCH_LOG_FILE"] = self._old_dispatch_env
        if self._old_transcript_env is None:
            os.environ.pop("FLEET_TRANSCRIPT_FILE", None)
        else:
            os.environ["FLEET_TRANSCRIPT_FILE"] = self._old_transcript_env
        os.chdir(self._old_cwd)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _fake_sleep(self, seconds):
        self.sleep_calls.append(seconds)

    def _fake_head_seq(self):
        self.headseq_calls += 1
        if self.headseq_calls <= len(self.headseq_plan):
            return self.headseq_plan[self.headseq_calls - 1]
        return self.headseq_plan[-1] if self.headseq_plan else None

    def _fake_mcp(self, name, args, timeout=30):
        if name == "bus_list_tasks":
            self.list_calls += 1
            mode = (self.list_plan[self.list_calls - 1]
                    if self.list_calls <= len(self.list_plan)
                    else self.list_plan[-1])
            if mode == "boom":
                raise RuntimeError("bus down")
            return {"tasks": list(self.tasks)}
        if name == "bus_create_task":
            self.created.append(args)
            if self.create_mode == "timeout":
                raise TimeoutError("timed out")
            return {"id": 999, "title": args.get("title"),
                    "status": "queued", "assignee": args.get("assignee")}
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
        return code, out.getvalue(), err.getvalue()

    def _argv(self, title=TITLE, body="正文"):
        return ["fleet_send.py", "task", "worker-02", title, body]

    def _task_now(self, task_id, title, offset_s=0, status="queued",
                  assignee="worker-02"):
        created = (datetime.now(timezone.utc)
                   + timedelta(seconds=offset_s))
        return {"id": task_id, "title": title, "status": status,
                "assignee": assignee, "createdAt": _iso(created)}

    def _records(self, path):
        if not path.exists():
            return []
        return [json.loads(line) for line in
                path.read_text(encoding="utf-8").splitlines()
                if line.strip()]


class TestDispatchLogRecords(DispatchLogTestBase):
    def test_success_writes_complete_row(self):
        # 验收 1：成功建任务记完整行——开始时间、成员、标题、守门
        # 结果、任务号/原始响应、读回确认结果、退出码、前后 headSeq。
        self.headseq_plan = [100, 101]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        records = self._records(self.dispatch_log)
        self.assertEqual(len(records), 1, "一次派发恰好一条记录")
        rec = records[0]
        self.assertIn("T", rec["at"], "at 为 UTC ISO 时间")
        self.assertEqual(rec["args"]["assignee"], "worker-02")
        self.assertEqual(rec["args"]["title"], TITLE)
        self.assertEqual(rec["guards"]["usage_guard"]["week_pct"], 10)
        self.assertEqual(rec["guards"]["liveness_guard"]["silent_seconds"], 42)
        self.assertFalse(rec["guards"]["pause_guard"]["dispatchPaused"])
        self.assertEqual(rec["exit_code"], 0)
        self.assertEqual(rec["outcome"], "created")
        self.assertEqual(rec["task_id"], 999)
        self.assertEqual(rec["status"], "queued")
        self.assertEqual(rec["create_response"]["id"], 999)
        self.assertIsNone(rec["dispatch_error"])
        self.assertEqual(rec["confirm_attempts"], [])
        self.assertEqual(rec["head_seq_before"], 100)
        self.assertEqual(rec["head_seq_after"], 101)

    def test_timeout_then_readback_records_row(self):
        # 验收 2：超时后读回确认记行——读回各次尝试、已建出任务号、
        # 超时原文、退出码 0（不重复建任务）。
        self.create_mode = "timeout"
        self.list_plan = ["boom", "ok"]
        self.tasks = [self._task_now(701, TITLE, offset_s=0)]
        self.headseq_plan = [200, 201]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1, "只建一次任务，不重复建")
        records = self._records(self.dispatch_log)
        self.assertEqual(len(records), 1)
        rec = records[0]
        self.assertEqual(rec["outcome"], "timeout_confirmed")
        self.assertEqual(rec["task_id"], 701)
        self.assertEqual(rec["exit_code"], 0)
        self.assertIn("timed out", rec["dispatch_error"])
        self.assertEqual(len(rec["confirm_attempts"]), 2)
        self.assertFalse(rec["confirm_attempts"][0]["ok"])
        self.assertTrue(rec["confirm_attempts"][1]["ok"])
        self.assertEqual(rec["confirm_attempts"][1]["found_task_id"], 701)
        self.assertEqual(rec["guards"]["usage_guard"]["week_pct"], 10)

    def test_response_lost_still_has_row(self):
        # 验收 3：响应丢失场景仍有行可查——超时且读回未发现任务，
        # exit 1，但日志行已落盘，凭 dispatch_error / outcome /
        # confirm_attempts 可定位丢在哪一步（建任务调用超时、
        # 读回确认无匹配）。
        self.create_mode = "timeout"
        self.list_plan = ["ok"]
        self.tasks = []
        self.headseq_plan = [300, 301]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 1, out + err)
        records = self._records(self.dispatch_log)
        self.assertEqual(len(records), 1, "响应丢失也要留一行可查")
        rec = records[0]
        self.assertEqual(rec["outcome"], "not_created")
        self.assertIsNone(rec["task_id"])
        self.assertEqual(rec["exit_code"], 1)
        self.assertIn("timed out", rec["dispatch_error"])
        self.assertEqual(len(rec["confirm_attempts"]), 1)
        self.assertTrue(rec["confirm_attempts"][0]["ok"])
        self.assertIsNone(rec["confirm_attempts"][0]["found_task_id"])

    def test_readback_failure_row_has_manual_hint_and_exit_1(self):
        # 验收 3 补充：两次读回都失败，行里有人工核对提示与 exit 1。
        self.create_mode = "timeout"
        self.list_plan = ["boom", "boom"]
        self.headseq_plan = [310, 311]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 1, out + err)
        records = self._records(self.dispatch_log)
        self.assertEqual(len(records), 1)
        rec = records[0]
        self.assertEqual(rec["outcome"], "confirm_failed")
        self.assertEqual(rec["exit_code"], 1)
        self.assertIn("请人工核对", rec["manual_check_hint"])

    def test_token_values_never_enter_dispatch_log(self):
        # 验收 4：日志不含令牌值——标题/正文里夹带令牌原文也被清洗。
        bus_key = self.fleet_send._secrets()[0]
        chovy_token = self.fleet_send._secrets()[1]
        self.headseq_plan = [400, 401]
        sneaky_title = f"演练标题 {chovy_token}"
        sneaky_body = f"正文夹带 {bus_key} 与 {chovy_token}"
        code, out, err = self._run_main(self._argv(sneaky_title, sneaky_body))
        self.assertEqual(code, 0, out + err)
        raw = self.dispatch_log.read_text(encoding="utf-8")
        self.assertNotIn(bus_key, raw, "bus-key 原文不得进日志")
        self.assertNotIn(chovy_token, raw, "chovy token 原文不得进日志")
        self.assertIn("[REDACTED]", raw)
        rec = self._records(self.dispatch_log)[0]
        self.assertNotIn(chovy_token, rec["args"]["title"])
        self.assertNotIn(bus_key, rec["args"]["body"])
        self.assertEqual(rec["exit_code"], 0)

    def test_dispatch_log_and_transcript_same_record(self):
        # 并行选择：同一条记录同时写进 dispatch-log 与 transcript，
        # 内容一致；.gitignore 两行各补一次、不重复。
        self.headseq_plan = [500, 501]
        code, _, _ = self._run_main(self._argv())
        self.assertEqual(code, 0)
        log_records = self._records(self.dispatch_log)
        transcript_records = self._records(self.transcript_file)
        self.assertEqual(len(log_records), 1)
        self.assertEqual(log_records, transcript_records,
                         "并行两文件应为同一条记录")
        gitignore = self.tmp / ".gitignore"
        self.assertTrue(gitignore.exists())
        lines = gitignore.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines.count("dispatch-log.jsonl"), 1)
        self.assertEqual(lines.count("dispatch-transcript.jsonl"), 1)
        code, _, _ = self._run_main(self._argv("第二条演练标题", "正文二"))
        self.assertEqual(code, 0)
        lines = gitignore.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines.count("dispatch-log.jsonl"), 1,
                         "第二次派发不重复补行")
        self.assertEqual(len(self._records(self.dispatch_log)), 2,
                         "记录追加，不覆盖")


if __name__ == "__main__":
    unittest.main(verbosity=2)
