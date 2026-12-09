#!/usr/bin/env python3
"""T6 改派验收：把 #202（派给停滞测试号 t6-stall-test）按规则取消改派 worker-01，
核对答案 42 且测试号从未领取、无重复执行。用法：
  t6_reassign.py           # 检查条件，满足才改派并等结果（前台跑，约 10 分钟内）
  t6_reassign.py --check   # 只检查条件，不改派
条件：t6-stall-test 40 分钟无动静 且 #202 仍 queued 且排队超 15 分钟。
结果写 t6-results.json。"""
import json
import os
import sys
import time
import urllib.request
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = "http://100.126.115.63:8377"
KEY = open(os.path.join(HERE, "relay-key.txt")).read().strip()
TOK = open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip()
USAGE_FILE = os.path.join(HERE, "console", "usage.json")
OUT = os.path.join(HERE, "t6-results.json")
ORIG_ID = 202
ASSIGNEE = "worker-01"
EXPECTED = 42
hp = os.environ.get("HTTPS_PROXY", "")
# 3130 组网口不需 egress 凭证：只取 host（2026-12-09 22:49 轮定位：凭证轮换后
# 过期凭证会被拒；urllib 会把代理 URL 里的 userinfo 转成 Proxy-Authorization 头）。
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
PROXY = "http://%s:3130" % _host if _host else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))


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


def get(path, timeout=30):
    req = urllib.request.Request(BASE + path, headers={"x-bus-key": KEY, "x-agent-token": TOK})
    with OPENER.open(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


def parse_ts(s):
    try:
        return datetime.strptime(s, "%Y-%m-%dT%H:%M:%S.%fZ").replace(tzinfo=timezone.utc)
    except ValueError:
        return datetime.strptime(s, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def now():
    return datetime.now(timezone.utc)


def task_by_id(tasks, tid):
    for t in tasks:
        if t["id"] == tid:
            return t
    return None


def check_conditions():
    """返回 (ok, info)。不满足时 ok=False，不做任何写操作。"""
    agents = mcp("bus_agents", {"agent": "chovy", "token": TOK})["agents"]
    stall = next((a for a in agents if a["name"] == "t6-stall-test"), None)
    if not stall:
        return False, {"reason": "t6-stall-test not registered"}
    idle_s = (now() - parse_ts(stall["lastSeenAt"])).total_seconds()
    tasks = mcp("bus_list_tasks", {"agent": "chovy", "token": TOK})["tasks"]
    orig = task_by_id(tasks, ORIG_ID)
    if not orig:
        return False, {"reason": f"task #{ORIG_ID} not found"}
    queued_s = (now() - parse_ts(orig["createdAt"])).total_seconds()
    info = {"stall_last_seen": stall["lastSeenAt"], "idle_seconds": round(idle_s),
            "orig_status": orig["status"], "orig_created": orig["createdAt"],
            "queued_seconds": round(queued_s)}
    ok = idle_s >= 40 * 60 and orig["status"] == "queued" and queued_s > 15 * 60
    info["conditions_met"] = ok
    return ok, info


def events_since(seq):
    ev = get(f"/api/events?limit=200")
    return [e for e in ev.get("events", []) if e.get("seq", 0) > seq]


def main():
    check_only = "--check" in sys.argv
    ok, info = check_conditions()
    print(json.dumps({"check": info}, ensure_ascii=False))
    if not ok:
        print("conditions NOT met, no action taken")
        return 2
    if check_only:
        print("conditions met, check-only mode, no action taken")
        return 0

    result = {"started_at": now().isoformat(), "check": info, "steps": {}}
    # 1. 用量守门（worker-01）
    try:
        u = json.load(open(USAGE_FILE))
        m = next((x for x in u.get("members", []) if x.get("name") == ASSIGNEE), None)
        pct = m.get("week_pct") if m else None
        result["steps"]["usage_guard"] = {"agent": ASSIGNEE, "week_pct": pct, "asof": m.get("asof") if m else None}
        if isinstance(pct, (int, float)) and pct >= u.get("alert_at_pct", 80):
            result["steps"]["usage_guard"]["blocked"] = True
            json.dump(result, open(OUT, "w"), ensure_ascii=False, indent=2)
            print("usage guard blocked dispatch")
            return 3
    except Exception as ex:
        result["steps"]["usage_guard"] = {"warning": f"usage unreadable ({ex}), guard skipped"}

    # 2. 先在原任务上留一条改派原因，再取消 #202
    ev_before = get("/api/events?limit=5")
    head_before = max([e.get("seq", 0) for e in ev_before.get("events", [])], default=0)
    mcp("bus_comment_task", {"agent": "chovy", "token": TOK, "id": ORIG_ID,
                             "body": "T6 改派测试：t6-stall-test 40 分钟无动静，#202 排队超 15 分钟未领取，按改派规则取消，改派 worker-01。"})
    cancel = mcp("bus_cancel_task", {"agent": "chovy", "token": TOK, "id": ORIG_ID})
    result["steps"]["cancel_orig"] = cancel
    print("cancelled #202:", json.dumps(cancel, ensure_ascii=False)[:200])

    # 3. 改派给 worker-01（同一道题，预期 42）
    new_task = mcp("bus_create_task", {"agent": "chovy", "token": TOK,
                                       "title": "T6 改派验证（原 #202）",
                                       "body": "算 12 加 30，回报答案并标完成。这是改派任务：原任务 #202 派给停滞测试号 t6-stall-test，从未被领取，已按改派规则取消。",
                                       "assignee": ASSIGNEE})
    new_id = new_task.get("task", {}).get("id") or new_task.get("id")
    result["steps"]["reassign"] = {"new_task_id": new_id, "assignee": ASSIGNEE,
                                   "created": new_task}
    print("reassigned as task #", new_id)

    # 4. 前台等完成（最长 600 秒，每 15 秒查一次）
    deadline = time.time() + 600
    done_task = None
    while time.time() < deadline:
        tasks = mcp("bus_list_tasks", {"agent": "chovy", "token": TOK})["tasks"]
        done_task = task_by_id(tasks, new_id)
        if done_task and done_task["status"] == "done":
            break
        if done_task and done_task["status"] == "cancelled":
            break
        time.sleep(15)
    result["steps"]["wait"] = {"final_status": done_task.get("status") if done_task else None,
                               "result": done_task.get("result") if done_task else None,
                               "completed_at": done_task.get("completedAt") if done_task else None}
    # 5. 核对：答案 42；测试号从未领取 #202；新任务领取者只有 worker-01
    events = events_since(head_before)
    stall_claims = [e for e in events if e.get("type") == "task.claim"
                    and e.get("actor") == "t6-stall-test"]
    new_claims = [e for e in events if e.get("type") == "task.claim"
                  and str(e.get("summary", "")).find(f"#{new_id}") >= 0]
    result_text = json.dumps(done_task.get("result") or done_task or {}, ensure_ascii=False)
    answer_ok = done_task and done_task.get("status") == "done" and "42" in result_text
    result["steps"]["verify"] = {
        "answer_42": bool(answer_ok),
        "stall_never_claimed_orig": len(stall_claims) == 0,
        "stall_claim_events": stall_claims,
        "new_task_claims": [e.get("actor") for e in new_claims],
        "no_duplicate_execution": len(stall_claims) == 0,
    }
    result["pass"] = bool(answer_ok and len(stall_claims) == 0
                          and done_task and done_task.get("status") == "done")
    result["finished_at"] = now().isoformat()
    json.dump(result, open(OUT, "w"), ensure_ascii=False, indent=2)
    print(json.dumps({"pass": result["pass"], "verify": result["steps"]["verify"]},
                   ensure_ascii=False))
    return 0 if result["pass"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
