#!/usr/bin/env python3
"""共享区过期基线候选清单（只读，只列不删）。

读共享区清单 JSON，挑出两类版本化基线：
  console-v<数字>.html.b64
  server-v<数字>.mjs.b64
按版本号排序，每类保留最新 K 版（--keep，缺省 5）标 keep，其余标
candidate。输出两类各自件数/字节、candidate 件数/字节/预计释放、
candidate 最大 10 件。支持 --json。坏输入退出码 2。

本脚本只读清单、只打印清单，绝不删除、移动或修改任何文件。

清单格式：JSON 数组，或 {"files": [...]}。每项字段 name 或 path，
size 或 bytes。缺字段 / 字段类型不对的单项跳过并计入 skipped，
不使整批失败；顶层结构不对、JSON 解析失败、文件读不到则退出 2。

保留口径：按“版”保留——同版本号的重复件（不同路径）同进同退，
最新 K 个版本号的全部件标 keep，其余版本号的全部件标 candidate。
路径带目录时按 basename 匹配，输出保留原始 path/name。
"""
import argparse
import json
import re
import sys

PATTERNS = {
    "console": re.compile(r"^console-v(\d+)\.html\.b64$"),
    "server": re.compile(r"^server-v(\d+)\.mjs\.b64$"),
}


def load_entries(path):
    """Return list of raw entries or raise ValueError for bad input."""
    try:
        if path == "-":
            text = sys.stdin.read()
        else:
            with open(path, encoding="utf-8") as f:
                text = f.read()
    except OSError as e:
        raise ValueError(f"cannot read {path}: {e}") from e
    try:
        data = json.loads(text)
    except json.JSONDecodeError as e:
        raise ValueError(f"invalid JSON: {e}") from e
    if isinstance(data, dict) and isinstance(data.get("files"), list):
        return data["files"]
    if isinstance(data, list):
        return data
    raise ValueError("top level must be a list or an object with a 'files' list")


def parse_entries(raw_entries):
    """Split raw entries into matched baselines and a skipped count."""
    matched = {kind: [] for kind in PATTERNS}
    skipped = 0
    for entry in raw_entries:
        if not isinstance(entry, dict):
            skipped += 1
            continue
        name = entry.get("name", entry.get("path"))
        size = entry.get("size", entry.get("bytes"))
        # bool is a subclass of int; reject it explicitly.
        if not isinstance(name, str) or not name:
            skipped += 1
            continue
        if isinstance(size, bool) or not isinstance(size, int) or size < 0:
            skipped += 1
            continue
        base = name.rsplit("/", 1)[-1]
        for kind, pat in PATTERNS.items():
            m = pat.match(base)
            if m:
                matched[kind].append(
                    {"path": name, "version": int(m.group(1)), "bytes": size}
                )
                break
        # Non-baseline files are simply not our concern, not "skipped".
    return matched, skipped


def scan(raw_entries, keep):
    if keep < 0:
        raise ValueError("--keep must be >= 0")
    matched, skipped = parse_entries(raw_entries)
    result = {"keep": keep, "skipped": skipped, "types": {}}
    all_candidates = []
    for kind in ("console", "server"):
        items = sorted(matched[kind], key=lambda x: (x["version"], x["path"]))
        versions = sorted({x["version"] for x in items})
        keep_versions = set(versions[-keep:]) if keep else set()
        for x in items:
            x["status"] = "keep" if x["version"] in keep_versions else "candidate"
        candidates = [x for x in items if x["status"] == "candidate"]
        all_candidates.extend(candidates)
        result["types"][kind] = {
            "count": len(items),
            "bytes": sum(x["bytes"] for x in items),
            "versions": versions,
            "keep_versions": sorted(keep_versions),
            "keep_count": len(items) - len(candidates),
            "keep_bytes": sum(x["bytes"] for x in items if x["status"] == "keep"),
            "candidate_count": len(candidates),
            "candidate_bytes": sum(x["bytes"] for x in candidates),
            "items": items,
        }
    largest = sorted(all_candidates, key=lambda x: (-x["bytes"], x["path"]))[:10]
    result["candidate_count"] = len(all_candidates)
    result["candidate_bytes"] = sum(x["bytes"] for x in all_candidates)
    # Deleting every candidate would release exactly candidate_bytes.
    result["estimated_release_bytes"] = result["candidate_bytes"]
    result["largest_candidates"] = largest
    return result


def render_text(r):
    lines = [f"keep latest {r['keep']} version(s) per type; skipped entries: {r['skipped']}"]
    for kind in ("console", "server"):
        t = r["types"][kind]
        lines.append(
            f"{kind}: {t['count']} file(s), {t['bytes']} bytes; "
            f"keep {t['keep_count']} ({t['keep_bytes']} bytes, versions {t['keep_versions']}); "
            f"candidate {t['candidate_count']} ({t['candidate_bytes']} bytes)"
        )
    lines.append(
        f"candidates total: {r['candidate_count']} file(s), "
        f"{r['candidate_bytes']} bytes, estimated release {r['estimated_release_bytes']} bytes"
    )
    lines.append("largest candidates (max 10):")
    if r["largest_candidates"]:
        for x in r["largest_candidates"]:
            lines.append(f"  {x['bytes']:>12}  v{x['version']}  {x['path']}")
    else:
        lines.append("  (none)")
    lines.append("note: read-only listing; nothing was deleted.")
    return "\n".join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(description="List stale baseline candidates (read-only).")
    ap.add_argument("--from-json", required=True,
                    help="listing JSON file, or - for stdin")
    ap.add_argument("--keep", type=int, default=5,
                    help="latest versions to keep per type (default 5)")
    ap.add_argument("--json", action="store_true", help="output JSON")
    args = ap.parse_args(argv)
    try:
        raw = load_entries(args.from_json)
        result = scan(raw, args.keep)
    except ValueError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(render_text(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
