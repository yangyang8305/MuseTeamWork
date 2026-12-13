#!/usr/bin/env python3
"""baseline_sync.py — 基线文件双路自动同步（任务 #1016）。

背景：同一基线名在 fleet-ws 与 GhostBus 中转 workspace 两路各存一份，
曾出现只在一路在位、派活靠手工重放补齐（console-v145/v139 两次）。
本脚本给定基线名与仓库本地文件，核对两路在位/字节/sha256；缺失或
sha 与本地不一致的一路自动从本地文件重放补齐并读回核对；两路齐且
一致时不重复写；任一路状态未知或补齐失败，逐路报明并退出非 0。
--dry-run 只报不写（仍有待补齐时退出 1，表示尚未同步齐）。

口径与参照：两路读法沿 baseline_dual_check.py（#1001）与
smoke_dual_check.py（#1012）：fleet-ws 路 GET/PUT /files/<路径> 带
x-fleet-token 头经隧道代理；中转路走 MCP workspace_get_file /
workspace_put_file。同目录有 fleet_ws.py 时复用其 request/_quote_path/
read_token/build_opener 与 bus_get_file；没有时按同一协议直连，
不另造传输通道。比较与重放都以存储形态的原始字节为准（.b64 文件
即其 b64 文本字节），保证补齐后两路与仓库文件逐字节一致；本地
.b64 文件另做可解码校验，解码失败直接报错不重放。

凭证只读既有文件/环境变量，绝不打印、不进报告：
  fleet-ws 令牌 FLEET_WS_TOKEN_FILE，或 ~/fleet-ws-token.txt，
    或 ~/workspace/muse-fleet/fleet-ws-token.txt；
  中转 key FLEET_BUS_KEY_FILE，或 ~/workspace/muse-fleet/relay-key.txt
    （旧名 bus-key.txt 兜底）；agent token FLEET_BUS_TOKEN_FILE，或
    ~/workspace/muse-fleet/chovy-agent-token.txt（旧名 worker-token.txt
    兜底），与仓库 fleet_ws.py 的候选口径一致。
本地文件与 .b64 基线名配对时：本地已是单行 base64 则原样同步；
本地是原始文件（如 console/console.html）则自动 base64 编码后同步；
本地 .b64 却不是单行合法 base64、原始文件后缀与基线内层后缀不符、
或解码/原始内容与内层文本类型不符时报错退出 2，不写任何一路。

中转路瞬断重试（任务 #1110）：中转路读/写遇连接类错误
（ConnectionError、RemoteDisconnected、timeout 类）睡
RELAY_RETRY_DELAY_SECONDS 秒重试 RELAY_RETRY_COUNT 次，仍失败才判
unknown 并逐路报明；fleet-ws 路行为不变；非连接类错误不重试；
重试只重做失败的那一次调用，已写成功的一路不重复写（写后读回
断连只重试读回，不重写）。

用法：
  baseline_sync.py <基线名> --local-path <仓库本地文件>
      [--dry-run] [--json]
      [--fleet-base-url URL] [--fleet-token-file PATH]
      [--relay-base-url URL]

输出：每路状态一行（fleet-ws / relay / local），--json 时机器可读。
退出码：0 = 两路与本地一致（本来就齐，或本次补齐并读回核对通过）；
        1 = 任一路未知/补齐失败，或 --dry-run 下仍有待补齐；
        2 = 参数错或本地文件不可用。
"""
import argparse
import base64
import hashlib
import json
import http.client
import os
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROUTE_FLEET = "fleet-ws"
ROUTE_RELAY = "relay"
ROUTE_LOCAL = "local"
FLEET_BASE_URL = "http://100.126.115.63:8378"
RELAY_BASE_URL = "http://100.126.115.63:8377"
FLEET_DIR = os.path.expanduser("~/workspace/muse-fleet")
RELAY_RETRY_COUNT = 1
RELAY_RETRY_DELAY_SECONDS = 3
AGENT = os.environ.get("FLEET_BUS_AGENT", "chovy")  # 令牌是总管的，agent 名须与令牌同属（2026-12-13 09:49 轮实测写死 worker-01 致中转路 write-failed）


class RouteMissing(Exception):
    """该路明确没有这个文件（HTTP 404 / file not found）。"""


class RouteUnknown(Exception):
    """该路状态未知（网络、凭证、响应异常），不判通过、不盲写。"""


class RouteConnectionError(RouteUnknown):
    """中转路连接类错误（断连/超时），可按 #1110 口径重试一次。"""


def _is_connection_error(ex):
    """连接类错误判定：断连、连接重置、超时类才算，可重试。

    RemoteDisconnected 是 ConnectionResetError 子类；socket.timeout
    与 TimeoutError 同类。HTTP 状态错、凭证错、响应解析错等非连接
    类不在此列，不重试。URLError 只在其 reason 为连接/超时类时算。
    """
    if isinstance(ex, RouteMissing):
        return False
    if isinstance(ex, RouteConnectionError):
        return True
    if isinstance(ex, (ConnectionError, TimeoutError, socket.timeout,
                       http.client.RemoteDisconnected)):
        return True
    if isinstance(ex, urllib.error.URLError) and not isinstance(
            ex, urllib.error.HTTPError):
        return _is_connection_error(getattr(ex, "reason", None))
    return False


def _sha256(data):
    return hashlib.sha256(data).hexdigest()


def _read_secret(candidates, what):
    for path in candidates:
        if path and os.path.exists(path):
            try:
                with open(path, encoding="utf-8") as f:
                    value = f.read().strip()
            except OSError as ex:
                raise RouteUnknown("%s file unreadable: %s (%s)"
                                   % (what, path, ex.strerror or ex))
            if value:
                return value
            raise RouteUnknown("%s file is empty: %s" % (what, path))
    raise RouteUnknown("%s file not found (tried: %s)"
                       % (what, ", ".join(p for p in candidates if p)))


def _relay_key_candidates():
    """中转 key 候选：环境变量 > 仓库实际名 relay-key.txt > 旧名兜底。"""
    return [os.environ.get("FLEET_BUS_KEY_FILE"),
            os.path.join(FLEET_DIR, "relay-key.txt"),
            os.path.join(FLEET_DIR, "bus-key.txt")]


def _relay_token_candidates():
    """中转 agent token 候选：环境变量 > chovy-agent-token.txt > 旧名。"""
    return [os.environ.get("FLEET_BUS_TOKEN_FILE"),
            os.path.join(FLEET_DIR, "chovy-agent-token.txt"),
            os.path.join(FLEET_DIR, "worker-token.txt")]


_TEXT_SUFFIXES = (".html", ".htm", ".py", ".mjs", ".js", ".md",
                  ".txt", ".json", ".css", ".sh")


def _is_single_line_b64(data):
    """data 是否为单行规范 base64（允许末尾一个换行）。"""
    stripped = data.strip()
    if not stripped or len(stripped.splitlines()) != 1:
        return False
    if any(c in stripped for c in b" \t\r\n"):
        return False
    try:
        decoded = base64.b64decode(stripped, validate=True)
    except ValueError:
        return False
    return base64.b64encode(decoded) == stripped


def normalize_local_data(name, local_path, data):
    """把本地文件归一成基线名的存储形态，坏输入抛 ValueError。

    基线名 .b64：本地单行 base64 原样返回（不双重编码）；本地原始
    文件自动编码。基线名非 .b64 而本地是 .b64、本地 .b64 内容非法、
    原始后缀与内层后缀不符、文本内层却非 UTF-8，均视为不符报错。
    """
    if not name.endswith(".b64"):
        if local_path.endswith(".b64"):
            raise ValueError(
                "local file %s is .b64 but baseline %s is not"
                % (local_path, name))
        return data
    inner = name[:-4]
    inner_ext = os.path.splitext(inner)[1].lower()
    if local_path.endswith(".b64"):
        if not _is_single_line_b64(data):
            raise ValueError(
                "local file %s is not single-line valid base64 "
                "for .b64 baseline %s" % (local_path, name))
        decoded = base64.b64decode(data.strip(), validate=True)
        if inner_ext in _TEXT_SUFFIXES:
            try:
                decoded.decode("utf-8")
            except UnicodeDecodeError:
                raise ValueError(
                    "decoded %s is not UTF-8 text for baseline %s"
                    % (local_path, name))
        return data
    if _is_single_line_b64(data):
        decoded = base64.b64decode(data.strip(), validate=True)
        if inner_ext in _TEXT_SUFFIXES:
            try:
                decoded.decode("utf-8")
            except UnicodeDecodeError:
                raise ValueError(
                    "decoded %s is not UTF-8 text for baseline %s"
                    % (local_path, name))
        return data
    if not data:
        raise ValueError("local file %s is empty" % local_path)
    local_ext = os.path.splitext(local_path)[1].lower()
    if inner_ext and local_ext and local_ext != inner_ext:
        raise ValueError(
            "local file %s suffix %s does not match baseline %s "
            "inner suffix %s" % (local_path, local_ext, name, inner_ext))
    if inner_ext in _TEXT_SUFFIXES:
        try:
            data.decode("utf-8")
        except UnicodeDecodeError:
            raise ValueError(
                "local file %s is not UTF-8 text for baseline %s"
                % (local_path, name))
    return base64.b64encode(data)


def _tunnel_opener(base_url):
    host = urllib.parse.urlparse(base_url).hostname or ""
    if host in ("localhost", "127.0.0.1", "::1"):
        return urllib.request.build_opener()
    hp = os.environ.get("HTTPS_PROXY", "")
    _h = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
    proxy = "http://%s:3130" % _h if _h else None
    return urllib.request.build_opener(
        urllib.request.ProxyHandler(
            {"http": proxy, "https": proxy} if proxy else {}))


def _import_fleet_ws():
    try:
        import fleet_ws
        return fleet_ws
    except ImportError:
        return None


def _quote(name):
    return "/".join(urllib.parse.quote(seg, safe="")
                    for seg in name.split("/"))


class FleetRoute:
    """fleet-ws 一路：get 返回存储字节，put 写入并由调用方读回核对。"""

    def __init__(self, base_url=None, token_file=None, timeout=60):
        self.base_url = base_url
        self.token_file = token_file
        self.timeout = timeout
        self._state = None

    def _setup(self):
        if self._state is not None:
            return self._state
        fleet_ws = _import_fleet_ws()
        url = (self.base_url or os.environ.get("FLEET_WS_BASE_URL")
               or (fleet_ws.DEFAULT_BASE_URL if fleet_ws
                   else FLEET_BASE_URL))
        candidates = [self.token_file,
                      os.environ.get("FLEET_WS_TOKEN_FILE"),
                      os.path.expanduser("~/fleet-ws-token.txt"),
                      os.path.join(FLEET_DIR, "fleet-ws-token.txt")]
        if fleet_ws is not None and not self.token_file:
            candidates.append(getattr(fleet_ws, "DEFAULT_TOKEN_FILE", None))
        token = _read_secret(candidates, "fleet-ws token")
        opener = (fleet_ws.build_opener(url) if fleet_ws
                  else _tunnel_opener(url))
        self._state = {"url": url, "token": token, "opener": opener,
                       "fleet_ws": fleet_ws}
        return self._state

    def _request(self, method, name, data=None):
        st = self._setup()
        fleet_ws = st["fleet_ws"]
        if fleet_ws is not None:
            try:
                _status, body = fleet_ws.request(
                    st["opener"], st["url"], st["token"], method,
                    "/files/" + fleet_ws._quote_path(name),
                    data=data, timeout=self.timeout)
                return body
            except Exception as ex:
                msg = str(ex).replace(st["token"], "<redacted>")
                if getattr(ex, "status", None) == 404 or "HTTP 404" in msg:
                    raise RouteMissing(msg)
                raise RouteUnknown(msg)
        req = urllib.request.Request(
            st["url"].rstrip("/") + "/files/" + _quote(name),
            data=data,
            headers={"x-fleet-token": st["token"]}, method=method)
        try:
            with st["opener"].open(req, timeout=self.timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as ex:
            if ex.code == 404:
                raise RouteMissing("%s /files/%s failed: HTTP 404"
                                   % (method, name))
            raise RouteUnknown("%s /files/%s failed: HTTP %s"
                               % (method, name, ex.code))
        except urllib.error.URLError as ex:
            raise RouteUnknown("cannot reach fleet-ws at %s (%s)"
                               % (st["url"], ex.reason))

    def get(self, name):
        return self._request("GET", name)

    def put(self, name, data):
        self._request("PUT", name, data=data)


class RelayRoute:
    """中转 workspace 一路：MCP workspace_get_file / workspace_put_file。

    中转共享区以文本存文件；本地字节非 UTF-8 时 put 直接报该路失败，
    不做有损转换（基线 .b64 与文本文件均可）。
    """

    def __init__(self, base_url=None, timeout=90):
        self.base_url = base_url or RELAY_BASE_URL
        self.timeout = timeout
        self._state = None

    def _setup(self):
        if self._state is not None:
            return self._state
        key = _read_secret(_relay_key_candidates(), "bus key")
        token = _read_secret(_relay_token_candidates(), "worker token")
        self._state = {"key": key, "token": token,
                       "opener": _tunnel_opener(self.base_url)}
        return self._state

    def _mcp(self, tool, arguments):
        st = self._setup()
        body = json.dumps({
            "jsonrpc": "2.0", "id": 1, "method": "tools/call",
            "params": {"name": tool,
                       "arguments": dict(arguments, token=st["token"])},
        }).encode()
        req = urllib.request.Request(
            self.base_url.rstrip("/") + "/mcp", data=body,
            headers={"Content-Type": "application/json",
                     "Accept": "application/json, text/event-stream",
                     "x-bus-key": st["key"],
                     "x-agent-token": st["token"]})
        try:
            with st["opener"].open(req, timeout=self.timeout) as resp:
                payload = json.loads(resp.read().decode())
        except urllib.error.HTTPError as ex:
            raise RouteUnknown("relay %s HTTP %s" % (tool, ex.code))
        except (ConnectionError, TimeoutError, socket.timeout) as ex:
            raise RouteConnectionError(
                "relay connection error (%s: %s)"
                % (type(ex).__name__, ex))
        except urllib.error.URLError as ex:
            if _is_connection_error(ex):
                raise RouteConnectionError(
                    "relay connection error (%s)" % ex)
            raise RouteUnknown("cannot reach relay (%s)" % ex)
        except ValueError as ex:
            raise RouteUnknown("cannot reach relay (%s)" % ex)
        try:
            result = payload["result"]
            text = result["content"][0]["text"]
        except Exception:
            raise RouteUnknown("relay returned unexpected response")
        if result.get("isError"):
            if "file not found" in text.lower() \
                    or "no such file" in text.lower():
                raise RouteMissing("relay: file not found")
            raise RouteUnknown("relay %s: %s" % (tool, text[:200]))
        return text

    def get(self, name):
        fleet_ws = _import_fleet_ws()
        if fleet_ws is not None and hasattr(fleet_ws, "bus_get_file"):
            try:
                return fleet_ws.bus_get_file(name)
            except Exception as ex:
                msg = str(ex)
                if getattr(ex, "status", None) == 404 \
                        or "file not found" in msg.lower() \
                        or "no such file" in msg.lower():
                    raise RouteMissing(msg)
                if _is_connection_error(ex):
                    raise RouteConnectionError(msg)
                raise RouteUnknown(msg)
        text = self._mcp("workspace_get_file",
                         {"agent": AGENT, "path": name})
        try:
            obj = json.loads(text)
        except ValueError:
            obj = None
        if isinstance(obj, dict) and "text" in obj:
            return obj["text"].encode("utf-8")
        if "file not found" in text.lower():
            raise RouteMissing("relay: file not found: %s" % name)
        raise RouteUnknown("relay: %s" % text[:200])

    def put(self, name, data):
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            raise RouteUnknown(
                "relay workspace stores text; local bytes are not "
                "UTF-8, refusing lossy write")
        self._mcp("workspace_put_file",
                  {"agent": AGENT, "path": name, "text": text})


def decide(status, route_sha, local_sha):
    """一路的处置判定：ok 不写 / write 补齐 / fail 报明失败。

    status 为 present/missing/unknown；present 且 sha 与本地一致才 ok，
    present 但 sha 不同或 missing 需补齐，unknown 不盲写判 fail。
    """
    if status == "present" and route_sha == local_sha:
        return "ok"
    if status in ("missing", "present"):
        return "write"
    return "fail"


def _call_route(route, result, fn, *args):
    """调用一路的 get/put；仅中转路连接类错误重试（#1110）。

    只重做失败的那一次调用：put 已成功时读回断连只重试读回，
    不重复写。fleet-ws 路与非连接类错误直接抛原异常，行为不变。
    """
    attempt = 0
    while True:
        try:
            return fn(*args)
        except Exception as ex:
            if route != ROUTE_RELAY or attempt >= RELAY_RETRY_COUNT \
                    or not _is_connection_error(ex):
                raise
            attempt += 1
            result["retries"] = result.get("retries", 0) + 1
            time.sleep(RELAY_RETRY_DELAY_SECONDS)


def sync_one_route(route, name, local_data, local_sha, handler, dry_run):
    """核对并按需补齐一路，返回该路结果 dict（不抛异常）。"""
    result = {"route": route, "status": None, "bytes": None,
              "sha256": None, "action": None, "detail": "", "retries": 0}
    try:
        data = _call_route(route, result, handler.get, name)
    except RouteMissing as ex:
        result.update(status="missing", detail=str(ex))
        data = None
    except Exception as ex:
        result.update(status="unknown",
                      detail="%s: %s" % (type(ex).__name__, ex)
                      if not isinstance(ex, RouteUnknown) else str(ex))
        data = None
    if data is not None:
        if not isinstance(data, (bytes, bytearray)):
            result.update(status="unknown",
                          detail="fetcher returned non-bytes")
        else:
            data = bytes(data)
            result.update(status="present", bytes=len(data),
                          sha256=_sha256(data))
    action = decide(result["status"], result["sha256"], local_sha)
    if result["retries"] and not result["detail"]:
        result["detail"] = ("relay connection error, retried %d time(s)"
                            % result["retries"])
    if action == "ok":
        result["action"] = "none"
        result["ok"] = True
        return result
    if action == "fail":
        result["action"] = "none"
        result["ok"] = False
        return result
    # 需要补齐
    if dry_run:
        result["action"] = "would-write"
        result["ok"] = False
        result["detail"] = (result["detail"] + " " if result["detail"]
                            else "") + "dry-run: would write from local"
        return result
    try:
        _call_route(route, result, handler.put, name, local_data)
    except Exception as ex:
        result["action"] = "write-failed"
        result["ok"] = False
        result["detail"] = "put failed: %s" % ex
        return result
    # 读回核对：写后必须与本地逐字节一致才算补齐
    try:
        back = _call_route(route, result, handler.get, name)
    except Exception as ex:
        result["action"] = "write-unverified"
        result["ok"] = False
        result["detail"] = "read-back after put failed: %s" % ex
        return result
    back = bytes(back) if isinstance(back, (bytes, bytearray)) else b""
    result["bytes"] = len(back)
    result["sha256"] = _sha256(back)
    if result["sha256"] == local_sha:
        result["status"] = "present"
        result["action"] = "written"
        result["ok"] = True
        result["detail"] = "synced from local, read-back verified" + (
            " (relay connection error, retried %d time(s))"
            % result["retries"] if result["retries"] else "")
    else:
        result["action"] = "write-mismatch"
        result["ok"] = False
        result["detail"] = ("read-back sha256 %s != local %s"
                            % (result["sha256"], local_sha))
    return result


def sync_baseline(name, local_data, routes, dry_run=False):
    """routes: {route 名: handler(get/put)}。返回报告 dict。"""
    local_sha = _sha256(local_data)
    results = {}
    for route in (ROUTE_FLEET, ROUTE_RELAY):
        handler = routes.get(route)
        if handler is None:
            continue
        results[route] = sync_one_route(
            route, name, local_data, local_sha, handler, dry_run)
    return {
        "name": name,
        "dry_run": dry_run,
        "local": {"route": ROUTE_LOCAL, "status": "present",
                  "bytes": len(local_data), "sha256": local_sha},
        "routes": results,
        "ok": all(r["ok"] for r in results.values()) and bool(results),
    }


def format_human(report):
    lines = []
    local = report["local"]
    lines.append("%s [%s] present %dB sha256 %s"
                 % (report["name"], ROUTE_LOCAL, local["bytes"],
                    local["sha256"]))
    for route in (ROUTE_FLEET, ROUTE_RELAY):
        r = report["routes"].get(route)
        if r is None:
            continue
        retry_note = (" retries=%d" % r["retries"]
                      if r.get("retries") else "")
        if r["status"] == "present":
            lines.append("%s [%s] present %dB sha256 %s action=%s%s"
                         % (report["name"], route, r["bytes"],
                            r["sha256"], r["action"] + retry_note,
                            (" (%s)" % r["detail"]) if r["detail"] else ""))
        else:
            lines.append("%s [%s] %s action=%s (%s)"
                         % (report["name"], route, r["status"],
                            r["action"] + retry_note,
                            r["detail"] or "no detail"))
        if not r["ok"]:
            lines.append("PROBLEM %s: %s route not in sync (%s)"
                         % (report["name"], route,
                            r["detail"] or r["status"]))
    lines.append("RESULT: %s" % ("OK" if report["ok"] else "FAIL"))
    return "\n".join(lines)


def _parse_args(argv):
    parser = argparse.ArgumentParser(
        prog="baseline_sync.py",
        description="基线文件 fleet-ws / 中转 workspace 双路自动同步："
                    "缺失或 sha 不一致的一路从仓库本地文件补齐。")
    parser.add_argument("name", metavar="BASELINE",
                        help="基线名，如 console-v146.html.b64")
    parser.add_argument("--local-path", required=True, metavar="PATH",
                        help="仓库本地对应文件")
    parser.add_argument("--dry-run", action="store_true",
                        help="只报不写（仍有待补齐时退出 1）")
    parser.add_argument("--json", action="store_true",
                        help="机器可读 JSON 输出")
    parser.add_argument("--fleet-base-url", default=None,
                        help="fleet-ws 地址（默认同 fleet_ws.py / "
                             "FLEET_WS_BASE_URL）")
    parser.add_argument("--fleet-token-file", default=None,
                        help="fleet-ws 令牌文件（默认见模块说明）")
    parser.add_argument("--relay-base-url", default=None,
                        help="中转地址（默认 %s）" % RELAY_BASE_URL)
    return parser.parse_args(argv)


def main(argv=None, routes=None):
    """routes 可注入（测试用桩）；缺省走真网两路。"""
    args = _parse_args(argv)
    name = args.name.strip()
    if not name:
        print("baseline_sync: error: empty baseline name", file=sys.stderr)
        return 2
    try:
        with open(args.local_path, "rb") as f:
            local_data = f.read()
    except OSError as ex:
        print("baseline_sync: error: cannot read local file %s (%s)"
              % (args.local_path, ex.strerror or ex), file=sys.stderr)
        return 2
    try:
        local_data = normalize_local_data(name, args.local_path,
                                          local_data)
    except ValueError as ex:
        print("baseline_sync: error: %s" % ex, file=sys.stderr)
        return 2
    if routes is None:
        routes = {
            ROUTE_FLEET: FleetRoute(base_url=args.fleet_base_url,
                                    token_file=args.fleet_token_file),
            ROUTE_RELAY: RelayRoute(base_url=args.relay_base_url),
        }
    report = sync_baseline(name, local_data, routes, dry_run=args.dry_run)
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(format_human(report))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
