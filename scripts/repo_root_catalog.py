#!/usr/bin/env python3
"""repo_root_catalog.py — 仓库根目录条目分类盘点（只盘点，不删除/移动/改名）。

用法：
  python3 repo_root_catalog.py --dir <仓库根目录> --out docs/repo-root-catalog.md
  python3 repo_root_catalog.py --listing <列表JSON> --source-note "<来源说明>" --out <md>

计数口径：只统计根目录一层条目，含目录与隐藏文件，不递归；
目录字节数记 0（服务端/本地均不递归求和，避免口径漂移）；
扩展名统计时剥掉尾随 .b64 再取扩展名（如 console-v131.html.b64 计 html）。
密钥类只按文件名归类，绝不读取内容。
列表 JSON 支持两种格式：fleet-ws [{"name","type","size"}] 与
中转共享区 {"files":[{"path","bytes"}]}（后者只取无 "/" 的根路径）。
"""
import argparse, collections, json, os, re, sys
from pathlib import Path

CATEGORIES = [
    "现行源码与脚本", "控制台历史版本 html", "server 历史版本 mjs",
    "测试与探针", "截图与媒体", "数据与日志", "密钥类（只记文件名）", "其他",
]
ADVICE = {
    "现行源码与脚本": "保留",
    "控制台历史版本 html": "可移出（旧版归档，最新版保留）",
    "server 历史版本 mjs": "可移出（旧版归档，最新版保留）",
    "测试与探针": "待主人定（现行测试保留，探针/旧结果可移出）",
    "截图与媒体": "可移出（归档到媒体目录）",
    "数据与日志": "待主人定（日志/冒烟记录可归档，状态数据保留）",
    "密钥类（只记文件名）": "待主人定（只列名，未读内容；建议移出共享根或收紧权限）",
    "其他": "待主人定",
}
SECRET_RE = re.compile(r"(token|secret|credential|passwd|password|\.env$|-key\b|key\.txt$|\.pem$|\.key$)", re.I)
MEDIA_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".mp4", ".mov", ".mp3", ".wav"}
DATA_EXT = {".json", ".jsonl", ".log", ".csv", ".db", ".sqlite", ".sha256"}
CODE_EXT = {".py", ".mjs", ".js", ".sh", ".html", ".css"}

def inner_name(name):
    return name[:-4] if name.endswith(".b64") else name

def ext_of(name):
    return os.path.splitext(inner_name(name))[1].lower()

def classify(name, entry_type="file"):
    """按优先级互斥分类：密钥 > 历史版本 > 测试/探针 > 媒体 > 数据 > 现行代码 > 其他。"""
    inner = inner_name(name)
    low = inner.lower()
    if SECRET_RE.search(low):
        return "密钥类（只记文件名）"
    if re.match(r"console-v\d+.*\.html$", low):
        return "控制台历史版本 html"
    if re.match(r"server-v\d+.*\.mjs$", low):
        return "server 历史版本 mjs"
    if (low.startswith(("test_", "test-", "probe_", "probe-")) or "_test." in low
            or low in {"tests", "run_tests.py"} or low.startswith("run_tests")):
        return "测试与探针"
    if ext_of(name) in MEDIA_EXT:
        return "截图与媒体"
    if ext_of(name) in DATA_EXT or low.startswith("smoke-"):
        return "数据与日志"
    if ext_of(name) in CODE_EXT or low in {"scripts", "console"}:
        return "现行源码与脚本"
    return "其他"

def scan_dir(root):
    entries = []
    for p in sorted(Path(root).iterdir(), key=lambda x: x.name):
        is_dir = p.is_dir()
        entries.append({"name": p.name, "type": "dir" if is_dir else "file",
                        "size": 0 if is_dir else p.stat().st_size})
    return entries

def load_listing(path):
    text = Path(path).read_text(encoding="utf-8")
    if not text.lstrip().startswith(("{", "[")):
        # TSV 清单：文件名<TAB>FILE|DIR<TAB>字节数或 -
        entries = []
        for line in text.splitlines():
            if not line.strip():
                continue
            name, typ, size = line.split("\t")
            entries.append({"name": name, "type": "dir" if typ == "DIR" else "file",
                            "size": 0 if size == "-" else int(size)})
        return entries
    data = json.loads(text)
    if isinstance(data, dict) and "files" in data:
        return [{"name": f["path"], "type": "file", "size": f.get("bytes") or 0}
                for f in data["files"] if "/" not in f["path"]]
    return [{"name": x["name"], "type": x.get("type", "file"), "size": x.get("size") or 0}
            for x in data]

def latest_versioned(names, prefix):
    best, best_v = None, -1
    for n in names:
        m = re.match(prefix + r"-v(\d+)", inner_name(n).lower())
        if m and int(m.group(1)) > best_v:
            best, best_v = n, int(m.group(1))
    return best

def movable(entries):
    """疑似可移出：非最新历史版本、冒烟记录、截图媒体、探针结果。仅建议，不执行。"""
    names = [e["name"] for e in entries]
    keep = {latest_versioned(names, "console"), latest_versioned(names, "server")}
    out = []
    for e in entries:
        n, low = e["name"], inner_name(e["name"]).lower()
        cat = classify(n, e["type"])
        reason = None
        if cat in ("控制台历史版本 html", "server 历史版本 mjs") and n not in keep:
            reason = "非最新历史版本，可归档"
        elif low.startswith("smoke-"):
            reason = "冒烟源/回写记录，可归档"
        elif cat == "截图与媒体":
            reason = "截图/媒体，可移入媒体归档"
        elif low.startswith(("probe_", "probe-")):
            reason = "探针脚本/结果，可归档"
        if reason:
            out.append({**e, "reason": reason})
    return out

def summarize(entries):
    groups = {c: [] for c in CATEGORIES}
    for e in entries:
        groups[classify(e["name"], e["type"])].append(e)
    ext_counts = collections.Counter(ext_of(e["name"]) or "(无扩展名)" for e in entries)
    return {
        "total": len(entries),
        "files": sum(1 for e in entries if e["type"] == "file"),
        "dirs": sum(1 for e in entries if e["type"] == "dir"),
        "total_bytes": sum(e["size"] or 0 for e in entries),
        "ext_counts": dict(ext_counts.most_common()),
        "categories": {c: {"count": len(g), "bytes": sum(x["size"] or 0 for x in g),
                           "advice": ADVICE[c],
                           "representatives": [x["name"] for x in sorted(g, key=lambda x: x["name"])[:5]],
                           "names": [x["name"] for x in sorted(g, key=lambda x: x["name"])]}
                       for c, g in groups.items()},
        "movable": movable(entries),
    }

def render_md(entries, source_note=""):
    s = summarize(entries)
    L = ["# 仓库根目录条目分类盘点（repo-root-catalog）\n"]
    L.append("只盘点、只出清单：未删除、未移动、未改名任何文件；密钥类只列文件名，未读内容。\n")
    if source_note:
        L.append(f"取数来源：{source_note}\n")
    L.append("计数口径：只统计根目录一层条目，含目录与隐藏文件，不递归；目录字节记 0；"
             "扩展名统计剥掉尾随 `.b64`。总管可用 `ls -a <仓库根> | wc -l`（减去 `.`/`..` 两行）复算总数，"
             "用 `ls <仓库根>/*.html` 等复算扩展名计数（注意 .b64 包装文件需按上述口径）。\n")
    L.append("## 总数\n")
    L.append(f"- 条目总数：**{s['total']}**（文件 {s['files']}，目录 {s['dirs']}），文件字节合计 **{s['total_bytes']}**。")
    top = "、".join(f"{k} {v}" for k, v in list(s["ext_counts"].items())[:10])
    L.append(f"- 扩展名计数（前 10）：{top}。\n")
    L.append("## 分类汇总\n")
    L.append("| 类别 | 计数 | 总字节 | 代表性文件名 | 处置建议 |")
    L.append("|---|---:|---:|---|---|")
    for c in CATEGORIES:
        d = s["categories"][c]
        reps = "、".join(f"`{r}`" for r in d["representatives"]) or "（无）"
        L.append(f"| {c} | {d['count']} | {d['bytes']} | {reps} | {d['advice']} |")
    L.append(f"| **合计** | **{s['total']}** | **{s['total_bytes']}** | | |")
    assert sum(s["categories"][c]["count"] for c in CATEGORIES) == s["total"]
    L.append("\n分类计数之和与总数一致。\n")
    mv = s["movable"]
    L.append("## 疑似可移出清单（仅建议，未执行）\n")
    L.append(f"共 {len(mv)} 项，字节合计 {sum(x['size'] or 0 for x in mv)}（目录按 0）。"
             "移出前须确认无脚本/任务按根路径文件名引用；历史版本建议归档并保留索引，勿直接删。\n")
    L.append("| 文件 | 字节 | 依据 |")
    L.append("|---|---:|---|")
    for x in sorted(mv, key=lambda x: x["name"]):
        L.append(f"| `{x['name']}` | {x['size'] or 0} | {x['reason']} |")
    L.append("\n## 各类条目全表\n")
    for c in CATEGORIES:
        d = s["categories"][c]
        L.append(f"### {c}（{d['count']} 项，{d['bytes']} 字节，建议：{d['advice']}）\n")
        L.append("、".join(f"`{n}`" for n in d["names"]) if d["names"] else "（无）")
        L.append("")
    return "\n".join(L) + "\n", s

def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir")
    ap.add_argument("--listing")
    ap.add_argument("--source-note", default="")
    ap.add_argument("--out", required=True)
    ap.add_argument("--json-out")
    a = ap.parse_args(argv)
    if bool(a.dir) == bool(a.listing):
        ap.error("--dir 与 --listing 必须恰选其一")
    entries = scan_dir(a.dir) if a.dir else load_listing(a.listing)
    md, s = render_md(entries, a.source_note)
    Path(a.out).write_text(md, encoding="utf-8")
    if a.json_out:
        Path(a.json_out).write_text(json.dumps(s, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"total={s['total']} files={s['files']} dirs={s['dirs']} bytes={s['total_bytes']} "
          f"movable={len(s['movable'])} movable_bytes={sum(x['size'] or 0 for x in s['movable'])}")
    print("ext:", s["ext_counts"])
    print("categories:", {c: s["categories"][c]["count"] for c in CATEGORIES})
    return 0

if __name__ == "__main__":
    sys.exit(main())
