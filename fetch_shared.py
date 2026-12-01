#!/usr/bin/env python3
"""Fetch shared files from the relay and verify hashes. Usage: fetch_shared.py <shared-name>..."""
import base64
import hashlib
import json
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
KEY = open(os.path.join(HERE, "relay-key.txt")).read().strip()
TOK = open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip()
BASE = "http://100.126.115.63:8377"
hp = os.environ.get("HTTPS_PROXY", "")
PROXY = hp.rsplit(":", 1)[0] + ":3130" if hp else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))


def mcp(name, args, timeout=120):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": args}}).encode()
    req = urllib.request.Request(BASE + "/mcp", data=body, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": KEY, "x-agent-token": TOK})
    with OPENER.open(req, timeout=timeout) as r:
        d = json.loads(r.read().decode())
    return json.loads(d["result"]["content"][0]["text"])


for name in sys.argv[1:]:
    got = mcp("workspace_get_file", {"agent": "chovy", "token": TOK, "path": name})
    text = got.get("text") or got.get("content") or ""
    raw = text.encode()
    try:
        data = base64.b64decode(text)
        dec = f"decoded {len(data)} sha256 {hashlib.sha256(data).hexdigest()}"
    except Exception as e:
        data = None
        dec = f"decode failed: {e}"
    print(f"{name}: b64 {len(raw)} chars sha256 {hashlib.sha256(raw).hexdigest()}; {dec}")
    out = os.path.join(HERE, "incoming", name.replace(".b64", ""))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if data is not None:
        open(out, "wb").write(data)
        print(f"  wrote {out}")
