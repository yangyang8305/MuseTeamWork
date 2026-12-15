#!/usr/bin/env python3
"""tests/test_audit.py - audit 模块合并测试（任务 #1713）。

按 #1680 test consolidation 合并计划第一批两件组：共享区 tests/ 中
audit 相关 2 件（test_audit_check_871.py /
test_audit_sensitive_scan_921.py）合并为一个模块文件候选，
只出候选、不删原件、不合入。原文件名作节名保追溯；测试方法名、
断言原文不变。两件均为 unittest 框架型、无脚本型 check 项
（AST 实查 check 调用 0），无需转框架或保留 check 汇总。

同名辅助隔离：两件顶层符号 AST 核对无同名冲突（FULL /
reviewed_task / TestAuditCheck 与 FAKE / HEX64 / JWT / PRIV /
run_cli / ScanTest），辅助原名保留、无需后缀改名。921 节
ScanTest 按单体/结合/系统拆为三个子类共用 _ScanBase
（setUp/write 原文），方法体逐字保留。

被测件缺失隔离：audit_check_871 与 audit_sensitive_scan 为两个
独立被测模块，任一不在场时对应节整节 skip、不拖死另一节
（原件 921 件在被测件缺失时为 import 红；合并后改为明示
skip，合入仓库两被测件齐备时全套照跑，口径明说）。

分组（编码纪律卡第十二章单体/结合/系统）：
- 单体组：871 节纯函数桩数据（四要素缺口/分布/齐全率/评审
  判定/交叉核对）+ 921 节进程内 scan_line sha256 前缀。
- 结合组：921 节 CLI 四类命中、脱敏不报、报告不含原文
  （子进程 + 临时文件）。
- 系统组：921 节 CLI 退出码、--json 结构与多文件汇总。

检查项对账：合并前 2 件共 26 例（8+18）、断言调用 69 处
（29+40）、脚本 check 项 0（AST 静态计数）；合并后同数。

运行：python3 -m unittest discover -s tests -v
（audit_check_871.py 与 audit_sensitive_scan.py 须在仓库根。）
"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

try:
    from audit_check_871 import (  # noqa: E402
        action_distribution, cross_check, entry_gaps, is_reviewed, summarize,
    )
except ImportError:  # 被测件不在场：871 节整节 skip（见文件头说明）
    action_distribution = cross_check = entry_gaps = None
    is_reviewed = summarize = None

SCRIPT = os.path.join(os.path.dirname(HERE), "audit_sensitive_scan.py")
try:
    import audit_sensitive_scan as scanner  # noqa: E402
except ImportError:  # 被测件不在场：921 节整节 skip（见文件头说明）
    scanner = None


# =====================================================================
# 单体组（unit）：纯函数与进程内判定，不联网。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_audit_check_871.py
# #871 audit_check_871 纯函数桩数据：缺口/分布/齐全率/评审/交叉核对。
# ---------------------------------------------------------------------

FULL = {"at": "2026-12-10T19:51:06.823Z", "actor": "总管",
        "action": "review.approved", "target": "task:868", "detail": "评审过审"}


def reviewed_task(task_id, at="2026-12-10T19:51:06.775Z"):
    return {"id": task_id, "status": "done",
            "comments": [{"by": "console", "body": "评审：过审\n总管 " + at, "at": at}]}


@unittest.skipUnless(entry_gaps is not None,
                     "audit_check_871 被测件不在场，871 节整节跳过")
class TestAuditCheck(unittest.TestCase):
    def test_complete_entry_has_no_gaps(self):
        self.assertEqual(entry_gaps(FULL), [])

    def test_missing_field_detected(self):
        entry = dict(FULL)
        del entry["target"]
        entry["actor"] = "  "
        self.assertEqual(entry_gaps(entry), ["actor", "target"])

    def test_non_dict_entry_all_missing(self):
        self.assertEqual(entry_gaps(None), ["at", "actor", "action", "target"])
        self.assertEqual(entry_gaps("x"), ["at", "actor", "action", "target"])

    def test_action_distribution_counts_and_orders(self):
        entries = [dict(FULL), dict(FULL, action="template.dispatch"),
                   dict(FULL), {"at": "t", "actor": "a", "target": "x"}]
        dist = action_distribution(entries)
        self.assertEqual(dist["review.approved"], 2)
        self.assertEqual(dist["template.dispatch"], 1)
        self.assertEqual(dist["(missing)"], 1)
        self.assertEqual(next(iter(dist)), "review.approved")

    def test_summarize_rate_and_gaps(self):
        entries = [dict(FULL), dict(FULL, actor=""), dict(FULL, target=None)]
        s = summarize(entries)
        self.assertEqual(s["sampled"], 3)
        self.assertEqual(s["complete"], 1)
        self.assertAlmostEqual(s["completeness_rate"], round(1 / 3, 4))
        self.assertEqual(s["missing_by_field"]["actor"], 1)
        self.assertEqual(s["missing_by_field"]["target"], 1)
        self.assertEqual(len(s["gaps"]), 2)
        self.assertNotIn("detail", s["gaps"][0])

    def test_empty_log_no_error(self):
        s = summarize([])
        self.assertEqual(s["sampled"], 0)
        self.assertIsNone(s["completeness_rate"])
        self.assertEqual(s["gaps"], [])
        self.assertEqual(action_distribution([]), {})
        self.assertEqual(cross_check([], []), [])

    def test_is_reviewed(self):
        self.assertTrue(is_reviewed(reviewed_task(868)))
        self.assertFalse(is_reviewed({"id": 1, "comments": []}))
        self.assertFalse(is_reviewed({"id": 2, "comments": [{"body": "普通评论"}]}))
        self.assertFalse(is_reviewed(None))

    def test_cross_check_hit_and_miss(self):
        tasks = [reviewed_task(868), reviewed_task(867, "2026-12-10T19:51:05.044Z"),
                 {"id": 870, "status": "done", "comments": []}]
        audit = [dict(FULL),
                 dict(FULL, action="auth.shadow", target="/api/review")]
        results = cross_check(tasks, audit, count=5)
        self.assertEqual([r["task_id"] for r in results], [868, 867])
        self.assertTrue(results[0]["audit_hit"])
        self.assertEqual(results[0]["audit_actions"], ["review.approved"])
        self.assertFalse(results[1]["audit_hit"])
        self.assertEqual(results[1]["audit_actions"], [])

# 921 节辅助（原 test_audit_sensitive_scan_921.py）

FAKE = "FAKE" + "value123456"          # 假凭证值
HEX64 = "ab" * 32                       # 假 64 位十六进制
JWT = ".".join(["eyJ" + "hbGciOiJIUzI1NiJ9",
                "eyJ" + "zdWIiOiIxMjM0NTY3ODkwIn0",
                "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"])
PRIV = "-----BEGIN " + "RSA PRIVATE" + " KEY-----"


def run_cli(*args):
    return subprocess.run([sys.executable, SCRIPT, *args],
                          capture_output=True, text=True)


class _ScanBase(unittest.TestCase):
    """原 ScanTest 的 setUp/write，921 三子类共用。"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def write(self, name, text):
        path = os.path.join(self.tmp.name, name)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        return path


# ---------------------------------------------------------------------
# 节：test_audit_sensitive_scan_921.py（单体部分）
# #921 进程内 scan_line 的 sha256 前缀口径。
# ---------------------------------------------------------------------

@unittest.skipUnless(scanner is not None,
                     "audit_sensitive_scan 被测件不在场，921 节整节跳过")
class ScanUnitTests(_ScanBase):
    """原 ScanTest 单体部分。"""

    def test_sha256_prefix_correct(self):
        findings = scanner.scan_line("x", 1, "tok" + "en=" + FAKE)
        self.assertEqual(len(findings), 1)
        self.assertEqual(
            findings[0]["sha256_prefix"],
            hashlib.sha256(FAKE.encode()).hexdigest()[:8])

# =====================================================================
# 结合组（integration）：CLI 子进程 + 临时文件。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_audit_sensitive_scan_921.py（结合部分）
# #921 四类命中、脱敏值不报、报告不含原文。
# ---------------------------------------------------------------------

@unittest.skipUnless(scanner is not None,
                     "audit_sensitive_scan 被测件不在场，921 节整节跳过")
class ScanCliTests(_ScanBase):
    """原 ScanTest 结合部分。"""

    def test_key_value_equals(self):
        p = self.write("a.log", "tok" + "en=" + FAKE + "\n")
        r = run_cli(p)
        self.assertEqual(r.returncode, 10)
        self.assertIn("key-value", r.stdout)
        self.assertIn("length=%d" % len(FAKE), r.stdout)

    def test_key_value_json_and_compound_keys(self):
        p = self.write("a.jsonl",
                       '{"api_' + 'key": "' + FAKE + '"}\n'
                       '{"client_' + 'secret": "' + FAKE + 'x"}\n'
                       "pass" + "word: " + FAKE + "y\n")
        r = run_cli("--json", p)
        data = json.loads(r.stdout)
        self.assertEqual(data["counts"]["key-value"], 3)
        self.assertEqual([f["line"] for f in data["findings"]], [1, 2, 3])

    def test_bearer(self):
        p = self.write("a.log", "Authorization: Bear" + "er " + FAKE + "\n")
        r = run_cli(p)
        self.assertEqual(r.returncode, 10)
        self.assertIn("key-value", r.stdout)

    def test_hex_long_even_with_sha256_context(self):
        p = self.write("a.log", "sha256=" + HEX64 + "\n")
        r = run_cli("--json", p)
        data = json.loads(r.stdout)
        self.assertEqual(data["counts"]["hex-long"], 1)
        self.assertEqual(data["findings"][0]["length"], 64)

    def test_hex_short_not_reported(self):
        p = self.write("a.log", "id=" + "ab" * 8 + "\n")  # 16 位 < 32
        self.assertEqual(run_cli(p).returncode, 0)

    def test_jwt(self):
        p = self.write("a.log", "jwt " + JWT + "\n")
        r = run_cli("--json", p)
        data = json.loads(r.stdout)
        self.assertEqual(data["counts"]["jwt"], 1)
        self.assertEqual(data["findings"][0]["length"], len(JWT))

    def test_private_key_header(self):
        p = self.write("a.log", PRIV + "\n")
        r = run_cli(p)
        self.assertEqual(r.returncode, 10)
        self.assertIn("private-key", r.stdout)

    def test_overlap_reported_once(self):
        # token=<64hex> 只报 key-value 一次，不重复报 hex-long
        p = self.write("a.log", "tok" + "en=" + HEX64 + "\n")
        data = json.loads(run_cli("--json", p).stdout)
        self.assertEqual(data["total"], 1)
        self.assertEqual(data["counts"]["key-value"], 1)

    def test_redacted_values_not_reported(self):
        p = self.write("a.jsonl",
                       '{"tok' + 'en": "***"}\n'
                       '{"api_' + 'key": "[redacted]"}\n'
                       '{"pass' + 'word": "<redacted>"}\n'
                       '{"sec' + 'ret": ""}\n'
                       '{"tok' + 'en": null}\n')
        r = run_cli(p)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_non_sensitive_key_not_reported(self):
        p = self.write("a.log", "monkey=banana\nuser=alice\n")
        self.assertEqual(run_cli(p).returncode, 0)

    def test_report_never_contains_value(self):
        p = self.write("a.log",
                       "tok" + "en=" + FAKE + "\n" + JWT + "\n" + HEX64 + "\n")
        for args in ((p,), ("--json", p)):
            r = run_cli(*args)
            for secret in (FAKE, JWT, HEX64):
                self.assertNotIn(secret, r.stdout)
                self.assertNotIn(secret[:12], r.stdout)
            self.assertNotIn(secret, r.stderr)

# =====================================================================
# 系统组（system）：CLI 退出码与 --json 汇总契约。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_audit_sensitive_scan_921.py（系统部分）
# #921 退出码 0/1/2/10、--json 结构、多文件汇总。
# ---------------------------------------------------------------------

@unittest.skipUnless(scanner is not None,
                     "audit_sensitive_scan 被测件不在场，921 节整节跳过")
class ScanSystemTests(_ScanBase):
    """原 ScanTest 系统部分。"""

    def test_exit_clean_zero(self):
        p = self.write("a.log", "all quiet\n")
        self.assertEqual(run_cli(p).returncode, 0)

    def test_exit_missing_file_one(self):
        missing = os.path.join(self.tmp.name, "nope.log")
        r = run_cli(missing)
        self.assertEqual(r.returncode, 1)
        self.assertIn("nope.log", r.stderr)

    def test_exit_param_error_two(self):
        self.assertEqual(run_cli().returncode, 2)
        self.assertEqual(run_cli("--bogus", "x").returncode, 2)
        self.assertEqual(run_cli("--json").returncode, 2)

    def test_missing_plus_findings_exit_one_but_reports(self):
        p = self.write("a.log", "tok" + "en=" + FAKE + "\n")
        missing = os.path.join(self.tmp.name, "nope.log")
        r = run_cli("--json", p, missing)
        self.assertEqual(r.returncode, 1)
        data = json.loads(r.stdout)
        self.assertEqual(data["total"], 1)
        self.assertEqual(len(data["errors"]), 1)

    def test_json_structure(self):
        p = self.write("a.log", "tok" + "en=" + FAKE + "\n")
        data = json.loads(run_cli("--json", p).stdout)
        self.assertEqual(data["files"], [p])
        self.assertEqual(set(data["counts"]),
                         {"key-value", "hex-long", "jwt", "private-key"})
        f = data["findings"][0]
        self.assertEqual(set(f), {"file", "line", "category",
                                  "length", "sha256_prefix"})
        self.assertEqual(len(f["sha256_prefix"]), 8)

    def test_multi_file_summary(self):
        p1 = self.write("a.log", "tok" + "en=" + FAKE + "\n" + HEX64 + "\n")
        p2 = self.write("b.log", JWT + "\n" + PRIV + "\nquiet\n")
        r = run_cli("--json", p1, p2)
        self.assertEqual(r.returncode, 10)
        data = json.loads(r.stdout)
        self.assertEqual(data["files"], [p1, p2])
        self.assertEqual(data["total"], 4)
        self.assertEqual(data["counts"], {"key-value": 1, "hex-long": 1,
                                           "jwt": 1, "private-key": 1})


if __name__ == "__main__":
    unittest.main(verbosity=2)
