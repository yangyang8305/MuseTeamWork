#!/usr/bin/env python3
"""promise_evidence_check.py — 落实和证据的落实和证据（2026-12-15 23:07 主人令）。

起因：主人问「落实和证据的落实和证据在哪里」，此前每条承诺的证据
都要主人追问才有。机制：扫 PROMISES.md 每条承诺行，必须带证据标记
（提交号/任务号/文件名/脚本名/运行输出之一），缺证据退出码 2 并逐行
打印。promise-watch-10m 每 10 分钟跑本脚本，缺证据当轮报告主人。
诚实边界：本脚本查台账记录，拦不住主对话里当场说的话；当场承诺
同条消息带证据靠 AGENTS.md 规矩，台账是事后可查的账。
"""
import re
import sys

PATH = "/home/hatch/workspace/muse-fleet/PROMISES.md"
EVIDENCE = re.compile(r"(提交\s*[0-9a-f]{7}|#[0-9]{3,}|[A-Za-z0-9_/.-]+\.(py|md|json|sh|mjs)|退出码|实跑|读回)")


def main():
    lines = open(PATH, encoding="utf-8").read().splitlines()
    bad = []
    checked = 0
    for i, line in enumerate(lines, 1):
        s = line.strip()
        if not (s.startswith("- ") or s.startswith("|")):
            continue
        if "主人" not in s and "承诺" not in s:
            continue
        if s.startswith("| 承诺 |"):
            continue
        checked += 1
        if not EVIDENCE.search(s):
            bad.append((i, s[:80]))
    print("promise_evidence_check: 查承诺行 %d 条, 缺证据 %d 条" % (checked, len(bad)))
    for i, s in bad:
        print("  第%d行缺证据: %s" % (i, s))
    return 2 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
