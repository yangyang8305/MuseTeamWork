#!/usr/bin/env python3
"""test_ops_index_923.py — 运维索引与核对脚本测试（标准库 only，不连网）。

真实索引内容从 tests/../docs/ops-index.md 读取；临时仓库用 tempfile 构造，
按索引引用逐个建桩文件模拟合并后的真实仓库，再跑核对脚本。
运行：python3 -m unittest tests/test_ops_index_923.py
或：  python3 tests/test_ops_index_923.py
"""
import os
import re
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
INDEX = os.path.join(ROOT, "docs", "ops-index.md")
CHECKER = os.path.join(ROOT, "docs", "check_ops_index.py")
sys.path.insert(0, os.path.join(ROOT, "docs"))
import check_ops_index  # noqa: E402

# 索引不得出现的令牌类字样（构造样本验证检查逻辑，真实文件直接断言）
SECRET_PATTERNS = [
    r"token\s*=", r"api[_-]?key\s*=", r"secret\s*=", r"password\s*=",
    r"Bearer\s+[A-Za-z0-9]", r"-----BEGIN [A-Z ]*PRIVATE KEY-----",
    r"\b[0-9a-f]{64}\b",
]


def has_secret_like(text):
    return any(re.search(p, text, re.I) for p in SECRET_PATTERNS)


def read_index():
    with open(INDEX, encoding="utf-8") as f:
        return f.read()


def build_repo(tmp, index_text, extra_docs=(), skip=()):
    """在 tmp 建临时仓库：写入索引，按引用建桩文件（skip 除外）。"""
    os.makedirs(os.path.join(tmp, "docs"), exist_ok=True)
    with open(os.path.join(tmp, "docs", "ops-index.md"), "w",
              encoding="utf-8") as f:
        f.write(index_text)
    for ref in check_ops_index.parse_refs(index_text):
        if ref in skip or ref == "docs/ops-index.md":
            continue
        path = os.path.join(tmp, ref)
        os.makedirs(os.path.dirname(path) or tmp, exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write("stub\n")
    for name in extra_docs:
        with open(os.path.join(tmp, "docs", name), "w",
                  encoding="utf-8") as f:
            f.write("extra\n")
    return tmp


def run_checker(root):
    return subprocess.run(
        [sys.executable, CHECKER, "--root", root],
        capture_output=True, text=True, timeout=30)


class TestOpsIndex923(unittest.TestCase):
    def test_real_index_checker_exits_0(self):
        # 真实索引内容 + 按引用建桩的仓库（模拟合并后真实仓库）应退出 0
        with tempfile.TemporaryDirectory() as tmp:
            build_repo(tmp, read_index())
            r = run_checker(tmp)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            self.assertIn("ok:", r.stdout)

    def test_missing_path_ref_exits_1(self):
        text = read_index() + "\n- `docs/no-such-doc-923.md`：不存在。\n"
        with tempfile.TemporaryDirectory() as tmp:
            build_repo(tmp, text, skip={"docs/no-such-doc-923.md"})
            r = run_checker(tmp)
            self.assertEqual(r.returncode, 1)
            self.assertIn("MISSING docs/no-such-doc-923.md", r.stdout)

    def test_unreferenced_doc_exits_1(self):
        with tempfile.TemporaryDirectory() as tmp:
            build_repo(tmp, read_index(),
                       extra_docs=("orphan-doc-923.md",))
            r = run_checker(tmp)
            self.assertEqual(r.returncode, 1)
            self.assertIn("UNREFERENCED docs/orphan-doc-923.md", r.stdout)

    def test_quick_table_at_least_8_rows(self):
        text = read_index()
        section = text.split("## 故障速查表", 1)[1].split("\n## ", 1)[0]
        rows = [ln for ln in section.splitlines()
                if ln.startswith("|") and "---" not in ln
                and "症状" not in ln]
        self.assertGreaterEqual(len(rows), 8)
        for symptom in ("领取后零执行", "用量过期", "隧道文件丢失",
                        "待审积压", "critical 未推", "控制台数据不刷新",
                        "sha 不一致", "派发超时"):
            self.assertIn(symptom, section)

    def test_index_has_no_secret_like_text(self):
        self.assertFalse(has_secret_like(read_index()))
        # 构造样本验证检查逻辑本身能命中（假值，非真凭证）
        self.assertTrue(has_secret_like("x token=" + "FAKEVALUE123"))
        self.assertTrue(has_secret_like("y " + "a" * 64))

    def test_eight_scenario_groups_present(self):
        text = read_index()
        for group in ("日常巡检", "告警与维护窗口", "用量",
                      "成员停滞与改派", "共享工作区与文件通道",
                      "诊断包导出", "接入新号", "安全扫描"):
            self.assertIn(group, text)

    def test_index_covers_known_docs(self):
        refs = check_ops_index.parse_refs(read_index())
        docs = [r for r in refs if r.startswith("docs/")
                and r.endswith(".md") and r != "docs/ops-index.md"]
        self.assertGreaterEqual(len(docs), 13)
        for name in ("diag-bundle", "maintenance-window",
                     "probe-history-stats", "audit-sensitive-scan",
                     "dep-cooldown", "history-retention",
                     "anomaly-cooccur-scan", "member-protocol-guide",
                     "ui-design"):
            self.assertIn("docs/%s.md" % name, refs)

    def test_parser_ignores_absolute_and_urls(self):
        text = ("看 `/tmp/bus.py` 与 `https://example.com/x.py`，"
                "只认 `docs/diag-bundle.md` 与 `round_check2.py`。")
        self.assertEqual(check_ops_index.parse_refs(text),
                         ["docs/diag-bundle.md", "round_check2.py"])

    def test_duplicate_refs_deduped(self):
        text = "`docs/diag-bundle.md` 再提 `docs/diag-bundle.md`"
        self.assertEqual(check_ops_index.parse_refs(text),
                         ["docs/diag-bundle.md"])

    def test_missing_index_exits_1(self):
        with tempfile.TemporaryDirectory() as tmp:
            os.makedirs(os.path.join(tmp, "docs"))
            r = run_checker(tmp)
            self.assertEqual(r.returncode, 1)
            self.assertIn("MISSING docs/ops-index.md", r.stdout)


if __name__ == "__main__":
    unittest.main(verbosity=2)
