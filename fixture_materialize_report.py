#!/usr/bin/env python3
"""只读报告：解析 run_tests suite 日志中的夹具物化行与预检汇总。

口径：
- 逐组物化行形如「run_tests: 夹具已物化 <文件名>（Git 提交 … 的 <文件名>，
  <N> 字节，临时链接 …）」；同名重复物化只计一组（字节取最后一次出现），
  重复行数单列 duplicate_rows，总字节不重复计。
- 预检汇总行形如「夹具预检：现存 A 组，已从 Git 历史物化 B 组，
  真缺失 C 组（共 D 组）」；日志含多段运行时逐项相加。
- 含「夹具已物化」或「夹具预检」但解析不了的行计 bad_lines 并跳过。
- 坏输入（文件不存在、无物化行且无汇总、--top 非正整数）退出 2 并说明；
  汇总为零物化且无逐组行是正常零结果，退出 0。
只读标准库，不联网、不写文件。
"""
import argparse
import json
import re
import sys

ROW_RE = re.compile(r"夹具已物化\s+(\S+)（.*?，\s*(\d+)\s*字节")
SUMMARY_RE = re.compile(
    r"夹具预检：现存\s*(\d+)\s*组，已从 Git 历史物化\s*(\d+)\s*组，"
    r"真缺失\s*(\d+)\s*组（共\s*(\d+)\s*组）")


def positive_int(value):
    try:
        n = int(value)
    except (TypeError, ValueError):
        raise argparse.ArgumentTypeError("--top 须为正整数：%r" % value)
    if str(n) != str(value).strip() or n <= 0:
        raise argparse.ArgumentTypeError("--top 须为正整数：%r" % value)
    return n


def parse_log(text):
    files = {}
    rows = 0
    bad = 0
    summary = None
    for line in text.splitlines():
        if "夹具预检" in line:
            m = SUMMARY_RE.search(line)
            if not m:
                bad += 1
                continue
            vals = [int(x) for x in m.groups()]
            if summary is None:
                summary = vals
            else:
                summary = [a + b for a, b in zip(summary, vals)]
        elif "夹具已物化" in line:
            m = ROW_RE.search(line)
            if not m:
                bad += 1
                continue
            rows += 1
            files[m.group(1)] = int(m.group(2))
    return files, rows, bad, summary


def build_report(text, top_n):
    files, rows, bad, summary = parse_log(text)
    if rows == 0 and summary is None:
        return None
    ordered = sorted(files.items(), key=lambda kv: (-kv[1], kv[0]))
    return {
        "existing": summary[0] if summary else None,
        "materialized_summary": summary[1] if summary else None,
        "missing": summary[2] if summary else None,
        "total_groups": summary[3] if summary else None,
        "materialized_count": len(files),
        "materialized_rows": rows,
        "duplicate_rows": rows - len(files),
        "bad_lines": bad,
        "total_bytes": sum(files.values()),
        "top": [{"name": name, "bytes": size}
                for name, size in ordered[:top_n]],
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description="夹具物化体积报告（只读）")
    ap.add_argument("--from-log", required=True, help="suite 日志路径")
    ap.add_argument("--top", type=positive_int, default=10,
                    help="Top N（正整数，缺省 10）")
    ap.add_argument("--json", action="store_true", help="JSON 输出")
    args = ap.parse_args(argv)
    try:
        with open(args.from_log, encoding="utf-8", errors="replace") as f:
            text = f.read()
    except OSError as e:
        print("错误：日志文件读不了：%s（%s）" % (args.from_log, e),
              file=sys.stderr)
        return 2
    report = build_report(text, args.top)
    if report is None:
        print("错误：日志中无物化行且无夹具预检汇总：%s" % args.from_log,
              file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0
    def show(v):
        return "—" if v is None else str(v)
    print("现存 %s 组 · 物化（汇总）%s 组 · 真缺失 %s 组 · 共 %s 组"
          % (show(report["existing"]), show(report["materialized_summary"]),
             show(report["missing"]), show(report["total_groups"])))
    print("物化 %d 组（逐组行 %d，重复同名 %d，坏行跳过 %d）· 总字节 %d"
          % (report["materialized_count"], report["materialized_rows"],
             report["duplicate_rows"], report["bad_lines"],
             report["total_bytes"]))
    print("Top %d：" % len(report["top"]))
    for item in report["top"]:
        print("  %s %d" % (item["name"], item["bytes"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
