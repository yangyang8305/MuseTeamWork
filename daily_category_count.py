#!/usr/bin/env python3
"""每日类别计数自动核对（只读）。

解析 STATUS.md 当日各轮条目里的「当日类别计数」行，提取七类轮末总数与
括号内增量标注（如 ``测试 30（+3）``；无标注视为本轮增量 0），输出七类
最新计数与逐轮增量表，并核对相邻两轮总数差与增量标注是否一致。

用法:
    python3 daily_category_count.py [--date YYYY-MM-DD] [--status STATUS.md]
                                    [--json]

--date 缺省为今天（Asia/Tokyo）。解析不到当日计数行时明确报无数据并以
非 0 退出，不输出全零冒充；增量对不上时报明轮次/类别/差额并以非 0 退出。
只读：不写 STATUS.md / PRODUCT.md 或任何文件。
"""
import argparse
import json
import re
import sys
from datetime import datetime
from zoneinfo import ZoneInfo

CATEGORIES = ["UI", "功能", "可靠性与缺陷", "测试", "性能", "安全与权限", "文档与接入"]

DATE_RE = re.compile(r"(\d{4}-\d{2}-\d{2})")
TIME_RE = re.compile(r"(\d{1,2}:\d{2})\s*轮?")
# 类别名后跟总数，括号内可选增量标注。真 STATUS 写法（2026-12-12 实测）：
# （＋#1021）/（＋#1026、#1028；冒烟另计）按分号前 # 号个数计增量；
# （+3）/（增3）按数字计；（6/6 达标）等非增量括号不认，记 None 跳过核对。
CAT_RES = {
    cat: re.compile(
        re.escape(cat) + r"\s*[:：]?\s*(\d+)\s*(?:[（(]([^）)]*)[）)])?"
    )
    for cat in CATEGORIES
}


def parse_annotation(paren):
    """括号内容→增量标注 int；非增量标注返回 None（未知，不核对）。"""
    if paren is None:
        return None
    s = paren.strip()
    m = re.fullmatch(r"[+＋增]\s*(\d+)", s)
    if m:
        return int(m.group(1))
    if s[:1] in "+＋":
        # 分号/逗号后是说明（如「#952 完成后再计」），不计；顿号分隔的都计
        head = re.split(r"[；;，,]", s, maxsplit=1)[0]
        refs = re.findall(r"#\d+", head)
        if refs:
            return len(refs)
    return None


def parse_rounds(text, target_date):
    """返回 [(轮次标签, {类别: (总数, 增量标注或None)}), ...]，仅当日。"""
    rounds = []
    cur_date = None
    cur_label = None
    saw_any_date = bool(DATE_RE.search(text))
    for line in text.splitlines():
        m = DATE_RE.search(line)
        if m:
            cur_date = m.group(1)
            tm = TIME_RE.search(line)
            if tm:
                cur_label = tm.group(1)
        elif "轮" in line:
            tm = TIME_RE.search(line)
            if tm:
                cur_label = tm.group(1)
        if "当日类别计数" not in line:
            continue
        line_date = m.group(1) if m else cur_date
        if saw_any_date and line_date != target_date:
            continue
        counts = {}
        for cat in CATEGORIES:
            cm = CAT_RES[cat].search(line)
            if cm:
                counts[cat] = (int(cm.group(1)), parse_annotation(cm.group(2)))
        if counts:
            tm = TIME_RE.search(line)
            label = tm.group(1) if tm else (cur_label or f"第{len(rounds) + 1}轮")
            rounds.append((label, counts))
    return rounds


def check(rounds):
    """核对相邻轮差与增量标注；返回不一致清单 [(轮次, 类别, 实际差, 标注)]。"""
    problems = []
    for i in range(1, len(rounds)):
        label, counts = rounds[i]
        prev = rounds[i - 1][1]
        for cat in CATEGORIES:
            if cat not in counts or cat not in prev:
                continue
            total, inc = counts[cat]
            if inc is None:
                continue  # 无增量标注：未知，不冒充 0
            diff = total - prev[cat][0]
            if diff != inc:
                problems.append((label, cat, diff, inc))
    return problems


def main(argv=None):
    ap = argparse.ArgumentParser(description="每日类别计数自动核对（只读）")
    ap.add_argument("--date", default=None, help="YYYY-MM-DD，缺省今天（Asia/Tokyo）")
    ap.add_argument("--status", default="STATUS.md", help="STATUS.md 路径（缺省 ./STATUS.md）")
    ap.add_argument("--json", action="store_true", help="以 JSON 输出结果")
    args = ap.parse_args(argv)

    target = args.date or datetime.now(ZoneInfo("Asia/Tokyo")).strftime("%Y-%m-%d")
    try:
        with open(args.status, encoding="utf-8") as f:
            text = f.read()
    except OSError as e:
        print(f"错误：读不到 {args.status}（{e.strerror or e}）", file=sys.stderr)
        return 2

    rounds = parse_rounds(text, target)
    if not rounds:
        print(f"无数据：{args.status} 中解析不到 {target} 的「当日类别计数」行",
              file=sys.stderr)
        return 1

    problems = check(rounds)
    latest_label, latest = rounds[-1]
    latest_counts = {cat: latest[cat][0] for cat in CATEGORIES if cat in latest}

    if args.json:
        print(json.dumps({
            "date": target,
            "latest_round": latest_label,
            "latest": latest_counts,
            "rounds": [
                {"round": label,
                 "totals": {c: v[0] for c, v in counts.items()},
                 "annotated_increments": {c: v[1] for c, v in counts.items()}}
                for label, counts in rounds
            ],
            "mismatches": [
                {"round": r, "category": c, "actual_diff": d, "annotated": a}
                for r, c, d, a in problems
            ],
        }, ensure_ascii=False, indent=2))
    else:
        print(f"{target} 当日类别计数（共 {len(rounds)} 轮，最新轮 {latest_label}）")
        print("最新计数：" + "、".join(
            f"{cat} {latest_counts[cat]}" for cat in CATEGORIES if cat in latest_counts))
        print("逐轮增量表（总数，括号内为本轮实际增量）：")
        for i, (label, counts) in enumerate(rounds):
            cells = []
            for cat in CATEGORIES:
                if cat not in counts:
                    cells.append(f"{cat} -")
                    continue
                total = counts[cat][0]
                if i == 0 or cat not in rounds[i - 1][1]:
                    cells.append(f"{cat} {total}")
                else:
                    cells.append(f"{cat} {total}（{total - rounds[i - 1][1][cat][0]:+d}）")
            print(f"  {label}：" + "、".join(cells))
        if problems:
            for label, cat, diff, annotated in problems:
                print(f"不一致：{label} 轮 {cat} 总数差 {diff:+d}，"
                      f"增量标注 {annotated:+d}，差 {diff - annotated:+d}")
        else:
            print("核对：相邻轮总数差与增量标注全部一致")

    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
