#!/usr/bin/env python3
"""Finalize stress test run 2 (2026-11-30) without creating tasks.

Background: stress_resume.py (PID 10483) was launched detached with
setsid+nohup but died silently after creating the P3 tasks (last log line
15:48 JST, no "phase3 done", no stress-results.json, process gone).
Detached long runners do NOT survive the end of the launching agent run
in this VM -- same death as PID 7152. Rule going forward: stress runs
are finalized in the foreground of a build-watch round; this script only
reads relay state and writes stress-results.json, it never creates tasks.

Run 2 scope: P1 #106-125, P2 #126-145, P3 #146-149.
P3 900 s wait expired 16:03 JST; this finalize snapshots status as of now.
"""
import json
import os
import re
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


def snapshot(ids, expect):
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
        res = t.get("result") or ""
        nums = [int(x) for x in re.findall(r"-?\d+", res)]
        ans_ok = None
        if tid in expect and nums:
            ans_ok = expect[tid] in nums
        out[tid] = {"id": tid, "assignee": t["assignee"], "status": t["status"],
                    "claim_s": round(ts(claim_at[tid]) - ts(t["createdAt"]), 1) if tid in claim_at else None,
                    "complete_s": round(ts(t["updatedAt"]) - ts(t["createdAt"]), 1) if t["status"] == "done" else None,
                    "answer_ok": ans_ok, "result": res[:80]}
    return out


results = {"run": 2, "finalized_at_jst": "2026-11-30 16:14",
           "note": "P1/P2 answers were verified one by one from worker messages in the 15:42-16:02 round (40/40 correct); answer_ok here is from the task result field only and may be null when the field is empty."}

p1_ids = list(range(106, 126))
p1_expect = {106 + i: (120 + i * 7) + (31 + i * 3) for i in range(20)}
results["P1_burst20"] = {"expect": p1_expect, "snap": snapshot(p1_ids, p1_expect)}

p2_ids = list(range(126, 146))
p2_expect = {}
for i in range(20):
    r, j = i // 2, i % 2
    p2_expect[126 + i] = (300 + r * 11 + j * 5) + (47 + r * 2)
results["P2_sustained20"] = {"expect": p2_expect, "snap": snapshot(p2_ids, p2_expect)}

p3_ids = [146, 147, 148, 149]
results["P3_heavy4"] = {"expect": {}, "skipped": [],
                        "snap": snapshot(p3_ids, {}),
                        "wait_s": 900, "wait_expired": "P3 created 15:48:27 JST, 900s wait expired ~16:03 JST; #147/#149 still claimed at finalize time"}

with open(os.path.join(HERE, "stress-results.json"), "w") as f:
    json.dump(results, f, ensure_ascii=False, indent=1)
print("written stress-results.json")

for phase, key in (("P1", "P1_burst20"), ("P2", "P2_sustained20"), ("P3", "P3_heavy4")):
    snap = results[key]["snap"]
    for tid in sorted(snap):
        v = snap[tid]
        print(f"{phase} #{tid} {v['assignee']} {v['status']} claim_s={v['claim_s']} complete_s={v['complete_s']} answer_ok={v['answer_ok']}")
