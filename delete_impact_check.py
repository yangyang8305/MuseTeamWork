#!/usr/bin/env python3
"""delete_impact_check.py — 删除文件前夹具引用影响预检（只读）。

用法:
    python3 delete_impact_check.py <待删路径清单文件> [--root DIR] [--json]

清单文件每行一个待删路径（相对仓库根或仅文件名均可）；空行与以 # 开头
的行忽略，重复行去重。脚本只读扫描 <root>/tests/ 与 <root>/verify/
（存在才扫，递归）中对清单路径/文件名的引用，输出将被打断的测试文件、
被引用的待删条目（夹具名）及计数。不删除、不移动、不修改任何文件。

引用口径（可复算）:
- 一处引用 = 扫描到的文本文件中出现一次清单条目的完整路径或其文件名
  (basename)，且前后不是文件名续接字符: 前一字符不得为 [A-Za-z0-9_.-]
  （故 ../server-v43.mjs 中的文件名算引用，xserver-v43.mjs 不算）；
  后一字符不得为 [A-Za-z0-9_-]（故 server-v61.mjs 不会误命中
  server-v61-export.mjs）。
- 多个条目可同时命中同一处时取最长者（server-v100.mjs.b64 记在
  .b64 条目名下，不重复记给 server-v100.mjs）；若清单只有
  server-v100.mjs 而文本写 server-v100.mjs.b64，仍记为对前者的引用
  （删源文件同样打断其 .b64 派生引用）。
- 跳过 __pycache__/.git/node_modules 目录、二进制文件（UTF-8 解码失败）
  与 *.b64 编码副本（内容为 base64，无明文引用，扫之只会重复计数）；
  清单文件自身若落在扫描目录内也跳过。跳过数在输出中报明。

退出码: 引用数 > 0 退出 1；无引用退出 0；参数错误（清单文件不存在、
--root 不存在、tests/ 与 verify/ 都不存在、清单为空）退出 2。
"""
import argparse
import json
import os
import re
import sys

SCAN_DIRS = ("tests", "verify")
SKIP_DIRS = {"__pycache__", ".git", "node_modules"}
SKIP_SUFFIXES = (".b64", ".pyc", ".png", ".jpg", ".jpeg", ".gif", ".ico",
                 ".zip", ".gz", ".pdf", ".woff", ".woff2")


def read_list(path):
    """读待删清单: 去空白、忽略空行与 # 注释、去重保序。"""
    entries = []
    seen = set()
    with open(path, encoding="utf-8") as f:
        for line in f:
            item = line.strip()
            if not item or item.startswith("#"):
                continue
            item = item.replace("\\", "/")
            if item.startswith("./"):
                item = item[2:]
            if item not in seen:
                seen.add(item)
                entries.append(item)
    return entries


def build_pattern(entries):
    """构造引用匹配正则; 返回 (pattern, needle->entry 映射)。

    needle 为条目完整路径与其 basename; 长 needle 优先, 保证
    server-v100.mjs.b64 只记给 .b64 条目。
    """
    needle_to_entry = {}
    for entry in entries:
        for needle in {entry, entry.rsplit("/", 1)[-1]}:
            # 同一 needle 对应多个条目时保留先出现者 (清单顺序稳定)
            needle_to_entry.setdefault(needle, entry)
    needles = sorted(needle_to_entry, key=len, reverse=True)
    pattern = re.compile(
        r"(?<![A-Za-z0-9_.\-])(" + "|".join(re.escape(n) for n in needles)
        + r")(?![A-Za-z0-9_\-])")
    return pattern, needle_to_entry


def iter_scan_files(root, list_path=None):
    """产出 (相对 root 的路径, 绝对路径); 统计跳过数经 stats 回传。"""
    stats = {"scanned": 0, "skipped": 0, "dirs": []}
    list_abs = os.path.abspath(list_path) if list_path else None
    for name in SCAN_DIRS:
        base = os.path.join(root, name)
        if not os.path.isdir(base):
            continue
        stats["dirs"].append(name)
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS)
            for fn in sorted(filenames):
                full = os.path.join(dirpath, fn)
                rel = os.path.relpath(full, root).replace(os.sep, "/")
                if fn.lower().endswith(SKIP_SUFFIXES) or \
                        (list_abs and os.path.abspath(full) == list_abs):
                    stats["skipped"] += 1
                    continue
                yield rel, full, stats


def find_references(root, entries, list_path=None):
    """扫描并返回结果 dict (不打印、不写文件)。"""
    pattern, needle_to_entry = build_pattern(entries)
    per_file = {}       # rel -> {entry: {"count": n, "lines": [...]}}
    per_entry = {}      # entry -> 总引用数
    total = 0
    stats = {"scanned": 0, "skipped": 0, "dirs": []}
    for rel, full, st in iter_scan_files(root, list_path):
        stats = st
        try:
            with open(full, encoding="utf-8") as f:
                text = f.read()
        except (OSError, UnicodeDecodeError):
            stats["skipped"] += 1
            continue
        stats["scanned"] += 1
        for m in pattern.finditer(text):
            entry = needle_to_entry[m.group(1)]
            line_no = text.count("\n", 0, m.start()) + 1
            slot = per_file.setdefault(rel, {}).setdefault(
                entry, {"count": 0, "lines": []})
            slot["count"] += 1
            if len(slot["lines"]) < 5:
                slot["lines"].append(line_no)
            per_entry[entry] = per_entry.get(entry, 0) + 1
            total += 1
    files = []
    for rel in sorted(per_file,
                      key=lambda r: (-sum(s["count"]
                                           for s in per_file[r].values()), r)):
        refs = [{"entry": e, "count": s["count"], "lines": s["lines"]}
                for e, s in sorted(per_file[rel].items(),
                                   key=lambda kv: (-kv[1]["count"], kv[0]))]
        files.append({"file": rel,
                      "count": sum(r["count"] for r in refs),
                      "refs": refs})
    return {
        "root": os.path.abspath(root),
        "scan_dirs": stats["dirs"],
        "scanned_files": stats["scanned"],
        "skipped_files": stats["skipped"],
        "entries_total": len(entries),
        "entries_referenced": len(per_entry),
        "total_references": total,
        "files_affected": len(files),
        "per_entry": dict(sorted(per_entry.items(),
                                 key=lambda kv: (-kv[1], kv[0]))),
        "files": files,
    }


def format_text(result, list_path):
    lines = [
        "delete_impact_check: list=%s root=%s" % (list_path, result["root"]),
        "scan_dirs=%s scanned_files=%d skipped_files=%d"
        % (",".join(result["scan_dirs"]) or "-", result["scanned_files"],
           result["skipped_files"]),
        "entries_total=%d entries_referenced=%d total_references=%d "
        "files_affected=%d"
        % (result["entries_total"], result["entries_referenced"],
           result["total_references"], result["files_affected"]),
    ]
    for f in result["files"]:
        lines.append("%s: %d reference(s)" % (f["file"], f["count"]))
        for r in f["refs"]:
            lines.append("  %s x%d (lines %s)"
                         % (r["entry"], r["count"],
                            ",".join(str(n) for n in r["lines"])))
    lines.append("RESULT: %s" % ("IMPACT" if result["total_references"]
                                  else "NO-IMPACT"))
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="删除文件前夹具引用影响预检（只读）")
    parser.add_argument("list_file", help="待删路径清单文件，每行一路径")
    parser.add_argument("--root", default=".",
                        help="仓库根目录（默认当前目录），扫其 tests/ 与 verify/")
    parser.add_argument("--json", action="store_true", help="JSON 输出")
    args = parser.parse_args(argv)  # 参数错误 argparse 自行退出 2

    if not os.path.isfile(args.list_file):
        print("error: list file not found: %s" % args.list_file,
              file=sys.stderr)
        return 2
    if not os.path.isdir(args.root):
        print("error: root is not a directory: %s" % args.root,
              file=sys.stderr)
        return 2
    if not any(os.path.isdir(os.path.join(args.root, d)) for d in SCAN_DIRS):
        print("error: neither tests/ nor verify/ exists under root: %s"
              % args.root, file=sys.stderr)
        return 2
    try:
        entries = read_list(args.list_file)
    except (OSError, UnicodeDecodeError) as e:
        print("error: cannot read list file: %s" % e, file=sys.stderr)
        return 2
    if not entries:
        print("error: list file has no entries: %s" % args.list_file,
              file=sys.stderr)
        return 2

    result = find_references(args.root, entries, args.list_file)
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(format_text(result, args.list_file))
    return 1 if result["total_references"] else 0


if __name__ == "__main__":
    sys.exit(main())
