#!/usr/bin/env python3
"""用量自报消息解析巡检：自报文本 vs 台账 usage.json 对照（只读）。

解析成员自报（成员名、已用百分比、重置时刻），与台账同成员
week_pct 及台账年龄对照，判定 ok / stale / error。
不写台账、不读令牌、不连网。

退出码：ok=0，error=2（解析不出百分比/成员不在台账/坏 JSON 等），
stale=3（diff 超阈值或台账超龄）。
"""
import argparse
import json
import re
import sys
from datetime import datetime, timedelta, timezone

MEMBERS = ("worker-01", "worker-02", "chovy")
TZ_OFFSETS = {"JST": timedelta(hours=9), "UTC": timedelta(0), "GMT": timedelta(0)}
MONTHS = {m: i + 1 for i, m in enumerate(
    ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
     "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"])}


def num(value):
    """Integral floats become int for clean output."""
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return value


def parse_now(text):
    if not text:
        return datetime.now(timezone.utc)
    dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def parse_member(text, override):
    if override:
        return override
    found = [(text.find(name), name) for name in MEMBERS if name in text]
    if not found:
        return None
    return min(found)[1]


def parse_pct(text):
    m = re.search(r"已用\s*(\d+(?:\.\d+)?)\s*%", text)
    if not m:
        return None
    return num(float(m.group(1)))


def parse_reset(text, now):
    """Return (reset, reset_raw). reset is normalized ISO when parseable,
    otherwise the raw segment with reset_raw=True; (None, False) if absent."""
    m = re.search(r"重置(?:时间)?[：:]?\s*([^。；;\n]+)", text)
    if not m:
        return None, False
    raw = m.group(1).strip().rstrip("。．.，,")
    # ISO-like: 2026-12-20 23:11 JST / 2026-12-20T23:11:00+09:00 / 2026-12-20
    iso = re.search(
        r"(\d{4})-(\d{1,2})-(\d{1,2})"
        r"(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?"
        r"\s*(JST|UTC|GMT|[+-]\d{2}:?\d{2})?", raw)
    if iso:
        year, mon, day = (int(iso.group(i)) for i in (1, 2, 3))
        hh = int(iso.group(4) or 0)
        mm = int(iso.group(5) or 0)
        ss = int(iso.group(6) or 0)
        tz = tzinfo_of(iso.group(7))
        return datetime(year, mon, day, hh, mm, ss, tzinfo=tz).isoformat(), False
    # English: Dec 20 at 11:11 PM JST
    eng = re.search(
        r"(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})"
        r"(?:\s+at\s+(\d{1,2}):(\d{2})\s*(AM|PM)?)?"
        r"\s*(JST|UTC|GMT)?", raw)
    if eng:
        mon = MONTHS[eng.group(1)]
        day = int(eng.group(2))
        hh = int(eng.group(3) or 0)
        mm = int(eng.group(4) or 0)
        ampm = eng.group(5)
        if ampm == "PM" and hh < 12:
            hh += 12
        elif ampm == "AM" and hh == 12:
            hh = 0
        tz = tzinfo_of(eng.group(6))
        return datetime(now.year, mon, day, hh, mm, tzinfo=tz).isoformat(), False
    # Chinese: 12月20日 23:11 JST
    zh = re.search(
        r"(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日"
        r"(?:\s*(\d{1,2}):(\d{2}))?\s*(JST|UTC|GMT)?", raw)
    if zh:
        year = int(zh.group(1) or now.year)
        mon, day = int(zh.group(2)), int(zh.group(3))
        hh = int(zh.group(4) or 0)
        mm = int(zh.group(5) or 0)
        tz = tzinfo_of(zh.group(6))
        return datetime(year, mon, day, hh, mm, tzinfo=tz).isoformat(), False
    return raw, True


def tzinfo_of(name):
    if not name:
        return None
    if name in TZ_OFFSETS:
        return timezone(TZ_OFFSETS[name])
    m = re.match(r"([+-])(\d{2}):?(\d{2})", name)
    if m:
        delta = timedelta(hours=int(m.group(2)), minutes=int(m.group(3)))
        return timezone(delta if m.group(1) == "+" else -delta)
    return None


def parse_ledger_time(ledger, member_row):
    """台账时间：优先顶层 updated，退回成员 asof 里的日期时间。"""
    updated = ledger.get("updated")
    if isinstance(updated, str) and updated:
        try:
            dt = datetime.fromisoformat(updated.replace("Z", "+00:00"))
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except ValueError:
            pass
    asof = (member_row or {}).get("asof") or ""
    m = re.search(r"(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})", asof)
    if m:
        parts = [int(m.group(i)) for i in range(1, 6)]
        return datetime(*parts, tzinfo=timezone(timedelta(hours=9)))
    return None


def check(selfreport_text, ledger, member_override, max_diff_pct,
          max_ledger_age_hours, now):
    result = {
        "member": None,
        "selfreport_pct": None,
        "ledger_pct": None,
        "diff_pct": None,
        "ledger_age_hours": None,
        "reset": None,
        "reset_raw": False,
        "status": "error",
    }
    member = parse_member(selfreport_text, member_override)
    result["member"] = member
    pct = parse_pct(selfreport_text)
    result["selfreport_pct"] = pct
    reset, reset_raw = parse_reset(selfreport_text, now)
    result["reset"] = reset
    result["reset_raw"] = reset_raw
    if member is None:
        result["error"] = "cannot parse member from selfreport"
        return result
    if pct is None:
        result["error"] = "cannot parse used pct (已用 N%) from selfreport"
        return result
    rows = ledger.get("members") if isinstance(ledger, dict) else None
    if not isinstance(rows, list):
        result["error"] = "ledger has no members list"
        return result
    row = next((r for r in rows if isinstance(r, dict)
                and r.get("name") == member), None)
    if row is None:
        result["error"] = f"member {member} not in ledger"
        return result
    ledger_pct = row.get("week_pct")
    if not isinstance(ledger_pct, (int, float)):
        result["error"] = f"ledger week_pct missing for {member}"
        return result
    result["ledger_pct"] = num(float(ledger_pct))
    result["diff_pct"] = num(abs(float(pct) - float(ledger_pct)))
    ledger_time = parse_ledger_time(ledger, row)
    if ledger_time is not None:
        age = (now - ledger_time).total_seconds() / 3600.0
        result["ledger_age_hours"] = round(age, 2)
    stale = result["diff_pct"] > max_diff_pct
    if (result["ledger_age_hours"] is not None
            and result["ledger_age_hours"] > max_ledger_age_hours):
        stale = True
    result["status"] = "stale" if stale else "ok"
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="用量自报 vs 台账对照巡检（只读）")
    parser.add_argument("--selfreport", required=True, help="自报文本文件")
    parser.add_argument("--ledger", required=True, help="台账 usage.json")
    parser.add_argument("--member", default=None, help="成员名（覆盖文本解析）")
    parser.add_argument("--max-diff-pct", type=float, default=10,
                        help="diff 阈值百分点，默认 10")
    parser.add_argument("--max-ledger-age-hours", type=float, default=48,
                        help="台账最大年龄小时，默认 48")
    parser.add_argument("--now", default=None, help="注入当前时刻 ISO")
    parser.add_argument("--json", action="store_true", help="JSON 输出")
    args = parser.parse_args(argv)

    try:
        now = parse_now(args.now)
    except ValueError:
        now = datetime.now(timezone.utc)
        result = {"member": args.member, "selfreport_pct": None,
                  "ledger_pct": None, "diff_pct": None,
                  "ledger_age_hours": None, "reset": None,
                  "reset_raw": False, "status": "error",
                  "error": f"bad --now: {args.now}"}
        emit(result, args.json)
        return 2

    try:
        with open(args.selfreport, encoding="utf-8") as f:
            selfreport_text = f.read()
    except OSError as exc:
        result = {"member": args.member, "selfreport_pct": None,
                  "ledger_pct": None, "diff_pct": None,
                  "ledger_age_hours": None, "reset": None,
                  "reset_raw": False, "status": "error",
                  "error": f"cannot read selfreport: {exc}"}
        emit(result, args.json)
        return 2

    try:
        with open(args.ledger, encoding="utf-8") as f:
            ledger = json.load(f)
    except (OSError, ValueError) as exc:
        member = parse_member(selfreport_text, args.member)
        reset, reset_raw = parse_reset(selfreport_text, now)
        result = {"member": member,
                  "selfreport_pct": parse_pct(selfreport_text),
                  "ledger_pct": None, "diff_pct": None,
                  "ledger_age_hours": None, "reset": reset,
                  "reset_raw": reset_raw, "status": "error",
                  "error": f"bad ledger JSON: {exc}"}
        emit(result, args.json)
        return 2

    result = check(selfreport_text, ledger, args.member,
                   args.max_diff_pct, args.max_ledger_age_hours, now)
    emit(result, args.json)
    return {"ok": 0, "error": 2, "stale": 3}[result["status"]]


def emit(result, as_json):
    if as_json:
        print(json.dumps(result, ensure_ascii=False))
        return
    for key in ("member", "selfreport_pct", "ledger_pct", "diff_pct",
                "ledger_age_hours", "reset", "reset_raw", "status"):
        print(f"{key}: {result.get(key)}")
    if result.get("error"):
        print(f"error: {result['error']}")


if __name__ == "__main__":
    sys.exit(main())
