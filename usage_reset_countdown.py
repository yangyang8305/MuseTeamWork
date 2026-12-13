#!/usr/bin/env python3
"""Usage reset countdown list (task #1086). Read-only, stdlib only.

Usage: usage_reset_countdown.py --from-json <path> [--json]
       [--now <ISO-8601 with timezone>]

For each member in usage.json ``members`` prints name, week_pct, reset,
hours until reset (one decimal; negative = overdue), and the age in
hours of the member's ``asof`` stamp. ``reset`` looks like
``2026-12-13 14:06 JST`` (Asia/Tokyo); ``asof`` is free text whose
leading ``YYYY-MM-DD HH:MM`` is taken, also Asia/Tokyo. An unparseable
reset/asof is reported as ``unknown`` instead of crashing.
Exit codes: 0 normal, 2 bad input / missing file / bad --now.
"""
import argparse
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from zoneinfo import ZoneInfo

TOKYO = ZoneInfo("Asia/Tokyo")
RESET_RE = re.compile(
    r"^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)\s*"
    r"(JST|UTC|GMT|[+-]\d{2}:?\d{2})?$")
ASOF_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)")


def _tz(token):
    if token in (None, "", "JST"):
        return TOKYO
    if token in ("UTC", "GMT"):
        return timezone.utc
    sign = 1 if token[0] == "+" else -1
    digits = token[1:].replace(":", "")
    return timezone(sign * timedelta(hours=int(digits[:2]),
                                      minutes=int(digits[2:])))


def parse_reset(value):
    """Return aware datetime for a reset string, or None if unknown."""
    if not isinstance(value, str):
        return None
    m = RESET_RE.match(value.strip())
    if not m:
        return None
    fmt = "%Y-%m-%d %H:%M:%S" if m.group(2).count(":") == 2 \
        else "%Y-%m-%d %H:%M"
    try:
        naive = datetime.strptime(m.group(1) + " " + m.group(2), fmt)
    except ValueError:
        return None
    return naive.replace(tzinfo=_tz(m.group(3)))


def parse_asof(value):
    """Return aware datetime from asof's leading stamp, or None."""
    if not isinstance(value, str):
        return None
    m = ASOF_RE.match(value.strip())
    if not m:
        return None
    fmt = "%Y-%m-%d %H:%M:%S" if m.group(2).count(":") == 2 \
        else "%Y-%m-%d %H:%M"
    try:
        naive = datetime.strptime(m.group(1) + " " + m.group(2), fmt)
    except ValueError:
        return None
    return naive.replace(tzinfo=TOKYO)


def _hours(delta):
    """Timedelta -> hours rounded to one decimal, -0.0 normalised."""
    value = float((Decimal(delta.total_seconds()) / 3600).quantize(
        Decimal("0.1"), rounding=ROUND_HALF_UP))
    return 0.0 if value == 0 else value


def build_rows(members, now):
    rows = []
    for member in members:
        if not isinstance(member, dict):
            member = {}
        reset_dt = parse_reset(member.get("reset"))
        asof_dt = parse_asof(member.get("asof"))
        if reset_dt is None:
            hours, status = None, "unknown"
        else:
            hours = _hours(reset_dt - now)
            status = "overdue" if reset_dt < now else "pending"
        rows.append({
            "name": member.get("name"),
            "week_pct": member.get("week_pct"),
            "reset": member.get("reset"),
            "hours_to_reset": hours,
            "status": status,
            "overdue": status == "overdue",
            "asof": member.get("asof"),
            "asof_age_hours": _hours(now - asof_dt) if asof_dt else None,
        })
    return rows


def _fmt(value):
    return "unknown" if value is None else f"{value:.1f}"


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="List hours until each member's usage reset.")
    parser.add_argument("--from-json", required=True,
                        help="path to usage.json")
    parser.add_argument("--json", action="store_true",
                        help="machine-readable JSON output")
    parser.add_argument("--now", default=None,
                        help="ISO-8601 timestamp with timezone "
                             "(default: current time)")
    args = parser.parse_args(argv)

    if args.now:
        try:
            now = datetime.fromisoformat(
                args.now.replace("Z", "+00:00"))
        except ValueError:
            print(f"error: bad --now: {args.now}", file=sys.stderr)
            return 2
        if now.tzinfo is None:
            print("error: --now must carry a timezone", file=sys.stderr)
            return 2
    else:
        now = datetime.now(timezone.utc)

    try:
        with open(args.from_json, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError) as exc:
        print(f"error: cannot read {args.from_json}: {exc}",
              file=sys.stderr)
        return 2
    if not isinstance(data, dict) \
            or not isinstance(data.get("members"), list):
        print("error: input must be an object with a members list",
              file=sys.stderr)
        return 2

    rows = build_rows(data["members"], now)
    if args.json:
        print(json.dumps({"now": now.isoformat(), "members": rows},
                         ensure_ascii=False, indent=2))
    else:
        for row in rows:
            line = (f"{row['name']} week_pct={row['week_pct']} "
                    f"reset={row['reset']} "
                    f"hours_to_reset={_fmt(row['hours_to_reset'])}")
            if row["status"] != "pending":
                line += f" {row['status']}"
            line += (f" asof={row['asof']} "
                     f"asof_age_hours={_fmt(row['asof_age_hours'])}")
            print(line)
    return 0


if __name__ == "__main__":
    sys.exit(main())
