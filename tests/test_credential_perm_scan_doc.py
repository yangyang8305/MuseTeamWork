#!/usr/bin/env python3
"""Doc checks for docs/credential-perm-scan.md and ops-index cross-link.

Run: python3 -m unittest tests.test_credential_perm_scan_doc -v
  or: python3 tests/test_credential_perm_scan_doc.py -v
Baseline (doc missing): CREDENTIAL_PERM_SCAN_DOC=/nonexistent.md \
    python3 tests/test_credential_perm_scan_doc.py -v
Paths default to ../docs/ relative to this file; override with
CREDENTIAL_PERM_SCAN_DOC / OPS_INDEX_DOC environment variables.
"""
import os
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
DOC = pathlib.Path(os.environ.get(
    "CREDENTIAL_PERM_SCAN_DOC", ROOT / "docs" / "credential-perm-scan.md"))
OPS = pathlib.Path(os.environ.get(
    "OPS_INDEX_DOC", ROOT / "docs" / "ops-index.md"))


def read(path):
    return path.read_text(encoding="utf-8") if path.exists() else ""


class CredentialPermScanDocTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = read(DOC)
        cls.ops = read(OPS)

    def test_doc_exists(self):
        self.assertTrue(DOC.exists(), "docs/credential-perm-scan.md missing")

    def test_five_sections(self):
        for head in ("## 1.", "## 2.", "## 3.", "## 4.", "## 5."):
            self.assertIn(head, self.doc)

    def test_two_categories_and_patterns(self):
        self.assertIn("credential", self.doc)
        self.assertIn("code", self.doc)
        for pat in ("*token*.txt", "*key*.txt", "*secret*"):
            self.assertIn(pat, self.doc)

    def test_code_extensions_full_list(self):
        for ext in (".py", ".mjs", ".js", ".cjs", ".ts", ".tsx", ".jsx",
                    ".sh", ".bash", ".zsh", ".fish", ".ps1", ".bat", ".cmd",
                    ".rb", ".pl", ".php", ".go", ".rs", ".java", ".c", ".h",
                    ".cpp", ".hpp", ".cs", ".swift", ".kt", ".scala", ".lua",
                    ".r"):
            self.assertIn("`%s`" % ext, self.doc)

    def test_exit_codes(self):
        for code in ("退出码 `0`", "退出码 `2`", "退出码 `3`"):
            self.assertIn(code, self.doc)

    def test_code_never_triggers_3(self):
        self.assertIn("code` 类不触发退出码 3", self.doc)
        self.assertIn("--fail-on-hit", self.doc)

    def test_json_fields(self):
        for field in ("scanned", "hit_count", "hits", "code_scanned",
                      "code_count", "code_files", "category"):
            self.assertIn("`%s`" % field, self.doc)

    def test_text_output_reading(self):
        self.assertIn("(excluded, not a credential hit)", self.doc)
        self.assertIn("wider than 0600", self.doc)

    def test_true_hit_disposal(self):
        self.assertIn("chmod 600", self.doc)
        self.assertIn("收紧到 `600`", self.doc)
        self.assertIn("不读内容", self.doc)

    def test_ops_index_cross_link(self):
        self.assertIn("docs/credential-perm-scan.md", self.ops)
        self.assertIn("互链", self.doc)
        self.assertIn("docs/ops-index.md", self.doc)


if __name__ == "__main__":
    unittest.main()
