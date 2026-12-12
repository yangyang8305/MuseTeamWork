#!/usr/bin/env python3
"""共享区现行基线双路新鲜度巡检（只读，#1055）。

分别从 fleet-ws 与中转 workspace 两路取回共享区基线（.b64），解码后
算 sha256 与本地文件比对，逐路输出一致/不一致/缺失/取回失败。

用法（仓库根）:
    python3 baseline_freshness_check.py [本地文件] [--baseline 基线名] [--json]
    本地文件缺省 console/console.html；基线名缺省 console-v153.html.b64。

退出码: 两路都一致 0；任一路不一致/缺失/取回失败 1；
        参数错或本地文件缺失 2。

只读: 不写共享区、不改本地文件。凭证只从既有文件读取，绝不打印:
    fleet-ws token  ~/fleet-ws-token.txt        (env FLEET_WS_TOKEN_FILE 可改)
    中转 agent token ~/workspace/muse-fleet/worker-token.txt (env GHOSTBUS_TOKEN_FILE)
    中转 bus key    ~/workspace/muse-fleet/bus-key.txt       (env GHOSTBUS_KEY_FILE)
    中转 agent 名    worker-01                  (env GHOSTBUS_AGENT)

测试注入（离线样本，不碰真实共享区）:
    --fleet-file PATH   用本地文件内容代替 fleet-ws 取回的基线 .b64 文本
    --relay-file PATH   用本地文件内容代替中转取回的基线 .b64 文本
    注入文件不存在即判该路「缺失」。
"""
import argparse
import base64
import binascii
import hashlib
import json
import os
import sys
import urllib.error
import urllib.request

FLEET_BASE = os.environ.get("FLEET_WS_BASE", "http://100.126.115.63:8378")
RELAY_BASE = os.environ.get("GHOSTBUS_BASE", "http://100.126.115.63:8377")

STATUS_ZH = {"match": "一致", "mismatch": "不一致",
             "missing": "缺失", "error": "取回失败"}


def opener():
    hp = os.environ.get("HTTPS_PROXY", "")
    _host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
    proxy = "http://%s:3130" % _host if _host else None
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({"http": proxy, "https": proxy} if proxy else {}))


def read_secret(path):
    with open(os.path.expanduser(path), encoding="utf-8") as f:
        return f.read().strip()


def secret_default(env_name, candidates):
    """env 优先；否则在脚本同目录与给定候选里找第一个存在的凭证文件。"""
    if os.environ.get(env_name):
        return os.environ[env_name]
    here = os.path.dirname(os.path.abspath(__file__))
    for name in candidates:
        cand = name if os.path.isabs(name) or name.startswith("~") else os.path.join(here, name)
        if os.path.exists(os.path.expanduser(cand)):
            return cand
    return os.path.join(here, candidates[0])


class Missing(Exception):
    pass


def fetch_fleet(baseline):
    """fleet-ws GET /files/<baseline>，返回 .b64 文本；404 抛 Missing。"""
    token = read_secret(secret_default("FLEET_WS_TOKEN_FILE", ["fleet-ws-token.txt", "~/fleet-ws-token.txt"]))
    req = urllib.request.Request(FLEET_BASE + "/files/" + baseline,
                                 headers={"x-fleet-token": token})
    try:
        with opener().open(req, timeout=60) as resp:
            return resp.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise Missing(f"fleet-ws 404: {baseline}")
        raise RuntimeError(f"fleet-ws HTTP {e.code}")


def fetch_relay(baseline):
    """中转 MCP workspace_get_file，返回 .b64 文本；file not found 抛 Missing。"""
    token = read_secret(secret_default("GHOSTBUS_TOKEN_FILE", ["chovy-agent-token.txt", "worker-token.txt", "~/workspace/muse-fleet/worker-token.txt"]))
    key = read_secret(secret_default("GHOSTBUS_KEY_FILE", ["relay-key.txt", "bus-key.txt", "~/workspace/muse-fleet/bus-key.txt"]))
    agent = os.environ.get("GHOSTBUS_AGENT", "chovy" if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), "chovy-agent-token.txt")) and not os.environ.get("GHOSTBUS_TOKEN_FILE") else "worker-01")
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": "workspace_get_file",
                                  "arguments": {"agent": agent, "path": baseline,
                                                "token": token}}}).encode()
    req = urllib.request.Request(RELAY_BASE + "/mcp", data=body, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": key, "x-agent-token": token})
    with opener().open(req, timeout=90) as resp:
        d = json.loads(resp.read().decode())
    txt = d["result"]["content"][0]["text"]
    if d["result"].get("isError"):
        if "not found" in txt.lower() or "不存在" in txt:
            raise Missing(f"中转 file not found: {baseline}")
        raise RuntimeError(f"中转 workspace_get_file 出错: {txt[:200]}")
    return json.loads(txt).get("text", "")


def fetch_injected(path):
    if not os.path.exists(path):
        raise Missing(f"注入文件不存在: {path}")
    with open(path, encoding="utf-8") as f:
        return f.read()


def check_source(name, fetch, baseline, local_sha):
    """取回一路基线并判定。fetch(baseline) -> .b64 文本。"""
    result = {"source": name, "status": None, "bytes": None,
              "sha256": None, "detail": ""}
    try:
        text = fetch(baseline)
    except Missing as e:
        result.update(status="missing", detail=str(e))
        return result
    except Exception as e:  # 网络/凭证/服务端等一律取回失败，不打印凭证
        result.update(status="error", detail=f"{type(e).__name__}: {e}"[:300])
        return result
    try:
        data = base64.b64decode("".join(text.split()), validate=True)
    except (binascii.Error, ValueError) as e:
        result.update(status="error", detail=f"base64 解码失败: {e}")
        return result
    sha = hashlib.sha256(data).hexdigest()
    result.update(bytes=len(data), sha256=sha,
                  status="match" if sha == local_sha else "mismatch")
    return result


def main(argv=None):
    ap = argparse.ArgumentParser(
        description="共享区现行基线双路（fleet-ws + 中转）新鲜度巡检，只读")
    ap.add_argument("local", nargs="?", default="console/console.html",
                    help="本地文件路径（缺省 console/console.html）")
    ap.add_argument("--baseline", default="console-v153.html.b64",
                    help="共享区基线名（缺省 console-v153.html.b64）")
    ap.add_argument("--json", action="store_true", help="以 JSON 输出同字段")
    ap.add_argument("--fleet-file", help="测试注入: 本地 .b64 文件代替 fleet-ws 取回")
    ap.add_argument("--relay-file", help="测试注入: 本地 .b64 文件代替中转取回")
    args = ap.parse_args(argv)  # 参数错 argparse 自动退出 2

    if not os.path.isfile(args.local):
        msg = f"本地文件缺失: {args.local}"
        if args.json:
            print(json.dumps({"ok": False, "error": msg,
                              "local": {"path": args.local},
                              "baseline": args.baseline, "sources": []},
                             ensure_ascii=False, indent=2))
        else:
            print(msg, file=sys.stderr)
        return 2

    with open(args.local, "rb") as f:
        local_data = f.read()
    local_sha = hashlib.sha256(local_data).hexdigest()

    fleet_fetch = (lambda _b: fetch_injected(args.fleet_file)) if args.fleet_file \
        else fetch_fleet
    relay_fetch = (lambda _b: fetch_injected(args.relay_file)) if args.relay_file \
        else fetch_relay
    sources = [check_source("fleet-ws", fleet_fetch, args.baseline, local_sha),
               check_source("relay", relay_fetch, args.baseline, local_sha)]
    ok = all(s["status"] == "match" for s in sources)

    if args.json:
        print(json.dumps({
            "ok": ok, "baseline": args.baseline,
            "local": {"path": args.local, "bytes": len(local_data),
                      "sha256": local_sha},
            "sources": sources}, ensure_ascii=False, indent=2))
    else:
        print(f"本地文件: {args.local}（{len(local_data)} 字节 sha256 {local_sha}）")
        print(f"共享区基线: {args.baseline}")
        for s in sources:
            line = f"{s['source']}: {STATUS_ZH[s['status']]}"
            if s["sha256"]:
                line += f"（解码 {s['bytes']} 字节 sha256 {s['sha256']}）"
            if s["detail"]:
                line += f"（{s['detail']}）"
            print(line)
        print("结论: 两路一致" if ok else "结论: 基线不新鲜（见上）")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
