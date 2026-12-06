#!/usr/bin/env python3
"""Tests for ensure_tunnel.sh: /tmp tunnel files restore + SSH check.

Runs the script against temp dirs with stub persistent copies and a fake
a7a.sh; never touches the real /tmp or the real SSH channel.
"""
import os
import stat
import subprocess
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
SCRIPT = os.path.join(REPO, "ensure_tunnel.sh")

TUNNEL_BODY = b"# fake tunnel.py persistent copy\n"
ASKPASS_BODY = b"echo $SSHPW\n"


def make_stub_a7a(path, output="active", code=0):
    with open(path, "w") as f:
        f.write("#!/bin/sh\n")
        f.write("printf '%%s\\n' '%s'\n" % output)
        f.write("exit %d\n" % code)
    os.chmod(path, 0o755)


class EnsureTunnelTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.fleet_dir = os.path.join(self.tmp.name, "fleet")
        self.tmpdir = os.path.join(self.tmp.name, "tmp")
        os.makedirs(self.fleet_dir)
        os.makedirs(self.tmpdir)
        with open(os.path.join(self.fleet_dir, "tunnel.py"), "wb") as f:
            f.write(TUNNEL_BODY)
        with open(os.path.join(self.fleet_dir, "askpass.sh"), "wb") as f:
            f.write(ASKPASS_BODY)
        self.stub = os.path.join(self.tmp.name, "a7a-stub.sh")
        make_stub_a7a(self.stub)

    def tearDown(self):
        self.tmp.cleanup()

    def run_script(self, extra_env=None):
        env = dict(os.environ)
        env["FLEET_DIR"] = self.fleet_dir
        env["FLEET_TMPDIR"] = self.tmpdir
        env["FLEET_A7A_SH"] = self.stub
        if extra_env:
            env.update(extra_env)
        return subprocess.run([SCRIPT], capture_output=True, text=True,
                              env=env, timeout=30)

    def test_both_missing_restored(self):
        """缺失的两份都从持久副本恢复，askpass.sh 为 700，exit 0。"""
        r = self.run_script()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        with open(os.path.join(self.tmpdir, "tunnel.py"), "rb") as f:
            self.assertEqual(f.read(), TUNNEL_BODY)
        with open(os.path.join(self.tmpdir, "askpass.sh"), "rb") as f:
            self.assertEqual(f.read(), ASKPASS_BODY)
        mode = stat.S_IMODE(os.stat(os.path.join(self.tmpdir, "askpass.sh")).st_mode)
        self.assertEqual(oct(mode), "0o700")
        self.assertIn("tunnel.py: restored", r.stdout)
        self.assertIn("askpass.sh: restored", r.stdout)
        self.assertIn("ssh: ok", r.stdout)
        self.assertIn("ensure_tunnel: PASS", r.stdout)

    def test_both_present_untouched(self):
        """两份都在且内容一致，不动文件，exit 0。"""
        for name, body in (("tunnel.py", TUNNEL_BODY), ("askpass.sh", ASKPASS_BODY)):
            with open(os.path.join(self.tmpdir, name), "wb") as f:
                f.write(body)
        os.chmod(os.path.join(self.tmpdir, "askpass.sh"), 0o700)
        before = {n: os.stat(os.path.join(self.tmpdir, n)).st_mtime_ns
                  for n in ("tunnel.py", "askpass.sh")}
        r = self.run_script()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        after = {n: os.stat(os.path.join(self.tmpdir, n)).st_mtime_ns
                 for n in ("tunnel.py", "askpass.sh")}
        self.assertEqual(before, after)
        self.assertIn("tunnel.py: ok", r.stdout)
        self.assertIn("askpass.sh: ok", r.stdout)

    def test_askpass_mode_fixed(self):
        """askpass.sh 在但权限不对，修成 700，exit 0。"""
        with open(os.path.join(self.tmpdir, "askpass.sh"), "wb") as f:
            f.write(ASKPASS_BODY)
        os.chmod(os.path.join(self.tmpdir, "askpass.sh"), 0o644)
        r = self.run_script()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        mode = stat.S_IMODE(os.stat(os.path.join(self.tmpdir, "askpass.sh")).st_mode)
        self.assertEqual(oct(mode), "0o700")

    def test_differing_content_restored(self):
        """tunnel.py 在但内容与持久副本不一致，恢复成副本内容。"""
        with open(os.path.join(self.tmpdir, "tunnel.py"), "wb") as f:
            f.write(b"# stale different content\n")
        r = self.run_script()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        with open(os.path.join(self.tmpdir, "tunnel.py"), "rb") as f:
            self.assertEqual(f.read(), TUNNEL_BODY)
        self.assertIn("content differed", r.stdout)

    def test_persistent_copy_missing_fails(self):
        """持久副本缺失时 FAIL、exit 非零，不崩溃。"""
        os.remove(os.path.join(self.fleet_dir, "tunnel.py"))
        r = self.run_script()
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("tunnel.py: FAIL", r.stdout)
        self.assertIn("ensure_tunnel: FAIL", r.stdout)

    def test_ssh_failure_fails(self):
        """SSH 通道检查失败时 FAIL、exit 非零，文件恢复仍完成。"""
        make_stub_a7a(self.stub, output="inactive", code=0)
        r = self.run_script()
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("ssh: FAIL", r.stdout)
        self.assertTrue(os.path.exists(os.path.join(self.tmpdir, "tunnel.py")))

    def test_no_ssh_flag_skips_check(self):
        """--no-ssh 时跳过 SSH 检查，桩脚本即使失败也不影响 PASS。"""
        make_stub_a7a(self.stub, output="", code=1)
        env = dict(os.environ)
        env["FLEET_DIR"] = self.fleet_dir
        env["FLEET_TMPDIR"] = self.tmpdir
        env["FLEET_A7A_SH"] = self.stub
        r = subprocess.run([SCRIPT, "--no-ssh"], capture_output=True, text=True,
                           env=env, timeout=30)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("ssh: skipped", r.stdout)

    def test_ssh_warning_prefix_ok(self):
        """SSH 输出前有 known_hosts 警告行、末行 active 时仍判 PASS。"""
        with open(self.stub, "w") as f:
            f.write("#!/bin/sh\n")
            f.write("echo \"Warning: Permanently added '100.126.115.63' (ED25519) to the list of known hosts.\"\n")
            f.write("echo active\n")
            f.write("exit 0\n")
        os.chmod(self.stub, 0o755)
        r = self.run_script()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("ssh: ok", r.stdout)

    def test_ssh_warning_prefix_inactive_fails(self):
        """警告行后末行 inactive 时仍判 FAIL，不被警告行干扰。"""
        with open(self.stub, "w") as f:
            f.write("#!/bin/sh\n")
            f.write("echo \"Warning: Permanently added '100.126.115.63' (ED25519) to the list of known hosts.\"\n")
            f.write("echo inactive\n")
            f.write("exit 0\n")
        os.chmod(self.stub, 0o755)
        r = self.run_script()
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("ssh: FAIL", r.stdout)

    def test_only_askpass_missing(self):
        """只缺 askpass.sh 时只恢复它，tunnel.py 不动。"""
        with open(os.path.join(self.tmpdir, "tunnel.py"), "wb") as f:
            f.write(TUNNEL_BODY)
        r = self.run_script()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("tunnel.py: ok", r.stdout)
        self.assertIn("askpass.sh: restored", r.stdout)

    def _make_counting_stub(self, first_output, second_output):
        """有状态桩：第一次调回 first_output，之后回 second_output；调用次数写计数文件。"""
        counter = os.path.join(self.tmp.name, "ssh-calls.txt")
        with open(self.stub, "w") as f:
            f.write("#!/bin/sh\n")
            f.write("cfile='%s'\n" % counter)
            f.write("n=0; [ -f \"$cfile\" ] && n=$(cat \"$cfile\")\n")
            f.write("n=$((n + 1)); echo \"$n\" > \"$cfile\"\n")
            f.write("if [ \"$n\" = \"1\" ]; then printf '%%s\\n' '%s'; else printf '%%s\\n' '%s'; fi\n"
                    % (first_output, second_output))
            f.write("exit 0\n")
        os.chmod(self.stub, 0o755)
        return counter

    def test_ssh_transient_failure_retries_once(self):
        """首试报代理瞬断、重试后 active：只重试一次，exit 0。"""
        counter = self._make_counting_stub(
            "tunnel: proxy closed connection", "active")
        r = self.run_script({"FLEET_SSH_RETRY_DELAY": "0"})
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("ssh: retrying", r.stdout)
        self.assertIn("ssh: ok", r.stdout)
        with open(counter) as f:
            self.assertEqual(f.read().strip(), "2")

    def test_ssh_persistent_failure_calls_twice(self):
        """两次都 inactive：恰好试两次后 FAIL，不无限重试。"""
        counter = self._make_counting_stub("inactive", "inactive")
        r = self.run_script({"FLEET_SSH_RETRY_DELAY": "0"})
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("ssh: FAIL", r.stdout)
        with open(counter) as f:
            self.assertEqual(f.read().strip(), "2")


if __name__ == "__main__":
    unittest.main()
