#!/usr/bin/env python3
"""Tests for the #637 extensions to archive-cold-data.py:
--apply (delete only manifest-listed records, with backup + post-checks),
--rollback (byte-identical restore), --migrate (large files[] texts out
to sidecar files, reference records left in place) and --migrate-back.

Run:  python3 -m unittest discover -s tests -v
       (from the task-637 directory; stdlib only, no pytest needed)

Fixtures are built in code and always include large base64 file entries
so the tests exercise the same shape as the live file (files section
dominated by base64 screenshots). Nothing here touches a live file.
"""
import base64
import hashlib
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, os.pardir, "archive-cold-data.py")
NOW = datetime(2026, 12, 8, 3, 0, 0, tzinfo=timezone.utc)
NOW_ISO = "2026-12-08T03:00:00Z"
THRESHOLD = 102400  # default migrate threshold (100 KiB)


def _load_module():
    spec = importlib.util.spec_from_file_location(
        "archive_cold_data", os.path.abspath(SCRIPT))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


acd = _load_module()


def iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%S.") + "%03dZ" % (dt.microsecond // 1000)


def days_ago(n, **kw):
    return NOW - timedelta(days=n, **kw)


def make_task(task_id, status="done", finished_days_ago=40):
    finished = days_ago(finished_days_ago)
    created = days_ago(finished_days_ago + 2)
    return {"id": task_id, "title": "t%d" % task_id, "body": "b",
            "from": "chovy", "assignee": "worker-02", "priority": "normal",
            "status": status, "needsApproval": False, "approvedBy": None,
            "claimedBy": "worker-02", "claimExpiresAt": None,
            "result": "r" if status == "done" else None,
            "comments": [], "blockedBy": [],
            "createdAt": iso(created), "updatedAt": iso(finished),
            "history": [
                {"at": iso(created), "by": "chovy", "action": "created"},
                {"at": iso(finished), "by": "worker-02",
                 "action": "completed" if status == "done" else "cancelled"},
            ]}


def make_message(msg_id, created_days_ago=40):
    return {"id": msg_id, "from": "worker-02", "to": "chovy",
            "channel": "general", "body": "m%d" % msg_id, "threadId": None,
            "createdAt": iso(days_ago(created_days_ago)), "readBy": ["chovy"]}


def make_event(seq, at_days_ago=40):
    return {"seq": seq, "type": "task.create", "actor": "chovy",
            "at": iso(days_ago(at_days_ago)), "summary": "e%d" % seq}


def make_b64_file(path, raw_bytes, age_days=40):
    """A files[] entry whose text is a base64 blob of raw_bytes bytes."""
    return path, {"text": base64.b64encode(raw_bytes).decode(),
                  "updatedBy": "worker-02",
                  "updatedAt": iso(days_ago(age_days)), "history": []}


def make_text_file(path, text, age_days=40):
    return path, {"text": text, "updatedBy": "worker-02",
                  "updatedAt": iso(days_ago(age_days)), "history": []}


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def base_state():
    return {"workspace": {"id": "default", "name": "GhostBus Workspace",
                          "createdAt": "2026-11-29T13:16:18.952Z"},
            "seq": 0, "msgSeq": 0, "taskSeq": 0, "agents": [],
            "messages": [], "tasks": [], "files": {}, "context": None,
            "events": []}


def fixture_state():
    """State with old + young tasks/messages, one old event, and files
    including two large base64 screenshots (>100KB text) and one small
    text file."""
    st = base_state()
    st["tasks"] = [make_task(1, finished_days_ago=40),
                   make_task(2, finished_days_ago=50),
                   make_task(3, finished_days_ago=5),
                   make_task(4, status="queued", finished_days_ago=60)]
    st["messages"] = [make_message(1, 40), make_message(2, 50),
                      make_message(3, 5)]
    st["events"] = [make_event(1, 40), make_event(2, 5)]
    big1 = bytes(range(256)) * 600          # 153600 raw -> ~204800 b64
    big2 = b"A" * 120000                    # 120000 raw -> 160000 b64
    files = dict([make_b64_file("reviews/shot_a.jpg.b64", big1),
                  make_b64_file("reviews/shot_b.jpg.b64", big2),
                  make_text_file("task-001/note.txt", "small note")])
    st["files"] = files
    return st


class CliCase(unittest.TestCase):
    def _write_state(self, tmp, state, name="ghostbus-data.json"):
        p = os.path.join(tmp, name)
        with open(p, "w", encoding="utf-8") as f:
            json.dump(state, f, ensure_ascii=False)
        return p

    def _run_cli(self, *argv):
        return subprocess.run([sys.executable, os.path.abspath(SCRIPT),
                               *argv], capture_output=True, text=True)

    def _export(self, tmp, src, out_name="out"):
        out = os.path.join(tmp, out_name)
        r = self._run_cli("--input", src, "--export", "--out-dir", out,
                          "--now", NOW_ISO)
        self.assertEqual(r.returncode, 0, r.stderr)
        return out

    def _snapshot(self, root):
        out = {}
        for dirpath, _dirs, names in os.walk(root):
            for n in names:
                p = os.path.join(dirpath, n)
                out[os.path.relpath(p, root)] = acd.sha256_file(p)
        return out


class ApplyTests(CliCase):
    def test_apply_dry_run_writes_nothing(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = self._export(tmp, src)
            before = self._snapshot(tmp)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--dry-run",
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(self._snapshot(tmp), before)
            rep = json.loads(r.stdout)
            self.assertTrue(rep["dryRun"])
            self.assertEqual(rep["delete"]["tasks"]["ids"], [1, 2])
            self.assertEqual(rep["delete"]["messages"]["ids"], [1, 2])
            self.assertEqual(rep["countsAfter"]["tasks"], 2)
            self.assertEqual(rep["countsAfter"]["messages"], 1)

    def test_apply_deletes_only_manifest_ids(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = self._export(tmp, src)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            after = load_json(src)
            self.assertEqual([t["id"] for t in after["tasks"]], [3, 4])
            self.assertEqual([m["id"] for m in after["messages"]], [3])
            rep = json.loads(r.stdout)
            self.assertTrue(rep["ok"])
            self.assertEqual(rep["countsAfter"]["tasks"], 2)
            self.assertEqual(rep["countsAfter"]["messages"], 1)

    def test_apply_preserves_other_sections(self):
        """Events, files and every other top-level key survive --apply
        untouched (#560 lesson: a rewrite must never drop keys)."""
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = self._export(tmp, src)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            after = load_json(src)
            self.assertEqual(after["events"], st["events"])
            self.assertEqual(after["files"], st["files"])
            self.assertEqual(set(after.keys()), set(st.keys()))
            for key in st:
                if key not in ("tasks", "messages"):
                    self.assertEqual(after[key], st[key], key)
            rep = json.loads(r.stdout)
            self.assertTrue(rep["checks"]["filesUnchanged"])
            self.assertTrue(rep["checks"]["eventsUnchanged"])
            self.assertTrue(rep["checks"]["topLevelKeysPreserved"])
            self.assertTrue(rep["checks"]["otherTopLevelSectionsUnchanged"])
            self.assertTrue(rep["checks"]["manifestIdsAbsent"])
            self.assertTrue(rep["checks"]["manifestStillVerifies"])

    def test_apply_backup_and_report(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sha_before = acd.sha256_file(src)
            out = self._export(tmp, src)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            backup = rep["backup"]["file"]
            self.assertTrue(os.path.exists(backup))
            self.assertEqual(rep["backup"]["sha256"], sha_before)
            self.assertEqual(acd.sha256_file(backup), sha_before)
            report_path = os.path.join(out, "ghostbus-archive-apply-report.json")
            self.assertTrue(os.path.exists(report_path))
            saved = load_json(report_path)
            self.assertEqual(saved["countsBefore"]["tasks"], 4)
            self.assertEqual(saved["countsAfter"]["tasks"], 2)
            self.assertEqual(saved["sourceSha256Before"], sha_before)
            self.assertTrue(saved["ok"])

    def test_apply_refuses_missing_manifest(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sha_before = acd.sha256_file(src)
            empty = os.path.join(tmp, "empty")
            os.makedirs(empty)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", empty, "--now", NOW_ISO)
            self.assertNotEqual(r.returncode, 0)
            self.assertEqual(acd.sha256_file(src), sha_before)

    def test_apply_refuses_tampered_archive(self):
        """Manifest verification must fail first: a tampered archive
        means the export is not trustworthy, so nothing is deleted."""
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sha_before = acd.sha256_file(src)
            out = self._export(tmp, src)
            man = load_json(os.path.join(
                out, "ghostbus-archive-manifest.json"))
            p = os.path.join(out, man["archives"][0]["file"])
            with open(p, "a", encoding="utf-8") as f:
                f.write(" ")
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("verification failed", r.stderr)
            self.assertEqual(acd.sha256_file(src), sha_before)

    def test_apply_idempotent(self):
        """Re-running --apply after the records are gone deletes 0
        rows, exits 0, and leaves the file untouched."""
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = self._export(tmp, src)
            self.assertEqual(self._run_cli(
                "--input", src, "--apply", "--manifest-dir", out,
                "--now", NOW_ISO).returncode, 0)
            sha_after_first = acd.sha256_file(src)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            self.assertEqual(rep["delete"]["tasks"]["count"], 0)
            self.assertEqual(rep["delete"]["messages"]["count"], 0)
            self.assertEqual(rep["alreadyGone"]["tasks"]["count"], 2)
            self.assertEqual(acd.sha256_file(src), sha_after_first)

    def test_rollback_restores_byte_identical(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sha_before = acd.sha256_file(src)
            out = self._export(tmp, src)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            backup = json.loads(r.stdout)["backup"]["file"]
            self.assertNotEqual(acd.sha256_file(src), sha_before)
            r = self._run_cli("--input", src, "--rollback",
                              "--backup", backup, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            self.assertTrue(rep["byteIdentical"])
            self.assertTrue(rep["ok"])
            self.assertEqual(acd.sha256_file(src), sha_before)
            self.assertEqual(load_json(src)["tasks"], st["tasks"])
            self.assertEqual(load_json(src)["messages"], st["messages"])

    def test_rollback_dry_run_writes_nothing(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = self._export(tmp, src)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            backup = json.loads(r.stdout)["backup"]["file"]
            before = self._snapshot(tmp)
            r = self._run_cli("--input", src, "--rollback",
                              "--backup", backup, "--dry-run",
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(self._snapshot(tmp), before)
            self.assertTrue(json.loads(r.stdout)["dryRun"])

    def test_rollback_refuses_invalid_backup(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sha_before = acd.sha256_file(src)
            bad = os.path.join(tmp, "bad.bak")
            with open(bad, "w", encoding="utf-8") as f:
                f.write("not json at all")
            r = self._run_cli("--input", src, "--rollback",
                              "--backup", bad, "--now", NOW_ISO)
            self.assertNotEqual(r.returncode, 0)
            self.assertEqual(acd.sha256_file(src), sha_before)


class MigrateTests(CliCase):
    def _sidecar(self, tmp):
        return os.path.join(tmp, "sidecar")

    def test_migrate_dry_run_writes_nothing(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            before = self._snapshot(tmp)
            r = self._run_cli("--input", src, "--migrate",
                              "--sidecar-dir", self._sidecar(tmp),
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(self._snapshot(tmp), before)
            rep = json.loads(r.stdout)
            self.assertTrue(rep["dryRun"])
            self.assertEqual(
                [c["path"] for c in rep["candidates"]],
                ["reviews/shot_a.jpg.b64", "reviews/shot_b.jpg.b64"])
            self.assertGreater(rep["bytesToMove"], 2 * THRESHOLD)

    def test_migrate_apply_moves_large_only(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sidecar = self._sidecar(tmp)
            r = self._run_cli("--input", src, "--migrate",
                              "--sidecar-dir", sidecar, "--apply",
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            self.assertTrue(rep["ok"])
            self.assertFalse(rep["dryRun"])
            after = load_json(src)
            for path in ("reviews/shot_a.jpg.b64", "reviews/shot_b.jpg.b64"):
                entry = after["files"][path]
                self.assertNotIn("text", entry)
                self.assertIn("ref", entry)
                self.assertEqual(entry["sha256"], hashlib.sha256(
                    st["files"][path]["text"].encode("utf-8")).hexdigest())
                sidecar_path = os.path.join(sidecar, entry["ref"])
                self.assertTrue(os.path.exists(sidecar_path))
                with open(sidecar_path, "rb") as f:
                    self.assertEqual(
                        hashlib.sha256(f.read()).hexdigest(),
                        entry["sha256"])
                # Metadata stays in place.
                self.assertEqual(entry["updatedBy"], "worker-02")
                self.assertEqual(entry["updatedAt"],
                                 st["files"][path]["updatedAt"])
                self.assertEqual(entry["history"],
                                 st["files"][path]["history"])
            # Small file untouched.
            self.assertEqual(after["files"]["task-001/note.txt"],
                             st["files"]["task-001/note.txt"])
            # Other sections untouched.
            self.assertEqual(after["tasks"], st["tasks"])
            self.assertEqual(after["messages"], st["messages"])
            self.assertTrue(rep["checks"]["allRefsResolveWithMatchingSha256"])
            self.assertTrue(rep["checks"]["nonCandidatesUnchanged"])

    def test_migrate_threshold_boundary(self):
        """Exactly --threshold bytes stays; one byte over moves."""
        st = base_state()
        exact = "x" * THRESHOLD
        over = "y" * (THRESHOLD + 1)
        st["files"] = dict([make_text_file("a/exact.txt", exact),
                            make_text_file("b/over.txt", over)])
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            r = self._run_cli("--input", src, "--migrate",
                              "--sidecar-dir", self._sidecar(tmp),
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            self.assertEqual([c["path"] for c in rep["candidates"]],
                             ["b/over.txt"])
            r = self._run_cli("--input", src, "--migrate",
                              "--sidecar-dir", self._sidecar(tmp),
                              "--apply", "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            after = load_json(src)
            self.assertIn("text", after["files"]["a/exact.txt"])
            self.assertNotIn("text", after["files"]["b/over.txt"])

    def test_migrate_idempotent(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sidecar = self._sidecar(tmp)
            args = ["--input", src, "--migrate", "--sidecar-dir", sidecar,
                    "--apply", "--now", NOW_ISO]
            self.assertEqual(self._run_cli(*args).returncode, 0)
            sha_after_first = acd.sha256_file(src)
            r = self._run_cli(*args)
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            self.assertEqual(rep["candidates"], [])
            self.assertEqual(acd.sha256_file(src), sha_after_first)

    def test_migrate_back_restores_byte_identical(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sidecar = self._sidecar(tmp)
            self.assertEqual(self._run_cli(
                "--input", src, "--migrate", "--sidecar-dir", sidecar,
                "--apply", "--now", NOW_ISO).returncode, 0)
            migrated = load_json(src)
            r = self._run_cli("--input", src, "--migrate-back",
                              "--sidecar-dir", sidecar, "--apply",
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            self.assertTrue(rep["ok"])
            after = load_json(src)
            self.assertEqual(after["files"], st["files"])
            # Sidecar files removed; manifest records the restore.
            self.assertEqual([n for n in os.listdir(sidecar)
                              if n != "ghostbus-migrate-manifest.json"], [])
            man = load_json(os.path.join(
                sidecar, "ghostbus-migrate-manifest.json"))
            self.assertEqual(set(man["restored"]),
                             {"reviews/shot_a.jpg.b64",
                              "reviews/shot_b.jpg.b64"})
            self.assertEqual(man["entries"], {})
            # A second migrate-back is a no-op.
            r = self._run_cli("--input", src, "--migrate-back",
                              "--sidecar-dir", sidecar, "--apply",
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(json.loads(r.stdout)["restorable"], [])

    def test_migrate_back_refuses_tampered_sidecar(self):
        """A sidecar whose sha256 no longer matches the stored hash must
        block the restore: silently restoring wrong bytes would corrupt
        the file."""
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sidecar = self._sidecar(tmp)
            self.assertEqual(self._run_cli(
                "--input", src, "--migrate", "--sidecar-dir", sidecar,
                "--apply", "--now", NOW_ISO).returncode, 0)
            sha_migrated = acd.sha256_file(src)
            entry = load_json(src)["files"]["reviews/shot_a.jpg.b64"]
            with open(os.path.join(sidecar, entry["ref"]), "ab") as f:
                f.write(b"tampered")
            r = self._run_cli("--input", src, "--migrate-back",
                              "--sidecar-dir", sidecar, "--apply",
                              "--now", NOW_ISO)
            self.assertNotEqual(r.returncode, 0)
            self.assertEqual(acd.sha256_file(src), sha_migrated)

    def test_migrate_refuses_conflicting_sidecar(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sha_before = acd.sha256_file(src)
            sidecar = self._sidecar(tmp)
            os.makedirs(sidecar)
            path = "reviews/shot_a.jpg.b64"
            text = st["files"][path]["text"]
            name = acd._sidecar_name(
                path, hashlib.sha256(text.encode("utf-8")).hexdigest())
            with open(os.path.join(sidecar, name), "w",
                      encoding="utf-8") as f:
                f.write("different content occupying the sidecar name")
            r = self._run_cli("--input", src, "--migrate",
                              "--sidecar-dir", sidecar, "--apply",
                              "--now", NOW_ISO)
            self.assertNotEqual(r.returncode, 0)
            self.assertEqual(acd.sha256_file(src), sha_before)
            self.assertIn("text", load_json(src)["files"][path])

    def test_migrate_back_dry_run_writes_nothing(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sidecar = self._sidecar(tmp)
            self.assertEqual(self._run_cli(
                "--input", src, "--migrate", "--sidecar-dir", sidecar,
                "--apply", "--now", NOW_ISO).returncode, 0)
            before = self._snapshot(tmp)
            r = self._run_cli("--input", src, "--migrate-back",
                              "--sidecar-dir", sidecar, "--dry-run",
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(self._snapshot(tmp), before)
            rep = json.loads(r.stdout)
            self.assertTrue(rep["dryRun"])
            self.assertEqual(len(rep["restorable"]), 2)


class EndToEndTests(CliCase):
    def test_full_cycle_state_equal(self):
        """export -> apply -> migrate -> migrate-back restores the
        post-apply state exactly (parsed); rollback then restores the
        pre-apply bytes exactly."""
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sha_before = acd.sha256_file(src)
            out = self._export(tmp, src)
            sidecar = os.path.join(tmp, "sidecar")
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            backup = json.loads(r.stdout)["backup"]["file"]
            post_apply = load_json(src)
            self.assertEqual(self._run_cli(
                "--input", src, "--migrate", "--sidecar-dir", sidecar,
                "--apply", "--now", NOW_ISO).returncode, 0)
            self.assertEqual(self._run_cli(
                "--input", src, "--migrate-back", "--sidecar-dir", sidecar,
                "--apply", "--now", NOW_ISO).returncode, 0)
            self.assertEqual(load_json(src), post_apply)
            r = self._run_cli("--input", src, "--rollback",
                              "--backup", backup, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(acd.sha256_file(src), sha_before)


if __name__ == "__main__":
    unittest.main()
