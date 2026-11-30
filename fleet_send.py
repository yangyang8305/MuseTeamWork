#!/usr/bin/env python3
"""Fleet send helper: bus_send message or bus_create_task. Usage:
  fleet_send.py msg <to> <body...>
  fleet_send.py task <assignee> <title> <body...>"""
import json
import os
import sys
import urllib.request

BASE = "http://100.126.115.63:8377"
HERE = os.path.dirname(os.path.abspath(__file__))
KEY = open(os.path.join(HERE, "relay-key.txt")).read().strip()
TOK = open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip()
USAGE_FILE = os.environ.get("FLEET_USAGE_FILE",
                            os.path.join(HERE, "console", "usage.json"))


def usage_guard(assignee):
    """用量强制：成员本周用量到警戒线就停派。返回 (blocked, info)。"""
    try:
        u = json.load(open(USAGE_FILE))
    except Exception as ex:
        return False, {"warning": f"usage data unreadable ({ex}), guard skipped"}
    limit = u.get("alert_at_pct", 80)
    for m in u.get("members", []):
        if m.get("name") == assignee and isinstance(m.get("week_pct"), (int, float)):
            if m["week_pct"] >= limit:
                return True, {"agent": assignee, "week_pct": m["week_pct"],
                              "alert_at_pct": limit, "asof": m.get("asof"),
                              "reason": "weekly usage at/over alert line, dispatch blocked"}
            return False, {"agent": assignee, "week_pct": m["week_pct"],
                           "alert_at_pct": limit, "asof": m.get("asof")}
    return False, {"warning": f"no usage record for {assignee}, guard skipped"}
hp = os.environ.get("HTTPS_PROXY", "")
PROXY = hp.rsplit(":", 1)[0] + ":3130" if hp else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))


def mcp(name, args, timeout=30):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": args}}).encode()
    req = urllib.request.Request(BASE + "/mcp", data=body, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": KEY, "x-agent-token": TOK})
    with OPENER.open(req, timeout=30) as r:
        d = json.loads(r.read().decode())
    return json.loads(d["result"]["content"][0]["text"])


cmd = sys.argv[1]
if cmd == "msg":
    to, body = sys.argv[2], " ".join(sys.argv[3:])
    print(json.dumps(mcp("bus_send", {"agent": "chovy", "token": TOK, "to": to, "body": body}),
                     ensure_ascii=False))
elif cmd == "task":
    args = sys.argv[2:]
    force = False
    if args and args[0] == "--force":
        force = True
        args = args[1:]
    assignee, title, body = args[0], args[1], " ".join(args[2:])
    blocked, info = usage_guard(assignee)
    if blocked and not force:
        print(json.dumps({"blocked": True, **info}, ensure_ascii=False))
        raise SystemExit(3)
    print(json.dumps({"guard": info, "forced": force} | mcp("bus_create_task", {"agent": "chovy", "token": TOK,
                                             "title": title, "body": body,
                                             "assignee": assignee}), ensure_ascii=False))
else:
    raise SystemExit("usage: fleet_send.py msg|task [--force] ...")
