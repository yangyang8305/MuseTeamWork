#!/usr/bin/env python3
"""ws_quota_snapshot.py — 共享区配额每日快照落盘（任务 #1117）。

从共享区清单 JSON 生成一条 {at, total_files, total_bytes} 快照，
追加进历史 JSON，供 ws_quota_growth.py --history 算增长速率/触顶。

输入口径（与 ws_quota_growth 同口径）：
  清单：数组，或 {"files": [...]}；每项须有 name 或 path（非空字符串），
        且有 size 或 bytes（非负整数）。
  历史：数组，或 {"snapshots": [...]}；每项须有 at / total_files /
        total_bytes。历史文件不存在时新建（数组格式）。
规则：
  同日（at 的 UTC 日期）重复跑覆盖当日条目，不重复追加；跨日追加。
  --at 可注入时间（ISO 8601，可带 Z 或时区偏移，缺省当前 UTC）。
  先全部校验后才写；写临时文件再 os.replace 原子替换。
  坏输入（清单/历史缺失或 JSON 坏、字段缺失、负数、时间坏）退出 2，
  且不写历史文件。正常退出 0。
用法：
  ws_quota_snapshot.py --from-json LISTING.json --history HISTORY.json
                       [--at 2026-12-13T00:00:00Z] [--json]
只写 --history 指定的本地历史文件；不删不写共享区。
"""
import argparse
import json
import os
import sys
import tempfile
from datetime import datetime, timezone


class BadInput(Exception):
    pass


def _read_json(path, label):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        raise BadInput("%s: file not found: %s" % (label, path))
    except (OSError, ValueError) as e:
        raise BadInput("%s: cannot read JSON: %s" % (label, e))


def _nonneg_int(value, label):
    if isinstance(value, bool) or value is None:
        raise BadInput("%s: missing or not a number" % label)
    if isinstance(value, float):
        if not value.is_integer():
            raise BadInput("%s: not an integer: %r" % (label, value))
        value = int(value)
    if not isinstance(value, int):
        raise BadInput("%s: not an integer: %r" % (label, value))
    if value < 0:
        raise BadInput("%s: negative: %d" % (label, value))
    return value


def parse_at(text, label="at"):
    if not isinstance(text, str) or not text.strip():
        raise BadInput("%s: missing time" % label)
    s = text.strip()
    try:
        if len(s) == 10:  # YYYY-MM-DD
            dt = datetime.strptime(s, "%Y-%m-%d")
        else:
            dt = datetime.fromisoformat(s.replace("Z", "+00:00")
                                        .replace("z", "+00:00"))
    except ValueError:
        raise BadInput("%s: bad time: %r" % (label, text))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def fmt_at(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_listing(path):
    data = _read_json(path, "listing")
    if isinstance(data, dict):
        files = data.get("files")
        if not isinstance(files, list):
            raise BadInput("listing: dict without files list")
    elif isinstance(data, list):
        files = data
    else:
        raise BadInput("listing: expected array or {files:[...]}")
    total_bytes = 0
    for i, item in enumerate(files):
        if not isinstance(item, dict):
            raise BadInput("listing[%d]: not an object" % i)
        name = item.get("name", item.get("path"))
        if not isinstance(name, str) or not name.strip():
            raise BadInput("listing[%d]: missing name/path" % i)
        if "size" in item:
            size = item["size"]
        elif "bytes" in item:
            size = item["bytes"]
        else:
            raise BadInput("listing[%d]: missing size/bytes" % i)
        total_bytes += _nonneg_int(size, "listing[%d] size" % i)
    return len(files), total_bytes


def parse_history(path):
    """Return (wrapper_dict_or_None, snapshots_list_validated)."""
    if not os.path.exists(path):
        return None, []
    data = _read_json(path, "history")
    if isinstance(data, dict):
        snaps = data.get("snapshots")
        if not isinstance(snaps, list):
            raise BadInput("history: dict without snapshots list")
        wrapper = data
    elif isinstance(data, list):
        snaps = data
        wrapper = None
    else:
        raise BadInput("history: expected array or {snapshots:[...]}")
    for i, snap in enumerate(snaps):
        if not isinstance(snap, dict):
            raise BadInput("history[%d]: not an object" % i)
        if "at" not in snap:
            raise BadInput("history[%d]: missing at" % i)
        parse_at(snap["at"], "history[%d] at" % i)
        if "total_files" not in snap or "total_bytes" not in snap:
            raise BadInput("history[%d]: missing total_files/total_bytes" % i)
        _nonneg_int(snap["total_files"], "history[%d] total_files" % i)
        _nonneg_int(snap["total_bytes"], "history[%d] total_bytes" % i)
    return wrapper, list(snaps)


def make_snapshot(listing_path, history_path, at_text=None):
    total_files, total_bytes = parse_listing(listing_path)
    wrapper, snaps = parse_history(history_path)
    at_dt = parse_at(at_text) if at_text else datetime.now(timezone.utc)
    snapshot = {"at": fmt_at(at_dt),
                "total_files": total_files,
                "total_bytes": total_bytes}
    day = at_dt.date()
    replaced = False
    out = []
    for snap in snaps:
        if parse_at(snap["at"]).date() == day:
            if not replaced:
                out.append(snapshot)
                replaced = True
            # 同日旧条目（包括历史里已有的同日重复）一律被本次覆盖
        else:
            out.append(snap)
    if not replaced:
        out.append(snapshot)
    out.sort(key=lambda s: parse_at(s["at"]))
    if wrapper is not None:
        payload = dict(wrapper)
        payload["snapshots"] = out
    else:
        payload = out
    # 先校验后写：临时文件写完再原子替换，坏输入到不了这里
    hist_dir = os.path.dirname(os.path.abspath(history_path))
    fd, tmp = tempfile.mkstemp(dir=hist_dir, prefix=".ws_quota_snapshot.",
                               suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
            f.write("\n")
        os.replace(tmp, history_path)
    except OSError as e:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise BadInput("history: cannot write: %s" % e)
    return {"snapshot": snapshot,
            "history_count": len(out),
            "replaced_same_day": replaced,
            "history_path": history_path}


def main(argv=None):
    p = argparse.ArgumentParser(description="共享区配额每日快照落盘")
    p.add_argument("--from-json", dest="listing", required=True,
                   help="共享区清单 JSON（数组或 {files:[...]}）")
    p.add_argument("--history", required=True,
                   help="历史快照 JSON（数组或 {snapshots:[...]}，不存在则新建）")
    p.add_argument("--at", default=None, help="注入快照时间 ISO 8601（缺省当前 UTC）")
    p.add_argument("--json", action="store_true", help="JSON 输出")
    args = p.parse_args(argv)
    try:
        result = make_snapshot(args.listing, args.history, args.at)
    except BadInput as e:
        print("error: %s" % e, file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(result, ensure_ascii=False))
    else:
        s = result["snapshot"]
        print("snapshot at=%s total_files=%d total_bytes=%d "
              "history_count=%d replaced_same_day=%s" % (
                  s["at"], s["total_files"], s["total_bytes"],
                  result["history_count"],
                  str(result["replaced_same_day"]).lower()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
