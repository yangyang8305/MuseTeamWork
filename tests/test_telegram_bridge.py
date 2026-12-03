#!/usr/bin/env python3
"""Tests for scripts/telegram-bridge.py (Telegram bridge pilot, task #463).

Stdlib only (unittest). No real tokens anywhere: every token value used
here is an obvious fake placeholder. Covers offset advance and
single-instance logic, message -> task conversion, result delivery,
rate-limit handling, and token redaction, plus a subprocess run of
the script's own --self-test.
"""
import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
import urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "..", "scripts", "telegram-bridge.py")
_spec = importlib.util.spec_from_file_location("telegram_bridge", SCRIPT)
tb = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(tb)

FAKE_TOKEN = "FAKE-TELEGRAM-TOKEN-FOR-TESTS"


def make_update(update_id, text=None, chat_id=12345, username="pilot-user"):
    msg = {"message_id": update_id,
           "chat": {"id": chat_id, "type": "private"},
           "from": {"id": 777, "username": username,
                    "first_name": "Pilot"},
           "date": 1796000000}
    if text is not None:
        msg["text"] = text
    return {"update_id": update_id, "message": msg}


class FakeResponse:
    def __init__(self, payload, status=200):
        self._data = json.dumps(payload).encode()
        self.status = status

    def read(self):
        return self._data

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class FakeOpener:
    """Stand-in for urllib opener: handler(req, timeout) -> response."""

    def __init__(self, handler):
        self.handler = handler
        self.requests = []

    def open(self, req, timeout=None):
        self.requests.append(req)
        return self.handler(req, timeout)


def telegram_client_with(updates, sent, **kwargs):
    """TelegramClient backed by canned getUpdates + recorded sendMessage."""
    def handler(req, timeout=None):
        body = json.loads(req.data.decode())
        if req.full_url.endswith("/getUpdates"):
            offset = body.get("offset")
            items = [u for u in updates
                     if offset is None or u["update_id"] >= offset]
            return FakeResponse({"ok": True, "result": items})
        if req.full_url.endswith("/sendMessage"):
            sent.append({"chat_id": body["chat_id"], "text": body["text"]})
            return FakeResponse({"ok": True,
                                 "result": {"message_id": len(sent),
                                            "chat": {"id": body["chat_id"]},
                                            "text": body["text"]}})
        raise AssertionError(f"unexpected Telegram method: {req.full_url}")

    kwargs.setdefault("min_send_interval", 0)
    return tb.TelegramClient(FAKE_TOKEN, opener=FakeOpener(handler), **kwargs)


class StubBus:
    """In-memory stand-in for BusClient (create_task / list_tasks)."""

    def __init__(self):
        self.tasks = {}
        self.next_id = 300

    def create_task(self, title, body, assignee):
        tid = self.next_id
        self.next_id += 1
        self.tasks[tid] = {"id": tid, "title": title, "body": body,
                           "assignee": assignee, "status": "queued",
                           "result": None}
        return {"id": tid, "task": dict(self.tasks[tid])}

    def list_tasks(self, assignee, status=None):
        return {"tasks": [dict(t) for t in self.tasks.values()
                          if t["assignee"] == assignee
                          and (status is None or t["status"] == status)]}

    def complete(self, task_id, result):
        self.tasks[task_id]["status"] = "done"
        self.tasks[task_id]["result"] = result


class OffsetTests(unittest.TestCase):
    def test_offset_advances_past_last_update_id(self):
        self.assertEqual(
            tb.OffsetStore.advance(None, [make_update(10, "a"),
                                          make_update(11, "b"),
                                          make_update(12, "c")]),
            13)

    def test_offset_unchanged_on_empty_batch(self):
        self.assertEqual(tb.OffsetStore.advance(5, []), 5)
        self.assertIsNone(tb.OffsetStore.advance(None, []))

    def test_offset_keeps_highest_when_current_is_ahead(self):
        self.assertEqual(tb.OffsetStore.advance(100, [make_update(10, "a")]),
                         100)

    def test_offset_persists_across_restart(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "telegram-offset.txt")
            store = tb.OffsetStore(path)
            self.assertIsNone(store.load())
            store.save(9002)
            self.assertEqual(tb.OffsetStore(path).load(), 9002)

    def test_offset_missing_file_loads_none(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertIsNone(
                tb.OffsetStore(os.path.join(tmp, "nope.txt")).load())


class SingleInstanceTests(unittest.TestCase):
    def test_lock_blocks_second_instance(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "telegram-bridge.lock")
            with tb.SingleInstanceLock(path):
                with self.assertRaises(tb.AlreadyRunningError):
                    with tb.SingleInstanceLock(path):
                        pass

    def test_lock_released_after_exit(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "telegram-bridge.lock")
            with tb.SingleInstanceLock(path):
                pass
            with tb.SingleInstanceLock(path):
                pass  # re-acquire must succeed after release

    def test_getupdates_409_is_conflict(self):
        def handler(req, timeout=None):
            payload = {"ok": False, "error_code": 409,
                       "description": "Conflict: terminated by other "
                       "getUpdates request"}
            raise urllib.error.HTTPError(
                req.full_url, 409, "Conflict", {},
                io.BytesIO(json.dumps(payload).encode()))

        client = tb.TelegramClient(FAKE_TOKEN, opener=FakeOpener(handler),
                                   min_send_interval=0)
        with self.assertRaises(tb.ConflictError) as ctx:
            client.get_updates()
        self.assertEqual(ctx.exception.error_code, 409)


class ConversionTests(unittest.TestCase):
    def test_message_to_task_conversion(self):
        converted = tb.TelegramBridge.message_to_task(
            make_update(9001, "算 17 加 25\n第二行"))
        self.assertIsNotNone(converted)
        self.assertEqual(converted["chat_id"], 12345)
        self.assertIn("算 17 加 25", converted["title"])
        self.assertIn("算 17 加 25", converted["body"])
        self.assertIn("12345", converted["body"])
        self.assertIn("@pilot-user", converted["body"])
        self.assertIn("9001", converted["body"])

    def test_non_text_message_is_skipped(self):
        self.assertIsNone(tb.TelegramBridge.message_to_task(
            make_update(9001, text=None)))
        self.assertIsNone(tb.TelegramBridge.message_to_task(
            {"update_id": 9002}))  # no "message" key at all
        self.assertIsNone(tb.TelegramBridge.message_to_task(
            make_update(9003, "   ")))  # blank text

    def test_poll_skips_non_text_but_advances_offset(self):
        sent = []
        client = telegram_client_with([make_update(9001, text=None)], sent)
        with tempfile.TemporaryDirectory() as tmp:
            bridge = tb.TelegramBridge(client, StubBus(), "telegram-bridge",
                                       "telegram-bridge", tmp,
                                       poll_timeout=1)
            summary = bridge.poll_once()
            self.assertEqual(summary["created"], [])
            self.assertEqual(summary["skipped"], 1)
            self.assertEqual(bridge.offsets.load(), 9002)

    def test_poll_skips_stale_redelivery(self):
        # A server that redelivers an already-confirmed update anyway:
        # the bridge must not create a duplicate task for it.
        sent = []

        def handler(req, timeout=None):
            body = json.loads(req.data.decode())
            if req.full_url.endswith("/getUpdates"):
                return FakeResponse(
                    {"ok": True,
                     "result": [make_update(9001, "算 1 加 1")]})
            raise AssertionError(f"unexpected method: {req.full_url}")

        client = tb.TelegramClient(FAKE_TOKEN, opener=FakeOpener(handler),
                                   min_send_interval=0)
        with tempfile.TemporaryDirectory() as tmp:
            bridge = tb.TelegramBridge(client, StubBus(), "telegram-bridge",
                                       "telegram-bridge", tmp,
                                       poll_timeout=1)
            bridge.offsets.save(9002)  # already past update 9001
            summary = bridge.poll_once()
            self.assertEqual(summary["created"], [])
            self.assertEqual(summary["skipped"], 1)


class RoundTripTests(unittest.TestCase):
    def _bridge(self, updates, tmp):
        sent = []
        client = telegram_client_with(updates, sent)
        bus = StubBus()
        bridge = tb.TelegramBridge(client, bus, "telegram-bridge",
                                   "telegram-bridge", tmp, poll_timeout=1)
        return bridge, bus, sent

    def test_poll_creates_task_and_advances_offset(self):
        with tempfile.TemporaryDirectory() as tmp:
            bridge, bus, sent = self._bridge(
                [make_update(9001, "算 17 加 25")], tmp)
            summary = bridge.poll_once()
            self.assertEqual(len(summary["created"]), 1)
            task = bus.tasks[summary["created"][0]]
            self.assertIn("算 17 加 25", task["body"])
            self.assertEqual(bridge.offsets.load(), 9002)
            self.assertEqual(sent, [])  # no reply before the task is done

    def test_result_delivered_to_origin_chat(self):
        with tempfile.TemporaryDirectory() as tmp:
            bridge, bus, sent = self._bridge(
                [make_update(9001, "算 17 加 25")], tmp)
            task_id = bridge.poll_once()["created"][0]
            bus.complete(task_id, "17 + 25 = 42")
            delivered = bridge.deliver_once()
        self.assertEqual(delivered["delivered"], [task_id])
        self.assertEqual(len(sent), 1)
        self.assertEqual(sent[0]["chat_id"], 12345)
        self.assertIn("42", sent[0]["text"])

    def test_no_delivery_for_unfinished_task(self):
        with tempfile.TemporaryDirectory() as tmp:
            bridge, bus, sent = self._bridge(
                [make_update(9001, "算 17 加 25")], tmp)
            bridge.poll_once()
            delivered = bridge.deliver_once()
        self.assertEqual(delivered["delivered"], [])
        self.assertEqual(sent, [])

    def test_pending_state_survives_restart(self):
        with tempfile.TemporaryDirectory() as tmp:
            bridge, bus, sent = self._bridge(
                [make_update(9001, "算 17 加 25")], tmp)
            task_id = bridge.poll_once()["created"][0]
            bus.complete(task_id, "17 + 25 = 42")
            # Fresh bridge instance over the same state dir.
            bridge2, _, sent2 = self._bridge([], tmp)
            bridge2.bus = bus  # same stub bus: task is done there
            delivered = bridge2.deliver_once()
        self.assertEqual(delivered["delivered"], [task_id])
        self.assertEqual(len(sent2), 1)
        self.assertIn("42", sent2[0]["text"])


class ClientBehaviorTests(unittest.TestCase):
    def test_rate_limit_429_surfaces_retry_after(self):
        def handler(req, timeout=None):
            payload = {"ok": False, "error_code": 429,
                       "description": "Too Many Requests: retry after 5",
                       "parameters": {"retry_after": 5}}
            raise urllib.error.HTTPError(
                req.full_url, 429, "Too Many Requests", {},
                io.BytesIO(json.dumps(payload).encode()))

        client = tb.TelegramClient(FAKE_TOKEN, opener=FakeOpener(handler),
                                   min_send_interval=0)
        with self.assertRaises(tb.TelegramError) as ctx:
            client.get_updates()
        self.assertEqual(ctx.exception.retry_after, 5)

    def test_send_pacing_waits_min_interval(self):
        sleeps = []
        clock = [1000.0]

        def handler(req, timeout=None):
            return FakeResponse({"ok": True,
                                 "result": {"message_id": 1}})

        client = tb.TelegramClient(
            FAKE_TOKEN, opener=FakeOpener(handler), min_send_interval=1.0,
            clock=lambda: clock[0], sleeper=lambda s: sleeps.append(s))
        client.send_message(1, "first")
        clock[0] += 0.2  # only 0.2s later
        client.send_message(1, "second")
        self.assertEqual(len(sleeps), 1)
        self.assertAlmostEqual(sleeps[0], 0.8, places=6)

    def test_token_never_leaks_into_repr_or_errors(self):
        def handler(req, timeout=None):
            raise urllib.error.HTTPError(
                req.full_url, 500, "Server Error", {},
                io.BytesIO(b'{"ok": false, "description": "boom"}'))

        client = tb.TelegramClient(FAKE_TOKEN, opener=FakeOpener(handler),
                                   min_send_interval=0)
        self.assertNotIn(FAKE_TOKEN, repr(client))
        self.assertNotIn(FAKE_TOKEN, str(client))
        with self.assertRaises(tb.TelegramError) as ctx:
            client.get_updates()
        self.assertNotIn(FAKE_TOKEN, str(ctx.exception))
        self.assertNotIn("bot" + FAKE_TOKEN, str(ctx.exception))


class SelfTestTests(unittest.TestCase):
    def test_self_test_subprocess_passes(self):
        proc = subprocess.run(
            [sys.executable, SCRIPT, "--self-test"],
            capture_output=True, text=True, timeout=120)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("self-test PASSED", proc.stdout)


if __name__ == "__main__":
    unittest.main()
