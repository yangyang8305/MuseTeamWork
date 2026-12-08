#!/usr/bin/env python3
"""Tests for archive-cold-data.py (GhostBus task #631).

Run:  python3 -m unittest discover -s tests -v
       (from the task-637 directory; stdlib only, no pytest needed)

Copied into task #637 as the regression suite for the expanded
script: all 16 of these must still pass alongside the new
test_archive_apply.py tests.

Field facts the tests pin down (core.mjs v0.7.0 + live data):
  * events carry their time in `at` only (#559 lesson);
  * tasks are terminal iff status is done/cancelled, and their age is
    measured from the last history 'completed'/'cancelled' entry, not
    from updatedAt (a later comment bumps updatedAt);
  * messages age from createdAt;
  * the tool never writes the source file and --dry-run writes nothing.
"""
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


def make_task(task_id, status="done", finished_days_ago=40,
              created_days_ago=None, updated_days_ago=None,
              with_history=True):
    created = days_ago(created_days_ago if created_days_ago is not None
                       else finished_days_ago + 2)
    finished = days_ago(finished_days_ago)
    updated = days_ago(updated_days_ago if updated_days_ago is not None
                       else finished_days_ago)
    t = {"id": task_id, "title": "t%d" % task_id, "body": "b",
         "from": "chovy", "assignee": "worker-02", "priority": "normal",
         "status": status, "needsApproval": False, "approvedBy": None,
         "claimedBy": "worker-02", "claimExpiresAt": None,
         "result": "r" if status == "done" else None,
         "comments": [], "blockedBy": [],
         "createdAt": iso(created), "updatedAt": iso(updated)}
    if with_history:
        t["history"] = [
            {"at": iso(created), "by": "chovy", "action": "created"},
            {"at": iso(finished), "by": "worker-02",
             "action": "completed" if status == "done" else "cancelled"},
        ]
    return t


def make_message(msg_id, created_days_ago=40):
    return {"id": msg_id, "from": "worker-02", "to": "chovy",
            "channel": "general", "body": "m%d" % msg_id, "threadId": None,
            "createdAt": iso(days_ago(created_days_ago)), "readBy": ["chovy"]}


def make_event(seq, at_days_ago=None, **extra):
    ev = {"seq": seq, "type": "task.create", "actor": "chovy",
          "summary": "e%d" % seq}
    if at_days_ago is not None:
        ev["at"] = iso(days_ago(at_days_ago))
    ev.update(extra)
    return ev


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def base_state():
    return {"workspace": {"id": "default", "name": "GhostBus Workspace",
                          "createdAt": "2026-11-29T13:16:18.952Z"},
            "seq": 0, "msgSeq": 0, "taskSeq": 0, "agents": [],
            "messages": [], "tasks": [], "files": {}, "context": None,
            "events": []}


class DryRunTests(unittest.TestCase):
    def test_dry_run_bucket_counts(self):
        """Bucket counts + bytes per section and age band are correct."""
        st = base_state()
        st["tasks"] = [make_task(1, finished_days_ago=2),
                       make_task(2, finished_days_ago=10),
                       make_task(3, finished_days_ago=40),
                       make_task(4, finished_days_ago=100)]
        st["messages"] = [make_message(1, 2), make_message(2, 10),
                          make_message(3, 40), make_message(4, 100)]
        rep = acd.analyse(st, NOW, 30)
        tb = rep["sections"]["tasks"]["buckets"]
        self.assertEqual(tb["0-6d"]["count"], 1)
        self.assertEqual(tb["7-29d"]["count"], 1)
        self.assertEqual(tb["30-89d"]["count"], 1)
        self.assertEqual(tb["90d+"]["count"], 1)
        self.assertEqual(tb["unknown"]["count"], 0)
        mb = rep["sections"]["messages"]["buckets"]
        self.assertEqual([mb[k]["count"] for k in
                          ("0-6d", "7-29d", "30-89d", "90d+")],
                         [1, 1, 1, 1])
        self.assertEqual(rep["sections"]["tasks"]["total"], 4)
        self.assertEqual(rep["sections"]["messages"]["total"], 4)
        # Bucket byte totals add up to the section byte total.
        self.assertEqual(sum(b["bytes"] for b in tb.values()),
                         rep["sections"]["tasks"]["bytes"])

    def test_events_use_at_field(self):
        """Events are bucketed by `at` only: #559 lesson. A `timestamp`
        or `createdAt` field must NOT be treated as the event time."""
        st = base_state()
        st["events"] = [
            make_event(1, at_days_ago=40),                       # 30-89d
            make_event(2, at_days_ago=2),                        # 0-6d
            make_event(3, timestamp=iso(days_ago(40))),          # unknown
            make_event(4, createdAt=iso(days_ago(40))),          # unknown
            {"seq": 5, "type": "x", "actor": "chovy", "summary": "no time"},
        ]
        rep = acd.analyse(st, NOW, 30)
        eb = rep["sections"]["events"]["buckets"]
        self.assertEqual(eb["30-89d"]["count"], 1)
        self.assertEqual(eb["0-6d"]["count"], 1)
        self.assertEqual(eb["unknown"]["count"], 3)
        self.assertEqual(rep["sections"]["events"]["archivable"]["count"], 0)

    def test_non_terminal_tasks_never_archived(self):
        st = base_state()
        st["tasks"] = [make_task(1, status="queued", finished_days_ago=60),
                       make_task(2, status="claimed", finished_days_ago=60),
                       make_task(3, status="needs-approval", finished_days_ago=60),
                       make_task(4, status="done", finished_days_ago=60)]
        rep = acd.analyse(st, NOW, 30)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [4])

    def test_young_done_tasks_not_archived(self):
        st = base_state()
        st["tasks"] = [make_task(1, finished_days_ago=5),
                       make_task(2, finished_days_ago=29)]
        rep = acd.analyse(st, NOW, 30)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["count"], 0)

    def test_cancelled_tasks_archivable(self):
        st = base_state()
        st["tasks"] = [make_task(1, status="cancelled", finished_days_ago=40)]
        rep = acd.analyse(st, NOW, 30)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])

    def test_boundary_exactly_n_days(self):
        st = base_state()
        st["tasks"] = [
            make_task(1, finished_days_ago=30),              # exactly 30d
            make_task(2, finished_days_ago=29, ),            # 29d
        ]
        # 29d 23h 59m: just under the threshold.
        t3 = make_task(3, finished_days_ago=30)
        t3["history"][1]["at"] = iso(days_ago(29, hours=23, minutes=59))
        t3["updatedAt"] = iso(days_ago(29, hours=23, minutes=59))
        st["tasks"].append(t3)
        rep = acd.analyse(st, NOW, 30)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])

    def test_task_age_uses_completed_history_not_updated_at(self):
        """A done task completed 45d ago but commented 1d ago (fresh
        updatedAt) is still archivable: age comes from history."""
        st = base_state()
        t = make_task(1, finished_days_ago=45, updated_days_ago=1)
        t["history"].append({"at": iso(days_ago(1)), "by": "console",
                             "action": "commented"})
        st["tasks"] = [t]
        rep = acd.analyse(st, NOW, 30)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])

    def test_unknown_age_never_archived(self):
        st = base_state()
        st["tasks"] = [{"id": 1, "title": "no stamps", "status": "done"},
                       make_task(2, finished_days_ago=40)]
        rep = acd.analyse(st, NOW, 30)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [2])
        self.assertEqual(rep["sections"]["tasks"]["buckets"]["unknown"]["count"], 1)

    def test_damaged_records_tolerated(self):
        """Missing sections, bad timestamps, non-dict records and a
        missing history must not raise; they land in 'unknown'."""
        st = {"tasks": [make_task(1, finished_days_ago=40),
                        {"id": 2, "status": "done", "createdAt": "junk",
                         "updatedAt": "junk", "history": []},
                        "not-a-dict",
                        {"id": 4, "status": "done"}],  # no timestamps at all
              "messages": "not-a-list",
              "events": None}
        rep = acd.analyse(st, NOW, 30)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])
        self.assertEqual(rep["sections"]["tasks"]["buckets"]["unknown"]["count"], 3)
        self.assertEqual(rep["sections"]["messages"]["total"], 0)
        self.assertEqual(rep["sections"]["events"]["total"], 0)
        self.assertEqual(rep["sections"]["files"]["total"], 0)
        self.assertGreater(rep["warningCount"], 0)

    def test_custom_days_threshold(self):
        st = base_state()
        st["tasks"] = [make_task(1, finished_days_ago=10),
                       make_task(2, finished_days_ago=40)]
        rep = acd.analyse(st, NOW, 7)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1, 2])


class ExportTests(unittest.TestCase):
    def _write_state(self, tmp, state):
        p = os.path.join(tmp, "ghostbus-data.json")
        with open(p, "w", encoding="utf-8") as f:
            json.dump(state, f, ensure_ascii=False)
        return p

    def _run_cli(self, *argv):
        return subprocess.run([sys.executable, os.path.abspath(SCRIPT),
                               *argv], capture_output=True, text=True)

    def test_export_monthly_sharding(self):
        """Archivable records land in per-month files named
        ghostbus-archive-YYYY-MM.json, keyed by completion/creation month."""
        st = base_state()
        # Completed Oct 2026 (40-60d before Dec 8) and Nov 2026 (30-38d).
        st["tasks"] = [make_task(1, finished_days_ago=55),
                       make_task(2, finished_days_ago=35)]
        st["messages"] = [make_message(1, 50), make_message(2, 32)]
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = os.path.join(tmp, "out")
            r = self._run_cli("--input", src, "--export", "--out-dir", out,
                              "--now", "2026-12-08T03:00:00Z")
            self.assertEqual(r.returncode, 0, r.stderr)
            names = sorted(os.listdir(out))
            self.assertEqual(names, ["ghostbus-archive-2026-10.json",
                                     "ghostbus-archive-2026-11.json",
                                     "ghostbus-archive-manifest.json"])
            oct_doc = load_json(os.path.join(
                out, "ghostbus-archive-2026-10.json"))
            self.assertEqual([t["id"] for t in oct_doc["tasks"]], [1])
            self.assertEqual([m["id"] for m in oct_doc["messages"]], [1])
            self.assertEqual(oct_doc["month"], "2026-10")
            nov_doc = load_json(os.path.join(
                out, "ghostbus-archive-2026-11.json"))
            self.assertEqual([t["id"] for t in nov_doc["tasks"]], [2])
            self.assertEqual([m["id"] for m in nov_doc["messages"]], [2])

    def test_manifest_ids_and_sha256_verifiable(self):
        st = base_state()
        st["tasks"] = [make_task(1, finished_days_ago=40)]
        st["messages"] = [make_message(1, 40)]
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = os.path.join(tmp, "out")
            r = self._run_cli("--input", src, "--export", "--out-dir", out,
                              "--now", "2026-12-08T03:00:00Z")
            self.assertEqual(r.returncode, 0, r.stderr)
            man = load_json(os.path.join(
                out, "ghostbus-archive-manifest.json"))
            self.assertEqual(man["totals"], {"tasks": 1, "messages": 1,
                                             "entries": 2, "bytes": man["totals"]["bytes"]})
            entry = man["archives"][0]
            self.assertEqual(entry["tasks"]["ids"], [1])
            self.assertEqual(entry["messages"]["ids"], [1])
            self.assertEqual(len(entry["sha256"]), 64)
            ok, detail = acd.verify_export(out)
            self.assertTrue(ok, detail)
            # Tamper with an archive: verification must fail.
            p = os.path.join(out, entry["file"])
            with open(p, "a", encoding="utf-8") as f:
                f.write(" ")
            ok, detail = acd.verify_export(out)
            self.assertFalse(ok)
            self.assertIn("sha256 mismatch", detail["archives"][0]["problems"])

    def test_export_leaves_source_unchanged(self):
        st = base_state()
        st["tasks"] = [make_task(1, finished_days_ago=40)]
        st["messages"] = [make_message(1, 40)]
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            before = acd.sha256_file(src)
            out = os.path.join(tmp, "out")
            r = self._run_cli("--input", src, "--export", "--out-dir", out,
                              "--now", "2026-12-08T03:00:00Z")
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(acd.sha256_file(src), before)
            man = load_json(os.path.join(
                out, "ghostbus-archive-manifest.json"))
            self.assertEqual(man["sourceSha256"], before)
            self.assertEqual(man["sourceSha256After"], before)
            self.assertTrue(man["sourceUnchanged"])

    def test_export_archives_only_tasks_and_messages(self):
        """Old events and files are never written into archive files."""
        st = base_state()
        st["tasks"] = [make_task(1, finished_days_ago=40)]
        st["messages"] = [make_message(1, 40)]
        st["events"] = [make_event(1, at_days_ago=50)]
        st["files"] = {"reviews/a.jpg.b64": {"text": "AAAA", "updatedBy": "x",
                                             "updatedAt": iso(days_ago(50)),
                                             "history": []}}
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = os.path.join(tmp, "out")
            r = self._run_cli("--input", src, "--export", "--out-dir", out,
                              "--now", "2026-12-08T03:00:00Z")
            self.assertEqual(r.returncode, 0, r.stderr)
            for name in os.listdir(out):
                if name.startswith("ghostbus-archive-2026"):
                    doc = load_json(os.path.join(out, name))
                    self.assertNotIn("events", doc)
                    self.assertNotIn("files", doc)
                    self.assertEqual(set(doc["tasks"][0].keys()) >= {"id", "status"}, True)

    def test_export_refuses_overwrite_without_force(self):
        st = base_state()
        st["tasks"] = [make_task(1, finished_days_ago=40)]
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = os.path.join(tmp, "out")
            args = ["--input", src, "--export", "--out-dir", out,
                    "--now", "2026-12-08T03:00:00Z"]
            self.assertEqual(self._run_cli(*args).returncode, 0)
            snap = {n: acd.sha256_file(os.path.join(out, n))
                    for n in os.listdir(out)}
            r = self._run_cli(*args)
            self.assertNotEqual(r.returncode, 0)
            self.assertEqual({n: acd.sha256_file(os.path.join(out, n))
                              for n in os.listdir(out)}, snap)
            r = self._run_cli(*args, "--force")
            self.assertEqual(r.returncode, 0, r.stderr)

    def test_dry_run_writes_no_files(self):
        st = base_state()
        st["tasks"] = [make_task(1, finished_days_ago=40)]
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)

            def snapshot():
                out = {}
                for root, _dirs, names in os.walk(tmp):
                    for n in names:
                        p = os.path.join(root, n)
                        out[os.path.relpath(p, tmp)] = acd.sha256_file(p)
                return out

            before = snapshot()
            r = self._run_cli("--input", src, "--dry-run",
                              "--now", "2026-12-08T03:00:00Z")
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(snapshot(), before)
            rep = json.loads(r.stdout)
            self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])


if __name__ == "__main__":
    unittest.main()
