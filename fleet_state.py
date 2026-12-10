#!/usr/bin/env python3
"""Fleet state check: tasks, inbox, events, heartbeats. Usage: fleet_state.py [since_seq] [--full]

--full: print inbox messages in full instead of the default 120-char preview.
Without --full the inbox output format is unchanged (still truncated)."""
import http.client
import json
import os
import socket
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone

BASE = os.environ.get("FLEET_BUS_BASE", "http://100.126.115.63:8377")
HERE = os.path.dirname(os.path.abspath(__file__))
KEY = open(os.path.join(HERE, "relay-key.txt")).read().strip()
TOK = open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip()
hp = os.environ.get("HTTPS_PROXY", "")
# 3130 组网口不需 egress 凭证：只取 host，不带 userinfo（urllib 会把
# userinfo 转成 Proxy-Authorization 头；凭证轮换过期后请求会被拒，
# 2026-12-09 22:49 轮定位；无凭证的请求始终通过）。
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
PROXY = "http://%s:3130" % _host if _host else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))


class RelayResponseError(Exception):
    """中转返回空响应/非 JSON/结构异常（任务 #835；fleet_file.py #525 同款）。

    结构化错误：.tool 为调用名；.kind 为情形（empty_response /
    malformed_response / non_json_result / relay_error /
    transport_error）；.raw 为原始响应前 200 字。调用方据此区分
    “未执行”与“已执行但响应丢了”，不再收到裸 JSONDecodeError。
    """

    def __init__(self, tool, kind, message, raw=""):
        super().__init__(message)
        self.tool = tool
        self.kind = kind
        self.raw = (raw or "")[:200]


def mcp(name, args, timeout=30):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": args}}).encode()
    req = urllib.request.Request(BASE + "/mcp", data=body, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": KEY, "x-agent-token": TOK})
    try:
        with OPENER.open(req, timeout=timeout) as r:
            raw = r.read().decode(errors="replace")
    except (urllib.error.URLError, TimeoutError, socket.timeout,
            http.client.HTTPException) as ex:
        # 超时/断连：写操作可能已在中转落地，调用方无法从响应判断，
        # 统一报结构化错误（不抛裸 URLError/超时异常）。
        raise RelayResponseError(
            name, "transport_error",
            "transport error calling %s: %s (the call may already have "
            "executed on the relay; outcome unknown)" % (name, ex),
            "") from None
    if not raw.strip():
        raise RelayResponseError(
            name, "empty_response",
            "empty response from relay for %s" % name, raw)
    try:
        d = json.loads(raw)
        text = d["result"]["content"][0]["text"]
    except (ValueError, KeyError, IndexError, TypeError) as ex:
        raise RelayResponseError(
            name, "malformed_response",
            "malformed response from relay for %s: %s; response starts "
            "with %r" % (name, ex, raw[:200]), raw) from None
    if d["result"].get("isError"):
        raise RelayResponseError(
            name, "relay_error",
            "relay error for %s: %s" % (name, text[:500]), text)
    try:
        return json.loads(text)
    except ValueError:
        raise RelayResponseError(
            name, "non_json_result",
            "non-JSON result from relay for %s: %r" % (name, text[:200]),
            text) from None


def get(path, timeout=30):
    req = urllib.request.Request(BASE + path, headers={"x-bus-key": KEY, "x-agent-token": TOK})
    with OPENER.open(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


def jst(s):
    try:
        dt = datetime.strptime(s, "%Y-%m-%dT%H:%M:%S.%fZ").replace(tzinfo=timezone.utc)
    except ValueError:
        dt = datetime.strptime(s, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%H:%M:%S") + "Z"


def format_inbox_line(m, full=False):
    """One inbox line: id, sender and time, then the body.

    Default (full=False) keeps the long-standing format exactly: the body
    is truncated to its first 120 characters. With full=True the whole
    body is printed, untruncated.
    """
    body = m.get("body") or ""
    if not full:
        body = body[:120]
    return (f"  #{m.get('id')} from {m.get('from')} at "
            f"{jst(m.get('createdAt', ''))} :: {body}")


_args = [a for a in sys.argv[1:] if a != "--full"]
FULL = "--full" in sys.argv[1:]
since = int(_args[0]) if _args else 0
tasks = mcp("bus_list_tasks", {"agent": "chovy", "token": TOK})["tasks"]
print(f"== tasks: {len(tasks)} total")
open_tasks = [t for t in tasks if t["status"] in ("queued", "claimed")]
print(f"== open: {len(open_tasks)} (queued/claimed)")
for t in sorted(open_tasks, key=lambda x: x["id"]):
    print(f"  #{t['id']} [{t['status']}] {t['assignee']} created {jst(t['createdAt'])}"
          f" updated {jst(t['updatedAt'])} :: {t['title'][:60]}")
done = [t for t in tasks if t["status"] == "done"]
print(f"== done: {len(done)}, cancelled: {len([t for t in tasks if t['status']=='cancelled'])}")
inbox = mcp("bus_inbox", {"agent": "chovy", "token": TOK})
msgs = inbox.get("messages", inbox if isinstance(inbox, list) else [])
print(f"== inbox latest 5:")
for m in msgs[:5]:
    print(format_inbox_line(m, full=FULL))
try:
    ev = get(f"/api/events?limit=100")
    events = ev.get("events", [])
    head_seq = ev.get("headSeq")  # None until the relay (#378) sends it; still printed, no error
    print(f"== headSeq {head_seq}, events returned {len(events)}")
    for e in events:
        if e.get("seq", 0) > since:
            print(f"  seq {e.get('seq')} {e.get('type')} {e.get('actor')} :: {str(e.get('summary',''))[:100]}")
except Exception as ex:
    print("events error:", ex)
try:
    agents = mcp("bus_agents", {"agent": "chovy", "token": TOK})
    print("== agents:", json.dumps(agents, ensure_ascii=False)[:800])
except Exception as ex:
    print("agents error:", ex)
