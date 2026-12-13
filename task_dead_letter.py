#!/usr/bin/env python3
"""task_dead_letter.py — 任务死信清单（只读，只列不自动重派）。

口径：
- 输入为任务导出 JSON：顶层 {"tasks": [...]} 或直接数组。
  使用字段：id、title、assignee（缺失时 claimedBy）、status、createdAt（排序辅助）。
- lineage 以标题归一分组：去掉含 改派/重派/重试/代 #N/原 #N 的括号段
  （全角或半角括号），去掉行首的 【改派】/[重派]/改派： 类前缀，
  去掉行尾的 -改派/-重派/-重试 后缀，折叠空白。标题中部的
  改派/重试 等词（如功能名本身含“自动改派”）不剥离，避免误并。
- 尝试次数 = 同一 lineage 内的任务件数（每件任务计一次尝试）。
- 最终结局 = lineage 内 id 最大（最新）那件的 status。
- 死信候选：尝试次数 >= --threshold（缺省 3）且最终 status != "done"。
- 只列清单，不取消、不改派、不写任何外部系统。坏输入退出 2。
只用标准库，不读令牌。
"""
import argparse
import json
import re
import sys
from collections import defaultdict

_PAREN_MARKER = re.compile(
    r"[（(][^）)]*(?:改派|重派|重试|代\s*#\d+|原\s*#\d+)[^）)]*[）)]")
_PREFIX_MARKER = re.compile(
    r"^(?:【(?:改派|重派|重试)】|\[(?:改派|重派|重试)\]|"
    r"(?:改派|重派|重试)\s*[:：])\s*")
_SUFFIX_MARKER = re.compile(r"\s*[-—·]\s*(?:改派|重派|重试)\s*$")


def normalize_title(title):
    s = str(title).strip()
    s = _PAREN_MARKER.sub("", s)
    s = _PREFIX_MARKER.sub("", s)
    s = _SUFFIX_MARKER.sub("", s)
    s = re.sub(r"\s+", " ", s).strip(" ：:·-—")
    return s


def load_tasks(path):
    try:
        if path == "-":
            raw = sys.stdin.read()
        else:
            with open(path, "r", encoding="utf-8") as f:
                raw = f.read()
        data = json.loads(raw)
    except (OSError, ValueError) as ex:
        raise ValueError("cannot read/parse input: %s" % ex)
    if isinstance(data, dict) and isinstance(data.get("tasks"), list):
        tasks = data["tasks"]
    elif isinstance(data, list):
        tasks = data
    else:
        raise ValueError("top level must be a list or {\"tasks\": [...]}")
    for i, t in enumerate(tasks):
        if not isinstance(t, dict):
            raise ValueError("task #%d is not an object" % i)
        if not isinstance(t.get("id"), int) or isinstance(t.get("id"), bool):
            raise ValueError("task #%d missing integer id" % i)
        if not isinstance(t.get("title"), str) or not t["title"].strip():
            raise ValueError("task #%d missing title" % i)
        if not isinstance(t.get("status"), str) or not t["status"].strip():
            raise ValueError("task #%d missing status" % i)
    return tasks


def analyze(tasks, threshold):
    groups = defaultdict(list)
    for t in tasks:
        groups[normalize_title(t["title"])].append(t)
    candidates = []
    for title, items in groups.items():
        items = sorted(items, key=lambda x: x["id"])
        final = items[-1]
        if len(items) >= threshold and final["status"] != "done":
            candidates.append({
                "title": title,
                "attempts": len(items),
                "final_status": final["status"],
                "attempt_list": [{
                    "id": t["id"],
                    "member": t.get("assignee") or t.get("claimedBy") or "",
                    "status": t["status"],
                    "title": t["title"],
                } for t in items],
            })
    candidates.sort(key=lambda c: (-c["attempts"], c["attempt_list"][-1]["id"]))
    return {
        "threshold": threshold,
        "total_tasks": len(tasks),
        "lineages": len(groups),
        "candidate_count": len(candidates),
        "candidates": candidates,
    }


def render_text(result):
    lines = [
        "tasks: %d lineages: %d threshold: %d candidates: %d" % (
            result["total_tasks"], result["lineages"],
            result["threshold"], result["candidate_count"]),
    ]
    for c in result["candidates"]:
        lines.append("- [%d attempts, final %s] %s" % (
            c["attempts"], c["final_status"], c["title"]))
        for a in c["attempt_list"]:
            lines.append("    #%d %s %s" % (a["id"], a["member"], a["status"]))
    return "\n".join(lines) + "\n"


def main(argv=None):
    p = argparse.ArgumentParser(description="任务死信清单（只读）")
    p.add_argument("--from-json", required=True, help="任务导出 JSON 路径，- 为 stdin")
    p.add_argument("--threshold", type=int, default=3, help="尝试次数阈值（缺省 3）")
    p.add_argument("--json", action="store_true", help="输出 JSON")
    args = p.parse_args(argv)
    if args.threshold < 1:
        print("error: --threshold must be >= 1", file=sys.stderr)
        return 2
    try:
        tasks = load_tasks(args.from_json)
    except ValueError as ex:
        print("error: %s" % ex, file=sys.stderr)
        return 2
    result = analyze(tasks, args.threshold)
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        sys.stdout.write(render_text(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
