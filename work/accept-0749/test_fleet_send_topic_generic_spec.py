#!/usr/bin/env python3
"""#1380 重写 topic_generic 原测试（B 类 14）。

规格（#698）：主题查重中通用词（ui/usage/member/agent
及同义词界面/用量/成员等）保留在主题词集、参与组合
摘要，但单独或多词通用组合都不构成命中；命中须至少
含一个非通用主题词。仓库与近 30 天任务两路同口径，
generic_only 与命中互补分区。提词剔停用词
（bus/automatic/test 等）与版本号 token。
原测试绑历史标题/文件名清单、WORK/fleet_send.py 历史
交付布局与既有套件子进程；本重写只测现行真源纯函数
规格，main 派发/--force/日志全链未搬运（明说）。
运行：FLEET_SEND=<fleet_send.py> python3 本文件
（缺省 ../fleet_send.py，tests/ 下直接可跑。）
只用标准库；密钥为临时目录打桩值，不联网。
"""
import importlib.util
import os
import shutil
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent


def load_fleet_send():
    cands = [os.environ.get("FLEET_SEND"),
             str(HERE.parent / "fleet_send.py")]
    src = next((c for c in cands if c and Path(c).exists()), None)
    if not src:
        raise RuntimeError("fleet_send.py not found; set FLEET_SEND")
    tmp = Path(tempfile.mkdtemp(prefix="topic-spec-"))
    shutil.copy(src, tmp / "fleet_send.py")
    (tmp / "relay-key.txt").write_text("stub-key")
    (tmp / "chovy-agent-token.txt").write_text("stub-token")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_spec", tmp / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod, tmp


FS, _TMP = load_fleet_send()
NOW = datetime(2026, 12, 14, tzinfo=timezone.utc)


class TopicGenericSpec(unittest.TestCase):
    def setUp(self):
        self.work = Path(tempfile.mkdtemp(prefix="topic-work-"))

    def tearDown(self):
        shutil.rmtree(self.work, ignore_errors=True)

    def test_generic_only_shared_not_hit_and_partition(self):
        terms = FS.extract_topic_words("成员用量界面")
        shared = {"member_usage.py", "console-member-ui.html.b64",
                  "weekly_report.py"}
        hits = FS.check_topic_repo(terms, str(self.work), shared)
        generic = FS.check_topic_repo_generic_only(
            terms, str(self.work), shared)
        self.assertEqual(hits, [])
        # 通用候选确被扫到（非没扫到才放行），且只含通用词
        self.assertEqual({g[0] for g in generic},
                         {"member_usage.py",
                          "console-member-ui.html.b64"})
        for _p, _w, matched in generic:
            self.assertTrue(
                set(matched) <= FS.TOPIC_GENERIC_TERMS)

    def test_generic_only_tasks_not_hit(self):
        terms = FS.extract_topic_words("成员用量界面")
        tasks = [(1, "成员详情界面", "x"), (2, "用量自报", "x"),
                 (3, "心跳扫描", "x")]
        self.assertEqual(FS.check_topic_tasks(terms, tasks), [])
        generic = FS.check_topic_tasks_generic_only(terms, tasks)
        self.assertEqual([g[0] for g in generic], [1, 2])

    def test_multi_generic_combo_still_not_hit(self):
        (self.work / "member_usage_ui.py").write_text("# x\n")
        terms = FS.extract_topic_words("成员用量界面")
        self.assertEqual(
            FS.check_topic_repo(terms, str(self.work), set()), [])
        generic = FS.check_topic_repo_generic_only(
            terms, str(self.work), set())
        self.assertEqual([g[0] for g in generic],
                         ["member_usage_ui.py"])
        self.assertGreaterEqual(len(generic[0][2]), 2)

    def test_single_specific_term_hits(self):
        terms = FS.extract_topic_words("成员头像")
        hits = FS.check_topic_repo(
            terms, str(self.work), {"avatar_tool.py"})
        self.assertEqual([h[0] for h in hits], ["avatar_tool.py"])
        self.assertIn("avatar", hits[0][2])
        task_hits = FS.check_topic_tasks(
            terms, [(7, "头像工具", "x")])
        self.assertEqual([h[0] for h in task_hits], [7])

    def test_generic_plus_specific_hit_keeps_generic_in_summary(self):
        terms = FS.extract_topic_words("用量周报")
        hits = FS.check_topic_repo(
            terms, str(self.work), {"weekly_usage_report.py"})
        self.assertEqual(len(hits), 1)
        # 非通用词使之成命中，通用词仍计入 matched 摘要
        self.assertIn("weekly", hits[0][2])
        self.assertIn("usage", hits[0][2])

    def test_empty_and_bad_input_no_hit(self):
        self.assertEqual(FS.extract_topic_words(""), set())
        self.assertEqual(FS.extract_topic_words(None), set())
        self.assertEqual(
            FS.check_topic_repo(set(), str(self.work),
                                {"weekly_report.py"}), [])
        self.assertEqual(
            FS.check_topic_tasks(set(), [(1, "周报", "x")]), [])
        self.assertEqual(
            FS.check_topic_tasks({"weekly"}, []), [])

    def test_exclude_basenames_skips_self(self):
        terms = FS.extract_topic_words("用量周报")
        hits = FS.check_topic_repo(
            terms, str(self.work), {"weekly_usage_report.py"},
            exclude_basenames={"weekly_usage_report.py"})
        self.assertEqual(hits, [])

    def test_extract_drops_stopwords_and_versions(self):
        terms = FS.extract_topic_words("bus automatic test v82 心跳")
        for dropped in ("bus", "automatic", "test", "v82"):
            self.assertNotIn(dropped, terms)
        self.assertIn("心跳", terms)
        self.assertIn("heartbeat", terms)

    def test_recent_tasks_window_boundary_and_cancelled(self):
        def iso(days):
            return (NOW - timedelta(days=days)).isoformat().replace(
                "+00:00", "Z")
        FS.mcp = lambda name, args, timeout=30: {"tasks": [
            {"id": 1, "title": "恰界", "status": "done",
             "createdAt": iso(30)},
            {"id": 2, "title": "超窗", "status": "done",
             "createdAt": iso(31)},
            {"id": 3, "title": "已取消", "status": "cancelled",
             "createdAt": iso(1)},
            {"id": 4, "title": "坏日期", "status": "done",
             "createdAt": "not-a-date"},
        ]}
        recent = FS.list_recent_tasks(days=30, now=NOW)
        self.assertEqual([r[0] for r in recent], [1])

    def test_summarize_counts_and_example_caps(self):
        repo_generic = [(f"g{i}.py", "共享区", ["ui"])
                        for i in range(5)]
        task_generic = [(i, "t", ["ui"]) for i in range(4)]
        s = FS.summarize_topic_hits(
            [("a.py", "工作树", ["weekly"])],
            [(9, "周报", ["周报"])],
            repo_generic, task_generic)
        self.assertEqual(len(s["topic_hits"]), 2)
        self.assertEqual(s["generic_only"]["repo_count"], 5)
        self.assertEqual(s["generic_only"]["task_count"], 4)
        # 例子封顶：仓库 3 + 任务 2，不把全量写进日志
        self.assertEqual(len(s["generic_only"]["examples"]), 5)


if __name__ == "__main__":
    unittest.main(verbosity=2)
