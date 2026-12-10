#!/usr/bin/env python3
"""任务 #865：boot-tunnel-check.sh 测试。

用法：
    python3 tests/test_boot_tunnel_check_865.py [被测脚本路径]
默认测交付目录 ../boot-tunnel-check.sh；传路径可测基线版
（基线应在轮转/脱敏/stdout 可见等新增行为上失败）。
只用临时目录与桩 ensure_tunnel.sh，不碰真实 /tmp 隧道文件，
不打印任何密钥（脱敏用例里的 SECRETXYZ 是假值）。
"""
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

DEFAULT_SCRIPT = Path(__file__).resolve().parent.parent / "boot-tunnel-check.sh"
# 套件以 unittest discover 方式跑时 argv[1] 是 "discover"，不能当脚本路径（2026-12-11 03:49 轮全套实测）
_ARG = sys.argv[1] if len(sys.argv) > 1 else ""
SCRIPT = Path(_ARG).resolve() if _ARG.endswith(".sh") else DEFAULT_SCRIPT


class BootTunnelCheckTest(unittest.TestCase):
    def run_scenario(self, stub=None, stub_exit=0, stub_executable=True,
                     prefill=0, env_extra=None):
        """在临时目录里放被测脚本 + 桩 ensure，运行一次。

        stub=None 表示 ensure_tunnel.sh 缺失；prefill 为预填日志行数。
        返回 (proc, log_lines)。
        """
        tmp = tempfile.mkdtemp(prefix="boot-tunnel-865-")
        self.addCleanup(shutil.rmtree, tmp, True)
        root = Path(tmp)
        script = root / "boot-tunnel-check.sh"
        shutil.copyfile(SCRIPT, script)
        if stub is not None:
            ensure = root / "ensure_tunnel.sh"
            ensure.write_text(
                "#!/bin/sh\n"
                f"printf '%s\\n' {stub!r}\n"
                f"exit {stub_exit}\n",
                encoding="utf-8",
            )
            ensure.chmod(0o755 if stub_executable else 0o644)
        if prefill:
            log_dir = root / "logs"
            log_dir.mkdir()
            (log_dir / "boot-tunnel-check.log").write_text(
                "".join(f"old-{i}\n" for i in range(1, prefill + 1)),
                encoding="utf-8",
            )
        env = dict(os.environ)
        env.pop("BOOT_TUNNEL_LOG_MAX_LINES", None)
        if env_extra:
            env.update(env_extra)
        proc = subprocess.run(
            ["sh", str(script)], capture_output=True, text=True,
            env=env, timeout=30,
        )
        log_file = root / "logs" / "boot-tunnel-check.log"
        lines = (log_file.read_text(encoding="utf-8").splitlines()
                 if log_file.exists() else [])
        return proc, lines

    def test_ok_one_line_exit_zero(self):
        proc, lines = self.run_scenario(
            stub="tunnel.py: ok; askpass.sh: ok; ensure_tunnel: PASS")
        self.assertEqual(proc.returncode, 0)
        self.assertEqual(len(lines), 1)
        self.assertIn(" ok ", lines[0])

    def test_restored_one_line_exit_zero(self):
        proc, lines = self.run_scenario(
            stub="tunnel.py: restored; ensure_tunnel: PASS")
        self.assertEqual(proc.returncode, 0)
        self.assertEqual(len(lines), 1)
        self.assertIn(" restored ", lines[0])

    def test_failed_nonzero_ensure_exit_zero(self):
        proc, lines = self.run_scenario(
            stub="tunnel.py: restored; ensure_tunnel: FAIL", stub_exit=1)
        self.assertEqual(proc.returncode, 0)
        self.assertEqual(len(lines), 1)
        self.assertIn(" failed ", lines[0])

    def test_ensure_missing_failed_not_crash(self):
        proc, lines = self.run_scenario(stub=None)
        self.assertEqual(proc.returncode, 0)
        self.assertEqual(len(lines), 1)
        self.assertIn(" failed ", lines[0])
        self.assertIn("not found", lines[0])

    def test_ensure_not_executable_failed(self):
        proc, lines = self.run_scenario(stub="ok", stub_executable=False)
        self.assertEqual(proc.returncode, 0)
        self.assertEqual(len(lines), 1)
        self.assertIn(" failed ", lines[0])

    def test_log_dir_auto_created(self):
        proc, lines = self.run_scenario(stub="ensure_tunnel: PASS")
        self.assertEqual(proc.returncode, 0)
        self.assertEqual(len(lines), 1)

    def test_multiline_summary_stays_one_line(self):
        # 桩只打一行；多行情形由脚本 tr 压行，这里用分号摘要验证恰好一行。
        proc, lines = self.run_scenario(stub="a: ok; b: ok; PASS")
        self.assertEqual(len(lines), 1)

    def test_rotation_env_limit_keeps_recent(self):
        proc, lines = self.run_scenario(
            stub="ensure_tunnel: PASS", prefill=10,
            env_extra={"BOOT_TUNNEL_LOG_MAX_LINES": "5"})
        self.assertEqual(proc.returncode, 0)
        self.assertEqual(len(lines), 5)
        self.assertEqual(lines[0], "old-7")
        self.assertEqual(lines[-2], "old-10")
        self.assertIn(" ok ", lines[-1])

    def test_rotation_default_cap_500(self):
        proc, lines = self.run_scenario(
            stub="ensure_tunnel: PASS", prefill=505)
        self.assertEqual(proc.returncode, 0)
        self.assertEqual(len(lines), 500)
        self.assertIn(" ok ", lines[-1])

    def test_rotation_invalid_env_falls_back(self):
        proc, lines = self.run_scenario(
            stub="ensure_tunnel: PASS", prefill=3,
            env_extra={"BOOT_TUNNEL_LOG_MAX_LINES": "abc"})
        self.assertEqual(proc.returncode, 0)
        self.assertEqual(len(lines), 4)

    def test_rotation_zero_env_falls_back(self):
        proc, lines = self.run_scenario(
            stub="ensure_tunnel: PASS", prefill=3,
            env_extra={"BOOT_TUNNEL_LOG_MAX_LINES": "0"})
        self.assertEqual(proc.returncode, 0)
        self.assertEqual(len(lines), 4)

    def test_summary_redacts_secret_values(self):
        proc, lines = self.run_scenario(
            stub="token=SECRETXYZ key: SECRETXYZ Bearer SECRETXYZ PASS")
        self.assertEqual(proc.returncode, 0)
        self.assertEqual(len(lines), 1)
        self.assertNotIn("SECRETXYZ", lines[0])
        self.assertNotIn("SECRETXYZ", proc.stdout)
        self.assertIn("REDACTED", lines[0])

    def test_result_also_on_stdout(self):
        proc, lines = self.run_scenario(
            stub="ensure_tunnel: FAIL", stub_exit=1)
        self.assertEqual(proc.returncode, 0)
        self.assertIn(" failed ", proc.stdout)
        self.assertEqual(proc.stdout.strip(), lines[-1])


if __name__ == "__main__":
    # 剥掉被测脚本路径参数，余下交给 unittest。
    sys.argv = [sys.argv[0]] + sys.argv[2:]
    unittest.main(verbosity=2)
