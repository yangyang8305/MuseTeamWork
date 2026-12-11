#!/usr/bin/env python3
"""任务 #969 测试：git_tracked_secret_scan.py。

跑法（仓库根）：python3 tests/test_git_tracked_secret_scan_969.py
候选布局：GIT_TRACKED_SECRET_SCAN_PATH=<git_tracked_secret_scan.py> 同上跑。
基线对照：脚本不存在时本测试应失败（缺省路径指向仓库根脚本）。
做法：tempfile 建临时 git 仓库，git add 后即被 ls-files 列为已跟踪，
无需提交。测试假密钥均为明显假值（全零 / EXAMPLE 字样）。
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def _find(env_name, filename):
    if os.environ.get(env_name):
        return os.environ[env_name]
    for cand in (os.path.join(ROOT, filename),
                 os.path.join(HERE, filename),
                 os.path.join(os.getcwd(), filename)):
        if os.path.exists(cand):
            return cand
    return os.path.join(ROOT, filename)


SCRIPT = _find("GIT_TRACKED_SECRET_SCAN_PATH", "git_tracked_secret_scan.py")
FAKE_AKIA = "AKIA" + "0" * 16  # 明显假值：全零


def _git(repo, *args):
    subprocess.run(["git", "-C", repo] + list(args),
                   check=True, stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL)


class ScanTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = self.tmp.name
        _git(self.repo, "init", "-q")

    def tearDown(self):
        self.tmp.cleanup()

    def add(self, relpath, content):
        full = os.path.join(self.repo, relpath)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        mode = "wb" if isinstance(content, bytes) else "w"
        with open(full, mode) as fh:
            fh.write(content)
        _git(self.repo, "add", "--", relpath)

    def run_scan(self, *extra):
        proc = subprocess.run(
            [sys.executable, SCRIPT, "--repo", self.repo] + list(extra),
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        return proc

    def test_script_exists(self):
        self.assertTrue(os.path.exists(SCRIPT), SCRIPT)

    def test_clean_repo_exit_0(self):
        self.add("README.md", "hello\n")
        self.add("src/main.py", "print('ok')\n")
        proc = self.run_scan()
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("tracked=2", proc.stdout)
        self.assertIn("hits=0", proc.stdout)

    def test_fake_akia_detected_without_original(self):
        self.add("config.txt", "key = %s\n" % FAKE_AKIA)
        proc = self.run_scan()
        self.assertEqual(proc.returncode, 10)
        self.assertIn("config.txt:1", proc.stdout)
        self.assertIn("content:aws_access_key", proc.stdout)
        self.assertNotIn(FAKE_AKIA, proc.stdout)
        self.assertNotIn(FAKE_AKIA, proc.stderr)

    def test_private_key_header_detected(self):
        self.add("notes.txt",
                 "-----BEGIN EXAMPLE PRIVATE KEY-----\nnot-a-key\n")
        proc = self.run_scan()
        self.assertEqual(proc.returncode, 10)
        self.assertIn("content:private_key_header", proc.stdout)
        self.assertNotIn("BEGIN EXAMPLE", proc.stdout)

    def test_secret_filename_detected(self):
        self.add("deploy/api_token.txt", "placeholder\n")
        self.add("certs/server.pem", "placeholder\n")
        proc = self.run_scan()
        self.assertEqual(proc.returncode, 10)
        self.assertIn("filename:token", proc.stdout)
        self.assertIn("filename:suffix", proc.stdout)

    def test_env_example_not_reported(self):
        self.add(".env.example", "API_KEY=EXAMPLE\n")
        proc = self.run_scan()
        self.assertEqual(proc.returncode, 0, proc.stdout)
        self.assertIn("hits=0", proc.stdout)

    def test_env_file_reported(self):
        self.add(".env", "API_KEY=EXAMPLE\n")
        proc = self.run_scan()
        self.assertEqual(proc.returncode, 10)
        self.assertIn("filename:exact", proc.stdout)

    def test_allowlist_hit_not_failure(self):
        # 直接调模块 scan() 并临时注入白名单，验证 allowed 口径。
        import importlib.util
        spec = importlib.util.spec_from_file_location("scan969", SCRIPT)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        self.add("fixtures/fake_secret.txt", "placeholder\n")
        mod.ALLOWLIST["fixtures/fake_secret.txt"] = "test fixture"
        result, code = mod.scan(self.repo)
        self.assertEqual(code, 0)
        self.assertEqual(result["hit_count"], 0)
        self.assertGreaterEqual(result["allowed_count"], 1)

    def test_json_parseable_fields(self):
        self.add("a.txt", "x %s y\n" % FAKE_AKIA)
        self.add("img.png", b"\x89PNG\x00\x01\x02")
        proc = self.run_scan("--json")
        self.assertEqual(proc.returncode, 10)
        data = json.loads(proc.stdout)
        for field in ("tracked", "scanned", "skipped_binary",
                      "hit_count", "allowed_count", "hits", "allowed"):
            self.assertIn(field, data)
        self.assertEqual(data["tracked"], 2)
        self.assertEqual(data["skipped_binary"], 1)
        hit = data["hits"][0]
        for field in ("path", "category", "line", "length", "sha256_8"):
            self.assertIn(field, hit)
        self.assertEqual(len(hit["sha256_8"]), 8)
        self.assertNotIn(FAKE_AKIA, proc.stdout)

    def test_github_and_bearer_patterns(self):
        self.add("a.txt", "ghp_" + "A" * 24 + "\n")
        self.add("b.txt", "Authorization: Bearer " + "B" * 24 + "\n")
        proc = self.run_scan()
        self.assertEqual(proc.returncode, 10)
        self.assertIn("content:github_token", proc.stdout)
        self.assertIn("content:bearer_token", proc.stdout)
        self.assertNotIn("A" * 24, proc.stdout)
        self.assertNotIn("B" * 24, proc.stdout)

    def test_non_repo_exit_2(self):
        with tempfile.TemporaryDirectory() as plain:
            proc = subprocess.run(
                [sys.executable, SCRIPT, "--repo", plain],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.assertEqual(proc.returncode, 2)

    def test_usage_error_exit_1(self):
        proc = subprocess.run(
            [sys.executable, SCRIPT, "--no-such-flag"],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.assertEqual(proc.returncode, 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
