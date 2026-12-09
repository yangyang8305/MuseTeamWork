#!/usr/bin/env python3
"""tests/test_run_tests_fixture_html.py — run_tests.py 夹具预检覆盖 .html 引用测试（任务 #719）。

背景（15:49 轮现网发现）：run_tests.py 的夹具预检只扫 tests/test_*.mjs
里的 .mjs 引用，#706 界面测试引用的 console-ui-706.html／console-v80.html
缺失时预检放行、套件跑到该文件才在顶层失败（本轮 tests-stubs 首跑
505 项 1 失败）。修法：预检扫描范围扩到 .html 引用（测试头注里点名的
同目录 html 文件、同目录读文件引用），缺失时报清文件名与引用测试。

全部用临时目录离线跑：不联网、不读令牌、不动真实仓库。

任务 #726（17:49 轮新版预检报 12 个缺失、套件未启动，全是误报）：
在 #719 的 6 项基础上加 8 项回归——①注释里的 .html 只是更长点分名
的前缀（.html.b64/.html.dec）或路径里的一段（/tmp/xxx-mut.html、
"tools.mjs / board.html"）时不算引用；②删掉规则③（引号裸 .html
不在读文件上下文时不算引用，如扩展名表里的 "a.html"）；③同一解析
器的候选数组（如 [console-v82.html, console-ui-712.html]）成一组，
任一存在即通过；④只写文件的行（writeFileSync 往临时目录建桩）
不算引用。#706 原案仍要拦（见 test_missing_html_blocks_suite_within_5s）。

跑法（仓库根目录）：
    python3 -m unittest discover -s tests -p test_run_tests_fixture_html.py
或随 run_tests.py 的 python 套件合跑。
跑基线对照：TEST_RUN_TESTS_SRC=<基线 run_tests.py 路径> \
    python3 -m unittest discover -s tests -p test_run_tests_fixture_html.py
（默认测同目录上一级的 run_tests.py；基线无 .html 扫描，至少 3 项失败，
见末尾“基线对照结果”。）
"""

import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get("TEST_RUN_TESTS_SRC",
                     os.path.join(HERE, "..", "run_tests.py"))

spec = importlib.util.spec_from_file_location("run_tests_under_test", SRC)
run_tests = importlib.util.module_from_spec(spec)
spec.loader.exec_module(run_tests)

# #706 界面测试的形状：头注点名同目录两个 html 夹具，代码里同目录读文件。
TEST_706 = (
    "// test_console_ui_706.mjs — #706 界面测试"
    "（夹具：同目录 console-ui-706.html、console-v80.html）。\n"
    'import test from "node:test";\n'
    'import assert from "node:assert/strict";\n'
    'import fs from "node:fs";\n'
    'import path from "node:path";\n'
    'import { fileURLToPath } from "node:url";\n'
    'const HERE = path.dirname(fileURLToPath(import.meta.url));\n'
    'const ui = fs.readFileSync(path.join(HERE, "console-ui-706.html"), "utf8");\n'
    'const v80 = fs.readFileSync(path.join(HERE, "console-v80.html"), "utf8");\n'
    'test("ui html contains title", () => { assert.match(ui, /<title>/); });\n'
    'test("v80 html contains title", () => { assert.match(v80, /<title>/); });\n'
)

TEST_OK = (
    'import test from "node:test";\n'
    'test("ok", () => {});\n'
)

HTML_DOC = "<!doctype html><html><head><title>t</title></head><body>x</body></html>\n"


def _write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


class FixtureHtmlTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="task-719-fixture-html-")
        self.root = self.tmp

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _repo(self, with_ui=True, with_v80=True, extra_tests=None):
        """最小仓库根：#706 形状的测试 + html 夹具（按需缺失）。"""
        _write(os.path.join(self.root, "tests", "test_console_ui_706.mjs"),
               TEST_706)
        _write(os.path.join(self.root, "tests", "test_ok.mjs"), TEST_OK)
        if with_ui:
            _write(os.path.join(self.root, "tests", "console-ui-706.html"),
                   HTML_DOC)
        if with_v80:
            _write(os.path.join(self.root, "tests", "console-v80.html"),
                   HTML_DOC)
        for name, content in (extra_tests or {}).items():
            _write(os.path.join(self.root, "tests", name), content)

    def test_header_comment_html_missing_reported(self):
        """头注点名的 html 缺失即报：文件名、引用测试与引用行齐全。"""
        self._repo(with_ui=False)
        problems = run_tests.check_fixtures(self.root)
        self.assertEqual(len(problems), 1, problems)
        p = problems[0]
        self.assertEqual(p["kind"], "missing")
        self.assertIn("console-ui-706.html", p["message"])
        self.assertIn("test_console_ui_706.mjs", p["message"])
        self.assertEqual(p["test_file"], "tests/test_console_ui_706.mjs")
        self.assertEqual(p["line"], 1)

    def test_code_reference_html_missing_reported(self):
        """代码同目录读文件的 html 缺失也报（头注不点名时仍能检出）。"""
        self._repo(with_ui=True, with_v80=True, extra_tests={
            "test_code_ref.mjs": (
                'import test from "node:test";\n'
                'import fs from "node:fs";\n'
                'const v = fs.readFileSync("console-extra.html", "utf8");\n'
                'test("ok", () => {});\n')})
        problems = run_tests.check_fixtures(self.root)
        missing = [p for p in problems
                   if "console-extra.html" in p["message"]]
        self.assertEqual(len(missing), 1, problems)
        self.assertIn("test_code_ref.mjs", missing[0]["message"])

    def test_fixtures_present_passes(self):
        """夹具齐全时预检放行（不误拦正常跑）。"""
        self._repo()
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_non_fixture_html_ignored(self):
        """非夹具 .html 不误报：URL、内联 HTML 片段、import 行。"""
        self._repo(extra_tests={
            "test_noise.mjs": (
                'import test from "node:test";\n'
                '// 参见 https://example.com/page.html 的说明。\n'
                'const s = \'<a href="other.html">x</a>\';\n'
                'test("ok", () => {});\n')})
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_missing_html_blocks_suite_within_5s(self):
        """端到端：删掉 console-ui-706.html 后跑 run_tests.py，预检即报
        缺失、套件未启动（退出码 2，无摘要写出）；补回后全套通过。"""
        self._repo(with_ui=False)
        summary = os.path.join(self.tmp, "summary.jsonl")
        proc = subprocess.run(
            [sys.executable, SRC, "--only", "tests-stubs",
             "--root", self.root, "--summary", summary],
            capture_output=True, text=True, timeout=60)
        self.assertEqual(proc.returncode, 2, proc.stdout + proc.stderr)
        self.assertIn("console-ui-706.html", proc.stderr)
        self.assertIn("test_console_ui_706.mjs", proc.stderr)
        self.assertIn("套件未启动", proc.stderr)
        self.assertFalse(os.path.exists(summary))
        # 补回后全套通过。
        _write(os.path.join(self.root, "tests", "console-ui-706.html"),
               HTML_DOC)
        proc = subprocess.run(
            [sys.executable, SRC, "--only", "tests-stubs",
             "--root", self.root, "--summary", summary],
            capture_output=True, text=True, timeout=60)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        with open(summary, encoding="utf-8") as f:
            lines = [json.loads(x) for x in f if x.strip()]
        self.assertEqual(len(lines), 1)
        self.assertEqual(lines[0]["suite"], "tests-stubs")
        self.assertEqual(lines[0]["failed"], 0)

    # —— 任务 #726 回归（17:49 轮 12 个误报，三类） ——
    # 每项在修后版全过、在 #719 基线至少 3 项失败（见末尾基线对照）。

    def test_726_b64_suffix_in_comment_not_a_reference(self):
        """#726①：注释里 .html 只是 .b64 交付件的前缀时不算引用。"""
        self._repo(extra_tests={
            "test_b64_note.mjs": (
                "// 测交付件 console-ui-701.html.b64 解码后的真实代码。\n"
                'import test from "node:test";\n'
                'test("ok", () => {});\n')})
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_726_dec_suffix_in_comment_not_a_reference(self):
        """#726①：注释里 .html 只是 .dec 基线的前缀时不算引用。"""
        self._repo(extra_tests={
            "test_dec_note.mjs": (
                "// 依赖：基线 server.mjs.dec 与 console-v36.html.dec。\n"
                'import test from "node:test";\n'
                'test("ok", () => {});\n')})
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_726_path_segment_in_comment_not_a_reference(self):
        """#726①：注释里 .html 只是路径里的一段时不算引用
        （/tmp/xxx-mut.html、"tools.mjs / board.html" 里的 board.html）。"""
        self._repo(extra_tests={
            "test_path_note.mjs": (
                "// 改坏验证：CONSOLE_V36_HTML=/tmp/xxx-mut.html node --test x.mjs\n"
                "// 最小 tools.mjs / board.html 桩——/api/events 路由不走 MCP 工具层\n"
                'import test from "node:test";\n'
                'test("ok", () => {});\n')})
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_726_quoted_bare_html_without_file_access_not_a_reference(self):
        """#726②：引号里不在读文件上下文的裸 .html 字符串不算引用
        （扩展名表里的 "a.html"）。"""
        self._repo(extra_tests={
            "test_ext_list.mjs": (
                'import test from "node:test";\n'
                'const exts = ["a.txt", "a.md", "a.py", "a.js", "a.mjs",'
                ' "a.json", "a.html"];\n'
                'test("ok", () => { for (const n of exts) { void n; } });\n')})
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_726_candidate_array_one_present_passes(self):
        """#726③：同一解析器的候选数组二选一，任一存在即通过。"""
        self._repo(extra_tests={
            "test_candidates.mjs": (
                'import test from "node:test";\n'
                'import fs from "node:fs";\n'
                'import path from "node:path";\n'
                'const HERE = ".";\n'
                'function resolveUiSource() {\n'
                '  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;\n'
                '  for (const cand of [\n'
                '    path.join(HERE, "..", "console-v82.html"),\n'
                '    path.join(HERE, "console-ui-712.html"),\n'
                '  ]) {\n'
                '    if (fs.existsSync(cand)) return cand;\n'
                '  }\n'
                '  throw new Error("console-ui-712.html not found");\n'
                '}\n'
                'test("ok", () => { void resolveUiSource; });\n')})
        _write(os.path.join(self.root, "console-v82.html"), HTML_DOC)
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_726_candidate_array_header_plus_array_one_present_passes(self):
        """#726③真实形状：头注点名 console-ui-712.html、解析器候选数组
        [console-v82.html, console-ui-712.html]，仓库根有 console-v82.html
        即通过（头注点名并入同一候选组，不再当必填）。"""
        self._repo(extra_tests={
            "test_candidates_real.mjs": (
                "// 基线 console-v81.html -> 改后 console-ui-712.html。\n"
                'import test from "node:test";\n'
                'import fs from "node:fs";\n'
                'import path from "node:path";\n'
                'const HERE = ".";\n'
                'function resolveUiSource() {\n'
                '  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;\n'
                '  for (const cand of [\n'
                '    path.join(HERE, "..", "console-v82.html"),\n'
                '    path.join(HERE, "console-ui-712.html"),\n'
                '  ]) {\n'
                '    if (fs.existsSync(cand)) return cand;\n'
                '  }\n'
                '  throw new Error("console-ui-712.html not found");\n'
                '}\n'
                'test("ok", () => { void resolveUiSource; });\n')})
        _write(os.path.join(self.root, "console-v82.html"), HTML_DOC)
        _write(os.path.join(self.root, "console-v81.html"), HTML_DOC)
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_726_candidate_array_all_missing_reports_one_problem(self):
        """#726③：候选数组全部缺失时只报一条，列出全部候选。"""
        self._repo(extra_tests={
            "test_candidates.mjs": (
                'import test from "node:test";\n'
                'import fs from "node:fs";\n'
                'import path from "node:path";\n'
                'const HERE = ".";\n'
                'function resolveUiSource() {\n'
                '  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;\n'
                '  for (const cand of [\n'
                '    path.join(HERE, "..", "console-v82.html"),\n'
                '    path.join(HERE, "console-ui-712.html"),\n'
                '  ]) {\n'
                '    if (fs.existsSync(cand)) return cand;\n'
                '  }\n'
                '  throw new Error("console-ui-712.html not found");\n'
                '}\n'
                'test("ok", () => { void resolveUiSource; });\n')})
        problems = run_tests.check_fixtures(self.root)
        self.assertEqual(len(problems), 1, problems)
        self.assertIn("console-v82.html", problems[0]["message"])
        self.assertIn("console-ui-712.html", problems[0]["message"])

    def test_726_write_only_line_not_a_reference(self):
        """#726④：只写文件的行往临时目录建桩（如 board.html）不算引用。"""
        self._repo(extra_tests={
            "test_write_stub.mjs": (
                'import test from "node:test";\n'
                'import fs from "node:fs";\n'
                'import path from "node:path";\n'
                'import os from "node:os";\n'
                'const hdir = fs.mkdtempSync(path.join(os.tmpdir(), "x-"));\n'
                'fs.writeFileSync(path.join(hdir, \'board.html\'),'
                ' "<!doctype html><title>stub</title>");\n'
                'test("ok", () => { void hdir; });\n')})
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_mjs_precheck_still_works(self):
        """回归：.mjs 夹具预检不受影响（缺失 server-v99x.mjs 仍报）。"""
        self._repo(extra_tests={
            "test_mjs_ref.mjs": (
                'import test from "node:test";\n'
                'import path from "node:path";\n'
                'const HERE = ".";\n'
                'const s = path.join(HERE, "..", "server-v99x.mjs");\n'
                'test("dummy", () => {});\n')})
        problems = run_tests.check_fixtures(self.root)
        missing = [p for p in problems if "server-v99x.mjs" in p["message"]]
        self.assertEqual(len(missing), 1, problems)


if __name__ == "__main__":
    unittest.main(verbosity=2)


# —— 基线对照结果 ——
# 新版（run_tests.py，任务 #726）：14 项全过。
# #719 基线（TEST_RUN_TESTS_SRC=<任务目录>/run_tests-719.py）：
#   8 项失败——全部 8 项 #726 回归项（.b64 前缀、.dec 前缀、路径里
#   的一段、引号裸 .html、候选数组二选一、头注+候选数组真实形状、
#   候选全缺失只报一条、只写文件行），其余 6 项 #719 原项通过。
#   ≥3 项失败，检出误拦成立。
# 更早的 #719 前基线（无 .html 扫描）另有 3 项失败（头注点名 html
# 缺失未报、代码引用 html 缺失未报、缺失 html 未能拦住套件——基线
# 跑到测试文件才在顶层失败），其余 3 项通过。
