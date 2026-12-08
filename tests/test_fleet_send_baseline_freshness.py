#!/usr/bin/env python3
"""任务 #659：fleet_send.py 派发基线新鲜度核对测试。

只测本地逻辑：模块从临时目录副本加载（附虚拟密钥文件），
三道守门、建任务调用与共享区读写全部 monkeypatch 掉，
绝不向 GhostBus 真建任务、绝不联网。共享区用内存 dict 桩化。

跑法（在 task-659 目录）：
  python3 -m unittest tests.test_fleet_send_baseline_freshness -v
  python3 tests/test_fleet_send_baseline_freshness.py
"""
import base64
import contextlib
import hashlib
import importlib.util
import io
import os
import shutil
import sys
import tempfile
import unittest
import warnings
from pathlib import Path

# 基线模块 import 时用 open(...).read() 读密钥文件（v659 原样），
# 会触发 ResourceWarning，与本次改动无关，测试输出里屏蔽掉。
warnings.filterwarnings("ignore", category=ResourceWarning)

HERE = Path(__file__).resolve().parent
FLEET_SEND = HERE.parent / "fleet_send.py"


def load_module():
    """把 fleet_send.py 拷到临时目录（附虚拟密钥文件）再加载，
    避免 import 时读真实 relay-key.txt / chovy-agent-token.txt。"""
    tmp = Path(tempfile.mkdtemp(prefix="fleet659-test-"))
    shutil.copy(FLEET_SEND, tmp / "fleet_send.py")
    (tmp / "relay-key.txt").write_text("dummy-key", encoding="utf-8")
    (tmp / "chovy-agent-token.txt").write_text("dummy-token",
                                               encoding="utf-8")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test", tmp / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def sha256_hex(data):
    return hashlib.sha256(data).hexdigest()


class BaselineFreshnessTest(unittest.TestCase):
    def setUp(self):
        self.mod = load_module()
        self.calls = []          # 记下建任务调用（应为 0 或 1 次）
        self.puts = []           # 记下共享区写回（基线名，b64 文本）
        self.shared = {}         # 桩化的共享区：基线名 → b64 文本
        # 三道守门一律放行；建任务调用记下来但不真发。
        self.mod.usage_guard = lambda a: (False, {"agent": a})
        self.mod.liveness_guard = lambda a: (False, {"agent": a})
        self.mod.pause_guard = lambda a: (False, {"agent": a})
        self.mod.read_head_seq = lambda: None
        self.mod.append_transcript = lambda r: True
        self.mod.append_dispatch_log = lambda r: True

        def fake_create_task(title, body, assignee, since=None,
                             transcript=None):
            self.calls.append({"title": title, "body": body,
                               "assignee": assignee})
            return {"id": 123, "status": "queued"}

        self.mod.create_task = fake_create_task
        self.mod.read_shared_baseline = lambda name: self.shared[name]
        self.mod.put_shared_baseline = self._fake_put
        # 工作树根：放一份“仓库当前版”本地文件。
        self.work_root = Path(tempfile.mkdtemp(prefix="fleet659-work-"))
        self.local_bytes = b"print('some_tool v3, fixed')\n"
        (self.work_root / "some_tool.py").write_bytes(self.local_bytes)
        self.local_sha = sha256_hex(self.local_bytes)
        self.baseline_name = "some_tool-v3.py.b64"
        self.old_bytes = b"print('some_tool v2, stale')\n"
        self.old_sha = sha256_hex(self.old_bytes)
        self._old_cwd = os.getcwd()
        os.chdir(self.work_root)

    def _fake_put(self, name, b64_text):
        self.puts.append((name, b64_text))
        self.shared[name] = b64_text
        return {"path": name}

    def tearDown(self):
        os.chdir(self._old_cwd)

    def _run_main(self, argv):
        """跑 main()，返回 (exit_code_or_None, stdout, stderr)。
        exit_code 为 None 表示正常返回（派发成功）。"""
        out, err = io.StringIO(), io.StringIO()
        code = None
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                self.mod.main(argv)
            except SystemExit as ex:
                code = ex.code if isinstance(ex.code, int) else 1
        return code, out.getvalue(), err.getvalue()

    # ---- 纯函数与参数解析 ----

    def test_baseline_local_name_strips_version_marker(self):
        self.assertEqual(
            self.mod.baseline_local_name("fleet_send-v659.py.b64"),
            "fleet_send.py")
        self.assertEqual(
            self.mod.baseline_local_name("fleet_send.py.b64"),
            "fleet_send.py")
        self.assertEqual(
            self.mod.baseline_local_name("run_tests-v651.py.b64"),
            "run_tests.py")
        self.assertEqual(
            self.mod.baseline_local_name("tools/some_tool-v3.py.b64"),
            "tools/some_tool.py")

    def test_parse_baseline_and_refresh_options(self):
        parsed = self.mod.parse_task_args(
            ["--baseline", "some_tool-v3.py.b64", "--refresh-baseline",
             "worker-01", "标题", "正文"])
        # 5 元组解包保持与旧测试兼容。
        force, dlvs, assignee, title, body = parsed
        self.assertFalse(force)
        self.assertEqual(dlvs, [])
        self.assertEqual(assignee, "worker-01")
        self.assertEqual(title, "标题")
        self.assertEqual(body, "正文")
        self.assertEqual(parsed.baseline, "some_tool-v3.py.b64")
        self.assertTrue(parsed.refresh_baseline)
        # --baseline= 形式同样接受。
        parsed2 = self.mod.parse_task_args(
            ["--baseline=some_tool-v3.py.b64", "worker-01", "标题", "正文"])
        self.assertEqual(parsed2.baseline, "some_tool-v3.py.b64")
        self.assertFalse(parsed2.refresh_baseline)
        # 不带 --baseline 时两属性为默认值。
        parsed3 = self.mod.parse_task_args(["worker-01", "标题", "正文"])
        self.assertIsNone(parsed3.baseline)
        self.assertFalse(parsed3.refresh_baseline)

    def test_refresh_without_baseline_rejected(self):
        with self.assertRaises(SystemExit) as ctx:
            self.mod.parse_task_args(
                ["--refresh-baseline", "worker-01", "标题", "正文"])
        self.assertNotEqual(ctx.exception.code, 0)

    # ---- 验收①：基线滞后时派发被拦、不建任务、提示写明两边 sha ----

    def test_stale_baseline_blocks_exit_7_no_task_created(self):
        self.shared[self.baseline_name] = base64.b64encode(
            self.old_bytes).decode("ascii")
        code, out, err = self._run_main(
            ["fleet_send.py", "task", "--baseline", self.baseline_name,
             "worker-01", "some_tool 修复", "正文"])
        self.assertEqual(code, 7)
        self.assertEqual(self.calls, [])          # 未建任务
        self.assertEqual(self.puts, [])           # 未写回共享区
        self.assertIn(self.old_sha, out)          # 共享区基线 sha
        self.assertIn(self.local_sha, out)        # 仓库当前 sha
        self.assertIn(self.old_sha, err)
        self.assertIn(self.local_sha, err)

    def test_stale_baseline_not_bypassed_by_force(self):
        # --force 不越过基线新鲜度核对（#659 设计点：防的正是
        # 滞后基线被原样部署；--force 对既有守门的语义不动）。
        self.shared[self.baseline_name] = base64.b64encode(
            self.old_bytes).decode("ascii")
        code, _out, _err = self._run_main(
            ["fleet_send.py", "task", "--force", "--baseline",
             self.baseline_name, "worker-01", "some_tool 修复", "正文"])
        self.assertEqual(code, 7)
        self.assertEqual(self.calls, [])

    # ---- 验收②：基线新鲜时正常派发 ----

    def test_fresh_baseline_dispatches_normally(self):
        self.shared[self.baseline_name] = base64.b64encode(
            self.local_bytes).decode("ascii")
        code, out, _err = self._run_main(
            ["fleet_send.py", "task", "--baseline", self.baseline_name,
             "worker-01", "some_tool 修复", "正文"])
        self.assertIsNone(code)                  # 正常返回，未抛退出码
        self.assertEqual(len(self.calls), 1)      # 建出一个任务
        self.assertEqual(self.calls[0]["assignee"], "worker-01")
        self.assertEqual(self.puts, [])           # 未重放，不写共享区
        self.assertIn(self.local_sha, out)        # 成功输出带基线信息

    # ---- 验收③：--refresh-baseline 重放后 sha 与仓库一致 ----

    def test_refresh_baseline_replays_then_dispatches(self):
        self.shared[self.baseline_name] = base64.b64encode(
            self.old_bytes).decode("ascii")
        code, _out, _err = self._run_main(
            ["fleet_send.py", "task", "--baseline", self.baseline_name,
             "--refresh-baseline", "worker-01", "some_tool 修复", "正文"])
        self.assertIsNone(code)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(len(self.puts), 1)
        put_name, put_b64 = self.puts[0]
        self.assertEqual(put_name, self.baseline_name)
        # 重放进共享区的正是仓库当前版：解码后 sha 与仓库一致。
        replayed = base64.b64decode(put_b64)
        self.assertEqual(replayed, self.local_bytes)
        self.assertEqual(sha256_hex(replayed), self.local_sha)
        self.assertEqual(
            sha256_hex(base64.b64decode(self.shared[self.baseline_name])),
            self.local_sha)

    # ---- fail closed：基线读不到时不建任务 ----

    def test_unreadable_baseline_fail_closed(self):
        # 共享区无此基线文件：拒绝建任务（exit 1），不走到派发。
        code, _out, _err = self._run_main(
            ["fleet_send.py", "task", "--baseline", self.baseline_name,
             "worker-01", "some_tool 修复", "正文"])
        self.assertEqual(code, 1)
        self.assertEqual(self.calls, [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
