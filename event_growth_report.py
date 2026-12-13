#!/usr/bin/env python3
"""event_growth_report.py - daily growth report for a GhostBus event export.

Read-only: reads a local JSON export, never writes to the relay.

Usage:
    event_growth_report.py --from-json <export.json> [--json]

Input shape: a JSON array of events, or {"events": [...]}.  Each event has
``seq`` (number), ``at`` or ``ts`` (ISO-8601 string or epoch seconds/ms) and
``type`` (string).  Events with a missing or unparseable ``at``/``ts`` are
counted as ``undated`` instead of being dropped; a missing/non-string
``type`` is bucketed as ``(unknown)``.

Days are Asia/Tokyo natural days.  ``coverage_days`` is the inclusive
calendar span from the first to the last dated day (zero-event days inside
the span are listed with count 0); ``daily_avg`` is dated events divided by
coverage days, rounded to one decimal.  Type rankings sort by count
descending, then name ascending, top 5.

Exit codes: 0 normal, 2 bad input (file missing, bad JSON, wrong shape,
non-numeric seq).
"""
import argparse
import json
import math
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

TOKYO = ZoneInfo("Asia/Tokyo")
UNKNOWN_TYPE = "(unknown)"


class BadInput(Exception):
    pass


def load_events(path):
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except FileNotFoundError:
        raise BadInput(f"file not found: {path}")
    except OSError as e:
        raise BadInput(f"cannot read {path}: {e.strerror or e}")
    except json.JSONDecodeError as e:
        raise BadInput(f"bad JSON in {path}: {e}")
    if isinstance(data, dict):
        if "events" not in data:
            raise BadInput("object input must have an 'events' array")
        data = data["events"]
    if not isinstance(data, list):
        raise BadInput("input must be an array or {\"events\": [...]}")
    for i, ev in enumerate(data):
        if not isinstance(ev, dict):
            raise BadInput(f"event #{i} is not an object")
        seq = ev.get("seq")
        if isinstance(seq, bool) or not isinstance(seq, (int, float)) \
                or not math.isfinite(seq):
            raise BadInput(f"event #{i} has non-numeric seq: {seq!r}")
    return data


def parse_time(ev):
    """Return an aware datetime, or None if at/ts is missing/unparseable."""
    raw = ev.get("at", ev.get("ts"))
    if raw is None:
        raw = ev.get("ts")
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, (int, float)):
        if not math.isfinite(raw):
            return None
        seconds = raw / 1000.0 if abs(raw) >= 1e12 else float(raw)
        try:
            return datetime.fromtimestamp(seconds, tz=timezone.utc)
        except (OverflowError, OSError, ValueError):
            return None
    if not isinstance(raw, str) or not raw.strip():
        return None
    text = raw.strip()
    if text.endswith(("Z", "z")):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    if dt.tzinfo is None:  # naive timestamps are taken as UTC
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def event_type(ev):
    t = ev.get("type")
    return t if isinstance(t, str) and t else UNKNOWN_TYPE


def top_types(counter, limit=5):
    ranked = sorted(counter.items(), key=lambda kv: (-kv[1], kv[0]))
    return [{"type": name, "count": count} for name, count in ranked[:limit]]


def _num(value):
    return int(value) if float(value).is_integer() else value


def build_report(events):
    total = len(events)
    seqs = [ev["seq"] for ev in events]
    per_day = {}          # date -> Counter of types
    overall_types = Counter()
    undated = 0
    for ev in events:
        overall_types[event_type(ev)] += 1
        dt = parse_time(ev)
        if dt is None:
            undated += 1
            continue
        day = dt.astimezone(TOKYO).date()
        per_day.setdefault(day, Counter())[event_type(ev)] += 1
    dated = total - undated
    days = []
    coverage_days = 0
    first_day = last_day = None
    if per_day:
        first_day, last_day = min(per_day), max(per_day)
        coverage_days = (last_day - first_day).days + 1
        for offset in range(coverage_days):
            day = first_day + timedelta(days=offset)
            counter = per_day.get(day, Counter())
            days.append({
                "date": day.isoformat(),
                "count": sum(counter.values()),
                "top_types": top_types(counter),
            })
    return {
        "total": total,
        "dated": dated,
        "undated": undated,
        "seq_min": _num(min(seqs)) if seqs else None,
        "seq_max": _num(max(seqs)) if seqs else None,
        "seq_span": _num(max(seqs) - min(seqs)) if seqs else None,
        "first_day": first_day.isoformat() if first_day else None,
        "last_day": last_day.isoformat() if last_day else None,
        "coverage_days": coverage_days,
        "daily_avg": round(dated / coverage_days, 1) if coverage_days else 0.0,
        "top_types": top_types(overall_types),
        "days": days,
    }


def format_text(report):
    lines = [
        "event growth report (Asia/Tokyo days)",
        f"total: {report['total']}  dated: {report['dated']}  "
        f"undated: {report['undated']}",
        f"seq: min={report['seq_min']} max={report['seq_max']} "
        f"span={report['seq_span']}",
        f"coverage: {report['first_day']}..{report['last_day']} "
        f"({report['coverage_days']} days)  daily_avg: {report['daily_avg']:.1f}",
        "top types: " + (", ".join(
            f"{t['type']}={t['count']}" for t in report["top_types"]) or "-"),
        "per day:",
    ]
    for day in report["days"]:
        tops = ", ".join(f"{t['type']}={t['count']}" for t in day["top_types"])
        lines.append(f"  {day['date']}  {day['count']}"
                     + (f"  [{tops}]" if tops else ""))
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Daily growth report for a GhostBus event export (read-only).")
    parser.add_argument("--from-json", required=True,
                        help="event export JSON: array or {\"events\": [...]}")
    parser.add_argument("--json", action="store_true",
                        help="machine-readable JSON output")
    args = parser.parse_args(argv)
    try:
        events = load_events(args.from_json)
    except BadInput as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    report = build_report(events)
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(format_text(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
