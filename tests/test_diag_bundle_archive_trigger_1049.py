#!/usr/bin/env python3
"""diag_bundle.py 归档触发判定节测试（#979 / 基线 v1049）。

被测脚本路径：环境变量 DIAG_BUNDLE_PATH 优先（基线对照时指向
基线 diag_bundle.py）；缺省为本测试文件上一级目录的
diag_bundle.py（候选）。判定文件一律在临时目录构造，不依赖
真实共享区。运行：python3 -m unittest tests.test_diag_bundle_archive_trigger_1049
或 python3 tests/test_diag_bundle_archive_trigger_1049.py
"""
import hashlib
import importlib.util
import json
import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
CANDIDATE = os.environ.get("DIAG_BUNDLE_PATH") or os.path.join(
    os.path.dirname(HERE), "diag_bundle.py")


def load_module():
    spec = importlib.util.spec_from_file_location(
        "diag_bundle_under_test", CANDIDATE)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


db = load_module()

VALID_TRIGGER = {
    "at": "2026-12-12T09:56:58+09:00",
    "decision": "trigger",
    "consecutive_warn_or_above": 3,
    "required_consecutive": 3,
    "latest_level": "warn",
}


class FakeTransport:
    """全部取到的假传输：退出码应为 0。"""

    def get_json(self, url, headers=None):
        if url.endswith("/api/state"):
            return 200, {"wsRoot": [], "counts": {}, "seq": 1,
                         "agents": []}, 1
        return 200, {"count": 0, "alerts": [], "audit": []}, 1

    def http_probe(self, url, headers=None):
        return (404 if "8378" in url or "__round_check_probe__" in url
                else 200), 1

    def tcp_probe(self, host, port):
        return True, 1

    def run_round_check(self, path, cfg):
        return 0, "round check ok\n"


class ArchiveTriggerTest(unittest.TestCase):
    def build(self, trigger="missing", transport=None, auto=False):
        """trigger: dict 写 JSON / str 原样写 / 'missing' 不写文件。

        auto=True 时把判定文件写成约定名放临时目录走自动探测。
        返回 (code, manifest, piece_dict_or_None, bundle_texts)。
        """
        tmp = tempfile.mkdtemp()
        self.addCleanup(lambda: __import__("shutil").rmtree(
            tmp, ignore_errors=True))
        empty = os.path.join(tmp, "empty")
        os.makedirs(empty)
        cfg = db.Config()
        for attr in ("cooccur_auto_dirs", "retention_auto_dirs",
                     "audit_scan_auto_dirs", "smoke_auto_dirs",
                     "archive_trigger_auto_dirs"):
            setattr(cfg, attr, (empty,))
        if auto:
            if trigger != "missing":
                with open(os.path.join(
                        tmp, "archive-trigger-latest.json"), "w",
                        encoding="utf-8") as f:
                    f.write(trigger if isinstance(trigger, str)
                            else json.dumps(trigger))
            setattr(cfg, "archive_trigger_auto_dirs", (tmp,))
            cfg.archive_trigger_path = None
        else:
            path = os.path.join(tmp, "archive-trigger-latest.json")
            if trigger != "missing":
                with open(path, "w", encoding="utf-8") as f:
                    f.write(trigger if isinstance(trigger, str)
                            else json.dumps(trigger))
            cfg.archive_trigger_path = path
        out = os.path.join(tmp, "bundle")
        code, manifest = db.build_bundle(
            out, transport or FakeTransport(), cfg)
        piece = None
        piece_path = os.path.join(out, "archive-trigger.json")
        if os.path.isfile(piece_path):
            with open(piece_path, encoding="utf-8") as f:
                piece = json.load(f)
        texts = {}
        for name in os.listdir(out):
            with open(os.path.join(out, name), encoding="utf-8") as f:
                texts[name] = f.read()
        return code, manifest, piece, texts

    def assert_unknown(self, trigger):
        code, manifest, piece, _ = self.build(trigger)
        self.assertEqual(code, 0)
        self.assertIsNotNone(piece)
        self.assertEqual(piece["status"], "unknown")
        self.assertEqual(piece["decision"], "unknown")
        self.assertIn("unknown", piece["summary"])
        self.assertEqual(manifest["archive_trigger_decision"], "unknown")
        self.assertEqual(manifest["archive_trigger_status"], "unknown")
        return piece

    def test_trigger_normal(self):
        code, manifest, piece, _ = self.build(dict(VALID_TRIGGER))
        self.assertEqual(code, 0)
        self.assertEqual(piece["status"], "ok")
        self.assertEqual(piece["decision"], "trigger")
        self.assertEqual(piece["consecutive_warn_or_above"], 3)
        self.assertEqual(piece["required_consecutive"], 3)
        self.assertEqual(piece["latest_level"], "warn")
        self.assertEqual(piece["at"], VALID_TRIGGER["at"])
        self.assertTrue(piece["at_jst"])

    def test_no_trigger(self):
        data = dict(VALID_TRIGGER, decision="no-trigger",
                    consecutive_warn_or_above=1, latest_level="ok")
        code, manifest, piece, _ = self.build(data)
        self.assertEqual(code, 0)
        self.assertEqual(piece["decision"], "no-trigger")
        self.assertEqual(manifest["archive_trigger_decision"], "no-trigger")

    def test_insufficient_and_unreadable_history(self):
        for decision in ("insufficient-history", "unreadable-history"):
            data = dict(VALID_TRIGGER, decision=decision,
                        consecutive_warn_or_above=0, latest_level=None)
            code, manifest, piece, _ = self.build(data)
            self.assertEqual(code, 0)
            self.assertEqual(piece["status"], "ok")
            self.assertEqual(piece["decision"], decision)
            self.assertIsNone(piece["latest_level"])
            self.assertEqual(manifest["archive_trigger_decision"], decision)

    def test_missing_unknown(self):
        piece = self.assert_unknown("missing")
        self.assertEqual(piece["reason_category"], "missing")

    def test_invalid_json_unknown(self):
        piece = self.assert_unknown("{not json")
        self.assertEqual(piece["reason_category"], "invalid_json")

    def test_malformed_decision_unknown(self):
        for bad in ("maybe", "", None, 3, "TRIGGER"):
            piece = self.assert_unknown(dict(VALID_TRIGGER, decision=bad))
            self.assertEqual(piece["reason_category"], "invalid_shape")

    def test_malformed_counts_unknown(self):
        for field in ("consecutive_warn_or_above", "required_consecutive"):
            for bad in (-1, 1.5, "3", True, None):
                piece = self.assert_unknown(
                    dict(VALID_TRIGGER, **{field: bad}))
                self.assertEqual(piece["reason_category"], "invalid_shape")

    def test_malformed_level_at_and_missing_field_unknown(self):
        self.assert_unknown(dict(VALID_TRIGGER, latest_level="fatal"))
        self.assert_unknown(dict(VALID_TRIGGER, latest_level=2))
        self.assert_unknown(dict(VALID_TRIGGER, at="not-a-time"))
        self.assert_unknown(dict(VALID_TRIGGER, at=""))
        self.assert_unknown(dict(VALID_TRIGGER, at=12345))
        for field in VALID_TRIGGER:
            data = dict(VALID_TRIGGER)
            del data[field]
            self.assert_unknown(data)
        self.assert_unknown("[1, 2, 3]")

    def test_manifest_contains_decision_and_file_entry(self):
        code, manifest, piece, texts = self.build(dict(VALID_TRIGGER))
        self.assertEqual(manifest["archive_trigger_decision"], "trigger")
        self.assertEqual(manifest["archive_trigger_status"], "ok")
        self.assertEqual(
            manifest["archive_trigger_consecutive_warn_or_above"], 3)
        self.assertEqual(manifest["archive_trigger_required_consecutive"], 3)
        self.assertEqual(manifest["archive_trigger_latest_level"], "warn")
        self.assertEqual(manifest["archive_trigger_at"],
                         VALID_TRIGGER["at"])
        entries = {f["name"]: f for f in manifest["files"]}
        self.assertIn("archive-trigger.json", entries)
        raw = texts["archive-trigger.json"].encode("utf-8")
        self.assertEqual(entries["archive-trigger.json"]["bytes"], len(raw))
        self.assertEqual(entries["archive-trigger.json"]["sha256"],
                         hashlib.sha256(raw).hexdigest())
        self.assertIn("archive-trigger.json", manifest["availability"])

    def test_body_contains_consecutive_display(self):
        data = dict(VALID_TRIGGER, consecutive_warn_or_above=2,
                    required_consecutive=5)
        _, _, piece, texts = self.build(data)
        self.assertEqual(piece["consecutive_display"], "2/5")
        self.assertIn("2/5", piece["summary"])
        self.assertIn("2/5", texts["archive-trigger.json"])
        self.assertIn("trigger", texts["archive-trigger.json"])

    def test_exit_code_unchanged(self):
        codes = []
        for trigger in (dict(VALID_TRIGGER), "missing", "{bad",
                        dict(VALID_TRIGGER, decision="bogus")):
            code, _, _, _ = self.build(trigger)
            codes.append(code)
        self.assertEqual(codes, [0, 0, 0, 0])

    def test_auto_detect_conventional_name(self):
        code, manifest, piece, _ = self.build(
            dict(VALID_TRIGGER), auto=True)
        self.assertEqual(code, 0)
        self.assertEqual(piece["decision"], "trigger")
        self.assertEqual(manifest["archive_trigger_decision"], "trigger")

    def test_extra_fields_and_secrets_not_in_bundle(self):
        fake = "FAKESECRETVALUE0123456789abcdef0123456789"
        data = dict(VALID_TRIGGER, reason="token=" + fake,
                    note=fake, tasks_detail=[fake])
        code, manifest, piece, texts = self.build(data)
        self.assertEqual(code, 0)
        self.assertEqual(piece["decision"], "trigger")
        for name, text in texts.items():
            self.assertNotIn(fake, text, name)
        self.assertNotIn("reason", piece)

    def test_forbidden_filename_unknown(self):
        tmp = tempfile.mkdtemp()
        path = os.path.join(tmp, "archive-token-latest.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(VALID_TRIGGER, f)
        cfg = db.Config()
        for attr in ("cooccur_auto_dirs", "retention_auto_dirs",
                     "audit_scan_auto_dirs", "smoke_auto_dirs",
                     "archive_trigger_auto_dirs"):
            setattr(cfg, attr, (tmp,))
        cfg.archive_trigger_path = path
        out = os.path.join(tmp, "bundle")
        code, manifest = db.build_bundle(out, FakeTransport(), cfg)
        self.assertEqual(code, 0)
        with open(os.path.join(out, "archive-trigger.json"),
                  encoding="utf-8") as f:
            piece = json.load(f)
        self.assertEqual(piece["decision"], "unknown")
        self.assertEqual(piece["reason_category"], "forbidden_filename")

    def test_cli_archive_trigger_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            trigger = os.path.join(tmp, "archive-trigger-latest.json")
            with open(trigger, "w", encoding="utf-8") as f:
                json.dump(VALID_TRIGGER, f)
            out = os.path.join(tmp, "bundle")
            code = db.main(
                ["--out", out, "--archive-trigger-file", trigger],
                transport=FakeTransport())
            self.assertEqual(code, 0)
            with open(os.path.join(out, "manifest.json"),
                      encoding="utf-8") as f:
                manifest = json.load(f)
            self.assertEqual(manifest["archive_trigger_decision"],
                             "trigger")
            with open(os.path.join(out, "archive-trigger.json"),
                      encoding="utf-8") as f:
                self.assertIn("3/3", f.read())


if __name__ == "__main__":
    unittest.main(verbosity=2)
