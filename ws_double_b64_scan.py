#!/usr/bin/env python3
"""ws_double_b64_scan.py — 共享区双重编码文件巡检（只读）。

任务 #1070。扫共享区文件清单，找出疑似被 base64 编码了两次的文件，
只报告、不删不改。

判定（任一命中即列入）：
  1. double_suffix：路径以 .b64.b64 结尾（大小写不敏感）。
  2. double_encoded_content：路径以 .b64 结尾（非 .b64.b64），且清单
     条目带 content/text 时，内容是单行合法 base64、解码后仍是单行
     合法 base64。清单无内容时不判此类，该条目标 content_checked=false。

输出：命中计数、命中总字节、最大 10 件命中（字节降序、同字节按路径
升序）、清单总件数与总字节。--json 输出同字段机器可读。

取清单方式（与 ws_risk_scan.py 同口径）：
  --from-json <文件>  离线模式：读清单 JSON
                      （{"files":[{path,bytes,updatedAt,...}]} 或裸数组）。
  缺省在线模式：经中转 workspace_list_files 取清单；凭证只从脚本同
  目录候选文件读（bus-key.txt / worker-token.txt，及
  workspace/muse-fleet/、~/workspace/muse-fleet/ 下同名文件），
  绝不打印、不写进输出。--source fleet 时改走 fleet-ws GET /files
  （x-fleet-token 从同目录候选 fleet-ws-token.txt / ~/fleet-ws-token.txt 读）。

退出码：0 正常（--fail-on-hit 且无命中也是 0）；2 坏输入（文件缺失/
坏 JSON/形状不对/在线取回失败/参数错）；3 --fail-on-hit 且有命中。
"""
import argparse
import base64
import binascii
import json
import os
import re
import sys
import urllib.request

RELAY_BASE = "http://100.126.115.63:8377"
FLEET_BASE = "http://100.126.115.63:8378"
_B64_RE = re.compile(r"^[A-Za-z0-9+/]+={0,2}$")


def is_single_line_b64(text):
    """单行合法 base64：去首尾空白后无内部空白、字符集合法、长度为
    4 的倍数、填充正确且可严格解码。"""
    if not isinstance(text, str):
        return False
    s = text.strip()
    if not s or len(s) % 4 != 0 or not _B64_RE.match(s):
        return False
    try:
        base64.b64decode(s, validate=True)
    except (binascii.Error, ValueError):
        return False
    return True


def is_double_encoded_content(text):
    """内容单行合法 base64 且解码后仍单行合法 base64。"""
    if not is_single_line_b64(text):
        return False
    try:
        inner = base64.b64decode(text.strip(), validate=True).decode("utf-8")
    except (binascii.Error, ValueError, UnicodeDecodeError):
        return False
    return is_single_line_b64(inner)


def normalize(data):
    """清单 JSON -> [{path, bytes, updatedAt, content}]；形状不对抛 ValueError。"""
    files = data.get("files") if isinstance(data, dict) else data
    if not isinstance(files, list):
        raise ValueError("清单缺少 files 数组")
    out = []
    for f in files:
        if not isinstance(f, dict) or "path" not in f:
            raise ValueError("清单条目缺少 path")
        try:
            size = int(f.get("bytes") or 0)
        except (TypeError, ValueError):
            raise ValueError("清单条目 bytes 非数字: %s" % f.get("path"))
        content = f.get("content", f.get("text"))
        out.append({"path": str(f["path"]), "bytes": size,
                    "updatedAt": f.get("updatedAt"),
                    "content": content if isinstance(content, str) else None})
    return out


def classify(entry):
    """返回 (reason 或 None, content_checked)。"""
    name = entry["path"].lower()
    content = entry.get("content")
    checked = content is not None
    if name.endswith(".b64.b64"):
        return "double_suffix", checked
    if name.endswith(".b64") and checked and is_double_encoded_content(content):
        return "double_encoded_content", True
    return None, checked


def scan(files):
    hits = []
    for f in files:
        reason, checked = classify(f)
        if reason:
            hits.append({"path": f["path"], "bytes": f["bytes"],
                         "updatedAt": f["updatedAt"], "reason": reason,
                         "content_checked": checked})
    hits.sort(key=lambda h: (-h["bytes"], h["path"]))
    return {
        "total_files": len(files),
        "total_bytes": sum(f["bytes"] for f in files),
        "hit_count": len(hits),
        "hit_bytes": sum(h["bytes"] for h in hits),
        "hits": hits[:10],
        "hits_truncated": len(hits) > 10,
    }


def _read_first(candidates):
    for p in candidates:
        try:
            with open(p, encoding="utf-8") as fh:
                value = fh.read().strip()
            if value:
                return value
        except OSError:
            continue
    return None


def _opener():
    hp = os.environ.get("HTTPS_PROXY", "")
    host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
    proxy = "http://%s:3130" % host if host else None
    return urllib.request.build_opener(
        urllib.request.ProxyHandler(
            {"http": proxy, "https": proxy} if proxy else {}))


def _cred_candidates(name):
    here = os.path.dirname(os.path.abspath(__file__))
    home = os.path.expanduser("~")
    return [os.path.join(here, name),
            os.path.join(here, "workspace", "muse-fleet", name),
            os.path.join(home, "workspace", "muse-fleet", name),
            os.path.join(home, name)]


def fetch_relay():
    key = _read_first(_cred_candidates("bus-key.txt") + _cred_candidates("relay-key.txt"))
    token = _read_first(_cred_candidates("worker-token.txt"))
    agent = "worker-01"
    if not token:
        token = _read_first(_cred_candidates("chovy-agent-token.txt"))
        agent = os.environ.get("FLEET_AGENT", "chovy")
    if not key or not token:
        raise ValueError("中转凭证文件未找到（bus-key.txt/worker-token.txt）")
    body = json.dumps({
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": {"name": "workspace_list_files",
                   "arguments": {"agent": agent, "token": token}},
    }).encode()
    req = urllib.request.Request(
        RELAY_BASE + "/mcp", data=body, headers={
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "x-bus-key": key, "x-agent-token": token})
    with _opener().open(req, timeout=90) as resp:
        data = json.loads(resp.read().decode())
    text = data["result"]["content"][0]["text"]
    if data["result"].get("isError"):
        raise ValueError("workspace_list_files 返回错误")
    return json.loads(text)


def fetch_fleet():
    token = _read_first(_cred_candidates("fleet-ws-token.txt"))
    if not token:
        raise ValueError("fleet-ws 凭证文件未找到（fleet-ws-token.txt）")
    req = urllib.request.Request(FLEET_BASE + "/files",
                                 headers={"x-fleet-token": token})
    with _opener().open(req, timeout=90) as resp:
        return json.loads(resp.read().decode())


def render_text(result):
    lines = ["共享区双重编码文件巡检（只读）",
             "清单总计：%d 个文件，%d 字节" % (result["total_files"],
                                                result["total_bytes"]),
             "命中：%d 个，%d 字节" % (result["hit_count"],
                                        result["hit_bytes"]),
             "最大 10 件命中："]
    if result["hits"]:
        for h in result["hits"]:
            lines.append("  %10d  %s  %s  content_checked=%s  %s" % (
                h["bytes"], h["updatedAt"] or "-", h["reason"],
                str(h["content_checked"]).lower(), h["path"]))
        if result["hits_truncated"]:
            lines.append("  （其余 %d 件未列出）"
                         % (result["hit_count"] - len(result["hits"])))
    else:
        lines.append("  （无命中）")
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="共享区双重编码文件巡检（只读）")
    parser.add_argument("--from-json", metavar="文件",
                        help="离线模式：从清单 JSON 文件读")
    parser.add_argument("--source", choices=("relay", "fleet"),
                        default="relay", help="在线取清单来源（缺省 relay）")
    parser.add_argument("--json", action="store_true",
                        help="机器可读 JSON 输出")
    parser.add_argument("--fail-on-hit", action="store_true",
                        help="有命中时退出 3，无命中退出 0")
    args = parser.parse_args(argv)  # 参数错 argparse 自动退出 2

    try:
        if args.from_json:
            with open(args.from_json, encoding="utf-8") as fh:
                data = json.load(fh)
        elif args.source == "fleet":
            data = fetch_fleet()
        else:
            data = fetch_relay()
        files = normalize(data)
    except (OSError, ValueError, KeyError, TypeError) as e:
        print("坏输入：%s" % e, file=sys.stderr)
        return 2

    result = scan(files)
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=1))
    else:
        print(render_text(result))
    if args.fail_on_hit and result["hit_count"]:
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
