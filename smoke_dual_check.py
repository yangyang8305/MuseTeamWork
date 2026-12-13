#!/usr/bin/env python3
"""smoke_dual_check.py — 冒烟双路一致性自动核对（只读，任务 #1012）。

背景：#1002 冒烟回写原仅 fleet-ws 一路、中转共享区缺失，靠事后补传
才发现。本脚本给定冒烟名（如 20261212r），核对源 smoke-<名>.txt 与
回写 smoke-<名>-reply.txt 在 fleet-ws 与 GhostBus 中转共享区两路的
在位/字节数/sha256，共四格：每件文件两路都在位且 sha 一致才算齐。
任一格缺失、不一致或状态未知，逐格报明哪路哪格并退出非 0。

两路读法参考 fleet_ws.py 与 baseline_dual_check.py（#1001）的口径：
- fleet-ws 路：同目录有 fleet_ws.py 时复用其 request / _quote_path /
  read_token / build_opener；没有时按同一协议直连（GET /files/<路径>，
  x-fleet-token 头，经隧道代理）。404 判 missing，其余判 unknown。
- 中转路：fleet_ws 有 bus_get_file 时复用之（workspace_get_file）；
  没有时按同一 MCP 协议直连 workspace_get_file。file not found 判
  missing，其余判 unknown。
- 凭证只读既有文件/环境变量，绝不打印令牌值，报错做 scrub：
  fleet-ws 令牌 FLEET_WS_TOKEN_FILE 或
  ~/workspace/muse-fleet/fleet-ws-token.txt；
  中转 key FLEET_BUS_KEY_FILE 或 ~/workspace/muse-fleet/relay-key.txt
  （不存在时退回同目录 bus-key.txt，本机现行文件名）；
  worker token FLEET_BUS_TOKEN_FILE 或
  ~/workspace/muse-fleet/worker-token.txt（总管侧退回同目录
  chovy-agent-token.txt 候选，worker 候选优先不变）。
- 只读：不写任何共享区文件、不补放、不部署。

用法：smoke_dual_check.py <冒烟名> [--json]
      冒烟名可写 20261212r、smoke-20261212r 或 smoke-20261212r.txt。
退出码：0 = 四格全齐且每件两路一致；1 = 任一格缺失/不一致/未知；
        2 = 参数错。
"""
import argparse
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

ROUTE_FLEET = "fleet-ws"
ROUTE_RELAY = "relay"
CELLS = ("source", "reply")
FLEET_BASE_URL = "http://100.126.115.63:8378"
RELAY_BASE_URL = "http://100.126.115.63:8377"
FLEET_DIR = os.path.expanduser("~/workspace/muse-fleet")


class RouteMissing(Exception):
    """该路明确没有这个文件（HTTP 404 / file not found）。"""


class RouteUnknown(Exception):
    """该路状态未知（网络不可达、凭证缺失、响应异常），不判通过。"""


def normalize_name(raw):
    """把用户给的冒烟名归一为 <名>；非法返回 None。"""
    name = (raw or "").strip()
    if name.startswith("smoke-"):
        name = name[len("smoke-"):]
    if name.endswith("-reply.txt"):
        name = name[:-len("-reply.txt")]
    elif name.endswith(".txt"):
        name = name[:-len(".txt")]
    if not name or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", name) \
            or ".." in name:
        return None
    return name


def cell_files(name):
    return {"source": "smoke-%s.txt" % name,
            "reply": "smoke-%s-reply.txt" % name}


def _read_secret(path, what):
    try:
        with open(path, encoding="utf-8") as f:
            value = f.read().strip()
    except OSError as ex:
        raise RouteUnknown("%s file not found or unreadable: %s (%s)"
                           % (what, path, ex.strerror or ex))
    if not value:
        raise RouteUnknown("%s file is empty: %s" % (what, path))
    return value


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


def make_fleet_fetcher(base_url=None, token_file=None, timeout=60):
    """fleet-ws 路取回函数：返回文件字节；缺失抛 RouteMissing。"""
    state = {}

    def fetch(filename):
        fleet_ws = _import_fleet_ws()
        if "opener" not in state:
            url = (base_url or os.environ.get("FLEET_WS_BASE_URL")
                   or (fleet_ws.DEFAULT_BASE_URL if fleet_ws
                       else FLEET_BASE_URL))
            tfile = (token_file or os.environ.get("FLEET_WS_TOKEN_FILE")
                     or (fleet_ws.DEFAULT_TOKEN_FILE if fleet_ws
                         else os.path.join(FLEET_DIR, "fleet-ws-token.txt")))
            if fleet_ws:
                try:
                    token = fleet_ws.read_token(tfile)
                except Exception as ex:
                    raise RouteUnknown(str(ex))
                opener = fleet_ws.build_opener(url)
            else:
                token = _read_secret(tfile, "fleet-ws token")
                opener = _tunnel_opener(url)
            state.update(url=url, token=token, opener=opener)
        if fleet_ws:
            try:
                _status, body = fleet_ws.request(
                    state["opener"], state["url"], state["token"], "GET",
                    "/files/" + fleet_ws._quote_path(filename),
                    timeout=timeout)
            except Exception as ex:
                msg = str(ex).replace(state["token"], "<redacted>")
                if getattr(ex, "status", None) == 404 or "HTTP 404" in msg:
                    raise RouteMissing(msg)
                raise RouteUnknown(msg)
            return body
        quoted = "/".join(urllib.parse.quote(seg, safe="")
                           for seg in filename.split("/"))
        req = urllib.request.Request(
            state["url"].rstrip("/") + "/files/" + quoted,
            headers={"x-fleet-token": state["token"]}, method="GET")
        try:
            with state["opener"].open(req, timeout=timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as ex:
            if ex.code == 404:
                raise RouteMissing("GET /files/%s failed: HTTP 404"
                                   % filename)
            raise RouteUnknown("GET /files/%s failed: HTTP %s"
                               % (filename, ex.code))
        except urllib.error.URLError as ex:
            raise RouteUnknown("cannot reach fleet-ws at %s (%s)"
                               % (state["url"], ex.reason))

    return fetch


def make_relay_fetcher(timeout=60):
    """中转共享区路取回函数：返回文件字节；缺失抛 RouteMissing。"""
    state = {}

    def fetch(filename):
        try:
            return _fetch_once(filename)
        except RouteMissing:
            # 总管侧 fleet_file.py put 把文件以 <名>.b64 存中转路；
            # 原名缺失时认 .b64 变体，解码后按原文核字节/sha。
            if filename.endswith(".b64"):
                raise
            import base64 as _b64
            raw = _fetch_once(filename + ".b64")
            try:
                return _b64.b64decode(raw.strip(), validate=True)
            except Exception:
                raise RouteUnknown(
                    "relay %s.b64 不是合法 base64" % filename)

    def _fetch_once(filename):
        fleet_ws = _import_fleet_ws()
        if fleet_ws is not None and hasattr(fleet_ws, "bus_get_file"):
            try:
                return fleet_ws.bus_get_file(filename)
            except Exception as ex:
                msg = str(ex)
                if getattr(ex, "status", None) == 404 \
                        or "file not found" in msg.lower():
                    raise RouteMissing(msg)
                raise RouteUnknown(msg)
        if "opener" not in state:
            key_file = os.environ.get("FLEET_BUS_KEY_FILE") or os.path.join(
                FLEET_DIR, "relay-key.txt")
            if not os.path.exists(key_file):
                alt = os.path.join(FLEET_DIR, "bus-key.txt")
                if os.path.exists(alt):
                    key_file = alt
            token_file = os.environ.get("FLEET_BUS_TOKEN_FILE") or \
                os.path.join(FLEET_DIR, "worker-token.txt")
            if not os.environ.get("FLEET_BUS_TOKEN_FILE") \
                    and not os.path.exists(token_file):
                _chovy_tok = os.path.join(FLEET_DIR, "chovy-agent-token.txt")
                if os.path.exists(_chovy_tok):
                    token_file = _chovy_tok
            state.update(
                key=_read_secret(key_file, "bus key"),
                token=_read_secret(token_file, "worker token"),
                opener=_tunnel_opener(RELAY_BASE_URL))
        body = json.dumps({
            "jsonrpc": "2.0", "id": 1, "method": "tools/call",
            "params": {"name": "workspace_get_file",
                       "arguments": {"path": filename,
                                     "token": state["token"]}},
        }).encode()
        req = urllib.request.Request(
            RELAY_BASE_URL + "/mcp", data=body,
            headers={"Content-Type": "application/json",
                     "Accept": "application/json, text/event-stream",
                     "x-bus-key": state["key"],
                     "x-agent-token": state["token"]})
        try:
            with state["opener"].open(req, timeout=timeout) as resp:
                payload = json.loads(resp.read().decode())
        except urllib.error.HTTPError as ex:
            raise RouteUnknown("relay workspace_get_file HTTP %s" % ex.code)
        except (urllib.error.URLError, ValueError) as ex:
            raise RouteUnknown("cannot reach relay (%s)" % ex)
        try:
            text = payload["result"]["content"][0]["text"]
        except Exception:
            raise RouteUnknown("relay returned unexpected response")
        try:
            obj = json.loads(text)
        except ValueError:
            obj = None
        if isinstance(obj, dict) and "text" in obj:
            return obj["text"].encode("utf-8")
        if "file not found" in text.lower():
            raise RouteMissing("relay: file not found: %s" % filename)
        raise RouteUnknown("relay: %s" % text[:200])

    return fetch


def probe(route, cell, filename, fetcher):
    try:
        data = fetcher(filename)
    except RouteMissing as ex:
        return {"route": route, "cell": cell, "file": filename,
                "status": "missing", "bytes": None, "sha256": None,
                "detail": str(ex)}
    except RouteUnknown as ex:
        return {"route": route, "cell": cell, "file": filename,
                "status": "unknown", "bytes": None, "sha256": None,
                "detail": str(ex)}
    except Exception as ex:  # 兜底 unknown，不假装通过
        return {"route": route, "cell": cell, "file": filename,
                "status": "unknown", "bytes": None, "sha256": None,
                "detail": "%s: %s" % (type(ex).__name__, ex)}
    if not isinstance(data, (bytes, bytearray)):
        return {"route": route, "cell": cell, "file": filename,
                "status": "unknown", "bytes": None, "sha256": None,
                "detail": "fetcher returned non-bytes"}
    data = bytes(data)
    return {"route": route, "cell": cell, "file": filename,
            "status": "present", "bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest(), "detail": ""}


def check_smoke(name, fleet_fetcher, relay_fetcher):
    """核对四格，返回报告 dict；problems 逐格指明哪路哪格。"""
    files = cell_files(name)
    cells = {}
    for cell in CELLS:
        cells[cell] = {
            ROUTE_FLEET: probe(ROUTE_FLEET, cell, files[cell],
                               fleet_fetcher),
            ROUTE_RELAY: probe(ROUTE_RELAY, cell, files[cell],
                               relay_fetcher),
        }
    problems = []
    for cell in CELLS:
        pair = cells[cell]
        for route in (ROUTE_FLEET, ROUTE_RELAY):
            p = pair[route]
            if p["status"] == "missing":
                other = pair[ROUTE_RELAY if route == ROUTE_FLEET
                             else ROUTE_FLEET]
                extra = (" while %s present (%dB sha256 %s...)"
                         % (other["route"], other["bytes"],
                            other["sha256"][:12])) \
                    if other["status"] == "present" else ""
                problems.append("%s [%s/%s] MISSING%s (%s)"
                                % (files[cell], cell, route, extra,
                                   p["detail"] or "not found"))
            elif p["status"] != "present":
                problems.append("%s [%s/%s] %s (%s)"
                                % (files[cell], cell, route,
                                   p["status"].upper(),
                                   p["detail"] or "no detail"))
        a, b = pair[ROUTE_FLEET], pair[ROUTE_RELAY]
        if a["status"] == b["status"] == "present" \
                and a["sha256"] != b["sha256"]:
            problems.append(
                "%s [%s] sha256 MISMATCH: fleet-ws %dB sha256 %s... vs "
                "relay %dB sha256 %s..."
                % (files[cell], cell, a["bytes"], a["sha256"][:12],
                   b["bytes"], b["sha256"][:12]))
    return {"name": name, "files": files, "cells": cells,
            "ok": not problems, "problems": problems}


def format_human(report):
    lines = ["smoke_dual_check: smoke-%s" % report["name"]]
    for cell in CELLS:
        for route in (ROUTE_FLEET, ROUTE_RELAY):
            p = report["cells"][cell][route]
            if p["status"] == "present":
                lines.append("%s [%s/%s] present %dB sha256 %s"
                             % (p["file"], cell, route, p["bytes"],
                                p["sha256"]))
            else:
                lines.append("%s [%s/%s] %s (%s)"
                             % (p["file"], cell, route, p["status"],
                                p["detail"] or "no detail"))
    for problem in report["problems"]:
        lines.append("PROBLEM " + problem)
    lines.append("RESULT: %s" % ("OK (four cells agree)" if report["ok"]
                                  else "FAIL"))
    return "\n".join(lines)


def main(argv=None, fleet_fetcher=None, relay_fetcher=None):
    parser = argparse.ArgumentParser(
        prog="smoke_dual_check.py",
        description="冒烟源/回写文件 fleet-ws 与中转共享区四格一致性"
                    "只读核对。")
    parser.add_argument("name", help="冒烟名，如 20261212r")
    parser.add_argument("--json", action="store_true",
                        help="机器可读 JSON 输出（四格明细）")
    args = parser.parse_args(argv)
    name = normalize_name(args.name)
    if name is None:
        print("smoke_dual_check: error: invalid smoke name: %r"
              % args.name, file=sys.stderr)
        return 2
    report = check_smoke(name,
                         fleet_fetcher or make_fleet_fetcher(),
                         relay_fetcher or make_relay_fetcher())
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(format_human(report))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
