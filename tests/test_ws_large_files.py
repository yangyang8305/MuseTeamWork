#!/usr/bin/env python3
"""Tests for ws_large_files.py (#1078).

Script path: env WS_LARGE_FILES, else ../ws_large_files.py relative
to this file. Pointing WS_LARGE_FILES at an unrelated / missing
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
    "WS_LARGE_FILES", os.path.join(HERE, "..", "ws_large_files.py"))


def run(payload, *extra, raw=None):
    with tempfile.NamedTemporaryFile(
            "w", suffix=".json", delete=False, encoding="utf-8") as f:
        f.write(raw if raw is not None else json.dumps(payload))
        path = f.name
    try:
        return subprocess.run(
            [sys.executable, SCRIPT, "--from-json", path, *extra],
            capture_output=True, text=True, timeout=30)
    finally:
        os.unlink(path)


def run_json(payload, *extra):
    r = run(payload, "--json", *extra)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


class TestWsLargeFiles(unittest.TestCase):
    def test_top_order_and_percent(self):
        out = run_json({"files": [
            {"path": "a.txt", "bytes": 100},
            {"path": "b.bin", "bytes": 300},
            {"name": "c.md", "size": 100},
        ]})
        self.assertEqual(out["total_files"], 3)
        self.assertEqual(out["total_bytes"], 500)
        self.assertEqual([t["path"] for t in out["top"]],
                         ["b.bin", "a.txt", "c.md"])
        self.assertEqual(out["top"][0]["percent"], 60.0)
        self.assertEqual(out["top"][1]["percent"], 20.0)

    def test_top_truncation(self):
        files = [{"path": f"f{i}.bin", "bytes": i} for i in range(1, 31)]
        out = run_json(files, "--top", "5")
        self.assertEqual(len(out["top"]), 5)
        self.assertEqual(out["top"][0]["bytes"], 30)
        self.assertEqual(out["top"][-1]["bytes"], 26)
        out20 = run_json(files)
        self.assertEqual(len(out20["top"]), 20)

    def test_same_size_path_order(self):
        out = run_json([
            {"path": "z/a.bin", "bytes": 10},
            {"path": "a/b.bin", "bytes": 10},
            {"path": "m.bin", "bytes": 10},
        ])
        self.assertEqual([t["path"] for t in out["top"]],
                         ["a/b.bin", "m.bin", "z/a.bin"])

    def test_extension_summary(self):
        out = run_json([
            {"path": "a.HTML", "bytes": 100},
            {"path": "b.html", "bytes": 50},
            {"path": "c.tar.gz", "bytes": 200},
            {"path": "README", "bytes": 10},
            {"path": "d/.hidden", "bytes": 5},
            {"path": "e.txt", "bytes": 1},
        ])
        ext = {e["extension"]: e for e in out["extensions"]}
        self.assertEqual(ext[".html"], {"extension": ".html", "count": 2, "bytes": 150})
        self.assertEqual(ext[".gz"]["bytes"], 200)
        self.assertEqual(ext["(none)"], {"extension": "(none)", "count": 2, "bytes": 15})
        # Top5 by bytes desc
        self.assertEqual(out["extensions"][0]["extension"], ".gz")
        self.assertLessEqual(len(out["extensions"]), 5)

    def test_skipped_items(self):
        out = run_json([
            {"path": "ok.bin", "bytes": 10},
            {"bytes": 10},                          # no name/path
            {"path": "", "bytes": 10},              # empty path
            {"path": "x.bin"},                      # no size
            {"path": "y.bin", "bytes": "10"},       # size not numeric
            {"path": "z.bin", "bytes": True},       # bool is not a size
            {"path": "w.bin", "bytes": -1},         # negative
            "not-an-object",
        ])
        self.assertEqual(out["total_files"], 1)
        self.assertEqual(out["total_bytes"], 10)
        self.assertEqual(out["skipped"], 7)

    def test_empty_list(self):
        for payload in ([], {"files": []}):
            out = run_json(payload)
            self.assertEqual(out["total_files"], 0)
            self.assertEqual(out["total_bytes"], 0)
            self.assertEqual(out["skipped"], 0)
            self.assertEqual(out["top"], [])
            self.assertEqual(out["extensions"], [])

    def test_json_shape(self):
        out = run_json([{"name": "a.bin", "size": 4}])
        self.assertEqual(set(out), {"total_files", "total_bytes", "skipped",
                                    "top_n", "top", "extensions"})
        self.assertEqual(out["top_n"], 20)
        self.assertEqual(set(out["top"][0]), {"path", "bytes", "percent"})
        self.assertEqual(out["top"][0]["percent"], 100.0)
        self.assertEqual(set(out["extensions"][0]),
                         {"extension", "count", "bytes"})

    def test_text_output(self):
        r = run([{"path": "big.bin", "bytes": 75},
                 {"path": "small.txt", "bytes": 25}])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("total_files: 2", r.stdout)
        self.assertIn("total_bytes: 100", r.stdout)
        self.assertIn("big.bin", r.stdout)
        self.assertIn("75.00%", r.stdout)
        self.assertIn(".bin", r.stdout)

    def test_bad_input_exit_2(self):
        cases = [
            (None, (), "{not json"),                       # bad JSON
            ({"nope": []}, (), None),                      # wrong shape
            ({"files": "nope"}, (), None),                 # files not a list
            ("just a string", (), None),                   # top-level string
            ([{"path": "a", "bytes": 1}], ("--top", "0"), None),
            ([{"path": "a", "bytes": 1}], ("--top", "-3"), None),
            ([{"path": "a", "bytes": 1}], ("--top", "abc"), None),
            ([{"path": "a", "bytes": 1}], ("--top", "2.5"), None),
        ]
        for payload, extra, raw in cases:
            r = run(payload, *extra, raw=raw)
            self.assertEqual(r.returncode, 2, (payload, extra, r.stdout, r.stderr))
        # missing file
        r = subprocess.run(
            [sys.executable, SCRIPT, "--from-json", "/nonexistent/nope.json"],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(r.returncode, 2)


if __name__ == "__main__":
    unittest.main()
