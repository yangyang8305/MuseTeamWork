#!/usr/bin/env python3
"""diag_bundle.py - 故障诊断包一键导出（离线包，可带走）。

一条命令生成诊断包（目录或 .zip），内含：
  manifest.json      生成时间（JST）、包内每件文件名/字节数/sha256、
                     控制台 html/server 版本号（能取到时）、任务计数
  round_check2.txt   round_check2.py --json 的输出；取不到时写明原因
  services.json      三服务（8377 ghostbus / 8378 fleet-ws / 8380
                     fleet-console）端口监听、HTTP 状态与耗时，
                     探针口径同 round_check2 ③
  alerts.json        最近告警摘要（控制台 /api/alerts，只摘要、条数上限）
  audit.json         最近审计摘要（控制台 /api/audit，只摘要、条数上限）
  state-summary.json 控制台 /api/state 摘要（seq、任务计数、版本号来源）
  cooccur.json       最近一次异常共现扫描（anomaly_cooccur_scan.py --json）
                     摘要：共现窗数、最高种类数、每窗起止（JST）与种类
                     清单；无扫描结果时该节标 unknown 并写明原因类别，
                     导出照常成功、不影响退出码（见下）
  retention.json     最近一次历史分层保留核查
                     （history_retention_check.py --json）摘要：五类
                     （events/alerts/audit/usage/probe）各自体积、记录数、
                     最老时间、是否超保留，及超保留类数；无核查结果时
                     该节标 unknown 并写明原因类别，导出照常成功、
                     不影响退出码（见下）
  audit-scan.json    最近一次审计敏感值扫描
                     （audit_sensitive_scan.py --json）汇总：扫描文件数、
                     命中总数、按类别计数、判定/生成时间；只带计数，
                     findings 明细（文件/行号/sha 前缀/命中值）一律不进
                     包；无扫描结果时该节标 unknown 并写明原因类别，
                     导出照常成功、不影响退出码（见下）
  smoke.json         最近一次冒烟双向核对结果（约定文件
                     smoke-latest.json）：成员、判定时间、源/回写字节数
                     与 sha256、verdict（pass/fail）；冒烟正文不进包，
                     只带字节数与 sha；无结果时该节标 unknown 并写明
                     原因类别，导出照常成功、不影响退出码（见下）
  archive-trigger.json 最近一次归档触发判定（约定文件
                     archive-trigger-latest.json）：decision、连续
                     warn-or-above 次数 x/y、最近 level、判定时间；
                     无判定/判定坏时 decision 标 unknown 并写明原因
                     类别，导出照常成功、不影响退出码（见下）
  forbidden-attempts.json 越权尝试最近事件：累计计数、近 24 小时
                     计数、最近 10 条（时间倒序，每条只带
                     actor/tool/target/at）；事件源不可达时该节
                     标 unknown，导出照常成功、不影响退出码（见下）

与控制台「诊断快照页」的区别：快照页在控制台里在线看；本包是离线文件，
可带走、可附在工单里、可事后比对 manifest 的 sha256。

脱敏：包内不得含任何令牌值、密钥文件内容、成员 token。
  - 脚本不收集任何文件（不遍历目录），更不收集 *token* / *secret* /
    *.key 文件；唯一会执行的外部文件是 round_check2.py 本身。
  - 凭证只在运行时从文件读、只用于探针鉴权头，值不写进包；
    且会作为已知秘密串从所有包内文本中精确抹除。
  - 所有包内文本（manifest 除外，它由本脚本生成且只含哈希与计数）
    写入前过脱敏过滤：token/secret/password/api-key 等键值对、
    Bearer 串、以及 40 字符以上的疑似令牌长串一律打码。

round_check2 的取法：调用它（不改它本身）。默认找本脚本同目录的
round_check2.py，也可用 --round-check 指定路径；找不到或跑不起来时
round_check2.txt 写明原因，包照常生成。

异常共现扫描结果的取法（只读文件，不调用扫描脚本、不改它）：
  --cooccur <路径> 指向 anomaly_cooccur_scan.py --json 的输出文件
  （结构化数组：每窗 start/end/kind_count/event_count/kinds/counts/
  representatives）。未给 --cooccur 时自动探测约定文件名
  anomaly-cooccur-latest.json：先当前工作目录（仓库根运行口径），
  再本脚本同目录（共享区约定落点），存在才读。显式给了 --cooccur
  就只认该路径，不回退自动探测。文件缺失/不存在/JSON 坏/形状不对时
  cooccur.json 标 status=unknown 并写 reason_category
  （missing / invalid_json / invalid_shape / unreadable /
  forbidden_filename），manifest 的 cooccur_window_count 为 null；
  这是可选节，不抛栈、不改变退出码口径（不因此变 1）。空数组是
  有效结果（扫过、无共现）：status=ok、窗数 0，与 unknown 区分。
  共现数据进包前与其它件同样过 redact_obj 脱敏，长文本截断。

历史分层保留核查结果的取法（只读文件，不调用核查脚本、不改它）：
  --retention-result <路径> 指向 history_retention_check.py --json 的
  输出文件（对象：generated_at / exit_code / summary / categories，
  categories 为五类条目，每条 category / path / status / size_bytes /
  record_count / oldest_time / oldest_epoch / age_days /
  retention_days / unknown_records / note；status 为
  ok / over / missing / unknown，over 即超保留）。未给
  --retention-result 时自动探测约定文件名
  history-retention-latest.json：先当前工作目录，再本脚本同目录，
  存在才读。显式给了就只认该路径，不回退自动探测。文件缺失/不存在/
  JSON 坏/字段缺失或形状不对时 retention.json 标 status=unknown 并写
  reason_category（missing / invalid_json / invalid_shape /
  unreadable / forbidden_filename），manifest 的
  retention_over_count 为 null；这是可选节，不抛栈、不改变退出码
  口径（不因此变 1）。包内只留摘要字段（不带源文件 path），进包前
  与其它件同样过 redact_obj 脱敏，长文本截断，不新增令牌类内容。

审计敏感值扫描结果的取法（只读文件，不调用扫描脚本、不改它）：
  --audit-scan <路径> 指向 audit_sensitive_scan.py --json 的输出文件
  （对象：files 扫描文件数 / findings 命中数组 / counts 按类别计数，
  findings 每条含文件/行号/类别/长度/sha 前 8 位、不含原文；判定/生成
  时间字段 generated_at / checked_at / scanned_at 等有则带、无则标
  未知）。未给 --audit-scan 时自动探测约定文件名
  audit-sensitive-latest.json：先当前工作目录，再本脚本同目录，存在
  才读。显式给了就只认该路径，不回退自动探测。文件缺失/不存在/JSON
  坏/形状不对时 audit-scan.json 标 status=unknown 并写 reason_category
  （missing / invalid_json / invalid_shape / unreadable /
  forbidden_filename），manifest 的 audit_scan_finding_count 为 null；
  这是可选节，不抛栈、不改变退出码口径（不因此变 1）。零命中是有效
  结果：status=ok、命中数 0，与 unknown 区分。包内只留计数（扫描文件
  数、命中总数、按类别计数）与判定/生成时间，findings 明细（文件路径、
  行号、sha 前缀、命中值原文）一律不进包；进包前与其它件同样过
  redact_obj 脱敏。

冒烟双向核对结果的取法（只读文件，不跑冒烟、不改源/回写文件）：
  --smoke-file <路径> 指向冒烟结果约定文件（对象：member 成员名 /
  at ISO 判定时间 / sourceBytes 源字节数 / sourceSha256 源 sha256 /
  replyBytes 回写字节数 / replySha256 回写 sha256 / verdict
  pass|fail）。未给 --smoke-file 时自动探测约定文件名
  smoke-latest.json：先当前工作目录，再本脚本同目录，存在才读
  （与 audit-scan 节取数方式一致）。显式给了就只认该路径，不回退
  自动探测。文件缺失/不存在/JSON 坏/字段缺失或形状不对时 smoke.json
  标 status=unknown 并写 reason_category（missing / invalid_json /
  invalid_shape / unreadable / forbidden_filename），manifest 的
  smoke_verdict 为 null；这是可选节，不抛栈、不改变退出码口径
  （不因此变 1）。verdict 与 sha 自洽校验：sourceSha256 /
  replySha256 非 64 位十六进制时标 unknown（invalid_shape），不当
  pass；verdict 非 pass/fail 同样标 unknown。包内只带成员、时间、
  字节数与 sha，冒烟正文不进包；已校验的 64 位 sha 原样保留
  （不被长串脱敏打码），其余字段照常过 redact_obj 脱敏。

归档触发判定结果的取法（只读文件，不调用判定脚本、不改它）：
  --archive-trigger-file <路径> 指向 archive_trigger_check.py 的
  最近判定文件（对象字段口径仿控制台：at 判定时间 / decision
  trigger|no-trigger|insufficient-history|unreadable-history /
  consecutive_warn_or_above 连续 warn-or-above 次数 /
  required_consecutive 触发所需连续次数 / latest_level
  ok|warn|critical|null）。未给时自动探测约定文件名
  archive-trigger-latest.json：先当前工作目录，再本脚本同目录，
  存在才读（与 smoke 节取数方式一致）。显式给了就只认该路径，
  不回退自动探测。文件缺失/不存在/JSON 坏/字段缺失或畸形
  （decision 非四值、latest_level 非 ok/warn/critical/null、次数
  非非负整数、at 不可解析）时 archive-trigger.json 标
  status=unknown、decision=unknown 并写 reason_category
  （missing / invalid_json / invalid_shape / unreadable /
  forbidden_filename），manifest 的 archive_trigger_decision
  同样为 unknown；这是可选节，不抛栈、不改变退出码口径
  （不因此变 1）。包内只带白名单字段（decision、连续次数 x/y、
  最近 level、判定时间），源文件其余字段（如 reason）不进包；
  进包前与其它件同样过 redact_obj 脱敏，不新增令牌类内容。

越权尝试最近事件的取法（只读事件，不改中转/控制台）：
  默认复用本脚本已有的控制台取数路径：/api/state 响应里的
  state.events，筛 type=forbidden.attempt 的条目（实际字段
  actor/at/summary/type；tool/target 若事件带同名字段则取之，
  summary 里带 tool=…/target=… 键值时取其值，缺失一律写 null，
  不编造）。也可用 --forbidden-file <路径> 指定本地事件 JSON
  文件（供离线与测试）：接受事件数组，或 {events: [...]}，
  或 {state: {events: [...]}} 三种同形包装。显式给了
  --forbidden-file 就只认该路径，不回退控制台。事件源不可达/
  文件缺失/JSON 坏/形状不对时 forbidden-attempts.json 标
  status=unknown 并写 reason_category（missing / invalid_json /
  invalid_shape / unreadable / forbidden_filename /
  unavailable），manifest 的 forbidden_total/forbidden_last24h
  为 null；这是可选节，不抛栈、不改变退出码口径（不因此变 1）。
  无尝试是有效结果：status=ok、total=0、last24h=0、recent=[]，
  与 unknown 区分。近 24 小时口径与控制台总览一致：恰好 24
  小时前计入，未来事件只计累计不计近 24 小时。畸形条目（非
  对象、type 不符、at 不可解析）跳过不崩。包内每条只带
  actor/tool/target/at 四字段，事件原文其余字段一律不进包；
  进包前与其它件同样过 redact_obj 脱敏。

只用标准库。连不上现网时仍生成包，对应件写明不可达。

退出码（三者可区分）：
  0  全部取到，包已生成
  1  部分取不到（某件不可达/缺失），包已生成
  2  参数错误（缺 --out、输出已存在且未加 --force、限额非法等），未生成

用法：
    python3 diag_bundle.py --out <目录或 .zip 路径> [--force]
        [--console-url http://100.126.115.63:8380]
        [--bus-url http://100.126.115.63:8377]
        [--fleet-ws-url http://100.126.115.63:8378]
        [--host 100.126.115.63] [--timeout 15]
        [--alert-limit 20] [--audit-limit 20]
        [--round-check round_check2.py] [--cooccur anomaly-cooccur-latest.json]
        [--retention-result history-retention-latest.json]
        [--audit-scan audit-sensitive-latest.json]
        [--smoke-file smoke-latest.json]
        [--archive-trigger-file archive-trigger-latest.json]
        [--forbidden-file events.json]
        [--bus-key-file F] [--bus-token-file F] [--fleet-ws-token-file F]

凭证文件默认按 round_check2 口径找（环境变量优先）：
  中转 key：$BUS_KEY_FILE 或脚本旁 relay-key.txt / bus-key.txt
  成员 token：$BUS_TOKEN_FILE 或脚本旁 chovy-agent-token.txt / worker-token.txt
  fleet-ws 令牌：$FLEET_WS_TOKEN_FILE 或脚本旁 fleet-ws-token.txt / ~/fleet-ws-token.txt
找不到凭证不报错：探针不带鉴权头，HTTP 状态照实记录（如 401）。
代理推导与 round_check2 一致：从 HTTPS_PROXY 取 host、走 3130 端口。
"""

import argparse
import base64
import fnmatch
import hashlib
import json
import os
import re
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from dataclasses import dataclass, field
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
TZ = ZoneInfo("Asia/Tokyo")

DEFAULT_HOST = "100.126.115.63"
DEFAULT_BUS_URL = "http://100.126.115.63:8377"
DEFAULT_FLEET_WS_URL = "http://100.126.115.63:8378"
DEFAULT_CONSOLE_URL = "http://100.126.115.63:8380"

EXIT_OK = 0
EXIT_PARTIAL = 1
EXIT_PARAM = 2

REDACTED = "***REDACTED***"
COOCCUR_LATEST_NAME = "anomaly-cooccur-latest.json"
RETENTION_LATEST_NAME = "history-retention-latest.json"
AUDIT_SCAN_LATEST_NAME = "audit-sensitive-latest.json"
SMOKE_LATEST_NAME = "smoke-latest.json"
ARCHIVE_TRIGGER_LATEST_NAME = "archive-trigger-latest.json"
RETENTION_CATEGORIES = ("events", "alerts", "audit", "usage", "probe")
FORBIDDEN_PATTERNS = ("*token*", "*secret*", "*.key")


class ParamError(Exception):
    """参数错误，退出码 2。"""


class Unavailable(Exception):
    """某件取不到（不可达/缺失），包仍生成，退出码 1。"""


# ---------------------------------------------------------------------------
# 脱敏
# ---------------------------------------------------------------------------
_KV_RE = re.compile(
    r"(?i)\b(token|secret|password|passwd|api[_-]?key|authorization|cookie)"
    r"(\s*[:=]\s*)(\S+)")
_BEARER_RE = re.compile(r"(?i)\bBearer\s+\S+")
_LONG_RE = re.compile(r"\b[A-Za-z0-9_\-+/=]{40,}\b")


def is_forbidden_filename(name):
    """*token* / *secret* / *.key 一律不收集（大小写不敏感）。"""
    low = os.path.basename(str(name)).lower()
    return any(fnmatch.fnmatch(low, pat) for pat in FORBIDDEN_PATTERNS)


def redact(text, known_secrets=()):
    """对疑似令牌长串打码；已知秘密串精确抹除。"""
    if not isinstance(text, str):
        text = str(text)
    for secret in known_secrets:
        if secret:
            text = text.replace(secret, REDACTED)
    text = _BEARER_RE.sub("Bearer " + REDACTED, text)
    text = _KV_RE.sub(lambda m: m.group(1) + m.group(2) + REDACTED, text)
    text = _LONG_RE.sub(REDACTED, text)
    return text


def redact_obj(obj, known_secrets=()):
    """递归脱敏 JSON 结构里的所有字符串（键名疑似秘密时整值打码）。"""
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            if re.search(r"(?i)token|secret|password|api[_-]?key", str(k)):
                out[k] = REDACTED
            else:
                out[k] = redact_obj(v, known_secrets)
        return out
    if isinstance(obj, list):
        return [redact_obj(v, known_secrets) for v in obj]
    if isinstance(obj, str):
        return redact(obj, known_secrets)
    return obj


# ---------------------------------------------------------------------------
# 配置与传输层（真实实现走 urllib + 组网代理；测试用假传输替换）
# ---------------------------------------------------------------------------
@dataclass
class Config:
    console_url: str = DEFAULT_CONSOLE_URL
    bus_url: str = DEFAULT_BUS_URL
    fleet_ws_url: str = DEFAULT_FLEET_WS_URL
    host: str = DEFAULT_HOST
    timeout: int = 15
    alert_limit: int = 20
    audit_limit: int = 20
    round_check_path: str = None  # None = 本脚本同目录 round_check2.py
    cooccur_path: str = None  # None = 自动探测 anomaly-cooccur-latest.json
    cooccur_auto_dirs: tuple = None  # None = (cwd, 本脚本同目录)；测试可注入
    retention_path: str = None  # None = 自动探测 history-retention-latest.json
    retention_auto_dirs: tuple = None  # None = (cwd, 本脚本同目录)；测试可注入
    audit_scan_path: str = None  # None = 自动探测 audit-sensitive-latest.json
    audit_scan_auto_dirs: tuple = None  # None = (cwd, 本脚本同目录)；测试可注入
    smoke_path: str = None  # None = 自动探测 smoke-latest.json
    smoke_auto_dirs: tuple = None  # None = (cwd, 本脚本同目录)；测试可注入
    archive_trigger_path: str = None  # None = 自动探测 archive-trigger-latest.json
    archive_trigger_auto_dirs: tuple = None  # None = (cwd, 本脚本同目录)；测试可注入
    forbidden_path: str = None  # None = 用控制台 /api/state 的 state.events
    bus_headers: dict = field(default_factory=dict)
    fleet_ws_headers: dict = field(default_factory=dict)
    credentials_available: dict = field(default_factory=dict)
    known_secrets: tuple = ()


def tunnel_proxy():
    """组网代理：从 HTTPS_PROXY 取 host、端口改 3130（与 round_check2 一致）。"""
    hp = os.environ.get("HTTPS_PROXY", "")
    host = urllib.parse.urlparse(hp).hostname if hp else None
    if not host:
        return None
    return "http://%s:3130" % host


class RealTransport:
    def __init__(self, timeout=15):
        self.timeout = timeout
        proxy = tunnel_proxy()
        self.proxy = proxy
        self.opener = urllib.request.build_opener(
            urllib.request.ProxyHandler(
                {"http": proxy, "https": proxy} if proxy else {}))

    def get_json(self, url, headers=None):
        """返回 (http_status, parsed_json_or_None, ms)。连不上抛 Unavailable。"""
        req = urllib.request.Request(url, headers=headers or {})
        start = time.monotonic()
        try:
            with self.opener.open(req, timeout=self.timeout) as r:
                body = r.read()
                status = r.status
        except urllib.error.HTTPError as e:
            body = e.read()
            status = e.code
        except Exception as e:
            raise Unavailable(f"GET {url} 失败: {e}")
        ms = int((time.monotonic() - start) * 1000)
        try:
            data = json.loads(body.decode())
        except Exception:
            data = None
        return status, data, ms

    def http_probe(self, url, headers=None):
        """只取 HTTP 状态与耗时。连不上抛 Unavailable。"""
        req = urllib.request.Request(url, headers=headers or {})
        start = time.monotonic()
        try:
            with self.opener.open(req, timeout=self.timeout) as r:
                r.read()
                status = r.status
        except urllib.error.HTTPError as e:
            e.read()
            status = e.code
        except Exception as e:
            raise Unavailable(f"GET {url} 失败: {e}")
        return status, int((time.monotonic() - start) * 1000)

    def tcp_probe(self, host, port):
        """端口监听探测（经组网代理 CONNECT，口径同 round_check2 ③）。
        返回 (listening, ms)，不抛异常。"""
        start = time.monotonic()
        ok = False
        try:
            if self.proxy:
                pu = urllib.parse.urlparse(self.proxy)
                sock = socket.create_connection(
                    (pu.hostname, pu.port or 3130), timeout=self.timeout)
                req = (f"CONNECT {host}:{port} HTTP/1.1\r\n"
                       f"Host: {host}:{port}\r\n")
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
                first = resp.split(b"\r\n", 1)[0].split()
                ok = len(first) > 1 and first[1] == b"200"
            else:
                sock = socket.create_connection((host, port),
                                                timeout=self.timeout)
                sock.close()
                ok = True
        except Exception:
            ok = False
        return ok, int((time.monotonic() - start) * 1000)

    def run_round_check(self, path, cfg):
        """调用 round_check2.py --json，返回 (exit_code, 输出文本)。
        文件不存在/跑不起来抛 Unavailable（写明原因）。"""
        if not path or not os.path.isfile(path):
            raise Unavailable(f"round_check2 脚本不存在: {path}")
        if is_forbidden_filename(path):
            raise Unavailable(f"拒绝执行疑似凭证文件: {path}")
        cmd = [sys.executable, path, "--json",
               "--timeout", str(cfg.timeout),
               "--bus-url", cfg.bus_url,
               "--console-url", cfg.console_url,
               "--fleet-ws-url", cfg.fleet_ws_url]
        try:
            r = subprocess.run(cmd, capture_output=True, text=True,
                               timeout=max(60, cfg.timeout * 6))
        except Exception as e:
            raise Unavailable(f"round_check2 执行失败: {e}")
        out = r.stdout
        if r.stderr.strip():
            out += "\n[stderr]\n" + r.stderr
        return r.returncode, out


# ---------------------------------------------------------------------------
# 各件采集（摘要化：只取需要的字段、截断长文本、条数上限）
# ---------------------------------------------------------------------------
def _trunc(value, limit=200):
    s = "" if value is None else str(value)
    return s if len(s) <= limit else s[:limit] + "…"


def parse_versions(ws_root):
    """从共享区根目录清单里取 server-v<N> / console-v<N> 的最大 N 当版本号。
    取不到返回 None（不编造）。"""
    best = {"server": None, "console_html": None}
    for entry in ws_root or []:
        name = entry.get("name", "") if isinstance(entry, dict) else str(entry)
        m = re.match(r"server-v(\d+)\.mjs\.b64$", name)
        if m:
            v = int(m.group(1))
            if best["server"] is None or v > int(best["server"][1:]):
                best["server"] = f"v{v}"
        m = re.match(r"console-v(\d+)\.html\.b64$", name)
        if m:
            v = int(m.group(1))
            if best["console_html"] is None or v > int(best["console_html"][1:]):
                best["console_html"] = f"v{v}"
    return best


def summarize_alerts(data, limit):
    alerts = (data or {}).get("alerts", []) if isinstance(data, dict) else []
    items = [{
        "level": a.get("level"), "kind": a.get("kind"),
        "agent": a.get("agent"), "title": _trunc(a.get("title")),
        "detail": _trunc(a.get("detail")), "at": a.get("at"),
        "fingerprint": a.get("fingerprint"),
    } for a in alerts[:limit] if isinstance(a, dict)]
    return {
        "total": (data or {}).get("count", len(alerts)),
        "critical": (data or {}).get("critical"),
        "warning": (data or {}).get("warning"),
        "limit": limit, "shown": len(items), "alerts": items,
    }


def summarize_audit(data, limit):
    rows = (data or {}).get("audit", []) if isinstance(data, dict) else []
    items = [{
        "at": r.get("at"), "actor": r.get("actor"),
        "action": r.get("action"), "target": _trunc(r.get("target")),
        "detail": _trunc(r.get("detail")),
    } for r in rows[:limit] if isinstance(r, dict)]
    return {"total_returned": len(rows), "limit": limit,
            "shown": len(items), "audit": items}


def collect_services(transport, cfg):
    """三服务状态，探针口径同 round_check2 ③。返回 (dict, all_ok)。"""
    probes = [
        ("ghostbus", 8377, cfg.bus_url + "/api/events?limit=1",
         cfg.bus_headers, 200),
        ("fleet-ws", 8378,
         cfg.fleet_ws_url + "/files/__round_check_probe__.txt",
         cfg.fleet_ws_headers, 404),
        ("fleet-console", 8380, cfg.console_url + "/api/state", None, 200),
    ]
    services = {}
    all_ok = True
    for name, port, url, headers, want in probes:
        listening, tcp_ms = transport.tcp_probe(cfg.host, port)
        entry = {"port": port, "listening": listening, "tcp_ms": tcp_ms,
                 "http_url": url, "http_expected": want}
        try:
            status, http_ms = transport.http_probe(url, headers=headers)
            entry["http_status"] = status
            entry["http_ms"] = http_ms
            entry["ok"] = bool(listening and status == want)
        except Unavailable as e:
            entry["http_status"] = None
            entry["http_ms"] = None
            entry["error"] = str(e)
            entry["ok"] = False
        if not entry["ok"]:
            all_ok = False
        services[name] = entry
    return services, all_ok


def _json_piece(obj, cfg):
    text = json.dumps(redact_obj(obj, cfg.known_secrets),
                      ensure_ascii=False, indent=2) + "\n"
    return text.encode("utf-8")


def _jst_iso(value):
    """ISO 时间串转 JST ISO；解析不了原样截断返回（不编造）。"""
    if value is None:
        return None
    text = str(value).strip()
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return _trunc(text, 80)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=TZ)
    return dt.astimezone(TZ).isoformat()


def _cooccur_unknown(reason_category, source=None):
    return {
        "available": False, "status": "unknown",
        "reason_category": reason_category, "source": source,
        "window_count": None, "max_kind_count": None, "windows": [],
        "summary": "异常共现扫描结果未知（%s）" % reason_category,
    }


def summarize_cooccur(data, source=None):
    """anomaly_cooccur_scan.py --json 输出 -> 包内 cooccur 节摘要。

    接受结构化数组（现行形状），也容忍 {"windows": [...]} /
    {"results": [...]} 包裹；其它形状抛 ValueError（标 invalid_shape）。
    只取摘要字段、截断长文本；脱敏在 _json_piece 的 redact_obj 里做。
    """
    if isinstance(data, dict):
        rows = None
        for key in ("windows", "results", "cooccur"):
            if isinstance(data.get(key), list):
                rows = data[key]
                break
        if rows is None:
            raise ValueError("cooccur JSON 不是数组或含 windows/results 的对象")
    elif isinstance(data, list):
        rows = data
    else:
        raise ValueError("cooccur JSON 不是数组")
    windows = []
    for w in rows:
        if not isinstance(w, dict):
            raise ValueError("cooccur 窗条目不是对象")
        kinds = w.get("kinds")
        if not isinstance(kinds, list):
            counts0 = w.get("counts")
            kinds = sorted(counts0) if isinstance(counts0, dict) else []
        kinds = [_trunc(k, 80) for k in kinds[:50]]
        counts = w.get("counts") if isinstance(w.get("counts"), dict) else {}
        counts = {_trunc(k, 80): v for k, v in list(counts.items())[:50]
                  if isinstance(v, (int, float))}
        kind_count = w.get("kind_count")
        if not isinstance(kind_count, int) or kind_count < 0:
            kind_count = len(kinds) or len(counts)
        reps = []
        for r in (w.get("representatives") or [])[:50]:
            if isinstance(r, dict):
                reps.append({
                    "kind": _trunc(r.get("kind"), 80),
                    "at_jst": _jst_iso(r.get("at")),
                    "summary": _trunc(r.get("summary")),
                })
        windows.append({
            "start_jst": _jst_iso(w.get("start")),
            "end_jst": _jst_iso(w.get("end")),
            "kind_count": kind_count,
            "event_count": w.get("event_count")
                if isinstance(w.get("event_count"), int) else None,
            "kinds": kinds, "counts": counts, "representatives": reps,
        })
    max_kind = max((w["kind_count"] for w in windows), default=0)
    lines = ["异常共现窗 %d 个，最高种类数 %d" % (len(windows), max_kind)]
    for w in windows:
        lines.append("- %s .. %s  %d 类：%s" % (
            w["start_jst"], w["end_jst"], w["kind_count"],
            ", ".join(w["kinds"])))
    return {
        "available": True, "status": "ok", "reason_category": None,
        "source": source, "window_count": len(windows),
        "max_kind_count": max_kind, "windows": windows,
        "summary": "\n".join(lines),
    }


def load_cooccur(cfg):
    """读最近一次共现扫描结果；任何缺失/坏数据都返回 unknown 节，不抛。

    返回 (obj, ok)。显式 --cooccur 只认该路径；未给时在约定目录里
    探测 anomaly-cooccur-latest.json，存在才读。
    """
    path = cfg.cooccur_path
    if not path:
        dirs = cfg.cooccur_auto_dirs or (os.getcwd(), HERE)
        for d in dirs:
            cand = os.path.join(d, COOCCUR_LATEST_NAME)
            if os.path.isfile(cand):
                path = cand
                break
        if not path:
            return _cooccur_unknown("missing"), False
    source = os.path.basename(str(path))
    if is_forbidden_filename(path):
        return _cooccur_unknown("forbidden_filename", source), False
    if not os.path.isfile(path):
        return _cooccur_unknown("missing", source), False
    try:
        with open(path, encoding="utf-8") as f:
            raw = f.read()
    except OSError:
        return _cooccur_unknown("unreadable", source), False
    try:
        data = json.loads(raw)
    except ValueError:
        return _cooccur_unknown("invalid_json", source), False
    try:
        return summarize_cooccur(data, source=source), True
    except ValueError:
        return _cooccur_unknown("invalid_shape", source), False


def _retention_unknown(reason_category, source=None):
    return {
        "available": False, "status": "unknown",
        "reason_category": reason_category, "source": source,
        "over_count": None, "categories": [],
        "summary": "历史分层保留核查结果未知（%s）" % reason_category,
    }


def _retention_int_or_none(value):
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError("retention 数值字段不是非负整数或 null")
    return value


def summarize_retention(data, source=None):
    """history_retention_check.py --json 输出 -> 包内 retention 节摘要。

    真实形状：{generated_at, exit_code, summary, categories:[五类条目]}，
    每条含 category/status/size_bytes/record_count/oldest_time/
    retention_days（另有 path/oldest_epoch/age_days/unknown_records/
    note）。五类须齐全且不重复，必填字段缺失或类型不对抛 ValueError
    （标 invalid_shape）。size_bytes/record_count/oldest_time 可为 null
    （源文件 missing/unknown 时核查脚本即如此输出）。只取摘要字段、
    不带源 path，截断长文本；脱敏在 _json_piece 的 redact_obj 里做。
    """
    if not isinstance(data, dict) or not isinstance(
            data.get("categories"), list):
        raise ValueError("retention JSON 不是含 categories 数组的对象")
    by_category = {}
    for entry in data["categories"]:
        if not isinstance(entry, dict):
            raise ValueError("retention 类条目不是对象")
        for field_name in ("category", "status", "size_bytes",
                           "record_count", "oldest_time",
                           "retention_days"):
            if field_name not in entry:
                raise ValueError("retention 类条目缺字段 %s" % field_name)
        category = entry["category"]
        if category not in RETENTION_CATEGORIES or category in by_category:
            raise ValueError("retention 类别未知或重复: %r" % (category,))
        status = entry["status"]
        if status not in ("ok", "over", "missing", "unknown"):
            raise ValueError("retention status 未知: %r" % (status,))
        oldest_time = entry["oldest_time"]
        if oldest_time is not None and not isinstance(oldest_time, str):
            raise ValueError("retention oldest_time 不是字符串或 null")
        age_days = entry.get("age_days")
        if age_days is not None and (isinstance(age_days, bool)
                                     or not isinstance(age_days, (int, float))):
            raise ValueError("retention age_days 不是数值或 null")
        by_category[category] = {
            "category": category,
            "status": status,
            "over_retention": status == "over",
            "size_bytes": _retention_int_or_none(entry["size_bytes"]),
            "record_count": _retention_int_or_none(entry["record_count"]),
            "oldest_time": _trunc(oldest_time, 80) if oldest_time else None,
            "oldest_time_jst": _jst_iso(oldest_time),
            "age_days": age_days,
            "retention_days": _retention_int_or_none(
                entry["retention_days"]),
            "unknown_records": _retention_int_or_none(
                entry.get("unknown_records", 0)),
            "note": _trunc(entry.get("note")),
        }
        if by_category[category]["retention_days"] is None:
            raise ValueError("retention retention_days 不能为 null")
    if set(by_category) != set(RETENTION_CATEGORIES):
        raise ValueError("retention 五类不齐全")
    categories = [by_category[c] for c in RETENTION_CATEGORIES]
    over = [c for c in categories if c["over_retention"]]
    lines = ["历史分层保留核查：超保留 %d 类（共 %d 类）"
             % (len(over), len(categories))]
    for c in categories:
        lines.append(
            "- %s status=%s size_bytes=%s record_count=%s "
            "oldest_time=%s retention_days=%s over_retention=%s" % (
                c["category"], c["status"],
                "-" if c["size_bytes"] is None else c["size_bytes"],
                "-" if c["record_count"] is None else c["record_count"],
                c["oldest_time"] or "unknown", c["retention_days"],
                "true" if c["over_retention"] else "false"))
    summary_counts = data.get("summary")
    if not isinstance(summary_counts, dict):
        summary_counts = {}
    return {
        "available": True, "status": "ok", "reason_category": None,
        "source": source,
        "generated_at": _trunc(data.get("generated_at"), 80) or None,
        "check_exit_code": data.get("exit_code")
            if isinstance(data.get("exit_code"), int) else None,
        "summary_counts": {
            k: summary_counts.get(k) if isinstance(
                summary_counts.get(k), int) else None
            for k in ("ok", "over", "missing", "unknown")},
        "over_count": len(over),
        "over_categories": [c["category"] for c in over],
        "categories": categories,
        "summary": "\n".join(lines),
    }


def load_retention(cfg):
    """读最近一次分层保留核查结果；缺失/坏数据都返回 unknown 节，不抛。

    返回 (obj, ok)。显式 --retention-result 只认该路径；未给时在约定
    目录里探测 history-retention-latest.json，存在才读。
    """
    path = cfg.retention_path
    if not path:
        dirs = cfg.retention_auto_dirs or (os.getcwd(), HERE)
        for d in dirs:
            cand = os.path.join(d, RETENTION_LATEST_NAME)
            if os.path.isfile(cand):
                path = cand
                break
        if not path:
            return _retention_unknown("missing"), False
    source = os.path.basename(str(path))
    if is_forbidden_filename(path):
        return _retention_unknown("forbidden_filename", source), False
    if not os.path.isfile(path):
        return _retention_unknown("missing", source), False
    try:
        with open(path, encoding="utf-8") as f:
            raw = f.read()
    except OSError:
        return _retention_unknown("unreadable", source), False
    try:
        data = json.loads(raw)
    except ValueError:
        return _retention_unknown("invalid_json", source), False
    try:
        return summarize_retention(data, source=source), True
    except ValueError:
        return _retention_unknown("invalid_shape", source), False


def _audit_scan_unknown(reason_category, source=None):
    return {
        "available": False, "status": "unknown",
        "reason_category": reason_category, "source": source,
        "scanned_file_count": None, "finding_count": None,
        "counts_by_category": [],
        "scanned_at": None, "scanned_at_jst": None,
        "scanned_at_unknown": True,
        "summary": "审计敏感值扫描结果未知（%s）" % reason_category,
    }


def _audit_scan_count(value, field_name):
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError("audit-scan %s 不是非负整数" % field_name)
    return value


def summarize_audit_scan(data, source=None):
    """audit_sensitive_scan.py --json 输出 -> 包内 audit-scan 节摘要。

    真实形状：{files, findings, counts}，files 为扫描文件数，findings
    为命中数组（每条含文件/行号/类别/长度/sha 前 8 位、不含原文），
    counts 为按类别计数。只取计数进包：扫描文件数、命中总数
    （len(findings)）、按类别计数；findings 明细一律不复制。判定/生成
    时间取源文件 generated_at / checked_at / scanned_at / judged_at /
    at / timestamp 中先出现者（字符串才认），无则 scanned_at 为 null
    且 scanned_at_unknown=true。必填字段缺失或类型不对抛 ValueError
    （标 invalid_shape）。脱敏在 _json_piece 的 redact_obj 里做。
    """
    if not isinstance(data, dict):
        raise ValueError("audit-scan JSON 不是对象")
    for field_name in ("files", "findings", "counts"):
        if field_name not in data:
            raise ValueError("audit-scan 缺字段 %s" % field_name)
    files = data["files"]
    if isinstance(files, list):
        scanned_file_count = len(files)
    else:
        scanned_file_count = _audit_scan_count(files, "files")
    findings = data["findings"]
    if not isinstance(findings, list):
        raise ValueError("audit-scan findings 不是数组")
    for entry in findings:
        if not isinstance(entry, dict):
            raise ValueError("audit-scan findings 条目不是对象")
    counts = data["counts"]
    if not isinstance(counts, dict):
        raise ValueError("audit-scan counts 不是对象")
    # 列表形 [{category, count}] 而非 dict：类别名可能含 token/password
    # 字样，dict 键会被 redact_obj 整值打码，计数就丢了；列表形只过
    # 字符串脱敏，计数保真。
    counts_by_category = []
    for category in sorted(counts, key=lambda k: str(k))[:50]:
        counts_by_category.append({
            "category": _trunc(category, 80),
            "count": _audit_scan_count(
                counts[category], "counts[%s]" % category)})
    scanned_at = None
    for field_name in ("generated_at", "checked_at", "scanned_at",
                       "judged_at", "at", "timestamp"):
        value = data.get(field_name)
        if isinstance(value, str) and value.strip():
            scanned_at = _trunc(value, 80)
            break
    lines = ["审计敏感值扫描：扫描文件 %d 个，命中 %d 条"
             % (scanned_file_count, len(findings))]
    for item in counts_by_category:
        lines.append("- %s %d 条" % (item["category"], item["count"]))
    return {
        "available": True, "status": "ok", "reason_category": None,
        "source": source,
        "scanned_file_count": scanned_file_count,
        "finding_count": len(findings),
        "counts_by_category": counts_by_category,
        "scanned_at": scanned_at,
        "scanned_at_jst": _jst_iso(scanned_at),
        "scanned_at_unknown": scanned_at is None,
        "summary": "\n".join(lines),
    }


def load_audit_scan(cfg):
    """读最近一次审计敏感值扫描结果；缺失/坏数据都返回 unknown 节，不抛。

    返回 (obj, ok)。显式 --audit-scan 只认该路径；未给时在约定目录里
    探测 audit-sensitive-latest.json，存在才读。
    """
    path = cfg.audit_scan_path
    if not path:
        dirs = cfg.audit_scan_auto_dirs or (os.getcwd(), HERE)
        for d in dirs:
            cand = os.path.join(d, AUDIT_SCAN_LATEST_NAME)
            if os.path.isfile(cand):
                path = cand
                break
        if not path:
            return _audit_scan_unknown("missing"), False
    source = os.path.basename(str(path))
    if is_forbidden_filename(path):
        return _audit_scan_unknown("forbidden_filename", source), False
    if not os.path.isfile(path):
        return _audit_scan_unknown("missing", source), False
    try:
        with open(path, encoding="utf-8") as f:
            raw = f.read()
    except OSError:
        return _audit_scan_unknown("unreadable", source), False
    try:
        data = json.loads(raw)
    except ValueError:
        return _audit_scan_unknown("invalid_json", source), False
    try:
        return summarize_audit_scan(data, source=source), True
    except ValueError:
        return _audit_scan_unknown("invalid_shape", source), False

def _smoke_unknown(reason_category, source=None):
    return {
        "available": False, "status": "unknown",
        "reason_category": reason_category, "source": source,
        "member": None, "at": None, "at_jst": None,
        "sourceBytes": None, "sourceSha256": None,
        "replyBytes": None, "replySha256": None,
        "verdict": None,
        "summary": "冒烟双向核对结果未知（%s）" % reason_category,
    }


_SMOKE_SHA_RE = re.compile(r"^[0-9a-fA-F]{64}$")


def _smoke_count(value, field_name):
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError("smoke %s 不是非负整数" % field_name)
    return value


def summarize_smoke(data, source=None):
    """冒烟约定文件 smoke-latest.json -> 包内 smoke 节摘要。

    约定形状：{member, at, sourceBytes, sourceSha256, replyBytes,
    replySha256, verdict}，verdict 只认 pass/fail。只带成员、判定
    时间、源/回写字节数与 sha 进包，冒烟正文不进包。字段缺失、类型
    不对、sha 非 64 位十六进制、verdict 非法时抛 ValueError（标
    invalid_shape / unknown，不当 pass）。fail 判定原样带出：
    status=ok（结果可读）、verdict=fail，与 unknown 区分。
    """
    if not isinstance(data, dict):
        raise ValueError("smoke JSON 不是对象")
    for field_name in ("member", "at", "sourceBytes", "sourceSha256",
                       "replyBytes", "replySha256", "verdict"):
        if field_name not in data:
            raise ValueError("smoke 缺字段 %s" % field_name)
    member = data["member"]
    if not isinstance(member, str) or not member.strip():
        raise ValueError("smoke member 不是非空字符串")
    at = data["at"]
    if not isinstance(at, str) or not at.strip():
        raise ValueError("smoke at 不是非空字符串")
    for field_name in ("sourceSha256", "replySha256"):
        value = data[field_name]
        if not isinstance(value, str) or not _SMOKE_SHA_RE.match(value):
            raise ValueError("smoke %s 不是 64 位十六进制 sha256"
                             % field_name)
    verdict = data["verdict"]
    if not isinstance(verdict, str) or verdict.strip().lower() not in (
            "pass", "fail"):
        raise ValueError("smoke verdict 不是 pass/fail")
    verdict = verdict.strip().lower()
    source_bytes = _smoke_count(data["sourceBytes"], "sourceBytes")
    reply_bytes = _smoke_count(data["replyBytes"], "replyBytes")
    return {
        "available": True, "status": "ok", "reason_category": None,
        "source": source,
        "member": _trunc(member, 80),
        "at": _trunc(at, 80),
        "at_jst": _jst_iso(at),
        "sourceBytes": source_bytes,
        "sourceSha256": data["sourceSha256"].lower(),
        "replyBytes": reply_bytes,
        "replySha256": data["replySha256"].lower(),
        "verdict": verdict,
        "summary": "冒烟双向核对：%s，成员 %s，源 %d 字节、回写 %d 字节"
                   % (verdict, _trunc(member, 80),
                      source_bytes, reply_bytes),
    }


def load_smoke(cfg):
    """读最近一次冒烟双向核对结果；缺失/坏数据都返回 unknown 节，不抛。

    返回 (obj, ok)。显式 --smoke-file 只认该路径；未给时在约定目录
    里探测 smoke-latest.json（先 cwd 再脚本同目录），存在才读。
    """
    path = cfg.smoke_path
    if not path:
        dirs = cfg.smoke_auto_dirs or (os.getcwd(), HERE)
        for d in dirs:
            cand = os.path.join(d, SMOKE_LATEST_NAME)
            if os.path.isfile(cand):
                path = cand
                break
        if not path:
            return _smoke_unknown("missing"), False
    source = os.path.basename(str(path))
    if is_forbidden_filename(path):
        return _smoke_unknown("forbidden_filename", source), False
    if not os.path.isfile(path):
        return _smoke_unknown("missing", source), False
    try:
        with open(path, encoding="utf-8") as f:
            raw = f.read()
    except OSError:
        return _smoke_unknown("unreadable", source), False
    try:
        data = json.loads(raw)
    except ValueError:
        return _smoke_unknown("invalid_json", source), False
    try:
        return summarize_smoke(data, source=source), True
    except ValueError:
        return _smoke_unknown("invalid_shape", source), False


def _smoke_json_piece(obj, cfg):
    """smoke 节序列化：照常脱敏，但已校验的 64 位 sha 原样保留。

    sha256 是 64 位十六进制，会被 redact 的 40+ 长串规则打码；它
    不是令牌，且任务要求包内 sha 可核对，故脱敏后把 summarize_smoke
    已校验（64 位十六进制）的 sourceSha256/replySha256 定点恢复。
    unknown 节 sha 为 null，不恢复任何东西。
    """
    redacted = redact_obj(obj, cfg.known_secrets)
    if obj.get("status") == "ok":
        for field_name in ("sourceSha256", "replySha256"):
            value = obj.get(field_name)
            if isinstance(value, str) and _SMOKE_SHA_RE.match(value):
                redacted[field_name] = value
    text = json.dumps(redacted, ensure_ascii=False, indent=2) + "\n"
    return text.encode("utf-8")


def _archive_trigger_unknown(reason_category, source=None):
    return {
        "available": False, "status": "unknown",
        "reason_category": reason_category, "source": source,
        "decision": "unknown",
        "consecutive_warn_or_above": None,
        "required_consecutive": None,
        "consecutive_display": None,
        "latest_level": None, "at": None, "at_jst": None,
        "summary": "归档触发判定未知（unknown，%s）" % reason_category,
    }


ARCHIVE_TRIGGER_DECISIONS = (
    "trigger", "no-trigger", "insufficient-history",
    "unreadable-history")
ARCHIVE_TRIGGER_LEVELS = ("ok", "warn", "critical")


def _archive_trigger_count(value, field_name):
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError(
            "archive-trigger %s 不是非负整数" % field_name)
    return value


def summarize_archive_trigger(data, source=None):
    """archive-trigger-latest.json -> 包内 archive-trigger 节摘要。

    字段口径仿控制台：at / decision（trigger / no-trigger /
    insufficient-history / unreadable-history）/
    consecutive_warn_or_above / required_consecutive（均为非负
    整数）/ latest_level（ok / warn / critical / null）。任一
    字段缺失或畸形、at 不可解析时抛 ValueError（标 invalid_shape
    / unknown）。只带白名单字段进包，源文件其余字段不进包；
    脱敏在 _json_piece 的 redact_obj 里做。
    """
    if not isinstance(data, dict):
        raise ValueError("archive-trigger JSON 不是对象")
    for field_name in ("at", "decision", "consecutive_warn_or_above",
                       "required_consecutive", "latest_level"):
        if field_name not in data:
            raise ValueError("archive-trigger 缺字段 %s" % field_name)
    decision = data["decision"]
    if decision not in ARCHIVE_TRIGGER_DECISIONS:
        raise ValueError("archive-trigger decision 不是四值之一")
    latest_level = data["latest_level"]
    if latest_level is not None and latest_level not in (
            ARCHIVE_TRIGGER_LEVELS):
        raise ValueError(
            "archive-trigger latest_level 不是 ok/warn/critical/null")
    consecutive = _archive_trigger_count(
        data["consecutive_warn_or_above"], "consecutive_warn_or_above")
    required = _archive_trigger_count(
        data["required_consecutive"], "required_consecutive")
    at = data["at"]
    if not isinstance(at, str) or not at.strip():
        raise ValueError("archive-trigger at 不是非空字符串")
    at = at.strip()
    try:
        datetime.fromisoformat(at.replace("Z", "+00:00"))
    except ValueError:
        raise ValueError("archive-trigger at 不可解析")
    display = "%d/%d" % (consecutive, required)
    return {
        "available": True, "status": "ok", "reason_category": None,
        "source": source,
        "decision": decision,
        "consecutive_warn_or_above": consecutive,
        "required_consecutive": required,
        "consecutive_display": display,
        "latest_level": latest_level,
        "at": _trunc(at, 80),
        "at_jst": _jst_iso(at),
        "summary": "归档触发判定：%s，连续 warn-or-above %s，"
                   "最近 level %s，判定时间 %s"
                   % (decision, display,
                      latest_level if latest_level is not None else "null",
                      _trunc(at, 80)),
    }


def load_archive_trigger(cfg):
    """读最近一次归档触发判定；缺失/坏数据都返回 unknown 节，不抛。

    返回 (obj, ok)。显式 --archive-trigger-file 只认该路径；未给
    时在约定目录里探测 archive-trigger-latest.json（先 cwd 再
    脚本同目录），存在才读。unknown 时 decision="unknown"。
    """
    path = cfg.archive_trigger_path
    if not path:
        dirs = cfg.archive_trigger_auto_dirs or (os.getcwd(), HERE)
        for d in dirs:
            cand = os.path.join(d, ARCHIVE_TRIGGER_LATEST_NAME)
            if os.path.isfile(cand):
                path = cand
                break
        if not path:
            return _archive_trigger_unknown("missing"), False
    source = os.path.basename(str(path))
    if is_forbidden_filename(path):
        return _archive_trigger_unknown("forbidden_filename", source), False
    if not os.path.isfile(path):
        return _archive_trigger_unknown("missing", source), False
    try:
        with open(path, encoding="utf-8") as f:
            raw = f.read()
    except OSError:
        return _archive_trigger_unknown("unreadable", source), False
    try:
        data = json.loads(raw)
    except ValueError:
        return _archive_trigger_unknown("invalid_json", source), False
    try:
        return summarize_archive_trigger(data, source=source), True
    except ValueError:
        return _archive_trigger_unknown("invalid_shape", source), False


def _forbidden_unknown(reason_category, source=None):
    return {
        "available": False, "status": "unknown",
        "reason_category": reason_category, "source": source,
        "total": None, "last24h": None, "recent": [],
        "summary": "越权尝试最近事件未知（unknown，%s）" % reason_category,
    }


def _forbidden_event_time(value):
    """事件 at -> aware datetime；解析不了返回 None（畸形条目跳过）。

    接受 ISO 字符串（Z 或带偏移；无偏移按 JST，与 _jst_iso 一致）
    与数值型 epoch（秒或毫秒，与控制台 Date.parse 口径相容）。
    """
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        seconds = value / 1000.0 if abs(value) >= 1e12 else float(value)
        try:
            return datetime.fromtimestamp(seconds, tz=timezone.utc)
        except (OverflowError, OSError, ValueError):
            return None
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=TZ)
    return dt


def _forbidden_field(event, name):
    """取 tool/target：优先事件同名字段，其次 summary 里的
    name=值 键值；都没有写 None，不编造。"""
    value = event.get(name)
    if isinstance(value, str) and value.strip():
        return _trunc(value.strip(), 200)
    summary = event.get("summary")
    if isinstance(summary, str):
        m = re.search(r"(?:^|[\s,;])" + name + r"=([^\s,;]+)", summary)
        if m:
            return _trunc(m.group(1), 200)
    return None


def summarize_forbidden(events, now=None, source=None):
    """state.events -> 包内 forbidden-attempts 节摘要。

    只统计 type=forbidden.attempt 且 at 可解析的条目（畸形条目
    跳过，与控制台总览口径一致）；events 非数组抛 ValueError
    （标 invalid_shape / unknown）。recent 最近 10 条时间倒序，
    每条只带 actor/tool/target/at 四字段，缺失写 null，事件
    原文其余字段不进包。近 24 小时：0 <= now-at <= 24h（含恰好
    24 小时前；未来事件只计累计）。
    """
    if not isinstance(events, list):
        raise ValueError("forbidden events 不是数组")
    now = now or datetime.now(TZ)
    if now.tzinfo is None:
        now = now.replace(tzinfo=TZ)
    attempts = []
    for event in events:
        if not isinstance(event, dict):
            continue
        if event.get("type") != "forbidden.attempt":
            continue
        at_dt = _forbidden_event_time(event.get("at"))
        if at_dt is None:
            continue
        actor = event.get("actor")
        attempts.append((at_dt, {
            "actor": _trunc(actor.strip(), 200)
                     if isinstance(actor, str) and actor.strip() else None,
            "tool": _forbidden_field(event, "tool"),
            "target": _forbidden_field(event, "target"),
            "at": _trunc(event["at"].strip(), 80)
                  if isinstance(event.get("at"), str)
                  else at_dt.astimezone(timezone.utc).isoformat(),
        }))
    attempts.sort(key=lambda item: item[0], reverse=True)
    last24h = sum(
        1 for at_dt, _ in attempts
        if 0 <= (now - at_dt).total_seconds() <= 24 * 3600)
    return {
        "available": True, "status": "ok", "reason_category": None,
        "source": source,
        "total": len(attempts), "last24h": last24h,
        "recent": [entry for _, entry in attempts[:10]],
        "summary": "越权尝试：近 24 小时 %d 次，累计 %d 次"
                   % (last24h, len(attempts)),
    }


def _forbidden_events_from(data):
    """本地事件 JSON -> events 数组；形状不对抛 ValueError。

    接受事件数组、{events: [...]}、{state: {events: [...]}}。
    """
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        if isinstance(data.get("events"), list):
            return data["events"]
        state = data.get("state")
        if isinstance(state, dict) and isinstance(state.get("events"), list):
            return state["events"]
    raise ValueError("forbidden-file JSON 形状不对")


def load_forbidden(cfg, state_events=None,
                   state_reason="unavailable", now=None):
    """读越权尝试最近事件；缺失/坏数据都返回 unknown 节，不抛。

    返回 (obj, ok)。显式 --forbidden-file 只认该路径；未给时用
    build_bundle 已取到的控制台 state.events（state_reason 说明
    取不到的原因类别）。unknown 时 total/last24h 为 null。
    """
    path = cfg.forbidden_path
    if not path:
        source = "console:/api/state"
        if not isinstance(state_events, list):
            return _forbidden_unknown(state_reason, source), False
        return summarize_forbidden(state_events, now=now,
                                   source=source), True
    source = os.path.basename(str(path))
    if is_forbidden_filename(path):
        return _forbidden_unknown("forbidden_filename", source), False
    if not os.path.isfile(path):
        return _forbidden_unknown("missing", source), False
    try:
        with open(path, encoding="utf-8") as f:
            raw = f.read()
    except OSError:
        return _forbidden_unknown("unreadable", source), False
    try:
        data = json.loads(raw)
    except ValueError:
        return _forbidden_unknown("invalid_json", source), False
    try:
        events = _forbidden_events_from(data)
        return summarize_forbidden(events, now=now, source=source), True
    except ValueError:
        return _forbidden_unknown("invalid_shape", source), False


def build_bundle(out_path, transport, cfg, force=False, now=None):
    """生成诊断包。返回 (exit_code, manifest_dict)。
    参数错误抛 ParamError；部分取不到时包照常生成、exit_code=1。"""
    if cfg.alert_limit < 0 or cfg.audit_limit < 0:
        raise ParamError("条数上限不能为负")
    is_zip = out_path.lower().endswith(".zip")
    if os.path.exists(out_path) and not force:
        if is_zip or os.path.isdir(out_path) and os.listdir(out_path):
            raise ParamError(
                f"输出已存在: {out_path}（加 --force 才覆盖）")
    if os.path.exists(out_path) and not is_zip and not os.path.isdir(out_path):
        raise ParamError(f"输出路径是已存在的文件而非目录: {out_path}")

    now = now or datetime.now(TZ)
    pieces = {}       # name -> bytes
    availability = {}  # name -> {"ok": bool, "note": str}
    partial = False

    # 控制台 state：版本号 + 任务计数 + seq
    versions = {"server": None, "console_html": None}
    task_counts = None
    state_events = None
    state_events_reason = "unavailable"
    state_summary = {"available": False}
    try:
        status, data, ms = transport.get_json(cfg.console_url + "/api/state")
        if status != 200 or not isinstance(data, dict):
            raise Unavailable(f"控制台 /api/state HTTP {status}")
        versions = parse_versions(data.get("wsRoot"))
        task_counts = data.get("counts")
        state_events = data.get("events")
        state_events_reason = "invalid_shape"
        state_summary = {
            "available": True, "http_status": status, "ms": ms,
            "seq": data.get("seq"), "counts": task_counts,
            "versions": versions,
            "versions_source": "wsRoot 中 server-v<N>.mjs.b64 / "
                               "console-v<N>.html.b64 的最大 N",
            "relay_files": data.get("relayFiles"),
            "agents": [{"name": a.get("name"), "online": a.get("online")}
                       for a in data.get("agents", [])
                       if isinstance(a, dict)],
        }
        availability["state-summary.json"] = {"ok": True, "note": ""}
    except Unavailable as e:
        partial = True
        state_summary = {"available": False, "error": str(e)}
        availability["state-summary.json"] = {"ok": False, "note": str(e)}
    pieces["state-summary.json"] = _json_piece(state_summary, cfg)

    # 三服务状态
    services, services_ok = collect_services(transport, cfg)
    if not services_ok:
        partial = True
    pieces["services.json"] = _json_piece(
        {"host": cfg.host, "services": services}, cfg)
    availability["services.json"] = {
        "ok": services_ok,
        "note": "" if services_ok else "有服务端口/HTTP 状态与预期不符，见包内明细"}

    # 最近告警 / 审计摘要
    for piece, path, summarizer, limit in (
            ("alerts.json", "/api/alerts", summarize_alerts, cfg.alert_limit),
            ("audit.json", "/api/audit", summarize_audit, cfg.audit_limit)):
        try:
            status, data, ms = transport.get_json(cfg.console_url + path)
            if status != 200 or not isinstance(data, dict):
                raise Unavailable(f"控制台 {path} HTTP {status}")
            obj = summarizer(data, limit)
            obj["available"] = True
            obj["http_status"] = status
            obj["ms"] = ms
            availability[piece] = {"ok": True, "note": ""}
        except Unavailable as e:
            partial = True
            obj = {"available": False, "error": str(e), "limit": limit}
            availability[piece] = {"ok": False, "note": str(e)}
        pieces[piece] = _json_piece(obj, cfg)

    # round_check2 输出（调用它，不改它）
    rc_path = cfg.round_check_path or os.path.join(HERE, "round_check2.py")
    round_check_exit = None
    try:
        round_check_exit, text = transport.run_round_check(rc_path, cfg)
        header = (f"# round_check2 输出（{rc_path} --json，"
                  f"exit={round_check_exit}）\n")
        body = header + text
        availability["round_check2.txt"] = {
            "ok": True, "note": f"exit={round_check_exit}"}
    except Unavailable as e:
        partial = True
        body = f"# round_check2 输出取不到\n原因: {e}\n"
        availability["round_check2.txt"] = {"ok": False, "note": str(e)}
    pieces["round_check2.txt"] = redact(
        body, cfg.known_secrets).encode("utf-8")

    # 异常共现扫描节（可选节：未知不影响退出码，不置 partial）
    cooccur, cooccur_ok = load_cooccur(cfg)
    pieces["cooccur.json"] = _json_piece(cooccur, cfg)
    availability["cooccur.json"] = {
        "ok": cooccur_ok,
        "note": "" if cooccur_ok else
            "共现扫描结果未知（%s），可选节，不影响退出码"
            % cooccur["reason_category"]}

    # 历史分层保留核查节（可选节：未知不影响退出码，不置 partial）
    retention, retention_ok = load_retention(cfg)
    pieces["retention.json"] = _json_piece(retention, cfg)
    availability["retention.json"] = {
        "ok": retention_ok,
        "note": "" if retention_ok else
            "分层保留核查结果未知（%s），可选节，不影响退出码"
            % retention["reason_category"]}

    # 审计敏感值扫描节（可选节：未知不影响退出码，不置 partial）
    audit_scan, audit_scan_ok = load_audit_scan(cfg)
    pieces["audit-scan.json"] = _json_piece(audit_scan, cfg)
    availability["audit-scan.json"] = {
        "ok": audit_scan_ok,
        "note": "" if audit_scan_ok else
            "审计敏感值扫描结果未知（%s），可选节，不影响退出码"
            % audit_scan["reason_category"]}

    # 冒烟双向核对节（可选节：未知不影响退出码，不置 partial）
    smoke, smoke_ok = load_smoke(cfg)
    pieces["smoke.json"] = _smoke_json_piece(smoke, cfg)
    availability["smoke.json"] = {
        "ok": smoke_ok,
        "note": "" if smoke_ok else
            "冒烟双向核对结果未知（%s），可选节，不影响退出码"
            % smoke["reason_category"]}

    # 归档触发判定节（可选节：未知不影响退出码，不置 partial）
    archive_trigger, archive_trigger_ok = load_archive_trigger(cfg)
    pieces["archive-trigger.json"] = _json_piece(archive_trigger, cfg)
    availability["archive-trigger.json"] = {
        "ok": archive_trigger_ok,
        "note": "" if archive_trigger_ok else
            "归档触发判定未知（unknown，%s），可选节，不影响退出码"
            % archive_trigger["reason_category"]}

    # 越权尝试最近事件节（可选节：未知不影响退出码，不置 partial）
    forbidden, forbidden_ok = load_forbidden(
        cfg, state_events=state_events,
        state_reason=state_events_reason, now=now)
    pieces["forbidden-attempts.json"] = _json_piece(forbidden, cfg)
    availability["forbidden-attempts.json"] = {
        "ok": forbidden_ok,
        "note": "" if forbidden_ok else
            "越权尝试最近事件未知（unknown，%s），可选节，不影响退出码"
            % forbidden["reason_category"]}

    # manifest（自身条目 sha/bytes 为 null：自引用无法自哈希，注明原因）
    files = []
    for name in sorted(pieces):
        data = pieces[name]
        files.append({"name": name, "bytes": len(data),
                      "sha256": hashlib.sha256(data).hexdigest()})
    files.append({"name": "manifest.json", "bytes": None, "sha256": None,
                  "note": "清单自身，自引用不自哈希；其余每件均可按 sha256 核对"})
    manifest = {
        "generated_at_jst": now.astimezone(TZ).isoformat(),
        "generated_at_utc": now.astimezone(timezone.utc).isoformat(),
        "tool": "diag_bundle.py",
        "versions": versions,
        "task_counts": task_counts,
        "round_check_exit": round_check_exit,
        "cooccur_status": cooccur["status"],
        "cooccur_window_count": cooccur["window_count"],
        "cooccur_max_kind_count": cooccur["max_kind_count"],
        "retention_status": retention["status"],
        "retention_over_count": retention["over_count"],
        "audit_scan_status": audit_scan["status"],
        "audit_scan_finding_count": audit_scan["finding_count"],
        "audit_scan_file_count": audit_scan["scanned_file_count"],
        "smoke_status": smoke["status"],
        "smoke_verdict": smoke["verdict"],
        "smoke_member": smoke["member"],
        "archive_trigger_status": archive_trigger["status"],
        "archive_trigger_decision": archive_trigger["decision"],
        "archive_trigger_consecutive_warn_or_above":
            archive_trigger["consecutive_warn_or_above"],
        "archive_trigger_required_consecutive":
            archive_trigger["required_consecutive"],
        "archive_trigger_latest_level": archive_trigger["latest_level"],
        "archive_trigger_at": archive_trigger["at"],
        "forbidden_status": forbidden["status"],
        "forbidden_total": forbidden["total"],
        "forbidden_last24h": forbidden["last24h"],
        "credentials_available": cfg.credentials_available,
        "availability": availability,
        "partial": partial,
        "files": files,
    }
    pieces["manifest.json"] = (
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    ).encode("utf-8")

    # 写出：目录或 zip。--force 覆盖时只覆写包内同名件，不删其他文件。
    if is_zip:
        parent = os.path.dirname(os.path.abspath(out_path))
        os.makedirs(parent, exist_ok=True)
        with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as z:
            for name in sorted(pieces):
                z.writestr(name, pieces[name])
    else:
        os.makedirs(out_path, exist_ok=True)
        for name, data in pieces.items():
            with open(os.path.join(out_path, name), "wb") as f:
                f.write(data)

    return (EXIT_PARTIAL if partial else EXIT_OK), manifest


# ---------------------------------------------------------------------------
# 凭证装配（只读值用于鉴权头 + 脱敏精确抹除，绝不写进包）
# ---------------------------------------------------------------------------
def _read_first(candidates):
    for path in candidates:
        if path and os.path.isfile(path):
            try:
                with open(path) as f:
                    return f.read().strip(), path
            except OSError:
                return "", path
    return "", None


def load_credentials(args):
    bus_key, key_path = _read_first([
        args.bus_key_file, os.environ.get("BUS_KEY_FILE"),
        os.path.join(HERE, "relay-key.txt"),
        os.path.join(HERE, "bus-key.txt")])
    bus_token, token_path = _read_first([
        args.bus_token_file, os.environ.get("BUS_TOKEN_FILE"),
        os.path.join(HERE, "chovy-agent-token.txt"),
        os.path.join(HERE, "worker-token.txt")])
    ws_token, ws_path = _read_first([
        args.fleet_ws_token_file, os.environ.get("FLEET_WS_TOKEN_FILE"),
        os.path.join(HERE, "fleet-ws-token.txt"),
        os.path.expanduser("~/fleet-ws-token.txt")])
    bus_headers = {}
    if bus_key:
        bus_headers["x-bus-key"] = bus_key
    if bus_token:
        bus_headers["x-agent-token"] = bus_token
    fleet_headers = {"x-fleet-token": ws_token} if ws_token else {}
    available = {"bus_key": bool(bus_key), "bus_token": bool(bus_token),
                 "fleet_ws_token": bool(ws_token)}
    secrets = tuple(s for s in (bus_key, bus_token, ws_token) if s)
    return bus_headers, fleet_headers, available, secrets


def main(argv=None, transport=None):
    ap = argparse.ArgumentParser(
        description="故障诊断包一键导出（目录或 .zip，脱敏，离线可带走）")
    ap.add_argument("--out", required=True, help="输出目录或 .zip 路径")
    ap.add_argument("--force", action="store_true",
                    help="输出已存在时覆盖包内同名件（默认拒绝覆盖）")
    ap.add_argument("--console-url", default=DEFAULT_CONSOLE_URL)
    ap.add_argument("--bus-url", default=DEFAULT_BUS_URL)
    ap.add_argument("--fleet-ws-url", default=DEFAULT_FLEET_WS_URL)
    ap.add_argument("--host", default=DEFAULT_HOST)
    ap.add_argument("--timeout", type=int, default=15)
    ap.add_argument("--alert-limit", type=int, default=20)
    ap.add_argument("--audit-limit", type=int, default=20)
    ap.add_argument("--round-check", default=None,
                    help="round_check2.py 路径（默认本脚本同目录）")
    ap.add_argument("--cooccur", default=None,
                    help="anomaly_cooccur_scan.py --json 输出文件路径"
                         "（默认自动探测 anomaly-cooccur-latest.json："
                         "先当前目录、再脚本同目录；缺失/坏数据时包内"
                         "该节标 unknown，不影响退出码）")
    ap.add_argument("--retention-result", default=None,
                    help="history_retention_check.py --json 输出文件路径"
                         "（默认自动探测 history-retention-latest.json："
                         "先当前目录、再脚本同目录；缺失/坏数据时包内"
                         "该节标 unknown，不影响退出码）")
    ap.add_argument("--audit-scan", default=None,
                    help="audit_sensitive_scan.py --json 输出文件路径"
                         "（默认自动探测 audit-sensitive-latest.json："
                         "先当前目录、再脚本同目录；缺失/坏数据时包内"
                         "该节标 unknown，不影响退出码；包内只带计数，"
                         "findings 明细不进包）")
    ap.add_argument("--smoke-file", default=None,
                    help="冒烟双向核对约定文件路径（默认自动探测 "
                         "smoke-latest.json：先当前目录、再脚本同目录；"
                         "缺失/坏数据/sha 格式坏时包内该节标 unknown，"
                         "不影响退出码；包内只带字节数与 sha，"
                         "冒烟正文不进包）")
    ap.add_argument("--archive-trigger-file", "--archive-trigger",
                    dest="archive_trigger_file", default=None,
                    help="归档触发判定约定文件路径（默认自动探测 "
                         "archive-trigger-latest.json：先当前目录、"
                         "再脚本同目录；缺失/坏数据/字段畸形时包内"
                         "该节 decision 标 unknown，不影响退出码；"
                         "包内只带 decision、连续次数 x/y、最近 "
                         "level 与判定时间）")
    ap.add_argument("--forbidden-file", default=None,
                    help="越权尝试事件 JSON 文件路径（事件数组或 "
                         "{events: [...]}；默认用控制台 /api/state "
                         "的 state.events；缺失/坏数据时包内该节标 "
                         "unknown，不影响退出码；包内每条只带 "
                         "actor/tool/target/at）")
    ap.add_argument("--bus-key-file", default=None)
    ap.add_argument("--bus-token-file", default=None)
    ap.add_argument("--fleet-ws-token-file", default=None)
    args = ap.parse_args(argv)  # 参数错误 argparse 以退出码 2 结束

    if args.timeout <= 0:
        print("diag_bundle: --timeout 必须为正", file=sys.stderr)
        return EXIT_PARAM

    bus_headers, fleet_headers, available, secrets = load_credentials(args)
    cfg = Config(
        console_url=args.console_url.rstrip("/"),
        bus_url=args.bus_url.rstrip("/"),
        fleet_ws_url=args.fleet_ws_url.rstrip("/"),
        host=args.host, timeout=args.timeout,
        alert_limit=args.alert_limit, audit_limit=args.audit_limit,
        round_check_path=args.round_check,
        cooccur_path=args.cooccur,
        retention_path=args.retention_result,
        audit_scan_path=args.audit_scan,
        smoke_path=args.smoke_file,
        archive_trigger_path=args.archive_trigger_file,
        forbidden_path=args.forbidden_file,
        bus_headers=bus_headers, fleet_ws_headers=fleet_headers,
        credentials_available=available, known_secrets=secrets)
    try:
        code, manifest = build_bundle(
            args.out, transport or RealTransport(args.timeout), cfg,
            force=args.force)
    except ParamError as e:
        print(f"diag_bundle: 参数错误: {e}", file=sys.stderr)
        return EXIT_PARAM
    print(f"diag_bundle: 包已生成 {args.out}"
          f"（{'部分取不到' if code == EXIT_PARTIAL else '全部取到'}，"
          f"exit={code}）")
    for f in manifest["files"]:
        print(f"  {f['name']} bytes={f['bytes']} sha256={f['sha256']}")
    return code


if __name__ == "__main__":
    raise SystemExit(main())
