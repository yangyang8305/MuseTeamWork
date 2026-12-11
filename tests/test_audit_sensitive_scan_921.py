#!/usr/bin/env python3
"""audit_sensitive_scan.py 测试（任务 #921）。全部样本为构造假值，
敏感形状用拼接生成，避免测试文件本身被密钥扫描误报。
运行：python3 -m unittest discover -s tests -v（在 task-921/ 下）
或直接 python3 tests/test_audit_sensitive_scan_921.py
"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(os.path.dirname(HERE), "audit_sensitive_scan.py")
sys.path.insert(0, os.path.dirname(HERE))
import audit_sensitive_scan as scanner  # noqa: E402

FAKE = "FAKE" + "value123456"          # 假凭证值
HEX64 = "ab" * 32                       # 假 64 位十六进制
JWT = ".".join(["eyJ" + "hbGciOiJIUzI1NiJ9",
                "eyJ" + "zdWIiOiIxMjM0NTY3ODkwIn0",
                "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"])
PRIV = "-----BEGIN " + "RSA PRIVATE" + " KEY-----"


def run_cli(*args):
    return subprocess.run([sys.executable, SCRIPT, *args],
                          capture_output=True, text=True)


class ScanTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def write(self, name, text):
        path = os.path.join(self.tmp.name, name)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        return path

    # --- 四类命中 ---
    def test_key_value_equals(self):
        p = self.write("a.log", "tok" + "en=" + FAKE + "\n")
        r = run_cli(p)
        self.assertEqual(r.returncode, 10)
        self.assertIn("key-value", r.stdout)
        self.assertIn("length=%d" % len(FAKE), r.stdout)

    def test_key_value_json_and_compound_keys(self):
        p = self.write("a.jsonl",
                       '{"api_' + 'key": "' + FAKE + '"}\n'
                       '{"client_' + 'secret": "' + FAKE + 'x"}\n'
                       "pass" + "word: " + FAKE + "y\n")
        r = run_cli("--json", p)
        data = json.loads(r.stdout)
        self.assertEqual(data["counts"]["key-value"], 3)
        self.assertEqual([f["line"] for f in data["findings"]], [1, 2, 3])

    def test_bearer(self):
        p = self.write("a.log", "Authorization: Bear" + "er " + FAKE + "\n")
        r = run_cli(p)
        self.assertEqual(r.returncode, 10)
        self.assertIn("key-value", r.stdout)

    def test_hex_long_even_with_sha256_context(self):
        p = self.write("a.log", "sha256=" + HEX64 + "\n")
        r = run_cli("--json", p)
        data = json.loads(r.stdout)
        self.assertEqual(data["counts"]["hex-long"], 1)
        self.assertEqual(data["findings"][0]["length"], 64)

    def test_hex_short_not_reported(self):
        p = self.write("a.log", "id=" + "ab" * 8 + "\n")  # 16 位 < 32
        self.assertEqual(run_cli(p).returncode, 0)

    def test_jwt(self):
        p = self.write("a.log", "jwt " + JWT + "\n")
        r = run_cli("--json", p)
        data = json.loads(r.stdout)
        self.assertEqual(data["counts"]["jwt"], 1)
        self.assertEqual(data["findings"][0]["length"], len(JWT))

    def test_private_key_header(self):
        p = self.write("a.log", PRIV + "\n")
        r = run_cli(p)
        self.assertEqual(r.returncode, 10)
        self.assertIn("private-key", r.stdout)

    def test_overlap_reported_once(self):
        # token=<64hex> 只报 key-value 一次，不重复报 hex-long
        p = self.write("a.log", "tok" + "en=" + HEX64 + "\n")
        data = json.loads(run_cli("--json", p).stdout)
        self.assertEqual(data["total"], 1)
        self.assertEqual(data["counts"]["key-value"], 1)

    # --- 脱敏值不报 ---
    def test_redacted_values_not_reported(self):
        p = self.write("a.jsonl",
                       '{"tok' + 'en": "***"}\n'
                       '{"api_' + 'key": "[redacted]"}\n'
                       '{"pass' + 'word": "<redacted>"}\n'
                       '{"sec' + 'ret": ""}\n'
                       '{"tok' + 'en": null}\n')
        r = run_cli(p)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_non_sensitive_key_not_reported(self):
        p = self.write("a.log", "monkey=banana\nuser=alice\n")
        self.assertEqual(run_cli(p).returncode, 0)

    # --- 报告不含原文 ---
    def test_report_never_contains_value(self):
        p = self.write("a.log",
                       "tok" + "en=" + FAKE + "\n" + JWT + "\n" + HEX64 + "\n")
        for args in ((p,), ("--json", p)):
            r = run_cli(*args)
            for secret in (FAKE, JWT, HEX64):
                self.assertNotIn(secret, r.stdout)
                self.assertNotIn(secret[:12], r.stdout)
            self.assertNotIn(secret, r.stderr)

    def test_sha256_prefix_correct(self):
        findings = scanner.scan_line("x", 1, "tok" + "en=" + FAKE)
        self.assertEqual(len(findings), 1)
        self.assertEqual(
            findings[0]["sha256_prefix"],
            hashlib.sha256(FAKE.encode()).hexdigest()[:8])

    # --- 退出码 ---
    def test_exit_clean_zero(self):
        p = self.write("a.log", "all quiet\n")
        self.assertEqual(run_cli(p).returncode, 0)

    def test_exit_missing_file_one(self):
        missing = os.path.join(self.tmp.name, "nope.log")
        r = run_cli(missing)
        self.assertEqual(r.returncode, 1)
        self.assertIn("nope.log", r.stderr)

    def test_exit_param_error_two(self):
        self.assertEqual(run_cli().returncode, 2)
        self.assertEqual(run_cli("--bogus", "x").returncode, 2)
        self.assertEqual(run_cli("--json").returncode, 2)

    def test_missing_plus_findings_exit_one_but_reports(self):
        p = self.write("a.log", "tok" + "en=" + FAKE + "\n")
        missing = os.path.join(self.tmp.name, "nope.log")
        r = run_cli("--json", p, missing)
        self.assertEqual(r.returncode, 1)
        data = json.loads(r.stdout)
        self.assertEqual(data["total"], 1)
        self.assertEqual(len(data["errors"]), 1)

    # --- --json 结构与多文件汇总 ---
    def test_json_structure(self):
        p = self.write("a.log", "tok" + "en=" + FAKE + "\n")
        data = json.loads(run_cli("--json", p).stdout)
        self.assertEqual(data["files"], [p])
        self.assertEqual(set(data["counts"]),
                         {"key-value", "hex-long", "jwt", "private-key"})
        f = data["findings"][0]
        self.assertEqual(set(f), {"file", "line", "category",
                                  "length", "sha256_prefix"})
        self.assertEqual(len(f["sha256_prefix"]), 8)

    def test_multi_file_summary(self):
        p1 = self.write("a.log", "tok" + "en=" + FAKE + "\n" + HEX64 + "\n")
        p2 = self.write("b.log", JWT + "\n" + PRIV + "\nquiet\n")
        r = run_cli("--json", p1, p2)
        self.assertEqual(r.returncode, 10)
        data = json.loads(r.stdout)
        self.assertEqual(data["files"], [p1, p2])
        self.assertEqual(data["total"], 4)
        self.assertEqual(data["counts"], {"key-value": 1, "hex-long": 1,
                                           "jwt": 1, "private-key": 1})


if __name__ == "__main__":
    unittest.main()
