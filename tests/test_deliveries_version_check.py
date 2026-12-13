#!/usr/bin/env python3
"""Tests for deliveries_version_check.py (#1082).

Script path: env DELIVERIES_VERSION_CHECK, else ../deliveries_version_check.py
relative to this file.  Pointing DELIVERIES_VERSION_CHECK at a nonexistent
script is the baseline control and must fail.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get(
    "DELIVERIES_VERSION_CHECK",
    os.path.join(HERE, "..", "deliveries_version_check.py"))


def run(names, *extra, cwd=None):
    """Create a temp dir holding empty files `names`, run the script on it."""
    tmp = tempfile.mkdtemp(prefix="dvc-test-")
    for name in names:
        path = os.path.join(tmp, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        if name.endswith("/"):
            os.makedirs(path, exist_ok=True)
        else:
            open(path, "w").close()
    return subprocess.run(
        [sys.executable, SCRIPT, "--dir", tmp, *extra],
        capture_output=True, text=True, timeout=30, cwd=cwd)


def run_json(names, *extra):
    r = run(names, "--json", *extra)
    return r, json.loads(r.stdout)


class TestDeliveriesVersionCheck(unittest.TestCase):
    # --- continuous sequence ---
    def test_consecutive_exit_0(self):
        r, out = run_json(["v1.md", "v2.md", "v3.md"])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(out["file_count"], 3)
        self.assertEqual(out["min_version"], 1)
        self.assertEqual(out["max_version"], 3)
        self.assertEqual(out["versions"], [1, 2, 3])
        self.assertEqual(out["missing"], [])
        self.assertEqual(out["noncanonical"], [])
        self.assertIsNone(out["error"])

    def test_single_file_min_equals_max(self):
        r, out = run_json(["v42.md"])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual((out["file_count"], out["min_version"],
                          out["max_version"], out["missing"]), (1, 42, 42, []))

    def test_leading_zeros_and_duplicates(self):
        r, out = run_json(["v007.md", "v8.md", "v08.md", "v9.md"])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(out["file_count"], 4)
        self.assertEqual(out["versions"], [7, 8, 9])
        self.assertEqual(out["duplicates"], [8])
        self.assertEqual(out["missing"], [])

    # --- missing versions ---
    def test_missing_exit_1(self):
        r, out = run_json(["v1.md", "v2.md", "v5.md", "v6.md", "v10.md"])
        self.assertEqual(r.returncode, 1, r.stderr)
        self.assertEqual(out["missing"], [3, 4, 7, 8, 9])
        self.assertEqual((out["min_version"], out["max_version"]), (1, 10))
        self.assertEqual(out["file_count"], 5)

    def test_missing_with_leading_zeros(self):
        r, out = run_json(["v007.md", "v008.md", "v010.md"])
        self.assertEqual(r.returncode, 1, r.stderr)
        self.assertEqual(out["missing"], [9])

    # --- non-canonical naming ---
    def test_noncanonical_listed_not_missing(self):
        r, out = run_json(["v1.md", "v2.md", "notes.md", "V3.md",
                           "vX.md", "v3.MD", "README.md", "v4.txt",
                           "image.png"])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(out["file_count"], 2)
        self.assertEqual(out["missing"], [])
        self.assertEqual(out["noncanonical"],
                         ["README.md", "V3.md", "notes.md", "v3.MD", "vX.md"])

    def test_subdirectory_ignored(self):
        r, out = run_json(["v1.md", "v2.md", "v3.md/", "archive/"])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(out["file_count"], 2)
        self.assertEqual(out["noncanonical"], [])

    # --- empty directory ---
    def test_empty_dir_exit_2(self):
        r, out = run_json([])
        self.assertEqual(r.returncode, 2)
        self.assertEqual(out["file_count"], 0)
        self.assertIsNone(out["min_version"])
        self.assertIsNone(out["max_version"])
        self.assertEqual(out["missing"], [])
        self.assertIn("no v<digits>.md", out["error"])

    def test_only_noncanonical_exit_2(self):
        r, out = run_json(["notes.md", "README.md"])
        self.assertEqual(r.returncode, 2)
        self.assertEqual(out["file_count"], 0)
        self.assertEqual(out["noncanonical"], ["README.md", "notes.md"])

    # --- bad directory ---
    def test_nonexistent_dir_exit_2(self):
        missing = os.path.join(tempfile.gettempdir(),
                               "dvc-no-such-dir-1082", "deliveries")
        r = subprocess.run([sys.executable, SCRIPT, "--dir", missing, "--json"],
                           capture_output=True, text=True, timeout=30)
        self.assertEqual(r.returncode, 2)
        out = json.loads(r.stdout)
        self.assertEqual(out["file_count"], 0)
        self.assertIn("does not exist", out["error"])

    def test_dir_is_a_file_exit_2(self):
        with tempfile.NamedTemporaryFile("w", suffix=".md", delete=False) as f:
            path = f.name
        try:
            r = subprocess.run([sys.executable, SCRIPT, "--dir", path, "--json"],
                               capture_output=True, text=True, timeout=30)
            self.assertEqual(r.returncode, 2)
            self.assertIn("does not exist", json.loads(r.stdout)["error"])
        finally:
            os.unlink(path)

    # --- text output and default dir ---
    def test_text_output(self):
        r = run(["v1.md", "v3.md", "notes.md"])
        self.assertEqual(r.returncode, 1, r.stderr)
        for needle in ("file_count: 2", "min_version: 1", "max_version: 3",
                       "missing: 2", "noncanonical: notes.md"):
            self.assertIn(needle, r.stdout)

    def test_default_dir_is_deliveries(self):
        with tempfile.TemporaryDirectory() as cwd:
            os.makedirs(os.path.join(cwd, "deliveries"))
            for name in ("v1.md", "v2.md"):
                open(os.path.join(cwd, "deliveries", name), "w").close()
            r = subprocess.run([sys.executable, SCRIPT, "--json"],
                               capture_output=True, text=True, timeout=30,
                               cwd=cwd)
            self.assertEqual(r.returncode, 0, r.stderr)
            out = json.loads(r.stdout)
            self.assertEqual(out["dir"], "deliveries")
            self.assertEqual(out["file_count"], 2)


if __name__ == "__main__":
    unittest.main()
