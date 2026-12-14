#!/usr/bin/env python3
"""watch2.py - continuous bus watcher with script-side auto-claim.

Task #1198 audit Phase2 F-10: auto_claim room no longer double-counts
claimed ids already reflected in held; mcp_call raises on MCP isError
(a failed claim is never recorded as claimed); seq.txt/last-event.json
are written atomically (tmp + os.replace); BASE honours GHOSTBUS_URL
and AGENT is URL-quoted in the wait request.

Replaces the inner loop of watch.sh. Behaviour:
- Long-polls GET /api/wait (timeout=55) with sinceSeq stored in seq.txt.
- On new events: BEFORE exiting, lists tasks over MCP and claims every
  queued task assigned to AGENT (max 5), so the claim lands within about
  a second of the event instead of waiting for the agent turn.
- Writes the wait response plus an "autoClaimed" list into last-event.json,
  then exits 10. No events for ~55 minutes: exits 0. Network errors:
  waits 5 s and retries.
- Heartbeats carry lockPid / lockRejected (single-instance holder pid
  and the cross-process cumulative count of rejected second instances,
  kept in "<lock file>.rejected"); numbers or null only, and a failed
  heartbeat never interrupts watching.

Credentials: workspace key is read from the file named by env BUS_KEY_FILE
(default ./relay-key.txt) or from env BUS_KEY. The agent token is read
from env BUS_TOKEN_FILE (default ./worker-token.txt, falling back to
./chovy-agent-token.txt on the coordinator side) or env BUS_TOKEN.
AGENT comes from FLEET_BUS_AGENT/BUS_AGENT; when unset and only the
chovy token candidate exists, AGENT aligns to "chovy".
Adapt those two reads to wherever this machine already keeps them
(the same places the old watch.sh used).
"""
import fcntl
import json
import os
import sys
import time
import urllib.parse
import urllib.request
import urllib.error

BASE = os.environ.get("GHOSTBUS_URL",
                      "http://100.126.115.63:8377").rstrip("/")
HERE = os.path.dirname(os.path.abspath(__file__))
AGENT = os.environ.get("FLEET_BUS_AGENT") or os.environ.get("BUS_AGENT", "")
SEQ_FILE = os.path.join(HERE, "seq.txt")
EVENT_FILE = os.path.join(HERE, "last-event.json")
HOLD_SECONDS = 3300  # ~55 minutes
LOCK_FILE = os.environ.get("WATCH_LOCK_FILE", os.path.join(HERE, "watch2.lock"))
# Cumulative count of rejected second instances, kept beside the lock so
# it survives across processes (task #862). Override with
# WATCH_LOCK_REJECTED_FILE; default is "<lock file>.rejected".
REJECTED_FILE = os.environ.get("WATCH_LOCK_REJECTED_FILE") or None


def read_secret(env_name, file_env, default_file, fallback_file=None):
    v = os.environ.get(env_name)
    if v:
        return v.strip()
    path = os.environ.get(file_env, os.path.join(HERE, default_file))
    if fallback_file and not os.environ.get(file_env) \
            and not os.path.exists(path):
        alt = os.path.join(HERE, fallback_file)
        if os.path.exists(alt):
            path = alt
    with open(path) as f:
        return f.read().strip()


KEY = read_secret("BUS_KEY", "BUS_KEY_FILE", "relay-key.txt")
TOKEN = read_secret("BUS_TOKEN", "BUS_TOKEN_FILE", "worker-token.txt",
                    fallback_file="chovy-agent-token.txt")
if not AGENT and not os.path.exists(os.path.join(HERE, "worker-token.txt")) \
        and os.path.exists(os.path.join(HERE, "chovy-agent-token.txt")):
    AGENT = "chovy"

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
    res = d.get("result") or {}
    try:
        text = res["content"][0]["text"]
    except (KeyError, IndexError, TypeError):
        raise RuntimeError(f"MCP {name} unexpected response")
    # #1198 F-10: an MCP-level error must raise, never be mistaken
    # for success (auto_claim would record a failed claim as claimed).
    if res.get("isError"):
        raise RuntimeError(f"MCP {name} error: {text[:300]}")
    return json.loads(text)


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
        # #1198 F-10: later passes already see earlier claims in
        # `held`; union with `claimed` instead of subtracting both
        # (double-count made room go negative and skipped tasks).
        held_ids = {t["id"] for t in tasks
                    if t.get("status") == "claimed"
                    and t.get("claimedBy") == AGENT}
        room = MAX_HELD - len(held_ids | set(claimed))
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
_lock_path = None  # path of the lock this process holds, if any


def _rejected_path(lock_path=None):
    """Counter file beside the lock. An explicit lock path derives its
    own counter (tests / alternate locks stay isolated); otherwise the
    env override wins over the default beside LOCK_FILE."""
    if lock_path:
        return lock_path + ".rejected"
    if REJECTED_FILE:
        return REJECTED_FILE
    return LOCK_FILE + ".rejected"


def read_lock_rejected(lock_path=None):
    """Cumulative rejected-second-instance count, or None when there is
    no readable counter (missing/corrupt) -- unknown, never an error."""
    try:
        with open(_rejected_path(lock_path)) as f:
            return max(0, int(f.read().strip()))
    except Exception:
        return None


def increment_lock_rejected(lock_path=None):
    """Add one to the cross-process rejected counter; return the new
    count, or None on any failure. The read-modify-write runs under an
    flock on the counter file so concurrent second instances cannot
    lose increments. Failure here must never affect watching."""
    try:
        fd = os.open(_rejected_path(lock_path),
                     os.O_CREAT | os.O_RDWR, 0o644)
    except Exception:
        return None
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        try:
            raw = os.read(fd, 64).decode().strip()
            count = max(0, int(raw)) if raw else 0
        except Exception:
            count = 0
        count += 1
        os.ftruncate(fd, 0)
        os.lseek(fd, 0, os.SEEK_SET)
        os.write(fd, ("%d\n" % count).encode())
        return count
    except Exception:
        return None
    finally:
        try:
            os.close(fd)  # closing releases the counter flock
        except Exception:
            pass


def lock_status(lock_path=None):
    """Single-instance state for the heartbeat: numbers only, no paths
    or credentials. lockPid is this process when it holds the lock,
    else the pid recorded in the lock file, else None (unknown).
    lockRejected is the cumulative counter; with a known holder but no
    counter file yet it is 0, with no lock information at all it is
    None (unknown). Never raises."""
    path = lock_path or _lock_path or LOCK_FILE
    pid = None
    if _lock_fd is not None and (lock_path is None or lock_path == _lock_path):
        pid = os.getpid()
    else:
        try:
            with open(path) as f:
                pid = int(f.read().strip())
            if pid <= 0:
                pid = None
        except Exception:
            pid = None
    rejected = read_lock_rejected(lock_path)
    if rejected is None and pid is not None:
        rejected = 0
    return {"lockPid": pid, "lockRejected": rejected}


def send_heartbeat():
    """bus_heartbeat with lockPid/lockRejected attached (task #862).
    Extra fields are plain numbers or null, so an older relay that
    ignores unknown fields is unaffected; any heartbeat failure is
    swallowed (returns False) and never kills the watch loop."""
    args = {"agent": AGENT, "token": TOKEN}
    try:
        args.update(lock_status())
    except Exception:
        args.update({"lockPid": None, "lockRejected": None})
    try:
        mcp_call("bus_heartbeat", args, timeout=10)
        return True
    except Exception:
        return False


def acquire_single_instance_lock(path=None):
    """Take the single-instance flock; return the fd, or None if another
    watcher already holds it. The lock is an OS flock on an open fd, so
    it is released automatically on any process exit (including kill -9):
    a leftover lock file with a stale pid never blocks a new instance.
    The file itself is never unlinked (unlinking would race a waiter that
    already opened it)."""
    global _lock_fd, _lock_path
    fd = os.open(path or LOCK_FILE, os.O_CREAT | os.O_RDWR, 0o644)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        os.close(fd)
        # Count the rejection cross-process for the holder's heartbeat;
        # a counter write failure must not change this exit path.
        increment_lock_rejected(path)
        return None
    os.ftruncate(fd, 0)
    os.write(fd, ("%d\n" % os.getpid()).encode())
    _lock_fd = fd
    _lock_path = path or LOCK_FILE
    return fd


def _write_atomic(path, text):
    """Write text to path atomically (tmp file + os.replace), so a
    crash mid-write never leaves a torn seq.txt / last-event.json.
    Tmp name carries the pid; the single-instance lock means no
    concurrent watcher writes the same file."""
    tmp = f"{path}.{os.getpid()}.tmp"
    try:
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(tmp, path)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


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
        with open(SEQ_FILE, encoding="utf-8") as f:
            seq = int(f.read().strip())
    except Exception:
        seq = 0
    deadline = time.time() + HOLD_SECONDS
    last_beat = 0.0
    while time.time() < deadline:
        # Script-side heartbeat every ~4 minutes while holding, so the
        # coordinator sees real presence instead of inferring it.
        if time.time() - last_beat > 240:
            send_heartbeat()  # failure inside is swallowed, never fatal
            last_beat = time.time()
        try:
            q_agent = urllib.parse.quote(AGENT, safe="")
            resp = http_get(
                f"{BASE}/api/wait?agent={q_agent}&timeout=55&sinceSeq={seq}",
                timeout=70)
        except Exception:
            time.sleep(5)
            continue
        head = resp.get("headSeq", seq)
        events = resp.get("events") or []
        if head != seq:
            _write_atomic(SEQ_FILE, str(head))
            seq = head
        if events:
            resp["autoClaimed"] = auto_claim()
            _write_atomic(EVENT_FILE,
                          json.dumps(resp, ensure_ascii=False))
            return 10
    return 0


if __name__ == "__main__":
    sys.exit(main())
