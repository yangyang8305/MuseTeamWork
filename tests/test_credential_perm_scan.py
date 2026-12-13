#!/usr/bin/env python3
"""Tests for credential_perm_scan.py (tasks #1104 + #1152 code exclusion)."""
import json
import os
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                      "..", "credential_perm_scan.py")


def make(directory, name, mode, content="sample-content"):
    path = os.path.join(directory, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(content)
    os.chmod(path, mode)
    return path


def run(*args, cwd=None):
    return subprocess.run([sys.executable, SCRIPT, *args],
                          capture_output=True, text=True, cwd=cwd)


class CredentialPermScanTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def test_600_is_not_a_hit(self):
        make(self.dir, "worker-token.txt", 0o600)
        result = run(self.dir)
        self.assertEqual(result.returncode, 0)
        self.assertIn("0 hit(s)", result.stdout)
        self.assertNotIn("worker-token.txt", result.stdout)

    def test_644_is_a_hit(self):
        path = make(self.dir, "worker-token.txt", 0o644)
        result = run(self.dir)
        self.assertEqual(result.returncode, 0)
        self.assertIn("0644", result.stdout)
        self.assertIn(path, result.stdout)

    def test_640_is_a_hit(self):
        make(self.dir, "bus-key.txt", 0o640)
        result = run(self.dir, "--json")
        data = json.loads(result.stdout)
        self.assertEqual(data["hit_count"], 1)
        self.assertEqual(data["hits"][0]["mode"], "0640")

    def test_three_samples_together(self):
        make(self.dir, "a-token.txt", 0o600)
        make(self.dir, "b-token.txt", 0o644)
        make(self.dir, "c-key.txt", 0o640)
        data = json.loads(run(self.dir, "--json").stdout)
        self.assertEqual(data["scanned"], 3)
        self.assertEqual([h["mode"] for h in data["hits"]], ["0644", "0640"])

    def test_name_patterns(self):
        make(self.dir, "my-secret.json", 0o644)     # *secret* matches
        make(self.dir, "notes.txt", 0o644)          # no pattern
        make(self.dir, "token.md", 0o644)           # token needs .txt
        make(self.dir, "API-KEY.txt", 0o644)        # case-insensitive
        data = json.loads(run(self.dir, "--json").stdout)
        names = sorted(os.path.basename(h["path"]) for h in data["hits"])
        self.assertEqual(names, ["API-KEY.txt", "my-secret.json"])

    def test_recursive_flag(self):
        make(self.dir, os.path.join("sub", "deep-token.txt"), 0o644)
        shallow = json.loads(run(self.dir, "--json").stdout)
        deep = json.loads(run(self.dir, "--recursive", "--json").stdout)
        self.assertEqual(shallow["hit_count"], 0)
        self.assertEqual(deep["hit_count"], 1)

    def test_fail_on_hit_exit_codes(self):
        make(self.dir, "a-token.txt", 0o600)
        self.assertEqual(run(self.dir, "--fail-on-hit").returncode, 0)
        make(self.dir, "b-token.txt", 0o644)
        self.assertEqual(run(self.dir, "--fail-on-hit").returncode, 3)
        self.assertEqual(run(self.dir).returncode, 0)

    def test_bad_directory_exit_2(self):
        missing = os.path.join(self.dir, "no-such-dir")
        self.assertEqual(run(missing).returncode, 2)
        a_file = make(self.dir, "plain.txt", 0o644)
        self.assertEqual(run(a_file).returncode, 2)

    def test_output_never_contains_file_content(self):
        make(self.dir, "a-secret.txt", 0o644, content="DO-NOT-PRINT-THIS")
        for args in [(self.dir,), (self.dir, "--json")]:
            self.assertNotIn("DO-NOT-PRINT-THIS", run(*args).stdout)

    def test_json_reports_size_and_multiple_dirs(self):
        other = tempfile.TemporaryDirectory()
        self.addCleanup(other.cleanup)
        make(self.dir, "a-token.txt", 0o644, content="12345")
        make(other.name, "b-key.txt", 0o640, content="123")
        data = json.loads(run(self.dir, other.name, "--json").stdout)
        self.assertEqual(data["hit_count"], 2)
        self.assertEqual(sorted(h["size"] for h in data["hits"]), [3, 5])

    def test_default_directory_is_cwd(self):
        make(self.dir, "a-token.txt", 0o644)
        result = run("--fail-on-hit", cwd=self.dir)
        self.assertEqual(result.returncode, 3)
        self.assertIn("a-token.txt", result.stdout)


class CodeFileExclusionTests(unittest.TestCase):
    """Task #1152: code files are listed separately, never credential hits."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def test_script_644_is_not_a_hit(self):
        make(self.dir, "git_tracked_secret_scan.py", 0o644)
        data = json.loads(run(self.dir, "--json").stdout)
        self.assertEqual(data["hit_count"], 0)
        self.assertEqual(data["hits"], [])
        self.assertEqual(data["scanned"], 0)

    def test_credential_644_is_a_hit(self):
        make(self.dir, "api-secret.txt", 0o644)
        data = json.loads(run(self.dir, "--json").stdout)
        self.assertEqual(data["hit_count"], 1)
        self.assertEqual(data["hits"][0]["mode"], "0644")
        self.assertEqual(data["hits"][0]["category"], "credential")

    def test_credential_600_is_not_a_hit(self):
        make(self.dir, "my-secret.json", 0o600)
        make(self.dir, "worker-token.txt", 0o600)
        data = json.loads(run(self.dir, "--json").stdout)
        self.assertEqual(data["scanned"], 2)
        self.assertEqual(data["hit_count"], 0)

    def test_code_files_listed_separately(self):
        make(self.dir, "a_secret_scan.py", 0o660)
        make(self.dir, "b_secret.mjs", 0o644)
        make(self.dir, "c_secret.js", 0o755)
        make(self.dir, "d_secret.sh", 0o644)
        data = json.loads(run(self.dir, "--json").stdout)
        self.assertEqual(data["hit_count"], 0)
        self.assertEqual(data["code_scanned"], 4)
        self.assertEqual(data["code_count"], 4)
        names = sorted(os.path.basename(e["path"]) for e in data["code_files"])
        self.assertEqual(names, ["a_secret_scan.py", "b_secret.mjs",
                                 "c_secret.js", "d_secret.sh"])
        self.assertTrue(all(e["category"] == "code" for e in data["code_files"]))
        modes = {os.path.basename(e["path"]): e["mode"] for e in data["code_files"]}
        self.assertEqual(modes["a_secret_scan.py"], "0660")

    def test_fail_on_hit_only_triggered_by_credential(self):
        make(self.dir, "git_tracked_secret_scan.py", 0o660)
        self.assertEqual(run(self.dir, "--fail-on-hit").returncode, 0)
        make(self.dir, "worker-token.txt", 0o644)
        self.assertEqual(run(self.dir, "--fail-on-hit").returncode, 3)
        self.assertEqual(run(self.dir).returncode, 0)

    def test_json_fields_compatible_and_extended(self):
        make(self.dir, "worker-token.txt", 0o644, content="12345")
        make(self.dir, "secret_scan.py", 0o644, content="123")
        data = json.loads(run(self.dir, "--json").stdout)
        for field in ("dirs", "recursive", "scanned", "hit_count", "hits"):
            self.assertIn(field, data)
        for field in ("code_scanned", "code_count", "code_files"):
            self.assertIn(field, data)
        self.assertEqual(data["dirs"], [self.dir])
        self.assertFalse(data["recursive"])
        self.assertEqual((data["scanned"], data["hit_count"]), (1, 1))
        self.assertEqual((data["code_scanned"], data["code_count"]), (1, 1))
        for entry in data["hits"] + data["code_files"]:
            for field in ("path", "mode", "size", "category"):
                self.assertIn(field, entry)

    def test_code_600_counted_but_not_listed(self):
        make(self.dir, "secret_tool.py", 0o600)
        data = json.loads(run(self.dir, "--json").stdout)
        self.assertEqual(data["code_scanned"], 1)
        self.assertEqual(data["code_count"], 0)
        self.assertEqual(data["code_files"], [])
        self.assertEqual(data["hit_count"], 0)

    def test_noncode_secret_forms_still_hits_and_uppercase_code(self):
        make(self.dir, "my-secret", 0o644)          # no extension: credential
        make(self.dir, "my-secret.json", 0o640)     # .json: credential
        make(self.dir, "SECRET_TOOL.PY", 0o644)     # uppercase ext: code
        data = json.loads(run(self.dir, "--json").stdout)
        names = sorted(os.path.basename(h["path"]) for h in data["hits"])
        self.assertEqual(names, ["my-secret", "my-secret.json"])
        self.assertEqual([os.path.basename(e["path"]) for e in data["code_files"]],
                         ["SECRET_TOOL.PY"])

    def test_text_output_marks_code_excluded_and_hides_content(self):
        make(self.dir, "secret_scan.py", 0o660, content="DO-NOT-PRINT-CODE")
        result = run(self.dir, "--fail-on-hit")
        self.assertEqual(result.returncode, 0)
        self.assertIn("code 0660", result.stdout)
        self.assertIn("excluded", result.stdout)
        self.assertIn("0 hit(s)", result.stdout)
        self.assertNotIn("DO-NOT-PRINT-CODE", result.stdout)


if __name__ == "__main__":
    unittest.main()
