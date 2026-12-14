#!/usr/bin/env python3
"""telegram-bridge.py - Telegram Bot API bridge adapter pilot skeleton.

Task #1198 audit Phase2 F-11: bus failures raise BusError instead of
SystemExit (a transient GhostBus outage no longer kills the resident
bridge); poll offset only advances past the contiguous successful
prefix (failed updates are retried, never lost); sendMessage chunks
long text at 4000 chars; cancelled tasks are delivered-as-cancelled
and leave pending; URLError text is token-redacted; self-test temp
dir is cleaned up in finally.

Receives Telegram messages by long-polling getUpdates, converts each
message into a GhostBus task (following the transfer shape of
scripts/bridge-adapter.py), and sends the task result back to the
originating Telegram chat with sendMessage once the task is done on
the bus.

Pilot scope (task #463):
- Telegram Bot API only; long polling (getUpdates), no webhook, no
  public endpoint, no registration, no key application, no cost.
- The bridge never executes a task itself: a fleet member works the
  GhostBus task; the bridge only creates the task and delivers the
  result back to Telegram.
- Single instance: a local flock lock file plus Telegram's own 409
  Conflict when a second poller uses the same token.
- offset is persisted (update_id + 1) so a restart resumes without
  reprocessing or losing messages (Telegram keeps unconfirmed updates
  for at most 24 hours).
- Only the Python standard library is used.

Secrets: the Telegram bot token is read at runtime from a local file
(default ./telegram-bot.token, mode 600); the GhostBus workspace key
and member token follow the same conventions as bridge-adapter.py.
Tokens are never printed, never written into code or tests, and never
appear in error messages or logs.

Usage (live; requires an existing Telegram bot token file and existing
GhostBus credentials -- the pilot does NOT register a new member):
  telegram-bridge.py --telegram-token-file ./telegram-bot.token \
      --bus-key-file ~/workspace/muse-fleet/bus-key.txt \
      --token-file ./telegram-bridge.token --assignee worker-02 --once
  telegram-bridge.py --interval 30        # resident loop
  telegram-bridge.py --self-test          # fake Telegram + fake bus only

Config:
  --api-base             Telegram Bot API base
                         (default https://api.telegram.org)
  --telegram-token-file  file holding the bot token (default:
                         $TELEGRAM_BOT_TOKEN_FILE or ./telegram-bot.token)
  --bus-key-file         file holding the workspace key (default:
                         $BUS_KEY_FILE or ./bus-key.txt)
  --token-file           file holding this member's bus token (default:
                         ./telegram-bridge.token); a missing file is an
                         error -- the pilot does not register.
  --base                 GhostBus base URL
                         (default http://100.126.115.63:8377)
  --agent                member name on the bus (default telegram-bridge)
  --assignee             who the created tasks are assigned to
                         (default: same as --agent)
  --state-dir            offset / pending / lock files (default:
                         <script-dir>/../state, i.e. work-463/state)
  --poll-timeout         getUpdates long-poll seconds (default 30)
  --send-interval        minimum seconds between sendMessage calls
                         (default 1.0; the private-chat limit is
                         1 msg/sec)
"""
import argparse
import fcntl
import json
import os
import re
import shutil
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TELEGRAM_API = "https://api.telegram.org"
DEFAULT_BASE = "http://100.126.115.63:8377"
DEFAULT_POLL_TIMEOUT = 30
DEFAULT_SEND_INTERVAL = 1.0


def fail(msg, code=1):
    print(f"telegram-bridge: error: {msg}", file=sys.stderr)
    raise SystemExit(code)


# ---------------------------------------------------------------------------
# Errors
# ---------------------------------------------------------------------------
class TelegramError(Exception):
    """Bot API error. Never carries the token (no URL in the message)."""

    def __init__(self, description, error_code=None, retry_after=None):
        super().__init__(description)
        self.description = description
        self.error_code = error_code
        self.retry_after = retry_after


class ConflictError(TelegramError):
    """HTTP 409 / error_code 409: another poller holds this token."""


class AlreadyRunningError(Exception):
    """The local single-instance lock is already held."""


class BusError(RuntimeError):
    """GhostBus MCP failure. Raised instead of SystemExit (#1198
    F-11) so poll/deliver rounds record the error and the resident
    bridge survives a transient bus outage."""


# ---------------------------------------------------------------------------
# Telegram client (Bot API over HTTPS; stdlib only)
# ---------------------------------------------------------------------------
class TelegramClient:
    """Minimal Bot API client: getUpdates + sendMessage.

    The token is used only inside request URLs and is never logged,
    never included in exceptions, and never appears in repr().
    """

    def __init__(self, token, base=TELEGRAM_API, opener=None,
                 min_send_interval=DEFAULT_SEND_INTERVAL,
                 clock=None, sleeper=None):
        if not token:
            raise ValueError("Telegram bot token is empty")
        self._token = token
        self.base = base.rstrip("/")
        self.opener = opener or urllib.request.build_opener()
        self.min_send_interval = float(min_send_interval)
        self._clock = clock or time.monotonic
        self._sleep = sleeper or time.sleep
        self._last_sent = None

    def __repr__(self):
        return f"TelegramClient(base={self.base!r})"

    def _post(self, method, params, timeout=60):
        url = f"{self.base}/bot{self._token}/{method}"
        body = json.dumps(params or {}).encode()
        req = urllib.request.Request(
            url, data=body, headers={"Content-Type": "application/json"})
        try:
            with self.opener.open(req, timeout=timeout) as resp:
                payload = json.loads(resp.read().decode())
        except urllib.error.HTTPError as e:
            payload = None
            try:
                payload = json.loads(e.read().decode())
            except Exception:
                pass
            if isinstance(payload, dict):
                self._raise_from_payload(payload, e.code)
            raise TelegramError(f"Telegram HTTP {e.code} on {method}",
                                error_code=e.code)
        except urllib.error.URLError as e:
            # #1198 F-11: URLError text may embed the request URL
            # (/bot<TOKEN>/...); redact before it reaches any log.
            safe_reason = re.sub(r"/bot[^/\s]+/", "/bot<REDACTED>/",
                                 str(getattr(e, "reason", e)))
            if self._token:
                safe_reason = safe_reason.replace(self._token, "<REDACTED>")
            raise TelegramError(
                f"Telegram request {method} failed: {safe_reason}")
        if not isinstance(payload, dict) or not payload.get("ok"):
            self._raise_from_payload(
                payload if isinstance(payload, dict) else {}, None)
        return payload.get("result")

    @staticmethod
    def _raise_from_payload(payload, http_code):
        desc = payload.get("description") or "Telegram API error"
        code = payload.get("error_code") or http_code
        retry = None
        params = payload.get("parameters") or {}
        if isinstance(params, dict) and params.get("retry_after") is not None:
            try:
                retry = float(params["retry_after"])
            except (TypeError, ValueError):
                retry = None
        if code == 409 or http_code == 409:
            raise ConflictError(desc, error_code=409, retry_after=retry)
        raise TelegramError(desc, error_code=code, retry_after=retry)

    def get_updates(self, offset=None, timeout=DEFAULT_POLL_TIMEOUT,
                    limit=100):
        params = {"timeout": int(timeout), "limit": int(limit)}
        if offset is not None:
            params["offset"] = int(offset)
        result = self._post("getUpdates", params, timeout=timeout + 10)
        if not isinstance(result, list):
            raise TelegramError("getUpdates returned a non-list result")
        return result

    def send_message(self, chat_id, text):
        # #1198 F-11: Telegram caps one message at 4096 chars; chunk
        # at 4000 so a long task result is delivered in parts instead
        # of failing 400 forever and retrying from pending endlessly.
        text = str(text or "")
        chunks = [text[i:i + 4000]
                  for i in range(0, len(text), 4000)] or [""]
        result = None
        for chunk in chunks:
            if self._last_sent is not None:
                wait = self.min_send_interval - \
                    (self._clock() - self._last_sent)
                if wait > 0:
                    self._sleep(wait)
            result = self._post("sendMessage",
                                {"chat_id": chat_id, "text": chunk})
            self._last_sent = self._clock()
            if not isinstance(result, dict):
                raise TelegramError(
                    "sendMessage returned a non-object result")
        return result


# ---------------------------------------------------------------------------
# Offset store: persists update_id + 1 so restarts resume cleanly.
# ---------------------------------------------------------------------------
class OffsetStore:
    def __init__(self, path):
        self.path = path

    def load(self):
        try:
            with open(self.path) as f:
                value = int(f.read().strip())
            return value if value >= 0 else None
        except (OSError, ValueError):
            return None

    def save(self, offset):
        tmp = f"{self.path}.tmp"
        with open(tmp, "w") as f:
            f.write(f"{int(offset)}\n")
        os.replace(tmp, self.path)

    @staticmethod
    def advance(current, updates):
        """Next offset after a batch: max update_id + 1, or unchanged."""
        if not updates:
            return current
        highest = max(int(u.get("update_id", 0)) for u in updates)
        nxt = highest + 1
        if current is None:
            return nxt
        return max(current, nxt)


# ---------------------------------------------------------------------------
# Single-instance lock (local flock; Telegram enforces 409 server-side).
# ---------------------------------------------------------------------------
class SingleInstanceLock:
    def __init__(self, path):
        self.path = path
        self._fd = None

    def __enter__(self):
        self._fd = open(self.path, "a+")
        try:
            fcntl.flock(self._fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            self._fd.close()
            self._fd = None
            raise AlreadyRunningError(
                f"another telegram-bridge instance holds {self.path}")
        return self

    def __exit__(self, *exc):
        if self._fd is not None:
            try:
                fcntl.flock(self._fd, fcntl.LOCK_UN)
            finally:
                self._fd.close()
                self._fd = None
        return False


# ---------------------------------------------------------------------------
# GhostBus client (minimal MCP client, same shape as bridge-adapter.py)
# ---------------------------------------------------------------------------
def proxy_opener():
    hp = os.environ.get("HTTPS_PROXY", "")
    _host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
    proxy = "http://%s:3130" % _host if _host else None
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({"http": proxy, "https": proxy}
                                    if proxy else {}))


class BusClient:
    def __init__(self, agent, base, bus_key, token, opener=None):
        self.agent = agent
        self.base = base.rstrip("/")
        self.bus_key = bus_key
        self.token = token
        self.opener = opener or proxy_opener()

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
            try:
                detail = e.read()[:300]
            except Exception:
                detail = b""
            raise BusError(f"MCP {name} HTTP {e.code}: {detail!r}")
        except Exception as e:
            raise BusError(f"MCP {name} failed: {e}")
        result = resp.get("result") or {}
        try:
            text = result["content"][0]["text"]
        except (KeyError, IndexError, TypeError):
            raise BusError(f"MCP {name} unexpected response: {resp!r}")
        if result.get("isError"):
            raise BusError(f"MCP {name} error: {text[:300]}")
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            return {"text": text}

    def create_task(self, title, body, assignee):
        return self.mcp("bus_create_task", {
            "title": title, "body": body,
            "assignee": assignee, "priority": "normal"})

    def list_tasks(self, assignee, status=None):
        args = {"assignee": assignee}
        if status:
            args["status"] = status
        return self.mcp("bus_list_tasks", args)


# ---------------------------------------------------------------------------
# Bridge: Telegram message -> GhostBus task -> sendMessage result.
# ---------------------------------------------------------------------------
class TelegramBridge:
    """One bridge serves one Telegram bot; it never executes tasks."""

    def __init__(self, telegram, bus, agent, assignee, state_dir,
                 poll_timeout=DEFAULT_POLL_TIMEOUT):
        self.telegram = telegram
        self.bus = bus
        self.agent = agent
        self.assignee = assignee
        self.poll_timeout = poll_timeout
        os.makedirs(state_dir, exist_ok=True)
        self.offsets = OffsetStore(os.path.join(state_dir,
                                                "telegram-offset.txt"))
        self.pending_path = os.path.join(state_dir, "pending.json")
        self.pending = self._load_pending()

    def _load_pending(self):
        try:
            with open(self.pending_path) as f:
                data = json.load(f)
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    def _save_pending(self):
        tmp = f"{self.pending_path}.tmp"
        with open(tmp, "w") as f:
            json.dump(self.pending, f, ensure_ascii=False, sort_keys=True)
        os.replace(tmp, self.pending_path)

    @staticmethod
    def message_to_task(update):
        """Convert one Telegram update to a GhostBus task, or None to skip.

        Skipped (but still offset-advanced): updates without a text
        message, e.g. photos, stickers, or non-message update types.
        """
        msg = update.get("message") or {}
        text = msg.get("text")
        if not isinstance(text, str) or not text.strip():
            return None
        chat = msg.get("chat") or {}
        chat_id = chat.get("id")
        if chat_id is None:
            return None
        sender = msg.get("from") or {}
        username = sender.get("username")
        who = (f"@{username}" if username
               else sender.get("first_name") or str(sender.get("id", "?")))
        first_line = text.strip().splitlines()[0][:80]
        title = f"Telegram 消息：{first_line}"
        body = (
            f"来源：Telegram（{chat.get('type', '?')}），"
            f"chat_id={chat_id}\n"
            f"发送者：{who}（id {sender.get('id', '?')}）\n"
            f"update_id={update.get('update_id')}\n\n"
            f"{text.strip()}"
        )
        return {"title": title, "body": body, "chat_id": chat_id}

    def poll_once(self):
        """One getUpdates round: create a bus task per text message.

        #1198 F-11: the offset only advances past the contiguous
        successful prefix. The first create failure (or missing task
        id) stops the round without confirming that update, so it is
        redelivered and retried next round instead of being lost.
        """
        offset = self.offsets.load()
        updates = self.telegram.get_updates(offset=offset,
                                            timeout=self.poll_timeout)
        summary = {"updates": len(updates), "created": [], "skipped": 0,
                   "offset": offset, "errors": []}
        def _uid(u):
            try:
                return int(u.get("update_id", 0))
            except (TypeError, ValueError):
                return 0
        updates = sorted(updates, key=_uid)
        last_ok_id = None
        for update in updates:
            uid = _uid(update)
            if offset is not None and uid < offset:
                # Stale redelivery (already confirmed): skip, do not
                # create a duplicate task.
                summary["skipped"] += 1
                last_ok_id = uid
                continue
            converted = self.message_to_task(update)
            if converted is None:
                summary["skipped"] += 1
                last_ok_id = uid
                continue
            try:
                created = self.bus.create_task(
                    converted["title"], converted["body"], self.assignee)
            except Exception as e:
                summary["errors"].append(
                    f"create task for update {uid} failed: {e}")
                break  # do not confirm this or later updates
            task_id = created.get("id") or (created.get("task") or {}).get("id")
            if task_id is None:
                summary["errors"].append(
                    f"create task for update {uid} returned no id: "
                    f"{created!r}")
                break
            self.pending[str(task_id)] = {
                "chat_id": converted["chat_id"],
                "update_id": update.get("update_id")}
            summary["created"].append(task_id)
            last_ok_id = uid
        if last_ok_id is not None:
            new_offset = max(offset or 0, last_ok_id + 1)
            self.offsets.save(new_offset)
            summary["offset"] = new_offset
        self._save_pending()
        return summary

    def deliver_once(self):
        """Send results back for pending tasks finished on the bus.

        #1198 F-11: cancelled tasks are notified as cancelled and
        removed from pending (previously only done was queried, so
        cancelled tasks leaked in pending.json forever). One
        unfiltered list call covers both terminal states.
        """
        summary = {"delivered": [], "cancelled": [], "errors": []}
        if not self.pending:
            return summary
        try:
            tasks = self.bus.list_tasks(
                assignee=self.assignee).get("tasks", [])
        except Exception as e:
            summary["errors"].append(f"list tasks failed: {e}")
            return summary
        by_id = {t.get("id"): t for t in tasks if isinstance(t, dict)}
        for task_id, info in list(self.pending.items()):
            task = by_id.get(int(task_id))
            if task is None:
                continue
            status = task.get("status")
            if status == "done":
                text = f"任务 #{task_id} 已完成：{task.get('result') or '已完成'}"
                bucket = "delivered"
            elif status == "cancelled":
                text = f"任务 #{task_id} 已取消。"
                bucket = "cancelled"
            else:
                continue
            try:
                self.telegram.send_message(info["chat_id"], text)
            except Exception as e:
                summary["errors"].append(
                    f"sendMessage for task #{task_id} failed: {e}")
                continue
            del self.pending[task_id]
            summary[bucket].append(int(task_id))
        self._save_pending()
        return summary

    def run_once(self):
        """One full round: poll Telegram, then deliver finished results."""
        summary = {"polled": None, "delivered": None, "errors": []}
        try:
            summary["polled"] = self.poll_once()
        except ConflictError:
            raise
        except Exception as e:
            summary["errors"].append(f"poll failed: {e}")
            return summary
        try:
            summary["delivered"] = self.deliver_once()
        except Exception as e:
            summary["errors"].append(f"deliver failed: {e}")
        summary["errors"].extend(
            (summary["polled"] or {}).get("errors", []))
        summary["errors"].extend(
            (summary["delivered"] or {}).get("errors", []))
        return summary


# ---------------------------------------------------------------------------
# Fake Telegram + fake bus (self-test only; in-memory, localhost only)
# ---------------------------------------------------------------------------
class FakeTelegram:
    """Stub Bot API: canned getUpdates, records sendMessage calls."""

    def __init__(self, updates=None):
        self.lock = threading.Lock()
        self.updates = list(updates or [])
        self.sent = []
        self.conflict = False
        self.rate_limited = False

    def handler_class(self):
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                n = int(self.headers.get("Content-Length") or 0)
                try:
                    rpc = json.loads(self.rfile.read(n) or b"{}")
                except ValueError:
                    rpc = {}
                m = re.search(r"/(getUpdates|sendMessage)$", self.path)
                method = m.group(1) if m else ""
                with fake.lock:
                    if method == "getUpdates" and fake.conflict:
                        code, payload = 409, {
                            "ok": False, "error_code": 409,
                            "description": "Conflict: terminated by other "
                            "getUpdates request; make sure that only one "
                            "bot instance is running"}
                    elif method == "getUpdates" and fake.rate_limited:
                        code, payload = 429, {
                            "ok": False, "error_code": 429,
                            "description": "Too Many Requests: retry after 5",
                            "parameters": {"retry_after": 5}}
                    elif method == "getUpdates":
                        offset = rpc.get("offset")
                        items = [u for u in fake.updates
                                 if offset is None
                                 or u["update_id"] >= offset]
                        code, payload = 200, {"ok": True, "result": items}
                    elif method == "sendMessage":
                        fake.sent.append({"chat_id": rpc.get("chat_id"),
                                          "text": rpc.get("text")})
                        code, payload = 200, {
                            "ok": True,
                            "result": {"message_id": len(fake.sent),
                                       "chat": {"id": rpc.get("chat_id")},
                                       "text": rpc.get("text")}}
                    else:
                        code, payload = 404, {
                            "ok": False, "error_code": 404,
                            "description": "Not Found"}
                body = json.dumps(payload).encode()
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        return Handler


class FakeBus:
    """Stub GhostBus MCP subset: create / list / complete tasks."""

    def __init__(self):
        self.lock = threading.Lock()
        self.tasks = {}
        self.next_task_id = 200

    def complete(self, task_id, result):
        """Simulate a fleet member finishing a task (self-test only)."""
        with self.lock:
            task = self.tasks.get(int(task_id))
            if task is None:
                raise KeyError(f"no task {task_id}")
            task["status"] = "done"
            task["result"] = result
            return dict(task)

    def call(self, name, args):
        with self.lock:
            if name == "bus_create_task":
                tid = self.next_task_id
                self.next_task_id += 1
                self.tasks[tid] = {
                    "id": tid, "title": args.get("title", ""),
                    "body": args.get("body", ""),
                    "assignee": args.get("assignee"), "status": "queued",
                    "claimedBy": None, "result": None}
                return {"id": tid, "task": dict(self.tasks[tid])}
            if name == "bus_list_tasks":
                tasks = [dict(t) for t in self.tasks.values()
                         if t.get("assignee") == args.get("assignee")
                         and (not args.get("status")
                              or t.get("status") == args["status"])]
                return {"tasks": tasks}
            if name == "bus_complete_task":
                task = self.tasks.get(int(args["id"]))
                if task is None:
                    raise KeyError(f"no task {args['id']}")
                task["status"] = "done"
                task["result"] = args.get("result")
                return dict(task)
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


def self_test(agent="telegram-bridge"):
    """One full round against stub Telegram + stub bus; exit non-zero
    on any failure. Never touches the live Telegram API or live bus."""
    import tempfile
    steps = []
    updates = [{
        "update_id": 9001,
        "message": {
            "message_id": 1,
            "chat": {"id": 12345, "type": "private"},
            "from": {"id": 777, "username": "pilot-user",
                     "first_name": "Pilot"},
            "text": "算 17 加 25",
            "date": 1796000000}}]
    fake_tg = FakeTelegram(updates)
    fake_bus = FakeBus()
    tg_server = ThreadingHTTPServer(("127.0.0.1", 0),
                                    fake_tg.handler_class())
    bus_server = ThreadingHTTPServer(("127.0.0.1", 0),
                                     fake_bus.handler_class())
    threading.Thread(target=tg_server.serve_forever, daemon=True).start()
    threading.Thread(target=bus_server.serve_forever, daemon=True).start()
    tmp = None
    try:
        tmp = tempfile.mkdtemp(prefix="telegram-bridge-selftest-")
        token_file = os.path.join(tmp, "telegram-bot.token")
        with open(token_file, "w") as f:
            f.write("FAKE-TELEGRAM-TOKEN-FOR-SELFTEST")
        os.chmod(token_file, 0o600)
        telegram = TelegramClient(
            "FAKE-TELEGRAM-TOKEN-FOR-SELFTEST",
            base=f"http://127.0.0.1:{tg_server.server_address[1]}",
            opener=urllib.request.build_opener(),
            min_send_interval=0)
        bus = BusClient(
            agent, f"http://127.0.0.1:{bus_server.server_address[1]}",
            "fake-bus-key", "fake-token",
            opener=urllib.request.build_opener())
        state_dir = os.path.join(tmp, "state")
        bridge = TelegramBridge(telegram, bus, agent, agent, state_dir,
                                poll_timeout=1)
        lock_path = os.path.join(state_dir, "telegram-bridge.lock")
        with SingleInstanceLock(lock_path):
            try:
                with SingleInstanceLock(lock_path):
                    fail("self-test: second instance lock should have "
                         "been refused")
            except AlreadyRunningError:
                pass
            steps.append("single-instance-lock")
            summary = bridge.run_once()
            steps.append("run-once")
            if summary["errors"]:
                fail(f"self-test: run_once errors: {summary}")
            created = (summary["polled"] or {}).get("created", [])
            if len(created) != 1:
                fail(f"self-test: expected 1 task created, got: {summary}")
            task_id = created[0]
            steps.append(f"task-created #{task_id}")
            task = fake_bus.tasks[task_id]
            if "算 17 加 25" not in task["body"] or "12345" not in task["body"]:
                fail(f"self-test: task body missing message content: {task}")
            steps.append("task-content")
            if bridge.offsets.load() != 9002:
                fail("self-test: offset did not advance to 9002: "
                     f"{bridge.offsets.load()}")
            steps.append("offset-advanced")
            if fake_tg.sent:
                fail(f"self-test: nothing should be sent before the task "
                     f"is done: {fake_tg.sent}")
            steps.append("no-early-reply")
            fake_bus.complete(task_id, "17 + 25 = 42")
            steps.append("worker-completed")
            delivered = bridge.deliver_once()
            if delivered["errors"] or delivered["delivered"] != [task_id]:
                fail(f"self-test: deliver failed: {delivered}")
            steps.append("delivered")
        if len(fake_tg.sent) != 1:
            fail(f"self-test: expected 1 sendMessage, got: {fake_tg.sent}")
        sent = fake_tg.sent[0]
        if sent["chat_id"] != 12345 or "42" not in sent["text"]:
            fail(f"self-test: wrong reply sent: {sent}")
        steps.append("reply-to-chat")
        again = bridge.poll_once()
        if again["updates"] != 0 or again["created"]:
            fail(f"self-test: re-poll must see no new updates: {again}")
        steps.append("no-replay")
    finally:
        tg_server.shutdown()
        tg_server.server_close()
        bus_server.shutdown()
        bus_server.server_close()
        if tmp:
            shutil.rmtree(tmp, ignore_errors=True)
    print(f"self-test PASSED ({agent}): " + " -> ".join(steps))
    return True


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------
def build_parser():
    p = argparse.ArgumentParser(
        description="Telegram bridge adapter (pilot skeleton): "
                    "Telegram messages -> GhostBus tasks -> Telegram replies.")
    p.add_argument("--agent", default="telegram-bridge",
                   help="member name on the bus (default: telegram-bridge)")
    p.add_argument("--assignee", default=None,
                   help="who created tasks are assigned to "
                        "(default: same as --agent)")
    p.add_argument("--base", default=DEFAULT_BASE)
    p.add_argument("--api-base", default=TELEGRAM_API)
    p.add_argument("--telegram-token-file", default=None)
    p.add_argument("--bus-key", default=None)
    p.add_argument("--bus-key-file", default=None)
    p.add_argument("--token-file", default=None)
    p.add_argument("--state-dir", default=None)
    p.add_argument("--poll-timeout", type=int, default=DEFAULT_POLL_TIMEOUT)
    p.add_argument("--send-interval", type=float,
                   default=DEFAULT_SEND_INTERVAL)
    p.add_argument("--interval", type=int, default=30,
                   help="seconds between cycles in resident mode")
    p.add_argument("--once", action="store_true",
                   help="run a single cycle and exit")
    p.add_argument("--self-test", action="store_true",
                   help="one round against stub Telegram + stub bus; "
                        "never touches live services")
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
        fail(f"cannot read {what} (tried {path})")


def read_token_file(path, what):
    try:
        with open(os.path.expanduser(path)) as f:
            token = f.read().strip()
    except OSError:
        fail(f"cannot read {what} (tried {path}); the pilot does not "
             f"register -- prepare the file first")
    if not token:
        fail(f"{what} file is empty: {path}")
    return token


def main(argv=None):
    args = build_parser().parse_args(argv)
    if args.self_test:
        self_test(args.agent)
        return 0
    tg_token = read_secret(
        None, args.telegram_token_file,
        os.environ.get("TELEGRAM_BOT_TOKEN_FILE"),
        "./telegram-bot.token", None, "Telegram bot token")
    bus_key = read_secret(
        args.bus_key, args.bus_key_file, os.environ.get("BUS_KEY_FILE"),
        "./bus-key.txt", os.environ.get("BUS_KEY"), "bus key")
    bus_token = read_token_file(
        args.token_file or "./telegram-bridge.token", "bus member token")
    state_dir = args.state_dir or os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "state")
    telegram = TelegramClient(tg_token, base=args.api_base,
                              min_send_interval=args.send_interval)
    bus = BusClient(args.agent, args.base, bus_key, bus_token)
    bridge = TelegramBridge(
        telegram, bus, args.agent, args.assignee or args.agent, state_dir,
        poll_timeout=args.poll_timeout)
    lock_path = os.path.join(state_dir, "telegram-bridge.lock")
    try:
        lock = SingleInstanceLock(lock_path)
        lock.__enter__()
    except AlreadyRunningError as e:
        fail(str(e), code=2)
    try:
        if args.once:
            print(json.dumps(bridge.run_once(), ensure_ascii=False))
            return 0
        while True:
            try:
                summary = bridge.run_once()
            except ConflictError as e:
                print(f"telegram-bridge: {e.description} -- another "
                      f"poller holds this token; exiting", file=sys.stderr)
                return 0
            print(json.dumps(summary, ensure_ascii=False), flush=True)
            time.sleep(args.interval)
    finally:
        lock.__exit__()
    return 0


if __name__ == "__main__":
    sys.exit(main())
