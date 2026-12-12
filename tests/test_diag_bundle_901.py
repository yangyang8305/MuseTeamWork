#!/usr/bin/env python3
"""test_diag_bundle_901.py - diag_bundle.py 测试（桩网络/桩文件，不连现网、
不读真令牌；临时目录走 tempfile）。

跑法：python3 tests/test_diag_bundle_901.py
被测脚本默认取仓库根 diag_bundle.py，可用环境变量 DIAG_BUNDLE_PATH 覆盖。
"""
import hashlib
import importlib.util
import json
import os
import sys
import tempfile
import unittest
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get(
    "DIAG_BUNDLE_PATH",
    os.path.join(os.path.dirname(HERE), "diag_bundle.py"))

spec = importlib.util.spec_from_file_location("diag_bundle", SCRIPT)
db = importlib.util.module_from_spec(spec)
spec.loader.exec_module(db)

FAKE_TOKEN = "FAKE_TOKEN_0123456789abcdef0123456789abcdefXYZ"


class FakeTransport:
    """桩传输：按 URL 路由返回桩数据，可模拟不可达。"""

    def __init__(self, down=(), round_check="ok"):
        self.down = set(down)          # 含这些子串的 URL 抛 Unavailable
        self.round_check = round_check  # ok / missing / fail-exit

    def _check(self, url):
        for frag in self.down:
            if frag in url:
                raise db.Unavailable(f"GET {url} 失败: 桩不可达")

    def get_json(self, url, headers=None):
        self._check(url)
        if url.endswith("/api/state"):
            return 200, {
                "seq": 4242,
                "counts": {"queued": 1, "claimed": 2, "done": 800,
                           "cancelled": 90, "total": 893},
                "relayFiles": {"total": 10, "totalBytes": 12345},
                "agents": [{"name": "chovy", "online": True},
                           {"name": "worker-01", "online": True}],
                "wsRoot": [
                    {"name": "server-v99.mjs.b64"},
                    {"name": "server-v111.mjs.b64"},
                    {"name": "console-v99.html.b64"},
                    {"name": "console-v116.html.b64"},
                    {"name": "round_check2.py.b64"},
                ],
            }, 12
        if url.endswith("/api/alerts"):
            return 200, {
                "count": 3, "critical": 1, "warning": 2,
                "alerts": [
                    {"level": "critical", "kind": "usage",
                     "agent": "worker-01", "title": "用量告警",
                     "detail": f"token={FAKE_TOKEN} 明细",
                     "at": "2026-12-11T00:00:00Z",
                     "fingerprint": "fp1"},
                    {"level": "warning", "kind": "usage",
                     "agent": "worker-02", "title": "用量提醒",
                     "detail": "普通明细", "at": "2026-12-11T01:00:00Z",
                     "fingerprint": "fp2"},
                    {"level": "warning", "kind": "usage",
                     "agent": "chovy", "title": "第三条",
                     "detail": "x" * 500, "at": "2026-12-11T02:00:00Z",
                     "fingerprint": "fp3"},
                ],
            }, 8
        if url.endswith("/api/audit"):
            return 200, {"audit": [
                {"at": f"2026-12-11T0{i}:00:00Z", "actor": "chovy",
                 "action": "task.create", "target": f"#{900 + i}",
                 "detail": "派任务"} for i in range(5)
            ]}, 9
        raise AssertionError(f"未桩的 URL: {url}")

    def http_probe(self, url, headers=None):
        self._check(url)
        if "/files/__round_check_probe__" in url:
            return 404, 5
        return 200, 6

    def tcp_probe(self, host, port):
        if "tcp-down" in self.down:
            return False, 3
        return True, 4

    def run_round_check(self, path, cfg):
        if self.round_check == "missing":
            raise db.Unavailable(f"round_check2 脚本不存在: {path}")
        if self.round_check == "fail-exit":
            return 1, '{"ok": false, "note": "有 FAIL 项"}\n'
        return 0, f'{{"ok": true, "leak": "{FAKE_TOKEN}"}}\n'


def make_cfg(**kw):
    base = dict(alert_limit=2, audit_limit=3,
                known_secrets=(FAKE_TOKEN,),
                credentials_available={"bus_key": True})
    base.update(kw)
    return db.Config(**base)


class TestDiagBundle(unittest.TestCase):
    def build(self, transport=None, cfg=None, out_name="bundle", **kw):
        tmp = tempfile.mkdtemp(prefix="diag-bundle-test-")
        out = os.path.join(tmp, out_name)
        code, manifest = db.build_bundle(
            out, transport or FakeTransport(), cfg or make_cfg(), **kw)
        return out, code, manifest

    def read(self, out, name):
        with open(os.path.join(out, name), "rb") as f:
            return f.read()

    # 1. 清单逐项存在且 sha256 对得上
    def test_manifest_entries_exist_and_sha_match(self):
        out, code, manifest = self.build()
        self.assertEqual(code, db.EXIT_OK)
        names = {f["name"] for f in manifest["files"]}
        self.assertEqual(names, {"manifest.json", "round_check2.txt",
                                 "services.json", "alerts.json",
                                 "audit.json", "state-summary.json",
                                 "cooccur.json", "retention.json", "audit-scan.json", "smoke.json", "archive-trigger.json", "forbidden-attempts.json"})
        for entry in manifest["files"]:
            path = os.path.join(out, entry["name"])
            self.assertTrue(os.path.isfile(path), entry["name"])
            if entry["sha256"] is None:
                self.assertEqual(entry["name"], "manifest.json")
                continue
            data = self.read(out, entry["name"])
            self.assertEqual(len(data), entry["bytes"])
            self.assertEqual(hashlib.sha256(data).hexdigest(),
                             entry["sha256"])
        on_disk = json.loads(self.read(out, "manifest.json"))
        self.assertEqual(on_disk["files"], manifest["files"])

    # 2. 包内 grep 不到构造的假令牌串
    def test_fake_token_not_in_bundle(self):
        out, code, _ = self.build()
        for name in os.listdir(out):
            data = self.read(out, name)
            self.assertNotIn(FAKE_TOKEN.encode(), data, name)
        self.assertIn(db.REDACTED.encode(),
                      self.read(out, "round_check2.txt"))
        self.assertIn(db.REDACTED.encode(), self.read(out, "alerts.json"))

    # 3. 服务不可达时包仍生成且退出码可区分（1）
    def test_unreachable_still_builds_partial_exit(self):
        out, code, manifest = self.build(
            transport=FakeTransport(down=["8380", "tcp-down"]))
        self.assertEqual(code, db.EXIT_PARTIAL)
        self.assertTrue(manifest["partial"])
        self.assertTrue(os.path.isfile(os.path.join(out, "manifest.json")))
        alerts = json.loads(self.read(out, "alerts.json"))
        self.assertFalse(alerts["available"])
        self.assertIn("error", alerts)
        services = json.loads(self.read(out, "services.json"))
        self.assertFalse(services["services"]["ghostbus"]["listening"])

    # 4. manifest 含版本号与任务计数字段（桩数据，数值取最大 N）
    def test_manifest_versions_and_task_counts(self):
        _, _, manifest = self.build()
        self.assertEqual(manifest["versions"],
                         {"server": "v111", "console_html": "v116"})
        self.assertEqual(manifest["task_counts"]["total"], 893)
        self.assertIn("generated_at_jst", manifest)
        self.assertTrue(manifest["generated_at_jst"].endswith("+09:00"))

    # 5. 脱敏打码生效（键值对 / Bearer / 长串 / 已知秘密）
    def test_redact_patterns(self):
        s = (f"token=abc123 secret: xyz Bearer {FAKE_TOKEN} "
             f"plain {FAKE_TOKEN} short ok")
        out = db.redact(s, known_secrets=(FAKE_TOKEN,))
        self.assertNotIn("abc123", out)
        self.assertNotIn("xyz", out)
        self.assertNotIn(FAKE_TOKEN, out)
        self.assertIn("short ok", out)
        obj = db.redact_obj({"api_key": "whatever", "note": FAKE_TOKEN},
                            known_secrets=(FAKE_TOKEN,))
        self.assertEqual(obj["api_key"], db.REDACTED)
        self.assertEqual(obj["note"], db.REDACTED)

    # 6. 参数错误退出非 0（且与 partial 的 1 可区分，为 2）
    def test_param_errors_exit_2(self):
        with self.assertRaises(db.ParamError):
            self.build(cfg=make_cfg(alert_limit=-1))
        with tempfile.TemporaryDirectory() as tmp:
            out = os.path.join(tmp, "b")
            code = db.main(["--out", out, "--alert-limit", "-1"],
                           transport=FakeTransport())
            self.assertEqual(code, db.EXIT_PARAM)
            self.assertFalse(os.path.exists(out))
        with self.assertRaises(SystemExit) as cm:  # 缺 --out
            db.main([], transport=FakeTransport())
        self.assertEqual(cm.exception.code, 2)

    # 7. 重复导出不覆盖旧包；--force 才覆盖
    def test_repeat_export_refuses_overwrite(self):
        out, code, _ = self.build()
        self.assertEqual(code, db.EXIT_OK)
        before = self.read(out, "manifest.json")
        with self.assertRaises(db.ParamError):
            db.build_bundle(out, FakeTransport(), make_cfg())
        self.assertEqual(self.read(out, "manifest.json"), before)
        code2, _ = db.build_bundle(out, FakeTransport(), make_cfg(),
                                   force=True)
        self.assertEqual(code2, db.EXIT_OK)

    # 8. 告警/审计摘要条数上限与截断（不整表倾倒）
    def test_summary_limits_and_truncation(self):
        out, _, _ = self.build()
        alerts = json.loads(self.read(out, "alerts.json"))
        self.assertEqual(alerts["total"], 3)
        self.assertEqual(alerts["shown"], 2)      # alert_limit=2
        self.assertEqual(alerts["limit"], 2)
        audit = json.loads(self.read(out, "audit.json"))
        self.assertEqual(audit["total_returned"], 5)
        self.assertEqual(audit["shown"], 3)       # audit_limit=3
        summary = db.summarize_alerts(
            {"alerts": [{"detail": "y" * 500}]}, 20)
        self.assertLessEqual(len(summary["alerts"][0]["detail"]), 201)

    # 9. round_check2 取不到时写明原因、包仍生成、退出码 1
    def test_round_check_missing_reason(self):
        out, code, manifest = self.build(
            transport=FakeTransport(round_check="missing"))
        self.assertEqual(code, db.EXIT_PARTIAL)
        text = self.read(out, "round_check2.txt").decode()
        self.assertIn("取不到", text)
        self.assertIn("不存在", text)
        self.assertIsNone(manifest["round_check_exit"])

    # 10. round_check2 有 FAIL（exit 非 0）但输出取到：不算 partial
    def test_round_check_fail_exit_still_collected(self):
        out, code, manifest = self.build(
            transport=FakeTransport(round_check="fail-exit"))
        self.assertEqual(code, db.EXIT_OK)
        self.assertEqual(manifest["round_check_exit"], 1)
        self.assertIn("有 FAIL 项",
                      self.read(out, "round_check2.txt").decode())

    # 11. zip 输出：包内件齐全、manifest 可读、假令牌不在包内
    def test_zip_output(self):
        out, code, manifest = self.build(out_name="bundle.zip")
        self.assertEqual(code, db.EXIT_OK)
        with zipfile.ZipFile(out) as z:
            names = set(z.namelist())
            self.assertEqual(names, {f["name"] for f in manifest["files"]})
            for name in names:
                self.assertNotIn(FAKE_TOKEN.encode(), z.read(name), name)
            m = json.loads(z.read("manifest.json"))
            self.assertEqual(m["task_counts"]["total"], 893)
        with self.assertRaises(db.ParamError):  # zip 已存在不覆盖
            db.build_bundle(out, FakeTransport(), make_cfg())

    # 12. 禁止收集 *token*/*secret*/*.key 文件名判定
    def test_forbidden_filenames(self):
        for name in ("worker-token.txt", "fleet-ws-token.txt",
                     "my-secret.json", "id_rsa.key", "TOKEN.txt"):
            self.assertTrue(db.is_forbidden_filename(name), name)
        for name in ("round_check2.py", "diag_bundle.py", "manifest.json"):
            self.assertFalse(db.is_forbidden_filename(name), name)

    # 13. 三服务探针口径：端口/HTTP 状态/耗时/预期齐全
    def test_services_shape(self):
        out, _, _ = self.build()
        services = json.loads(
            self.read(out, "services.json"))["services"]
        self.assertEqual(set(services),
                         {"ghostbus", "fleet-ws", "fleet-console"})
        self.assertEqual(services["ghostbus"]["port"], 8377)
        self.assertEqual(services["fleet-ws"]["port"], 8378)
        self.assertEqual(services["fleet-console"]["port"], 8380)
        self.assertEqual(services["fleet-ws"]["http_status"], 404)
        self.assertEqual(services["fleet-ws"]["http_expected"], 404)
        for entry in services.values():
            self.assertTrue(entry["listening"])
            self.assertTrue(entry["ok"])
            self.assertIn("tcp_ms", entry)
            self.assertIn("http_ms", entry)


if __name__ == "__main__":
    unittest.main(verbosity=2)
