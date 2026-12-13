#!/usr/bin/env python3
"""audit_check_871.py - 控制台审计日志完整性只读抽查（任务 #871）。

只读：GET 控制台现网 /api/audit（8380，经 Tailscale 3130 代理）+
GhostBus bus_list_tasks(status=done) 交叉核对。不写任何接口、不改服务端、
不部署。凭证只从 600 权限文件读（bus-key.txt / worker-token.txt，
总管侧同目录无 worker 令牌时退回 chovy-agent-token.txt 候选；
可用环境变量 BUS_KEY_FILE / WORKER_TOKEN_FILE 覆盖路径），绝不打印令牌值。

接口依据：共享区基线 console-v113.html.b64 中 loadAuditLog() 调
GET /api/audit，renderAuditLog() 渲染字段 at/actor/action/target/detail。
四要素 = 时间(at)、actor、动作(action)、对象(target)。

用法：
  python3 audit_check_871.py [--limit 100] [--cross 5]
输出 JSON 摘要到 stdout：抽查条数、四要素齐全率、各字段缺失数、
动作类型分布、交叉核对结果、缺口清单（不含 detail 原文）。
"""
import argparse
import json
import os
import sys
import urllib.parse
import urllib.request
from collections import Counter

CONSOLE_BASE = "http://100.126.115.63:8380"
BUS_BASE = "http://100.126.115.63:8377"
HERE = os.path.expanduser("~/workspace/muse-fleet")
REQUIRED_FIELDS = ("at", "actor", "action", "target")


def _proxy_opener():
    hp = os.environ.get("HTTPS_PROXY", "")
    host = urllib.parse.urlparse(hp).hostname if hp else None
    proxy = ("http://%s:3130" % host) if host else None
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({"http": proxy, "https": proxy} if proxy else {}))


def fetch_audit(limit, opener=None):
    """GET /api/audit?limit=N（读接口，无鉴权头），返回条目列表。"""
    opener = opener or _proxy_opener()
    url = f"{CONSOLE_BASE}/api/audit?limit={int(limit)}"
    with opener.open(url, timeout=30) as r:
        data = json.loads(r.read().decode("utf-8"))
    audit = data.get("audit") if isinstance(data, dict) else None
    return audit if isinstance(audit, list) else []


def _read_secret(path):
    with open(path) as f:
        return f.read().strip()


def fetch_done_tasks(opener=None):
    """经 GhostBus MCP bus_list_tasks(status=done) 取中转任务记录（只读）。"""
    opener = opener or _proxy_opener()
    key = _read_secret(os.environ.get("BUS_KEY_FILE", os.path.join(HERE, "bus-key.txt")))
    _tok_env = os.environ.get("WORKER_TOKEN_FILE")
    _tok_candidates = [os.path.join(HERE, "worker-token.txt"),
                       os.path.join(HERE, "chovy-agent-token.txt")]
    _tok_path = _tok_env or next(
        (p for p in _tok_candidates if os.path.exists(p)),
        _tok_candidates[0])
    token = _read_secret(_tok_path)
    body = json.dumps({
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": {"name": "bus_list_tasks",
                   "arguments": {"status": "done", "token": token}},
    }).encode()
    req = urllib.request.Request(
        BUS_BASE + "/mcp", data=body,
        headers={"Content-Type": "application/json",
                 "Accept": "application/json, text/event-stream",
                 "x-bus-key": key, "x-agent-token": token})
    with opener.open(req, timeout=60) as r:
        d = json.loads(r.read().decode("utf-8"))
    text = d["result"]["content"][0]["text"]
    tasks = json.loads(text).get("tasks", [])
    return tasks if isinstance(tasks, list) else []


# ---- 纯函数（测试用桩数据覆盖） ----

def entry_gaps(entry):
    """返回一条审计条目缺失的四要素字段名列表（空字符串/None/缺键都算缺）。"""
    if not isinstance(entry, dict):
        return list(REQUIRED_FIELDS)
    gaps = []
    for field in REQUIRED_FIELDS:
        value = entry.get(field)
        if value is None or (isinstance(value, str) and not value.strip()):
            gaps.append(field)
    return gaps


def action_distribution(entries):
    """动作类型分布：{action: 条数}，按条数降序、名称升序稳定排序。"""
    counter = Counter(
        (e.get("action") or "(missing)") if isinstance(e, dict) else "(missing)"
        for e in entries)
    return dict(sorted(counter.items(), key=lambda kv: (-kv[1], kv[0])))


def summarize(entries):
    """抽查摘要：条数、齐全条数/齐全率、各字段缺失数、缺口清单、时间范围。"""
    total = len(entries)
    missing_by_field = {f: 0 for f in REQUIRED_FIELDS}
    gaps = []
    complete = 0
    for i, entry in enumerate(entries):
        missing = entry_gaps(entry)
        if not missing:
            complete += 1
            continue
        for f in missing:
            missing_by_field[f] += 1
        gaps.append({
            "index": i,
            "at": entry.get("at") if isinstance(entry, dict) else None,
            "actor": entry.get("actor") if isinstance(entry, dict) else None,
            "action": entry.get("action") if isinstance(entry, dict) else None,
            "target": entry.get("target") if isinstance(entry, dict) else None,
            "missing": missing,
        })
    times = [e["at"] for e in entries
             if isinstance(e, dict) and isinstance(e.get("at"), str) and e["at"]]
    return {
        "sampled": total,
        "complete": complete,
        "completeness_rate": round(complete / total, 4) if total else None,
        "missing_by_field": missing_by_field,
        "action_distribution": action_distribution(entries),
        "time_range": {"newest": max(times) if times else None,
                       "oldest": min(times) if times else None},
        "gaps": gaps,
    }


def is_reviewed(task):
    """中转任务是否已评审：评论正文以「评审」开头（控制台评审回写形态）。"""
    if not isinstance(task, dict):
        return False
    for comment in task.get("comments") or []:
        body = comment.get("body") if isinstance(comment, dict) else None
        if isinstance(body, str) and body.strip().startswith("评审"):
            return True
    return False


def reviewed_at(task):
    for comment in (task.get("comments") or []):
        if isinstance(comment, dict) and str(comment.get("body", "")).strip().startswith("评审"):
            return comment.get("at")
    return None


def cross_check(tasks, audit_entries, count=5):
    """抽最近 count 件已评审任务，核对审计里有 review.* 且 target=task:<id> 条目。"""
    reviewed = [t for t in tasks if is_reviewed(t)]
    reviewed.sort(key=lambda t: reviewed_at(t) or "", reverse=True)
    by_target = {}
    for e in audit_entries:
        if not isinstance(e, dict):
            continue
        action = e.get("action") or ""
        if action.startswith("review."):
            by_target.setdefault(e.get("target"), []).append(e)
    results = []
    for task in reviewed[:count]:
        target = f"task:{task.get('id')}"
        hits = by_target.get(target, [])
        results.append({
            "task_id": task.get("id"),
            "reviewed_at": reviewed_at(task),
            "audit_hit": bool(hits),
            "audit_actions": sorted({h.get("action") for h in hits}),
            "audit_at": [h.get("at") for h in hits],
        })
    return results


def main(argv=None):
    parser = argparse.ArgumentParser(description="控制台审计日志完整性只读抽查")
    parser.add_argument("--limit", type=int, default=100,
                        help="抽查最近条数（默认 100，要求至少 50）")
    parser.add_argument("--cross", type=int, default=5,
                        help="交叉核对的已评审任务件数（默认 5）")
    args = parser.parse_args(argv)
    if args.limit < 50:
        parser.error("--limit 至少 50")

    opener = _proxy_opener()
    # 抽查样本取最近 limit 条；交叉核对用更宽的审计池（上限 1000）避免样本窗外误报缺条目
    pool = fetch_audit(max(args.limit, 1000), opener=opener)
    sample = pool[:args.limit]
    summary = summarize(sample)
    tasks = fetch_done_tasks(opener=opener)
    summary["audit_pool_size"] = len(pool)
    summary["cross_check"] = cross_check(tasks, pool, count=args.cross)
    summary["cross_check_misses"] = [r["task_id"] for r in summary["cross_check"]
                                     if not r["audit_hit"]]
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
