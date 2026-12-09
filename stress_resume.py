#!/usr/bin/env python3
"""Resume of stress test run 2 (2026-11-30).

The original stress_test.py runner (PID 7152) died silently after creating
the P2 tasks: a background exec session is reaped when its agent run ends,
so long runners must be launched detached (setsid/nohup). This resume
script picks up where it died: P1 (#106-125) and P2 (#126-145) are already
fully done on the relay (verified 15:45-15:46 JST), so it snapshots them,
runs P3 (4 heavy writing tasks, 2 per worker, only for live members), and
writes stress-results.json. Log: stress-test-run2b.log
"""
import json
import os
import sys
import time
from datetime import datetime, timezone
import urllib.request

BASE = "http://100.126.115.63:8377"
HERE = os.path.dirname(os.path.abspath(__file__))
KEY = open(os.path.join(HERE, "relay-key.txt")).read().strip()
TOK = open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip()
hp = os.environ.get("HTTPS_PROXY", "")
# 3130 组网口不需 egress 凭证：只取 host（2026-12-09 22:49 轮定位：凭证轮换后
# 过期凭证会被拒；urllib 会把代理 URL 里的 userinfo 转成 Proxy-Authorization 头）。
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
PROXY = "http://%s:3130" % _host if _host else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))


def open_retry(req, timeout=30):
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


def events(limit=400):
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

# P1 (run 2): ids #106-125, expect 120+i*7 + 31+i*3 for i=0..19
p1_ids = list(range(106, 126))
p1_expect = {106 + i: (120 + i * 7) + (31 + i * 3) for i in range(20)}
results["P1_burst20"] = {"expect": p1_expect, "snap": snapshot(p1_ids)}
print("P1 snapshot:", {k: v["status"] for k, v in results["P1_burst20"]["snap"].items()}, flush=True)

# P2 (run 2): ids #126-145, r=(i//2), j=i%2, a=300+r*11+j*5, b=47+r*2
p2_ids = list(range(126, 146))
p2_expect = {}
for i in range(20):
    r, j = i // 2, i % 2
    p2_expect[126 + i] = (300 + r * 11 + j * 5) + (47 + r * 2)
results["P2_sustained20"] = {"expect": p2_expect, "snap": snapshot(p2_ids)}
print("P2 snapshot:", {k: v["status"] for k, v in results["P2_sustained20"]["snap"].items()}, flush=True)

# P3 preflight: only create tasks for live members (lastSeen < 10 min)
agents = {a["name"]: a for a in mcp("bus_agents", {"agent": "chovy", "token": TOK})["agents"]}
now = time.time()
live = {}
for w in ("worker-01", "worker-02"):
    last = ts(agents[w]["lastSeenAt"]) if w in agents else 0
    live[w] = (now - last) < 600
    print(f"preflight {w}: lastSeen {now-last:.0f}s ago live={live[w]}", flush=True)

ids = []
skipped = []
for i, w in enumerate(["worker-01", "worker-02", "worker-01", "worker-02"]):
    if not live[w]:
        skipped.append({"slot": i + 1, "worker": w, "reason": "stale lastSeen at P3 creation"})
        continue
    tid, _ = create(w, f"压力P3-{i+1}",
                    "压力测试重任务：写一篇 300 字左右的短文，主题是秋天的海边小镇清晨。写完用 workspace_put_file 存到中转共享区，文件名 stress-p3-%d.txt，然后 bus_send 回 chovy 一句已完成，标完成任务。" % (i + 1))
    ids.append(tid)
    print(f"P3-{i+1} created #{tid} for {w}", flush=True)
results["P3_heavy4"] = {"expect": {}, "skipped": skipped,
                        "snap": wait_done(ids, 900) if ids else {}}
print("phase3 done", flush=True)

with open(os.path.join(HERE, "stress-results.json"), "w") as f:
    json.dump(results, f, ensure_ascii=False, indent=1)
print("written stress-results.json", flush=True)
