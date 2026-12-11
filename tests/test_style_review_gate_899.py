#!/usr/bin/env python3
"""任务 #899：style_review_gate.py 的测试（不少于 8 项，本文件 12 项）。

临时文件一律走 tempfile，不写死固定路径。脚本位置按本文件相对
路径找：tests/ 的上一级 style_review_gate.py（交付布局
task-899/style_review_gate.py + task-899/tests/ 本文件；
入仓后放仓库根或 scripts/ 时，把本文件放 tests/ 并保证
上一级或 scripts/ 下有同名脚本即可）。

跑法：python3 -m unittest tests.test_style_review_gate_899
或    python3 tests/test_style_review_gate_899.py
"""
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))


def find_gate():
    for cand in (os.path.join(HERE, "..", "style_review_gate.py"),
                 os.path.join(HERE, "..", "scripts", "style_review_gate.py"),
                 os.path.join(HERE, "style_review_gate.py")):
        if os.path.isfile(cand):
            return os.path.normpath(cand)
    raise AssertionError("找不到 style_review_gate.py（tests/ 上一级或 scripts/）")


GATE = find_gate()

# 合格证据样本：按现有探针 probe-console-live 输出摘要的形状构造
# （首页状态码行、逐视口标签、逐页 scrollHeight），非现网实测记录。
GOOD_EVIDENCE = """\
首页 http://100.126.115.63:8380 状态码：200
== 1600x900 ==
  overview: scrollHeight=900 上限 1080 OK
  workspace: scrollHeight=900 上限 1350 OK
== 390x844 ==
  overview: scrollHeight=844
== 2560x1440 ==
  overview: scrollHeight=1440
== 3840x2160 ==
  overview: scrollHeight=2160
"""


def console(body_lines):
    return "\n".join(
        ["<!DOCTYPE html>", "<html><head><style>",
         ":root {", "  --bg: #111;", "  --fg: #eee;", "}",
         "body { background: var(--bg); color: var(--fg); }",
         "</style></head><body>"]
        + body_lines
        + ["</body></html>"]) + "\n"


class StyleReviewGateTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def write(self, name, text):
        path = os.path.join(self.tmp.name, name)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        return path

    def run_gate(self, old, new, evidence=None):
        cmd = [sys.executable, GATE, old, new]
        if evidence is not None:
            cmd.append(evidence)
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
        return r.returncode, r.stdout + r.stderr

    def pair(self, old_body, new_body):
        return (self.write("old.html", console(old_body)),
                self.write("new.html", console(new_body)))

    def big_pair(self):
        # 30 行全替换 = 新增 30 + 删除 30 = 改动 60 行 > 50。
        return self.pair(["<p>旧文案 %d</p>" % i for i in range(30)],
                         ["<p>新文案 %d</p>" % i for i in range(30)])

    def test_01_small_change_passes_without_evidence(self):
        old, new = self.pair(["<p>你好</p>"], ["<p>您好</p>"])
        code, out = self.run_gate(old, new)
        self.assertEqual(code, 0, out)
        self.assertIn("不需探针证据", out)

    def test_02_large_change_without_evidence_rejected(self):
        old, new = self.big_pair()
        code, out = self.run_gate(old, new)
        self.assertNotEqual(code, 0, out)
        self.assertIn("需探针证据", out)
        self.assertIn("缺", out)

    def test_03_large_change_with_good_evidence_passes(self):
        old, new = self.big_pair()
        ev = self.write("evidence.txt", GOOD_EVIDENCE)
        code, out = self.run_gate(old, new, ev)
        self.assertEqual(code, 0, out)
        self.assertIn("证据合格", out)

    def test_04_evidence_missing_homepage_200_rejected(self):
        old, new = self.big_pair()
        ev = self.write("evidence.txt",
                        GOOD_EVIDENCE.replace("状态码：200", "状态码：503"))
        code, out = self.run_gate(old, new, ev)
        self.assertNotEqual(code, 0, out)
        self.assertIn("首页 200", out)

    def test_05_evidence_missing_heights_rejected(self):
        old, new = self.big_pair()
        text = "\n".join(
            line for line in GOOD_EVIDENCE.splitlines()
            if "scrollHeight" not in line) + "\n"
        ev = self.write("evidence.txt", text)
        code, out = self.run_gate(old, new, ev)
        self.assertNotEqual(code, 0, out)
        self.assertIn("各页高度", out)

    def test_06_evidence_missing_a_viewport_rejected(self):
        old, new = self.big_pair()
        text = GOOD_EVIDENCE.replace("3840x2160", "大屏")
        text = text.replace("scrollHeight=2160", "scrollHeight=900")
        ev = self.write("evidence.txt", text)
        code, out = self.run_gate(old, new, ev)
        self.assertNotEqual(code, 0, out)
        self.assertIn("3840", out)

    def test_07_token_variable_small_change_triggers(self):
        old = self.write("old.html", console(["<p>x</p>"]))
        new = self.write("new.html",
                         console(["<p>x</p>"]).replace("--bg: #111;",
                                                       "--bg: #222;"))
        code, out = self.run_gate(old, new)
        self.assertNotEqual(code, 0, out)
        self.assertIn("令牌变量", out)
        # 附合格证据后放行。
        ev = self.write("evidence.txt", GOOD_EVIDENCE)
        code, out = self.run_gate(old, new, ev)
        self.assertEqual(code, 0, out)

    def test_08_copy_only_small_change_does_not_trigger(self):
        old, new = self.pair(["<h1>总览</h1>", "<p>说明文字一</p>"],
                             ["<h1>总览</h1>", "<p>说明文字二</p>"])
        code, out = self.run_gate(old, new)
        self.assertEqual(code, 0, out)

    def test_09_missing_input_file_errors_nonzero(self):
        new = self.write("new.html", console(["<p>x</p>"]))
        missing = os.path.join(self.tmp.name, "no-such-old.html")
        code, out = self.run_gate(missing, new)
        self.assertNotEqual(code, 0, out)
        self.assertIn("不存在", out)

    def test_10_root_segment_change_triggers(self):
        # :root 段内非 --xxx: 的行（如 color-scheme）改动也触发。
        old_text = console(["<p>x</p>"]).replace(
            "  --fg: #eee;", "  --fg: #eee;\n  color-scheme: dark;")
        new_text = old_text.replace("color-scheme: dark;",
                                    "color-scheme: light;")
        old = self.write("old.html", old_text)
        new = self.write("new.html", new_text)
        code, out = self.run_gate(old, new)
        self.assertNotEqual(code, 0, out)
        self.assertIn("令牌变量", out)

    def test_11_var_usage_small_change_does_not_trigger(self):
        # var(--bg) 是使用不是定义，小改动不触发。
        old_text = console(["<p>x</p>"])
        new_text = old_text.replace(
            "body { background: var(--bg); color: var(--fg); }",
            "body { background: var(--bg); color: var(--fg); margin: 0; }")
        old = self.write("old.html", old_text)
        new = self.write("new.html", new_text)
        code, out = self.run_gate(old, new)
        self.assertEqual(code, 0, out)

    def test_12_exactly_50_changed_lines_does_not_trigger(self):
        # 25 行全替换 = 新增 25 + 删除 25 = 50 行，不超过 50，放行；
        # 26 行全替换 = 52 行，触发。
        old, new = self.pair(["<p>旧 %d</p>" % i for i in range(25)],
                             ["<p>新 %d</p>" % i for i in range(25)])
        code, out = self.run_gate(old, new)
        self.assertEqual(code, 0, out)
        old, new = self.pair(["<p>旧 %d</p>" % i for i in range(26)],
                             ["<p>新 %d</p>" % i for i in range(26)])
        code, out = self.run_gate(old, new)
        self.assertNotEqual(code, 0, out)


if __name__ == "__main__":
    unittest.main(verbosity=2)
