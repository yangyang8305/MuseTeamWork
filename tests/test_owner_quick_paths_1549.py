#!/usr/bin/env python3
"""主人常用路径速查一页测试（1549 轮）。

跑法：python3 tests/test_owner_quick_paths_1549.py
缺省按仓库布局取文件：速查页与索引在 docs/ 下，控制台在 console/console.html，
核对脚本为 docs/check_ops_index.py；仓库布局找不到时回落到交付布局
（与本测试同目录或上一级目录的同名文件）。
对基线（无速查页、索引未引用）应多项失败；全部通过退出 0，有失败退出 1。
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def find(repo_rel, flat_names):
    cand = os.path.join(ROOT, repo_rel)
    if os.path.isfile(cand):
        return cand
    for name in flat_names:
        for base in (HERE, ROOT):
            cand = os.path.join(base, name)
            if os.path.isfile(cand):
                return cand
    return os.path.join(ROOT, repo_rel)


QUICK = find(os.path.join("docs", "owner-quick-paths.md"),
             ["owner-quick-paths.md"])
INDEX = find(os.path.join("docs", "ops-index.md"), ["ops-index.md"])
CHECK = find(os.path.join("docs", "check_ops_index.py"),
             ["check_ops_index.py"])
CONSOLE = find(os.path.join("console", "console.html"),
               ["console.html", "console-v139.html"])

PASS = 0
FAIL = 0


def check(name, cond, extra=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print("PASS", name)
    else:
        FAIL += 1
        print("FAIL", name, extra)


def read(path):
    if not os.path.isfile(path):
        return ""
    with open(path, encoding="utf-8") as f:
        return f.read()

def main():

    quick = read(QUICK)
    index = read(INDEX)
    console = read(CONSOLE)

    PATHS = ["看成员在岗", "看用量", "看待审", "派活", "找文件"]

    # 1) 五条路径齐全（各自成节）
    sections = {}
    for m in re.finditer(r"^## 路径[一二三四五]：(\S+?)（共 (\d+) 步）\s*$",
                         quick, re.M):
        start = m.end()
        nxt = quick.find("\n## ", start)
        sections[m.group(1)] = (int(m.group(2)),
                                quick[start:nxt if nxt >= 0 else len(quick)])
    check("五条路径齐全且各自成节",
          all(p in sections for p in PATHS), "found=%s" % sorted(sections))

    # 2) 每条含步数且与编号步骤数一致、含入口页签与确认
    steps_ok = True
    detail = []
    for p in PATHS:
        if p not in sections:
            steps_ok = False
            detail.append(p + ":missing")
            continue
        declared, body = sections[p]
        numbered = re.findall(r"^\d+\. ", body, re.M)
        ok = (declared == len(numbered) and declared >= 2
              and "入口页签" in body and "确认" in body)
        if not ok:
            steps_ok = False
            detail.append("%s:declared=%d numbered=%d" % (p, declared,
                                                          len(numbered)))
    check("每条路径步数与编号步骤一致且含入口与确认", steps_ok,
          ";".join(detail))

    # 3) 页签名与 console 基线实际导航页签一致（从控制台自身出题）
    nav = re.findall(r'class="nav-item[^"]*" data-tab="([a-z]+)">([^<]+)',
                     console)
    nav = [(tab, name.strip()) for tab, name in nav]
    check("控制台基线含导航页签", len(nav) >= 10, "nav=%r" % (nav,))
    missing_tabs = [name for _tab, name in nav if name not in quick]
    check("速查页页签名与控制台实际页签一致",
          bool(nav) and not missing_tabs, "missing=%s" % missing_tabs)
    missing_links = ["#" + tab for tab, _name in nav
                     if ("#%s`" % tab) not in quick]
    check("每个导航页签在速查页有对应深链",
          bool(nav) and not missing_links, "missing=%s" % missing_links)

    # 4) 深链格式两形齐全且写明无效回退提示
    check("深链格式两形齐全（页签形与任务形）",
          "#<页签>" in quick and "#board/task/<任务号>" in quick
          and "#board" in quick)
    check("无效深链回退提示写明",
          "不存在/无法识别" in quick and "已回总览" in quick
          and "已回任务看板" in quick)

    # 5) 快捷键与控制台实现一致：已实现的写明，未实现的如实标注
    has_cmdk = ("metaKey" in console and "ctrlKey" in console
                and "cmdk" in console)
    if has_cmdk:
        shortcut_ok = ("Cmd+K" in quick and "Ctrl+K" in quick
                       and "命令面板" in quick)
    else:
        shortcut_ok = "未实现" in quick
    check("快捷键表与控制台实现一致（已实现写明）", shortcut_ok)
    check("未实现部分如实标注并指向队列项",
          "未实现" in quick and "控制台快捷键" in quick)

    # 6) ops-index 互链
    check("ops-index 引用速查页",
          "docs/owner-quick-paths.md" in index)
    check("速查页链回 ops-index", "docs/ops-index.md" in quick)


    # 7) check_ops_index 对新页覆盖：完整布局通过，删引用或改名时失败
    def build_repo(tmp, index_text, quick_name="owner-quick-paths.md"):
        docs = os.path.join(tmp, "docs")
        os.makedirs(docs, exist_ok=True)
        with open(os.path.join(docs, "ops-index.md"), "w",
                  encoding="utf-8") as f:
            f.write(index_text)
        if quick:
            with open(os.path.join(docs, quick_name), "w",
                      encoding="utf-8") as f:
                f.write(quick)
        # 索引引用的其他仓库文件在临时布局里建空桩，只验覆盖逻辑
        for ref in re.findall(r"`([^`\s]+)`", index_text):
            if ref.startswith(("/", "~", "http")) or "=" in ref or "*" in ref:
                continue
            if ".." in ref.split("/"):
                continue
            if not ref.lower().endswith(
                    (".md", ".py", ".sh", ".mjs", ".js", ".html", ".json",
                     ".txt")):
                continue
            dest = os.path.join(tmp, ref)
            if not os.path.exists(dest):
                os.makedirs(os.path.dirname(dest) or tmp, exist_ok=True)
                open(dest, "w").close()
        # 速查页自身引用的 ops-index 已在 docs/ 下
        return tmp


    def run_check(root):
        if not os.path.isfile(CHECK):
            return None, "check script missing"
        r = subprocess.run([sys.executable, CHECK, "--root", root],
                           capture_output=True, text=True)
        return r.returncode, (r.stdout + r.stderr).strip()


    with tempfile.TemporaryDirectory() as tmp:
        build_repo(tmp, index)
        code, out = run_check(tmp)
        check("check_ops_index 完整布局核对通过", code == 0,
              "code=%r out=%s" % (code, out[:200]))

    with tempfile.TemporaryDirectory() as tmp:
        no_ref = index.replace("docs/owner-quick-paths.md",
                               "docs/owner-quick-paths-removed.md")
        # 删引用：索引不再提速查页，但速查页文件还在 docs/ 下
        no_ref = "\n".join(ln for ln in no_ref.splitlines()
                           if "owner-quick-paths" not in ln)
        build_repo(tmp, no_ref)
        code, out = run_check(tmp)
        check("删掉索引引用后 check_ops_index 失败",
              code not in (0, None) and "owner-quick-paths" in out,
              "code=%r out=%s" % (code, out[:200]))

    with tempfile.TemporaryDirectory() as tmp:
        build_repo(tmp, index, quick_name="owner-quick-paths-renamed.md")
        code, out = run_check(tmp)
        check("速查页改名后 check_ops_index 失败",
              code not in (0, None) and "owner-quick-paths" in out,
              "code=%r out=%s" % (code, out[:200]))

    # 8) 引用路径不存在仍报错（旧行为保持）
    with tempfile.TemporaryDirectory() as tmp:
        build_repo(tmp, index + "\n- `docs/no-such-doc-1549.md`：不存在的引用。\n")
        os.remove(os.path.join(tmp, "docs", "no-such-doc-1549.md"))
        code, out = run_check(tmp)
        check("引用路径不存在时 check_ops_index 仍报错",
              code not in (0, None) and "no-such-doc-1549" in out,
              "code=%r out=%s" % (code, out[:200]))

    print("total %d pass %d fail %d" % (PASS + FAIL, PASS, FAIL))
    sys.exit(1 if FAIL else 0)


if __name__ == "__main__":
    main()
