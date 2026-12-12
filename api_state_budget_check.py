#!/usr/bin/env python3
"""只读量测控制台 /api/state 的体积与耗时，并按预算判定。

量测内容：
  - 全量响应总字节数
  - 多次请求耗时（毫秒）取中位
  - 各顶层段（tasks/messages/alerts 等实际字段）的字节数与占比

预算线可配（参数），缺省值及依据：
  - --max-bytes 缺省 262144（256 KiB）：2026-12-12 实测现网约 87 KB，
    给约 3 倍余量；控制台每 10 秒自动刷新全量拉取，256 KiB/10s
    约 26 KB/s，再大就该分页/增量而不是继续全量。
  - --max-median-ms 缺省 3000：刷新周期 10 秒，中位耗时应远低于
    周期，取周期约 1/3 为线，留出抖动与渲染余量。

退出码：
  0  在预算内
  1  超预算（报告写明占大头的段）
  2  请求失败 / 本地样本文件读不了
  3  响应不是 JSON，或顶层不是对象

支持 --json 输出；支持 --file 对本地假响应文件样本判定（供测试
构造超预算样本，此时无网络耗时，中位耗时为 null、耗时预算不判定）。
凭证只从 --token-file 指定的文件读取并放进请求头，绝不打印令牌值。
只读：只发 GET，不改现网任何东西。
"""
import argparse
import json
import os
import statistics
import sys
import time
import urllib.error
import urllib.request

DEFAULT_URL = "http://100.126.115.63:8380/api/state"
DEFAULT_MAX_BYTES = 262144
DEFAULT_MAX_MEDIAN_MS = 3000.0

EXIT_OK = 0
EXIT_OVER_BUDGET = 1
EXIT_REQUEST_FAILED = 2
EXIT_NOT_JSON = 3


def section_sizes(obj):
    """各顶层段字节数：值按紧凑 JSON（ensure_ascii=False）编码后的长度。"""
    sizes = {}
    for key, value in obj.items():
        encoded = json.dumps(value, ensure_ascii=False,
                             separators=(",", ":")).encode("utf-8")
        sizes[key] = len(encoded)
    return sizes


def evaluate(total_bytes, median_ms, sections, max_bytes, max_median_ms):
    """按预算判定，返回 (violations, largest_section_name)。"""
    violations = []
    if total_bytes > max_bytes:
        violations.append(
            "total_bytes %d > max_bytes %d" % (total_bytes, max_bytes))
    if median_ms is not None and median_ms > max_median_ms:
        violations.append(
            "median_ms %.1f > max_median_ms %.1f" % (median_ms, max_median_ms))
    largest = max(sections, key=sections.get) if sections else None
    return violations, largest


def build_report(total_bytes, median_ms, samples_ms, obj,
                 max_bytes, max_median_ms, source):
    sections = section_sizes(obj)
    violations, largest = evaluate(total_bytes, median_ms, sections,
                                   max_bytes, max_median_ms)
    section_rows = [
        {
            "name": name,
            "bytes": size,
            "share_pct": round(size * 100.0 / total_bytes, 2)
            if total_bytes else 0.0,
        }
        for name, size in sorted(sections.items(),
                                 key=lambda kv: kv[1], reverse=True)
    ]
    return {
        "source": source,
        "total_bytes": total_bytes,
        "median_ms": round(median_ms, 1) if median_ms is not None else None,
        "samples_ms": [round(s, 1) for s in samples_ms],
        "sections": section_rows,
        "largest_section": largest,
        "budget": {"max_bytes": max_bytes, "max_median_ms": max_median_ms},
        "violations": violations,
        "over_budget": bool(violations),
    }


def fetch(url, token, token_header, timeout):
    """单次 GET，返回 (响应字节, 耗时毫秒)。"""
    headers = {}
    if token:
        headers[token_header] = token
    request = urllib.request.Request(url, headers=headers, method="GET")
    # 与舰队其他脚本一致：经环境 HTTPS_PROXY 的 3130 隧道代理访问内网。
    https_proxy = os.environ.get("HTTPS_PROXY", "")
    _h = https_proxy.split("://", 1)[-1].split("@")[-1].split(":")[0] if https_proxy else ""
    proxy = "http://%s:3130" % _h if _h else None
    opener = urllib.request.build_opener(
        urllib.request.ProxyHandler(
            {"http": proxy, "https": proxy} if proxy else {}))
    start = time.perf_counter()
    with opener.open(request, timeout=timeout) as resp:
        data = resp.read()
    return data, (time.perf_counter() - start) * 1000.0


def print_human(report):
    print("source: %s" % report["source"])
    print("total_bytes: %d (budget max_bytes=%d)"
          % (report["total_bytes"], report["budget"]["max_bytes"]))
    if report["median_ms"] is None:
        print("median_ms: n/a (local file sample, latency budget skipped)")
    else:
        print("median_ms: %.1f (budget max_median_ms=%.1f, samples_ms=%s)"
              % (report["median_ms"], report["budget"]["max_median_ms"],
                 report["samples_ms"]))
    print("sections (bytes, share_pct):")
    for row in report["sections"]:
        print("  %s: %d, %.2f%%" % (row["name"], row["bytes"],
                                     row["share_pct"]))
    if report["over_budget"]:
        print("OVER BUDGET: %s" % "; ".join(report["violations"]))
        if report["sections"]:
            top = report["sections"][0]
            print("largest section: %s (%d bytes, %.2f%%)"
                  % (top["name"], top["bytes"], top["share_pct"]))
    else:
        print("OK: within budget")


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="只读量测 /api/state 体积与耗时并按预算判定")
    parser.add_argument("--url", default=DEFAULT_URL)
    parser.add_argument("--file", default=None,
                        help="本地假响应文件样本（判定它，不发请求）")
    parser.add_argument("--samples", type=int, default=5,
                        help="请求次数，耗时取中位（缺省 5）")
    parser.add_argument("--max-bytes", type=int, default=DEFAULT_MAX_BYTES)
    parser.add_argument("--max-median-ms", type=float,
                        default=DEFAULT_MAX_MEDIAN_MS)
    parser.add_argument("--timeout", type=float, default=30.0)
    parser.add_argument("--token-file", default=None,
                        help="凭证文件路径，只读入请求头，绝不打印")
    parser.add_argument("--token-header", default="x-fleet-token")
    parser.add_argument("--json", action="store_true", help="JSON 输出")
    args = parser.parse_args(argv)

    token = None
    if args.token_file:
        try:
            with open(args.token_file, encoding="utf-8") as fh:
                token = fh.read().strip()
        except OSError as exc:
            print("error: cannot read token file: %s" % exc, file=sys.stderr)
            return EXIT_REQUEST_FAILED

    samples_ms = []
    if args.file:
        try:
            with open(args.file, "rb") as fh:
                data = fh.read()
        except OSError as exc:
            print("error: cannot read sample file: %s" % exc, file=sys.stderr)
            return EXIT_REQUEST_FAILED
        source = "file:%s" % args.file
        median_ms = None
    else:
        data = None
        for _ in range(max(1, args.samples)):
            try:
                data, elapsed_ms = fetch(args.url, token,
                                         args.token_header, args.timeout)
            except (urllib.error.URLError, OSError) as exc:
                print("error: request failed: %s" % exc, file=sys.stderr)
                return EXIT_REQUEST_FAILED
            samples_ms.append(elapsed_ms)
        source = args.url
        median_ms = statistics.median(samples_ms)

    try:
        obj = json.loads(data.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        print("error: response is not JSON: %s" % exc, file=sys.stderr)
        return EXIT_NOT_JSON
    if not isinstance(obj, dict):
        print("error: top level is not a JSON object", file=sys.stderr)
        return EXIT_NOT_JSON

    report = build_report(len(data), median_ms, samples_ms, obj,
                          args.max_bytes, args.max_median_ms, source)
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print_human(report)
    return EXIT_OVER_BUDGET if report["over_budget"] else EXIT_OK


if __name__ == "__main__":
    sys.exit(main())
