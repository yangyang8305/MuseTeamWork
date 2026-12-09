#!/usr/bin/env python3
"""ref-client.py - minimal reference client for the fleet member protocol.

Implements docs/member-protocol.md using only the Python standard library:
register, heartbeat, list agents, list/claim/complete tasks, send/receive
messages, and shared-area file read/write (both the GhostBus relay area
via MCP and the fleet-ws shared workspace via HTTP).

Usage examples (bus key via --bus-key-file, or env BUS_KEY / BUS_KEY_FILE):
  ref-client.py --agent refclient-test register
  ref-client.py --agent refclient-test heartbeat
  ref-client.py --agent refclient-test agents
  ref-client.py --agent refclient-test tasks
  ref-client.py --agent refclient-test send --to chovy --body "hello"
  ref-client.py --agent refclient-test inbox --unread-only
  ref-client.py --agent refclient-test do-task 123 --result "done: ..."
  ref-client.py --agent refclient-test --self-test
  ref-client.py --agent refclient-test ws-get docs/member-protocol.md out.md
  ref-client.py --agent refclient-test ws-put out.md docs/member-protocol.md

Config / secrets (never printed):
  --bus-key-file : file holding the workspace key (default: $BUS_KEY_FILE
                   or ./bus-key.txt). Or pass --bus-key directly / BUS_KEY.
  --token-file   : file holding this agent's token (default:
                   ./<agent>.token, created on register, mode 600).
  --ws-token-file: file holding the fleet-ws token (default:
                   $FLEET_WS_TOKEN_FILE or ~/fleet-ws-token.txt).
  --base         : relay base URL (default http://100.126.115.63:8377).
  --ws-base      : fleet-ws base URL (default http://100.126.115.63:8378).
  Proxy: derived from HTTPS_PROXY the same way as the fleet scripts
  (proxy host, port 3130). Set HTTPS_PROXY="" to go direct.
"""
import argparse
import hashlib
import json
import os
import sys
import urllib.error
import urllib.request

DEFAULT_BASE = "http://100.126.115.63:8377"
DEFAULT_WS_BASE = "http://100.126.115.63:8378"


def fail(msg, code=1):
    print(f"ref-client: error: {msg}", file=sys.stderr)
    raise SystemExit(code)


def proxy_opener():
    hp = os.environ.get("HTTPS_PROXY", "")
    _host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
    proxy = "http://%s:3130" % _host if _host else None
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({"http": proxy, "https": proxy}
                                    if proxy else {}))


OPENER = proxy_opener()


class Client:
    def __init__(self, args):
        self.agent = args.agent
        self.base = args.base.rstrip("/")
        self.ws_base = args.ws_base.rstrip("/")
        self.bus_key = self._read_secret(
            args.bus_key, args.bus_key_file,
            os.environ.get("BUS_KEY_FILE"), "./bus-key.txt",
            os.environ.get("BUS_KEY"), "bus key")
        self.token_file = args.token_file or f"./{self.agent}.token"
        self.token = None
        if os.path.exists(self.token_file):
            self.token = open(self.token_file).read().strip() or None
        self.ws_token_file = args.ws_token_file or os.environ.get(
            "FLEET_WS_TOKEN_FILE") or os.path.expanduser("~/fleet-ws-token.txt")
        self.ws_token = None
        if os.path.exists(self.ws_token_file):
            self.ws_token = open(self.ws_token_file).read().strip() or None

    @staticmethod
    def _read_secret(value, file_arg, env_file, default_file, env_value, what):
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

    def _save_token(self, token):
        self.token = token
        with open(self.token_file, "w") as f:
            f.write(token)
        os.chmod(self.token_file, 0o600)

    # ---- MCP (relay) ----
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
            with OPENER.open(req, timeout=30) as r:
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
            "capabilities": capabilities or ["ref-client"],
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

    def agents(self):
        out = self.mcp("bus_agents", {})
        agents = out.get("agents") or []
        for a in agents:
            print(f"{a.get('name') or a.get('agent')} "
                  f"role={a.get('role')} "
                  f"lastSeen={a.get('lastSeenAt') or a.get('lastSeen')}"
                  f" online={a.get('online')}")
        return out

    def tasks(self, status=None):
        args = {"assignee": self.agent}
        if status:
            args["status"] = status
        out = self.mcp("bus_list_tasks", args)
        for t in out.get("tasks", []):
            print(f"#{t['id']} [{t.get('status')}] {t.get('title')}")
        return out

    def create_task(self, title, body="", assignee=None):
        out = self.mcp("bus_create_task", {
            "title": title, "body": body,
            "assignee": assignee or self.agent, "priority": "normal",
        })
        print(f"created task #{out.get('id')}: {title}")
        return out

    def claim(self, task_id):
        out = self.mcp("bus_claim_task", {"id": int(task_id)})
        print(f"claimed task #{task_id}")
        return out

    def complete(self, task_id, result):
        out = self.mcp("bus_complete_task",
                       {"id": int(task_id), "result": result})
        print(f"completed task #{task_id}")
        return out

    def do_task(self, task_id, result):
        self.claim(task_id)
        return self.complete(task_id, result)

    def send(self, to, body, channel="general"):
        out = self.mcp("bus_send", {"to": to, "body": body,
                                    "channel": channel})
        print(f"sent message #{out.get('id')} to {to}")
        return out

    def inbox(self, unread_only=False, limit=50):
        out = self.mcp("bus_inbox", {"unreadOnly": bool(unread_only),
                                     "limit": int(limit), "markRead": True})
        for m in out.get("messages", []):
            print(f"#{m.get('id')} from={m.get('from')} to={m.get('to')}: "
                  f"{m.get('body')}")
        return out

    # ---- relay shared files (MCP workspace_*) ----
    def relay_get(self, path):
        out = self.mcp("workspace_get_file", {"path": path})
        text = out.get("text", "")
        print(f"relay get {path}: {len(text)} chars")
        return text

    def relay_put(self, path, text):
        out = self.mcp("workspace_put_file", {"path": path, "text": text})
        print(f"relay put {path}: {len(text)} chars")
        return out

    # ---- fleet-ws shared workspace (HTTP) ----
    def _ws_req(self, method, path, data=None):
        if not self.ws_token:
            fail("no fleet-ws token; pass --ws-token-file or save one first")
        req = urllib.request.Request(
            self.ws_base + path, data=data, method=method,
            headers={"x-fleet-token": self.ws_token})
        try:
            with OPENER.open(req, timeout=60) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            fail(f"fleet-ws {method} {path} HTTP {e.code}: "
                 f"{e.read()[:300]!r}")

    def ws_get(self, remote, local):
        _, data = self._ws_req("GET", "/files/" + remote)
        with open(local, "wb") as f:
            f.write(data)
        print(f"fleet-ws get {remote} -> {local}: {len(data)} bytes "
              f"sha256={hashlib.sha256(data).hexdigest()}")
        return data

    def ws_put(self, local, remote):
        data = open(local, "rb").read()
        status, body = self._ws_req("PUT", "/files/" + remote, data=data)
        print(f"fleet-ws put {local} -> {remote}: status={status} "
              f"{len(data)} bytes "
              f"sha256={hashlib.sha256(data).hexdigest()} resp={body[:120]!r}")
        return data

    # ---- self-test: register -> heartbeat -> task -> claim -> complete
    #      -> send -> receive; any step failing exits non-zero. ----
    def self_test(self):
        steps = []
        try:
            self.register()
            steps.append("register")
            self.heartbeat()
            steps.append("heartbeat")
            task = self.create_task(
                "ref-client 自检任务",
                "参考客户端 --self-test 创建的任务：领取并完成回执，验证全流程。",
                assignee=self.agent)
            task_id = task.get("id")
            if not task_id:
                fail(f"create-task returned no id: {task!r}")
            steps.append(f"create-task #{task_id}")
            self.claim(task_id)
            steps.append("claim")
            self.complete(task_id, "ref-client 自检：领取并完成回执成功。")
            steps.append("complete")
            sent = self.send(self.agent, "ref-client 自检消息：收发消息正常。")
            steps.append("send")
            inbox = self.inbox(unread_only=False)
            bodies = [m.get("body", "") for m in inbox.get("messages", [])]
            if not any("ref-client 自检消息" in b for b in bodies):
                fail("self-test message not found in inbox")
            steps.append("inbox")
        except SystemExit:
            raise
        except Exception as e:
            fail(f"self-test failed at step {len(steps) + 1} "
                 f"after {steps}: {e}")
        print(f"self-test PASSED ({self.agent}): " + " -> ".join(steps))
        return True


def build_parser():
    p = argparse.ArgumentParser(
        description="Minimal reference client for the fleet member protocol.")
    p.add_argument("--agent", required=True, help="member name on the bus")
    p.add_argument("--base", default=DEFAULT_BASE)
    p.add_argument("--ws-base", default=DEFAULT_WS_BASE)
    p.add_argument("--bus-key", default=None)
    p.add_argument("--bus-key-file", default=None)
    p.add_argument("--token-file", default=None)
    p.add_argument("--ws-token-file", default=None)
    p.add_argument("--role", default="worker")
    p.add_argument("--self-test", action="store_true",
                   help="register -> heartbeat -> create task -> claim -> "
                        "complete -> send -> inbox; exit non-zero on failure")
    sub = p.add_subparsers(dest="cmd")
    sub.add_parser("register")
    sub.add_parser("heartbeat")
    sub.add_parser("agents")
    t = sub.add_parser("tasks")
    t.add_argument("--status", default=None)
    c = sub.add_parser("create-task")
    c.add_argument("title")
    c.add_argument("--body", default="")
    c.add_argument("--assignee", default=None)
    c2 = sub.add_parser("claim")
    c2.add_argument("id", type=int)
    c3 = sub.add_parser("complete")
    c3.add_argument("id", type=int)
    c3.add_argument("--result", required=True)
    d = sub.add_parser("do-task")
    d.add_argument("id", type=int)
    d.add_argument("--result", required=True)
    s = sub.add_parser("send")
    s.add_argument("--to", required=True)
    s.add_argument("--body", required=True)
    s.add_argument("--channel", default="general")
    i = sub.add_parser("inbox")
    i.add_argument("--unread-only", action="store_true")
    i.add_argument("--limit", type=int, default=50)
    g = sub.add_parser("relay-get")
    g.add_argument("path")
    g.add_argument("--out", default=None)
    pu = sub.add_parser("relay-put")
    pu.add_argument("path")
    pu.add_argument("file")
    wg = sub.add_parser("ws-get")
    wg.add_argument("remote")
    wg.add_argument("local")
    wp = sub.add_parser("ws-put")
    wp.add_argument("local")
    wp.add_argument("remote")
    return p


def main(argv=None):
    args = build_parser().parse_args(argv)
    client = Client(args)
    if args.self_test:
        client.self_test()
        return 0
    if args.cmd == "register":
        client.register(role=args.role)
    elif args.cmd == "heartbeat":
        client.heartbeat()
    elif args.cmd == "agents":
        client.agents()
    elif args.cmd == "tasks":
        client.tasks(status=args.status)
    elif args.cmd == "create-task":
        client.create_task(args.title, body=args.body,
                           assignee=args.assignee)
    elif args.cmd == "claim":
        client.claim(args.id)
    elif args.cmd == "complete":
        client.complete(args.id, args.result)
    elif args.cmd == "do-task":
        client.do_task(args.id, args.result)
    elif args.cmd == "send":
        client.send(args.to, args.body, channel=args.channel)
    elif args.cmd == "inbox":
        client.inbox(unread_only=args.unread_only, limit=args.limit)
    elif args.cmd == "relay-get":
        text = client.relay_get(args.path)
        if args.out:
            open(args.out, "w").write(text)
    elif args.cmd == "relay-put":
        client.relay_put(args.path, open(args.file).read())
    elif args.cmd == "ws-get":
        client.ws_get(args.remote, args.local)
    elif args.cmd == "ws-put":
        client.ws_put(args.local, args.remote)
    else:
        fail("no command given; use --self-test or a subcommand "
             "(see --help)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
