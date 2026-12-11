#!/usr/bin/env python3
"""style_review_gate.py -- 样式变更评审门（任务 #899）。

判定 console.html 的一次 diff 是否必须附探针证据才能进入评审：

  触发条件（任一成立即「需探针证据」）：
    1. diff 改动行数（新增 + 删除）> 50；
    2. diff 触及 CSS 令牌变量定义：改动行位于 :root 段内，
       或改动行本身是 --xxx: 形式的令牌变量定义行。

  需证据时，证据文件（纯文本）必须同时含三类关键项，缺一驳回：
    - 首页 200：如探针输出「首页 <url> 状态码：200」，
      或 JSON 摘要里的 "homepageStatus": 200 / homepage_status 200；
    - 各页高度：如探针输出逐页「<tab>: scrollHeight=900」，
      或 JSON 摘要里的 "heights": {...}，或「高度」字样带数值；
    - 四视口字样：390、1600、2560、3840 四个数字都出现
      （探针输出的 390x844 / 1600x900 / 2560x1440 / 3840x2160
      标签天然满足）。

  证据口径依据：现有探针 tests/probe_console_live.py
  （suite 名 probe-console-live）的输出摘要——先打印
  「首页 <url> 状态码：200」，再逐视口打印「== <宽>x<高> ==」
  与逐页「<tab>: scrollHeight=<数值>」，最后打印含
  homepageStatus / viewports / heights 的 JSON 一行。
  本门只认上述关键项，不绑定探针的完整输出格式：
  手写纯文本证据只要含齐三类关键项同样放行。

用法：
  python3 style_review_gate.py <旧版 console.html> <新版 console.html> [证据文件]
  python3 style_review_gate.py <旧版> <新版> --evidence <证据文件>

退出码：
  0  放行（不需证据，或需证据且证据合格）
  1  驳回（需证据但未给证据文件，或证据缺关键项；逐条打印缺什么）
  2  用法/文件错误（参数不对、旧/新版文件不存在或读不了）

只用标准库，不连网，不读密钥。
"""
import argparse
import difflib
import os
import re
import sys

CHANGED_LINES_THRESHOLD = 50
REQUIRED_VIEWPORTS = ("390", "1600", "2560", "3840")

# --xxx: 形式的令牌变量定义行。var(--xxx) 是使用不是定义：
# 其后是 ) 或 , 不是冒号，不会命中。
TOKEN_DEF_RE = re.compile(r"--[A-Za-z0-9_-]+\s*:")
ROOT_RE = re.compile(r":root\b")

# 证据关键项匹配口径（见模块 docstring 的依据说明）。
HOMEPAGE_200_RES = (
    re.compile(r"首页[^\n]*\b200\b"),
    re.compile(r"状态码\s*[:：]\s*200\b"),
    re.compile(r"homepage_?status\W{0,4}200\b", re.IGNORECASE),
    re.compile(r"homepage[^\n]*\b200\b", re.IGNORECASE),
)
HEIGHT_RES = (
    re.compile(r"scrollHeight\s*[=:]\s*\d+"),
    re.compile(r'"heights"\s*:'),
    re.compile(r"高度[^\n\d]*\d+"),
    re.compile(r"\bheights?\b[^\n]*\d+", re.IGNORECASE),
)


def read_lines(path):
    with open(path, "r", encoding="utf-8", errors="replace") as f:
        return f.read().splitlines()


def root_segment_lines(lines):
    """返回位于 :root { ... } 段内的行号集合（0 起）。

    简单花括号计数：见到 :root 后进入候选，之后第一个 { 起
    深度加一，深度回到 0 时段结束。:root 行本身也算段内。
    """
    inside = set()
    depth = 0
    pending_root = False
    for i, line in enumerate(lines):
        if depth == 0 and ROOT_RE.search(line):
            pending_root = True
            inside.add(i)
        if pending_root or depth > 0:
            if depth > 0:
                inside.add(i)
            depth += line.count("{") - line.count("}")
            if depth <= 0 and "{" in line:
                depth = 0
                pending_root = False
            elif depth > 0:
                pending_root = False
    return inside


def diff_stats(old_lines, new_lines):
    """返回 (改动行数=新增+删除, 是否触及令牌定义, 触及示例行列表)。"""
    old_root = root_segment_lines(old_lines)
    new_root = root_segment_lines(new_lines)
    matcher = difflib.SequenceMatcher(a=old_lines, b=new_lines,
                                      autojunk=False)
    changed = 0
    token_hits = []
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            continue
        changed += (i2 - i1) + (j2 - j1)
        for i in range(i1, i2):
            if i in old_root or TOKEN_DEF_RE.search(old_lines[i]):
                token_hits.append(("旧版", i + 1, old_lines[i].strip()))
        for j in range(j1, j2):
            if j in new_root or TOKEN_DEF_RE.search(new_lines[j]):
                token_hits.append(("新版", j + 1, new_lines[j].strip()))
    return changed, bool(token_hits), token_hits


def evidence_missing(text):
    """逐条列出证据缺的关键项；合格时返回空列表。"""
    missing = []
    if not any(r.search(text) for r in HOMEPAGE_200_RES):
        missing.append(
            "首页 200（未见「首页 … 状态码：200」或 homepageStatus 200）")
    if not any(r.search(text) for r in HEIGHT_RES):
        missing.append(
            "各页高度（未见 scrollHeight=<数值> 或 heights 记录）")
    for vp in REQUIRED_VIEWPORTS:
        if not re.search(r"(?<!\d)" + vp + r"(?!\d)", text):
            missing.append("四视口之 %s（未见 %s 字样）" % (vp, vp))
    return missing


def main(argv=None):
    ap = argparse.ArgumentParser(
        description="样式变更评审门：大改动或动令牌变量时必须附探针证据。")
    ap.add_argument("old", help="旧版 console.html 路径")
    ap.add_argument("new", help="新版 console.html 路径")
    ap.add_argument("evidence_pos", nargs="?", default=None,
                    help="探针证据文件路径（可选，纯文本）")
    ap.add_argument("--evidence", default=None,
                    help="探针证据文件路径（与位置参数二选一）")
    args = ap.parse_args(argv)
    evidence = args.evidence or args.evidence_pos

    for label, path in (("旧版", args.old), ("新版", args.new)):
        if not os.path.isfile(path):
            print("错误：%s文件不存在：%s" % (label, path))
            return 2
    try:
        old_lines = read_lines(args.old)
        new_lines = read_lines(args.new)
    except OSError as e:
        print("错误：读取 console 文件失败：%s" % e)
        return 2

    changed, token_touched, token_hits = diff_stats(old_lines, new_lines)
    reasons = []
    if changed > CHANGED_LINES_THRESHOLD:
        reasons.append("diff 改动 %d 行（新增+删除）> %d 行"
                       % (changed, CHANGED_LINES_THRESHOLD))
    if token_touched:
        reasons.append("diff 触及 CSS 令牌变量定义（:root 段或 --xxx: 定义行）")
    needs_evidence = bool(reasons)

    print("旧版：%s" % args.old)
    print("新版：%s" % args.new)
    print("diff 改动行数（新增+删除）：%d" % changed)
    print("触及令牌变量定义：%s" % ("是" if token_touched else "否"))
    for side, lineno, text in token_hits[:5]:
        print("  令牌触及示例：%s第 %d 行：%s" % (side, lineno, text[:120]))

    if not needs_evidence:
        print("判定：不需探针证据，放行（退出码 0）。")
        return 0

    print("判定：需探针证据。触发原因：%s。" % "；".join(reasons))

    if not evidence:
        print("驳回：未提供探针证据文件。缺以下全部关键项：")
        for item in evidence_missing(""):
            print("  缺：%s" % item)
        print("请附探针证据文件后重新送审（见 docs/style-review-checklist.md）。")
        return 1
    if not os.path.isfile(evidence):
        print("驳回：探针证据文件不存在：%s" % evidence)
        for item in evidence_missing(""):
            print("  缺：%s" % item)
        return 1
    try:
        with open(evidence, "r", encoding="utf-8", errors="replace") as f:
            text = f.read()
    except OSError as e:
        print("驳回：探针证据文件读不了：%s（%s）" % (evidence, e))
        return 1

    missing = evidence_missing(text)
    if missing:
        print("驳回：探针证据缺关键项（%s）：" % evidence)
        for item in missing:
            print("  缺：%s" % item)
        return 1

    print("探针证据合格（首页 200、各页高度、四视口 390/1600/2560/3840 齐全）：%s"
          % evidence)
    print("判定：放行（退出码 0）。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
