#!/usr/bin/env python3
"""任务 #967：夹具预检占位符误认根治测试。

用临时目录构造样本仓库（tests/test_*.mjs + 可选夹具），只调
run_tests.check_fixtures，不跑全套、不碰真实 tests/。

被测 run_tests.py 路径：环境变量 RUN_TESTS_PATH 优先，否则取本文件
上两级目录的 run_tests.py（交付布局 task-967/tests/ 与仓库布局
tests/ 均成立）。基线对照：RUN_TESTS_PATH 指向基线 run_tests.py
再跑一遍，占位符两例与原文行报告须在基线失败。
"""
import importlib.util
import os
import tempfile
import unittest


def _load_run_tests():
    path = os.environ.get("RUN_TESTS_PATH") or os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "run_tests.py")
    spec = importlib.util.spec_from_file_location(
        "run_tests_under_test", os.path.normpath(path))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


run_tests = _load_run_tests()


class FixturePrecheckPlaceholder967(unittest.TestCase):
    def check(self, test_source, fixtures=()):
        """在临时仓库里放一个测试文件与给定夹具，返回预检问题清单。"""
        with tempfile.TemporaryDirectory() as root:
            tests_dir = os.path.join(root, "tests")
            os.makedirs(tests_dir)
            with open(os.path.join(tests_dir, "test_sample.mjs"), "w",
                      encoding="utf-8") as f:
                f.write(test_source)
            for name in fixtures:
                with open(os.path.join(tests_dir, name), "w",
                          encoding="utf-8") as f:
                    f.write("<html></html>\n")
            return run_tests.check_fixtures(root)

    def test_bracket_placeholder_comment_passes(self):
        # #957/#960 形态：方括号包裹的 console 路径只是形状示例。
        problems = self.check(
            "// 用法示例：把 [console-v999.html] 换成实际夹具名\n"
            "import test from 'node:test';\n")
        self.assertEqual(problems, [])

    def test_bracket_path_placeholder_comment_passes(self):
        problems = self.check(
            "// 夹具路径形状：[path/to/console-v999.html]\n"
            "// 或 [../console-v998.html]\n"
            "import test from 'node:test';\n")
        self.assertEqual(problems, [])

    def test_path_to_placeholder_passes(self):
        problems = self.check(
            "// 夹具：path-to-console-v999.html（占位名）\n"
            "const p = fs.readFileSync('path-to/console-v998.html');\n"
            "const q = fs.readFileSync('[console-v997.html]');\n")
        self.assertEqual(problems, [])

    def test_no_such_negative_fixture_passes(self):
        # 负面用例故意指向不存在文件（no-such- 前缀约定），
        # 预检不得误拦；同文件真实缺失仍须拦（防一刀切）。
        problems = self.check(
            "try { resolveHtml(path.join(ROOT, "
            "'no-such-console-1891.html')); } catch {}\n"
            "const s = fs.readFileSync("
            "path.join(HERE, 'console-v81.html'), 'utf8');\n")
        self.assertEqual(len(problems), 1)
        self.assertIn("console-v81.html", problems[0]["message"])

    def test_b64_alternative_comment_passes(self):
        # batch1913 合入后实证：注释写「console-ui-756.html（.b64）明文」
        # 是明文/.b64 二选一的候选说明，代码候选首项为现行 console.html，
        # 预检不得把该注释词当必填夹具；同文件真实缺失仍须拦。
        problems = self.check(
            "// 或同目录 / 上级的 console-ui-756.html（.b64）明文。\n"
            "// 夹具：同目录 console-v80.html\n")
        self.assertEqual(len(problems), 1)
        self.assertIn("console-v80.html", problems[0]["message"])

    def test_same_candidate_in_two_alt_groups_passes(self):
        # batch1913 实证：console.html 先出现在别的候选组、后又与
        # console-ui-756.html 同组二选一；去重不得把后一组只剩
        # 缺失成员。console.html 在场时两组都应通过。
        problems = self.check(
            "const A = [\n"
            "  path.join(HERE, 'console-v119.html'),\n"
            "  path.join(HERE, 'console.html'),\n"
            "];\n"
            "const B = [\n"
            "  path.join(HERE, '..', 'console', 'console.html'),\n"
            "  path.join(HERE, '..', 'task-756', 'console-ui-756.html'),\n"
            "];\n",
            fixtures=("console.html",))
        self.assertEqual(problems, [])

    def test_header_real_fixture_missing_still_blocked(self):
        # 头注点名的真实实名不得一刀切忽略注释。
        problems = self.check(
            "// 夹具：同目录 console-v80.html\n"
            "import test from 'node:test';\n")
        self.assertEqual(len(problems), 1)
        self.assertEqual(problems[0]["kind"], "missing")
        self.assertIn("console-v80.html", problems[0]["message"])

    def test_code_real_reference_missing_still_blocked(self):
        problems = self.check(
            "const s = fs.readFileSync(\n"
            "  path.join(HERE, 'console-v81.html'), 'utf8');\n")
        self.assertEqual(len(problems), 1)
        self.assertEqual(problems[0]["kind"], "missing")
        self.assertIn("console-v81.html", problems[0]["message"])

    def test_block_reports_file_line_and_original_text(self):
        problems = self.check(
            "// 第一行\n"
            "// 夹具：同目录 console-v80.html，缺失应报原文\n"
            "import test from 'node:test';\n")
        self.assertEqual(len(problems), 1)
        message = problems[0]["message"]
        self.assertIn("test_sample.mjs", message)
        self.assertIn("第 2 行", message)
        self.assertIn(
            "// 夹具：同目录 console-v80.html，缺失应报原文", message)
        self.assertEqual(problems[0].get("line_text"),
                         "// 夹具：同目录 console-v80.html，缺失应报原文")

    def test_fixture_present_unaffected(self):
        problems = self.check(
            "// 夹具：同目录 console-v80.html\n"
            "const s = fs.readFileSync(\n"
            "  path.join(HERE, 'console-v80.html'), 'utf8');\n",
            fixtures=("console-v80.html",))
        self.assertEqual(problems, [])

    def test_url_and_template_placeholder_not_recognised(self):
        # 既有口径回归：URL 与模板占位符不认。
        problems = self.check(
            "// 参考 https://example.com/console-v999.html\n"
            "const s = fs.readFileSync(`tpl-${name}.html`);\n"
            "const t = fs.readFileSync('${dir}/console-v998.html');\n")
        self.assertEqual(problems, [])

    def test_runtime_stub_bare_name_not_recognised(self):
        # 既有口径回归：writeFileSync 建的运行时桩裸名不认。
        problems = self.check(
            "fs.writeFileSync(path.join(tmp, 'board.html'), '<html>');\n")
        self.assertEqual(problems, [])

    def test_placeholder_does_not_mask_real_reference(self):
        # 同名先以占位出现、后头注实名点名：真缺失仍须拦。
        problems = self.check(
            "// 示例：[console-v80.html]\n"
            "// 夹具：同目录 console-v80.html\n")
        self.assertEqual(len(problems), 1)
        self.assertIn("console-v80.html", problems[0]["message"])
        self.assertEqual(problems[0]["line"], 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
