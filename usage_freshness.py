#!/usr/bin/env python3
"""usage_freshness.py - check whether console usage reports are stale.

Reads a usage.json file (path argument, default console/usage.json),
parses each member's ``asof`` (format like
``2026-11-30 11:07 任务 15 回报`` - only the leading date-time is used,
interpreted in Asia/Tokyo), computes the age in hours from now, and
marks members stale when the age is over 24 hours.

Output (stdout) is JSON::

    {"now": "<ISO 8601, Asia/Tokyo>",
     "members": [{"name": ..., "asof": ..., "age_hours": ...,
                  "stale": ...}, ...],
     "stale_members": ["<name>", ...]}

``age_hours`` is null and ``stale`` is true when ``asof`` cannot be
parsed (fail safe). An empty member list yields empty lists.

Accepted usage.json shapes (all equivalent):
  {"members": [{"name": "worker-01", "asof": "..."}, ...]}
  {"members": {"worker-01": {"asof": "..."}, ...}}
  {"worker-01": {"asof": "..."}, "worker-02": {"asof": "..."}}
  [{"name": "worker-01", "asof": "..."}, ...]

Exit codes: 0 ok; 2 the usage file cannot be read or is not valid JSON.
Pure Python standard library, no secrets.
"""
import json
import re
import sys
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Asia/Tokyo")
# 过期线 1 小时依据（主人 2026-12-15 令）：用量每 30 分钟更新、
# 超 1 小时过期；24 小时口径作废，旧值不许当现状。
STALE_HOURS = 1

_ASOF_RE = re.compile(
    r"(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?"
)

_ASOF_KEYS = ("asof", "as_of", "last_report", "reported_at", "updated_at")


def parse_asof(value):
    """Parse the leading ``YYYY-MM-DD HH:MM`` of an asof string.

    Returns an aware datetime in Asia/Tokyo, or None when the value
    has no parseable leading date-time.
    """
    if not isinstance(value, str):
        return None
    m = _ASOF_RE.search(value)
    if not m:
        return None
    year, month, day, hour, minute, second = m.groups()
    try:
        return datetime(
            int(year), int(month), int(day), int(hour), int(minute),
            int(second or 0), tzinfo=TZ,
        )
    except ValueError:
        return None


def normalize_members(data):
    """Normalize any accepted usage.json shape to [(name, asof), ...]."""
    if isinstance(data, list):
        items = data
    elif isinstance(data, dict) and "members" in data:
        members = data["members"]
        if isinstance(members, dict):
            return [(name, _asof_of(entry)) for name, entry in members.items()]
        items = members if isinstance(members, list) else []
    elif isinstance(data, dict):
        return [(name, _asof_of(entry)) for name, entry in data.items()]
    else:
        return []
    out = []
    for entry in items:
        if not isinstance(entry, dict):
            continue
        name = (
            entry.get("name") or entry.get("member") or entry.get("agent")
            or entry.get("id") or ""
        )
        out.append((str(name), _asof_of(entry)))
    return out


def _asof_of(entry):
    if isinstance(entry, dict):
        for key in _ASOF_KEYS:
            if key in entry:
                return entry[key]
        return None
    if isinstance(entry, str):
        return entry
    return None


def check_members(members, now=None):
    """Return the freshness report for [(name, asof), ...] at ``now``.

    ``now`` defaults to the current time in Asia/Tokyo. A member is
    stale iff its age is strictly over STALE_HOURS; exactly 1 hour
    is not stale. Unparseable asof is stale (fail safe).
    """
    now = now or datetime.now(TZ)
    out_members = []
    stale_members = []
    for name, asof in members:
        parsed = parse_asof(asof)
        if parsed is None:
            age_hours = None
            stale = True
        else:
            age_seconds = (now - parsed).total_seconds()
            age_hours = round(age_seconds / 3600, 2)
            stale = age_seconds > STALE_HOURS * 3600
        out_members.append(
            {"name": name, "asof": asof, "age_hours": age_hours,
             "stale": stale}
        )
        if stale:
            stale_members.append(name)
    return {
        "now": now.isoformat(),
        "members": out_members,
        "stale_members": stale_members,
    }


def load_report(path, now=None):
    """Read ``path`` and build the freshness report.

    Raises OSError / json.JSONDecodeError when the file cannot be
    read or parsed; the caller maps that to exit code 2.
    """
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    return check_members(normalize_members(data), now=now)


def main(argv):
    path = argv[1] if len(argv) > 1 else "console/usage.json"
    try:
        report = load_report(path)
    except (OSError, json.JSONDecodeError, UnicodeDecodeError) as e:
        print(f"usage_freshness: cannot read {path}: {e}", file=sys.stderr)
        return 2
    print(json.dumps(report, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
