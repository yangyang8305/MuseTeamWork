#!/usr/bin/env python3
"""Dispatch competitor-console research to the two workers (real-work test)."""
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

FMT = ("报告格式：每个产品一节，每条功能一行并附出处链接；"
       "功能按五类归：状态看板、任务管理、文件与产出、用量与成本、其他。"
       "只写查到的，不猜。报告用 bus_send 发回 chovy，然后标完成。")

TASKS = [
    ("worker-01", "调研同类产品控制台功能（上）",
     "上网调研三个多智能体产品的控制台或管理界面有哪些具体功能：LangGraph Studio（及 LangGraph Platform）、CrewAI Enterprise、AutoGen Studio。"
     "看官方文档和产品页，列每个产品控制台里能看到、能操作的东西。" + FMT),
    ("worker-02", "调研同类产品控制台功能（下）",
     "上网调研三个方向的多智能体控制台功能：Letta 的管理界面、OpenAI Agents SDK 配套的追踪或控制台工具、GitHub 上开源的 agent mission control 类仪表盘项目（找两三个）。"
     "看官方文档、产品页和项目说明，列控制台里能看到、能操作的东西。" + FMT),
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
    print("research task ->", assignee, ":", t["id"])
