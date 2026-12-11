#!/usr/bin/env python3
"""Fetch / put files in the GhostBus relay shared area (#812).

put path uses put_retry.put_file_verified: any ambiguous failure is
decided by read-back first -- already landed is not re-put, not landed
is retried once, still undecided raises ConfirmFailed (loud fail, exit 1,
never a silent loss). get passes the same agent as the put it verifies:
the relay requires agent (+ token, injected by mcp_call) on read-back.

Usage:
    ws-file.py get <remote-path> <local-path> [--agent NAME]
    ws-file.py put <remote-path> <local-path> [--agent NAME]

agent defaults to worker-01 (this member). The coordinator passes
--agent chovy so the file is recorded under chovy (updatedBy == chovy).
Secrets are read from the local fleet files only, never printed.
"""
import hashlib
import json
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = "http://100.126.115.63:8377"

sys.path.insert(0, HERE)
from put_retry import ConfirmFailed, put_file_verified  # noqa: E402

hp = os.environ.get("HTTPS_PROXY", "")
# 3130 组网口不需 egress 凭证：只取 host，绝不把 userinfo 带进代理 URL
#（urllib 会把它转成 Proxy-Authorization 头，凭证轮换后被拒；fleet_send.py 同款口径）
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
proxy = "http://%s:3130" % _host if _host else None
opener = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": proxy, "https": proxy} if proxy else {}))

_KEY = None
_TOKEN = None


_KEY_NAMES = ("bus-key.txt", "relay-key.txt")
_TOKEN_NAMES = ("worker-token.txt", "chovy-agent-token.txt")


def _read_first(names):
    """Read the first existing secret file among names.

    Member machines store bus-key.txt / worker-token.txt; the coordinator
    machine stores relay-key.txt / chovy-agent-token.txt. Trying only the
    member names made put fail on the coordinator (file never landed,
    2026-12-12 00:49/01:49 rounds). Missing everywhere is a loud error
    listing the paths tried, raised before any request is sent.
    """
    tried = [os.path.join(HERE, n) for n in names]
    for p in tried:
        if os.path.exists(p):
            with open(p) as f:
                return f.read().strip()
    raise FileNotFoundError(
        "secret file not found, tried: " + ", ".join(tried))


def _secrets():
    """Load bus key / agent token lazily (import must not need them)."""
    global _KEY, _TOKEN
    if _KEY is None:
        _KEY = _read_first(_KEY_NAMES)
        _TOKEN = _read_first(_TOKEN_NAMES)
    return _KEY, _TOKEN


def mcp_call(name, args, timeout=30):
    key, token = _secrets()
    body = json.dumps({
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": {"name": name, "arguments": dict(args, token=token)},
    }).encode()
    req = urllib.request.Request(
        BASE + "/mcp", data=body,
        headers={"Content-Type": "application/json",
                 "Accept": "application/json, text/event-stream",
                 "x-bus-key": key, "x-agent-token": token},
    )
    with opener.open(req, timeout=timeout) as r:
        d = json.loads(r.read().decode())
    return json.loads(d["result"]["content"][0]["text"])


def get_file(remote_path, local_path, agent="worker-01"):
    res = mcp_call("workspace_get_file", {"path": remote_path, "agent": agent})
    text = res.get("text", "")
    data = text.encode()
    with open(local_path, "wb") as f:
        f.write(data)
    sha = hashlib.sha256(data).hexdigest()
    print(f"{remote_path} -> {local_path} bytes={len(data)} sha256={sha}")
    return sha


def put_file(remote_path, local_path, text=None, agent="worker-01"):
    if text is None:
        text = open(local_path, "rb").read().decode()
    try:
        res = put_file_verified(mcp_call, remote_path, text, agent=agent)
    except ConfirmFailed as e:
        print(f"PUT FAILED (outcome undecided, file NOT confirmed): {e}",
              file=sys.stderr)
        raise SystemExit(1)
    print(f"PUT {remote_path} bytes={res['bytes']} sha256={res['sha256']} "
          f"attempts={res['attempts']} outcome={res['outcome']} "
          f"agent={res['agent']}")
    return res


def _agent_arg(argv):
    agent = "worker-01"
    if "--agent" in argv:
        i = argv.index("--agent")
        agent = argv[i + 1]
        del argv[i:i + 2]
    return agent, argv


if __name__ == "__main__":
    agent, argv = _agent_arg(sys.argv[1:])
    cmd = argv[0]
    if cmd == "get":
        get_file(argv[1], argv[2], agent=agent)
    elif cmd == "put":
        put_file(argv[1], argv[2], agent=agent)
    else:
        print(f"unknown command: {cmd}", file=sys.stderr)
        raise SystemExit(2)
