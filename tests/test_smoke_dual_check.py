#!/usr/bin/env python3
"""tests/test_smoke_dual_check.py — smoke_dual_check.py 的测试。

全部用桩 fetcher，不依赖现网。运行：
python3 -m unittest tests.test_smoke_dual_check
或直接：python3 tests/test_smoke_dual_check.py
"""
import hashlib
import io
import json
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "smoke_dual_check.py"
sys.path.insert(0, str(SCRIPT.parent))
import smoke_dual_check as sdc  # noqa: E402

SRC = b"smoke-20261212r source\n"
REPLY = b"smoke-20261212r reply 2d305694\n"
FULL = {"smoke-20261212r.txt": SRC, "smoke-20261212r-reply.txt": REPLY}


def stub(table):
    def fetch(filename):
        if filename not in table:
            raise sdc.RouteMissing("file not found: %s" % filename)
        value = table[filename]
        if isinstance(value, Exception):
            raise value
        return value
    return fetch


class SmokeDualCheckTest(unittest.TestCase):
    def run_main(self, argv, fleet, relay):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            code = sdc.main(argv, fleet_fetcher=stub(fleet),
                            relay_fetcher=stub(relay))
        return code, out.getvalue(), err.getvalue()

    def test_four_cells_agree_exit0(self):
        code, out, _ = self.run_main(["20261212r"], FULL, FULL)
        self.assertEqual(code, 0, out)
        self.assertIn("RESULT: OK", out)
        self.assertIn("[source/fleet-ws] present %dB" % len(SRC), out)
        self.assertIn("[reply/relay] present %dB" % len(REPLY), out)
        self.assertIn(hashlib.sha256(SRC).hexdigest(), out)

    def test_one_route_missing_names_route_and_cell(self):
        relay = {"smoke-20261212r-reply.txt": REPLY}  # 源中转缺失
        code, out, _ = self.run_main(["20261212r"], FULL, relay)
        self.assertEqual(code, 1, out)
        self.assertIn("[source/relay] MISSING", out)
        self.assertIn("while fleet-ws present", out)
        self.assertIn("RESULT: FAIL", out)

    def test_reply_missing_on_fleet_route(self):
        fleet = {"smoke-20261212r.txt": SRC}
        code, out, _ = self.run_main(["20261212r"], fleet, FULL)
        self.assertEqual(code, 1, out)
        self.assertIn("[reply/fleet-ws] MISSING", out)

    def test_sha_mismatch_reported(self):
        relay = dict(FULL, **{"smoke-20261212r.txt": b"different\n"})
        code, out, _ = self.run_main(["20261212r"], FULL, relay)
        self.assertEqual(code, 1, out)
        self.assertIn("[source] sha256 MISMATCH", out)

    def test_unknown_route_not_passed(self):
        relay = dict(FULL)
        relay["smoke-20261212r-reply.txt"] = sdc.RouteUnknown("boom")
        code, out, _ = self.run_main(["20261212r"], FULL, relay)
        self.assertEqual(code, 1, out)
        self.assertIn("[reply/relay] UNKNOWN", out)

    def test_all_missing_exit1(self):
        code, out, _ = self.run_main(["20990101z"], {}, {})
        self.assertEqual(code, 1, out)
        self.assertEqual(out.count("PROBLEM"), 4)  # 四格各一条

    def test_json_four_cells(self):
        code, out, _ = self.run_main(["20261212r", "--json"], FULL, FULL)
        self.assertEqual(code, 0, out)
        data = json.loads(out)
        self.assertTrue(data["ok"])
        self.assertEqual(data["name"], "20261212r")
        for cell in ("source", "reply"):
            for route in ("fleet-ws", "relay"):
                p = data["cells"][cell][route]
                self.assertEqual(p["status"], "present")
                self.assertEqual(len(p["sha256"]), 64)

    def test_name_normalization(self):
        for raw in ("20261212r", "smoke-20261212r",
                    "smoke-20261212r.txt", "smoke-20261212r-reply.txt"):
            self.assertEqual(sdc.normalize_name(raw), "20261212r", raw)
        code, out, _ = self.run_main(["smoke-20261212r.txt"], FULL, FULL)
        self.assertEqual(code, 0, out)

    def test_invalid_name_exit2(self):
        for raw in ("", "../etc/passwd", "a/b", "..", "-x"):
            self.assertIsNone(sdc.normalize_name(raw), raw)
        for raw in ("../etc/passwd", "a/b", ".."):
            code, _out, err = self.run_main([raw], FULL, FULL)
            self.assertEqual(code, 2, raw)
            self.assertIn("invalid smoke name", err)

    def test_check_smoke_problems_list(self):
        report = sdc.check_smoke("20261212r", stub(FULL),
                                 stub({"smoke-20261212r-reply.txt": REPLY}))
        self.assertFalse(report["ok"])
        self.assertEqual(len(report["problems"]), 1)
        self.assertIn("source/relay", report["problems"][0])



class RelayB64FallbackTest(unittest.TestCase):
    def test_b64_variant_decoded(self):
        import base64 as b64
        class FakeWs:
            @staticmethod
            def bus_get_file(name):
                if name == "smoke-x.txt.b64":
                    return b64.b64encode(b"hello\n")
                raise Exception("file not found: " + name)
        orig = sdc._import_fleet_ws
        sdc._import_fleet_ws = lambda: FakeWs
        try:
            fetch = sdc.make_relay_fetcher()
            self.assertEqual(fetch("smoke-x.txt"), b"hello\n")
        finally:
            sdc._import_fleet_ws = orig

if __name__ == "__main__":
    unittest.main()
