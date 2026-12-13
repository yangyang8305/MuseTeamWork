import base64, hashlib, importlib.util, io, json, os, sys, unittest
from contextlib import redirect_stderr, redirect_stdout

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "..", "smoke_source_gate.py")
gate = None
if os.path.exists(SCRIPT):
    spec = importlib.util.spec_from_file_location("smoke_source_gate", SCRIPT)
    gate = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(gate)

SRC = b"smoke source 20261213w\n"
B64 = base64.b64encode(SRC)

def ok_fleet(fn): return SRC
def ok_relay(fn): return B64
def missing(fn): raise gate.RouteMissing("not found: " + fn)
def unknown(fn): raise gate.RouteUnknown("cannot reach")

class GateTest(unittest.TestCase):
    def setUp(self):
        if gate is None:
            self.fail("smoke_source_gate.py missing (baseline)")

    def run_main(self, argv, fleet=ok_fleet, relay=ok_relay):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            try:
                code = gate.main(argv, fleet_fetcher=fleet, relay_fetcher=relay)
            except SystemExit as ex:  # argparse 坏参数
                code = ex.code
        return code, out.getvalue(), err.getvalue()

    def test_dual_present_ok(self):
        code, out, _ = self.run_main(["20261213w"])
        self.assertEqual(code, 0); self.assertIn("RESULT: OK", out)
        self.assertIn(hashlib.sha256(SRC).hexdigest(), out)

    def test_missing_fleet_exit1_names_route(self):
        code, out, _ = self.run_main(["20261213w"], fleet=missing)
        self.assertEqual(code, 1)
        self.assertIn("[fleet-ws] MISSING", out)

    def test_missing_relay_exit1_names_route(self):
        code, out, _ = self.run_main(["20261213w"], relay=missing)
        self.assertEqual(code, 1)
        self.assertIn("smoke-20261213w.txt.b64 [relay] MISSING", out)

    def test_sha_mismatch_exit1_reports_both_sha(self):
        other = b"different\n"
        code, out, _ = self.run_main(
            ["20261213w"], relay=lambda fn: base64.b64encode(other))
        self.assertEqual(code, 1); self.assertIn("MISMATCH", out)
        self.assertIn(hashlib.sha256(SRC).hexdigest(), out)
        self.assertIn(hashlib.sha256(other).hexdigest(), out)

    def test_bad_name_exit2(self):
        code, _, err = self.run_main(["../evil"])
        self.assertEqual(code, 2); self.assertIn("invalid smoke name", err)

    def test_reply_name_exit2(self):
        code, _, _ = self.run_main(["smoke-20261213w-reply.txt"])
        self.assertEqual(code, 2)

    def test_missing_arg_exit2(self):
        code, _, _ = self.run_main([])
        self.assertEqual(code, 2)

    def test_json_output(self):
        code, out, _ = self.run_main(["smoke-20261213w.txt", "--json"])
        self.assertEqual(code, 0)
        rep = json.loads(out)
        self.assertTrue(rep["ok"]); self.assertEqual(rep["problems"], [])
        self.assertEqual(rep["routes"]["fleet-ws"]["sha256"],
                         rep["routes"]["relay"]["sha256"])
        self.assertEqual(rep["relay_file"], "smoke-20261213w.txt.b64")

    def test_invalid_b64_exit1(self):
        code, out, _ = self.run_main(["20261213w"],
                                     relay=lambda fn: b"!!!not-b64!!!")
        self.assertEqual(code, 1); self.assertIn("INVALID-B64", out)

    def test_unknown_route_exit1_not_ok(self):
        code, out, _ = self.run_main(["20261213w"], fleet=unknown)
        self.assertEqual(code, 1); self.assertIn("UNKNOWN", out)
        self.assertNotIn("RESULT: OK", out)

    def test_normalize_variants(self):
        self.assertEqual(gate.normalize_name("20261213w"), "20261213w")
        self.assertEqual(gate.normalize_name("smoke-20261213w"), "20261213w")
        self.assertEqual(gate.normalize_name("smoke-20261213w.txt"), "20261213w")
        self.assertIsNone(gate.normalize_name(""))
        self.assertIsNone(gate.normalize_name("a/b"))

    def test_b64_with_whitespace_decodes(self):
        wrapped = B64[:8] + b"\n" + B64[8:] + b"\n"
        code, out, _ = self.run_main(["20261213w"], relay=lambda fn: wrapped)
        self.assertEqual(code, 0)

if __name__ == "__main__":
    unittest.main()
