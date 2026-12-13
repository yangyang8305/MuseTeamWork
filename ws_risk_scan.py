#!/usr/bin/env python3
"""ws_risk_scan.py — 共享工作区可执行与脚本文件风险清单巡检（只读）。

任务 #1058。扫共享区文件清单，按扩展名分类列清单，不删不改、不执行
清单里的任何文件。

分类（先剥一层尾缀 .b64——共享区交付惯例是 foo.py.b64，剥层后按
真实类型归类；只剥一层，foo.py.b64.b64 仍是 other）：
  script     .sh .py .mjs .js
  executable .exe .bin
  archive    .zip .tar .gz .tgz（.tar.gz 按 .gz 命中 archive）
  other      其余（含无扩展名、.md、.html、.png 等）

输出：每类计数与总字节、最大 10 个脚本类文件（路径/字节/更新时间）。
--json 输出同字段机器可读。

取清单方式：
  --from-json <文件>  离线模式：读清单 JSON（{"files":[{path,bytes,
                      updatedAt,...}]} 或裸数组），便于测试与复算。
  缺省在线模式：经中转 workspace_list_files 取清单；凭证只从脚本
  同目录候选文件读（bus-key.txt / worker-token.txt，总管侧退回
  chovy-agent-token.txt 候选且 agent 随之对齐为 chovy，及
  workspace/muse-fleet/、~/workspace/muse-fleet/ 下同名文件），
  绝不打印、不写进输出。--source fleet 时改走 fleet-ws GET /files
  （x-fleet-token 从同目录候选 fleet-ws-token.txt / ~/fleet-ws-token.txt 读）。

退出码：0 正常；1 清单读不到（文件缺失/坏 JSON/形状不对/在线取回失败）；
2 参数错；3 --fail-on-script 且存在脚本类文件。
"""
import argparse
import json
import os
import sys
import urllib.request

CATEGORIES = ("script", "executable", "archive", "other")
EXT_CATEGORY = {
    ".sh": "script", ".py": "script", ".mjs": "script", ".js": "script",
    ".exe": "executable", ".bin": "executable",
    ".zip": "archive", ".tar": "archive", ".gz": "archive", ".tgz": "archive",
}
RELAY_BASE = "http://100.126.115.63:8377"
FLEET_BASE = "http://100.126.115.63:8378"


def category(path):
    """按扩展名分类；剥一层 .b64 尾缀后取扩展名（大小写不敏感）。"""
    name = str(path).rsplit("/", 1)[-1].lower()
    if name.endswith(".b64"):
        name = name[:-4]
    dot = name.rfind(".")
    if dot <= 0:  # 无扩展名或点文件（如 .gitignore）
        return "other"
    return EXT_CATEGORY.get(name[dot:], "other")


def normalize(data):
    """清单 JSON -> [{path, bytes, updatedAt}]；形状不对抛 ValueError。"""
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
        out.append({"path": str(f["path"]), "bytes": size,
                    "updatedAt": f.get("updatedAt")})
    return out


def scan(files):
    groups = {c: {"count": 0, "bytes": 0} for c in CATEGORIES}
    scripts = []
    for f in files:
        cat = category(f["path"])
        groups[cat]["count"] += 1
        groups[cat]["bytes"] += f["bytes"]
        if cat == "script":
            scripts.append(f)
    scripts.sort(key=lambda f: (-f["bytes"], f["path"]))
    return {
        "total": {"count": len(files),
                  "bytes": sum(f["bytes"] for f in files)},
        "categories": groups,
        "top_scripts": [{"path": f["path"], "bytes": f["bytes"],
                         "updatedAt": f["updatedAt"]}
                        for f in scripts[:10]],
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
    _host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
    proxy = "http://%s:3130" % _host if _host else None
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


def _token_and_agent():
    """worker 候选优先（agent=worker-01）；只有 chovy 候选时 agent 对齐
    为 chovy。FLEET_BUS_AGENT 显式设置时以其为准。"""
    for name, agent in (("worker-token.txt", "worker-01"),
                        ("chovy-agent-token.txt", "chovy")):
        value = _read_first(_cred_candidates(name))
        if value:
            return value, os.environ.get("FLEET_BUS_AGENT") or agent
    return None, os.environ.get("FLEET_BUS_AGENT") or "worker-01"


def fetch_relay():
    key = _read_first(_cred_candidates("bus-key.txt"))
    token, agent = _token_and_agent()
    if not key or not token:
        raise ValueError(
            "中转凭证文件未找到（bus-key.txt/worker-token.txt/"
            "chovy-agent-token.txt）")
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
    lines = ["共享区风险清单巡检（只读）",
             "总计：%d 个文件，%d 字节" % (result["total"]["count"],
                                          result["total"]["bytes"])]
    for cat in CATEGORIES:
        g = result["categories"][cat]
        lines.append("%-10s %6d 个  %12d 字节" % (cat, g["count"], g["bytes"]))
    lines.append("最大 10 个脚本类文件：")
    if result["top_scripts"]:
        for f in result["top_scripts"]:
            lines.append("  %10d  %s  %s" % (f["bytes"], f["updatedAt"] or "-",
                                             f["path"]))
    else:
        lines.append("  （无脚本类文件）")
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="共享区可执行与脚本文件风险清单巡检（只读）")
    parser.add_argument("--from-json", metavar="文件",
                        help="离线模式：从清单 JSON 文件读")
    parser.add_argument("--source", choices=("relay", "fleet"),
                        default="relay", help="在线取清单来源（缺省 relay）")
    parser.add_argument("--json", action="store_true",
                        help="机器可读 JSON 输出")
    parser.add_argument("--fail-on-script", action="store_true",
                        help="存在脚本类文件时退出 3")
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
        print("清单读不到：%s" % e, file=sys.stderr)
        return 1

    result = scan(files)
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=1))
    else:
        print(render_text(result))
    if args.fail_on_script and result["categories"]["script"]["count"]:
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
