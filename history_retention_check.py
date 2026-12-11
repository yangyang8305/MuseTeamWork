#!/usr/bin/env python3
"""History-data tiered-retention check (standard library only).

Inventories five classes of history files -- relay events, alert history,
audit, usage history, probe logs -- reporting each file's size in bytes,
record count, oldest record time, and a suggested retention in days
(hot data kept in full, cold data summarised only; this script only
reports, it never deletes or rewrites anything).

Exit codes:
    0  every present file is within its suggested retention
    1  no file is over retention, but at least one is missing/unknown
    2  parameter / configuration error
    10 at least one file's oldest record is older than its retention
       (takes precedence over 1)
"""
import argparse
import json
import os
import sys
from datetime import datetime, timezone

CATEGORIES = ("events", "alerts", "audit", "usage", "probe")

DEFAULT_FILENAMES = {
    "events": "events.jsonl",
    "alerts": "alerts.jsonl",
    "audit": "audit.jsonl",
    "usage": "usage.jsonl",
    "probe": "probe.jsonl",
}

# Suggested retention (days). See docs/history-retention.md for rationale.
DEFAULT_RETENTION_DAYS = {
    "events": 90,
    "alerts": 180,
    "audit": 365,
    "usage": 180,
    "probe": 30,
}

TIMESTAMP_FIELDS = ("ts", "at", "createdAt")


class ParamError(Exception):
    pass


def parse_timestamp(value):
    """Return epoch seconds (float) or None if unparseable.

    Accepts ISO-8601 strings (with Z or offset; naive assumed UTC) and
    epoch numbers / numeric strings in seconds or milliseconds.
    """
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return _epoch(value)
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        try:
            return _epoch(float(text))
        except ValueError:
            pass
        iso = text[:-1] + "+00:00" if text.endswith(("Z", "z")) else text
        try:
            dt = datetime.fromisoformat(iso)
        except ValueError:
            return None
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp()
    return None


def _epoch(number):
    # Values beyond ~2286 in seconds are really milliseconds.
    if abs(number) > 1e11:
        return number / 1000.0
    return float(number)


def record_timestamp(record):
    if not isinstance(record, dict):
        return None
    for field in TIMESTAMP_FIELDS:
        if field in record:
            return parse_timestamp(record[field])
    return None


def inspect_file(path):
    """Return (record_count, oldest_epoch_or_None, unknown_records, note)."""
    with open(path, "rb") as fh:
        raw = fh.read()
    if not raw.strip():
        return 0, None, 0, "empty file"
    text = raw.decode("utf-8", errors="replace")
    stripped = text.lstrip()
    records = None
    if stripped.startswith("["):
        try:
            data = json.loads(text)
        except ValueError:
            return None, None, 1, "invalid JSON array"
        if not isinstance(data, list):
            return None, None, 1, "top-level JSON is not an array"
        records = data
    elif stripped.startswith("{"):
        # Either a single JSON object or JSONL; try whole-file first.
        try:
            data = json.loads(text)
            if isinstance(data, dict):
                records = [data]
        except ValueError:
            records = None
    if records is None:
        records = []
        unknown = 0
        oldest = None
        count = 0
        for line in text.splitlines():
            if not line.strip():
                continue
            count += 1
            try:
                record = json.loads(line)
            except ValueError:
                unknown += 1
                continue
            ts = record_timestamp(record)
            if ts is None:
                unknown += 1
            elif oldest is None or ts < oldest:
                oldest = ts
        note = "%d record(s) without a parseable timestamp" % unknown if unknown else ""
        return count, oldest, unknown, note
    unknown = 0
    oldest = None
    for record in records:
        ts = record_timestamp(record)
        if ts is None:
            unknown += 1
        elif oldest is None or ts < oldest:
            oldest = ts
    note = "%d record(s) without a parseable timestamp" % unknown if unknown else ""
    return len(records), oldest, unknown, note


def load_config(path):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except OSError as exc:
        raise ParamError("cannot read config %s: %s" % (path, exc))
    except ValueError as exc:
        raise ParamError("invalid JSON in config %s: %s" % (path, exc))
    if not isinstance(data, dict):
        raise ParamError("config must be a JSON object")
    paths = {}
    retention = {}
    for key, value in data.items():
        if key == "paths":
            if not isinstance(value, dict):
                raise ParamError("config 'paths' must be an object")
            paths.update(value)
        elif key == "retention_days":
            if not isinstance(value, dict):
                raise ParamError("config 'retention_days' must be an object")
            retention.update(value)
        elif key in CATEGORIES:
            paths[key] = value
        else:
            raise ParamError("unknown config key: %s" % key)
    for mapping, label in ((paths, "paths"), (retention, "retention_days")):
        for key in mapping:
            if key not in CATEGORIES:
                raise ParamError("unknown category in config %s: %s" % (label, key))
    return paths, retention


def resolve_retention(category, config_retention, environ):
    env_name = "HISTORY_RETENTION_%s_DAYS" % category.upper()
    if env_name in environ:
        raw = environ[env_name]
        try:
            days = int(raw)
        except (TypeError, ValueError):
            raise ParamError("%s must be an integer, got %r" % (env_name, raw))
        if days < 0:
            raise ParamError("%s must be >= 0" % env_name)
        return days
    if category in config_retention:
        days = config_retention[category]
        if isinstance(days, bool) or not isinstance(days, int) or days < 0:
            raise ParamError(
                "config retention_days.%s must be an integer >= 0" % category)
        return days
    return DEFAULT_RETENTION_DAYS[category]


def check(paths, config_retention, environ, now_epoch):
    results = []
    for category in CATEGORIES:
        path = paths[category]
        retention = resolve_retention(category, config_retention, environ)
        entry = {
            "category": category,
            "path": path,
            "status": None,
            "size_bytes": None,
            "record_count": None,
            "oldest_time": None,
            "oldest_epoch": None,
            "age_days": None,
            "retention_days": retention,
            "unknown_records": 0,
            "note": "",
        }
        if not os.path.isfile(path):
            entry["status"] = "missing"
            entry["note"] = "file not found"
            results.append(entry)
            continue
        entry["size_bytes"] = os.path.getsize(path)
        try:
            count, oldest, unknown, note = inspect_file(path)
        except OSError as exc:
            entry["status"] = "unknown"
            entry["note"] = "cannot read file: %s" % exc
            results.append(entry)
            continue
        entry["record_count"] = count
        entry["unknown_records"] = unknown
        entry["note"] = note
        if oldest is None:
            # Empty file: nothing to retain, that is fine. Non-empty but
            # no parseable timestamp: oldest is unknown.
            entry["status"] = "ok" if count == 0 else "unknown"
            if count:
                entry["note"] = note or "no parseable timestamp"
            results.append(entry)
            continue
        entry["oldest_epoch"] = oldest
        entry["oldest_time"] = datetime.fromtimestamp(
            oldest, tz=timezone.utc).isoformat().replace("+00:00", "Z")
        age_days = (now_epoch - oldest) / 86400.0
        entry["age_days"] = round(age_days, 3)
        entry["status"] = "over" if age_days > retention else "ok"
        results.append(entry)
    return results


def exit_code_for(results):
    statuses = {r["status"] for r in results}
    if "over" in statuses:
        return 10
    if statuses & {"missing", "unknown"}:
        return 1
    return 0


def build_parser():
    parser = argparse.ArgumentParser(
        description="Check tiered-retention age/size of five history files.")
    for category in CATEGORIES:
        parser.add_argument("--%s" % category, metavar="PATH",
                            help="path for %s history (default: %s)"
                                 % (category, DEFAULT_FILENAMES[category]))
    parser.add_argument("--base-dir", default=".",
                        help="directory holding default-named files (default: .)")
    parser.add_argument("--config", metavar="PATH",
                        help='JSON config: {"paths": {...}, "retention_days": {...}}')
    parser.add_argument("--now", metavar="TIME",
                        help="reference time (ISO-8601 or epoch); default: now")
    parser.add_argument("--json", action="store_true",
                        help="emit structured JSON")
    return parser


def main(argv=None, environ=None):
    environ = os.environ if environ is None else environ
    args = build_parser().parse_args(argv)
    try:
        config_paths, config_retention = {}, {}
        if args.config:
            config_paths, config_retention = load_config(args.config)
        paths = {}
        for category in CATEGORIES:
            cli_value = getattr(args, category)
            if cli_value:
                paths[category] = cli_value
            elif category in config_paths:
                if not isinstance(config_paths[category], str):
                    raise ParamError("config path for %s must be a string" % category)
                paths[category] = config_paths[category]
            else:
                paths[category] = os.path.join(args.base_dir,
                                               DEFAULT_FILENAMES[category])
        if args.now is not None:
            now_epoch = parse_timestamp(args.now)
            if now_epoch is None:
                raise ParamError("unparseable --now value: %r" % args.now)
        else:
            now_epoch = datetime.now(tz=timezone.utc).timestamp()
        results = check(paths, config_retention, environ, now_epoch)
    except ParamError as exc:
        print("error: %s" % exc, file=sys.stderr)
        return 2
    code = exit_code_for(results)
    summary = {status: sum(1 for r in results if r["status"] == status)
               for status in ("ok", "over", "missing", "unknown")}
    if args.json:
        payload = {
            "generated_at": datetime.fromtimestamp(
                now_epoch, tz=timezone.utc).isoformat().replace("+00:00", "Z"),
            "exit_code": code,
            "summary": summary,
            "categories": results,
        }
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        for r in results:
            print("%-7s %-8s size=%s records=%s oldest=%s age_days=%s "
                  "retention_days=%d path=%s%s" % (
                      r["category"], r["status"],
                      "-" if r["size_bytes"] is None else r["size_bytes"],
                      "-" if r["record_count"] is None else r["record_count"],
                      r["oldest_time"] or "unknown",
                      "-" if r["age_days"] is None else r["age_days"],
                      r["retention_days"], r["path"],
                      (" note: " + r["note"]) if r["note"] else ""))
        print("summary ok=%d over=%d missing=%d unknown=%d exit=%d" % (
            summary["ok"], summary["over"], summary["missing"],
            summary["unknown"], code))
    return code


if __name__ == "__main__":
    sys.exit(main())
