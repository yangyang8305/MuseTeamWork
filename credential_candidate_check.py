#!/usr/bin/env python3
"""credential_candidate_check.py — 凭证候选/写死 agent 只读检查（任务 #1129）。

背景：#1125/#1126 两脚本把中转令牌候选写死 worker-token.txt、agent
写死 worker-01，总管侧实跑失败，靠总管直修补 chovy-agent-token.txt
候选与 agent 对齐。本脚本在交付/部署前静态扫一遍，提前报出同类问题。

扫描口径（只读、纯文本）：
- 扫指定目录（--root）下 *.py，非递归：不进子目录，因此 task-*/
  历史归档副本与 tests/ 样本不计入；要查子目录就把 --root 指过去。
- 缺省 root 为仓库根：从脚本所在目录逐级向上找含 standing.md 或
  bus-call.sh 的目录（本机即 ~/workspace/muse-fleet），找不到则用
  脚本所在目录。
- 只匹配文件名与 agent 字符串模式，绝不打开/读取任何凭证文件内容
  （worker-token.txt 等非 .py 文件根本不在扫描集内），绝不打印令牌值。
- 纯文本判定，注释/文档字符串里的命中也报（宁可多报、人工复核）。
- 脚本自身文件（与本文件同一路径）跳过，避免模式字符串自命中。

命中类型：
1. only-worker-token-candidate：文件含 worker-token.txt 但同文件无
   chovy-agent-token.txt 候选。逐行报含 worker-token.txt 的行。
2. hardcoded-agent-worker-01：行内写死 agent 为 worker-01，覆盖
   agent=worker-01、agent="worker-01"、AGENT = "worker-01"、
   "agent": "worker-01"、--agent worker-01 等常见写法；但同文件含
   对齐逻辑时不命中该类，对齐逻辑指任一：FLEET_BUS_AGENT、
   chovy-agent-token.txt、agent 映射表（"chovy": ... 字典键或
   AGENT_MAP/agent_for/align_agent 标识）、或 agent 赋值行含 chovy
   分支。仅在注释/文档里提 chovy 不算对齐。

用法：credential_candidate_check.py [--root DIR] [--json]
退出码：0 = 无命中；1 = 有命中；2 = 坏参数（--root 不存在/非目录、
        未知参数等）。
"""
import argparse
import json
import os
import re
import sys

TYPE_ONLY_WORKER = "only-worker-token-candidate"
TYPE_HARDCODED_AGENT = "hardcoded-agent-worker-01"

WORKER_TOKEN_NAME = "worker-token.txt"
CHOVY_TOKEN_NAME = "chovy-agent-token.txt"

# 写死 agent=worker-01 的常见写法（大小写不敏感）。
HARDCODED_AGENT_PATTERNS = [
    # agent=worker-01 / --agent=worker-01（裸值，含命令行串）
    re.compile(r"\bagent\s*=\s*worker-01\b", re.IGNORECASE),
    # agent="worker-01" / AGENT = 'worker-01' / DEFAULT_AGENT = "worker-01"
    re.compile(r"\b\w*agent\w*\s*=\s*[\"']worker-01[\"']", re.IGNORECASE),
    # "agent": "worker-01" / 'agent': 'worker-01' / agent: worker-01
    re.compile(r"[\"']?\bagent\b[\"']?\s*:\s*[\"']?worker-01[\"']?",
               re.IGNORECASE),
    # --agent worker-01 / "--agent", "worker-01"
    re.compile(r"--agent[\"']?\s*[, ]\s*[\"']?worker-01\b", re.IGNORECASE),
]

# agent 对齐逻辑：映射表/对齐函数/agent 赋值含 chovy 分支。
# 仅注释或文档提及 chovy（如 "--agent chovy" 说明）不算对齐。
CHOVY_AGENT_ALIGN_RE = re.compile(
    r"([\"']chovy[\"']\s*:"
    r"|\b(AGENT_MAP|agent_for|align_agent|agent_by_token)\b"
    r"|\b\w*agent\w*\s*=[^\n]*\bchovy\b)", re.IGNORECASE)


def default_root():
    """仓库根：脚本目录逐级向上找 standing.md/bus-call.sh 所在目录。"""
    here = os.path.dirname(os.path.abspath(__file__))
    cur = here
    for _ in range(6):
        if os.path.isfile(os.path.join(cur, "standing.md")) or \
                os.path.isfile(os.path.join(cur, "bus-call.sh")):
            return cur
        parent = os.path.dirname(cur)
        if parent == cur:
            break
        cur = parent
    return here


def has_agent_alignment(text):
    """同文件是否含 agent 对齐逻辑（命中则豁免写死 agent 类）。"""
    if "FLEET_BUS_AGENT" in text:
        return True
    if CHOVY_TOKEN_NAME in text:
        return True
    return bool(CHOVY_AGENT_ALIGN_RE.search(text))


def scan_file(path, rel_name):
    """扫单个 .py 文件文本，返回命中列表（只读，不读凭证内容）。"""
    with open(path, encoding="utf-8", errors="replace") as f:
        lines = f.read().splitlines()
    text = "\n".join(lines)
    hits = []
    only_worker = WORKER_TOKEN_NAME in text and CHOVY_TOKEN_NAME not in text
    aligned = has_agent_alignment(text)
    for lineno, line in enumerate(lines, 1):
        if only_worker and WORKER_TOKEN_NAME in line:
            hits.append({"path": rel_name, "line": lineno,
                         "type": TYPE_ONLY_WORKER})
        if not aligned and any(p.search(line)
                               for p in HARDCODED_AGENT_PATTERNS):
            hits.append({"path": rel_name, "line": lineno,
                         "type": TYPE_HARDCODED_AGENT})
    return hits


def scan_root(root):
    """非递归扫 root 下 *.py（跳过脚本自身），返回 (scanned, hits)。"""
    self_path = os.path.realpath(os.path.abspath(__file__))
    scanned = []
    hits = []
    for name in sorted(os.listdir(root)):
        path = os.path.join(root, name)
        if not name.endswith(".py") or not os.path.isfile(path):
            continue
        if os.path.realpath(path) == self_path:
            continue
        scanned.append(name)
        hits.extend(scan_file(path, name))
    hits.sort(key=lambda h: (h["path"], h["line"], h["type"]))
    return scanned, hits


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="只读检查 *.py 中只 worker 令牌候选与写死 "
                    "agent=worker-01（不读凭证内容）。")
    parser.add_argument("--root", default=None,
                        help="要扫的目录（缺省仓库根，非递归扫 *.py）")
    parser.add_argument("--json", action="store_true",
                        help="以 JSON 输出结构化结果")
    args = parser.parse_args(argv)  # 未知参数由 argparse 退出 2

    root = os.path.abspath(os.path.expanduser(args.root)) \
        if args.root else default_root()
    if not os.path.isdir(root):
        print("credential_candidate_check: --root not a directory: %s"
              % root, file=sys.stderr)
        return 2

    scanned, hits = scan_root(root)
    files_with_hits = sorted({h["path"] for h in hits})
    result = {
        "root": root,
        "scanned_files": len(scanned),
        "scanned": scanned,
        "hits": hits,
        "hit_count": len(hits),
        "files_with_hits": files_with_hits,
        "ok": not hits,
    }
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2,
                         sort_keys=True))
    else:
        print("credential_candidate_check: root=%s scanned=%d file(s)"
              % (root, len(scanned)))
        for h in hits:
            print("%s:%d: %s" % (h["path"], h["line"], h["type"]))
        if hits:
            print("RESULT: HIT (%d hit(s) in %d file(s))"
                  % (len(hits), len(files_with_hits)))
        else:
            print("RESULT: OK (no hits)")
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main())
