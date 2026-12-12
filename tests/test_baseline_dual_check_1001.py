#!/usr/bin/env python3
"""tests/test_baseline_dual_check_1001.py — baseline_dual_check 预检
脚本的规格测试（任务 #1001）。

全部用桩 fetcher / 临时目录构造，不依赖现网、不写共享区：
两路一致通过、一路缺失指明缺失路、两路 sha 不同、unknown、
参数错、--json、本地一路比对、多基线名一坏一好、.b64 解码失败。
"""
import base64
import contextlib
import hashlib
import io
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(
    0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.getcwd())

import baseline_dual_check as bdc  # noqa: E402


def present(data):
    return lambda name: data


def missing(route):
    def fetch(name):
        raise bdc.RouteMissing("%s: file not found: %s" % (route, name))
    return fetch


def unknown(route):
    def fetch(name):
        raise bdc.RouteUnknown(
            "%s: cannot reach service (timed out)" % route)
    return fetch


def run_main(argv, fleet, relay):
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), \
            contextlib.redirect_stderr(err):
        code = bdc.main(argv, fleet_fetcher=fleet, relay_fetcher=relay)
    return code, out.getvalue(), err.getvalue()


class BaselineDualCheckTest(unittest.TestCase):
    def test_both_routes_agree_passes(self):
        data = b"console-bytes"
        code, out, _ = run_main(
            ["console-v143.html.b64"], present(data), present(data))
        self.assertEqual(code, 0)
        self.assertIn("OK", out)
        self.assertIn(hashlib.sha256(data).hexdigest(), out)

    def test_relay_missing_names_relay_route(self):
        code, out, _ = run_main(
            ["console-v139.html.b64"], present(b"abc"),
            missing("relay"))
        self.assertEqual(code, 1)
        self.assertIn("relay route MISSING", out)
        self.assertIn("fleet-ws present (3B", out)
        self.assertNotIn("fleet-ws route MISSING", out)

    def test_fleet_missing_names_fleet_route(self):
        code, out, _ = run_main(
            ["server-v118.mjs.b64"], missing("fleet-ws"),
            present(b"xyz"))
        self.assertEqual(code, 1)
        self.assertIn("fleet-ws route MISSING", out)
        self.assertIn("relay present (3B", out)

    def test_sha_mismatch_shows_both_sides(self):
        a, b = b"version-a", b"version-b-longer"
        code, out, _ = run_main(
            ["console-v143.html.b64"], present(a), present(b))
        self.assertEqual(code, 1)
        self.assertIn("sha256 MISMATCH", out)
        self.assertIn("fleet-ws %dB sha256 %s"
                      % (len(a), hashlib.sha256(a).hexdigest()[:12]),
                      out)
        self.assertIn("relay %dB sha256 %s"
                      % (len(b), hashlib.sha256(b).hexdigest()[:12]),
                      out)

    def test_unknown_route_fails_not_passes(self):
        code, out, _ = run_main(
            ["console-v143.html.b64"], unknown("fleet-ws"),
            present(b"abc"))
        self.assertEqual(code, 1)
        self.assertIn("fleet-ws route UNKNOWN", out)
        self.assertIn("RESULT: FAIL", out)

    def test_param_error_exit_2(self):
        # 无基线名：argparse 退出 2
        with contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as ctx:
                bdc.main([], fleet_fetcher=present(b""),
                         relay_fetcher=present(b""))
        self.assertEqual(ctx.exception.code, 2)
        # --local-path 个数与基线名对不上：返回 2
        code, _out, err = run_main(
            ["a.b64", "b.b64", "c.b64",
             "--local-path", "/tmp/x", "--local-path", "/tmp/y"],
            present(b"a"), present(b"a"))
        self.assertEqual(code, 2)
        self.assertIn("error", err)

    def test_json_output_machine_readable(self):
        code, out, _ = run_main(
            ["console-v139.html.b64", "--json"], present(b"abc"),
            missing("relay"))
        self.assertEqual(code, 1)
        report = json.loads(out)
        self.assertFalse(report["ok"])
        result = report["results"][0]
        self.assertEqual(result["routes"]["fleet-ws"]["status"],
                         "present")
        self.assertEqual(result["routes"]["fleet-ws"]["bytes"], 3)
        self.assertEqual(result["routes"]["relay"]["status"], "missing")
        self.assertTrue(any("relay route MISSING" in p
                            for p in result["problems"]))

    def test_local_path_b64_decoded_and_mismatch_named(self):
        data = b"local-console"
        with tempfile.TemporaryDirectory() as td:
            local = os.path.join(td, "console-v143.html.b64")
            with open(local, "wb") as f:
                f.write(base64.b64encode(data))
            code, out, _ = run_main(
                ["console-v143.html.b64", "--local-path", local],
                present(data), present(data))
            self.assertEqual(code, 0, out)
            # 本地与两路不同：指明 local 一侧参与 mismatch
            with open(local, "wb") as f:
                f.write(base64.b64encode(b"other"))
            code, out, _ = run_main(
                ["console-v143.html.b64", "--local-path", local],
                present(data), present(data))
            self.assertEqual(code, 1)
            self.assertIn("local", out)
            self.assertIn("MISMATCH", out)

    def test_multiple_names_one_bad_fails(self):
        def fleet(name):
            return b"same"
        def relay(name):
            if name.startswith("bad"):
                raise bdc.RouteMissing("file not found: %s" % name)
            return b"same"
        code, out, _ = run_main(
            ["good.b64", "bad.b64", "--json"], fleet, relay)
        self.assertEqual(code, 1)
        report = json.loads(out)
        self.assertTrue(report["results"][0]["ok"])
        self.assertFalse(report["results"][1]["ok"])

    def test_invalid_b64_is_invalid_not_present(self):
        with self.assertRaises(bdc.RouteInvalid):
            bdc._decode_if_b64("x.html.b64", b"!!!not-base64!!!",
                               "relay")


if __name__ == "__main__":
    unittest.main(verbosity=2)
