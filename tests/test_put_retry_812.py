#!/usr/bin/env python3
"""Tests for task #812 put_retry.py fixes + ws-file.py switch -- stub relay.

Covers the #812 acceptance items with an in-memory stub MCP endpoint
(no live traffic):

  1. empty reply + already landed -> confirm, NO re-put
  2. empty reply + not landed    -> retry exactly once, succeed
  3. agent parameter defaults to "worker-02" (member callers unchanged)
  4. agent="chovy": the put is recorded under chovy (stub updatedBy)
  5. read-back (workspace_get_file) carries the same agent AND token
  6. create_task_verified with agent="chovy" dispatches as chovy
  7. undecided outcome -> ConfirmFailed (loud fail, never silent loss)
  8. read-back mismatch -> ConfirmFailed, no retry
  9. ws-file.py put path uses put_file_verified (agent worker-01)

Control: run this file with PYTHONPATH=<baseline-796 dir> and tests
3-6 and 9 must FAIL (no agent kwarg; read-back carries no agent/token).

Run:  PYTHONPATH=<dir holding put_retry.py> python3 test_put_retry_812.py
      (without PYTHONPATH it falls back to the put_retry.py next to tests/)
Exit 0 iff every test passes.
"""
import hashlib
import importlib.util
import os
import sys

try:
    import put_retry
except ImportError:
    sys.path.insert(0, os.path.join(
        os.path.dirname(os.path.abspath(__file__)), ".."))
    import put_retry
from put_retry import ConfirmFailed, create_task_verified, put_file_verified

PAYLOAD = ("812-ACCEPTANCE-PAYLOAD:" + "x" * 1000) * 10  # deterministic
PSHA = hashlib.sha256(PAYLOAD.encode()).hexdigest()


class Stub:
    """In-memory relay: files carry updatedBy == the agent that put them."""

    def __init__(self):
        self.reset("ok")

    def reset(self, mode="ok", **kw):
        self.files = {}          # path -> {"text": str, "updatedBy": str}
        self.tasks = []
        self.next_task_id = 2000
        self.mode = mode
        self.store_on_drop = kw.get("store_on_drop", False)
        self.put_counts = {}
        self.get_counts = {}
        self.create_count = 0
        self.calls = []          # (tool, args) for every call
        self._put_seen = set()
        self._create_seen = False
        self._get_seen = set()

    def __call__(self, tool, args):
        self.calls.append((tool, dict(args)))
        if tool == "workspace_put_file":
            return self._put(args)
        if tool == "workspace_get_file":
            return self._get(args)
        if tool == "bus_create_task":
            return self._create(args)
        if tool == "bus_list_tasks":
            return {"tasks": self.tasks}
        raise RuntimeError(f"unknown tool {tool}")

    def _put(self, args):
        path = args["path"]
        self.put_counts[path] = self.put_counts.get(path, 0) + 1
        first = path not in self._put_seen
        self._put_seen.add(path)
        if self.mode == "drop_first_put" and first:
            if self.store_on_drop:
                self.files[path] = {"text": args["text"],
                                    "updatedBy": args.get("agent")}
            raise ConnectionResetError("empty reply: connection reset")
        if self.mode == "drop_all":
            raise ConnectionResetError("empty reply: connection reset")
        self.files[path] = {"text": args["text"],
                            "updatedBy": args.get("agent")}
        return {"path": path, "bytes": len(args["text"].encode())}

    def _get(self, args):
        path = args["path"]
        self.get_counts[path] = self.get_counts.get(path, 0) + 1
        first = path not in self._get_seen
        self._get_seen.add(path)
        if self.mode == "drop_all":
            raise ConnectionResetError("empty reply: connection reset")
        if self.mode == "corrupt_get_once" and first and path in self.files:
            return {"path": path, "text": "x" * len(self.files[path]["text"])}
        if path not in self.files:
            return {"_raw": f"Error: file not found: {path}"}
        return {"path": path, "text": self.files[path]["text"]}

    def _create(self, args):
        self.create_count += 1
        first = not self._create_seen
        self._create_seen = True
        if self.mode == "drop_first_create" and first:
            if self.store_on_drop:
                self.tasks.append({"id": self.next_task_id,
                                   "title": args["title"],
                                   "assignee": args.get("assignee"),
                                   "status": "queued",
                                   "createdAt": "2026-12-10T10:00:00.000Z",
                                   "createdBy": args.get("agent")})
                self.next_task_id += 1
            raise ConnectionResetError("empty reply: connection reset")
        task = {"id": self.next_task_id, "title": args["title"],
                "assignee": args.get("assignee"), "status": "queued",
                "createdAt": "2026-12-10T10:00:00.000Z",
                "createdBy": args.get("agent")}
        self.next_task_id += 1
        self.tasks.append(task)
        return task


STUB = Stub()
RESULTS = []
KW = dict(confirm_delay_s=0, confirm_retries=2)


def check(name, ok, detail=""):
    RESULTS.append((name, ok))
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f" -- {detail}" if detail else ""))


def run(name, fn):
    """Run one test; any unexpected exception counts as FAIL, not a crash."""
    try:
        ok, detail = fn()
    except Exception as e:  # noqa: BLE001 - test harness: record, don't crash
        ok, detail = False, f"{type(e).__name__}: {e}"
    check(name, ok, detail)


def get_calls(tool):
    return [a for t, a in STUB.calls if t == tool]


def t1():
    STUB.reset("drop_first_put", store_on_drop=True)
    r = put_file_verified(STUB, "t/landed.b64", PAYLOAD, **KW)
    return (r["outcome"] == "timeout_confirmed" and r["attempts"] == 1
            and STUB.put_counts.get("t/landed.b64") == 1
            and STUB.files["t/landed.b64"]["text"] == PAYLOAD,
            f"outcome={r['outcome']} puts={STUB.put_counts.get('t/landed.b64')}")


def t2():
    STUB.reset("drop_first_put", store_on_drop=False)
    r = put_file_verified(STUB, "t/retry.b64", PAYLOAD, **KW)
    return (r["outcome"] == "created" and r["attempts"] == 2
            and STUB.put_counts.get("t/retry.b64") == 2
            and STUB.files["t/retry.b64"]["text"] == PAYLOAD,
            f"outcome={r['outcome']} attempts={r['attempts']}")


def t3():
    STUB.reset("ok")
    r = put_file_verified(STUB, "t/default.b64", PAYLOAD, **KW)
    puts = get_calls("workspace_put_file")
    gets = get_calls("workspace_get_file")
    return (puts and puts[0].get("agent") == "worker-02"
            and gets and gets[0].get("agent") == "worker-02"
            and r.get("agent") == "worker-02",
            f"put agent={puts[0].get('agent') if puts else None} "
            f"get agent={gets[0].get('agent') if gets else None}")


def t4():
    STUB.reset("ok")
    r = put_file_verified(STUB, "t/chovy.b64", PAYLOAD, agent="chovy", **KW)
    return (STUB.files["t/chovy.b64"]["updatedBy"] == "chovy"
            and r.get("agent") == "chovy",
            f"updatedBy={STUB.files['t/chovy.b64']['updatedBy']}")


def t5():
    STUB.reset("ok")
    put_file_verified(STUB, "t/tok.b64", PAYLOAD, agent="chovy",
                      token="TOK-812", **KW)
    gets = get_calls("workspace_get_file")
    puts = get_calls("workspace_put_file")
    ok = (gets and gets[0].get("agent") == "chovy"
          and gets[0].get("token") == "TOK-812"
          and puts and puts[0].get("agent") == "chovy"
          and puts[0].get("token") == "TOK-812")
    if not ok:
        return False, f"get args={gets[0] if gets else None}"
    STUB.reset("ok")
    put_file_verified(STUB, "t/notok.b64", PAYLOAD, **KW)
    gets = get_calls("workspace_get_file")
    return (gets and "token" not in gets[0],
            f"get args={gets[0] if gets else None} (token=None sends no token)")


def t6():
    STUB.reset("ok")
    r = create_task_verified(STUB, "probe-812", "body", "worker-01",
                             agent="chovy", confirm_delay_s=0)
    creates = get_calls("bus_create_task")
    return (creates and creates[0].get("agent") == "chovy"
            and STUB.tasks[0]["createdBy"] == "chovy"
            and r.get("outcome") == "created",
            f"create agent={creates[0].get('agent') if creates else None}")


def t7():
    STUB.reset("drop_all")
    try:
        put_file_verified(STUB, "t/dead.b64", PAYLOAD, **KW)
        return False, "no exception"
    except ConfirmFailed as e:
        return (STUB.put_counts.get("t/dead.b64") == 1 and "by hand" in str(e),
                f"puts={STUB.put_counts.get('t/dead.b64')} err={str(e)[:60]}")


def t8():
    STUB.reset("corrupt_get_once")
    try:
        put_file_verified(STUB, "t/corrupt.b64", PAYLOAD, **KW)
        return False, "no exception"
    except ConfirmFailed as e:
        return (STUB.put_counts.get("t/corrupt.b64") == 1 and "mismatch" in str(e),
                f"puts={STUB.put_counts.get('t/corrupt.b64')}")


def t9():
    STUB.reset("ok")
    spec = importlib.util.spec_from_file_location(
        "ws_file_812",
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ws-file.py"))
    ws = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ws)
    ws.mcp_call = STUB  # stub replaces the real MCP transport
    ws.put_file("t/ws.b64", None, text=PAYLOAD, agent="worker-01")
    puts = get_calls("workspace_put_file")
    return (STUB.files.get("t/ws.b64", {}).get("text") == PAYLOAD
            and STUB.files["t/ws.b64"]["updatedBy"] == "worker-01"
            and puts and puts[0].get("agent") == "worker-01",
            f"updatedBy={STUB.files.get('t/ws.b64', {}).get('updatedBy')}")


def main():
    run("1 empty reply + landed: confirm, no re-put", t1)
    run("2 empty reply + not landed: retry once, succeed", t2)
    run("3 agent defaults to worker-02 (put + read-back)", t3)
    run("4 agent=chovy: stored file updatedBy is chovy", t4)
    run("5 read-back carries agent + token; token=None sends none", t5)
    run("6 create_task_verified agent=chovy dispatches as chovy", t6)
    run("7 all calls drop: ConfirmFailed, loud fail", t7)
    run("8 read-back mismatch: ConfirmFailed, no retry", t8)
    run("9 ws-file.py put uses put_file_verified as worker-01", t9)
    failed = [n for n, ok in RESULTS if not ok]
    print(f"\n{len(RESULTS) - len(failed)} of {len(RESULTS)} passed"
          + (f"; FAILED: {failed}" if failed else ""))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
