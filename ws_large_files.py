#!/usr/bin/env python3
"""Shared-workspace large-file Top list (read-only, local JSON only).

Usage:
    ws_large_files.py --from-json <file> [--top N] [--json]

Input: a JSON array, or {"files": [...]}, where each item carries
name or path, and size or bytes. Items missing a usable name/path or
with a non-numeric (or negative / non-integral) size are counted as
skipped, never dropped silently and never crash the run.

Output: total file count, total bytes, Top N files (default 20) with
path / bytes / percent of total bytes, and a per-extension summary
(lowercase extension with leading dot, no extension = "(none)")
Top 5 by bytes. Same-size files sort by path ascending; extension
ties break by count descending then extension ascending.

Exit codes: 0 normal; 2 bad input (file missing, bad JSON, wrong
shape, --top not a positive integer). Reads only the local JSON
file given; writes nothing, deletes nothing, uses no tokens.
"""
import argparse
import json
import os
import sys


def parse_args(argv):
    p = argparse.ArgumentParser(description="Large-file Top list from a workspace list JSON")
    p.add_argument("--from-json", required=True, help="workspace list JSON file")
    p.add_argument("--top", default="20", help="Top N files (positive integer, default 20)")
    p.add_argument("--json", action="store_true", help="machine-readable JSON output")
    args = p.parse_args(argv)
    # Validate --top ourselves so every bad value exits 2 uniformly.
    try:
        top = int(args.top, 10)
    except (TypeError, ValueError):
        p.error("--top must be a positive integer")
    if str(top) != str(args.top).strip() and not str(args.top).strip().lstrip("+").isdigit():
        p.error("--top must be a positive integer")
    if top <= 0:
        p.error("--top must be a positive integer")
    args.top = top
    return args


def load_items(path):
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    if isinstance(data, list):
        return data
    if isinstance(data, dict) and isinstance(data.get("files"), list):
        return data["files"]
    raise ValueError("shape: expected a JSON array or {\"files\": [...]}")


def usable(item):
    """Return (path, size) or None if the item must be skipped."""
    if not isinstance(item, dict):
        return None
    name = item.get("path")
    if not isinstance(name, str) or not name:
        name = item.get("name")
    if not isinstance(name, str) or not name:
        return None
    size = item.get("bytes", item.get("size"))
    if "bytes" not in item and "size" in item:
        size = item["size"]
    if isinstance(size, bool) or not isinstance(size, (int, float)):
        return None
    if size < 0 or int(size) != size:
        return None
    return name, int(size)


def extension_of(path):
    base = os.path.basename(path)
    if "." not in base:
        return "(none)"
    stem, _, ext = base.rpartition(".")
    if not stem or not ext:
        return "(none)"
    return "." + ext.lower()


def summarize(items, top_n):
    files = []
    skipped = 0
    for item in items:
        got = usable(item)
        if got is None:
            skipped += 1
        else:
            files.append(got)
    total_bytes = sum(size for _, size in files)
    ranked = sorted(files, key=lambda kv: (-kv[1], kv[0]))
    top = [
        {
            "path": path,
            "bytes": size,
            "percent": round(size * 100.0 / total_bytes, 4) if total_bytes else 0.0,
        }
        for path, size in ranked[:top_n]
    ]
    ext_map = {}
    for path, size in files:
        ext = extension_of(path)
        entry = ext_map.setdefault(ext, {"extension": ext, "count": 0, "bytes": 0})
        entry["count"] += 1
        entry["bytes"] += size
    extensions = sorted(
        ext_map.values(), key=lambda e: (-e["bytes"], -e["count"], e["extension"])
    )[:5]
    return {
        "total_files": len(files),
        "total_bytes": total_bytes,
        "skipped": skipped,
        "top_n": top_n,
        "top": top,
        "extensions": extensions,
    }


def render_text(r):
    lines = [
        f"total_files: {r['total_files']}",
        f"total_bytes: {r['total_bytes']}",
        f"skipped: {r['skipped']}",
        f"top {r['top_n']}:",
    ]
    for i, t in enumerate(r["top"], 1):
        lines.append(f"  {i}. {t['path']}  {t['bytes']}  {t['percent']:.2f}%")
    lines.append("extensions top5:")
    for e in r["extensions"]:
        lines.append(f"  {e['extension']}  count={e['count']}  bytes={e['bytes']}")
    return "\n".join(lines)


def main(argv=None):
    args = parse_args(argv)
    try:
        items = load_items(args.from_json)
    except (OSError, ValueError) as e:
        print(f"error: bad input: {e}", file=sys.stderr)
        return 2
    result = summarize(items, args.top)
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(render_text(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
