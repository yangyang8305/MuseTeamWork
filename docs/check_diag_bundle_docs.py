#!/usr/bin/env python3
"""check_diag_bundle_docs.py - 核对 diag-bundle.md 是否跟上 diag_bundle.py。

只读核对：用 ast 静态解析 diag_bundle.py（不导入、不执行它），提取
  1. 包内节文件名（pieces[...] / availability[...] 赋值键，以及
     alerts/audit 那组 (文件名, /api/...) 元组首元素）；
  2. manifest 字段名（build_bundle 里赋给 manifest 的 dict 字面量键）；
  3. 命令行参数名（add_argument 的 --xxx，含别名；外加 argparse
     自动提供的 --help）。
再逐项检查文档文本是否提及每一项，输出缺失清单。

可选 --console console.html：再核对控制台诊断快照页的结构化节清单
（DIAG_BUNDLE_SECTIONS 数组每项的 file 字段）与脚本实际节是否一致；
脚本新增一节而页面未更新时退出非 0 并指出缺哪节，页面多出脚本没有的
节同样报出。不带 --console 时行为与退出码与旧版完全一致。

用法：
    python3 check_diag_bundle_docs.py [--script diag_bundle.py]
                                      [--doc docs/diag-bundle.md]
                                      [--console console.html]
                                      [--json]

退出码：
    0   文档逐项全齐（带 --console 时控制台节清单也一致）
    10  有缺失（清单见输出）
    1   脚本或文档文件不存在 / 读不了 / 脚本静态解析失败
    2   参数错误（argparse 口径）
"""
import argparse
import ast
import json
import os
import re
import sys

EXIT_OK = 0
EXIT_FILE_ERROR = 1
EXIT_PARAM = 2
EXIT_MISSING = 10

HERE = os.path.dirname(os.path.abspath(__file__))


def _const_str(node):
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    return None


def extract(script_text):
    """静态解析脚本源码，返回 (sections, manifest_fields, params)。

    三者均为保持源码出现顺序的去重列表。不执行脚本任何代码。
    """
    tree = ast.parse(script_text)
    sections, manifest_fields, params = [], [], []

    def add(lst, value):
        if value and value not in lst:
            lst.append(value)

    for node in ast.walk(tree):
        # 节文件名：pieces["x.json"] = ... / availability["x.json"] = ...
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if (isinstance(target, ast.Subscript)
                        and isinstance(target.value, ast.Name)
                        and target.value.id in ("pieces", "availability")):
                    add(sections, _const_str(target.slice))
                # manifest 字段：manifest = { ... } 的 dict 键
                if (isinstance(target, ast.Name) and target.id == "manifest"
                        and isinstance(node.value, ast.Dict)):
                    for key in node.value.keys:
                        add(manifest_fields, _const_str(key))
        # 节文件名：("alerts.json", "/api/alerts", ...) 元组首元素
        if isinstance(node, ast.Tuple) and len(node.elts) >= 2:
            first, second = _const_str(node.elts[0]), _const_str(node.elts[1])
            if (first and second and second.startswith("/api/")
                    and (first.endswith(".json") or first.endswith(".txt"))):
                add(sections, first)
        # 参数名：add_argument("--xxx", "--alias", ...)
        if (isinstance(node, ast.Call)
                and isinstance(node.func, ast.Attribute)
                and node.func.attr == "add_argument"):
            for arg in node.args:
                value = _const_str(arg)
                if value and value.startswith("--"):
                    add(params, value)
    # argparse 自动提供 --help，源码里没有 add_argument，补上
    if "--help" not in params:
        params.insert(0, "--help")
    return sections, manifest_fields, params


def extract_console_sections(console_text):
    """从 console.html 的 DIAG_BUNDLE_SECTIONS 数组提取节文件名列表。

    只认该结构化常量内每项的 file 字段（单/双引号均可）；常量不存在
    时返回空列表（页面未更新，全部节都算缺）。保持出现顺序、去重。
    """
    m = re.search(r"DIAG_BUNDLE_SECTIONS\s*=\s*\[(.*?)\n\];",
                  console_text, re.S)
    if not m:
        return []
    sections = []
    for value in re.findall(r"""file\s*:\s*['"]([^'"]+)['"]""", m.group(1)):
        if value not in sections:
            sections.append(value)
    return sections


def check(script_path, doc_path, console_path=None):
    """返回结果 dict；文件问题抛 OSError / SyntaxError，由 main 处理。

    console_path 给出时额外核对控制台节清单（见模块 docstring）。
    """
    with open(script_path, encoding="utf-8") as f:
        script_text = f.read()
    with open(doc_path, encoding="utf-8") as f:
        doc_text = f.read()
    sections, manifest_fields, params = extract(script_text)
    groups = {
        "sections": sections,
        "manifest_fields": manifest_fields,
        "params": params,
    }
    missing = {name: [item for item in items if item not in doc_text]
               for name, items in groups.items()}
    result = {
        "script": script_path,
        "doc": doc_path,
        "counts": {name: len(items) for name, items in groups.items()},
        "expected": groups,
        "missing": missing,
    }
    if console_path is not None:
        with open(console_path, encoding="utf-8") as f:
            console_sections = extract_console_sections(f.read())
        missing["console_sections"] = [item for item in sections
                                       if item not in console_sections]
        result["console"] = console_path
        result["console_sections"] = console_sections
        result["console_extra"] = [item for item in console_sections
                                   if item not in sections]
        result["counts"]["console_sections"] = len(console_sections)
    missing_total = sum(len(v) for v in missing.values())
    missing_total += len(result.get("console_extra", []))
    result["ok"] = missing_total == 0
    result["missing_total"] = missing_total
    return result


def _default(name, *fallbacks):
    for cand in (os.path.join(HERE, name),) + fallbacks:
        if os.path.isfile(cand):
            return cand
    return os.path.join(HERE, name)


def main(argv=None):
    ap = argparse.ArgumentParser(
        description="只读核对 diag-bundle.md 是否逐项提及 diag_bundle.py 的"
                    "节文件名 / manifest 字段 / 参数名（静态解析，不执行脚本）")
    ap.add_argument("--script",
                    default=_default("diag_bundle.py", "diag_bundle.py"),
                    help="diag_bundle.py 路径（默认本脚本同目录）")
    ap.add_argument("--doc",
                    default=_default(os.path.join("docs", "diag-bundle.md"),
                                     "diag-bundle.md",
                                     os.path.join("docs", "diag-bundle.md")),
                    help="diag-bundle.md 路径（默认本脚本同目录 docs/ 下，"
                         "或同目录 diag-bundle.md）")
    ap.add_argument("--console", default=None,
                    help="console.html 路径（可选；给出时核对其 "
                         "DIAG_BUNDLE_SECTIONS 节清单与脚本实际节一致，"
                         "不给则只核对文档，旧行为不变）")
    ap.add_argument("--json", action="store_true",
                    help="以 JSON 输出结果（机器可读）")
    args = ap.parse_args(argv)

    paths = [("script", args.script), ("doc", args.doc)]
    if args.console is not None:
        paths.append(("console", args.console))
    for label, path in paths:
        if not os.path.isfile(path):
            result = {"ok": False, "error": "file_not_found",
                      "missing_file": label, "path": path}
            if args.json:
                print(json.dumps(result, ensure_ascii=False, indent=2))
            else:
                print("错误：%s 文件不存在：%s" % (label, path),
                      file=sys.stderr)
            return EXIT_FILE_ERROR
    try:
        result = check(args.script, args.doc, args.console)
    except (OSError, SyntaxError, UnicodeDecodeError) as e:
        result = {"ok": False, "error": "unreadable_or_unparseable",
                  "detail": str(e), "script": args.script, "doc": args.doc}
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            print("错误：读不了或静态解析失败：%s" % e, file=sys.stderr)
        return EXIT_FILE_ERROR

    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    elif result["ok"]:
        c = result["counts"]
        msg = ("OK：文档逐项全齐（节文件名 %d、manifest 字段 %d、参数 %d）"
               % (c["sections"], c["manifest_fields"], c["params"]))
        if args.console is not None:
            msg += "；控制台节清单 %d 节与脚本一致" % c["console_sections"]
        print(msg)
    else:
        print("缺失 %d 项%s：" % (result["missing_total"],
              "" if args.console is not None else "（文档未提及）"))
        labels = {"sections": "节文件名", "manifest_fields": "manifest 字段",
                  "params": "参数", "console_sections": "控制台节清单缺节"}
        for name in ("sections", "manifest_fields", "params",
                     "console_sections"):
            for item in result["missing"].get(name, []):
                print("- [%s] %s" % (labels[name], item))
        for item in result.get("console_extra", []):
            print("- [控制台节清单多节] %s" % item)
    return EXIT_OK if result["ok"] else EXIT_MISSING


if __name__ == "__main__":
    sys.exit(main())
