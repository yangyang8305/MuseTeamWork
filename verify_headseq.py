#!/usr/bin/env python3
"""Verify headSeq consistency: relay GET /api/events vs console GET /api/state.

Prints the three values (relay headSeq, max event seq, console seq) and
exits 0 only when all three agree; otherwise exits 1.
The live relay has no headSeq field until #378 is deployed; before that
this exits 1 with headSeq=None, which is the expected pre-deploy result.
Console is reached through the tunnel proxy on port 8380, same host.

Config (all from the environment, nothing sensitive is written anywhere):
  FLEET_BUS_BASE     relay base, default http://100.126.115.63:8377
  FLEET_CONSOLE_BASE console base, default http://100.126.115.63:8380
  FLEET_BUS_KEY_FILE / FLEET_BUS_TOKEN_FILE: credential files; defaults are
    relay-key.txt / chovy-agent-token.txt next to this script (same
    convention as fleet_state.py on the coordinator machine).
  HTTPS_PROXY: egress proxy; its port is swapped to 3130 for the tunnel.
"""
import json
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
RELAY = os.environ.get("FLEET_BUS_BASE", "http://100.126.115.63:8377").rstrip("/")
CONSOLE = os.environ.get("FLEET_CONSOLE_BASE", "http://100.126.115.63:8380").rstrip("/")


def read_secret(env_name, default_name):
    path = os.environ.get(env_name, os.path.join(HERE, default_name))
    with open(path) as f:
        return f.read().strip()


KEY = read_secret("FLEET_BUS_KEY_FILE", "relay-key.txt")
TOK = read_secret("FLEET_BUS_TOKEN_FILE", "chovy-agent-token.txt")

hp = os.environ.get("HTTPS_PROXY", "")
# 3130 组网口不需 egress 凭证：只取 host（2026-12-09 22:49 轮定位：凭证轮换后
# 过期凭证会被拒；urllib 会把代理 URL 里的 userinfo 转成 Proxy-Authorization 头）。
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
PROXY = "http://%s:3130" % _host if _host else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))


def get_json(url, headers=None, timeout=30):
    req = urllib.request.Request(url, headers=headers or {})
    with OPENER.open(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


def main():
    ev = get_json(RELAY + "/api/events?limit=100", headers={
        "x-bus-key": KEY, "x-agent-token": TOK})
    head_seq = ev.get("headSeq")
    events = ev.get("events", [])
    seqs = [e.get("seq") for e in events if isinstance(e.get("seq"), int)]
    max_seq = max(seqs) if seqs else None
    st = get_json(CONSOLE + "/api/state")
    console_seq = st.get("seq")
    print(f"headSeq={head_seq} maxEventSeq={max_seq} consoleSeq={console_seq}")
    problems = []
    if head_seq is None:
        problems.append("relay /api/events has no headSeq field (#378 not deployed yet)")
    if max_seq is None:
        problems.append("no events returned, cannot confirm max event seq")
    elif head_seq != max_seq:
        problems.append(f"headSeq {head_seq} != max event seq {max_seq}")
    if console_seq is None:
        problems.append("console /api/state has no seq field")
    elif head_seq != console_seq:
        problems.append(f"headSeq {head_seq} != console seq {console_seq}")
    if problems:
        for p in problems:
            print("MISMATCH:", p)
        return 1
    print("OK: headSeq == max event seq == console seq")
    return 0


if __name__ == "__main__":
    sys.exit(main())
