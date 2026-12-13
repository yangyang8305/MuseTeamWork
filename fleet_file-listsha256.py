#!/usr/bin/env python3
"""fleet_file.py - 共享区文件取回脚本（带 sha256 核对）。

任务 #394 交付：复用任务 #391 worker-02 的 fleet_file.py（共享区
task-391/fleet_file.py.b64），仅改署名与任务号，逻辑一字未动；
#394 已独立重跑全部 19 项测试（core 8 项 + 端到端 11 项）全部通过，
并对现网中转实测验证，见 task-394/README-394.md。
原脚本来源：#391 时共享区与本机全盘均未找到 fleet_file.py，按任务
描述与舰队既有脚本（fleet_send.py、put384.py）的调用约定复现
get 逻辑；详见 task-391/README-391.md。

用法：
  fleet_file.py list
      列出共享区全部文件：路径、字节数、sha256、最后写入者、更新时间。
  fleet_file.py get <path> [--sha <hex>] [--out <file>]
      取回共享区文件并核对 sha256：
      - 传 --sha 时走原路：直接取文件，与给定 sha 核对。
      - 不传 --sha 时先调 workspace_list_files 取该文件的 sha256，
        再取文件核对；列表里没有该文件或没有 sha256 字段（旧版 core）
        时直接报错退出，不做无核对取回。

配置（密钥只读文件，不打印、不回传）：
  --bus-key-file : 中转 workspace key 文件（默认 $BUS_KEY_FILE 或
                   ./bus-key.txt，也可直接用 $BUS_KEY）
  --token-file   : worker token 文件（默认 $WORKER_TOKEN_FILE 或
                   ./worker-token.txt，总管侧无 worker 令牌时退回
                   ./chovy-agent-token.txt 候选且 agent 随之对齐为
                   chovy；也可直接用 $WORKER_TOKEN。agent 可用
                   $FLEET_BUS_AGENT 覆盖）
  --bus-url      : 中转 MCP 地址（默认 $GHOSTBUS_MCP_URL 或
                   http://100.126.115.63:8377/mcp）
  代理：与舰队其他脚本一致，从 HTTPS_PROXY 取 host、走 3130 端口；
  HTTPS_PROXY 为空时直连。

退出码：0 成功（已核对通过）；1 取回或核对失败；2 用法或配置错误。
核对失败时不写输出文件。
"""
import argparse
import hashlib
import json
import os
import sys
import urllib.error
import urllib.request

DEFAULT_BUS_URL = "http://100.126.115.63:8377/mcp"
AGENT = os.environ.get("FLEET_BUS_AGENT") or "worker-01"


class FleetFileError(Exception):
    """取回失败（含核对失败）：message 直接说明原因。"""


def proxy_opener():
    hp = os.environ.get("HTTPS_PROXY", "")
    _host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
    proxy = "http://%s:3130" % _host if _host else None
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({"http": proxy, "https": proxy}
                                    if proxy else {}))


OPENER = proxy_opener()


def read_secret(value, file_arg, env_file, default_file, env_value, what):
    if value:
        return value.strip()
    if env_value:
        return env_value.strip()
    path = file_arg or env_file or default_file
    try:
        with open(os.path.expanduser(path)) as f:
            return f.read().strip()
    except OSError:
        raise FleetFileError(f"cannot read {what} (tried {path})")


def agent_for_token_file(path):
    """agent 随实际命中的令牌候选对齐；FLEET_BUS_AGENT 显式设置时
    以其为准，chovy 候选对齐 chovy，其余保持 worker-01。"""
    if os.environ.get("FLEET_BUS_AGENT"):
        return os.environ["FLEET_BUS_AGENT"]
    if path and os.path.basename(path) == "chovy-agent-token.txt":
        return "chovy"
    return "worker-01"


def read_token(file_arg=None, env_file=None, env_value=None,
               default_dir="."):
    """读中转令牌并对齐 agent，返回 (token, agent)。

    既有口径不变：$WORKER_TOKEN 值优先，其次 --token-file /
    $WORKER_TOKEN_FILE 显式路径，最后默认候选 worker-token.txt
    优先、总管侧退回 chovy-agent-token.txt；两者都不存在时仍按
    worker 路径报错。"""
    if env_value:
        return env_value.strip(), agent_for_token_file(None)
    explicit = file_arg or env_file
    if explicit:
        return (read_secret(None, explicit, None, None, None,
                            "worker token"),
                agent_for_token_file(explicit))
    worker = os.path.join(default_dir, "worker-token.txt")
    chovy = os.path.join(default_dir, "chovy-agent-token.txt")
    chosen = worker if os.path.exists(os.path.expanduser(worker)) \
        else chovy if os.path.exists(os.path.expanduser(chovy)) \
        else worker
    return (read_secret(None, chosen, None, None, None,
                        "worker token"),
            agent_for_token_file(chosen))


def bus_call(bus_url, bus_key, token, tool, arguments):
    """调一次中转 MCP 工具，返回解开后的 JSON 结果对象。"""
    args = dict(arguments)
    args.setdefault("token", token)
    data = json.dumps({
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": {"name": tool, "arguments": args},
    }).encode()
    req = urllib.request.Request(
        bus_url, data=data,
        headers={"Content-Type": "application/json",
                 "Accept": "application/json, text/event-stream",
                 "x-bus-key": bus_key, "x-agent-token": token})
    try:
        with OPENER.open(req, timeout=60) as r:
            resp = json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        raise FleetFileError(f"{tool} HTTP {e.code}: {e.read()[:300]!r}")
    except Exception as e:
        raise FleetFileError(f"{tool} 失败：{e}")
    if isinstance(resp, dict) and resp.get("error"):
        raise FleetFileError(f"{tool} 返回错误：{resp['error']!r}")
    try:
        result = resp["result"]
        if result.get("isError"):
            text = result["content"][0]["text"]
            raise FleetFileError(f"{tool} 返回错误：{text[:300]}")
        text = result["content"][0]["text"]
    except (KeyError, IndexError, TypeError):
        raise FleetFileError(f"{tool} 返回异常：{resp!r}")
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        raise FleetFileError(f"{tool} 返回非 JSON：{text[:300]!r}")


def sha256_text(text):
    """文件内容（中转存的 text 字符串）的 sha256，与列表字段同一值：
    对 text 的 UTF-8 字节求哈希。"""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def cmd_list(bus_url, bus_key, token):
    out = bus_call(bus_url, bus_key, token, "workspace_list_files", {})
    files = out.get("files") if isinstance(out, dict) else None
    if not isinstance(files, list):
        raise FleetFileError(f"workspace_list_files 返回异常：{out!r}")
    for f in files:
        print(f"{f.get('path')}\t{f.get('bytes')}\t"
              f"{f.get('sha256') or '-'}\t"
              f"{f.get('updatedBy')}\t{f.get('updatedAt')}")
    return 0


def cmd_get(bus_url, bus_key, token, path, sha, out_path):
    if sha is not None:
        # 传 sha 时走原路：直接取文件核对，不查列表。
        expected = sha.lower()
        source = "参数 --sha"
    else:
        # 不传 sha 时先查列表取 sha 再取文件核对。
        out = bus_call(bus_url, bus_key, token,
                       "workspace_list_files", {})
        files = out.get("files") if isinstance(out, dict) else None
        if not isinstance(files, list):
            raise FleetFileError(
                f"workspace_list_files 返回异常：{out!r}")
        entry = next((f for f in files if f.get("path") == path), None)
        if entry is None:
            raise FleetFileError(f"列表中没有该文件：{path}")
        expected = entry.get("sha256")
        if not expected:
            raise FleetFileError(
                f"列表未返回 {path} 的 sha256（中转 core 为旧版，未部署"
                f"列表 sha256 改动）；请升级中转后重试，或用 --sha 显式指定")
        expected = expected.lower()
        source = "workspace_list_files"
    got = bus_call(bus_url, bus_key, token,
                   "workspace_get_file", {"path": path})
    text = got.get("text") if isinstance(got, dict) else None
    if not isinstance(text, str):
        raise FleetFileError(f"workspace_get_file 返回异常：{got!r}")
    actual = sha256_text(text)
    if actual != expected:
        raise FleetFileError(
            f"sha256 核对失败：{path}（期望 {expected}，实际 {actual}）")
    if out_path:
        with open(out_path, "w", encoding="utf-8") as f:
            f.write(text)
        print(f"已取回：{path} -> {out_path} "
              f"({len(text.encode('utf-8'))} 字节，sha256 已核对，来源 {source})")
    else:
        sys.stdout.write(text)
    return 0


def build_parser():
    p = argparse.ArgumentParser(
        description="共享区文件取回脚本（带 sha256 核对，任务 #394）")
    p.add_argument("--bus-url", default=None)
    p.add_argument("--bus-key-file", default=None)
    p.add_argument("--token-file", default=None)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list", help="列出共享区文件（含 sha256）")
    g = sub.add_parser("get", help="取回文件并核对 sha256")
    g.add_argument("path", help="共享区文件路径")
    g.add_argument("--sha", default=None,
                   help="期望的 sha256（传了走原路直接核对；不传先查列表取 sha）")
    g.add_argument("--out", default=None, help="写到本地文件（默认输出到 stdout）")
    return p


def main(argv=None):
    args = build_parser().parse_args(argv)
    bus_url = (args.bus_url or os.environ.get("GHOSTBUS_MCP_URL")
               or DEFAULT_BUS_URL)
    try:
        bus_key = read_secret(None, args.bus_key_file,
                              os.environ.get("BUS_KEY_FILE"), "./bus-key.txt",
                              os.environ.get("BUS_KEY"), "bus key")
        token, agent = read_token(
            args.token_file, os.environ.get("WORKER_TOKEN_FILE"),
            os.environ.get("WORKER_TOKEN"))
        globals()["AGENT"] = agent
    except FleetFileError as e:
        print(f"fleet_file: error: {e}", file=sys.stderr)
        return 2
    try:
        if args.cmd == "list":
            return cmd_list(bus_url, bus_key, token)
        return cmd_get(bus_url, bus_key, token,
                       args.path, args.sha, args.out)
    except FleetFileError as e:
        print(f"fleet_file: error: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
