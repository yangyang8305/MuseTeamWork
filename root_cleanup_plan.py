#!/usr/bin/env python3
"""root_cleanup_plan.py — fleet-ws 根目录可删候选清理计划工具（总管侧）。

来源：任务 #859，口径承 #856 清单（fleet-ws 根 474 项、可删候选 301 项）。

只生成计划，默认 dry-run，绝不删除：
  - smoke-* 已过审旧件：文件名日期早于今天（UTC）的 smoke-* 文件；
    当天及以后的冒烟件保留（可能仍在评审/追溯）。
  - task-*/work-* 旧目录：按编号保留最近若干个（默认各 5 个），
    其余列为候选；删前仍须确认对应任务已结、无脚本按路径引用。
  - 过期 .b64 基线：console-v<N>.*.b64 / server-v<N>.*.b64 各保留
    最近 3 版，更旧的列为候选。
密钥类文件名、现行代码、文档、测试、其余文件一律不列候选。
每项候选给路径、类别、字节、依据。

用法：
  # 对现网只跑 dry-run（列 fleet-ws 根，令牌从文件读、绝不打印）
  root_cleanup_plan.py --fleet-ws --out plan.json
  # 离线：用已保存的 fleet-ws 根列表 JSON（[{name,type,size}, ...]）
  root_cleanup_plan.py --list-json fleet-root-list.json --out plan.json
  # 本地桩目录（测试用）
  root_cleanup_plan.py --local-dir /path/to/stub --out plan.json

删除（--apply）三重门，缺一拒绝：
  1. 必须显式给 --apply；
  2. 必须同时给 --confirm-apply DELETE-CANDIDATES；
  3. 现网（--fleet-ws）默认拒绝 --apply，须再加 --allow-live-apply
     才放行（本任务 #859 不对现网跑 --apply，只在本地桩目录测）。
--apply 只删计划里列出的根目录直接子项，不递归越界、不跟随符号链接
删目标（符号链接只删链接本身）。

令牌：--token-file 默认 ~/workspace/muse-fleet/fleet-ws-token.txt，
只读入请求头 x-fleet-token，绝不打印、不写入计划文件、不出现在报错里。
服务地址 --base-url 默认 http://100.126.115.63:8378（经 3130 组网代理；
本地回环地址不走代理，供桩服务测试）。
"""
import argparse
import datetime
import json
import os
import re
import shutil
import sys
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_BASE_URL = "http://100.126.115.63:8378"
DEFAULT_TOKEN_FILE = os.path.expanduser(
    "~/workspace/muse-fleet/fleet-ws-token.txt")
CONFIRM_PHRASE = "DELETE-CANDIDATES"

SECRET_RE = re.compile(
    r"(token|secret|credential|passwd|password|\.env|key\.txt|-key\b)",
    re.IGNORECASE)
BASELINE_RE = re.compile(r"^(console|server)-v(\d+)\..*\.b64$")
SMOKE_DATE_RE = re.compile(r"^smoke-(\d{8})")
TASK_DIR_RE = re.compile(r"^(task|work)-(\d+)$")


class CleanupError(Exception):
    """明确报错；消息里绝不含令牌值。"""


def read_token(token_file):
    try:
        with open(token_file, "r", encoding="utf-8") as f:
            token = f.read().strip()
    except OSError as ex:
        raise CleanupError(
            "token file not found or unreadable: %s (%s)"
            % (token_file, ex.strerror or ex))
    if not token:
        raise CleanupError("token file is empty: %s" % token_file)
    return token


def build_opener(base_url):
    host = urllib.parse.urlparse(base_url).hostname or ""
    if host in ("localhost", "127.0.0.1", "::1"):
        return urllib.request.build_opener()
    hp = os.environ.get("HTTPS_PROXY", "")
    host_part = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
    proxy = "http://%s:3130" % host_part if host_part else None
    return urllib.request.build_opener(
        urllib.request.ProxyHandler(
            {"http": proxy, "https": proxy} if proxy else {}))


def list_fleet_root(base_url, token_file):
    """列 fleet-ws 根目录，返回 [{name,type,size}, ...]。不打印令牌。"""
    token = read_token(token_file)
    opener = build_opener(base_url)
    url = base_url.rstrip("/") + "/list?" + urllib.parse.urlencode({"dir": ""})
    req = urllib.request.Request(url, headers={"x-fleet-token": token})
    try:
        with opener.open(req, timeout=60) as resp:
            body = resp.read()
    except urllib.error.HTTPError as ex:
        raise CleanupError(
            "GET /list failed: HTTP %s %s" % (ex.code, ex.reason))
    except urllib.error.URLError as ex:
        raise CleanupError(
            "GET /list failed: cannot reach fleet-ws at %s (%s)"
            % (base_url, ex.reason))
    try:
        entries = json.loads(body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        raise CleanupError("GET /list returned non-JSON body")
    return normalize_entries(entries)


def normalize_entries(entries):
    if isinstance(entries, dict):
        entries = entries.get("files") or entries.get("entries") or []
    out = []
    for e in entries:
        name = e.get("name") or e.get("path") or ""
        name = name.strip("/")
        if not name or "/" in name:
            continue  # 只看根目录直接子项
        size = e.get("size")
        if size is None:
            size = e.get("bytes")
        out.append({
            "name": name,
            "type": e.get("type") or "file",
            "size": int(size) if isinstance(size, (int, float)) else 0,
        })
    return out


def list_local_dir(path):
    if not os.path.isdir(path):
        raise CleanupError("local dir not found: %s" % path)
    out = []
    for name in sorted(os.listdir(path)):
        full = os.path.join(path, name)
        if os.path.isdir(full) and not os.path.islink(full):
            out.append({"name": name, "type": "dir", "size": 0})
        else:
            out.append({"name": name, "type": "file",
                        "size": os.path.getsize(full)})
    return out


def build_plan(entries, today=None, keep_versions=3, keep_task_dirs=5):
    """按规则生成清理计划（纯函数，不动任何文件）。

    today: 'YYYYMMDD'，smoke 日期早于此者为旧件；默认今天（UTC）。
    返回 dict：candidates 每项含 path/category/bytes/basis。
    """
    if today is None:
        today = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d")

    # 基线：每族保留最近 keep_versions 版
    baselines = {"console": [], "server": []}
    for e in entries:
        m = BASELINE_RE.match(e["name"])
        if m:
            baselines[m.group(1)].append((int(m.group(2)), e["name"]))
    keep_baseline = set()
    keep_baseline_versions = {}
    for family, items in baselines.items():
        versions = sorted({v for v, _ in items}, reverse=True)
        kept = versions[:keep_versions]
        keep_baseline_versions[family] = kept
        keep_baseline.update(n for v, n in items if v in kept)

    # task-*/work-* 目录：每族按编号保留最近 keep_task_dirs 个
    task_dirs = {"task": [], "work": []}
    for e in entries:
        m = TASK_DIR_RE.match(e["name"])
        if m and e["type"] == "dir":
            task_dirs[m.group(1)].append((int(m.group(2)), e["name"]))
    keep_dirs = set()
    for family, items in task_dirs.items():
        ranked = sorted(items, reverse=True)
        keep_dirs.update(n for _, n in ranked[:keep_task_dirs])

    candidates = []
    for e in sorted(entries, key=lambda x: x["name"]):
        name, size = e["name"], e["size"] or 0
        if SECRET_RE.search(name):
            continue  # 密钥类永不列候选（只按文件名判断，不读内容）
        m = BASELINE_RE.match(name)
        if m:
            if name not in keep_baseline:
                candidates.append({
                    "path": name,
                    "category": "expired-baseline",
                    "bytes": size,
                    "basis": "%s 基线 v%s，已超出保留最近 %d 版（保留 %s）"
                             % (m.group(1), m.group(2), keep_versions,
                                "/".join("v%d" % v for v in
                                         keep_baseline_versions[m.group(1)])),
                })
            continue
        if name.startswith("smoke-"):
            dm = SMOKE_DATE_RE.match(name)
            if dm and dm.group(1) < today:
                candidates.append({
                    "path": name,
                    "category": "smoke-old",
                    "bytes": size,
                    "basis": "冒烟件日期 %s 早于今天 %s，已过审旧件"
                             % (dm.group(1), today),
                })
            elif not dm:
                candidates.append({
                    "path": name,
                    "category": "smoke-old",
                    "bytes": size,
                    "basis": "无日期冒烟件，按已过审旧件列候选（删前确认）",
                })
            continue
        m = TASK_DIR_RE.match(name)
        if m and e["type"] == "dir":
            if name not in keep_dirs:
                candidates.append({
                    "path": name,
                    "category": "old-task-dir",
                    "bytes": size,
                    "basis": "%s 旧目录（每族保留最近 %d 个）；删前确认任务已结、"
                             "无脚本按路径引用" % (m.group(1), keep_task_dirs),
                })
            continue
        # 其余（现行代码/文档/测试/其他 .b64/未分类）不列候选

    by_category = {}
    for c in candidates:
        agg = by_category.setdefault(c["category"],
                                     {"count": 0, "bytes": 0})
        agg["count"] += 1
        agg["bytes"] += c["bytes"]

    return {
        "generated_at": datetime.datetime.now(
            datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "today": today,
        "keep_versions": keep_versions,
        "keep_task_dirs": keep_task_dirs,
        "keep_baseline_versions": {
            k: ["v%d" % v for v in vs]
            for k, vs in keep_baseline_versions.items()},
        "total_entries": len(entries),
        "candidate_count": len(candidates),
        "candidate_bytes": sum(c["bytes"] for c in candidates),
        "by_category": by_category,
        "candidates": candidates,
    }


def apply_local(local_dir, plan):
    """只删本地桩目录里计划列出的直接子项；返回已删路径列表。"""
    root = os.path.realpath(local_dir)
    deleted = []
    for c in plan["candidates"]:
        name = c["path"]
        if "/" in name or name in ("", ".", ".."):
            raise CleanupError("refusing unsafe candidate path: %r" % name)
        full = os.path.join(root, name)
        if os.path.dirname(os.path.realpath(full)) != root \
                and not os.path.islink(full):
            raise CleanupError("refusing candidate outside root: %r" % name)
        if os.path.islink(full) or os.path.isfile(full):
            os.unlink(full)
        elif os.path.isdir(full):
            shutil.rmtree(full)
        else:
            continue
        deleted.append(name)
    return deleted


def apply_fleet(base_url, token_file, plan):
    """现网删除：仅在 --allow-live-apply 显式放行后才走到这里。"""
    token = read_token(token_file)
    opener = build_opener(base_url)
    deleted = []
    for c in plan["candidates"]:
        name = c["path"]
        if "/" in name:
            raise CleanupError("refusing unsafe candidate path: %r" % name)
        url = (base_url.rstrip("/") + "/files/"
               + urllib.parse.quote(name, safe=""))
        req = urllib.request.Request(
            url, headers={"x-fleet-token": token}, method="DELETE")
        try:
            with opener.open(req, timeout=60) as resp:
                resp.read()
        except urllib.error.HTTPError as ex:
            raise CleanupError(
                "DELETE %s failed: HTTP %s %s" % (name, ex.code, ex.reason))
        except urllib.error.URLError as ex:
            raise CleanupError(
                "DELETE %s failed: cannot reach fleet-ws (%s)"
                % (name, ex.reason))
        deleted.append(name)
    return deleted


def main(argv=None):
    ap = argparse.ArgumentParser(
        description="fleet-ws 根目录可删候选清理计划（默认 dry-run，只出计划）")
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--fleet-ws", action="store_true",
                     help="列现网 fleet-ws 根目录")
    src.add_argument("--list-json", metavar="PATH",
                     help="已保存的根列表 JSON 文件")
    src.add_argument("--local-dir", metavar="PATH",
                     help="本地桩目录（测试用）")
    ap.add_argument("--base-url", default=DEFAULT_BASE_URL)
    ap.add_argument("--token-file", default=DEFAULT_TOKEN_FILE)
    ap.add_argument("--out", default="root-cleanup-plan.json",
                    help="计划文件输出路径（默认 root-cleanup-plan.json）")
    ap.add_argument("--today", metavar="YYYYMMDD",
                    help="smoke 旧件截止日（默认今天 UTC）")
    ap.add_argument("--keep-versions", type=int, default=3,
                    help="console/server 基线各保留最近几版（默认 3）")
    ap.add_argument("--keep-task-dirs", type=int, default=5,
                    help="task-*/work-* 各保留最近几个目录（默认 5）")
    ap.add_argument("--apply", action="store_true",
                    help="真的删除候选（默认 dry-run 只出计划）")
    ap.add_argument("--confirm-apply", metavar="PHRASE",
                    help="--apply 时必须为 %s" % CONFIRM_PHRASE)
    ap.add_argument("--allow-live-apply", action="store_true",
                    help="放行对现网 fleet-ws 的 --apply（默认拒绝）")
    args = ap.parse_args(argv)

    try:
        if args.apply and args.confirm_apply != CONFIRM_PHRASE:
            raise CleanupError(
                "--apply refused: missing confirmation "
                "(--confirm-apply %s required); nothing deleted"
                % CONFIRM_PHRASE)
        if args.apply and args.fleet_ws and not args.allow_live_apply:
            raise CleanupError(
                "--apply refused on live fleet-ws without "
                "--allow-live-apply; nothing deleted")
        if args.apply and args.list_json:
            raise CleanupError(
                "--apply refused with --list-json (offline list cannot "
                "delete); nothing deleted")

        if args.fleet_ws:
            entries = list_fleet_root(args.base_url, args.token_file)
            source = "fleet-ws"
        elif args.list_json:
            with open(args.list_json, "r", encoding="utf-8") as f:
                entries = normalize_entries(json.load(f))
            source = "list-json"
        else:
            entries = list_local_dir(args.local_dir)
            source = "local-dir"

        plan = build_plan(entries, today=args.today,
                          keep_versions=args.keep_versions,
                          keep_task_dirs=args.keep_task_dirs)
        plan["source"] = source
        plan["dry_run"] = not args.apply

        deleted = []
        if args.apply:
            if args.local_dir:
                deleted = apply_local(args.local_dir, plan)
            else:
                deleted = apply_fleet(args.base_url, args.token_file, plan)
            plan["deleted"] = deleted

        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(plan, f, ensure_ascii=False, indent=2)
            f.write("\n")
    except CleanupError as ex:
        print("error: %s" % ex, file=sys.stderr)
        return 2
    except OSError as ex:
        print("error: %s" % ex, file=sys.stderr)
        return 2

    mode = "APPLY" if args.apply else "dry-run"
    print("%s: %d entries, %d candidates (%d bytes) -> %s"
          % (mode, plan["total_entries"], plan["candidate_count"],
             plan["candidate_bytes"], args.out))
    for cat in sorted(plan["by_category"]):
        agg = plan["by_category"][cat]
        print("  %s: %d items, %d bytes" % (cat, agg["count"], agg["bytes"]))
    if args.apply:
        print("deleted: %d items" % len(deleted))
    else:
        print("nothing deleted (dry-run)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
