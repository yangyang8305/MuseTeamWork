#!/usr/bin/env python3
"""Claimed-task age patrol (read-only).

Reads a task export JSON (a list, or an object with a "tasks" list) and
lists tasks with status=claimed whose age exceeds a threshold.

Age is measured from updatedAt (falling back to createdAt) to --now
(default: current UTC time). A task is overdue only when its age is
strictly greater than the threshold; exactly at the threshold is fine.

Exit codes: 1 = overdue claimed tasks found, 0 = none,
2 = bad input or bad parameters. No network, no token reading.

Usage:
    claimed_age_check.py <tasks.json> [--threshold-min 40]
                         [--now 2026-12-14T05:00:00Z] [--json]
"""
import argparse
import json
import sys
from datetime import datetime, timezone


def parse_time(value, what):
    """Parse an ISO-8601 timestamp; naive values are assumed UTC."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{what}: missing or not a string: {value!r}")
    text = value.strip()
    if text.endswith(("Z", "z")):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        raise ValueError(f"{what}: unparseable timestamp: {value!r}")
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def load_tasks(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except OSError as e:
        raise ValueError(f"cannot read input: {e}")
    except json.JSONDecodeError as e:
        raise ValueError(f"input is not valid JSON: {e}")
    if isinstance(data, dict):
        tasks = data.get("tasks")
        if not isinstance(tasks, list):
            raise ValueError('input object must contain a "tasks" list')
    elif isinstance(data, list):
        tasks = data
    else:
        raise ValueError("input must be a list or an object with a "
                         '"tasks" list')
    for i, task in enumerate(tasks):
        if not isinstance(task, dict):
            raise ValueError(f"tasks[{i}] is not an object")
    return tasks


def check(tasks, now, threshold_min):
    overdue = []
    claimed = 0
    for task in tasks:
        if task.get("status") != "claimed":
            continue
        claimed += 1
        stamp = task.get("updatedAt") or task.get("createdAt")
        since = parse_time(stamp, f"task {task.get('id')} updatedAt/createdAt")
        age_min = (now - since).total_seconds() / 60.0
        if age_min <= threshold_min:
            continue
        lease_min = None
        expires = task.get("claimExpiresAt")
        if expires:
            lease_min = round(
                (parse_time(expires, f"task {task.get('id')} claimExpiresAt")
                 - now).total_seconds() / 60.0, 1)
        overdue.append({
            "id": task.get("id"),
            "member": task.get("claimedBy") or task.get("assignee"),
            "ageMinutes": round(age_min, 1),
            "title": task.get("title"),
            "leaseRemainingMinutes": lease_min,
            "since": since.strftime("%Y-%m-%dT%H:%M:%SZ"),
        })
    overdue.sort(key=lambda r: r["ageMinutes"], reverse=True)
    return claimed, overdue


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="List claimed tasks older than a threshold (read-only).")
    parser.add_argument("input", help="task export JSON file")
    parser.add_argument("--threshold-min", type=float, default=40.0,
                        help="age threshold in minutes (default 40)")
    parser.add_argument("--now", default=None,
                        help="current time as ISO-8601 (default: now, UTC)")
    parser.add_argument("--json", action="store_true",
                        help="emit JSON instead of text")
    args = parser.parse_args(argv)  # argparse exits 2 on bad parameters

    if args.threshold_min < 0:
        parser.error("--threshold-min must be >= 0")  # exits 2
    try:
        now = (parse_time(args.now, "--now") if args.now
               else datetime.now(timezone.utc))
        tasks = load_tasks(args.input)
        claimed, overdue = check(tasks, now, args.threshold_min)
    except ValueError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2

    if args.json:
        print(json.dumps({
            "now": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "thresholdMin": args.threshold_min,
            "claimedCount": claimed,
            "overdueCount": len(overdue),
            "overdue": overdue,
        }, ensure_ascii=False, indent=2))
    else:
        print(f"claimed={claimed} thresholdMin={args.threshold_min:g} "
              f"overdue={len(overdue)}")
        for r in overdue:
            lease = ("-" if r["leaseRemainingMinutes"] is None
                     else f"{r['leaseRemainingMinutes']:g}")
            print(f"#{r['id']} member={r['member']} "
                  f"ageMin={r['ageMinutes']:g} leaseRemainingMin={lease} "
                  f"title={r['title']}")
    return 1 if overdue else 0


if __name__ == "__main__":
    sys.exit(main())
