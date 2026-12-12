#!/usr/bin/env python3
"""任务耗时分位数报告（只读）。

用法:
    python3 task_duration_report.py --input tasks.json [--json]

输入: JSON list，或 {"tasks": [...]}。每项字段:
    id, assignee, status, createdAt, claimedAt, completedAt
    时间为 ISO 8601（带 Z 或偏移）。只统计 status == "done" 的任务。

口径:
    领取延迟秒 = claimedAt - createdAt
    执行耗时秒 = completedAt - claimedAt
    中位: 排序后中间值（偶数个取中间两数均值）
    p95: 最近秩法，排序后第 ceil(0.95 * n) 个（1 起）
    样本 < 2 时分位数标 "insufficient"，不报错。
    缺 claimedAt/completedAt（或时间不可解析/负值）时跳过对应统计并计数:
    skipped_claim / skipped_exec 分别计数，skipped 为两者之和。
    执行耗时 > 1800 秒的任务 id 列入 over_1800。

不连中转、不读令牌、不写共享区。输入缺失/坏 JSON/结构不对时
向 stderr 报错并以非 0 退出。
"""
import argparse
import json
import math
import sys
from datetime import datetime, timezone

INSUFFICIENT = "insufficient"
OVER_SECONDS = 1800


def parse_time(value):
    """ISO 时间字符串 -> epoch 秒（float）；缺失/不可解析返回 None。"""
    if not value or not isinstance(value, str):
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
    return dt.timestamp()


def median(values):
    s = sorted(values)
    n = len(s)
    mid = n // 2
    if n % 2:
        return s[mid]
    return (s[mid - 1] + s[mid]) / 2


def p95(values):
    s = sorted(values)
    rank = math.ceil(0.95 * len(s))
    return s[max(0, rank - 1)]


def summarize(values):
    """样本 < 2 时中位/p95 均标 insufficient。"""
    if len(values) < 2:
        return INSUFFICIENT, INSUFFICIENT
    return median(values), p95(values)


def clean_number(x):
    if isinstance(x, float) and x.is_integer():
        return int(x)
    return x


def build_report(tasks):
    members = {}
    for task in tasks:
        if not isinstance(task, dict):
            continue
        if task.get("status") != "done":
            continue
        name = task.get("assignee") or "unknown"
        m = members.setdefault(name, {
            "assignee": name,
            "done": 0,
            "_claim": [],
            "_exec": [],
            "skipped_claim": 0,
            "skipped_exec": 0,
            "over_1800": [],
        })
        m["done"] += 1
        created = parse_time(task.get("createdAt"))
        claimed = parse_time(task.get("claimedAt"))
        completed = parse_time(task.get("completedAt"))
        # 真实中转导出无 claimedAt/completedAt 字段，时刻在 history 里
        # （2026-12-13 02:49 轮总管真跑发现）：缺失时回退 history，
        # claimed 取首次、completed 取末次（改派后多次领取以首次计延迟）。
        if claimed is None or completed is None:
            for h in task.get("history") or []:
                if not isinstance(h, dict):
                    continue
                if claimed is None and h.get("action") == "claimed":
                    claimed = parse_time(h.get("at"))
                if h.get("action") == "completed":
                    completed = parse_time(h.get("at")) or completed
        if created is not None and claimed is not None and claimed >= created:
            m["_claim"].append(claimed - created)
        else:
            m["skipped_claim"] += 1
        if claimed is not None and completed is not None and completed >= claimed:
            dur = completed - claimed
            m["_exec"].append(dur)
            if dur > OVER_SECONDS:
                m["over_1800"].append(task.get("id"))
        else:
            m["skipped_exec"] += 1
    report = []
    for name in sorted(members):
        m = members[name]
        claim_med, claim_p95 = summarize(m["_claim"])
        exec_med, exec_p95 = summarize(m["_exec"])
        report.append({
            "assignee": name,
            "done": m["done"],
            "claim_samples": len(m["_claim"]),
            "claim_median_seconds": clean_number(claim_med) if claim_med != INSUFFICIENT else INSUFFICIENT,
            "claim_p95_seconds": clean_number(claim_p95) if claim_p95 != INSUFFICIENT else INSUFFICIENT,
            "exec_samples": len(m["_exec"]),
            "exec_median_seconds": clean_number(exec_med) if exec_med != INSUFFICIENT else INSUFFICIENT,
            "exec_p95_seconds": clean_number(exec_p95) if exec_p95 != INSUFFICIENT else INSUFFICIENT,
            "over_1800": m["over_1800"],
            "skipped_claim": m["skipped_claim"],
            "skipped_exec": m["skipped_exec"],
            "skipped": m["skipped_claim"] + m["skipped_exec"],
        })
    return report


def fmt(value):
    return value if value == INSUFFICIENT else f"{value}s"


def print_text(report):
    if not report:
        print("no done tasks")
        return
    for m in report:
        over = ",".join(str(i) for i in m["over_1800"]) or "-"
        print(
            f"{m['assignee']}: done={m['done']} "
            f"claim_median={fmt(m['claim_median_seconds'])} "
            f"claim_p95={fmt(m['claim_p95_seconds'])} "
            f"(n={m['claim_samples']}) "
            f"exec_median={fmt(m['exec_median_seconds'])} "
            f"exec_p95={fmt(m['exec_p95_seconds'])} "
            f"(n={m['exec_samples']}) "
            f"over_1800=[{over}] "
            f"skipped={m['skipped']} "
            f"(claim={m['skipped_claim']}, exec={m['skipped_exec']})"
        )


def load_tasks(path):
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if isinstance(data, dict):
        tasks = data.get("tasks")
        if not isinstance(tasks, list):
            raise ValueError('expected a JSON list or {"tasks": [...]}')
        return tasks
    if isinstance(data, list):
        return data
    raise ValueError('expected a JSON list or {"tasks": [...]}')


def main(argv=None):
    parser = argparse.ArgumentParser(description="任务耗时分位数报告")
    parser.add_argument("--input", required=True, help="任务 JSON 文件路径")
    parser.add_argument("--json", action="store_true", help="机器可读 JSON 输出")
    args = parser.parse_args(argv)
    try:
        tasks = load_tasks(args.input)
    except FileNotFoundError:
        print(f"error: input not found: {args.input}", file=sys.stderr)
        return 2
    except (json.JSONDecodeError, UnicodeDecodeError) as e:
        print(f"error: bad JSON in {args.input}: {e}", file=sys.stderr)
        return 2
    except ValueError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    except OSError as e:
        print(f"error: cannot read {args.input}: {e}", file=sys.stderr)
        return 2
    report = build_report(tasks)
    if args.json:
        print(json.dumps({"members": report}, ensure_ascii=False, indent=2))
    else:
        print_text(report)
    return 0


if __name__ == "__main__":
    sys.exit(main())
