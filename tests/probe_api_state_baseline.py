#!/usr/bin/env python3
"""probe_api_state_baseline.py - /api/state 响应体积与耗时基线复核探测脚本。

任务 #734（2026-12-09）：对现网控制台 GET /api/state 做响应体积与耗时基线复核。

实测依据（2026-12-09 11:12 UTC，经组网代理 curl 采样，控制台
http://100.126.115.63:8380/api/state）：
  5 次采样（字节数 / 耗时 ms）：
    #1  55083 / 1528.965
    #2  55083 /  834.645
    #3  55083 /  850.869
    #4  55083 /  881.170
    #5  55083 /  859.552
  字节数均值 55083，p95 55083；耗时均值 991.04 ms，p95 1528.965 ms。
  差量对照（sinceSeq=5484）：55083 字节 / 1574.398 ms，与全量相同——
  但 5484 是过期序号（请求时当前 seq 已是 5489），服务端返回全量是
  正确行为，不是未做差量裁剪。总管 2026-12-09 19:49 轮用新鲜序号复测：
  先取 /api/state 得 seq=5495，再取 ?sinceSeq=5495 只回 28 字节
  {"seq":5495,"changed":false}，#705 差量正常工作。用本脚本做差量
  对照时 --since-seq 须传请求时刻的最新 seq，否则 ratio 恒为 1.0。

阈值 = 本次实测均值的 2 倍（2026-12-09 定）：
  BYTES_THRESHOLD = 2 * 55083   = 110166 字节
  MS_THRESHOLD    = 2 * 991.04  =  1982.08 ms
判定口径（任一超限即 FAIL）：
  字节数均值或 p95 超过 BYTES_THRESHOLD，或耗时均值或 p95 超过
  MS_THRESHOLD。p95 采用 nearest-rank（ceil(p/100 * n) 个顺序统计量）。

用法（标准库 only，不读任何令牌）：
  python3 tests/probe_api_state_baseline.py [--samples N] [--url URL]
      [--since-seq SEQ] [--proxy PROXY]
  默认采样 5 次；打印采样表、均值/p95 与阈值判定；PASS 退出 0，
  FAIL 退出 1，采样出错退出 2。
  --proxy 未给时从环境变量 HTTPS_PROXY 派生：把端口改成 3130
  （组网代理，见任务说明）；无代理变量时直连。
"""
import argparse
import math
import os
import sys
import time
import urllib.request

BASE_URL = "http://100.126.115.63:8380/api/state"

# 本次实测均值（2026-12-09，见文件头注释）。
BASE_MEAN_BYTES = 55083
BASE_MEAN_MS = 991.04
# 阈值 = 实测均值的 2 倍。
BYTES_THRESHOLD = 2 * BASE_MEAN_BYTES      # 110166 字节
MS_THRESHOLD = 2 * BASE_MEAN_MS            # 1982.08 ms

DEFAULT_SAMPLES = 5


def derive_tunnel_proxy():
    """从运行时 HTTPS_PROXY 派生组网代理（端口改成 3130）。"""
    hp = os.environ.get("HTTPS_PROXY", "")
    if not hp:
        return None
    _host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
    return "http://%s:3130" % _host if _host else None


def real_fetcher(url, proxy, timeout=30):
    """真实取数：GET url，经 proxy（如有），返回 (响应字节数, 耗时 ms)。"""
    handlers = []
    if proxy:
        handlers.append(urllib.request.ProxyHandler({"http": proxy, "https": proxy}))
    opener = urllib.request.build_opener(*handlers)
    start = time.perf_counter()
    with opener.open(url, timeout=timeout) as resp:
        body = resp.read()
        status = resp.status
    elapsed_ms = (time.perf_counter() - start) * 1000.0
    if status != 200:
        raise RuntimeError("HTTP %s from %s" % (status, url))
    return len(body), elapsed_ms


def sample_once(url, fetcher):
    """一次采样，返回 {"bytes": int, "ms": float}。"""
    nbytes, ms = fetcher(url)
    return {"bytes": int(nbytes), "ms": float(ms)}


def run_samples(url, count, fetcher):
    """连续采样 count 次，返回采样列表。"""
    return [sample_once(url, fetcher) for _ in range(count)]


def percentile_nearest_rank(values, pct):
    """nearest-rank 百分位：排序后取第 ceil(pct/100 * n) 个（1-based）。"""
    if not values:
        raise ValueError("percentile of empty list")
    ordered = sorted(values)
    rank = math.ceil(pct / 100.0 * len(ordered))
    return ordered[max(1, rank) - 1]


def compute_stats(samples):
    """从采样列表算体积与耗时的均值/min/max/p95。"""
    if not samples:
        raise ValueError("no samples")
    out = {}
    for key in ("bytes", "ms"):
        vals = [s[key] for s in samples]
        out[key] = {
            "mean": sum(vals) / len(vals),
            "min": min(vals),
            "max": max(vals),
            "p95": percentile_nearest_rank(vals, 95),
        }
    return out


def evaluate(stats):
    """阈值判定：返回 (pass_bool, [超限原因...])。"""
    reasons = []
    if stats["bytes"]["mean"] > BYTES_THRESHOLD:
        reasons.append("mean bytes %.1f > threshold %d"
                       % (stats["bytes"]["mean"], BYTES_THRESHOLD))
    if stats["bytes"]["p95"] > BYTES_THRESHOLD:
        reasons.append("p95 bytes %.1f > threshold %d"
                       % (stats["bytes"]["p95"], BYTES_THRESHOLD))
    if stats["ms"]["mean"] > MS_THRESHOLD:
        reasons.append("mean ms %.3f > threshold %.2f"
                       % (stats["ms"]["mean"], MS_THRESHOLD))
    if stats["ms"]["p95"] > MS_THRESHOLD:
        reasons.append("p95 ms %.3f > threshold %.2f"
                       % (stats["ms"]["p95"], MS_THRESHOLD))
    return (not reasons), reasons


def compare_delta(full_stats, delta_sample):
    """差量对比：返回 {"delta_bytes", "delta_ms", "ratio"}，
    ratio = 差量字节数 / 全量字节数均值（1.0 表示与全量相同，未裁剪）。"""
    ratio = delta_sample["bytes"] / full_stats["bytes"]["mean"]
    return {
        "delta_bytes": delta_sample["bytes"],
        "delta_ms": delta_sample["ms"],
        "ratio": ratio,
    }


def format_table(samples):
    """采样表文本：表头 + 每行（序号、字节数、耗时 ms）。"""
    lines = ["#  bytes  ms"]
    for i, s in enumerate(samples, 1):
        lines.append("%d  %d  %.3f" % (i, s["bytes"], s["ms"]))
    return "\n".join(lines)


def parse_args(argv=None):
    p = argparse.ArgumentParser(description="Probe /api/state baseline.")
    p.add_argument("--url", default=BASE_URL, help="state endpoint URL")
    p.add_argument("--samples", type=int, default=DEFAULT_SAMPLES,
                   help="number of samples (default 5)")
    p.add_argument("--since-seq", default=None,
                   help="if given, one extra ?sinceSeq= request for delta comparison")
    p.add_argument("--proxy", default=None,
                   help="proxy URL; default derives tunnel proxy from HTTPS_PROXY")
    return p.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    if args.samples < 1:
        print("error: --samples must be >= 1", file=sys.stderr)
        return 2
    proxy = args.proxy if args.proxy is not None else derive_tunnel_proxy()
    fetcher = lambda url: real_fetcher(url, proxy)
    try:
        samples = run_samples(args.url, args.samples, fetcher)
    except Exception as e:
        print("error: sampling failed: %s" % e, file=sys.stderr)
        return 2
    stats = compute_stats(samples)
    ok, reasons = evaluate(stats)

    print("GET %s  (samples=%d, proxy=%s)"
          % (args.url, args.samples, "tunnel:3130" if proxy else "direct"))
    print(format_table(samples))
    print("bytes: mean=%.1f min=%d max=%d p95=%.1f"
          % (stats["bytes"]["mean"], stats["bytes"]["min"],
             stats["bytes"]["max"], stats["bytes"]["p95"]))
    print("ms:    mean=%.3f min=%.3f max=%.3f p95=%.3f"
          % (stats["ms"]["mean"], stats["ms"]["min"],
             stats["ms"]["max"], stats["ms"]["p95"]))
    print("thresholds: bytes=%d ms=%.2f (2x measured mean 2026-12-09)"
          % (BYTES_THRESHOLD, MS_THRESHOLD))
    if args.since_seq is not None:
        try:
            delta = sample_once("%s?sinceSeq=%s" % (args.url, args.since_seq), fetcher)
            cmp_ = compare_delta(stats, delta)
            print("delta sinceSeq=%s: bytes=%d ms=%.3f ratio=%.3f"
                  % (args.since_seq, cmp_["delta_bytes"], cmp_["delta_ms"],
                     cmp_["ratio"]))
            if cmp_["ratio"] >= 1.0:
                print("delta note: ratio 1.0 means the given sinceSeq is "
                      "behind current seq; server correctly returned full "
                      "state (a fresh sinceSeq returns 28-byte "
                      "changed:false)")
        except Exception as e:
            print("error: delta request failed: %s" % e, file=sys.stderr)
            return 2
    print("verdict: %s" % ("PASS" if ok else "FAIL"))
    for r in reasons:
        print("  over threshold: " + r)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
