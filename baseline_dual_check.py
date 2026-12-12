#!/usr/bin/env python3
"""baseline_dual_check.py — 基线文件双路一致性只读预检（任务 #1001）。

背景：同一基线名在 fleet-ws 与 GhostBus 中转 workspace 两路各存一份，
两路可能一缺一在（2026-12-12 实测 console-v139.html.b64 在 fleet-ws
在位、中转 workspace_get_file 报 file not found），而 fleet_send 的
报错不指明哪路缺。本脚本只读预检：给定一个或多个基线名，分别核对
fleet-ws 路与中转 workspace 路的在位与否、字节数、sha256，并可与
本地仓库对应文件比对；任一路缺失、sha 不一致或状态未知时，逐路
指明哪路缺 / 哪路 sha 不同（带各路 sha 前缀与字节数），不只报
笼统的 not found。

口径：.b64 结尾的基线按解码后字节计字节数与 sha256，与 fleet_ws.py
的 get 口径一致（任务 #703）；本地文件以其自身文件名是否 .b64 结尾
决定是否解码，所以 --local-path 既可指仓库里的 .b64 文件，也可指
解码后的源文件。

取回逻辑复用同目录 fleet_ws.py（仓库根）的既有接口，不另造协议：
fleet-ws 路用 fleet_ws.request / _quote_path / _decode_b64，中转路用
fleet_ws.bus_get_file（内含 workspace_get_file 与凭证读取）。凭证只
读既有文件 / 环境变量（fleet-ws 令牌文件、FLEET_BUS_KEY_FILE /
FLEET_BUS_TOKEN_FILE 等，见 fleet_ws.py），令牌绝不打印、不进报告。
本脚本不写任何共享区文件、不部署、不改 fleet_send.py 行为。

用法：
  baseline_dual_check.py <基线名> [<基线名> ...] [--json]
      [--local-path PATH ...]
      [--fleet-base-url URL] [--fleet-token-file PATH]

  --local-path 可重复：给一个目录时按基线名在目录下找对应文件；
  给一个文件且只有一个基线名时即该基线的本地对应文件；给与基线名
  等量的文件时按顺序一一对应。其他组合是参数错。

退出码：0 = 两路（及给了本地文件时本地一路）全部一致；
        1 = 任一路缺失 / sha 不一致 / 状态 unknown（如网络不可达、
            凭证文件缺失、.b64 解码失败），不假装通过；
        2 = 参数错。
"""
import argparse
import base64
import hashlib
import json
import os
import sys

ROUTE_FLEET = "fleet-ws"
ROUTE_RELAY = "relay"
ROUTE_LOCAL = "local"


class RouteMissing(Exception):
    """该路明确没有这个文件（如 HTTP 404 / file not found）。"""


class RouteUnknown(Exception):
    """该路状态未知（网络不可达、凭证缺失、响应异常等），不能判通过。"""


class RouteInvalid(Exception):
    """该路有文件但内容不可用（如 .b64 解码失败）。"""


def _sha256(data):
    return hashlib.sha256(data).hexdigest()


def _short(sha):
    return (sha or "")[:12] + "..." if sha else "-"


def _decode_if_b64(name, body, source):
    """按 fleet_ws 口径解码 .b64；解码失败抛 RouteInvalid。"""
    if not name.endswith(".b64"):
        return body
    try:
        import fleet_ws
    except ImportError:
        # fleet_ws 不在旁时退回等价的本地解码（同一口径：去空白后
        # 严格 base64），不改变判定结果。
        try:
            return base64.b64decode(b"".join(body.split()), validate=True)
        except ValueError:
            raise RouteInvalid(
                "%s returned invalid base64 for .b64 file" % source)
    try:
        decoded, _raw_sha = fleet_ws._decode_b64(name, body, source)
        return decoded
    except Exception as ex:  # FleetWsError：消息不含令牌
        raise RouteInvalid(str(ex))


def _import_fleet_ws():
    try:
        import fleet_ws
    except ImportError:
        raise RouteUnknown(
            "fleet_ws.py not importable (expected beside this script "
            "in the repo root); cannot check this route")
    return fleet_ws


def make_fleet_fetcher(base_url=None, token_file=None, timeout=60):
    """fleet-ws 路取回函数：返回（.b64 已解码的）字节。

    复用 fleet_ws.request / _quote_path / read_token / build_opener；
    404 判 missing，其余失败判 unknown。令牌只进请求头，报错里
    再做一遍 scrub 防御性去除。
    """
    state = {}

    def fetch(name):
        fleet_ws = _import_fleet_ws()
        if "opener" not in state:
            url = (base_url or os.environ.get("FLEET_WS_BASE_URL")
                   or fleet_ws.DEFAULT_BASE_URL)
            tfile = (token_file
                     or os.environ.get("FLEET_WS_TOKEN_FILE")
                     or fleet_ws.DEFAULT_TOKEN_FILE)
            try:
                token = fleet_ws.read_token(tfile)
            except Exception as ex:
                raise RouteUnknown(str(ex))
            state.update(url=url, token=token,
                         opener=fleet_ws.build_opener(url))
        try:
            _status, body = fleet_ws.request(
                state["opener"], state["url"], state["token"], "GET",
                "/files/" + fleet_ws._quote_path(name), timeout=timeout)
        except Exception as ex:
            msg = str(ex).replace(state["token"], "<redacted>")
            if getattr(ex, "status", None) == 404:
                raise RouteMissing(msg)
            raise RouteUnknown(msg)
        return _decode_if_b64(name, body, ROUTE_FLEET)

    return fetch


def make_relay_fetcher():
    """中转 workspace 路取回函数：复用 fleet_ws.bus_get_file
    （workspace_get_file，凭证读既有文件 / 环境变量）。

    file not found 判 missing，其余失败判 unknown。
    """

    def fetch(name):
        fleet_ws = _import_fleet_ws()
        try:
            body = fleet_ws.bus_get_file(name)
        except Exception as ex:
            msg = str(ex)
            if getattr(ex, "status", None) == 404 \
                    or "file not found" in msg.lower() \
                    or "no such file" in msg.lower():
                raise RouteMissing(msg)
            raise RouteUnknown(msg)
        return _decode_if_b64(name, body, ROUTE_RELAY)

    return fetch


def probe_route(route, name, fetcher):
    """探一路，返回结果 dict；fetcher 抛 Route* 表示对应状态。"""
    try:
        data = fetcher(name)
    except RouteMissing as ex:
        return {"route": route, "status": "missing", "bytes": None,
                "sha256": None, "detail": str(ex)}
    except RouteInvalid as ex:
        return {"route": route, "status": "invalid", "bytes": None,
                "sha256": None, "detail": str(ex)}
    except RouteUnknown as ex:
        return {"route": route, "status": "unknown", "bytes": None,
                "sha256": None, "detail": str(ex)}
    except Exception as ex:  # 兜底：未知异常一律 unknown，不假装通过
        return {"route": route, "status": "unknown", "bytes": None,
                "sha256": None,
                "detail": "%s: %s" % (type(ex).__name__, ex)}
    if not isinstance(data, (bytes, bytearray)):
        return {"route": route, "status": "unknown", "bytes": None,
                "sha256": None, "detail": "fetcher returned non-bytes"}
    data = bytes(data)
    return {"route": route, "status": "present", "bytes": len(data),
            "sha256": _sha256(data), "detail": ""}


def probe_local(name, local_path):
    """本地一路：读文件（自身 .b64 结尾则解码）后计字节与 sha。"""
    def fetch(_name):
        try:
            with open(local_path, "rb") as f:
                body = f.read()
        except FileNotFoundError:
            raise RouteMissing("local file not found: %s" % local_path)
        except OSError as ex:
            raise RouteUnknown("cannot read local file %s (%s)"
                               % (local_path, ex.strerror or ex))
        return _decode_if_b64(local_path, body, ROUTE_LOCAL)

    result = probe_route(ROUTE_LOCAL, name, fetch)
    result["path"] = local_path
    return result


def evaluate(name, routes):
    """routes: {route 名: probe 结果}。返回 (ok, problems 列表)。

    problems 逐路指明：哪路缺、哪路 unknown/invalid、哪两路 sha
    不同（带两边 sha 前缀与字节数）。
    """
    problems = []
    present = [r for r in routes.values() if r["status"] == "present"]
    for route in (ROUTE_FLEET, ROUTE_RELAY, ROUTE_LOCAL):
        r = routes.get(route)
        if r is None:
            continue
        if r["status"] == "missing":
            others = ", ".join(
                "%s present (%dB sha256 %s)"
                % (o["route"], o["bytes"], _short(o["sha256"]))
                for o in present)
            problems.append(
                "%s: %s route MISSING%s (%s)"
                % (name, route,
                   (" while " + others) if others else "",
                   r["detail"] or "not found"))
        elif r["status"] in ("unknown", "invalid"):
            problems.append(
                "%s: %s route %s (%s)"
                % (name, route, r["status"].upper(),
                   r["detail"] or "no detail"))
    shas = {r["sha256"] for r in present}
    if len(shas) > 1:
        sides = " vs ".join(
            "%s %dB sha256 %s" % (r["route"], r["bytes"],
                                   _short(r["sha256"]))
            for r in present)
        problems.append("%s: sha256 MISMATCH: %s" % (name, sides))
    return (not problems), problems


def resolve_local_paths(names, local_paths):
    """把 --local-path 列表解析成 {基线名: 本地路径}；参数错抛
    ValueError（调用方转退出码 2）。"""
    if not local_paths:
        return {}
    if len(local_paths) == 1:
        only = local_paths[0]
        if os.path.isdir(only):
            return {n: os.path.join(only, os.path.basename(n))
                    for n in names}
        if len(names) == 1:
            return {names[0]: only}
        raise ValueError(
            "--local-path given once as a file but %d baseline names "
            "given; pass a directory or one --local-path per name"
            % len(names))
    if len(local_paths) == len(names):
        return dict(zip(names, local_paths))
    raise ValueError(
        "--local-path given %d times for %d baseline names; pass a "
        "single directory/file or one --local-path per name"
        % (len(local_paths), len(names)))


def check_names(names, local_map, fleet_fetcher, relay_fetcher):
    """对每个基线名探两路（及本地一路），返回报告 dict。"""
    results = []
    for name in names:
        routes = {
            ROUTE_FLEET: probe_route(ROUTE_FLEET, name, fleet_fetcher),
            ROUTE_RELAY: probe_route(ROUTE_RELAY, name, relay_fetcher),
        }
        if name in local_map:
            routes[ROUTE_LOCAL] = probe_local(name, local_map[name])
        ok, problems = evaluate(name, routes)
        results.append({"name": name, "ok": ok, "routes": routes,
                        "problems": problems})
    return {"ok": all(r["ok"] for r in results), "results": results}


def format_human(report):
    lines = []
    for r in report["results"]:
        for route in (ROUTE_FLEET, ROUTE_RELAY, ROUTE_LOCAL):
            p = r["routes"].get(route)
            if p is None:
                continue
            if p["status"] == "present":
                lines.append("%s [%s] present %dB sha256 %s"
                             % (r["name"], route, p["bytes"],
                                p["sha256"]))
            else:
                lines.append("%s [%s] %s (%s)"
                             % (r["name"], route, p["status"],
                                p["detail"] or "no detail"))
        if r["ok"]:
            lines.append("%s: OK (all checked routes agree)" % r["name"])
        else:
            for problem in r["problems"]:
                lines.append("PROBLEM " + problem)
    lines.append("RESULT: %s" % ("OK" if report["ok"] else "FAIL"))
    return "\n".join(lines)


def _parse_args(argv):
    parser = argparse.ArgumentParser(
        prog="baseline_dual_check.py",
        description="基线文件 fleet-ws / 中转 workspace 双路一致性"
                    "只读预检（.b64 按解码后字节口径）。")
    parser.add_argument("names", nargs="+", metavar="BASELINE",
                        help="基线名，如 console-v143.html.b64")
    parser.add_argument("--json", action="store_true",
                        help="机器可读 JSON 输出")
    parser.add_argument("--local-path", action="append", default=[],
                        metavar="PATH",
                        help="本地仓库对应文件或目录（可重复，见模块"
                             "说明）")
    parser.add_argument("--fleet-base-url", default=None,
                        help="fleet-ws 地址（默认同 fleet_ws.py / "
                             "FLEET_WS_BASE_URL）")
    parser.add_argument("--fleet-token-file", default=None,
                        help="fleet-ws 令牌文件（默认同 fleet_ws.py / "
                             "FLEET_WS_TOKEN_FILE）")
    return parser.parse_args(argv)


def main(argv=None, fleet_fetcher=None, relay_fetcher=None):
    """fleet_fetcher / relay_fetcher 可注入（测试用桩）；缺省走真网
    两路。参数错退出 2（argparse 自身亦为 2）。"""
    args = _parse_args(argv)
    names = args.names
    if any(not n.strip() for n in names):
        print("baseline_dual_check: error: empty baseline name",
              file=sys.stderr)
        return 2
    try:
        local_map = resolve_local_paths(names, args.local_path)
    except ValueError as ex:
        print("baseline_dual_check: error: %s" % ex, file=sys.stderr)
        return 2
    if fleet_fetcher is None:
        fleet_fetcher = make_fleet_fetcher(
            base_url=args.fleet_base_url,
            token_file=args.fleet_token_file)
    if relay_fetcher is None:
        relay_fetcher = make_relay_fetcher()
    report = check_names(names, local_map, fleet_fetcher, relay_fetcher)
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(format_human(report))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
