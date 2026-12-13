#!/usr/bin/env python3
"""ws_quota_growth.py — 共享区增长速率与触顶预测（任务 #1114，只读）。

只做增长速率与触顶预测，不重复大文件 Top（ws_large_files.py）与
过期基线候选（ws_stale_baseline_scan.py）。只读本地 JSON 输入，
不删不写共享区。

用法：
  ws_quota_growth.py [--from-json LISTING.json]
                     [--history HISTORY.json]
                     [--quota-files N] [--quota-bytes N]
                     [--now 2026-12-13T20:49:00] [--json]

--from-json：共享区清单 JSON，数组或 {"files": [...]}；每项字段
  name/path（其一）与 size/bytes（其一），时间字段可选
  mtime/modified_at/updated_at/at/time/date（ISO 或 epoch 秒）。
  缺时间字段时先按路径/文件名里的日期（YYYYMMDD 或 YYYY-MM-DD）处理，
  再按 --now 注入处理，两者都标为非实测（filename/injected 计数）；
  都没有则标 unknown。单份清单只报现状，速率 unknown。
--history：多份清单快照 JSON，[{at,total_files,total_bytes},...]
  （也接受 {"snapshots": [...]}）；at 为 ISO 或 epoch 秒。按最小
  二乘线性回归算日增件数/字节速率（两快照时即两点斜率）。
--quota-files/--quota-bytes：缺省只报现状不预测；给了才输出预计
  触顶天数 = max(0, (配额-现状)/日速率)。速率 <=0 或样本不足时
  预计天数标 unknown（null），不报错；已超配额为 0 天。
现状取 --from-json 清单汇总，缺省取 --history 最新一份快照。
按顶层目录汇总件数/字节 Top5（按字节降序，根目录文件记 (root)）。

退出码：0 = 正常（含 unknown 预测）；2 = 坏输入（文件缺失、JSON
坏、字段缺失/类型错、负数、未给任何输入）。
"""
import argparse
import json
import re
import sys
from datetime import datetime, timezone

FILENAME_DATE_RE = re.compile(
    r"(20\d{2})[-_]?(0[1-9]|1[0-2])[-_]?(0[1-9]|[12]\d|3[01])")
TIME_FIELDS = ("mtime", "modified_at", "updated_at", "at", "time",
               "date")


class BadInput(Exception):
    """坏输入，退出 2。"""


def _read_json(path, what):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except OSError as ex:
        raise BadInput("%s unreadable: %s (%s)"
                       % (what, path, ex.strerror or ex))
    except (json.JSONDecodeError, UnicodeDecodeError) as ex:
        raise BadInput("%s is not valid JSON: %s (%s)"
                       % (what, path, ex))


def parse_time(value, what):
    """ISO 字符串或 epoch 秒 -> aware datetime（UTC）。"""
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        try:
            return datetime.fromtimestamp(value, tz=timezone.utc)
        except (OverflowError, OSError, ValueError):
            raise BadInput("%s: bad epoch time %r" % (what, value))
    if isinstance(value, str):
        text = value.strip()
        try:
            dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            raise BadInput("%s: bad ISO time %r" % (what, value))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    raise BadInput("%s: bad time value %r" % (what, value))


def _nonneg_number(value, what):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise BadInput("%s: not a number: %r" % (what, value))
    if value < 0:
        raise BadInput("%s: negative: %r" % (what, value))
    return value


def parse_listing(path, now):
    data = _read_json(path, "listing")
    if isinstance(data, dict):
        entries = data.get("files")
        if not isinstance(entries, list):
            raise BadInput("listing: dict without files list")
    elif isinstance(data, list):
        entries = data
    else:
        raise BadInput("listing: expected array or {files:[...]}")
    total_bytes = 0
    dirs = {}
    time_counts = {"measured": 0, "filename": 0, "injected": 0,
                   "unknown": 0}
    for i, entry in enumerate(entries):
        if not isinstance(entry, dict):
            raise BadInput("listing[%d]: not an object" % i)
        name = entry.get("name", entry.get("path"))
        if not isinstance(name, str) or not name:
            raise BadInput("listing[%d]: missing name/path" % i)
        size = entry.get("size", entry.get("bytes"))
        if size is None:
            raise BadInput("listing[%d]: missing size/bytes" % i)
        size = _nonneg_number(size, "listing[%d] size" % i)
        total_bytes += size
        top = name.strip("/").split("/", 1)[0] if "/" in name.strip("/") \
            else "(root)"
        bucket = dirs.setdefault(top, {"dir": top, "files": 0,
                                       "bytes": 0})
        bucket["files"] += 1
        bucket["bytes"] += size
        raw_time = next((entry[k] for k in TIME_FIELDS
                         if entry.get(k) is not None), None)
        if raw_time is not None:
            parse_time(raw_time, "listing[%d] time" % i)
            time_counts["measured"] += 1
        elif FILENAME_DATE_RE.search(name):
            time_counts["filename"] += 1
        elif now is not None:
            time_counts["injected"] += 1
        else:
            time_counts["unknown"] += 1
    top_dirs = sorted(dirs.values(),
                      key=lambda d: (-d["bytes"], -d["files"],
                                     d["dir"]))[:5]
    return {
        "total_files": len(entries),
        "total_bytes": total_bytes,
        "top_dirs": top_dirs,
        "time_counts": time_counts,
    }


def parse_history(path):
    data = _read_json(path, "history")
    if isinstance(data, dict):
        snaps = data.get("snapshots")
        if not isinstance(snaps, list):
            raise BadInput("history: dict without snapshots list")
    elif isinstance(data, list):
        snaps = data
    else:
        raise BadInput("history: expected array of snapshots")
    parsed = []
    for i, snap in enumerate(snaps):
        if not isinstance(snap, dict):
            raise BadInput("history[%d]: not an object" % i)
        if snap.get("at") is None:
            raise BadInput("history[%d]: missing at" % i)
        at = parse_time(snap["at"], "history[%d] at" % i)
        files = _nonneg_number(snap.get("total_files"),
                               "history[%d] total_files" % i)
        nbytes = _nonneg_number(snap.get("total_bytes"),
                                "history[%d] total_bytes" % i)
        parsed.append({"at": at, "total_files": files,
                       "total_bytes": nbytes})
    parsed.sort(key=lambda s: s["at"])
    return parsed


def linear_rate_per_day(snaps, key):
    """最小二乘斜率（单位/天）；样本<2 或时间无跨度返回 None。"""
    if len(snaps) < 2:
        return None
    t0 = snaps[0]["at"]
    xs = [(s["at"] - t0).total_seconds() / 86400.0 for s in snaps]
    ys = [float(s[key]) for s in snaps]
    n = len(xs)
    mean_x = sum(xs) / n
    mean_y = sum(ys) / n
    denom = sum((x - mean_x) ** 2 for x in xs)
    if denom == 0:
        return None
    return sum((x - mean_x) * (y - mean_y)
               for x, y in zip(xs, ys)) / denom


def predict_days(current, quota, rate):
    """预计触顶天数；无配额 None，速率不可用 'unknown'。"""
    if quota is None:
        return None
    if current >= quota:
        return 0.0
    if rate is None or rate <= 0:
        return "unknown"
    return (quota - current) / rate


def build_report(listing_path=None, history_path=None,
                 quota_files=None, quota_bytes=None, now=None):
    if not listing_path and not history_path:
        raise BadInput("no input: give --from-json and/or --history")
    for label, quota in (("quota-files", quota_files),
                         ("quota-bytes", quota_bytes)):
        if quota is not None:
            _nonneg_number(quota, label)
    if quota_files is not None and float(quota_files).is_integer():
        quota_files = int(quota_files)
    if quota_bytes is not None and float(quota_bytes).is_integer():
        quota_bytes = int(quota_bytes)
    listing = parse_listing(listing_path, now) \
        if listing_path else None
    snaps = parse_history(history_path) if history_path else []
    if listing is not None:
        current_files = listing["total_files"]
        current_bytes = listing["total_bytes"]
        current_source = "listing"
    elif snaps:
        current_files = snaps[-1]["total_files"]
        current_bytes = snaps[-1]["total_bytes"]
        current_source = "history-latest"
    else:
        raise BadInput("history has no snapshots and no listing")
    rate_files = linear_rate_per_day(snaps, "total_files")
    rate_bytes = linear_rate_per_day(snaps, "total_bytes")
    span_days = None
    if len(snaps) >= 2:
        span_days = (snaps[-1]["at"] - snaps[0]["at"]) \
            .total_seconds() / 86400.0
    return {
        "current_files": current_files,
        "current_bytes": current_bytes,
        "current_source": current_source,
        "top_dirs": listing["top_dirs"] if listing else [],
        "time_counts": listing["time_counts"] if listing else None,
        "history_snapshots": len(snaps),
        "history_span_days": span_days,
        "rate_files_per_day": rate_files,
        "rate_bytes_per_day": rate_bytes,
        "quota_files": quota_files,
        "quota_bytes": quota_bytes,
        "days_to_quota_files": predict_days(
            current_files, quota_files, rate_files),
        "days_to_quota_bytes": predict_days(
            current_bytes, quota_bytes, rate_bytes),
    }


def _fmt(value):
    if value is None:
        return "unknown"
    if isinstance(value, float):
        return "%.4g" % value
    return str(value)


def format_human(report):
    lines = [
        "current_files: %s (source: %s)"
        % (report["current_files"], report["current_source"]),
        "current_bytes: %s" % report["current_bytes"],
        "history_snapshots: %d" % report["history_snapshots"],
        "history_span_days: %s" % _fmt(report["history_span_days"]),
        "rate_files_per_day: %s"
        % _fmt(report["rate_files_per_day"]),
        "rate_bytes_per_day: %s"
        % _fmt(report["rate_bytes_per_day"]),
    ]
    if report["quota_files"] is not None:
        lines.append("days_to_quota_files: %s (quota %s)"
                     % (_fmt(report["days_to_quota_files"])
                        if report["days_to_quota_files"] != "unknown"
                        else "unknown", report["quota_files"]))
    if report["quota_bytes"] is not None:
        lines.append("days_to_quota_bytes: %s (quota %s)"
                     % (_fmt(report["days_to_quota_bytes"])
                        if report["days_to_quota_bytes"] != "unknown"
                        else "unknown", report["quota_bytes"]))
    if report["time_counts"]:
        tc = report["time_counts"]
        lines.append("time_counts: measured=%d filename=%d "
                     "injected=%d unknown=%d"
                     % (tc["measured"], tc["filename"],
                        tc["injected"], tc["unknown"]))
    for d in report["top_dirs"]:
        lines.append("top_dir: %s files=%d bytes=%s"
                     % (d["dir"], d["files"], d["bytes"]))
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(
        prog="ws_quota_growth.py",
        description="共享区增长速率与触顶预测（只读）。")
    parser.add_argument("--from-json", default=None,
                        help="共享区清单 JSON（数组或 {files:[...]}）")
    parser.add_argument("--history", default=None,
                        help="快照历史 JSON [{at,total_files,"
                             "total_bytes},...]")
    parser.add_argument("--quota-files", type=float, default=None)
    parser.add_argument("--quota-bytes", type=float, default=None)
    parser.add_argument("--now", default=None,
                        help="清单缺时间字段时注入的当前时间 ISO")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    try:
        now = parse_time(args.now, "--now") if args.now else None
        report = build_report(args.from_json, args.history,
                              args.quota_files, args.quota_bytes,
                              now=now)
    except BadInput as ex:
        if args.json:
            print(json.dumps({"ok": False, "error": str(ex)},
                             ensure_ascii=False, indent=2))
        else:
            print("ws_quota_growth: error: %s" % ex, file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(format_human(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
