#!/usr/bin/env python3
"""suite_failed_extract.py — 从 suite 日志提取 failed_tests 落 JSON（任务 #1034）。

背景：#1030 卡住根因是 suite 日志只在总管本机、成员取不到 failed_tests
用例名，靠总管手工提取补放。本脚本把这步自动化：解析日志中
`run_tests: {<JSON>}` 汇总行，按 suite 分组取每组 total 最大的一行
（全套行，排除单文件子行），输出每 suite 的
total/passed/failed/skipped/failed_tests/timed_out_files 文件名列表，
及日志来源名与提取时间。只读，不改 run_tests.py、不自动上传；
输出文件由调用方放共享区（--out 落文件，缺省打印 stdout）。

口径：
- 只认行首（允许前导空白）`run_tests:` 后整体可解析为 JSON 对象、
  且带非空 suite 与非负整数 total 的行；同 suite 取 total 最大者，
  total 相同时后行胜（重跑覆盖）。
- `run_tests:` 后以 `{` 开头但 JSON 解析失败、或缺 suite/total 的行
  记为坏行：跳过并计数（输出 bad_lines，stderr 同步报告）。
- `run_tests:` 后的非 JSON 行（warning/临时目录提示等）不是汇总行，
  直接忽略，不计坏行。
- 日志不存在、无任何合格汇总行：明确报错退出非 0，不输出空结果
  冒充全过。
- timed_out_files 条目为 {"file": 路径} 或字符串时只留文件名。

用法：python3 suite_failed_extract.py <suite日志> [--out 输出.json]
"""
import argparse
import datetime
import json
import os
import sys


def extract(log_path):
    """返回 (结果dict, 坏行数)。日志不存在抛 OSError，无合格行抛 ValueError。"""
    with open(log_path, encoding="utf-8", errors="replace") as f:
        lines = f.read().splitlines()
    best = {}  # suite -> record
    bad = 0
    for line in lines:
        s = line.strip()
        if not s.startswith("run_tests:"):
            continue
        rest = s[len("run_tests:"):].strip()
        if not rest.startswith("{"):
            continue  # warning/提示行，不是汇总行
        try:
            rec = json.loads(rest)
        except Exception:
            bad += 1
            continue
        suite = rec.get("suite") if isinstance(rec, dict) else None
        total = rec.get("total") if isinstance(rec, dict) else None
        if not isinstance(suite, str) or not suite \
                or not isinstance(total, int) or isinstance(total, bool) \
                or total < 0:
            bad += 1
            continue
        if suite not in best or total >= best[suite]["total"]:
            best[suite] = rec
    if not best:
        raise ValueError("日志中无合格 run_tests 汇总行（suite+total 齐全）")
    suites = {}
    for suite, rec in best.items():
        timed = []
        for item in rec.get("timed_out_files") or []:
            name = item.get("file") if isinstance(item, dict) else item
            if isinstance(name, str) and name:
                timed.append(os.path.basename(name))
        suites[suite] = {
            "total": rec.get("total"),
            "passed": rec.get("passed"),
            "failed": rec.get("failed"),
            "skipped": rec.get("skipped"),
            "failed_tests": list(rec.get("failed_tests") or []),
            "timed_out_files": timed,
        }
    result = {
        "source": os.path.basename(log_path),
        "extracted_at": datetime.datetime.now(
            datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "bad_lines": bad,
        "suites": suites,
    }
    return result, bad


def main(argv=None):
    ap = argparse.ArgumentParser(
        description="从 suite 日志提取每 suite 全套行 failed_tests 为 JSON")
    ap.add_argument("log", help="suite 日志路径")
    ap.add_argument("--out", help="输出 JSON 文件（缺省打印 stdout）")
    args = ap.parse_args(argv)
    try:
        result, bad = extract(args.log)
    except OSError as e:
        print(f"suite_failed_extract: 日志读不到：{args.log}（{e.strerror or e}）",
              file=sys.stderr)
        return 1
    except ValueError as e:
        print(f"suite_failed_extract: {e}：{args.log}", file=sys.stderr)
        return 1
    if bad:
        print(f"suite_failed_extract: 跳过坏行 {bad} 条", file=sys.stderr)
    text = json.dumps(result, ensure_ascii=False, indent=1)
    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            f.write(text + "\n")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
