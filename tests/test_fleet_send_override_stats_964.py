#!/usr/bin/env python3
"""任务 #964：fleet_send.py --override-stats 误拦分类统计测试。

跑法（新版）：
  python3 -m unittest tests.test_fleet_send_override_stats_964 -v
  或 python3 tests/test_fleet_send_override_stats_964.py
基线对照：把基线 fleet_send.py 放到临时目录，用
  FLEET_SEND_PATH=<基线 fleet_send.py> python3 tests/test_fleet_send_override_stats_964.py
基线无 --override-stats 模式与纯函数，至少 4 项失败。

样本一律用临时 FLEET_OVERRIDES_FILE 构造，不碰真实 overrides 文件；
凭证环境变量指临时假文件（模块导入时读），不读真实令牌。
"""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
FLEET_SEND = os.environ.get(
    "FLEET_SEND_PATH", os.path.join(HERE, "..", "fleet_send.py"))

_TMP = tempfile.mkdtemp(prefix="override-stats-964-")
for _name in ("key.txt", "token.txt"):
    with open(os.path.join(_TMP, _name), "w", encoding="utf-8") as _f:
        _f.write("dummy-964-not-a-real-secret\n")
# 环境隔离（#1237）：导入期写凭证环境变量会串扰同进程其他测试
# （discover 先导入全部模块），故保存旧值、加载后立即恢复；
# CliTest 子进程在 run_cli 里显式传 dummy 凭证环境。
_CRED_ENV = ("FLEET_BUS_KEY_FILE", "FLEET_BUS_TOKEN_FILE")
_SAVED_CRED_ENV = {v: os.environ.get(v) for v in _CRED_ENV}
os.environ["FLEET_BUS_KEY_FILE"] = os.path.join(_TMP, "key.txt")
os.environ["FLEET_BUS_TOKEN_FILE"] = os.path.join(_TMP, "token.txt")


def _restore_cred_env():
    for v in _CRED_ENV:
        if _SAVED_CRED_ENV[v] is None:
            os.environ.pop(v, None)
        else:
            os.environ[v] = _SAVED_CRED_ENV[v]


def load_module():
    spec = importlib.util.spec_from_file_location(
        "fleet_send_964", os.path.abspath(FLEET_SEND))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


FS = load_module()
_restore_cred_env()
NOW = datetime(2026, 12, 12, 12, 0, 0, tzinfo=timezone.utc)


def rec(days_ago, title="标题", repo_matched=None, task_matched=None,
        at=None):
    stamp = at if at is not None else (
        NOW - timedelta(days=days_ago)).isoformat().replace("+00:00", "Z")
    return {
        "at": stamp,
        "title": title,
        "repo_hits": ([{"path": "a.py", "where": "工作树",
                        "matched": repo_matched}]
                      if repo_matched is not None else []),
        "task_hits": ([{"id": 1, "title": "旧任务",
                        "matched": task_matched}]
                      if task_matched is not None else []),
        "reason": "测试样本",
    }


class ClassifyTest(unittest.TestCase):
    def test_generic_terms_are_false_positive(self):
        r = rec(1, repo_matched=["ui", "控制台"], task_matched=["Console"])
        self.assertEqual(FS.classify_override_record(r),
                         FS.GENERIC_FALSE_POSITIVE)

    def test_generic_en_terms_are_false_positive(self):
        # TOPIC_GENERIC_EN 里的 test/bus 也算通用词（大小写不敏感）。
        r = rec(1, repo_matched=["TEST", "bus"])
        self.assertEqual(FS.classify_override_record(r),
                         FS.GENERIC_FALSE_POSITIVE)

    def test_non_generic_term_is_suspected_true_topic(self):
        r = rec(1, repo_matched=["ui"], task_matched=["心跳"])
        self.assertEqual(FS.classify_override_record(r),
                         FS.SUSPECTED_TRUE_TOPIC)

    def test_empty_matched_is_false_positive(self):
        self.assertEqual(FS.classify_override_record(rec(1)),
                         FS.GENERIC_FALSE_POSITIVE)
        r = rec(1, repo_matched=[], task_matched=[])
        self.assertEqual(FS.classify_override_record(r),
                         FS.GENERIC_FALSE_POSITIVE)


class StatsTest(unittest.TestCase):
    def test_window_filter_seven_days(self):
        records = [rec(1, repo_matched=["ui"]),
                   rec(6, repo_matched=["ui"]),
                   rec(8, repo_matched=["ui"]),
                   rec(30, repo_matched=["心跳"])]
        stats = FS.override_stats(records, days=7, now=NOW)
        self.assertEqual(stats["days"], 7)
        self.assertEqual(stats["total"], 2)
        self.assertEqual(stats["false_positive_count"], 2)
        self.assertEqual(stats["suspected_true_topic_count"], 0)

    def test_top_terms_sort_and_tie_break(self):
        records = [
            rec(1, repo_matched=["ui", "console", "alert"]),
            rec(2, repo_matched=["UI", "console"]),
            rec(3, repo_matched=["ui", "alert", "用量"]),
            # 疑似真同主题的词不进高频误拦词。
            rec(1, repo_matched=["ui", "心跳"]),
        ]
        stats = FS.override_stats(records, days=7, now=NOW)
        self.assertEqual(stats["false_positive_count"], 3)
        self.assertEqual(stats["suspected_true_topic_count"], 1)
        self.assertEqual(
            stats["top_false_positive_terms"],
            [{"term": "ui", "count": 3},
             {"term": "alert", "count": 2},
             {"term": "console", "count": 2},
             {"term": "用量", "count": 1}])

    def test_no_records_zero_output(self):
        stats = FS.override_stats([], days=7, now=NOW)
        self.assertEqual(stats["total"], 0)
        self.assertEqual(stats["false_positive_count"], 0)
        self.assertEqual(stats["suspected_true_topic_count"], 0)
        self.assertEqual(stats["skipped"], 0)
        self.assertEqual(stats["top_false_positive_terms"], [])
        self.assertIsNone(stats["latest_false_positive"])

    def test_bad_at_skipped_and_counted(self):
        records = [rec(1, repo_matched=["ui"]),
                   rec(1, at="不是时间"),
                   {"title": "缺 at", "repo_hits": [], "task_hits": []},
                   rec(1, at="")]
        stats = FS.override_stats(records, days=7, now=NOW)
        self.assertEqual(stats["total"], 1)
        self.assertEqual(stats["skipped"], 3)

    def test_latest_false_positive_and_title_truncation(self):
        long_title = "长" * 120
        records = [rec(3, title="旧误拦", repo_matched=["ui"]),
                   rec(1, title=long_title, repo_matched=["console"]),
                   rec(0, title="真同主题", repo_matched=["心跳"])]
        stats = FS.override_stats(records, days=7, now=NOW)
        latest = stats["latest_false_positive"]
        self.assertEqual(latest["at"], records[1]["at"])
        self.assertLessEqual(len(latest["title"]), 81)
        self.assertTrue(latest["title"].endswith("…"))


class CliTest(unittest.TestCase):
    def run_cli(self, args, records):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "overrides.jsonl")
            with open(path, "w", encoding="utf-8") as f:
                for r in records:
                    f.write(json.dumps(r, ensure_ascii=False) + "\n")
            env = dict(os.environ)
            env["FLEET_OVERRIDES_FILE"] = path
            env["FLEET_BUS_KEY_FILE"] = os.path.join(_TMP, "key.txt")
            env["FLEET_BUS_TOKEN_FILE"] = os.path.join(_TMP, "token.txt")
            return subprocess.run(
                [sys.executable, os.path.abspath(FLEET_SEND)] + args,
                capture_output=True, text=True, env=env, timeout=60)

    def recent(self, title, matched):
        stamp = datetime.now(timezone.utc).isoformat().replace(
            "+00:00", "Z")
        return {"at": stamp, "title": title,
                "repo_hits": [{"path": "a.py", "where": "工作树",
                               "matched": matched}],
                "task_hits": [], "reason": ""}

    def test_cli_json_fields(self):
        proc = self.run_cli(
            ["--override-stats", "--days", "7", "--json"],
            [self.recent("误拦一", ["ui", "console"]),
             self.recent("真同主题", ["心跳"]),
             {"at": "坏", "title": "坏 at", "repo_hits": [],
              "task_hits": []}])
        self.assertEqual(proc.returncode, 0, proc.stderr)
        stats = json.loads(proc.stdout)
        for field in ("days", "total", "false_positive_count",
                      "suspected_true_topic_count", "skipped",
                      "top_false_positive_terms",
                      "latest_false_positive"):
            self.assertIn(field, stats)
        self.assertEqual(stats["days"], 7)
        self.assertEqual(stats["total"], 2)
        self.assertEqual(stats["false_positive_count"], 1)
        self.assertEqual(stats["suspected_true_topic_count"], 1)
        self.assertEqual(stats["skipped"], 1)
        self.assertEqual(stats["latest_false_positive"]["title"], "误拦一")

    def test_cli_human_output_and_no_records(self):
        proc = self.run_cli(["--override-stats"], [])
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("近 7 天", proc.stdout)
        self.assertIn("记录总数：0", proc.stdout)
        self.assertIn("通用词误拦：0", proc.stdout)

    def test_cli_illegal_days_exit_2(self):
        for args in (["--override-stats", "--days", "0"],
                     ["--override-stats", "--days", "-1"],
                     ["--override-stats", "--days", "abc"],
                     ["--override-stats", "--days", "1.5"],
                     ["--override-stats", "--days"],
                     ["--override-stats", "--bogus"]):
            proc = self.run_cli(args, [])
            self.assertEqual(proc.returncode, 2, (args, proc.stdout,
                                                  proc.stderr))
            self.assertIn("--override-stats", proc.stderr)


if __name__ == "__main__":
    unittest.main()
