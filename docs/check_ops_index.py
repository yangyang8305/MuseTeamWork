#!/usr/bin/env python3
"""check_ops_index.py — 核对 docs/ops-index.md 运维索引完整性（标准库 only，不连网）。

用法：
  python3 docs/check_ops_index.py [--root 仓库根] [--index 索引路径]

核对两件事：
  1) 索引里所有仓库相对路径引用（反引号包裹、带已知扩展名）逐个存在；
  2) docs/ 下每份 .md（ops-index.md 自身除外）都被索引引用到。
缺失或未引用：打印清单并退出 1；全在：打印汇总并退出 0；参数错退出 2。
绝对路径、网址、带空格的反引号内容不算仓库相对路径引用，直接忽略。
"""
import argparse
import os
import re
import sys

EXTS = (".md", ".py", ".sh", ".mjs", ".js", ".html", ".json", ".txt")
REF_RE = re.compile(r"`([^`\s]+)`")


def parse_refs(text):
    """从索引文本提取仓库相对路径引用（去重、保序）。"""
    refs = []
    seen = set()
    for raw in REF_RE.findall(text):
        ref = raw.strip().strip(",;:，。；：")
        if not ref or ref in seen:
            continue
        if ref.startswith(("/", "~", "http://", "https://")):
            continue
        if "=" in ref or "*" in ref or "<" in ref or ">" in ref:
            continue
        if not ref.lower().endswith(EXTS):
            continue
        # 必须是相对路径：不含 .. 段
        if ".." in ref.split("/"):
            continue
        seen.add(ref)
        refs.append(ref)
    return refs


def check(root, index_rel="docs/ops-index.md"):
    """返回 (missing, unreferenced, refs)；索引缺失时 missing 含索引本身。"""
    index_path = os.path.join(root, index_rel)
    if not os.path.isfile(index_path):
        return [index_rel], [], []
    with open(index_path, encoding="utf-8") as f:
        refs = parse_refs(f.read())
    missing = [r for r in refs
               if not os.path.isfile(os.path.join(root, r))]
    docs_dir = os.path.join(root, "docs")
    unreferenced = []
    if os.path.isdir(docs_dir):
        index_name = os.path.basename(index_rel)
        for name in sorted(os.listdir(docs_dir)):
            if name.endswith(".md") and name != index_name:
                rel = "docs/" + name
                if rel not in refs:
                    unreferenced.append(rel)
    return missing, unreferenced, refs


def main(argv=None):
    ap = argparse.ArgumentParser(description="核对运维索引完整性")
    ap.add_argument("--root", default=None,
                    help="仓库根目录（默认：本脚本所在 docs/ 的上一级）")
    ap.add_argument("--index", default="docs/ops-index.md",
                    help="索引相对路径（默认 docs/ops-index.md）")
    args = ap.parse_args(argv)
    if args.root:
        root = os.path.abspath(args.root)
    else:
        script_dir = os.path.dirname(os.path.abspath(__file__))
        root = (os.path.dirname(script_dir)
                if os.path.basename(script_dir) == "docs"
                else os.getcwd())
    if not os.path.isdir(root):
        print("check_ops_index: root not found: %s" % root, file=sys.stderr)
        return 2
    missing, unreferenced, refs = check(root, args.index)
    if missing:
        print("missing referenced paths (%d):" % len(missing))
        for r in missing:
            print("  MISSING %s" % r)
    if unreferenced:
        print("docs not referenced by index (%d):" % len(unreferenced))
        for r in unreferenced:
            print("  UNREFERENCED %s" % r)
    if missing or unreferenced:
        return 1
    print("ok: %d referenced paths exist, all docs/*.md referenced"
          % len(refs))
    return 0


if __name__ == "__main__":
    sys.exit(main())
