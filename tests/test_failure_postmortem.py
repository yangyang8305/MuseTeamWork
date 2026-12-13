#!/usr/bin/env python3
"""tests/test_failure_postmortem.py — 失败复盘页与核对脚本测试（标准库）。

跑法: python3 -m unittest tests.test_failure_postmortem -v
  或: python3 tests/test_failure_postmortem.py
基线对照（模板缺失应失败）:
  FAILURE_POSTMORTEM_DOC=/nonexistent/failure-postmortem.md \
      python3 tests/test_failure_postmortem.py
路径可用环境变量覆盖: FAILURE_POSTMORTEM_DOC / CHECK_FAILURE_POSTMORTEM /
OPS_INDEX_CANDIDATE；缺省按仓库布局（tests/ 与 docs/ 同级）。
"""
import os
import re
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOC = os.environ.get("FAILURE_POSTMORTEM_DOC",
                     os.path.join(ROOT, "docs", "failure-postmortem.md"))
SCRIPT = os.environ.get("CHECK_FAILURE_POSTMORTEM",
                        os.path.join(ROOT, "docs", "check_failure_postmortem.py"))
OPS_INDEX = os.environ.get("OPS_INDEX_CANDIDATE",
                           os.path.join(ROOT, "docs", "ops-index.md"))


def run_checker(*args):
    return subprocess.run([sys.executable, SCRIPT, *args],
                          capture_output=True, text=True)


def read_doc():
    with open(DOC, encoding="utf-8") as f:
        return f.read()


class TestFailurePostmortem(unittest.TestCase):
    def test_five_sections_present(self):
        text = read_doc()
        for sec in ("触发条件", "时间线", "促成因素", "行动项表", "关闭标准"):
            self.assertRegex(text, rf"(?m)^## .*{sec}", f"缺节 {sec}")

    def test_three_incidents_registered(self):
        text = read_doc()
        for marker in ("#1018", "冒烟未写回写", "#714",
                       "自报与独立复跑不符", "基线双路缺失"):
            self.assertIn(marker, text)
        # 每起含时间线要点/促成因素/行动项（全页至少各出现三次）
        for need in ("时间线要点", "促成因素", "行动项"):
            self.assertGreaterEqual(text.count(need), 3, need)

    def test_action_items_have_task_or_queue_links(self):
        text = read_doc()
        rows = [ln.strip() for ln in text.splitlines()
                if ln.strip().startswith("|")]
        header = next(r for r in rows
                      if all(c in r for c in ("类型", "负责人", "任务号", "状态")))
        data = rows[rows.index(header) + 1:]
        data = [r for r in data if not set(r) <= set("|-: ")]
        self.assertGreaterEqual(len(data), 3)
        for row in data:
            self.assertRegex(row, r"#\d+|PRODUCT\.md\s*队列项「[^」]+」", row)

    def test_real_template_checker_exit_0(self):
        r = run_checker("--doc", DOC, "--ops-index", OPS_INDEX)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_missing_section_turns_red(self):
        text = read_doc().replace("关闭标准", "收尾说明")
        with tempfile.TemporaryDirectory() as td:
            doc = os.path.join(td, "failure-postmortem.md")
            with open(doc, "w", encoding="utf-8") as f:
                f.write(text)
            # 同目录放 ops-index 使互链目标存在，只验缺节变红
            with open(os.path.join(td, "ops-index.md"), "w",
                      encoding="utf-8") as f:
                f.write("- `docs/failure-postmortem.md`\n")
            r = run_checker("--doc", doc)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("关闭标准", r.stdout)

    def test_missing_interlink_target_turns_red(self):
        with tempfile.TemporaryDirectory() as td:
            doc = os.path.join(td, "failure-postmortem.md")
            with open(doc, "w", encoding="utf-8") as f:
                f.write(read_doc())  # 链向 ops-index.md，但同目录无此文件
            r = run_checker("--doc", doc)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("互链目标不存在", r.stdout)

    def test_bad_params_exit_2(self):
        for args in (("--nope",), ("--doc",), ("extra-positional",),
                     ("--doc", "not-markdown.txt")):
            r = run_checker(*args)
            self.assertEqual(r.returncode, 2, f"{args}: {r.stdout}{r.stderr}")

    def test_ops_index_candidate_one_line_interlink(self):
        with open(OPS_INDEX, encoding="utf-8") as f:
            ops = f.read()
        hits = [ln for ln in ops.splitlines() if "failure-postmortem.md" in ln]
        self.assertEqual(len(hits), 1, hits)
        self.assertIn("check_failure_postmortem.py", hits[0])


if __name__ == "__main__":
    unittest.main()
