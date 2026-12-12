#!/usr/bin/env python3
"""#985 诊断包节清单进控制台诊断快照页测试。

跑法：
    python3 test_diag_bundle_sections_985.py [--console console.html]
        [--script diag_bundle.py] [--doc diag-bundle.md]
        [--checker check_diag_bundle_docs.py]
缺省在同目录/上级目录找 console.html、diag_bundle.py（或 -1249 版）、
diag-bundle.md（或 -1249 版）、check_diag_bundle_docs.py（或 -1249 版）。
基线对照：--console 指向基线 console-v137.html 应跑出失败（退出非 0）。
断言从规格出题：期望 12 节清单写死在本文件，不照实现输出抄。
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))

# 规格：diag_bundle 当前 12 节（任务单 + diag-bundle.md 逐节口径）
EXPECTED = {
    "manifest.json", "state-summary.json", "services.json", "alerts.json",
    "audit.json", "round_check2.txt", "cooccur.json", "retention.json",
    "audit-scan.json", "smoke.json", "archive-trigger.json",
    "forbidden-attempts.json",
}

passed = failed = 0


def check(name, cond, extra=""):
    global passed, failed
    if cond:
        passed += 1
        print("ok  ", name)
    else:
        failed += 1
        print("FAIL", name, extra)


def find(names):
    for base in (HERE, os.path.dirname(HERE), os.getcwd()):
        for name in names:
            path = os.path.join(base, name)
            if os.path.isfile(path):
                return path
    return os.path.join(HERE, names[0])


def run_checker(checker, script, doc, console=None, as_json=False):
    cmd = [sys.executable, checker, "--script", script, "--doc", doc]
    if console:
        cmd += ["--console", console]
    if as_json:
        cmd += ["--json"]
    r = subprocess.run(cmd, capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr


def parse_sections(html):
    m = re.search(r"DIAG_BUNDLE_SECTIONS\s*=\s*\[(.*?)\n\];", html, re.S)
    if not m:
        return []
    entries = []
    for em in re.finditer(
            r"\{\s*file:\s*'([^']+)',\s*name:\s*'([^']*)',\s*"
            r"unknown:\s*'([^']*)'\s*\}", m.group(1)):
        entries.append({"file": em.group(1), "name": em.group(2),
                        "unknown": em.group(3)})
    return entries


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--console", default=find(["console/console.html", "console.html"]))
    ap.add_argument("--script", default=find(
        ["diag_bundle.py", "diag_bundle-1249.py"]))
    ap.add_argument("--doc", default=find(
        ["docs/diag-bundle.md", "diag-bundle.md", "diag-bundle-1249.md"]))
    ap.add_argument("--checker", default=find(
        ["docs/check_diag_bundle_docs.py", "check_diag_bundle_docs.py", "check_diag_bundle_docs-1249.py"]))
    args = ap.parse_args()

    html = open(args.console, encoding="utf-8").read()
    entries = parse_sections(html)
    files = [e["file"] for e in entries]

    # 1) 节清单 panel 在诊断快照页内、独立一块
    pane = html.find('data-pane="diagnosis"')
    panel = html.find('id="diag-bundle-sections"')
    diag_list = html.find('id="diag-list"')
    check("诊断包节清单 panel 在诊断快照页内",
          0 <= pane < panel and "诊断包节清单" in html[pane:panel + 200])
    check("节清单 panel 与快照列表为独立区块",
          panel != -1 and diag_list != -1 and panel != diag_list)

    # 2) 节数 = 12 且与规格清单一致（不重不漏）
    check("节数 = 12", len(entries) == 12, "got %d" % len(entries))
    check("节文件名与规格 12 节一致", set(files) == EXPECTED,
          "missing=%s extra=%s" % (sorted(EXPECTED - set(files)),
                                   sorted(set(files) - EXPECTED)))

    # 3) 每节有中文名与 unknown 口径一句
    check("每节有中文名", len(entries) == 12 and
          all(e["name"].strip() for e in entries))
    check("每节有 unknown 口径", len(entries) == 12 and all(
        len(e["unknown"]) >= 10 and
        ("unknown" in e["unknown"] or "partial" in e["unknown"])
        for e in entries))

    # 4) 页面显示节数并注明口径来源
    check("页面显示节数且注明口径来源",
          "diag-bundle-count" in html and
          "DIAG_BUNDLE_SECTIONS.length" in html and
          "check_diag_bundle_docs.py" in html and "口径来源" in html)

    # 5) 核对脚本带 --console 实跑：节 12 / manifest 30 / 参数 21 且一致
    code, out = run_checker(args.checker, args.script, args.doc,
                            console=args.console, as_json=True)
    try:
        data = json.loads(out)
    except ValueError:
        data = {}
    check("核对脚本 --console 退出 0 且节数与页面一致",
          code == 0 and data.get("ok") is True and
          data.get("counts", {}).get("sections") == 12 and
          data.get("counts", {}).get("manifest_fields") == 30 and
          data.get("counts", {}).get("params") == 21 and
          set(data.get("console_sections", [])) == EXPECTED,
          "exit=%d out=%s" % (code, out[:200]))
    orig_ok = code == 0

    with tempfile.TemporaryDirectory() as td:
        # 6) 构造脚本多一节、页面未更新：核对变红并指出缺哪节
        script2 = os.path.join(td, "diag_bundle.py")
        with open(args.script, encoding="utf-8") as f:
            src = f.read()
        with open(script2, "w", encoding="utf-8") as f:
            f.write(src + '\npieces["extra-section.json"] = {}\n')
        code6, out6 = run_checker(args.checker, script2, args.doc,
                                  console=args.console)
        check("脚本多一节未更新页面时核对变红并指出缺节",
              orig_ok and code6 != 0 and "extra-section.json" in out6,
              "exit=%d out=%s" % (code6, out6[:200]))

        # 7) 页面缺一节：核对变红并指出缺哪节
        console2 = os.path.join(td, "console.html")
        broken = "\n".join(
            line for line in html.splitlines()
            if "forbidden-attempts.json" not in line or "file:" not in line)
        with open(console2, "w", encoding="utf-8") as f:
            f.write(broken)
        code7, out7 = run_checker(args.checker, args.script, args.doc,
                                  console=console2)
        check("页面缺一节时核对变红并指出缺节",
              orig_ok and code7 != 0 and "forbidden-attempts.json" in out7,
              "exit=%d out=%s" % (code7, out7[:200]))

    # 8) 不带 --console：旧行为与退出码不变
    code8, out8 = run_checker(args.checker, args.script, args.doc)
    check("不带 --console 时旧行为不变（节 12、manifest 30、参数 21）",
          code8 == 0 and "节文件名 12" in out8 and
          "manifest 字段 30" in out8 and "参数 21" in out8,
          "exit=%d out=%s" % (code8, out8[:200]))

    # 9) 390/高度静态断言：两列 minmax(0,1fr)、窄屏单列、可换行
    css_m = re.search(
        r"diag-bundle-sections-985:css:start(.*?)"
        r"diag-bundle-sections-985:css:end", html, re.S)
    css = css_m.group(1) if css_m else ""
    check("390 不横向溢出静态断言（minmax(0,1fr)+窄屏单列+换行）",
          "repeat(2,minmax(0,1fr))" in css and
          "@media (max-width:720px)" in css and
          "grid-template-columns:minmax(0,1fr)" in css and
          "overflow-wrap:anywhere" in css)
    check("新样式不新增色值字面量（只用既有令牌）",
          bool(css) and not re.search(r"#[0-9a-fA-F]{3,8}\b|rgba?\(", css)
          and "var(--" in css)

    print("结果：%d/%d 通过" % (passed, passed + failed))
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
