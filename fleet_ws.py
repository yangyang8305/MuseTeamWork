#!/usr/bin/env python3
"""fleet_ws.py — 成员侧 fleet-ws 读写小工具（只用 Python 标准库）。

fleet-ws 是 A7A 上的共享工作区 HTTP 服务（默认 http://100.126.115.63:8378），
与 GhostBus 中转共享区（MCP workspace）是两个不同的存储，不要混淆：
  fleet-ws：      GET /list?dir= 列目录、GET /files/<路径> 读、PUT /files/<路径> 写，
                  请求头 x-fleet-token。
  中转共享区：    走 GhostBus MCP workspace_* 工具，与 fleet-ws 无关。

令牌从成员本机接入时存下的共享工作区令牌文件读（默认
~/workspace/muse-fleet/fleet-ws-token.txt，可用 --token-file 或环境变量
FLEET_WS_TOKEN_FILE 指定），只读不回传：令牌值不打印、不写入任何输出、
不出现在报错里。服务地址可用 --base-url 或环境变量 FLEET_WS_BASE_URL
覆盖（测试时指向本地桩服务）。

用法：
  fleet_ws.py list [--dir DIR] [--base-url URL] [--token-file PATH]
  fleet_ws.py get <路径> [--out 本地文件] [--sha256 期望值]
                  [--base-url URL] [--token-file PATH]
  fleet_ws.py put <路径> <本地文件> [--no-verify]
                  [--base-url URL] [--token-file PATH]
  fleet_ws.py --help

行为：
  list  把服务端返回的目录清单原文打印到 stdout。
  get   把文件字节写到 stdout（或 --out 指定文件），并在 stderr 打印
        "bytes: N sha256: <hex>"；--sha256 给定期望值时逐字核对，
        不一致报错退出 1。
  put   把本地文件 PUT 到 fleet-ws，默认随即 GET 读回逐字节核对
        （--no-verify 跳过读回核对），并在 stderr 打印
        "bytes: N sha256: <hex>"；读回不一致报错退出 1。
  任何失败（令牌文件缺失、连接失败、服务端非 2xx、核对不一致）都打印
  明确错误到 stderr 并退出非零码，不静默成功。
"""
import hashlib
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_BASE_URL = "http://100.126.115.63:8378"
DEFAULT_TOKEN_FILE = os.path.expanduser(
    "~/workspace/muse-fleet/fleet-ws-token.txt")


class FleetWsError(Exception):
    """fleet-ws 操作失败：消息里绝不含令牌值。"""


def read_token(token_file):
    """读令牌文件，返回去空白后的令牌值。文件缺失/为空时报错。"""
    try:
        with open(token_file, "r", encoding="utf-8") as f:
            token = f.read().strip()
    except OSError as ex:
        raise FleetWsError(
            "token file not found or unreadable: %s (%s); "
            "expected the shared-workspace token saved when joining "
            "(ask chovy to re-issue it)" % (token_file, ex.strerror or ex))
    if not token:
        raise FleetWsError(
            "token file is empty: %s; ask chovy to re-issue the token"
            % token_file)
    return token


def build_opener(base_url):
    """建 opener：经隧道代理访问 A7A；本地回环地址不走代理。"""
    host = urllib.parse.urlparse(base_url).hostname or ""
    if host in ("localhost", "127.0.0.1", "::1"):
        return urllib.request.build_opener()
    hp = os.environ.get("HTTPS_PROXY", "")
    proxy = hp.rsplit(":", 1)[0] + ":3130" if hp else None
    return urllib.request.build_opener(
        urllib.request.ProxyHandler(
            {"http": proxy, "https": proxy} if proxy else {}))


def _quote_path(path):
    return "/".join(urllib.parse.quote(seg, safe="")
                    for seg in path.split("/"))


def request(opener, base_url, token, method, url_path, data=None,
            timeout=60):
    """发一次 fleet-ws 请求，返回响应字节；非 2xx 抛 FleetWsError。"""
    url = base_url.rstrip("/") + url_path
    headers = {"x-fleet-token": token}
    if data is not None:
        headers["Content-Type"] = "application/octet-stream"
    req = urllib.request.Request(url, data=data, headers=headers,
                                 method=method)
    try:
        with opener.open(req, timeout=timeout) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as ex:
        try:
            detail = ex.read().decode("utf-8", "replace")[:200]
        except Exception:
            detail = ""
        raise FleetWsError(
            "%s %s failed: HTTP %s %s%s" % (
                method, url_path, ex.code, ex.reason,
                (" — " + detail) if detail else ""))
    except urllib.error.URLError as ex:
        raise FleetWsError(
            "%s %s failed: cannot reach fleet-ws at %s (%s)" % (
                method, url_path, base_url, ex.reason))


def cmd_list(opener, base_url, token, directory):
    query = urllib.parse.urlencode({"dir": directory})
    _, body = request(opener, base_url, token, "GET", "/list?" + query)
    sys.stdout.write(body.decode("utf-8", "replace"))
    if not body.endswith(b"\n"):
        sys.stdout.write("\n")
    return 0


def cmd_get(opener, base_url, token, path, out, expected_sha256):
    _, body = request(opener, base_url, token, "GET",
                      "/files/" + _quote_path(path))
    sha = hashlib.sha256(body).hexdigest()
    if expected_sha256 is not None and sha != expected_sha256.lower():
        raise FleetWsError(
            "get %s: sha256 mismatch: got %s, expected %s"
            % (path, sha, expected_sha256))
    if out:
        with open(out, "wb") as f:
            f.write(body)
    else:
        sys.stdout.buffer.write(body)
        sys.stdout.buffer.flush()
    print("bytes: %d sha256: %s" % (len(body), sha), file=sys.stderr)
    return 0


def cmd_put(opener, base_url, token, path, local_file, verify):
    try:
        with open(local_file, "rb") as f:
            data = f.read()
    except OSError as ex:
        raise FleetWsError("cannot read local file %s (%s)"
                           % (local_file, ex.strerror or ex))
    sha = hashlib.sha256(data).hexdigest()
    status, _ = request(opener, base_url, token, "PUT",
                        "/files/" + _quote_path(path), data=data)
    if status not in (200, 201, 204):
        raise FleetWsError("put %s: unexpected HTTP status %s"
                           % (path, status))
    if verify:
        _, back = request(opener, base_url, token, "GET",
                          "/files/" + _quote_path(path))
        if back != data:
            raise FleetWsError(
                "put %s: readback mismatch: wrote %d bytes "
                "(sha256 %s), read back %d bytes (sha256 %s)"
                % (path, len(data), sha, len(back),
                   hashlib.sha256(back).hexdigest()))
    print("bytes: %d sha256: %s" % (len(data), sha), file=sys.stderr)
    return 0


USAGE = __doc__.split("用法：", 1)[1].strip().split("\n\n行为：", 1)[0]


def _parse(argv):
    """极简参数解析：返回 (command, opts dict, positionals)。"""
    if not argv or argv[0] in ("-h", "--help", "help"):
        print("用法：" + USAGE)
        return None, {}, []
    cmd = argv[0]
    if cmd not in ("list", "get", "put"):
        raise FleetWsError("unknown command %r (want list/get/put); "
                           "run with --help" % cmd)
    opts = {"dir": "", "out": None, "sha256": None, "no-verify": False,
            "base-url": None, "token-file": None}
    pos = []
    i = 1
    while i < len(argv):
        a = argv[i]
        if a == "--dir" and i + 1 < len(argv):
            opts["dir"] = argv[i + 1]
            i += 2
        elif a == "--out" and i + 1 < len(argv):
            opts["out"] = argv[i + 1]
            i += 2
        elif a == "--sha256" and i + 1 < len(argv):
            opts["sha256"] = argv[i + 1]
            i += 2
        elif a == "--base-url" and i + 1 < len(argv):
            opts["base-url"] = argv[i + 1]
            i += 2
        elif a == "--token-file" and i + 1 < len(argv):
            opts["token-file"] = argv[i + 1]
            i += 2
        elif a == "--no-verify":
            opts["no-verify"] = True
            i += 1
        elif a.startswith("-"):
            raise FleetWsError("unknown option %r for %s" % (a, cmd))
        else:
            pos.append(a)
            i += 1
    return cmd, opts, pos


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    try:
        cmd, opts, pos = _parse(argv)
        if cmd is None:
            return 0
        base_url = (opts["base-url"]
                    or os.environ.get("FLEET_WS_BASE_URL")
                    or DEFAULT_BASE_URL)
        token_file = (opts["token-file"]
                      or os.environ.get("FLEET_WS_TOKEN_FILE")
                      or DEFAULT_TOKEN_FILE)
        token = read_token(token_file)
        opener = build_opener(base_url)
        if cmd == "list":
            if pos:
                raise FleetWsError("list takes no path argument")
            return cmd_list(opener, base_url, token, opts["dir"])
        if cmd == "get":
            if len(pos) != 1:
                raise FleetWsError("get needs exactly one <path>")
            return cmd_get(opener, base_url, token, pos[0],
                           opts["out"], opts["sha256"])
        if cmd == "put":
            if len(pos) != 2:
                raise FleetWsError("put needs <path> and <local file>")
            return cmd_put(opener, base_url, token, pos[0], pos[1],
                           not opts["no-verify"])
    except FleetWsError as ex:
        print("fleet_ws: error: %s" % ex, file=sys.stderr)
        return 1
    except BrokenPipeError:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
