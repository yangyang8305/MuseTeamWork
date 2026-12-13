#!/usr/bin/env python3
"""claim_first_activity.py — 领取后首动静时限核查（只读，无令牌、无网络）。

读一份 GhostBus 事件导出（--from-json，顶层为数组或 {"events": [...]}，
事件字段 seq/type/actor/at/summary/taskId），对每件 task.claim 量到该任务
首个后续动静的间隔分钟数，输出件数/中位/p95/超阈清单；无后续动静的领取
单列计数。坏输入退出 2。

归属口径（写明）：
- 事件的任务号：优先取 taskId 字段；没有则从 summary 提取，依次匹配
  `task #<号>`、`task-<号>/`（路径段）、`task-<号>` 的首个出现。
  message.send 的 summary 形如 `worker-02 -> chovy (#1322)`，括号里是
  消息号而非任务号，无 `task` 前缀，不归属任何任务。
- 动静类型：file.put / message.send / task.comment / task.complete 中
  归属到该任务、且排在领取之后的事件。先后以 seq 为准（无 seq 时以 at
  为准）；输入乱序不影响结果，内部先按 (at, seq) 排序。
- 默认任何 actor 的动静都算（记录里带 actor 供复核）；--same-actor 时
  只算领取者本人的动静。
- 超阈：间隔严格大于 --threshold-min（缺省 15）；恰等于阈值不算超。
- 中位为统计中位数；p95 为最近秩（nearest-rank）第 ceil(0.95*n) 个。
"""
import argparse
import json
import math
import re
import statistics
import sys
from datetime import datetime, timezone

ACTIVITY_TYPES = {"file.put", "message.send", "task.comment", "task.complete"}
TASK_RE = re.compile(r"task\s+#(\d+)|task-(\d+)/|task-(\d+)\b")


class BadInput(Exception):
    pass


def parse_at(value, where):
    if not isinstance(value, str):
        raise BadInput(f"{where}: at 不是字符串")
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        raise BadInput(f"{where}: at 无法解析: {value!r}")
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def event_task_id(ev):
    tid = ev.get("taskId")
    if isinstance(tid, int):
        return tid
    if isinstance(tid, str) and tid.isdigit():
        return int(tid)
    summary = ev.get("summary")
    if isinstance(summary, str):
        m = TASK_RE.search(summary)
        if m:
            return int(next(g for g in m.groups() if g is not None))
    return None


def load_events(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except OSError as e:
        raise BadInput(f"读不到输入文件: {e}")
    except (json.JSONDecodeError, UnicodeDecodeError) as e:
        raise BadInput(f"输入不是合法 JSON: {e}")
    if isinstance(data, dict):
        events = data.get("events")
        if not isinstance(events, list):
            raise BadInput("顶层对象缺少 events 数组")
    elif isinstance(data, list):
        events = data
    else:
        raise BadInput("顶层必须是数组或 {events: [...]} 对象")
    parsed = []
    for i, ev in enumerate(events):
        where = f"events[{i}]"
        if not isinstance(ev, dict):
            raise BadInput(f"{where}: 不是对象")
        if not isinstance(ev.get("type"), str):
            raise BadInput(f"{where}: 缺少 type")
        at = parse_at(ev.get("at"), where)
        seq = ev.get("seq")
        if seq is not None and not isinstance(seq, (int, float)):
            raise BadInput(f"{where}: seq 不是数字")
        parsed.append({
            "seq": seq,
            "type": ev["type"],
            "actor": ev.get("actor"),
            "at": at,
            "at_raw": ev.get("at"),
            "task_id": event_task_id(ev),
            "summary": ev.get("summary"),
        })
    parsed.sort(key=lambda e: (e["at"], e["seq"] if e["seq"] is not None else 0))
    return parsed


def analyze(events, threshold_min=15.0, same_actor=False):
    claims = []
    for idx, ev in enumerate(events):
        if ev["type"] != "task.claim":
            continue
        first = None
        for later in events[idx + 1:]:
            if later["type"] not in ACTIVITY_TYPES:
                continue
            if ev["task_id"] is None or later["task_id"] != ev["task_id"]:
                continue
            if same_actor and later["actor"] != ev["actor"]:
                continue
            first = later
            break
        rec = {
            "task_id": ev["task_id"],
            "claimer": ev["actor"],
            "claim_seq": ev["seq"],
            "claim_at": ev["at_raw"],
            "first_activity_type": None,
            "first_activity_actor": None,
            "first_activity_seq": None,
            "first_activity_at": None,
            "interval_min": None,
            "over_threshold": None,
        }
        if first is not None:
            interval = (first["at"] - ev["at"]).total_seconds() / 60.0
            rec.update({
                "first_activity_type": first["type"],
                "first_activity_actor": first["actor"],
                "first_activity_seq": first["seq"],
                "first_activity_at": first["at_raw"],
                "interval_min": round(interval, 3),
                "over_threshold": interval > threshold_min,
            })
        claims.append(rec)
    intervals = sorted(c["interval_min"] for c in claims
                         if c["interval_min"] is not None)
    n = len(intervals)
    median = round(statistics.median(intervals), 3) if n else None
    p95 = intervals[max(0, math.ceil(0.95 * n) - 1)] if n else None
    return {
        "threshold_min": threshold_min,
        "same_actor": same_actor,
        "claims_total": len(claims),
        "with_activity": n,
        "no_activity": len(claims) - n,
        "median_min": median,
        "p95_min": p95,
        "over_threshold": [c for c in claims if c["over_threshold"]],
        "no_activity_claims": [c for c in claims
                               if c["interval_min"] is None],
        "claims": claims,
    }


def render_text(r):
    lines = [
        f"领取总数: {r['claims_total']}",
        f"有后续动静: {r['with_activity']}",
        f"无后续动静: {r['no_activity']}",
        f"阈值(分钟): {r['threshold_min']}",
        f"中位间隔(分钟): {r['median_min']}",
        f"p95 间隔(分钟): {r['p95_min']}",
        f"超阈件数: {len(r['over_threshold'])}",
    ]
    for c in r["over_threshold"]:
        lines.append(
            f"  超阈 task #{c['task_id']} 领取者 {c['claimer']} "
            f"间隔 {c['interval_min']} 分钟 "
            f"首动静 {c['first_activity_type']} by {c['first_activity_actor']}")
    for c in r["no_activity_claims"]:
        lines.append(
            f"  无动静 task #{c['task_id']} 领取者 {c['claimer']} "
            f"领取于 {c['claim_at']}")
    return "\n".join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(description="领取后首动静时限核查（只读）")
    ap.add_argument("--from-json", required=True, help="事件导出 JSON 路径")
    ap.add_argument("--threshold-min", type=float, default=15.0,
                    help="超阈阈值分钟数（缺省 15，严格大于才算超）")
    ap.add_argument("--same-actor", action="store_true",
                    help="只算领取者本人的动静")
    ap.add_argument("--json", action="store_true", help="以 JSON 输出")
    args = ap.parse_args(argv)
    try:
        events = load_events(args.from_json)
    except BadInput as e:
        print(f"坏输入: {e}", file=sys.stderr)
        return 2
    result = analyze(events, args.threshold_min, args.same_actor)
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(render_text(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
