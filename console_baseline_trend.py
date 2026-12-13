#!/usr/bin/env python3
"""控制台基线体积趋势报告（只读）。

用法:
  console_baseline_trend.py --from-json baselines.json [--json]
  console_baseline_trend.py --dir <目录> [--json]

--from-json 接受数组或 {"files":[...]}，每项 {"name","size"}，
name 须形如 console-v<版号>.html，size 须为非负整数。
--dir 扫描目录内 console-v*.html（不递归），size 取文件字节数。
输出版本数、首末版字节与总涨幅、逐版增量 Top5、平均每版增量、
缺号清单。坏输入（缺文件/坏 JSON/坏字段/同版重复/无版本）退出 2。
只读：不写任何状态文件。
"""
import argparse, json, os, re, sys

NAME_RE = re.compile(r"^console-v(\d+)\.html$")

class BadInput(Exception):
    pass

def parse_entries(raw, source):
    if isinstance(raw, dict):
        raw = raw.get("files")
    if not isinstance(raw, list) or not raw:
        raise BadInput(f"{source}: 清单须为非空数组或含 files 数组的对象")
    entries, seen = [], {}
    for i, item in enumerate(raw):
        if not isinstance(item, dict):
            raise BadInput(f"{source}: 第 {i} 项不是对象")
        name, size = item.get("name"), item.get("size")
        if not isinstance(name, str) or not NAME_RE.match(name):
            raise BadInput(f"{source}: 第 {i} 项 name 须形如 console-v<版号>.html，得到 {name!r}")
        if isinstance(size, bool) or not isinstance(size, int) or size < 0:
            raise BadInput(f"{source}: 第 {i} 项 size 须为非负整数，得到 {size!r}")
        version = int(NAME_RE.match(name).group(1))
        if version in seen:
            raise BadInput(f"{source}: 版本 v{version} 重复（{seen[version]} 与 {name}）")
        seen[version] = name
        entries.append({"version": version, "name": name, "size": size})
    return entries

def load_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            text = f.read()
    except OSError as e:
        raise BadInput(f"读不到清单文件 {path}: {e.strerror or e}")
    try:
        raw = json.loads(text)
    except json.JSONDecodeError as e:
        raise BadInput(f"清单不是合法 JSON {path}: {e}")
    return parse_entries(raw, path)

def load_dir(path):
    if not os.path.isdir(path):
        raise BadInput(f"目录不存在或不是目录: {path}")
    raw = []
    for name in sorted(os.listdir(path)):
        full = os.path.join(path, name)
        if NAME_RE.match(name) and os.path.isfile(full):
            raw.append({"name": name, "size": os.path.getsize(full)})
    if not raw:
        raise BadInput(f"目录内没有 console-v*.html: {path}")
    return parse_entries(raw, path)

def build_report(entries):
    entries = sorted(entries, key=lambda e: e["version"])
    first, last = entries[0], entries[-1]
    deltas = [{"from_version": a["version"], "to_version": b["version"],
               "from_name": a["name"], "to_name": b["name"],
               "delta": b["size"] - a["size"]}
              for a, b in zip(entries, entries[1:])]
    top5 = sorted(deltas, key=lambda d: (-d["delta"], d["to_version"]))[:5]
    versions = {e["version"] for e in entries}
    missing = [v for v in range(first["version"], last["version"] + 1)
               if v not in versions]
    total = last["size"] - first["size"]
    return {
        "count": len(entries),
        "first": first, "last": last,
        "total_delta": total,
        "total_delta_pct": (round(total / first["size"] * 100, 2)
                            if first["size"] else None),
        "avg_delta_per_version": (round(total / (len(entries) - 1), 2)
                                  if len(entries) > 1 else None),
        "top5_deltas": top5,
        "missing_versions": missing,
        "entries": entries,
    }

def render_text(r):
    lines = [
        f"版本数: {r['count']}",
        f"首版: {r['first']['name']} {r['first']['size']} 字节",
        f"末版: {r['last']['name']} {r['last']['size']} 字节",
        f"总涨幅: {r['total_delta']:+d} 字节"
        + (f" ({r['total_delta_pct']:+.2f}%)" if r["total_delta_pct"] is not None else ""),
        "平均每版增量: " + (f"{r['avg_delta_per_version']:+.2f} 字节"
                             if r["avg_delta_per_version"] is not None else "—（仅一版）"),
        "逐版增量 Top5:",
    ]
    for d in r["top5_deltas"]:
        lines.append(f"  v{d['from_version']} -> v{d['to_version']}: {d['delta']:+d} 字节")
    lines.append("缺号: " + (", ".join(f"v{v}" for v in r["missing_versions"])
                             if r["missing_versions"] else "无"))
    return "\n".join(lines)

def main(argv=None):
    ap = argparse.ArgumentParser(description="控制台基线体积趋势报告（只读）")
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--from-json", metavar="PATH", help="清单 JSON（数组或 {files:[...]}）")
    src.add_argument("--dir", metavar="DIR", help="扫描目录内 console-v*.html")
    ap.add_argument("--json", action="store_true", help="以 JSON 输出")
    args = ap.parse_args(argv)
    try:
        entries = load_json(args.from_json) if args.from_json else load_dir(args.dir)
    except BadInput as e:
        print(f"错误: {e}", file=sys.stderr)
        return 2
    report = build_report(entries)
    print(json.dumps(report, ensure_ascii=False, indent=2) if args.json
          else render_text(report))
    return 0

if __name__ == "__main__":
    sys.exit(main())
