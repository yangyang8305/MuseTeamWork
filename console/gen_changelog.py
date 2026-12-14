#!/usr/bin/env python3
"""gen_changelog.py — 从 git log 生成控制台「更新日志」数据 changelog.json（任务 #930）。

口径（与控制台更新日志页一致）：
- 最近 7 天、最多 150 条，按提交时间倒序；
- 每条字段：hash（完整哈希）、shortHash（短哈希，前 7 位）、
  timeJst（Asia/Tokyo 时间，ISO 8601 带 +09:00）、dateJst（JST 日期，
  供页面按日期分组）、title（提交标题第一行）；
- 时间一律换算到 Asia/Tokyo，不直接用 UTC 显示。

用法：
  # 在仓库里直接生成（默认读当前目录仓库，写同目录 changelog.json）
  python3 gen_changelog.py [--repo <仓库目录>] [--out changelog.json]
  # 从已导出的 git log 文本生成（每行：<完整哈希>\t<ISO 时间>\t<标题>，
  # 即 git log --date=iso-strict --pretty=format:'%H%x09%cI%x09%s' 的输出）
  python3 gen_changelog.py --input gitlog.txt --out changelog.json
  # 复现某个时点的口径（--now 缺省为当前 JST 时间）
  python3 gen_changelog.py --input gitlog.txt --now 2026-12-11T22:19:00+09:00

不写任何密钥或令牌；只读 git log / 输入文件，只写 --out 指定的 JSON。
"""
import argparse
import json
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone

try:
    from zoneinfo import ZoneInfo
    JST = ZoneInfo("Asia/Tokyo")
except Exception:  # 无 tzdata 时退回固定 UTC+9（JST 无夏令时，等价）
    JST = timezone(timedelta(hours=9), "JST")

HASH_RE = re.compile(r"^[0-9a-fA-F]{7,64}$")


def parse_iso(text):
    """解析 ISO 8601 时间；无时区信息时按 JST 理解。返回带时区的 datetime。"""
    s = str(text).strip()
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    dt = datetime.fromisoformat(s)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=JST)
    return dt


def parse_log_lines(lines):
    """解析 '<哈希>\\t<ISO 时间>\\t<标题>' 行，返回 (entries, skipped)。

    entries 为未过滤、未排序的原始条目（时间已换算 JST）；格式不合的行
    计入 skipped，不猜、不编。
    """
    entries, skipped = [], 0
    for raw in lines:
        line = raw.rstrip("\n").rstrip("\r")
        if not line.strip():
            continue
        parts = line.split("\t", 2)
        if len(parts) < 3 or not HASH_RE.match(parts[0].strip()):
            skipped += 1
            continue
        full = parts[0].strip().lower()
        try:
            when = parse_iso(parts[1]).astimezone(JST)
        except ValueError:
            skipped += 1
            continue
        title = parts[2].strip()
        entries.append({
            "hash": full,
            "shortHash": full[:7],
            "timeJst": when.isoformat(timespec="seconds"),
            "dateJst": when.strftime("%Y-%m-%d"),
            "title": title,
            "_when": when,
        })
    return entries, skipped


def build_changelog(entries, now, days=7, limit=150):
    """按口径过滤（最近 days 天、含边界）、倒序、截断到 limit 条。"""
    cutoff = now - timedelta(days=days)
    kept = [e for e in entries if cutoff <= e["_when"] <= now]
    kept.sort(key=lambda e: e["_when"], reverse=True)
    kept = kept[:limit]
    out_entries = [{k: e[k] for k in
                    ("hash", "shortHash", "timeJst", "dateJst", "title")}
                   for e in kept]
    return {
        "generatedAt": now.astimezone(JST).isoformat(timespec="seconds"),
        "timezone": "Asia/Tokyo",
        "days": days,
        "limit": limit,
        "count": len(out_entries),
        "entries": out_entries,
    }


def git_log_lines(repo, now, days, limit):
    """在仓库里跑 git log，输出与 --input 相同格式的行。"""
    since = (now - timedelta(days=days)).isoformat(timespec="seconds")
    cmd = ["git", "-C", repo, "log",
           "--since=" + since,
           "--max-count=" + str(limit),
           "--date=iso-strict",
           "--pretty=format:%H%x09%cI%x09%s"]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit("git log 失败（rc=%d）：%s"
                         % (r.returncode, r.stderr.strip()[:300]))
    return r.stdout.splitlines()


def main(argv=None):
    ap = argparse.ArgumentParser(description="生成 changelog.json（最近 7 天、最多 150 条，JST）")
    ap.add_argument("--repo", default=".", help="git 仓库目录（缺省当前目录）")
    ap.add_argument("--input", default=None,
                    help="已导出的 git log 文本文件（- 为标准输入）；给了就不跑 git")
    ap.add_argument("--out", default="changelog.json", help="输出 JSON 路径")
    ap.add_argument("--days", type=int, default=7, help="最近天数（缺省 7）")
    ap.add_argument("--limit", type=int, default=150, help="条数上限（缺省 150）")
    ap.add_argument("--now", default=None,
                    help="口径时点 ISO 时间（缺省当前 JST 时间）")
    args = ap.parse_args(argv)

    now = parse_iso(args.now).astimezone(JST) if args.now else datetime.now(JST)
    if args.input:
        if args.input == "-":
            lines = sys.stdin.read().splitlines()
        else:
            with open(args.input, encoding="utf-8") as f:
                lines = f.read().splitlines()
    else:
        lines = git_log_lines(args.repo, now, args.days, args.limit)

    entries, skipped = parse_log_lines(lines)
    data = build_changelog(entries, now, days=args.days, limit=args.limit)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("changelog: %d 条（最近 %d 天、上限 %d，跳过坏行 %d）-> %s"
          % (data["count"], args.days, args.limit, skipped, args.out))
    if data["entries"]:
        print("首条 %s %s 末条 %s %s" % (
            data["entries"][0]["shortHash"], data["entries"][0]["timeJst"],
            data["entries"][-1]["shortHash"], data["entries"][-1]["timeJst"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
