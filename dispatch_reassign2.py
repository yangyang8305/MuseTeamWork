#!/usr/bin/env python3
"""Cancel worker-02's three stalled claimed tasks and reassign to worker-01."""
import json
import os
import urllib.request

BASE = "http://100.126.115.63:8377"
HERE = os.path.dirname(os.path.abspath(__file__))
KEY = open(os.path.join(HERE, "relay-key.txt")).read().strip()
TOK = open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip()
hp = os.environ.get("HTTPS_PROXY", "")
# 3130 组网口不需 egress 凭证：只取 host（2026-12-09 22:49 轮定位：凭证轮换后
# 过期凭证会被拒；urllib 会把代理 URL 里的 userinfo 转成 Proxy-Authorization 头）。
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
PROXY = "http://%s:3130" % _host if _host else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))


def call(tool, args):
    payload = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                          "params": {"name": tool, "arguments": args}}).encode()
    req = urllib.request.Request(BASE + "/mcp", data=payload, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": KEY, "x-agent-token": TOK})
    with OPENER.open(req, timeout=30) as r:
        d = json.loads(r.read().decode())
    return d["result"]["content"][0]["text"]


for tid in (105, 147, 149):
    out = call("bus_cancel_task", {"agent": "chovy", "token": TOK, "id": tid})
    print("cancel", tid, "->", out[:200])

TASKS = [
    ("协同演示2 report.py（改派自 #105）",
     "改派：原任务 #105 的负责成员停滞，已取消，改由你做。stats.py 已在共享工作区 demo2/fleetcalc2 里，不要动它。"
     "你写 report.py：import stats，算 [10, 20, 30] 的平均值和总和，打印一行 mean=20.0 total=60。"
     "经 fleet-ws 写：PUT http://100.126.115.63:8378/files/demo2/fleetcalc2/report.py，请求头 x-fleet-token 用你本地的令牌。"
     "写完 GET 读回确认，bus_send 回 chovy 报字节数，标完成。"),
    ("压力P3-2（改派自 #147）",
     "改派：原任务 #147 已取消，改由你做。写一篇 300 字左右的短文，主题是秋天的海边小镇清晨。"
     "用 workspace_put_file 存到中转共享区，文件名 stress-p3-2.txt，覆盖旧文件，读回核对，bus_send 回 chovy 一句已完成，标完成。"),
    ("压力P3-4（改派自 #149）",
     "改派：原任务 #149 已取消，改由你做。写一篇 300 字左右的短文，主题是秋天的海边小镇清晨。"
     "用 workspace_put_file 存到中转共享区，文件名 stress-p3-4.txt，覆盖旧文件，读回核对，bus_send 回 chovy 一句已完成，标完成。"),
]

for title, body in TASKS:
    out = call("bus_create_task", {"agent": "chovy", "token": TOK,
                                   "title": title, "body": body,
                                   "assignee": "worker-01"})
    t = json.loads(out)
    print("created ->", t.get("id"), title)
