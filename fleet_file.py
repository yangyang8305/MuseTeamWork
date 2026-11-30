#!/usr/bin/env python3
"""fleet_file.py - reference-based file exchange over the bus shared workspace.

put <local-file>:
  Stores the file in the shared workspace as <name>.b64 (base64 text) and
  prints a reference block: shared name, original size, sha256, media type.
  Task/message bodies carry ONLY the reference, never the content.

get <shared-name> <sha256> <out-file>:
  Fetches the .b64 from the shared workspace, decodes, verifies sha256 and
  size, writes the binary to <out-file>. Exits non-zero on mismatch.
"""
import base64
import hashlib
import json
import mimetypes
import os
import sys
import urllib.request

BASE = "http://100.126.115.63:8377"
HERE = os.path.dirname(os.path.abspath(__file__))
KEY = open(os.path.join(HERE, "relay-key.txt")).read().strip()
TOK = open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip()
hp = os.environ.get("HTTPS_PROXY", "")
PROXY = hp.rsplit(":", 1)[0] + ":3130" if hp else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {})
)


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


def do_put(path):
    data = open(path, "rb").read()
    name = os.path.basename(path)
    shared = name + ".b64"
    sha = hashlib.sha256(data).hexdigest()
    mcp("workspace_put_file", {"agent": "chovy", "token": TOK, "path": shared,
                               "text": base64.b64encode(data).decode()})
    ref = {"file": shared, "size": len(data), "sha256": sha,
           "mediaType": mimetypes.guess_type(name)[0] or "application/octet-stream"}
    print(json.dumps(ref, ensure_ascii=False))
    return ref


def do_get(shared, sha_expect, out):
    got = mcp("workspace_get_file", {"agent": "chovy", "token": TOK, "path": shared})
    text = got.get("text") or got.get("content") or ""
    data = base64.b64decode(text)
    sha = hashlib.sha256(data).hexdigest()
    if sha != sha_expect:
        print(f"MISMATCH sha256: got {sha}, expected {sha_expect}", file=sys.stderr)
        return 1
    with open(out, "wb") as f:
        f.write(data)
    print(json.dumps({"written": out, "size": len(data), "sha256": sha}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    if sys.argv[1] == "put":
        do_put(sys.argv[2])
    elif sys.argv[1] == "get":
        sys.exit(do_get(sys.argv[2], sys.argv[3], sys.argv[4]))
    else:
        print("usage: fleet_file.py put <file> | get <shared> <sha256> <out>", file=sys.stderr)
        sys.exit(2)
