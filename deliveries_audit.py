#!/usr/bin/env python3
"""deliveries_audit.py — 审计 deliveries/ 下交付清单的证据槽（只读）。

每件清单（deliveries/ 下的 .md/.txt/.json 文件，递归）逐项检查五槽是否齐全：
  task_id        任务号（#973 / task-973 / 任务号：973 等）
  status         状态（status: done / 状态：完成 等）
  test_numbers   测试数字（11/11 通过 / tests: 11 passed / 测试 11 项等）
  evidence_paths 截图/文件路径（shots/x.png、task-973/report.md 等路径）
  commit_hash    提交哈希（commit: <7-40 位十六进制> / 提交哈希：…）

缺槽时列出清单名与缺项；空清单五槽全缺并标 empty；.json 格式坏标
malformed 且仍按原文逐槽检查（不崩、不改文件）。全程只读：不写被审计
目录里的任何文件；只有显式给 --json-out 时才把机器可读报告写到该路径
（建议放在被审计目录之外）。

用法：
  deliveries_audit.py [deliveries目录] [--format text|json] [--json-out PATH]
缺省目录 deliveries/，缺省输出人类可读报告。
退出码：0 全部齐全；1 有清单缺槽/空/格式坏；2 目录不存在或无清单。
"""
import argparse
import json
import os
import re
import sys

SLOTS = ("task_id", "status", "test_numbers", "evidence_paths", "commit_hash")
SLOT_LABELS = {
    "task_id": "任务号",
    "status": "状态",
    "test_numbers": "测试数字",
    "evidence_paths": "截图/文件路径",
    "commit_hash": "提交哈希",
}
MANIFEST_SUFFIXES = (".md", ".txt", ".json")

_PATTERNS = {
    "task_id": re.compile(
        r"(?:#\s?\d+|task[-_ ]?\d+|任务号\s*[:：]?\s*#?\d+|任务\s*#\d+)",
        re.IGNORECASE),
    "status": re.compile(
        r"(?:status\s*[:：=]\s*\S+|状态\s*[:：]\s*\S+|"
        r"\b(?:done|completed|claimed|queued|cancelled)\b|已完成|已交付)",
        re.IGNORECASE),
    "test_numbers": re.compile(
        r"(?:\d+\s*/\s*\d+\s*(?:通过|passed|pass|绿)?|"
        r"(?:tests?|测试)\D{0,12}?\d+|"
        r"\d+\s*(?:项|个)?\s*(?:测试|tests?)\b|"
        r"\d+\s*(?:passed|pass)\b)",
        re.IGNORECASE),
    "evidence_paths": re.compile(
        r"(?:[\w.\-]+/)+[\w.\-]+\.(?:png|jpe?g|gif|md|txt|json|py|mjs|html|b64)\b|"
        r"[\w.\-]+\.(?:png|jpe?g|gif)\b",
        re.IGNORECASE),
    "commit_hash": re.compile(
        r"(?:commit|提交(?:哈希)?|hash)[\"']?\s*[:：=]?\s*[`\"']?[0-9a-f]{7,40}\b",
        re.IGNORECASE),
}


def audit_text(name, text):
    """审计一份清单文本，返回 dict（不做任何文件写）。"""
    errors = []
    if not text.strip():
        errors.append("empty")
    if name.lower().endswith(".json") and text.strip():
        try:
            json.loads(text)
        except ValueError:
            errors.append("malformed_json")
    present = {slot: bool(_PATTERNS[slot].search(text)) for slot in SLOTS}
    missing = [slot for slot in SLOTS if not present[slot]]
    return {
        "manifest": name,
        "slots": present,
        "missing": missing,
        "errors": errors,
        "ok": not missing and not errors,
    }


def audit_dir(root):
    """递归审计 root 下全部清单文件（只读），返回报告 dict。"""
    manifests = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames.sort()
        for fn in sorted(filenames):
            if not fn.lower().endswith(MANIFEST_SUFFIXES):
                continue
            full = os.path.join(dirpath, fn)
            rel = os.path.relpath(full, root)
            try:
                with open(full, "r", encoding="utf-8", errors="replace") as f:
                    text = f.read()
            except OSError as ex:
                manifests.append({
                    "manifest": rel,
                    "slots": {slot: False for slot in SLOTS},
                    "missing": list(SLOTS),
                    "errors": ["unreadable: %s" % (ex.strerror or ex)],
                    "ok": False,
                })
                continue
            manifests.append(audit_text(rel, text))
    bad = [m for m in manifests if not m["ok"]]
    return {
        "root": root,
        "total": len(manifests),
        "ok_count": len(manifests) - len(bad),
        "bad_count": len(bad),
        "manifests": manifests,
    }


def render_text(report):
    lines = [
        "deliveries 证据槽审计：%s" % report["root"],
        "清单 %d 件，齐全 %d 件，缺槽/异常 %d 件"
        % (report["total"], report["ok_count"], report["bad_count"]),
    ]
    for m in report["manifests"]:
        if m["ok"]:
            lines.append("[OK] %s" % m["manifest"])
        else:
            parts = []
            if m["missing"]:
                parts.append("缺 " + "、".join(
                    "%s(%s)" % (SLOT_LABELS[s], s) for s in m["missing"]))
            if m["errors"]:
                parts.append("异常 " + "、".join(m["errors"]))
            lines.append("[缺槽] %s：%s" % (m["manifest"], "；".join(parts)))
    return "\n".join(lines) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser(description="审计 deliveries/ 交付清单证据槽（只读）")
    ap.add_argument("root", nargs="?", default="deliveries",
                    help="deliveries 目录（缺省 deliveries/）")
    ap.add_argument("--format", choices=("text", "json"), default="text",
                    help="stdout 输出格式（缺省 text 人类可读）")
    ap.add_argument("--json-out", default=None,
                    help="把机器可读 JSON 报告另写到此路径（建议在被审计目录外）")
    args = ap.parse_args(argv)

    if not os.path.isdir(args.root):
        print("deliveries_audit: 目录不存在：%s" % args.root, file=sys.stderr)
        return 2
    report = audit_dir(args.root)
    if report["total"] == 0:
        print("deliveries_audit: %s 下无清单文件（.md/.txt/.json）" % args.root,
              file=sys.stderr)
        return 2
    if args.format == "json":
        sys.stdout.write(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    else:
        sys.stdout.write(render_text(report))
    if args.json_out:
        with open(args.json_out, "w", encoding="utf-8") as f:
            f.write(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    return 0 if report["bad_count"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
