#!/usr/bin/env python3
"""Fleet latency test: burst, spaced, and dual-target dispatch.

Measures per task: dispatch->claim and dispatch->complete seconds,
from bus task records and the event log. Writes JSON results.
"""
import json
import os
import time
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
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {})
)


def mcp(name, args, timeout=30):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": args}}).encode()
    req = urllib.request.Request(BASE + "/mcp", data=body, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": KEY, "x-agent-token": TOK})
    with OPENER.open(req, timeout=timeout) as r:
        d = json.loads(r.read().decode())
    return json.loads(d["result"]["content"][0]["text"])


def events(limit=120):
    req = urllib.request.Request(BASE + f"/api/events?limit={limit}",
                                 headers={"x-bus-key": KEY, "x-agent-token": TOK})
    with OPENER.open(req, timeout=30) as r:
        return json.loads(r.read().decode()).get("events", [])


def parse_ts(s):
    return time.mktime(time.strptime(s, "%Y-%m-%dT%H:%M:%S.%fZ")) - time.timezone - 32400 + 32400  # keep simple below


from datetime import datetime, timezone


def ts(s):
    return datetime.strptime(s, "%Y-%m-%dT%H:%M:%S.%fZ").replace(tzinfo=timezone.utc).timestamp()


def create(assignee, title, a, b):
    t = mcp("bus_create_task", {"agent": "chovy", "token": TOK, "title": title,
                                "body": f"延迟测试：算 {a} 加 {b} 等于多少，bus_send 回 chovy 答案后标完成。",
                                "assignee": assignee})
    return t["id"], t["createdAt"]


def measure(ids, wait_s=300):
    """Poll until all tasks done or timeout; return per-task latencies."""
    deadline = time.time() + wait_s
    done = {}
    while time.time() < deadline:
        tasks = {t["id"]: t for t in mcp("bus_list_tasks", {"agent": "chovy", "token": TOK})["tasks"]}
        ev = events(200)
        claim_at = {}
        for e in ev:
            s = str(e.get("summary", ""))
            if "claimed by" in s and "task #" in s:
                try:
                    tid = int(s.split("task #")[1].split(" ")[0])
                    claim_at[tid] = e["at"]
                except Exception:
                    pass
        for tid in ids:
            t = tasks.get(tid)
            if not t:
                continue
            rec = {"id": tid, "assignee": t["assignee"], "status": t["status"],
                   "created": t["createdAt"],
                   "claim_s": round(ts(claim_at[tid]) - ts(t["createdAt"]), 1) if tid in claim_at else None,
                   "complete_s": None, "result": t.get("result")}
            if t["status"] == "done":
                rec["complete_s"] = round(ts(t["updatedAt"]) - ts(t["createdAt"]), 1)
                done[tid] = rec
            else:
                done[tid] = rec
        if all(done.get(tid, {}).get("status") == "done" for tid in ids):
            break
        time.sleep(10)
    return [done[tid] for tid in ids if tid in done]


results = {}

# Phase A: burst of 5 to worker-01
ids = []
for i in range(5):
    tid, _ = create("worker-01", f"延迟测试A{i+1}", 40 + i * 3, 17 + i)
    ids.append(tid)
results["A_burst_w01"] = measure(ids)
print("phase A done", flush=True)

# Phase B: spaced, one every 45s, worker-01
ids = []
for i in range(4):
    tid, _ = create("worker-01", f"延迟测试B{i+1}", 60 + i * 5, 22 + i)
    ids.append(tid)
    if i < 3:
        time.sleep(45)
results["B_spaced_w01"] = measure(ids)
print("phase B done", flush=True)

# Phase C: one each to worker-01 and worker-02 at the same moment
t1, _ = create("worker-01", "延迟测试C1", 88, 9)
t2, _ = create("worker-02", "延迟测试C2", 91, 6)
results["C_dual"] = measure([t1, t2], wait_s=180)
print("phase C done", flush=True)

out = os.path.join(HERE, "latency-test-results.json")
with open(out, "w") as f:
    json.dump(results, f, ensure_ascii=False, indent=1)
print("written", out, flush=True)
