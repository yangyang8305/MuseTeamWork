#!/usr/bin/env python3
"""Unit tests for restore_drill.py.

All tests run on synthetic temporary data only. Nothing here touches
the live ghostbus-data.json, the backups dir, or A7A.
"""

import hashlib
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import restore_drill


def _sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def _make_snapshot(parent, name, data_bytes, manifest_extra=None):
    """Create a synthetic snapshot dir with data + manifest; return dir."""
    snap = os.path.join(parent, name)
    os.makedirs(snap)
    with open(os.path.join(snap, "ghostbus-data.json"), "wb") as f:
        f.write(data_bytes)
    manifest = {
        "sha256": _sha256_bytes(data_bytes),
        "tasks": 2,
        "headSeq": 155,
    }
    if manifest_extra:
        manifest.update(manifest_extra)
    with open(os.path.join(snap, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f)
    return snap


SAMPLE_TASKS = [
    {"id": 203, "title": "alpha", "status": "done"},
    {"id": 155, "title": "beta", "status": "open"},
    {"id": 99, "title": "gamma", "status": "open"},
]


def _real_format_manifest(data_bytes, tasks=2, head_seq=155,
                          entry_tasks=None, entry_head_seq=None,
                          include_data_entry=True):
    """Manifest in the real ghostbus_backup.sh format: top-level
    tasks/headSeq plus a files array; the sha256 lives on the
    ghostbus-data.json entry, not at the top level. reviews.json and
    usage.json entries carry their own sha256 values."""
    files = []
    if include_data_entry:
        files.append({
            "name": "ghostbus-data.json",
            "sha256": _sha256_bytes(data_bytes),
            "tasks": entry_tasks if entry_tasks is not None else tasks,
            "headSeq": entry_head_seq if entry_head_seq is not None else head_seq,
        })
    files.append({"name": "reviews.json",
                  "sha256": _sha256_bytes(b"reviews")})
    files.append({"name": "usage.json",
                  "sha256": _sha256_bytes(b"usage")})
    return {"tasks": tasks, "headSeq": head_seq, "files": files}


class TestRealFormatManifest(unittest.TestCase):
    """Task #230: parse_manifest must handle the real snapshot format
    where sha256 lives on the files entry for ghostbus-data.json."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.data = b'{"tasks": [{"id": 203}, {"id": 155}]}'

    def test_parse_real_format_manifest_takes_sha256_from_files_entry(self):
        raw = _real_format_manifest(self.data)
        manifest = restore_drill.parse_manifest(raw)
        self.assertEqual(manifest["sha256"], _sha256_bytes(self.data))
        self.assertEqual(manifest["sha256_source"], "files-entry")
        self.assertEqual(manifest["tasks"], 2)
        self.assertEqual(manifest["head_seq"], 155)
        self.assertEqual(manifest["data_file"], "ghostbus-data.json")

    def test_verify_with_real_format_manifest_pass_and_fail(self):
        raw = _real_format_manifest(self.data)
        manifest = restore_drill.parse_manifest(raw)
        path = os.path.join(self.tmp.name, "ghostbus-data.json")
        with open(path, "wb") as f:
            f.write(self.data)
        self.assertTrue(restore_drill.verify_manifest(manifest, path))
        with open(path, "wb") as f:
            f.write(b"tampered")
        with self.assertRaises(restore_drill.ManifestMismatchError):
            restore_drill.verify_manifest(manifest, path)

    def test_files_missing_data_entry_raises_missing_sha256(self):
        raw = _real_format_manifest(self.data, include_data_entry=False)
        with self.assertRaises(restore_drill.ManifestError) as ctx:
            restore_drill.parse_manifest(raw)
        self.assertIn("manifest is missing sha256", str(ctx.exception))

    def test_files_entry_tasks_headseq_win_over_top_level(self):
        raw = _real_format_manifest(self.data, tasks=2, head_seq=155,
                                    entry_tasks=7, entry_head_seq=999)
        manifest = restore_drill.parse_manifest(raw)
        self.assertEqual(manifest["tasks"], 7)
        self.assertEqual(manifest["head_seq"], 999)
        self.assertEqual(manifest["sha256"], _sha256_bytes(self.data))
        # The source difference must be noted in the result.
        self.assertTrue(any("tasks" in n for n in manifest["notes"]))
        self.assertTrue(any("headSeq" in n for n in manifest["notes"]))

    def test_top_level_sha256_keeps_original_behavior(self):
        raw = _real_format_manifest(self.data)
        raw["sha256"] = "c" * 64
        manifest = restore_drill.parse_manifest(raw)
        self.assertEqual(manifest["sha256"], "c" * 64)
        self.assertEqual(manifest["sha256_source"], "top-level")
        self.assertEqual(manifest["tasks"], 2)
        self.assertEqual(manifest["head_seq"], 155)
        self.assertEqual(manifest["notes"], [])


class TestManifest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_parse_manifest_valid(self):
        manifest = restore_drill.parse_manifest(
            {"sha256": "AB" * 32, "tasks": 3, "headSeq": 42}
        )
        self.assertEqual(manifest["sha256"], "ab" * 32)
        self.assertEqual(manifest["tasks"], 3)
        self.assertEqual(manifest["head_seq"], 42)
        self.assertEqual(manifest["data_file"], "ghostbus-data.json")

    def test_parse_manifest_missing_sha256_raises(self):
        with self.assertRaises(restore_drill.ManifestError):
            restore_drill.parse_manifest({"tasks": 1, "headSeq": 1})

    def test_verify_manifest_match_and_mismatch(self):
        data = b'{"tasks": [{"id": 203}]}'
        path = os.path.join(self.tmp.name, "ghostbus-data.json")
        with open(path, "wb") as f:
            f.write(data)
        good = {"sha256": _sha256_bytes(data), "tasks": 1, "head_seq": 1,
                "data_file": "ghostbus-data.json"}
        self.assertTrue(restore_drill.verify_manifest(good, path))
        bad = dict(good, sha256="0" * 64)
        with self.assertRaises(restore_drill.ManifestMismatchError):
            restore_drill.verify_manifest(bad, path)

    def test_sha_mismatch_blocks_copy_and_leaves_live_file_intact(self):
        """Simulates the drill gate: on mismatch nothing is copied and
        the source ('live') file is untouched."""
        live = os.path.join(self.tmp.name, "live-data.json")
        with open(live, "wb") as f:
            f.write(b"live-data-must-survive")
        manifest = {"sha256": "f" * 64, "tasks": 1, "head_seq": 1,
                    "data_file": "live-data.json"}
        with self.assertRaises(restore_drill.ManifestMismatchError):
            restore_drill.verify_manifest(manifest, live)
        # No isolated copy was created by the gate, and live data is intact.
        self.assertFalse(os.path.exists("/tmp/restore-drill-blocked-test"))
        with open(live, "rb") as f:
            self.assertEqual(f.read(), b"live-data-must-survive")


class TestSnapshotSelection(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_select_latest_snapshot_picks_newest(self):
        _make_snapshot(self.tmp.name, "snap-20261129", b"old")
        newest = _make_snapshot(self.tmp.name, "snap-20261130", b"new")
        # Force mtimes so the choice is by mtime, not creation order.
        os.utime(os.path.join(self.tmp.name, "snap-20261129"), (1000, 1000))
        os.utime(newest, (2000, 2000))
        self.assertEqual(
            restore_drill.select_latest_snapshot(self.tmp.name), newest
        )

    def test_select_latest_snapshot_ignores_dirs_without_manifest(self):
        os.makedirs(os.path.join(self.tmp.name, "not-a-snapshot"))
        snap = _make_snapshot(self.tmp.name, "snap-1", b"data")
        self.assertEqual(
            restore_drill.select_latest_snapshot(self.tmp.name), snap
        )
        with self.assertRaises(FileNotFoundError):
            restore_drill.select_latest_snapshot(
                os.path.join(self.tmp.name, "not-a-snapshot")
            )


class TestResultJson(unittest.TestCase):
    def test_build_result_has_all_required_fields(self):
        manifest = {"sha256": "a" * 64, "tasks": 5, "head_seq": 200,
                    "data_file": "ghostbus-data.json"}
        samples = {"checked": 2, "matched": [203, 155], "mismatched": [],
                   "missing": [], "ok": True}
        result = restore_drill.build_result(
            "snap-20261130", manifest,
            {"tasks": 5, "head_seq": 200}, samples, True,
        )
        for field in ("snapshot", "manifest_tasks", "manifest_head_seq",
                      "restored_tasks", "restored_head_seq", "samples", "ok"):
            self.assertIn(field, result)
        self.assertEqual(result["snapshot"], "snap-20261130")
        self.assertEqual(result["manifest_tasks"], 5)
        self.assertEqual(result["manifest_head_seq"], 200)
        self.assertEqual(result["restored_tasks"], 5)
        self.assertEqual(result["restored_head_seq"], 200)
        self.assertTrue(result["ok"])
        # Must be JSON-serializable.
        json.dumps(result)

    def test_build_result_failure_marks_ok_false(self):
        manifest = {"sha256": "a" * 64, "tasks": 5, "head_seq": 200,
                    "data_file": "ghostbus-data.json"}
        result = restore_drill.build_result(
            "snap-20261130", manifest, None, None, False, error="boom"
        )
        self.assertFalse(result["ok"])
        self.assertIsNone(result["restored_tasks"])
        self.assertEqual(result["error"], "boom")


class TestCompareSamples(unittest.TestCase):
    def test_compare_samples_all_match(self):
        result = restore_drill.compare_samples(
            SAMPLE_TASKS, list(SAMPLE_TASKS), [203, 155]
        )
        self.assertTrue(result["ok"])
        self.assertEqual(result["matched"], [203, 155])
        self.assertEqual(result["mismatched"], [])
        self.assertEqual(result["missing"], [])

    def test_compare_samples_detects_changed_and_missing(self):
        actual = [
            {"id": 203, "title": "alpha", "status": "changed"},
            {"id": 99, "title": "gamma", "status": "open"},
        ]
        result = restore_drill.compare_samples(SAMPLE_TASKS, actual, [203, 155])
        self.assertFalse(result["ok"])
        self.assertEqual(result["mismatched"], [203])
        self.assertEqual(result["missing"], [155])

    def test_parse_sample_ids(self):
        self.assertEqual(restore_drill.parse_sample_ids("203,155"), [203, 155])
        self.assertEqual(restore_drill.parse_sample_ids(" 203 , 155 "), [203, 155])
        with self.assertRaises(ValueError):
            restore_drill.parse_sample_ids("")


class TestCleanupGuard(unittest.TestCase):
    def test_cleanup_refuses_non_isolated_path(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(ValueError):
                restore_drill.cleanup_isolated(d)

    def test_cleanup_removes_only_isolated_dir(self):
        iso = restore_drill.make_isolated_dir()
        try:
            marker = os.path.join(iso, "ghostbus-data.json")
            with open(marker, "w", encoding="utf-8") as f:
                f.write("copy")
            self.assertTrue(os.path.exists(marker))
            restore_drill.cleanup_isolated(iso)
            self.assertFalse(os.path.exists(iso))
        finally:
            if os.path.exists(iso):
                restore_drill.cleanup_isolated(iso)


if __name__ == "__main__":
    unittest.main()
