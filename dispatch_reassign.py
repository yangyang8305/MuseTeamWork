#!/usr/bin/env python3
"""Reassign worker-02's stalled deliverables to worker-01 (originals cancelled)."""
import json
import os
import urllib.request

BASE = "http://100.126.115.63:8377"
HERE = os.path.dirname(os.path.abspath(__file__))
KEY = open(os.path.join(HERE, "relay-key.txt")).read().strip()
TOK = open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip()
WSTOK = open(os.path.join(HERE, "fleet-ws-token.txt")).read().strip()
hp = os.environ.get("HTTPS_PROXY", "")
# 3130 组网口不需 egress 凭证：只取 host（2026-12-09 22:49 轮定位：凭证轮换后
# 过期凭证会被拒；urllib 会把代理 URL 里的 userinfo 转成 Proxy-Authorization 头）。
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
PROXY = "http://%s:3130" % _host if _host else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))

API = (f"共享工作区在 http://100.126.115.63:8378，请求带头 x-fleet-token: {WSTOK}，"
       "调用走你环境 HTTPS_PROXY 的 3130 端口代理（和中转一样）。"
       "写文件：PUT /files/<路径>；读：GET /files/<路径>。")

TASKS = [
    ("worker-01", "协同开发演示 main.py（改派自 #83）",
     "改派：原任务 #83 的负责成员停滞，已取消，改由你做。项目目录 demo/fleetcalc，calc.py 已经在共享工作区里（另一个成员写的，不要动它)。"
     + API +
     " 你写 main.py：import calc，计算 mul(add(7, 8), 3)，打印一行 result=45。"
     "用 PUT 写到共享工作区 demo/fleetcalc/main.py，写完 GET 读回确认，bus_send 回 chovy，标完成。"),
    ("worker-01", "调研同类产品控制台功能（下，改派自 #93）",
     "改派：原任务 #93 的负责成员停滞，已取消，改由你做，你的（上）做完接着做这份。"
     "上网调研三个方向的多智能体控制台功能：Letta 的管理界面、OpenAI Agents SDK 配套的追踪或控制台工具、GitHub 上开源的 agent mission control 类仪表盘项目（找两三个）。"
     "看官方文档、产品页和项目说明，列控制台里能看到、能操作的东西。"
     "报告格式：每个产品一节，每条功能一行并附出处链接；功能按五类归：状态看板、任务管理、文件与产出、用量与成本、其他。只写查到的，不猜。报告用 bus_send 发回 chovy，然后标完成。"),
]

for assignee, title, body in TASKS:
    payload = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                          "params": {"name": "bus_create_task",
                                     "arguments": {"agent": "chovy", "token": TOK,
                                                   "title": title, "body": body,
                                                   "assignee": assignee}}}).encode()
    req = urllib.request.Request(BASE + "/mcp", data=payload, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": KEY, "x-agent-token": TOK})
    with OPENER.open(req, timeout=30) as r:
        d = json.loads(r.read().decode())
    t = json.loads(d["result"]["content"][0]["text"])
    print("reassigned ->", assignee, ":", t["id"], title)
