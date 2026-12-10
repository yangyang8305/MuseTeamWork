#!/usr/bin/env python3
"""watch2.py - continuous bus watcher with script-side auto-claim.

Replaces the inner loop of watch.sh. Behaviour:
- Long-polls GET /api/wait (timeout=55) with sinceSeq stored in seq.txt.
- On new events: BEFORE exiting, lists tasks over MCP and claims every
  queued task assigned to AGENT (max 5), so the claim lands within about
  a second of the event instead of waiting for the agent turn.
- Writes the wait response plus an "autoClaimed" list into last-event.json,
  then exits 10. No events for ~55 minutes: exits 0. Network errors:
  waits 5 s and retries.

Credentials: workspace key is read from the file named by env BUS_KEY_FILE
(default ./relay-key.txt) or from env BUS_KEY. The agent token is read
from env BUS_TOKEN_FILE (default ./worker-token.txt) or env BUS_TOKEN.
Adapt those two reads to wherever this machine already keeps them
(the same places the old watch.sh used).
"""
import fcntl
import json
import os
import sys
import time
import urllib.request
import urllib.error

BASE = "http://100.126.115.63:8377"
HERE = os.path.dirname(os.path.abspath(__file__))
AGENT = os.environ.get("BUS_AGENT", "")
SEQ_FILE = os.path.join(HERE, "seq.txt")
EVENT_FILE = os.path.join(HERE, "last-event.json")
HOLD_SECONDS = 3300  # ~55 minutes
LOCK_FILE = os.environ.get("WATCH_LOCK_FILE", os.path.join(HERE, "watch2.lock"))


def read_secret(env_name, file_env, default_file):
    v = os.environ.get(env_name)
    if v:
        return v.strip()
    path = os.environ.get(file_env, os.path.join(HERE, default_file))
    with open(path) as f:
        return f.read().strip()


KEY = read_secret("BUS_KEY", "BUS_KEY_FILE", "relay-key.txt")
TOKEN = read_secret("BUS_TOKEN", "BUS_TOKEN_FILE", "worker-token.txt")

PROXY = None
hp = os.environ.get("HTTPS_PROXY", "")
if hp:
    # fleet tunnel proxy is the runtime egress proxy host on port 3130;
    # only the host is kept (egress credentials rotate; userinfo in the
    # proxy URL becomes a Proxy-Authorization header and gets 407s).
    _host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0]
    PROXY = "http://%s:3130" % _host if _host else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {})
)


def http_get(url, timeout):
    req = urllib.request.Request(url, headers={"x-bus-key": KEY, "x-agent-token": TOKEN})
    with OPENER.open(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


def mcp_call(name, args, timeout=20):
    body = json.dumps({
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": {"name": name, "arguments": args},
    }).encode()
    req = urllib.request.Request(
        BASE + "/mcp", data=body,
        headers={"Content-Type": "application/json",
                 "Accept": "application/json, text/event-stream",
                 "x-bus-key": KEY, "x-agent-token": TOKEN},
    )
    with OPENER.open(req, timeout=timeout) as r:
        d = json.loads(r.read().decode())
    return json.loads(d["result"]["content"][0]["text"])


MAX_HELD = 3  # never hold more claimed-but-unfinished tasks than this


def auto_claim():
    # Several passes over ~8 seconds: tasks created in the same burst can
    # land a moment after the first event, so one pass would miss them.
    # Claim cap: if this member stalls, only MAX_HELD tasks are locked with
    # it; the rest stay queued where the coordinator can reassign them.
    claimed = []
    for delay in (0, 2, 3, 3):
        if delay:
            time.sleep(delay)
        try:
            tasks = mcp_call("bus_list_tasks", {"agent": AGENT, "token": TOKEN}).get("tasks", [])
        except Exception:
            continue
        held = sum(1 for t in tasks
                   if t.get("status") == "claimed" and t.get("claimedBy") == AGENT)
        room = MAX_HELD - held - len(claimed)
        if room <= 0:
            break
        for t in tasks:
            if room <= 0:
                break
            if t.get("assignee") == AGENT and t.get("status") == "queued" and t["id"] not in claimed:
                try:
                    mcp_call("bus_claim_task", {"agent": AGENT, "token": TOKEN, "id": t["id"]})
                    claimed.append(t["id"])
                    room -= 1
                except Exception:
                    pass
    return claimed


_lock_fd = None  # kept open for the process lifetime; flock dies with it


def acquire_single_instance_lock(path=None):
    """Take the single-instance flock; return the fd, or None if another
    watcher already holds it. The lock is an OS flock on an open fd, so
    it is released automatically on any process exit (including kill -9):
    a leftover lock file with a stale pid never blocks a new instance.
    The file itself is never unlinked (unlinking would race a waiter that
    already opened it)."""
    global _lock_fd
    fd = os.open(path or LOCK_FILE, os.O_CREAT | os.O_RDWR, 0o644)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        os.close(fd)
        return None
    os.ftruncate(fd, 0)
    os.write(fd, ("%d\n" % os.getpid()).encode())
    _lock_fd = fd
    return fd


def main():
    if not AGENT:
        print("BUS_AGENT not set", file=sys.stderr)
        return 2
    if acquire_single_instance_lock() is None:
        # Another watcher for this member is already long-polling; a
        # second one would double-claim/double-process. Exit quietly
        # (0, like a no-event hold) with one log line.
        print("watch2: another instance already running, exiting",
              file=sys.stderr)
        return 0
    try:
        seq = int(open(SEQ_FILE).read().strip())
    except Exception:
        seq = 0
    deadline = time.time() + HOLD_SECONDS
    last_beat = 0.0
    while time.time() < deadline:
        # Script-side heartbeat every ~4 minutes while holding, so the
        # coordinator sees real presence instead of inferring it.
        if time.time() - last_beat > 240:
            try:
                mcp_call("bus_heartbeat", {"agent": AGENT, "token": TOKEN}, timeout=10)
            except Exception:
                pass
            last_beat = time.time()
        try:
            resp = http_get(f"{BASE}/api/wait?agent={AGENT}&timeout=55&sinceSeq={seq}", timeout=70)
        except Exception:
            time.sleep(5)
            continue
        head = resp.get("headSeq", seq)
        events = resp.get("events") or []
        if head != seq:
            with open(SEQ_FILE, "w") as f:
                f.write(str(head))
            seq = head
        if events:
            resp["autoClaimed"] = auto_claim()
            with open(EVENT_FILE, "w") as f:
                json.dump(resp, f, ensure_ascii=False)
            return 10
    return 0


if __name__ == "__main__":
    sys.exit(main())
