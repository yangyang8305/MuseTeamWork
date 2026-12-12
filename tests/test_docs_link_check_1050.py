#!/usr/bin/env python3
"""#1050 docs_link_check.py 测试。
用法: python3 -m unittest tests.test_docs_link_check_1050（仓库根）
或:   python3 tests/test_docs_link_check_1050.py
基线对照: DOCS_LINK_CHECK=/nonexistent/docs_link_check.py python3 tests/test_docs_link_check_1050.py
（脚本不存在时应全失败。）
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = os.environ.get("DOCS_LINK_CHECK") or str(HERE.parent / "docs_link_check.py")


def run(args, cwd=None):
    return subprocess.run([sys.executable, SCRIPT] + args,
                          capture_output=True, text=True, cwd=cwd)


class DocsLinkCheckTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name) / "docs"
        self.root.mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, rel, text):
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
        return p

    def test_dead_link_reported_exit_1(self):
        self.write("a.md", "# A\n[缺](missing.md)\n[在](b.md)\n")
        self.write("b.md", "# B\n")
        r = run(["--root", str(self.root)])
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("a.md:2: missing.md", r.stdout)
        self.assertIn("死链 1 条", r.stdout)

    def test_no_dead_exit_0(self):
        self.write("a.md", "[在](b.md) ![图](img.png)\n")
        self.write("b.md", "# B\n")
        (self.root / "img.png").write_bytes(b"\x89PNG")
        r = run(["--root", str(self.root)])
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("死链 0 条", r.stdout)

    def test_external_and_mailto_skipped(self):
        self.write("a.md", "[外](https://example.com/x.md) [外2](http://example.com) "
                           "[邮](mailto:a@example.com)\n")
        r = run(["--root", str(self.root)])
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("相对链接 0 条", r.stdout)

    def test_pure_anchor_skipped(self):
        self.write("a.md", "[节](#标题一) [节2](#)\n")
        r = run(["--root", str(self.root)])
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_anchor_file_link_passes_and_dead_anchor_file_fails(self):
        self.write("a.md", "[好](b.md#某节) [坏](gone.md#某节)\n")
        self.write("b.md", "# B\n")
        r = run(["--root", str(self.root)])
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("gone.md#某节", r.stdout)
        self.assertNotIn("b.md#某节", r.stdout.split("扫")[0])

    def test_fenced_code_block_links_skipped(self):
        self.write("a.md", "正文无链。\n\n```md\n[例](missing.md)\n```\n\n~~~\n[例2](also-missing.md)\n~~~\n")
        r = run(["--root", str(self.root)])
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_url_encoded_target_decoded(self):
        self.write("a.md", "[空](my%20file.md) [中](%E4%B8%AD%E6%96%87.md)\n")
        self.write("my file.md", "# 空\n")
        self.write("中文.md", "# 中\n")
        r = run(["--root", str(self.root)])
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_missing_root_exit_2(self):
        r = run(["--root", str(Path(self.tmp.name) / "no-such-dir")])
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)

    def test_bad_arg_exit_2(self):
        r = run(["--no-such-flag"])
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)

    def test_json_fields(self):
        self.write("sub/a.md", "[缺](../missing.md)\n[外](https://example.com)\n")
        r = run(["--root", str(self.root), "--json"])
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        data = json.loads(r.stdout)
        self.assertEqual(data["files_scanned"], 1)
        self.assertEqual(data["links_checked"], 1)
        self.assertEqual(data["links_skipped"], 1)
        self.assertEqual(data["dead_count"], 1)
        dead = data["dead_links"][0]
        self.assertTrue(dead["source"].endswith(os.path.join("sub", "a.md")), dead)
        self.assertEqual(dead["line"], 1)
        self.assertEqual(dead["target"], "../missing.md")

    def test_multiple_roots_comma_and_repeat(self):
        other = Path(self.tmp.name) / "notes"
        other.mkdir()
        self.write("a.md", "[缺](missing.md)\n")
        (other / "n.md").write_text("[缺2](gone.md)\n", encoding="utf-8")
        r = run(["--root", f"{self.root},{other}"])
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("死链 2 条", r.stdout)
        r2 = run(["--root", str(self.root), "--root", str(other), "--json"])
        self.assertEqual(json.loads(r2.stdout)["files_scanned"], 2)

    def test_title_and_angle_target(self):
        self.write("a.md", '[带题](b.md "标题") [尖](<my file.md>)\n')
        self.write("b.md", "# B\n")
        self.write("my file.md", "# 空\n")
        r = run(["--root", str(self.root)])
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


if __name__ == "__main__":
    unittest.main()
