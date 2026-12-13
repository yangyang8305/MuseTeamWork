#!/usr/bin/env python3
"""member_weekly_report.py — 成员周报自动汇总（只读，标准库）。

输入：
  任务导出 JSON：列表，或 {"tasks": [...]}；每项含
    id/title/status/assignee/history[{type|action, at, by}]
    （真实中转 history 用 action，规格样本用 type，两者都认；
     事件名 created/claimed/completed/cancelled，done/canceled 亦认）
  usage.json 台账：{"members": {成员: {"week_pct": 数, "asof": 时刻}}}
    也认 {成员: {...}} 与 [{"member"|"name": 成员, ...}] 两种形状。

用法：
  member_weekly_report.py [--tasks <json>] [--usage <json>]
                          [--days 7] [--json] [--now <ISO时刻>]
  缺省读脚本同目录 tasks.json / usage.json，不存在明确报错退出 2。
  坏输入（缺文件、JSON 坏、形状不对、--days 非正）一律退出 2。

口径：
  窗口 = [now-days, now]，now 缺省为当前 UTC，可用 --now 固定复算。
  完成/取消数：history 中 completed/cancelled 事件落在窗口内的任务数（按 assignee）。
  领取中位数秒：窗口内 claimed 事件的 (claimed-created) 中位数。
  执行中位数秒：窗口内 completed 事件的 (completed-其前最近 claimed) 中位数。
  窗口内无任何任务活动的成员标「无数据」，用量照常显示（有则显示）。
只读：不写任何文件、不联网。
"""
import argparse
import json
import statistics
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

DONE = {"completed", "done", "complete"}
CANCELLED = {"cancelled", "canceled", "cancel"}
CLAIMED = {"claimed", "claim"}
CREATED = {"created", "create"}


class BadInput(Exception):
    pass


def parse_time(value):
    """ISO 时刻 -> aware datetime；解析不了返回 None。"""
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    if text.endswith(("Z", "z")):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def load_json(path, label):
    p = Path(path)
    if not p.is_file():
        raise BadInput(f"{label} 文件不存在: {p}")
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError) as e:
        raise BadInput(f"{label} 文件读不了: {p}: {e}")
    except json.JSONDecodeError as e:
        raise BadInput(f"{label} JSON 解析失败: {p}: {e}")


def normalize_tasks(data):
    if isinstance(data, dict) and isinstance(data.get("tasks"), list):
        data = data["tasks"]
    if not isinstance(data, list):
        raise BadInput("tasks 形状不对: 应为列表或 {\"tasks\": [...]}")
    tasks = []
    for i, item in enumerate(data):
        if not isinstance(item, dict):
            raise BadInput(f"tasks[{i}] 形状不对: 应为对象")
        history = item.get("history") or []
        if not isinstance(history, list):
            raise BadInput(f"tasks[{i}].history 形状不对: 应为列表")
        events = []
        for h in history:
            if not isinstance(h, dict):
                continue
            kind = str(h.get("type") or h.get("action") or "").strip().lower()
            at = parse_time(h.get("at"))
            if kind and at is not None:
                events.append((kind, at, h.get("by")))
        events.sort(key=lambda e: e[1])
        tasks.append({
            "id": item.get("id"),
            "title": item.get("title"),
            "status": item.get("status"),
            "assignee": item.get("assignee"),
            "events": events,
        })
    return tasks


def normalize_usage(data):
    """-> {member: {"week_pct": 数|None, "asof": str|None}}"""
    members = {}
    if isinstance(data, dict) and isinstance(data.get("members"), dict):
        data = data["members"]
    if isinstance(data, dict):
        items = list(data.items())
    elif isinstance(data, list):
        items = []
        for i, item in enumerate(data):
            if not isinstance(item, dict):
                raise BadInput(f"usage[{i}] 形状不对: 应为对象")
            name = item.get("member") or item.get("name")
            if not name:
                raise BadInput(f"usage[{i}] 缺 member/name")
            items.append((name, item))
    else:
        raise BadInput("usage 形状不对: 应为对象或列表")
    for name, info in items:
        if not isinstance(info, dict):
            raise BadInput(f"usage[{name!r}] 形状不对: 应为对象")
        pct = info.get("week_pct")
        if pct is not None and not isinstance(pct, (int, float)):
            raise BadInput(f"usage[{name!r}].week_pct 应为数字")
        members[str(name)] = {"week_pct": pct, "asof": info.get("asof")}
    return members


def median_or_none(values):
    if not values:
        return None
    med = statistics.median(values)
    return int(med) if float(med).is_integer() else med


def summarize(tasks, usage, days, now):
    start = now - timedelta(days=days)
    names = set(usage)
    for t in tasks:
        if t["assignee"]:
            names.add(str(t["assignee"]))
    rows = []
    for name in sorted(names):
        completed = cancelled = 0
        claim_secs, exec_secs = [], []
        for t in tasks:
            if str(t.get("assignee")) != name:
                continue
            created = next((at for k, at, _ in t["events"] if k in CREATED), None)
            claims = [at for k, at, _ in t["events"] if k in CLAIMED]
            for kind, at, _by in t["events"]:
                if not (start <= at <= now):
                    continue
                if kind in CLAIMED and created is not None and at >= created:
                    claim_secs.append((at - created).total_seconds())
                elif kind in DONE:
                    completed += 1
                    prior = [c for c in claims if c <= at]
                    if prior:
                        exec_secs.append((at - prior[-1]).total_seconds())
                elif kind in CANCELLED:
                    cancelled += 1
        info = usage.get(name, {})
        has_data = bool(completed or cancelled or claim_secs or exec_secs)
        rows.append({
            "member": name,
            "completed": completed,
            "cancelled": cancelled,
            "claim_median_seconds": median_or_none(claim_secs),
            "exec_median_seconds": median_or_none(exec_secs),
            "week_pct": info.get("week_pct"),
            "usage_asof": info.get("asof"),
            "has_data": has_data,
        })
    return {
        "days": days,
        "window_start": start.isoformat().replace("+00:00", "Z"),
        "window_end": now.isoformat().replace("+00:00", "Z"),
        "members": rows,
    }


def fmt_seconds(value):
    return "无数据" if value is None else f"{value:g}s"


def render_text(report):
    lines = []
    for r in report["members"]:
        pct = "无数据" if r["week_pct"] is None else f"{r['week_pct']:g}%"
        asof = r["usage_asof"] or "无数据"
        line = (
            f"{r['member']}: 近{report['days']}天 完成{r['completed']} "
            f"取消{r['cancelled']} 领取中位数 {fmt_seconds(r['claim_median_seconds'])} "
            f"执行中位数 {fmt_seconds(r['exec_median_seconds'])} "
            f"用量 {pct} (asof {asof})"
        )
        if not r["has_data"]:
            line += " [无数据]"
        lines.append(line)
    return "\n".join(lines) if lines else "无成员数据"


def main(argv=None):
    here = Path(__file__).resolve().parent
    ap = argparse.ArgumentParser(description="成员周报自动汇总（只读）")
    ap.add_argument("--tasks", default=str(here / "tasks.json"),
                    help="任务导出 JSON（缺省脚本同目录 tasks.json）")
    ap.add_argument("--usage", default=str(here / "usage.json"),
                    help="usage 台账 JSON（缺省脚本同目录 usage.json）")
    ap.add_argument("--days", type=int, default=7, help="窗口天数（缺省 7）")
    ap.add_argument("--json", action="store_true", help="结构化 JSON 输出")
    ap.add_argument("--now", default=None,
                    help="窗口右端 ISO 时刻（缺省当前 UTC，便于复算）")
    args = ap.parse_args(argv)
    try:
        if args.days <= 0:
            raise BadInput(f"--days 须为正整数，收到 {args.days}")
        now = parse_time(args.now) if args.now else datetime.now(timezone.utc)
        if now is None:
            raise BadInput(f"--now 时刻解析不了: {args.now!r}")
        tasks = normalize_tasks(load_json(args.tasks, "tasks"))
        usage = normalize_usage(load_json(args.usage, "usage"))
    except BadInput as e:
        print(f"错误: {e}", file=sys.stderr)
        return 2
    report = summarize(tasks, usage, args.days, now)
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(render_text(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
