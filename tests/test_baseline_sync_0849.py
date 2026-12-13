#!/usr/bin/env python3
"""baseline_sync.py 新增测试（任务 #1066）：凭证候选顺序与原始文件
自动编码。桩两路内存存储，不碰真网、不读真实凭证内容。

运行：python3 -m unittest tests.test_baseline_sync_0849 -v
（在 baseline_sync.py 所在目录；基线对照：旧版脚本无新函数/新行为，
本文件对旧版应有失败。）
"""
import base64
import io
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(
    os.path.abspath(__file__))))
import baseline_sync as bs

RAW = b"<!doctype html><title>v157</title>\n"
ENCODED = base64.b64encode(RAW)
NAME = "console-v157.html.b64"


class FakeRoute:
    def __init__(self, store=None):
        self.store = store
        self.put_calls = 0

    def get(self, name):
        if self.store is None:
            raise bs.RouteMissing("file not found: %s" % name)
        return self.store

    def put(self, name, data):
        self.put_calls += 1
        self.store = data


def routes(fleet, relay):
    return {bs.ROUTE_FLEET: fleet, bs.ROUTE_RELAY: relay}


class TestCredentialCandidates(unittest.TestCase):
    def test_key_candidate_order(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            names = [os.path.basename(p)
                     for p in bs._relay_key_candidates() if p]
        self.assertEqual(names, ["relay-key.txt", "bus-key.txt"])

    def test_token_candidate_order(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            names = [os.path.basename(p)
                     for p in bs._relay_token_candidates() if p]
        self.assertEqual(names,
                         ["chovy-agent-token.txt", "worker-token.txt"])

    def test_env_candidate_comes_first(self):
        env = {"FLEET_BUS_KEY_FILE": "/tmp/k", "FLEET_BUS_TOKEN_FILE": "/tmp/t"}
        with mock.patch.dict(os.environ, env, clear=True):
            self.assertEqual(bs._relay_key_candidates()[0], "/tmp/k")
            self.assertEqual(bs._relay_token_candidates()[0], "/tmp/t")

    def test_first_existing_candidate_wins(self):
        with tempfile.TemporaryDirectory() as td:
            first = os.path.join(td, "relay-key.txt")
            second = os.path.join(td, "bus-key.txt")
            with open(first, "w") as f:
                f.write("first-value\n")
            with open(second, "w") as f:
                f.write("second-value\n")
            self.assertEqual(
                bs._read_secret([first, second], "bus key"),
                "first-value")


class TestNormalizeLocalData(unittest.TestCase):
    def test_raw_html_auto_encoded_and_synced_both_routes(self):
        with tempfile.TemporaryDirectory() as td:
            local = os.path.join(td, "console.html")
            with open(local, "wb") as f:
                f.write(RAW)
            fleet, relay = FakeRoute(), FakeRoute()
            out = io.StringIO()
            with redirect_stdout(out):
                code = bs.main([NAME, "--local-path", local],
                               routes=routes(fleet, relay))
            self.assertEqual(code, 0, out.getvalue())
            self.assertEqual(fleet.store, ENCODED)
            self.assertEqual(relay.store, ENCODED)
            self.assertEqual(base64.b64decode(fleet.store), RAW)

    def test_single_line_b64_not_double_encoded(self):
        self.assertEqual(
            bs.normalize_local_data(NAME, "console.html", ENCODED),
            ENCODED)
        self.assertEqual(
            bs.normalize_local_data(NAME, "console-v157.html.b64",
                                    ENCODED + b"\n"),
            ENCODED + b"\n")

    def test_invalid_b64_file_exits_2_and_writes_nothing(self):
        with tempfile.TemporaryDirectory() as td:
            local = os.path.join(td, "console-v157.html.b64")
            with open(local, "wb") as f:
                f.write(b"not!!base64\n")
            fleet, relay = FakeRoute(), FakeRoute()
            err = io.StringIO()
            with redirect_stderr(err):
                code = bs.main([NAME, "--local-path", local],
                               routes=routes(fleet, relay))
            self.assertEqual(code, 2)
            self.assertEqual(fleet.put_calls + relay.put_calls, 0)
            self.assertIn("base64", err.getvalue())

    def test_multiline_b64_file_exits_2(self):
        wrapped = base64.encodebytes(RAW * 20)
        with self.assertRaises(ValueError):
            bs.normalize_local_data(NAME, "x.html.b64", wrapped)

    def test_raw_suffix_mismatch_exits_2(self):
        with self.assertRaises(ValueError):
            bs.normalize_local_data(NAME, "console.png", RAW)

    def test_decoded_non_utf8_for_html_exits_2(self):
        bad = base64.b64encode(b"\xff\xfe\x00binary")
        with self.assertRaises(ValueError):
            bs.normalize_local_data(NAME, "console.html", bad)

    def test_empty_raw_file_exits_2(self):
        with self.assertRaises(ValueError):
            bs.normalize_local_data(NAME, "console.html", b"")

    def test_b64_local_for_plain_baseline_exits_2(self):
        with self.assertRaises(ValueError):
            bs.normalize_local_data("console.html", "console.html.b64",
                                    ENCODED)

    def test_plain_baseline_raw_unchanged(self):
        self.assertEqual(
            bs.normalize_local_data("console.html", "console.html", RAW),
            RAW)


if __name__ == "__main__":
    unittest.main()
