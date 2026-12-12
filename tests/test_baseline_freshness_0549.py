#!/usr/bin/env python3
"""#1055 baseline_freshness_check.py 测试（注入样本，不碰真实共享区）。
用法: python3 tests/test_baseline_freshness_0549.py
基线对照: BASELINE_FRESHNESS_CHECK=/nonexistent/baseline_freshness_check.py \
          python3 tests/test_baseline_freshness_0549.py（脚本不存在应失败）
"""
import base64
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = os.environ.get("BASELINE_FRESHNESS_CHECK") or str(
    HERE.parent / "baseline_freshness_check.py")

LOCAL = b"<html>console v153 local</html>\n"
OTHER = b"<html>console v152 stale</html>\n"


def b64(data):
    return base64.b64encode(data).decode()


class BaselineFreshnessTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.local = self.dir / "console.html"
        self.local.write_bytes(LOCAL)

    def tearDown(self):
        self.tmp.cleanup()

    def inject(self, name, data):
        p = self.dir / name
        if data is not None:
            p.write_text(b64(data), encoding="utf-8")
        return str(p)  # data=None 时不建文件，模拟该路缺失

    def run_check(self, fleet_data, relay_data, extra=(), local=None):
        args = [sys.executable, SCRIPT, str(local or self.local),
                "--fleet-file", self.inject("fleet.b64", fleet_data),
                "--relay-file", self.inject("relay.b64", relay_data)] + list(extra)
        return subprocess.run(args, capture_output=True, text=True)

    def test_both_match_exit_0(self):
        r = self.run_check(LOCAL, LOCAL)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("fleet-ws: 一致", r.stdout)
        self.assertIn("relay: 一致", r.stdout)
        self.assertIn(hashlib.sha256(LOCAL).hexdigest(), r.stdout)

    def test_one_mismatch_exit_1(self):
        r = self.run_check(OTHER, LOCAL)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("fleet-ws: 不一致", r.stdout)
        self.assertIn("relay: 一致", r.stdout)

    def test_one_missing_exit_1(self):
        r = self.run_check(LOCAL, None)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("relay: 缺失", r.stdout)
        self.assertIn("fleet-ws: 一致", r.stdout)

    def test_both_missing_exit_1(self):
        r = self.run_check(None, None)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("fleet-ws: 缺失", r.stdout)
        self.assertIn("relay: 缺失", r.stdout)

    def test_local_missing_exit_2(self):
        r = self.run_check(LOCAL, LOCAL, local=self.dir / "nope.html")
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertIn("本地文件缺失", r.stdout + r.stderr)

    def test_json_fields(self):
        r = self.run_check(OTHER, None, extra=["--json",
                                                "--baseline", "console-v153.html.b64"])
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        d = json.loads(r.stdout)
        self.assertFalse(d["ok"])
        self.assertEqual(d["baseline"], "console-v153.html.b64")
        self.assertEqual(d["local"]["sha256"], hashlib.sha256(LOCAL).hexdigest())
        self.assertEqual(d["local"]["bytes"], len(LOCAL))
        by = {s["source"]: s for s in d["sources"]}
        self.assertEqual(by["fleet-ws"]["status"], "mismatch")
        self.assertEqual(by["fleet-ws"]["sha256"],
                         hashlib.sha256(OTHER).hexdigest())
        self.assertEqual(by["relay"]["status"], "missing")
        self.assertIsNone(by["relay"]["sha256"])

    def test_bad_b64_is_error_exit_1(self):
        bad = self.dir / "fleet.b64"
        bad.write_text("!!!not-base64!!!", encoding="utf-8")
        r = subprocess.run(
            [sys.executable, SCRIPT, str(self.local),
             "--fleet-file", str(bad),
             "--relay-file", self.inject("relay.b64", LOCAL)],
            capture_output=True, text=True)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("fleet-ws: 取回失败", r.stdout)

    def test_bad_argument_exit_2(self):
        r = subprocess.run([sys.executable, SCRIPT, "--no-such-flag"],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)


if __name__ == "__main__":
    unittest.main(verbosity=2)
