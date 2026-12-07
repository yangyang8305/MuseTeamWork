#!/usr/bin/env python3
"""test_fleet_send_transcript_isolation.py — 任务 #598 派发日志污染隔离测试。

回归上轮总管复跑旧派发路径测试时，两条 task_id 777 打桩记录写进
真实 dispatch-transcript.jsonl 的问题。修法（任务 #598 选方案一）：
旧派发路径测试跑前把 FLEET_TRANSCRIPT_FILE 指到临时文件（与 #590
新测试同法），只动测试与日志路径，不动派发逻辑。
运行：在 task-598 目录下
python3 tests/test_fleet_send_transcript_isolation.py，或
python3 -m unittest discover -s tests -p 'test_fleet_send_transcript_isolation.py'。
只用标准库；mcp、三道守门、headSeq 读取均打桩，不联网、不读真
实令牌（密钥用临时目录里的打桩文件）、不动现网文件；跑完后
task-598/dispatch-transcript.jsonl 不应出现也不应多出记录。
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
TITLE = "派发日志隔离演练标题"


def _load_fleet_send(tmpdir):
    """把 fleet_send.py 拷进临时目录（配打桩密钥文件）再导入，
    模拟仓库布局，不碰真实 relay-key/chovy-agent-token。"""
    shutil.copy(WORK / "fleet_send.py", tmpdir / "fleet_send.py")
    (tmpdir / "relay-key.txt").write_text("test-bus-key")
    (tmpdir / "chovy-agent-token.txt").write_text("test-chovy-token")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test_598", tmpdir / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _read_bytes(path):
    return path.read_bytes() if path.exists() else None


class TranscriptIsolationTestBase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="fleet598-"))
        self.fleet_send = _load_fleet_send(self.tmp)
        self.work = self.tmp / "worktree"
        self.work.mkdir()
        self._old_cwd = os.getcwd()
        os.chdir(self.work)
        # 真实日志：被测 checkout 根（task-598）下的文件，测试前后
        # 应一字不动；本测试跑前若不存在，跑后也不应出现。
        self.real_log = WORK / "dispatch-transcript.jsonl"
        self._real_before = _read_bytes(self.real_log)
        self._old_transcript_env = os.environ.get("FLEET_TRANSCRIPT_FILE")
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
        self.fleet_send.read_head_seq = lambda: 12345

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
            return {"tasks": []}
        if name == "bus_create_task":
            self.created.append(dict(args))
            return {"id": 777, "status": "queued",
                    "title": args.get("title"),
                    "assignee": args.get("assignee")}
        raise AssertionError(f"unexpected mcp call: {name}")

    def _run_main(self, argv):
        out = io.StringIO()
        err = io.StringIO()
        code = 0
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                self.fleet_send.main(argv)
            except SystemExit as ex:
                code = ex.code if isinstance(ex.code, int) else 0
        return code, out.getvalue(), err.getvalue()

    def _argv(self):
        return ["fleet_send.py", "task", "worker-02", TITLE, "正文"]

    def assert_real_log_unchanged(self):
        self.assertEqual(_read_bytes(self.real_log), self._real_before,
                         "打桩派发写进了真实 dispatch-transcript.jsonl")


class TestTranscriptIsolation(TranscriptIsolationTestBase):
    def test_stub_dispatch_does_not_write_real_log(self):
        # 打桩派发不写真实日志：FLEET_TRANSCRIPT_FILE 未设置时，
        # 记录只落在被测脚本副本所在目录（临时目录），真实日志不动。
        if "FLEET_TRANSCRIPT_FILE" in os.environ:
            del os.environ["FLEET_TRANSCRIPT_FILE"]
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        self.assert_real_log_unchanged()
        own_log = self.tmp / "dispatch-transcript.jsonl"
        records = [json.loads(line) for line in
                   own_log.read_text(encoding="utf-8").splitlines()
                   if line.strip()]
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["task_id"], 777)
        self.assertEqual(records[0]["outcome"], "created")

    def test_transcript_env_redirect_writes_temp_file(self):
        # FLEET_TRANSCRIPT_FILE 指临时文件时，打桩派发只写临时文件：
        # 临时文件里恰好一条记录（任务号为桩号 777），脚本副本目录
        # 与真实日志里都不出现日志文件。
        temp_log = self.tmp / "temp-transcript.jsonl"
        os.environ["FLEET_TRANSCRIPT_FILE"] = str(temp_log)
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 0, out + err)
        self.assertEqual(len(self.created), 1)
        self.assert_real_log_unchanged()
        self.assertFalse((self.tmp / "dispatch-transcript.jsonl").exists())
        records = [json.loads(line) for line in
                   temp_log.read_text(encoding="utf-8").splitlines()
                   if line.strip()]
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["task_id"], 777)
        self.assertEqual(records[0]["outcome"], "created")
        self.assertEqual(records[0]["command"], "task")

    def test_guard_blocked_dispatch_writes_no_log(self):
        # 守门拦截的派发不写任何日志：临时文件与真实日志都不变。
        self.fleet_send.usage_guard = lambda a: (
            True, {"agent": a, "week_pct": 96, "pause_at_pct": 95,
                   "reason": "weekly usage at/over pause line"})
        temp_log = self.tmp / "temp-transcript.jsonl"
        os.environ["FLEET_TRANSCRIPT_FILE"] = str(temp_log)
        code, out, err = self._run_main(self._argv())
        self.assertEqual(code, 3, out + err)
        self.assertEqual(self.created, [])
        self.assertFalse(temp_log.exists())
        self.assert_real_log_unchanged()


if __name__ == "__main__":
    unittest.main(verbosity=2)
