#!/usr/bin/env python3
"""test_check_diag_bundle_docs_982.py - 文档核对脚本测试（任务 #982）。

桩文件走 tempfile，不连现网、不读真令牌、不执行 diag_bundle.py 本身
（核对脚本只静态解析它）。被核脚本与修订版文档取本文件上级目录的
diag_bundle.py / diag-bundle.md，核对脚本同目录 check_diag_bundle_docs.py。
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.dirname(HERE)
CHECKER = os.path.join(WORK, "docs", "check_diag_bundle_docs.py")
SCRIPT = os.path.join(WORK, "diag_bundle.py")
DOC = os.path.join(WORK, "docs", "diag-bundle.md")


def run_checker(*args):
    return subprocess.run(
        [sys.executable, CHECKER, *args],
        capture_output=True, text=True, timeout=60)


class CheckDiagBundleDocsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        with open(DOC, encoding="utf-8") as f:
            self.doc_text = f.read()

    def write_doc(self, text, name="doc.md"):
        path = os.path.join(self.tmp.name, name)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        return path

    def test_01_revised_doc_all_present_exit_0(self):
        r = run_checker("--script", SCRIPT, "--doc", DOC)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("OK", r.stdout)

    def test_02_delete_one_section_detected_exit_10(self):
        path = self.write_doc(self.doc_text.replace("archive-trigger.json",
                                                     "archive-trigger"))
        r = run_checker("--script", SCRIPT, "--doc", path)
        self.assertEqual(r.returncode, 10, r.stdout + r.stderr)
        self.assertIn("archive-trigger.json", r.stdout)

    def test_03_delete_one_param_detected_exit_10(self):
        path = self.write_doc(self.doc_text.replace("--smoke-file",
                                                     "--smoke"))
        r = run_checker("--script", SCRIPT, "--doc", path)
        self.assertEqual(r.returncode, 10, r.stdout + r.stderr)
        self.assertIn("--smoke-file", r.stdout)

    def test_04_delete_manifest_field_detected(self):
        path = self.write_doc(self.doc_text.replace(
            "archive_trigger_decision", "archive_trigger"))
        r = run_checker("--script", SCRIPT, "--doc", path, "--json")
        self.assertEqual(r.returncode, 10, r.stdout + r.stderr)
        data = json.loads(r.stdout)
        self.assertIn("archive_trigger_decision",
                      data["missing"]["manifest_fields"])

    def test_05_json_output_parseable_and_counts(self):
        r = run_checker("--script", SCRIPT, "--doc", DOC, "--json")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        data = json.loads(r.stdout)
        self.assertTrue(data["ok"])
        self.assertEqual(data["missing_total"], 0)
        # 现行脚本口径：12 节、30 个 manifest 字段、21 个参数（含 --help 与别名，#981 加 forbidden 节后）
        self.assertEqual(data["counts"]["sections"], 12)
        self.assertEqual(data["counts"]["manifest_fields"], 30)
        self.assertEqual(data["counts"]["params"], 21)
        for name in ("cooccur.json", "retention.json", "audit-scan.json",
                     "smoke.json", "archive-trigger.json"):
            self.assertIn(name, data["expected"]["sections"])

    def test_06_missing_doc_file_exit_1(self):
        r = run_checker("--script", SCRIPT,
                        "--doc", os.path.join(self.tmp.name, "nope.md"))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)

    def test_07_missing_script_file_exit_1_json(self):
        r = run_checker("--script", os.path.join(self.tmp.name, "nope.py"),
                        "--doc", DOC, "--json")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        data = json.loads(r.stdout)
        self.assertFalse(data["ok"])
        self.assertEqual(data["error"], "file_not_found")

    def test_08_bad_argument_exit_2(self):
        r = run_checker("--no-such-flag")
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)

    def test_09_old_doc_missing_new_sections_at_least_3(self):
        # 构造旧文档：只有 #901 时代的核心节与旧参数，缺之后五节
        old = (
            "# 故障诊断包\n"
            "manifest.json round_check2.txt services.json alerts.json "
            "audit.json state-summary.json\n"
            "--out --force --console-url --bus-url --fleet-ws-url --host "
            "--timeout --alert-limit --audit-limit --round-check "
            "--bus-key-file --bus-token-file --fleet-ws-token-file\n"
            "generated_at_jst generated_at_utc versions task_counts "
            "round_check_exit availability partial files\n")
        path = self.write_doc(old, "old.md")
        r = run_checker("--script", SCRIPT, "--doc", path, "--json")
        self.assertEqual(r.returncode, 10, r.stdout + r.stderr)
        data = json.loads(r.stdout)
        self.assertGreaterEqual(data["missing_total"], 3)
        for name in ("audit-scan.json", "smoke.json", "archive-trigger.json"):
            self.assertIn(name, data["missing"]["sections"])

    def test_10_checker_does_not_execute_script(self):
        # 脚本若被执行会写哨兵文件；静态解析不应产生它
        sentinel = os.path.join(self.tmp.name, "executed.txt")
        fake = os.path.join(self.tmp.name, "fake_bundle.py")
        with open(fake, "w", encoding="utf-8") as f:
            f.write(
                "open(%r, 'w').write('x')\n"
                "import argparse\n"
                "ap = argparse.ArgumentParser()\n"
                "ap.add_argument('--out', required=True)\n"
                "pieces = {}\n"
                "pieces['manifest.json'] = b''\n"
                "manifest = {'generated_at_jst': None, 'files': []}\n"
                % sentinel)
        doc = self.write_doc("manifest.json generated_at_jst files "
                             "--help --out\n")
        r = run_checker("--script", fake, "--doc", doc)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertFalse(os.path.exists(sentinel))


if __name__ == "__main__":
    unittest.main(verbosity=2)
