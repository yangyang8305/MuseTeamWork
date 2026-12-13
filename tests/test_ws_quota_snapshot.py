#!/usr/bin/env python3
"""ws_quota_snapshot.py 测试（任务 #1117）。

脚本路径可用环境变量 WS_QUOTA_SNAPSHOT_SCRIPT 覆盖（基线对照时
指向不存在的路径，多数用例应失败）。ws_quota_growth.py 路径可用
WS_QUOTA_GROWTH_SCRIPT 覆盖，缺省依次找同目录、../task-1114/；
找不到时联通实跑用例 skip。
运行：python3 -m unittest tests.test_ws_quota_snapshot 或直接跑本文件。
"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get(
    "WS_QUOTA_SNAPSHOT_SCRIPT",
    os.path.join(os.path.dirname(HERE), "ws_quota_snapshot.py"))


def find_growth():
    cand = [os.environ.get("WS_QUOTA_GROWTH_SCRIPT", ""),
            os.path.join(os.path.dirname(HERE), "ws_quota_growth.py"),
            os.path.join(os.path.dirname(os.path.dirname(HERE)),
                         "task-1114", "ws_quota_growth.py")]
    for c in cand:
        if c and os.path.exists(c):
            return c
    return None


class SnapshotTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.listing = os.path.join(self.dir, "listing.json")
        self.history = os.path.join(self.dir, "history.json")

    def write(self, path, obj):
        with open(path, "w", encoding="utf-8") as f:
            if isinstance(obj, str):
                f.write(obj)
            else:
                json.dump(obj, f)

    def run_snap(self, *extra):
        return subprocess.run(
            [sys.executable, SCRIPT, "--from-json", self.listing,
             "--history", self.history, *extra],
            capture_output=True, text=True)

    def read_history(self):
        with open(self.history, encoding="utf-8") as f:
            return json.load(f)

    def test_snapshot_three_fields_hand_calc(self):
        # 3 件：100+250+50=400 字节，手算 total_files=3 total_bytes=400
        self.write(self.listing, [{"name": "a.txt", "size": 100},
                                  {"path": "d/b.txt", "bytes": 250},
                                  {"name": "c.txt", "size": 50}])
        r = self.run_snap("--at", "2026-12-13T01:02:03Z")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.read_history(),
                         [{"at": "2026-12-13T01:02:03Z",
                           "total_files": 3, "total_bytes": 400}])

    def test_files_wrapper_listing(self):
        self.write(self.listing, {"files": [{"name": "a", "size": 7}]})
        r = self.run_snap("--at", "2026-12-13")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.read_history()[0]["total_bytes"], 7)
        self.assertEqual(self.read_history()[0]["at"],
                         "2026-12-13T00:00:00Z")

    def test_same_day_overwrites(self):
        self.write(self.listing, [{"name": "a", "size": 10}])
        self.assertEqual(self.run_snap("--at", "2026-12-13T01:00:00Z")
                         .returncode, 0)
        self.write(self.listing, [{"name": "a", "size": 10},
                                  {"name": "b", "size": 5}])
        r = self.run_snap("--at", "2026-12-13T23:59:59Z", "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout)
        self.assertTrue(out["replaced_same_day"])
        self.assertEqual(out["history_count"], 1)
        hist = self.read_history()
        self.assertEqual(len(hist), 1)
        self.assertEqual(hist[0]["total_files"], 2)
        self.assertEqual(hist[0]["total_bytes"], 15)

    def test_cross_day_appends_and_sorts(self):
        self.write(self.listing, [{"name": "a", "size": 10}])
        self.assertEqual(self.run_snap("--at", "2026-12-14T00:00:00Z")
                         .returncode, 0)
        self.write(self.listing, [{"name": "a", "size": 3}])
        self.assertEqual(self.run_snap("--at", "2026-12-13T00:00:00Z")
                         .returncode, 0)
        hist = self.read_history()
        self.assertEqual([h["at"][:10] for h in hist],
                         ["2026-12-13", "2026-12-14"])

    def test_snapshots_wrapper_preserved(self):
        self.write(self.history, {"snapshots": [
            {"at": "2026-12-12T00:00:00Z", "total_files": 1,
             "total_bytes": 10}], "note": "keep"})
        self.write(self.listing, [{"name": "a", "size": 20}])
        r = self.run_snap("--at", "2026-12-13T00:00:00Z")
        self.assertEqual(r.returncode, 0, r.stderr)
        data = self.read_history()
        self.assertEqual(data["note"], "keep")
        self.assertEqual(len(data["snapshots"]), 2)

    def test_empty_listing(self):
        self.write(self.listing, [])
        r = self.run_snap("--at", "2026-12-13T00:00:00Z", "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout)
        self.assertEqual(out["snapshot"]["total_files"], 0)
        self.assertEqual(out["snapshot"]["total_bytes"], 0)
        self.assertEqual(out["history_count"], 1)

    def test_json_output_fields(self):
        self.write(self.listing, [{"name": "a", "size": 42}])
        r = self.run_snap("--at", "2026-12-13T12:00:00+09:00", "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout)
        # +09:00 换算 UTC 为 03:00
        self.assertEqual(out["snapshot"]["at"], "2026-12-13T03:00:00Z")
        self.assertEqual(out["snapshot"]["total_bytes"], 42)
        self.assertFalse(out["replaced_same_day"])

    def test_bad_listing_exit2_history_unchanged(self):
        self.write(self.history, [{"at": "2026-12-12T00:00:00Z",
                                   "total_files": 1, "total_bytes": 10}])
        with open(self.history, "rb") as f:
            before = hashlib.sha256(f.read()).hexdigest()
        for bad in ('{not json',
                    [{"name": "a"}],                    # 缺 size/bytes
                    [{"size": 1}],                      # 缺 name/path
                    [{"name": "a", "size": -1}],        # 负数
                    [{"name": "a", "size": "x"}],
                    {"nope": []}):
            self.write(self.listing, bad)
            r = self.run_snap("--at", "2026-12-13T00:00:00Z")
            self.assertEqual(r.returncode, 2, (bad, r.stdout, r.stderr))
            with open(self.history, "rb") as f:
                self.assertEqual(hashlib.sha256(f.read()).hexdigest(),
                                 before)

    def test_missing_listing_and_bad_history_exit2(self):
        r = self.run_snap("--at", "2026-12-13T00:00:00Z")  # 清单不存在
        self.assertEqual(r.returncode, 2)
        self.assertFalse(os.path.exists(self.history))
        self.write(self.listing, [{"name": "a", "size": 1}])
        self.write(self.history, "{bad json")
        r = self.run_snap("--at", "2026-12-13T00:00:00Z")
        self.assertEqual(r.returncode, 2)
        with open(self.history, encoding="utf-8") as f:
            self.assertEqual(f.read(), "{bad json")  # 历史未被写坏
        self.write(self.history, [{"at": "2026-12-12T00:00:00Z",
                                   "total_files": -1, "total_bytes": 0}])
        r = self.run_snap("--at", "2026-12-13T00:00:00Z")
        self.assertEqual(r.returncode, 2)

    def test_bad_at_exit2(self):
        self.write(self.listing, [{"name": "a", "size": 1}])
        r = self.run_snap("--at", "not-a-time")
        self.assertEqual(r.returncode, 2)
        self.assertFalse(os.path.exists(self.history))

    def test_interop_with_ws_quota_growth(self):
        growth = find_growth()
        if not growth:
            self.skipTest("ws_quota_growth.py not found")
        # 两日快照：12-12 共 100 件/10000 字节，12-13 共 130 件/13000
        # 字节 -> 日增 30 件/3000 字节；配额 430 件预计 (430-130)/30=10 天
        self.write(self.listing,
                   [{"name": "f%d" % i, "size": 100} for i in range(100)])
        self.assertEqual(self.run_snap("--at", "2026-12-12T00:00:00Z")
                         .returncode, 0)
        self.write(self.listing,
                   [{"name": "f%d" % i, "size": 100} for i in range(130)])
        self.assertEqual(self.run_snap("--at", "2026-12-13T00:00:00Z")
                         .returncode, 0)
        r = subprocess.run(
            [sys.executable, growth, "--history", self.history,
             "--quota-files", "430", "--json"],
            capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout)
        self.assertEqual(out["history_snapshots"], 2)
        self.assertAlmostEqual(out["days_to_quota_files"], 10.0, places=6)


if __name__ == "__main__":
    unittest.main(verbosity=2)
