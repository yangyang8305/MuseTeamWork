#!/usr/bin/env python3
"""deploy_verify.py — 控制台部署现网核对（只读，任务 #1126）。

每轮部署后一键核对，替代总管手工 curl 的散口径：
1. 现网控制台首页（默认 http://100.126.115.63:8380/）字节/sha256
   与给定本地 console html 文件比对；
2. 控制台 /api/state 的 seq 与中转 headSeq 比对差值
   （headSeq 经既有中转读法 GET /api/wait?timeout=0 取，带
   x-bus-key/x-agent-token 头；为避开取数间隙新事件造成的假差，
   seq/head 成对最多取 3 次，任一次差 0 即判一致并注明尝试次数）；
3. 三服务端口 8377（中转）/8378（fleet-ws）/8380（控制台）可达性
   逐项报（经隧道代理 HTTP 探测，任一 HTTP 响应含 401/404 算可达）。
全部一致退出 0；任一不一致（sha 不符/seq 差/端口不通）退出 1 并
指明哪项；网络取不到数据或坏参数退出 2，与不一致区分。
支持 --json；支持注入假响应（main 的 fetch_* / probe_port 参数）
供测试构造样本。凭证只读既有文件、绝不打印令牌值；只读，
不部署、不重启、不写任何文件。

用法：deploy_verify.py <本地 console html> [--json]
      [--console-url URL] [--relay-url URL] [--host HOST]
环境：FLEET_CONSOLE_URL / FLEET_RELAY_URL 可覆盖默认地址；
      FLEET_BUS_KEY_FILE / FLEET_BUS_TOKEN_FILE 可覆盖凭证文件。
"""
import argparse
import hashlib
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

HOST = "100.126.115.63"
PORTS = (8377, 8378, 8380)
FLEET_DIR = os.path.expanduser("~/workspace/muse-fleet")


class NetworkError(Exception):
    """取不到现网数据（网络/响应异常），与内容不一致区分。"""


def _opener():
    hp = os.environ.get("HTTPS_PROXY", "")
    host = urllib.parse.urlparse(hp).hostname if hp else None
    proxy = "http://%s:3130" % host if host else None
    return urllib.request.build_opener(
        urllib.request.ProxyHandler(
            {"http": proxy, "https": proxy} if proxy else {}))


def _read_secret(env_var, candidates, what):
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
    raise NetworkError("%s file not found or empty (tried: %s)"
                       % (what, ", ".join(paths)))


def _get(opener, url, headers=None, timeout=30):
    req = urllib.request.Request(url, headers=headers or {}, method="GET")
    try:
        with opener.open(req, timeout=timeout) as resp:
            return resp.read()
    except urllib.error.HTTPError as ex:
        raise NetworkError("GET %s failed: HTTP %s" % (url, ex.code))
    except urllib.error.URLError as ex:
        raise NetworkError("cannot reach %s (%s)" % (url, ex.reason))


def make_fetchers(console_url, relay_url, host):
    opener = _opener()
    state = {}

    def creds():
        if "key" not in state:
            state["key"] = _read_secret(
                "FLEET_BUS_KEY_FILE",
                [os.path.join(FLEET_DIR, "bus-key.txt"),
                 os.path.join(FLEET_DIR, "relay-key.txt")], "bus key")
            state["token"] = _read_secret(
                "FLEET_BUS_TOKEN_FILE",
                [os.path.join(FLEET_DIR, "worker-token.txt"),
                 os.path.join(FLEET_DIR, "chovy-agent-token.txt")],
                "worker token")
        return state["key"], state["token"]

    def fetch_home():
        return _get(opener, console_url.rstrip("/") + "/")

    def fetch_state():
        raw = _get(opener, console_url.rstrip("/") + "/api/state")
        try:
            return json.loads(raw.decode())
        except ValueError:
            raise NetworkError("/api/state returned non-JSON")

    def fetch_head():
        key, token = creds()
        agent = os.environ.get("FLEET_BUS_AGENT") or (
            "worker-01" if os.path.exists(
                os.path.join(FLEET_DIR, "worker-token.txt")) else "chovy")
        url = (relay_url.rstrip("/")
               + "/api/wait?agent=%s&timeout=0&sinceSeq=0" % agent)
        raw = _get(opener, url, headers={"x-bus-key": key,
                                         "x-agent-token": token})
        try:
            obj = json.loads(raw.decode())
        except ValueError:
            raise NetworkError("relay /api/wait returned non-JSON")
        head = obj.get("headSeq")
        if not isinstance(head, int):
            raise NetworkError("relay /api/wait missing integer headSeq")
        return head

    def probe_port(port):
        url = "http://%s:%d/" % (host, port)
        req = urllib.request.Request(url, method="GET")
        try:
            with opener.open(req, timeout=15) as resp:
                resp.read(64)
            return True, "HTTP %s" % resp.status
        except urllib.error.HTTPError as ex:
            return True, "HTTP %s" % ex.code  # 有响应即服务在听
        except urllib.error.URLError as ex:
            return False, "unreachable (%s)" % ex.reason
        except Exception as ex:
            return False, "%s: %s" % (type(ex).__name__, ex)

    return fetch_home, fetch_state, fetch_head, probe_port


def check_deploy(local_bytes, fetch_home, fetch_state, fetch_head,
                 probe_port, ports=PORTS, seq_attempts=3):
    """核对三项，返回报告 dict。取数失败抛 NetworkError。"""
    home = fetch_home()
    if not isinstance(home, (bytes, bytearray)):
        raise NetworkError("home fetcher returned non-bytes")
    home = bytes(home)
    local_sha = hashlib.sha256(local_bytes).hexdigest()
    home_sha = hashlib.sha256(home).hexdigest()

    seq = head = None
    attempts = 0
    for attempts in range(1, max(1, seq_attempts) + 1):
        head = fetch_head()
        state = fetch_state()
        if not isinstance(state, dict) \
                or not isinstance(state.get("seq"), int):
            raise NetworkError("/api/state missing integer seq")
        seq = state["seq"]
        if seq == head:
            break
        # 差非 0 可能是取数间隙新事件，重取一对再判
        head2 = fetch_head()
        if seq == head2:
            head = head2
            break
        head = head2

    port_results = {}
    for port in ports:
        ok, detail = probe_port(port)
        port_results[str(port)] = {"reachable": bool(ok), "detail": detail}

    problems = []
    if home_sha != local_sha:
        problems.append(
            "home sha256 MISMATCH: local %dB sha256 %s vs live %dB "
            "sha256 %s" % (len(local_bytes), local_sha,
                           len(home), home_sha))
    if seq != head:
        problems.append("seq DIFF: console /api/state seq=%d vs relay "
                        "headSeq=%d (diff %+d)" % (seq, head, seq - head))
    for port in ports:
        p = port_results[str(port)]
        if not p["reachable"]:
            problems.append("port %d UNREACHABLE (%s)"
                            % (port, p["detail"]))
    return {
        "local": {"bytes": len(local_bytes), "sha256": local_sha},
        "live_home": {"bytes": len(home), "sha256": home_sha,
                      "match": home_sha == local_sha},
        "seq": {"console": seq, "relay_head": head,
                "diff": seq - head, "attempts": attempts},
        "ports": port_results,
        "ok": not problems,
        "problems": problems,
    }


def format_human(report):
    lines = [
        "deploy_verify:",
        "local  %dB sha256 %s" % (report["local"]["bytes"],
                                   report["local"]["sha256"]),
        "live / %dB sha256 %s [%s]" % (
            report["live_home"]["bytes"], report["live_home"]["sha256"],
            "MATCH" if report["live_home"]["match"] else "MISMATCH"),
        "seq console=%d relay headSeq=%d diff=%+d (attempts=%d)" % (
            report["seq"]["console"], report["seq"]["relay_head"],
            report["seq"]["diff"], report["seq"]["attempts"]),
    ]
    for port in sorted(report["ports"], key=int):
        p = report["ports"][port]
        lines.append("port %s %s (%s)" % (
            port, "reachable" if p["reachable"] else "UNREACHABLE",
            p["detail"]))
    for problem in report["problems"]:
        lines.append("PROBLEM " + problem)
    lines.append("RESULT: %s" % ("OK (live matches local, seq agree, "
                                  "ports reachable)" if report["ok"]
                                  else "FAIL"))
    return "\n".join(lines)


def main(argv=None, fetch_home=None, fetch_state=None, fetch_head=None,
         probe_port=None):
    parser = argparse.ArgumentParser(
        prog="deploy_verify.py",
        description="控制台部署现网核对（只读）：首页 sha、seq/headSeq、"
                    "三端口可达性。")
    parser.add_argument("local", help="本地 console html 文件")
    parser.add_argument("--json", action="store_true",
                        help="机器可读 JSON 输出")
    parser.add_argument("--console-url",
                        default=os.environ.get("FLEET_CONSOLE_URL")
                        or "http://%s:8380" % HOST)
    parser.add_argument("--relay-url",
                        default=os.environ.get("FLEET_RELAY_URL")
                        or "http://%s:8377" % HOST)
    parser.add_argument("--host", default=HOST,
                        help="三端口探测主机（默认 %s）" % HOST)
    args = parser.parse_args(argv)
    for label, url in (("--console-url", args.console_url),
                       ("--relay-url", args.relay_url)):
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            print("deploy_verify: error: bad %s: %r" % (label, url),
                  file=sys.stderr)
            return 2
    try:
        with open(args.local, "rb") as f:
            local_bytes = f.read()
    except OSError as ex:
        print("deploy_verify: error: cannot read local file %s (%s)"
              % (args.local, ex.strerror or ex), file=sys.stderr)
        return 2
    if fetch_home is None:
        fetch_home, fetch_state, fetch_head, probe_port = make_fetchers(
            args.console_url, args.relay_url, args.host)
    try:
        report = check_deploy(local_bytes, fetch_home, fetch_state,
                              fetch_head, probe_port)
    except NetworkError as ex:
        print("deploy_verify: network error: %s" % ex, file=sys.stderr)
        return 2
    report["local"]["file"] = args.local
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(format_human(report))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
