#!/usr/bin/env python3
"""Tests for ws_stale_baseline_scan.py (>=8 cases).

Covers: mixed two types, fewer than K versions, same-version duplicates,
missing/invalid fields, bad input exit 2, --json, --keep 0, largest-10,
name/size vs path/bytes fields, non-baseline and double-.b64 ignored.

Script under test: $WS_SCAN_SCRIPT or ws_stale_baseline_scan.py beside
this file. Pointing WS_SCAN_SCRIPT at a stub/empty baseline makes these
tests fail, which is the baseline comparison.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get("WS_SCAN_SCRIPT", os.path.join(HERE, "..", "ws_stale_baseline_scan.py"))


def run(payload, *extra):
    """payload: object to dump as JSON, or raw string. Returns (rc, stdout, stderr)."""
    text = payload if isinstance(payload, str) else json.dumps(payload)
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        f.write(text)
        path = f.name
    try:
        r = subprocess.run([sys.executable, SCRIPT, "--from-json", path, *extra],
                           capture_output=True, text=True)
        return r.returncode, r.stdout, r.stderr
    finally:
        os.unlink(path)


def run_json(payload, *extra):
    rc, out, err = run(payload, "--json", *extra)
    assert rc == 0, f"rc={rc} err={err}"
    return json.loads(out)


def console(v, size, prefix=""):
    return {"path": f"{prefix}console-v{v}.html.b64", "bytes": size}


def server(v, size):
    return {"name": f"server-v{v}.mjs.b64", "size": size}


class TestStaleBaselineScan(unittest.TestCase):
    def test_mixed_two_types_keep_latest_k_each(self):
        files = [console(v, 100 + v) for v in range(1, 9)] + \
                [server(v, 200 + v) for v in range(1, 8)]
        r = run_json({"files": files}, "--keep", "5")
        self.assertEqual(r["types"]["console"]["count"], 8)
        self.assertEqual(r["types"]["console"]["keep_versions"], [4, 5, 6, 7, 8])
        self.assertEqual(r["types"]["console"]["candidate_count"], 3)
        self.assertEqual(r["types"]["console"]["candidate_bytes"], 101 + 102 + 103)
        self.assertEqual(r["types"]["server"]["count"], 7)
        self.assertEqual(r["types"]["server"]["keep_versions"], [3, 4, 5, 6, 7])
        self.assertEqual(r["types"]["server"]["candidate_count"], 2)
        self.assertEqual(r["candidate_count"], 5)
        self.assertEqual(r["estimated_release_bytes"], r["candidate_bytes"])

    def test_fewer_than_k_versions_all_keep(self):
        r = run_json([console(160, 10), console(159, 9), server(3, 5)])
        self.assertEqual(r["candidate_count"], 0)
        self.assertEqual(r["candidate_bytes"], 0)
        self.assertEqual(r["largest_candidates"], [])
        self.assertEqual(r["types"]["console"]["keep_count"], 2)

    def test_exactly_k_versions_all_keep(self):
        r = run_json([console(v, 10) for v in range(1, 6)], "--keep", "5")
        self.assertEqual(r["candidate_count"], 0)

    def test_same_version_duplicates_move_together(self):
        files = [console(1, 10), console(1, 11, "old/"), console(2, 20),
                 console(3, 30), console(3, 31, "bak/")]
        r = run_json(files, "--keep", "2")
        # keep versions {2,3}: both v3 copies keep; both v1 copies candidate.
        self.assertEqual(r["types"]["console"]["keep_versions"], [2, 3])
        self.assertEqual(r["types"]["console"]["keep_count"], 3)
        self.assertEqual(r["types"]["console"]["candidate_count"], 2)
        self.assertEqual(r["types"]["console"]["candidate_bytes"], 21)

    def test_missing_and_invalid_fields_skipped(self):
        files = [
            console(1, 10), console(2, 20),
            {"path": "console-v3.html.b64"},               # no size
            {"bytes": 30},                                  # no name
            {"path": "console-v4.html.b64", "bytes": "40"},  # size not int
            {"path": "console-v5.html.b64", "bytes": -1},    # negative
            {"path": "console-v6.html.b64", "bytes": True},  # bool
            "not-an-object",
            {"path": "", "bytes": 1},
        ]
        r = run_json(files, "--keep", "1")
        self.assertEqual(r["skipped"], 7)
        self.assertEqual(r["types"]["console"]["count"], 2)
        self.assertEqual(r["types"]["console"]["candidate_count"], 1)

    def test_bad_input_exit_2(self):
        for payload in ["{not json", '{"nope": []}', "42", '"str"']:
            rc, _out, err = run(payload)
            self.assertEqual(rc, 2, payload)
            self.assertIn("error", err)

    def test_missing_file_exit_2(self):
        r = subprocess.run([sys.executable, SCRIPT, "--from-json", "/nonexistent/x.json"],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 2)

    def test_keep_zero_all_candidate(self):
        r = run_json([console(1, 10), server(1, 5)], "--keep", "0")
        self.assertEqual(r["candidate_count"], 2)
        self.assertEqual(r["candidate_bytes"], 15)

    def test_negative_keep_exit_2(self):
        rc, _out, _err = run([console(1, 10)], "--keep", "-1")
        self.assertEqual(rc, 2)

    def test_largest_candidates_capped_at_10_sorted_desc(self):
        files = [console(v, v * 10) for v in range(1, 21)]
        r = run_json(files, "--keep", "5")
        self.assertEqual(r["candidate_count"], 15)
        largest = r["largest_candidates"]
        self.assertEqual(len(largest), 10)
        self.assertEqual([x["bytes"] for x in largest],
                         sorted((x["bytes"] for x in largest), reverse=True))
        self.assertEqual(largest[0]["version"], 15)

    def test_non_baseline_and_double_b64_ignored(self):
        files = [console(1, 10),
                 {"path": "console-v2.html.b64.b64", "bytes": 999},
                 {"path": "console-v3.html", "bytes": 999},
                 {"path": "other-v9.html.b64", "bytes": 999},
                 {"path": "server-v1.mjs", "bytes": 999},
                 {"path": "README.md", "bytes": 1}]
        r = run_json(files, "--keep", "0")
        self.assertEqual(r["candidate_count"], 1)
        self.assertEqual(r["skipped"], 0)

    def test_text_output_mentions_totals(self):
        rc, out, _err = run([console(v, 100) for v in range(1, 8)])
        self.assertEqual(rc, 0)
        self.assertIn("console: 7 file(s), 700 bytes", out)
        self.assertIn("candidates total: 2 file(s), 200 bytes", out)
        self.assertIn("nothing was deleted", out)


if __name__ == "__main__":
    unittest.main(verbosity=2)
