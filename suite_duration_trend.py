#!/usr/bin/env python3
"""suite_duration_trend.py - 全套测试耗时趋势核查（只读，零第三方依赖）。

用法：
  python3 suite_duration_trend.py [SUMMARY_PATH] [--window N]

  SUMMARY_PATH  run-summary.jsonl 路径，默认 tests/run-summary.jsonl。
  --window N    此前样本中位数的窗口：取每腿最近一次之前的最近 N 个
                样本（默认 20）；N=0 表示此前全部样本。

判定（逐腿，suite 分组；最近一次 = 文件中该腿最后一条有效记录）：
  - 此前样本少于 3 个：verdict=unknown，不报错、不影响退出码。
  - 否则与此前窗口样本的 elapsed_seconds 中位数对比：
    涨幅 > 30% 且绝对涨幅 > 20 秒：verdict=warning，退出非 0。
    其余：verdict=ok。
  - 坏行（非 JSON、缺 suite/elapsed_seconds、elapsed 非数值或为负）
    跳过并计数报告，不崩溃。

输出逐腿一行：腿名、最近耗时、此前中位数、涨幅百分比、绝对差、
此前样本数（窗口内实际用到的）、判定；末尾汇总行写 warning 腿数、
坏行数与有效记录数。数字均可由输入文件复算。

退出码：0 无 warning；1 有 warning；2 用法/文件读取错误。
本脚本只读，不改 summary、不连网。
"""
import argparse
import json
import statistics
import sys
from collections import OrderedDict

WARNING_PCT = 30.0        # 涨幅百分比阈值（严格大于才报）
WARNING_SECONDS = 20.0    # 绝对涨幅秒数阈值（严格大于才报）
MIN_PRIOR_SAMPLES = 3     # 此前样本少于此数判 unknown
DEFAULT_WINDOW = 20       # 此前中位数窗口（最近 N 个此前样本）


def parse_args(argv):
    p = argparse.ArgumentParser(
        description="Check per-suite test duration trend from run-summary.jsonl")
    p.add_argument("summary", nargs="?", default="tests/run-summary.jsonl",
                   help="path to run-summary.jsonl (default: tests/run-summary.jsonl)")
    p.add_argument("--window", type=int, default=DEFAULT_WINDOW,
                   help="prior-sample window for the median: most recent N "
                        "prior samples per suite (default: %(default)s; 0 = all prior)")
    args = p.parse_args(argv)
    if args.window < 0:
        p.error("--window must be >= 0")
    return args


def load_samples(path):
    """Return (OrderedDict suite -> [elapsed, ...] in file order, bad_count, total_lines)."""
    suites = OrderedDict()
    bad = 0
    total = 0
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            total += 1
            line = line.strip()
            if not line:
                bad += 1
                continue
            try:
                rec = json.loads(line)
                suite = rec["suite"]
                elapsed = rec["elapsed_seconds"]
                if not isinstance(suite, str) or not suite:
                    raise ValueError("bad suite")
                if isinstance(elapsed, bool) or not isinstance(elapsed, (int, float)):
                    raise ValueError("bad elapsed_seconds")
                elapsed = float(elapsed)
                if elapsed < 0:
                    raise ValueError("negative elapsed_seconds")
            except Exception:
                bad += 1
                continue
            suites.setdefault(suite, []).append(elapsed)
    return suites, bad, total


def analyse(suites, window):
    """Return list of per-suite result dicts, sorted by suite name."""
    results = []
    for suite in sorted(suites):
        samples = suites[suite]
        latest = samples[-1]
        prior_all = samples[:-1]
        prior = prior_all[-window:] if window > 0 else prior_all
        if prior:
            median = statistics.median(prior)
            diff = latest - median
            if median > 0:
                pct = diff / median * 100.0
            else:
                pct = float("inf") if latest > 0 else 0.0
        else:
            median = None
            diff = None
            pct = None
        if len(prior) < MIN_PRIOR_SAMPLES:
            verdict = "unknown"
        elif pct > WARNING_PCT and diff > WARNING_SECONDS:
            verdict = "warning"
        else:
            verdict = "ok"
        results.append({
            "suite": suite, "latest": latest, "median": median,
            "pct": pct, "diff": diff, "prior_samples": len(prior),
            "total_samples": len(samples), "verdict": verdict,
        })
    return results


def fmt(value, suffix=""):
    if value is None:
        return "n/a"
    if value == float("inf"):
        return "inf" + suffix
    return "%.3f%s" % (value, suffix)


def main(argv=None):
    args = parse_args(argv)
    try:
        suites, bad, total = load_samples(args.summary)
    except OSError as e:
        print("error: cannot read %s: %s" % (args.summary, e), file=sys.stderr)
        return 2
    results = analyse(suites, args.window)
    warnings = 0
    for r in results:
        if r["verdict"] == "warning":
            warnings += 1
        print("suite=%s latest_seconds=%s prior_median_seconds=%s "
              "change_pct=%s diff_seconds=%s prior_samples=%d "
              "total_samples=%d verdict=%s" % (
                  r["suite"], fmt(r["latest"]), fmt(r["median"]),
                  fmt(r["pct"]), fmt(r["diff"]), r["prior_samples"],
                  r["total_samples"], r["verdict"]))
    valid = sum(len(v) for v in suites.values())
    print("summary: suites=%d warning_suites=%d bad_lines=%d "
          "valid_records=%d total_lines=%d window=%s" % (
              len(results), warnings, bad, valid, total,
              args.window if args.window > 0 else "all"))
    return 1 if warnings else 0


if __name__ == "__main__":
    sys.exit(main())
