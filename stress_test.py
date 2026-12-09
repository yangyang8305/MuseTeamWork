#!/usr/bin/env python3
"""Fleet stress test: burst concurrency, sustained load, heavy tasks.

Phase 1: 20 tasks at once (10 per worker).
Phase 2: 2 tasks every 20 s x 10 rounds (one per worker each round).
Phase 3: 4 heavy tasks (2 per worker), ~300-word writing each.
Records claim/complete latencies and correctness into stress-results.json.

Retry policy (shared with the watch loop): open_retry() below uses
exponential backoff, 7 attempts, sleeps 0/5/10/20/40/80/160 s
(total ~5 min). The watch loop imports this module and reuses
open_retry / RETRY_DELAYS instead of keeping its own copy, so the
stress test and the watch share one implementation. Run
`python3 stress_test.py --selftest` to run the unit tests (no network,
no real sleeping).
"""
import json
import os
import sys
import time
from datetime import datetime, timezone
import urllib.request

BASE = "http://100.126.115.63:8377"
HERE = os.path.dirname(os.path.abspath(__file__))
hp = os.environ.get("HTTPS_PROXY", "")
# 3130 组网口不需 egress 凭证：只取 host（2026-12-09 22:49 轮定位：凭证轮换后
# 过期凭证会被拒；urllib 会把代理 URL 里的 userinfo 转成 Proxy-Authorization 头）。
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
PROXY = "http://%s:3130" % _host if _host else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {})
)


# --- Shared retry implementation (stress test + watch loop) ---

def retry_delays(attempts=7, base=5, factor=2):
    """Sleeps (seconds) before each attempt: 0 first, then base * factor**i.

    Default: (0, 5, 10, 20, 40, 80, 160) -- 7 attempts, sleeps sum to
    315 s (~5 min), each delay after the first doubling the previous one.
    """
    return tuple(0 if i == 0 else base * factor ** (i - 1) for i in range(attempts))


# The retry schedule both the stress test and the watch loop use.
RETRY_DELAYS = retry_delays()


def open_retry(req, timeout=30, sleep=time.sleep, delays=None, opener=None):
    # A long stress run must survive transient connection drops instead of
    # dying on the first RemoteDisconnected (happened 2026-11-30).
    # `sleep` and `opener` are injectable so unit tests can verify the
    # backoff schedule without actually sleeping or touching the network.
    last = None
    for wait in (RETRY_DELAYS if delays is None else delays):
        if wait:
            sleep(wait)
        try:
            with (opener or OPENER).open(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:
            last = e
    raise last


_CREDS = None


def _creds():
    # Read lazily so importing this module (e.g. the watch loop reusing
    # open_retry / RETRY_DELAYS) does not need the credential files.
    global _CREDS
    if _CREDS is None:
        _CREDS = (
            open(os.path.join(HERE, "relay-key.txt")).read().strip(),
            open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip(),
        )
    return _CREDS


def mcp(name, args, timeout=30):
    key, tok = _creds()
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": args}}).encode()
    req = urllib.request.Request(BASE + "/mcp", data=body, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": key, "x-agent-token": tok})
    d = json.loads(open_retry(req, timeout).decode())
    return json.loads(d["result"]["content"][0]["text"])


def events(limit=300):
    key, tok = _creds()
    req = urllib.request.Request(BASE + f"/api/events?limit={limit}",
                                 headers={"x-bus-key": key, "x-agent-token": tok})
    return json.loads(open_retry(req).decode()).get("events", [])


def ts(s):
    return datetime.strptime(s, "%Y-%m-%dT%H:%M:%S.%fZ").replace(tzinfo=timezone.utc).timestamp()


def create(assignee, title, body):
    _, tok = _creds()
    t = mcp("bus_create_task", {"agent": "chovy", "token": tok, "title": title,
                                "body": body, "assignee": assignee})
    return t["id"], t["createdAt"]


def snapshot(ids):
    _, tok = _creds()
    tasks = {t["id"]: t for t in mcp("bus_list_tasks", {"agent": "chovy", "token": tok})["tasks"]}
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


def main():
    results = {}

    # Preflight: both workers must be present (lastSeen within 10 min), else abort
    # instead of locking tasks into 2-hour leases on a dead member (2026-11-30 lesson).
    _, tok = _creds()
    agents = {a["name"]: a for a in mcp("bus_agents", {"agent": "chovy", "token": tok})["agents"]}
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


# --- Unit tests for the backoff schedule (no network, no real sleep) ---

class _FakeResponse:
    def __init__(self, payload):
        self._payload = payload

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def read(self):
        return self._payload


class _FakeOpener:
    """Fails the first `fail_times` opens, then succeeds."""

    def __init__(self, fail_times, payload=b"ok"):
        self.fail_times = fail_times
        self.payload = payload
        self.calls = 0

    def open(self, req, timeout=None):
        self.calls += 1
        if self.calls <= self.fail_times:
            raise ConnectionError("simulated drop %d" % self.calls)
        return _FakeResponse(self.payload)


def _test_retry_delays_table():
    assert retry_delays() == (0, 5, 10, 20, 40, 80, 160), retry_delays()
    assert RETRY_DELAYS == (0, 5, 10, 20, 40, 80, 160)
    assert sum(retry_delays()) == 315  # ~5 min of total backoff
    assert len(retry_delays()) == 7  # 7 attempts
    d = retry_delays()
    assert all(d[i + 1] == 2 * d[i] for i in range(1, len(d) - 1))  # doubling


def _test_open_retry_first_try_no_sleep():
    sleeps = []
    op = _FakeOpener(0)
    assert open_retry(object(), sleep=sleeps.append, opener=op) == b"ok"
    assert sleeps == []
    assert op.calls == 1


def _test_open_retry_succeeds_after_drops():
    sleeps = []
    op = _FakeOpener(2)
    assert open_retry(object(), sleep=sleeps.append, opener=op) == b"ok"
    assert sleeps == [5, 10]  # only the waits actually needed
    assert op.calls == 3


def _test_open_retry_exhausts_full_schedule():
    sleeps = []
    op = _FakeOpener(99)
    try:
        open_retry(object(), sleep=sleeps.append, opener=op)
    except ConnectionError:
        pass
    else:
        raise AssertionError("open_retry should raise after all attempts")
    assert sleeps == [5, 10, 20, 40, 80, 160]  # full ~5 min schedule
    assert op.calls == 7


def _test_open_retry_custom_delays():
    sleeps = []
    op = _FakeOpener(1)
    out = open_retry(object(), sleep=sleeps.append, opener=op, delays=(0, 3))
    assert out == b"ok"
    assert sleeps == [3]
    assert op.calls == 2


def run_self_tests():
    tests = [(name, fn) for name, fn in sorted(globals().items())
             if name.startswith("_test_")]
    passed, failed = [], []
    for name, fn in tests:
        try:
            fn()
        except Exception as e:
            failed.append((name, repr(e)))
            print(f"FAIL {name}: {e!r}")
        else:
            passed.append(name)
            print(f"PASS {name}")
    print(f"selftest: {len(passed)} passed, {len(failed)} failed")
    return passed, failed


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        _, failed = run_self_tests()
        raise SystemExit(1 if failed else 0)
    main()
