#!/usr/bin/env python3
"""Fleet stress test: burst concurrency, sustained load, heavy tasks.

Phase 1: 20 tasks at once (10 per worker).
Phase 2: 2 tasks every 20 s x 10 rounds (one per worker each round).
Phase 3: 4 heavy tasks (2 per worker), ~300-word writing each.
Records claim/complete latencies and correctness into stress-results.json.
"""
import json
import os
import time
from datetime import datetime, timezone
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


def open_retry(req, timeout=30):
    # A long stress run must survive transient connection drops instead of
    # dying on the first RemoteDisconnected (happened 2026-11-30).
    last = None
    for wait in (0, 2, 5, 10, 20):
        if wait:
            time.sleep(wait)
        try:
            with OPENER.open(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:
            last = e
    raise last


def mcp(name, args, timeout=30):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": args}}).encode()
    req = urllib.request.Request(BASE + "/mcp", data=body, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": KEY, "x-agent-token": TOK})
    d = json.loads(open_retry(req, timeout).decode())
    return json.loads(d["result"]["content"][0]["text"])


def events(limit=300):
    req = urllib.request.Request(BASE + f"/api/events?limit={limit}",
                                 headers={"x-bus-key": KEY, "x-agent-token": TOK})
    return json.loads(open_retry(req).decode()).get("events", [])


def ts(s):
    return datetime.strptime(s, "%Y-%m-%dT%H:%M:%S.%fZ").replace(tzinfo=timezone.utc).timestamp()


def create(assignee, title, body):
    t = mcp("bus_create_task", {"agent": "chovy", "token": TOK, "title": title,
                                "body": body, "assignee": assignee})
    return t["id"], t["createdAt"]


def snapshot(ids):
    tasks = {t["id"]: t for t in mcp("bus_list_tasks", {"agent": "chovy", "token": TOK})["tasks"]}
    claim_at = {}
    for e in events(400):
        s = str(e.get("summary", ""))
        if "claimed by" in s and "task #" in s:
            try:
                claim_at[int(s.split("task #")[1].split(" ")[0])] = e["at"]
            except Exception:
                pass
    out = {}
    for tid in ids:
        t = tasks.get(tid)
        if not t:
            continue
        out[tid] = {"id": tid, "assignee": t["assignee"], "status": t["status"],
                    "claim_s": round(ts(claim_at[tid]) - ts(t["createdAt"]), 1) if tid in claim_at else None,
                    "complete_s": round(ts(t["updatedAt"]) - ts(t["createdAt"]), 1) if t["status"] == "done" else None,
                    "result": (t.get("result") or "")[:80]}
    return out


def wait_done(ids, timeout_s):
    deadline = time.time() + timeout_s
    snap = {}
    while time.time() < deadline:
        snap = snapshot(ids)
        if len(snap) == len(ids) and all(v["status"] == "done" for v in snap.values()):
            break
        time.sleep(15)
    return snap


results = {}

# Preflight: both workers must be present (lastSeen within 10 min), else abort
# instead of locking tasks into 2-hour leases on a dead member (2026-11-30 lesson).
agents = {a["name"]: a for a in mcp("bus_agents", {"agent": "chovy", "token": TOK})["agents"]}
now = time.time()
stale = []
for w in ("worker-01", "worker-02"):
    last = ts(agents[w]["lastSeenAt"]) if w in agents else 0
    if now - last > 600:
        stale.append(w)
if stale:
    print("ABORT preflight: stale members:", stale, flush=True)
    raise SystemExit(2)
print("preflight ok: both workers present", flush=True)

# Phase 1: burst 20
ids = []
expect = {}
for i in range(20):
    w = "worker-01" if i % 2 == 0 else "worker-02"
    a, b = 120 + i * 7, 31 + i * 3
    tid, _ = create(w, f"压力P1-{i+1}", f"压力测试：算 {a} 加 {b} 等于多少，bus_send 回 chovy 答案后标完成。")
    ids.append(tid)
    expect[tid] = a + b
results["P1_burst20"] = {"expect": expect, "snap": wait_done(ids, 900)}
print("phase1 done", flush=True)

# Phase 2: sustained, 2 per 20 s x 10
ids = []
expect = {}
for r in range(10):
    for j, w in enumerate(["worker-01", "worker-02"]):
        a, b = 300 + r * 11 + j * 5, 47 + r * 2
        tid, _ = create(w, f"压力P2-{r+1}-{j+1}", f"压力测试：算 {a} 加 {b} 等于多少，bus_send 回 chovy 答案后标完成。")
        ids.append(tid)
        expect[tid] = a + b
    if r < 9:
        time.sleep(20)
results["P2_sustained20"] = {"expect": expect, "snap": wait_done(ids, 900)}
print("phase2 done", flush=True)

# Phase 3: heavy writing, 2 per worker
ids = []
for i, w in enumerate(["worker-01", "worker-02", "worker-01", "worker-02"]):
    tid, _ = create(w, f"压力P3-{i+1}",
                    "压力测试重任务：写一篇 300 字左右的短文，主题是秋天的海边小镇清晨。写完用 workspace_put_file 存到中转共享区，文件名 stress-p3-%d.txt，然后 bus_send 回 chovy 一句已完成，标完成任务。" % (i + 1))
    ids.append(tid)
results["P3_heavy4"] = {"expect": {}, "snap": wait_done(ids, 900)}
print("phase3 done", flush=True)

with open(os.path.join(HERE, "stress-results.json"), "w") as f:
    json.dump(results, f, ensure_ascii=False, indent=1)
print("written stress-results.json", flush=True)
