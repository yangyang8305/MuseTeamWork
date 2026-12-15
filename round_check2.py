#!/usr/bin/env python3
"""round_check2.py - 一键轮次自查：一次跑完十项只读核对。

检查项（逐项打印 PASS/FAIL 与关键数字，任一项红则 exit 非零）：
  ① 中转 headSeq 与事件
  ② 中转任务 open/done/cancelled 计数
  ③ A7A 三服务 ghostbus/fleet-ws/fleet-console 状态与 8377/8378/8380 监听
  ④ 用量新鲜度（任一成员 asof 超 1 小时算 stale，主人 2026-12-15 令）
  ⑤ alert_push.py --check 待推 critical 数
  ⑥ 控制台 /api/state seq 与中转 headSeq 一致
  ⑦ 控制台待审 pending 数与 /api/alerts 条数
  ⑧ 控制台 /api/auto-reassign history：最近 24 小时内 outcome=failed
     且 newTaskId 为空的改派记录，再读中转任务表交叉核对——若有 console
     在该失败之后建出、同标题的替代任务，即视为已有替代，不判 FAIL；
     只有确实无替代的才判 FAIL 并打印任务号与时间。outcome=alert-only
     的记录同样纳入：任务仍 open（queued/claimed）、或已取消且无 console
     同标题替代任务时判 FAIL；任务已完成、或已取消且已有替代时不判 FAIL
  ⑨ 本地隧道文件在位：$FLEET_TMPDIR（默认 /tmp）下 tunnel.py 与
     askpass.sh 须存在，askpass.sh 权限须为 700；缺失或权限不对判
     FAIL 并打印缺哪一项与修复提示（跑总管侧 ensure_tunnel.sh 恢复）
  ⑩ 自动改派开关状态（任务 #795）：控制台 /api/auto-reassign 的 enabled
     为 false 时判 FAIL 并写明 auto_reassign.json 的 mtime（服务端随
     enabled 一并返回的 mtime 字段）；为 true 时 PASS

十项判定只读；另把③三服务耗时自动落账到 probe-history.jsonl
（与脚本同目录，$PROBE_HISTORY_FILE 可覆盖，--no-probe-history 关闭），
并在输出末尾加一行 24 小时 p95/抖动汇总（复用 probe_history_stats 口径），
其后追加一行 p95 回归判定（复用同目录 probe_p95_regression 的判定口径：
近 24h vs 前 24h；无 regression 写明三服务 ok/insufficient，有 regression
指明服务与涨幅；判定模块缺失或历史不可读时写 unknown，--no-probe-history
时写 skipped）。其后另追加一行 jitter 回归判定（任务 #1157：同窗口
近 24h vs 前 24h，jitter=p95-median 与 24h 汇总行同口径，涨幅严格超
50% 且绝对涨幅严格超 100ms 判 regression 并指明服务与涨幅，样本不足
insufficient，模块缺失/历史不可读 unknown，--no-probe-history skipped）。
回归判定只报行，不改十项判定与退出码；--json 同步带
probe_p95_regression 与 probe_jitter_regression 字段
（含 status/regression/services/line）。
十项检查逐项计时（任务 #1160，time.perf_counter）：文本输出末尾加一行
round_check2 timing: total=<秒>s slowest=<项名>:<秒>s,...（最慢三项降序，
秒数三位小数；total 为十项耗时之和）；--json 同步带 timing 字段
（total_seconds、per_check 十项 num/name/seconds、slowest 最慢三项）。
计时只报行，不改十项判定口径、p95/jitter 行位置与退出码。
冒烟新鲜度判定行（任务 #1164）：文本输出在 timing 行之前加一行
smoke freshness: <ok|stale|fail|unknown> name=<name> age_hours=<小时>
（复用 smoke_latest_freshness_check 口径：读脚本同目录 smoke-latest.json，
--smoke-latest-file / $SMOKE_LATEST_FILE 可覆盖路径；年龄严格超
--smoke-max-age-hours（默认 3）判 stale，verdict 非 pass 判 fail，
文件缺失/字段坏判 unknown；--smoke-now 可注入时刻供测试）。
只报行：unknown/stale/fail 均不改十项判定与退出码；--json 同步带
smoke_freshness 字段（status/name/at/age_hours/verdict/max_age_hours/line，
unknown 时另带 error）。
timing 历史落账与慢项趋势行（任务 #1168）：每轮把 timing（时刻、
total_seconds、per_check、slowest）追加一行 JSON 到脚本同目录
timing-history.jsonl（--timing-history-file / $TIMING_HISTORY_FILE 可覆盖，
--no-timing-history 关闭落账，--timing-now 注入时刻供测试）；落账失败
只在趋势行/字段注明，不改退出码。timing 行之后加趋势行：近 24h
（含当轮）样本数、total 中位、最慢项 Top1（项名+次数），样本少于 3
标 insufficient；--json 同步带 timing_trend 字段
（samples/median_total_seconds/top_slow{name,count}/status/line）。
趋势只报行，不改十项判定、p95/jitter/smoke freshness 行位置与退出码。
落账成功后另把同一口径汇总写共享工作区 probe-summary.json（fleet-ws PUT，
供控制台总览读取）并留本机副本（与 probe-history.jsonl 同目录，
$PROBE_SUMMARY_FILE 可覆盖本机副本路径，--no-probe-summary 关闭）；
--no-probe-history 时不生成也不上传汇总。落账/上传失败只在状态行注明，
不改十项判定与退出码。不派任务、不发邮件。

用法：
    round_check2.py [--json] [--timeout 30] [--no-probe-history] [--no-probe-summary]
                    [--usage-file console/usage.json]
                    [--bus-url http://100.126.115.63:8377]
                    [--console-url http://100.126.115.63:8380]
                    [--fleet-ws-url http://100.126.115.63:8378]
                    [--smoke-latest-file smoke-latest.json]
                    [--smoke-max-age-hours 3] [--smoke-now ISO8601]
                    [--no-timing-history]
                    [--timing-history-file timing-history.jsonl]
                    [--timing-now ISO8601]

退出码：0 = 十项全 PASS；1 = 有 FAIL；2 = 无法执行（缺凭证、参数错）。

凭证只在运行时从文件读（与 fleet_state.py / watch2.py 同款）：
  中转 key：$BUS_KEY_FILE 或脚本旁 relay-key.txt
  成员 token：$BUS_TOKEN_FILE 或脚本旁 chovy-agent-token.txt
  fleet-ws 令牌：$FLEET_WS_TOKEN_FILE 或脚本旁 fleet-ws-token.txt
代理推导与四份参考脚本一致：从 HTTPS_PROXY 取 host、走 3130 端口。
A7A 服务状态走 SSH（与 a7a.sh 同款，不写密码，用默认密钥）：
  用户由 $FLEET_A7A_SSH_USER 指定；未指定时跳过 SSH，只核对端口与 HTTP，
  并在该项明细里注明。主机 $FLEET_A7A_HOST（默认 100.126.115.63），
  单元名 $FLEET_A7A_UNITS（默认 "ghostbus fleet-ws fleet-console"）。
  SSH 经组网代理：ProxyCommand 用本脚本 --connect 模式做 CONNECT 透传。
用量台账默认取控制台 /api/state 的 usage 字段；--usage-file 可指定
一份本地 usage.json 覆盖（验收造红用：改一个假台账 asof 超 24 小时）。

只用标准库。测试：python3 tests/test_round_check2.py（桩中转/桩服务离线跑）。
"""

import argparse
import base64
import json
import math
import os
import re
import socket
import stat
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
TZ = ZoneInfo("Asia/Tokyo")
# 用量过期线 1 小时依据（主人 2026-12-15 令）：用量每 30 分钟更新、
# 超 1 小时过期，24 小时口径作废；旧值当现状会误导停派判断。
STALE_HOURS = 1
# 改派失败回望窗 24 小时依据：建造轮每 20 分钟一轮，未替代的
# failed/alert-only 是丢任务，超过 1 小时仍未解决更须判红而非
# 放过；24 小时覆盖一整天轮次，之外的旧记录已有后续轮次处置。
# 此窗与用量过期线是两个量，禁止共用一个常量（2026-12-15 实测
# 共用改 1 小时后 ⑧ 全线失明、13 项测试红）。
REASSIGN_HISTORY_HOURS = 24

DEFAULT_BUS_URL = "http://100.126.115.63:8377"
DEFAULT_CONSOLE_URL = "http://100.126.115.63:8380"
DEFAULT_FLEET_WS_URL = "http://100.126.115.63:8378"
A7A_HOST = os.environ.get("FLEET_A7A_HOST", "100.126.115.63")
A7A_UNITS = os.environ.get(
    "FLEET_A7A_UNITS", "ghostbus fleet-ws fleet-console").split()

EXIT_PASS = 0
EXIT_FAIL = 1
EXIT_CANNOT_RUN = 2


class CannotRun(Exception):
    """无法执行（缺凭证 / 参数错 / 传输不可用），退出码 2。"""


def tunnel_proxy():
    """组网代理：从 HTTPS_PROXY 取 host、端口改 3130（与参考脚本一致）。
    只取 host，不带 userinfo：3130 组网口不需 egress 凭证，urllib 会把
    userinfo 转成 Proxy-Authorization 头，凭证轮换过期后请求会被拒
    （2026-12-09 22:49 轮定位；无凭证的请求始终通过）。"""
    hp = os.environ.get("HTTPS_PROXY", "")
    if not hp:
        return None
    host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0]
    return "http://%s:3130" % host if host else None


def read_secret(env_name, file_env, default_file):
    v = os.environ.get(env_name, "")
    if v:
        return v.strip()
    path = os.environ.get(file_env, os.path.join(HERE, default_file))
    try:
        with open(path) as f:
            return f.read().strip()
    except OSError as e:
        raise CannotRun(f"读凭证失败 {path}: {e}")

# ---------------------------------------------------------------------------
# 传输层：真实实现用 urllib + 组网代理；测试用 FakeTransport 替换。
# ---------------------------------------------------------------------------
class LiveTransport:
    def __init__(self, timeout=30):
        self.timeout = timeout
        proxy = tunnel_proxy()
        self.opener = urllib.request.build_opener(
            urllib.request.ProxyHandler(
                {"http": proxy, "https": proxy} if proxy else {}))

    def get_json(self, url, headers=None):
        req = urllib.request.Request(url, headers=headers or {})
        try:
            with self.opener.open(req, timeout=self.timeout) as r:
                return json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            # 4xx 也带 JSON 体（如 fleet-ws {"error": ...}），照实返回。
            try:
                return {"_http_status": e.code,
                        **json.loads(e.read().decode())}
            except Exception:
                return {"_http_status": e.code, "_http_error": str(e)}
        except Exception as e:
            raise CannotRun(f"GET {url} 失败: {e}")

    def mcp(self, base_url, name, args, key, token):
        body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                           "params": {"name": name,
                                      "arguments": args}}).encode()
        req = urllib.request.Request(base_url + "/mcp", data=body, headers={
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "x-bus-key": key, "x-agent-token": token})
        try:
            with self.opener.open(req, timeout=self.timeout) as r:
                d = json.loads(r.read().decode())
        except Exception as e:
            raise CannotRun(f"MCP {name} 失败: {e}")
        return json.loads(d["result"]["content"][0]["text"])

    def tcp_connect(self, host, port):
        """经组网代理 CONNECT 到 host:port，只测监听。返回 (ok, ms)。"""
        proxy = tunnel_proxy()
        start = datetime.now(timezone.utc)
        try:
            if proxy:
                pu = urllib.parse.urlparse(proxy)
                sock = socket.create_connection(
                    (pu.hostname, pu.port or 3130), timeout=self.timeout)
                target = f"{host}:{port}"
                req = (f"CONNECT {target} HTTP/1.1\r\n"
                       f"Host: {target}\r\n")
                if pu.username:
                    auth = base64.b64encode(
                        f"{urllib.parse.unquote(pu.username)}:"
                        f"{urllib.parse.unquote(pu.password or '')}"
                        .encode()).decode()
                    req += f"Proxy-Authorization: Basic {auth}\r\n"
                req += "\r\n"
                sock.sendall(req.encode())
                resp = b""
                while b"\r\n\r\n" not in resp:
                    chunk = sock.recv(4096)
                    if not chunk:
                        break
                    resp += chunk
                sock.close()
                ok = _connect_ok(resp)
            else:
                sock = socket.create_connection(
                    (host, port), timeout=self.timeout)
                sock.close()
                ok = True
        except Exception:
            ok = False
        ms = int((datetime.now(timezone.utc) - start).total_seconds() * 1000)
        return ok, ms



def _connect_ok(resp):
    """CONNECT 回复首行如 'HTTP/1.1 200 Connection Established'，取状态码判 200。"""
    try:
        return resp.split(b"\r\n", 1)[0].split()[1] == b"200"
    except Exception:
        return False

# ---------------------------------------------------------------------------
# --connect 模式：给 ssh ProxyCommand 用的 CONNECT 透传（stdin/stdout 直通）。
# ---------------------------------------------------------------------------
def proxy_connect(host, port):
    proxy = tunnel_proxy()
    if not proxy:
        print("round_check2: --connect 需要 HTTPS_PROXY", file=sys.stderr)
        return 2
    pu = urllib.parse.urlparse(proxy)
    try:
        sock = socket.create_connection((pu.hostname, pu.port or 3130),
                                        timeout=30)
    except Exception as e:
        print(f"round_check2: 连组网代理失败: {e}", file=sys.stderr)
        return 2
    target = f"{host}:{port}"
    req = f"CONNECT {target} HTTP/1.1\r\nHost: {target}\r\n"
    if pu.username:
        auth = base64.b64encode(
            f"{urllib.parse.unquote(pu.username)}:"
            f"{urllib.parse.unquote(pu.password or '')}".encode()).decode()
        req += f"Proxy-Authorization: Basic {auth}\r\n"
    req += "\r\n"
    sock.sendall(req.encode())
    resp = b""
    try:
        while b"\r\n\r\n" not in resp:
            chunk = sock.recv(4096)
            if not chunk:
                print("round_check2: 代理关闭连接", file=sys.stderr)
                return 2
            resp += chunk
    except Exception as e:
        print(f"round_check2: 代理握手失败: {e}", file=sys.stderr)
        return 2
    if not _connect_ok(resp):
        print("round_check2: CONNECT 被拒: "
              + resp.split(b"\r\n", 1)[0].decode("latin1"), file=sys.stderr)
        return 2

    def pump(src, dst, stdin_pump=False):
        clean_eof = False
        try:
            while True:
                if hasattr(src, "recv"):
                    data = src.recv(65536)
                elif hasattr(src, "read1"):
                    # 单次原始读：有数据立刻返回，不等凑满 65536。
                    # 旧代码用 BufferedReader.read(65536)，会等满才返回，
                    # ssh 的约 1KB KEXINIT 因此发不出去。
                    data = src.read1(65536)
                else:
                    data = src.read(65536)
                if not data:
                    clean_eof = True
                    break
                if hasattr(dst, "sendall"):
                    dst.sendall(data)
                else:
                    dst.write(data)
                    dst.flush()
        except Exception as e:
            # 任一泵线程异常只记日志，不直接全断 socket。
            print(f"round_check2: 泵异常: {e}", file=sys.stderr)
        if stdin_pump and clean_eof:
            # stdin EOF：只半关写方向，继续把 socket 读空再退出。
            # 旧代码在此 shutdown(SHUT_RDWR)，响应没回来就没了。
            try:
                sock.shutdown(socket.SHUT_WR)
            except Exception:
                pass

    # stdin 是 bytes 流：用 sys.stdin.buffer；stdout 同理。
    t1 = threading.Thread(target=pump, args=(sock, sys.stdout.buffer),
                          daemon=True)
    t2 = threading.Thread(target=pump, args=(sys.stdin.buffer, sock),
                          kwargs={"stdin_pump": True}, daemon=True)
    t1.start()
    t2.start()
    t1.join()
    t2.join()
    return 0


# ---------------------------------------------------------------------------
# 用量新鲜度：与 usage_freshness.py 同规则（1 小时、Asia/Tokyo、解析失败算 stale）。
# ---------------------------------------------------------------------------
_ASOF_RE = re.compile(r"(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?")
_ASOF_KEYS = ("asof", "as_of", "last_report", "reported_at", "updated_at")


def parse_asof(value):
    if not isinstance(value, str):
        return None
    m = _ASOF_RE.search(value)
    if not m:
        return None
    year, month, day, hour, minute, second = m.groups()
    try:
        return datetime(int(year), int(month), int(day), int(hour),
                        int(minute), int(second or 0), tzinfo=TZ)
    except ValueError:
        return None


def _parse_history_time(value):
    """解析 /api/auto-reassign history 的 at：ISO 8601 UTC（带 Z/毫秒）
    优先；其它格式回落到 parse_asof。返回 UTC 感知时间，解析失败为 None。
    注意：不能直接把带 Z 的时间按 parse_asof 当 JST 解，那会偏 9 小时，
    24 小时窗口的边界会判错。"""
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        pass
    parsed = parse_asof(value)
    if parsed is not None:
        return parsed.astimezone(timezone.utc)
    return None


def _asof_of(entry):
    if isinstance(entry, dict):
        for key in _ASOF_KEYS:
            if key in entry:
                return entry[key]
        return None
    if isinstance(entry, str):
        return entry
    return None


def normalize_members(data):
    if isinstance(data, list):
        items = data
    elif isinstance(data, dict) and "members" in data:
        members = data["members"]
        if isinstance(members, dict):
            return [(name, _asof_of(entry))
                    for name, entry in members.items()]
        items = members if isinstance(members, list) else []
    elif isinstance(data, dict):
        return [(name, _asof_of(entry)) for name, entry in data.items()]
    else:
        return []
    out = []
    for entry in items:
        if not isinstance(entry, dict):
            continue
        name = (entry.get("name") or entry.get("member")
                or entry.get("agent") or entry.get("id") or "")
        out.append((str(name), _asof_of(entry)))
    return out


def freshness_report(data, now=None):
    """与 usage_freshness.check_members 同规则。"""
    now = now or datetime.now(TZ)
    members = []
    stale = []
    for name, asof in normalize_members(data):
        parsed = parse_asof(asof)
        if parsed is None:
            age = None
            is_stale = True
        else:
            age = round((now - parsed).total_seconds() / 3600, 2)
            is_stale = (now - parsed).total_seconds() > STALE_HOURS * 3600
        members.append({"name": name, "asof": asof, "age_hours": age,
                        "stale": is_stale})
        if is_stale:
            stale.append(name)
    return {"now": now.isoformat(), "members": members,
            "stale_members": stale}


# ---------------------------------------------------------------------------
# 告警：与 alert_push.py 同规则（优先用控制台 fingerprint 原文，缺失或
# 为空时回退自算 level:kind:agent[:task]；静默过滤、已推过去重只读
# alert_push_state.json，不写）。
# ---------------------------------------------------------------------------
def alert_fingerprint(a):
    fingerprint = a.get("fingerprint")
    if fingerprint:
        return fingerprint
    task = ""
    m = re.search(r"#(\d+)", a.get("title", ""))
    if m:
        task = ":" + m.group(1)
    return f"{a.get('level')}:{a.get('kind')}:{a.get('agent')}{task}"


def load_alert_state():
    try:
        with open(os.path.join(HERE, "alert_push_state.json")) as f:
            return json.load(f)
    except Exception:
        return {"sent": {}}


def _silences_active(data):
    out = []
    for s in data.get("silences", []) or []:
        if not s.get("kind"):
            continue
        try:
            until = datetime.fromisoformat(
                (s.get("until") or "").replace("Z", "+00:00"))
        except Exception:
            continue
        if until <= datetime.now(timezone.utc):
            continue
        out.append({"kind": s["kind"], "agent": s.get("agent"),
                    "until": s.get("until")})
    return out


def _is_silenced(a, silences):
    for s in silences:
        if s["kind"] == a.get("kind") and (s.get("agent") is None
                                           or s.get("agent") == a.get("agent")):
            return True
    return False


def pending_critical(alerts_data, silences_data, sent):
    """返回 (pending, critical, silenced)：与 alert_push.py --check 一致。"""
    alerts = alerts_data.get("alerts", [])
    for a in alerts:
        a["fingerprint"] = alert_fingerprint(a)
    critical = [a for a in alerts if a.get("level") == "critical"]
    silences = _silences_active(silences_data)
    silenced = [a for a in critical if _is_silenced(a, silences)]
    critical = [a for a in critical if not _is_silenced(a, silences)]
    current = {a["fingerprint"] for a in critical}
    sent_map = (sent or {}).get("sent", {})
    pending = [a for a in critical if a["fingerprint"] not in sent_map]
    return pending, critical, silenced


# ---------------------------------------------------------------------------
# 十项检查：每个返回 (ok, detail dict)。detail 只放可打印的数字/字符串。
# ---------------------------------------------------------------------------
class Checker:
    def __init__(self, transport, bus_url, console_url, fleet_ws_url,
                 key, token, ws_token, usage_file=None):
        self.t = transport
        self.bus_url = bus_url.rstrip("/")
        self.console_url = console_url.rstrip("/")
        self.fleet_ws_url = fleet_ws_url.rstrip("/")
        self.key = key
        self.token = token
        self.ws_token = ws_token
        self.usage_file = usage_file
        self._bus_events = None
        self._console_state = None
        self._alerts = None
        self._silences = None
        self._review = None
        self._auto_reassign = None
        self._bus_tasks = None
        self.probe_results = []  # ③三服务 (service, ms, ok)，供落账

    def bus_headers(self):
        return {"x-bus-key": self.key, "x-agent-token": self.token}

    def bus_events(self):
        if self._bus_events is None:
            self.bus_events_fresh()
        return self._bus_events

    def bus_events_fresh(self):
        """绕过缓存重读中转事件，并刷新缓存。"""
        self._bus_events = self.t.get_json(
            self.bus_url + "/api/events?limit=25",
            headers=self.bus_headers())
        return self._bus_events

    def console_state(self):
        if self._console_state is None:
            self.console_state_fresh()
        return self._console_state

    def console_state_fresh(self):
        """绕过缓存重读控制台 state，并刷新缓存。"""
        self._console_state = self.t.get_json(
            self.console_url + "/api/state")
        return self._console_state

    def alerts(self):
        if self._alerts is None:
            self._alerts = self.t.get_json(self.console_url + "/api/alerts")
        return self._alerts

    def silences(self):
        if self._silences is None:
            try:
                self._silences = self.t.get_json(
                    self.console_url + "/api/alerts/silence")
            except CannotRun:
                self._silences = {"silences": []}
        return self._silences

    def review(self):
        if self._review is None:
            self._review = self.t.get_json(self.console_url + "/api/review")
        return self._review

    def auto_reassign(self):
        if self._auto_reassign is None:
            self._auto_reassign = self.t.get_json(
                self.console_url + "/api/auto-reassign")
        return self._auto_reassign

    def bus_tasks(self):
        """中转任务表（bus_list_tasks 全量，缓存一次）。"""
        if self._bus_tasks is None:
            data = self.t.mcp(self.bus_url, "bus_list_tasks",
                              {"token": self.token}, self.key, self.token)
            self._bus_tasks = data.get("tasks", [])
        return self._bus_tasks

    # ① 中转 headSeq 与事件
    def check_bus(self):
        try:
            data = self.bus_events()
        except CannotRun as e:
            return False, {"error": str(e)}
        head = data.get("headSeq")
        events = data.get("events", [])
        if not isinstance(head, int):
            return False, {"error": "headSeq 缺失或非数字",
                           "headSeq": head}
        latest = events[-1] if events else {}
        return True, {"headSeq": head, "events": len(events),
                      "latest_seq": latest.get("seq"),
                      "latest": f"{latest.get('type', '')} "
                                f"{latest.get('actor', '')} "
                                f"{str(latest.get('summary', ''))[:60]}"}

    # ② 中转任务 open/done/cancelled 计数
    def check_tasks(self):
        try:
            data = self.t.mcp(self.bus_url, "bus_list_tasks",
                              {"token": self.token}, self.key, self.token)
        except CannotRun as e:
            return False, {"error": str(e)}
        tasks = data.get("tasks", [])
        counts = {
            "queued": sum(1 for t in tasks if t.get("status") == "queued"),
            "claimed": sum(1 for t in tasks if t.get("status") == "claimed"),
            "done": sum(1 for t in tasks if t.get("status") == "done"),
            "cancelled": sum(1 for t in tasks
                             if t.get("status") == "cancelled"),
            "total": len(tasks),
        }
        counts["open"] = counts["queued"] + counts["claimed"]
        return True, counts

    # ③ A7A 三服务状态与监听
    def check_services(self):
        probes = [
            ("ghostbus", 8377, self.bus_url + "/api/events?limit=1",
             self.bus_headers(), 200),
            ("fleet-ws", 8378,
             self.fleet_ws_url + "/files/__round_check_probe__.txt",
             {"x-fleet-token": self.ws_token}, 404),
            ("fleet-console", 8380, self.console_url + "/api/state",
             None, 200),
        ]
        detail = {}
        ok = True
        for name, port, url, headers, want in probes:
            listening, ms = self.t.tcp_connect(A7A_HOST, port)
            try:
                resp = self.t.get_json(url, headers=headers)
                status = resp.get("_http_status")
                if status is None:
                    status = 200  # 未经 HTTPError 的成功返回
                http_ok = (status == want)
            except CannotRun as e:
                status, http_ok = None, False
                detail[f"{name}_http_error"] = str(e)[:120]
            detail[f"{name}_port"] = f"{port}:{'open' if listening else 'closed'}"
            detail[f"{name}_http"] = status
            detail[f"{name}_ms"] = ms
            self.probe_results.append((name, ms, bool(listening and http_ok)))
            if not listening or not http_ok:
                ok = False
        detail.update(self._ssh_service_status())
        if detail.get("ssh") == "failed":
            ok = False
        return ok, detail

    def _ssh_service_status(self):
        """SSH 查 systemctl；未配用户时跳过，只报明细。"""
        user = os.environ.get("FLEET_A7A_SSH_USER", "")
        if not user:
            return {"ssh": "skipped",
                    "ssh_note": "未设 FLEET_A7A_SSH_USER，服务状态以端口+HTTP 为准"}
        # 总管侧补丁（2026-12-04 23:49 轮）：ssh 按 passwd 家目录（root 为 /root）
        # 找默认密钥，不认 $HOME；本机密钥在 /home/hatch/.ssh 下，不显式 -i
        # 就找不到密钥而报 Permission denied。密钥存在时显式 -i，不存在时
        # 保持原行为。
        key = os.path.expanduser("~/.ssh/id_ed25519")
        extra = ["-i", key] if os.path.exists(key) else []
        cmd = ["ssh"] + extra + ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10",
               "-o", "StrictHostKeyChecking=accept-new",
               "-o", f"ProxyCommand={sys.executable} {os.path.abspath(__file__)}"
                     " --connect %h %p",
               f"{user}@{A7A_HOST}",
               "systemctl is-active " + " ".join(A7A_UNITS)]
        try:
            r = subprocess.run(cmd, capture_output=True, text=True,
                               timeout=30)
        except Exception as e:
            return {"ssh": "failed", "ssh_error": str(e)[:160]}
        states = r.stdout.strip().split()
        detail = {"ssh": "ok" if r.returncode == 0 else "failed",
                  "ssh_units": dict(zip(A7A_UNITS, states))}
        if r.returncode != 0:
            detail["ssh_error"] = (r.stderr.strip() or r.stdout.strip())[:160]
        return detail

    # ④ 用量新鲜度
    def check_usage(self):
        try:
            if self.usage_file:
                with open(self.usage_file, encoding="utf-8") as f:
                    data = json.load(f)
                source = f"file:{self.usage_file}"
            else:
                data = self.console_state().get("usage") or {}
                source = "console /api/state usage"
        except CannotRun as e:
            return False, {"error": str(e)}
        except (OSError, json.JSONDecodeError) as e:
            return False, {"error": f"用量台账读失败: {e}"}
        rep = freshness_report(data)
        detail = {"source": source, "members": len(rep["members"]),
                  "stale": rep["stale_members"]}
        for m in rep["members"]:
            detail[f"age_{m['name']}"] = m["age_hours"]
        return (len(rep["stale_members"]) == 0 and len(rep["members"]) > 0), detail

    # ⑤ alert_push --check 待推 critical 数
    def check_alerts(self):
        try:
            alerts_data = self.alerts()
            silences_data = self.silences()
        except CannotRun as e:
            return False, {"error": str(e)}
        pending, critical, silenced = pending_critical(
            alerts_data, silences_data, load_alert_state())
        detail = {"alerts_total": alerts_data.get("count", len(alerts_data.get("alerts", []))),
                  "critical": len(critical),
                  "pending_critical": len(pending),
                  "silenced_critical": len(silenced)}
        if pending:
            detail["pending"] = [a.get("fingerprint") for a in pending]
        return len(pending) == 0, detail

    # ⑥ 控制台 /api/state seq 与中转 headSeq 一致
    def check_seq_match(self):
        # 竞态容差：先读中转 headSeq（before），再读控制台 seq，
        # 最后再读中转 headSeq（after）；检查中途新增事件时控制台
        # seq 可能落在两次读数之间，落在 [before, after] 闭区间内
        # 即 PASS，低于 before（控制台滞后）或高于 after（控制台
        # 超前）才 FAIL。两次中转读数与控制台读数都绕过缓存现读。
        try:
            before = self.bus_events_fresh().get("headSeq")
            seq = self.console_state_fresh().get("seq")
            after = self.bus_events_fresh().get("headSeq")
        except CannotRun as e:
            return False, {"error": str(e)}
        ok = (isinstance(before, int) and isinstance(seq, int)
              and isinstance(after, int)
              and before <= seq <= after)
        return ok, {"bus_headSeq": after, "console_seq": seq,
                    "diff": (after - seq) if isinstance(after, int)
                            and isinstance(seq, int) else None}

    # ⑦ 控制台待审 pending 数与 /api/alerts 条数
    def check_review(self):
        try:
            counts = self.review().get("counts", {})
            alerts_data = self.alerts()
        except CannotRun as e:
            return False, {"error": str(e)}
        return True, {
            "review_pending": counts.get("pending"),
            "review_approved": counts.get("approved"),
            "review_rejected": counts.get("rejected"),
            "alerts_total": alerts_data.get(
                "count", len(alerts_data.get("alerts", []))),
            "alerts_critical": alerts_data.get("critical"),
            "alerts_warning": alerts_data.get("warning"),
        }

    # ⑧ 控制台 /api/auto-reassign history：最近 24 小时内 outcome=failed
    #    且 newTaskId 为空的改派记录，再读中转任务表交叉核对——若存在由
    #    console 在该失败记录之后建出、同标题的任务，即视为已有替代，不
    #    判 FAIL；只有确实无替代的才判 FAIL 并打印任务号与时间。
    #    outcome=alert-only（无人可接手、只告警）同样纳入候选：任务仍
    #    open（queued/claimed）判 FAIL；已取消且无 console 同标题替代
    #    任务判 FAIL；已完成、或已取消且已有替代判 PASS。超 24 小时的
    #    两类记录都不判红；控制台不可达判 FAIL（见上方取数失败分支）。
    def check_auto_reassign(self, now=None):
        now = now or datetime.now(timezone.utc)
        try:
            data = self.auto_reassign()
        except CannotRun as e:
            return False, {"error": f"控制台 /api/auto-reassign 不可达: {e}"}
        if isinstance(data, dict):
            status = data.get("_http_status")
            if status is not None and status != 200:
                return False, {"error": f"控制台 /api/auto-reassign 不可达: "
                                        f"HTTP {status}"}
            history = data.get("history", [])
        elif isinstance(data, list):
            history = data
        else:
            return False, {"error": "控制台 /api/auto-reassign 返回格式异常"}
        if not isinstance(history, list):
            return False, {"error": "控制台 /api/auto-reassign history 非列表"}
        candidates = []
        for entry in history:
            if not isinstance(entry, dict):
                continue
            if entry.get("outcome") not in ("failed", "alert-only"):
                continue
            if entry.get("newTaskId"):
                continue  # 已有替代任务，不算丢任务
            at = _parse_history_time(entry.get("at"))
            if at is not None and (now - at).total_seconds() > REASSIGN_HISTORY_HOURS * 3600:
                continue  # 24 小时外的 failed/alert-only 记录不判红
            candidates.append((entry, at))
        if not candidates:
            return True, {"failed_no_replacement": 0,
                          "alert_only_no_replacement": 0,
                          "history_total": len(history)}
        try:
            tasks = self.bus_tasks()
        except CannotRun as e:
            return False, {"error": f"中转任务表不可达: {e}"}
        by_id = {}
        for t in tasks:
            if isinstance(t, dict) and t.get("id") is not None:
                by_id[t.get("id")] = t
        failed = []
        alert_only = []
        replaced = 0
        for entry, at in candidates:
            task_id = entry.get("taskId")
            if entry.get("outcome") == "alert-only":
                original = by_id.get(task_id)
                status = (original.get("status")
                          if isinstance(original, dict) else None)
                if status == "done":
                    continue  # 告警后任务已完成，不判红
                if status == "cancelled" and _has_console_replacement(
                        by_id, task_id, at):
                    replaced += 1
                    continue  # 已取消但有 console 同标题替代，不判红
                # 仍 open（queued/claimed）、已取消无替代、或任务表里
                # 查不到该任务（无法证明已完成/已有替代）→ 判 FAIL
                alert_only.append(f"#{task_id}@{entry.get('at')}")
                continue
            if _has_console_replacement(by_id, task_id, at):
                replaced += 1
                continue
            failed.append(f"#{task_id}@{entry.get('at')}")
        detail = {"failed_no_replacement": len(failed),
                  "alert_only_no_replacement": len(alert_only),
                  "history_total": len(history),
                  "replaced": replaced}
        if failed:
            detail["failed_tasks"] = ", ".join(failed)
        if alert_only:
            detail["alert_only_tasks"] = ", ".join(alert_only)
        return len(failed) == 0 and len(alert_only) == 0, detail

    # ⑩ 自动改派开关状态（任务 #795）：控制台 /api/auto-reassign 的 enabled
    #    为 false 时判 FAIL 并写明 auto_reassign.json 的 mtime（服务端随
    #    enabled 一并返回的 mtime 字段；老服务端不返回时写“未知”）；为 true
    #    时 PASS。控制台不可达或返回格式异常判 FAIL。复用 self.auto_reassign()
    #    的缓存，与 ⑧ 共用一次 GET，不多发请求。
    def check_auto_reassign_toggle(self):
        try:
            data = self.auto_reassign()
        except CannotRun as e:
            return False, {"error": f"控制台 /api/auto-reassign 不可达: {e}"}
        if not isinstance(data, dict):
            return False, {"error": "控制台 /api/auto-reassign 返回格式异常"}
        status = data.get("_http_status")
        if status is not None and status != 200:
            return False, {"error": f"控制台 /api/auto-reassign 不可达: "
                                    f"HTTP {status}"}
        enabled = data.get("enabled")
        mtime = data.get("mtime") or "未知"
        if enabled is True:
            return True, {"enabled": True,
                          "auto_reassign.json_mtime": mtime}
        if enabled is False:
            return False, {"enabled": False,
                           "auto_reassign.json_mtime": mtime,
                           "hint": "自动改派开关已关闭：改派停用，卡住任务不会"
                                   "自动改派；确认无误后在控制台重新打开"}
        return False, {"error": "控制台 /api/auto-reassign 未返回 enabled",
                       "auto_reassign.json_mtime": mtime}

    # ⑨ 本地隧道文件在位：$FLEET_TMPDIR（默认 /tmp）下 tunnel.py 与
    #    askpass.sh 须存在，askpass.sh 权限须为 700。只查在位与权限，
    #    不读文件内容。缺失或权限不对判 FAIL，打印缺哪一项与修复提示。
    def check_tunnel_files(self):
        tmpdir = os.environ.get("FLEET_TMPDIR") or "/tmp"
        tunnel = os.path.join(tmpdir, "tunnel.py")
        askpass = os.path.join(tmpdir, "askpass.sh")
        problems = []
        detail = {"tmpdir": tmpdir}
        if os.path.isfile(tunnel):
            detail["tunnel.py"] = "present"
        else:
            detail["tunnel.py"] = "missing"
            problems.append(f"缺失 {tunnel}")
        if os.path.isfile(askpass):
            detail["askpass.sh"] = "present"
            mode = stat.S_IMODE(os.stat(askpass).st_mode)
            detail["askpass_mode"] = f"{mode:03o}"
            if mode != 0o700:
                problems.append(
                    f"{askpass} 权限 {mode:03o} != 700")
        else:
            detail["askpass.sh"] = "missing"
            problems.append(f"缺失 {askpass}")
        if problems:
            detail["problems"] = "; ".join(problems)
            detail["hint"] = "跑总管侧 ensure_tunnel.sh 恢复"
        return not problems, detail


def _has_console_replacement(by_id, task_id, failed_at):
    """失败任务在中转任务表里是否有 console 建出的同标题替代任务。

    以失败任务本身的标题为准：替代任务须由 console 建出、标题相同、
    建出时间晚于失败记录时间。原任务不在表里（标题未知）或时间无法
    解析时，保守地视为无替代。
    """
    original = by_id.get(task_id)
    if not isinstance(original, dict):
        return False
    title = original.get("title")
    if not title:
        return False
    for t in by_id.values():
        if not isinstance(t, dict):
            continue
        if t.get("id") == task_id:
            continue
        if t.get("from") != "console":
            continue
        if t.get("title") != title:
            continue
        created = _parse_history_time(t.get("createdAt"))
        if created is None:
            continue
        if failed_at is not None and created <= failed_at:
            continue
        return True
    return False


# ---------------------------------------------------------------------------
# 探针历史自动落账（任务 #966）：③三服务耗时 append 到 JSONL + 24h 汇总。
# 行格式与 probe_history_stats.py 完全一致；统计优先复用该模块的
# load_history/compute_stats（同目录可导入时），不可导入时用等价口径
# （type-7 分位、成功笔数 <5 标 insufficient、ok=false 不计入分位）。
# 本件边界：只做自动落账与轮检输出汇总；控制台总览抖动行因历史文件
# 在总管机、控制台在 A7A，数据路径未定，不在本件做前端显示。
# ---------------------------------------------------------------------------
PROBE_SERVICES = ("ghostbus", "fleet-ws", "fleet-console")
PROBE_HISTORY_ENV = "PROBE_HISTORY_FILE"
PROBE_HISTORY_DEFAULT_NAME = "probe-history.jsonl"
PROBE_SUMMARY_ENV = "PROBE_SUMMARY_FILE"
PROBE_SUMMARY_DEFAULT_NAME = "probe-summary.json"
PROBE_SUMMARY_REMOTE_PATH = "probe-summary.json"


def probe_history_path(env=None):
    env = os.environ if env is None else env
    override = env.get(PROBE_HISTORY_ENV)
    if override:
        return override
    return os.path.join(HERE, PROBE_HISTORY_DEFAULT_NAME)


def _probe_ms(value):
    try:
        ms = float(value)
    except (TypeError, ValueError):
        return 0.0
    if not math.isfinite(ms) or ms < 0:
        return 0.0
    return ms


def append_probe_history(results, path=None, now=None):
    """把 [(service, ms, ok), ...] 追加写 JSONL。返回 (成功, 错误串或None)。"""
    path = path or probe_history_path()
    now = now or datetime.now(timezone.utc)
    lines = []
    for service, ms, ok in results:
        if service not in PROBE_SERVICES:
            continue
        lines.append(json.dumps(
            {"ts": now.isoformat(), "service": service,
             "ms": _probe_ms(ms), "ok": bool(ok)}, ensure_ascii=False))
    if not lines:
        return False, "no probe results"
    try:
        with open(path, "a", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
    except OSError as e:
        return False, f"{type(e).__name__}: {e}"
    return True, None


def _fallback_stats(rows, now, hours=24):
    start = now - timedelta(hours=hours)
    services = {}
    for name in PROBE_SERVICES:
        mine = [r for r in rows if start <= r[0] <= now and r[1] == name]
        ok_ms = sorted(r[2] for r in mine if r[3])
        entry = {"count": len(mine), "ok_count": len(ok_ms),
                 "p95_ms": None, "jitter_ms": None,
                 "status": "insufficient"}
        if len(ok_ms) >= 5:
            def pct(p):
                if len(ok_ms) == 1:
                    return float(ok_ms[0])
                rank = p / 100.0 * (len(ok_ms) - 1)
                lo, hi = math.floor(rank), math.ceil(rank)
                if lo == hi:
                    return float(ok_ms[int(rank)])
                frac = rank - lo
                return ok_ms[lo] * (1 - frac) + ok_ms[hi] * frac
            median, p95 = pct(50), pct(95)
            entry.update(p95_ms=round(p95, 1),
                         jitter_ms=round(p95 - median, 1), status="ok")
        services[name] = entry
    return services


def _load_probe_stats(path, now):
    """返回 services dict；文件缺失/不可读/无有效行返回 None。"""
    try:
        if HERE not in sys.path:
            sys.path.insert(0, HERE)
        import probe_history_stats as phs
        rows, _bad = phs.load_history(path)
        if not rows:
            return None
        services, _warnings, _n = phs.compute_stats(
            rows, now, 24, phs.DEFAULT_P95_WARN_MS,
            phs.DEFAULT_JITTER_WARN_MS)
        return services
    except FileNotFoundError:
        return None
    except Exception:
        pass
    # probe_history_stats 不可导入时等价口径读回（坏行跳过）
    try:
        rows = []
        with open(path, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    obj = json.loads(line)
                    ts = datetime.fromisoformat(
                        str(obj["ts"]).replace("Z", "+00:00"))
                    if ts.tzinfo is None or obj["service"] not in PROBE_SERVICES:
                        continue
                    ms = obj["ms"]
                    if isinstance(ms, bool) or not isinstance(ms, (int, float)):
                        continue
                    if not isinstance(obj["ok"], bool):
                        continue
                    rows.append((ts.astimezone(timezone.utc),
                                 obj["service"], float(ms), obj["ok"]))
                except Exception:
                    continue
        if not rows:
            return None
        return _fallback_stats(rows, now)
    except OSError:
        return None


def probe_history_summary_line(path=None, now=None, append_error=None):
    """一行 24h 汇总；历史缺失/坏行不报错，显示 unknown。"""
    path = path or probe_history_path()
    now = now or datetime.now(timezone.utc)
    suffix = f" append_failed={append_error}" if append_error else ""
    services = _load_probe_stats(path, now)
    if services is None:
        return f"probe-history 24h: unknown (no readable history){suffix}"
    parts = []
    for name in PROBE_SERVICES:
        s = services.get(name) or {}
        if s.get("status") == "insufficient" or s.get("p95_ms") is None:
            parts.append(f"{name} count={s.get('count', 0)} insufficient")
        else:
            parts.append(
                f"{name} count={s.get('count', 0)} "
                f"p95={s['p95_ms']:.1f}ms jitter={s['jitter_ms']:.1f}ms")
    return "probe-history 24h: " + "; ".join(parts) + suffix


# ---------------------------------------------------------------------------
# p95 回归判定行（任务 #1141）：复用同目录 probe_p95_regression 的判定
# 口径（load_history/evaluate，阈值与样本下限都在该模块，本件不复制、
# 不改阈值），在 24h p95 汇总行之后追加一行。只报行：regression 不新增
# 退出码变化，模块缺失/历史不可读写 unknown 且不影响十项判定与退出码。
# ---------------------------------------------------------------------------
_P95_REGRESSION_PREFIX = "probe p95 regression 24h vs prev 24h"
_MODULE_UNSET = object()


def _p95_regression_unknown(reason):
    return {"status": "unknown", "regression": None, "services": [],
            "reason": reason,
            "line": f"{_P95_REGRESSION_PREFIX}: unknown ({reason})"}


def _load_p95_regression_module():
    """导入同目录 probe_p95_regression；缺失/导入失败返回 None。"""
    try:
        if HERE not in sys.path:
            sys.path.insert(0, HERE)
        import probe_p95_regression
        return probe_p95_regression
    except Exception:
        return None


def _insufficient_entry(name):
    window = {"count": 0, "ok_count": 0, "p95_ms": None}
    return {"service": name, "status": "insufficient",
            "recent": dict(window), "previous": dict(window),
            "delta_ms": None, "pct_change": None}


def probe_p95_regression_status(path=None, now=None, skipped=False,
                                module=_MODULE_UNSET):
    """返回回归判定 dict：status/regression/services/line（+reason）。

    status: regression（任一服务 regression）/ ok（无 regression 且至少
    一服务可判定）/ insufficient（三服务均样本不足）/ unknown（判定模块
    缺失或历史不可读，regression=None）/ skipped（--no-probe-history，
    regression=None）。services 恒按 PROBE_SERVICES 顺序列三服务，判定
    模块未返回的服务（48h 内无样本）补 insufficient。永不抛异常。
    module 参数仅供测试注入：不传则导入同目录模块，传 None 视为缺失。
    """
    if skipped:
        return {"status": "skipped", "regression": None, "services": [],
                "reason": "--no-probe-history",
                "line": f"{_P95_REGRESSION_PREFIX}: "
                        "skipped (--no-probe-history)"}
    if module is _MODULE_UNSET:
        module = _load_p95_regression_module()
    if module is None:
        return _p95_regression_unknown(
            "probe_p95_regression module unavailable")
    path = path or probe_history_path()
    now = now or datetime.now(timezone.utc)
    try:
        rows, _bad = module.load_history(path)
        evaluated, _any_regression = module.evaluate(rows, now)
    except OSError as e:
        return _p95_regression_unknown(
            f"history unreadable: {type(e).__name__}")
    except Exception as e:
        return _p95_regression_unknown(
            f"regression check failed: {type(e).__name__}")
    by_name = {}
    try:
        for entry in evaluated:
            if entry.get("service") in PROBE_SERVICES:
                by_name[entry["service"]] = entry
    except Exception:
        return _p95_regression_unknown("regression check failed: bad result")
    services = [by_name.get(name) or _insufficient_entry(name)
                for name in PROBE_SERVICES]
    regressed = [s for s in services if s.get("status") == "regression"]
    # 只看三服务的判定（any_regression 可能含历史里的其他服务名，不采）
    if regressed:
        status = "regression"
    elif all(s.get("status") == "insufficient" for s in services):
        status = "insufficient"
    else:
        status = "ok"
    parts = []
    for s in services:
        if s.get("status") == "regression":
            pct = (f"{s['pct_change']:+.1f}%"
                   if s.get("pct_change") is not None else "pct=n/a")
            delta = (f"{s['delta_ms']:+.1f}ms"
                     if s.get("delta_ms") is not None else "delta=n/a")
            recent_p95 = (s.get("recent") or {}).get("p95_ms")
            previous_p95 = (s.get("previous") or {}).get("p95_ms")
            p95_text = ""
            if recent_p95 is not None and previous_p95 is not None:
                p95_text = f", p95 {previous_p95:.1f}->{recent_p95:.1f}ms"
            parts.append(f"{s['service']}=regression {pct} ({delta}{p95_text})")
        else:
            parts.append(f"{s['service']}={s.get('status', 'insufficient')}")
    return {"status": status, "regression": bool(regressed),
            "services": services,
            "line": f"{_P95_REGRESSION_PREFIX}: {status} "
                    + " ".join(parts)}


def probe_p95_regression_line(path=None, now=None, skipped=False,
                              module=_MODULE_UNSET):
    """一行回归判定文本（probe_p95_regression_status 的 line）。"""
    return probe_p95_regression_status(
        path=path, now=now, skipped=skipped, module=module)["line"]


# ---------------------------------------------------------------------------
# jitter 回归判定行（任务 #1157）：与 p95 回归判定同窗口（近 24h vs
# 前 24h，窗口划分与样本下限复用 probe_p95_regression 的 load_history/
# p95/MIN_SAMPLES 与阈值 REGRESSION_PCT/REGRESSION_DELTA_MS），
# jitter = p95 - median（type-7 线性插值，与 24h 汇总行口径一致），
# 仅 ok=true 样本计入。涨幅严格超 50% 且绝对涨幅严格超 100ms 判
# regression（前窗 jitter 为 0 时绝对涨幅超 100ms 即判，pct 记 null）；
# 任一窗口 ok 样本 <5 标 insufficient。只报行：不改十项判定与退出码，
# 模块缺失/历史不可读写 unknown，--no-probe-history 写 skipped。
# ---------------------------------------------------------------------------
_JITTER_REGRESSION_PREFIX = "probe jitter regression 24h vs prev 24h"


def _jitter_regression_unknown(reason):
    return {"status": "unknown", "regression": None, "services": [],
            "reason": reason,
            "line": f"{_JITTER_REGRESSION_PREFIX}: unknown ({reason})"}


def _percentile(values, pct):
    """type-7 线性插值分位；values 非空。"""
    ordered = sorted(values)
    if len(ordered) == 1:
        return float(ordered[0])
    rank = pct / 100.0 * (len(ordered) - 1)
    lo, hi = math.floor(rank), math.ceil(rank)
    if lo == hi:
        return float(ordered[int(rank)])
    frac = rank - lo
    return ordered[lo] * (1 - frac) + ordered[hi] * frac


def _jitter_window(rows, service, start, end, module, min_samples):
    mine = [r for r in rows if r[1] == service and start < r[0] <= end]
    ok_ms = [r[2] for r in mine if r[3]]
    entry = {"count": len(mine), "ok_count": len(ok_ms),
             "median_ms": None, "p95_ms": None, "jitter_ms": None}
    raw = None
    if len(ok_ms) >= min_samples:
        median = _percentile(ok_ms, 50)
        p95 = module.p95(ok_ms)
        raw = p95 - median
        entry.update(median_ms=round(median, 1), p95_ms=round(p95, 1),
                     jitter_ms=round(raw, 1))
    return entry, raw


def probe_jitter_regression_status(path=None, now=None, skipped=False,
                                   module=_MODULE_UNSET):
    """返回 jitter 回归判定 dict：status/regression/services/line。

    status 口径与 probe_p95_regression_status 一致：regression / ok /
    insufficient（三服务均样本不足）/ unknown（模块缺失或历史不可读，
    regression=None）/ skipped（--no-probe-history，regression=None）。
    services 恒按 PROBE_SERVICES 顺序列三服务，每件含 recent/previous
    窗口（count/ok_count/median_ms/p95_ms/jitter_ms）与
    delta_ms/pct_change。永不抛异常。module 仅供测试注入。
    """
    if skipped:
        return {"status": "skipped", "regression": None, "services": [],
                "reason": "--no-probe-history",
                "line": f"{_JITTER_REGRESSION_PREFIX}: "
                        "skipped (--no-probe-history)"}
    if module is _MODULE_UNSET:
        module = _load_p95_regression_module()
    if module is None:
        return _jitter_regression_unknown(
            "probe_p95_regression module unavailable")
    path = path or probe_history_path()
    now = now or datetime.now(timezone.utc)
    try:
        rows, _bad = module.load_history(path)
    except OSError as e:
        return _jitter_regression_unknown(
            f"history unreadable: {type(e).__name__}")
    except Exception as e:
        return _jitter_regression_unknown(
            f"regression check failed: {type(e).__name__}")
    try:
        min_samples = int(getattr(module, "MIN_SAMPLES", 5))
        pct_threshold = float(getattr(module, "REGRESSION_PCT", 50.0))
        delta_threshold = float(
            getattr(module, "REGRESSION_DELTA_MS", 100.0))
        recent_start = now - timedelta(hours=24)
        previous_start = now - timedelta(hours=48)
        services = []
        for name in PROBE_SERVICES:
            recent, recent_jitter = _jitter_window(
                rows, name, recent_start, now, module, min_samples)
            previous, previous_jitter = _jitter_window(
                rows, name, previous_start, recent_start,
                module, min_samples)
            entry = {"service": name, "status": "insufficient",
                     "recent": recent, "previous": previous,
                     "delta_ms": None, "pct_change": None}
            if recent_jitter is not None and previous_jitter is not None:
                delta = recent_jitter - previous_jitter
                entry["delta_ms"] = round(delta, 1)
                if previous_jitter > 0:
                    pct = delta / previous_jitter * 100.0
                    entry["pct_change"] = round(pct, 1)
                    over_pct = pct > pct_threshold
                else:
                    over_pct = delta > 0
                entry["status"] = (
                    "regression"
                    if over_pct and delta > delta_threshold else "ok")
            services.append(entry)
    except Exception as e:
        return _jitter_regression_unknown(
            f"regression check failed: {type(e).__name__}")
    regressed = [s for s in services if s["status"] == "regression"]
    if regressed:
        status = "regression"
    elif all(s["status"] == "insufficient" for s in services):
        status = "insufficient"
    else:
        status = "ok"
    parts = []
    for s in services:
        if s["status"] == "regression":
            pct = (f"{s['pct_change']:+.1f}%"
                   if s["pct_change"] is not None else "pct=n/a")
            delta = (f"{s['delta_ms']:+.1f}ms"
                     if s["delta_ms"] is not None else "delta=n/a")
            parts.append(
                f"{s['service']}=regression {pct} ({delta}, jitter "
                f"{s['previous']['jitter_ms']:.1f}->"
                f"{s['recent']['jitter_ms']:.1f}ms)")
        else:
            parts.append(f"{s['service']}={s['status']}")
    return {"status": status, "regression": bool(regressed),
            "services": services,
            "line": f"{_JITTER_REGRESSION_PREFIX}: {status} "
                    + " ".join(parts)}


def probe_jitter_regression_line(path=None, now=None, skipped=False,
                                 module=_MODULE_UNSET):
    """一行 jitter 回归判定文本（probe_jitter_regression_status 的 line）。"""
    return probe_jitter_regression_status(
        path=path, now=now, skipped=skipped, module=module)["line"]


def record_probe_history(results, path=None, now=None):
    """落账并生成汇总行。返回 (落账成功, 汇总行)；永不抛异常。"""
    path = path or probe_history_path()
    now = now or datetime.now(timezone.utc)
    try:
        ok, err = append_probe_history(results, path=path, now=now)
    except Exception as e:  # 落账不得让轮检变红或崩
        ok, err = False, f"{type(e).__name__}: {e}"
    try:
        line = probe_history_summary_line(
            path=path, now=now, append_error=None if ok else err)
    except Exception as e:
        line = f"probe-history 24h: unknown append_failed={err or e}"
    return ok, line


def probe_summary_path(env=None, history_path=None):
    """本机汇总副本路径：$PROBE_SUMMARY_FILE 覆盖，否则与历史文件同目录。"""
    env = os.environ if env is None else env
    override = env.get(PROBE_SUMMARY_ENV)
    if override:
        return override
    base_dir = (os.path.dirname(os.path.abspath(history_path))
                if history_path else HERE)
    return os.path.join(base_dir, PROBE_SUMMARY_DEFAULT_NAME)


def build_probe_summary(path=None, now=None):
    """用 probe_history_stats 既有口径（_load_probe_stats）生成汇总 dict。

    字段名对齐任务约定：count/p95Ms/jitterMs/insufficient；样本不足时
    insufficient=true 且 p95Ms/jitterMs 为 null。历史不可读时三服务均
    count=0、insufficient=true（不编造数字）。
    """
    path = path or probe_history_path()
    now = now or datetime.now(timezone.utc)
    stats = _load_probe_stats(path, now)
    services = {}
    for name in PROBE_SERVICES:
        s = (stats or {}).get(name) or {}
        insufficient = (s.get("status") == "insufficient"
                        or s.get("p95_ms") is None
                        or s.get("jitter_ms") is None)
        services[name] = {
            "count": s.get("count", 0),
            "p95Ms": None if insufficient else s.get("p95_ms"),
            "jitterMs": None if insufficient else s.get("jitter_ms"),
            "insufficient": bool(insufficient),
        }
    return {"generatedAt": now.isoformat(), "windowHours": 24,
            "services": services}


def upload_probe_summary(summary, fleet_ws_url=DEFAULT_FLEET_WS_URL,
                         ws_token=None, opener=None, timeout=30):
    """PUT 汇总到 fleet-ws 固定路径 probe-summary.json。

    令牌口径与 fleet_ws.py 一致：调用方传入或 $FLEET_WS_TOKEN /
    $FLEET_WS_TOKEN_FILE / 脚本旁 fleet-ws-token.txt；只读不打印，
    不进返回值与报错。返回 (成功, 错误串或None)，永不抛异常。
    """
    try:
        if ws_token is None:
            ws_token = read_secret("FLEET_WS_TOKEN", "FLEET_WS_TOKEN_FILE",
                                   "fleet-ws-token.txt")
        data = json.dumps(summary, ensure_ascii=False).encode("utf-8")
        url = (fleet_ws_url.rstrip("/") + "/files/"
               + PROBE_SUMMARY_REMOTE_PATH)
        req = urllib.request.Request(
            url, data=data, method="PUT",
            headers={"Content-Type": "application/json",
                     "x-fleet-token": ws_token})
        if opener is None:
            proxy = tunnel_proxy()
            opener = urllib.request.build_opener(
                urllib.request.ProxyHandler(
                    {"http": proxy, "https": proxy} if proxy else {}))
        with opener.open(req, timeout=timeout) as r:
            status = getattr(r, "status", 200)
            if status and not (200 <= status < 300):
                return False, f"HTTP {status}"
        return True, None
    except Exception as e:
        return False, f"{type(e).__name__}: {e}"


def publish_probe_summary(history_path=None, summary_path=None, now=None,
                          fleet_ws_url=DEFAULT_FLEET_WS_URL, ws_token=None,
                          opener=None, timeout=30):
    """生成汇总、写本机副本、上传 fleet-ws。返回 (成功, 一行状态, 汇总)。

    任一步失败只反映在状态行，调用方不得据此改退出码。
    """
    history_path = history_path or probe_history_path()
    summary_path = summary_path or probe_summary_path(
        history_path=history_path)
    now = now or datetime.now(timezone.utc)
    summary = build_probe_summary(path=history_path, now=now)
    errors = []
    try:
        with open(summary_path, "w", encoding="utf-8") as f:
            f.write(json.dumps(summary, ensure_ascii=False) + "\n")
    except OSError as e:
        errors.append(f"local_write_failed={type(e).__name__}: {e}")
    ok, err = upload_probe_summary(
        summary, fleet_ws_url=fleet_ws_url, ws_token=ws_token,
        opener=opener, timeout=timeout)
    if not ok:
        errors.append(f"upload_failed={err}")
    if errors:
        return False, "probe-summary: warning " + "; ".join(errors), summary
    return True, (f"probe-summary: uploaded {PROBE_SUMMARY_REMOTE_PATH} "
                  f"local={summary_path}"), summary



# ---------------------------------------------------------------------------
# 冒烟新鲜度判定行（任务 #1164）：复用 smoke_latest_freshness_check 口径。
# 读 smoke-latest.json 的 at/name/verdict：年龄严格超 max_age_hours
# （默认 3）判 stale，verdict 非 pass 判 fail（stale 优先，与原脚本
# 一致），新鲜且 pass 判 ok；文件缺失/JSON 坏/字段缺失或坏判 unknown。
# 只报行，永不抛异常，不改十项判定与退出码。at/now 无时区按 UTC，
# 年龄为负（at 在未来）视为新鲜。
# ---------------------------------------------------------------------------
SMOKE_LATEST_DEFAULT_NAME = "smoke-latest.json"
SMOKE_LATEST_ENV = "SMOKE_LATEST_FILE"
SMOKE_MAX_AGE_HOURS = 3.0


def smoke_latest_path(path=None, env=None):
    """smoke-latest.json 路径：显式参数 > $SMOKE_LATEST_FILE > 脚本同目录。"""
    if path:
        return path
    env = os.environ if env is None else env
    override = env.get(SMOKE_LATEST_ENV)
    if override:
        return override
    return os.path.join(HERE, SMOKE_LATEST_DEFAULT_NAME)


def _parse_smoke_time(value):
    """ISO 8601 -> aware datetime；失败返回 None（无时区按 UTC）。"""
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    if text.endswith(("Z", "z")):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def _smoke_freshness_unknown(reason, name=None, at=None, verdict=None,
                             max_age_hours=SMOKE_MAX_AGE_HOURS):
    line = ("smoke freshness: unknown name=%s age_hours=unknown "
            "verdict=%s max_age_hours=%s error=%s"
            % (name or "unknown", verdict or "unknown",
               "%g" % max_age_hours, reason))
    return {"status": "unknown", "name": name, "at": at,
            "age_hours": None, "verdict": verdict,
            "max_age_hours": max_age_hours, "error": reason,
            "line": line}


def smoke_freshness_status(path=None, now=None,
                           max_age_hours=SMOKE_MAX_AGE_HOURS):
    """返回冒烟新鲜度判定 dict：status/name/at/age_hours/verdict/
    max_age_hours/line（unknown 时另带 error）。永不抛异常。"""
    try:
        max_age = float(max_age_hours)
    except (TypeError, ValueError):
        max_age = SMOKE_MAX_AGE_HOURS
    if now is None:
        now_dt = datetime.now(timezone.utc)
    elif isinstance(now, datetime):
        now_dt = now if now.tzinfo else now.replace(tzinfo=timezone.utc)
    else:
        now_dt = _parse_smoke_time(now)
        if now_dt is None:
            return _smoke_freshness_unknown(
                "now is not a parseable timestamp: %r" % (now,),
                max_age_hours=max_age)
    file_path = smoke_latest_path(path)
    try:
        with open(file_path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except FileNotFoundError:
        return _smoke_freshness_unknown(
            "file not found: %s" % file_path, max_age_hours=max_age)
    except (OSError, ValueError) as e:
        return _smoke_freshness_unknown(
            "cannot read/parse %s: %s" % (file_path, e),
            max_age_hours=max_age)
    if not isinstance(data, dict):
        return _smoke_freshness_unknown(
            "%s: top level is not a JSON object" % file_path,
            max_age_hours=max_age)
    name = data.get("name")
    at = data.get("at")
    verdict = data.get("verdict")
    missing = [k for k in ("at", "name", "verdict")
               if data.get(k) is None or data.get(k) == ""]
    if missing:
        return _smoke_freshness_unknown(
            "missing field(s): %s" % ", ".join(missing),
            name=name if isinstance(name, str) else None,
            at=at if isinstance(at, str) else None,
            verdict=verdict if isinstance(verdict, str) else None,
            max_age_hours=max_age)
    if not all(isinstance(v, str) for v in (name, at, verdict)):
        return _smoke_freshness_unknown(
            "field(s) not string: %s" % ", ".join(
                k for k, v in (("name", name), ("at", at),
                               ("verdict", verdict))
                if not isinstance(v, str)),
            name=name if isinstance(name, str) else None,
            at=at if isinstance(at, str) else None,
            verdict=verdict if isinstance(verdict, str) else None,
            max_age_hours=max_age)
    at_dt = _parse_smoke_time(at)
    if at_dt is None:
        return _smoke_freshness_unknown(
            "at is not a parseable timestamp: %r" % (at,),
            name=name, at=at, verdict=verdict, max_age_hours=max_age)
    age_hours = (now_dt - at_dt).total_seconds() / 3600.0
    if age_hours > max_age:
        status = "stale"
    elif verdict != "pass":
        status = "fail"
    else:
        status = "ok"
    line = ("smoke freshness: %s name=%s age_hours=%.3f at=%s "
            "verdict=%s max_age_hours=%s"
            % (status, name, age_hours, at, verdict, "%g" % max_age))
    return {"status": status, "name": name, "at": at,
            "age_hours": round(age_hours, 3), "verdict": verdict,
            "max_age_hours": max_age, "line": line}


def smoke_freshness_line(path=None, now=None,
                         max_age_hours=SMOKE_MAX_AGE_HOURS):
    """一行冒烟新鲜度判定文本（smoke_freshness_status 的 line）。"""
    return smoke_freshness_status(
        path=path, now=now, max_age_hours=max_age_hours)["line"]


CHECKS = [
    ("①", "中转 headSeq 与事件", "check_bus"),
    ("②", "中转任务计数", "check_tasks"),
    ("③", "A7A 三服务与监听", "check_services"),
    ("④", "用量新鲜度", "check_usage"),
    ("⑤", "待推 critical", "check_alerts"),
    ("⑥", "控制台 seq 一致", "check_seq_match"),
    ("⑦", "待审与告警条数", "check_review"),
    ("⑧", "改派失败/alert-only丢任务", "check_auto_reassign"),
    ("⑨", "本地隧道文件在位", "check_tunnel_files"),
    ("⑩", "自动改派开关状态", "check_auto_reassign_toggle"),
]


def run_all(checker):
    results = []
    for num, name, method in CHECKS:
        started = time.perf_counter()
        try:
            ok, detail = getattr(checker, method)()
        except CannotRun as e:
            ok, detail = False, {"error": str(e)}
        except Exception as e:  # 单项异常不炸掉整轮
            ok, detail = False, {"error": f"{type(e).__name__}: {e}"}
        # 逐项计时（任务 #1160）：异常项同样计入；seconds 三位小数，
        # total 由各项 seconds 求和（见 build_timing），可复算。
        seconds = round(time.perf_counter() - started, 3)
        results.append({"num": num, "name": name, "ok": bool(ok),
                        "detail": detail, "seconds": seconds})
    return results


def build_timing(results):
    """十项耗时汇总：total_seconds 为各项 seconds 之和，slowest 最慢三项降序。"""
    per_check = [{"num": r["num"], "name": r["name"],
                  "seconds": r.get("seconds", 0.0)} for r in results]
    slowest = sorted(per_check, key=lambda e: e["seconds"],
                     reverse=True)[:3]
    return {"total_seconds": round(sum(e["seconds"] for e in per_check), 3),
            "per_check": per_check, "slowest": slowest}


def timing_line(timing):
    """一行耗时报告：round_check2 timing: total=<秒>s slowest=<项名>:<秒>s,..."""
    slowest = ",".join(f"{e['name']}:{e['seconds']:.3f}s"
                       for e in timing["slowest"])
    return (f"round_check2 timing: total={timing['total_seconds']:.3f}s "
            f"slowest={slowest}")


TIMING_HISTORY_DEFAULT_NAME = "timing-history.jsonl"
TIMING_TREND_WINDOW_HOURS = 24
TIMING_TREND_MIN_SAMPLES = 3


def _timing_now(now=None):
    if now is None:
        return datetime.now(timezone.utc)
    if isinstance(now, datetime):
        dt = now
    else:
        dt = datetime.fromisoformat(str(now).replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def timing_history_path(path=None):
    """历史文件路径：显式 path > $TIMING_HISTORY_FILE > 脚本同目录。"""
    if path:
        return path
    env = os.environ.get("TIMING_HISTORY_FILE")
    if env:
        return env
    return os.path.join(os.path.dirname(os.path.abspath(__file__)),
                        TIMING_HISTORY_DEFAULT_NAME)


def _timing_history_row(timing, now):
    return {"at": now.isoformat(),
            "total_seconds": timing["total_seconds"],
            "per_check": timing["per_check"],
            "slowest": timing["slowest"]}


def record_timing_history(timing, path=None, now=None, enabled=True):
    """追加一行 JSON 落账；返回 (ok, error)。失败只报，不抛异常。"""
    if not enabled:
        return False, None
    row = _timing_history_row(timing, _timing_now(now))
    try:
        with open(timing_history_path(path), "a", encoding="utf-8") as f:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
    except Exception as e:
        return False, f"{type(e).__name__}: {e}"
    return True, None


def _parse_timing_history(path):
    rows = []
    try:
        with open(timing_history_path(path), encoding="utf-8") as f:
            lines = f.readlines()
    except Exception:
        return rows
    for line in lines:
        line = line.strip()
        if not line:
            continue
        try:
            row = json.loads(line)
            at = _timing_now(row["at"])
            total = float(row["total_seconds"])
        except Exception:
            continue
        slowest = row.get("slowest") or []
        top = None
        if isinstance(slowest, list) and slowest:
            first = slowest[0]
            if isinstance(first, dict):
                top = first.get("name")
        elif isinstance(slowest, dict):
            top = slowest.get("name")
        rows.append({"at": at, "total_seconds": total, "top_slow": top})
    return rows


def timing_trend_status(path=None, now=None, current=None,
                        history_error=None):
    """近 24h（含当轮 current）趋势：样本数/total 中位/最慢项 Top1。

    current 为本轮 timing dict（或 None）；落账成功时本轮已在文件里，
    调用方不应再传 current 以免重复计数；落账关闭/失败时传 current
    使趋势仍含当轮。样本少于 3 标 insufficient。永不抛异常。
    """
    now_dt = _timing_now(now)
    start = now_dt - timedelta(hours=TIMING_TREND_WINDOW_HOURS)
    rows = [r for r in _parse_timing_history(path)
            if start <= r["at"] <= now_dt]
    if current is not None:
        top = None
        slowest = current.get("slowest") or []
        if slowest and isinstance(slowest[0], dict):
            top = slowest[0].get("name")
        rows.append({"at": now_dt,
                     "total_seconds": float(current["total_seconds"]),
                     "top_slow": top})
    totals = sorted(r["total_seconds"] for r in rows)
    if totals:
        n = len(totals)
        median = (totals[n // 2] if n % 2
                  else (totals[n // 2 - 1] + totals[n // 2]) / 2)
        median = round(median, 3)
    else:
        median = None
    counts = {}
    for r in rows:
        if r["top_slow"]:
            counts[r["top_slow"]] = counts.get(r["top_slow"], 0) + 1
    if counts:
        # Top1：次数最高；并列取先出现者（rows 按时间序，max 稳定）。
        top_name = max(counts, key=lambda k: counts[k])
        top_slow = {"name": top_name, "count": counts[top_name]}
    else:
        top_slow = {"name": None, "count": 0}
    status = ("ok" if len(rows) >= TIMING_TREND_MIN_SAMPLES
              else "insufficient")
    median_text = f"{median:.3f}s" if median is not None else "unknown"
    top_text = (f"{top_slow['name']}:{top_slow['count']}"
                if top_slow["name"] else "unknown:0")
    line = (f"round_check2 timing trend 24h: samples={len(rows)} "
            f"median_total={median_text} top_slow={top_text} "
            f"status={status}")
    if history_error:
        line += f" history_error={history_error}"
    result = {"samples": len(rows), "median_total_seconds": median,
              "top_slow": top_slow, "status": status, "line": line}
    if history_error:
        result["history_error"] = history_error
    return result


def timing_trend_line(path=None, now=None, current=None,
                      history_error=None):
    return timing_trend_status(path=path, now=now, current=current,
                               history_error=history_error)["line"]


def fmt_detail(detail):
    parts = []
    for k, v in detail.items():
        if v is None:
            continue
        parts.append(f"{k}={v}")
    return " ".join(parts)


def main(argv):
    if argv and argv[0] == "--connect":
        if len(argv) != 3:
            print("usage: round_check2.py --connect HOST PORT",
                  file=sys.stderr)
            return 2
        try:
            port = int(argv[2])
        except ValueError:
            print("usage: round_check2.py --connect HOST PORT",
                  file=sys.stderr)
            return 2
        return proxy_connect(argv[1], port)

    ap = argparse.ArgumentParser(description="一键轮次自查（十项只读核对）")
    ap.add_argument("--json", action="store_true", help="只输出 JSON 报告")
    ap.add_argument("--timeout", type=int, default=30)
    ap.add_argument("--usage-file", default=None,
                    help="用量台账 JSON 路径（覆盖控制台来源，验收造红用）")
    ap.add_argument("--bus-url", default=DEFAULT_BUS_URL)
    ap.add_argument("--console-url", default=DEFAULT_CONSOLE_URL)
    ap.add_argument("--fleet-ws-url", default=DEFAULT_FLEET_WS_URL)
    ap.add_argument("--no-probe-history", action="store_true",
                    help="关闭③三服务耗时自动落账与 24h 汇总行"
                         "（缺省落账到脚本同目录 probe-history.jsonl，"
                         "或 $PROBE_HISTORY_FILE 指定路径；同时不生成"
                         "也不上传 probe-summary.json）")
    ap.add_argument("--smoke-latest-file", default=None,
                    help="smoke-latest.json 路径（缺省脚本同目录，"
                         "或 $SMOKE_LATEST_FILE）")
    ap.add_argument("--smoke-max-age-hours", type=float,
                    default=SMOKE_MAX_AGE_HOURS,
                    help="冒烟新鲜度阈值小时（默认 3，严格超判 stale）")
    ap.add_argument("--smoke-now", default=None,
                    help="注入冒烟新鲜度判定时刻（ISO 8601，供测试）")
    ap.add_argument("--no-timing-history", action="store_true",
                    help="关闭 timing 历史落账（趋势行仍含当轮）")
    ap.add_argument("--timing-history-file", default=None,
                    help="timing-history.jsonl 路径（缺省脚本同目录，"
                         "或 $TIMING_HISTORY_FILE）")
    ap.add_argument("--timing-now", default=None,
                    help="注入 timing 落账/趋势时刻（ISO 8601，供测试）")
    ap.add_argument("--no-probe-summary", action="store_true",
                    help="关闭汇总写共享工作区 probe-summary.json"
                         "（本机副本与历史文件同目录，"
                         "或 $PROBE_SUMMARY_FILE 指定路径）")
    args = ap.parse_args(argv)

    try:
        key = read_secret("BUS_KEY", "BUS_KEY_FILE", "relay-key.txt")
        token = read_secret("BUS_TOKEN", "BUS_TOKEN_FILE",
                            "chovy-agent-token.txt")
        ws_token = read_secret("FLEET_WS_TOKEN", "FLEET_WS_TOKEN_FILE",
                               "fleet-ws-token.txt")
    except CannotRun as e:
        print(f"round_check2: {e}", file=sys.stderr)
        return EXIT_CANNOT_RUN

    checker = Checker(LiveTransport(timeout=args.timeout),
                      args.bus_url, args.console_url, args.fleet_ws_url,
                      key, token, ws_token, usage_file=args.usage_file)
    results = run_all(checker)
    probe_line = None
    probe_appended = None
    probe_summary_line = None
    if args.no_probe_history:
        probe_summary_line = "probe-summary: skipped (--no-probe-history)"
        p95_regression = probe_p95_regression_status(skipped=True)
        jitter_regression = probe_jitter_regression_status(skipped=True)
    else:
        probe_now = datetime.now(timezone.utc)
        probe_appended, probe_line = record_probe_history(
            checker.probe_results, now=probe_now)
        # 回归判定在落账后读同一历史文件（与汇总行同一时刻口径）；
        # 只报行，不参与 passed/退出码计算。
        p95_regression = probe_p95_regression_status(now=probe_now)
        jitter_regression = probe_jitter_regression_status(now=probe_now)
        if args.no_probe_summary:
            probe_summary_line = "probe-summary: skipped (--no-probe-summary)"
        elif not probe_appended:
            probe_summary_line = ("probe-summary: skipped "
                                  "(probe history append failed)")
        else:
            _summary_ok, probe_summary_line, _summary = \
                publish_probe_summary(
                    fleet_ws_url=args.fleet_ws_url, ws_token=ws_token,
                    timeout=args.timeout)
    passed = sum(1 for r in results if r["ok"])
    timing = build_timing(results)
    # 冒烟新鲜度只报行（任务 #1164）：在 timing 行之前打印，
    # unknown/stale/fail 均不参与 passed/退出码计算。
    smoke_freshness = smoke_freshness_status(
        path=args.smoke_latest_file, now=args.smoke_now,
        max_age_hours=args.smoke_max_age_hours)
    # timing 历史落账与趋势行（任务 #1168）：落账失败只报不改退出码；
    # 落账成功时趋势读文件（含当轮），关闭/失败时当轮以内存计入。
    timing_now = _timing_now(args.timing_now)
    _appended, timing_history_error = record_timing_history(
        timing, path=args.timing_history_file, now=timing_now,
        enabled=not args.no_timing_history)
    timing_trend = timing_trend_status(
        path=args.timing_history_file, now=timing_now,
        current=None if _appended else timing,
        history_error=timing_history_error)
    report = {"tool": "round_check2.py", "passed": passed,
              "total": len(results),
              "ok": passed == len(results), "checks": results,
              "probe_history_appended": probe_appended,
              "probe_history_summary": probe_line,
              "probe_p95_regression": p95_regression,
              "probe_jitter_regression": jitter_regression,
              "probe_summary": probe_summary_line,
              "smoke_freshness": smoke_freshness,
              "timing": timing,
              "timing_trend": timing_trend}

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=1))
    else:
        for r in results:
            mark = "PASS" if r["ok"] else "FAIL"
            print(f"{r['num']} {r['name']}: {mark} {fmt_detail(r['detail'])}")
        failed = [r["num"] for r in results if not r["ok"]]
        print(f"round_check2: {'PASS' if passed == len(results) else 'FAIL'} "
              f"{passed}/{len(results)}"
              + (f" fail={','.join(failed)}" if failed else ""))
        if probe_line:
            print(probe_line)
        print(p95_regression["line"])
        print(jitter_regression["line"])
        if probe_summary_line:
            print(probe_summary_line)
        print(smoke_freshness["line"])
        print(timing_line(timing))
        print(timing_trend["line"])
    return EXIT_PASS if passed == len(results) else EXIT_FAIL


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
