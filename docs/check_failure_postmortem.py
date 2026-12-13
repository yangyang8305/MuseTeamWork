#!/usr/bin/env python3
"""只读核对 docs/failure-postmortem.md 完整性（标准库，不联网、不写文件）。

用法: check_failure_postmortem.py [--doc PATH] [--ops-index PATH]
  --doc        复盘页路径，缺省 docs/failure-postmortem.md（相对当前目录）
  --ops-index  运维索引路径，缺省为复盘页同目录 ops-index.md（存在才核互链回链）
核对: 五节齐全（触发条件/时间线/促成因素/行动项表/关闭标准）、首批三起条目
在位且各含时间线要点/促成因素/行动项、行动项表含类型/负责人/任务号/状态
且每行行动项带任务号或 PRODUCT.md 队列项名称、互链目标存在。
退出码: 齐全 0；缺项 1 并逐条报明；坏参数 2。
"""
import argparse
import os
import re
import sys

SECTIONS = ["触发条件", "时间线", "促成因素", "行动项表", "关闭标准"]
INCIDENTS = [
    ("#1018", "冒烟未写回写"),
    ("#714", "自报与独立复跑不符"),
    (None, "基线双路缺失"),
]
TABLE_COLUMNS = ["类型", "负责人", "任务号", "状态"]
LINK_RE = re.compile(r"\[([^\]]*)\]\(([^)]+)\)")
TASK_OR_QUEUE_RE = re.compile(r"#\d+|PRODUCT\.md\s*队列项「[^」]+」")


def check(doc_path, ops_index_path):
    """返回缺项清单（空 = 齐全）。"""
    problems = []
    if not os.path.isfile(doc_path):
        return [f"复盘页不存在: {doc_path}"]
    with open(doc_path, encoding="utf-8") as f:
        text = f.read()
    lines = text.splitlines()

    # 五节齐全（二级标题含节名）
    headings = [ln for ln in lines if ln.startswith("## ")]
    for sec in SECTIONS:
        if not any(sec in h for h in headings):
            problems.append(f"缺节: {sec}")

    # 首批三起条目在位，且各自块内含时间线要点/促成因素/行动项
    for task_no, title in INCIDENTS:
        label = f"{task_no} {title}" if task_no else title
        idx = text.find(title)
        if idx < 0 or (task_no and task_no not in text):
            problems.append(f"缺首批条目: {label}")
            continue
        # 条目块: 从标题行到下一个同级/更高级标题
        start = text.rfind("\n### ", 0, idx)
        start = start + 1 if start >= 0 else idx
        end = len(text)
        for m in re.finditer(r"\n#{2,3} ", text[idx:]):
            end = idx + m.start()
            break
        block = text[start:end]
        for need in ("时间线要点", "促成因素", "行动项"):
            if need not in block:
                problems.append(f"条目 {label} 缺: {need}")
        action_lines = [ln for ln in block.splitlines() if "行动项" in ln]
        if action_lines and not any(TASK_OR_QUEUE_RE.search(ln) for ln in action_lines):
            problems.append(f"条目 {label} 行动项无任务号或 PRODUCT.md 队列项互链")

    # 行动项表: 表头含四列，每行数据带任务号或队列项
    table_rows = [ln.strip() for ln in lines if ln.strip().startswith("|")]
    header = next((r for r in table_rows if all(c in r for c in TABLE_COLUMNS)), None)
    if header is None:
        problems.append("行动项表表头缺列: " + "/".join(TABLE_COLUMNS))
    else:
        seen_header = False
        for row in table_rows:
            if row == header:
                seen_header = True
                continue
            if not seen_header:
                continue
            if set(row) <= set("|-: "):
                continue
            # 只核行动项表内的数据行（表头之后、下一个非表行之前的连续表行由
            # 任务号/队列项或状态词识别；时间线示例表在表头之前，不受影响）
            if not TASK_OR_QUEUE_RE.search(row):
                problems.append(f"行动项行无任务号或 PRODUCT.md 队列项互链: {row[:60]}")

    # 互链目标存在: 复盘页内相对链接目标须存在；且须链向 ops-index
    doc_dir = os.path.dirname(os.path.abspath(doc_path))
    targets = [t.split("#")[0] for _, t in LINK_RE.findall(text)]
    targets = [t for t in targets if t and not re.match(r"^[a-z]+://", t)]
    if not any(os.path.basename(t) == "ops-index.md" for t in targets):
        problems.append("复盘页缺互链: 未链接 ops-index.md")
    for t in targets:
        if not os.path.isfile(os.path.join(doc_dir, t)):
            problems.append(f"互链目标不存在: {t}")

    # 索引回链: ops-index 须含 failure-postmortem 引用且目标存在
    if ops_index_path and os.path.isfile(ops_index_path):
        with open(ops_index_path, encoding="utf-8") as f:
            ops_text = f.read()
        if "failure-postmortem.md" not in ops_text:
            problems.append("ops-index 缺互链: 未引用 docs/failure-postmortem.md")
        elif not os.path.isfile(os.path.join(
                os.path.dirname(os.path.abspath(ops_index_path)),
                "failure-postmortem.md")):
            problems.append("互链目标不存在: failure-postmortem.md（ops-index 同目录）")
    return problems


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="核对失败复盘页五节/三起条目/行动项互链/互链目标")
    parser.add_argument("--doc", default=os.path.join("docs", "failure-postmortem.md"),
                        help="复盘页路径（缺省 docs/failure-postmortem.md）")
    parser.add_argument("--ops-index", default=None,
                        help="运维索引路径（缺省复盘页同目录 ops-index.md）")
    args = parser.parse_args(argv)  # 坏参数 argparse 自动退出 2
    if not args.doc or not args.doc.endswith(".md"):
        parser.error("--doc 须为 .md 路径")
    ops_index = args.ops_index
    if ops_index is None:
        cand = os.path.join(os.path.dirname(os.path.abspath(args.doc)), "ops-index.md")
        ops_index = cand if os.path.isfile(cand) else None
    problems = check(args.doc, ops_index)
    if problems:
        for p in problems:
            print(f"缺项: {p}")
        print(f"FAIL: {len(problems)} 项缺失")
        return 1
    print("OK: 五节齐全、首批三起在位、行动项均带任务号或队列项、互链目标存在")
    return 0


if __name__ == "__main__":
    sys.exit(main())
