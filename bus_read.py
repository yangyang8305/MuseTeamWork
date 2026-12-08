#!/usr/bin/env python3
"""One-off bus read helper: bus_read.py <tool> '<json args>' — prints full JSON."""
import json, os, sys, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
KEY = open(os.path.join(HERE, "relay-key.txt")).read().strip()
TOK = open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip()
BASE = os.environ.get("FLEET_BUS_BASE", "http://100.126.115.63:8377")
hp = os.environ.get("HTTPS_PROXY", "")
PROXY = hp.rsplit(":", 1)[0] + ":3130" if hp else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))
def mcp(name, args, timeout=60):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": args}}).encode()
    req = urllib.request.Request(BASE + "/mcp", data=body, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": KEY, "x-agent-token": TOK})
    with OPENER.open(req, timeout=timeout) as r:
        d = json.loads(r.read().decode())
    return json.loads(d["result"]["content"][0]["text"])
name = sys.argv[1]
args = json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}
args.setdefault("agent", "chovy")
args.setdefault("token", TOK)
print(json.dumps(mcp(name, args), ensure_ascii=False, indent=1))
