#!/usr/bin/env python3
"""任务 #907：异常共现扫描结果进故障诊断包。

假传输 + tempfile，不连现网；凭证文件指向临时空文件，不读真实密钥。
DIAG_BUNDLE_PATH 可指向基线版 diag_bundle.py 跑对照（应至少 3 项失败）。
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
    spec = importlib.util.spec_from_file_location("diag_bundle_907", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


db = load_module()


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


def window(start, kinds, summary="代表事件"):
    return {
        "start": start, "end": start, "kind_count": len(kinds),
        "event_count": len(kinds), "kinds": kinds,
        "counts": {k: 1 for k in kinds},
        "representatives": [
            {"kind": kinds[0], "at": start, "summary": summary}],
    }


class CooccurBundleTest(unittest.TestCase):
    def run_bundle(self, tmp, cooccur_arg="__none__", cwd=None):
        out = os.path.join(tmp, "bundle")
        empty = os.path.join(tmp, "empty-cred.txt")
        Path(empty).write_text("")
        argv = ["--out", out,
                "--bus-key-file", empty, "--bus-token-file", empty,
                "--fleet-ws-token-file", empty]
        if cooccur_arg != "__none__":
            argv += ["--cooccur", cooccur_arg]
        old = os.getcwd()
        try:
            if cwd:
                os.chdir(cwd)
            code = db.main(argv, transport=FakeTransport())
        finally:
            os.chdir(old)
        manifest = json.loads(Path(out, "manifest.json").read_text())
        cooccur = json.loads(Path(out, "cooccur.json").read_text())
        return code, manifest, cooccur, Path(out, "cooccur.json").read_text()

    def write_json(self, tmp, data, name="scan.json"):
        p = os.path.join(tmp, name)
        Path(p).write_text(json.dumps(data, ensure_ascii=False))
        return p

    def test_one_window_manifest_and_summary(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, [window(
                "2026-12-11T08:32:00+09:00",
                ["alert:usage-near", "alert:workspace-quota",
                 "task:cancelled"])])
            code, manifest, cooccur, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(manifest["cooccur_window_count"], 1)
            self.assertEqual(manifest["cooccur_status"], "ok")
            self.assertEqual(cooccur["window_count"], 1)
            self.assertEqual(cooccur["max_kind_count"], 3)
            self.assertIn("alert:usage-near", cooccur["summary"])
            self.assertTrue(
                cooccur["windows"][0]["start_jst"].startswith(
                    "2026-12-11T08:32:00"))

    def test_missing_file_unknown_exit_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            code, manifest, cooccur, _ = self.run_bundle(
                tmp, os.path.join(tmp, "nope.json"))
            self.assertEqual(code, 0)
            self.assertEqual(cooccur["status"], "unknown")
            self.assertEqual(cooccur["reason_category"], "missing")
            self.assertIsNone(manifest["cooccur_window_count"])

    def test_bad_json_unknown_no_crash(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = os.path.join(tmp, "bad.json")
            Path(src).write_text("{not json")
            code, manifest, cooccur, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(cooccur["status"], "unknown")
            self.assertEqual(cooccur["reason_category"], "invalid_json")
            self.assertIsNone(manifest["cooccur_max_kind_count"])

    def test_multi_window_max_kind_count(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, [
                window("2026-12-11T01:00:00+09:00", ["a", "b", "c"]),
                window("2026-12-11T02:00:00+09:00",
                       ["a", "b", "c", "d", "e"]),
                window("2026-12-11T03:00:00+09:00", ["a", "b"]),
            ])
            code, manifest, cooccur, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(cooccur["window_count"], 3)
            self.assertEqual(cooccur["max_kind_count"], 5)
            self.assertEqual(manifest["cooccur_max_kind_count"], 5)

    def test_redaction_token_summary_not_raw(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, [window(
                "2026-12-11T08:32:00+09:00", ["a", "b", "c"],
                summary="boom token=supersecretvalue123 end")])
            code, manifest, cooccur, raw = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertNotIn("supersecretvalue123", raw)
            self.assertIn("REDACTED", raw)

    def test_auto_detect_latest_in_cwd(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.write_json(tmp, [window(
                "2026-12-11T08:32:00+09:00", ["a", "b", "c"])],
                name="anomaly-cooccur-latest.json")
            code, manifest, cooccur, _ = self.run_bundle(tmp, cwd=tmp)
            self.assertEqual(code, 0)
            self.assertEqual(cooccur["status"], "ok")
            self.assertEqual(manifest["cooccur_window_count"], 1)
            self.assertEqual(cooccur["source"],
                             "anomaly-cooccur-latest.json")

    def test_empty_list_is_ok_zero_not_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, [])
            code, manifest, cooccur, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(cooccur["status"], "ok")
            self.assertEqual(cooccur["window_count"], 0)
            self.assertEqual(cooccur["max_kind_count"], 0)
            self.assertEqual(manifest["cooccur_window_count"], 0)

    def test_invalid_shape_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, {"unexpected": 1})
            code, manifest, cooccur, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(cooccur["status"], "unknown")
            self.assertEqual(cooccur["reason_category"], "invalid_shape")


if __name__ == "__main__":
    unittest.main()
