#!/usr/bin/env python3
"""check_diag_bundle_docs.py - 核对 diag-bundle.md 是否跟上 diag_bundle.py。

只读核对：用 ast 静态解析 diag_bundle.py（不导入、不执行它），提取
  1. 包内节文件名（pieces[...] / availability[...] 赋值键，以及
     alerts/audit 那组 (文件名, /api/...) 元组首元素）；
  2. manifest 字段名（build_bundle 里赋给 manifest 的 dict 字面量键）；
  3. 命令行参数名（add_argument 的 --xxx，含别名；外加 argparse
     自动提供的 --help）。
再逐项检查文档文本是否提及每一项，输出缺失清单。

用法：
    python3 check_diag_bundle_docs.py [--script diag_bundle.py]
                                      [--doc docs/diag-bundle.md]
                                      [--json]

退出码：
    0   文档逐项全齐
    10  有缺失（清单见输出）
    1   脚本或文档文件不存在 / 读不了 / 脚本静态解析失败
    2   参数错误（argparse 口径）
"""
import argparse
import ast
import json
import os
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


def check(script_path, doc_path):
    """返回结果 dict；文件问题抛 OSError / SyntaxError，由 main 处理。"""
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
    missing_total = sum(len(v) for v in missing.values())
    return {
        "script": script_path,
        "doc": doc_path,
        "ok": missing_total == 0,
        "counts": {name: len(items) for name, items in groups.items()},
        "expected": groups,
        "missing": missing,
        "missing_total": missing_total,
    }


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
    ap.add_argument("--json", action="store_true",
                    help="以 JSON 输出结果（机器可读）")
    args = ap.parse_args(argv)

    for label, path in (("script", args.script), ("doc", args.doc)):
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
        result = check(args.script, args.doc)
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
        print("OK：文档逐项全齐（节文件名 %d、manifest 字段 %d、参数 %d）"
              % (c["sections"], c["manifest_fields"], c["params"]))
    else:
        print("缺失 %d 项（文档未提及）：" % result["missing_total"])
        labels = {"sections": "节文件名", "manifest_fields": "manifest 字段",
                  "params": "参数"}
        for name in ("sections", "manifest_fields", "params"):
            for item in result["missing"][name]:
                print("- [%s] %s" % (labels[name], item))
    return EXIT_OK if result["ok"] else EXIT_MISSING


if __name__ == "__main__":
    sys.exit(main())
