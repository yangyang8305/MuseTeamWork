#!/usr/bin/env python3
"""ws_double_b64_scan.py 测试（任务 #1070）。

缺省测同目录上层 ws_double_b64_scan.py；环境变量 WS_DOUBLE_B64_SCAN
可指基线脚本做对照（基线应有失败）。
"""
import base64
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get(
    "WS_DOUBLE_B64_SCAN",
    os.path.join(os.path.dirname(HERE), "ws_double_b64_scan.py"))


def load_module():
    spec = importlib.util.spec_from_file_location("ws_double_b64_scan", SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def b64(text):
    return base64.b64encode(text.encode()).decode()


DOUBLE = b64(b64("hello fleet"))     # 双重编码内容
SINGLE = b64("hello fleet, plain")   # 单层编码内容


class ScanTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.m = load_module()

    def scan(self, files):
        return self.m.scan(self.m.normalize(files))

    def test_double_suffix_hit(self):
        r = self.scan([{"path": "console-v156.html.b64.b64", "bytes": 100}])
        self.assertEqual(r["hit_count"], 1)
        self.assertEqual(r["hits"][0]["reason"], "double_suffix")
        self.assertEqual(r["hit_bytes"], 100)
        self.assertEqual(r["total_files"], 1)

    def test_double_suffix_case_insensitive(self):
        r = self.scan([{"path": "A.HTML.B64.B64", "bytes": 5},
                       {"path": "b.py.B64.b64", "bytes": 6}])
        self.assertEqual(r["hit_count"], 2)

    def test_normal_files_not_hit(self):
        r = self.scan([{"path": "console.html", "bytes": 10},
                       {"path": "report.md", "bytes": 10},
                       {"path": "x.py.b64", "bytes": 10},
                       {"path": "y.b64.txt", "bytes": 10}])
        self.assertEqual(r["hit_count"], 0)

    def test_double_encoded_content_hit(self):
        r = self.scan([{"path": "a.txt.b64", "bytes": 24, "content": DOUBLE}])
        self.assertEqual(r["hit_count"], 1)
        self.assertEqual(r["hits"][0]["reason"], "double_encoded_content")
        self.assertTrue(r["hits"][0]["content_checked"])

    def test_double_encoded_via_text_field(self):
        r = self.scan([{"path": "a.txt.b64", "bytes": 24, "text": DOUBLE}])
        self.assertEqual(r["hit_count"], 1)

    def test_single_encoded_content_not_hit(self):
        r = self.scan([{"path": "a.txt.b64", "bytes": 20, "content": SINGLE}])
        self.assertEqual(r["hit_count"], 0)

    def test_no_content_not_judged_and_marked(self):
        # 无内容不判内容类；尾缀命中标 content_checked=false
        r = self.scan([{"path": "a.txt.b64", "bytes": 20},
                       {"path": "b.txt.b64.b64", "bytes": 30}])
        self.assertEqual(r["hit_count"], 1)
        self.assertEqual(r["hits"][0]["path"], "b.txt.b64.b64")
        self.assertFalse(r["hits"][0]["content_checked"])

    def test_multiline_or_bad_b64_content_not_hit(self):
        r = self.scan([
            {"path": "a.b64", "bytes": 1, "content": DOUBLE[:8] + "\n" + DOUBLE[8:]},
            {"path": "b.b64", "bytes": 1, "content": "not!!base64"},
            {"path": "c.b64", "bytes": 1, "content": ""}])
        self.assertEqual(r["hit_count"], 0)

    def test_sorting_and_top10(self):
        files = [{"path": "f%02d.b64.b64" % i, "bytes": i} for i in range(15)]
        files.append({"path": "a-same.b64.b64", "bytes": 14})
        r = self.scan(files)
        self.assertEqual(r["hit_count"], 16)
        self.assertEqual(len(r["hits"]), 10)
        self.assertTrue(r["hits_truncated"])
        self.assertEqual([h["bytes"] for h in r["hits"]],
                         sorted((h["bytes"] for h in r["hits"]), reverse=True))
        # 同字节按路径升序
        self.assertEqual(r["hits"][0]["path"], "a-same.b64.b64")
        self.assertEqual(r["hits"][1]["path"], "f14.b64.b64")
        self.assertEqual(r["hit_bytes"], sum(range(15)) + 14)
        self.assertEqual(r["total_files"], 16)


class CliTest(unittest.TestCase):
    def run_cli(self, payload, extra=()):
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False, encoding="utf-8") as fh:
            if isinstance(payload, str):
                fh.write(payload)
            else:
                json.dump(payload, fh)
            path = fh.name
        try:
            return subprocess.run(
                [sys.executable, SCRIPT, "--from-json", path, *extra],
                capture_output=True, text=True)
        finally:
            os.unlink(path)

    def test_cli_json_output(self):
        p = self.run_cli({"files": [
            {"path": "x.html.b64.b64", "bytes": 100, "updatedAt": "2026-12-13"},
            {"path": "ok.md", "bytes": 3}]}, ["--json"])
        self.assertEqual(p.returncode, 0, p.stderr)
        r = json.loads(p.stdout)
        self.assertEqual(r["total_files"], 2)
        self.assertEqual(r["hit_count"], 1)
        self.assertEqual(r["hits"][0]["content_checked"], False)

    def test_cli_bare_array(self):
        p = self.run_cli([{"path": "x.b64.b64", "bytes": 1}], ["--json"])
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertEqual(json.loads(p.stdout)["hit_count"], 1)

    def test_fail_on_hit_exit_codes(self):
        hit = self.run_cli([{"path": "x.b64.b64", "bytes": 1}],
                           ["--fail-on-hit"])
        self.assertEqual(hit.returncode, 3)
        clean = self.run_cli([{"path": "x.md", "bytes": 1}],
                             ["--fail-on-hit"])
        self.assertEqual(clean.returncode, 0)
        plain = self.run_cli([{"path": "x.b64.b64", "bytes": 1}])
        self.assertEqual(plain.returncode, 0)

    def test_bad_input_exit_2(self):
        self.assertEqual(self.run_cli("{not json").returncode, 2)
        self.assertEqual(self.run_cli({"nope": []}).returncode, 2)
        self.assertEqual(
            self.run_cli([{"bytes": 1}]).returncode, 2)
        self.assertEqual(
            self.run_cli([{"path": "x", "bytes": "abc"}]).returncode, 2)
        missing = subprocess.run(
            [sys.executable, SCRIPT, "--from-json", "/nonexistent/x.json"],
            capture_output=True, text=True)
        self.assertEqual(missing.returncode, 2)


if __name__ == "__main__":
    unittest.main()
