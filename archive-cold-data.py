#!/usr/bin/env python3
"""GhostBus cold-data archive tool (task #631, dry-run / export only).

Reads a ghostbus-data.json snapshot and, WITHOUT ever modifying it:

  --dry-run   print a per-section, per-age-bucket archive inventory
              (entry counts + bytes). Writes no files.
  --export    write terminal tasks (done/cancelled) and messages older
              than N days (default 30) into monthly archive files
              (ghostbus-archive-YYYY-MM.json) in a given directory, plus
              a manifest (ghostbus-archive-manifest.json) with the
              archived entry id lists and sha256 of each archive file.
              The source file is never modified and never deleted from:
              deletion is a separate, later, two-step operation.
  --verify    re-check a previous --export: re-hash every archive file
              listed in the manifest and confirm the id lists match the
              archive contents.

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
  * top-level keys of the real file include workspace, seq, msgSeq,
              taskSeq, agents, messages, tasks, files, context, events
              (plus _journalGen in JournalStore snapshots). This tool
              only reads the file, so it cannot corrupt it (#560 lesson).

Usage:
  python3 archive-cold-data.py --input ghostbus-data.json --dry-run [--days N]
  python3 archive-cold-data.py --input ghostbus-data.json --export --out-dir DIR [--days N] [--force]
  python3 archive-cold-data.py --verify --out-dir DIR
  [--now ISO-8601] pins "now" (for tests / reproducible runs).

Exit codes: 0 ok, 1 operational failure, 2 usage error.
Stdlib only.
"""

import argparse
import hashlib
import json
import os
import sys
from datetime import datetime, timezone

TOOL = "archive-cold-data"
VERSION = 1
DEFAULT_DAYS = 30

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


def _parse_now(text):
    ts = parse_ts(text)
    if ts is None:
        raise ValueError("cannot parse --now value: %r" % text)
    return ts


def main(argv=None):
    ap = argparse.ArgumentParser(
        prog="archive-cold-data.py",
        description="GhostBus cold-data archive: dry-run inventory and "
                    "monthly export. Never modifies the source file.")
    ap.add_argument("--input", help="ghostbus-data.json snapshot to read")
    ap.add_argument("--dry-run", action="store_true",
                    help="print per-section age-bucket inventory; write nothing")
    ap.add_argument("--export", action="store_true",
                    help="write monthly archive files + manifest")
    ap.add_argument("--verify", action="store_true",
                    help="verify a previous --export in --out-dir")
    ap.add_argument("--out-dir", help="directory for --export / --verify")
    ap.add_argument("--days", type=int, default=DEFAULT_DAYS,
                    help="archive records older than this many days (default %(default)s)")
    ap.add_argument("--now", help="pin 'now' as ISO-8601 (tests/repro runs)")
    ap.add_argument("--force", action="store_true",
                    help="allow overwriting existing archive/manifest files")
    args = ap.parse_args(argv)

    modes = sum([args.dry_run, args.export, args.verify])
    if modes != 1:
        ap.error("exactly one of --dry-run, --export, --verify is required")
    if args.days < 0:
        ap.error("--days must be >= 0")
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
        ap.error("--dry-run/--export need --input")
    if args.export and not args.out_dir:
        ap.error("--export needs --out-dir")

    now = _parse_now(args.now) if args.now else datetime.now(timezone.utc)
    try:
        state, _raw = load_state(args.input)
    except (OSError, ValueError, UnicodeDecodeError) as e:
        print("cannot read input: %s" % e, file=sys.stderr)
        return 1

    if args.dry_run:
        report = analyse(state, now, args.days)
        report["input"] = os.path.basename(args.input)
        report["inputSha256"] = sha256_file(args.input)
        print(json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2))
        return 0

    # --export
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


if __name__ == "__main__":
    sys.exit(main())
