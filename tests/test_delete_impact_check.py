#!/usr/bin/env python3
"""tests/test_delete_impact_check.py — delete_impact_check.py 的测试。

全部用临时目录构造样本，不依赖现网、不删任何真实文件。
运行: python3 -m unittest tests.test_delete_impact_check
或直接: python3 tests/test_delete_impact_check.py
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "delete_impact_check.py"
sys.path.insert(0, str(SCRIPT.parent))
import delete_impact_check as dic  # noqa: E402


class DeleteImpactCheckTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / "tests").mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, rel, text):
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
        return p

    def run_cli(self, list_text, *extra):
        list_file = self.write("deletions.txt", list_text)
        return subprocess.run(
            [sys.executable, str(SCRIPT), str(list_file),
             "--root", str(self.root), *extra],
            capture_output=True, text=True)

    def test_reference_found_exit1_with_counts(self):
        self.write("tests/test_a.mjs",
                   "const s = 'server-v43.mjs';\nload('server-v43.mjs');\n")
        self.write("tests/test_b.py", "FIXTURE = 'console-v102.html'\n")
        r = self.run_cli("server-v43.mjs\nconsole-v102.html\nserver-v99.mjs\n")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("total_references=3", r.stdout)
        self.assertIn("entries_referenced=2", r.stdout)
        self.assertIn("files_affected=2", r.stdout)
        self.assertIn("tests/test_a.mjs: 2 reference(s)", r.stdout)
        self.assertIn("server-v43.mjs x2 (lines 1,2)", r.stdout)
        self.assertIn("RESULT: IMPACT", r.stdout)

    def test_no_reference_exit0(self):
        self.write("tests/test_a.mjs", "const s = 'server-v200.mjs';\n")
        r = self.run_cli("no-such-fixture-xyz.mjs\n")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("total_references=0", r.stdout)
        self.assertIn("RESULT: NO-IMPACT", r.stdout)

    def test_arg_errors_exit2(self):
        self.write("tests/test_a.mjs", "x\n")
        missing = subprocess.run(
            [sys.executable, str(SCRIPT), str(self.root / "nope.txt"),
             "--root", str(self.root)], capture_output=True, text=True)
        self.assertEqual(missing.returncode, 2)
        list_file = self.write("deletions.txt", "server-v43.mjs\n")
        bad_root = subprocess.run(
            [sys.executable, str(SCRIPT), str(list_file),
             "--root", str(self.root / "no-such-dir")],
            capture_output=True, text=True)
        self.assertEqual(bad_root.returncode, 2)
        empty = self.run_cli("# only a comment\n\n")
        self.assertEqual(empty.returncode, 2)

    def test_no_scan_dirs_exit2(self):
        bare = Path(tempfile.mkdtemp())
        list_file = bare / "deletions.txt"
        list_file.write_text("server-v43.mjs\n", encoding="utf-8")
        r = subprocess.run(
            [sys.executable, str(SCRIPT), str(list_file),
             "--root", str(bare)], capture_output=True, text=True)
        self.assertEqual(r.returncode, 2)
        self.assertIn("neither tests/ nor verify/", r.stderr)

    def test_basename_via_relative_path_and_glued_prefix(self):
        self.write("tests/test_a.mjs",
                   "import x from '../server-v43.mjs';\n"
                   "const y = 'xserver-v43.mjs';\n"
                   "const z = 'my-server-v43.mjs';\n")
        result = dic.find_references(str(self.root), ["server-v43.mjs"])
        self.assertEqual(result["total_references"], 1)
        self.assertEqual(result["files"][0]["refs"][0]["lines"], [1])

    def test_longest_match_b64_not_double_counted(self):
        self.write("tests/test_a.py",
                   "A = 'server-v100.mjs.b64'\nB = 'server-v100.mjs'\n")
        result = dic.find_references(
            str(self.root), ["server-v100.mjs", "server-v100.mjs.b64"])
        self.assertEqual(result["total_references"], 2)
        self.assertEqual(result["per_entry"],
                         {"server-v100.mjs.b64": 1, "server-v100.mjs": 1})

    def test_version_suffix_trap(self):
        self.write("tests/test_a.mjs",
                   "const a = 'server-v61-export.mjs';\n"
                   "const b = 'console-v27-base.html';\n")
        result = dic.find_references(
            str(self.root), ["server-v61.mjs", "console-v27.html"])
        self.assertEqual(result["total_references"], 0)

    def test_verify_dir_scanned_when_present(self):
        self.write("verify/check.py", "F = 'server-v55.mjs'\n")
        self.write("tests/test_a.mjs", "const s = 'other.mjs';\n")
        result = dic.find_references(str(self.root), ["server-v55.mjs"])
        self.assertEqual(result["scan_dirs"], ["tests", "verify"])
        self.assertEqual(result["total_references"], 1)
        self.assertEqual(result["files"][0]["file"], "verify/check.py")

    def test_list_comments_blanks_and_dedupe(self):
        list_file = self.write(
            "deletions.txt",
            "# header\n\nserver-v43.mjs\n  server-v43.mjs  \n"
            "./console-v102.html\n")
        self.assertEqual(dic.read_list(str(list_file)),
                         ["server-v43.mjs", "console-v102.html"])

    def test_b64_and_binary_files_skipped(self):
        (self.root / "tests" / "test_a.mjs.b64").write_text(
            "c2VydmVyLXY0My5tanM=\n", encoding="utf-8")
        (self.root / "tests" / "blob.bin").write_bytes(b"\xff\xfe\x00\x01")
        self.write("tests/test_b.mjs", "const s = 'server-v43.mjs';\n")
        result = dic.find_references(str(self.root), ["server-v43.mjs"])
        self.assertEqual(result["total_references"], 1)
        self.assertEqual(result["scanned_files"], 1)
        self.assertEqual(result["skipped_files"], 2)

    def test_full_path_entry_matches_path_and_basename(self):
        self.write("tests/test_a.py",
                   "A = 'fixtures/live/state.json'\nB = 'state.json'\n")
        result = dic.find_references(
            str(self.root), ["fixtures/live/state.json"])
        self.assertEqual(result["total_references"], 2)
        self.assertEqual(result["per_entry"],
                         {"fixtures/live/state.json": 2})

    def test_json_output_structure(self):
        self.write("tests/test_a.mjs", "const s = 'server-v43.mjs';\n")
        r = self.run_cli("server-v43.mjs\n", "--json")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        data = json.loads(r.stdout)
        self.assertEqual(data["total_references"], 1)
        self.assertEqual(data["entries_total"], 1)
        self.assertEqual(data["files"][0]["file"], "tests/test_a.mjs")
        self.assertEqual(data["per_entry"], {"server-v43.mjs": 1})


if __name__ == "__main__":
    unittest.main()
