#!/usr/bin/env python3
"""test_dep_cooldown_check_902.py — dep_cooldown_check.py 测试（任务 #902）。

运行：python3 tests/test_dep_cooldown_check_902.py
日期固定注入 --today 2026-12-11，不依赖真实时钟；临时文件走 tempfile。
"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = HERE.parent / "dep_cooldown_check.py"
if not SCRIPT.exists():  # 入仓后脚本可能在 scripts/ 下
    SCRIPT = HERE.parent / "scripts" / "dep_cooldown_check.py"
TODAY = "2026-12-11"


def run(deps, today=TODAY):
    with tempfile.TemporaryDirectory() as td:
        path = Path(td) / "deps.json"
        if isinstance(deps, str):
            path.write_text(deps, encoding="utf-8")
        else:
            path.write_text(json.dumps(deps), encoding="utf-8")
        proc = subprocess.run(
            [sys.executable, str(SCRIPT), str(path), "--today", today],
            capture_output=True, text=True)
        return proc.returncode, proc.stdout + proc.stderr


def dep(**kw):
    base = {"name": "example-pkg", "current_version": "1.0.0",
            "candidate_version": "1.1.0",
            "candidate_published_at": "2026-11-01"}
    base.update(kw)
    return base


class DepCooldownCheckTest(unittest.TestCase):
    def test_under_14_days_cooling_with_available_date(self):
        code, out = run([dep(candidate_published_at="2026-12-05")])
        self.assertEqual(code, 1)
        self.assertIn("待冷却", out)
        self.assertIn("可采用日期 2026-12-19", out)

    def test_exactly_14_days_adoptable(self):
        code, out = run([dep(candidate_published_at="2026-11-27")])
        self.assertEqual(code, 0)
        self.assertIn("可采用", out)
        self.assertNotIn("待冷却", out.split("汇总")[0].splitlines()[-1])

    def test_13_days_still_cooling_boundary(self):
        code, out = run([dep(candidate_published_at="2026-11-28")])
        self.assertEqual(code, 1)
        self.assertIn("待冷却", out)
        self.assertIn("可采用日期 2026-12-12", out)

    def test_security_fix_with_cve_exception(self):
        code, out = run([dep(candidate_published_at="2026-12-10",
                             security_fix=True,
                             advisory_id="CVE-2026-12345")])
        self.assertEqual(code, 0)
        self.assertIn("例外可采用", out)
        self.assertIn("CVE-2026-12345", out)

    def test_security_fix_with_ghsa_exception(self):
        code, out = run([dep(candidate_published_at="2026-12-10",
                             security_fix=True,
                             advisory_id="GHSA-abcd-1234-wxyz")])
        self.assertEqual(code, 0)
        self.assertIn("例外可采用", out)

    def test_security_fix_without_id_blocked(self):
        code, out = run([dep(candidate_published_at="2026-12-10",
                             security_fix=True)])
        self.assertEqual(code, 1)
        self.assertIn("例外缺依据", out)

    def test_missing_published_date_unknown(self):
        item = dep()
        del item["candidate_published_at"]
        code, out = run([item])
        self.assertEqual(code, 1)
        self.assertIn("未知", out)

    def test_empty_list_exit_zero(self):
        code, out = run({"dependencies": []})
        self.assertEqual(code, 0)
        self.assertIn("清单为空", out)

    def test_malformed_json_exit_2(self):
        code, out = run("{not json")
        self.assertEqual(code, 2)
        self.assertIn("格式错误", out)

    def test_missing_required_field_exit_2(self):
        code, out = run([{"candidate_version": "2.0.0"}])
        self.assertEqual(code, 2)
        self.assertIn("格式错误", out)

    def test_future_release_cooling(self):
        code, out = run([dep(candidate_published_at="2026-12-20")])
        self.assertEqual(code, 1)
        self.assertIn("待冷却", out)
        self.assertIn("可采用日期 2027-01-03", out)

    def test_mixed_list_blocks(self):
        code, out = run([
            dep(name="old-pkg", candidate_published_at="2026-10-01"),
            dep(name="new-pkg", candidate_published_at="2026-12-09"),
        ])
        self.assertEqual(code, 1)
        self.assertIn("old-pkg", out)
        self.assertIn("new-pkg", out)
        self.assertIn("阻断 1 项", out)


if __name__ == "__main__":
    unittest.main(verbosity=2)
