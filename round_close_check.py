#!/usr/bin/env python3
"""round_close_check.py — 轮次收尾证据核对（任务 #1109，#1113 修解析口径，只读）。

对照 STATUS.md 某轮条目与 deliveries/ 最新一份 vNNN.md 交付清单：
解析该轮条目提到的任务号（#NNNN）与类别计数行，对照交付清单已勾/
未勾项提到的任务号，输出轮次时间、两边任务号集合、只在一边出现
的差集、未勾项条数与原文、类别计数数值。

用法：
  round_close_check.py [--status STATUS.md] [--deliveries-dir deliveries]
                       [--round <子串，如 19:49>] [--ignore 1106,1107]
                       [--json]

--round 缺省取 STATUS 最后一个轮次条目；给值时取标题含该子串的
最后一个轮次条目。轮次条目优先认「## YYYY-MM-DD HH:MM 轮」标题行
（round 标题与 round_time 都取该行，不取正文 bullet 里的时间）；
全文无此种标题时才退回旧口径（含「轮」的标题/日期时间行），且
时间须为合法时刻（时<24、分<60），如 02:80 不认。
类别计数优先认「当日类别计数」行，只收七类固定名
UI/功能/可靠性与缺陷/测试/性能/安全与权限/文档与接入，其余
「名称=数字」（如「（=6」「v21=5」）一律忽略；无「当日」行时
退回「类别计数」行，另兼容旧名 可靠性/安全/文档/其他，仍只收
已知类别名。
STATUS 任务号只收「验收/新派/派」语境子句里的任务号与子条目
开头的任务号；正文纯提及（如测试说明里的「任务#700」）不收。
--ignore 给逗号清单（可带 #，可重复给），清单内任务号（如控制台
自动派的用量自报）从 STATUS 与 deliveries 两边集合及未勾交接
判定中排除，并在报告 ignored_tasks 里列明。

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
ROUND_HEADING_RE = re.compile(
    r"^#{1,6}\s+(\d{4}-\d{2}-\d{2})\s+"
    r"(\d{2}):(\d{2})(?::\d{2})?\s*轮")
# 当日类别计数七类固定名（长名在前，避免「安全」抢「安全与权限」）
CATEGORY_NAMES = ("UI", "功能", "可靠性与缺陷", "测试", "性能",
                  "安全与权限", "文档与接入")
# 旧「类别计数」行兼容名（既有样本口径），当日行不认这些
LEGACY_CATEGORY_NAMES = ("可靠性", "安全", "文档", "其他")
# 语境词：「派生」不是派发，故「派」后不跟「生」
CONTEXT_RE = re.compile(r"验收|新派|派(?!生)")
# 子条目开头任务号：- #1112 … / * [ ] #1112 … / 缩进 #1112 …
LEADING_TASK_RE = re.compile(
    r"^\s*(?:[-*+]\s+)?(?:\[[ xX]\]\s*)?#(\d+)\b")
# 纯提及前缀：提及/历史/对照/参考 … #NNNN（「派任务#N」不在此列，
# 因其前缀是「派任务」而非下列词组紧贴 #）
MENTION_PREFIX_RE = re.compile(
    r"(?:纯提及|提及|历史任务|对照任务|参考任务|见任务|如任务)\s*$")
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


def _valid_time(hour, minute):
    return int(hour) < 24 and int(minute) < 60


def split_rounds(text):
    """把 STATUS 切成轮次条目 [(标题行, [行...]), ...]。

    优先只认「## YYYY-MM-DD HH:MM 轮」标题行（#1113）：正文 bullet
    里带日期时间的「…轮」行不再冒充轮次标题。全文无此种标题时
    退回旧口径，但时间须合法。
    """
    lines = text.splitlines()
    strict = [i for i, line in enumerate(lines)
              if (m := ROUND_HEADING_RE.match(line))
              and _valid_time(m.group(2), m.group(3))]
    if strict:
        starts = strict
    else:
        starts = []
        for i, line in enumerate(lines):
            is_heading = bool(HEADING_RE.match(line))
            if "轮" not in line or not (is_heading
                                        or DATETIME_RE.search(line)):
                continue
            m = DATETIME_RE.search(line)
            if m and ":" in m.group(0):
                hh, mm = m.group(0).split("T")[-1].split(" ")[-1] \
                    .split(":")[:2]
                if not _valid_time(hh, mm):
                    continue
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


def _count_value(line, name):
    """在计数行里找「名称[:：=]数字」或「名称 数字」，无则 None。"""
    m = re.search(r"(?<![A-Za-z])" + re.escape(name)
                  + r"\s*[:：=]?\s*(\d+)", line)
    return int(m.group(1)) if m else None


def parse_category_counts(entry_lines):
    """解析类别计数，返回 {类别: 数值}（按固定名顺序）。

    优先「当日类别计数」行，只认七类固定名；否则退回「类别计数」
    行，兼容旧名。垃圾键（「（=6」「v21=5」等）不在已知名内，忽略。
    """
    daily = [ln for ln in entry_lines if "当日类别计数" in ln]
    if daily:
        line, names = daily[0], CATEGORY_NAMES
    else:
        legacy = [ln for ln in entry_lines if "类别计数" in ln]
        if not legacy:
            return {}
        line = legacy[0]
        names = CATEGORY_NAMES + LEGACY_CATEGORY_NAMES
    counts = {}
    for name in names:
        value = _count_value(line, name)
        if value is not None:
            counts[name] = value
    return counts


def parse_status_tasks(entry_lines):
    """STATUS 任务号集合（#1113 口径）。

    只收：(1)「验收/新派/派」语境子句（按 ；;。切分）里的任务号，
    纯提及前缀紧贴的除外；(2) 子条目开头的任务号。正文其它位置
    提及的历史任务号不收。标题行（首行）不参与。
    """
    tasks = set()
    for line in entry_lines[1:]:
        m = LEADING_TASK_RE.match(line)
        if m:
            tasks.add(int(m.group(1)))
        for clause in re.split(r"[；;。]", line):
            if not CONTEXT_RE.search(clause):
                continue
            for tm in TASK_RE.finditer(clause):
                prefix = clause[max(0, tm.start() - 8):tm.start()]
                if MENTION_PREFIX_RE.search(prefix):
                    continue
                tasks.add(int(tm.group(1)))
    return sorted(tasks)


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
    hm = ROUND_HEADING_RE.match(title)
    if hm and _valid_time(hm.group(2), hm.group(3)):
        round_time = "%s %s:%s" % (hm.group(1), hm.group(2),
                                   hm.group(3))
    else:
        m = DATETIME_RE.search(title)
        round_time = None
        if m:
            hh, mm = m.group(0).split("T")[-1].split(" ")[-1] \
                .split(":")[:2]
            if _valid_time(hh, mm):
                round_time = m.group(0)
    return {
        "round_title": title,
        "round_time": round_time,
        "status_tasks": parse_status_tasks(entry),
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


def check(status_path, deliveries_dir, round_selector=None,
          ignore=None):
    """返回报告 dict（含 ok 与 problems），解析失败抛 ParseError。"""
    ignored = sorted({int(n) for n in (ignore or [])})
    ignored_set = set(ignored)
    st = parse_status(status_path, round_selector)
    dl = parse_deliveries(deliveries_dir)
    if ignored_set:
        st["status_tasks"] = [n for n in st["status_tasks"]
                              if n not in ignored_set]
        dl["delivery_tasks"] = [n for n in dl["delivery_tasks"]
                                if n not in ignored_set]
        dl["checked_tasks"] = [n for n in dl["checked_tasks"]
                               if n not in ignored_set]
    status_set = set(st["status_tasks"])
    delivery_set = set(dl["delivery_tasks"])
    only_status = sorted(status_set - delivery_set)
    only_delivery = sorted(delivery_set - status_set)
    def _all_ignored(item):
        nums = {int(n) for n in TASK_RE.findall(item)}
        return bool(nums) and nums <= ignored_set

    unchecked_no_handover = [
        item for item in dl["unchecked_items"]
        if not _all_ignored(item)
        and not any(w in item for w in HANDOVER_WORDS)]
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
        "ignored_tasks": ignored,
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
    if report.get("ignored_tasks"):
        lines.append("ignored_tasks: %s"
                     % fmt_tasks(report["ignored_tasks"]))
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
    parser.add_argument("--ignore", action="append", default=[],
                        metavar="N[,N...]",
                        help="排除的任务号逗号清单（可带 #，可重复），"
                             "如用量自报类 --ignore 1106,1107")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    ignore = []
    for chunk in args.ignore:
        for piece in chunk.split(","):
            piece = piece.strip().lstrip("#")
            if not piece:
                continue
            if not piece.isdigit():
                parser.error("--ignore 不是任务号清单: %r" % chunk)
            ignore.append(int(piece))
    try:
        report = check(args.status, args.deliveries_dir, args.round,
                       ignore=ignore)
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
