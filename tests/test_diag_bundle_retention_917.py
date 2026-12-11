#!/usr/bin/env python3
"""任务 #917：历史分层保留核查结果进故障诊断包。

假传输 + tempfile，不连现网；凭证文件指向临时空文件，不读真实密钥。
DIAG_BUNDLE_PATH 可指向基线版 diag_bundle_1849.py 跑对照（应至少 3 项失败）。
核查结果形状按 history_retention_check_1849.py --json 真实输出构造。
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
    spec = importlib.util.spec_from_file_location("diag_bundle_917", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


db = load_module()
CATEGORIES = ("events", "alerts", "audit", "usage", "probe")
RETENTION_DAYS = {"events": 90, "alerts": 180, "audit": 365,
                  "usage": 180, "probe": 30}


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


def check_payload(over=(), note=""):
    categories = []
    for i, cat in enumerate(CATEGORIES):
        status = "over" if cat in over else "ok"
        categories.append({
            "category": cat,
            "path": "/srv/history/%s.jsonl" % cat,
            "status": status,
            "size_bytes": 1000 * (i + 1),
            "record_count": 10 * (i + 1),
            "oldest_time": "2026-01-01T00:00:00Z",
            "oldest_epoch": 1767225600.0,
            "age_days": 400.0 if status == "over" else 10.0,
            "retention_days": RETENTION_DAYS[cat],
            "unknown_records": 0,
            "note": note,
        })
    summary = {s: sum(1 for c in categories if c["status"] == s)
               for s in ("ok", "over", "missing", "unknown")}
    return {"generated_at": "2026-12-11T09:49:00Z",
            "exit_code": 10 if over else 0,
            "summary": summary, "categories": categories}


class RetentionBundleTest(unittest.TestCase):
    def run_bundle(self, tmp, retention_arg="__none__", cwd=None):
        out = os.path.join(tmp, "bundle")
        empty = os.path.join(tmp, "empty-cred.txt")
        Path(empty).write_text("")
        argv = ["--out", out,
                "--cooccur", os.path.join(tmp, "no-cooccur.json"),
                "--bus-key-file", empty, "--bus-token-file", empty,
                "--fleet-ws-token-file", empty]
        if retention_arg != "__none__":
            argv += ["--retention-result", retention_arg]
        old = os.getcwd()
        try:
            if cwd:
                os.chdir(cwd)
            code = db.main(argv, transport=FakeTransport())
        finally:
            os.chdir(old)
        manifest = json.loads(Path(out, "manifest.json").read_text())
        retention = json.loads(Path(out, "retention.json").read_text())
        return code, manifest, retention, Path(out, "retention.json").read_text()

    def write_json(self, tmp, data, name="check.json"):
        p = os.path.join(tmp, name)
        Path(p).write_text(json.dumps(data, ensure_ascii=False))
        return p

    def test_one_over_manifest_and_summary(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, check_payload(over=("probe",)))
            code, manifest, retention, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(manifest["retention_over_count"], 1)
            self.assertEqual(manifest["retention_status"], "ok")
            self.assertEqual(retention["over_count"], 1)
            self.assertEqual(retention["over_categories"], ["probe"])
            self.assertEqual(len(retention["categories"]), 5)
            probe = [c for c in retention["categories"]
                     if c["category"] == "probe"][0]
            self.assertTrue(probe["over_retention"])
            self.assertEqual(probe["size_bytes"], 5000)
            self.assertEqual(probe["record_count"], 50)
            self.assertIn("- probe status=over", retention["summary"])
            self.assertIn("over_retention=true", retention["summary"])

    def test_missing_file_unknown_exit_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            code, manifest, retention, _ = self.run_bundle(
                tmp, os.path.join(tmp, "nope.json"))
            self.assertEqual(code, 0)
            self.assertEqual(retention["status"], "unknown")
            self.assertEqual(retention["reason_category"], "missing")
            self.assertIsNone(manifest["retention_over_count"])

    def test_bad_json_unknown_no_crash(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = os.path.join(tmp, "bad.json")
            Path(src).write_text("{not json")
            code, manifest, retention, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(retention["status"], "unknown")
            self.assertEqual(retention["reason_category"], "invalid_json")
            self.assertIsNone(manifest["retention_over_count"])

    def test_zero_over_is_ok_zero_not_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, check_payload())
            code, manifest, retention, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(retention["status"], "ok")
            self.assertEqual(manifest["retention_over_count"], 0)

    def test_all_five_over(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, check_payload(over=CATEGORIES))
            code, manifest, retention, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(manifest["retention_over_count"], 5)
            self.assertEqual(retention["over_categories"], list(CATEGORIES))

    def test_missing_field_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            payload = check_payload(over=("events",))
            del payload["categories"][0]["size_bytes"]
            src = self.write_json(tmp, payload)
            code, manifest, retention, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(retention["status"], "unknown")
            self.assertEqual(retention["reason_category"], "invalid_shape")
            self.assertIsNone(manifest["retention_over_count"])

    def test_missing_category_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            payload = check_payload()
            payload["categories"] = payload["categories"][:4]
            src = self.write_json(tmp, payload)
            code, manifest, retention, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(retention["status"], "unknown")
            self.assertEqual(retention["reason_category"], "invalid_shape")

    def test_auto_detect_latest_in_cwd(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.write_json(tmp, check_payload(over=("audit",)),
                            name="history-retention-latest.json")
            code, manifest, retention, _ = self.run_bundle(tmp, cwd=tmp)
            self.assertEqual(code, 0)
            self.assertEqual(retention["status"], "ok")
            self.assertEqual(manifest["retention_over_count"], 1)
            self.assertEqual(retention["source"],
                             "history-retention-latest.json")

    def test_source_path_not_in_bundle(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, check_payload())
            code, manifest, retention, raw = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertNotIn("/srv/history/", raw)
            for c in retention["categories"]:
                self.assertNotIn("path", c)


if __name__ == "__main__":
    unittest.main()
