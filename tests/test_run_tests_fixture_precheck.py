#!/usr/bin/env python3
"""tests/test_run_tests_fixture_precheck.py — run_tests.py 夹具预检测试（任务 #648，#650 返工）。

只测预检相关处，不改计数口径与套件行为。全部用临时目录离线跑：
不联网、不读令牌、不动真实仓库。

#650 返工（总管已核实 #648 的基线错版判断误报）：删掉两条旧判断——
引用旧版本号即错版、server.mjs 与最新版本基线比对内容；候选列表
（如 resolveBaseline 的候选）按“任一存在即通过”判，只有同一组
候选全部不存在才报缺失，并报全部候选与引用行。缺失判断保留。

跑法（仓库根目录）：
    python3 -m unittest discover -s tests -p test_run_tests_fixture_precheck.py
或随 run_tests.py 的 python 套件合跑。
"""
import base64
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import run_tests

SERVER_V69 = b"// fake server v69 baseline\n"
SERVER_V69_B64 = base64.b64encode(SERVER_V69).decode()


def _write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def _fixture_test_mjs(server_line):
    """一行引用 server-auto-reassign-live.mjs 的测试文件内容。"""
    return (
        'import test from "node:test";\n'
        'import path from "node:path";\n'
        'const HERE = ".";\n'
        '%s\n'
        'test("dummy", () => {});\n' % server_line
    )


def _resolve_baseline_mjs():
    """真实 resolveBaseline 的形状（#650 证据：inquiry 测试第 523 行起）。

    候选分多行写：先 push server-v64.mjs，再在 for 循环的数组里列
    server-v64.mjs.b64 回落候选。注意第二行数组续行没有 ".."，与
    真实文件一致（扫描只认带 ".." 的行，首行已足够定位该候选）。
    """
    return (
        'import test from "node:test";\n'
        'import path from "node:path";\n'
        'const HERE = ".";\n'
        'function resolveBaseline() {\n'
        '  const candidates = [];\n'
        '  candidates.push(path.join(HERE, "..", "server-v64.mjs"));\n'
        '  for (const cand of [path.join(HERE, "..", '
        '"server-v64.mjs.b64"),\n'
        '    path.join(HERE, "server-v64.mjs.b64")]) {\n'
        '    if (fs.existsSync(cand)) return fs.readFileSync(cand, "utf8");\n'
        '  }\n'
        '  return null;\n'
        '}\n'
        'test("dummy", () => {});\n'
    )


class FixturePrecheckTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="task-650-precheck-")
        self.root = self.tmp

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _complete_root(self):
        """夹具齐全的最小仓库根：一个引用夹具的 mjs 测试 + 夹具本身。"""
        _write(os.path.join(self.root, "server-auto-reassign-live.mjs"),
               "// live server\n")
        _write(os.path.join(self.root, "server-v69.mjs.b64"), SERVER_V69_B64)
        _write(os.path.join(self.root, "server.mjs"),
               SERVER_V69.decode())
        _write(os.path.join(self.root, "core.mjs"), "// core\n")
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _fixture_test_mjs(
                   'const s = path.join(HERE, "..", '
                   '"server-auto-reassign-live.mjs");'))
        _write(os.path.join(self.root, "verify", "test_b.mjs"),
               'import test from "node:test";\n'
               'const c = "../core.mjs";\ntest("dummy", () => {});\n')

    def test_missing_fixture_reported_with_filename(self):
        # 1. 直接引用缺失：报出缺失文件名。
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _fixture_test_mjs(
                   'const s = path.join(HERE, "..", '
                   '"server-auto-reassign-live.mjs");'))
        problems = run_tests.check_fixtures(self.root)
        self.assertEqual(len(problems), 1)
        self.assertEqual(problems[0]["kind"], "missing")
        self.assertIn("server-auto-reassign-live.mjs",
                      problems[0]["message"])
        self.assertEqual(problems[0]["reference"],
                         "server-auto-reassign-live.mjs")

    def test_missing_fixture_reports_referencing_line(self):
        # 2. 引用行定位：报出测试文件与引用行号。
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _fixture_test_mjs(
                   'const s = path.join(HERE, "..", '
                   '"server-auto-reassign-live.mjs");'))
        problems = run_tests.check_fixtures(self.root)
        self.assertEqual(len(problems), 1)
        # 引用在第 4 行（3 行 import/常量 + 引用行）。
        self.assertEqual(problems[0]["line"], 4)
        self.assertEqual(problems[0]["test_file"],
                         os.path.join("tests", "test_a.mjs"))
        self.assertIn("第 4 行", problems[0]["message"])

    def test_old_version_baseline_not_wrong_version(self):
        # 3. 旧版本基线不判错版（#650）：引用 server-v68.mjs，而仓库根
        #    最高版本是 v69（server-v69.mjs.b64 存在），旧版本基线是
        #    合法的 diff 目标，不报基线错版。
        self._complete_root()
        _write(os.path.join(self.root, "server-v68.mjs"),
               "// fake server v68\n")
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _fixture_test_mjs(
                   'const s = path.join(HERE, "..", '
                   '"server-v68.mjs");'))
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_server_mjs_not_compared_to_latest_baseline(self):
        # 4. server.mjs 不与最新基线比对（#650）：仓库根 server.mjs 是
        #    12 月 3 日钉住的旧版共享夹具，内容与 v69 基线解码不一致
        #    也不报基线错版。
        self._complete_root()
        _write(os.path.join(self.root, "server.mjs"),
               "// old server, not v69\n")
        # 基线核对只对被引用的文件做：再加一个引用 server.mjs 的测试。
        _write(os.path.join(self.root, "verify", "test_c.mjs"),
               'import test from "node:test";\n'
               'const b = "../server.mjs";\ntest("dummy", () => {});\n')
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_candidate_list_one_present_passes(self):
        # 5. 候选列表有其一不报缺（#650）：resolveBaseline 的候选
        #    server-v64.mjs 存在、server-v64.mjs.b64 不存在时放行。
        _write(os.path.join(self.root, "server-v64.mjs"),
               "// fake server v64\n")
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _resolve_baseline_mjs())
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_candidate_list_all_missing_reports_all_candidates(self):
        # 6. 候选列表全部缺失才报缺失（#650）：同一组候选都不存在时
        #    只报一条缺失，列出全部候选与各自的引用行。
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _resolve_baseline_mjs())
        problems = run_tests.check_fixtures(self.root)
        self.assertEqual(len(problems), 1)
        self.assertEqual(problems[0]["kind"], "missing")
        self.assertIn("server-v64.mjs", problems[0]["message"])
        self.assertIn("server-v64.mjs.b64", problems[0]["message"])
        self.assertIn("第 6 行", problems[0]["message"])
        self.assertIn("第 7 行", problems[0]["message"])
        self.assertEqual(len(problems[0]["candidates"]), 2)

    def test_direct_versioned_baseline_missing(self):
        # 7. 直接引用缺失（版本化）：删掉 server-v68.mjs（quota 测试
        #    的直接基线）后报缺失文件名与引用行。
        self._complete_root()
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _fixture_test_mjs(
                   'const s = path.join(HERE, "..", '
                   '"server-v68.mjs");'))
        problems = run_tests.check_fixtures(self.root)
        self.assertEqual(len(problems), 1)
        self.assertEqual(problems[0]["kind"], "missing")
        self.assertIn("server-v68.mjs", problems[0]["message"])
        self.assertEqual(problems[0]["line"], 4)
        self.assertIn("第 4 行", problems[0]["message"])

    def test_complete_fixtures_pass_through(self):
        # 8. 夹具齐全时放行：预检返回空清单。
        self._complete_root()
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_non_fixture_strings_ignored(self):
        # 9. 非夹具引号串不触发：import 模块名、URL、普通 .json 不报。
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               'import test from "node:test";\n'
               'const u = "https://example.invalid/x.mjs";\n'
               'const j = "data.json";\n'
               'test("dummy", () => {});\n')
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_runtime_temp_file_not_a_fixture(self):
        # 10. 运行时临时文件不触发：path.join(tmp, "server-under-test.mjs")
        # 是测试运行时在临时目录里生成的文件，不是仓库根夹具（#647）。
        self._complete_root()
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _fixture_test_mjs(
                   'const s = path.join(HERE, "..", '
                   '"server-auto-reassign-live.mjs");\n'
                   'const tmpFile = path.join(tmp, '
                   '"server-under-test.mjs");'))
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_baseline_b64_reference_matches(self):
        # 11. 引用 server-v69.mjs.b64 本身存在时放行。
        self._complete_root()
        _write(os.path.join(self.root, "tests", "test_a.mjs"),
               _fixture_test_mjs(
                   'const s = "../server-v69.mjs.b64";'))
        self.assertEqual(run_tests.check_fixtures(self.root), [])

    def test_missing_fixture_blocks_suite_within_5s(self):
        # 12. 端到端：删掉一个夹具文件重跑，5 秒内报缺失文件名与引用行，
        #     套件不启动（不写摘要文件），退出码 2。
        self._complete_root()
        os.remove(os.path.join(self.root,
                               "server-auto-reassign-live.mjs"))
        script = os.path.join(self.root, "run_tests.py")
        shutil.copyfile(run_tests.__file__, script)
        summary = os.path.join(self.root, "tests", "run-summary.jsonl")
        start = time.monotonic()
        proc = subprocess.run(
            [sys.executable, script, "--root", self.root],
            capture_output=True, text=True, timeout=30)
        elapsed = time.monotonic() - start
        self.assertLess(elapsed, 5)
        self.assertEqual(proc.returncode, 2)
        combined = proc.stdout + proc.stderr
        self.assertIn("server-auto-reassign-live.mjs", combined)
        self.assertIn("第 4 行", combined)
        self.assertFalse(os.path.exists(summary),
                         "预检失败时套件不应启动、不应写摘要")

    def test_complete_fixtures_full_run_still_passes(self):
        # 13. 端到端：夹具齐全时预检不影响正常跑，四套仍全过。
        # (#731 后默认四套：探针层在夹具根里也要有脚本，否则探针层
        # 以 exit 2 明确失败、整轮 returncode 为 1；此处放一个只打
        # PASS 行的假探针，不碰现网。)
        self._complete_root()
        _write(os.path.join(self.root, "tests", "probe_console_live.py"),
               "import json\n"
               "print(json.dumps({\"url\": \"http://127.0.0.1:9/x\", "
               "\"homepageStatus\": 200, \"viewports\": "
               "{\"1600x900\": {\"heights\": {\"overview\": 900}, "
               "\"scrollWidths\": {\"overview\": 1600}, "
               "\"screenshot\": \"\"}} , \"failures\": [], "
               "\"result\": \"PASS\"}))\n")
        _write(os.path.join(self.root, "tests", "test_dummy.py"),
               "import unittest\n\n\n"
               "class DummyTests(unittest.TestCase):\n"
               "    def test_ok(self):\n"
               "        self.assertTrue(True)\n")
        _write(os.path.join(self.root, "tests", "test_dummy.mjs"),
               'import test from "node:test";\n'
               'test("dummy", () => {});\n')
        _write(os.path.join(self.root, "verify", "test_dummy.mjs"),
               'import test from "node:test";\n'
               'test("dummy", () => {});\n')
        # verify 里的 test_b.mjs 引用 core.mjs（存在），tests 里的
        # test_a.mjs 引用 server-auto-reassign-live.mjs（存在）。
        script = os.path.join(self.root, "run_tests.py")
        shutil.copyfile(run_tests.__file__, script)
        proc = subprocess.run(
            [sys.executable, script, "--root", self.root],
            capture_output=True, text=True, timeout=120)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        summary = os.path.join(self.root, "tests", "run-summary.jsonl")
        self.assertTrue(os.path.exists(summary))
        with open(summary, encoding="utf-8") as f:
            lines = [line for line in f if line.strip()]
        self.assertEqual(len(lines), 4)


if __name__ == "__main__":
    unittest.main()
