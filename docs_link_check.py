#!/usr/bin/env python3
"""文档相对链接巡检（只读）：扫 Markdown 里的相对链接/图片引用，报死链。

用法:
    python3 docs_link_check.py [--root DIR ...] [--json]

--root 可多次给出，也可逗号分隔（如 --root docs,notes）；缺省 docs/。
递归扫每个 root 下的 .md 文件，提取 [文本](目标) 与 ![alt](目标)：
  - 跳过 http://、https://、mailto: 等带 scheme 的外链与纯锚点 #...；
  - 目标带锚点（file.md#标题）时剥离锚点后核文件存在；
  - URL 编码目标（%20 等）先解码再核；
  - 围栏代码块（``` / ~~~）与行内代码里的链接不算；
  - 相对目标按源文件所在目录解析；以 / 开头的按文件系统绝对路径核。
输出死链清单（源文件相对路径、行号、目标原文）与汇总计数。
退出码: 有死链 1；无死链 0；参数错或 root 不存在/不可读 2。
只读，不改任何文件，不联网核外链。
"""
import argparse
import json
import os
import re
import sys
from urllib.parse import unquote

LINK_RE = re.compile(r"!?\[[^\]]*\]\(\s*(<[^>]*>|[^\s)]+)(?:\s+(?:\"[^\"]*\"|'[^']*'))?\s*\)")
SCHEME_RE = re.compile(r"^[A-Za-z][A-Za-z0-9+.-]*:")
FENCE_RE = re.compile(r"^\s{0,3}(`{3,}|~{3,})")
INLINE_CODE_RE = re.compile(r"(`+)(.+?)\1")


def parse_roots(values):
    roots = []
    for v in values or []:
        for part in v.split(","):
            part = part.strip()
            if part:
                roots.append(part)
    return roots or ["docs"]


def iter_md_files(roots):
    """Yield (root, path) for .md files, deduped by realpath, sorted."""
    seen = set()
    out = []
    for root in roots:
        if os.path.isfile(root):
            candidates = [root] if root.lower().endswith(".md") else []
        else:
            candidates = []
            for dirpath, dirnames, filenames in os.walk(root):
                dirnames.sort()
                for name in sorted(filenames):
                    if name.lower().endswith(".md"):
                        candidates.append(os.path.join(dirpath, name))
        for path in candidates:
            real = os.path.realpath(path)
            if real not in seen:
                seen.add(real)
                out.append(path)
    return sorted(out)


def extract_links(text):
    """Yield (line_no, target_raw) outside fenced/inline code."""
    in_fence = False
    fence_marker = None
    for line_no, line in enumerate(text.splitlines(), 1):
        fence = FENCE_RE.match(line)
        if fence:
            marker = fence.group(1)[0]
            if not in_fence:
                in_fence, fence_marker = True, marker
            elif marker == fence_marker:
                in_fence, fence_marker = False, None
            continue
        if in_fence:
            continue
        scrubbed = INLINE_CODE_RE.sub("", line)
        for m in LINK_RE.finditer(scrubbed):
            target = m.group(1)
            if target.startswith("<") and target.endswith(">"):
                target = target[1:-1]
            yield line_no, target


def check(roots):
    files = iter_md_files(roots)
    dead = []
    checked = 0
    skipped = 0
    for path in files:
        with open(path, encoding="utf-8", errors="replace") as f:
            text = f.read()
        src_dir = os.path.dirname(os.path.abspath(path))
        for line_no, target in extract_links(text):
            if not target or target.startswith("#") or SCHEME_RE.match(target):
                skipped += 1
                continue
            checked += 1
            file_part = target.split("#", 1)[0].split("?", 1)[0]
            if not file_part:
                skipped += 1
                checked -= 1
                continue
            decoded = unquote(file_part)
            resolved = decoded if os.path.isabs(decoded) else os.path.join(src_dir, decoded)
            if not os.path.exists(resolved):
                dead.append({
                    "source": os.path.relpath(path),
                    "line": line_no,
                    "target": target,
                })
    return {
        "roots": roots,
        "files_scanned": len(files),
        "links_checked": checked,
        "links_skipped": skipped,
        "dead_count": len(dead),
        "dead_links": dead,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="文档相对链接巡检（只读）：报 Markdown 相对链接死链。")
    parser.add_argument("--root", action="append", metavar="DIR",
                        help="扫描目录，可多次或逗号分隔；缺省 docs/")
    parser.add_argument("--json", action="store_true",
                        help="以 JSON 输出（同字段机器可读）")
    args = parser.parse_args(argv)
    roots = parse_roots(args.root)
    for root in roots:
        if not os.path.exists(root):
            print(f"错误: root 不存在: {root}", file=sys.stderr)
            return 2
    try:
        result = check(roots)
    except OSError as e:
        print(f"错误: 读取失败: {e}", file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        for d in result["dead_links"]:
            print(f"{d['source']}:{d['line']}: {d['target']}")
        print(f"扫 {result['files_scanned']} 份 .md，相对链接 {result['links_checked']} 条"
              f"（跳过外链/锚点 {result['links_skipped']} 条），死链 {result['dead_count']} 条")
    return 1 if result["dead_count"] else 0


if __name__ == "__main__":
    sys.exit(main())
