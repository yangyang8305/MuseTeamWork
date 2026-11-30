#!/usr/bin/env python3
"""usage_history.py - append usage snapshots to a usage.json history.

``record(usage_path, name, week_pct, extra, asof)`` appends one entry::

    {"member": name, "week_pct": week_pct, "extra": extra,
     "asof": asof, "recorded_at": "<ISO 8601, Asia/Tokyo>"}

to the ``history`` array of a usage.json file (a dict; other keys are
preserved untouched).

Rules:

* at most 500 entries are kept; when the cap is exceeded the oldest
  entries are dropped;
* if the newest entry for the same member has identical
  ``member`` + ``week_pct`` + ``asof``, the new record is skipped
  (deduplication only looks at consecutive entries);
* a missing file or invalid JSON raises an error (the CLI exits 2).

CLI::

    python3 usage_history.py record --usage <path> --name <member> \
        --week-pct <number> --extra <text> --asof <text>

prints ``{"appended": true/false, "history_len": N}`` as JSON.

Pure Python standard library, no secrets.
"""

import argparse
import json
import sys
from datetime import datetime, timedelta, timezone

try:
    from zoneinfo import ZoneInfo
    JST = ZoneInfo("Asia/Tokyo")
except Exception:  # pragma: no cover - tzdata missing fallback
    JST = timezone(timedelta(hours=9))

MAX_HISTORY = 500


def now_iso():
    """Current time as ISO 8601 in Asia/Tokyo."""
    return datetime.now(JST).isoformat(timespec="seconds")


def _load(usage_path):
    """Load a usage.json dict or raise a clear error."""
    try:
        with open(usage_path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except FileNotFoundError:
        raise
    except (OSError, ValueError) as exc:
        raise ValueError("cannot read %s: %s" % (usage_path, exc))
    if not isinstance(data, dict):
        raise ValueError("%s is not a JSON object" % usage_path)
    history = data.get("history", [])
    if not isinstance(history, list):
        raise ValueError("%s: 'history' is not a list" % usage_path)
    return data, history


def record(usage_path, name, week_pct, extra, asof):
    """Append one history entry; return True if appended, False if skipped.

    Skipped means the newest entry already has the same member,
    week_pct and asof (consecutive duplicate).
    """
    data, history = _load(usage_path)
    entry = {
        "member": name,
        "week_pct": week_pct,
        "extra": extra,
        "asof": asof,
        "recorded_at": now_iso(),
    }
    if history:
        last = history[-1]
        if (
            last.get("member") == entry["member"]
            and last.get("week_pct") == entry["week_pct"]
            and last.get("asof") == entry["asof"]
        ):
            return False
    history.append(entry)
    del history[: max(0, len(history) - MAX_HISTORY)]
    data["history"] = history
    with open(usage_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return True


def _week_pct(text):
    try:
        return int(text)
    except ValueError:
        return float(text)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    rec = sub.add_parser("record", help="append one history entry")
    rec.add_argument("--usage", required=True)
    rec.add_argument("--name", required=True)
    rec.add_argument("--week-pct", required=True, type=_week_pct)
    rec.add_argument("--extra", required=True)
    rec.add_argument("--asof", required=True)
    args = parser.parse_args(argv)
    if args.command == "record":
        try:
            appended = record(
                args.usage, args.name, args.week_pct, args.extra, args.asof
            )
        except FileNotFoundError as exc:
            print("error: %s" % exc, file=sys.stderr)
            return 2
        except ValueError as exc:
            print("error: %s" % exc, file=sys.stderr)
            return 2
        with open(args.usage, "r", encoding="utf-8") as f:
            history_len = len(json.load(f).get("history", []))
        print(json.dumps(
            {"appended": appended, "history_len": history_len},
            ensure_ascii=False,
        ))
        return 0
    return 2


if __name__ == "__main__":
    sys.exit(main())
