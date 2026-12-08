#!/usr/bin/env python3
"""任务 #665：fleet_send.py 基线本地路径解析测试——子路径基线名、
--local-path 与裸名多候选按内容消歧。

只测本地逻辑：模块从临时目录副本加载（附虚拟密钥文件），
三道守门、建任务调用与共享区读写全部 monkeypatch 掉，
绝不向 GhostBus 真建任务、绝不联网。共享区用内存 dict 桩化。

场景夹具（复现 #663 事故）：工作树根有 server.mjs（12 月 3 日
旧夹具），console/server.mjs 为现行版；共享区基线内容即现行
版。旧版行为会把裸名 server-v72.mjs.b64 映射到仓库根旧夹具
误判滞后 exit 7；新版应按内容消歧到 console/server.mjs。

跑法（在 task-665 目录）：
  python3 tests/test_fleet_send_baseline_local_path.py
  python3 -m unittest tests.test_fleet_send_baseline_local_path -v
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

# 基线模块 import 时用 open(...).read() 读密钥文件（v665 原样），
# 会触发 ResourceWarning，与本次改动无关，测试输出里屏蔽掉。
warnings.filterwarnings("ignore", category=ResourceWarning)

HERE = Path(__file__).resolve().parent
FLEET_SEND = HERE.parent / "fleet_send.py"


def load_module():
    """把 fleet_send.py 拷到临时目录（附虚拟密钥文件）再加载，
    避免 import 时读真实 relay-key.txt / chovy-agent-token.txt。"""
    tmp = Path(tempfile.mkdtemp(prefix="fleet665-test-"))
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


def b64(data):
    return base64.b64encode(data).decode("ascii")


class BaselineLocalPathTest(unittest.TestCase):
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
        # 工作树：仓库根旧夹具 + console/ 现行版（#663 事故场景）。
        self.work_root = Path(tempfile.mkdtemp(prefix="fleet665-work-"))
        self.root_old = b"// server.mjs Dec 3 old fixture\n"
        self.console_current = b"// console server.mjs v72 current\n"
        self.console_old = b"// console server.mjs v71 stale\n"
        (self.work_root / "server.mjs").write_bytes(self.root_old)
        (self.work_root / "console").mkdir()
        (self.work_root / "console" / "server.mjs").write_bytes(
            self.console_current)
        self.root_sha = sha256_hex(self.root_old)
        self.console_sha = sha256_hex(self.console_current)
        self.console_old_sha = sha256_hex(self.console_old)
        self.bare_name = "server-v72.mjs.b64"
        self.subpath_name = "console/server-v72.mjs.b64"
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

    def _dispatch(self, *extra):
        return self._run_main(
            ["fleet_send.py", "task", *extra,
             "worker-01", "console 服务端小修", "正文"])

    # ---- 纯函数：候选查找与消歧 ----

    def test_find_candidates_lists_root_and_console(self):
        cands = self.mod.find_baseline_candidates(
            "server.mjs", str(self.work_root))
        self.assertEqual(cands, ["server.mjs", "console/server.mjs"])

    def test_resolve_bare_name_matches_console_by_content(self):
        local = self.mod.resolve_baseline_local_path(
            self.bare_name, str(self.work_root),
            baseline_bytes=self.console_current)
        self.assertEqual(local, "console/server.mjs")

    def test_resolve_bare_name_matches_root_when_root_is_baseline(self):
        # 基线内容即仓库根旧夹具时，对应的是根文件本身（内容定
        # 胜负，不是“根文件一律禁用”）。
        local = self.mod.resolve_baseline_local_path(
            self.bare_name, str(self.work_root),
            baseline_bytes=self.root_old)
        self.assertEqual(local, "server.mjs")

    def test_resolve_subpath_name_uses_subpath(self):
        local = self.mod.resolve_baseline_local_path(
            self.subpath_name, str(self.work_root),
            baseline_bytes=self.console_current)
        self.assertEqual(local, "console/server.mjs")

    def test_resolve_ambiguous_no_match_raises_with_candidates(self):
        with self.assertRaises(self.mod.AmbiguousBaselineError) as ctx:
            self.mod.resolve_baseline_local_path(
                self.bare_name, str(self.work_root),
                baseline_bytes=self.console_old)
        paths = [c["path"] for c in ctx.exception.candidates]
        self.assertEqual(paths, ["server.mjs", "console/server.mjs"])

    # ---- 验收①：裸名按内容消歧到 console/，正常派发 ----

    def test_bare_name_dispatches_against_console_current(self):
        self.shared[self.bare_name] = b64(self.console_current)
        code, out, _err = self._dispatch("--baseline", self.bare_name)
        self.assertIsNone(code)
        self.assertEqual(len(self.calls), 1)
        self.assertIn(self.console_sha, out)
        # 回报的本地文件是 console/ 现行版，不是仓库根旧夹具。
        self.assertIn("console/server.mjs", out)
        self.assertNotIn(self.root_sha, out)

    # ---- 验收①（子路径形式）：基线名带 console/ 前缀 ----

    def test_subpath_baseline_dispatches(self):
        self.shared[self.subpath_name] = b64(self.console_current)
        code, out, _err = self._dispatch("--baseline", self.subpath_name)
        self.assertIsNone(code)
        self.assertEqual(len(self.calls), 1)
        self.assertIn("console/server.mjs", out)
        self.assertIn(self.console_sha, out)

    # ---- 验收③：--local-path 显式路径核对通过 ----

    def test_local_path_explicit_dispatches(self):
        self.shared[self.bare_name] = b64(self.console_current)
        code, out, _err = self._dispatch(
            "--baseline", self.bare_name,
            "--local-path", "console/server.mjs")
        self.assertIsNone(code)
        self.assertEqual(len(self.calls), 1)
        self.assertIn("console/server.mjs", out)

    def test_local_path_is_authoritative_over_content_match(self):
        # 显式 --local-path 指向仓库根旧夹具时，即使 console/
        # 有与基线一致的内容，也以显式路径为准 → 滞后 exit 7。
        self.shared[self.bare_name] = b64(self.console_current)
        code, _out, _err = self._dispatch(
            "--baseline", self.bare_name,
            "--local-path", "server.mjs")
        self.assertEqual(code, 7)
        self.assertEqual(self.calls, [])

    # ---- 验收④：滞后基线仍 exit 7、不建任务 ----

    def test_stale_baseline_single_candidate_exit_7(self):
        # 单候选工作树：只有仓库根一份 server.mjs，且与基线不一致。
        single = Path(tempfile.mkdtemp(prefix="fleet665-single-"))
        stale_local = b"// server.mjs local newer\n"
        (single / "server.mjs").write_bytes(stale_local)
        os.chdir(single)
        try:
            self.shared[self.bare_name] = b64(self.console_old)
            code, out, _err = self._dispatch("--baseline", self.bare_name)
        finally:
            os.chdir(self.work_root)
        self.assertEqual(code, 7)
        self.assertEqual(self.calls, [])
        self.assertEqual(self.puts, [])
        self.assertIn(self.console_old_sha, out)
        self.assertIn(sha256_hex(stale_local), out)

    def test_stale_baseline_multi_candidate_exit_7_lists_candidates(self):
        # 多候选、无一与基线一致：按滞后 exit 7，info 列出候选，
        # 不把仓库根旧夹具当成 console 文件的基线。
        self.shared[self.bare_name] = b64(self.console_old)
        code, out, err = self._dispatch("--baseline", self.bare_name)
        self.assertEqual(code, 7)
        self.assertEqual(self.calls, [])
        self.assertIn(self.console_old_sha, out)
        self.assertIn("server.mjs", out)
        self.assertIn("console/server.mjs", out)
        self.assertIn(self.root_sha, out)
        self.assertIn(self.console_sha, out)

    # ---- 重放：绝不把仓库根旧夹具重放进版本化基线 ----

    def test_refresh_bare_multi_candidate_no_match_fail_closed(self):
        self.shared[self.bare_name] = b64(self.console_old)
        code, _out, err = self._dispatch(
            "--baseline", self.bare_name, "--refresh-baseline")
        self.assertEqual(code, 1)       # fail closed，不是 exit 7
        self.assertEqual(self.calls, [])
        self.assertEqual(self.puts, [])  # 未重放任何内容
        self.assertIn("console/server-v72.mjs", err)

    def test_refresh_bare_name_content_match_replays_console(self):
        # 共享区基线已是现行版：裸名按内容定位到 console/，重放
        # 的正是 console/ 现行版（不是仓库根旧夹具）。
        self.shared[self.bare_name] = b64(self.console_current)
        code, _out, _err = self._dispatch(
            "--baseline", self.bare_name, "--refresh-baseline")
        self.assertIsNone(code)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(len(self.puts), 1)
        put_name, put_b64 = self.puts[0]
        self.assertEqual(put_name, self.bare_name)
        self.assertEqual(base64.b64decode(put_b64), self.console_current)

    def test_refresh_subpath_replays_console_file(self):
        self.shared[self.subpath_name] = b64(self.console_old)
        code, _out, _err = self._dispatch(
            "--baseline", self.subpath_name, "--refresh-baseline")
        self.assertIsNone(code)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(len(self.puts), 1)
        put_name, put_b64 = self.puts[0]
        self.assertEqual(put_name, self.subpath_name)
        self.assertEqual(base64.b64decode(put_b64), self.console_current)
        self.assertEqual(
            sha256_hex(base64.b64decode(self.shared[self.subpath_name])),
            self.console_sha)

    def test_refresh_local_path_replays_explicit_file(self):
        self.shared[self.bare_name] = b64(self.console_old)
        code, _out, _err = self._dispatch(
            "--baseline", self.bare_name,
            "--local-path", "console/server.mjs", "--refresh-baseline")
        self.assertIsNone(code)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(len(self.puts), 1)
        self.assertEqual(base64.b64decode(self.puts[0][1]),
                         self.console_current)

    # ---- 参数解析：--local-path ----

    def test_parse_local_path_forms(self):
        parsed = self.mod.parse_task_args(
            ["--baseline", self.bare_name,
             "--local-path", "console/server.mjs",
             "worker-01", "标题", "正文"])
        force, dlvs, assignee, title, body = parsed
        self.assertFalse(force)
        self.assertEqual(assignee, "worker-01")
        self.assertEqual(parsed.baseline, self.bare_name)
        self.assertEqual(parsed.local_path, "console/server.mjs")
        self.assertFalse(parsed.refresh_baseline)
        parsed2 = self.mod.parse_task_args(
            ["--baseline", self.bare_name,
             "--local-path=console/server.mjs",
             "worker-01", "标题", "正文"])
        self.assertEqual(parsed2.local_path, "console/server.mjs")
        parsed3 = self.mod.parse_task_args(
            ["--baseline", self.bare_name, "worker-01", "标题", "正文"])
        self.assertIsNone(parsed3.local_path)

    def test_local_path_without_baseline_rejected(self):
        with self.assertRaises(SystemExit) as ctx:
            self.mod.parse_task_args(
                ["--local-path", "console/server.mjs",
                 "worker-01", "标题", "正文"])
        self.assertNotEqual(ctx.exception.code, 0)

    def test_local_path_escaping_repo_rejected(self):
        for bad in ("../server.mjs", "/abs/server.mjs",
                    "console/../../server.mjs"):
            with self.assertRaises(SystemExit) as ctx:
                self.mod.parse_task_args(
                    ["--baseline", self.bare_name,
                     "--local-path", bad,
                     "worker-01", "标题", "正文"])
            self.assertNotEqual(ctx.exception.code, 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
