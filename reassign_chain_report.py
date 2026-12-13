#!/usr/bin/env python3
"""reassign_chain_report.py — 改派链追踪清单（只读）。

输入两路 JSON：
  --history  auto-reassign 导出，形状 {enabled, history, mtime}（也接受裸数组）。
             history 每条真实字段（2026-12-13 实测）：at, taskId, from, to,
             newTaskId, reason, condition, outcome, count
             （个别条目另有 error/step 或 soulSkipped，本脚本不依赖）。
             outcome 取值实测：reassigned / alert-only / deferred / failed；
             只有 reassigned 条目带非空 newTaskId（41/77），其余 newTaskId 为 null。
  --tasks    任务导出数组，每件含 id, status, assignee 等字段。

口径：
  - 一条带 newTaskId 的 history 条目是一段替代边：原号 taskId -> 新号 newTaskId，
    执行成员取 history 的 to（与任务导出中新任务 assignee 实测一致），
    结局取任务导出里末端任务的 status。
  - 按边串链：新号若又是另一条边的原号，则继续串下去（两段改派 A->B->C）。
  - 链长 chain_length = 链上任务节点数（单段改派链长 2，两段链长 3）；
    hops = 替代段数 = chain_length - 1。分布与清单同时给出两种口径。
  - 不带 newTaskId 的条目（alert-only/deferred/failed）没有产生替代任务，
    不建链，只在汇总里按 outcome 计数，便于核对 history 条数与链数关系。
  - 最终仍未完成 = 链末端 status 非 "done"（含任务导出里查不到该号，
    status 记为 null 并列入未完成，另在 missing_task_ids 里点名）。
  - 同一原号指向多个不同新号（分叉）或成环，视为坏输入，退出 2。
    完全相同的重复边去重并计数，不算坏输入。

用法：
  python3 reassign_chain_report.py --history auto-reassign.json --tasks tasks.json
  python3 reassign_chain_report.py --history ... --tasks ... --json

退出码：0 正常；2 坏输入（文件缺失、JSON 损坏、字段缺失/类型不对、分叉、成环）。
只读：不写任何文件，不改输入。
"""
import argparse
import json
import sys
from collections import Counter


class BadInput(Exception):
    pass


def _is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def load_json(path, what):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        raise BadInput("%s 文件不存在: %s" % (what, path))
    except OSError as e:
        raise BadInput("%s 文件读不了: %s (%s)" % (what, path, e))
    except json.JSONDecodeError as e:
        raise BadInput("%s 不是合法 JSON: %s (%s)" % (what, path, e))


def parse_history(data):
    if isinstance(data, dict):
        hist = data.get("history")
        if not isinstance(hist, list):
            raise BadInput("history 输入缺少 history 数组")
    elif isinstance(data, list):
        hist = data
    else:
        raise BadInput("history 输入应为对象或数组")
    for i, entry in enumerate(hist):
        if not isinstance(entry, dict):
            raise BadInput("history[%d] 不是对象" % i)
        if not _is_int(entry.get("taskId")):
            raise BadInput("history[%d].taskId 缺失或不是整数" % i)
        new_id = entry.get("newTaskId")
        if new_id is not None and not _is_int(new_id):
            raise BadInput("history[%d].newTaskId 不是整数或 null" % i)
        outcome = entry.get("outcome")
        if outcome is not None and not isinstance(outcome, str):
            raise BadInput("history[%d].outcome 不是字符串" % i)
    return hist


def parse_tasks(data):
    if isinstance(data, dict):
        tasks = data.get("tasks")
        if not isinstance(tasks, list):
            raise BadInput("tasks 输入缺少 tasks 数组")
    elif isinstance(data, list):
        tasks = data
    else:
        raise BadInput("tasks 输入应为数组或对象")
    by_id = {}
    for i, task in enumerate(tasks):
        if not isinstance(task, dict):
            raise BadInput("tasks[%d] 不是对象" % i)
        if not _is_int(task.get("id")):
            raise BadInput("tasks[%d].id 缺失或不是整数" % i)
        if task["id"] in by_id:
            raise BadInput("tasks 里任务号重复: %d" % task["id"])
        status = task.get("status")
        if status is not None and not isinstance(status, str):
            raise BadInput("tasks[%d].status 不是字符串" % i)
        by_id[task["id"]] = task
    return by_id


def build_report(history, tasks_by_id):
    outcome_counts = Counter()
    edges = {}          # taskId -> step dict
    duplicate_edges = 0
    non_edge = 0
    for entry in history:
        outcome = entry.get("outcome") or "(missing)"
        outcome_counts[outcome] += 1
        new_id = entry.get("newTaskId")
        if new_id is None:
            non_edge += 1
            continue
        src = entry["taskId"]
        if new_id == src:
            raise BadInput("history 里任务 #%d 改派给自己，成环" % src)
        step = {
            "from_task_id": src,
            "to_task_id": new_id,
            "from_member": entry.get("from"),
            "to_member": entry.get("to"),
            "outcome": entry.get("outcome"),
            "condition": entry.get("condition"),
            "at": entry.get("at"),
        }
        if src in edges:
            if edges[src]["to_task_id"] == new_id:
                duplicate_edges += 1
                continue
            raise BadInput(
                "任务 #%d 分叉改派到 #%d 与 #%d，无法串成单链"
                % (src, edges[src]["to_task_id"], new_id))
        edges[src] = step

    # 一个新号被多个原号指向同样是分叉（汇合），链的归属不清，算坏输入。
    seen_dst = {}
    for src, step in edges.items():
        dst = step["to_task_id"]
        if dst in seen_dst:
            raise BadInput(
                "任务 #%d 与 #%d 都改派到 #%d，链汇合无法串联"
                % (seen_dst[dst], src, dst))
        seen_dst[dst] = src

    destinations = set(seen_dst)
    roots = sorted(src for src in edges if src not in destinations)

    chains = []
    visited = set()
    for root in roots:
        task_ids = [root]
        steps = []
        cur = root
        while cur in edges:
            if cur in visited:
                raise BadInput("改派链成环，涉及任务 #%d" % cur)
            visited.add(cur)
            step = edges[cur]
            steps.append(step)
            cur = step["to_task_id"]
            task_ids.append(cur)
        terminal_id = task_ids[-1]
        terminal_task = tasks_by_id.get(terminal_id)
        terminal_status = terminal_task.get("status") if terminal_task else None
        terminal_assignee = None
        if terminal_task is not None:
            terminal_assignee = terminal_task.get("assignee")
        if terminal_assignee is None and steps:
            terminal_assignee = steps[-1]["to_member"]
        chains.append({
            "root_task_id": root,
            "task_ids": task_ids,
            "chain_length": len(task_ids),
            "hops": len(steps),
            "steps": steps,
            "terminal_task_id": terminal_id,
            "terminal_status": terminal_status,
            "terminal_assignee": terminal_assignee,
            "finished": terminal_status == "done",
        })

    if len(visited) != len(edges):
        # 有边不在任何根出发的链上，只可能是环（环上没有根）。
        leftover = sorted(set(edges) - visited)
        raise BadInput("改派链成环，涉及任务 %s"
                       % ", ".join("#%d" % i for i in leftover))

    chains.sort(key=lambda c: c["root_task_id"])
    length_dist = Counter(c["chain_length"] for c in chains)
    hops_dist = Counter(c["hops"] for c in chains)
    missing = sorted({
        tid for c in chains for tid in c["task_ids"] if tid not in tasks_by_id
    })

    return {
        "history_entries": len(history),
        "outcome_counts": dict(sorted(outcome_counts.items())),
        "edge_count": len(edges),
        "non_edge_entries": non_edge,
        "duplicate_edges": duplicate_edges,
        "tasks_in_export": len(tasks_by_id),
        "chain_count": len(chains),
        "chain_length_distribution": {
            str(k): length_dist[k] for k in sorted(length_dist)},
        "hops_distribution": {str(k): hops_dist[k] for k in sorted(hops_dist)},
        "missing_task_ids": missing,
        "chains": chains,
        "long_chains": [c for c in chains if c["chain_length"] >= 2],
        "multi_hop_chains": [c for c in chains if c["hops"] >= 2],
        "unfinished_chains": [c for c in chains if not c["finished"]],
    }


def _chain_line(c):
    path = " -> ".join("#%d" % i for i in c["task_ids"])
    members = " -> ".join(
        "%s" % (s["to_member"] if s["to_member"] is not None else "?")
        for s in c["steps"])
    status = c["terminal_status"] if c["terminal_status"] is not None else "unknown(导出缺失)"
    return ("  %s | 链长 %d（%d 段）| 执行成员 %s | 末端 #%d status=%s assignee=%s"
            % (path, c["chain_length"], c["hops"], members,
               c["terminal_task_id"], status, c["terminal_assignee"]))


def render_text(r):
    lines = []
    lines.append("改派链追踪清单")
    lines.append("history 条数: %d（outcome 分布: %s）" % (
        r["history_entries"],
        ", ".join("%s=%d" % kv for kv in r["outcome_counts"].items()) or "无"))
    lines.append("替代边: %d 条；无替代任务条目: %d 条；重复边去重: %d 条" % (
        r["edge_count"], r["non_edge_entries"], r["duplicate_edges"]))
    lines.append("任务导出: %d 件" % r["tasks_in_export"])
    lines.append("链总数: %d" % r["chain_count"])
    lines.append("链长分布（节点数）: %s" % (
        ", ".join("长%s=%s条" % kv
                  for kv in r["chain_length_distribution"].items()) or "无"))
    lines.append("段数分布（hops）: %s" % (
        ", ".join("%s段=%s条" % kv for kv in r["hops_distribution"].items())
        or "无"))
    if r["missing_task_ids"]:
        lines.append("任务导出里查不到的链上任务号: %s"
                     % ", ".join("#%d" % i for i in r["missing_task_ids"]))
    lines.append("")
    lines.append("链长不小于 2 的链（%d 条）:" % len(r["long_chains"]))
    for c in r["long_chains"]:
        lines.append(_chain_line(c))
    lines.append("")
    lines.append("多段改派链（hops 不小于 2，%d 条）:" % len(r["multi_hop_chains"]))
    for c in r["multi_hop_chains"]:
        lines.append(_chain_line(c))
    lines.append("")
    lines.append("最终仍未完成的链（末端 status 非 done，%d 条）:"
                 % len(r["unfinished_chains"]))
    for c in r["unfinished_chains"]:
        lines.append(_chain_line(c))
    return "\n".join(lines) + "\n"


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="改派链追踪清单：按原任务号串替代链，报链数、链长分布与未完成链。")
    parser.add_argument("--history", required=True,
                        help="auto-reassign history JSON 路径")
    parser.add_argument("--tasks", required=True, help="任务导出 JSON 路径")
    parser.add_argument("--json", action="store_true", help="输出 JSON")
    args = parser.parse_args(argv)
    try:
        history = parse_history(load_json(args.history, "history"))
        tasks_by_id = parse_tasks(load_json(args.tasks, "tasks"))
        report = build_report(history, tasks_by_id)
    except BadInput as e:
        print("error: %s" % e, file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        sys.stdout.write(render_text(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
