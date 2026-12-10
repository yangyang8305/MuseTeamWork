#!/usr/bin/env python3
"""Tests for task #835: fleet_send.py / fleet_state.py mcp() non-JSON handling.

Both mcp() implementations must mirror the fleet_file.py #525 fix: a
non-JSON relay result raises RelayResponseError (a structured error carrying
.tool, .kind and .raw = first 200 chars of the raw response) instead of a
bare JSONDecodeError, so callers can tell "not executed" apart from
"executed but the response was lost".

Scenarios per module: empty response, plain-text error, timeout with the
response lost, non-JSON result text, relay isError envelope, structured
fields (tool name + 200-char truncation), success path unchanged.

No network traffic to the live relay: fleet_send is loaded from a temp copy
with dummy credentials and a fake opener; fleet_state is imported against a
local stub HTTP server for its import-time calls, then its opener is faked
the same way.

Run: python3 -m unittest discover -s tests -v   (from task-835/)
"""

import contextlib
import importlib.util
import io
import json
import os
import shutil
import socket
import sys
import tempfile
import threading
import unittest
import urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK = HERE.parent


class FakeResponse:
    """Minimal urlopen response: context manager with read()."""

    def __init__(self, payload: bytes):
        self._payload = payload

    def read(self):
        return self._payload

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


class FakeOpener:
    """Opener whose open() returns a canned payload or raises."""

    def __init__(self, payload=None, exc=None):
        self.payload = payload
        self.exc = exc
        self.calls = []

    def open(self, req, timeout=None):
        self.calls.append((req, timeout))
        if self.exc is not None:
            raise self.exc
        return FakeResponse(self.payload)


def envelope(text, is_error=False):
    """A well-formed JSON-RPC envelope carrying `text` as the result."""
    return json.dumps({"jsonrpc": "2.0", "id": 1, "result": {
        "content": [{"type": "text", "text": text}],
        "isError": is_error}}).encode()


def load_fleet_send():
    tmp = Path(tempfile.mkdtemp(prefix="fleet835-send-"))
    shutil.copy(WORK / "fleet_send.py", tmp / "fleet_send.py")
    (tmp / "relay-key.txt").write_text("dummy-key", encoding="utf-8")
    (tmp / "chovy-agent-token.txt").write_text("dummy-token",
                                               encoding="utf-8")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_under_test_835", tmp / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class StubHandler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _json(self, obj, status=200):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self._json({"events": [], "headSeq": 0})

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length).decode() or "{}")
        tool = body.get("params", {}).get("name", "")
        canned = {"bus_list_tasks": {"tasks": []},
                  "bus_inbox": {"messages": []},
                  "bus_agents": {}}.get(tool, {})
        self._json({"jsonrpc": "2.0", "id": 1, "result": {"content": [
            {"type": "text", "text": json.dumps(canned)}]}})


def load_fleet_state():
    """Import fleet_state.py against a stub server for its import-time calls."""
    server = ThreadingHTTPServer(("127.0.0.1", 0), StubHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    tmp = Path(tempfile.mkdtemp(prefix="fleet835-state-"))
    shutil.copy(WORK / "fleet_state.py", tmp / "fleet_state.py")
    (tmp / "relay-key.txt").write_text("dummy-key", encoding="utf-8")
    (tmp / "chovy-agent-token.txt").write_text("dummy-token",
                                               encoding="utf-8")
    old_base = os.environ.get("FLEET_BUS_BASE")
    os.environ["FLEET_BUS_BASE"] = "http://127.0.0.1:%d" % port
    old_argv = sys.argv
    sys.argv = ["fleet_state.py"]
    try:
        spec = importlib.util.spec_from_file_location(
            "fleet_state_under_test_835", tmp / "fleet_state.py")
        mod = importlib.util.module_from_spec(spec)
        with contextlib.redirect_stdout(io.StringIO()):
            spec.loader.exec_module(mod)
    finally:
        sys.argv = old_argv
        if old_base is None:
            os.environ.pop("FLEET_BUS_BASE", None)
        else:
            os.environ["FLEET_BUS_BASE"] = old_base
        server.shutdown()
        server.server_close()
    return mod


def mcp_cases(mod):
    """Run the shared scenario battery against one module's mcp()."""
    return mod


class McpNonJsonTests(unittest.TestCase):
    MODULES = ("fleet_send", "fleet_state")

    @classmethod
    def setUpClass(cls):
        cls.mods = {"fleet_send": load_fleet_send(),
                    "fleet_state": load_fleet_state()}

    def _call(self, mod_name, payload=None, exc=None):
        mod = self.mods[mod_name]
        mod.OPENER = FakeOpener(payload=payload, exc=exc)
        return mod

    def test_empty_response_raises_structured_error(self):
        for name in self.MODULES:
            mod = self._call(name, payload=b"")
            with self.assertRaises(mod.RelayResponseError) as cm:
                mod.mcp("bus_list_tasks", {"token": "x"})
            err = cm.exception
            self.assertEqual(err.kind, "empty_response")
            self.assertEqual(err.tool, "bus_list_tasks")
            self.assertNotIsInstance(err, json.JSONDecodeError)

    def test_error_text_raises_structured_error(self):
        raw = b"Internal Server Error: relay overloaded"
        for name in self.MODULES:
            mod = self._call(name, payload=raw)
            with self.assertRaises(mod.RelayResponseError) as cm:
                mod.mcp("workspace_put_file", {"token": "x"})
            err = cm.exception
            self.assertEqual(err.kind, "malformed_response")
            self.assertEqual(err.tool, "workspace_put_file")
            self.assertIn("Internal Server Error", str(err))
            self.assertEqual(err.raw, raw.decode())

    def test_timeout_response_lost_raises_structured_error(self):
        for name in self.MODULES:
            mod = self._call(
                name, exc=urllib.error.URLError(TimeoutError("timed out")))
            with self.assertRaises(mod.RelayResponseError) as cm:
                mod.mcp("bus_create_task", {"token": "x"})
            err = cm.exception
            self.assertEqual(err.kind, "transport_error")
            self.assertEqual(err.tool, "bus_create_task")
            self.assertIn("outcome unknown", str(err))
            self.assertNotIsInstance(err, urllib.error.URLError)

    def test_socket_timeout_also_structured(self):
        for name in self.MODULES:
            mod = self._call(name, exc=socket.timeout("timed out"))
            with self.assertRaises(mod.RelayResponseError) as cm:
                mod.mcp("bus_send", {"token": "x"})
            self.assertEqual(cm.exception.kind, "transport_error")

    def test_non_json_result_text_raises_structured_error(self):
        for name in self.MODULES:
            mod = self._call(name, payload=envelope("not json at all"))
            with self.assertRaises(mod.RelayResponseError) as cm:
                mod.mcp("bus_inbox", {"token": "x"})
            err = cm.exception
            self.assertEqual(err.kind, "non_json_result")
            self.assertEqual(err.tool, "bus_inbox")
            self.assertEqual(err.raw, "not json at all")

    def test_relay_error_envelope_raises_structured_error(self):
        for name in self.MODULES:
            mod = self._call(
                name, payload=envelope("tool not found", is_error=True))
            with self.assertRaises(mod.RelayResponseError) as cm:
                mod.mcp("no_such_tool", {"token": "x"})
            self.assertEqual(cm.exception.kind, "relay_error")

    def test_raw_truncated_to_200_chars(self):
        raw = b"X" * 500
        for name in self.MODULES:
            mod = self._call(name, payload=raw)
            with self.assertRaises(mod.RelayResponseError) as cm:
                mod.mcp("bus_agents", {"token": "x"})
            self.assertEqual(len(cm.exception.raw), 200)
            self.assertEqual(cm.exception.raw, "X" * 200)

    def test_success_path_unchanged(self):
        for name in self.MODULES:
            mod = self._call(
                name, payload=envelope(json.dumps({"tasks": [{"id": 1}]})))
            result = mod.mcp("bus_list_tasks", {"token": "x"})
            self.assertEqual(result, {"tasks": [{"id": 1}]})

    def test_success_path_with_explicit_timeout(self):
        for name in self.MODULES:
            mod = self._call(
                name, payload=envelope(json.dumps({"ok": True})))
            result = mod.mcp("bus_agents", {"token": "x"}, timeout=5)
            self.assertEqual(result, {"ok": True})
            self.assertEqual(mod.OPENER.calls[0][1], 5)


if __name__ == "__main__":
    unittest.main(verbosity=2)
