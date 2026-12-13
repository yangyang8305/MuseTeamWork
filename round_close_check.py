#!/usr/bin/env python3
"""round_close_check.py — 轮次收尾证据核对（任务 #1109，只读）。

对照 STATUS.md 某轮条目与 deliveries/ 最新一份 vNNN.md 交付清单：
解析该轮条目提到的任务号（#NNNN）与类别计数行，对照交付清单已勾/
未勾项提到的任务号，输出轮次时间、两边任务号集合、只在一边出现
的差集、未勾项条数与原文、类别计数数值。

用法：
  round_close_check.py [--status STATUS.md] [--deliveries-dir deliveries]
                       [--round <子串，如 19:49>] [--json]

--round 缺省取 STATUS 最后一个轮次条目；给值时取标题/首行含该
子串的最后一个轮次条目。轮次条目指含「轮」字的标题段（# 开头），
或含日期时间的「…轮」行起、到下一标题/轮次行止的段落。
类别计数行指轮次条目内含「计数」的行，解析其中「名称 数字」对
（分隔符可为 /、，,；;：: 与空白），如
「类别计数：UI 19 / 功能 8 / 性能 5 / 可靠性 7 / 安全 6 / 文档 6 / 其他 3」。

退出码：0 = 差集为空且未勾项均写明交接去向（或无未勾）；
        1 = 差集非空，或有未勾项未含「交下一轮/遗留/仍未」字样；
        2 = 文件缺失或解析不了（无轮次条目、--round 未命中、
            deliveries 无 vNNN.md、读不到/非 UTF-8）。
只读，不改任何文件，不读令牌类文件。
"""
import argparse
import json
import os
import re
import sys

TASK_RE = re.compile(r"#(\d+)")
HEADING_RE = re.compile(r"^#{1,6}\s+")
DATETIME_RE = re.compile(
    r"\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?"
    r"|\d{2}:\d{2}(?::\d{2})?")
CHECKBOX_RE = re.compile(r"^\s*[-*+]\s+\[( |x|X)\]\s*(.*)$")
VERSION_RE = re.compile(r"^v(\d+)\.md$")
COUNT_PAIR_RE = re.compile(r"([^\s/、，,；;：:=]+)\s*[:：=]?\s*(\d+)")
HANDOVER_WORDS = ("交下一轮", "遗留", "仍未")


class ParseError(Exception):
    """文件缺失或解析不了，退出 2。"""


def _read_text(path, what):
    try:
        with open(path, encoding="utf-8") as f:
            return f.read()
    except OSError as ex:
        raise ParseError("%s unreadable: %s (%s)"
                         % (what, path, ex.strerror or ex))
    except UnicodeDecodeError as ex:
        raise ParseError("%s is not UTF-8: %s (%s)" % (what, path, ex))


def split_rounds(text):
    """把 STATUS 切成轮次条目 [(标题行, [行...]), ...]。"""
    lines = text.splitlines()
    starts = []
    for i, line in enumerate(lines):
        is_heading = bool(HEADING_RE.match(line))
        if "轮" in line and (is_heading or DATETIME_RE.search(line)):
            starts.append(i)
    rounds = []
    for pos, start in enumerate(starts):
        end = starts[pos + 1] if pos + 1 < len(starts) else len(lines)
        # 条目在下一同级/更高级标题处截断（非轮次标题也算段界）
        for j in range(start + 1, end):
            if HEADING_RE.match(lines[j]):
                end = j
                break
        rounds.append((lines[start].strip(), lines[start:end]))
    return rounds


def parse_category_counts(entry_lines):
    """解析类别计数行，返回 {类别: 数值}（按出现顺序）。"""
    counts = {}
    for line in entry_lines:
        if "计数" not in line:
            continue
        body = line.split("计数", 1)[1]
        for name, value in COUNT_PAIR_RE.findall(body):
            name = name.strip("-*+> ")
            if name and not name.isdigit():
                counts[name] = int(value)
        if counts:
            break
    return counts


def parse_status(path, round_selector):
    text = _read_text(path, "STATUS")
    rounds = split_rounds(text)
    if not rounds:
        raise ParseError("no round entry found in %s" % path)
    if round_selector:
        matched = [r for r in rounds if round_selector in r[0]
                   or any(round_selector in ln for ln in r[1][:1])]
        if not matched:
            raise ParseError("round %r not found in %s"
                             % (round_selector, path))
        title, entry = matched[-1]
    else:
        title, entry = rounds[-1]
    m = DATETIME_RE.search(title) or DATETIME_RE.search("\n".join(entry))
    body = "\n".join(entry)
    return {
        "round_title": title,
        "round_time": m.group(0) if m else None,
        "status_tasks": sorted({int(n) for n in TASK_RE.findall(body)}),
        "category_counts": parse_category_counts(entry),
    }


def latest_deliveries_file(deliveries_dir):
    try:
        names = os.listdir(deliveries_dir)
    except OSError as ex:
        raise ParseError("deliveries dir unreadable: %s (%s)"
                         % (deliveries_dir, ex.strerror or ex))
    versions = []
    for name in names:
        m = VERSION_RE.match(name)
        if m and os.path.isfile(os.path.join(deliveries_dir, name)):
            versions.append((int(m.group(1)), name))
    if not versions:
        raise ParseError("no vNNN.md in %s" % deliveries_dir)
    versions.sort()
    return os.path.join(deliveries_dir, versions[-1][1]), versions[-1][0]


def parse_deliveries(deliveries_dir):
    path, version = latest_deliveries_file(deliveries_dir)
    text = _read_text(path, "deliveries")
    checked_tasks, unchecked = set(), []
    delivery_tasks = set()
    for line in text.splitlines():
        m = CHECKBOX_RE.match(line)
        if not m:
            continue
        tasks = {int(n) for n in TASK_RE.findall(line)}
        delivery_tasks |= tasks
        if m.group(1) in ("x", "X"):
            checked_tasks |= tasks
        else:
            unchecked.append(line.strip())
    return {
        "deliveries_file": path,
        "deliveries_version": version,
        "delivery_tasks": sorted(delivery_tasks),
        "checked_tasks": sorted(checked_tasks),
        "unchecked_items": unchecked,
    }


def check(status_path, deliveries_dir, round_selector=None):
    """返回报告 dict（含 ok 与 problems），解析失败抛 ParseError。"""
    st = parse_status(status_path, round_selector)
    dl = parse_deliveries(deliveries_dir)
    status_set = set(st["status_tasks"])
    delivery_set = set(dl["delivery_tasks"])
    only_status = sorted(status_set - delivery_set)
    only_delivery = sorted(delivery_set - status_set)
    unchecked_no_handover = [
        item for item in dl["unchecked_items"]
        if not any(w in item for w in HANDOVER_WORDS)]
    problems = []
    if only_status:
        problems.append("only in STATUS: %s"
                        % ", ".join("#%d" % n for n in only_status))
    if only_delivery:
        problems.append("only in deliveries: %s"
                        % ", ".join("#%d" % n for n in only_delivery))
    if unchecked_no_handover:
        problems.append(
            "%d unchecked item(s) without handover note"
            % len(unchecked_no_handover))
    report = dict(st)
    report.update(dl)
    report.update({
        "only_in_status": only_status,
        "only_in_deliveries": only_delivery,
        "unchecked_count": len(dl["unchecked_items"]),
        "unchecked_without_handover": unchecked_no_handover,
        "category_count_total": sum(st["category_counts"].values()),
        "ok": not problems,
        "problems": problems,
    })
    return report


def format_human(report):
    def fmt_tasks(tasks):
        return ", ".join("#%d" % n for n in tasks) or "(none)"

    lines = [
        "round: %s" % report["round_title"],
        "round_time: %s" % (report["round_time"] or "(unknown)"),
        "deliveries: %s (v%d)" % (report["deliveries_file"],
                                   report["deliveries_version"]),
        "status_tasks: %s" % fmt_tasks(report["status_tasks"]),
        "delivery_tasks: %s" % fmt_tasks(report["delivery_tasks"]),
        "only_in_status: %s" % fmt_tasks(report["only_in_status"]),
        "only_in_deliveries: %s" % fmt_tasks(report["only_in_deliveries"]),
        "unchecked_count: %d" % report["unchecked_count"],
    ]
    for item in report["unchecked_items"]:
        lines.append("unchecked: %s" % item)
    counts = report["category_counts"]
    lines.append("category_counts: %s" % (
        ", ".join("%s=%d" % kv for kv in counts.items()) or "(none)"))
    for problem in report["problems"]:
        lines.append("PROBLEM: %s" % problem)
    lines.append("RESULT: %s" % ("OK" if report["ok"] else "FAIL"))
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(
        prog="round_close_check.py",
        description="轮次收尾证据核对：STATUS 轮次条目 vs "
                    "deliveries/ 最新 vNNN.md（只读）。")
    parser.add_argument("--status", default="STATUS.md")
    parser.add_argument("--deliveries-dir", default="deliveries")
    parser.add_argument("--round", default=None,
                        help="轮次选择子串，缺省取最后一个轮次条目")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    try:
        report = check(args.status, args.deliveries_dir, args.round)
    except ParseError as ex:
        if args.json:
            print(json.dumps({"ok": False, "error": str(ex)},
                             ensure_ascii=False, indent=2))
        else:
            print("round_close_check: error: %s" % ex, file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(format_human(report))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
