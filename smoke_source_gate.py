#!/usr/bin/env python3
"""smoke_source_gate.py — 冒烟源文件双路放置守门（只读，任务 #1125）。

派冒烟前核源文件 smoke-<名>.txt 双路在位且 sha 一致：
- fleet-ws 一路：原文 smoke-<名>.txt；
- 中转共享区一路：smoke-<名>.txt.b64，base64 解码后与原文比 sha。
两路读法与凭证候选口径复用 smoke_dual_check.py（#1012）：fleet-ws
GET /files/<路径> 带 x-fleet-token 头、经隧道代理，404 判 missing；
中转 workspace_get_file MCP，file not found 判 missing；其余判 unknown。
凭证只读既有文件/环境变量，绝不打印令牌值，报错做 scrub：
  fleet-ws 令牌 FLEET_WS_TOKEN_FILE，或 ~/fleet-ws-token.txt，
  或 ~/workspace/muse-fleet/fleet-ws-token.txt；
  中转 key FLEET_BUS_KEY_FILE，或 ~/workspace/muse-fleet/bus-key.txt
  （退回 relay-key.txt）；worker token FLEET_BUS_TOKEN_FILE，或
  ~/workspace/muse-fleet/worker-token.txt。
只读：不写任何共享区文件、不补放、不部署。

用法：smoke_source_gate.py <冒烟名> [--json]
      冒烟名可写 20261213w、smoke-20261213w 或 smoke-20261213w.txt。
退出码：0 = 双路在位且 sha 一致；1 = 缺一路/sha 不一致/状态未知/
        中转 .b64 无法解码；2 = 参数错。
"""
import argparse
import base64
import binascii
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
FLEET_BASE_URL = "http://100.126.115.63:8378"
RELAY_BASE_URL = "http://100.126.115.63:8377"
FLEET_DIR = os.path.expanduser("~/workspace/muse-fleet")


class RouteMissing(Exception):
    """该路明确没有这个文件（HTTP 404 / file not found）。"""


class RouteUnknown(Exception):
    """该路状态未知（网络不可达、凭证缺失、响应异常），不判通过。"""


def normalize_name(raw):
    """归一冒烟名；非法（含 -reply 回写名）返回 None。"""
    name = (raw or "").strip()
    if name.startswith("smoke-"):
        name = name[len("smoke-"):]
    if name.endswith(".txt"):
        name = name[:-len(".txt")]
    if name.endswith("-reply"):
        return None
    if not name or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", name) \
            or ".." in name:
        return None
    return name


def source_files(name):
    return {"fleet": "smoke-%s.txt" % name,
            "relay": "smoke-%s.txt.b64" % name}


def _read_secret_candidates(env_var, candidates, what):
    env = os.environ.get(env_var)
    paths = [env] if env else list(candidates)
    for path in paths:
        try:
            with open(path, encoding="utf-8") as f:
                value = f.read().strip()
        except OSError:
            continue
        if value:
            return value
    raise RouteUnknown("%s file not found or empty (tried: %s)"
                       % (what, ", ".join(paths)))


def _tunnel_opener(base_url):
    host = urllib.parse.urlparse(base_url).hostname or ""
    if host in ("localhost", "127.0.0.1", "::1"):
        return urllib.request.build_opener()
    hp = os.environ.get("HTTPS_PROXY", "")
    host = urllib.parse.urlparse(hp).hostname if hp else None
    proxy = "http://%s:3130" % host if host else None
    return urllib.request.build_opener(
        urllib.request.ProxyHandler(
            {"http": proxy, "https": proxy} if proxy else {}))


def make_fleet_fetcher(timeout=60):
    """fleet-ws 路：返回原文节字；缺失抛 RouteMissing。"""
    state = {}

    def fetch(filename):
        if "opener" not in state:
            url = os.environ.get("FLEET_WS_BASE_URL") or FLEET_BASE_URL
            token = _read_secret_candidates(
                "FLEET_WS_TOKEN_FILE",
                [os.path.expanduser("~/fleet-ws-token.txt"),
                 os.path.join(FLEET_DIR, "fleet-ws-token.txt")],
                "fleet-ws token")
            state.update(url=url, token=token, opener=_tunnel_opener(url))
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
    """中转路：返回 .b64 文件的原始字节（解码在核对层做）。"""
    state = {}

    def fetch(filename):
        if "opener" not in state:
            key = _read_secret_candidates(
                "FLEET_BUS_KEY_FILE",
                [os.path.join(FLEET_DIR, "bus-key.txt"),
                 os.path.join(FLEET_DIR, "relay-key.txt")],
                "bus key")
            token = _read_secret_candidates(
                "FLEET_BUS_TOKEN_FILE",
                [os.path.join(FLEET_DIR, "worker-token.txt"),
                 os.path.join(FLEET_DIR, "chovy-agent-token.txt")],
                "worker token")
            state.update(key=key, token=token,
                         opener=_tunnel_opener(RELAY_BASE_URL))
        body = json.dumps({
            "jsonrpc": "2.0", "id": 1, "method": "tools/call",
            "params": {"name": "workspace_get_file",
                       "arguments": {"agent": "worker-01",
                                     "path": filename,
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


def _probe(route, filename, fetcher, decode_b64=False):
    base = {"route": route, "file": filename, "status": "unknown",
            "bytes": None, "sha256": None, "detail": ""}
    try:
        data = fetcher(filename)
    except RouteMissing as ex:
        base.update(status="missing", detail=str(ex))
        return base
    except RouteUnknown as ex:
        base.update(detail=str(ex))
        return base
    except Exception as ex:  # 兜底 unknown，不假装通过
        base.update(detail="%s: %s" % (type(ex).__name__, ex))
        return base
    if not isinstance(data, (bytes, bytearray)):
        base.update(detail="fetcher returned non-bytes")
        return base
    data = bytes(data)
    if decode_b64:
        try:
            compact = b"".join(data.split())
            data = base64.b64decode(compact, validate=True)
        except (binascii.Error, ValueError) as ex:
            base.update(status="invalid-b64",
                        detail="relay .b64 decode failed: %s" % ex)
            return base
    base.update(status="present", bytes=len(data),
                sha256=hashlib.sha256(data).hexdigest())
    return base


def check_source(name, fleet_fetcher, relay_fetcher):
    """核对源文件双路，返回报告 dict；problems 指明哪路缺/不一致。"""
    files = source_files(name)
    routes = {
        ROUTE_FLEET: _probe(ROUTE_FLEET, files["fleet"], fleet_fetcher),
        ROUTE_RELAY: _probe(ROUTE_RELAY, files["relay"], relay_fetcher,
                            decode_b64=True),
    }
    problems = []
    for route in (ROUTE_FLEET, ROUTE_RELAY):
        p = routes[route]
        if p["status"] == "missing":
            problems.append("%s [%s] MISSING (%s)"
                            % (p["file"], route,
                               p["detail"] or "not found"))
        elif p["status"] != "present":
            problems.append("%s [%s] %s (%s)"
                            % (p["file"], route, p["status"].upper(),
                               p["detail"] or "no detail"))
    a, b = routes[ROUTE_FLEET], routes[ROUTE_RELAY]
    if a["status"] == b["status"] == "present" \
            and a["sha256"] != b["sha256"]:
        problems.append(
            "%s sha256 MISMATCH: fleet-ws %dB sha256 %s vs "
            "relay(decoded) %dB sha256 %s"
            % (files["fleet"], a["bytes"], a["sha256"],
               b["bytes"], b["sha256"]))
    return {"name": name, "file": files["fleet"],
            "relay_file": files["relay"], "routes": routes,
            "ok": not problems, "problems": problems}


def format_human(report):
    lines = ["smoke_source_gate: smoke-%s" % report["name"]]
    for route in (ROUTE_FLEET, ROUTE_RELAY):
        p = report["routes"][route]
        if p["status"] == "present":
            lines.append("%s [%s] present %dB sha256 %s"
                         % (p["file"], route, p["bytes"], p["sha256"]))
        else:
            lines.append("%s [%s] %s (%s)"
                         % (p["file"], route, p["status"],
                            p["detail"] or "no detail"))
    for problem in report["problems"]:
        lines.append("PROBLEM " + problem)
    lines.append("RESULT: %s" % ("OK (source present on both routes, "
                                  "sha256 agree)" if report["ok"]
                                  else "FAIL"))
    return "\n".join(lines)


def main(argv=None, fleet_fetcher=None, relay_fetcher=None):
    parser = argparse.ArgumentParser(
        prog="smoke_source_gate.py",
        description="冒烟源文件双路放置守门（只读）：fleet-ws 原文与"
                    "中转 .b64 解码后 sha 一致才放行。")
    parser.add_argument("name", help="冒烟名，如 20261213w")
    parser.add_argument("--json", action="store_true",
                        help="机器可读 JSON 输出")
    args = parser.parse_args(argv)
    name = normalize_name(args.name)
    if name is None:
        print("smoke_source_gate: error: invalid smoke name: %r"
              % args.name, file=sys.stderr)
        return 2
    report = check_source(name,
                          fleet_fetcher or make_fleet_fetcher(),
                          relay_fetcher or make_relay_fetcher())
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(format_human(report))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
