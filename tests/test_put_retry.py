#!/usr/bin/env python3
"""tests/test_put_retry.py - put_retry 模块合并测试（任务 #1715）。

按 #1680 test consolidation 合并计划第一批两件组：共享区 tests/ 中
put_retry 相关 2 件（test_put_retry_796.py / test_put_retry_812.py，
合计 25402B）合并为一个模块文件候选，只出候选、不删原件、不合入。

脚本型判定与转框架：两件均为脚本型 check 汇总（796 件 check() 12 处
调用、9 个不同 check 名；812 件 run() 9 项、check() 汇总 1 处），
无 unittest 用例。本候选转 unittest 框架：每个不同 check/run 名
转为一个 test 方法（原名作 docstring 保追溯），796 件 check(name,
条件, detail) 转 self.assertTrue(条件, detail)，条件与 detail
表达式逐字保留（分支内同名 check 两处调用均保留）；812 件 t1-t9
函数体逐字保留，方法以 assertTrue(ok, detail) 断言其返回值。
合并前后检查项对账：不同 check/run 名 18 个（9+9）不变。

同名辅助隔离：两件同名 Stub/STUB/PAYLOAD/PSHA/RESULTS/check/main
按节加后缀隔离（Stub796/STUB796/PAYLOAD796 与 Stub812/STUB812/
PAYLOAD812 等），共用加载器一份（sys.path 定位仓库根、put_retry
只导入一次；796 件 bus 缺失时内联 mcp_call 补位口径保留，桩运行时
BASE/OPENER 重指本地桩、不走现网）。

796 件 PAYLOAD 原读成员侧 task-796/work/probe-payload.b64（共享区
与仓库 tests/ 布局均无此夹具，原件在仓库布局 import 即红）；合并
版改为确定性生成同长度 291248 字符载荷，长度断言与 sha 口径不变，
291KB 大载荷场景保留，明说此口径变化。812 件 t9 仍按原口径加载
仓库根 ws-file.py。

分组（编码纪律卡第十二章单体/结合/系统）：
- 单体组：812 节 agent 默认值/透传/token 透传（内存桩，t3-t5）。
- 结合组：812 节内存桩重试确认/派发/agent 写回/ws-file 接缝
  （t1、t2、t6-t9）。
- 系统组：796 节真实 HTTP 桩服务端 + 真实传输（空回包/408/客户端
  超时/全掉线/派发确认/读回不一致，9 项）。

运行：python3 -m unittest discover -s tests -v
（put_retry.py 与 ws-file.py 须在仓库根。）
"""
import functools
import hashlib
import http.server
import importlib.util
import json
import os
import socket
import sys
import threading
import time
import types
import unittest
import urllib.request
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

try:
    import bus as busmod
except ImportError:
    # 仓库里没有成员侧 bus.py 时内联同款 mcp_call 补位（796 件原口径）；
    # 测试运行时 BASE/OPENER 重指本地桩，补位不走现网。
    busmod = types.SimpleNamespace(
        BASE="http://127.0.0.1:1",
        OPENER=urllib.request.build_opener(urllib.request.ProxyHandler({})),
    )
    def _mcp_call(name, args, timeout=20):
        body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                           "params": {"name": name, "arguments": args}}).encode()
        req = urllib.request.Request(busmod.BASE + "/mcp", data=body, headers={
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream"})
        with busmod.OPENER.open(req, timeout=timeout) as r:
            d = json.loads(r.read().decode())
        return json.loads(d["result"]["content"][0]["text"])
    busmod.mcp_call = _mcp_call

try:
    import put_retry  # noqa: E402,F401
    from put_retry import ConfirmFailed, create_task_verified, put_file_verified
except ImportError:  # 被测件不在场：整文件明示 skip，不拖死 discover
    ConfirmFailed = create_task_verified = put_file_verified = None

PAYLOAD796 = ("796-ACCEPTANCE-PAYLOAD:" + "x" * 1000) * 300
PAYLOAD796 = PAYLOAD796[:291248]
assert len(PAYLOAD796) == 291248
PSHA796 = hashlib.sha256(PAYLOAD796.encode()).hexdigest()
PAYLOAD812 = ("812-ACCEPTANCE-PAYLOAD:" + "x" * 1000) * 10  # deterministic
PSHA812 = hashlib.sha256(PAYLOAD812.encode()).hexdigest()


# =====================================================================
# 单体组（unit）：812 节 agent/token 透传，内存桩。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_put_retry_812.py（单体部分）
# #812 t3-t5：agent 默认 worker-02、agent=chovy 写回、读回带 agent+token。辅助与 t 函数在结合组节前统一定义（同节符号）。
# ---------------------------------------------------------------------

@unittest.skipUnless(put_file_verified is not None, "put_retry 被测件不在场")
class PutRetry812UnitTests(unittest.TestCase):
    def test_812_3(self):
        """3 agent defaults to worker-02 (put + read-back)"""
        ok, detail = t3_812()
        self.assertTrue(ok, detail)

    def test_812_4(self):
        """4 agent=chovy: stored file updatedBy is chovy"""
        ok, detail = t4_812()
        self.assertTrue(ok, detail)

    def test_812_5(self):
        """5 read-back carries agent + token; token=None sends none"""
        ok, detail = t5_812()
        self.assertTrue(ok, detail)

# =====================================================================
# 结合组（integration）：812 节内存桩重试确认与 ws-file 接缝。
# =====================================================================


# 812 节辅助（原 test_put_retry_812.py，符号加 812 后缀隔离）

class Stub812:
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


STUB812 = Stub812()
KW812 = dict(confirm_delay_s=0, confirm_retries=2)


def get_calls812(tool):
    return [a for t, a in STUB812.calls if t == tool]


def t1_812():
    STUB812.reset("drop_first_put", store_on_drop=True)
    r = put_file_verified(STUB812, "t/landed.b64", PAYLOAD812, **KW812)
    return (r["outcome"] == "timeout_confirmed" and r["attempts"] == 1
            and STUB812.put_counts.get("t/landed.b64") == 1
            and STUB812.files["t/landed.b64"]["text"] == PAYLOAD812,
            f"outcome={r['outcome']} puts={STUB812.put_counts.get('t/landed.b64')}")


def t2_812():
    STUB812.reset("drop_first_put", store_on_drop=False)
    r = put_file_verified(STUB812, "t/retry.b64", PAYLOAD812, **KW812)
    return (r["outcome"] == "created" and r["attempts"] == 2
            and STUB812.put_counts.get("t/retry.b64") == 2
            and STUB812.files["t/retry.b64"]["text"] == PAYLOAD812,
            f"outcome={r['outcome']} attempts={r['attempts']}")


def t3_812():
    STUB812.reset("ok")
    r = put_file_verified(STUB812, "t/default.b64", PAYLOAD812, **KW812)
    puts = get_calls812("workspace_put_file")
    gets = get_calls812("workspace_get_file")
    return (puts and puts[0].get("agent") == "worker-02"
            and gets and gets[0].get("agent") == "worker-02"
            and r.get("agent") == "worker-02",
            f"put agent={puts[0].get('agent') if puts else None} "
            f"get agent={gets[0].get('agent') if gets else None}")


def t4_812():
    STUB812.reset("ok")
    r = put_file_verified(STUB812, "t/chovy.b64", PAYLOAD812, agent="chovy", **KW812)
    return (STUB812.files["t/chovy.b64"]["updatedBy"] == "chovy"
            and r.get("agent") == "chovy",
            f"updatedBy={STUB812.files['t/chovy.b64']['updatedBy']}")


def t5_812():
    STUB812.reset("ok")
    put_file_verified(STUB812, "t/tok.b64", PAYLOAD812, agent="chovy",
                      token="TOK-812", **KW812)
    gets = get_calls812("workspace_get_file")
    puts = get_calls812("workspace_put_file")
    ok = (gets and gets[0].get("agent") == "chovy"
          and gets[0].get("token") == "TOK-812"
          and puts and puts[0].get("agent") == "chovy"
          and puts[0].get("token") == "TOK-812")
    if not ok:
        return False, f"get args={gets[0] if gets else None}"
    STUB812.reset("ok")
    put_file_verified(STUB812, "t/notok.b64", PAYLOAD812, **KW812)
    gets = get_calls812("workspace_get_file")
    return (gets and "token" not in gets[0],
            f"get args={gets[0] if gets else None} (token=None sends no token)")


def t6_812():
    STUB812.reset("ok")
    r = create_task_verified(STUB812, "probe-812", "body", "worker-01",
                             agent="chovy", confirm_delay_s=0)
    creates = get_calls812("bus_create_task")
    return (creates and creates[0].get("agent") == "chovy"
            and STUB812.tasks[0]["createdBy"] == "chovy"
            and r.get("outcome") == "created",
            f"create agent={creates[0].get('agent') if creates else None}")


def t7_812():
    STUB812.reset("drop_all")
    try:
        put_file_verified(STUB812, "t/dead.b64", PAYLOAD812, **KW812)
        return False, "no exception"
    except ConfirmFailed as e:
        return (STUB812.put_counts.get("t/dead.b64") == 1 and "by hand" in str(e),
                f"puts={STUB812.put_counts.get('t/dead.b64')} err={str(e)[:60]}")


def t8_812():
    STUB812.reset("corrupt_get_once")
    try:
        put_file_verified(STUB812, "t/corrupt.b64", PAYLOAD812, **KW812)
        return False, "no exception"
    except ConfirmFailed as e:
        return (STUB812.put_counts.get("t/corrupt.b64") == 1 and "mismatch" in str(e),
                f"puts={STUB812.put_counts.get('t/corrupt.b64')}")


def t9_812():
    STUB812.reset("ok")
    spec = importlib.util.spec_from_file_location(
        "ws_file_812",
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ws-file.py"))
    ws = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ws)
    ws.mcp_call = STUB812  # stub replaces the real MCP transport
    ws.put_file("t/ws.b64", None, text=PAYLOAD812, agent="worker-01")
    puts = get_calls812("workspace_put_file")
    return (STUB812.files.get("t/ws.b64", {}).get("text") == PAYLOAD812
            and STUB812.files["t/ws.b64"]["updatedBy"] == "worker-01"
            and puts and puts[0].get("agent") == "worker-01",
            f"updatedBy={STUB812.files.get('t/ws.b64', {}).get('updatedBy')}")


# ---------------------------------------------------------------------
# 节：test_put_retry_812.py（结合部分）
# #812 t1、t2、t6-t9：落地确认不重传、未落地重试一次、派发 agent、未决/不一致 ConfirmFailed、ws-file 接缝。
# ---------------------------------------------------------------------

@unittest.skipUnless(put_file_verified is not None, "put_retry 被测件不在场")
class PutRetry812IntegrationTests(unittest.TestCase):
    def test_812_1(self):
        """1 empty reply + landed: confirm, no re-put"""
        ok, detail = t1_812()
        self.assertTrue(ok, detail)

    def test_812_2(self):
        """2 empty reply + not landed: retry once, succeed"""
        ok, detail = t2_812()
        self.assertTrue(ok, detail)

    def test_812_6(self):
        """6 create_task_verified agent=chovy dispatches as chovy"""
        ok, detail = t6_812()
        self.assertTrue(ok, detail)

    def test_812_7(self):
        """7 all calls drop: ConfirmFailed, loud fail"""
        ok, detail = t7_812()
        self.assertTrue(ok, detail)

    def test_812_8(self):
        """8 read-back mismatch: ConfirmFailed, no retry"""
        ok, detail = t8_812()
        self.assertTrue(ok, detail)

    def test_812_9(self):
        """9 ws-file.py put uses put_file_verified as worker-01"""
        ok, detail = t9_812()
        self.assertTrue(ok, detail)

# =====================================================================
# 系统组（system）：796 节真实 HTTP 桩 + 真实传输。
# =====================================================================


# 796 节辅助（原 test_put_retry_796.py，符号加 796 后缀隔离）

class Stub796:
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


STUB796 = Stub796()


class Handler796(http.server.BaseHTTPRequestHandler):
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
            STUB796.requests += 1
            n = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(n) if n else b""
            msg = json.loads(raw.decode())
            tool = msg["params"]["name"]
            args = msg["params"].get("arguments", {})
            if STUB796.mode == "drop_all":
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
                                 "text": json.dumps({"tasks": STUB796.tasks})}]}})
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
        STUB796.put_counts[path] = STUB796.put_counts.get(path, 0) + 1
        first = path not in STUB796._put_seen
        STUB796._put_seen.add(path)
        if STUB796.mode == "drop_first_put" and first:
            if STUB796.store_on_drop:
                STUB796.files[path] = args["text"]
            return self._drop()
        if STUB796.mode == "408_first_put" and first:
            return self._send_json(408, {"error": "request body timeout (limit 30000 ms)",
                                         "code": "BODY_TIMEOUT"})
        if STUB796.mode == "delay_put" and first:
            STUB796.files[path] = args["text"]
            time.sleep(STUB796.delay_s)
            return self._send_json(200, self._result(
                {"path": path, "bytes": len(args["text"].encode())}))
        STUB796.files[path] = args["text"]
        return self._send_json(200, self._result(
            {"path": path, "bytes": len(args["text"].encode())}))

    def _get(self, args):
        path = args["path"]
        STUB796.get_counts[path] = STUB796.get_counts.get(path, 0) + 1
        first = path not in STUB796._get_seen
        STUB796._get_seen.add(path)
        if STUB796.mode == "corrupt_get_once" and first and path in STUB796.files:
            return self._send_json(200, self._result(
                {"path": path, "text": "x" * len(STUB796.files[path])}))
        if path not in STUB796.files:
            return self._send_json(200, self._result(
                {"_raw": f"Error: file not found: {path}"}))
        return self._send_json(200, self._result(
            {"path": path, "text": STUB796.files[path]}))

    def _create(self, args):
        STUB796.create_count += 1
        first = not STUB796._create_seen
        STUB796._create_seen = True
        if STUB796.mode == "drop_first_create" and first:
            if STUB796.store_on_drop:
                STUB796.tasks.append({
                    "id": STUB796.next_task_id, "title": args["title"],
                    "body": args.get("body", ""), "assignee": args.get("assignee"),
                    "status": "queued",
                    "createdAt": datetime.now(timezone.utc).strftime(
                        "%Y-%m-%dT%H:%M:%S.000Z")})
                STUB796.next_task_id += 1
            return self._drop()
        task = {"id": STUB796.next_task_id, "title": args["title"],
                "body": args.get("body", ""), "assignee": args.get("assignee"),
                "status": "queued",
                "createdAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")}
        STUB796.next_task_id += 1
        STUB796.tasks.append(task)
        return self._send_json(200, self._result(task))


def start_stub796():
    import urllib.request
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler796)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    busmod.BASE = f"http://127.0.0.1:{srv.server_address[1]}"
    busmod.OPENER = urllib.request.build_opener(
        urllib.request.ProxyHandler({}))
    return srv


def mcp_timeout796(seconds):
    return functools.partial(busmod.mcp_call, timeout=seconds)


# ---------------------------------------------------------------------
# 节：test_put_retry_796.py
# #796 九项：大载荷首传、空回包重试/确认、408、客户端超时、全掉线、派发确认/未决、读回不一致。
# ---------------------------------------------------------------------

@unittest.skipUnless(put_file_verified is not None, "put_retry 被测件不在场")
class PutRetry796SystemTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._srv = start_stub796()

    @classmethod
    def tearDownClass(cls):
        cls._srv.shutdown()
        cls._srv.server_close()

    def test_796_1_fast_291kb_put_first_attempt(self):
        """1 fast 291KB put succeeds first attempt, read-back sha MATCH"""
        kw796 = dict(confirm_delay_s=0.1)
        STUB796.reset("ok")
        r = put_file_verified(mcp_timeout796(30), "t/big.b64", PAYLOAD796, **kw796)
        self.assertTrue(r["outcome"] == "created" and r["attempts"] == 1
              and r["sha256"] == PSHA796 and STUB796.put_counts.get("t/big.b64") == 1
              and STUB796.files["t/big.b64"] == PAYLOAD796,
              f"outcome={r['outcome']} attempts={r['attempts']}")

    def test_796_2_empty_reply_not_landed_retry_once(self):
        """2 empty reply + not landed: retry once, succeed, single copy"""
        kw796 = dict(confirm_delay_s=0.1)
        STUB796.reset("drop_first_put", store_on_drop=False)
        r = put_file_verified(mcp_timeout796(30), "t/retry.b64", PAYLOAD796, **kw796)
        self.assertTrue(r["outcome"] == "created" and r["attempts"] == 2
              and r["sha256"] == PSHA796 and STUB796.put_counts.get("t/retry.b64") == 2
              and STUB796.files["t/retry.b64"] == PAYLOAD796,
              f"outcome={r['outcome']} attempts={r['attempts']}")

    def test_796_3_empty_reply_landed_confirm_no_reput(self):
        """3 empty reply + landed: confirm via read-back, no re-put"""
        kw796 = dict(confirm_delay_s=0.1)
        STUB796.reset("drop_first_put", store_on_drop=True)
        r = put_file_verified(mcp_timeout796(30), "t/landed.b64", PAYLOAD796, **kw796)
        self.assertTrue(r["outcome"] == "timeout_confirmed" and r["attempts"] == 1
              and STUB796.put_counts.get("t/landed.b64") == 1
              and STUB796.files["t/landed.b64"] == PAYLOAD796,
              f"outcome={r['outcome']} puts={STUB796.put_counts.get('t/landed.b64')}")

    def test_796_4_http_408_retry_once(self):
        """4 HTTP 408 BODY_TIMEOUT first: retry once, succeed"""
        kw796 = dict(confirm_delay_s=0.1)
        STUB796.reset("408_first_put")
        r = put_file_verified(mcp_timeout796(30), "t/408.b64", PAYLOAD796, **kw796)
        self.assertTrue(r["outcome"] == "created" and r["attempts"] == 2
              and STUB796.put_counts.get("t/408.b64") == 2
              and STUB796.files["t/408.b64"] == PAYLOAD796,
              f"outcome={r['outcome']} attempts={r['attempts']}")

    def test_796_5_client_timeout_landed_confirm(self):
        """5 client timeout + landed: confirm, no duplicate put"""
        kw796 = dict(confirm_delay_s=0.1)
        STUB796.reset("delay_put", delay_s=5)
        r = put_file_verified(mcp_timeout796(2), "t/slow.b64", PAYLOAD796, **kw796)
        self.assertTrue(r["outcome"] == "timeout_confirmed" and r["attempts"] == 1
              and STUB796.put_counts.get("t/slow.b64") == 1
              and STUB796.files["t/slow.b64"] == PAYLOAD796,
              f"outcome={r['outcome']} puts={STUB796.put_counts.get('t/slow.b64')}")

    def test_796_6_all_calls_drop_confirm_failed(self):
        """6 all calls drop: ConfirmFailed, no blind retry"""
        kw796 = dict(confirm_delay_s=0.1)
        STUB796.reset("drop_all")
        try:
            put_file_verified(mcp_timeout796(30), "t/dead.b64", PAYLOAD796, **kw796)
            self.assertTrue(False, "no exception")
        except ConfirmFailed as e:
            self.assertTrue(STUB796.requests == 3 and "by hand" in str(e),
                  f"requests={STUB796.requests} err={str(e)[:80]}")

    def test_796_7_dispatch_timeout_created_confirm(self):
        """7 dispatch timeout + created: confirm, no duplicate task"""
        kw796 = dict(confirm_delay_s=0.1)
        STUB796.reset("drop_first_create", store_on_drop=True)
        r = create_task_verified(mcp_timeout796(30), "probe-796-dup", "body",
                                 "worker-02", confirm_delay_s=0.1)
        self.assertTrue(r.get("outcome") == "timeout_confirmed" and STUB796.create_count == 1
              and len(STUB796.tasks) == 1 and r.get("id") == STUB796.tasks[0]["id"],
              f"outcome={r.get('outcome')} creates={STUB796.create_count}")

    def test_796_8_dispatch_timeout_not_created_confirm_failed(self):
        """8 dispatch timeout + not created: ConfirmFailed, no re-create"""
        kw796 = dict(confirm_delay_s=0.1)
        STUB796.reset("drop_first_create", store_on_drop=False)
        try:
            create_task_verified(mcp_timeout796(30), "probe-796-nodup", "body",
                                 "worker-02", confirm_delay_s=0.1)
            self.assertTrue(False, "no exception")
        except ConfirmFailed as e:
            self.assertTrue(STUB796.create_count == 1 and len(STUB796.tasks) == 0
                  and "by hand" in str(e),
                  f"creates={STUB796.create_count} tasks={len(STUB796.tasks)}")

    def test_796_9_readback_mismatch_confirm_failed(self):
        """9 read-back mismatch: ConfirmFailed, no retry"""
        kw796 = dict(confirm_delay_s=0.1)
        STUB796.reset("corrupt_get_once")
        try:
            put_file_verified(mcp_timeout796(30), "t/corrupt.b64", PAYLOAD796, **kw796)
            self.assertTrue(False, "no exception")
        except ConfirmFailed as e:
            self.assertTrue(STUB796.put_counts.get("t/corrupt.b64") == 1 and "mismatch" in str(e),
                  f"puts={STUB796.put_counts.get('t/corrupt.b64')} err={str(e)[:80]}")


if __name__ == "__main__":
    unittest.main(verbosity=2)
