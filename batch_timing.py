#!/usr/bin/env python3
"""batch_timing.py — 伪测试批大小实测（2026-12-15 23:06 主人令）。

起因：批大小两件改六件是拍脑袋，无依据。机制：从中转任务记录量
每批伪测试任务 createdAt->updatedAt 时长（done 件），分两件批与
六件批（#1667/#1668 样本）统计件数、时长中位数、每件分钟数。
批大小定多少以本脚本输出为据，不许拍脑袋。用法: batch_timing.py
"""
import json
import os
import statistics
import urllib.request
from datetime import datetime

BASE = os.environ.get("FLEET_BUS_BASE", "http://100.126.115.63:8377")
HERE = os.path.dirname(os.path.abspath(__file__))
KEY = open(os.path.join(HERE, "relay-key.txt")).read().strip()
TOK = open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip()
hp = os.environ.get("HTTPS_PROXY", "")
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
PROXY = "http://%s:3130" % _host if _host else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))


def mcp(name, args):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": args}}).encode()
    req = urllib.request.Request(BASE + "/mcp", data=body, headers={
        "content-type": "application/json", "x-bus-key": KEY})
    with OPENER.open(req, timeout=60) as r:
        d = json.loads(r.read().decode())
    return json.loads(d["result"]["content"][0]["text"])


def minutes(t):
    a = datetime.fromisoformat(t["createdAt"].replace("Z", "+00:00"))
    b = datetime.fromisoformat(t["updatedAt"].replace("Z", "+00:00"))
    return (b - a).total_seconds() / 60.0


def main():
    tasks = mcp("bus_list_tasks", {"agent": "chovy", "token": TOK})["tasks"]
    pseudo = [t for t in tasks if ("伪测试" in t["title"] or "pseudo test" in t["title"].lower())]
    six = [t for t in pseudo if "六件" in t["title"]]
    two = [t for t in pseudo if "六件" not in t["title"] and t["status"] == "done"]
    durs = sorted(minutes(t) for t in two)
    print("两件批已完成 %d 批" % len(two))
    if durs:
        print("  时长分钟: 中位数 %.1f  最短 %.1f  最长 %.1f" % (
            statistics.median(durs), durs[0], durs[-1]))
        print("  每件分钟(中位数/2): %.1f" % (statistics.median(durs) / 2))
    print("六件批样本 %d 批" % len(six))
    for t in sorted(six, key=lambda x: x["id"]):
        print("  #%d [%s] %s created %s updated %s 时长 %.1f 分钟" % (
            t["id"], t["status"], t["assignee"], t["createdAt"], t["updatedAt"], minutes(t)))
    done6 = [t for t in six if t["status"] == "done"]
    if done6:
        d6 = [minutes(t) for t in done6]
        print("  六件批完成 %d 批, 每件分钟: %s" % (
            len(done6), ", ".join("%.1f" % (d / 6) for d in d6)))
    else:
        print("  六件批尚未交件, 无时长数据, 不许据此定批大小")


if __name__ == "__main__":
    main()
