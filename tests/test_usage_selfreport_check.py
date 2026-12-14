#!/usr/bin/env python3
"""usage_selfreport_check.py 测试：自带临时文件，不写死固定路径。

脚本路径可用环境变量 USAGE_SELFREPORT_CHECK_PATH 覆盖（基线对照时
指向不存在路径，测试应大批失败）。
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.environ.get(
    "USAGE_SELFREPORT_CHECK_PATH",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..",
                 "usage_selfreport_check.py"))

NOW = "2026-12-14T10:49:00+09:00"
SELF_OK = ("worker-01 周一用量自报：本周已用 4%（免费周限额），"
           "额外池剩余 1B tokens（0% 已用），重置时间 Dec 20 at 11:11 PM JST。\n")


def ledger(week_pct=4, updated="2026-12-14T09:00:00+09:00", name="worker-01"):
    return {
        "updated": updated,
        "members": [{
            "name": name,
            "week_pct": week_pct,
            "asof": "2026-12-14 09:00 自报",
            "reset": "2026-12-20 23:11 JST",
        }],
    }


class UsageSelfreportCheckTest(unittest.TestCase):
    def run_check(self, selfreport=SELF_OK, ledger_obj=None, extra=(),
                  ledger_text=None):
        with tempfile.TemporaryDirectory() as tmp:
            sr = os.path.join(tmp, "selfreport.txt")
            lg = os.path.join(tmp, "usage.json")
            with open(sr, "w", encoding="utf-8") as f:
                f.write(selfreport)
            with open(lg, "w", encoding="utf-8") as f:
                if ledger_text is not None:
                    f.write(ledger_text)
                else:
                    json.dump(ledger_obj if ledger_obj is not None else ledger(),
                              f, ensure_ascii=False)
            proc = subprocess.run(
                [sys.executable, SCRIPT, "--selfreport", sr, "--ledger", lg,
                 "--now", NOW, "--json", *extra],
                capture_output=True, text=True)
        try:
            payload = json.loads(proc.stdout)
        except ValueError:
            payload = {}
        return proc.returncode, payload, proc.stdout + proc.stderr

    def test_consistent_ok(self):
        code, out, _ = self.run_check()
        self.assertEqual(code, 0)
        self.assertEqual(out["status"], "ok")
        self.assertEqual(out["member"], "worker-01")
        self.assertEqual(out["selfreport_pct"], 4)
        self.assertEqual(out["ledger_pct"], 4)
        self.assertEqual(out["diff_pct"], 0)

    def test_large_diff_stale(self):
        # 真实样本形状：自报 4、台账 75、diff 71 -> stale 退出 3
        code, out, _ = self.run_check(
            ledger_obj=ledger(week_pct=75,
                              updated="2026-12-12T19:49:00+09:00"))
        self.assertEqual(code, 3)
        self.assertEqual(out["status"], "stale")
        self.assertEqual(out["diff_pct"], 71)

    def test_old_ledger_stale(self):
        code, out, _ = self.run_check(
            ledger_obj=ledger(week_pct=4,
                              updated="2026-12-10T09:00:00+09:00"))
        self.assertEqual(code, 3)
        self.assertEqual(out["status"], "stale")
        self.assertGreater(out["ledger_age_hours"], 48)

    def test_bad_selfreport_error(self):
        code, out, _ = self.run_check(
            selfreport="worker-01 今天用量还行，没写数字。\n")
        self.assertEqual(code, 2)
        self.assertEqual(out["status"], "error")

    def test_member_missing_error(self):
        code, out, _ = self.run_check(
            ledger_obj=ledger(name="worker-02"))
        self.assertEqual(code, 2)
        self.assertEqual(out["status"], "error")

    def test_bad_json_error(self):
        code, out, _ = self.run_check(ledger_text="{not json")
        self.assertEqual(code, 2)
        self.assertEqual(out["status"], "error")

    def test_json_fields(self):
        code, out, _ = self.run_check()
        self.assertEqual(code, 0)
        for key in ("member", "selfreport_pct", "ledger_pct", "diff_pct",
                    "ledger_age_hours", "reset", "status"):
            self.assertIn(key, out)
        self.assertEqual(out["reset"], "2026-12-20T23:11:00+09:00")
        self.assertFalse(out["reset_raw"])

    def test_threshold_params(self):
        # diff=71 默认阈值 10 stale；阈值放宽到 80 且台账不超龄则 ok
        code, out, _ = self.run_check(
            ledger_obj=ledger(week_pct=75),
            extra=("--max-diff-pct", "80"))
        self.assertEqual(code, 0)
        self.assertEqual(out["status"], "ok")
        # 台账年龄阈值收紧到 1 小时（台账 1.82 小时）则 stale
        code, out, _ = self.run_check(
            extra=("--max-ledger-age-hours", "1"))
        self.assertEqual(code, 3)
        self.assertEqual(out["status"], "stale")

    def test_member_override_and_reset_raw(self):
        text = "本周已用 30%，重置时间下周一早上。\n"
        code, out, _ = self.run_check(
            selfreport=text, ledger_obj=ledger(week_pct=30),
            extra=("--member", "worker-01"))
        self.assertEqual(code, 0)
        self.assertEqual(out["member"], "worker-01")
        self.assertTrue(out["reset_raw"])
        self.assertIn("下周一", out["reset"])

    def test_human_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            sr = os.path.join(tmp, "s.txt")
            lg = os.path.join(tmp, "u.json")
            with open(sr, "w", encoding="utf-8") as f:
                f.write(SELF_OK)
            with open(lg, "w", encoding="utf-8") as f:
                json.dump(ledger(), f)
            proc = subprocess.run(
                [sys.executable, SCRIPT, "--selfreport", sr, "--ledger", lg,
                 "--now", NOW], capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0)
        self.assertIn("status: ok", proc.stdout)
        self.assertIn("diff_pct: 0", proc.stdout)


if __name__ == "__main__":
    unittest.main()
