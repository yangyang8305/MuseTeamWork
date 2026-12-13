#!/usr/bin/env python3
"""Member consecutive-failure breaker suggestion (read-only, advice only).

Reads a GhostBus task export JSON (--from-json; either {"tasks": [...]} or a
bare list, same shape as inputs-20261213-1449/tasks.json) and, per member,
looks at their most recent settled tasks. When the current consecutive
failure streak reaches --threshold (default 3), it prints a stop-dispatch
*suggestion* with an evidence list. It never stops dispatch, never writes
any state, and never touches usage data.

Definitions (aligned with the export fields):
- Settled task: status in {done, cancelled, rejected}. Other statuses
  (queued/claimed/...) are ignored. The 2026-12-13 export contains only
  done/cancelled; rejected is accepted for forward compatibility.
- Member: claimedBy if present, else assignee (silent-reassignment
  originals are often unclaimed, so assignee carries the original member).
  Tasks with neither are counted as unattributed and skipped.
- Outcome, in priority order:
  1. rejected            -- status == rejected, or a review comment whose
                            first line starts with "评审：驳回" (such tasks
                            keep status done in the export, so the comment
                            is the rejection signal).
  2. silent_reassignment -- status == cancelled and a comment starting
                            with "改派" that cites no completion / no
                            activity (无完成 / 没动静 / 静默 / 零消息).
  3. cancelled           -- any other cancelled task.
  4. success             -- done and not review-rejected.
  Outcomes 1-3 are failures; success breaks the streak.
- Ordering: by settled time (history completed/cancelled time, else
  updatedAt), newest first, tie-broken by larger id first.
- --recent N (default 20) caps how many of a member's most recent settled
  tasks are considered; the streak is counted from the newest backwards
  until the first success (or the window edge).

Exit codes: 0 ok; 2 bad input (missing file, invalid JSON, wrong shape,
malformed task entry, non-positive --threshold/--recent).
"""
import argparse
import json
import sys

SETTLED = {"done", "cancelled", "rejected"}
STALL_WORDS = ("无完成", "没动静", "静默", "零消息")


def positive_int(value):
    try:
        n = int(value)
    except (TypeError, ValueError):
        raise argparse.ArgumentTypeError(f"not an integer: {value!r}")
    if n <= 0:
        raise argparse.ArgumentTypeError(f"must be a positive integer: {value!r}")
    return n


def fail(msg):
    print(f"error: {msg}", file=sys.stderr)
    return 2


def settled_time(task):
    times = [h.get("at") for h in task.get("history") or []
             if isinstance(h, dict) and h.get("action") in ("completed", "cancelled")
             and h.get("at")]
    if times:
        return max(times)
    return task.get("updatedAt") or task.get("createdAt") or ""


def classify(task):
    """Return (outcome, is_failure)."""
    status = task.get("status")
    comments = [c.get("body") or "" for c in task.get("comments") or []
                if isinstance(c, dict)]
    if status == "rejected" or any(
            body.split("\n", 1)[0].strip().startswith("评审：驳回")
            for body in comments):
        return "rejected", True
    if status == "cancelled":
        for body in comments:
            if body.startswith("改派") and any(w in body for w in STALL_WORDS):
                return "silent_reassignment", True
        return "cancelled", True
    return "success", False


def analyze(tasks, threshold, recent):
    members = {}
    unattributed = 0
    settled_total = 0
    for task in tasks:
        if task.get("status") not in SETTLED:
            continue
        settled_total += 1
        member = task.get("claimedBy") or task.get("assignee")
        if not member:
            unattributed += 1
            continue
        outcome, is_failure = classify(task)
        members.setdefault(member, []).append({
            "id": task.get("id"),
            "status": task.get("status"),
            "outcome": outcome,
            "failure": is_failure,
            "settled_at": settled_time(task),
        })
    report_members = []
    for member in sorted(members):
        entries = sorted(members[member],
                         key=lambda e: (e["settled_at"], e["id"] or 0),
                         reverse=True)
        window = entries[:recent]
        streak = []
        for entry in window:
            if entry["failure"]:
                streak.append(entry)
            else:
                break
        report_members.append({
            "member": member,
            "settled_total": len(entries),
            "considered": len(window),
            "consecutive_failures": len(streak),
            "recommend_stop_dispatch": len(streak) >= threshold,
            "evidence": streak,
            "recent_outcomes": [
                {"id": e["id"], "outcome": e["outcome"],
                 "settled_at": e["settled_at"]} for e in window],
        })
    return {
        "threshold": threshold,
        "recent": recent,
        "tasks_total": len(tasks),
        "settled_total": settled_total,
        "unattributed_settled": unattributed,
        "members": report_members,
        "recommendations": [m["member"] for m in report_members
                            if m["recommend_stop_dispatch"]],
    }


def load_tasks(path):
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    if isinstance(data, dict) and isinstance(data.get("tasks"), list):
        tasks = data["tasks"]
    elif isinstance(data, list):
        tasks = data
    else:
        raise ValueError("expected a JSON object with a 'tasks' list or a bare list")
    for i, task in enumerate(tasks):
        if not isinstance(task, dict) or "id" not in task or "status" not in task:
            raise ValueError(f"task entry #{i} is not an object with id and status")
    return tasks


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Suggest (never apply) stop-dispatch for members with "
                    "consecutive settled-task failures. Read-only.")
    parser.add_argument("--from-json", required=True,
                        help="path to task export JSON")
    parser.add_argument("--threshold", type=positive_int, default=3,
                        help="consecutive failures that trigger a suggestion (default 3)")
    parser.add_argument("--recent", type=positive_int, default=20,
                        help="most recent settled tasks considered per member (default 20)")
    parser.add_argument("--json", action="store_true", help="emit JSON")
    args = parser.parse_args(argv)
    try:
        tasks = load_tasks(args.from_json)
    except FileNotFoundError:
        return fail(f"file not found: {args.from_json}")
    except (json.JSONDecodeError, UnicodeDecodeError) as e:
        return fail(f"invalid JSON in {args.from_json}: {e}")
    except ValueError as e:
        return fail(str(e))
    report = analyze(tasks, args.threshold, args.recent)
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0
    print(f"tasks={report['tasks_total']} settled={report['settled_total']} "
          f"unattributed_settled={report['unattributed_settled']} "
          f"threshold={args.threshold} recent={args.recent}")
    for m in report["members"]:
        flag = "RECOMMEND_STOP_DISPATCH" if m["recommend_stop_dispatch"] else "ok"
        print(f"{m['member']}: settled={m['settled_total']} "
              f"considered={m['considered']} "
              f"consecutive_failures={m['consecutive_failures']} {flag}")
        for e in m["evidence"]:
            print(f"  evidence #{e['id']} outcome={e['outcome']} "
                  f"status={e['status']} settled_at={e['settled_at']}")
    if report["recommendations"]:
        print("suggestion only (nothing stopped): " +
              ", ".join(report["recommendations"]))
    else:
        print("no stop-dispatch suggestion")
    return 0


if __name__ == "__main__":
    sys.exit(main())
