#!/usr/bin/env python3
"""Fleet weekly usage report mailer (task #567).

Read console/usage.json (members rows + history array) and build the
weekly usage mail to the coordinator (chovy@muse.ai): each member's
week usage, change vs last week, extra pool, reset time; any member
at week_pct >= 70 gets an alert marker.

Send / dedup path follows alert_push.py (shared area, 2026-12-05):
this script never sends mail itself. --check reports whether this
week's mail is pending, --send prints the handoff for the mail worker,
and --mark-sent records the week as sent after the mail worker
confirms delivery. Dedup state lives in usage_weekly_report_state.json
next to this script (same shape as alert_push_state.json): one mail
per ISO week, no matter how often the Monday 09:00 JST run fires.

Usage:
  usage_weekly_report.py --dry-run [--file usage.json]
      Build subject + body and print them. No mail, no state change.
  usage_weekly_report.py --check [--file usage.json]
      Print the report as JSON, with already_sent / pending for this week.
  usage_weekly_report.py --send [--file usage.json]
      Print the handoff JSON for the mail worker (to/subject/body).
      If this week was already sent, no handoff is produced.
  usage_weekly_report.py --mark-sent [WEEK] [--file usage.json]
      Record WEEK (default: this report's week) as sent.
  usage_weekly_report.py --help

Options:
  --file PATH        usage.json to read (default: usage.json next to
                     this script; env FLEET_USAGE_FILE overrides).
  --state-file PATH  dedup state file (default:
                     usage_weekly_report_state.json next to this script;
                     env USAGE_WEEKLY_STATE_FILE overrides).

Week key: the ISO week (e.g. 2026-W49) of the ledger's "updated" date,
falling back to today in Asia/Tokyo when "updated" is missing or
unparseable. Missing fields never crash: unknown values become "".
"""
import json
import os
import sys
from datetime import date, datetime, timezone

try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover - Python < 3.9 fallback
    ZoneInfo = None

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_FILE = os.environ.get("FLEET_USAGE_FILE",
                              os.path.join(HERE, "usage.json"))
DEFAULT_STATE = os.environ.get(
    "USAGE_WEEKLY_STATE_FILE",
    os.path.join(HERE, "usage_weekly_report_state.json"))
RECIPIENT = "chovy@muse.ai"
ALERT_PCT = 70
ALERT_MARK = "\u3010\u63d0\u9192\uff1a\u7528\u91cf\u226570%\u3011"
ALERT_PREFIX = "\u3010\u63d0\u9192\u3011"


def _pct(value):
    """Coerce a week_pct value to int, or None when absent/unparseable."""
    if value is None or isinstance(value, bool):
        return None
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return None


def _prev_pct(member_name, history, current):
    """Previous week_pct for a member from history, or None.

    History holds snapshots; the newest snapshot normally equals the
    current value, so the previous value is the snapshot before it.
    """
    entries = [h for h in history or []
               if isinstance(h, dict) and h.get("member") == member_name]
    if not entries:
        return None
    entries.sort(key=lambda h: str(h.get("recorded_at") or ""))
    vals = [_pct(h.get("week_pct")) for h in entries]
    vals = [v for v in vals if v is not None]
    if not vals:
        return None
    if len(vals) >= 2 and vals[-1] == current:
        return vals[-2]
    if vals[-1] == current:
        return None
    return vals[-1]


def _parse_updated(value):
    """Parse the ledger's "updated" (YYYY-MM-DD...) to a date, or None."""
    if not isinstance(value, str):
        return None
    try:
        return date.fromisoformat(value.strip()[:10])
    except ValueError:
        return None


def _today_jst():
    if ZoneInfo is not None:
        return datetime.now(ZoneInfo("Asia/Tokyo")).date()
    return datetime.now(timezone.utc).date()


def week_key(data, today=None):
    """ISO week key (e.g. "2026-W49") for this report.

    Anchored on the ledger's "updated" date when present, else today
    (Asia/Tokyo). The same ledger always maps to the same week, so a
    re-run or a retry in the same week never produces a second mail.
    """
    d = _parse_updated((data or {}).get("updated"))
    if d is None:
        d = today or _today_jst()
    iso = d.isocalendar()
    return f"{iso[0]}-W{iso[1]:02d}"


def load_usage(path):
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict):
        return {"members": [], "history": []}
    return data


def load_state(path):
    try:
        with open(path, encoding="utf-8") as f:
            st = json.load(f)
        if isinstance(st, dict) and isinstance(st.get("sent"), dict):
            return st
    except Exception:
        pass
    return {"sent": {}}


def save_state(path, st):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(st, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def now_iso():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def build_report(data):
    members = data.get("members") or []
    history = data.get("history") or []
    rows = []
    alerts = []
    for m in members:
        if not isinstance(m, dict):
            continue
        name = m.get("name") or ""
        current = _pct(m.get("week_pct"))
        prev = _prev_pct(name, history, current)
        change = (current - prev) if (current is not None
                                      and prev is not None) else None
        alert = current is not None and current >= ALERT_PCT
        row = {
            "name": name,
            "role": m.get("role") or "",
            "week_pct": current,
            "prev_week_pct": prev,
            "change_pp": change,
            "extra": m.get("extra") or "",
            "reset": m.get("reset") or "",
            "asof": m.get("asof") or "",
            "alert": alert,
        }
        rows.append(row)
        if alert:
            alerts.append(name)
    updated = data.get("updated") or ""
    summary = "\u3001".join(
        f"{r['name']} {r['week_pct']}%" if r["week_pct"] is not None
        else f"{r['name']} \u672a\u77e5" for r in rows)
    if updated:
        subject = f"\u3010\u7528\u91cf\u5468\u62a5\u3011{updated}\uff1a{summary}"
    else:
        subject = f"\u3010\u7528\u91cf\u5468\u62a5\u3011\uff1a{summary}"
    if alerts:
        subject = ALERT_PREFIX + subject
    lines = []
    lines.append(f"\u8230\u961f\u7528\u91cf\u5468\u62a5\uff08\u53f0\u8d26\u66f4\u65b0\uff1a{updated or chr(0x672a) + chr(0x77e5)}\uff09")
    lines.append("")
    for r in rows:
        if r["week_pct"] is None:
            pct_text = "\u672c\u5468\u7528\u91cf\u672a\u77e5"
        else:
            pct_text = f"\u672c\u5468 {r['week_pct']}%"
            if r["change_pp"] is None:
                pct_text += "\uff0c\u8f83\u4e0a\u5468\u53d8\u5316\u672a\u77e5"
            else:
                sign = "+" if r["change_pp"] >= 0 else ""
                pct_text += (f"\uff0c\u8f83\u4e0a\u5468 {sign}{r['change_pp']} \u4e2a\u767e\u5206\u70b9"
                             f"\uff08\u4e0a\u5468 {r['prev_week_pct']}%\uff09")
        line = (f"{r['name']}\uff08{r['role'] or chr(0x6210) + chr(0x5458)}\uff09\uff1a{pct_text}\uff0c"
                f"\u989d\u5916\u6c60\uff1a{r['extra'] or chr(0x672a) + chr(0x77e5)}\uff0c"
                f"\u91cd\u7f6e\uff1a{r['reset'] or chr(0x672a) + chr(0x77e5)}")
        if r["alert"]:
            line += ALERT_MARK
        lines.append(line)
    if alerts:
        lines.append("")
        lines.append("\u63d0\u9192\uff1a\u4ee5\u4e0b\u6210\u5458\u672c\u5468\u7528\u91cf\u226570%\uff0c\u8bf7\u5173\u6ce8\uff1a"
                     + "\u3001".join(alerts))
    lines.append("")
    lines.append("\u672c\u90ae\u4ef6\u7531 usage_weekly_report.py \u751f\u6210\uff0c\u672a\u76f4\u63a5\u53d1\u9001\uff0c"
                 "\u9700\u4ea4 mail worker \u53d1\u51fa\u3002")
    return {
        "subject": subject,
        "body": "\n".join(lines),
        "members": rows,
        "alerts": alerts,
        "asof": updated,
        "week": week_key(data),
        "generated_at": now_iso(),
    }


def _load_or_error(path):
    try:
        return load_usage(path), None
    except FileNotFoundError:
        return None, {"error": "usage file not found", "file": path}
    except (OSError, ValueError) as exc:
        return None, {"error": f"cannot read usage file: {exc}",
                      "file": path}


def _print_json(obj):
    print(json.dumps(obj, ensure_ascii=False, indent=1))


def cmd_dry_run(path):
    data, err = _load_or_error(path)
    if err:
        print(json.dumps(err, ensure_ascii=False), file=sys.stderr)
        return 2
    report = build_report(data)
    print(f"To: {RECIPIENT}")
    print(f"Subject: {report['subject']}")
    print()
    print(report["body"])
    return 0


def cmd_check(path, state_path):
    data, err = _load_or_error(path)
    if err:
        print(json.dumps(err, ensure_ascii=False), file=sys.stderr)
        return 2
    report = build_report(data)
    st = load_state(state_path)
    sent = st.get("sent", {}).get(report["week"])
    _print_json({
        "week": report["week"],
        "already_sent": sent is not None,
        "sent_record": sent,
        "pending": sent is None,
        "report": report,
    })
    return 0


def cmd_send(path, state_path):
    data, err = _load_or_error(path)
    if err:
        print(json.dumps(err, ensure_ascii=False), file=sys.stderr)
        return 2
    report = build_report(data)
    st = load_state(state_path)
    sent = st.get("sent", {}).get(report["week"])
    if sent is not None:
        _print_json({
            "week": report["week"],
            "already_sent": True,
            "sent_record": sent,
            "handoff": None,
            "note": "\u672c\u5468\u5468\u62a5\u5df2\u53d1\u9001\u8fc7\uff0c\u4e0d\u518d\u91cd\u590d\u4ea4 mail worker\u3002",
        })
        return 0
    _print_json({
        "week": report["week"],
        "already_sent": False,
        "handoff": {
            "to": RECIPIENT,
            "subject": report["subject"],
            "body": report["body"],
        },
        "note": "\u672c\u811a\u672c\u4e0d\u76f4\u63a5\u53d1\u90ae\u4ef6\uff0c\u8bf7 mail worker \u6309\u4ee5\u4e0a\u4e3b\u9898\u4e0e\u6b63\u6587\u53d1\u51fa\uff1b"
                "\u53d1\u51fa\u540e\u8fd0\u884c --mark-sent \u767b\u8bb0\u672c\u5468\u5df2\u53d1\u3002",
    })
    return 0


def cmd_mark_sent(path, state_path, week_arg):
    data, err = _load_or_error(path)
    if err:
        print(json.dumps(err, ensure_ascii=False), file=sys.stderr)
        return 2
    report = build_report(data)
    week = week_arg or report["week"]
    st = load_state(state_path)
    sent = st.setdefault("sent", {})
    already = week in sent
    sent[week] = {"week": week, "sent_at": now_iso(),
                  "to": RECIPIENT, "subject": report["subject"]}
    save_state(state_path, st)
    _print_json({"marked": week, "already_recorded": already,
                 "sent_total": len(sent)})
    return 0


def main(argv):
    mode = None
    path = DEFAULT_FILE
    state_path = DEFAULT_STATE
    week_arg = None
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg in ("--dry-run", "--check", "--send", "--mark-sent"):
            mode = arg[2:]
        elif arg == "--file" and i + 1 < len(argv):
            i += 1
            path = argv[i]
        elif arg.startswith("--file="):
            path = arg[len("--file="):]
        elif arg == "--state-file" and i + 1 < len(argv):
            i += 1
            state_path = argv[i]
        elif arg.startswith("--state-file="):
            state_path = arg[len("--state-file="):]
        elif arg in ("-h", "--help"):
            print(__doc__)
            return 0
        elif arg.startswith("-"):
            print(f"unknown argument: {arg}", file=sys.stderr)
            return 2
        else:
            if mode == "mark-sent" and week_arg is None:
                week_arg = arg
            else:
                print(f"unexpected argument: {arg}", file=sys.stderr)
                return 2
        i += 1
    if mode is None:
        print(__doc__, file=sys.stderr)
        return 2
    if mode == "dry-run":
        return cmd_dry_run(path)
    if mode == "check":
        return cmd_check(path, state_path)
    if mode == "send":
        return cmd_send(path, state_path)
    if mode == "mark-sent":
        return cmd_mark_sent(path, state_path, week_arg)
    return 2


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
