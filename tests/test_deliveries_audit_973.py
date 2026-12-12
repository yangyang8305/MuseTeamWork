#!/usr/bin/env python3
"""test_deliveries_audit_973.py — deliveries_audit.py 新测试（含负面用例）。

覆盖：五槽齐全、缺槽逐项列出、空清单、格式坏 JSON、JSON 清单齐全、
目录不存在/无清单退出码、只读不改文件、人类报告与机器 JSON 双输出。
缺省找脚本：$DELIVERIES_AUDIT_PATH，或本测试上一级 / 上两级的
deliveries_audit.py（仓库根与 task-973/ 两种放法都支持）。
"""
import hashlib
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))


def find_script():
    env = os.environ.get("DELIVERIES_AUDIT_PATH")
    if env:
        return env
    for cand in (os.path.join(HERE, "..", "deliveries_audit.py"),
                 os.path.join(HERE, "..", "..", "deliveries_audit.py"),
                 os.path.join(os.getcwd(), "deliveries_audit.py")):
        if os.path.isfile(cand):
            return os.path.abspath(cand)
    raise AssertionError("deliveries_audit.py not found")


SCRIPT = find_script()
_spec = importlib.util.spec_from_file_location("deliveries_audit", SCRIPT)
audit = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(audit)

COMPLETE = """# #973 交付清单
状态：已完成
测试：11/11 通过
截图：task-973/shots/after.png，报告 task-973/report-973.md
提交哈希：0123456789abcdef0123456789abcdef01234567
"""


class AuditTextTest(unittest.TestCase):
    def test_complete_manifest_ok(self):
        r = audit.audit_text("a.md", COMPLETE)
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["missing"], [])

    def test_missing_slots_listed(self):
        r = audit.audit_text("b.md", "# #974 冒烟\n状态：已完成\n")
        self.assertFalse(r["ok"])
        self.assertEqual(set(r["missing"]),
                         {"test_numbers", "evidence_paths", "commit_hash"})

    def test_empty_manifest_all_missing(self):
        r = audit.audit_text("empty.md", "   \n")
        self.assertFalse(r["ok"])
        self.assertIn("empty", r["errors"])
        self.assertEqual(set(r["missing"]), set(audit.SLOTS))

    def test_malformed_json_flagged_not_crash(self):
        r = audit.audit_text("bad.json", "{not json #973")
        self.assertFalse(r["ok"])
        self.assertIn("malformed_json", r["errors"])
        self.assertTrue(r["slots"]["task_id"])  # 仍按原文逐槽检查

    def test_json_manifest_complete(self):
        body = json.dumps({
            "task": "#973", "status": "done", "tests": "11 passed",
            "shots": ["task-973/shots/a.png"],
            "commit": "0123456789abcdef",
        })
        r = audit.audit_text("c.json", body)
        self.assertTrue(r["ok"], r)

    def test_sha256_alone_is_not_commit_hash(self):
        # 只有文件 sha256、没有提交哈希槽位标注时，不冒充 commit_hash
        r = audit.audit_text("d.md", "# #1\n状态：完成\nsha256 " + "a" * 64)
        self.assertIn("commit_hash", r["missing"])


class AuditDirCliTest(unittest.TestCase):
    def run_cli(self, *args):
        return subprocess.run([sys.executable, SCRIPT, *args],
                              capture_output=True, text=True)

    def make_tree(self, files):
        td = tempfile.TemporaryDirectory()
        self.addCleanup(td.cleanup)
        for rel, text in files.items():
            full = os.path.join(td.name, rel)
            os.makedirs(os.path.dirname(full), exist_ok=True)
            with open(full, "w", encoding="utf-8") as f:
                f.write(text)
        return td.name

    def test_cli_text_and_json_and_exit1_on_missing(self):
        root = self.make_tree({"good.md": COMPLETE,
                               "sub/bad.md": "# #2\n状态：完成\n"})
        p = self.run_cli(root)
        self.assertEqual(p.returncode, 1, p.stdout + p.stderr)
        self.assertIn("[OK] good.md", p.stdout)
        self.assertIn("sub/bad.md", p.stdout)
        self.assertIn("测试数字", p.stdout)
        p2 = self.run_cli(root, "--format", "json")
        report = json.loads(p2.stdout)
        self.assertEqual(report["total"], 2)
        self.assertEqual(report["bad_count"], 1)

    def test_cli_all_ok_exit0(self):
        root = self.make_tree({"good.md": COMPLETE})
        p = self.run_cli(root)
        self.assertEqual(p.returncode, 0, p.stdout + p.stderr)

    def test_cli_missing_dir_and_empty_dir_exit2(self):
        self.assertEqual(self.run_cli("/nonexistent-deliveries-973").returncode, 2)
        root = self.make_tree({"note.bin": "x"})
        self.assertEqual(self.run_cli(root).returncode, 2)

    def test_read_only_no_file_changed(self):
        root = self.make_tree({"good.md": COMPLETE, "empty.md": ""})
        before = {}
        for dirpath, _d, fns in os.walk(root):
            for fn in fns:
                full = os.path.join(dirpath, fn)
                before[full] = hashlib.sha256(open(full, "rb").read()).hexdigest()
        self.run_cli(root)
        after = {full: hashlib.sha256(open(full, "rb").read()).hexdigest()
                 for full in before}
        self.assertEqual(before, after)
        self.assertEqual(set(os.listdir(root)), {"good.md", "empty.md"})

    def test_json_out_writes_machine_report(self):
        root = self.make_tree({"good.md": COMPLETE})
        out = os.path.join(root, "..", "audit-out-973.json")
        self.addCleanup(lambda: os.path.exists(out) and os.remove(out))
        p = self.run_cli(root, "--json-out", out)
        self.assertEqual(p.returncode, 0, p.stdout + p.stderr)
        report = json.load(open(out, encoding="utf-8"))
        self.assertEqual(report["ok_count"], 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
