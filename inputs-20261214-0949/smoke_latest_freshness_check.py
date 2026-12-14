#!/usr/bin/env python3
"""smoke_latest_freshness_check.py — 冒烟最新记录新鲜度巡检。

读 smoke-latest.json（路径参数可给，默认与本脚本同目录的
smoke-latest.json），核字段 at/name/verdict：

- 新鲜（年龄 <= --max-age-hours，默认 3）且 verdict=pass：退出 0。
- 年龄超阈值（严格大于）：退出 3，指明 name 与年龄小时。
- verdict 非 pass：退出 3。
- 字段缺失 / at 不可解析 / 文件不存在 / JSON 不可解析 /
  --now 不可解析：退出 2。

--json 输出 name/at/age_hours/verdict/status（错误时另带 error，
未知字段为 null）。--now 可注入时刻供测试（ISO 8601，支持 Z；
无时区按 UTC）。at 无时区同样按 UTC。年龄为负（at 在未来）
视为新鲜，不判超龄。
"""
import argparse
import json
import os
import sys
from datetime import datetime, timezone

DEFAULT_PATH = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "smoke-latest.json")


def parse_time(text):
    """Parse ISO 8601 to aware datetime; raise ValueError on failure."""
    if not isinstance(text, str) or not text.strip():
        raise ValueError("empty timestamp")
    s = text.strip()
    if s.endswith(("Z", "z")):
        s = s[:-1] + "+00:00"
    dt = datetime.fromisoformat(s)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def emit(args, payload, human):
    if args.json:
        print(json.dumps(payload, ensure_ascii=False))
    else:
        print(human)


def fail(args, message, name=None, at=None, verdict=None):
    payload = {"name": name, "at": at, "age_hours": None,
               "verdict": verdict, "status": "error", "error": message}
    emit(args, payload, "smoke-latest freshness: error: %s" % message)
    return 2


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Check freshness of smoke-latest.json")
    parser.add_argument("path", nargs="?", default=DEFAULT_PATH,
                        help="path to smoke-latest.json "
                             "(default: same directory as this script)")
    parser.add_argument("--max-age-hours", type=float, default=3.0,
                        help="maximum age in hours (default 3)")
    parser.add_argument("--now", default=None,
                        help="inject current time (ISO 8601) for tests")
    parser.add_argument("--json", action="store_true",
                        help="output JSON with "
                             "name/at/age_hours/verdict/status")
    args = parser.parse_args(argv)
    if args.max_age_hours < 0:
        parser.error("--max-age-hours must be >= 0")

    if args.now is not None:
        try:
            now = parse_time(args.now)
        except ValueError:
            return fail(args, "--now is not a parseable timestamp: %r"
                        % args.now)
    else:
        now = datetime.now(timezone.utc)

    try:
        with open(args.path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except FileNotFoundError:
        return fail(args, "file not found: %s" % args.path)
    except (OSError, ValueError) as ex:
        return fail(args, "cannot read/parse %s: %s" % (args.path, ex))
    if not isinstance(data, dict):
        return fail(args, "%s: top level is not a JSON object" % args.path)

    name = data.get("name")
    at = data.get("at")
    verdict = data.get("verdict")
    missing = [k for k in ("at", "name", "verdict")
               if data.get(k) is None or data.get(k) == ""]
    if missing:
        return fail(args, "missing field(s): %s" % ", ".join(missing),
                    name=name if isinstance(name, str) else None,
                    at=at if isinstance(at, str) else None,
                    verdict=verdict if isinstance(verdict, str) else None)
    try:
        at_dt = parse_time(at)
    except ValueError:
        return fail(args, "at is not a parseable timestamp: %r" % (at,),
                    name=name, at=at, verdict=verdict)

    age_hours = (now - at_dt).total_seconds() / 3600.0
    stale = age_hours > args.max_age_hours
    passed = verdict == "pass"
    if stale:
        status = "stale"
    elif not passed:
        status = "fail"
    else:
        status = "ok"
    payload = {"name": name, "at": at,
               "age_hours": round(age_hours, 3),
               "verdict": verdict, "status": status}
    human = ("smoke-latest freshness: %s name=%s at=%s "
             "age_hours=%.3f max_age_hours=%s verdict=%s"
             % (status, name, at, age_hours,
                ("%g" % args.max_age_hours), verdict))
    emit(args, payload, human)
    return 0 if status == "ok" else 3


if __name__ == "__main__":
    sys.exit(main())
