#!/usr/bin/env python3
"""评审等待时长报告：只读本地 review.json，不联网、不读令牌。

用法: review_wait_report.py <review.json> [--json] [--top N]
      [--tasks <tasks.json>]

口径:
- 无 --tasks（caliber=review-completedAt）:
  等待分钟 = decided[].at - decided[].completedAt（评审决定时刻减完成时刻）。
- 有 --tasks（caliber=task-history-completed）:
  完成时刻取任务导出 history 中 action=completed 的时刻，
  同一任务多次 completed 取最后一次；等待分钟 = decided[].at - 该完成时刻。
  任务导出缺该任务、该任务无 completed 事件、或时刻不可解析的件
  分别单列异常件数与 id，不计入统计，不静默吞。
- 中位为通常中位数（偶数件取中间两值平均）；p95 为 nearest-rank：
  升序后取第 ceil(0.95 * n) 个（1 起）。
- 统计样本为两个时间戳都可解析的 decided 件，负等待也计入统计，
  同时单列负等待件数与 id，不静默吞掉。
- completedAt 或 at 缺失/为空/不可解析的件计入缺时间戳异常，
  单列件数与 id，不计入统计样本。
- pending 件数单列，不参与等待统计。
退出码: 正常 0；坏输入（文件缺失/坏 JSON/结构不对/参数不对）2。
"""
import argparse
import json
import math
import statistics
import sys
from datetime import datetime, timezone


def parse_ts(value):
    """ISO8601 时间戳 -> aware datetime；缺失或不可解析返回 None。"""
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
    return dt


def load_review(path):
    """读并校验结构；坏输入抛 ValueError。"""
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except OSError as e:
        raise ValueError(f"文件不可读: {e}") from e
    except json.JSONDecodeError as e:
        raise ValueError(f"坏 JSON: {e}") from e
    if not isinstance(data, dict):
        raise ValueError("结构不对: 顶层必须是对象")
    for key in ("pending", "decided"):
        if key not in data or not isinstance(data[key], list):
            raise ValueError(f"结构不对: {key} 必须是数组")
    for key in ("ownerDecision",):
        if key in data and not isinstance(data[key], list):
            raise ValueError(f"结构不对: {key} 必须是数组")
    if "counts" in data and not isinstance(data["counts"], dict):
        raise ValueError("结构不对: counts 必须是对象")
    for key in ("pending", "decided"):
        for i, item in enumerate(data[key]):
            if not isinstance(item, dict):
                raise ValueError(f"结构不对: {key}[{i}] 必须是对象")
    return data


def load_tasks(path):
    """读并校验任务导出；坏输入抛 ValueError。返回 {id: task}。"""
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except OSError as e:
        raise ValueError(f"tasks 文件不可读: {e}") from e
    except json.JSONDecodeError as e:
        raise ValueError(f"tasks 坏 JSON: {e}") from e
    if not isinstance(data, dict) or not isinstance(data.get("tasks"), list):
        raise ValueError("tasks 结构不对: 顶层须为含 tasks 数组的对象")
    by_id = {}
    for i, task in enumerate(data["tasks"]):
        if not isinstance(task, dict) or "id" not in task:
            raise ValueError(f"tasks 结构不对: tasks[{i}] 须为含 id 的对象")
        history = task.get("history", [])
        if not isinstance(history, list) or any(
                not isinstance(h, dict) for h in history):
            raise ValueError(
                f"tasks 结构不对: tasks[{i}].history 须为对象数组")
        by_id[task["id"]] = task
    return by_id


def build_report(data, top_n, tasks_by_id=None):
    waits = []          # (wait_minutes, item)
    negative_ids = []
    missing_ids = []
    missing_task_ids = []
    no_completed_ids = []
    unparseable_ids = []
    for item in data["decided"]:
        decided_at = parse_ts(item.get("at"))
        if tasks_by_id is None:
            completed = parse_ts(item.get("completedAt"))
            if completed is None or decided_at is None:
                missing_ids.append(item.get("id"))
                continue
        else:
            task = tasks_by_id.get(item.get("id"))
            if task is None:
                missing_task_ids.append(item.get("id"))
                continue
            completed_events = [
                h for h in task.get("history", [])
                if h.get("action") == "completed"]
            if not completed_events:
                no_completed_ids.append(item.get("id"))
                continue
            # 多次 completed 取最后一次（history 顺序中的最后一件）
            completed = parse_ts(completed_events[-1].get("at"))
            if completed is None or decided_at is None:
                unparseable_ids.append(item.get("id"))
                continue
        wait = (decided_at - completed).total_seconds() / 60.0
        waits.append((wait, item))
        if wait < 0:
            negative_ids.append(item.get("id"))

    values = sorted(w for w, _ in waits)
    if values:
        median = statistics.median(values)
        rank = max(1, math.ceil(0.95 * len(values)))
        p95 = values[rank - 1]
    else:
        median = None
        p95 = None

    longest = sorted(waits, key=lambda pair: pair[0], reverse=True)[:top_n]
    top = [
        {
            "id": item.get("id"),
            "assignee": item.get("assignee"),
            "wait_minutes": round(wait, 6),
            "status": item.get("status"),
        }
        for wait, item in longest
    ]
    return {
        "caliber": ("task-history-completed" if tasks_by_id is not None
                    else "review-completedAt"),
        "pending_count": len(data["pending"]),
        "decided_count": len(data["decided"]),
        "valid_count": len(waits),
        "median_minutes": round(median, 6) if median is not None else None,
        "p95_minutes": round(p95, 6) if p95 is not None else None,
        "negative_wait_count": len(negative_ids),
        "negative_wait_ids": negative_ids,
        "missing_timestamp_count": len(missing_ids),
        "missing_timestamp_ids": missing_ids,
        "missing_task_count": len(missing_task_ids),
        "missing_task_ids": missing_task_ids,
        "no_completed_event_count": len(no_completed_ids),
        "no_completed_event_ids": no_completed_ids,
        "unparseable_timestamp_count": len(unparseable_ids),
        "unparseable_timestamp_ids": unparseable_ids,
        "top": top,
    }


def fmt_minutes(value):
    return "无样本" if value is None else f"{value:.3f} 分钟"


def render_text(report):
    lines = [
        f"口径 caliber: {report['caliber']}",
        f"pending 件数: {report['pending_count']}",
        f"decided 件数: {report['decided_count']}"
        f"（可算等待 {report['valid_count']} 件）",
        f"等待中位: {fmt_minutes(report['median_minutes'])}",
        f"等待 p95: {fmt_minutes(report['p95_minutes'])}",
        f"负等待异常: {report['negative_wait_count']} 件"
        f" id={report['negative_wait_ids']}",
        f"缺时间戳异常: {report['missing_timestamp_count']} 件"
        f" id={report['missing_timestamp_ids']}",
        f"缺任务异常: {report['missing_task_count']} 件"
        f" id={report['missing_task_ids']}",
        f"无 completed 事件异常: {report['no_completed_event_count']} 件"
        f" id={report['no_completed_event_ids']}",
        f"时刻不可解析异常: {report['unparseable_timestamp_count']} 件"
        f" id={report['unparseable_timestamp_ids']}",
        "最久 Top:",
    ]
    if report["top"]:
        for entry in report["top"]:
            lines.append(
                f"  #{entry['id']} {entry['assignee']}"
                f" {entry['wait_minutes']:.3f} 分钟 {entry['status']}"
            )
    else:
        lines.append("  （无）")
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(description="评审等待时长报告")
    parser.add_argument("review_json", help="review.json 路径")
    parser.add_argument("--json", action="store_true", help="JSON 输出")
    parser.add_argument("--top", type=int, default=5,
                        help="最久 Top N（默认 5）")
    parser.add_argument("--tasks", metavar="TASKS_JSON", default=None,
                        help="任务导出 tasks.json；完成时刻改取 history "
                             "中最后一次 completed")
    args = parser.parse_args(argv)
    if args.top < 0:
        parser.error("--top 不能为负数")
    try:
        data = load_review(args.review_json)
        tasks_by_id = load_tasks(args.tasks) if args.tasks else None
    except ValueError as e:
        print(f"错误: {e}", file=sys.stderr)
        return 2
    report = build_report(data, args.top, tasks_by_id)
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(render_text(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
