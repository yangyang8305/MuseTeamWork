#!/usr/bin/env python3
"""Tests for reassign_chain_report.py (stdlib unittest only).

Run: python3 -m unittest discover -s tests -v   (from the task-1105 dir)
or:  python3 tests/test_reassign_chain_report.py
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(os.path.dirname(HERE), "reassign_chain_report.py")


def entry(task_id, new_id, frm="worker-01", to="worker-02",
          outcome="reassigned"):
    return {
        "at": "2026-12-13T00:00:00.000Z",
        "taskId": task_id,
        "from": frm,
        "to": to if new_id is not None else None,
        "newTaskId": new_id,
        "reason": "test",
        "condition": "task-stuck",
        "outcome": outcome,
        "count": 1,
    }


def task(tid, status, assignee="worker-02"):
    return {"id": tid, "status": status, "assignee": assignee,
            "title": "t%d" % tid}


class ReassignChainReportTest(unittest.TestCase):
    def run_cli(self, history, tasks, extra=()):
        with tempfile.TemporaryDirectory() as d:
            hp = os.path.join(d, "history.json")
            tp = os.path.join(d, "tasks.json")
            with open(hp, "w", encoding="utf-8") as f:
                json.dump(history, f)
            with open(tp, "w", encoding="utf-8") as f:
                json.dump(tasks, f)
            return subprocess.run(
                [sys.executable, SCRIPT, "--history", hp, "--tasks", tp]
                + list(extra),
                capture_output=True, text=True)

    def run_json(self, history, tasks):
        proc = self.run_cli(history, tasks, extra=("--json",))
        self.assertEqual(proc.returncode, 0, proc.stderr)
        return json.loads(proc.stdout)

    def test_two_segment_chain_links_and_finishes(self):
        # 两段改派 A->B->C：串成一条链，链长 3、2 段，末端 done 即完成。
        history = {"enabled": True, "mtime": "x", "history": [
            entry(10, 11, to="worker-02"),
            entry(11, 12, frm="worker-02", to="worker-01"),
        ]}
        tasks = [task(10, "cancelled"), task(11, "cancelled"),
                 task(12, "done", assignee="worker-01")]
        r = self.run_json(history, tasks)
        self.assertEqual(r["chain_count"], 1)
        chain = r["chains"][0]
        self.assertEqual(chain["task_ids"], [10, 11, 12])
        self.assertEqual(chain["chain_length"], 3)
        self.assertEqual(chain["hops"], 2)
        self.assertEqual(chain["terminal_task_id"], 12)
        self.assertEqual(chain["terminal_status"], "done")
        self.assertEqual(chain["terminal_assignee"], "worker-01")
        self.assertTrue(chain["finished"])
        self.assertEqual(len(r["multi_hop_chains"]), 1)
        self.assertEqual(r["unfinished_chains"], [])

    def test_single_edge_chain_unfinished_when_terminal_cancelled(self):
        history = {"history": [entry(20, 21)]}
        tasks = [task(20, "cancelled"), task(21, "cancelled")]
        r = self.run_json(history, tasks)
        self.assertEqual(r["chain_count"], 1)
        self.assertEqual(r["chains"][0]["chain_length"], 2)
        self.assertEqual(r["chains"][0]["hops"], 1)
        self.assertEqual(len(r["long_chains"]), 1)
        self.assertEqual(len(r["unfinished_chains"]), 1)
        self.assertEqual(r["unfinished_chains"][0]["terminal_status"],
                         "cancelled")

    def test_non_edge_outcomes_do_not_form_chains(self):
        history = {"history": [
            entry(30, 31),
            entry(32, None, outcome="alert-only"),
            entry(33, None, outcome="deferred"),
            entry(34, None, outcome="failed"),
        ]}
        tasks = [task(30, "cancelled"), task(31, "done"),
                 task(32, "done"), task(33, "done"), task(34, "cancelled")]
        r = self.run_json(history, tasks)
        self.assertEqual(r["history_entries"], 4)
        self.assertEqual(r["edge_count"], 1)
        self.assertEqual(r["non_edge_entries"], 3)
        self.assertEqual(r["chain_count"], 1)
        self.assertEqual(r["outcome_counts"],
                         {"alert-only": 1, "deferred": 1, "failed": 1,
                          "reassigned": 1})

    def test_length_distribution_across_chains(self):
        history = {"history": [
            entry(40, 41), entry(41, 42),   # 长 3
            entry(50, 51),                  # 长 2
            entry(60, 61),                  # 长 2
        ]}
        tasks = [task(i, "done") for i in (40, 41, 42, 50, 51, 60, 61)]
        r = self.run_json(history, tasks)
        self.assertEqual(r["chain_count"], 3)
        self.assertEqual(r["chain_length_distribution"], {"2": 2, "3": 1})
        self.assertEqual(r["hops_distribution"], {"1": 2, "2": 1})

    def test_unfinished_only_non_done_terminals(self):
        history = {"history": [entry(70, 71), entry(72, 73), entry(74, 75)]}
        tasks = [task(70, "cancelled"), task(71, "done"),
                 task(72, "cancelled"), task(73, "queued"),
                 task(74, "cancelled"), task(75, "claimed")]
        r = self.run_json(history, tasks)
        unfinished = [c["terminal_task_id"] for c in r["unfinished_chains"]]
        self.assertEqual(unfinished, [73, 75])

    def test_missing_terminal_in_export_is_unfinished_unknown(self):
        history = {"history": [entry(80, 81, to="worker-01")]}
        tasks = [task(80, "cancelled")]
        r = self.run_json(history, tasks)
        chain = r["chains"][0]
        self.assertIsNone(chain["terminal_status"])
        self.assertEqual(chain["terminal_assignee"], "worker-01")
        self.assertFalse(chain["finished"])
        self.assertEqual(r["missing_task_ids"], [81])

    def test_duplicate_identical_edge_deduped(self):
        history = {"history": [entry(90, 91), entry(90, 91)]}
        tasks = [task(90, "cancelled"), task(91, "done")]
        r = self.run_json(history, tasks)
        self.assertEqual(r["edge_count"], 1)
        self.assertEqual(r["duplicate_edges"], 1)
        self.assertEqual(r["chain_count"], 1)

    def test_branching_is_bad_input_exit_2(self):
        history = {"history": [entry(100, 101), entry(100, 102)]}
        tasks = [task(i, "done") for i in (100, 101, 102)]
        proc = self.run_cli(history, tasks)
        self.assertEqual(proc.returncode, 2)
        self.assertIn("error", proc.stderr)

    def test_cycle_is_bad_input_exit_2(self):
        history = {"history": [entry(110, 111), entry(111, 110)]}
        tasks = [task(110, "cancelled"), task(111, "cancelled")]
        proc = self.run_cli(history, tasks)
        self.assertEqual(proc.returncode, 2)

    def test_missing_task_id_field_exit_2(self):
        bad = entry(120, 121)
        del bad["taskId"]
        proc = self.run_cli({"history": [bad]}, [task(120, "done")])
        self.assertEqual(proc.returncode, 2)

    def test_bad_json_and_missing_file_exit_2(self):
        with tempfile.TemporaryDirectory() as d:
            hp = os.path.join(d, "history.json")
            tp = os.path.join(d, "tasks.json")
            with open(hp, "w") as f:
                f.write("{not json")
            with open(tp, "w") as f:
                json.dump([], f)
            proc = subprocess.run(
                [sys.executable, SCRIPT, "--history", hp, "--tasks", tp],
                capture_output=True, text=True)
            self.assertEqual(proc.returncode, 2)
            proc = subprocess.run(
                [sys.executable, SCRIPT, "--history",
                 os.path.join(d, "nope.json"), "--tasks", tp],
                capture_output=True, text=True)
            self.assertEqual(proc.returncode, 2)

    def test_text_output_mentions_counts_and_unfinished(self):
        history = {"history": [entry(130, 131), entry(131, 132)]}
        tasks = [task(130, "cancelled"), task(131, "cancelled"),
                 task(132, "cancelled")]
        proc = self.run_cli(history, tasks)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("链总数: 1", proc.stdout)
        self.assertIn("#130 -> #131 -> #132", proc.stdout)
        self.assertIn("最终仍未完成", proc.stdout)


if __name__ == "__main__":
    unittest.main()
