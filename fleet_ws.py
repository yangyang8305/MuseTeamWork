#!/usr/bin/env python3
"""fleet_ws.py — 成员侧 fleet-ws 读写小工具（只用 Python 标准库）。

fleet-ws 是 A7A 上的共享工作区 HTTP 服务（默认 http://100.126.115.63:8378），
与 GhostBus 中转共享区（MCP workspace）是两个不同的存储，不要混淆：
  fleet-ws：      GET /list?dir= 列目录、GET /files/<路径> 读、PUT /files/<路径> 写、
                  DELETE /files/<路径> 删，请求头 x-fleet-token。
  中转共享区：    走 GhostBus MCP workspace_* 工具，与 fleet-ws 无关。

令牌从成员本机接入时存下的共享工作区令牌文件读（默认
~/workspace/muse-fleet/fleet-ws-token.txt，可用 --token-file 或环境变量
FLEET_WS_TOKEN_FILE 指定），只读不回传：令牌值不打印、不写入任何输出、
不出现在报错里。服务地址可用 --base-url 或环境变量 FLEET_WS_BASE_URL
覆盖（测试时指向本地桩服务）。

用法：
  fleet_ws.py list [--dir DIR] [--fallback-bus] [--base-url URL] [--token-file PATH]
  fleet_ws.py get <路径> [--out 本地文件] [--sha256 期望值] [--fallback-bus]
                  [--base-url URL] [--token-file PATH]
  fleet_ws.py put <路径> <本地文件> [--no-verify]
                  [--base-url URL] [--token-file PATH]
  fleet_ws.py delete <路径> [--base-url URL] [--token-file PATH]
  fleet_ws.py --help

  --fallback-bus（只对 get / list 有效）：fleet-ws 拿不到时走第二路——
  GhostBus 中转 MCP workspace_get_file / workspace_list_files 读同一路径
  （POST /mcp，经 3130 代理，x-bus-key + x-agent-token；凭证默认回落
  本仓库脚本旁的 relay-key.txt 与 chovy-agent-token.txt，任务 #830；
  可用环境变量 FLEET_BUS_KEY_FILE / FLEET_BUS_TOKEN_FILE、
  FLEET_BUS_BASE_URL 覆盖，显式变量优先；凭证文件缺失时明确报错）。
  get 只在 fleet-ws 返回 404 时才走中转，
  list 在 fleet-ws 失败时走中转；默认不走中转，--fallback-bus 下
  fleet-ws 成功时不调中转。取回成功后在 stderr 注明 "source: bus"，
  bytes/sha256 行照常打印；--sha256 核对在 fallback 路径同样生效。
  其中 .b64 结尾的文件在两路都先 base64 解码再写盘与打印；
  解码失败明确报错退出，不写坏文件。
  --sha256 口径（任务 #703 统一）：两路统一核对写盘/输出的字节
  （fallback 路 .b64 文件即解码后字节，与 fleet-ws 路一致）；
  失配报错同时打印解码后 sha 与原文（base64 文本）sha，以便对照
  你手里拿的是哪一个。注意 fleet_file.py get 的 --sha256 口径与此
  不同（它核对所存 .b64 文本的 sha），两工具不要混用同一期望值。
  两路都取不到时报错退出非零码；令牌值绝不打印、不出现在报错与输出里。

行为：
  list  把服务端返回的目录清单原文打印到 stdout。
  get   把文件字节写到 stdout（或 --out 指定文件），并在 stderr 打印
        "bytes: N sha256: <hex>"；--sha256 给定期望值时逐字核对写盘/
        输出的字节（.b64 文件即解码后字节），不一致报错
        退出 1（.b64 文件失配时报错同时给出解码后 sha
        与原文 base64 文本 sha）。
  put   把本地文件 PUT 到 fleet-ws，默认随即 GET 读回逐字节核对
        （--no-verify 跳过读回核对），并在 stderr 打印
        "bytes: N sha256: <hex>"；读回不一致时延迟重试再判
        （任务 #738：3 次、间隔 2/5/10 秒），重试后仍不一致
        报错退出 1。
  delete  删 fleet-ws 指定文件：先 GET 取字节数（不存在时报
        "delete <路径>: no such file (HTTP 404)" 退出 1），再 DELETE；
        成功在 stderr 打印 "deleted <路径> (<N> bytes)"。
        只删指定文件，不动其他文件；不接受 --fallback-bus。
  任何失败（令牌文件缺失、连接失败、服务端非 2xx、核对不一致）都打印
  明确错误到 stderr 并退出非零码，不静默成功。
"""
import base64
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_BASE_URL = "http://100.126.115.63:8378"
DEFAULT_TOKEN_FILE = os.path.expanduser(
    "~/workspace/muse-fleet/fleet-ws-token.txt")
DEFAULT_BUS_BASE_URL = "http://100.126.115.63:8377"
# 任务 #830：--fallback-bus 默认凭证回落本仓库脚本旁的 relay-key.txt 与
# chovy-agent-token.txt（本仓库无 worker-token.txt 此名）；显式环境变量
# FLEET_BUS_KEY_FILE / FLEET_BUS_TOKEN_FILE 仍优先；文件缺失时
# read_bus_credentials 明确报错，不静默用错。
HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_BUS_KEY_FILE = os.path.join(HERE, "relay-key.txt")
DEFAULT_BUS_TOKEN_FILE = os.path.join(HERE, "chovy-agent-token.txt")

# put 读回核对延迟重试（任务 #738）：fleet-ws 写落地有延迟，put 覆盖
# 同名文件后立即 GET 可能仍读到旧版（如 19:49 轮复放 run_tests-v733.py.b64
# 后立即读回为旧 sha dd8ec727…，数秒后重读才为新 sha 1b5c2fd1…）。
# 核对失败时按 PUT_VERIFY_DELAYS 延迟重试 PUT_VERIFY_RETRIES 次再判，
# 不要一次读回就报旧版。重试只针对内容失配；PUT 本身连接失败仍按
# 现有报错路径走，不吞成核对失败；核对 GET 本身报错同样直接抛出。
PUT_VERIFY_RETRIES = 3
PUT_VERIFY_DELAYS = (2, 5, 10)  # 秒，与重试次数一一对应


class FleetWsError(Exception):
    """fleet-ws 操作失败：消息里绝不含令牌值。"""

    def __init__(self, message, status=None):
        super().__init__(message)
        self.status = status  # 已知的 HTTP 状态码（如 404），未知时为 None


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
    # 3130 组网口不需 egress 凭证：只取 host，不带 userinfo（urllib 会把
    # userinfo 转成 Proxy-Authorization 头；凭证轮换过期后请求会被拒，
    # 2026-12-09 22:49 轮定位；无凭证的请求始终通过）。
    _host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
    proxy = "http://%s:3130" % _host if _host else None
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
                (" — " + detail) if detail else ""),
            status=ex.code)
    except urllib.error.URLError as ex:
        raise FleetWsError(
            "%s %s failed: cannot reach fleet-ws at %s (%s)" % (
                method, url_path, base_url, ex.reason))


def cmd_list(opener, base_url, token, directory, fallback_bus=False):
    try:
        _, body = request(opener, base_url, token, "GET",
                          "/list?" + urllib.parse.urlencode(
                              {"dir": directory}))
    except FleetWsError:
        if not fallback_bus:
            raise
        files = bus_list_files(directory)
        sys.stdout.write(json.dumps(files, ensure_ascii=False))
        sys.stdout.write("\n")
        print("source: bus", file=sys.stderr)
        return 0
    sys.stdout.write(body.decode("utf-8", "replace"))
    if not body.endswith(b"\n"):
        sys.stdout.write("\n")
    return 0


def _bus_config():
    """中转 MCP 配置：地址与凭证文件（环境变量可覆盖）。只在
    --fallback-bus 实际要走中转时才读凭证文件。"""
    base_url = (os.environ.get("FLEET_BUS_BASE_URL")
                or DEFAULT_BUS_BASE_URL)
    key_file = (os.environ.get("FLEET_BUS_KEY_FILE")
                or DEFAULT_BUS_KEY_FILE)
    token_file = (os.environ.get("FLEET_BUS_TOKEN_FILE")
                  or DEFAULT_BUS_TOKEN_FILE)
    return base_url, key_file, token_file


def read_bus_credentials(key_file, token_file):
    """读中转凭证：工作区密钥与个人 token。失败报错，消息里不含凭证值。"""
    try:
        with open(key_file, "r", encoding="utf-8") as f:
            key = f.read().strip()
    except OSError as ex:
        raise FleetWsError(
            "bus key file not found or unreadable: %s (%s); "
            "expected the workspace key saved when joining "
            "(ask chovy to re-issue it)" % (key_file, ex.strerror or ex))
    try:
        with open(token_file, "r", encoding="utf-8") as f:
            token = f.read().strip()
    except OSError as ex:
        raise FleetWsError(
            "bus token file not found or unreadable: %s (%s); "
            "expected the agent token saved when joining "
            "(ask chovy to re-issue it)" % (token_file, ex.strerror or ex))
    if not key:
        raise FleetWsError("bus key file is empty: %s" % key_file)
    if not token:
        raise FleetWsError("bus token file is empty: %s" % token_file)
    return key, token


def bus_mcp(name, args, base_url=None, key=None, token=None, timeout=30):
    """调一次 GhostBus MCP 工具（复用 fleet_state.py / fleet_send.py 的
    调用方式：JSON-RPC tools/call，x-bus-key + x-agent-token，
    经 3130 代理）。返回解析后的结果 dict；失败抛 FleetWsError，
    消息里绝不含凭证值、也不回显请求参数。"""
    if base_url is None or key is None or token is None:
        cfg_base, key_file, token_file = _bus_config()
        base_url = base_url or cfg_base
        if key is None or token is None:
            cfg_key, cfg_token = read_bus_credentials(key_file, token_file)
            key = key or cfg_key
            token = token or cfg_token
    args = dict(args or {})
    args.setdefault("token", token)
    body = json.dumps({
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": {"name": name, "arguments": args},
    }).encode()
    req = urllib.request.Request(
        base_url.rstrip("/") + "/mcp", data=body,
        headers={"Content-Type": "application/json",
                 "Accept": "application/json, text/event-stream",
                 "x-bus-key": key, "x-agent-token": token})
    opener = build_opener(base_url)
    try:
        with opener.open(req, timeout=timeout) as resp:
            payload = json.loads(resp.read().decode())
    except urllib.error.HTTPError as ex:
        raise FleetWsError(
            "bus %s failed: HTTP %s %s" % (name, ex.code, ex.reason),
            status=ex.code)
    except urllib.error.URLError as ex:
        raise FleetWsError(
            "bus %s failed: cannot reach GhostBus at %s (%s)"
            % (name, base_url, ex.reason))
    except ValueError:
        raise FleetWsError("bus %s failed: bad response" % name)
    if isinstance(payload, dict) and payload.get("error"):
        raise FleetWsError("bus %s failed: %s"
                           % (name, payload["error"].get("message", "error")))
    try:
        text = payload["result"]["content"][0]["text"]
    except (KeyError, TypeError, IndexError):
        raise FleetWsError("bus %s failed: bad response" % name)
    if isinstance(text, str) and text.startswith("Error:"):
        raise FleetWsError("bus %s failed: %s" % (name, text[len("Error:"):].strip()))
    try:
        return json.loads(text)
    except ValueError:
        raise FleetWsError("bus %s failed: bad response" % name)


def bus_get_file(path):
    """经中转 workspace_get_file 读同一路径，返回文件字节。"""
    data = bus_mcp("workspace_get_file", {"path": path})
    if not isinstance(data, dict):
        raise FleetWsError(
            "bus workspace_get_file failed: bad response for %s" % path)
    if "text" in data:
        return data["text"].encode("utf-8")
    if "base64" in data:
        try:
            return base64.b64decode(data["base64"])
        except ValueError:
            raise FleetWsError(
                "bus workspace_get_file failed: bad response for %s" % path)
    if "content" in data:
        content = data["content"]
        if isinstance(content, bytes):
            return content
        if isinstance(content, str):
            return content.encode("utf-8")
    raise FleetWsError(
        "bus workspace_get_file failed: bad response for %s" % path)


def bus_list_files(directory):
    """经中转 workspace_list_files 列目录，返回文件条目列表。
    中转侧不认 dir 参数时，本机按目录前缀过滤。"""
    data = bus_mcp("workspace_list_files", {})
    if not isinstance(data, dict) or not isinstance(
            data.get("files"), list):
        raise FleetWsError("bus workspace_list_files failed: bad response")
    files = data["files"]
    if directory:
        prefix = directory.strip("/") + "/"
        files = [f for f in files
                 if isinstance(f, dict)
                 and str(f.get("path", "")).startswith(prefix)]
    return files


def _decode_b64(path, body, source):
    """解码 .b64 文件体：返回 (解码后字节, 原文 base64 文本的 sha256)。

    两路共用（任务 #703 定口径，#728 扩到 fleet-ws 路）：--sha256
    统一核对解码后字节；失配报错里同时打印解码后 sha 与原文 sha。
    解码失败明确报错，不写坏文件。
    """
    raw_sha = hashlib.sha256(body).hexdigest()
    try:
        return (base64.b64decode(b"".join(body.split()), validate=True),
                raw_sha)
    except ValueError:
        raise FleetWsError(
            "get %s: %s returned invalid base64 "
            "for .b64 file; refusing to write a bad file"
            % (path, source))


def cmd_get(opener, base_url, token, path, out, expected_sha256,
            fallback_bus=False):
    raw_sha = None  # .b64：解码前原文（base64 文本）的 sha256
    try:
        _, body = request(opener, base_url, token, "GET",
                          "/files/" + _quote_path(path))
        if path.endswith(".b64"):
            # 口径（任务 #703，方案 a；#728 扩到 fleet-ws 路）：
            # --sha256 统一核对解码后字节；同时记下原文 sha，
            # 失配报错里一并打印以便对照。
            body, raw_sha = _decode_b64(path, body, "fleet-ws")
    except FleetWsError as ex:
        if not fallback_bus or ex.status != 404:
            raise
        body = bus_get_file(path)
        if path.endswith(".b64"):
            body, raw_sha = _decode_b64(path, body, "fallback bus")
        print("source: bus", file=sys.stderr)
    sha = hashlib.sha256(body).hexdigest()
    if expected_sha256 is not None and sha != expected_sha256.lower():
        if raw_sha is not None and raw_sha != sha:
            raise FleetWsError(
                "get %s: sha256 mismatch: got %s (decoded bytes), "
                "raw .b64 text sha256 %s, expected %s"
                % (path, sha, raw_sha, expected_sha256))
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
        # 读回核对带延迟重试（任务 #738）：写落地延迟时首次读回可能
        # 是旧版；内容失配时按 PUT_VERIFY_DELAYS 睡眠后重读，最多
        # PUT_VERIFY_RETRIES 次，仍失配才报错。核对 GET 本身报错
        # （连接失败、非 2xx）直接抛出，不当作失配重试。
        back = None
        for attempt in range(PUT_VERIFY_RETRIES + 1):
            _, back = request(opener, base_url, token, "GET",
                              "/files/" + _quote_path(path))
            if back == data:
                break
            if attempt < PUT_VERIFY_RETRIES:
                time.sleep(PUT_VERIFY_DELAYS[attempt])
        if back != data:
            raise FleetWsError(
                "put %s: readback mismatch: wrote %d bytes "
                "(sha256 %s), read back %d bytes (sha256 %s)"
                % (path, len(data), sha, len(back),
                   hashlib.sha256(back).hexdigest()))
    print("bytes: %d sha256: %s" % (len(data), sha), file=sys.stderr)
    return 0


def cmd_delete(opener, base_url, token, path):
    """删 fleet-ws 指定文件（任务 #758）。

    先 GET 取服务端所存字节数（口径与 put 的 "bytes: N" 一致，
    即文件本身的字节；.b64 文件不解码）。文件不存在时 GET 报 404，
    转为明确的 delete 报错退出 1，不发 DELETE。再 DELETE，
    成功在 stderr 打印 "deleted <路径> (<N> bytes)"。
    """
    try:
        _, body = request(opener, base_url, token, "GET",
                          "/files/" + _quote_path(path))
    except FleetWsError as ex:
        if ex.status == 404:
            raise FleetWsError("delete %s: no such file (HTTP 404)" % path)
        raise
    size = len(body)
    status, _ = request(opener, base_url, token, "DELETE",
                        "/files/" + _quote_path(path))
    if status not in (200, 201, 204):
        raise FleetWsError("delete %s: unexpected HTTP status %s"
                           % (path, status))
    print("deleted %s (%d bytes)" % (path, size), file=sys.stderr)
    return 0


USAGE = __doc__.split("用法：", 1)[1].strip().split("\n\n行为：", 1)[0]


def _parse(argv):
    """极简参数解析：返回 (command, opts dict, positionals)。"""
    if not argv or argv[0] in ("-h", "--help", "help"):
        print("用法：" + USAGE)
        return None, {}, []
    cmd = argv[0]
    if cmd not in ("list", "get", "put", "delete"):
        raise FleetWsError("unknown command %r (want list/get/put/delete); "
                           "run with --help" % cmd)
    opts = {"dir": "", "out": None, "sha256": None, "no-verify": False,
            "base-url": None, "token-file": None, "fallback-bus": False}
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
        elif a == "--fallback-bus":
            opts["fallback-bus"] = True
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
            return cmd_list(opener, base_url, token, opts["dir"],
                            fallback_bus=opts["fallback-bus"])
        if cmd == "get":
            if len(pos) != 1:
                raise FleetWsError("get needs exactly one <path>")
            return cmd_get(opener, base_url, token, pos[0],
                           opts["out"], opts["sha256"],
                           fallback_bus=opts["fallback-bus"])
        if cmd == "put":
            if opts["fallback-bus"]:
                raise FleetWsError(
                    "--fallback-bus is only for get/list")
            if len(pos) != 2:
                raise FleetWsError("put needs <path> and <local file>")
            return cmd_put(opener, base_url, token, pos[0], pos[1],
                           not opts["no-verify"])
        if cmd == "delete":
            if opts["fallback-bus"]:
                raise FleetWsError(
                    "--fallback-bus is only for get/list")
            if len(pos) != 1:
                raise FleetWsError("delete needs exactly one <path>")
            return cmd_delete(opener, base_url, token, pos[0])
    except FleetWsError as ex:
        print("fleet_ws: error: %s" % ex, file=sys.stderr)
        return 1
    except BrokenPipeError:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
