#!/usr/bin/env python3
"""tests/test_run_tests_fixture_git_1003.py — 夹具从 Git 历史物化（任务 #1003）。

规格：仓库根历史文件删除后，缺失夹具由预检从 Git 历史物化到临时
目录、期望路径建临时链接、跑完清理、根目录不留历史文件；历史也
找不到仍真缺失失败；预检输出区分现存／已物化／真缺失三类计数。
全部用临时 Git 仓库离线跑，不联网、不读令牌、不动真实仓库。

跑法（仓库根目录）：
    python3 -m unittest discover -s tests -p test_run_tests_fixture_git_1003.py
"""
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import run_tests


def _write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def _git(root, *args):
    subprocess.run(["git", "-C", root] + list(args), check=True,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def _mjs_ref(basename):
    return (
        'import test from "node:test";\n'
        'import fs from "node:fs";\n'
        'import path from "node:path";\n'
        'const HERE = ".";\n'
        'const src = fs.readFileSync(path.join(HERE, "..", "%s"), "utf8");\n'
        'test("dummy", () => {});\n' % basename)


class FixtureGitMaterializeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="task-1003-fixture-git-")
        self.root = os.path.join(self.tmp, "repo")
        self.mat = os.path.join(self.tmp, "materialized")
        os.makedirs(os.path.join(self.root, "tests"))
        _git(self.root, "init", "-q")
        _git(self.root, "config", "user.email", "t@example.invalid")
        _git(self.root, "config", "user.name", "t")
        _write(os.path.join(self.root, ".gitignore"), "__pycache__/\n")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _commit_all(self, msg):
        _git(self.root, "add", "-A")
        _git(self.root, "commit", "-q", "-m", msg)

    def _status(self):
        out = subprocess.run(["git", "-C", self.root, "status",
                              "--porcelain"], check=True,
                             stdout=subprocess.PIPE)
        return out.stdout.decode()

    def _check(self):
        report = {}
        problems = run_tests.check_fixtures(
            self.root, materialize_dir=self.mat, report=report)
        return problems, report

    def test_deleted_fixture_materialized_and_cleaned(self):
        _write(os.path.join(self.root, "server-old.mjs"), "// old v1\n")
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _mjs_ref("server-old.mjs"))
        self._commit_all("add fixture")
        os.unlink(os.path.join(self.root, "server-old.mjs"))
        self._commit_all("delete history fixture")
        self.assertEqual(self._status(), "")
        problems, report = self._check()
        self.assertEqual(problems, [])
        self.assertEqual(len(report["existing"]), 0)
        self.assertEqual(len(report["materialized"]), 1)
        self.assertEqual(len(report["missing"]), 0)
        # 期望路径可读，内容来自 Git 历史；物化物在临时目录。
        with open(os.path.join(self.root, "server-old.mjs")) as f:
            self.assertEqual(f.read(), "// old v1\n")
        self.assertTrue(report["materialized"][0]["materialized_path"]
                        .startswith(self.mat))
        removed = run_tests.cleanup_materialized_fixtures(report)
        self.assertEqual(removed, len(report["links"]))
        self.assertFalse(os.path.lexists(
            os.path.join(self.root, "server-old.mjs")))
        # 跑完根目录不新增历史文件，git status 干净。
        self.assertEqual(self._status(), "")

    def test_truly_missing_still_fails(self):
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _mjs_ref("server-never-existed.mjs"))
        self._commit_all("ref only")
        problems, report = self._check()
        self.assertEqual(len(problems), 1)
        self.assertEqual(problems[0]["kind"], "missing")
        self.assertEqual(len(report["missing"]), 1)
        self.assertEqual(len(report["materialized"]), 0)
        self.assertEqual(report["links"], [])
        self.assertFalse(os.path.lexists(
            os.path.join(self.root, "server-never-existed.mjs")))

    def test_existing_fixture_counted_not_materialized(self):
        _write(os.path.join(self.root, "server-here.mjs"), "// here\n")
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _mjs_ref("server-here.mjs"))
        self._commit_all("add")
        problems, report = self._check()
        self.assertEqual(problems, [])
        self.assertEqual(len(report["existing"]), 1)
        self.assertEqual(len(report["materialized"]), 0)
        self.assertEqual(report["links"], [])
        text = run_tests.format_fixture_precheck_report(report)
        self.assertIn("现存 1 组", text)
        self.assertIn("已从 Git 历史物化 0 组", text)
        self.assertIn("真缺失 0 组", text)

    def test_latest_historical_version_wins(self):
        path = os.path.join(self.root, "server-old.mjs")
        _write(path, "// v1\n")
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _mjs_ref("server-old.mjs"))
        self._commit_all("v1")
        _write(path, "// v2 latest\n")
        self._commit_all("v2")
        os.unlink(path)
        self._commit_all("delete")
        problems, report = self._check()
        self.assertEqual(problems, [])
        with open(path) as f:
            self.assertEqual(f.read(), "// v2 latest\n")
        run_tests.cleanup_materialized_fixtures(report)

    def test_path_with_spaces_and_special_chars(self):
        name = "server-a b(c)+d.mjs"  # 空格/括号/加号；方括号按既有占位口径不认
        _write(os.path.join(self.root, name), "// special\n")
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _mjs_ref(name))
        self._commit_all("add special")
        os.unlink(os.path.join(self.root, name))
        self._commit_all("delete special")
        problems, report = self._check()
        self.assertEqual(problems, [])
        self.assertEqual(len(report["materialized"]), 1)
        with open(os.path.join(self.root, name)) as f:
            self.assertEqual(f.read(), "// special\n")
        run_tests.cleanup_materialized_fixtures(report)
        self.assertEqual(self._status(), "")

    def test_deleted_html_fixture_materialized(self):
        _write(os.path.join(self.root, "console-v20.html"),
               "<html>v20</html>\n")
        _write(os.path.join(self.root, "tests", "test_ui.mjs"),
               '// 夹具：同目录 console-v20.html\n'
               'import test from "node:test";\n'
               'test("dummy", () => {});\n')
        self._commit_all("add html")
        os.unlink(os.path.join(self.root, "console-v20.html"))
        self._commit_all("delete html")
        problems, report = self._check()
        self.assertEqual(problems, [])
        self.assertEqual(len(report["materialized"]), 1)
        with open(os.path.join(self.root, "console-v20.html")) as f:
            self.assertEqual(f.read(), "<html>v20</html>\n")
        run_tests.cleanup_materialized_fixtures(report)
        self.assertEqual(self._status(), "")

    def test_candidate_group_materializes_recoverable_member(self):
        # server-v64.mjs 与 .b64 同组候选：历史里只有 .b64，
        # 物化的应是 .b64 本身，不是把内容串到 .mjs 名下。
        _write(os.path.join(self.root, "server-v64.mjs.b64"),
               "L3Y2NAo=\n")
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               'import test from "node:test";\n'
               'const HERE = ".";\n'
               'const a = path.join(HERE, "..", "server-v64.mjs");\n'
               'const b = path.join(HERE, "..", "server-v64.mjs.b64");\n'
               'test("dummy", () => {});\n')
        self._commit_all("add b64")
        os.unlink(os.path.join(self.root, "server-v64.mjs.b64"))
        self._commit_all("delete b64")
        problems, report = self._check()
        self.assertEqual(problems, [])
        self.assertEqual(report["materialized"][0]["basename"],
                         "server-v64.mjs.b64")
        with open(os.path.join(self.root, "server-v64.mjs.b64")) as f:
            self.assertEqual(f.read(), "L3Y2NAo=\n")
        self.assertFalse(os.path.lexists(
            os.path.join(self.root, "server-v64.mjs")))
        run_tests.cleanup_materialized_fixtures(report)
        self.assertEqual(self._status(), "")

    def test_no_git_repo_missing_not_silently_skipped(self):
        plain = os.path.join(self.tmp, "plain")
        _write(os.path.join(plain, "tests", "test_a.mjs"),
               _mjs_ref("server-old.mjs"))
        report = {}
        problems = run_tests.check_fixtures(
            plain, materialize_dir=self.mat, report=report)
        self.assertEqual(len(problems), 1)
        self.assertEqual(problems[0]["kind"], "missing")
        self.assertEqual(len(report["missing"]), 1)

    def test_main_materializes_for_suite_and_cleans_up(self):
        _write(os.path.join(self.root, "server-old.mjs"), "// old\n")
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _mjs_ref("server-old.mjs"))
        _write(os.path.join(self.root, "tests", "test_read_fixture.py"),
               "import os, unittest\n"
               "class T(unittest.TestCase):\n"
               "    def test_fixture_readable(self):\n"
               "        p = os.path.join(os.path.dirname("
               "os.path.dirname(os.path.abspath(__file__))),"
               " 'server-old.mjs')\n"
               "        with open(p) as f:\n"
               "            self.assertEqual(f.read(), '// old\\n')\n")
        self._commit_all("add")
        os.unlink(os.path.join(self.root, "server-old.mjs"))
        self._commit_all("delete")
        summary = os.path.join(self.tmp, "summary.jsonl")
        code = run_tests.main(["--only", "python", "--root", self.root,
                               "--summary", summary])
        self.assertEqual(code, 0)
        # 跑完临时链接已清理，根目录无历史文件，git status 干净。
        self.assertFalse(os.path.lexists(
            os.path.join(self.root, "server-old.mjs")))
        self.assertEqual(self._status(), "")


if __name__ == "__main__":
    unittest.main()
