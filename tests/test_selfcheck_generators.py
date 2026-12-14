#!/usr/bin/env python3
"""selfcheck_generators 单测：期望手算/构造，含负面与边界。
运行：python3 -m unittest test_selfcheck_generators -v
"""
import json
import os
import tempfile
import unittest
from datetime import date, datetime, timedelta, timezone

import selfcheck_generators as g


def write(tmp, name, text):
    path = os.path.join(tmp, name)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    return path


class DepCooldown(unittest.TestCase):
    def test_counts_hand_computed(self):
        # today=2026-12-15：满14天可采用、未满待冷却、未知计待观察、
        # 安全修复带号例外可采用、缺号例外缺依据 -> pending 2/adopt 2/missing 1
        deps = [
            {"name": "a", "candidate_version": "1",
             "candidate_published_at": "2026-12-01"},   # 恰14天 -> 可采用
            {"name": "b", "candidate_version": "1",
             "candidate_published_at": "2026-12-02"},   # 13天 -> 待冷却
            {"name": "c", "candidate_version": "1",
             "candidate_published_at": None},           # 未知
            {"name": "d", "candidate_version": "1", "security_fix": True,
             "advisory_id": "CVE-2026-12345",
             "candidate_published_at": "2026-12-14"},   # 例外可采用
            {"name": "e", "candidate_version": "1", "security_fix": True,
             "candidate_published_at": "2026-12-14"},   # 例外缺依据
        ]
        with tempfile.TemporaryDirectory() as tmp:
            path = write(tmp, "deps.json", json.dumps({"dependencies": deps}))
            obj = g.gen_dep_cooldown(path, today=date(2026, 12, 15))
        self.assertEqual(obj["pendingCooldown"], 2)
        self.assertEqual(obj["adoptable"], 2)
        self.assertEqual(obj["exceptionMissingBasis"], 1)
        self.assertIn("checkedAt", obj)

    def test_missing_manifest_raises_not_fake_zero(self):
        with self.assertRaises(g.InputError):
            g.gen_dep_cooldown("/nonexistent/deps.json")


class ArchiveTrigger(unittest.TestCase):
    def _run(self, levels):
        with tempfile.TemporaryDirectory() as tmp:
            path = write(tmp, "h.jsonl", "\n".join(
                json.dumps({"level": lv, "seq": i})
                for i, lv in enumerate(levels)) + "\n")
            return g.gen_archive_trigger(path)

    def test_trigger_three_consecutive_warn(self):
        obj, code = self._run(["ok", "warn", "critical", "warn"])
        self.assertEqual(obj["decision"], "trigger")
        self.assertEqual(obj["consecutive_warn_or_above"], 3)
        self.assertEqual(obj["latest_level"], "warn")
        self.assertEqual(code, 1)

    def test_no_trigger_and_insufficient_and_unreadable(self):
        obj, code = self._run(["warn", "warn", "ok"])
        self.assertEqual((obj["decision"], obj["consecutive_warn_or_above"],
                          code), ("no-trigger", 0, 0))
        obj, _ = self._run(["warn", "warn"])
        self.assertEqual(obj["decision"], "insufficient-history")
        obj, code = g.gen_archive_trigger("/nonexistent/history.jsonl")
        self.assertEqual(obj["decision"], "unreadable-history")
        self.assertEqual(code, 1)
        self.assertEqual(obj["mode"], "live")


class SuiteDuration(unittest.TestCase):
    def test_median_pct_hand_computed(self):
        # prior [10,20,30,40] 中位 25，latest 50 -> pct +100% warning
        # 另一腿单样本 -> unknown，median null
        rows = [{"suite": "s1", "elapsed_seconds": v}
                for v in (10, 20, 30, 40, 50)]
        rows.append({"suite": "s2", "elapsed_seconds": 5})
        with tempfile.TemporaryDirectory() as tmp:
            path = write(tmp, "rs.jsonl",
                         "\n".join(json.dumps(r) for r in rows) + "\n坏行\n")
            obj = g.gen_suite_duration(path)
        s1 = next(s for s in obj["suites"] if s["suite"] == "s1")
        self.assertEqual((s1["latest"], s1["median"], s1["pct"],
                          s1["prior_samples"], s1["total_samples"],
                          s1["verdict"]), (50.0, 25.0, 100.0, 4, 5, "warning"))
        s2 = next(s for s in obj["suites"] if s["suite"] == "s2")
        self.assertEqual((s2["median"], s2["verdict"]), (None, "unknown"))
        self.assertEqual(obj["summary"]["bad_lines"], 1)
        self.assertEqual(obj["summary"]["warning_suites"], 1)

    def test_empty_raises(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = write(tmp, "rs.jsonl", "")
            with self.assertRaises(g.InputError):
                g.gen_suite_duration(path)


class ProbeSummary(unittest.TestCase):
    def test_p95_jitter_hand_computed_and_window(self):
        # 历史 19 个样本 10..190 步进10 + 本次探活 200 -> n=20
        # p95 最近秩 ceil(.95*20)=19 -> 190；中位 (100+110)/2=105
        # jitter = 190-105 = 85。窗口外样本 9999 不计。
        now = datetime(2026, 12, 15, tzinfo=timezone.utc)
        rows = [{"at": (now - timedelta(hours=1)).isoformat(),
                 "service": "ghostbus", "ms": v}
                for v in range(10, 200, 10)]
        rows.append({"at": (now - timedelta(hours=25)).isoformat(),
                     "service": "ghostbus", "ms": 9999})
        with tempfile.TemporaryDirectory() as tmp:
            path = write(tmp, "probe.jsonl",
                         "\n".join(json.dumps(r) for r in rows) + "\n")
            obj, code = g.gen_probe_summary(
                path, {"ghostbus": "http://stub/"},
                probe_fn=lambda url: {"ms": 200.0, "status": 200}, now=now)
            with open(path, encoding="utf-8") as f:
                appended = f.read().strip().splitlines()
        svc = obj["services"]["ghostbus"]
        self.assertEqual((svc["count"], svc["p95Ms"], svc["jitterMs"],
                          svc["insufficient"]), (20, 190.0, 85.0, False))
        self.assertEqual(code, 0)
        self.assertEqual(len(appended), len(rows) + 1)  # 本次样本已追加

    def test_insufficient_and_all_fail(self):
        now = datetime(2026, 12, 15, tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "probe.jsonl")
            obj, code = g.gen_probe_summary(
                path, {"ghostbus": "http://stub/"},
                probe_fn=lambda url: None, now=now)
        svc = obj["services"]["ghostbus"]
        self.assertEqual((svc["count"], svc["insufficient"]), (0, True))
        self.assertEqual(code, 1)


class AtomicWrite(unittest.TestCase):
    def test_overwrite_and_no_tmp_left(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = os.path.join(tmp, "x.json")
            g.atomic_write_json(out, {"a": 1})
            g.atomic_write_json(out, {"a": 2})
            with open(out, encoding="utf-8") as f:
                self.assertEqual(json.load(f), {"a": 2})
            self.assertEqual(os.listdir(tmp), ["x.json"])


if __name__ == "__main__":
    unittest.main()
