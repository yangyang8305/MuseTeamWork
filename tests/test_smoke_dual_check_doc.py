"""#1148 冒烟双路核对速查文档测试。

默认读 ../docs/smoke-dual-check.md 与 ../docs/ops-index.md；
SMOKE_DOC / OPS_INDEX 环境变量可指到别处（基线对照：指向
不存在路径时文档相关项应大面积失败）。
"""
import os
import pathlib
import unittest

HERE = pathlib.Path(__file__).resolve().parent
DOC = pathlib.Path(os.environ.get(
    "SMOKE_DOC", HERE / ".." / "docs" / "smoke-dual-check.md"))
OPS = pathlib.Path(os.environ.get(
    "OPS_INDEX", HERE / ".." / "docs" / "ops-index.md"))


def read(p):
    try:
        return p.read_text(encoding="utf-8")
    except OSError:
        return ""


class SmokeDualCheckDocTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = read(DOC)
        cls.ops = read(OPS)

    def test_doc_exists(self):
        self.assertTrue(DOC.is_file(), "docs/smoke-dual-check.md 存在")
        self.assertGreater(len(self.doc), 500)

    def test_five_sections(self):
        for head in ("派冒烟前", "成员回写要求", "验收",
                     "smoke-latest.json", "常见失败处置"):
            self.assertIn(head, self.doc)

    def test_gate_script_and_placement(self):
        self.assertIn("smoke_source_gate.py", self.doc)
        self.assertIn("fleet-ws", self.doc)
        self.assertIn(".txt.b64", self.doc)

    def test_dual_check_script_four_cells(self):
        self.assertIn("smoke_dual_check.py", self.doc)
        self.assertIn("四格", self.doc)
        self.assertIn("-reply.txt", self.doc)

    def test_exit_codes(self):
        for code in ("`0`", "`1`", "`2`"):
            self.assertIn(code, self.doc)
        self.assertIn("退出码", self.doc)

    def test_commands_present(self):
        self.assertIn("python3 smoke_source_gate.py", self.doc)
        self.assertIn("python3 smoke_dual_check.py", self.doc)
        self.assertIn("--json", self.doc)

    def test_ledger_fields(self):
        for field in ("checkedAt", "sha256", "result", "name"):
            self.assertIn(field, self.doc)

    def test_failure_handling_cases(self):
        for case in ("缺一路", "sha 不一致", "回写缺失"):
            self.assertIn(case, self.doc)

    def test_ops_index_cross_link(self):
        self.assertIn("smoke-dual-check.md", self.ops)
        self.assertIn("ops-index.md", self.doc)

    def test_no_token_values(self):
        self.assertNotIn("x-fleet-token:", self.doc)
        self.assertIn("绝不", self.doc)


if __name__ == "__main__":
    unittest.main()
