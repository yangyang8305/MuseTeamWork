#!/usr/bin/env python3
"""Relay urgency functional test (coordinator-side, via MCP only)."""
import json, os, sys, urllib.request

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


def mcp_raw(name, args):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": args}}).encode()
    req = urllib.request.Request(BASE + "/mcp", data=body, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": KEY, "x-agent-token": TOK})
    try:
        with OPENER.open(req, timeout=30) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def mcp(name, args):
    st, txt = mcp_raw(name, args)
    d = json.loads(txt)
    if "result" in d:
        return json.loads(d["result"]["content"][0]["text"])
    return {"_rpc_error": d.get("error"), "_http": st}


# 1. invalid urgency
st, txt = mcp_raw("bus_send", {"agent": "chovy", "token": TOK, "to": "chovy",
                                "body": "总管验收：非法紧急度应被拒绝", "urgency": "bogus"})
print("INVALID http:", st, "body-prefix:", txt[:300])

# 2. normal then urgent (urgent sent later must sort first)
r1 = mcp("bus_send", {"agent": "chovy", "token": TOK, "to": "chovy",
                      "body": "总管验收普通：先发", "urgency": "normal"})
print("NORMAL sent:", r1)
r2 = mcp("bus_send", {"agent": "chovy", "token": TOK, "to": "chovy",
                      "body": "总管验收紧急：后发", "urgency": "urgent"})
print("URGENT sent:", r2)

inbox = mcp("bus_inbox", {"agent": "chovy", "token": TOK, "limit": 5, "markRead": False})
msgs = inbox.get("messages", inbox if isinstance(inbox, list) else [])
print("INBOX top5 (id, urgency, body-prefix):")
for m in msgs[:5]:
    print(" ", m.get("id"), m.get("urgency"), (m.get("body") or "")[:20])

urg_only = mcp("bus_inbox", {"agent": "chovy", "token": TOK, "urgentOnly": True,
                             "limit": 5, "markRead": False})
u = urg_only.get("messages", urg_only if isinstance(urg_only, list) else [])
print("URGENT-ONLY ids:", [m.get("id") for m in u], "all urgent:",
      all(m.get("urgency") == "urgent" for m in u))

# 3. invalid message must not be stored
inbox2 = mcp("bus_inbox", {"agent": "chovy", "token": TOK, "limit": 50, "markRead": False})
msgs2 = inbox2.get("messages", inbox2 if isinstance(inbox2, list) else [])
print("INVALID stored?", any("非法紧急度应被拒绝" in (m.get("body") or "") for m in msgs2))
