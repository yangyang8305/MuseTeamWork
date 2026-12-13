#!/usr/bin/env python3
"""任务失败原因分类统计（只读）。

读任务导出 JSON（--from-json，格式同 inputs-20261213-1449/tasks.json：
顶层 {"tasks": [...]}，也接受顶层列表），把失败任务按三类统计：
  - cancelled           取消（status=cancelled 且非静默改派）
  - rejected            评审驳回（status=rejected，或评论首行以
                        「评审：驳回」开头；导出里驳回件 status 仍是 done）
  - silent_reassignment 静默改派（status=cancelled 且评论含「改派」及
                        无完成/没动静/静默/零消息等静默信号）
每件失败再按原因关键词归一类（单选，优先级从高到低）：
  安全拦截 > 用量停派 > 基线问题 > 产出缺失 > 静默 > 其他
关键词只看评论正文（与导出字段/评论对齐，口径见 report.md）。
输出三类件数与占比、原因件数与占比、每成员分布、近 7 日趋势
（按结局时间 Asia/Tokyo 自然日，窗口以 --as-of 或最晚失败结局日为末日）。
只读输入文件、只写 stdout，不写任何状态。坏输入退出 2。
"""
import argparse
import json
import sys
from collections import Counter
from datetime import date, datetime, timedelta, timezone

try:
    from zoneinfo import ZoneInfo
    JST = ZoneInfo("Asia/Tokyo")
except Exception:  # pragma: no cover - zoneinfo 缺失时退化为固定 +09:00
    JST = timezone(timedelta(hours=9))

CATEGORIES = ("cancelled", "rejected", "silent_reassignment")
CATEGORY_LABELS = {
    "cancelled": "取消",
    "rejected": "评审驳回",
    "silent_reassignment": "静默改派",
}
# 原因关键词（优先级从高到低，命中即归该类，单选）
REASON_KEYWORDS = [
    ("安全拦截", ("安全拦截", "安全检查", "拦截")),
    ("用量停派", ("用量停派", "用量", "停派", "额度")),
    ("基线问题", ("基线问题", "基线错版", "基线")),
    ("产出缺失", ("产出缺失", "交付缺失", "未写回写", "回写未完成",
                  "未随交付", "交付不完整", "不在中转共享区", "不存在",
                  "缺三格", "零产出", "无产出", "未交付", "缺失")),
    ("静默", ("静默", "没动静", "零消息", "无消息", "无完成",
              "未被领取", "从未开始", "没开始")),
]
REASONS = tuple(name for name, _ in REASON_KEYWORDS) + ("其他",)
SILENT_SIGNALS = ("无完成", "没动静", "静默", "零消息", "零产出", "未被领取")


def fail(msg):
    print(f"error: {msg}", file=sys.stderr)
    return 2


def parse_time(value):
    """ISO 时间字符串 -> aware datetime；解析不了返回 None。"""
    if not isinstance(value, str) or not value:
        return None
    text = value.strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def comments_of(task):
    out = []
    for c in task.get("comments") or []:
        if isinstance(c, dict) and isinstance(c.get("body"), str):
            out.append(c)
    return out


def classify(task):
    """返回 (category, reason, outcome_dt)；非失败返回 None。"""
    status = task.get("status")
    comments = comments_of(task)
    bodies = [c["body"] for c in comments]
    review_at = None
    for c in comments:
        if c["body"].startswith("评审：驳回"):
            review_at = parse_time(c.get("at"))
            break
    if status == "rejected" or review_at is not None or any(
            b.startswith("评审：驳回") for b in bodies):
        category = "rejected"
    elif status == "cancelled":
        silent = any("改派" in b and any(s in b for s in SILENT_SIGNALS)
                     for b in bodies)
        category = "silent_reassignment" if silent else "cancelled"
    else:
        return None
    joined = "\n".join(bodies)
    reason = "其他"
    for name, keywords in REASON_KEYWORDS:
        if any(k in joined for k in keywords):
            reason = name
            break
    outcome = review_at
    if outcome is None:
        for h in task.get("history") or []:
            if isinstance(h, dict) and h.get("action") in ("cancelled", "completed"):
                outcome = parse_time(h.get("at"))
    if outcome is None:
        outcome = parse_time(task.get("updatedAt"))
    return category, reason, outcome


def member_of(task):
    return task.get("claimedBy") or task.get("assignee") or "unattributed"


def pct(part, total):
    return round(part * 100.0 / total, 1) if total else 0.0


def summarize(tasks, as_of=None):
    failures = []
    for task in tasks:
        got = classify(task)
        if got is None:
            continue
        category, reason, outcome = got
        failures.append({
            "id": task.get("id"),
            "category": category,
            "reason": reason,
            "member": member_of(task),
            "outcome_date_jst": (outcome.astimezone(JST).date().isoformat()
                                 if outcome else None),
        })
    total = len(failures)
    by_category = Counter(f["category"] for f in failures)
    by_reason = Counter(f["reason"] for f in failures)
    members = {}
    for f in failures:
        m = members.setdefault(f["member"], {
            "total": 0,
            "by_category": Counter(),
            "by_reason": Counter(),
        })
        m["total"] += 1
        m["by_category"][f["category"]] += 1
        m["by_reason"][f["reason"]] += 1
    # 近 7 日趋势：末日 = --as-of，否则最晚失败结局日（JST）；无失败则空
    trend = []
    dates = [f["outcome_date_jst"] for f in failures if f["outcome_date_jst"]]
    if as_of is not None:
        end = as_of
    elif dates:
        end = date.fromisoformat(max(dates))
    else:
        end = None
    if end is not None:
        per_day = Counter(dates)
        per_day_cat = {}
        for f in failures:
            if f["outcome_date_jst"]:
                per_day_cat.setdefault(f["outcome_date_jst"], Counter())[f["category"]] += 1
        for i in range(6, -1, -1):
            day = end - timedelta(days=i)
            key = day.isoformat()
            trend.append({
                "date": key,
                "total": per_day.get(key, 0),
                "by_category": {c: per_day_cat.get(key, Counter()).get(c, 0)
                                for c in CATEGORIES},
            })
    return {
        "total_tasks": len(tasks),
        "total_failures": total,
        "by_category": {c: {"count": by_category.get(c, 0),
                            "pct": pct(by_category.get(c, 0), total)}
                        for c in CATEGORIES},
        "by_reason": {r: {"count": by_reason.get(r, 0),
                          "pct": pct(by_reason.get(r, 0), total)}
                      for r in REASONS},
        "by_member": {
            name: {
                "total": m["total"],
                "pct": pct(m["total"], total),
                "by_category": {c: m["by_category"].get(c, 0) for c in CATEGORIES},
                "by_reason": {r: m["by_reason"].get(r, 0) for r in REASONS},
            }
            for name, m in sorted(members.items(),
                                  key=lambda kv: (-kv[1]["total"], kv[0]))
        },
        "trend_7d": trend,
        "failures": sorted(failures, key=lambda f: (f["id"] is None, f["id"])),
    }


def load_tasks(path):
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    if isinstance(data, dict):
        tasks = data.get("tasks")
    else:
        tasks = data
    if not isinstance(tasks, list):
        raise ValueError("top level must be a list or an object with a 'tasks' list")
    for i, task in enumerate(tasks):
        if not isinstance(task, dict) or "id" not in task or "status" not in task:
            raise ValueError(f"tasks[{i}] must be an object with id and status")
    return tasks


def render_text(s):
    lines = [f"任务总数 {s['total_tasks']}，失败总数 {s['total_failures']}"]
    lines.append("按类别：")
    for c in CATEGORIES:
        v = s["by_category"][c]
        lines.append(f"  {CATEGORY_LABELS[c]}（{c}）{v['count']} 件，{v['pct']}%")
    lines.append("按原因：")
    for r in REASONS:
        v = s["by_reason"][r]
        lines.append(f"  {r} {v['count']} 件，{v['pct']}%")
    lines.append("每成员：")
    for name, m in s["by_member"].items():
        cats = "，".join(f"{CATEGORY_LABELS[c]} {m['by_category'][c]}"
                         for c in CATEGORIES)
        lines.append(f"  {name} 共 {m['total']} 件（{m['pct']}%）：{cats}")
    lines.append("近 7 日趋势（Asia/Tokyo 自然日）：")
    for day in s["trend_7d"]:
        cats = "，".join(f"{CATEGORY_LABELS[c]} {day['by_category'][c]}"
                         for c in CATEGORIES)
        lines.append(f"  {day['date']} 共 {day['total']} 件：{cats}")
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(description="任务失败原因分类统计（只读）")
    parser.add_argument("--from-json", required=True, help="任务导出 JSON 路径")
    parser.add_argument("--json", action="store_true", help="输出 JSON")
    parser.add_argument("--as-of", help="近 7 日趋势末日 YYYY-MM-DD（Asia/Tokyo），"
                                        "缺省为最晚失败结局日")
    args = parser.parse_args(argv)
    as_of = None
    if args.as_of:
        try:
            as_of = date.fromisoformat(args.as_of)
        except ValueError:
            return fail(f"bad --as-of date: {args.as_of!r}")
    try:
        tasks = load_tasks(args.from_json)
    except FileNotFoundError:
        return fail(f"file not found: {args.from_json}")
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        return fail(f"invalid JSON in {args.from_json}: {exc}")
    except ValueError as exc:
        return fail(str(exc))
    summary = summarize(tasks, as_of=as_of)
    if args.json:
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    else:
        print(render_text(summary))
    return 0


if __name__ == "__main__":
    sys.exit(main())
