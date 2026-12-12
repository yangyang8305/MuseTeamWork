#!/usr/bin/env python3
"""probe_p95_regression.py — 探针 p95 回归判定（只读，不联网）。

读 probe-history.jsonl（每行 JSON，真实行形状：
{"ts": "<ISO8601 带时区>", "service": "ghostbus|fleet-ws|fleet-console",
 "ms": <number>, "ok": <bool>}，由 round_check2.py 落账），
按服务比较最近 24h 与此前 24h 的 p95 耗时（仅 ok=true 样本计入 p95，
与 probe_history_stats 口径一致）：

- 窗口划分：recent = (now-24h, now]，previous = (now-48h, now-24h]，
  边界时刻只落入一个窗口；未来样本（ts > now）与 48h 外样本忽略。
- p95：线性插值，rank = 0.95 * (n - 1)（与既有汇总口径一致）。
- regression：recent p95 涨幅严格超过 50% 且绝对涨幅严格超过 100ms
  （previous p95 为 0 时，绝对涨幅超过 100ms 即判 regression，
  pct_change 记为 null）。任一服务 regression 时退出码非 0。
- insufficient：任一窗口 ok 样本 < 5 时该服务标 insufficient，
  不参与 regression 判定（其余服务仍照常判定）。
- 坏行（非法 JSON、字段缺失/类型不对、ts 无时区、ms 为负或非有限数）
  跳过并计数；空行忽略不计数。

用法：
    probe_p95_regression.py [--input probe-history.jsonl]
                            [--now 2026-12-13T03:00:00+09:00] [--json]

--input 缺省为脚本同目录（仓库根）的 probe-history.jsonl。
--now 可注入时间（ISO8601，接受 Z 后缀；无时区按 UTC 处理）。
--json 输出与文本模式同字段的 JSON。

退出码：0 = 无 regression（含全部 insufficient）；1 = 有 regression；
2 = 无法执行（输入文件缺失/不可读、--now 解析失败）。

只用标准库；不写任何文件，不改落账逻辑。
"""

import argparse
import json
import math
import os
import sys
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_INPUT = os.path.join(HERE, "probe-history.jsonl")
MIN_SAMPLES = 5
REGRESSION_PCT = 50.0
REGRESSION_DELTA_MS = 100.0


def parse_ts(value):
    """ISO8601 字符串 -> aware datetime；失败返回 None。"""
    if not isinstance(value, str):
        return None
    try:
        ts = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if ts.tzinfo is None:
        return None
    return ts.astimezone(timezone.utc)


def load_history(path):
    """返回 (rows, bad_lines)。rows: [(ts, service, ms, ok), ...]。"""
    rows = []
    bad = 0
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
                if not isinstance(obj, dict):
                    raise ValueError("not an object")
                ts = parse_ts(obj["ts"])
                service = obj["service"]
                ms = obj["ms"]
                ok = obj["ok"]
                if ts is None:
                    raise ValueError("bad ts")
                if not isinstance(service, str) or not service:
                    raise ValueError("bad service")
                if isinstance(ms, bool) or not isinstance(ms, (int, float)):
                    raise ValueError("bad ms")
                ms = float(ms)
                if not math.isfinite(ms) or ms < 0:
                    raise ValueError("bad ms value")
                if not isinstance(ok, bool):
                    raise ValueError("bad ok")
            except (ValueError, KeyError, TypeError):
                bad += 1
                continue
            rows.append((ts, service, ms, ok))
    return rows, bad


def p95(values):
    """线性插值 p95；values 非空。"""
    ordered = sorted(values)
    if len(ordered) == 1:
        return float(ordered[0])
    rank = 0.95 * (len(ordered) - 1)
    lo, hi = math.floor(rank), math.ceil(rank)
    if lo == hi:
        return float(ordered[int(rank)])
    frac = rank - lo
    return ordered[lo] * (1 - frac) + ordered[hi] * frac


def window_stats(rows, service, start, end):
    """(start, end] 窗口内该服务的计数与 p95（仅 ok 样本）。"""
    mine = [r for r in rows if r[1] == service and start < r[0] <= end]
    ok_ms = [r[2] for r in mine if r[3]]
    return {
        "count": len(mine),
        "ok_count": len(ok_ms),
        "p95_ms": round(p95(ok_ms), 1) if len(ok_ms) >= MIN_SAMPLES else None,
        "_p95_raw": p95(ok_ms) if len(ok_ms) >= MIN_SAMPLES else None,
    }


def evaluate(rows, now):
    """返回 (services 列表, 是否有 regression)。"""
    recent_start = now - timedelta(hours=24)
    previous_start = now - timedelta(hours=48)
    names = sorted({r[1] for r in rows if previous_start < r[0] <= now})
    services = []
    any_regression = False
    for name in names:
        recent = window_stats(rows, name, recent_start, now)
        previous = window_stats(rows, name, previous_start, recent_start)
        entry = {
            "service": name,
            "status": "insufficient",
            "recent": {k: recent[k] for k in ("count", "ok_count", "p95_ms")},
            "previous": {k: previous[k]
                         for k in ("count", "ok_count", "p95_ms")},
            "delta_ms": None,
            "pct_change": None,
        }
        if recent["_p95_raw"] is not None and previous["_p95_raw"] is not None:
            delta = recent["_p95_raw"] - previous["_p95_raw"]
            entry["delta_ms"] = round(delta, 1)
            if previous["_p95_raw"] > 0:
                pct = delta / previous["_p95_raw"] * 100.0
                entry["pct_change"] = round(pct, 1)
                over_pct = pct > REGRESSION_PCT
            else:
                over_pct = delta > 0
            if over_pct and delta > REGRESSION_DELTA_MS:
                entry["status"] = "regression"
                any_regression = True
            else:
                entry["status"] = "ok"
        services.append(entry)
    return services, any_regression


def fmt_window(w):
    p95_text = f"{w['p95_ms']:.1f}ms" if w["p95_ms"] is not None else "n/a"
    return f"count={w['count']} ok={w['ok_count']} p95={p95_text}"


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="探针 p95 回归判定：最近 24h vs 此前 24h")
    parser.add_argument("--input", default=DEFAULT_INPUT,
                        help="probe-history.jsonl 路径（缺省仓库根同名文件）")
    parser.add_argument("--now", default=None,
                        help="注入当前时间（ISO8601，接受 Z；无时区按 UTC）")
    parser.add_argument("--json", action="store_true", help="JSON 输出")
    args = parser.parse_args(argv)

    if args.now is None:
        now = datetime.now(timezone.utc)
    else:
        now = parse_ts(args.now)
        if now is None:
            # --now 允许无时区（按 UTC），与历史行 ts 的严格口径分开
            try:
                naive = datetime.fromisoformat(
                    args.now.replace("Z", "+00:00"))
            except ValueError:
                naive = None
            if naive is None:
                print(f"error: cannot parse --now {args.now!r}",
                      file=sys.stderr)
                return 2
            now = naive.replace(tzinfo=timezone.utc)

    try:
        rows, bad_lines = load_history(args.input)
    except OSError as e:
        print(f"error: cannot read {args.input}: {e}", file=sys.stderr)
        return 2

    services, any_regression = evaluate(rows, now)
    report = {
        "now": now.isoformat(),
        "input": args.input,
        "bad_lines": bad_lines,
        "services": services,
        "regression": any_regression,
    }
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(f"probe p95 regression @ {report['now']} "
              f"input={args.input} bad_lines={bad_lines}")
        if not services:
            print("no samples in last 48h: insufficient")
        for s in services:
            delta = (f"{s['delta_ms']:+.1f}ms"
                     if s["delta_ms"] is not None else "n/a")
            pct = (f"{s['pct_change']:+.1f}%"
                   if s["pct_change"] is not None else "n/a")
            print(f"{s['service']}: {s['status']} "
                  f"recent[{fmt_window(s['recent'])}] "
                  f"previous[{fmt_window(s['previous'])}] "
                  f"delta={delta} pct={pct}")
        print("regression: " + ("yes" if any_regression else "no"))
    return 1 if any_regression else 0


if __name__ == "__main__":
    sys.exit(main())
