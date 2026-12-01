#!/usr/bin/env python3
"""Fleet weekly usage report: read console/usage.json (with history) and
build the weekly usage mail (subject + body JSON).

Follows the alert_push.py pattern: this script never sends mail itself.
--check prints the report; --send prints the same report wrapped as the
handoff to hand to the mail worker (still no mail sent here).

Usage:
  weekly_usage_report.py --check [--file usage.json]
  weekly_usage_report.py --send  [--file usage.json]
  weekly_usage_report.py --file usage.json --check
Default input is usage.json next to this script (env FLEET_USAGE_FILE
overrides). Missing fields never crash: unknown values become null/"".
A member at week_pct >= 70 is flagged with an alert marker.
"""
import json
import os
import sys
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_FILE = os.environ.get("FLEET_USAGE_FILE",
                              os.path.join(HERE, "usage.json"))
ALERT_PCT = 70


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


def load_usage(path):
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict):
        return {"members": [], "history": []}
    return data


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
    summary = "、".join(
        f"{r['name']} {r['week_pct']}%" if r["week_pct"] is not None
        else f"{r['name']} 未知" for r in rows)
    if updated:
        subject = f"【用量周报】{updated}：{summary}"
    else:
        subject = f"【用量周报】：{summary}"
    if alerts:
        subject = "【提醒】" + subject
    lines = []
    lines.append(f"舰队用量周报（台账更新：{updated or '未知'}）")
    lines.append("")
    for r in rows:
        if r["week_pct"] is None:
            pct_text = "本周用量未知"
        else:
            pct_text = f"本周 {r['week_pct']}%"
            if r["change_pp"] is None:
                pct_text += "，较上周变化未知"
            else:
                sign = "+" if r["change_pp"] >= 0 else ""
                pct_text += (f"，较上周 {sign}{r['change_pp']} 个百分点"
                             f"（上周 {r['prev_week_pct']}%）")
        line = (f"{r['name']}（{r['role'] or '成员'}）：{pct_text}，"
                f"额外池：{r['extra'] or '未知'}，"
                f"重置：{r['reset'] or '未知'}")
        if r["alert"]:
            line += "【提醒：用量≥70%】"
        lines.append(line)
    if alerts:
        lines.append("")
        lines.append("提醒：以下成员本周用量≥70%，请关注："
                     + "、".join(alerts))
    lines.append("")
    lines.append("本邮件由 weekly_usage_report.py 生成，未直接发送，"
                 "需交 mail worker 发出。")
    return {
        "subject": subject,
        "body": "\n".join(lines),
        "members": rows,
        "alerts": alerts,
        "asof": updated,
        "generated_at": datetime.now(timezone.utc).isoformat().replace(
            "+00:00", "Z"),
    }


def main(argv):
    mode = None
    path = DEFAULT_FILE
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg in ("--check", "--send"):
            mode = arg[2:]
        elif arg == "--file" and i + 1 < len(argv):
            i += 1
            path = argv[i]
        elif arg.startswith("--file="):
            path = arg[len("--file="):]
        else:
            print(f"unknown argument: {arg}", file=sys.stderr)
            return 2
        i += 1
    if mode is None:
        print(__doc__, file=sys.stderr)
        return 2
    try:
        data = load_usage(path)
    except FileNotFoundError:
        print(json.dumps({"error": "usage file not found", "file": path},
                         ensure_ascii=False), file=sys.stderr)
        return 2
    except (OSError, ValueError) as exc:
        print(json.dumps({"error": f"cannot read usage file: {exc}",
                          "file": path}, ensure_ascii=False),
              file=sys.stderr)
        return 2
    report = build_report(data)
    if mode == "check":
        print(json.dumps(report, ensure_ascii=False, indent=1))
    else:
        print(json.dumps({
            "handoff": "to mail worker",
            "note": "本脚本不直接发邮件，请 mail worker 按以下主题与正文发出。",
            "report": report,
        }, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
