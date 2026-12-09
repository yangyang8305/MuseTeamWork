#!/usr/bin/env python3
"""mirror_sync.py - 同步仓库本地 tests/ 与 GhostBus 中转共享区 tests/ 镜像。

背景（任务 #612）：#611 定性发现共享区 tests/ 镜像是 55 文件的旧快照，
仓库 tests/ 已是 208 文件，两处不同步。本脚本跑在总管机上，只用 Python
标准库，比对两处 tests/ 清单并给出同步方案。

清单口径（重要）：
- 仓库清单：tests/<名> -> 文件字节的 sha256（repo-tests-manifest.json）。
- 共享区清单：workspace_list_files 的条目，sha256 是“所存文本”的哈希。
  非 .b64 的原始文本文件：所存文本即文件内容，sha 可与仓库直接比对。
  以 .b64 结尾的条目：所存文本是 base64，列表 sha 是 base64 文本的哈希，
  与文件字节 sha 不可直接比对；只有当列表 sha 恰好等于仓库 sha 时才能
  认定内容相同（该条目实际存的是原始文本，见 fleet_file.py #453），
  否则记为 unverified（须取回解码才能定性），绝不直接算成 modified。
- 镜像路径归一化：去掉一层 .b64 后缀再比对（tests/x.b64 对应仓库 tests/x）。
  同一归一化路径既有原始文本条目又有 .b64 条目时算冲突，优先用原始文本
  条目比对，并在报告里告警。

用法：
  # 只比对、只报告（默认就是 dry-run，什么都不写）：
  python3 mirror_sync.py --repo-manifest repo-tests-manifest.json \
      --mirror-listing mirror-listing.json
  python3 mirror_sync.py --repo-dir /path/to/repo --mirror-listing mirror.json
  # 不带 --mirror-listing 时实时从共享区读清单（workspace_list_files，
  # 带重试；凭证见下）。
  # 同步写入（只写 tests/，新增与修改；缺失默认不动）：
  python3 mirror_sync.py --repo-dir /path/to/repo --apply
  # 缺失文件也要删：须再加 --prune --yes（两次显式确认），否则拒绝。
  python3 mirror_sync.py --repo-dir /path/to/repo --apply --prune --yes
  # 对 unverified 的 .b64 条目取回解码、逐项定性为相同或修改：
  python3 mirror_sync.py --repo-manifest ... --mirror-listing ... --verify-fetch

退出码：0 正常；1 运行期失败（清单读失败、写失败等）；2 用法错误
（--apply 缺 --repo-dir、--prune 缺 --yes、--dry-run 与 --apply 同用等）。
开发时绝不在真实镜像上跑 --apply（同步由总管验收后亲自跑）。

tests/README.md 合并（任务 #653，选方案 a 合并，不选方案 b 跳过）：
  --apply 写 tests/README.md（MERGE_APPEND_FILES 白名单内的追加式日志
  文件）时不直接覆盖：以共享区现行版本为基线，把仓库侧多出的
  chronological log 行追加合并后写回（行级并集：共享区行全部保留、顺序
  不变，仓库侧新增行按仓库内顺序追加到末尾）。共享区侧独有的行保留，
  仓库侧新增行合入，两边记录都不丢。取回失败或共享区版本非 UTF-8 时退
  回直接覆盖（旧行为）。只改写入这一步，不改比对计数与报告口径。
  任务 #668：新增行在仓库文本中前面的空行分隔符一并带上（空行不单独
  判重，只看追加点末尾是否已有空行），其余口径不变。
  任务 #684：同轮次前缀判重（方案 a）：行首为“YYYY-MM-DD HH:MM 轮：”
  的日志行按轮次前缀判重——共享区已有同前缀行时用新行原地替换旧行
  （并清掉同前缀的其他重复行），而不是追加；不同轮次仍各保留一条。
  空行分隔符行为（#668）不变。

哈希缓存（任务 #790，性能优化）：
  每次 --apply 都对全部文件重读重算 sha256，仓库越大越慢。scan_repo_dir
  现在可用 --hash-cache（默认 <repo 根>/.mirror_sync_cache.json）缓存未
  变文件的哈希：键为（路径、字节数、mtime_ns），命中时只 stat 不读盘；
  字节数或 mtime_ns 变了就重读重算，缓存随即更新。缓存文件在仓库根、
  tests/ 之外，绝不进入同步清单；损坏或版本不对时丢弃重建，等价于
  全量重算。--no-hash-cache 可强制全量重算。注意：与 make 同款取舍——
  内容变了但字节数与 mtime_ns 都被刻意还原时会命中旧哈希；正常写入
  一定会改 mtime_ns，所以日常同步不受影响。只改校验的读盘/哈希环节，
  不改比对、合并与写入结果（见 tests/test_mirror_sync_perf_790.py）。

共享区访问（实时模式）：经 GhostBus MCP，凭证从环境变量或文件读：
  BUS_KEY / BUS_KEY_FILE（默认 ./relay-key.txt），
  BUS_TOKEN / BUS_TOKEN_FILE（默认 ./chovy-agent-token.txt），
  --agent（默认取 BUS_AGENT，否则为 chovy）。
  代理：HTTPS_PROXY 的主机名、端口改成 3130（fleet tunnel 代理）。
"""
import argparse
import base64
import binascii
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

TESTS_PREFIX = "tests/"
B64_SUFFIX = ".b64"

# 哈希缓存（任务 #790）：缓存文件格式版本，变了就丢弃重建。
HASH_CACHE_VERSION = 1
HASH_CACHE_FILENAME = ".mirror_sync_cache.json"

# 追加式日志文件的合并白名单（任务 #653，方案 a）：--apply 写这些文件时
# 不直接覆盖，而是以共享区现行版本为基线合并（见 merge_append_log）。
MERGE_APPEND_FILES = frozenset({"tests/README.md"})


# 轮次前缀（任务 #684）：日志行行首形如“2026-12-09 06:49 轮：”。
_ROUND_PREFIX_RE = re.compile(r"^(\d{4}-\d{2}-\d{2} \d{2}:\d{2} 轮：)")


def _round_prefix(line):
    """取行首的轮次前缀（形如“2026-12-09 06:49 轮：”），没有则返回 None。"""
    match = _ROUND_PREFIX_RE.match(line)
    return match.group(1) if match else None


def merge_append_log(mirror_text, repo_text):
    """合并追加式日志文件：共享区版本为基线，追加仓库侧多出的行。

    逐行精确比对：共享区的行全部保留（顺序不变）；仓库侧不在共享区里的
    行按仓库内顺序追加到末尾，同一行在仓库里出现多次也只追加一次。
    空行分隔符（任务 #668）：仓库侧新增行在仓库文本中紧邻其前的连续空行
    是该行的分隔符，追加该行时一并带上，每条新增日志前的空行只追加一次。
    空行本身不单独参与行级并集：各处的空行都相同，全局集合判重会把分隔
    符当成“已在共享区”丢掉（真实 tests/README.md 的缺陷：镜像里已有空行，
    两行日志前的空行分隔符被判重未合入）。分隔符是否重复只看追加点：
    合并结果末尾已有空行时分隔符已在位，不再重复追加。
    同轮次前缀判重（任务 #684，方案 a）：行首为“YYYY-MM-DD HH:MM 轮：”
    的日志行按轮次前缀判重——共享区已有同前缀的行时，用新行原地替换旧
    行而不是追加；若共享区里同前缀的行已有重复（短版与长版并存），替换
    时一并清掉同前缀的其他行，合并后该轮次只剩一条。仓库行与共享区同
    前缀行完全相同时也一样：保留该行，清掉同前缀的其他重复行。不同轮次
    的行仍各保留一条；无轮次前缀的行仍按精确比对判重。空行分隔符行为
    （#668）不变。
    末尾换行：任一侧以换行结尾则合并结果以换行结尾。
    只做行级并集：仓库侧删掉的行会从共享区基线里“复活”，这是追加式
    日志不丢记录的本意，不要用它表达有意的行删除。
    """
    mirror_lines = mirror_text.splitlines()
    repo_lines = repo_text.splitlines()
    seen = set(mirror_lines)
    merged = list(mirror_lines)
    for i, line in enumerate(repo_lines):
        if line == "":
            # 空行只作其后新增行的分隔符，不单独追加（见 docstring）。
            continue
        prefix = _round_prefix(line)
        if prefix is not None:
            # 同轮次前缀判重：共享区已有同前缀行时原地替换，不追加。
            same = [k for k, old in enumerate(merged)
                    if _round_prefix(old) == prefix]
            if same:
                if line in [merged[k] for k in same]:
                    # 仓库行已是合并结果里的同前缀行：保留它，清掉同前缀
                    # 的其他重复行（修复已存在的短版/长版并存）。
                    keep = same[[merged[k] for k in same].index(line)]
                    for k in reversed(same):
                        if k != keep:
                            seen.discard(merged[k])
                            del merged[k]
                    continue
                # 新行替换旧行：替换首个同前缀行，清掉其余同前缀行。
                first = same[0]
                seen.discard(merged[first])
                merged[first] = line
                for k in reversed(same[1:]):
                    seen.discard(merged[k])
                    del merged[k]
                seen.add(line)
                continue
        if line in seen:
            continue
        seen.add(line)
        # 该行在仓库文本中紧邻其前的连续空行是它的分隔符，一并带上；
        # 合并结果末尾已有空行时分隔符已在位，不再重复追加。
        j = i - 1
        sep = 0
        while j >= 0 and repo_lines[j] == "":
            sep += 1
            j -= 1
        if sep:
            trailing = 0
            while trailing < len(merged) and merged[-1 - trailing] == "":
                trailing += 1
            merged.extend([""] * max(0, sep - trailing))
        merged.append(line)
    text = "\n".join(merged)
    if merged and (mirror_text.endswith("\n") or repo_text.endswith("\n")):
        text += "\n"
    return text


BASE = "http://100.126.115.63:8377"


class MirrorSyncError(Exception):
    """可向用户报告的同步错误（清单损坏、读失败、用法错误等）。"""


# ---------------------------------------------------------------- 清单加载

def load_manifest(path):
    """读一份清单 JSON，返回 {归一化前路径: {"bytes": int, "sha256": str}}。

    清单格式：{"count": N, "files": [{"path", "bytes", "sha256"}]}。
    缺字段、JSON 损坏、files 不是列表时抛 MirrorSyncError。
    """
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError) as e:
        raise MirrorSyncError(f"清单读失败 {path}: {e}")
    if not isinstance(data, dict) or not isinstance(data.get("files"), list):
        raise MirrorSyncError(f"清单格式错误 {path}：需要 {{\"files\": [...]}}")
    out = {}
    for entry in data["files"]:
        if not isinstance(entry, dict):
            raise MirrorSyncError(f"清单格式错误 {path}：条目不是对象：{entry!r}")
        p = entry.get("path")
        sha = entry.get("sha256")
        if not isinstance(p, str) or not p or not isinstance(sha, str) or not sha:
            raise MirrorSyncError(f"清单格式错误 {path}：条目缺 path/sha256：{entry!r}")
        out[p] = {"bytes": entry.get("bytes"), "sha256": sha}
    return out


def load_hash_cache(path):
    """读哈希缓存文件，返回 {相对路径: {"bytes", "mtime_ns", "sha256"}}。

    文件不存在、JSON 损坏、格式不对时返回 {}（调用方等价于全量重算）。
    缓存纯属性能手段，读失败绝不影响同步正确性。
    """
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return {}
    if not isinstance(data, dict) or data.get("version") != HASH_CACHE_VERSION:
        return {}
    files = data.get("files")
    if not isinstance(files, dict):
        return {}
    out = {}
    for p, rec in files.items():
        if (isinstance(p, str) and isinstance(rec, dict)
                and isinstance(rec.get("sha256"), str)
                and isinstance(rec.get("bytes"), int)
                and isinstance(rec.get("mtime_ns"), int)):
            out[p] = {"bytes": rec["bytes"], "mtime_ns": rec["mtime_ns"],
                      "sha256": rec["sha256"]}
    return out


def save_hash_cache(path, entries):
    """原子写哈希缓存（先写临时文件再 os.replace）。写失败静默忽略：
    缓存丢了下次全量重算即可，绝不能让同步因缓存写失败而失败。"""
    try:
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"version": HASH_CACHE_VERSION, "files": entries}, f)
        os.replace(tmp, path)
    except OSError:
        pass


def scan_repo_dir(repo_root, cache_path=None):
    """扫描 <repo_root>/tests，返回 {tests/<相对路径>: {"bytes", "sha256"}}。

    cache_path 给出时（任务 #790）：用（字节数、mtime_ns）命中缓存，未变
    文件跳过读盘与哈希；变了的文件重读重算并更新缓存，扫完后原子写回。
    cache_path 为空时行为与旧版完全一致（全量读盘重算，不碰缓存文件）。
    """
    tests_dir = os.path.join(repo_root, TESTS_PREFIX.rstrip("/"))
    if not os.path.isdir(tests_dir):
        raise MirrorSyncError(f"仓库 tests/ 目录不存在：{tests_dir}")
    cache = load_hash_cache(cache_path) if cache_path else {}
    new_cache = {}
    dirty = False  # 只有新增/更新/删除了条目才写回；全命中时跳过写盘。
    out = {}
    for dirpath, dirnames, filenames in os.walk(tests_dir):
        dirnames.sort()
        for name in sorted(filenames):
            full = os.path.join(dirpath, name)
            rel = os.path.relpath(full, repo_root).replace(os.sep, "/")
            try:
                st = os.stat(full)
            except OSError:
                st = None
            hit = None
            if st is not None and cache_path:
                rec = cache.get(rel)
                if (rec is not None and rec["bytes"] == st.st_size
                        and rec["mtime_ns"] == st.st_mtime_ns):
                    hit = rec
            if hit is not None:
                out[rel] = {"bytes": hit["bytes"], "sha256": hit["sha256"]}
                new_cache[rel] = hit
                continue
            with open(full, "rb") as f:
                data = f.read()
            sha = hashlib.sha256(data).hexdigest()
            out[rel] = {"bytes": len(data), "sha256": sha}
            if cache_path and st is not None:
                new_cache[rel] = {"bytes": st.st_size,
                                  "mtime_ns": st.st_mtime_ns, "sha256": sha}
                dirty = True
    if cache_path and (dirty or len(new_cache) != len(cache)):
        save_hash_cache(cache_path, new_cache)
    return out


def read_repo_file(repo_root, rel_path):
    """读仓库里 tests/<名> 的原始字节（--apply 写共享区时用）。"""
    full = os.path.join(repo_root, rel_path.replace("/", os.sep))
    with open(full, "rb") as f:
        return f.read()


# ---------------------------------------------------------------- 归一化与比对

def normalize_mirror_entries(mirror_map):
    """归一化共享区 tests/ 条目。

    只保留 tests/ 下的条目；去掉一层 .b64 后缀后按路径归并。
    返回 (normalized, collisions, ignored_outside)：
    - normalized: {tests/<名>: {"path": 原始共享区路径, "bytes", "sha256",
      "stored_b64": bool}}（stored_b64 表示原始路径以 .b64 结尾）
    - collisions: [(归一化路径, 原始条目路径, 后来的原始条目路径)]，
      冲突时优先保留原始文本条目（非 .b64），并在报告里告警。
    - ignored_outside: tests/ 之外的条目数。
    """
    normalized = {}
    collisions = []
    ignored_outside = 0
    for path in sorted(mirror_map):
        if not path.startswith(TESTS_PREFIX):
            ignored_outside += 1
            continue
        entry = mirror_map[path]
        stored_b64 = path.endswith(B64_SUFFIX)
        norm = path[:-len(B64_SUFFIX)] if stored_b64 else path
        rec = {"path": path, "bytes": entry.get("bytes"),
               "sha256": entry["sha256"], "stored_b64": stored_b64}
        if norm in normalized:
            prev = normalized[norm]
            collisions.append((norm, prev["path"], path))
            if prev["stored_b64"] and not stored_b64:
                normalized[norm] = rec  # 原始文本条目优先
            # 否则保留已有的（原始文本优先；两个都是 .b64 时保留排序靠前的）
        else:
            normalized[norm] = rec
    return normalized, collisions, ignored_outside


class DiffResult:
    """比对结果：added/modified/missing/unverifiable/unchanged + 冲突告警。"""

    def __init__(self, added, modified, missing, unverified, unchanged,
                 collisions, ignored_outside, mirror_entries=None):
        self.added = added                # 仓库有、镜像无
        self.modified = modified          # 同名、原始文本 sha 不同（确为修改）
        self.missing = missing            # 镜像有、仓库无（只列出，不删除）
        self.unverified = unverified      # 同名、.b64 存放且列表 sha 不同
        self.unchanged = unchanged        # 同名、sha 相同
        self.collisions = collisions      # 同一归一化路径原始文本+.b64 并存
        self.ignored_outside = ignored_outside  # 清单里 tests/ 之外的条目数
        # 归一化后的镜像条目 {tests/<名>: {"path": 原始共享区路径, ...}}，
        # verify_unverified 取回时用原始共享区路径（含 .b64 后缀）。
        self.mirror_entries = mirror_entries or {}

    @property
    def counts(self):
        return {"added": len(self.added), "modified": len(self.modified),
                "missing": len(self.missing),
                "unverified": len(self.unverified),
                "unchanged": len(self.unchanged),
                "collisions": len(self.collisions)}


def diff_manifests(repo_map, mirror_map):
    """比对仓库清单与共享区清单（mirror_map 为 load_manifest 的原始返回）。"""
    normalized, collisions, ignored_outside = normalize_mirror_entries(mirror_map)
    added, modified, missing, unverified, unchanged = [], [], [], [], []
    for path in sorted(repo_map):
        if path not in normalized:
            added.append(path)
            continue
        m = normalized[path]
        if repo_map[path]["sha256"] == m["sha256"]:
            unchanged.append(path)
        elif m["stored_b64"]:
            # .b64 存放：列表 sha 是 base64 文本的哈希，无法直接断定内容
            # 是否相同，记为 unverified，不算 modified。
            unverified.append(path)
        else:
            modified.append(path)
    for path in sorted(normalized):
        if path not in repo_map:
            missing.append(path)
    return DiffResult(added, modified, missing, unverified, unchanged,
                      collisions, ignored_outside, normalized)


def verify_unverified(diff, repo_map, fetch_fn):
    """取回解码 unverified 的 .b64 条目，逐项定性为相同或修改。

    fetch_fn(共享区路径) -> 解码后的文件字节；取回/解码失败时抛异常，
    该项保留在 unverified 并记下错误。返回 (resolved_unchanged,
    resolved_modified, still_unverified, errors)，其中 errors 为
    {归一化路径: 错误信息}；同时就地更新 diff 的三个列表。
    """
    resolved_unchanged, resolved_modified, still = [], [], []
    errors = {}
    for path in list(diff.unverified):
        # 取回用原始共享区路径（含 .b64 后缀），不是归一化路径。
        stored_path = diff.mirror_entries.get(path, {}).get("path", path)
        try:
            data = fetch_fn(stored_path)
        except Exception as e:  # noqa: BLE001 - 取回失败即保留未核实
            still.append(path)
            errors[path] = str(e)
            continue
        if hashlib.sha256(data).hexdigest() == repo_map[path]["sha256"]:
            resolved_unchanged.append(path)
        else:
            resolved_modified.append(path)
    diff.unverified = still
    diff.unchanged = sorted(diff.unchanged + resolved_unchanged)
    diff.modified = sorted(diff.modified + resolved_modified)
    return resolved_unchanged, resolved_modified, still, errors


# ---------------------------------------------------------------- 报告

def render_report(diff, repo_total, mirror_total):
    """dry-run 报告文本：计数在先，逐项列出。"""
    c = diff.counts
    lines = [
        "mirror_sync dry-run 报告",
        f"仓库 tests/ 文件：{repo_total} 个；"
        f"共享区 tests/ 条目：{mirror_total} 个（归一化后"
        f" {len(diff.unchanged) + len(diff.modified) + len(diff.unverified) + len(diff.missing)} 个）",
        f"新增（仓库有、镜像无）：{c['added']} 个",
        f"修改（同名、原始文本 sha 不同）：{c['modified']} 个",
        f"缺失（镜像有、仓库无，只列出、不删除）：{c['missing']} 个",
        f"未核实（.b64 存放、列表 sha 不同，须取回解码才能定性）：{c['unverified']} 个",
        f"相同：{c['unchanged']} 个",
    ]
    if diff.collisions:
        lines.append(f"冲突告警（同一文件原始文本与 .b64 并存，已优先用原始文本比对）：{len(diff.collisions)} 处")
        for norm, first, second in diff.collisions:
            lines.append(f"  冲突：{norm}（并存 {first} 与 {second}）")
    for label, items in (("新增", diff.added), ("修改", diff.modified),
                         ("缺失", diff.missing), ("未核实", diff.unverified)):
        if items:
            lines.append(f"{label}：")
            lines.extend(f"  {p}" for p in items)
    if diff.ignored_outside:
        lines.append(f"（清单里 tests/ 之外的 {diff.ignored_outside} 个条目不在比对范围）")
    return "\n".join(lines) + "\n"


# ---------------------------------------------------------------- 同步写入

class ApplyResult:
    def __init__(self):
        self.written = []   # [(共享区路径, 字节数)]
        self.deleted = []   # [共享区路径]
        self.skipped = []   # [(共享区路径, 原因)]
        self.errors = []    # [(共享区路径, 错误信息)]
        self.merged = []    # [共享区路径]（合并写入的追加式日志文件，任务 #653）


def _check_tests_path(path):
    if not path.startswith(TESTS_PREFIX) or path == TESTS_PREFIX:
        raise MirrorSyncError(f"拒绝操作 tests/ 之外的路径：{path}")


def _stored_path(diff, path):
    """归一化路径在共享区的实际存储路径（.b64 条目带 .b64 后缀）。

    归一化表 normalized 里本来就存着原始路径（``path`` 字段）：原始文本
    条目与归一化路径相同，.b64 条目为归一化路径加 ``.b64``。删除与先删
    后写都必须用这个实际路径，否则中转报 file not found（任务 #616）。
    """
    return diff.mirror_entries.get(path, {}).get("path", path)


def apply_diff(diff, repo_root, put_fn, delete_fn, prune=False, confirm=False,
               fetch_fn=None):
    """执行同步写入。只返回结果对象，不直接碰网络/磁盘以外的东西。

    - 新增：读仓库文件字节，经 put_fn(共享区路径, 字节) 写入。
    - 修改：先删后写——先经 delete_fn 删实际存储路径（.b64 条目删
      ``.b64`` 路径），再 put 写入，绕开 workspace_put_file 拒異内容
      覆盖的守门（任务 #616）；删失败不中断，仍尝试 put，put 失败才记
      错误（删失败而 put 成功，说明旧条目本就不存在或已被清掉）。
      --verify-fetch 重定性为修改的 .b64 条目同样走这条路：删 .b64
      后以仓库原文写回归一化路径。
    - 追加式日志文件（任务 #653，MERGE_APPEND_FILES 白名单，如
      tests/README.md）：修改时不直接覆盖；经 fetch_fn（取回共享区现行
      内容字节，.b64 条目取实际存储路径）取回后以共享区版本为基线做
      merge_append_log 合并再写回，记入 result.merged。fetch_fn 为空、
      取回失败或共享区版本非 UTF-8 时退回直接覆盖（旧行为）。
    - 缺失：默认不动；prune 且 confirm 时才经 delete_fn 删实际存储
      路径（不是归一化路径）。
    - put_fn/delete_fn/fetch_fn 由调用方提供（真实模式走 MCP，测试用 mock）。
    - 非 UTF-8 文件拒绝写入并记入 skipped（workspace_put_file 只收文本）。
    """
    result = ApplyResult()
    if prune and not confirm:
        raise MirrorSyncError("--prune 删除缺失文件须显式确认：请再加 --yes")
    modified_set = set(diff.modified)
    for path in diff.added + diff.modified:
        _check_tests_path(path)
        try:
            data = read_repo_file(repo_root, path)
        except OSError as e:
            result.errors.append((path, f"仓库文件读失败：{e}"))
            continue
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            result.skipped.append((path, "非 UTF-8 文本，workspace_put_file 只收文本，未写入"))
            continue
        merged_here = False
        if path in modified_set and path in MERGE_APPEND_FILES and fetch_fn is not None:
            mirror_text = None
            try:
                mirror_bytes = fetch_fn(_stored_path(diff, path))
                mirror_text = mirror_bytes.decode("utf-8")
            except Exception:  # noqa: BLE001 - 取回/解码失败退回直接覆盖
                mirror_text = None
            if mirror_text is not None:
                text = merge_append_log(mirror_text, text)
                merged_here = True
        if path in modified_set:
            # 先删后写：删实际存储路径，删失败也不中断（下面 put 会定性）。
            try:
                delete_fn(_stored_path(diff, path))
            except Exception:  # noqa: BLE001 - 删失败仍尝试写
                pass
        try:
            put_fn(path, text)
        except Exception as e:  # noqa: BLE001 - 单个写失败不中断其余
            result.errors.append((path, f"写入失败：{e}"))
            continue
        if merged_here:
            result.merged.append(path)
        result.written.append((path, len(text.encode("utf-8"))))
    if prune:
        for path in diff.missing:
            _check_tests_path(path)
            stored = _stored_path(diff, path)
            try:
                delete_fn(stored)
            except Exception as e:  # noqa: BLE001 - 单个删失败不中断其余
                result.errors.append((path, f"删除失败：{e}"))
                continue
            result.deleted.append(stored)
    return result


# ---------------------------------------------------------------- 共享区 MCP 访问（实时模式）

def _read_secret(env_name, file_env, default_file):
    v = os.environ.get(env_name)
    if v:
        return v.strip()
    path = os.environ.get(file_env, default_file)
    with open(path, encoding="utf-8") as f:
        return f.read().strip()


def _proxy_opener():
    hp = os.environ.get("HTTPS_PROXY", "")
    _host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
    proxy = "http://%s:3130" % _host if _host else None
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({"http": proxy, "https": proxy}
                                    if proxy else {}))


def mcp_call(name, args, timeout=120, retries=3):
    """调 GhostBus MCP tools/call，失败重试（fleet_file.py 的带重试读法）。"""
    key = _read_secret("BUS_KEY", "BUS_KEY_FILE", "relay-key.txt")
    token = _read_secret("BUS_TOKEN", "BUS_TOKEN_FILE", "chovy-agent-token.txt")
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": args}}).encode()
    req = urllib.request.Request(
        BASE + "/mcp", data=body,
        headers={"Content-Type": "application/json",
                 "Accept": "application/json, text/event-stream",
                 "x-bus-key": key, "x-agent-token": token})
    last_error = None
    for attempt in range(retries):
        try:
            with _proxy_opener().open(req, timeout=timeout) as r:
                payload = json.loads(r.read().decode())
            return json.loads(payload["result"]["content"][0]["text"])
        except Exception as e:  # noqa: BLE001 - 重试后仍失败才报错
            last_error = e
            if attempt + 1 < retries:
                time.sleep(2 * (attempt + 1))
    raise MirrorSyncError(f"MCP 调用 {name} 失败（已重试 {retries} 次）：{last_error}")


def fetch_mirror_listing(agent, token):
    """实时读共享区清单（workspace_list_files），失败抛 MirrorSyncError。"""
    try:
        listed = mcp_call("workspace_list_files",
                          {"agent": agent, "token": token})
    except MirrorSyncError:
        raise
    except Exception as e:  # noqa: BLE001 - 统一成同步错误
        raise MirrorSyncError(f"共享区清单读失败：{e}")
    if not isinstance(listed, dict) or not isinstance(listed.get("files"), list):
        raise MirrorSyncError(f"共享区清单格式错误：{str(listed)[:300]}")
    out = {}
    for entry in listed["files"]:
        if isinstance(entry, dict) and entry.get("path") and entry.get("sha256"):
            out[entry["path"]] = {"bytes": entry.get("bytes"),
                                  "sha256": entry["sha256"]}
    return out


def fetch_mirror_file_bytes(agent, token, shared_path):
    """取回共享区文件并解码为字节（--verify-fetch 用）。"""
    got = mcp_call("workspace_get_file",
                   {"agent": agent, "token": token, "path": shared_path})
    text = (got.get("text") or got.get("content") or "") if isinstance(got, dict) else ""
    if not text:
        raise MirrorSyncError(f"共享区文件取回为空：{shared_path}")
    if shared_path.endswith(B64_SUFFIX):
        try:
            return base64.b64decode("".join(text.split()), validate=True)
        except (ValueError, binascii.Error):
            # .b64 名存原始文本（fleet_file.py #453）：按原文返回。
            return text.encode("utf-8")
    return text.encode("utf-8")


def put_mirror_file(agent, token, shared_path, text):
    _check_tests_path(shared_path)
    mcp_call("workspace_put_file",
             {"agent": agent, "token": token, "path": shared_path, "text": text})


def delete_mirror_file(agent, token, shared_path):
    _check_tests_path(shared_path)
    mcp_call("workspace_delete_file",
             {"agent": agent, "token": token, "path": shared_path})


# ---------------------------------------------------------------- 命令行

def build_parser():
    p = argparse.ArgumentParser(
        description="比对仓库 tests/ 与共享区 tests/ 镜像（默认 dry-run，只报告不写）。")
    p.add_argument("--repo-manifest", help="仓库 tests/ 清单 JSON 文件")
    p.add_argument("--repo-dir", help="仓库根目录（扫描其 tests/；--apply 必需）")
    p.add_argument("--mirror-listing", help="共享区清单 JSON 文件（不给则实时读共享区）")
    p.add_argument("--agent", default=os.environ.get("BUS_AGENT", "chovy"),
                   help="共享区操作用的成员名（默认 BUS_AGENT 或 chovy）")
    p.add_argument("--dry-run", action="store_true", help="只报告（默认行为）")
    p.add_argument("--apply", action="store_true", help="写入共享区：新增与修改")
    p.add_argument("--prune", action="store_true", help="同时删除缺失文件（须配 --yes）")
    p.add_argument("--yes", action="store_true", help="显式确认 --prune 删除")
    p.add_argument("--verify-fetch", action="store_true",
                   help="取回解码 unverified 的 .b64 条目再定性")
    p.add_argument("--hash-cache", default=None,
                   help="哈希缓存文件路径（任务 #790，默认 <repo 根>/.mirror_sync_cache.json）")
    p.add_argument("--no-hash-cache", action="store_true",
                   help="禁用哈希缓存，每次全量读盘重算（任务 #790）")
    return p


def main(argv=None):
    args = build_parser().parse_args(argv)
    if args.dry_run and args.apply:
        print("用法错误：--dry-run 与 --apply 不能同用", file=sys.stderr)
        return 2
    if args.apply and not args.repo_dir:
        print("用法错误：--apply 需要 --repo-dir（要读仓库文件字节写入）", file=sys.stderr)
        return 2
    if args.prune and not args.apply:
        print("用法错误：--prune 只在 --apply 时有意义", file=sys.stderr)
        return 2
    if args.prune and not args.yes:
        print("用法错误：--prune 删除缺失文件须显式确认，请再加 --yes", file=sys.stderr)
        return 2
    if not args.repo_manifest and not args.repo_dir:
        print("用法错误：须给 --repo-manifest 或 --repo-dir", file=sys.stderr)
        return 2

    need_token = (not args.mirror_listing) or args.apply or args.verify_fetch
    try:
        token = _read_secret("BUS_TOKEN", "BUS_TOKEN_FILE", "chovy-agent-token.txt") \
            if need_token else None
    except OSError as e:
        print(f"失败：读 token 文件失败：{e}", file=sys.stderr)
        return 1
    try:
        if args.repo_manifest:
            repo_map = load_manifest(args.repo_manifest)
        else:
            # 哈希缓存只在扫描仓库目录时用（任务 #790）；--repo-manifest
            # 不走扫描，缓存不生效。缓存默认放仓库根（tests/ 之外）。
            cache_path = None
            if not args.no_hash_cache:
                cache_path = args.hash_cache or os.path.join(
                    args.repo_dir, HASH_CACHE_FILENAME)
            repo_map = scan_repo_dir(args.repo_dir, cache_path=cache_path)
        repo_total = len(repo_map)
        if args.mirror_listing:
            mirror_map = load_manifest(args.mirror_listing)
        else:
            mirror_map = fetch_mirror_listing(args.agent, token)
        mirror_total = sum(1 for p in mirror_map if p.startswith(TESTS_PREFIX))
        diff = diff_manifests(repo_map, mirror_map)
        if args.verify_fetch:
            _, _, _, errors = verify_unverified(
                diff, repo_map,
                lambda p: fetch_mirror_file_bytes(args.agent, token, p))
            for path, err in sorted(errors.items()):
                print(f"取回失败（仍记未核实）：{path}：{err}", file=sys.stderr)
        print(render_report(diff, repo_total, mirror_total), end="")
        if not args.apply:
            return 0
        result = apply_diff(
            diff, args.repo_dir,
            lambda p, t: put_mirror_file(args.agent, token, p, t),
            lambda p: delete_mirror_file(args.agent, token, p),
            prune=args.prune, confirm=args.yes,
            fetch_fn=lambda p: fetch_mirror_file_bytes(args.agent, token, p))
        print(f"已写入 {len(result.written)} 个文件，"
              f"已删除 {len(result.deleted)} 个文件，"
              f"跳过 {len(result.skipped)} 个，错误 {len(result.errors)} 个")
        for path in result.merged:
            print(f"合并写入：{path}（共享区版本为基线，追加仓库侧新增行）")
        for path, reason in result.skipped:
            print(f"跳过：{path}：{reason}")
        for path, err in result.errors:
            print(f"错误：{path}：{err}", file=sys.stderr)
        return 1 if result.errors else 0
    except MirrorSyncError as e:
        print(f"失败：{e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
