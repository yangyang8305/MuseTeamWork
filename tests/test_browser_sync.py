#!/usr/bin/env python3
"""Tests for browser_sync.py using stub CDP HTTP services.

Run from the task directory (or anywhere):
    python3 -m unittest discover -s tests -v
    # or: python3 tests/test_browser_sync.py

The stubs simulate Chrome's /json/version and /json/list endpoints on
localhost. No real browser, cookie, or token is involved: tests only check
the version string and whether a muse.ai page URL appears in /json/list.
"""

import http.server
import json
import os
import sys
import tempfile
import threading
import unittest
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import browser_sync  # noqa: E402


def make_stub(version=None, targets=None, fail_version=False,
              fail_list=False):
    """Build a stub CDP server. Returns (server, thread, port).

    version: dict served at /json/version (default Chrome version payload).
    targets: list served at /json/list (default: one non-muse.ai page).
    fail_version / fail_list: answer HTTP 500 on that endpoint instead.
    """
    state = {
        "version": version if version is not None else {
            "Browser": "Chrome/142.0.7444.59",
            "Protocol-Version": "1.3",
        },
        "targets": targets if targets is not None else [
            {"id": "1", "type": "page",
             "url": "https://example.com/", "title": "Example"},
        ],
        "fail_version": fail_version,
        "fail_list": fail_list,
    }

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path == "/json/version":
                if state["fail_version"]:
                    self.send_response(500)
                    self.end_headers()
                    return
                payload = state["version"]
            elif self.path == "/json/list":
                if state["fail_list"]:
                    self.send_response(500)
                    self.end_headers()
                    return
                payload = state["targets"]
            else:
                self.send_response(404)
                self.end_headers()
                return
            body = json.dumps(payload).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, thread, server.server_address[1], state


def member_browser(status, name):
    """Mirror the console's memberBrowser() read of browser-status.json
    (minus vncUrl, which comes from a separate mapping): entry must carry
    pilot True, a numeric cdp, and a non-empty note, or the detail page
    shows "未试点"."""
    entry = (status.get("members") or {}).get(name)
    if not isinstance(entry, dict):
        return {"pilot": False, "cdp": None, "note": "未试点"}
    pilot = entry.get("pilot") is True
    cdp = entry.get("cdp")
    cdp = cdp if isinstance(cdp, int) and not isinstance(cdp, bool) else None
    note = entry.get("note")
    if not (isinstance(note, str) and note.strip()):
        note = "浏览器试点进行中" if pilot else "未试点"
    return {"pilot": pilot, "cdp": cdp, "note": note}


def check_time_of(status):
    """The "YYYY-MM-DD HH:MM" (UTC) check time a note must carry,
    derived from the status file's sampledAt."""
    sampled = status["sampledAt"]  # e.g. 2026-12-03T05:59:00.123456Z
    return sampled[:10] + " " + sampled[11:16]


class BrowserSyncTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.servers = []

    def tearDown(self):
        for server, thread in self.servers:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)
        self.tmp.cleanup()

    def start_stub(self, **kwargs):
        server, thread, port, state = make_stub(**kwargs)
        self.servers.append((server, thread))
        return port, state

    def write_browsers(self, mapping):
        path = os.path.join(self.tmp.name, "browsers.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(mapping, f)
        return path

    def read_status(self):
        path = os.path.join(self.tmp.name, "browser-status.json")
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)

    # --- version fetching ---

    def test_version_fetched(self):
        port, _ = self.start_stub()
        result = browser_sync.probe_member(port, timeout=2)
        self.assertTrue(result["reachable"])
        self.assertEqual(result["browser"], "Chrome/142.0.7444.59")
        self.assertEqual(result["port"], port)

    # --- login-state detection ---

    def test_logged_in_when_muse_ai_page_open(self):
        port, _ = self.start_stub(targets=[
            {"id": "1", "type": "page",
             "url": "https://example.com/", "title": "Example"},
            {"id": "2", "type": "page",
             "url": "https://muse.ai/chat", "title": "Muse"},
        ])
        result = browser_sync.probe_member(port, timeout=2)
        self.assertTrue(result["loggedIn"])

    def test_logged_out_when_no_muse_ai_page(self):
        port, _ = self.start_stub(targets=[
            {"id": "1", "type": "page",
             "url": "https://example.com/", "title": "Example"},
        ])
        result = browser_sync.probe_member(port, timeout=2)
        self.assertFalse(result["loggedIn"])

    def test_logged_out_when_target_list_empty(self):
        port, _ = self.start_stub(targets=[])
        result = browser_sync.probe_member(port, timeout=2)
        self.assertFalse(result["loggedIn"])

    # --- unreachable ports ---

    def test_unreachable_port_skipped_without_error(self):
        # A port with nothing listening: probe must not raise, and a full
        # sync must still write the status file for the other members.
        good_port, _ = self.start_stub()
        bad_port = 59999  # almost certainly closed; probe must not raise
        self.write_browsers({"worker-01": good_port, "worker-02": bad_port})
        status = browser_sync.sync(self.tmp.name, timeout=1)
        self.assertTrue(status["members"]["worker-01"]["reachable"])
        bad = status["members"]["worker-02"]
        self.assertFalse(bad["reachable"])
        self.assertIsNone(bad["browser"])
        self.assertIsNone(bad["loggedIn"])
        # The file was still written despite the dead port.
        self.assertEqual(self.read_status(), status)

    # --- endpoint failures ---

    def test_version_endpoint_error_marks_unreachable(self):
        port, _ = self.start_stub(fail_version=True)
        result = browser_sync.probe_member(port, timeout=2)
        self.assertFalse(result["reachable"])
        self.assertIsNone(result["browser"])
        self.assertIsNone(result["loggedIn"])

    def test_list_endpoint_error_keeps_version(self):
        port, _ = self.start_stub(fail_list=True)
        result = browser_sync.probe_member(port, timeout=2)
        self.assertTrue(result["reachable"])
        self.assertEqual(result["browser"], "Chrome/142.0.7444.59")
        self.assertIsNone(result["loggedIn"])

    # --- config handling ---

    def test_default_ports_when_browsers_json_missing(self):
        # No browsers.json in the directory -> default mapping is used.
        # Real CDP ports (verified against live browser-status.json and
        # the #328 acceptance): worker-01 9222, worker-02 9223.
        self.assertEqual(
            browser_sync.load_ports(self.tmp.name),
            browser_sync.DEFAULT_PORTS)
        self.assertEqual(browser_sync.DEFAULT_PORTS["worker-01"], 9222)
        self.assertEqual(browser_sync.DEFAULT_PORTS["worker-02"], 9223)

    def test_browsers_json_mapping_respected(self):
        port_a, _ = self.start_stub(targets=[
            {"id": "1", "type": "page", "url": "https://muse.ai/",
             "title": "Muse"}])
        port_b, _ = self.start_stub(targets=[])
        self.write_browsers({"worker-01": port_a, "worker-02": port_b})
        status = browser_sync.sync(self.tmp.name, timeout=2)
        self.assertTrue(status["members"]["worker-01"]["loggedIn"])
        self.assertFalse(status["members"]["worker-02"]["loggedIn"])
        self.assertEqual(status["members"]["worker-01"]["port"], port_a)
        self.assertEqual(status["members"]["worker-02"]["port"], port_b)

    # --- output file format ---

    def test_status_file_format(self):
        port, _ = self.start_stub()
        self.write_browsers({"worker-01": port})
        status = browser_sync.sync(self.tmp.name, timeout=2)
        on_disk = self.read_status()
        self.assertEqual(on_disk, status)
        self.assertIn("sampledAt", status)
        # sampledAt parses as an ISO-8601 UTC timestamp.
        from datetime import datetime
        parsed = datetime.fromisoformat(
            status["sampledAt"].replace("Z", "+00:00"))
        self.assertIsNotNone(parsed.tzinfo)
        member = status["members"]["worker-01"]
        self.assertEqual(set(member.keys()),
                         {"port", "reachable", "browser", "loggedIn",
                          "pilot", "cdp", "note"})
        self.assertTrue(member["reachable"])
        self.assertEqual(member["browser"], "Chrome/142.0.7444.59")
        self.assertFalse(member["loggedIn"])
        # Console-compatible fields: pilot member, CDP port, live note.
        self.assertIs(member["pilot"], True)
        self.assertEqual(member["cdp"], port)
        self.assertEqual(
            member["note"],
            f"浏览器：未登录（{check_time_of(status)} 核查）")

    # --- console-compatible pilot/cdp/note ---

    def test_note_logged_in_and_member_browser_reads_it(self):
        port, _ = self.start_stub(targets=[
            {"id": "1", "type": "page", "url": "https://muse.ai/",
             "title": "Muse"}])
        self.write_browsers({"worker-01": port})
        status = browser_sync.sync(self.tmp.name, timeout=2)
        member = status["members"]["worker-01"]
        self.assertTrue(member["loggedIn"])
        self.assertEqual(
            member["note"],
            f"浏览器：已登录（{check_time_of(status)} 核查）")
        # Read back the way the console's memberBrowser() does: the
        # detail page must see a pilot member, the CDP port, and the
        # logged-in note — not "未试点".
        seen = member_browser(status, "worker-01")
        self.assertEqual(seen, {
            "pilot": True, "cdp": port,
            "note": f"浏览器：已登录（{check_time_of(status)} 核查）"})

    def test_note_unreachable_member_still_pilot(self):
        bad_port = 59999  # almost certainly closed
        self.write_browsers({"worker-01": bad_port})
        status = browser_sync.sync(self.tmp.name, timeout=1)
        member = status["members"]["worker-01"]
        self.assertFalse(member["reachable"])
        self.assertIsNone(member["loggedIn"])
        # Still a pilot member with its CDP port; the note must not
        # claim a login state that was never observed.
        self.assertIs(member["pilot"], True)
        self.assertEqual(member["cdp"], bad_port)
        self.assertEqual(
            member["note"],
            f"浏览器：未核查（{check_time_of(status)} 核查）")
        seen = member_browser(status, "worker-01")
        self.assertTrue(seen["pilot"])
        self.assertEqual(seen["cdp"], bad_port)

    def test_build_note_forms(self):
        self.assertEqual(browser_sync.build_note(True, "2026-12-02 12:50"),
                         "浏览器：已登录（2026-12-02 12:50 核查）")
        self.assertEqual(browser_sync.build_note(False, "2026-12-02 12:50"),
                         "浏览器：未登录（2026-12-02 12:50 核查）")
        self.assertEqual(browser_sync.build_note(None, "2026-12-02 12:50"),
                         "浏览器：未核查（2026-12-02 12:50 核查）")
        self.assertEqual(
            browser_sync.format_check_time(
                datetime(2026, 12, 2, 12, 50, tzinfo=timezone.utc)),
            "2026-12-02 12:50")

    def test_status_file_updated_on_rerun(self):
        port, state = self.start_stub(targets=[])
        self.write_browsers({"worker-01": port})
        first = browser_sync.sync(self.tmp.name, timeout=2)
        self.assertFalse(first["members"]["worker-01"]["loggedIn"])
        # Browser state changes; a rerun must reflect the new state.
        state["targets"] = [
            {"id": "9", "type": "page", "url": "https://muse.ai/",
             "title": "Muse"}]
        second = browser_sync.sync(self.tmp.name, timeout=2)
        self.assertTrue(second["members"]["worker-01"]["loggedIn"])
        self.assertNotEqual(first["sampledAt"], second["sampledAt"])
        self.assertEqual(self.read_status(), second)


if __name__ == "__main__":
    unittest.main(verbosity=2)
