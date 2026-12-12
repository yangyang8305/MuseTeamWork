#!/usr/bin/env python3
"""console_size_budget.py — 控制台首页体积预算巡检（只读，任务 #1054）。

读指定文件（缺省 console/console.html，--file 可指定），输出原始字节、
gzip 压缩后字节与压缩比，并按预算判定：
  --budget-bytes       缺省 500000（原始字节预算）
  --gzip-budget-bytes  缺省 150000（gzip 后字节预算）
任一超预算退出 1 并列明超多少；都在预算内（含恰好等于预算）退出 0；
文件缺失/不可读/参数错退出 2。
--json 输出同字段机器可读 JSON（判定与退出码不变）。

gzip 口径：gzip.compress(data, compresslevel=9, mtime=0)，level 固定 9、
mtime 固定 0 以便复算；压缩比 compression_ratio = gzip_bytes / bytes
（bytes 为 0 时记 0.0）。只读目标文件，不修改任何文件。
"""
import argparse
import gzip
import json
import os
import sys

GZIP_LEVEL = 9
DEFAULT_FILE = os.path.join("console", "console.html")
DEFAULT_BUDGET_BYTES = 500000
DEFAULT_GZIP_BUDGET_BYTES = 150000


def measure(path):
    with open(path, "rb") as f:
        data = f.read()
    raw = len(data)
    gz = len(gzip.compress(data, compresslevel=GZIP_LEVEL, mtime=0))
    ratio = (gz / raw) if raw else 0.0
    return raw, gz, ratio


def build_report(path, budget, gzip_budget):
    raw, gz, ratio = measure(path)
    over_by = max(0, raw - budget)
    gzip_over_by = max(0, gz - gzip_budget)
    return {
        "file": path,
        "bytes": raw,
        "gzip_bytes": gz,
        "gzip_level": GZIP_LEVEL,
        "compression_ratio": round(ratio, 6),
        "budget_bytes": budget,
        "gzip_budget_bytes": gzip_budget,
        "within_budget": over_by == 0 and gzip_over_by == 0,
        "over_by": over_by,
        "gzip_over_by": gzip_over_by,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="控制台首页体积预算巡检（只读）")
    parser.add_argument("--file", default=DEFAULT_FILE,
                        help="要巡检的文件（缺省 console/console.html）")
    parser.add_argument("--budget-bytes", type=int,
                        default=DEFAULT_BUDGET_BYTES,
                        help="原始字节预算（缺省 500000）")
    parser.add_argument("--gzip-budget-bytes", type=int,
                        default=DEFAULT_GZIP_BUDGET_BYTES,
                        help="gzip 后字节预算（缺省 150000）")
    parser.add_argument("--json", action="store_true",
                        help="以 JSON 输出同字段结果")
    args = parser.parse_args(argv)
    if args.budget_bytes < 0 or args.gzip_budget_bytes < 0:
        parser.error("预算不得为负数")
    try:
        report = build_report(args.file, args.budget_bytes,
                              args.gzip_budget_bytes)
    except OSError as ex:
        print("error: cannot read %s: %s" % (args.file, ex.strerror or ex),
              file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(report, ensure_ascii=False))
    else:
        print("file: %s" % report["file"])
        print("bytes: %d (budget %d)" % (report["bytes"],
                                         report["budget_bytes"]))
        print("gzip_bytes: %d (level %d, budget %d)"
              % (report["gzip_bytes"], report["gzip_level"],
                 report["gzip_budget_bytes"]))
        print("compression_ratio: %.6f (gzip_bytes / bytes)"
              % report["compression_ratio"])
        if report["within_budget"]:
            print("within_budget: yes")
        else:
            print("within_budget: no")
            if report["over_by"]:
                print("over_by: %d bytes over raw budget"
                      % report["over_by"])
            if report["gzip_over_by"]:
                print("gzip_over_by: %d bytes over gzip budget"
                      % report["gzip_over_by"])
    return 0 if report["within_budget"] else 1


if __name__ == "__main__":
    sys.exit(main())
