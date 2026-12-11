#!/usr/bin/env python3
"""anomaly_cooccur_scan.py — 异常共现时刻扫描（任务 #905）。

扫告警历史与任务失败记录，找出同一时间窗内 >= min-kinds 类异常共现的
时刻并排序输出，供复盘定位共同原因。只用标准库、不连网、不读密钥。

数据形状依据（2026-12-11 实测现网只读路径，详见 README-905.md）：
- 告警：控制台 /api/alerts 返回 {"alerts": [{level, kind, agent, title,
  detail, at, fingerprint, ...}], "count": N}，fingerprint 形如
  "warning:usage-forecast:worker-02:100"（level:kind:...）；
  /api/alerts/history 返回 {"history": [{level, kind, agent, fingerprint,
  firstSeen, lastSeen, clearedAt, count, taskId}]}（无 at，用 firstSeen）。
  diag_bundle.py（task-901）summarize_alerts 读的也是 /api/alerts 的
  alerts[] 与 level/kind/agent/title/detail/at/fingerprint 字段。
- 任务：GhostBus bus_list_tasks 返回 {"tasks": [{id, title, status,
  assignee, from, createdAt, updatedAt, history: [{at, by, action}], ...}]}，
  audit_check_871.py（task-871）即经此取任务记录；relay_volume_check.py
  （task-877）确认状态计数口径 queued/claimed/done/cancelled。
  实测状态只有 queued/claimed/done/cancelled，history action 含
  created/claimed/completed/commented/cancelled/
  "claim lease expired — returned to queue"（超时改派）等。

输入兼容：JSON 对象（alerts/history/tasks 键）、JSON 数组、JSONL
（每行一个对象）；字段缺失时跳过该条或归 other，不崩溃。
用法：
  anomaly_cooccur_scan.py --alerts alerts.json --tasks tasks.json
      [--window-min 10] [--min-kinds 3] [--json]
退出码：0 扫描完成（含无共现，输出空结果）；2 输入文件不存在/格式坏/
参数不合法（打印原因到 stderr）。
"""
import argparse
import json
import re
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone

JST = timezone(timedelta(hours=9))
MANUAL_ACTORS = {"manual", "human", "owner", "人工"}
SECRET_RE = re.compile(
    r"(?i)(token|secret|password|passwd|api[_-]?key|bus[_-]?key|"
    r"令牌|密钥|密码)\s*[:=]?\s*\S*")
LONG_TOKEN_RE = re.compile(r"\b[A-Za-z0-9_\-]{24,}\b")


def parse_time(value):
    """ISO8601 字符串 -> aware datetime；解析不了返回 None。"""
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def sanitize(text, limit=80):
    """摘要脱敏：去掉令牌/密钥字样及其值、长串，截断到 limit 字。"""
    if not isinstance(text, str):
        text = "" if text is None else str(text)
    text = SECRET_RE.sub("[redacted]", text)
    text = LONG_TOKEN_RE.sub("[redacted]", text)
    text = " ".join(text.split())
    if len(text) > limit:
        text = text[:limit - 1] + "…"
    return text


def classify_alert(record):
    """告警分类（纯函数）：kind 字段优先，其次 fingerprint 第二段
    （level:kind:...），都没有归 alert:other，不丢弃。"""
    if not isinstance(record, dict):
        return "alert:other"
    kind = record.get("kind")
    if isinstance(kind, str) and kind.strip():
        return "alert:" + kind.strip()
    fp = record.get("fingerprint")
    if isinstance(fp, str):
        parts = fp.split(":")
        if len(parts) >= 2 and parts[1].strip():
            return "alert:" + parts[1].strip()
    return "alert:other"


def _is_manual(entry, record):
    by = str((entry or {}).get("by") or "").strip().lower()
    if by in MANUAL_ACTORS:
        return True
    blob = " ".join(str(x) for x in (
        (entry or {}).get("reason"), record.get("cancelReason"),
        record.get("reason")) if x)
    return "manual" in blob.lower() or "人工" in blob


def classify_task_events(record):
    """任务失败事件（纯函数）：返回 [(kind, at_str, summary), ...]。

    - history 中 action=cancelled 且非人工 -> task:cancelled
    - history 中租约过期/超时改派 -> task:lease-expired
    - history 中 action 含 failed/error -> task:failed
    - 无 history 时看 status：cancelled（非人工）/failed/error
    正常状态（queued/claimed/done）不产生异常事件。未知失败形态归
    task:other（status 不在已知集合且非空时），不丢弃。
    """
    events = []
    if not isinstance(record, dict):
        return events
    title = record.get("title") or record.get("summary") or ""
    tid = record.get("id")
    prefix = f"task#{tid} " if tid is not None else ""
    history = record.get("history")
    if isinstance(history, list) and history:
        for entry in history:
            if not isinstance(entry, dict):
                continue
            action = str(entry.get("action") or "")
            low = action.lower()
            if action == "cancelled":
                if not _is_manual(entry, record):
                    events.append(("task:cancelled", entry.get("at"),
                                   prefix + str(title)))
            elif "lease expired" in low or "超时" in action or \
                    "returned to queue" in low:
                events.append(("task:lease-expired", entry.get("at"),
                               prefix + str(title)))
            elif "fail" in low or "error" in low:
                events.append(("task:failed", entry.get("at"),
                               prefix + str(title)))
        return events
    status = str(record.get("status") or "").strip().lower()
    at = record.get("at") or record.get("updatedAt") or record.get("createdAt")
    if status == "cancelled":
        if not _is_manual(None, record):
            events.append(("task:cancelled", at, prefix + str(title)))
    elif status in ("failed", "error", "failure"):
        events.append(("task:failed", at, prefix + str(title)))
    elif status and status not in ("queued", "claimed", "done",
                                   "completed", "running", "pending"):
        events.append(("task:other", at, prefix + str(title)))
    return events


def load_records(path, keys):
    """读 JSON/JSONL 输入，返回记录列表。文件缺失/格式坏抛 ValueError。"""
    try:
        with open(path, encoding="utf-8") as f:
            raw = f.read()
    except OSError as e:
        raise ValueError(f"cannot read {path}: {e.strerror or e}")
    raw = raw.strip()
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        # 退到 JSONL：每行一个 JSON 对象
        records = []
        for i, line in enumerate(raw.splitlines(), 1):
            line = line.strip()
            if not line:
                continue
            try:
                records.append(json.loads(line))
            except json.JSONDecodeError as e:
                raise ValueError(f"{path} line {i}: bad JSON ({e.msg})")
        return records
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        for key in keys:
            if isinstance(data.get(key), list):
                return data[key]
        return [data]
    raise ValueError(f"{path}: top level must be object/array/JSONL")


def collect_events(alert_records, task_records):
    """两类数据源 -> 统一事件 [{kind, at(datetime), summary}]，按时间排序。
    时间解析不了的记录跳过（无法定位共现窗）。"""
    events = []
    for rec in alert_records:
        if not isinstance(rec, dict):
            continue
        at = parse_time(rec.get("at") or rec.get("firstSeen")
                        or rec.get("lastSeen") or rec.get("createdAt"))
        if at is None:
            continue
        summary = rec.get("title") or rec.get("detail") or \
            rec.get("fingerprint") or ""
        events.append({"kind": classify_alert(rec), "at": at,
                       "summary": sanitize(summary)})
    for rec in task_records:
        for kind, at_str, summary in classify_task_events(rec):
            at = parse_time(at_str)
            if at is None:
                continue
            events.append({"kind": kind, "at": at,
                           "summary": sanitize(summary)})
    events.sort(key=lambda e: e["at"])
    return events


def scan(events, window_min=10, min_kinds=3):
    """滑动窗找 >=min_kinds 类共现的窗，合并重叠窗，排序输出。

    窗为 [t, t+window)（左闭右开，恰在窗外边界的事件不算共现）。
    合并后每窗的起止为窗内首/末事件时间（JST 显示），种类清单、
    每类计数、代表事件（每类最早一条）。
    排序：种类数降序，同数按事件总数降序，再按起始时间升序。
    """
    window = timedelta(minutes=window_min)
    hits = []  # (start_idx, end_idx_exclusive)
    n = len(events)
    j = 0
    for i in range(n):
        if j < i:
            j = i
        while j < n and events[j]["at"] < events[i]["at"] + window:
            j += 1
        kinds = {e["kind"] for e in events[i:j]}
        if len(kinds) >= min_kinds:
            hits.append((i, j))
    merged = []
    for start, end in hits:
        if merged and start < merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    results = []
    for start, end in merged:
        chunk = events[start:end]
        counts = Counter(e["kind"] for e in chunk)
        reps = {}
        for e in chunk:
            reps.setdefault(e["kind"], e)
        results.append({
            "start": chunk[0]["at"].astimezone(JST).isoformat(),
            "end": chunk[-1]["at"].astimezone(JST).isoformat(),
            "kind_count": len(counts),
            "event_count": len(chunk),
            "kinds": sorted(counts),
            "counts": {k: counts[k] for k in sorted(counts)},
            "representatives": [
                {"kind": k,
                 "at": reps[k]["at"].astimezone(JST).isoformat(),
                 "summary": reps[k]["summary"]}
                for k in sorted(reps)],
        })
    results.sort(key=lambda r: (-r["kind_count"], -r["event_count"],
                                r["start"]))
    return results


def format_text(results, window_min, min_kinds):
    if not results:
        return (f"无共现：{window_min} 分钟窗内未出现 >={min_kinds} "
                f"类异常共现。\n")
    lines = [f"共现窗 {len(results)} 个（窗 {window_min} 分钟，"
             f"门槛 >={min_kinds} 类，时间 JST）："]
    for r in results:
        lines.append(
            f"- {r['start']} .. {r['end']}  {r['kind_count']} 类 / "
            f"{r['event_count']} 件")
        lines.append("  种类：" + "，".join(
            f"{k}×{r['counts'][k]}" for k in r["kinds"]))
        for rep in r["representatives"]:
            lines.append(f"  代表 {rep['kind']} {rep['at']} {rep['summary']}")
    return "\n".join(lines) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser(
        description="异常共现时刻扫描：同一时间窗内多类异常共现排序输出")
    ap.add_argument("--alerts", required=True,
                    help="告警历史 JSON/JSONL（/api/alerts 或 "
                         "/api/alerts/history 导出形状）")
    ap.add_argument("--tasks", required=True,
                    help="任务记录 JSON/JSONL（bus_list_tasks 形状）")
    ap.add_argument("--window-min", type=float, default=10,
                    help="共现窗分钟数（默认 10）")
    ap.add_argument("--min-kinds", type=int, default=3,
                    help="共现种类门槛（默认 3）")
    ap.add_argument("--json", action="store_true",
                    help="输出结构化 JSON 数组")
    args = ap.parse_args(argv)
    if args.window_min <= 0 or args.min_kinds < 1:
        print("error: --window-min must be > 0 and --min-kinds >= 1",
              file=sys.stderr)
        return 2
    try:
        alerts = load_records(args.alerts, ("alerts", "history"))
        tasks = load_records(args.tasks, ("tasks",))
    except ValueError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    events = collect_events(alerts, tasks)
    results = scan(events, args.window_min, args.min_kinds)
    if args.json:
        print(json.dumps(results, ensure_ascii=False, indent=2))
    else:
        sys.stdout.write(format_text(results, args.window_min,
                                     args.min_kinds))
    return 0


if __name__ == "__main__":
    sys.exit(main())
