#!/usr/bin/env python3
"""Dispatch the collaborative-development demo: two workers each write one
file of the same small program into the shared workspace (fleet-ws)."""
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
       "写文件：PUT /files/<路径>，body 是文件内容；读：GET /files/<路径>；列目录：GET /list?dir=<目录>。"
       "把这套访问方式记进你的 standing.md，以后协同开发都用它。")

TASKS = [
    ("worker-01", "协同开发演示（你负责 calc.py）",
     "协同开发演示，项目目录 demo/fleetcalc，你只负责其中一个文件。" + API +
     " 你写 calc.py：两个函数 add(a, b) 返回和、mul(a, b) 返回积，标准 Python。"
     "用 PUT 写到共享工作区 demo/fleetcalc/calc.py，写完 GET 读回确认内容无误，bus_send 回 chovy，标完成。"
     "另一个成员写 main.py，你不用管。"),
    ("worker-02", "协同开发演示（你负责 main.py）",
     "协同开发演示，项目目录 demo/fleetcalc，你只负责其中一个文件。" + API +
     " 你写 main.py：import calc，计算 mul(add(7, 8), 3)，打印一行 result=45。"
     "用 PUT 写到共享工作区 demo/fleetcalc/main.py，写完 GET 读回确认内容无误，bus_send 回 chovy，标完成。"
     "calc.py 由另一个成员写，你不用管，也不要动它。"),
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
    print("demo task ->", assignee, ":", t["id"])
