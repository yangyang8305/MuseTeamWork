#!/usr/bin/env python3
"""test_bridge_adapter.py - bridge adapter stub tests (task #346).

Covers the pilot stub bot's arithmetic parsing (pure functions, no
network) and the adapter's --self-test end to end against its in-process
fake bus (subprocess, no live relay, no tokens, no network).

Run: python3 -m unittest tests.test_bridge_adapter -v
     (from the repo root; bridge-adapter.py lives in scripts/).
"""
import os
import subprocess
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ADAPTER = os.path.join(HERE, "..", "scripts", "bridge-adapter.py")


def load_adapter():
    import importlib.util
    spec = importlib.util.spec_from_file_location("bridge_adapter", ADAPTER)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


MOD = load_adapter()
StubBot = MOD.StubBot


class TestStubBot(unittest.TestCase):
    def setUp(self):
        self.bot = StubBot()

    def test_add_chinese(self):
        ok, text = self.bot.handle({"title": "算 17 加 25", "body": ""})
        self.assertTrue(ok)
        self.assertEqual(text, "17 + 25 = 42")

    def test_add_symbol(self):
        ok, text = self.bot.handle({"title": "37+45", "body": ""})
        self.assertTrue(ok)
        self.assertEqual(text, "37 + 45 = 82")

    def test_subtract_multiply_divide(self):
        for title, expected in [
            ("73 减 18", "73 - 18 = 55"),
            ("6 乘 7", "6 * 7 = 42"),
            ("20 除以 4", "20 / 4 = 5"),
        ]:
            ok, text = self.bot.handle({"title": title, "body": ""})
            self.assertTrue(ok, title)
            self.assertEqual(text, expected, title)

    def test_refuses_non_arithmetic(self):
        ok, text = self.bot.handle({"title": "写一份报告", "body": "请写季度报告"})
        self.assertFalse(ok)
        self.assertIn("只做算术题", text)

    def test_refuses_divide_by_zero(self):
        ok, text = self.bot.handle({"title": "算 5 除以 0", "body": ""})
        self.assertFalse(ok)
        self.assertIn("除数不能为 0", text)

    def test_finds_expression_in_body(self):
        ok, text = self.bot.handle({"title": "帮忙算一下", "body": "算 12 加 30"})
        self.assertTrue(ok)
        self.assertEqual(text, "12 + 30 = 42")


class TestSelfTest(unittest.TestCase):
    def test_self_test_passes_on_fake_bus(self):
        # --self-test must run entirely against the in-process fake bus:
        # no bus key file, no live relay. Point HOME at a temp dir so no
        # token file can leak into the real home.
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            env = dict(os.environ, HOME=tmp, HTTPS_PROXY="")
            r = subprocess.run(
                [sys.executable, ADAPTER, "--agent", "stub-selftest-346",
                 "--self-test"],
                capture_output=True, text=True, timeout=60,
                env=env, cwd=tmp)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("self-test PASSED", r.stdout)
        self.assertIn("arithmetic-completed", r.stdout)
        self.assertIn("non-arithmetic-refused", r.stdout)


if __name__ == "__main__":
    unittest.main()
