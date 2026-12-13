#!/usr/bin/env python3
"""deliverable_dual_patrol.py — 共享区交付件双路在位巡检（只读，任务 #1029）。

背景：#1025 交付三件两路皆缺、靠总管验收才发现补放；成员自报完成与
实际在位不一致无自动核对。本脚本按交付清单逐件核对 fleet-ws（8378）
与 GhostBus 中转 workspace 两路的在位/字节数/sha256。

输入（二选一）：
  deliverable_dual_patrol.py <清单.json> [--out 结果.json] [--json]
      清单为 JSON 列表 [{"task": 1025, "path": "相对路径"}, ...]
  deliverable_dual_patrol.py --tasks 1025,1029 --paths a.py,b.py
      任务号与路径等长逐一配对；单个任务号可配多个路径（广播）；
      --tasks / --paths 均可重复给出，值可逗号分隔。

判定：
  - 两路都在位且内容一致退出 0；任一缺失/不一致/状态未知逐行报明
    任务号、路径、出问题的路，退出 1；坏输入退出 2。
  - .b64 文件按解码后字节比对（fleet-ws 路常带换行、中转路常无换行，
    原文 sha 不同但解码一致属同一交付件，如 console-v147.html.b64）；
    报告同时给出原文 bytes/sha256 与解码后 canonical_bytes/
    canonical_sha256。非 .b64 按原文比对。坏 base64 报问题退出 1。
  - 空清单：无件可巡，报明后退出 0。
  - --out 可选落结果 JSON（每件两路状态、checked_at 时间）。

两路读法复用仓库既有口径（fleet_ws.py / fleet_state.py /
smoke_dual_check.py，先读后写，未另发明协议）：
  - fleet-ws 路：同目录有 fleet_ws.py 时复用其 request / _quote_path /
    read_token；没有时按同一协议直连（GET /files/<路径>，
    x-fleet-token 头）。404 判 missing，其余判 unknown。
  - 中转路：fleet_ws 有 bus_get_file 时复用之（workspace_get_file）；
    没有时按同一 MCP 协议直连 workspace_get_file（POST /mcp，
    x-bus-key + x-agent-token）。file not found 判 missing。
  - 代理推导只取 host（host-only）：从 HTTPS_PROXY 取 hostname、
    端口改 3130，不带 userinfo——3130 组网口不需 egress 凭证，
    带上轮换过期的凭证会被拒（参照已修复的 fleet_ws.py 现行版）。
  - 凭证只读既有文件/环境变量，绝不打印令牌值，报错做 scrub：
    fleet-ws 令牌 FLEET_WS_TOKEN_FILE 或
    ~/workspace/muse-fleet/fleet-ws-token.txt（不存在时退回
    ~/fleet-ws-token.txt，本机现行位置）；
    中转 key FLEET_BUS_KEY_FILE 或 ~/workspace/muse-fleet/relay-key.txt
    （不存在时退回同目录 bus-key.txt）；
    worker token FLEET_BUS_TOKEN_FILE 或
    ~/workspace/muse-fleet/worker-token.txt（总管侧退回同目录
    chovy-agent-token.txt 候选，worker 候选优先不变）。
  - 只读：不写共享区（--out 落本地 JSON 除外）、不补放、不部署。
"""
import argparse
import base64
import binascii
import hashlib
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

ROUTE_FLEET = "fleet-ws"
ROUTE_RELAY = "relay"
FLEET_BASE_URL = "http://100.126.115.63:8378"
RELAY_BASE_URL = "http://100.126.115.63:8377"
FLEET_DIR = os.path.expanduser("~/workspace/muse-fleet")


class RouteMissing(Exception):
    """该路明确没有这个文件（HTTP 404 / file not found）。"""


class RouteUnknown(Exception):
    """该路状态未知（网络不可达、凭证缺失、响应异常），不判通过。"""


class BadInput(Exception):
    """清单/参数不合法，退出 2。"""


def tunnel_proxy():
    """组网代理：HTTPS_PROXY 只取 host、端口改 3130，不带 userinfo。"""
    hp = os.environ.get("HTTPS_PROXY", "")
    if not hp:
        return None
    host = urllib.parse.urlparse(hp).hostname or ""
    return "http://%s:3130" % host if host else None


def build_opener(base_url):
    host = urllib.parse.urlparse(base_url).hostname or ""
    if host in ("localhost", "127.0.0.1", "::1"):
        return urllib.request.build_opener()
    proxy = tunnel_proxy()
    return urllib.request.build_opener(
        urllib.request.ProxyHandler(
            {"http": proxy, "https": proxy} if proxy else {}))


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


def _first_existing(candidates):
    for path in candidates:
        if path and os.path.exists(path):
            return path
    return candidates[0] if candidates else None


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
            tfile = token_file or _first_existing([
                os.environ.get("FLEET_WS_TOKEN_FILE"),
                os.path.join(FLEET_DIR, "fleet-ws-token.txt"),
                os.path.expanduser("~/fleet-ws-token.txt")])
            if fleet_ws:
                try:
                    token = fleet_ws.read_token(tfile)
                except Exception as ex:
                    raise RouteUnknown(str(ex))
            else:
                token = _read_secret(tfile, "fleet-ws token")
            # opener 一律本脚本 host-only 推导，不沿用旧版推导
            state.update(url=url, token=token, opener=build_opener(url))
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
        except (urllib.error.URLError, ConnectionError) as ex:
            raise RouteUnknown("cannot reach fleet-ws at %s (%s)"
                               % (state["url"], ex))

    return fetch


def make_relay_fetcher(timeout=60):
    """中转共享区路取回函数：返回文件字节；缺失抛 RouteMissing。"""
    state = {}

    def fetch(filename):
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
            key_file = _first_existing([
                os.environ.get("FLEET_BUS_KEY_FILE"),
                os.path.join(FLEET_DIR, "relay-key.txt"),
                os.path.join(FLEET_DIR, "bus-key.txt")])
            token_file = _first_existing([
                os.environ.get("FLEET_BUS_TOKEN_FILE"),
                os.path.join(FLEET_DIR, "worker-token.txt"),
                os.path.join(FLEET_DIR, "chovy-agent-token.txt")])
            state.update(
                key=_read_secret(key_file, "bus key"),
                token=_read_secret(token_file, "worker token"),
                opener=build_opener(RELAY_BASE_URL))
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
        except (urllib.error.URLError, ConnectionError, ValueError) as ex:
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
        if isinstance(obj, dict) and "base64" in obj:
            try:
                return base64.b64decode(obj["base64"])
            except (ValueError, binascii.Error):
                raise RouteUnknown("relay returned bad base64")
        if "file not found" in text.lower():
            raise RouteMissing("relay: file not found: %s" % filename)
        raise RouteUnknown("relay: %s" % text[:200])

    return fetch


def _validate_path(path):
    if not isinstance(path, str) or not path.strip():
        raise BadInput("path must be a non-empty string: %r" % (path,))
    path = path.strip()
    if path.startswith("/") or "\\" in path:
        raise BadInput("path must be a shared-area relative path: %r" % path)
    if any(seg in ("", ".", "..") for seg in path.split("/")):
        raise BadInput("path must not contain empty/./.. segments: %r" % path)
    return path


def _validate_task(task):
    if task is None:
        return None
    if isinstance(task, bool):
        raise BadInput("task must be a number or string: %r" % (task,))
    if isinstance(task, int):
        return task
    if isinstance(task, str) and task.strip().lstrip("#").isdigit():
        return int(task.strip().lstrip("#"))
    if isinstance(task, str) and task.strip():
        return task.strip()
    raise BadInput("task must be a number or string: %r" % (task,))


def load_manifest(manifest_path):
    """读交付清单 JSON（[{task, path}, ...]），坏输入抛 BadInput。"""
    try:
        with open(manifest_path, encoding="utf-8") as f:
            data = json.load(f)
    except OSError as ex:
        raise BadInput("cannot read manifest %s (%s)"
                       % (manifest_path, ex.strerror or ex))
    except ValueError as ex:
        raise BadInput("manifest %s is not valid JSON (%s)"
                       % (manifest_path, ex))
    if isinstance(data, dict) and isinstance(data.get("items"), list):
        data = data["items"]
    if not isinstance(data, list):
        raise BadInput("manifest must be a JSON list of {task, path}")
    items = []
    for i, entry in enumerate(data):
        if not isinstance(entry, dict) or "path" not in entry:
            raise BadInput("manifest entry %d must be {task, path}" % i)
        items.append({"task": _validate_task(entry.get("task")),
                      "path": _validate_path(entry["path"])})
    return items


def items_from_tasks_paths(tasks, paths):
    """--tasks / --paths 配对：等长逐一配，单任务广播到多路径。"""
    tasks = [_validate_task(t) for t in tasks]
    paths = [_validate_path(p) for p in paths]
    if not paths:
        raise BadInput("--paths is required with --tasks")
    if not tasks:
        return [{"task": None, "path": p} for p in paths]
    if len(tasks) == 1:
        return [{"task": tasks[0], "path": p} for p in paths]
    if len(tasks) != len(paths):
        raise BadInput("--tasks (%d) and --paths (%d) length mismatch"
                       % (len(tasks), len(paths)))
    return [{"task": t, "path": p} for t, p in zip(tasks, paths)]


def _canonical(path, data):
    """比对用字节：.b64 解码后字节，其余原文。坏 base64 抛 ValueError。"""
    if path.endswith(".b64"):
        compact = b"".join(data.split())
        return base64.b64decode(compact, validate=True)
    return data


def probe(route, path, fetcher):
    try:
        data = fetcher(path)
    except RouteMissing as ex:
        return {"route": route, "status": "missing", "bytes": None,
                "sha256": None, "canonical_bytes": None,
                "canonical_sha256": None, "detail": str(ex)}
    except RouteUnknown as ex:
        return {"route": route, "status": "unknown", "bytes": None,
                "sha256": None, "canonical_bytes": None,
                "canonical_sha256": None, "detail": str(ex)}
    except Exception as ex:  # 兜底 unknown，不假装通过
        return {"route": route, "status": "unknown", "bytes": None,
                "sha256": None, "canonical_bytes": None,
                "canonical_sha256": None,
                "detail": "%s: %s" % (type(ex).__name__, ex)}
    if not isinstance(data, (bytes, bytearray)):
        return {"route": route, "status": "unknown", "bytes": None,
                "sha256": None, "canonical_bytes": None,
                "canonical_sha256": None,
                "detail": "fetcher returned non-bytes"}
    data = bytes(data)
    result = {"route": route, "status": "present", "bytes": len(data),
              "sha256": hashlib.sha256(data).hexdigest(),
              "canonical_bytes": None, "canonical_sha256": None,
              "detail": ""}
    try:
        canon = _canonical(path, data)
    except (ValueError, binascii.Error):
        result["status"] = "bad-b64"
        result["detail"] = "present but not valid base64"
        return result
    result["canonical_bytes"] = len(canon)
    result["canonical_sha256"] = hashlib.sha256(canon).hexdigest()
    return result


def check_items(items, fleet_fetcher, relay_fetcher):
    """逐件核对两路，返回报告 dict；problems 逐行指明任务/路径/路。"""
    checked = []
    problems = []
    for item in items:
        task, path = item.get("task"), item["path"]
        pair = {ROUTE_FLEET: probe(ROUTE_FLEET, path, fleet_fetcher),
                ROUTE_RELAY: probe(ROUTE_RELAY, path, relay_fetcher)}
        label = "task #%s %s" % (task, path) if task is not None else path
        for route in (ROUTE_FLEET, ROUTE_RELAY):
            p = pair[route]
            if p["status"] == "missing":
                other = pair[ROUTE_RELAY if route == ROUTE_FLEET
                             else ROUTE_FLEET]
                extra = (" while %s present (%dB sha256 %s...)"
                         % (other["route"], other["bytes"],
                            other["sha256"][:12])) \
                    if other["status"] == "present" else ""
                problems.append("%s [%s] MISSING%s (%s)"
                                % (label, route, extra,
                                   p["detail"] or "not found"))
            elif p["status"] != "present":
                problems.append("%s [%s] %s (%s)"
                                % (label, route, p["status"].upper(),
                                   p["detail"] or "no detail"))
        a, b = pair[ROUTE_FLEET], pair[ROUTE_RELAY]
        if a["status"] == b["status"] == "present" \
                and a["canonical_sha256"] != b["canonical_sha256"]:
            problems.append(
                "%s sha256 MISMATCH: fleet-ws %dB canonical sha256 %s... "
                "vs relay %dB canonical sha256 %s..."
                % (label, a["canonical_bytes"],
                   a["canonical_sha256"][:12], b["canonical_bytes"],
                   b["canonical_sha256"][:12]))
        checked.append({"task": task, "path": path,
                        ROUTE_FLEET: pair[ROUTE_FLEET],
                        ROUTE_RELAY: pair[ROUTE_RELAY]})
    return {"checked_at": datetime.now(timezone.utc).isoformat(),
            "items": checked, "ok": not problems, "problems": problems}


def format_human(report):
    lines = ["deliverable_dual_patrol: %d item(s)"
             % len(report["items"])]
    if not report["items"]:
        lines.append("empty manifest: nothing to patrol")
    for item in report["items"]:
        label = ("task #%s %s" % (item["task"], item["path"])
                 if item["task"] is not None else item["path"])
        for route in (ROUTE_FLEET, ROUTE_RELAY):
            p = item[route]
            if p["status"] == "present":
                extra = ""
                if p["canonical_sha256"] != p["sha256"]:
                    extra = (" canonical %dB sha256 %s"
                             % (p["canonical_bytes"],
                                p["canonical_sha256"]))
                lines.append("%s [%s] present %dB sha256 %s%s"
                             % (label, route, p["bytes"], p["sha256"],
                                extra))
            else:
                lines.append("%s [%s] %s (%s)"
                             % (label, route, p["status"],
                                p["detail"] or "no detail"))
    for problem in report["problems"]:
        lines.append("PROBLEM " + problem)
    lines.append("RESULT: %s" % ("OK (both routes agree)"
                                  if report["ok"] else "FAIL"))
    return "\n".join(lines)


def _split_multi(values):
    out = []
    for value in values or []:
        out.extend(part.strip() for part in value.split(",")
                   if part.strip())
    return out


def main(argv=None, fleet_fetcher=None, relay_fetcher=None):
    parser = argparse.ArgumentParser(
        prog="deliverable_dual_patrol.py",
        description="共享区交付件 fleet-ws 与中转 workspace 双路"
                    "在位/字节/sha256 只读巡检。")
    parser.add_argument("manifest", nargs="?",
                        help="交付清单 JSON 文件 [{task, path}, ...]")
    parser.add_argument("--manifest", dest="manifest_opt",
                        help="同位置参数清单文件")
    parser.add_argument("--tasks", action="append", default=[],
                        help="任务号列表，逗号分隔，可重复")
    parser.add_argument("--paths", action="append", default=[],
                        help="共享区相对路径列表，逗号分隔，可重复")
    parser.add_argument("--out", help="结果 JSON 落盘路径")
    parser.add_argument("--json", action="store_true",
                        help="机器可读 JSON 输出")
    args = parser.parse_args(argv)
    try:
        manifest = args.manifest_opt or args.manifest
        if manifest and (args.tasks or args.paths):
            raise BadInput("give either a manifest or --tasks/--paths")
        if manifest:
            items = load_manifest(manifest)
        elif args.paths or args.tasks:
            items = items_from_tasks_paths(_split_multi(args.tasks),
                                           _split_multi(args.paths))
        else:
            raise BadInput("give a manifest file or --tasks/--paths")
    except BadInput as ex:
        print("deliverable_dual_patrol: error: %s" % ex, file=sys.stderr)
        return 2
    report = check_items(items,
                         fleet_fetcher or make_fleet_fetcher(),
                         relay_fetcher or make_relay_fetcher())
    if args.out:
        try:
            with open(args.out, "w", encoding="utf-8") as f:
                json.dump(report, f, ensure_ascii=False, indent=2)
                f.write("\n")
        except OSError as ex:
            print("deliverable_dual_patrol: error: cannot write --out "
                  "%s (%s)" % (args.out, ex.strerror or ex),
                  file=sys.stderr)
            return 2
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(format_human(report))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
