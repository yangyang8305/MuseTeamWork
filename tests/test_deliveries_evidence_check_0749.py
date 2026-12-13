#!/usr/bin/env python3
"""Tests for deliveries_evidence_check.py (task-1062). Stdlib only."""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "deliveries_evidence_check.py"


def run(args, script=None):
    return subprocess.run(
        [sys.executable, str(script or SCRIPT), *args],
        capture_output=True, text=True, timeout=30,
    )


class DeliveriesEvidenceCheckTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name) / "deliveries"
        self.dir.mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, name, text):
        (self.dir / name).write_text(text, encoding="utf-8")

    def test_01_all_checked_including_upper_x(self):
        self.write("a.md", "# A\n- [x] one\n- [X] two\n  - [x] indented\n")
        r = run(["--dir", str(self.dir)])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("a.md", r.stdout)
        self.assertIn("total=3", r.stdout)
        self.assertIn("checked=3", r.stdout)
        self.assertIn("unchecked=0", r.stdout)

    def test_02_unchecked_listed_with_file_line_summary(self):
        long_item = "evidence-" + "y" * 100
        self.write("b.md", f"# B\n- [x] done\n- [ ] {long_item}\n- [ ] short gap\n")
        r = run(["--dir", str(self.dir)])
        self.assertEqual(r.returncode, 0, r.stderr)  # no --fail-on-gap
        self.assertIn("unchecked=2", r.stdout)
        self.assertIn("b.md:3", r.stdout)
        self.assertIn("b.md:4", r.stdout)
        self.assertIn("short gap", r.stdout)
        # summary truncated to first 80 chars of the item text
        self.assertIn(long_item[:80], r.stdout)
        self.assertNotIn(long_item[:81], r.stdout)

    def test_03_empty_dir(self):
        r = run(["--dir", str(self.dir), "--json"])
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads(r.stdout)
        self.assertEqual(data["totals"]["files"], 0)
        self.assertEqual(data["totals"]["total"], 0)
        self.assertEqual(data["totals"]["unchecked"], 0)
        self.assertEqual(data["files"], [])

    def test_04_no_checkbox_file_counted_not_error(self):
        self.write("plain.md", "# Notes\nno boxes here\n- regular bullet\n")
        self.write("c.md", "- [x] ok\n")
        r = run(["--dir", str(self.dir), "--json"])
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads(r.stdout)
        self.assertEqual(data["totals"]["files"], 2)
        self.assertEqual(data["totals"]["files_without_checkboxes"], 1)
        self.assertEqual(data["no_checkbox_files"], ["plain.md"])

    def test_05_bad_dir_exit_1(self):
        missing = Path(self.tmp.name) / "nope"
        r = run(["--dir", str(missing)])
        self.assertEqual(r.returncode, 1)
        self.assertTrue((r.stderr + r.stdout).strip())
        # a file instead of a directory is also exit 1
        f = Path(self.tmp.name) / "file.md"
        f.write_text("- [ ] x\n", encoding="utf-8")
        r2 = run(["--dir", str(f)])
        self.assertEqual(r2.returncode, 1)

    def test_06_arg_error_exit_2(self):
        for args in (["--bogus"], ["--dir"], ["positional"], ["--json", "extra"]):
            r = run(args)
            self.assertEqual(r.returncode, 2, f"{args} -> {r.returncode} {r.stdout} {r.stderr}")

    def test_07_fail_on_gap_exit_3(self):
        self.write("d.md", "- [ ] gap\n- [x] done\n")
        r = run(["--dir", str(self.dir), "--fail-on-gap"])
        self.assertEqual(r.returncode, 3, r.stdout + r.stderr)
        self.assertIn("d.md:1", r.stdout)
        # all checked + flag -> 0
        self.write("d.md", "- [x] gap\n- [x] done\n")
        r2 = run(["--dir", str(self.dir), "--fail-on-gap"])
        self.assertEqual(r2.returncode, 0, r2.stdout + r2.stderr)

    def test_08_json_fields(self):
        self.write("e.md", "- [x] one\n- [ ] two\n")
        self.write("f.md", "nothing\n")
        r = run(["--dir", str(self.dir), "--json"])
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads(r.stdout)
        self.assertEqual(data["dir"], str(self.dir))
        self.assertEqual(data["totals"], {
            "files": 2, "files_with_checkboxes": 1,
            "files_without_checkboxes": 1,
            "total": 2, "checked": 1, "unchecked": 1,
        })
        by_name = {f["file"]: f for f in data["files"]}
        self.assertEqual(by_name["e.md"]["total"], 2)
        self.assertEqual(by_name["e.md"]["checked"], 1)
        self.assertEqual(by_name["e.md"]["unchecked"], 1)
        self.assertEqual(by_name["f.md"]["total"], 0)
        self.assertEqual(data["unchecked_items"],
                         [{"file": "e.md", "line": 2, "summary": "two"}])
        self.assertEqual(by_name["e.md"]["unchecked_items"],
                         [{"file": "e.md", "line": 2, "summary": "two"}])

    def test_09_default_dir_is_script_sibling_deliveries(self):
        home = Path(self.tmp.name) / "home"
        (home / "deliveries").mkdir(parents=True)
        copied = home / "deliveries_evidence_check.py"
        shutil.copyfile(SCRIPT, copied)
        (home / "deliveries" / "g.md").write_text("- [ ] default gap\n", encoding="utf-8")
        r = run(["--json"], script=copied)
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads(r.stdout)
        self.assertEqual(data["totals"]["files"], 1)
        self.assertEqual(data["totals"]["unchecked"], 1)

    def test_10_non_md_ignored_and_readonly(self):
        self.write("h.md", "- [x] ok\n")
        self.write("ignore.txt", "- [ ] not counted\n")
        before = {p.name: p.read_bytes() for p in self.dir.iterdir()}
        r = run(["--dir", str(self.dir), "--json"])
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads(r.stdout)
        self.assertEqual(data["totals"]["files"], 1)
        self.assertEqual(data["totals"]["unchecked"], 0)
        after = {p.name: p.read_bytes() for p in self.dir.iterdir()}
        self.assertEqual(before, after)


if __name__ == "__main__":
    unittest.main()
