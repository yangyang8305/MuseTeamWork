#!/usr/bin/env python3
"""dep_cooldown_check.py — 依赖更新冷却期核查（任务 #902，只用标准库、不连网）。

规则（来源：Uptime Kuma 2.5.0 式供应链防护，2026-12-11 考察轮新增）：
新版发布未满 14 天不采用，先记清单等冷却；安全修复例外，但必须带
CVE/GHSA 号。发布时间由清单提供，脚本不自己抓 registry。

用法：
  python3 dep_cooldown_check.py <deps.json> [--today YYYY-MM-DD]
                                [--cooldown-days 14]

输入 JSON：一个列表，或 {"dependencies": [...]}。每项字段：
  name                  依赖名（必填）
  current_version       当前版本（可选，缺省显示 -）
  candidate_version     候选新版本（必填）
  candidate_published_at 候选版发布时间（YYYY-MM-DD 或 ISO 日期时间；
                        可缺省/为 null，判「未知」不默认放行）
  security_fix          是否安全修复（可选，默认 false）
  advisory_id           CVE-YYYY-NNNN 或 GHSA-xxxx-xxxx-xxxx
                        （也认 cve / ghsa 字段；安全修复必填）

判定（日期以 Asia/Tokyo 自然日为准：发布时间带时区时先换算到
Asia/Tokyo 再取日期；无时区按 Asia/Tokyo 日期字面值；「今天」
默认取 Asia/Tokyo 当天，可用 --today 注入固定日期便于测试）：
  候选版发布满 14 天（today - 发布日 >= 14 天）  -> 可采用
  未满 14 天且非安全修复                        -> 待冷却（给出可采用日期
                                                    = 发布日 + 14 天）
  安全修复且带 CVE/GHSA 号                      -> 例外可采用
  安全修复但缺号（或号格式不对）                -> 例外缺依据
  发布时间缺失且非安全修复                      -> 未知（不默认放行）

退出码：
  0  全部可采用/例外可采用（含空清单）
  1  存在待冷却 / 例外缺依据 / 未知 中任一
  2  参数错误 / 文件不存在 / JSON 或清单格式错误
"""
import argparse
import json
import re
import sys
from datetime import date, datetime, timedelta, timezone

try:
    from zoneinfo import ZoneInfo
    TOKYO = ZoneInfo("Asia/Tokyo")
except Exception:  # pragma: no cover - 无 tzdata 时退回固定 +09:00
    TOKYO = timezone(timedelta(hours=9), "Asia/Tokyo")

ADVISORY_RE = re.compile(
    r"^(CVE-\d{4}-\d{4,}|GHSA-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4})$",
    re.IGNORECASE)

BLOCKING = ("待冷却", "例外缺依据", "未知")


class FormatError(Exception):
    pass


def parse_published(value, where):
    """发布时间 -> Asia/Tokyo 自然日 date；缺失返回 None；格式错抛错。"""
    if value is None or value == "":
        return None
    if not isinstance(value, str):
        raise FormatError("%s: candidate_published_at 须为字符串或 null" % where)
    text = value.strip()
    try:
        return date.fromisoformat(text)
    except ValueError:
        pass
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        raise FormatError(
            "%s: candidate_published_at 无法解析: %r" % (where, value))
    if dt.tzinfo is not None:
        dt = dt.astimezone(TOKYO)
    return dt.date()


def load_deps(path):
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except OSError as ex:
        raise FormatError("无法读取清单 %s: %s" % (path, ex.strerror or ex))
    except json.JSONDecodeError as ex:
        raise FormatError("清单 %s 不是合法 JSON: %s" % (path, ex))
    if isinstance(data, dict):
        deps = data.get("dependencies")
        if deps is None:
            raise FormatError('清单对象须含 "dependencies" 列表')
    else:
        deps = data
    if not isinstance(deps, list):
        raise FormatError("依赖清单须为列表（或含 dependencies 列表的对象）")
    for i, item in enumerate(deps):
        where = "dependencies[%d]" % i
        if not isinstance(item, dict):
            raise FormatError("%s: 每项须为对象" % where)
        for field in ("name", "candidate_version"):
            if not item.get(field) or not isinstance(item[field], str):
                raise FormatError("%s: 缺必填字符串字段 %s" % (where, field))
        if "security_fix" in item and not isinstance(item["security_fix"], bool):
            raise FormatError("%s: security_fix 须为布尔值" % where)
    return deps


def judge(item, today, cooldown_days):
    """返回 (判定, 说明)。"""
    advisory = (item.get("advisory_id") or item.get("cve")
                or item.get("ghsa") or "")
    advisory = str(advisory).strip()
    published = parse_published(
        item.get("candidate_published_at", item.get("published_at")),
        item["name"])
    if item.get("security_fix"):
        if advisory and ADVISORY_RE.match(advisory):
            return "例外可采用", "安全修复 %s，免冷却" % advisory.upper()
        return "例外缺依据", "安全修复须带 CVE/GHSA 号（现为 %r）" % (
            advisory or "缺失")
    if published is None:
        return "未知", "发布时间缺失，不默认放行，先补发布时间再判定"
    age = (today - published).days
    available = published + timedelta(days=cooldown_days)
    if age >= cooldown_days:
        return "可采用", "发布 %s，已满 %d 天（%d 天）" % (
            published.isoformat(), cooldown_days, age)
    return "待冷却", "发布 %s，未满 %d 天（%d 天），可采用日期 %s" % (
        published.isoformat(), cooldown_days, age, available.isoformat())


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="依赖更新冷却期核查（未满 14 天不采用，安全修复例外须带号）")
    parser.add_argument("deps", help="依赖清单 JSON 路径")
    parser.add_argument("--today", help="注入的「今天」YYYY-MM-DD"
                        "（默认 Asia/Tokyo 当天）")
    parser.add_argument("--cooldown-days", type=int, default=14,
                        help="冷却天数（默认 14）")
    args = parser.parse_args(argv)
    if args.cooldown_days < 0:
        parser.error("--cooldown-days 不得为负数")
    if args.today:
        try:
            today = date.fromisoformat(args.today)
        except ValueError:
            parser.error("--today 须为 YYYY-MM-DD: %r" % args.today)
    else:
        today = datetime.now(TOKYO).date()
    try:
        deps = load_deps(args.deps)
        results = [(item, judge(item, today, args.cooldown_days))
                   for item in deps]
    except FormatError as ex:
        print("格式错误: %s" % ex, file=sys.stderr)
        return 2
    print("依赖冷却核查（今天 %s Asia/Tokyo，冷却 %d 天，共 %d 项）"
          % (today.isoformat(), args.cooldown_days, len(results)))
    blocked = 0
    for item, (verdict, note) in results:
        published = item.get("candidate_published_at",
                             item.get("published_at")) or "-"
        print("- %s %s -> %s（发布 %s）: %s；%s" % (
            item["name"], item.get("current_version") or "-",
            item["candidate_version"], published, verdict, note))
        if verdict in BLOCKING:
            blocked += 1
    if not results:
        print("清单为空：无第三方依赖需核查。")
    print("汇总: %d 项，阻断 %d 项（待冷却/例外缺依据/未知）"
          % (len(results), blocked))
    return 1 if blocked else 0


if __name__ == "__main__":
    sys.exit(main())
