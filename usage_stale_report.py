#!/usr/bin/env python3
"""usage_stale_report.py — 用量 stale 成员清单（只读，不联网，不发消息）。

读 console/usage.json（members: [{name, week_pct, asof, reset, ...}]），
逐成员报告 week_pct、asof、数据年龄（小时）、reset 与是否 stale。

asof 解析与既有 parseUsageAsof 口径一致：
- ISO8601 带时区（如 2026-12-12T19:41:00+09:00 / ...Z）按其时区解析；
- 自由文本取开头 YYYY-MM-DD HH:MM（可带 :SS，如「2026-12-11 18:02 自查」
  「2026-12-12 19:41 任务 1011 回报」）按 Asia/Tokyo（UTC+9）计；
- 解析不了（含日期不合法如 2 月 30 日）标 unknown，不猜。

stale 判定：数据年龄严格超过 --threshold-hours（缺省 1）才算 stale；
缺省 1 小时依据（主人 2026-12-15 令）：用量每 30 分钟更新、超 1 小时
过期、24 小时口径作废；缺省 24 会把过期行全报 fresh，守门误判。
恰好等于阈值不算 stale。unknown 成员单独列出、不计入 stale。

用法：
    usage_stale_report.py [--usage console/usage.json]
                          [--threshold-hours 1]
                          [--now 2026-12-13T04:00:00+09:00] [--json]

--usage 缺省为脚本同目录（仓库根）下 console/usage.json。
--now 可注入当前时间（ISO8601，接受 Z；无时区按 Asia/Tokyo）。
--json 输出与文本模式同字段的 JSON。

退出码：0 = 无 stale 成员；1 = 有 stale 成员；
2 = 无法执行（文件缺失/坏 JSON/members 缺失/参数错误）。

只用标准库；不改 usage.json，不改控制台。
"""

import argparse
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_USAGE = os.path.join(HERE, "console", "usage.json")
JST = timezone(timedelta(hours=9), "Asia/Tokyo")

_ISO_TZ_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$")
_FREETEXT_RE = re.compile(
    r"^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?")


def parse_asof(value):
    """asof 自由文本/ISO -> aware datetime；解析不了返回 None。"""
    if not isinstance(value, str) or not value.strip():
        return None
    v = value.strip()
    if _ISO_TZ_RE.match(v):
        try:
            return datetime.fromisoformat(v.replace("Z", "+00:00"))
        except ValueError:
            return None
    m = _FREETEXT_RE.match(v)
    if not m:
        return None
    y, mo, d, h, mi = (int(m.group(i)) for i in range(1, 6))
    sec = int(m.group(6)) if m.group(6) is not None else 0
    try:
        return datetime(y, mo, d, h, mi, sec, tzinfo=JST)
    except ValueError:
        return None


def parse_now(value):
    """--now ISO8601 -> aware datetime；无时区按 Asia/Tokyo。失败 None。"""
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=JST)
    return dt


def evaluate(members, now, threshold_hours):
    report_members = []
    for member in members:
        if not isinstance(member, dict):
            member = {}
        asof_raw = member.get("asof")
        asof = parse_asof(asof_raw)
        if asof is None:
            age_hours = None
            status = "unknown"
        else:
            raw_age = (now - asof).total_seconds() / 3600.0
            age_hours = round(raw_age, 1)
            status = "stale" if raw_age > threshold_hours else "fresh"
        report_members.append({
            "name": member.get("name"),
            "week_pct": member.get("week_pct"),
            "asof": asof_raw,
            "asof_parsed": asof.isoformat() if asof else None,
            "age_hours": age_hours,
            "reset": member.get("reset"),
            "stale": status == "stale",
            "status": status,
        })
    return report_members


def main(argv=None):
    parser = argparse.ArgumentParser(description="用量 stale 成员清单")
    parser.add_argument("--usage", default=DEFAULT_USAGE,
                        help="usage.json 路径（缺省 console/usage.json）")
    parser.add_argument("--threshold-hours", type=float, default=1.0,
                        help="stale 阈值小时（缺省 1，严格超过才算）")
    parser.add_argument("--now", default=None,
                        help="注入当前时间（ISO8601；无时区按 Asia/Tokyo）")
    parser.add_argument("--json", action="store_true", help="JSON 输出")
    args = parser.parse_args(argv)

    if args.threshold_hours < 0:
        print("error: --threshold-hours must be >= 0", file=sys.stderr)
        return 2
    if args.now is None:
        now = datetime.now(JST)
    else:
        now = parse_now(args.now)
        if now is None:
            print(f"error: cannot parse --now {args.now!r}", file=sys.stderr)
            return 2

    try:
        with open(args.usage, encoding="utf-8") as f:
            data = json.load(f)
    except OSError as e:
        print(f"error: cannot read {args.usage}: {e}", file=sys.stderr)
        return 2
    except json.JSONDecodeError as e:
        print(f"error: bad JSON in {args.usage}: {e}", file=sys.stderr)
        return 2
    members = data.get("members") if isinstance(data, dict) else None
    if not isinstance(members, list):
        print(f"error: {args.usage} has no members list", file=sys.stderr)
        return 2

    report_members = evaluate(members, now, args.threshold_hours)
    stale_members = [m["name"] for m in report_members if m["stale"]]
    unknown_members = [m["name"] for m in report_members
                       if m["status"] == "unknown"]
    report = {
        "now": now.isoformat(),
        "usage": args.usage,
        "threshold_hours": args.threshold_hours,
        "members": report_members,
        "stale_members": stale_members,
        "unknown_members": unknown_members,
    }
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(f"usage stale report @ {report['now']} "
              f"usage={args.usage} threshold={args.threshold_hours}h")
        for m in report_members:
            age = (f"{m['age_hours']:.1f}h"
                   if m["age_hours"] is not None else "unknown")
            print(f"{m['name']}: {m['status']} week_pct={m['week_pct']} "
                  f"asof={m['asof']} age={age} reset={m['reset']}")
        print(f"stale: {', '.join(map(str, stale_members)) or 'none'}")
        if unknown_members:
            print(f"unknown asof: {', '.join(map(str, unknown_members))}")
    return 1 if stale_members else 0


if __name__ == "__main__":
    sys.exit(main())
