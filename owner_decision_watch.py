#!/usr/bin/env python3
"""owner_decision_watch.py — 待主人决定项巡查（2026-12-15 22:57 主人令）。

起因：#460 待决定挂 11 天只写文件、未当面说，主人自己在控制台发现。
机制：查 A7A 控制台 /api/review，ownerDecision 大于 0 时退出码 2 并打印
每件的任务号与原因，promise-watch-10m 每 10 分钟跑本脚本，有待决定
当轮在主对话当面报告主人。0 件退出码 0。查不到退出码 1 明说失败，
不许静默当 0 件。
"""
import json
import os
import sys
import urllib.request

# 经隧道代理访问 A7A 控制台，口径同 fleet_state.py
hp = os.environ.get("HTTPS_PROXY", "")
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
PROXY = "http://%s:3130" % _host if _host else None
URL = os.environ.get("FLEET_CONSOLE_URL", "http://100.126.115.63:8380") + "/api/review"


def main():
    opener = urllib.request.build_opener(
        urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))
    try:
        with opener.open(URL, timeout=30) as r:
            d = json.loads(r.read().decode("utf-8"))
    except Exception as e:
        print("owner_decision_watch: 查询失败 %s" % e)
        return 1
    items = d.get("ownerDecision") or []
    if isinstance(items, int):
        count = items
        items = []
    else:
        count = len(items)
    if count == 0:
        print("owner_decision_watch: 待主人决定 0 件")
        return 0
    print("owner_decision_watch: 待主人决定 %d 件，必须当面报告主人" % count)
    for it in items:
        if isinstance(it, dict):
            print("  #%s %s 原因:%s" % (it.get("id"), it.get("title", ""), it.get("note", "")))
    return 2


if __name__ == "__main__":
    sys.exit(main())
