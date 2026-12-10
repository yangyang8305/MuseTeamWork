#!/usr/bin/env python3
"""relay_volume_check.py — 中转数据体积监控（只读）。

经组网代理读控制台 GET /api/state，输出一份 JSON 报告并按阈值判定退出码。
只用 Python 标准库；不读任何密钥文件，不打印令牌，不调用任何写接口，
不做删除/归档动作（归档不在本脚本范围）。

代理推导口径（与 fleet_state.py 一致的目标口径）：从 HTTPS_PROXY 只取
host、走 3130 端口、不带 userinfo。控制台地址可由环境变量
RELAY_CONSOLE_BASE_URL（或 CONSOLE_BASE_URL）覆盖，
默认 http://100.126.115.63:8380。

报告字段：
  collected_at  采集时间（UTC ISO 8601）
  seq           中转 headSeq（state.seq）
  tasks         {queued, claimed, done, cancelled, total}（state.counts）
  messages      {count, scope, max_id}
                state.messages 是控制台返回的最近 N 条（现网为最近 10 条），
                不是全量消息总数；count 即该列表长度，scope 恒为
                "recent" 并在 note 里写明口径。state 里没有可确证的
                全量消息数字段，故不冒充全量。
  members       成员数（state.agents 列表长度）
  thresholds    本次生效的 warn/critical 阈值
  level         "ok" / "warn" / "critical"
  warnings      字段缺失等异常说明（缺失项记 null，不崩）

阈值默认值依据：2026-12-11 06:49 轮实测基线任务总数 875、seq 7201；
warn 取约 2 倍（tasks 1750、seq 14402），critical 取约 4 倍
（tasks 3500、seq 28804）。可用命令行参数覆盖。

退出码：
  0  全正常（未达 warn）
  1  任一指标达 warn
  2  任一指标达 critical
  3  连接/取数失败（stderr 写明原因，不把不可达报成正常）
  4  本地写失败（--out / --history）或阈值参数不合法
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

DEFAULT_BASE_URL = "http://100.126.115.63:8380"
ENV_BASE_URLS = ("RELAY_CONSOLE_BASE_URL", "CONSOLE_BASE_URL")

# 基线 2026-12-11 实测：任务总数 875、seq 7201；warn≈2 倍，critical≈4 倍。
DEFAULT_TASKS_WARN = 1750
DEFAULT_TASKS_CRITICAL = 3500
DEFAULT_SEQ_WARN = 14402
DEFAULT_SEQ_CRITICAL = 28804

TASK_KEYS = ("queued", "claimed", "done", "cancelled", "total")


class FetchError(Exception):
    """连接/取数失败：message 直接说明原因。"""


def derive_proxy(env=None):
    """从 HTTPS_PROXY 只取 host，拼 http://<host>:3130，不带 userinfo。

    无 HTTPS_PROXY 或解析不出 host 时返回 None（直连）。
    """
    env = os.environ if env is None else env
    hp = env.get("HTTPS_PROXY") or env.get("https_proxy") or ""
    if not hp:
        return None
    host = urllib.parse.urlparse(hp).hostname
    if not host:
        return None
    return "http://%s:3130" % host


def build_opener(base_url, env=None):
    """建 opener：经隧道代理访问控制台；本地回环地址不走代理。"""
    host = urllib.parse.urlparse(base_url).hostname or ""
    if host in ("localhost", "127.0.0.1", "::1"):
        return urllib.request.build_opener()
    proxy = derive_proxy(env)
    return urllib.request.build_opener(
        urllib.request.ProxyHandler(
            {"http": proxy, "https": proxy} if proxy else {}))


def fetch_state(base_url, timeout=30, env=None):
    """GET <base_url>/api/state，返回解析后的 dict；失败抛 FetchError。"""
    url = base_url.rstrip("/") + "/api/state"
    opener = build_opener(base_url, env)
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    try:
        with opener.open(req, timeout=timeout) as r:
            raw = r.read()
    except urllib.error.HTTPError as e:
        raise FetchError("GET %s HTTP %s" % (url, e.code))
    except Exception as e:  # URLError / timeout / OSError 等
        raise FetchError("GET %s failed: %s" % (url, e))
    try:
        state = json.loads(raw.decode("utf-8"))
    except Exception as e:
        raise FetchError("GET %s returned non-JSON: %s" % (url, e))
    if not isinstance(state, dict):
        raise FetchError("GET %s returned %s, expected JSON object"
                         % (url, type(state).__name__))
    return state


def _int_or_none(value):
    """bool 不是计数；只接受 int（及整值 float），其余记 None。"""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return None


def build_report(state, thresholds, now=None):
    """由 /api/state 的 state dict 拼报告；字段缺失记 null + warning，不崩。"""
    warnings = []
    if not isinstance(state, dict):
        state = {}
        warnings.append("state is not a JSON object; all fields null")

    seq = _int_or_none(state.get("seq"))
    if seq is None:
        warnings.append("seq missing or not an integer; recorded as null")

    counts = state.get("counts")
    tasks = {}
    if not isinstance(counts, dict):
        warnings.append("counts missing or not an object; task counts null")
        counts = {}
    for key in TASK_KEYS:
        tasks[key] = _int_or_none(counts.get(key))
        if tasks[key] is None and isinstance(state.get("counts"), dict):
            warnings.append("counts.%s missing or not an integer; "
                            "recorded as null" % key)

    raw_messages = state.get("messages")
    if isinstance(raw_messages, list):
        ids = [_int_or_none(m.get("id")) for m in raw_messages
               if isinstance(m, dict)]
        ids = [i for i in ids if i is not None]
        messages = {
            "count": len(raw_messages),
            "scope": "recent",
            "max_id": max(ids) if ids else None,
            "note": "state.messages is the most recent N messages "
                    "returned by /api/state, not the all-time total",
        }
    else:
        warnings.append("messages missing or not a list; count null")
        messages = {"count": None, "scope": "recent", "max_id": None,
                    "note": "state.messages is the most recent N messages "
                            "returned by /api/state, not the all-time total"}

    agents = state.get("agents")
    if isinstance(agents, list):
        members = len(agents)
    else:
        members = _int_or_none(state.get("members"))
        if members is None:
            warnings.append("agents missing or not a list; members null")

    level = "ok"
    for value, warn, critical in (
            (tasks["total"], thresholds["tasks_warn"],
             thresholds["tasks_critical"]),
            (seq, thresholds["seq_warn"], thresholds["seq_critical"])):
        if value is None:
            continue
        if value >= critical:
            level = "critical"
        elif value >= warn and level == "ok":
            level = "warn"

    collected = now or datetime.now(timezone.utc)
    return {
        "collected_at": collected.astimezone(timezone.utc).strftime(
            "%Y-%m-%dT%H:%M:%SZ"),
        "seq": seq,
        "tasks": tasks,
        "messages": messages,
        "members": members,
        "thresholds": dict(thresholds),
        "level": level,
        "warnings": warnings,
    }


def default_base_url(env=None):
    env = os.environ if env is None else env
    for name in ENV_BASE_URLS:
        if env.get(name):
            return env[name]
    return DEFAULT_BASE_URL


def parse_args(argv):
    p = argparse.ArgumentParser(
        description="中转数据体积监控：读控制台 /api/state 输出 JSON 报告，"
                    "按任务总数/seq 阈值判定退出码（0 正常 / 1 warn / "
                    "2 critical / 3 连接失败 / 4 本地写失败）。只读，"
                    "不读密钥、不做归档。")
    p.add_argument("--base-url", default=None,
                   help="控制台地址（默认环境变量 RELAY_CONSOLE_BASE_URL "
                        "或 CONSOLE_BASE_URL，再默认 %s）" % DEFAULT_BASE_URL)
    p.add_argument("--out", default=None,
                   help="把 JSON 报告写到该文件（默认 stdout 一行）")
    p.add_argument("--history", default=None,
                   help="把本次报告追加一行 JSONL 到该文件（供看增长曲线）")
    p.add_argument("--timeout", type=float, default=30,
                   help="取数超时秒数（默认 30）")
    p.add_argument("--tasks-warn", type=int, default=DEFAULT_TASKS_WARN,
                   help="任务总数 warn 阈值（默认 %d，基线 875 的约 2 倍）"
                        % DEFAULT_TASKS_WARN)
    p.add_argument("--tasks-critical", type=int,
                   default=DEFAULT_TASKS_CRITICAL,
                   help="任务总数 critical 阈值（默认 %d，约 4 倍）"
                        % DEFAULT_TASKS_CRITICAL)
    p.add_argument("--seq-warn", type=int, default=DEFAULT_SEQ_WARN,
                   help="seq warn 阈值（默认 %d，基线 7201 的约 2 倍）"
                        % DEFAULT_SEQ_WARN)
    p.add_argument("--seq-critical", type=int, default=DEFAULT_SEQ_CRITICAL,
                   help="seq critical 阈值（默认 %d，约 4 倍）"
                        % DEFAULT_SEQ_CRITICAL)
    return p.parse_args(argv)


def main(argv=None, fetch_fn=None, env=None, stdout=None, stderr=None):
    """fetch_fn(base_url, timeout) 可注入桩取数（测试不连现网）。"""
    args = parse_args(argv)
    stdout = sys.stdout if stdout is None else stdout
    stderr = sys.stderr if stderr is None else stderr
    thresholds = {
        "tasks_warn": args.tasks_warn,
        "tasks_critical": args.tasks_critical,
        "seq_warn": args.seq_warn,
        "seq_critical": args.seq_critical,
    }
    for name, warn, critical in (
            ("tasks", args.tasks_warn, args.tasks_critical),
            ("seq", args.seq_warn, args.seq_critical)):
        if warn < 0 or critical < warn:
            print("error: %s thresholds invalid (warn=%d critical=%d); "
                  "need 0 <= warn <= critical" % (name, warn, critical),
                  file=stderr)
            return 4

    base_url = args.base_url or default_base_url(env)
    try:
        if fetch_fn is not None:
            state = fetch_fn(base_url, args.timeout)
        else:
            state = fetch_state(base_url, timeout=args.timeout, env=env)
    except FetchError as e:
        print("error: %s" % e, file=stderr)
        return 3
    except Exception as e:
        print("error: fetching %s/api/state failed: %s"
              % (base_url.rstrip("/"), e), file=stderr)
        return 3

    report = build_report(state, thresholds)
    line = json.dumps(report, ensure_ascii=False)

    if args.history:
        try:
            with open(args.history, "a", encoding="utf-8") as f:
                f.write(line + "\n")
        except OSError as e:
            print("error: appending history %s failed: %s"
                  % (args.history, e), file=stderr)
            return 4
    if args.out:
        try:
            with open(args.out, "w", encoding="utf-8") as f:
                f.write(line + "\n")
        except OSError as e:
            print("error: writing --out %s failed: %s" % (args.out, e),
                  file=stderr)
            return 4
    else:
        print(line, file=stdout)

    return {"ok": 0, "warn": 1, "critical": 2}[report["level"]]


if __name__ == "__main__":
    sys.exit(main())
