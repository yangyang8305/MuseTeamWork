#!/usr/bin/env python3
"""maintenance_window.py - 维护窗口预登记判定模块（任务 #918）。

纯判定模块，不接控制台、不部署、不碰现网告警数据。零第三方依赖。

登记文件 JSON 格式：
  {"windows": [{"id": "...", "target": "...",
                "startsAt": "ISO8601 带时区", "endsAt": "ISO8601 带时区",
                "reason": "...", "createdBy": "...",
                "createdAt": "ISO8601 带时区",
                "kinds": ["..."]  # 可选，缺省压该对象全部 kind
               }]}
也接受裸数组 [...] 作为窗口列表。坏文件/字段缺失/无时区时间明确报错
（RegistryError），不静默吞。

告警最小形状（本模块定义，控制台接入时再与现网字段对齐）：
  {"target": "对象标识", "kind": "告警种类", "at": "ISO8601 带时区或 datetime"}
被压记录最小形状（summary 用）：
  {"windowId": "压住它的窗口 id", "target": ..., "kind": ..., "at": ...}

匹配规则：
  - 窗口 target 精确等于告警 target，或窗口 target 为 "*"（全压）。
  - 窗口写了 kinds 时，只压 kind 在 kinds 内的告警；未写 kinds 压全部 kind。
  - 时间区间为 [startsAt, endsAt)：startsAt 时刻起压，endsAt 时刻起恢复。
  - 多个窗口同时压住时返回登记顺序中第一个命中的窗口 id。

CLI 退出码：check 压住 0 / 不压 1 / 参数或登记文件错误 2；
其余子命令成功 0、错误 2。
"""
import argparse
import json
import sys
from datetime import datetime, timezone

REQUIRED_FIELDS = ("id", "target", "startsAt", "endsAt",
                   "reason", "createdBy", "createdAt")


class RegistryError(ValueError):
    """登记文件或输入不合法。"""


def parse_time(value, field="time"):
    """解析 ISO8601 时间，必须带时区；datetime 输入同样要求带时区。"""
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, str):
        text = value.strip()
        if text.endswith(("Z", "z")):
            text = text[:-1] + "+00:00"
        try:
            dt = datetime.fromisoformat(text)
        except ValueError:
            raise RegistryError(f"{field} 不是合法 ISO8601 时间: {value!r}")
    else:
        raise RegistryError(f"{field} 必须是 ISO8601 字符串: {value!r}")
    if dt.tzinfo is None or dt.utcoffset() is None:
        raise RegistryError(f"{field} 必须带时区: {value!r}")
    return dt


def validate_window(window, index=None):
    where = f"windows[{index}]" if index is not None else "window"
    if not isinstance(window, dict):
        raise RegistryError(f"{where} 必须是对象")
    for field in REQUIRED_FIELDS:
        if field not in window or window[field] in (None, ""):
            raise RegistryError(f"{where} 缺少必填字段 {field}")
        if not isinstance(window[field], str):
            raise RegistryError(f"{where}.{field} 必须是字符串")
    starts = parse_time(window["startsAt"], f"{where}.startsAt")
    ends = parse_time(window["endsAt"], f"{where}.endsAt")
    parse_time(window["createdAt"], f"{where}.createdAt")
    if ends <= starts:
        raise RegistryError(f"{where}.endsAt 必须晚于 startsAt")
    kinds = window.get("kinds")
    if kinds is not None:
        if (not isinstance(kinds, list) or not kinds
                or not all(isinstance(k, str) and k for k in kinds)):
            raise RegistryError(f"{where}.kinds 必须是非空字符串数组")
    return window


def validate_registry(data):
    if isinstance(data, dict):
        if "windows" not in data:
            raise RegistryError("登记文件缺少 windows 字段")
        windows = data["windows"]
    elif isinstance(data, list):
        windows = data
    else:
        raise RegistryError("登记文件必须是 {\"windows\": [...]} 或窗口数组")
    if not isinstance(windows, list):
        raise RegistryError("windows 必须是数组")
    seen = set()
    for i, window in enumerate(windows):
        validate_window(window, i)
        if window["id"] in seen:
            raise RegistryError(f"窗口 id 重复: {window['id']}")
        seen.add(window["id"])
    return windows


def load_registry(path):
    """读登记文件，返回窗口列表；文件不存在返回空列表，坏文件报错。"""
    try:
        with open(path, encoding="utf-8") as f:
            text = f.read()
    except FileNotFoundError:
        return []
    except OSError as e:
        raise RegistryError(f"读登记文件失败 {path}: {e}")
    try:
        data = json.loads(text)
    except json.JSONDecodeError as e:
        raise RegistryError(f"登记文件不是合法 JSON {path}: {e}")
    return validate_registry(data)


def save_registry(path, windows):
    validate_registry({"windows": windows})
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"windows": windows}, f, ensure_ascii=False, indent=2)
        f.write("\n")


def add_window(path, window):
    windows = load_registry(path)
    validate_window(window)
    if any(w["id"] == window["id"] for w in windows):
        raise RegistryError(f"窗口 id 已存在: {window['id']}")
    windows.append(window)
    save_registry(path, windows)
    return window


def window_status(window, now):
    """生效 active / 未开始 upcoming / 已过期 expired。"""
    validate_window(window)
    now = parse_time(now, "now")
    if now < parse_time(window["startsAt"], "startsAt"):
        return "upcoming"
    if now >= parse_time(window["endsAt"], "endsAt"):
        return "expired"
    return "active"


def is_suppressed(alert, windows):
    """告警被窗口压住返回窗口 id，否则 None。"""
    if not isinstance(alert, dict):
        raise RegistryError("alert 必须是对象")
    for field in ("target", "at"):
        if field not in alert or alert[field] in (None, ""):
            raise RegistryError(f"alert 缺少必填字段 {field}")
    at = parse_time(alert["at"], "alert.at")
    kind = alert.get("kind")
    for window in validate_registry({"windows": list(windows)}):
        if window["target"] != "*" and window["target"] != alert["target"]:
            continue
        kinds = window.get("kinds")
        if kinds is not None and kind not in kinds:
            continue
        starts = parse_time(window["startsAt"], "startsAt")
        ends = parse_time(window["endsAt"], "endsAt")
        if starts <= at < ends:
            return window["id"]
    return None


def summarize(records, windows=None):
    """汇总每窗口被压条数。records 为被压记录列表（含 windowId）；
    给了 windows 时，未被压过的登记窗口也以 0 出现。"""
    if not isinstance(records, list):
        raise RegistryError("records 必须是数组")
    counts = {}
    if windows is not None:
        for window in validate_registry({"windows": list(windows)}):
            counts[window["id"]] = 0
    for i, record in enumerate(records):
        if not isinstance(record, dict) or not record.get("windowId"):
            raise RegistryError(f"records[{i}] 缺少 windowId")
        counts[record["windowId"]] = counts.get(record["windowId"], 0) + 1
    return counts


def _now_iso():
    return datetime.now(timezone.utc).isoformat()


def build_parser():
    p = argparse.ArgumentParser(description="维护窗口预登记判定（#918）")
    p.add_argument("--file", default="maintenance_windows.json",
                   help="登记文件路径（默认 maintenance_windows.json）")
    sub = p.add_subparsers(dest="cmd", required=True)

    a = sub.add_parser("add", help="登记一个窗口")
    a.add_argument("--id", required=True)
    a.add_argument("--target", required=True, help="对象标识，* 为全部")
    a.add_argument("--starts-at", required=True, help="ISO8601 带时区")
    a.add_argument("--ends-at", required=True, help="ISO8601 带时区")
    a.add_argument("--reason", required=True)
    a.add_argument("--created-by", required=True)
    a.add_argument("--created-at", default=None, help="缺省为当前 UTC")
    a.add_argument("--kinds", default=None,
                   help="逗号分隔的 kind 列表；缺省压全部 kind")

    lst = sub.add_parser("list", help="列窗口含状态")
    lst.add_argument("--now", default=None, help="ISO8601 带时区，缺省当前时刻")

    c = sub.add_parser("check", help="判告警压不压：压住退出 0，不压 1，错误 2")
    c.add_argument("--target", required=True)
    c.add_argument("--kind", default=None)
    c.add_argument("--at", required=True, help="ISO8601 带时区")

    s = sub.add_parser("summary", help="汇总每窗口被压条数")
    s.add_argument("--records", required=True,
                   help="被压记录 JSON 文件（数组，每条含 windowId）")
    return p


def main(argv=None):
    args = build_parser().parse_args(argv)
    try:
        if args.cmd == "add":
            window = {
                "id": args.id, "target": args.target,
                "startsAt": args.starts_at, "endsAt": args.ends_at,
                "reason": args.reason, "createdBy": args.created_by,
                "createdAt": args.created_at or _now_iso(),
            }
            if args.kinds:
                window["kinds"] = [k.strip() for k in args.kinds.split(",")
                                   if k.strip()]
            add_window(args.file, window)
            print(f"added {window['id']}")
            return 0
        if args.cmd == "list":
            now = parse_time(args.now, "--now") if args.now else \
                datetime.now(timezone.utc)
            for window in load_registry(args.file):
                print(f"{window['id']}\t{window_status(window, now)}\t"
                      f"{window['target']}\t{window['startsAt']}\t"
                      f"{window['endsAt']}\t{window['reason']}")
            return 0
        if args.cmd == "check":
            alert = {"target": args.target, "kind": args.kind,
                     "at": args.at}
            hit = is_suppressed(alert, load_registry(args.file))
            if hit:
                print(f"suppressed by {hit}")
                return 0
            print("not suppressed")
            return 1
        if args.cmd == "summary":
            try:
                with open(args.records, encoding="utf-8") as f:
                    records = json.load(f)
            except (OSError, json.JSONDecodeError) as e:
                raise RegistryError(f"读 records 文件失败: {e}")
            counts = summarize(records, load_registry(args.file))
            for window_id in sorted(counts):
                print(f"{window_id}\t{counts[window_id]}")
            return 0
    except RegistryError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    return 2


if __name__ == "__main__":
    sys.exit(main())
