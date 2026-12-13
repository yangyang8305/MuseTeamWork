#!/usr/bin/env python3
"""result_deliverable_check.py — 完成回报交付一致性核查（只读）。

读任务导出 JSON 与共享区文件清单 JSON，对已完成任务的完成回报
（result）中提到的交付文件（.py/.html/.txt/.md，可带 .b64 后缀，
可带字节数），核对清单中是否存在、字节数是否一致。

用法：
  result_deliverable_check.py TASKS_JSON FILES_JSON [--json] [--task ID]

输入格式：
  任务导出：{"tasks": [...]}、任务列表 [...] 或单个任务对象。
    每件任务取 id、status、result（result 缺失时退而取 resultText）。
    只核查 status 为 done/completed/complete 的任务；--task 指定
    单号时只核查该件（仍要求其为已完成状态，否则计 0 件跳过）。
  文件清单（fleet-ws list 格式或等价形式）：
    - [{"name": "task-1/a.py", "size": 123}, ...]
      （键名也认 path / bytes / size_bytes）
    - {"files": [同上]}
    - {"task-1/a.py": 123, ...}（路径到字节数的对象，
      值也可以是 {"size": 123}）

回报解析口径（详见 report.md）：
  - 文件名正则：路径段（字母/数字/._-，可含 /）以
    .py/.html/.txt/.md 结尾，可再带 .b64。
  - 字节数：文件名之后、下一个文件名之前（至多 80 字符）内
    第一个形如 "123B" / "123 bytes" / "123 字节" 的数；
    或紧贴文件名之前形如 "123B a.py" 的数。
  - 同一任务内同一文件重复提及合并（优先保留带字节数的一条；
    字节数互相冲突时各保留一条，冲突自然判为不一致）。
  - 输入/基线误报回避：所在行在文件名前出现 输入/基线/原件/
    源文件/未改/禁止改/baseline/input/source 等词、且无
    交付/回写/写回/输出/生成 等交付词时，该提及不算交付；
    "输入核对/输入："类小节标题之后、"交付"标题之前的提及
    同样跳过。
  - 匹配：先精确路径，再路径后缀互含（如回报写 tests/a.py、
    清单是 task-1/tests/a.py），回报只写文件名时按 basename
    匹配。多候选时优先选字节数相符者。

输出：missing / size_mismatch / ok 三类计数与逐件明细；
--json 时输出结构化 JSON。只读本地文件，不联网，不读令牌。

退出码：全一致 0；有 missing 或 size_mismatch 1；
坏输入（文件缺失、JSON 损坏、结构不对、--task 单号不存在）2。
"""
import argparse
import json
import re
import sys

DONE_STATUSES = {"done", "completed", "complete"}

FILE_RE = re.compile(
    r"(?<![\w./-])"
    r"((?:[\w.-]+/)*[\w.-]+\.(?:py|html|txt|md)(?:\.b64)?)"
    r"(?![\w-])"
)
SIZE_AFTER_RE = re.compile(r"(\d[\d,]*)\s*(?:B\b|bytes?\b|字节)")
SIZE_BEFORE_RE = re.compile(r"(\d[\d,]*)\s*(?:B|bytes?|字节)\s*[:：]?\s*$")

EXCLUDE_WORDS = (
    "输入", "基线", "原件", "源文件", "未改", "不改", "禁止改",
    "参考", "对照", "baseline", "input", "source",
)
DELIVER_WORDS = ("交付", "回写", "写回", "输出", "生成", "deliver")


class BadInput(Exception):
    """坏输入：退出码 2。"""


def _norm_path(path):
    path = str(path).strip().replace("\\", "/")
    while path.startswith("./"):
        path = path[2:]
    return path.lstrip("/")


def load_tasks(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except OSError as ex:
        raise BadInput("cannot read tasks file %s (%s)" % (path, ex))
    except ValueError as ex:
        raise BadInput("tasks file %s is not valid JSON (%s)" % (path, ex))
    if isinstance(data, dict) and isinstance(data.get("tasks"), list):
        tasks = data["tasks"]
    elif isinstance(data, list):
        tasks = data
    elif isinstance(data, dict) and "id" in data:
        tasks = [data]
    else:
        raise BadInput(
            "tasks file %s: expected {\"tasks\": [...]}, a list, "
            "or a single task object" % path)
    for t in tasks:
        if not isinstance(t, dict) or "id" not in t:
            raise BadInput(
                "tasks file %s: every task must be an object with id" % path)
    return tasks


def load_file_list(path):
    """返回 {规范化路径: 字节数或 None}。"""
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except OSError as ex:
        raise BadInput("cannot read file-list %s (%s)" % (path, ex))
    except ValueError as ex:
        raise BadInput("file-list %s is not valid JSON (%s)" % (path, ex))
    entries = {}
    if isinstance(data, dict) and isinstance(data.get("files"), list):
        items = data["files"]
    elif isinstance(data, list):
        items = data
    elif isinstance(data, dict):
        items = None
        for name, value in data.items():
            if isinstance(value, dict):
                size = _pick_size(value)
            elif isinstance(value, (int, float)) and not isinstance(value, bool):
                size = int(value)
            else:
                raise BadInput(
                    "file-list %s: value for %r must be a byte count "
                    "or an object with size" % (path, name))
            entries[_norm_path(name)] = size
        return entries
    else:
        raise BadInput(
            "file-list %s: expected a name/size list, {\"files\": [...]}, "
            "or a path-to-bytes object" % path)
    for item in items:
        if not isinstance(item, dict):
            raise BadInput(
                "file-list %s: every entry must be an object" % path)
        name = item.get("name", item.get("path"))
        if not name:
            raise BadInput(
                "file-list %s: entry without name/path: %r" % (path, item))
        entries[_norm_path(name)] = _pick_size(item)
    return entries


def _pick_size(obj):
    for key in ("size", "bytes", "size_bytes"):
        value = obj.get(key)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            return int(value)
    return None


def _excluded(line_prefix, in_input_section):
    low = line_prefix.lower()
    if any(w in low for w in DELIVER_WORDS):
        return False
    if in_input_section:
        return True
    return any(w in low for w in EXCLUDE_WORDS)


def extract_mentions(result_text):
    """从回报文本提取 [(路径, 字节数或 None)]，已合并重复提及。"""
    text = result_text or ""
    # 小节状态：逐行扫描，记录每个偏移是否处于输入小节
    input_ranges = []
    in_input = False
    offset = 0
    for line in text.splitlines(keepends=True):
        stripped = line.strip()
        if re.match(r"(输入核对|输入|基线|inputs?|baseline)\s*[:：]", stripped, re.I):
            in_input = True
        elif re.match(r"(交付|deliverables?)\s*[:：]?", stripped, re.I) and (
                "交付" in stripped[:6] or stripped.lower().startswith("deliver")):
            in_input = False
        if in_input:
            input_ranges.append((offset, offset + len(line)))
        offset += len(line)

    def in_input_section(pos):
        return any(a <= pos < b for a, b in input_ranges)

    matches = list(FILE_RE.finditer(text))
    mentions = []  # [path, size]
    for i, m in enumerate(matches):
        path = _norm_path(m.group(1))
        line_start = text.rfind("\n", 0, m.start()) + 1
        line_prefix = text[line_start:m.start()]
        if _excluded(line_prefix, in_input_section(m.start())):
            continue
        size = None
        seg_end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        after = text[m.end():min(seg_end, m.end() + 80)]
        sm = SIZE_AFTER_RE.search(after)
        if sm:
            size = int(sm.group(1).replace(",", ""))
        else:
            prev_end = matches[i - 1].end() if i > 0 else line_start
            before = text[max(prev_end, line_start, m.start() - 30):m.start()]
            bm = SIZE_BEFORE_RE.search(before)
            if bm:
                size = int(bm.group(1).replace(",", ""))
        mentions.append([path, size])

    merged = []
    index = {}
    for path, size in mentions:
        if path in index:
            kept = merged[index[path]]
            if kept[1] is None and size is not None:
                kept[1] = size
                continue
            if size is None or size == kept[1]:
                continue
            # 字节数冲突：另起一条，让核查判不一致
            merged.append([path, size])
        else:
            index[path] = len(merged)
            merged.append([path, size])
    return [(p, s) for p, s in merged]


def find_candidates(mentioned, entries):
    if mentioned in entries:
        return [mentioned]
    suffix = [p for p in entries
              if p.endswith("/" + mentioned)
              or mentioned.endswith("/" + p)]
    if suffix:
        return sorted(suffix)
    if "/" not in mentioned:
        base = [p for p in entries if p.rsplit("/", 1)[-1] == mentioned]
        return sorted(base)
    return []


def check(tasks, entries, only_task=None):
    if only_task is not None and not any(
            str(t["id"]) == str(only_task) for t in tasks):
        raise BadInput("task %s not found in tasks export" % only_task)
    details = []
    checked = []
    for task in tasks:
        if only_task is not None and str(task["id"]) != str(only_task):
            continue
        if str(task.get("status", "")).lower() not in DONE_STATUSES:
            continue
        checked.append(task["id"])
        result = task.get("result")
        if not isinstance(result, str):
            result = task.get("resultText") or ""
        for path, size in extract_mentions(result):
            candidates = find_candidates(path, entries)
            detail = {
                "task_id": task["id"],
                "file": path,
                "expected_bytes": size,
                "actual_bytes": None,
                "matched_path": None,
                "status": None,
            }
            if not candidates:
                detail["status"] = "missing"
            else:
                chosen = None
                if size is not None:
                    for cand in candidates:
                        if entries[cand] == size:
                            chosen = cand
                            break
                if chosen is None:
                    chosen = candidates[0]
                detail["matched_path"] = chosen
                detail["actual_bytes"] = entries[chosen]
                if size is not None and entries[chosen] is not None \
                        and entries[chosen] != size:
                    detail["status"] = "size_mismatch"
                else:
                    detail["status"] = "ok"
            details.append(detail)
    counts = {"ok": 0, "missing": 0, "size_mismatch": 0}
    for d in details:
        counts[d["status"]] += 1
    return {"counts": counts, "tasks_checked": checked, "details": details}


def format_text(report):
    c = report["counts"]
    lines = [
        "ok=%d missing=%d size_mismatch=%d (tasks checked: %s)"
        % (c["ok"], c["missing"], c["size_mismatch"],
           ",".join(str(t) for t in report["tasks_checked"]) or "none"),
    ]
    for d in report["details"]:
        line = "[%s] task #%s %s" % (d["status"], d["task_id"], d["file"])
        if d["expected_bytes"] is not None:
            line += " expected %dB" % d["expected_bytes"]
        if d["matched_path"] is not None:
            line += " matched %s" % d["matched_path"]
            if d["actual_bytes"] is not None:
                line += " actual %dB" % d["actual_bytes"]
        lines.append(line)
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="核查已完成任务回报提到的交付文件与共享区清单是否一致")
    parser.add_argument("tasks_json", help="任务导出 JSON")
    parser.add_argument("files_json", help="共享区文件清单 JSON")
    parser.add_argument("--json", action="store_true", help="JSON 输出")
    parser.add_argument("--task", default=None, help="只核查指定任务单号")
    args = parser.parse_args(argv)
    try:
        tasks = load_tasks(args.tasks_json)
        entries = load_file_list(args.files_json)
        report = check(tasks, entries, only_task=args.task)
    except BadInput as ex:
        print("result_deliverable_check: error: %s" % ex, file=sys.stderr)
        return 2
    if args.json:
        out = dict(report["counts"])
        out["tasks_checked"] = report["tasks_checked"]
        out["details"] = report["details"]
        print(json.dumps(out, ensure_ascii=False, indent=2))
    else:
        print(format_text(report))
    if report["counts"]["missing"] or report["counts"]["size_mismatch"]:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
