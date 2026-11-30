#!/usr/bin/env python3
"""T8 harness: runs the REAL retry code from stress_test.py (the def block
is exec'd from that file, not copied) for a 2-task batch, while the test
orchestrator cuts the network mid-run. Records whether the run survives."""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = open(os.path.join(HERE, "stress_test.py")).read()
CUT = SRC.index("\ndef main():\n")  # def block only; main() + self-tests stay out
NS = {"__file__": os.path.join(HERE, "stress_test.py")}
exec(compile(SRC[:CUT], "stress_test_defs", "exec"), NS)
mcp = NS["mcp"]
wait_done = NS["wait_done"]
create = NS["create"]
_, TOK = NS["_creds"]()  # new stress_test.py reads creds lazily; no module-level TOK
ts = NS["ts"]


def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


agents = {a["name"]: a for a in mcp("bus_agents", {"agent": "chovy", "token": TOK})["agents"]}
now = time.time()
for w in ("worker-01", "worker-02"):
    last = ts(agents[w]["lastSeenAt"])
    log(f"preflight {w} lastSeen {now - last:.0f}s ago")
    assert now - last <= 600, f"stale {w}"

jobs = [("worker-01", "T8断线测试-1",
         "压力测试：算 501 加 17 等于多少，bus_send 回 chovy 答案后标完成。", 518),
        ("worker-02", "T8断线测试-2",
         "压力测试：算 502 加 19 等于多少，bus_send 回 chovy 答案后标完成。", 521)]
ids = []
expect = {}
for w, title, body, ans in jobs:
    tid, _ = create(w, title, body)
    ids.append(tid)
    expect[tid] = ans
    log(f"created task #{tid} for {w} expect {ans}")
log("T8_CREATED " + ",".join(str(i) for i in ids))

snap = wait_done(ids, 600)
log("wait_done returned")
ok = True
for tid, ans in expect.items():
    v = snap.get(tid, {})
    good = v.get("status") == "done"
    log(f"task #{tid}: status={v.get('status')} claim_s={v.get('claim_s')} "
        f"complete_s={v.get('complete_s')} result={v.get('result')!r} expect={ans}")
    ok = ok and good
with open(os.path.join(HERE, "t8-stress-results.json"), "w") as f:
    json.dump({"tasks": ids, "expect": expect, "snap": snap, "all_done": ok},
              f, ensure_ascii=False, indent=1)
log("ALL_DONE" if ok else "NOT_ALL_DONE")
sys.exit(0 if ok else 1)
