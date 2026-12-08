#!/usr/bin/env python3
"""GhostBus cold-data archive tool (tasks #631 + #637).

Reads a ghostbus-data.json snapshot and, depending on the mode:

  --dry-run   print a per-section, per-age-bucket archive inventory
              (entry counts + bytes). Writes no files.  (#631)
  --export    write terminal tasks (done/cancelled) and messages older
              than N days (default 30) into monthly archive files
              (ghostbus-archive-YYYY-MM.json) in a given directory, plus
              a manifest (ghostbus-archive-manifest.json) with the
              archived entry id lists and sha256 of each archive file.
              The source file is never modified and never deleted from:
              deletion is a separate, later, two-step operation.  (#631)
  --verify    re-check a previous --export: re-hash every archive file
              listed in the manifest and confirm the id lists match the
              archive contents.  (#631)
  --apply     delete from the source file ONLY the task/message records
              listed in a manifest that a previous --export wrote AND
              --verify passes on. Backs the source up first, writes an
              apply report, and re-checks counts, untouched sections and
              file retrieval afterwards. Combine with --dry-run to print
              the plan without writing anything.  (#637)
  --rollback  restore the source file byte-for-byte from a backup made
              by --apply / --migrate. Combine with --dry-run to print
              the plan without writing anything.  (#637)
  --migrate   move files[] entries whose current text is larger than
              --threshold bytes (default 100KB) out of the source file
              into a sidecar directory, leaving a reference record
              (sidecar name + sha256 + byte count) in place. sha256 is
              checked per item before and after the move. Default is a
              dry-run report; --apply performs the move.  (#637)
  --migrate-back
              restore reference records from their sidecar files back
              into the source file (text byte-identical, sha256 checked
              per item), then remove the sidecar files. Default is a
              dry-run report; --apply performs the restore.  (#637)

Field names verified against core.mjs v0.7.0 (2026-12-04) and live data
(see archive-design-631.md):

  * tasks:    status in {queued, claimed, needs-approval, done,
              cancelled}; terminal = done/cancelled. Age is measured
              from the last history entry with action 'completed' (or
              'cancelled'), falling back to updatedAt, then createdAt.
              There is NO completedAt field. A later comment bumps
              updatedAt, so updatedAt alone would understate age.
  * messages: {id, from, to, channel, body, threadId, createdAt, ...};
              age is measured from createdAt.
  * events:   {seq, type, actor, at, summary, ...}; the time field is
              `at` ONLY. (#559 lesson: scripts that looked for
              createdAt/timestamp archived 0 events.) Events are NOT
              archived by this tool; dry-run only reports their buckets.
  * files:    dict path -> {text, updatedBy, updatedAt, history[]};
              NOT archived by this tool; dry-run only reports totals.
              --migrate moves only the large `text` out of the file;
              updatedBy/updatedAt/history stay in place.
  * top-level keys of the real file include workspace, seq, msgSeq,
              taskSeq, agents, messages, tasks, files, context, events
              (plus _journalGen in JournalStore snapshots). --apply /
              --migrate / --migrate-back / --rollback rewrite the file
              by loading the whole object and replacing ONLY the
              sections they own, then writing a temp file and renaming
              it atomically, so no top-level key is ever dropped
              (#560 lesson).

Usage:
  python3 archive-cold-data.py --input ghostbus-data.json --dry-run [--days N]
  python3 archive-cold-data.py --input ghostbus-data.json --export --out-dir DIR [--days N] [--force]
  python3 archive-cold-data.py --verify --out-dir DIR
  python3 archive-cold-data.py --input ghostbus-data.json --apply --manifest-dir DIR [--backup-dir DIR] [--dry-run]
  python3 archive-cold-data.py --input ghostbus-data.json --rollback --backup FILE [--dry-run]
  python3 archive-cold-data.py --input ghostbus-data.json --migrate --sidecar-dir DIR [--threshold BYTES] [--apply] [--dry-run]
  python3 archive-cold-data.py --input ghostbus-data.json --migrate-back --sidecar-dir DIR [--apply] [--dry-run]
  [--now ISO-8601] pins "now" (for tests / reproducible runs).

Exit codes: 0 ok, 1 operational failure, 2 usage error.
Stdlib only.
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
from datetime import datetime, timezone

TOOL = "archive-cold-data"
VERSION = 2
DEFAULT_DAYS = 30
DEFAULT_MIGRATE_THRESHOLD = 102400  # 100 KiB of UTF-8 text bytes
MIGRATE_MANIFEST = "ghostbus-migrate-manifest.json"
APPLY_REPORT = "ghostbus-archive-apply-report.json"

# Fixed age buckets (days). The archivable set is age >= --days, which for
# the default 30 lines up with the 30-89d and 90d+ buckets.
BUCKETS = [
    ("0-6d", 0, 7),
    ("7-29d", 7, 30),
    ("30-89d", 30, 90),
    ("90d+", 90, None),
]
UNKNOWN = "unknown"

TERMINAL_STATUSES = ("done", "cancelled")
# History actions that mark a task finished (core.mjs _complete/_cancel).
FINISH_ACTIONS = ("completed", "cancelled")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def parse_ts(value):
    """Parse an ISO-8601 timestamp (or epoch seconds/ms) to an aware
    datetime in UTC. Returns None for anything missing/unparseable."""
    if value is None:
        return None
    if isinstance(value, (int, float)):
        try:
            # Heuristic: > 1e12 is milliseconds.
            v = value / 1000.0 if abs(value) > 1e12 else float(value)
            return datetime.fromtimestamp(v, tz=timezone.utc)
        except (ValueError, OverflowError, OSError):
            return None
    if not isinstance(value, str):
        return None
    s = value.strip()
    if not s:
        return None
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def month_key(dt: datetime) -> str:
    return "%04d-%02d" % (dt.year, dt.month)


def bucket_for(age_days):
    """Age bucket label for a float age in days, or UNKNOWN."""
    if age_days is None:
        return UNKNOWN
    age = max(age_days, 0.0)  # future timestamps (clock skew) count as new
    for label, lo, hi in BUCKETS:
        if age >= lo and (hi is None or age < hi):
            return label
    return UNKNOWN


def record_bytes(record) -> int:
    """Byte size of one record as compact UTF-8 JSON (the size it
    occupies inside the state file, to within serialisation noise)."""
    try:
        return len(json.dumps(record, ensure_ascii=False,
                              separators=(",", ":")).encode("utf-8"))
    except (TypeError, ValueError):
        return len(str(record).encode("utf-8"))


def task_finished_at(task: dict):
    """Completion time of a task: last history 'completed'/'cancelled'
    entry, else updatedAt, else createdAt. None if nothing parses."""
    hist = task.get("history")
    if isinstance(hist, list):
        for entry in reversed(hist):
            if isinstance(entry, dict) and entry.get("action") in FINISH_ACTIONS:
                ts = parse_ts(entry.get("at"))
                if ts is not None:
                    return ts
    for key in ("updatedAt", "createdAt"):
        ts = parse_ts(task.get(key))
        if ts is not None:
            return ts
    return None


def message_time(msg: dict):
    return parse_ts(msg.get("createdAt"))


def event_time(ev: dict):
    # Events carry `at` and nothing else. Do NOT fall back to
    # createdAt/timestamp: #559 archived 0 events by doing exactly that.
    return parse_ts(ev.get("at"))


def is_terminal(task: dict) -> bool:
    return task.get("status") in TERMINAL_STATUSES


def load_state(path: str):
    with open(path, "rb") as f:
        raw = f.read()
    state = json.loads(raw.decode("utf-8"))
    if not isinstance(state, dict):
        raise ValueError("top level of %s is not a JSON object" % path)
    return state, raw


def _section_list(state, key):
    """Return (list, warnings) for a section that should be a list.
    Damaged sections are tolerated: treated as empty, with a warning."""
    val = state.get(key)
    if val is None:
        return [], []
    if isinstance(val, list):
        return val, []
    return [], ["section %r is %s, not a list; treated as empty"
                % (key, type(val).__name__)]


def _section_dict(state, key):
    val = state.get(key)
    if val is None:
        return {}, []
    if isinstance(val, dict):
        return val, []
    return {}, ["section %r is %s, not an object; treated as empty"
                % (key, type(val).__name__)]


def analyse(state, now, days):
    """Build the dry-run inventory. Pure function of (state, now, days).

    Returns a report dict; never writes anything.
    """
    cutoff = now.timestamp() - days * 86400.0
    warnings = []

    def age_of(ts):
        if ts is None:
            return None
        return (now - ts).total_seconds() / 86400.0

    def bucket_section(records, time_fn, archivable_fn=None):
        buckets = {label: {"count": 0, "bytes": 0} for label, _, _ in BUCKETS}
        buckets[UNKNOWN] = {"count": 0, "bytes": 0}
        total_bytes = 0
        archivable = {"count": 0, "bytes": 0, "ids": []}
        for rec in records:
            nbytes = record_bytes(rec)
            total_bytes += nbytes
            if not isinstance(rec, dict):
                buckets[UNKNOWN]["count"] += 1
                buckets[UNKNOWN]["bytes"] += nbytes
                warnings.append("non-object record in section; counted as unknown age")
                continue
            ts = time_fn(rec)
            age = age_of(ts)
            label = bucket_for(age)
            buckets[label]["count"] += 1
            buckets[label]["bytes"] += nbytes
            if ts is None:
                warnings.append("record id=%r has no usable timestamp; never archived"
                                % (rec.get("id"),))
            if archivable_fn is not None and ts is not None and age is not None \
                    and age >= days and archivable_fn(rec):
                archivable["count"] += 1
                archivable["bytes"] += nbytes
                archivable["ids"].append(rec.get("id"))
        archivable["ids"] = sorted(
            (i for i in archivable["ids"] if i is not None),
            key=lambda v: (isinstance(v, str), v))
        return {
            "total": len(records),
            "bytes": total_bytes,
            "buckets": buckets,
            "archivable": archivable,
        }

    tasks, w = _section_list(state, "tasks")
    warnings += w
    messages, w = _section_list(state, "messages")
    warnings += w
    events, w = _section_list(state, "events")
    warnings += w
    files, w = _section_dict(state, "files")
    warnings += w

    tasks_rep = bucket_section(tasks, task_finished_at,
                               archivable_fn=is_terminal)
    messages_rep = bucket_section(messages, message_time,
                                  archivable_fn=lambda m: True)
    events_rep = bucket_section(events, event_time, archivable_fn=None)

    files_bytes = 0
    for _path, f in files.items():
        if isinstance(f, dict) and isinstance(f.get("text"), str):
            files_bytes += len(f["text"].encode("utf-8"))

    return {
        "tool": TOOL,
        "version": VERSION,
        "generatedAt": now.isoformat().replace("+00:00", "Z"),
        "thresholdDays": days,
        "cutoff": datetime.fromtimestamp(cutoff, tz=timezone.utc)
                  .isoformat().replace("+00:00", "Z"),
        "now": now.isoformat().replace("+00:00", "Z"),
        "sections": {
            "tasks": tasks_rep,
            "messages": messages_rep,
            "events": dict(events_rep, note=(
                "events are reported for cross-checking only; "
                "this tool never archives events")),
            "files": {
                "total": len(files),
                "bytes": files_bytes,
                "note": ("files are reported for cross-checking only; "
                         "this tool never archives files; bytes count "
                         "current text only, not history versions"),
            },
        },
        "warnings": warnings[:20],
        "warningCount": len(warnings),
    }


def select_archivable(state, now, days):
    """Return {month: {'tasks': [...], 'messages': [...]}} for records
    that are archivable now. Pure function; used by --export."""
    tasks, _ = _section_list(state, "tasks")
    messages, _ = _section_list(state, "messages")
    out = {}

    def add(month, section, rec):
        out.setdefault(month, {"tasks": [], "messages": []})[section].append(rec)

    for t in tasks:
        if not isinstance(t, dict) or not is_terminal(t):
            continue
        ts = task_finished_at(t)
        if ts is None:
            continue
        if (now - ts).total_seconds() / 86400.0 >= days:
            add(month_key(ts), "tasks", t)
    for m in messages:
        if not isinstance(m, dict):
            continue
        ts = message_time(m)
        if ts is None:
            continue
        if (now - ts).total_seconds() / 86400.0 >= days:
            add(month_key(ts), "messages", m)
    for month in out:
        out[month]["tasks"].sort(key=lambda r: r.get("id") if isinstance(r.get("id"), (int, float)) else 0)
        out[month]["messages"].sort(key=lambda r: r.get("id") if isinstance(r.get("id"), (int, float)) else 0)
    return out


def do_export(state, source_path, source_sha_before, out_dir, now, days, force):
    """Write monthly archive files + manifest. Never touches the source
    file; verifies its sha256 afterwards and records the result."""
    selected = select_archivable(state, now, days)
    os.makedirs(out_dir, exist_ok=True)
    manifest_path = os.path.join(out_dir, "ghostbus-archive-manifest.json")

    archive_docs = {}
    for month in sorted(selected):
        doc = {
            "format": "ghostbus-archive",
            "version": 1,
            "month": month,
            "generatedAt": now.isoformat().replace("+00:00", "Z"),
            "sourceFile": os.path.basename(source_path),
            "sourceSha256": source_sha_before,
            "thresholdDays": days,
            "cutoff": datetime.fromtimestamp(
                now.timestamp() - days * 86400.0,
                tz=timezone.utc).isoformat().replace("+00:00", "Z"),
            "tasks": selected[month]["tasks"],
            "messages": selected[month]["messages"],
        }
        archive_docs["ghostbus-archive-%s.json" % month] = doc

    targets = list(archive_docs) + ["ghostbus-archive-manifest.json"]
    if not force:
        for name in targets:
            p = os.path.join(out_dir, name)
            if os.path.exists(p):
                raise FileExistsError(
                    "refusing to overwrite existing %s (use --force)" % p)

    written = []
    for name in sorted(archive_docs):
        data = json.dumps(archive_docs[name], ensure_ascii=False,
                          sort_keys=True, separators=(",", ":")).encode("utf-8")
        p = os.path.join(out_dir, name)
        with open(p, "wb") as f:
            f.write(data)
        doc = archive_docs[name]
        written.append({
            "file": name,
            "month": doc["month"],
            "sha256": sha256_bytes(data),
            "bytes": len(data),
            "tasks": {"count": len(doc["tasks"]),
                      "ids": sorted(t.get("id") for t in doc["tasks"])},
            "messages": {"count": len(doc["messages"]),
                         "ids": sorted(m.get("id") for m in doc["messages"])},
        })

    source_sha_after = sha256_file(source_path)
    manifest = {
        "format": "ghostbus-archive-manifest",
        "version": 1,
        "generatedAt": now.isoformat().replace("+00:00", "Z"),
        "sourceFile": os.path.basename(source_path),
        "sourceSha256": source_sha_before,
        "sourceSha256After": source_sha_after,
        "sourceUnchanged": source_sha_before == source_sha_after,
        "thresholdDays": days,
        "cutoff": datetime.fromtimestamp(
            now.timestamp() - days * 86400.0,
            tz=timezone.utc).isoformat().replace("+00:00", "Z"),
        "archives": written,
        "totals": {
            "tasks": sum(w["tasks"]["count"] for w in written),
            "messages": sum(w["messages"]["count"] for w in written),
            "entries": sum(w["tasks"]["count"] + w["messages"]["count"]
                           for w in written),
            "bytes": sum(w["bytes"] for w in written),
        },
    }
    with open(manifest_path, "wb") as f:
        f.write(json.dumps(manifest, ensure_ascii=False, sort_keys=True,
                           indent=2).encode("utf-8"))
    manifest["manifestFile"] = "ghostbus-archive-manifest.json"
    if not manifest["sourceUnchanged"]:
        raise RuntimeError(
            "source file changed during export! before=%s after=%s"
            % (source_sha_before, source_sha_after))
    return manifest


def verify_export(out_dir):
    """Re-check a manifest + its archive files. Returns
    (ok: bool, detail: dict)."""
    manifest_path = os.path.join(out_dir, "ghostbus-archive-manifest.json")
    with open(manifest_path, "rb") as f:
        manifest = json.loads(f.read().decode("utf-8"))
    detail = {"manifest": "ghostbus-archive-manifest.json", "archives": []}
    ok = True
    for entry in manifest.get("archives", []):
        name = entry["file"]
        p = os.path.join(out_dir, name)
        item = {"file": name, "ok": True, "problems": []}
        try:
            with open(p, "rb") as f:
                data = f.read()
        except OSError as e:
            item["ok"] = False
            item["problems"].append("unreadable: %s" % e)
            detail["archives"].append(item)
            ok = False
            continue
        if sha256_bytes(data) != entry.get("sha256"):
            item["ok"] = False
            item["problems"].append("sha256 mismatch")
        if len(data) != entry.get("bytes"):
            item["ok"] = False
            item["problems"].append("byte size mismatch")
        try:
            doc = json.loads(data.decode("utf-8"))
        except (ValueError, UnicodeDecodeError) as e:
            item["ok"] = False
            item["problems"].append("not valid JSON: %s" % e)
            detail["archives"].append(item)
            ok = False
            continue
        for section in ("tasks", "messages"):
            want = entry.get(section, {})
            got_ids = sorted(r.get("id") for r in doc.get(section, []))
            if got_ids != list(want.get("ids", [])):
                item["ok"] = False
                item["problems"].append("%s id list mismatch" % section)
            if len(got_ids) != want.get("count"):
                item["ok"] = False
                item["problems"].append("%s count mismatch" % section)
        if not item["ok"]:
            ok = False
        detail["archives"].append(item)
    detail["ok"] = ok
    return ok, detail


# ---------------------------------------------------------------------------
# #637: shared helpers for the mutating operations (--apply, --rollback,
# --migrate, --migrate-back). Every mutating operation:
#   * takes a verbatim backup of the source file first (except --rollback,
#     which IS the restore from such a backup);
#   * rewrites the source by loading the whole object, replacing only the
#     sections it owns, and writing a temp file + atomic os.replace, so
#     no top-level key is ever dropped (#560 lesson);
#   * re-reads the rewritten file and runs post-write checks before
#     reporting success.
# ---------------------------------------------------------------------------

def _atomic_write_bytes(path, data: bytes):
    """Write data to path via a temp file in the same directory +
    atomic rename, so a crash never leaves a half-written state file."""
    directory = os.path.dirname(os.path.abspath(path))
    fd, tmp = tempfile.mkstemp(prefix=".archive-tmp-", dir=directory)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _dump_state(state) -> bytes:
    return json.dumps(state, ensure_ascii=False, sort_keys=True,
                      separators=(",", ":")).encode("utf-8")


def _load_manifest(manifest_dir):
    manifest_path = os.path.join(manifest_dir,
                                 "ghostbus-archive-manifest.json")
    with open(manifest_path, "rb") as f:
        manifest = json.loads(f.read().decode("utf-8"))
    if not isinstance(manifest, dict) or \
            manifest.get("format") != "ghostbus-archive-manifest":
        raise ValueError("%s is not a ghostbus-archive-manifest"
                         % manifest_path)
    return manifest, manifest_path


def _manifest_ids(manifest):
    """(task_ids, message_ids) listed in the manifest archives.
    Refuses manifests that list other sections: this version archives
    only tasks + messages, so anything else must be a newer format we
    do not understand -- never silently ignore ids."""
    task_ids, message_ids = set(), set()
    for entry in manifest.get("archives", []):
        for section, ids in (("tasks", task_ids), ("messages", message_ids)):
            for i in entry.get(section, {}).get("ids", []):
                ids.add(i)
        for section in entry:
            if section in ("file", "month", "sha256", "bytes", "tasks",
                           "messages"):
                continue
            if isinstance(entry.get(section), dict) and \
                    entry[section].get("ids"):
                raise ValueError(
                    "manifest lists %s records, which this version "
                    "never archives; refusing to apply" % section)
    return task_ids, message_ids


def _counts(state):
    tasks, _ = _section_list(state, "tasks")
    messages, _ = _section_list(state, "messages")
    events, _ = _section_list(state, "events")
    files, _ = _section_dict(state, "files")
    return {"tasks": len(tasks), "messages": len(messages),
            "events": len(events), "files": len(files)}


def _files_fingerprint(state):
    """path -> sha256 of the file's current text (or, for a migrated
    reference record, of its stored sha256). Used to prove --apply left
    the files section byte-identical."""
    files, _ = _section_dict(state, "files")
    out = {}
    for path, entry in files.items():
        if not isinstance(entry, dict):
            out[path] = "non-dict:%s" % type(entry).__name__
        elif isinstance(entry.get("text"), str):
            out[path] = sha256_bytes(entry["text"].encode("utf-8"))
        elif isinstance(entry.get("ref"), str):
            out[path] = "ref:%s" % entry.get("sha256")
        else:
            out[path] = "no-text-no-ref"
    return out


def _make_backup(source_path, source_sha, backup_dir, now):
    """Copy the source file verbatim to backup_dir; return
    (backup_path, backup_sha). Refuses to overwrite an existing backup
    of the same name (timestamp collision) rather than destroying it."""
    os.makedirs(backup_dir, exist_ok=True)
    stamp = now.strftime("%Y%m%dT%H%M%SZ")
    base = "%s.bak-%s" % (os.path.basename(source_path), stamp)
    backup_path = os.path.join(backup_dir, base)
    # Same-second repeat (e.g. apply then migrate in one run, or a
    # re-run with a pinned --now): never overwrite an existing backup;
    # use a numbered suffix instead.
    n = 2
    while os.path.exists(backup_path):
        backup_path = os.path.join(
            backup_dir, "%s-%d" % (base, n))
        n += 1
    shutil.copyfile(source_path, backup_path)
    backup_sha = sha256_file(backup_path)
    if backup_sha != source_sha:
        raise RuntimeError("backup sha256 mismatch: source=%s backup=%s"
                           % (source_sha, backup_sha))
    return backup_path, backup_sha


def do_apply(state, source_path, source_sha_before, manifest_dir,
             backup_dir, now, dry_run):
    """Delete from the source ONLY the task/message records listed in
    the manifest (exported + verified). Returns a report dict.

    Refusals (raise, nothing written): manifest missing/unreadable,
    manifest fails --verify, manifest lists unknown sections.
    """
    manifest, manifest_path = _load_manifest(manifest_dir)
    ok, detail = verify_export(manifest_dir)
    if not ok:
        raise RuntimeError("manifest verification failed; refusing to "
                           "apply: %s"
                           % json.dumps(detail, ensure_ascii=False))
    task_ids, message_ids = _manifest_ids(manifest)
    counts_before = _counts(state)
    files_before = _files_fingerprint(state)

    tasks, _ = _section_list(state, "tasks")
    messages, _ = _section_list(state, "messages")
    present_task_ids = {t.get("id") for t in tasks if isinstance(t, dict)}
    present_message_ids = {m.get("id") for m in messages
                           if isinstance(m, dict)}
    delete_task_ids = sorted(task_ids & present_task_ids,
                             key=lambda v: (isinstance(v, str), v))
    delete_message_ids = sorted(message_ids & present_message_ids,
                                key=lambda v: (isinstance(v, str), v))
    already_gone_tasks = sorted(task_ids - present_task_ids,
                                key=lambda v: (isinstance(v, str), v))
    already_gone_messages = sorted(message_ids - present_message_ids,
                                   key=lambda v: (isinstance(v, str), v))

    report = {
        "tool": TOOL, "version": VERSION, "operation": "apply",
        "generatedAt": now.isoformat().replace("+00:00", "Z"),
        "sourceFile": os.path.basename(source_path),
        "sourceSha256Before": source_sha_before,
        "manifestFile": os.path.basename(manifest_path),
        "manifestSourceSha256": manifest.get("sourceSha256"),
        "dryRun": dry_run,
        "countsBefore": counts_before,
        "delete": {"tasks": {"count": len(delete_task_ids),
                             "ids": delete_task_ids},
                   "messages": {"count": len(delete_message_ids),
                                "ids": delete_message_ids}},
        "alreadyGone": {"tasks": {"count": len(already_gone_tasks),
                                  "ids": already_gone_tasks},
                        "messages": {"count": len(already_gone_messages),
                                     "ids": already_gone_messages}},
        "checks": {},
    }
    # Informational only (NOT part of the pass/fail checks below): a
    # re-run after a first apply legitimately sees a different source
    # sha, because the first apply already deleted the records.
    if manifest.get("sourceSha256") not in (None, source_sha_before):
        report["sourceMatchesManifestExport"] = False
        report["warning"] = (
            "source sha256 differs from the sha256 recorded at export "
            "time (the file has changed since the export: new records "
            "were added or edited, or a previous apply already ran). "
            "Only manifest-listed ids are deleted, so newer records are "
            "untouched; verify the counts below before restarting the "
            "service.")
    else:
        report["sourceMatchesManifestExport"] = True

    if dry_run:
        report["countsAfter"] = {
            "tasks": counts_before["tasks"] - len(delete_task_ids),
            "messages": counts_before["messages"] - len(delete_message_ids),
            "events": counts_before["events"],
            "files": counts_before["files"],
        }
        report["note"] = ("dry-run: nothing written, no backup taken, "
                          "no records deleted")
        return report

    # --- real apply: backup, delete, atomic rewrite, re-check ---
    backup_path, backup_sha = _make_backup(
        source_path, source_sha_before, backup_dir, now)
    report["backup"] = {"file": backup_path, "sha256": backup_sha}

    new_state = dict(state)
    new_state["tasks"] = [t for t in tasks
                          if not (isinstance(t, dict)
                                  and t.get("id") in task_ids)]
    new_state["messages"] = [m for m in messages
                             if not (isinstance(m, dict)
                                     and m.get("id") in message_ids)]
    _atomic_write_bytes(source_path, _dump_state(new_state))

    # --- post-write checks on the re-read file ---
    state_after, _raw = load_state(source_path)
    counts_after = _counts(state_after)
    checks = report["checks"]
    checks["tasksDroppedByManifestTotal"] = (
        counts_after["tasks"] == counts_before["tasks"] - len(delete_task_ids))
    checks["messagesDroppedByManifestTotal"] = (
        counts_after["messages"] ==
        counts_before["messages"] - len(delete_message_ids))
    checks["eventsUnchanged"] = (
        counts_after["events"] == counts_before["events"])
    checks["filesUnchanged"] = (
        _files_fingerprint(state_after) == files_before)
    checks["manifestIdsAbsent"] = all(
        t.get("id") not in task_ids
        for t in state_after.get("tasks", []) if isinstance(t, dict)) and all(
        m.get("id") not in message_ids
        for m in state_after.get("messages", []) if isinstance(m, dict))
    checks["topLevelKeysPreserved"] = (
        set(state_after.keys()) == set(state.keys()))
    checks["otherTopLevelSectionsUnchanged"] = all(
        state_after.get(k) == state.get(k)
        for k in state.keys() if k not in ("tasks", "messages"))
    ok2, detail2 = verify_export(manifest_dir)
    checks["manifestStillVerifies"] = ok2
    report["countsAfter"] = counts_after
    report["sourceSha256After"] = sha256_file(source_path)
    report["ok"] = all(checks.values())
    if not report["ok"]:
        report["error"] = ("post-apply checks failed; source was already "
                           "rewritten -- restore from backup %s and "
                           "investigate before restarting the service"
                           % backup_path)
        raise RuntimeError(report["error"])
    report_path = os.path.join(manifest_dir, APPLY_REPORT)
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, sort_keys=True, indent=2)
    report["reportFile"] = APPLY_REPORT
    return report


def do_rollback(source_path, backup_path, now, dry_run):
    """Restore the source file byte-for-byte from a backup made by
    --apply / --migrate. Returns a report dict."""
    with open(backup_path, "rb") as f:
        backup_bytes = f.read()
    backup_sha = sha256_bytes(backup_bytes)
    try:
        backup_state = json.loads(backup_bytes.decode("utf-8"))
        backup_ok = isinstance(backup_state, dict)
    except (ValueError, UnicodeDecodeError):
        backup_ok = False
    if not backup_ok:
        raise ValueError("backup %s is not a valid GhostBus state object; "
                         "refusing to restore" % backup_path)
    source_sha_before = sha256_file(source_path) \
        if os.path.exists(source_path) else None
    report = {
        "tool": TOOL, "version": VERSION, "operation": "rollback",
        "generatedAt": now.isoformat().replace("+00:00", "Z"),
        "sourceFile": os.path.basename(source_path),
        "sourceSha256Before": source_sha_before,
        "backupFile": backup_path,
        "backupSha256": backup_sha,
        "dryRun": dry_run,
        "countsBefore": _counts(backup_state),
    }
    if dry_run:
        report["note"] = ("dry-run: source file untouched; rollback "
                          "would restore %d tasks / %d messages / %d "
                          "events / %d files from the backup"
                          % (report["countsBefore"]["tasks"],
                             report["countsBefore"]["messages"],
                             report["countsBefore"]["events"],
                             report["countsBefore"]["files"]))
        return report
    _atomic_write_bytes(source_path, backup_bytes)
    source_sha_after = sha256_file(source_path)
    report["sourceSha256After"] = source_sha_after
    report["byteIdentical"] = source_sha_after == backup_sha
    report["ok"] = report["byteIdentical"]
    if not report["ok"]:
        raise RuntimeError("rollback wrote %s but sha256 %s != backup %s"
                           % (source_path, source_sha_after, backup_sha))
    return report


def _sidecar_name(path, sha):
    """Stable, collision-free sidecar filename for a workspace path:
    first 16 hex of sha256(path) + sanitised basename."""
    base = os.path.basename(path) or "file"
    base = re.sub(r"[^A-Za-z0-9_.\-]+", "_", base)
    return "%s_%s" % (hashlib.sha256(path.encode("utf-8")).hexdigest()[:16],
                      base)


def plan_migration(state, threshold):
    """Return (candidates, skipped) for the files section.

    candidates: [{path, text, bytes, sha256, sidecar}] with text larger
    than threshold. skipped: [{path, reason}] for entries that are not
    plain large text (already migrated, small, missing text, damaged).
    Pure function; writes nothing."""
    files, _ = _section_dict(state, "files")
    candidates, skipped = [], []
    for path, entry in files.items():
        if not isinstance(entry, dict):
            skipped.append({"path": path, "reason": "not an object"})
            continue
        if isinstance(entry.get("ref"), str):
            skipped.append({"path": path, "reason": "already migrated"})
            continue
        text = entry.get("text")
        if not isinstance(text, str):
            skipped.append({"path": path, "reason": "no text field"})
            continue
        nbytes = len(text.encode("utf-8"))
        if nbytes <= threshold:
            skipped.append({"path": path, "reason": "under threshold",
                            "bytes": nbytes})
            continue
        raw = text.encode("utf-8")
        candidates.append({"path": path, "text": text, "bytes": nbytes,
                           "sha256": sha256_bytes(raw),
                           "sidecar": _sidecar_name(path,
                                                    sha256_bytes(raw))})
    candidates.sort(key=lambda c: c["path"])
    skipped.sort(key=lambda s: s["path"])
    return candidates, skipped


def _load_migrate_manifest(sidecar_dir):
    p = os.path.join(sidecar_dir, MIGRATE_MANIFEST)
    if not os.path.exists(p):
        return {"format": "ghostbus-migrate-manifest", "version": 1,
                "entries": {}, "restored": {}}
    with open(p, "rb") as f:
        return json.loads(f.read().decode("utf-8"))


def _save_migrate_manifest(sidecar_dir, manifest):
    p = os.path.join(sidecar_dir, MIGRATE_MANIFEST)
    with open(p, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, sort_keys=True, indent=2)


def do_migrate(state, source_path, source_sha_before, sidecar_dir,
               threshold, backup_dir, now, apply, dry_run):
    """Move large files[] texts to sidecar files, leaving reference
    records. Default is a dry-run report; pass apply=True to write.
    Returns a report dict."""
    candidates, skipped = plan_migration(state, threshold)
    counts_before = _counts(state)
    report = {
        "tool": TOOL, "version": VERSION, "operation": "migrate",
        "generatedAt": now.isoformat().replace("+00:00", "Z"),
        "sourceFile": os.path.basename(source_path),
        "sourceSha256Before": source_sha_before,
        "sidecarDir": sidecar_dir,
        "thresholdBytes": threshold,
        "dryRun": dry_run or not apply,
        "countsBefore": counts_before,
        "candidates": [{"path": c["path"], "bytes": c["bytes"],
                        "sha256": c["sha256"], "sidecar": c["sidecar"]}
                       for c in candidates],
        "bytesToMove": sum(c["bytes"] for c in candidates),
        "skippedCount": len(skipped),
    }
    if dry_run or not apply:
        report["note"] = ("dry-run: nothing written; re-run with --apply "
                          "to perform the migration")
        return report

    # --- real migrate: backup, write sidecars, verify, rewrite, re-check
    backup_path, backup_sha = _make_backup(
        source_path, source_sha_before, backup_dir, now)
    report["backup"] = {"file": backup_path, "sha256": backup_sha}
    os.makedirs(sidecar_dir, exist_ok=True)
    migrate_manifest = _load_migrate_manifest(sidecar_dir)
    written = []
    for c in candidates:
        sidecar_path = os.path.join(sidecar_dir, c["sidecar"])
        raw = c["text"].encode("utf-8")
        if os.path.exists(sidecar_path):
            existing_sha = sha256_file(sidecar_path)
            if existing_sha != c["sha256"]:
                raise RuntimeError(
                    "sidecar %s already exists with different content "
                    "(expected sha256 %s, found %s); refusing to migrate "
                    "%s" % (sidecar_path, c["sha256"], existing_sha,
                            c["path"]))
            written.append({"path": c["path"], "sidecar": c["sidecar"],
                            "reused": True})
            continue
        with open(sidecar_path, "wb") as f:
            f.write(raw)
        if sha256_file(sidecar_path) != c["sha256"]:
            raise RuntimeError("sidecar write verification failed for %s"
                               % sidecar_path)
        written.append({"path": c["path"], "sidecar": c["sidecar"],
                        "reused": False})
        migrate_manifest["entries"][c["path"]] = {
            "sidecar": c["sidecar"], "sha256": c["sha256"],
            "bytes": c["bytes"],
            "migratedAt": now.isoformat().replace("+00:00", "Z")}

    new_state = dict(state)
    new_files = dict(state.get("files") or {})
    for c in candidates:
        entry = dict(new_files[c["path"]])
        entry.pop("text", None)
        entry["ref"] = c["sidecar"]
        entry["sha256"] = c["sha256"]
        entry["bytes"] = c["bytes"]
        entry["migratedAt"] = now.isoformat().replace("+00:00", "Z")
        new_files[c["path"]] = entry
    new_state["files"] = new_files
    _atomic_write_bytes(source_path, _dump_state(new_state))
    _save_migrate_manifest(sidecar_dir, migrate_manifest)

    # --- post-write checks on the re-read file ---
    state_after, _raw = load_state(source_path)
    files_after, _ = _section_dict(state_after, "files")
    checks = {}
    checks["countsUnchanged"] = _counts(state_after) == counts_before
    per_item = []
    for c in candidates:
        entry = files_after.get(c["path"])
        item_ok = (isinstance(entry, dict)
                   and entry.get("ref") == c["sidecar"]
                   and entry.get("sha256") == c["sha256"]
                   and entry.get("bytes") == c["bytes"]
                   and "text" not in entry)
        sidecar_path = os.path.join(sidecar_dir, c["sidecar"])
        item_ok = item_ok and os.path.exists(sidecar_path) and \
            sha256_file(sidecar_path) == c["sha256"]
        per_item.append({"path": c["path"], "ok": item_ok})
    checks["allRefsResolveWithMatchingSha256"] = \
        all(i["ok"] for i in per_item)
    checks["nonCandidatesUnchanged"] = all(
        files_after.get(s["path"]) == (state.get("files") or {}).get(s["path"])
        for s in skipped)
    checks["topLevelKeysPreserved"] = (
        set(state_after.keys()) == set(state.keys()))
    checks["otherTopLevelSectionsUnchanged"] = all(
        state_after.get(k) == state.get(k)
        for k in state.keys() if k != "files")
    report["written"] = written
    report["checks"] = checks
    report["perItem"] = per_item
    report["countsAfter"] = _counts(state_after)
    report["sourceSha256After"] = sha256_file(source_path)
    report["ok"] = all(checks.values())
    if not report["ok"]:
        report["error"] = ("post-migrate checks failed; source was "
                           "already rewritten -- restore from backup %s "
                           "and investigate" % backup_path)
        raise RuntimeError(report["error"])
    return report


def plan_migrate_back(state, sidecar_dir):
    """Return (restorable, problems) for reference records in files[].

    restorable: [{path, ref, sha256, bytes, sidecarPath, text}].
    problems: [{path, problem}] for refs whose sidecar is missing,
    unreadable, or whose sha256 does not match the stored hash."""
    files, _ = _section_dict(state, "files")
    restorable, problems = [], []
    for path in sorted(files):
        entry = files[path]
        if not isinstance(entry, dict) or not isinstance(entry.get("ref"), str):
            continue
        sidecar_path = os.path.join(sidecar_dir, entry["ref"])
        try:
            with open(sidecar_path, "rb") as f:
                raw = f.read()
        except OSError as e:
            problems.append({"path": path, "problem": "sidecar unreadable: %s" % e})
            continue
        if sha256_bytes(raw) != entry.get("sha256"):
            problems.append({"path": path,
                             "problem": "sidecar sha256 mismatch: stored %s, "
                                        "file %s" % (entry.get("sha256"),
                                                     sha256_bytes(raw))})
            continue
        if len(raw) != entry.get("bytes"):
            problems.append({"path": path,
                             "problem": "sidecar byte size mismatch: stored %s, "
                                        "file %s" % (entry.get("bytes"), len(raw))})
            continue
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError as e:
            problems.append({"path": path,
                             "problem": "sidecar is not valid UTF-8: %s" % e})
            continue
        restorable.append({"path": path, "ref": entry["ref"],
                           "sha256": entry.get("sha256"),
                           "bytes": entry.get("bytes"),
                           "sidecarPath": sidecar_path, "text": text})
    return restorable, problems


def do_migrate_back(state, source_path, source_sha_before, sidecar_dir,
                    backup_dir, now, apply, dry_run):
    """Restore migrated reference records from their sidecar files.
    Default is a dry-run report; pass apply=True to write. After a
    successful restore the sidecar files are removed (the text is back
    in the source file) and the migrate manifest records the restore.
    Returns a report dict."""
    restorable, problems = plan_migrate_back(state, sidecar_dir)
    counts_before = _counts(state)
    report = {
        "tool": TOOL, "version": VERSION, "operation": "migrate-back",
        "generatedAt": now.isoformat().replace("+00:00", "Z"),
        "sourceFile": os.path.basename(source_path),
        "sourceSha256Before": source_sha_before,
        "sidecarDir": sidecar_dir,
        "dryRun": dry_run or not apply,
        "countsBefore": counts_before,
        "restorable": [{"path": r["path"], "bytes": r["bytes"],
                        "sha256": r["sha256"], "sidecar": r["ref"]}
                       for r in restorable],
        "problems": problems,
    }
    if problems:
        report["ok"] = False
        report["error"] = ("refusing migrate-back: %d reference(s) cannot "
                           "be restored safely (see problems)"
                           % len(problems))
        if apply and not dry_run:
            raise RuntimeError(report["error"])
    if dry_run or not apply:
        report["note"] = ("dry-run: nothing written; re-run with --apply "
                          "to perform the restore")
        return report

    backup_path, backup_sha = _make_backup(
        source_path, source_sha_before, backup_dir, now)
    report["backup"] = {"file": backup_path, "sha256": backup_sha}

    new_state = dict(state)
    new_files = dict(state.get("files") or {})
    for r in restorable:
        entry = dict(new_files[r["path"]])
        entry.pop("ref", None)
        entry.pop("sha256", None)
        entry.pop("bytes", None)
        entry.pop("migratedAt", None)
        entry["text"] = r["text"]
        new_files[r["path"]] = entry
    new_state["files"] = new_files
    _atomic_write_bytes(source_path, _dump_state(new_state))

    # Re-read and verify each restored text hashes to the stored sha256,
    # then remove the sidecar files that were restored.
    state_after, _raw = load_state(source_path)
    files_after, _ = _section_dict(state_after, "files")
    per_item = []
    for r in restorable:
        entry = files_after.get(r["path"])
        item_ok = (isinstance(entry, dict)
                   and isinstance(entry.get("text"), str)
                   and sha256_bytes(entry["text"].encode("utf-8")) == r["sha256"]
                   and "ref" not in entry)
        per_item.append({"path": r["path"], "ok": item_ok})
    checks = {
        "countsUnchanged": _counts(state_after) == counts_before,
        "allRestoredTextsMatchStoredSha256": all(i["ok"] for i in per_item),
        "topLevelKeysPreserved": set(state_after.keys()) == set(state.keys()),
        "otherTopLevelSectionsUnchanged": all(
            state_after.get(k) == state.get(k)
            for k in state.keys() if k != "files"),
    }
    report["perItem"] = per_item
    report["checks"] = checks
    report["countsAfter"] = _counts(state_after)
    report["sourceSha256After"] = sha256_file(source_path)
    report["ok"] = all(checks.values())
    if not report["ok"]:
        report["error"] = ("post-restore checks failed; source was already "
                           "rewritten -- restore from backup %s and "
                           "investigate" % backup_path)
        raise RuntimeError(report["error"])
    removed = []
    migrate_manifest = _load_migrate_manifest(sidecar_dir)
    for r in restorable:
        try:
            os.unlink(r["sidecarPath"])
            removed.append(r["ref"])
        except OSError as e:
            report.setdefault("sidecarRemovalProblems", []).append(
                "%s: %s" % (r["ref"], e))
        entry = migrate_manifest.get("entries", {}).pop(r["path"], None)
        if entry is not None:
            migrate_manifest.setdefault("restored", {})[r["path"]] = dict(
                entry, restoredAt=now.isoformat().replace("+00:00", "Z"))
    _save_migrate_manifest(sidecar_dir, migrate_manifest)
    report["sidecarsRemoved"] = removed
    return report


def _parse_now(text):
    ts = parse_ts(text)
    if ts is None:
        raise ValueError("cannot parse --now value: %r" % text)
    return ts


def main(argv=None):
    ap = argparse.ArgumentParser(
        prog="archive-cold-data.py",
        description="GhostBus cold-data archive: dry-run inventory, "
                    "monthly export, manifest apply (delete), rollback, "
                    "and large-file migration. --dry-run reports without "
                    "writing; --migrate/--migrate-back also default to a "
                    "dry-run report unless --apply is given.")
    ap.add_argument("--input", help="ghostbus-data.json snapshot to read")
    ap.add_argument("--dry-run", action="store_true",
                    help="report only; write nothing (for --apply/--rollback/"
                         "--migrate/--migrate-back it is the plan preview; "
                         "alone it is the #631 inventory)")
    ap.add_argument("--export", action="store_true",
                    help="write monthly archive files + manifest")
    ap.add_argument("--verify", action="store_true",
                    help="verify a previous --export in --out-dir")
    ap.add_argument("--apply", action="store_true",
                    help="delete manifest-listed records from --input "
                         "(needs --manifest-dir; backups first)")
    ap.add_argument("--rollback", action="store_true",
                    help="restore --input byte-for-byte from --backup")
    ap.add_argument("--migrate", action="store_true",
                    help="move files[] texts over --threshold out of "
                         "--input into --sidecar-dir (dry-run unless "
                         "--apply)")
    ap.add_argument("--migrate-back", action="store_true",
                    help="restore migrated references from --sidecar-dir "
                         "into --input (dry-run unless --apply)")
    ap.add_argument("--out-dir", help="directory for --export / --verify")
    ap.add_argument("--manifest-dir",
                    help="directory holding the manifest + archives for "
                         "--apply")
    ap.add_argument("--backup", help="backup file to restore for --rollback")
    ap.add_argument("--backup-dir",
                    help="directory for pre-write backups (default: the "
                         "input file's directory)")
    ap.add_argument("--sidecar-dir",
                    help="directory for migrated file texts "
                         "(--migrate / --migrate-back)")
    ap.add_argument("--threshold", type=int,
                    default=DEFAULT_MIGRATE_THRESHOLD,
                    help="migrate files[] texts larger than this many "
                         "UTF-8 bytes (default %(default)s)")
    ap.add_argument("--days", type=int, default=DEFAULT_DAYS,
                    help="archive records older than this many days (default %(default)s)")
    ap.add_argument("--now", help="pin 'now' as ISO-8601 (tests/repro runs)")
    ap.add_argument("--force", action="store_true",
                    help="allow overwriting existing archive/manifest files")
    args = ap.parse_args(argv)

    modes = sum([args.export, args.verify, args.rollback,
                 args.migrate, args.migrate_back])
    if modes > 1:
        ap.error("exactly one of --export, --verify, --rollback, "
                 "--migrate, --migrate-back is allowed "
                 "(--dry-run alone is the inventory)")
    if args.apply and args.export:
        ap.error("--apply cannot be combined with --export")
    if args.apply and args.verify:
        ap.error("--apply cannot be combined with --verify")
    if args.apply and args.rollback:
        ap.error("--apply cannot be combined with --rollback")
    # --apply is a mode on its own (archive-apply), and the execute
    # confirmation for --migrate / --migrate-back (both default to a
    # dry-run report without it).
    apply_mode = args.apply and modes == 0
    if args.days < 0:
        ap.error("--days must be >= 0")
    if args.threshold < 0:
        ap.error("--threshold must be >= 0")

    now = _parse_now(args.now) if args.now else datetime.now(timezone.utc)

    if args.verify:
        if not args.out_dir:
            ap.error("--verify needs --out-dir")
        try:
            ok, detail = verify_export(args.out_dir)
        except (OSError, ValueError, KeyError) as e:
            print("verify failed: %s" % e, file=sys.stderr)
            return 1
        print(json.dumps(detail, ensure_ascii=False, sort_keys=True, indent=2))
        return 0 if ok else 1

    if not args.input:
        ap.error("this mode needs --input")
    if apply_mode and not args.manifest_dir:
        ap.error("--apply needs --manifest-dir")
    if args.rollback and not args.backup:
        ap.error("--rollback needs --backup")
    if (args.migrate or args.migrate_back) and not args.sidecar_dir:
        ap.error("--migrate / --migrate-back need --sidecar-dir")
    if args.export and not args.out_dir:
        ap.error("--export needs --out-dir")

    try:
        state, _raw = load_state(args.input)
    except (OSError, ValueError, UnicodeDecodeError) as e:
        print("cannot read input: %s" % e, file=sys.stderr)
        return 1
    backup_dir = args.backup_dir or os.path.dirname(
        os.path.abspath(args.input))

    # #631 inventory (no other mode): --dry-run alone.
    if modes == 0 and not apply_mode:
        if not args.dry_run:
            ap.error("one of --dry-run, --export, --verify, --apply, "
                     "--rollback, --migrate, --migrate-back is required")
        report = analyse(state, now, args.days)
        report["input"] = os.path.basename(args.input)
        report["inputSha256"] = sha256_file(args.input)
        print(json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2))
        return 0

    if args.export:
        source_sha_before = sha256_file(args.input)
        try:
            manifest = do_export(state, args.input, source_sha_before,
                                 args.out_dir, now, args.days, args.force)
        except FileExistsError as e:
            print("export refused: %s" % e, file=sys.stderr)
            return 1
        except (OSError, RuntimeError) as e:
            print("export failed: %s" % e, file=sys.stderr)
            return 1
        print(json.dumps(manifest, ensure_ascii=False, sort_keys=True, indent=2))
        return 0

    source_sha_before = sha256_file(args.input)
    try:
        if apply_mode:
            report = do_apply(state, args.input, source_sha_before,
                              args.manifest_dir, backup_dir, now,
                              args.dry_run)
        elif args.rollback:
            report = do_rollback(args.input, args.backup, now, args.dry_run)
        elif args.migrate:
            report = do_migrate(state, args.input, source_sha_before,
                                args.sidecar_dir, args.threshold,
                                backup_dir, now, apply=args.apply,
                                dry_run=args.dry_run)
        elif args.migrate_back:
            report = do_migrate_back(state, args.input, source_sha_before,
                                     args.sidecar_dir, backup_dir, now,
                                     apply=args.apply,
                                     dry_run=args.dry_run)
        else:  # pragma: no cover - modes counting guards this
            ap.error("unknown mode")
    except (OSError, ValueError, RuntimeError, FileExistsError) as e:
        op = ("apply" if apply_mode else
              "rollback" if args.rollback else
              "migrate" if args.migrate else "migrate-back")
        print("%s failed: %s" % (op, e), file=sys.stderr)
        return 1
    print(json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2))
    return 0 if report.get("ok", True) else 1


if __name__ == "__main__":
    sys.exit(main())
