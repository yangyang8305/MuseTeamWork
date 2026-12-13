#!/usr/bin/env python3
"""任务详情时间线导出（只读，命令行第一步；控制台按钮后续轮次再接）。

用法:
    python3 task_timeline_export.py <任务号> [--json] [--from-json <文件>]

数据来源:
    默认经 GhostBus 中转只读接口 bus_list_tasks 取该任务。凭证只从脚本
    同目录候选文件读、绝不打印:
      bus key: relay-key.txt（默认名）, bus-key.txt
      token:   worker-token.txt, chovy-agent-token.txt, agent-token.txt,
               token.txt（worker 候选优先，总管侧退回 chovy 候选）
    --from-json 离线模式读任务 JSON: 单任务对象、{"tasks": [...]} 或列表。

导出 Markdown 时间线: 标题、成员、状态、创建/领取/完成时间、耗时（可算
时）、正文摘要（前 200 字）、评论/事件按时间排序逐条（时间+作者+内容
摘要）。--json 输出同字段结构化 JSON。

领取/完成时间优先取 claimedAt/completedAt 字段，缺失时从 history 的
claimed/completed 事件推导（真实中转任务即此形态）。

退出码: 0 成功；1 任务不存在或数据读不到（stderr 说明）；2 参数错。
"""
import argparse
import json
import os
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

BASE = "http://100.126.115.63:8377"
KEY_FILES = ("relay-key.txt", "bus-key.txt")
TOKEN_FILES = ("worker-token.txt", "chovy-agent-token.txt",
               "agent-token.txt", "token.txt")
SUMMARY_LEN = 200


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


def summarize(text, limit=SUMMARY_LEN):
    """压成单行并截断到 limit 字（超出加省略号）。"""
    if not text:
        return ""
    flat = " ".join(str(text).split())
    if len(flat) > limit:
        return flat[:limit] + "…"
    return flat


def body_summary(text, limit=SUMMARY_LEN):
    """正文摘要: 前 limit 字（保留原文，仅截断）。"""
    if not text:
        return ""
    text = str(text)
    if len(text) > limit:
        return text[:limit] + "…"
    return text


def _history_time(task, actions, last=False):
    hits = [h.get("at") for h in task.get("history") or []
            if isinstance(h, dict) and h.get("action") in actions and h.get("at")]
    if not hits:
        return None
    return hits[-1] if last else hits[0]


def _diff(later, earlier):
    a, b = parse_time(later), parse_time(earlier)
    if a is None or b is None or a < b:
        return None
    return int(round(a - b))


def build_timeline(task):
    """评论 + history/events 合并，按时间升序（无时间/不可解析排最后）。"""
    items = []
    for c in task.get("comments") or []:
        if not isinstance(c, dict):
            continue
        items.append({
            "at": c.get("at") or c.get("createdAt"),
            "author": c.get("by") or c.get("author") or "unknown",
            "type": "comment",
            "content_summary": summarize(c.get("body") or c.get("text") or ""),
        })
    for key in ("history", "events"):
        for h in task.get(key) or []:
            if not isinstance(h, dict):
                continue
            detail = h.get("body") or h.get("detail") or h.get("note") or ""
            action = h.get("action") or h.get("type") or "event"
            content = action + (f": {detail}" if detail else "")
            items.append({
                "at": h.get("at") or h.get("createdAt"),
                "author": h.get("by") or h.get("author") or "unknown",
                "type": "event",
                "content_summary": summarize(content),
            })
    def sort_key(item):
        ts = parse_time(item["at"])
        return (ts is None, ts if ts is not None else 0.0)
    items.sort(key=sort_key)  # 稳定排序，同刻保持原顺序
    return items


def build_export(task):
    created = task.get("createdAt") or _history_time(task, ("created",))
    claimed = task.get("claimedAt") or _history_time(task, ("claimed", "claim"))
    completed = (task.get("completedAt") or task.get("doneAt")
                 or _history_time(task, ("completed", "complete", "done"), last=True))
    return {
        "id": task.get("id"),
        "title": task.get("title") or "",
        "members": {
            "from": task.get("from") or task.get("author") or task.get("creator"),
            "assignee": task.get("assignee"),
            "claimed_by": task.get("claimedBy"),
        },
        "status": task.get("status"),
        "created_at": created,
        "claimed_at": claimed,
        "completed_at": completed,
        "claim_delay_seconds": _diff(claimed, created),
        "exec_duration_seconds": _diff(completed, claimed),
        "total_duration_seconds": _diff(completed, created),
        "body_summary": body_summary(task.get("body") or ""),
        "timeline": build_timeline(task),
    }


def fmt_duration(seconds):
    if seconds is None:
        return None
    if seconds < 60:
        return f"{seconds}秒"
    if seconds < 3600:
        return f"{seconds // 60}分{seconds % 60}秒"
    return f"{seconds // 3600}时{(seconds % 3600) // 60}分{seconds % 60}秒"


def render_markdown(exp):
    m = exp["members"]
    lines = [f"# 任务 #{exp['id']} 时间线：{exp['title']}", ""]
    lines.append(f"- 成员：派发 {m['from'] or '-'} / 指派 {m['assignee'] or '-'}"
                 f" / 领取 {m['claimed_by'] or '-'}")
    lines.append(f"- 状态：{exp['status'] or '-'}")
    lines.append(f"- 创建时间：{exp['created_at'] or '-'}")
    lines.append(f"- 领取时间：{exp['claimed_at'] or '-'}")
    lines.append(f"- 完成时间：{exp['completed_at'] or '-'}")
    for label, key in (("领取延迟", "claim_delay_seconds"),
                       ("执行耗时", "exec_duration_seconds"),
                       ("总耗时", "total_duration_seconds")):
        if exp[key] is not None:
            lines.append(f"- {label}：{fmt_duration(exp[key])}（{exp[key]}秒）")
    lines += ["", "## 正文摘要", "", exp["body_summary"] or "（无正文）",
              "", "## 评论与事件", ""]
    if exp["timeline"]:
        for item in exp["timeline"]:
            lines.append(f"- {item['at'] or '-'} [{item['type']}] "
                         f"{item['author']}：{item['content_summary']}")
    else:
        lines.append("（无评论或事件）")
    return "\n".join(lines) + "\n"


def find_task(data, task_id):
    """单任务对象 / {"tasks": [...]} / 列表 -> 目标任务或 None。"""
    if isinstance(data, dict) and isinstance(data.get("tasks"), list):
        tasks = data["tasks"]
    elif isinstance(data, list):
        tasks = data
    elif isinstance(data, dict):
        tasks = [data]
    else:
        raise ValueError("任务 JSON 结构不对: 期望单任务对象、含 tasks 数组或列表")
    for task in tasks:
        if isinstance(task, dict) and str(task.get("id")) == str(task_id):
            return task
    return None


def load_from_json(path, task_id):
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    return find_task(data, task_id)


def _read_candidate(directory, names):
    for name in names:
        p = Path(directory) / name
        if p.is_file():
            return p.read_text(encoding="utf-8").strip()
    return None


def fetch_task_online(task_id):
    """经中转只读接口取任务；凭证只从脚本同目录候选文件读、绝不打印。"""
    here = Path(__file__).resolve().parent
    key = _read_candidate(here, KEY_FILES)
    token = _read_candidate(here, TOKEN_FILES)
    if not key or not token:
        raise RuntimeError(
            "脚本同目录缺少凭证文件（bus key 候选: "
            + "/".join(KEY_FILES) + "；token 候选: " + "/".join(TOKEN_FILES)
            + "），无法经中转取数；可用 --from-json 离线模式")
    hp = os.environ.get("HTTPS_PROXY", "")
    _host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
    proxy = "http://%s:3130" % _host if _host else None
    opener = urllib.request.build_opener(urllib.request.ProxyHandler(
        {"http": proxy, "https": proxy} if proxy else {}))
    body = json.dumps({
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": {"name": "bus_list_tasks", "arguments": {"token": token}},
    }).encode()
    req = urllib.request.Request(BASE + "/mcp", data=body, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": key, "x-agent-token": token})
    try:
        with opener.open(req, timeout=60) as r:
            payload = json.loads(r.read().decode())
        text = payload["result"]["content"][0]["text"]
        data = json.loads(text)
    except Exception as e:  # 不回显请求头/凭证
        raise RuntimeError(f"经中转读取任务失败: {type(e).__name__}: {e}") from None
    return find_task(data, task_id)


def main(argv=None):
    parser = argparse.ArgumentParser(description="任务详情时间线导出")
    parser.add_argument("task_id", help="任务号，如 1056 或 #1056")
    parser.add_argument("--json", action="store_true", help="结构化 JSON 输出")
    parser.add_argument("--from-json", metavar="文件",
                        help="离线模式: 从任务 JSON 文件读（单任务对象或含 tasks 数组）")
    args = parser.parse_args(argv)
    raw = str(args.task_id).strip().lstrip("#")
    try:
        task_id = int(raw)
        if task_id <= 0:
            raise ValueError
    except ValueError:
        parser.error(f"任务号必须是正整数: {args.task_id!r}")  # 退出码 2
    try:
        if args.from_json:
            task = load_from_json(args.from_json, task_id)
        else:
            task = fetch_task_online(task_id)
    except FileNotFoundError:
        print(f"error: 数据文件不存在: {args.from_json}", file=sys.stderr)
        return 1
    except (json.JSONDecodeError, UnicodeDecodeError) as e:
        print(f"error: 数据读不到（坏 JSON）: {e}", file=sys.stderr)
        return 1
    except (ValueError, RuntimeError, OSError) as e:
        print(f"error: 数据读不到: {e}", file=sys.stderr)
        return 1
    if task is None:
        print(f"error: 任务 #{task_id} 不存在", file=sys.stderr)
        return 1
    exp = build_export(task)
    if args.json:
        print(json.dumps(exp, ensure_ascii=False, indent=2))
    else:
        sys.stdout.write(render_markdown(exp))
    return 0


if __name__ == "__main__":
    sys.exit(main())
