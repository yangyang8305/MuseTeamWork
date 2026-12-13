#!/usr/bin/env python3
"""claim_first_activity.py 测试（unittest，标准库）。

运行: python3 -m unittest discover -s tests -v
（在脚本所在目录下；或直接 python3 tests/test_claim_first_activity.py）
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(os.path.dirname(HERE), "claim_first_activity.py")
sys.path.insert(0, os.path.dirname(HERE))
import claim_first_activity as cfa  # noqa: E402


def ev(seq, type_, actor, at, summary, task_id=None):
    e = {"seq": seq, "type": type_, "actor": actor, "at": at,
         "summary": summary}
    if task_id is not None:
        e["taskId"] = task_id
    return e


def claim(seq, task, actor="worker-02", at="2026-12-13T00:00:00Z"):
    return ev(seq, "task.claim", actor, at,
              f"task #{task} claimed by {actor}")


def put(seq, task, actor="worker-02", at="2026-12-13T00:05:00Z"):
    return ev(seq, "file.put", actor, at,
              f"{actor} wrote task-{task}/report.md (10 chars)")


def run_cli(payload, extra=()):
    """payload 为对象则写 JSON，为字符串则原样写入；返回 (rc, stdout)。"""
    with tempfile.NamedTemporaryFile(
            "w", suffix=".json", delete=False, encoding="utf-8") as f:
        f.write(payload if isinstance(payload, str)
                else json.dumps(payload))
        path = f.name
    try:
        p = subprocess.run([sys.executable, SCRIPT, "--from-json", path,
                            *extra], capture_output=True, text=True)
        return p.returncode, p.stdout
    finally:
        os.unlink(path)


class IntervalJudgementTest(unittest.TestCase):
    def analyze(self, events, **kw):
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False, encoding="utf-8") as f:
            json.dump(events, f)
            path = f.name
        try:
            return cfa.analyze(cfa.load_events(path), **kw)
        finally:
            os.unlink(path)

    def test_interval_5_min_within_threshold(self):
        r = self.analyze([claim(1, 10),
                          put(2, 10, at="2026-12-13T00:05:00Z")])
        self.assertEqual(r["claims"][0]["interval_min"], 5.0)
        self.assertFalse(r["claims"][0]["over_threshold"])
        self.assertEqual(r["over_threshold"], [])

    def test_interval_15_min_boundary_not_over(self):
        # 恰等于阈值 15 不算超（严格大于才算）
        r = self.analyze([claim(1, 10),
                          put(2, 10, at="2026-12-13T00:15:00Z")])
        self.assertEqual(r["claims"][0]["interval_min"], 15.0)
        self.assertFalse(r["claims"][0]["over_threshold"])

    def test_interval_just_over_boundary(self):
        r = self.analyze([claim(1, 10),
                          put(2, 10, at="2026-12-13T00:15:01Z")])
        self.assertTrue(r["claims"][0]["over_threshold"])
        self.assertEqual(len(r["over_threshold"]), 1)

    def test_interval_30_min_over_threshold(self):
        r = self.analyze([claim(1, 10),
                          put(2, 10, at="2026-12-13T00:30:00Z")])
        self.assertEqual(r["claims"][0]["interval_min"], 30.0)
        self.assertTrue(r["claims"][0]["over_threshold"])

    def test_no_subsequent_activity_counted_separately(self):
        r = self.analyze([claim(1, 10), put(2, 99)])
        self.assertEqual(r["claims_total"], 1)
        self.assertEqual(r["with_activity"], 0)
        self.assertEqual(r["no_activity"], 1)
        self.assertIsNone(r["median_min"])
        self.assertIsNone(r["p95_min"])

    def test_out_of_order_events(self):
        events = [put(3, 10, at="2026-12-13T00:20:00Z"),
                  claim(1, 10),
                  put(2, 10, at="2026-12-13T00:05:00Z")]
        r = self.analyze(events)
        self.assertEqual(r["claims"][0]["interval_min"], 5.0)
        self.assertEqual(r["claims"][0]["first_activity_seq"], 2)

    def test_message_id_not_attributed(self):
        # message.send 的 (#1322) 是消息号，不是任务号
        msg = ev(2, "message.send", "worker-02", "2026-12-13T00:03:00Z",
                 "worker-02 -> chovy (#10)")
        r = self.analyze([claim(1, 10), msg])
        self.assertEqual(r["no_activity"], 1)

    def test_taskid_field_and_comment_attribution(self):
        comment = ev(2, "task.comment", "console",
                     "2026-12-13T00:04:00Z",
                     "console commented on task #10", task_id=10)
        r = self.analyze([claim(1, 10), comment])
        self.assertEqual(r["claims"][0]["interval_min"], 4.0)
        self.assertEqual(r["claims"][0]["first_activity_actor"], "console")

    def test_same_actor_flag(self):
        comment = ev(2, "task.comment", "console",
                     "2026-12-13T00:04:00Z",
                     "console commented on task #10", task_id=10)
        r = self.analyze([claim(1, 10), comment,
                          put(3, 10, at="2026-12-13T00:09:00Z")],
                         same_actor=True)
        self.assertEqual(r["claims"][0]["interval_min"], 9.0)

    def test_median_and_p95(self):
        events = []
        seq = 0
        for i, mins in enumerate([1, 2, 3, 4, 100]):
            seq += 1
            events.append(claim(seq, 10 + i))
            seq += 1
            events.append(put(seq, 10 + i,
                              at=f"2026-12-13T{mins // 60:02d}:"
                                 f"{mins % 60:02d}:00Z"))
        r = self.analyze(events)
        self.assertEqual(r["with_activity"], 5)
        self.assertEqual(r["median_min"], 3.0)
        self.assertEqual(r["p95_min"], 100.0)  # 最近秩 ceil(0.95*5)=5


class CliTest(unittest.TestCase):
    def test_events_object_form_and_json_output(self):
        payload = {"events": [claim(1, 10), put(2, 10)], "headSeq": 2}
        rc, out = run_cli(payload, ["--json"])
        self.assertEqual(rc, 0)
        r = json.loads(out)
        self.assertEqual(r["claims_total"], 1)
        self.assertEqual(r["median_min"], 5.0)

    def test_array_form_text_output(self):
        rc, out = run_cli([claim(1, 10), put(2, 10)])
        self.assertEqual(rc, 0)
        self.assertIn("领取总数: 1", out)

    def test_bad_json_exit_2(self):
        rc, _ = run_cli("{not json")
        self.assertEqual(rc, 2)

    def test_bad_shape_exit_2(self):
        rc, _ = run_cli({"nope": []})
        self.assertEqual(rc, 2)
        rc, _ = run_cli([{"type": "task.claim"}])  # 缺 at
        self.assertEqual(rc, 2)

    def test_missing_file_exit_2(self):
        p = subprocess.run([sys.executable, SCRIPT, "--from-json",
                            "/nonexistent/events.json"],
                           capture_output=True, text=True)
        self.assertEqual(p.returncode, 2)


if __name__ == "__main__":
    unittest.main()
