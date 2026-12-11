#!/usr/bin/env python3
"""probe_history_stats.py — 三服务探针响应时间历史与抖动统计（任务 #908）。

只用 Python 标准库，不连网、不读密钥。

历史文件为 JSONL，每行一个探针结果：
    {"ts": "2026-12-11T07:51:00+00:00", "service": "ghostbus",
     "ms": 123.4, "ok": true}
service 取 ghostbus / fleet-ws / fleet-console 三者之一。

用法：
    probe_history_stats.py --append <service> <ms> <ok> [--file 路径]
        追加一行，ts 自动取当前 UTC 时间（ISO 带时区）。
        ok 接受 true/false/1/0/yes/no（大小写不敏感）。
    probe_history_stats.py --stats [--hours 24] [--file 路径] [--json]
        输出每服务笔数、成功率、中位、p95、抖动（p95-中位），毫秒 1 位小数。

口径：
    - 分位数用线性插值（type-7，同 numpy 默认 linear）：
      排序后 rank = p/100 * (n-1)，在相邻两点间线性插值。
    - 窗口按 ts 过滤：now-hours <= ts <= now（--now 可注入参考时刻，
      供测试与复盘；缺省为当前 UTC）。
    - 坏行（非 JSON、缺字段、ts 无法解析或无时区、service 不在三服务内、
      ms 非数字/为负/为布尔、ok 非布尔）跳过并计数（bad_lines）。
    - ok=false 计入笔数与成功率分母，但不计入耗时分位数。
    - 成功笔数 < 5 标 insufficient，中位/p95/抖动不给（null / -），
      不参与阈值判定，避免假分位。
    - 阈值：p95 > 2000ms 或抖动 > 1500ms 输出 warning 行且退出码 10；
      常量可由环境变量 PROBE_P95_WARN_MS / PROBE_JITTER_WARN_MS 覆盖，
      也可用 --p95-warn-ms / --jitter-warn-ms 显式指定（优先级最高）。
    - 无 warning 退出 0；输入文件缺失、全部为坏行、窗口内无有效行、
      参数错误退出 2（与 warning 的 10 区分）并打印原因。
"""
import argparse
import json
import math
import os
import sys
from datetime import datetime, timedelta, timezone

SERVICES = ("ghostbus", "fleet-ws", "fleet-console")
DEFAULT_FILE = "probe_history.jsonl"
MIN_SAMPLES = 5
DEFAULT_P95_WARN_MS = 2000.0
DEFAULT_JITTER_WARN_MS = 1500.0


def parse_ts(value):
    """解析 ISO 时间戳，要求带时区；失败返回 None。"""
    if not isinstance(value, str):
        return None
    text = value.strip()
    if text.endswith(("Z", "z")):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    if dt.tzinfo is None:
        return None
    return dt.astimezone(timezone.utc)


def percentile(sorted_values, p):
    """线性插值分位数（type-7）。sorted_values 须非空且已排序。"""
    n = len(sorted_values)
    if n == 1:
        return float(sorted_values[0])
    rank = (p / 100.0) * (n - 1)
    lo = math.floor(rank)
    hi = math.ceil(rank)
    if lo == hi:
        return float(sorted_values[int(rank)])
    frac = rank - lo
    return float(sorted_values[lo]) * (1 - frac) + float(sorted_values[hi]) * frac


def parse_ok(value):
    """解析 --append 的 ok 参数；无法识别返回 None。"""
    v = str(value).strip().lower()
    if v in ("true", "1", "yes", "y", "ok"):
        return True
    if v in ("false", "0", "no", "n", "fail"):
        return False
    return None


def valid_row(obj):
    """校验一行历史记录，返回 (ts, service, ms, ok) 或 None（坏行）。"""
    if not isinstance(obj, dict):
        return None
    ts = parse_ts(obj.get("ts"))
    service = obj.get("service")
    ms = obj.get("ms")
    ok = obj.get("ok")
    if ts is None or service not in SERVICES:
        return None
    if isinstance(ms, bool) or not isinstance(ms, (int, float)):
        return None
    if not math.isfinite(ms) or ms < 0:
        return None
    if not isinstance(ok, bool):
        return None
    return ts, service, float(ms), ok


def load_history(path):
    """读 JSONL 历史，返回 (rows, bad_lines)。文件缺失抛 FileNotFoundError。"""
    rows = []
    bad = 0
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except ValueError:
                bad += 1
                continue
            row = valid_row(obj)
            if row is None:
                bad += 1
            else:
                rows.append(row)
    return rows, bad


def compute_stats(rows, now, hours, p95_warn, jitter_warn):
    """按窗口过滤并计算每服务统计，返回 (services_dict, warnings_list)。"""
    start = now - timedelta(hours=hours)
    in_window = [r for r in rows if start <= r[0] <= now]
    services = {}
    warnings = []
    for name in SERVICES:
        mine = [r for r in in_window if r[1] == name]
        total = len(mine)
        ok_ms = sorted(r[2] for r in mine if r[3])
        ok_count = len(ok_ms)
        entry = {
            "count": total,
            "ok_count": ok_count,
            "success_rate_pct": round(100.0 * ok_count / total, 1) if total else None,
            "median_ms": None,
            "p95_ms": None,
            "jitter_ms": None,
            "status": "insufficient",
            "warnings": [],
        }
        if ok_count >= MIN_SAMPLES:
            median = percentile(ok_ms, 50)
            p95 = percentile(ok_ms, 95)
            jitter = p95 - median
            entry.update(
                median_ms=round(median, 1),
                p95_ms=round(p95, 1),
                jitter_ms=round(jitter, 1),
                status="ok",
            )
            if p95 > p95_warn:
                entry["warnings"].append(
                    f"warning: {name} p95 {p95:.1f}ms > {p95_warn:.1f}ms")
            if jitter > jitter_warn:
                entry["warnings"].append(
                    f"warning: {name} jitter {jitter:.1f}ms > {jitter_warn:.1f}ms")
            warnings.extend(entry["warnings"])
        services[name] = entry
    return services, warnings, len(in_window)


def threshold(cli_value, env_name, default):
    if cli_value is not None:
        return cli_value
    raw = os.environ.get(env_name)
    if raw:
        try:
            return float(raw)
        except ValueError:
            pass
    return default


def do_append(args):
    service, ms_raw, ok_raw = args.append
    if service not in SERVICES:
        print(f"error: service must be one of {', '.join(SERVICES)}", file=sys.stderr)
        return 2
    try:
        ms = float(ms_raw)
    except ValueError:
        print(f"error: ms is not a number: {ms_raw!r}", file=sys.stderr)
        return 2
    if not math.isfinite(ms) or ms < 0:
        print("error: ms must be a finite number >= 0", file=sys.stderr)
        return 2
    ok = parse_ok(ok_raw)
    if ok is None:
        print(f"error: ok must be true/false, got {ok_raw!r}", file=sys.stderr)
        return 2
    now = parse_ts(args.now) if args.now else datetime.now(timezone.utc)
    if now is None:
        print(f"error: --now is not an ISO timestamp with timezone: {args.now!r}",
              file=sys.stderr)
        return 2
    record = {"ts": now.isoformat(), "service": service, "ms": ms, "ok": ok}
    try:
        with open(args.file, "a", encoding="utf-8") as f:
            f.write(json.dumps(record, ensure_ascii=False) + "\n")
    except OSError as e:
        print(f"error: cannot append to {args.file}: {e}", file=sys.stderr)
        return 2
    print(json.dumps(record, ensure_ascii=False))
    return 0


def do_stats(args):
    if args.hours <= 0:
        print("error: --hours must be > 0", file=sys.stderr)
        return 2
    now = parse_ts(args.now) if args.now else datetime.now(timezone.utc)
    if now is None:
        print(f"error: --now is not an ISO timestamp with timezone: {args.now!r}",
              file=sys.stderr)
        return 2
    try:
        rows, bad = load_history(args.file)
    except FileNotFoundError:
        print(f"error: history file not found: {args.file}", file=sys.stderr)
        return 2
    except OSError as e:
        print(f"error: cannot read {args.file}: {e}", file=sys.stderr)
        return 2
    if not rows:
        print(f"error: no valid rows in {args.file} (bad_lines={bad})",
              file=sys.stderr)
        return 2
    p95_warn = threshold(args.p95_warn_ms, "PROBE_P95_WARN_MS", DEFAULT_P95_WARN_MS)
    jitter_warn = threshold(args.jitter_warn_ms, "PROBE_JITTER_WARN_MS",
                            DEFAULT_JITTER_WARN_MS)
    services, warnings, in_window = compute_stats(
        rows, now, args.hours, p95_warn, jitter_warn)
    if in_window == 0:
        print(f"error: no rows within last {args.hours}h in {args.file} "
              f"(bad_lines={bad})", file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps({
            "file": args.file,
            "hours": args.hours,
            "generated_at": now.isoformat(),
            "bad_lines": bad,
            "rows_in_window": in_window,
            "thresholds": {"p95_warn_ms": p95_warn, "jitter_warn_ms": jitter_warn},
            "services": services,
            "warnings": warnings,
        }, ensure_ascii=False, indent=2))
    else:
        print(f"probe history stats: last {args.hours}h, "
              f"rows_in_window={in_window}, bad_lines={bad}")
        for name in SERVICES:
            s = services[name]
            rate = (f"{s['success_rate_pct']:.1f}%"
                    if s["success_rate_pct"] is not None else "-")
            if s["status"] == "insufficient":
                print(f"{name}: count={s['count']} ok={s['ok_count']} "
                      f"success={rate} insufficient "
                      f"(need >={MIN_SAMPLES} ok samples)")
            else:
                print(f"{name}: count={s['count']} ok={s['ok_count']} "
                      f"success={rate} median={s['median_ms']:.1f}ms "
                      f"p95={s['p95_ms']:.1f}ms jitter={s['jitter_ms']:.1f}ms")
        for w in warnings:
            print(w)
    return 10 if warnings else 0


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="三服务探针响应时间历史与抖动统计")
    parser.add_argument("--append", nargs=3, metavar=("SERVICE", "MS", "OK"),
                        help="追加一行探针结果（ts 自动 now UTC）")
    parser.add_argument("--stats", action="store_true", help="输出窗口统计")
    parser.add_argument("--hours", type=float, default=24.0,
                        help="统计窗口小时数（默认 24）")
    parser.add_argument("--file", default=DEFAULT_FILE,
                        help=f"历史 JSONL 路径（默认 {DEFAULT_FILE}）")
    parser.add_argument("--json", action="store_true", help="结构化 JSON 输出")
    parser.add_argument("--now", default=None,
                        help="参考时刻 ISO 带时区（默认当前 UTC，供测试/复盘）")
    parser.add_argument("--p95-warn-ms", type=float, default=None,
                        help="p95 warning 阈值（默认 2000，或环境变量 "
                             "PROBE_P95_WARN_MS）")
    parser.add_argument("--jitter-warn-ms", type=float, default=None,
                        help="抖动 warning 阈值（默认 1500，或环境变量 "
                             "PROBE_JITTER_WARN_MS）")
    args = parser.parse_args(argv)
    if bool(args.append) == bool(args.stats):
        parser.error("exactly one of --append / --stats is required")
    if args.append:
        return do_append(args)
    return do_stats(args)


if __name__ == "__main__":
    sys.exit(main())
