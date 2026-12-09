#!/usr/bin/env python3
"""Round-start check: headSeq, inbox full text, tasks 263/264, agents."""
import json
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
KEY = open(os.path.join(HERE, "relay-key.txt")).read().strip()
TOK = open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip()
BASE = "http://100.126.115.63:8377"
hp = os.environ.get("HTTPS_PROXY", "")
# 3130 组网口不需 egress 凭证：只取 host（2026-12-09 22:49 轮定位：凭证轮换后
# 过期凭证会被拒；urllib 会把代理 URL 里的 userinfo 转成 Proxy-Authorization 头）。
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
PROXY = "http://%s:3130" % _host if _host else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))


def mcp(name, args, timeout=30):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": args}}).encode()
    req = urllib.request.Request(BASE + "/mcp", data=body, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": KEY, "x-agent-token": TOK})
    with OPENER.open(req, timeout=timeout) as r:
        d = json.loads(r.read().decode())
    return json.loads(d["result"]["content"][0]["text"])


def get(path, timeout=30):
    req = urllib.request.Request(BASE + path, headers={"x-bus-key": KEY, "x-agent-token": TOK})
    with OPENER.open(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


ev = get("/api/events?limit=5")
print("headSeq:", ev.get("headSeq"))
msgs = mcp("bus_inbox", {"agent": "chovy", "token": TOK}).get("messages", [])
for m in msgs[:3]:
    print("=== msg", m.get("id"), m.get("from"), m.get("createdAt"))
    print((m.get("body") or "")[:2000])
tasks = mcp("bus_list_tasks", {"agent": "chovy", "token": TOK})["tasks"]
for t in tasks:
    if t["id"] in (263, 264):
        print("=== task", t["id"], t["status"], t["assignee"],
              "created", t["createdAt"], "updated", t["updatedAt"])
        print(" title:", t["title"])
        print(" result:", str(t.get("result"))[:800])
agents = mcp("bus_agents", {"agent": "chovy", "token": TOK})
print("agents:", json.dumps(agents, ensure_ascii=False)[:2000])
