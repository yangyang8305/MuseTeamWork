#!/usr/bin/env python3
"""任务 #925：审计敏感值扫描结果进故障诊断包。

假传输 + tempfile，不连现网、不读密钥；凭证文件指向临时空文件。
DIAG_BUNDLE_PATH 可指向基线版 diag_bundle-2049 解码版跑对照
（应至少 3 项失败）。扫描汇总形状按 audit_sensitive_scan.py --json
构造：{files, findings, counts}，findings 每条含文件/行号/类别/长度/
sha 前 8 位；另塞一条假命中值原文，断言包内 grep 不到。
"""
import importlib.util
import json
import os
import tempfile
import unittest
from pathlib import Path


def load_module():
    path = os.environ.get("DIAG_BUNDLE_PATH") or str(
        Path(__file__).resolve().parent.parent / "diag_bundle.py")
    spec = importlib.util.spec_from_file_location("diag_bundle_925", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


db = load_module()
FAKE_HIT = "FAKE-HIT-VALUE-925-abcdef"
FAKE_PATH = "fake-dir-925/fake-file-925.txt"
FAKE_SHA = "deadbeef"


class FakeTransport:
    def get_json(self, url, headers=None):
        if url.endswith("/api/state"):
            return 200, {"seq": 1, "counts": {"done": 1}, "wsRoot": [],
                         "agents": []}, 1
        if url.endswith("/api/alerts"):
            return 200, {"count": 0, "alerts": []}, 1
        if url.endswith("/api/audit"):
            return 200, {"audit": []}, 1
        return 404, None, 1

    def http_probe(self, url, headers=None):
        return (404 if "__round_check_probe__" in url else 200), 1

    def tcp_probe(self, host, port):
        return True, 1

    def run_round_check(self, path, cfg):
        return 0, '{"ok": true}\n'


def scan_payload():
    return {
        "generated_at": "2026-12-11T10:49:00Z",
        "files": 12,
        "findings": [
            {"file": FAKE_PATH, "line": 42, "category": "token_like",
             "length": 24, "sha256_prefix": FAKE_SHA, "value": FAKE_HIT},
            {"file": FAKE_PATH, "line": 77, "category": "token_like",
             "length": 24, "sha256_prefix": FAKE_SHA, "value": FAKE_HIT},
            {"file": "other-925.txt", "line": 3,
             "category": "password_like", "length": 10,
             "sha256_prefix": "cafef00d", "value": FAKE_HIT},
        ],
        "counts": {"token_like": 2, "password_like": 1},
    }


class AuditScanBundleTest(unittest.TestCase):
    def run_bundle(self, tmp, audit_arg="__none__", cwd=None):
        out = os.path.join(tmp, "bundle")
        empty = os.path.join(tmp, "empty-cred.txt")
        Path(empty).write_text("")
        argv = ["--out", out,
                "--cooccur", os.path.join(tmp, "no-cooccur.json"),
                "--retention-result", os.path.join(tmp, "no-retention.json"),
                "--bus-key-file", empty, "--bus-token-file", empty,
                "--fleet-ws-token-file", empty]
        if audit_arg != "__none__":
            argv += ["--audit-scan", audit_arg]
        old = os.getcwd()
        try:
            if cwd:
                os.chdir(cwd)
            code = db.main(argv, transport=FakeTransport())
        finally:
            os.chdir(old)
        manifest = json.loads(Path(out, "manifest.json").read_text())
        section = json.loads(Path(out, "audit-scan.json").read_text())
        bundle_text = "\n".join(
            p.read_text(errors="replace")
            for p in sorted(Path(out).iterdir()) if p.is_file())
        return code, manifest, section, bundle_text

    def write_json(self, tmp, data, name="scan.json"):
        p = os.path.join(tmp, name)
        Path(p).write_text(json.dumps(data, ensure_ascii=False))
        return p

    def test_findings_counts_only_no_detail_in_bundle(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, scan_payload())
            code, manifest, section, bundle_text = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(manifest["audit_scan_status"], "ok")
            self.assertEqual(manifest["audit_scan_finding_count"], 3)
            self.assertEqual(manifest["audit_scan_file_count"], 12)
            self.assertEqual(section["status"], "ok")
            self.assertEqual(section["scanned_file_count"], 12)
            self.assertEqual(section["finding_count"], 3)
            self.assertEqual(
                {i["category"]: i["count"]
                 for i in section["counts_by_category"]},
                {"password_like": 1, "token_like": 2})
            self.assertEqual(section["scanned_at"], "2026-12-11T10:49:00Z")
            self.assertTrue(section["scanned_at_jst"].startswith(
                "2026-12-11T19:49:00"))
            self.assertFalse(section["scanned_at_unknown"])
            self.assertNotIn(FAKE_HIT, bundle_text)
            self.assertNotIn(FAKE_PATH, bundle_text)
            self.assertNotIn(FAKE_SHA, bundle_text)
            self.assertNotIn("other-925.txt", bundle_text)
            self.assertNotIn('"line"', Path(
                tmp, "bundle", "audit-scan.json").read_text())

    def test_missing_file_unknown_exit_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            code, manifest, section, _ = self.run_bundle(
                tmp, os.path.join(tmp, "nope.json"))
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "missing")
            self.assertIsNone(manifest["audit_scan_finding_count"])
            self.assertIsNone(section["finding_count"])

    def test_bad_json_unknown_no_crash(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = os.path.join(tmp, "bad.json")
            Path(src).write_text("{not json")
            code, manifest, section, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "invalid_json")
            self.assertIsNone(manifest["audit_scan_finding_count"])

    def test_zero_findings_ok_zero_not_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, {"files": 5, "findings": [],
                                        "counts": {}})
            code, manifest, section, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "ok")
            self.assertEqual(section["finding_count"], 0)
            self.assertEqual(manifest["audit_scan_finding_count"], 0)
            self.assertEqual(section["counts_by_category"], [])
            self.assertIsNone(section["scanned_at"])
            self.assertTrue(section["scanned_at_unknown"])

    def test_counts_by_category_correct(self):
        with tempfile.TemporaryDirectory() as tmp:
            payload = scan_payload()
            payload["counts"] = {"token_like": 2, "password_like": 1,
                                 "key_like": 0}
            src = self.write_json(tmp, payload)
            code, manifest, section, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            by_cat = {i["category"]: i["count"]
                      for i in section["counts_by_category"]}
            self.assertEqual(by_cat["token_like"], 2)
            self.assertEqual(by_cat["password_like"], 1)
            self.assertEqual(by_cat["key_like"], 0)
            self.assertIn("- token_like 2 条", section["summary"])

    def test_auto_detect_conventional_filename(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.write_json(tmp, scan_payload(),
                            name="audit-sensitive-latest.json")
            code, manifest, section, _ = self.run_bundle(tmp, cwd=tmp)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "ok")
            self.assertEqual(section["source"],
                             "audit-sensitive-latest.json")
            self.assertEqual(manifest["audit_scan_finding_count"], 3)

    def test_invalid_shape_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, {"files": 3, "findings": "nope",
                                        "counts": {}})
            code, manifest, section, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "invalid_shape")
            self.assertIsNone(manifest["audit_scan_finding_count"])

    def test_missing_fields_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, {"findings": []})
            code, manifest, section, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "invalid_shape")

    def test_forbidden_filename_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, scan_payload(),
                                  name="scan-token.json")
            code, manifest, section, bundle_text = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"],
                             "forbidden_filename")
            self.assertNotIn(FAKE_HIT, bundle_text)


if __name__ == "__main__":
    unittest.main()
