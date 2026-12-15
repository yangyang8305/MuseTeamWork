#!/usr/bin/env python3
"""test_fleet_send_transcript.py — 任务 #590 派发调用全量日志留存测试。

覆盖 fleet_send.py 任务 #590 的改动：每次 task 派发调用追加一条
记录进本地 dispatch-transcript.jsonl（仓库根，不入库，.gitignore
补一行忽略规则），记录含 at、命令与参数（不含令牌值）、调用结
果（建出的任务号或失败原因）、bus_create_task 原始响应或超时详
情、读回确认各次尝试的结果与耗时、调用前后 headSeq。
运行：在 task-590 目录下 python3 tests/test_fleet_send_transcript.py，
或 python3 -m unittest discover -s tests -p 'test_fleet_send_transcript.py'。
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
TITLE = "派发日志留存演练标题"


def _load_fleet_send(tmpdir):
    """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
    模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
    shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
    (tmpdir / "relay-key.txt").write_text("test-bus-key")
    (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test_590", tmpdir / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


class TranscriptTestBase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="fleet590-"))
        self.fleet_send = _load_fleet_send(self.tmp)
        self.work = self.tmp / "worktree"
        self.work.mkdir()
        self._old_cwd = os.getcwd()
        os.chdir(self.work)
        self.transcript_file = self.tmp / "dispatch-transcript.jsonl"
        self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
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
        self.fleet_send.usage_guard = lambda a: (False, {"agent": a})
        self.fleet_send.liveness_guard = lambda a: (False, {"agent": a})
        self.fleet_send.pause_guard = lambda a: (False, {"agent": a})
        self.fleet_send.list_shared_files = lambda: set()
        self.fleet_send.mcp = self._fake_mcp
        self.fleet_send.read_head_seq = self._fake_head_seq
        fake_time = types.SimpleNamespace(sleep=self._fake_sleep)
        self.fleet_send.time = fake_time

    def tearDown(self):
        for name, fn in self._orig.items():
            setattr(self.fleet_send, name, fn)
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

    def _records(self):
        if not self.transcript_file.exists():
            return []
        return [json.loads(line) for line in
                self.transcript_file.read_text(encoding="utf-8")
                .splitlines() if line.strip()]


class TestTranscriptRecords(TranscriptTestBase):
    def test_create_success_records_task_id_and_headseq(self):
        # 验收 1：建出成功记任务号与 headSeq 前后值、原始响应。
        self.headseq_plan = [100, 101]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        self.assertEqual(self.headseq_calls, 2, "调用前后各读一次 headSeq")
        records = self._records()
        self.assertEqual(len(records), 1, "一次派发恰好一条记录")
        rec = records[0]
        self.assertEqual(rec["outcome"], "created")
        self.assertEqual(rec["task_id"], 999)
        self.assertEqual(rec["status"], "queued")
        self.assertEqual(rec["head_seq_before"], 100)
        self.assertEqual(rec["head_seq_after"], 101)
        self.assertEqual(rec["create_response"]["id"], 999)
        self.assertIsNone(rec["dispatch_error"])
        self.assertEqual(rec["confirm_attempts"], [])
        self.assertEqual(rec["command"], "task")
        self.assertEqual(rec["args"]["assignee"], "worker-02")
        self.assertEqual(rec["args"]["title"], TITLE)
        self.assertIn("T", rec["at"], "at 为 UTC ISO 时间")

    def test_timeout_then_readback_records_retry_attempts(self):
        # 验收 2：超时后读回找到任务，记重试各次结果与耗时。
        self.create_mode = "timeout"
        self.list_plan = ["boom", "ok"]
        self.tasks = [self._task_now(701, TITLE, offset_s=0)]
        self.headseq_plan = [200, 201]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1, "只建一次任务，不重复建")
        records = self._records()
        self.assertEqual(len(records), 1)
        rec = records[0]
        self.assertEqual(rec["outcome"], "timeout_confirmed")
        self.assertEqual(rec["task_id"], 701)
        self.assertEqual(rec["status"], "queued")
        self.assertIn("timed out", rec["dispatch_error"])
        self.assertEqual(rec["head_seq_before"], 200)
        self.assertEqual(rec["head_seq_after"], 201)
        attempts = rec["confirm_attempts"]
        self.assertEqual(len(attempts), 2, "读回恰好两次")
        self.assertFalse(attempts[0]["ok"])
        self.assertEqual(attempts[0]["attempt"], 1)
        self.assertIn("bus down", attempts[0]["error"])
        self.assertTrue(attempts[1]["ok"])
        self.assertEqual(attempts[1]["found_task_id"], 701)
        self.assertEqual(attempts[1]["found_status"], "queued")
        for a in attempts:
            self.assertIsInstance(a["duration_s"], (int, float))
            self.assertGreaterEqual(a["duration_s"], 0)

    def test_readback_failure_records_manual_check_hint(self):
        # 验收 3：两次读回都失败，记录失败原因与人工核对提示，exit 1。
        self.create_mode = "timeout"
        self.list_plan = ["boom", "boom"]
        self.headseq_plan = [300, 300]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 1, out + err)
        self.assertIn("请人工核对", out)
        records = self._records()
        self.assertEqual(len(records), 1, "失败的派发调用也要留记录")
        rec = records[0]
        self.assertEqual(rec["outcome"], "confirm_failed")
        self.assertIsNone(rec["task_id"])
        self.assertIn("timed out", rec["dispatch_error"])
        self.assertEqual(len(rec["confirm_attempts"]), 2)
        self.assertTrue(all(not a["ok"] for a in rec["confirm_attempts"]))
        self.assertIn("请人工核对", rec["manual_check_hint"])
        self.assertIn("中转任务表", rec["manual_check_hint"])

    def test_headseq_unreadable_records_null_without_blocking(self):
        # 验收 4：headSeq 读不到记 null，不阻塞派发，正常退出。
        self.headseq_plan = [None, None]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        self.assertIn("999", out)
        records = self._records()
        self.assertEqual(len(records), 1)
        self.assertIsNone(records[0]["head_seq_before"])
        self.assertIsNone(records[0]["head_seq_after"])
        self.assertEqual(records[0]["outcome"], "created")

    def test_read_head_seq_returns_none_on_http_error(self):
        # 验收 4 补充：真实 read_head_seq 遇网络/解析失败返回 None，
        # 不抛异常（打桩 OPENER.open 抛错）。
        real_head_seq = self._orig["read_head_seq"]
        orig_opener = self.fleet_send.OPENER

        class _BoomOpener:
            def open(self, *a, **k):
                raise RuntimeError("tunnel down")

        try:
            self.fleet_send.OPENER = _BoomOpener()
            self.assertIsNone(real_head_seq())
        finally:
            self.fleet_send.OPENER = orig_opener

    def test_token_values_never_enter_log(self):
        # 验收 5：令牌值不进日志——标题/正文里夹带令牌原文也被清洗。
        bus_key = self.fleet_send._secrets()[0]
        chovy_token = self.fleet_send._secrets()[1]
        self.headseq_plan = [400, 401]
        sneaky_title = f"演练标题 {chovy_token}"
        sneaky_body = f"正文夹带 {bus_key} 与 {chovy_token}"
        code, out, err = self._run_main(self._argv(sneaky_title, sneaky_body))
        self.assertEqual(code, 0, out + err)
        raw = self.transcript_file.read_text(encoding="utf-8")
        self.assertNotIn(bus_key, raw, "bus-key 原文不得进日志")
        self.assertNotIn(chovy_token, raw, "chovy token 原文不得进日志")
        self.assertIn("[REDACTED]", raw)
        rec = self._records()[0]
        self.assertNotIn(chovy_token, rec["args"]["title"])
        self.assertNotIn(bus_key, rec["args"]["body"])

    def test_guard_blocked_writes_no_record_and_keeps_exit_code(self):
        # 验收 6 回归：守门拦截时根本没有派发调用，不记日志、
        # 退出码与旧行为一致（用量守门 exit 3）。
        self.fleet_send.usage_guard = lambda a: (
            True, {"agent": a, "reason": "weekly usage at/over pause line"})
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 3, out + err)
        self.assertFalse(self.transcript_file.exists(),
                         "未发生派发调用，不应产生日志文件")
        self.assertEqual(self.headseq_calls, 0, "守门拦截不读 headSeq")
        self.assertEqual(self.created, [])

    def test_gitignore_line_added_once(self):
        # 验收 7：日志同目录 .gitignore 补一行忽略规则，多次派发不重复。
        self.headseq_plan = [500, 501]
        code, _, _ = self._run_main(self._argv())
        self.assertEqual(code, 0)
        gitignore = self.tmp / ".gitignore"
        self.assertTrue(gitignore.exists())
        lines = gitignore.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines.count("dispatch-transcript.jsonl"), 1)
        self.headseq_plan = [502, 503]
        code, _, _ = self._run_main(self._argv("第二条演练标题", "正文二"))
        self.assertEqual(code, 0)
        lines = gitignore.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines.count("dispatch-transcript.jsonl"), 1,
                         "第二次派发不重复补行")
        self.assertEqual(len(self._records()), 2, "记录追加，不覆盖")

    def test_normal_create_output_unchanged(self):
        # 验收 6 回归：正常建任务的 stdout/退出码与旧版一致，
        # 不含 timeout_confirmed，日志 outcome 为 created。
        self.headseq_plan = [600, 601]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        self.assertIn("999", out)
        self.assertNotIn("timeout_confirmed", out)
        data = json.loads(out)
        self.assertEqual(data["id"], 999)
        self.assertEqual(self.list_calls, 0, "正常建任务不读回")
        self.assertEqual(self.sleep_calls, [])
        rec = self._records()[0]
        self.assertEqual(rec["outcome"], "created")


if __name__ == "__main__":
    unittest.main(verbosity=2)
