#!/usr/bin/env python3
"""bridge-adapter.py - bridge adapter skeleton for heterogeneous bots.

Lets a bot that cannot reach the GhostBus relay directly join the fleet
through a resident adapter: the adapter registers as the bot's member
identity, sends heartbeats, claims tasks dispatched to that member,
forwards each task to the bot itself, writes the result back to the relay
and marks the task complete.

Pilot (task #346): a self-built stub bot that needs no external keys and
only answers arithmetic questions. The adapter is generic: any backend
implementing ``handle(task) -> (ok, text)`` can be plugged in; the stub
backend is the first one.

Only the Python standard library is used. Follows docs/member-protocol.md
(register / heartbeat / claim / complete / send / inbox, relay shared
files via MCP, fleet-ws via HTTP) and mirrors scripts/ref-client.py.

Usage (live relay; secrets live in local files, mode 600, never printed):
  bridge-adapter.py --agent stub-bot-341 --once
  bridge-adapter.py --agent stub-bot-341 --interval 240
  bridge-adapter.py --agent stub-bot-341 --self-test   # fake local bus only

Config / secrets (same conventions as ref-client.py):
  --bus-key-file : file holding the workspace key (default: $BUS_KEY_FILE
                   or ./bus-key.txt). Or pass --bus-key directly / BUS_KEY.
  --token-file   : file holding this member's token (default:
                   ./<agent>.token, created on register, mode 600).
  --base         : relay base URL (default http://100.126.115.63:8377).
  Proxy: derived from HTTPS_PROXY the same way as the fleet scripts
  (proxy host, port 3130). Set HTTPS_PROXY="" to go direct.

--self-test runs one full round against an in-process fake bus
(register -> heartbeat -> create task -> claim -> forward to the stub
bot -> complete -> send summary). It never touches the live relay and
never registers a live member; the fake bus lives only in memory and
vanishes when the process exits, so there is nothing to archive.
Live self-test of the real stub member stub-bot-341 is chovy's follow-up,
not part of this skeleton.
"""
import argparse
import json
import os
import re
import sys
import threading
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DEFAULT_BASE = "http://100.126.115.63:8377"
MAX_HELD = 3  # protocol section 3: never hold more than 3 unfinished tasks


def fail(msg, code=1):
    print(f"bridge-adapter: error: {msg}", file=sys.stderr)
    raise SystemExit(code)


def proxy_opener():
    hp = os.environ.get("HTTPS_PROXY", "")
    _host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
    proxy = "http://%s:3130" % _host if _host else None
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({"http": proxy, "https": proxy}
                                    if proxy else {}))


# ---------------------------------------------------------------------------
# Bot backends: handle(task) -> (ok, text). ok=False means "refused":
# the adapter leaves a progress comment and does NOT mark the task done.
# ---------------------------------------------------------------------------
class StubBot:
    """Pilot stub bot: answers arithmetic questions only, nothing else.

    Accepts e.g. "算 17 加 25", "17+25", "17 减 5", "6 乘 7", "20 除以 4".
    Anything else is refused with an explicit reason.
    """

    OPS = [("加", "+"), ("+", "+"), ("减", "-"), ("-", "-"),
           ("乘", "*"), ("*", "*"), ("×", "*"), ("除以", "/"), ("/", "/")]
    PATTERN = re.compile(
        r"(\d+(?:\.\d+)?)\s*(加|减|乘|除以|\+|-|\*|×|/)\s*(\d+(?:\.\d+)?)")

    @staticmethod
    def _num(s):
        v = float(s)
        return int(v) if v.is_integer() else v

    def handle(self, task):
        text = f"{task.get('title') or ''} {task.get('body') or ''}"
        m = self.PATTERN.search(text)
        if not m:
            return False, "桩机器人只做算术题：未在任务中找到算术式，未完成。"
        a, op, b = self._num(m.group(1)), m.group(2), self._num(m.group(3))
        if op in ("加", "+"):
            value, sym = a + b, "+"
        elif op in ("减", "-"):
            value, sym = a - b, "-"
        elif op in ("乘", "*", "×"):
            value, sym = a * b, "*"
        else:
            if b == 0:
                return False, "桩机器人只做算术题：除数不能为 0，未完成。"
            value, sym = a / b, "/"
        if isinstance(value, float) and value.is_integer():
            value = int(value)
        return True, f"{a} {sym} {b} = {value}"


# ---------------------------------------------------------------------------
# Relay client (minimal MCP client, same shape as ref-client.py).
# ---------------------------------------------------------------------------
class BridgeClient:
    def __init__(self, agent, base, bus_key, token_file, opener=None):
        self.agent = agent
        self.base = base.rstrip("/")
        self.bus_key = bus_key
        self.token_file = token_file
        self.token = None
        if os.path.exists(token_file):
            self.token = open(token_file).read().strip() or None
        self.opener = opener or proxy_opener()

    def _save_token(self, token):
        self.token = token
        with open(self.token_file, "w") as f:
            f.write(token)
        os.chmod(self.token_file, 0o600)

    def mcp(self, name, args):
        payload = {"agent": self.agent}
        payload.update(args or {})
        if self.token:
            payload.setdefault("token", self.token)
        body = json.dumps({
            "jsonrpc": "2.0", "id": 1, "method": "tools/call",
            "params": {"name": name, "arguments": payload},
        }).encode()
        headers = {"Content-Type": "application/json",
                   "Accept": "application/json, text/event-stream",
                   "x-bus-key": self.bus_key}
        if self.token:
            headers["x-agent-token"] = self.token
        req = urllib.request.Request(self.base + "/mcp", data=body,
                                     headers=headers)
        try:
            with self.opener.open(req, timeout=30) as r:
                resp = json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            fail(f"MCP {name} HTTP {e.code}: {e.read()[:300]!r}")
        except Exception as e:
            fail(f"MCP {name} failed: {e}")
        try:
            text = resp["result"]["content"][0]["text"]
        except (KeyError, IndexError, TypeError):
            fail(f"MCP {name} unexpected response: {resp!r}")
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            return {"text": text}

    def register(self, role="worker", capabilities=None):
        out = self.mcp("bus_register", {
            "role": role,
            "capabilities": capabilities or ["bridge-adapter", "stub-arithmetic"],
        })
        token = out.get("token") or (out.get("agent") or {}).get("token")
        if not token:
            fail(f"register returned no token: {out!r}")
        self._save_token(token)
        print(f"registered {self.agent} (role={role}); token saved to "
              f"{self.token_file}")
        return out

    def heartbeat(self):
        out = self.mcp("bus_heartbeat", {})
        agents = out.get("agents") or out.get("members") or []
        names = [a.get("agent") or a.get("name") for a in agents] \
            if isinstance(agents, list) else []
        print(f"heartbeat ok; agents visible: {len(names)}"
              + (f"; self visible: {self.agent in names}" if names else ""))
        if names and self.agent not in names:
            fail(f"heartbeat ok but {self.agent} not in agent list")
        return out

    def list_tasks(self, status=None):
        args = {"assignee": self.agent}
        if status:
            args["status"] = status
        return self.mcp("bus_list_tasks", args)

    def create_task(self, title, body="", assignee=None):
        return self.mcp("bus_create_task", {
            "title": title, "body": body,
            "assignee": assignee or self.agent, "priority": "normal"})

    def claim(self, task_id):
        return self.mcp("bus_claim_task", {"id": int(task_id)})

    def complete(self, task_id, result):
        return self.mcp("bus_complete_task",
                        {"id": int(task_id), "result": result})

    def comment(self, task_id, body):
        return self.mcp("bus_comment_task",
                        {"id": int(task_id), "body": body})

    def send(self, to, body, channel="general"):
        return self.mcp("bus_send", {"to": to, "body": body,
                                     "channel": channel})

    def inbox(self, unread_only=False, limit=50):
        return self.mcp("bus_inbox", {"unreadOnly": bool(unread_only),
                                      "limit": int(limit), "markRead": True})


# ---------------------------------------------------------------------------
# Adapter: one resident process serves one bot (one member name).
# ---------------------------------------------------------------------------
class Adapter:
    def __init__(self, client, bot, coordinator="chovy"):
        self.client = client
        self.bot = bot
        self.coordinator = coordinator

    def run_once(self):
        """One cycle: heartbeat -> claim -> forward -> complete -> report.
        Returns a summary dict; never raises for a single task failure."""
        summary = {"heartbeat": False, "claimed": 0, "completed": [],
                   "refused": [], "errors": []}
        try:
            self.client.heartbeat()
            summary["heartbeat"] = True
        except SystemExit:
            raise
        except Exception as e:
            summary["errors"].append(f"heartbeat failed: {e}")
            return summary
        try:
            held = self.client.list_tasks(status="claimed").get("tasks", [])
            queued = self.client.list_tasks(status="queued").get("tasks", [])
        except SystemExit:
            raise
        except Exception as e:
            summary["errors"].append(f"list tasks failed: {e}")
            return summary
        room = MAX_HELD - len(held)
        for task in queued[:max(room, 0)]:
            task_id = task["id"]
            try:
                self.client.claim(task_id)
                summary["claimed"] += 1
            except SystemExit:
                raise
            except Exception as e:
                summary["errors"].append(f"claim #{task_id} failed: {e}")
                continue
            ok, text = self.bot.handle(task)
            if not ok:
                try:
                    self.client.comment(task_id, f"桥接转交：{text}")
                except Exception as e:
                    summary["errors"].append(
                        f"comment #{task_id} failed: {e}")
                summary["refused"].append({"id": task_id, "reason": text})
                continue
            try:
                self.client.complete(task_id, f"桥接桩机器人：{text}")
                summary["completed"].append({"id": task_id, "result": text})
            except SystemExit:
                raise
            except Exception as e:
                summary["errors"].append(f"complete #{task_id} failed: {e}")
                continue
            try:
                self.client.send(
                    self.coordinator,
                    f"桥接完成 #{task_id}：{text}")
            except Exception as e:
                summary["errors"].append(f"report #{task_id} failed: {e}")
        return summary


# ---------------------------------------------------------------------------
# Fake bus (self-test only): in-memory MCP subset on 127.0.0.1.
# ---------------------------------------------------------------------------
class FakeBus:
    def __init__(self):
        self.lock = threading.Lock()
        self.agents = {}
        self.tasks = {}
        self.messages = []
        self.comments = []
        self.next_task_id = 100
        self.next_msg_id = 1

    def call(self, name, args):
        with self.lock:
            agent = args.get("agent")
            if name == "bus_register":
                token = f"fake-{agent}-token"
                self.agents[agent] = {
                    "name": agent, "role": args.get("role", "worker"),
                    "capabilities": args.get("capabilities", []),
                    "lastSeenAt": "2026-12-02T00:00:00.000Z",
                    "token": token}
                return {"agent": dict(self.agents[agent]), "token": token}
            if name == "bus_heartbeat":
                return {"agents": [dict(a) for a in self.agents.values()]}
            if name == "bus_agents":
                return {"agents": [dict(a) for a in self.agents.values()]}
            if name == "bus_list_tasks":
                tasks = [dict(t) for t in self.tasks.values()
                         if t.get("assignee") == args.get("assignee")
                         and (not args.get("status")
                              or t.get("status") == args["status"])]
                return {"tasks": tasks}
            if name == "bus_create_task":
                tid = self.next_task_id
                self.next_task_id += 1
                self.tasks[tid] = {
                    "id": tid, "title": args.get("title", ""),
                    "body": args.get("body", ""),
                    "assignee": args.get("assignee"), "status": "queued",
                    "claimedBy": None, "result": None}
                return {"id": tid, "task": dict(self.tasks[tid])}
            if name == "bus_claim_task":
                t = self.tasks.get(int(args["id"]))
                if not t:
                    raise KeyError(f"no task {args['id']}")
                t["status"] = "claimed"
                t["claimedBy"] = agent
                return dict(t)
            if name == "bus_complete_task":
                t = self.tasks.get(int(args["id"]))
                if not t:
                    raise KeyError(f"no task {args['id']}")
                t["status"] = "done"
                t["result"] = args.get("result")
                return dict(t)
            if name == "bus_comment_task":
                self.comments.append({"id": int(args["id"]),
                                      "body": args.get("body", "")})
                return {"ok": True}
            if name == "bus_send":
                mid = self.next_msg_id
                self.next_msg_id += 1
                self.messages.append({
                    "id": mid, "from": agent, "to": args.get("to"),
                    "body": args.get("body", ""),
                    "channel": args.get("channel", "general")})
                return {"id": mid}
            if name == "bus_inbox":
                msgs = [dict(m) for m in self.messages
                        if m.get("to") in (agent, "*")]
                return {"messages": msgs}
            raise ValueError(f"unknown tool {name}")

    def handler_class(self):
        bus = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                n = int(self.headers.get("Content-Length") or 0)
                try:
                    rpc = json.loads(self.rfile.read(n) or b"{}")
                    name = rpc["params"]["name"]
                    args = rpc["params"]["arguments"]
                    result = {"content": [{"text": json.dumps(
                        bus.call(name, args))}]}
                    body = json.dumps({"jsonrpc": "2.0", "id": rpc.get("id", 1),
                                       "result": result}).encode()
                    self.send_response(200)
                except Exception as e:
                    body = json.dumps({"jsonrpc": "2.0", "id": 1, "error": {
                        "message": str(e)}}).encode()
                    self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        return Handler


def self_test(agent):
    """Full round on the fake bus; exit non-zero on any failure."""
    import tempfile
    steps = []
    bus = FakeBus()
    server = ThreadingHTTPServer(("127.0.0.1", 0), bus.handler_class())
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        tmp = tempfile.mkdtemp(prefix="bridge-adapter-selftest-")
        client = BridgeClient(
            agent, f"http://127.0.0.1:{server.server_address[1]}",
            "fake-bus-key", os.path.join(tmp, f"{agent}.token"),
            opener=urllib.request.build_opener())
        client.register()
        steps.append("register")
        client.heartbeat()
        steps.append("heartbeat")
        arith = client.create_task("算 17 加 25", "请算 17 加 25")
        arith_id = arith["id"]
        steps.append(f"create-task #{arith_id}")
        other = client.create_task("写一份报告", "请写一份季度报告")
        other_id = other["id"]
        steps.append(f"create-task #{other_id}")
        adapter = Adapter(client, StubBot())
        summary = adapter.run_once()
        if not summary["heartbeat"]:
            fail(f"self-test: heartbeat failed: {summary}")
        steps.append("run-once")
        done = [c for c in summary["completed"] if c["id"] == arith_id]
        if len(done) != 1 or "17 + 25 = 42" not in done[0]["result"]:
            fail(f"self-test: arithmetic task not completed as expected: "
                 f"{summary}")
        steps.append("arithmetic-completed")
        if not any(r["id"] == other_id for r in summary["refused"]):
            fail(f"self-test: non-arithmetic task not refused: {summary}")
        steps.append("non-arithmetic-refused")
        if bus.tasks[other_id]["status"] != "claimed":
            fail("self-test: refused task must stay claimed, not done: "
                 f"{bus.tasks[other_id]}")
        if not any(m["to"] == "chovy" and "42" in m["body"]
                   for m in bus.messages):
            fail(f"self-test: no report message to chovy: {bus.messages}")
        steps.append("report-sent")
        sent = client.send(agent, "bridge-adapter 自检消息：收发消息正常。")
        steps.append("send")
        inbox = client.inbox(unread_only=False)
        bodies = [m.get("body", "") for m in inbox.get("messages", [])]
        if not any("bridge-adapter 自检消息" in b for b in bodies):
            fail("self-test message not found in inbox")
        steps.append("inbox")
    finally:
        server.shutdown()
        server.server_close()
    print(f"self-test PASSED ({agent}): " + " -> ".join(steps))
    return True


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------
def build_parser():
    p = argparse.ArgumentParser(
        description="Bridge adapter: serve one bot as a fleet member.")
    p.add_argument("--agent", default="stub-bot-341",
                   help="member name on the bus (default: stub-bot-341)")
    p.add_argument("--base", default=DEFAULT_BASE)
    p.add_argument("--bus-key", default=None)
    p.add_argument("--bus-key-file", default=None)
    p.add_argument("--token-file", default=None)
    p.add_argument("--interval", type=int, default=240,
                   help="seconds between cycles in resident mode")
    p.add_argument("--once", action="store_true",
                   help="run a single cycle and exit")
    p.add_argument("--self-test", action="store_true",
                   help="full round against the in-process fake bus; "
                        "never touches the live relay")
    return p


def read_secret(value, file_arg, env_file, default_file, env_value, what):
    if value:
        return value.strip()
    if env_value:
        return env_value.strip()
    path = file_arg or env_file or default_file
    try:
        with open(os.path.expanduser(path)) as f:
            return f.read().strip()
    except OSError:
        fail(f"cannot read {what} (tried {path}); pass --bus-key-file "
             f"or set BUS_KEY")


def main(argv=None):
    args = build_parser().parse_args(argv)
    if args.self_test:
        self_test(args.agent)
        return 0
    bus_key = read_secret(
        args.bus_key, args.bus_key_file, os.environ.get("BUS_KEY_FILE"),
        "./bus-key.txt", os.environ.get("BUS_KEY"), "bus key")
    client = BridgeClient(
        args.agent, args.base, bus_key,
        args.token_file or f"./{args.agent}.token")
    if not client.token:
        client.register()
    else:
        print(f"using saved token for {args.agent} from {client.token_file}")
    adapter = Adapter(client, StubBot())
    if args.once:
        print(json.dumps(adapter.run_once(), ensure_ascii=False))
        return 0
    import time
    while True:
        summary = adapter.run_once()
        print(json.dumps(summary, ensure_ascii=False), flush=True)
        time.sleep(args.interval)
    return 0


if __name__ == "__main__":
    sys.exit(main())
