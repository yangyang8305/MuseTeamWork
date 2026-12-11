#!/usr/bin/env python3
"""workspace_quota_report.py — 共享区配额只读分析与安全清理候选（干跑）。

任务 #943。读共享区清单 JSON（workspace_list_files 的输出形状
{"files":[{path,bytes,sha256,updatedBy,updatedAt}, ...]}，或带 fetchedAt
的外层包装），输出分组统计与安全清理候选清单。

只读保证：本脚本不删除、不移动、不覆盖任何文件，没有 --apply 之类
开关，也不联网；候选只是清单，执行清理须经人工确认流程（见 docs/）。
疑似密钥文件名（key/token/secret/credential）在输出中只报类别不报原名。

用法：
  workspace_quota_report.py <清单.json> [--json] [--now ISO时间]
      [--keep-baselines N] [--shots-keep-days N] [--smoke-keep-days N]
退出码：0 成功；2 输入不可读/坏 JSON/参数错误。
"""
import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

QUOTA_MAX_FILES = 2000          # console/server.mjs GHOSTBUS_MAX_FILES 默认
QUOTA_WARN_PCT = 80             # GHOSTBUS_QUOTA_WARN_PCT 默认
QUOTA_CRIT_PCT = 95             # GHOSTBUS_QUOTA_CRIT_PCT 默认
SECRET_NAME = re.compile(r"key|token|secret|credential", re.I)
BASELINE = re.compile(r"^(console|server)-v(\d+)(?:\.[^/]*)?\.b64$")
TASK_DIR = re.compile(r"^task-\d+/")
SHOTS_B64 = re.compile(r"^task-\d+/(shots|shots-b64)/[^/]+\.b64$")
SMOKE = re.compile(r"^smoke-[^/]+$")


def parse_time(s):
    if not s:
        return None
    try:
        return datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except ValueError:
        return None


def category(path):
    if TASK_DIR.match(path):
        return "task-<号>/ 任务交付目录"
    if re.match(r"^console-v", path):
        return "console-v* 控制台基线"
    if re.match(r"^server-v", path):
        return "server-v* 服务端基线"
    if "/" not in path and path.endswith(".b64"):
        return "根目录其他 *.b64"
    if "/" not in path:
        return "根目录其他文件"
    return "其他目录 " + path.split("/", 1)[0] + "/"


def redact(path):
    return "<疑似密钥文件，名称已隐藏>" if SECRET_NAME.search(path) else path


def load_files(path):
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    files = data.get("files") if isinstance(data, dict) else data
    if not isinstance(files, list):
        raise ValueError("清单 JSON 缺少 files 数组")
    out = []
    for f in files:
        if not isinstance(f, dict) or "path" not in f:
            continue
        out.append({"path": str(f["path"]),
                    "bytes": int(f.get("bytes") or 0),
                    "updatedAt": f.get("updatedAt")})
    return out, (data.get("fetchedAt") if isinstance(data, dict) else None)


def candidates(files, now, keep_baselines, shots_keep_days, smoke_keep_days):
    """返回候选类别列表：每类含规则、为什么安全、保留什么、文件与字节。
    只列候选，绝不执行。"""
    cats = []

    # A. 已被更新版本取代的旧基线：每族保留最高 N 个版本，其余为候选。
    by_family = defaultdict(list)
    for f in files:
        m = BASELINE.match(f["path"])
        if m:
            by_family[m.group(1)].append((int(m.group(2)), f))
    old = []
    for family, items in by_family.items():
        versions = sorted({v for v, _ in items}, reverse=True)
        keep = set(versions[:keep_baselines])
        old += [f for v, f in items if v not in keep]
    cats.append({
        "rule": f"A 旧基线：console-v*/server-v*.b64 每族只保留最高 {keep_baselines} 个版本",
        "why_safe": "已被更新基线取代，现网与回滚只需最近几版；旧版内容在任务交付与版本历史中可追溯",
        "keep": f"每族最高 {keep_baselines} 个版本全部文件",
        "files": old,
    })

    # B. 过期截图 b64：任务验收后截图证据价值低，且 fleet-ws 有原图。
    cutoff = now - timedelta(days=shots_keep_days)
    shots = [f for f in files if SHOTS_B64.match(f["path"])
             and (parse_time(f["updatedAt"]) or now) < cutoff]
    cats.append({
        "rule": f"B 过期截图：task-*/shots*.jpg.b64 且更新超过 {shots_keep_days} 天",
        "why_safe": "对应任务已验收，截图为过程证据；fleet-ws 双路交付中有原图，报告中留有字节与 sha256",
        "keep": f"最近 {shots_keep_days} 天的截图（在审任务证据）",
        "files": shots,
    })

    # C. 过期冒烟文件：一次性核对用，过期无保留价值。
    cutoff = now - timedelta(days=smoke_keep_days)
    smoke = [f for f in files if SMOKE.match(f["path"])
             and (parse_time(f["updatedAt"]) or now) < cutoff]
    cats.append({
        "rule": f"C 过期冒烟：根目录 smoke-* 且更新超过 {smoke_keep_days} 天",
        "why_safe": "冒烟为一次性双向核对，结论已写入对应任务结果",
        "keep": f"最近 {smoke_keep_days} 天的冒烟文件",
        "files": smoke,
    })

    # D. 双重编码 .b64.b64：历史误传形态，解码一层仍是 b64 文本。
    double = [f for f in files if f["path"].endswith(".b64.b64")]
    cats.append({
        "rule": "D 双重编码：*.b64.b64",
        "why_safe": "历史误传的双重 base64，同名单层 .b64 才是正常基线形态；删前逐个核对单层版存在",
        "keep": "同名单层 .b64",
        "files": double,
    })
    # E. 旧评审截图目录：reviews*/ 下超过保留期的截图 b64（早期整页评审图，
    # 单张可达近 1MB，是最大文件的主体）。
    cutoff = now - timedelta(days=shots_keep_days)
    reviews = [f for f in files
               if re.match(r"^reviews[^/]*/", f["path"]) and f["path"].endswith(".b64")
               and (parse_time(f["updatedAt"]) or now) < cutoff]
    cats.append({
        "rule": f"E 旧评审截图：reviews*/**/*.b64 且更新超过 {shots_keep_days} 天",
        "why_safe": "早期整页评审过程图，对应评审早已结束；结论在任务与评审记录中，图本身不再被引用",
        "keep": f"最近 {shots_keep_days} 天的评审文件与全部非截图文件",
        "files": reviews,
    })
    for c in cats:
        c["count"] = len(c["files"])
        c["bytes"] = sum(f["bytes"] for f in c["files"])
    return cats


def analyze(files, now, keep_baselines=3, shots_keep_days=7, smoke_keep_days=7):
    total = len(files)
    total_bytes = sum(f["bytes"] for f in files)
    groups = {}
    for f in files:
        g = groups.setdefault(category(f["path"]), {"count": 0, "bytes": 0})
        g["count"] += 1
        g["bytes"] += f["bytes"]
    since = now - timedelta(days=7)
    recent = [f for f in files if (parse_time(f["updatedAt"]) or now) >= since]
    recent_by_day = Counter()
    recent_by_cat = Counter()
    for f in recent:
        t = parse_time(f["updatedAt"])
        recent_by_day[t.date().isoformat() if t else "未知"] += 1
        recent_by_cat[category(f["path"])] += 1
    largest = sorted(files, key=lambda f: -f["bytes"])[:20]
    cands = candidates(files, now, keep_baselines, shots_keep_days, smoke_keep_days)
    # 候选去重（同一文件只算一次释放量）
    seen, rel_count, rel_bytes = set(), 0, 0
    for c in cands:
        for f in c["files"]:
            if f["path"] not in seen:
                seen.add(f["path"])
                rel_count += 1
                rel_bytes += f["bytes"]
    crit_line = QUOTA_MAX_FILES * QUOTA_CRIT_PCT // 100
    warn_line = QUOTA_MAX_FILES * QUOTA_WARN_PCT // 100
    return {
        "total_files": total,
        "total_bytes": total_bytes,
        "quota": {"max": QUOTA_MAX_FILES, "warn_line": warn_line,
                  "crit_line": crit_line,
                  "pct": round(total / QUOTA_MAX_FILES * 100, 1) if QUOTA_MAX_FILES else None},
        "groups": dict(sorted(groups.items(), key=lambda kv: -kv[1]["count"])),
        "b64_total": {"count": sum(1 for f in files if f["path"].endswith(".b64")),
                      "bytes": sum(f["bytes"] for f in files if f["path"].endswith(".b64"))},
        "shots_total": {"count": sum(1 for f in files if SHOTS_B64.match(f["path"])),
                        "bytes": sum(f["bytes"] for f in files if SHOTS_B64.match(f["path"]))},
        "recent_7d": {"count": len(recent),
                      "bytes": sum(f["bytes"] for f in recent),
                      "by_day": dict(sorted(recent_by_day.items())),
                      "by_category": dict(recent_by_cat.most_common())},
        "largest_20": [{"path": redact(f["path"]), "bytes": f["bytes"],
                        "updatedAt": f["updatedAt"]} for f in largest],
        "candidates": [{k: c[k] for k in ("rule", "why_safe", "keep", "count", "bytes")}
                       for c in cands],
        "candidate_release": {"count": rel_count, "bytes": rel_bytes,
                              "remaining_files": total - rel_count,
                              "still_over_crit_by": max(0, total - rel_count - crit_line + 1)
                              if total - rel_count >= crit_line else 0},
    }


def render(r, fetched_at, now):
    q = r["quota"]
    lines = [
        "共享区配额只读报告（干跑，不执行任何删除）",
        f"取数时间：{fetched_at or '清单未标注'}；分析时间：{now.isoformat()}",
        f"总文件数 {r['total_files']} / 上限 {q['max']}（{q['pct']}%，"
        f"warning 线 {q['warn_line']}，critical 线 {q['crit_line']}）",
        f"总字节 {r['total_bytes']}",
        "",
        "按顶层前缀分组（文件数 / 字节）：",
    ]
    for name, g in r["groups"].items():
        lines.append(f"  {name}: {g['count']} / {g['bytes']}")
    lines.append(f"  其中 *.b64 合计: {r['b64_total']['count']} / {r['b64_total']['bytes']}")
    lines.append(f"  其中任务截图 b64 合计: {r['shots_total']['count']} / {r['shots_total']['bytes']}")
    lines += ["", f"最近 7 天新增：{r['recent_7d']['count']} 个 / {r['recent_7d']['bytes']} 字节",
              "  按日：" + ", ".join(f"{d} {n}" for d, n in r["recent_7d"]["by_day"].items()),
              "  按类：" + ", ".join(f"{c} {n}" for c, n in r["recent_7d"]["by_category"].items()),
              "", "最大的 20 个文件："]
    for f in r["largest_20"]:
        lines.append(f"  {f['bytes']:>10}  {f['updatedAt']}  {f['path']}")
    lines += ["", "安全清理候选（只列候选，须人工确认后另行执行）："]
    for c in r["candidates"]:
        lines.append(f"  [{c['rule']}] 候选 {c['count']} 个 / {c['bytes']} 字节")
        lines.append(f"    为什么安全：{c['why_safe']}；保留：{c['keep']}")
    rel = r["candidate_release"]
    lines += ["",
              f"候选合计预计释放 {rel['count']} 个文件 / {rel['bytes']} 字节，"
              f"释放后剩 {rel['remaining_files']} 个文件。"]
    if rel["still_over_crit_by"]:
        lines.append(f"释放后仍在 critical 线（{q['crit_line']}）之上，"
                     f"还需再清 {rel['still_over_crit_by']} 个才降到 critical 线以下；"
                     "下一类候选见 docs 说明（已过审任务的整目录归档迁出）。")
    else:
        lines.append("释放后可降到 critical 线以下。")
    return "\n".join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(description="共享区配额只读分析（干跑，无删除开关）")
    ap.add_argument("list_json", help="共享区清单 JSON 文件")
    ap.add_argument("--json", action="store_true", help="输出 JSON")
    ap.add_argument("--now", help="分析时间 ISO（缺省当前 UTC）")
    ap.add_argument("--keep-baselines", type=int, default=3)
    ap.add_argument("--shots-keep-days", type=int, default=7)
    ap.add_argument("--smoke-keep-days", type=int, default=7)
    args = ap.parse_args(argv)
    now = parse_time(args.now) or datetime.now(timezone.utc)
    try:
        files, fetched_at = load_files(args.list_json)
    except (OSError, ValueError) as e:
        print(f"错误：清单不可读或坏 JSON：{e}", file=sys.stderr)
        return 2
    r = analyze(files, now, args.keep_baselines, args.shots_keep_days, args.smoke_keep_days)
    if args.json:
        print(json.dumps(r, ensure_ascii=False, indent=1))
    else:
        print(render(r, fetched_at, now))
    return 0


if __name__ == "__main__":
    sys.exit(main())
