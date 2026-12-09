#!/usr/bin/env python3
"""T6 setup: register a test agent that never claims anything, then dispatch
one task to it. The reassignment round later cancels it (once the member has
been silent 40+ min and the task queued 15+ min) and reassigns to a live
member. The returned agent token is never printed or stored: this agent
never acts."""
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


AGENT = "t6-stall-test"
reg = mcp("bus_register", {"agent": AGENT, "role": "worker"})
print("registered:", reg.get("agent"), "role:", reg.get("role"),
      "has_token:", bool(reg.get("token")))
agents = {a["name"]: a for a in mcp("bus_agents", {"agent": "chovy", "token": TOK})["agents"]}
a = agents.get(AGENT)
print("in roster:", bool(a), "lastSeenAt:", a.get("lastSeenAt") if a else None)
