#!/usr/bin/env python3
"""任务 #926：冒烟双向核对结果进故障诊断包。

假传输 + tempfile，不连现网、不读密钥（凭证文件指向临时空文件）。
DIAG_BUNDLE_PATH 可指向基线版 diag_bundle.py 跑对照（应至少 3 项
失败：基线无 --smoke-file 参数、无 smoke.json 节、manifest 无
smoke_verdict）。
约定文件形状：{member, at, sourceBytes, sourceSha256, replyBytes,
replySha256, verdict}，verdict 为 pass/fail。
注意：包内文件集新增 smoke.json，现有 diag_bundle 测试对包内文件
集的断言可能需同步（总管集成时处理仓库旧测试）。
"""
import hashlib
import importlib.util
import json
import os
import tempfile
import unittest
from pathlib import Path


def load_module():
    path = os.environ.get("DIAG_BUNDLE_PATH") or str(
        Path(__file__).resolve().parent.parent / "diag_bundle.py")
    spec = importlib.util.spec_from_file_location("diag_bundle_926", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


db = load_module()
SOURCE_SHA = "419d8daa38576c4e6d2ea44bfac54926c4fa104193496085493f5e0fec2d553b"
REPLY_SHA = "9be91b7eb0328e380967a01cf5b0751c8fc3a435fb5a9257ef26f9a910675492"
SMOKE_BODY = "smoke-body-text-926-must-not-enter-bundle"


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


def smoke_payload(**over):
    payload = {
        "member": "worker-01",
        "at": "2026-12-11T12:52:33Z",
        "sourceBytes": 23,
        "sourceSha256": SOURCE_SHA,
        "replyBytes": 32,
        "replySha256": REPLY_SHA,
        "verdict": "pass",
        "body": SMOKE_BODY,
    }
    payload.update(over)
    return payload


class SmokeBundleTest(unittest.TestCase):
    def run_bundle(self, tmp, smoke_arg="__none__", cwd=None):
        out = os.path.join(tmp, "bundle")
        empty = os.path.join(tmp, "empty-cred.txt")
        Path(empty).write_text("")
        argv = ["--out", out,
                "--cooccur", os.path.join(tmp, "no-cooccur.json"),
                "--retention-result", os.path.join(tmp, "no-ret.json"),
                "--audit-scan", os.path.join(tmp, "no-audit.json"),
                "--bus-key-file", empty, "--bus-token-file", empty,
                "--fleet-ws-token-file", empty]
        if smoke_arg != "__none__":
            argv += ["--smoke-file", smoke_arg]
        old = os.getcwd()
        try:
            if cwd:
                os.chdir(cwd)
            code = db.main(argv, transport=FakeTransport())
        finally:
            os.chdir(old)
        manifest = json.loads(Path(out, "manifest.json").read_text())
        section = json.loads(Path(out, "smoke.json").read_text())
        bundle_text = "\n".join(
            p.read_text(errors="replace")
            for p in sorted(Path(out).iterdir()) if p.is_file())
        return code, manifest, section, bundle_text, out

    def write_json(self, tmp, data, name="smoke-result.json"):
        p = os.path.join(tmp, name)
        Path(p).write_text(json.dumps(data, ensure_ascii=False))
        return p

    def test_pass_manifest_and_shas_in_bundle(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, smoke_payload())
            code, manifest, section, bundle_text, out = self.run_bundle(
                tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "ok")
            self.assertEqual(section["verdict"], "pass")
            self.assertEqual(section["member"], "worker-01")
            self.assertEqual(section["sourceBytes"], 23)
            self.assertEqual(section["replyBytes"], 32)
            self.assertEqual(section["sourceSha256"], SOURCE_SHA)
            self.assertEqual(section["replySha256"], REPLY_SHA)
            self.assertIn(SOURCE_SHA, bundle_text)
            self.assertIn(REPLY_SHA, bundle_text)
            self.assertNotIn(SMOKE_BODY, bundle_text)
            self.assertEqual(manifest["smoke_status"], "ok")
            self.assertEqual(manifest["smoke_verdict"], "pass")
            entry = [f for f in manifest["files"]
                     if f["name"] == "smoke.json"]
            self.assertEqual(len(entry), 1)
            data = Path(out, "smoke.json").read_bytes()
            self.assertEqual(entry[0]["bytes"], len(data))
            self.assertEqual(entry[0]["sha256"],
                             hashlib.sha256(data).hexdigest())

    def test_missing_unknown_exit_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            code, manifest, section, _, _ = self.run_bundle(
                tmp, os.path.join(tmp, "no-such-smoke.json"))
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "missing")
            self.assertIsNone(section["verdict"])
            self.assertEqual(manifest["smoke_status"], "unknown")
            self.assertIsNone(manifest["smoke_verdict"])

    def test_bad_json_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, "bad.json")
            Path(p).write_text("{not json")
            code, manifest, section, _, _ = self.run_bundle(tmp, p)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "invalid_json")
            self.assertIsNone(manifest["smoke_verdict"])

    def test_bad_sha_format_unknown_not_pass(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, smoke_payload(
                sourceSha256="xyz-not-a-sha"))
            code, manifest, section, _, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "invalid_shape")
            self.assertIsNone(section["verdict"])
            self.assertIsNone(manifest["smoke_verdict"])

    def test_missing_field_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            payload = smoke_payload()
            del payload["replySha256"]
            src = self.write_json(tmp, payload)
            code, manifest, section, _, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "invalid_shape")
            self.assertIsNone(manifest["smoke_verdict"])

    def test_fail_verdict_carried_as_is(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, smoke_payload(verdict="fail"))
            code, manifest, section, bundle_text, _ = self.run_bundle(
                tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "ok")
            self.assertEqual(section["verdict"], "fail")
            self.assertEqual(manifest["smoke_verdict"], "fail")
            self.assertIn(SOURCE_SHA, bundle_text)

    def test_smoke_file_arg_path_honored(self):
        with tempfile.TemporaryDirectory() as tmp:
            sub = os.path.join(tmp, "elsewhere")
            os.makedirs(sub)
            src = self.write_json(sub, smoke_payload(member="worker-02"),
                                  name="custom-name.json")
            code, manifest, section, _, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["member"], "worker-02")
            self.assertEqual(section["source"], "custom-name.json")
            self.assertEqual(manifest["smoke_member"], "worker-02")

    def test_auto_detect_smoke_latest_in_cwd(self):
        with tempfile.TemporaryDirectory() as tmp:
            work = os.path.join(tmp, "work")
            os.makedirs(work)
            Path(work, "smoke-latest.json").write_text(
                json.dumps(smoke_payload()))
            code, manifest, section, _, _ = self.run_bundle(
                tmp, cwd=work)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "ok")
            self.assertEqual(section["verdict"], "pass")
            self.assertEqual(section["source"], "smoke-latest.json")
            self.assertEqual(manifest["smoke_verdict"], "pass")


if __name__ == "__main__":
    unittest.main()
