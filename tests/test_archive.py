#!/usr/bin/env python3
"""tests/test_archive.py - archive 模块合并测试（任务 #1704）。

按 #1680 test consolidation 合并计划第一批三件组：共享区 tests/ 中
archive 相关 3 件（test_archive_cold_data.py / test_archive_apply.py /
test_archive_trigger_893.py）合并为一个模块文件候选，只出候选、
不删原件、不合入。原文件名作节名保追溯；断言原文不改语义，
同名而定义不同的辅助函数（make_task / make_event，cold 节与
apply 节参数不同）按节加后缀隔离（_cold / _apply），其余同名
且定义逐字相同的辅助（iso / days_ago / make_message / load_json /
base_state）与常量（HERE / SCRIPT / NOW）只留一份；被测件加载器
合并为一份 _load_module（原 cold/apply 两节 _load_module 逐字相同，
trigger 节原用 sys.path 插入后 import archive_trigger_check，
合并版改走同一加载器按路径加载，加载对象与断言语义不变）。

分组（编码纪律卡第十二章单体/结合/系统）：
- 单体组：cold 节 DryRunTests（acd.analyse 纯判定）与 trigger 节
  ArchiveTriggerTest（atc.main 进程内判定 + tempfile 历史文件）。
- 结合组：cold 节 ExportTests 与 apply 节 ApplyTests / MigrateTests
  （子进程 CLI + tempfile 真写导出/备份/迁移文件，不连现网）。
- 系统组：apply 节 EndToEndTests（export->apply->rollback CLI
  全周期，仍为 tempfile 模拟布局，非现网真链路，明说）。

检查项对账：合并前 3 件共 51 例（16+19+16）、断言调用 206 处
（58+114+34，AST 静态计数）；合并后同为 51 例、206 处
（报告附本轮实测）。

运行（在 archive-cold-data.py 与 archive_trigger_check.py 所在
目录下，测试文件置于 tests/）：
  python3 -m unittest discover -s tests -v
或 python3 tests/test_archive.py
"""
import base64
import hashlib
import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, os.pardir, "archive-cold-data.py")
NOW = datetime(2026, 12, 8, 3, 0, 0, tzinfo=timezone.utc)
NOW_ISO = "2026-12-08T03:00:00Z"
THRESHOLD = 102400  # default migrate threshold (100 KiB)


def _load_module(module_name, filename):
    """共用加载器一份：按仓库布局（tests/ 上一级）加载被测件。"""
    path = os.path.join(HERE, os.pardir, filename)
    spec = importlib.util.spec_from_file_location(
        module_name, os.path.abspath(path))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


acd = _load_module("archive_cold_data", "archive-cold-data.py")
atc = _load_module("archive_trigger_check", "archive_trigger_check.py")


# 共用辅助（cold/apply 两节定义逐字相同，只留一份）

def iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%S.") + "%03dZ" % (dt.microsecond // 1000)


def days_ago(n, **kw):
    return NOW - timedelta(days=n, **kw)


def make_message(msg_id, created_days_ago=40):
    return {"id": msg_id, "from": "worker-02", "to": "chovy",
            "channel": "general", "body": "m%d" % msg_id, "threadId": None,
            "createdAt": iso(days_ago(created_days_ago)), "readBy": ["chovy"]}


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def base_state():
    return {"workspace": {"id": "default", "name": "GhostBus Workspace",
                          "createdAt": "2026-11-29T13:16:18.952Z"},
            "seq": 0, "msgSeq": 0, "taskSeq": 0, "agents": [],
            "messages": [], "tasks": [], "files": {}, "context": None,
            "events": []}


# cold 节专属辅助（同名定义不同，按节后缀隔离）

def make_task_cold(task_id, status="done", finished_days_ago=40,
              created_days_ago=None, updated_days_ago=None,
              with_history=True):
    created = days_ago(created_days_ago if created_days_ago is not None
                       else finished_days_ago + 2)
    finished = days_ago(finished_days_ago)
    updated = days_ago(updated_days_ago if updated_days_ago is not None
                       else finished_days_ago)
    t = {"id": task_id, "title": "t%d" % task_id, "body": "b",
         "from": "chovy", "assignee": "worker-02", "priority": "normal",
         "status": status, "needsApproval": False, "approvedBy": None,
         "claimedBy": "worker-02", "claimExpiresAt": None,
         "result": "r" if status == "done" else None,
         "comments": [], "blockedBy": [],
         "createdAt": iso(created), "updatedAt": iso(updated)}
    if with_history:
        t["history"] = [
            {"at": iso(created), "by": "chovy", "action": "created"},
            {"at": iso(finished), "by": "worker-02",
             "action": "completed" if status == "done" else "cancelled"},
        ]
    return t


def make_event_cold(seq, at_days_ago=None, **extra):
    ev = {"seq": seq, "type": "task.create", "actor": "chovy",
          "summary": "e%d" % seq}
    if at_days_ago is not None:
        ev["at"] = iso(days_ago(at_days_ago))
    ev.update(extra)
    return ev


# apply 节专属辅助（同名定义不同，按节后缀隔离）

def make_task_apply(task_id, status="done", finished_days_ago=40):
    finished = days_ago(finished_days_ago)
    created = days_ago(finished_days_ago + 2)
    return {"id": task_id, "title": "t%d" % task_id, "body": "b",
            "from": "chovy", "assignee": "worker-02", "priority": "normal",
            "status": status, "needsApproval": False, "approvedBy": None,
            "claimedBy": "worker-02", "claimExpiresAt": None,
            "result": "r" if status == "done" else None,
            "comments": [], "blockedBy": [],
            "createdAt": iso(created), "updatedAt": iso(finished),
            "history": [
                {"at": iso(created), "by": "chovy", "action": "created"},
                {"at": iso(finished), "by": "worker-02",
                 "action": "completed" if status == "done" else "cancelled"},
            ]}


def make_event_apply(seq, at_days_ago=40):
    return {"seq": seq, "type": "task.create", "actor": "chovy",
            "at": iso(days_ago(at_days_ago)), "summary": "e%d" % seq}


def make_b64_file(path, raw_bytes, age_days=40):
    """A files[] entry whose text is a base64 blob of raw_bytes bytes."""
    return path, {"text": base64.b64encode(raw_bytes).decode(),
                  "updatedBy": "worker-02",
                  "updatedAt": iso(days_ago(age_days)), "history": []}


def make_text_file(path, text, age_days=40):
    return path, {"text": text, "updatedBy": "worker-02",
                  "updatedAt": iso(days_ago(age_days)), "history": []}


def fixture_state():
    """State with old + young tasks/messages, one old event, and files
    including two large base64 screenshots (>100KB text) and one small
    text file."""
    st = base_state()
    st["tasks"] = [make_task_apply(1, finished_days_ago=40),
                   make_task_apply(2, finished_days_ago=50),
                   make_task_apply(3, finished_days_ago=5),
                   make_task_apply(4, status="queued", finished_days_ago=60)]
    st["messages"] = [make_message(1, 40), make_message(2, 50),
                      make_message(3, 5)]
    st["events"] = [make_event_apply(1, 40), make_event_apply(2, 5)]
    big1 = bytes(range(256)) * 600          # 153600 raw -> ~204800 b64
    big2 = b"A" * 120000                    # 120000 raw -> 160000 b64
    files = dict([make_b64_file("reviews/shot_a.jpg.b64", big1),
                  make_b64_file("reviews/shot_b.jpg.b64", big2),
                  make_text_file("task-001/note.txt", "small note")])
    st["files"] = files
    return st


# trigger 节专属辅助

def entry(level, total=100, seq=1000):
    return {"level": level, "seq": seq,
            "tasks": {"queued": 0, "claimed": 0, "done": total,
                      "cancelled": 0, "total": total}}


# =====================================================================
# 单体组（unit）：纯判定逻辑，不连现网。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_archive_cold_data.py（DryRunTests 部分）
# acd.analyse 年龄分档判定；原文件头注：events 时间只看 at、任务终态年龄看 history 完成/取消条目不看 updatedAt、消息年龄看 createdAt、工具不写源文件。
# ---------------------------------------------------------------------

class DryRunTests(unittest.TestCase):
    def test_dry_run_bucket_counts(self):
        """Bucket counts + bytes per section and age band are correct."""
        st = base_state()
        st["tasks"] = [make_task_cold(1, finished_days_ago=2),
                       make_task_cold(2, finished_days_ago=10),
                       make_task_cold(3, finished_days_ago=40),
                       make_task_cold(4, finished_days_ago=100)]
        st["messages"] = [make_message(1, 2), make_message(2, 10),
                          make_message(3, 40), make_message(4, 100)]
        rep = acd.analyse(st, NOW, 30)
        tb = rep["sections"]["tasks"]["buckets"]
        self.assertEqual(tb["0-6d"]["count"], 1)
        self.assertEqual(tb["7-29d"]["count"], 1)
        self.assertEqual(tb["30-89d"]["count"], 1)
        self.assertEqual(tb["90d+"]["count"], 1)
        self.assertEqual(tb["unknown"]["count"], 0)
        mb = rep["sections"]["messages"]["buckets"]
        self.assertEqual([mb[k]["count"] for k in
                          ("0-6d", "7-29d", "30-89d", "90d+")],
                         [1, 1, 1, 1])
        self.assertEqual(rep["sections"]["tasks"]["total"], 4)
        self.assertEqual(rep["sections"]["messages"]["total"], 4)
        # Bucket byte totals add up to the section byte total.
        self.assertEqual(sum(b["bytes"] for b in tb.values()),
                         rep["sections"]["tasks"]["bytes"])

    def test_events_use_at_field(self):
        """Events are bucketed by `at` only: #559 lesson. A `timestamp`
        or `createdAt` field must NOT be treated as the event time."""
        st = base_state()
        st["events"] = [
            make_event_cold(1, at_days_ago=40),                       # 30-89d
            make_event_cold(2, at_days_ago=2),                        # 0-6d
            make_event_cold(3, timestamp=iso(days_ago(40))),          # unknown
            make_event_cold(4, createdAt=iso(days_ago(40))),          # unknown
            {"seq": 5, "type": "x", "actor": "chovy", "summary": "no time"},
        ]
        rep = acd.analyse(st, NOW, 30)
        eb = rep["sections"]["events"]["buckets"]
        self.assertEqual(eb["30-89d"]["count"], 1)
        self.assertEqual(eb["0-6d"]["count"], 1)
        self.assertEqual(eb["unknown"]["count"], 3)
        self.assertEqual(rep["sections"]["events"]["archivable"]["count"], 0)

    def test_non_terminal_tasks_never_archived(self):
        st = base_state()
        st["tasks"] = [make_task_cold(1, status="queued", finished_days_ago=60),
                       make_task_cold(2, status="claimed", finished_days_ago=60),
                       make_task_cold(3, status="needs-approval", finished_days_ago=60),
                       make_task_cold(4, status="done", finished_days_ago=60)]
        rep = acd.analyse(st, NOW, 30)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [4])

    def test_young_done_tasks_not_archived(self):
        st = base_state()
        st["tasks"] = [make_task_cold(1, finished_days_ago=5),
                       make_task_cold(2, finished_days_ago=29)]
        rep = acd.analyse(st, NOW, 30)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["count"], 0)

    def test_cancelled_tasks_archivable(self):
        st = base_state()
        st["tasks"] = [make_task_cold(1, status="cancelled", finished_days_ago=40)]
        rep = acd.analyse(st, NOW, 30)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])

    def test_boundary_exactly_n_days(self):
        st = base_state()
        st["tasks"] = [
            make_task_cold(1, finished_days_ago=30),              # exactly 30d
            make_task_cold(2, finished_days_ago=29, ),            # 29d
        ]
        # 29d 23h 59m: just under the threshold.
        t3 = make_task_cold(3, finished_days_ago=30)
        t3["history"][1]["at"] = iso(days_ago(29, hours=23, minutes=59))
        t3["updatedAt"] = iso(days_ago(29, hours=23, minutes=59))
        st["tasks"].append(t3)
        rep = acd.analyse(st, NOW, 30)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])

    def test_task_age_uses_completed_history_not_updated_at(self):
        """A done task completed 45d ago but commented 1d ago (fresh
        updatedAt) is still archivable: age comes from history."""
        st = base_state()
        t = make_task_cold(1, finished_days_ago=45, updated_days_ago=1)
        t["history"].append({"at": iso(days_ago(1)), "by": "console",
                             "action": "commented"})
        st["tasks"] = [t]
        rep = acd.analyse(st, NOW, 30)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])

    def test_unknown_age_never_archived(self):
        st = base_state()
        st["tasks"] = [{"id": 1, "title": "no stamps", "status": "done"},
                       make_task_cold(2, finished_days_ago=40)]
        rep = acd.analyse(st, NOW, 30)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [2])
        self.assertEqual(rep["sections"]["tasks"]["buckets"]["unknown"]["count"], 1)

    def test_damaged_records_tolerated(self):
        """Missing sections, bad timestamps, non-dict records and a
        missing history must not raise; they land in 'unknown'."""
        st = {"tasks": [make_task_cold(1, finished_days_ago=40),
                        {"id": 2, "status": "done", "createdAt": "junk",
                         "updatedAt": "junk", "history": []},
                        "not-a-dict",
                        {"id": 4, "status": "done"}],  # no timestamps at all
              "messages": "not-a-list",
              "events": None}
        rep = acd.analyse(st, NOW, 30)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])
        self.assertEqual(rep["sections"]["tasks"]["buckets"]["unknown"]["count"], 3)
        self.assertEqual(rep["sections"]["messages"]["total"], 0)
        self.assertEqual(rep["sections"]["events"]["total"], 0)
        self.assertEqual(rep["sections"]["files"]["total"], 0)
        self.assertGreater(rep["warningCount"], 0)

    def test_custom_days_threshold(self):
        st = base_state()
        st["tasks"] = [make_task_cold(1, finished_days_ago=10),
                       make_task_cold(2, finished_days_ago=40)]
        rep = acd.analyse(st, NOW, 7)
        self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1, 2])

# ---------------------------------------------------------------------
# 节：test_archive_trigger_893.py
# archive_trigger_check.py（#893）触发判定；tempfile 历史文件，无现网数据。
# ---------------------------------------------------------------------

class ArchiveTriggerTest(unittest.TestCase):
    def run_hist(self, lines, extra=()):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "hist.jsonl")
            with open(path, "w", encoding="utf-8") as f:
                for ln in lines:
                    f.write((ln if isinstance(ln, str)
                             else json.dumps(ln)) + "\n")
            out, err = io.StringIO(), io.StringIO()
            code = atc.main(["--history", path] + list(extra),
                            stdout=out, stderr=err, env={})
            return code, json.loads(out.getvalue().strip()), err.getvalue()

    def test_01_three_consecutive_warn_triggers(self):
        code, r, _ = self.run_hist([entry("warn")] * 3)
        self.assertEqual((code, r["decision"]), (10, "trigger"))
        self.assertEqual(r["consecutive_warn_or_above"], 3)

    def test_02_two_warn_one_ok_no_trigger(self):
        code, r, _ = self.run_hist([entry("warn"), entry("warn"), entry("ok")])
        self.assertEqual((code, r["decision"]), (0, "no-trigger"))
        self.assertEqual(r["consecutive_warn_or_above"], 0)

    def test_03_warn_ok_warn_warn_no_trigger(self):
        code, r, _ = self.run_hist(
            [entry("warn"), entry("ok"), entry("warn"), entry("warn")])
        self.assertEqual((code, r["decision"]), (0, "no-trigger"))
        self.assertEqual(r["consecutive_warn_or_above"], 2)

    def test_04_single_critical_triggers_immediately(self):
        code, r, _ = self.run_hist([entry("critical")])
        self.assertEqual((code, r["decision"]), (10, "trigger"))
        self.assertEqual(r["latest_level"], "critical")

    def test_05_critical_after_ok_triggers(self):
        code, r, _ = self.run_hist([entry("ok"), entry("ok"), entry("critical")])
        self.assertEqual((code, r["decision"]), (10, "trigger"))

    def test_06_insufficient_history(self):
        code, r, _ = self.run_hist([entry("warn"), entry("warn")])
        self.assertEqual((code, r["decision"]), (11, "insufficient-history"))

    def test_07_empty_history_insufficient(self):
        code, r, _ = self.run_hist([])
        self.assertEqual((code, r["decision"]), (11, "insufficient-history"))
        self.assertIsNone(r["latest_level"])

    def test_08_missing_history_file_exit12(self):
        out, err = io.StringIO(), io.StringIO()
        code = atc.main(["--history", "/nonexistent-dir-893/hist.jsonl"],
                        stdout=out, stderr=err, env={})
        r = json.loads(out.getvalue().strip())
        self.assertEqual(code, 12)
        self.assertEqual(r["decision"], "unreadable-history")

    def test_09_bad_json_lines_skipped_and_counted(self):
        code, r, _ = self.run_hist(
            ["not json{", entry("warn"), '{"level":"bogus"}',
             entry("warn"), "", entry("warn")])
        self.assertEqual((code, r["decision"]), (10, "trigger"))
        self.assertEqual(r["bad_lines"], 2)
        self.assertEqual(r["history_entries"], 3)

    def test_10_consecutive_n_configurable(self):
        code, r, _ = self.run_hist([entry("warn")] * 2,
                                   extra=["--consecutive", "2"])
        self.assertEqual((code, r["decision"]), (10, "trigger"))
        self.assertEqual(r["required_consecutive"], 2)
        code, r, _ = self.run_hist([entry("warn")] * 3,
                                   extra=["--consecutive", "5"])
        self.assertEqual((code, r["decision"]), (11, "insufficient-history"))

    def test_11_exit_codes_four_kinds(self):
        self.assertEqual(self.run_hist([entry("ok")] * 3)[0], 0)
        self.assertEqual(self.run_hist([entry("warn")] * 3)[0], 10)
        self.assertEqual(self.run_hist([entry("ok")])[0], 11)
        out = io.StringIO()
        self.assertEqual(atc.main(["--history", "/nope-893.jsonl"],
                                  stdout=out, stderr=io.StringIO(), env={}), 12)

    def test_12_apply_refused_exit13(self):
        code, r, err = self.run_hist([entry("critical")], extra=["--apply"])
        self.assertEqual(code, 13)
        self.assertEqual(r["decision"], "refused")
        self.assertIn("--apply", err)

    def test_13_output_json_fields_complete(self):
        code, r, _ = self.run_hist(
            [entry("ok", 10, 100), entry("warn", 20, 200),
             entry("warn", 30, 300), entry("warn", 40, 400)])
        for field in ("decision", "reason", "consecutive_warn_or_above",
                      "required_consecutive", "latest_level", "tasks",
                      "tasks_detail", "seq", "history_entries",
                      "bad_lines", "mode"):
            self.assertIn(field, r)
        self.assertEqual((r["tasks"], r["seq"], r["latest_level"]),
                         (40, 400, "warn"))
        self.assertEqual(r["mode"], "dry-run")

    def test_14_current_report_merged_as_latest(self):
        with tempfile.TemporaryDirectory() as d:
            hist = os.path.join(d, "h.jsonl")
            cur = os.path.join(d, "cur.json")
            with open(hist, "w") as f:
                f.write(json.dumps(entry("warn")) + "\n")
                f.write(json.dumps(entry("warn")) + "\n")
            with open(cur, "w") as f:
                json.dump(entry("warn", 99, 999), f)
            out = io.StringIO()
            code = atc.main(["--history", hist, "--current-report", cur],
                            stdout=out, stderr=io.StringIO(), env={})
            r = json.loads(out.getvalue().strip())
            self.assertEqual((code, r["decision"]), (10, "trigger"))
            self.assertEqual((r["tasks"], r["seq"]), (99, 999))

    def test_15_invalid_consecutive_refused(self):
        code, r, _ = self.run_hist([entry("warn")] * 3,
                                   extra=["--consecutive", "0"])
        self.assertEqual(code, 13)

    def test_16_dry_run_explicit_ok(self):
        code, r, _ = self.run_hist([entry("ok")] * 3, extra=["--dry-run"])
        self.assertEqual((code, r["decision"]), (0, "no-trigger"))

# =====================================================================
# 结合组（integration）：子进程 CLI + tempfile 真写文件。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_archive_cold_data.py（ExportTests 部分）
# --export 月度分片/manifest/拒绝覆盖与 --dry-run 不写文件。
# ---------------------------------------------------------------------

class ExportTests(unittest.TestCase):
    def _write_state(self, tmp, state):
        p = os.path.join(tmp, "ghostbus-data.json")
        with open(p, "w", encoding="utf-8") as f:
            json.dump(state, f, ensure_ascii=False)
        return p

    def _run_cli(self, *argv):
        return subprocess.run([sys.executable, os.path.abspath(SCRIPT),
                               *argv], capture_output=True, text=True)

    def test_export_monthly_sharding(self):
        """Archivable records land in per-month files named
        ghostbus-archive-YYYY-MM.json, keyed by completion/creation month."""
        st = base_state()
        # Completed Oct 2026 (40-60d before Dec 8) and Nov 2026 (30-38d).
        st["tasks"] = [make_task_cold(1, finished_days_ago=55),
                       make_task_cold(2, finished_days_ago=35)]
        st["messages"] = [make_message(1, 50), make_message(2, 32)]
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = os.path.join(tmp, "out")
            r = self._run_cli("--input", src, "--export", "--out-dir", out,
                              "--now", "2026-12-08T03:00:00Z")
            self.assertEqual(r.returncode, 0, r.stderr)
            names = sorted(os.listdir(out))
            self.assertEqual(names, ["ghostbus-archive-2026-10.json",
                                     "ghostbus-archive-2026-11.json",
                                     "ghostbus-archive-manifest.json"])
            oct_doc = load_json(os.path.join(
                out, "ghostbus-archive-2026-10.json"))
            self.assertEqual([t["id"] for t in oct_doc["tasks"]], [1])
            self.assertEqual([m["id"] for m in oct_doc["messages"]], [1])
            self.assertEqual(oct_doc["month"], "2026-10")
            nov_doc = load_json(os.path.join(
                out, "ghostbus-archive-2026-11.json"))
            self.assertEqual([t["id"] for t in nov_doc["tasks"]], [2])
            self.assertEqual([m["id"] for m in nov_doc["messages"]], [2])

    def test_manifest_ids_and_sha256_verifiable(self):
        st = base_state()
        st["tasks"] = [make_task_cold(1, finished_days_ago=40)]
        st["messages"] = [make_message(1, 40)]
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = os.path.join(tmp, "out")
            r = self._run_cli("--input", src, "--export", "--out-dir", out,
                              "--now", "2026-12-08T03:00:00Z")
            self.assertEqual(r.returncode, 0, r.stderr)
            man = load_json(os.path.join(
                out, "ghostbus-archive-manifest.json"))
            self.assertEqual(man["totals"], {"tasks": 1, "messages": 1,
                                             "entries": 2, "bytes": man["totals"]["bytes"]})
            entry = man["archives"][0]
            self.assertEqual(entry["tasks"]["ids"], [1])
            self.assertEqual(entry["messages"]["ids"], [1])
            self.assertEqual(len(entry["sha256"]), 64)
            ok, detail = acd.verify_export(out)
            self.assertTrue(ok, detail)
            # Tamper with an archive: verification must fail.
            p = os.path.join(out, entry["file"])
            with open(p, "a", encoding="utf-8") as f:
                f.write(" ")
            ok, detail = acd.verify_export(out)
            self.assertFalse(ok)
            self.assertIn("sha256 mismatch", detail["archives"][0]["problems"])

    def test_export_leaves_source_unchanged(self):
        st = base_state()
        st["tasks"] = [make_task_cold(1, finished_days_ago=40)]
        st["messages"] = [make_message(1, 40)]
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            before = acd.sha256_file(src)
            out = os.path.join(tmp, "out")
            r = self._run_cli("--input", src, "--export", "--out-dir", out,
                              "--now", "2026-12-08T03:00:00Z")
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(acd.sha256_file(src), before)
            man = load_json(os.path.join(
                out, "ghostbus-archive-manifest.json"))
            self.assertEqual(man["sourceSha256"], before)
            self.assertEqual(man["sourceSha256After"], before)
            self.assertTrue(man["sourceUnchanged"])

    def test_export_archives_only_tasks_and_messages(self):
        """Old events and files are never written into archive files."""
        st = base_state()
        st["tasks"] = [make_task_cold(1, finished_days_ago=40)]
        st["messages"] = [make_message(1, 40)]
        st["events"] = [make_event_cold(1, at_days_ago=50)]
        st["files"] = {"reviews/a.jpg.b64": {"text": "AAAA", "updatedBy": "x",
                                             "updatedAt": iso(days_ago(50)),
                                             "history": []}}
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = os.path.join(tmp, "out")
            r = self._run_cli("--input", src, "--export", "--out-dir", out,
                              "--now", "2026-12-08T03:00:00Z")
            self.assertEqual(r.returncode, 0, r.stderr)
            for name in os.listdir(out):
                if name.startswith("ghostbus-archive-2026"):
                    doc = load_json(os.path.join(out, name))
                    self.assertNotIn("events", doc)
                    self.assertNotIn("files", doc)
                    self.assertEqual(set(doc["tasks"][0].keys()) >= {"id", "status"}, True)

    def test_export_refuses_overwrite_without_force(self):
        st = base_state()
        st["tasks"] = [make_task_cold(1, finished_days_ago=40)]
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = os.path.join(tmp, "out")
            args = ["--input", src, "--export", "--out-dir", out,
                    "--now", "2026-12-08T03:00:00Z"]
            self.assertEqual(self._run_cli(*args).returncode, 0)
            snap = {n: acd.sha256_file(os.path.join(out, n))
                    for n in os.listdir(out)}
            r = self._run_cli(*args)
            self.assertNotEqual(r.returncode, 0)
            self.assertEqual({n: acd.sha256_file(os.path.join(out, n))
                              for n in os.listdir(out)}, snap)
            r = self._run_cli(*args, "--force")
            self.assertEqual(r.returncode, 0, r.stderr)

    def test_dry_run_writes_no_files(self):
        st = base_state()
        st["tasks"] = [make_task_cold(1, finished_days_ago=40)]
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)

            def snapshot():
                out = {}
                for root, _dirs, names in os.walk(tmp):
                    for n in names:
                        p = os.path.join(root, n)
                        out[os.path.relpath(p, tmp)] = acd.sha256_file(p)
                return out

            before = snapshot()
            r = self._run_cli("--input", src, "--dry-run",
                              "--now", "2026-12-08T03:00:00Z")
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(snapshot(), before)
            rep = json.loads(r.stdout)
            self.assertEqual(rep["sections"]["tasks"]["archivable"]["ids"], [1])

# ---------------------------------------------------------------------
# 节：test_archive_apply.py（ApplyTests / MigrateTests 部分）
# #637 扩展：--apply 只删 manifest 记录（备份+后检）、--rollback 字节级恢复、--migrate 大 files[] 文本外置 sidecar、--migrate-back。
# ---------------------------------------------------------------------

class CliCase(unittest.TestCase):
    def _write_state(self, tmp, state, name="ghostbus-data.json"):
        p = os.path.join(tmp, name)
        with open(p, "w", encoding="utf-8") as f:
            json.dump(state, f, ensure_ascii=False)
        return p

    def _run_cli(self, *argv):
        return subprocess.run([sys.executable, os.path.abspath(SCRIPT),
                               *argv], capture_output=True, text=True)

    def _export(self, tmp, src, out_name="out"):
        out = os.path.join(tmp, out_name)
        r = self._run_cli("--input", src, "--export", "--out-dir", out,
                          "--now", NOW_ISO)
        self.assertEqual(r.returncode, 0, r.stderr)
        return out

    def _snapshot(self, root):
        out = {}
        for dirpath, _dirs, names in os.walk(root):
            for n in names:
                p = os.path.join(dirpath, n)
                out[os.path.relpath(p, root)] = acd.sha256_file(p)
        return out


class ApplyTests(CliCase):
    def test_apply_dry_run_writes_nothing(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = self._export(tmp, src)
            before = self._snapshot(tmp)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--dry-run",
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(self._snapshot(tmp), before)
            rep = json.loads(r.stdout)
            self.assertTrue(rep["dryRun"])
            self.assertEqual(rep["delete"]["tasks"]["ids"], [1, 2])
            self.assertEqual(rep["delete"]["messages"]["ids"], [1, 2])
            self.assertEqual(rep["countsAfter"]["tasks"], 2)
            self.assertEqual(rep["countsAfter"]["messages"], 1)

    def test_apply_deletes_only_manifest_ids(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = self._export(tmp, src)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            after = load_json(src)
            self.assertEqual([t["id"] for t in after["tasks"]], [3, 4])
            self.assertEqual([m["id"] for m in after["messages"]], [3])
            rep = json.loads(r.stdout)
            self.assertTrue(rep["ok"])
            self.assertEqual(rep["countsAfter"]["tasks"], 2)
            self.assertEqual(rep["countsAfter"]["messages"], 1)

    def test_apply_preserves_other_sections(self):
        """Events, files and every other top-level key survive --apply
        untouched (#560 lesson: a rewrite must never drop keys)."""
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = self._export(tmp, src)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            after = load_json(src)
            self.assertEqual(after["events"], st["events"])
            self.assertEqual(after["files"], st["files"])
            self.assertEqual(set(after.keys()), set(st.keys()))
            for key in st:
                if key not in ("tasks", "messages"):
                    self.assertEqual(after[key], st[key], key)
            rep = json.loads(r.stdout)
            self.assertTrue(rep["checks"]["filesUnchanged"])
            self.assertTrue(rep["checks"]["eventsUnchanged"])
            self.assertTrue(rep["checks"]["topLevelKeysPreserved"])
            self.assertTrue(rep["checks"]["otherTopLevelSectionsUnchanged"])
            self.assertTrue(rep["checks"]["manifestIdsAbsent"])
            self.assertTrue(rep["checks"]["manifestStillVerifies"])

    def test_apply_backup_and_report(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sha_before = acd.sha256_file(src)
            out = self._export(tmp, src)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            backup = rep["backup"]["file"]
            self.assertTrue(os.path.exists(backup))
            self.assertEqual(rep["backup"]["sha256"], sha_before)
            self.assertEqual(acd.sha256_file(backup), sha_before)
            report_path = os.path.join(out, "ghostbus-archive-apply-report.json")
            self.assertTrue(os.path.exists(report_path))
            saved = load_json(report_path)
            self.assertEqual(saved["countsBefore"]["tasks"], 4)
            self.assertEqual(saved["countsAfter"]["tasks"], 2)
            self.assertEqual(saved["sourceSha256Before"], sha_before)
            self.assertTrue(saved["ok"])

    def test_apply_refuses_missing_manifest(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sha_before = acd.sha256_file(src)
            empty = os.path.join(tmp, "empty")
            os.makedirs(empty)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", empty, "--now", NOW_ISO)
            self.assertNotEqual(r.returncode, 0)
            self.assertEqual(acd.sha256_file(src), sha_before)

    def test_apply_refuses_tampered_archive(self):
        """Manifest verification must fail first: a tampered archive
        means the export is not trustworthy, so nothing is deleted."""
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sha_before = acd.sha256_file(src)
            out = self._export(tmp, src)
            man = load_json(os.path.join(
                out, "ghostbus-archive-manifest.json"))
            p = os.path.join(out, man["archives"][0]["file"])
            with open(p, "a", encoding="utf-8") as f:
                f.write(" ")
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("verification failed", r.stderr)
            self.assertEqual(acd.sha256_file(src), sha_before)

    def test_apply_idempotent(self):
        """Re-running --apply after the records are gone deletes 0
        rows, exits 0, and leaves the file untouched."""
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = self._export(tmp, src)
            self.assertEqual(self._run_cli(
                "--input", src, "--apply", "--manifest-dir", out,
                "--now", NOW_ISO).returncode, 0)
            sha_after_first = acd.sha256_file(src)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            self.assertEqual(rep["delete"]["tasks"]["count"], 0)
            self.assertEqual(rep["delete"]["messages"]["count"], 0)
            self.assertEqual(rep["alreadyGone"]["tasks"]["count"], 2)
            self.assertEqual(acd.sha256_file(src), sha_after_first)

    def test_rollback_restores_byte_identical(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sha_before = acd.sha256_file(src)
            out = self._export(tmp, src)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            backup = json.loads(r.stdout)["backup"]["file"]
            self.assertNotEqual(acd.sha256_file(src), sha_before)
            r = self._run_cli("--input", src, "--rollback",
                              "--backup", backup, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            self.assertTrue(rep["byteIdentical"])
            self.assertTrue(rep["ok"])
            self.assertEqual(acd.sha256_file(src), sha_before)
            self.assertEqual(load_json(src)["tasks"], st["tasks"])
            self.assertEqual(load_json(src)["messages"], st["messages"])

    def test_rollback_dry_run_writes_nothing(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            out = self._export(tmp, src)
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            backup = json.loads(r.stdout)["backup"]["file"]
            before = self._snapshot(tmp)
            r = self._run_cli("--input", src, "--rollback",
                              "--backup", backup, "--dry-run",
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(self._snapshot(tmp), before)
            self.assertTrue(json.loads(r.stdout)["dryRun"])

    def test_rollback_refuses_invalid_backup(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sha_before = acd.sha256_file(src)
            bad = os.path.join(tmp, "bad.bak")
            with open(bad, "w", encoding="utf-8") as f:
                f.write("not json at all")
            r = self._run_cli("--input", src, "--rollback",
                              "--backup", bad, "--now", NOW_ISO)
            self.assertNotEqual(r.returncode, 0)
            self.assertEqual(acd.sha256_file(src), sha_before)


class MigrateTests(CliCase):
    def _sidecar(self, tmp):
        return os.path.join(tmp, "sidecar")

    def test_migrate_dry_run_writes_nothing(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            before = self._snapshot(tmp)
            r = self._run_cli("--input", src, "--migrate",
                              "--sidecar-dir", self._sidecar(tmp),
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(self._snapshot(tmp), before)
            rep = json.loads(r.stdout)
            self.assertTrue(rep["dryRun"])
            self.assertEqual(
                [c["path"] for c in rep["candidates"]],
                ["reviews/shot_a.jpg.b64", "reviews/shot_b.jpg.b64"])
            self.assertGreater(rep["bytesToMove"], 2 * THRESHOLD)

    def test_migrate_apply_moves_large_only(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sidecar = self._sidecar(tmp)
            r = self._run_cli("--input", src, "--migrate",
                              "--sidecar-dir", sidecar, "--apply",
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            self.assertTrue(rep["ok"])
            self.assertFalse(rep["dryRun"])
            after = load_json(src)
            for path in ("reviews/shot_a.jpg.b64", "reviews/shot_b.jpg.b64"):
                entry = after["files"][path]
                self.assertNotIn("text", entry)
                self.assertIn("ref", entry)
                self.assertEqual(entry["sha256"], hashlib.sha256(
                    st["files"][path]["text"].encode("utf-8")).hexdigest())
                sidecar_path = os.path.join(sidecar, entry["ref"])
                self.assertTrue(os.path.exists(sidecar_path))
                with open(sidecar_path, "rb") as f:
                    self.assertEqual(
                        hashlib.sha256(f.read()).hexdigest(),
                        entry["sha256"])
                # Metadata stays in place.
                self.assertEqual(entry["updatedBy"], "worker-02")
                self.assertEqual(entry["updatedAt"],
                                 st["files"][path]["updatedAt"])
                self.assertEqual(entry["history"],
                                 st["files"][path]["history"])
            # Small file untouched.
            self.assertEqual(after["files"]["task-001/note.txt"],
                             st["files"]["task-001/note.txt"])
            # Other sections untouched.
            self.assertEqual(after["tasks"], st["tasks"])
            self.assertEqual(after["messages"], st["messages"])
            self.assertTrue(rep["checks"]["allRefsResolveWithMatchingSha256"])
            self.assertTrue(rep["checks"]["nonCandidatesUnchanged"])

    def test_migrate_threshold_boundary(self):
        """Exactly --threshold bytes stays; one byte over moves."""
        st = base_state()
        exact = "x" * THRESHOLD
        over = "y" * (THRESHOLD + 1)
        st["files"] = dict([make_text_file("a/exact.txt", exact),
                            make_text_file("b/over.txt", over)])
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            r = self._run_cli("--input", src, "--migrate",
                              "--sidecar-dir", self._sidecar(tmp),
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            self.assertEqual([c["path"] for c in rep["candidates"]],
                             ["b/over.txt"])
            r = self._run_cli("--input", src, "--migrate",
                              "--sidecar-dir", self._sidecar(tmp),
                              "--apply", "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            after = load_json(src)
            self.assertIn("text", after["files"]["a/exact.txt"])
            self.assertNotIn("text", after["files"]["b/over.txt"])

    def test_migrate_idempotent(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sidecar = self._sidecar(tmp)
            args = ["--input", src, "--migrate", "--sidecar-dir", sidecar,
                    "--apply", "--now", NOW_ISO]
            self.assertEqual(self._run_cli(*args).returncode, 0)
            sha_after_first = acd.sha256_file(src)
            r = self._run_cli(*args)
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            self.assertEqual(rep["candidates"], [])
            self.assertEqual(acd.sha256_file(src), sha_after_first)

    def test_migrate_back_restores_byte_identical(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sidecar = self._sidecar(tmp)
            self.assertEqual(self._run_cli(
                "--input", src, "--migrate", "--sidecar-dir", sidecar,
                "--apply", "--now", NOW_ISO).returncode, 0)
            migrated = load_json(src)
            r = self._run_cli("--input", src, "--migrate-back",
                              "--sidecar-dir", sidecar, "--apply",
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            self.assertTrue(rep["ok"])
            after = load_json(src)
            self.assertEqual(after["files"], st["files"])
            # Sidecar files removed; manifest records the restore.
            self.assertEqual([n for n in os.listdir(sidecar)
                              if n != "ghostbus-migrate-manifest.json"], [])
            man = load_json(os.path.join(
                sidecar, "ghostbus-migrate-manifest.json"))
            self.assertEqual(set(man["restored"]),
                             {"reviews/shot_a.jpg.b64",
                              "reviews/shot_b.jpg.b64"})
            self.assertEqual(man["entries"], {})
            # A second migrate-back is a no-op.
            r = self._run_cli("--input", src, "--migrate-back",
                              "--sidecar-dir", sidecar, "--apply",
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(json.loads(r.stdout)["restorable"], [])

    def test_migrate_back_refuses_tampered_sidecar(self):
        """A sidecar whose sha256 no longer matches the stored hash must
        block the restore: silently restoring wrong bytes would corrupt
        the file."""
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sidecar = self._sidecar(tmp)
            self.assertEqual(self._run_cli(
                "--input", src, "--migrate", "--sidecar-dir", sidecar,
                "--apply", "--now", NOW_ISO).returncode, 0)
            sha_migrated = acd.sha256_file(src)
            entry = load_json(src)["files"]["reviews/shot_a.jpg.b64"]
            with open(os.path.join(sidecar, entry["ref"]), "ab") as f:
                f.write(b"tampered")
            r = self._run_cli("--input", src, "--migrate-back",
                              "--sidecar-dir", sidecar, "--apply",
                              "--now", NOW_ISO)
            self.assertNotEqual(r.returncode, 0)
            self.assertEqual(acd.sha256_file(src), sha_migrated)

    def test_migrate_refuses_conflicting_sidecar(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sha_before = acd.sha256_file(src)
            sidecar = self._sidecar(tmp)
            os.makedirs(sidecar)
            path = "reviews/shot_a.jpg.b64"
            text = st["files"][path]["text"]
            name = acd._sidecar_name(
                path, hashlib.sha256(text.encode("utf-8")).hexdigest())
            with open(os.path.join(sidecar, name), "w",
                      encoding="utf-8") as f:
                f.write("different content occupying the sidecar name")
            r = self._run_cli("--input", src, "--migrate",
                              "--sidecar-dir", sidecar, "--apply",
                              "--now", NOW_ISO)
            self.assertNotEqual(r.returncode, 0)
            self.assertEqual(acd.sha256_file(src), sha_before)
            self.assertIn("text", load_json(src)["files"][path])

    def test_migrate_back_dry_run_writes_nothing(self):
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sidecar = self._sidecar(tmp)
            self.assertEqual(self._run_cli(
                "--input", src, "--migrate", "--sidecar-dir", sidecar,
                "--apply", "--now", NOW_ISO).returncode, 0)
            before = self._snapshot(tmp)
            r = self._run_cli("--input", src, "--migrate-back",
                              "--sidecar-dir", sidecar, "--dry-run",
                              "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(self._snapshot(tmp), before)
            rep = json.loads(r.stdout)
            self.assertTrue(rep["dryRun"])
            self.assertEqual(len(rep["restorable"]), 2)

# =====================================================================
# 系统组（system）：CLI 全周期（tempfile 模拟布局，非现网真链路）。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_archive_apply.py（EndToEndTests 部分）
# export->apply->rollback 全周期状态相等。
# ---------------------------------------------------------------------

class EndToEndTests(CliCase):
    def test_full_cycle_state_equal(self):
        """export -> apply -> migrate -> migrate-back restores the
        post-apply state exactly (parsed); rollback then restores the
        pre-apply bytes exactly."""
        st = fixture_state()
        with tempfile.TemporaryDirectory() as tmp:
            src = self._write_state(tmp, st)
            sha_before = acd.sha256_file(src)
            out = self._export(tmp, src)
            sidecar = os.path.join(tmp, "sidecar")
            r = self._run_cli("--input", src, "--apply",
                              "--manifest-dir", out, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            backup = json.loads(r.stdout)["backup"]["file"]
            post_apply = load_json(src)
            self.assertEqual(self._run_cli(
                "--input", src, "--migrate", "--sidecar-dir", sidecar,
                "--apply", "--now", NOW_ISO).returncode, 0)
            self.assertEqual(self._run_cli(
                "--input", src, "--migrate-back", "--sidecar-dir", sidecar,
                "--apply", "--now", NOW_ISO).returncode, 0)
            self.assertEqual(load_json(src), post_apply)
            r = self._run_cli("--input", src, "--rollback",
                              "--backup", backup, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(acd.sha256_file(src), sha_before)


if __name__ == "__main__":
    unittest.main()
