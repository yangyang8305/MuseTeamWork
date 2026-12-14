#!/usr/bin/env python3
"""Tests for task #796 put_retry.py -- stub relay, no live traffic.

The stub is an in-memory MCP endpoint (workspace_put_file,
workspace_get_file, bus_create_task, bus_list_tasks) with fault
injection, and the client under test is the REAL bus.mcp_call
repointed at the stub, so transport behaviour is genuine: an empty
reply surfaces as RemoteDisconnected, a 408 as HTTPError, a stalled
response as a client timeout.

Fault modes (stub.mode):
  ok                 everything works
  drop_first_put     first put per path: optionally store, then close
                     the connection without any response (empty reply)
  408_first_put      first put per path: HTTP 408 BODY_TIMEOUT, not stored
  delay_put          put stores the file, then sleeps before responding
  drop_all           every request closes without a response
  corrupt_get_once   first get per path returns wrong bytes
  drop_first_create  first create: optionally create, then empty reply

Run:  python3 tests/test_put_retry_796.py
Exit 0 iff every test passes.
"""
import functools
import hashlib
import http.server
import json
import os
import socket
import sys
import threading
import time
import urllib.request
from datetime import datetime, timezone

HERE = os.path.expanduser("~/workspace/muse-fleet")
WORK = os.path.join(HERE, "task-796", "work")
sys.path.insert(0, HERE)
sys.path.insert(0, WORK)
try:
    import bus as busmod
except ImportError:
    # 总管适配（2026-12-10 08:49 轮）：仓库里没有成员侧 bus.py（成员接入工具），
    # 为使本文件在 `python3 -m unittest discover -s tests` 下能 import（只 import、
    # 不计入套件数，沿 test_p0fix.py / test_p1p2fix.py 同款“独立跑”口径），
    # bus 缺失时以内联同款 mcp_call（与 watch2.py 同一接口：BASE/OPENER/
    # mcp_call）补位；测试运行时 BASE/OPENER 会被重指到本地桩，补位不走现网。
    import types as _types
    busmod = _types.SimpleNamespace(
        BASE="http://127.0.0.1:1",
        OPENER=urllib.request.build_opener(urllib.request.ProxyHandler({})),
    )
    def _mcp_call(name, args, timeout=20):
        import json as _json
        body = _json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                            "params": {"name": name, "arguments": args}}).encode()
        req = urllib.request.Request(busmod.BASE + "/mcp", data=body, headers={
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream"})
        with busmod.OPENER.open(req, timeout=timeout) as r:
            d = _json.loads(r.read().decode())
        return _json.loads(d["result"]["content"][0]["text"])
    busmod.mcp_call = _mcp_call
import put_retry
from put_retry import ConfirmFailed, create_task_verified, put_file_verified

try:
    PAYLOAD = open(os.path.join(WORK, "probe-payload.b64")).read()
except OSError:
    # Phase4 清理（ab59373）删了 task-796/ 夹具目录；载荷内容不参与断言
    # （只验长度、sha 自洽与桩内逐字相等），缺失时确定性生成同长载荷。
    import base64 as _b64
    PAYLOAD = _b64.b64encode(bytes(range(256)) * 854).decode()[:291248]
assert len(PAYLOAD) == 291248
PSHA = hashlib.sha256(PAYLOAD.encode()).hexdigest()


class Stub:
    def __init__(self):
        self.files = {}
        self.tasks = []
        self.next_task_id = 1000
        self.mode = "ok"
        self.store_on_drop = False
        self.delay_s = 5
        self.put_counts = {}
        self.create_count = 0
        self.get_counts = {}
        self.requests = 0
        self._put_seen = set()
        self._create_seen = False
        self._get_seen = set()

    def reset(self, mode="ok", **kw):
        self.files = {}
        self.tasks = []
        self.next_task_id = 1000
        self.mode = mode
        self.store_on_drop = kw.get("store_on_drop", False)
        self.delay_s = kw.get("delay_s", 5)
        self.put_counts = {}
        self.create_count = 0
        self.get_counts = {}
        self.requests = 0
        self._put_seen = set()
        self._create_seen = False
        self._get_seen = set()


STUB = Stub()


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def _send_json(self, status, obj):
        body = json.dumps(obj).encode()
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _drop(self):
        # Empty reply: close without sending anything.
        self.close_connection = True
        try:
            self.connection.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        try:
            self.connection.close()
        except OSError:
            pass

    def do_POST(self):
        try:
            STUB.requests += 1
            n = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(n) if n else b""
            msg = json.loads(raw.decode())
            tool = msg["params"]["name"]
            args = msg["params"].get("arguments", {})
            if STUB.mode == "drop_all":
                return self._drop()
            if tool == "workspace_put_file":
                return self._put(args)
            if tool == "workspace_get_file":
                return self._get(args)
            if tool == "bus_create_task":
                return self._create(args)
            if tool == "bus_list_tasks":
                return self._send_json(200, {"jsonrpc": "2.0", "id": 1, "result": {
                    "content": [{"type": "text",
                                 "text": json.dumps({"tasks": STUB.tasks})}]}})
            return self._send_json(200, {"jsonrpc": "2.0", "id": 1, "result": {
                "content": [{"type": "text", "text": json.dumps(
                    {"error": f"unknown tool: {tool}"})}]}})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:
            # Never leak a stack into a response; tests assert on client side.
            try:
                self._send_json(500, {"error": "stub error"})
            except Exception:
                pass

    def _result(self, obj):
        return {"jsonrpc": "2.0", "id": 1, "result": {
            "content": [{"type": "text", "text": json.dumps(obj)}]}}

    def _put(self, args):
        path = args["path"]
        STUB.put_counts[path] = STUB.put_counts.get(path, 0) + 1
        first = path not in STUB._put_seen
        STUB._put_seen.add(path)
        if STUB.mode == "drop_first_put" and first:
            if STUB.store_on_drop:
                STUB.files[path] = args["text"]
            return self._drop()
        if STUB.mode == "408_first_put" and first:
            return self._send_json(408, {"error": "request body timeout (limit 30000 ms)",
                                         "code": "BODY_TIMEOUT"})
        if STUB.mode == "delay_put" and first:
            STUB.files[path] = args["text"]
            time.sleep(STUB.delay_s)
            return self._send_json(200, self._result(
                {"path": path, "bytes": len(args["text"].encode())}))
        STUB.files[path] = args["text"]
        return self._send_json(200, self._result(
            {"path": path, "bytes": len(args["text"].encode())}))

    def _get(self, args):
        path = args["path"]
        STUB.get_counts[path] = STUB.get_counts.get(path, 0) + 1
        first = path not in STUB._get_seen
        STUB._get_seen.add(path)
        if STUB.mode == "corrupt_get_once" and first and path in STUB.files:
            return self._send_json(200, self._result(
                {"path": path, "text": "x" * len(STUB.files[path])}))
        if path not in STUB.files:
            return self._send_json(200, self._result(
                {"_raw": f"Error: file not found: {path}"}))
        return self._send_json(200, self._result(
            {"path": path, "text": STUB.files[path]}))

    def _create(self, args):
        STUB.create_count += 1
        first = not STUB._create_seen
        STUB._create_seen = True
        if STUB.mode == "drop_first_create" and first:
            if STUB.store_on_drop:
                STUB.tasks.append({
                    "id": STUB.next_task_id, "title": args["title"],
                    "body": args.get("body", ""), "assignee": args.get("assignee"),
                    "status": "queued",
                    "createdAt": datetime.now(timezone.utc).strftime(
                        "%Y-%m-%dT%H:%M:%S.000Z")})
                STUB.next_task_id += 1
            return self._drop()
        task = {"id": STUB.next_task_id, "title": args["title"],
                "body": args.get("body", ""), "assignee": args.get("assignee"),
                "status": "queued",
                "createdAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")}
        STUB.next_task_id += 1
        STUB.tasks.append(task)
        return self._send_json(200, self._result(task))


def start_stub():
    import urllib.request
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    busmod.BASE = f"http://127.0.0.1:{srv.server_address[1]}"
    busmod.OPENER = urllib.request.build_opener(
        urllib.request.ProxyHandler({}))
    return srv


RESULTS = []


def check(name, ok, detail=""):
    RESULTS.append((name, ok))
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f" -- {detail}" if detail else ""))


def mcp_timeout(seconds):
    return functools.partial(busmod.mcp_call, timeout=seconds)


def main():
    start_stub()
    kw = dict(confirm_delay_s=0.1)

    # 1. fast 291KB put: first attempt, read-back MATCH, no retry.
    STUB.reset("ok")
    r = put_file_verified(mcp_timeout(30), "t/big.b64", PAYLOAD, **kw)
    check("1 fast 291KB put succeeds first attempt, read-back sha MATCH",
          r["outcome"] == "created" and r["attempts"] == 1
          and r["sha256"] == PSHA and STUB.put_counts.get("t/big.b64") == 1
          and STUB.files["t/big.b64"] == PAYLOAD,
          f"outcome={r['outcome']} attempts={r['attempts']}")

    # 2. empty reply, file NOT landed: retry once, succeed, single copy.
    STUB.reset("drop_first_put", store_on_drop=False)
    r = put_file_verified(mcp_timeout(30), "t/retry.b64", PAYLOAD, **kw)
    check("2 empty reply + not landed: retry once, succeed, single copy",
          r["outcome"] == "created" and r["attempts"] == 2
          and r["sha256"] == PSHA and STUB.put_counts.get("t/retry.b64") == 2
          and STUB.files["t/retry.b64"] == PAYLOAD,
          f"outcome={r['outcome']} attempts={r['attempts']}")

    # 3. empty reply, file LANDED: confirm, no re-put.
    STUB.reset("drop_first_put", store_on_drop=True)
    r = put_file_verified(mcp_timeout(30), "t/landed.b64", PAYLOAD, **kw)
    check("3 empty reply + landed: confirm via read-back, no re-put",
          r["outcome"] == "timeout_confirmed" and r["attempts"] == 1
          and STUB.put_counts.get("t/landed.b64") == 1
          and STUB.files["t/landed.b64"] == PAYLOAD,
          f"outcome={r['outcome']} puts={STUB.put_counts.get('t/landed.b64')}")

    # 4. HTTP 408 first: treated as not landed, retry succeeds.
    STUB.reset("408_first_put")
    r = put_file_verified(mcp_timeout(30), "t/408.b64", PAYLOAD, **kw)
    check("4 HTTP 408 BODY_TIMEOUT first: retry once, succeed",
          r["outcome"] == "created" and r["attempts"] == 2
          and STUB.put_counts.get("t/408.b64") == 2
          and STUB.files["t/408.b64"] == PAYLOAD,
          f"outcome={r['outcome']} attempts={r['attempts']}")

    # 5. client timeout (server stalls 5s, client 2s), file landed: confirm.
    STUB.reset("delay_put", delay_s=5)
    r = put_file_verified(mcp_timeout(2), "t/slow.b64", PAYLOAD, **kw)
    check("5 client timeout + landed: confirm, no duplicate put",
          r["outcome"] == "timeout_confirmed" and r["attempts"] == 1
          and STUB.put_counts.get("t/slow.b64") == 1
          and STUB.files["t/slow.b64"] == PAYLOAD,
          f"outcome={r['outcome']} puts={STUB.put_counts.get('t/slow.b64')}")

    # 6. every call drops: ConfirmFailed with manual-check hint, no blind retry.
    # The stub drops at the dispatcher, so the put never reaches the tool
    # handler: exactly 3 requests total (1 put + 2 confirm reads), no 2nd put.
    STUB.reset("drop_all")
    try:
        put_file_verified(mcp_timeout(30), "t/dead.b64", PAYLOAD, **kw)
        check("6 all calls drop: ConfirmFailed, no blind retry", False, "no exception")
    except ConfirmFailed as e:
        check("6 all calls drop: ConfirmFailed, no blind retry",
              STUB.requests == 3 and "by hand" in str(e),
              f"requests={STUB.requests} err={str(e)[:80]}")

    # 7. dispatch: create drops but task WAS created -> confirm, no duplicate.
    STUB.reset("drop_first_create", store_on_drop=True)
    r = create_task_verified(mcp_timeout(30), "probe-796-dup", "body",
                             "worker-02", confirm_delay_s=0.1)
    check("7 dispatch timeout + created: confirm, no duplicate task",
          r.get("outcome") == "timeout_confirmed" and STUB.create_count == 1
          and len(STUB.tasks) == 1 and r.get("id") == STUB.tasks[0]["id"],
          f"outcome={r.get('outcome')} creates={STUB.create_count}")

    # 8. dispatch: create drops, task NOT created -> ConfirmFailed, no re-create.
    STUB.reset("drop_first_create", store_on_drop=False)
    try:
        create_task_verified(mcp_timeout(30), "probe-796-nodup", "body",
                             "worker-02", confirm_delay_s=0.1)
        check("8 dispatch timeout + not created: ConfirmFailed, no re-create",
              False, "no exception")
    except ConfirmFailed as e:
        check("8 dispatch timeout + not created: ConfirmFailed, no re-create",
              STUB.create_count == 1 and len(STUB.tasks) == 0
              and "by hand" in str(e),
              f"creates={STUB.create_count} tasks={len(STUB.tasks)}")

    # 9. put answered but read-back bytes differ: ConfirmFailed, no retry.
    STUB.reset("corrupt_get_once")
    try:
        put_file_verified(mcp_timeout(30), "t/corrupt.b64", PAYLOAD, **kw)
        check("9 read-back mismatch: ConfirmFailed, no retry", False, "no exception")
    except ConfirmFailed as e:
        check("9 read-back mismatch: ConfirmFailed, no retry",
              STUB.put_counts.get("t/corrupt.b64") == 1 and "mismatch" in str(e),
              f"puts={STUB.put_counts.get('t/corrupt.b64')} err={str(e)[:80]}")

    failed = [n for n, ok in RESULTS if not ok]
    print(f"\n{len(RESULTS) - len(failed)} of {len(RESULTS)} passed"
          + (f"; FAILED: {failed}" if failed else ""))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
