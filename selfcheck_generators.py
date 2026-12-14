#!/usr/bin/env python3
"""selfcheck_generators.py — 系统自检 4 项周期生成器（任务 #1287，只用标准库）。

四项与现网 console 读取的固定文件同格式（字段对齐 2026-12-14 实抓样本）：
  dep-cooldown    旧文件清理核查/deps 冷却 -> dep-cooldown-latest.json
                  {checkedAt, pendingCooldown, adoptable, exceptionMissingBasis}
  archive-trigger 归档触发判定 -> archive-trigger-latest.json
                  {decision, reason, consecutive_warn_or_above,
                   required_consecutive, latest_level, tasks, tasks_detail,
                   seq, history_entries, bad_lines, mode, at}
  suite-duration  测试耗时趋势 -> suite-duration-trend-latest.json
                  {generatedAt, window, suites:[{suite, latest, median, pct,
                   diff, prior_samples, total_samples, verdict}], summary}
  probe-summary   探针 24h p95/抖动 -> probe-summary.json
                  {generatedAt, windowHours, services:{name:{count, p95Ms,
                   jitterMs, insufficient}}}

真实执行原则：每项都读真实输入并现场计算；输入缺失/畸形时报错退出
（archive 历史不可读是判定本身，写 unreadable-history 并退出 1），
绝不写样本数据、绝不只刷时间戳。输出原子写（临时文件 + rename）。

用法：
  selfcheck_generators.py dep-cooldown --deps deps.json --out dep-cooldown-latest.json
  selfcheck_generators.py archive-trigger --history relay_volume_history.jsonl \
      --out archive-trigger-latest.json
  selfcheck_generators.py suite-duration --run-summary run-summary.jsonl \
      --out suite-duration-trend-latest.json
  selfcheck_generators.py probe-summary --history probe-history.jsonl \
      --out probe-summary.json [--url ghostbus=http://127.0.0.1:8377/ ...]
  selfcheck_generators.py all --out-dir <共享区根> --deps ... --history ... \
      --run-summary ... --probe-history ...

退出码：0 成功；1 判定为异常态（archive 不可读/触发、probe 全失败）但
已真实落盘；2 输入缺失/格式错误，未落盘（不覆盖旧文件冒充新鲜）。
"""
import argparse
import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone

TOKYO = timezone(timedelta(hours=9), "Asia/Tokyo")
ADVISORY_RE = re.compile(
    r"^(CVE-\d{4}-\d{4,}|GHSA-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4})$",
    re.IGNORECASE)
DEFAULT_PROBE_URLS = {
    "ghostbus": "http://127.0.0.1:8377/",
    "fleet-ws": "http://127.0.0.1:8378/",
    "fleet-console": "http://127.0.0.1:8380/",
}


class InputError(Exception):
    pass


def now_iso():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def atomic_write_json(path, obj, indent=None):
    directory = os.path.dirname(os.path.abspath(path))
    os.makedirs(directory, exist_ok=True)
    tmp = os.path.join(directory, ".%s.tmp-%d" % (os.path.basename(path),
                                                  os.getpid()))
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=indent)
        f.write("\n")
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def read_jsonl(path):
    """返回 (records, bad_lines)。文件缺失抛 InputError。"""
    try:
        with open(path, encoding="utf-8") as f:
            lines = f.readlines()
    except OSError as ex:
        raise InputError("cannot read %s: %s" % (path, ex.strerror or ex))
    records, bad = [], 0
    for line in lines:
        line = line.strip()
        if not line:
            continue
        try:
            rec = json.loads(line)
        except json.JSONDecodeError:
            bad += 1
            continue
        if isinstance(rec, dict):
            records.append(rec)
        else:
            bad += 1
    return records, bad


# ---------- 1. dep-cooldown（旧文件清理核查 / deps 冷却，#902/#910 口径） ----------

def parse_published(value, where):
    if value is None or value == "":
        return None
    if not isinstance(value, str):
        raise InputError("%s: candidate_published_at 须为字符串或 null" % where)
    text = value.strip()
    try:
        return date.fromisoformat(text)
    except ValueError:
        pass
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        raise InputError("%s: candidate_published_at 无法解析: %r"
                         % (where, value))
    if dt.tzinfo is not None:
        dt = dt.astimezone(TOKYO)
    return dt.date()


def judge_dep(item, today, cooldown_days=14):
    """返回 可采用/待冷却/例外可采用/例外缺依据/未知（#902 规则）。"""
    advisory = str(item.get("advisory_id") or item.get("cve")
                   or item.get("ghsa") or "").strip()
    published = parse_published(
        item.get("candidate_published_at", item.get("published_at")),
        item.get("name", "?"))
    if item.get("security_fix"):
        if advisory and ADVISORY_RE.match(advisory):
            return "例外可采用"
        return "例外缺依据"
    if published is None:
        return "未知"
    if (today - published).days >= cooldown_days:
        return "可采用"
    return "待冷却"


def gen_dep_cooldown(deps_path, today=None, cooldown_days=14):
    try:
        with open(deps_path, encoding="utf-8") as f:
            data = json.load(f)
    except OSError as ex:
        raise InputError("cannot read deps manifest %s: %s"
                         % (deps_path, ex.strerror or ex))
    except json.JSONDecodeError as ex:
        raise InputError("deps manifest %s 不是合法 JSON: %s" % (deps_path, ex))
    deps = data.get("dependencies") if isinstance(data, dict) else data
    if not isinstance(deps, list):
        raise InputError("deps manifest 须为列表或含 dependencies 列表的对象")
    for i, item in enumerate(deps):
        if not isinstance(item, dict) or not item.get("name") \
                or not item.get("candidate_version"):
            raise InputError("dependencies[%d] 缺 name/candidate_version" % i)
    today = today or datetime.now(TOKYO).date()
    counts = {"待冷却": 0, "未知": 0, "可采用": 0, "例外可采用": 0,
              "例外缺依据": 0}
    for item in deps:
        counts[judge_dep(item, today, cooldown_days)] += 1
    # 未知（发布时间缺失）不默认放行，计入待观察 pendingCooldown。
    return {
        "checkedAt": now_iso(),
        "pendingCooldown": counts["待冷却"] + counts["未知"],
        "adoptable": counts["可采用"] + counts["例外可采用"],
        "exceptionMissingBasis": counts["例外缺依据"],
    }


# ---------- 2. archive-trigger（归档触发判定，#975 口径） ----------

def gen_archive_trigger(history_path, required=3):
    """历史每行须含 level（ok/warn/critical）；返回 (obj, exit_code)。"""
    base = {"required_consecutive": required, "mode": "live",
            "at": datetime.now(TOKYO).isoformat(timespec="seconds")}
    try:
        records, bad = read_jsonl(history_path)
    except InputError as ex:
        return ({**base, "decision": "unreadable-history",
                 "reason": "cannot read history %s" % ex,
                 "consecutive_warn_or_above": 0, "latest_level": None,
                 "tasks": None, "tasks_detail": None, "seq": None,
                 "history_entries": 0, "bad_lines": 0}, 1)
    levels = []
    valid = []
    for rec in records:
        level = rec.get("level", rec.get("latest_level"))
        if level in ("ok", "warn", "critical"):
            levels.append(level)
            valid.append(rec)
        else:
            bad += 1
    consecutive = 0
    for level in reversed(levels):
        if level in ("warn", "critical"):
            consecutive += 1
        else:
            break
    latest = levels[-1] if levels else None
    last = valid[-1] if valid else {}
    # #975 原口径：历史行 tasks 是明细 dict，输出 tasks=tasks.total
    # 数值、tasks_detail=明细 dict（勿写反）。
    tasks_detail = last.get("tasks")
    if not isinstance(tasks_detail, dict):
        tasks_detail = last.get("tasks_detail")
    if not isinstance(tasks_detail, dict):
        tasks_detail = None
    total = tasks_detail.get("total") if tasks_detail else None
    if isinstance(total, bool) or not isinstance(total, (int, float)) \
            or (isinstance(total, float) and not total.is_integer()):
        total = last.get("tasks") if isinstance(last.get("tasks"), int) \
            and not isinstance(last.get("tasks"), bool) else None
    else:
        total = int(total)
    seq = last.get("seq")
    if isinstance(seq, bool) or not isinstance(seq, (int, float)) \
            or (isinstance(seq, float) and not seq.is_integer()):
        seq = None
    else:
        seq = int(seq)
    if len(levels) < required:
        decision = "insufficient-history"
    elif consecutive >= required:
        decision = "trigger"
    else:
        decision = "no-trigger"
    obj = {**base, "decision": decision,
           "reason": "last %d entries, consecutive warn-or-above %d/%d"
                     % (len(levels), consecutive, required),
           "consecutive_warn_or_above": consecutive,
           "latest_level": latest,
           "tasks": total, "tasks_detail": tasks_detail,
           "seq": seq, "history_entries": len(levels),
           "bad_lines": bad}
    return obj, (1 if decision == "trigger" else 0)


# ---------- 3. suite-duration（测试耗时趋势，#1014 口径） ----------

def median(values):
    s = sorted(values)
    n = len(s)
    if n == 0:
        return None
    mid = n // 2
    return s[mid] if n % 2 else (s[mid - 1] + s[mid]) / 2


def gen_suite_duration(run_summary_path, window=20, warn_pct=50.0):
    records, bad = read_jsonl(run_summary_path)
    by_suite = {}
    valid = 0
    for rec in records:
        suite, elapsed = rec.get("suite"), rec.get("elapsed_seconds")
        if not isinstance(suite, str) or not suite \
                or not isinstance(elapsed, (int, float)) \
                or isinstance(elapsed, bool) or elapsed < 0:
            bad += 1
            continue
        by_suite.setdefault(suite, []).append(float(elapsed))
        valid += 1
    if not by_suite:
        raise InputError("run-summary %s 无有效 suite 记录" % run_summary_path)
    suites = []
    for suite in sorted(by_suite):
        samples = by_suite[suite]
        latest = samples[-1]
        prior = samples[-1 - window:-1] if len(samples) > 1 else []
        med = median(prior)
        if med is None:
            pct = diff = None
            verdict = "unknown"
        else:
            diff = latest - med
            pct = (diff / med * 100) if med > 0 else (
                "inf" if latest > 0 else 0.0)
            verdict = "warning" if (pct == "inf" or pct >= warn_pct) else "ok"
        suites.append({"suite": suite, "latest": latest, "median": med,
                       "pct": pct, "diff": diff,
                       "prior_samples": len(prior),
                       "total_samples": len(samples), "verdict": verdict})
    return {"generatedAt": now_iso(), "window": window, "suites": suites,
            "summary": {"suites": len(suites),
                        "warning_suites": sum(1 for s in suites
                                              if s["verdict"] == "warning"),
                        "bad_lines": bad, "valid_records": valid,
                        "total_lines": valid + bad}}


# ---------- 4. probe-summary（探针 24h p95/抖动，#972 口径） ----------

def percentile(values, q):
    """最近秩法：p95 = 排序后第 ceil(0.95*n) 个（1 起）。"""
    if not values:
        return None
    s = sorted(values)
    rank = max(1, math.ceil(q * len(s)))
    return s[rank - 1]


def probe_once(url, timeout=5.0, opener=None):
    """真实 HTTP GET 计时；任何 HTTP 响应（含 4xx）算服务可达样本。"""
    opener = opener or urllib.request.build_opener()
    start = time.monotonic()
    try:
        with opener.open(url, timeout=timeout) as resp:
            resp.read(1024)
            status = resp.status
    except urllib.error.HTTPError as ex:
        status = ex.code
    except Exception:
        return None
    return {"ms": round((time.monotonic() - start) * 1000, 1),
            "status": status}


def gen_probe_summary(history_path, urls=None, window_hours=24,
                      min_samples=5, probe_fn=None, now=None):
    """先真实探活各服务并追加历史，再按窗口算 p95/抖动（p95-中位）。"""
    urls = urls or DEFAULT_PROBE_URLS
    probe_fn = probe_fn or probe_once
    now = now or datetime.now(timezone.utc)
    samples = []
    if history_path and os.path.exists(history_path):
        samples, _ = read_jsonl(history_path)
    fresh = []
    for name, url in urls.items():
        result = probe_fn(url)
        if result is not None:
            fresh.append({"at": now.isoformat().replace("+00:00", "Z"),
                          "service": name, "ms": result["ms"],
                          "status": result.get("status")})
    if history_path and fresh:
        with open(history_path, "a", encoding="utf-8") as f:
            for rec in fresh:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    cutoff = now - timedelta(hours=window_hours)
    services = {}
    for name in urls:
        vals = []
        for rec in samples + fresh:
            if rec.get("service") != name:
                continue
            try:
                at = datetime.fromisoformat(
                    str(rec["at"]).replace("Z", "+00:00"))
                ms = float(rec["ms"])
            except (KeyError, TypeError, ValueError):
                continue
            if at.tzinfo is None:
                at = at.replace(tzinfo=timezone.utc)
            if cutoff <= at <= now + timedelta(minutes=5):
                vals.append(ms)
        if len(vals) < min_samples:
            services[name] = {"count": len(vals), "p95Ms": None,
                              "jitterMs": None, "insufficient": True}
        else:
            p95 = percentile(vals, 0.95)
            services[name] = {"count": len(vals), "p95Ms": round(p95, 1),
                              "jitterMs": round(p95 - median(vals), 1),
                              "insufficient": False}
    obj = {"generatedAt": now.isoformat().replace("+00:00", "Z"),
           "windowHours": window_hours, "services": services}
    return obj, (0 if fresh else 1)


# ---------- CLI ----------

def run_one(name, args, out):
    if name == "dep-cooldown":
        if not args.deps:
            raise InputError("dep-cooldown 需要 --deps <deps.json>")
        obj, code = gen_dep_cooldown(args.deps), 0
        atomic_write_json(out, obj)
    elif name == "archive-trigger":
        if not args.history:
            raise InputError("archive-trigger 需要 --history <jsonl>")
        obj, code = gen_archive_trigger(args.history)
        atomic_write_json(out, obj)
    elif name == "suite-duration":
        if not args.run_summary:
            raise InputError("suite-duration 需要 --run-summary <jsonl>")
        obj, code = gen_suite_duration(args.run_summary), 0
        atomic_write_json(out, obj, indent=2)
    elif name == "probe-summary":
        urls = dict(DEFAULT_PROBE_URLS)
        for pair in args.url or []:
            if "=" not in pair:
                raise InputError("--url 须为 name=url: %r" % pair)
            k, v = pair.split("=", 1)
            urls[k] = v
        obj, code = gen_probe_summary(args.probe_history, urls)
        atomic_write_json(out, obj)
    else:  # pragma: no cover
        raise InputError("unknown generator %r" % name)
    print("%s -> %s %s" % (name, out, json.dumps(obj, ensure_ascii=False)[:200]))
    return code


OUT_NAMES = {"dep-cooldown": "dep-cooldown-latest.json",
             "archive-trigger": "archive-trigger-latest.json",
             "suite-duration": "suite-duration-trend-latest.json",
             "probe-summary": "probe-summary.json"}


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("command", choices=list(OUT_NAMES) + ["all"])
    p.add_argument("--out", help="单项输出文件")
    p.add_argument("--out-dir", help="all 时的输出目录（共享区根）")
    p.add_argument("--deps", help="deps 清单 JSON")
    p.add_argument("--history", help="relay_volume_history.jsonl")
    p.add_argument("--run-summary", help="tests/run-summary.jsonl")
    p.add_argument("--probe-history", help="探针样本历史 jsonl（追加写）")
    p.add_argument("--url", action="append",
                   help="探针目标 name=url，可重复")
    p.add_argument("--skip-probe", action="store_true",
                   help="仅 all：跳过 probe-summary（单写路切换，"
                        "probe 只由 round_check2 写，见 #1320/#1323）")
    args = p.parse_args(argv)
    try:
        if args.skip_probe and args.command != "all":
            raise InputError("--skip-probe 仅适用于 all 子命令")
        if args.command == "all":
            if not args.out_dir:
                raise InputError("all 需要 --out-dir")
            codes = []
            for name, filename in OUT_NAMES.items():
                if args.skip_probe and name == "probe-summary":
                    continue
                try:
                    codes.append(run_one(name, args,
                                         os.path.join(args.out_dir, filename)))
                except InputError as ex:
                    print("%s 输入错误，未落盘: %s" % (name, ex), file=sys.stderr)
                    codes.append(2)
            return 2 if 2 in codes else (1 if 1 in codes else 0)
        out = args.out or OUT_NAMES[args.command]
        return run_one(args.command, args, out)
    except InputError as ex:
        print("输入错误，未落盘: %s" % ex, file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
