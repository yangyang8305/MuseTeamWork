#!/usr/bin/env python3
"""credential_candidate_check.py 测试（任务 #1129）。

临时目录构造三类样本，不依赖真实仓库、不读任何凭证内容：
只 worker 候选命中、双候选不命中、写死 agent 命中，及退出码/--json。
运行：python3 -m unittest discover -s tests -v（在 task-1129/ 下）
或 python3 tests/test_credential_candidate_check.py
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..",
                      "credential_candidate_check.py")


def run_check(root, *extra):
    return subprocess.run(
        [sys.executable, SCRIPT, "--root", root, *extra],
        capture_output=True, text=True)


class CredentialCandidateCheckTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, name, text):
        path = os.path.join(self.root, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        return path

    def hits_json(self, proc):
        return json.loads(proc.stdout)["hits"]

    # --- 三类样本判定 -------------------------------------------------
    def test_only_worker_candidate_hits(self):
        self.write("a.py", 'TOKEN = "worker-token.txt"\n')
        proc = run_check(self.root, "--json")
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        hits = self.hits_json(proc)
        self.assertEqual(len(hits), 1)
        self.assertEqual(hits[0]["type"], "only-worker-token-candidate")
        self.assertEqual(hits[0]["path"], "a.py")
        self.assertEqual(hits[0]["line"], 1)

    def test_dual_candidate_no_hit(self):
        self.write("a.py",
                   'CANDIDATES = ["worker-token.txt",\n'
                   '              "chovy-agent-token.txt"]\n')
        proc = run_check(self.root, "--json")
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertEqual(self.hits_json(proc), [])

    def test_hardcoded_agent_bare_hits(self):
        self.write("a.py", 'CMD = "run --agent=worker-01 now"\n')
        proc = run_check(self.root, "--json")
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        hits = self.hits_json(proc)
        self.assertEqual([h["type"] for h in hits],
                         ["hardcoded-agent-worker-01"])

    def test_hardcoded_agent_assignment_hits(self):
        self.write("a.py", 'AGENT = "worker-01"\n')
        self.write("b.py", "agent='worker-01'\n")
        proc = run_check(self.root, "--json")
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        hits = self.hits_json(proc)
        self.assertEqual(sorted(h["path"] for h in hits), ["a.py", "b.py"])
        self.assertTrue(all(h["type"] == "hardcoded-agent-worker-01"
                            for h in hits))

    def test_hardcoded_agent_dict_hits(self):
        self.write("a.py", 'payload = {"agent": "worker-01", "id": 1}\n')
        proc = run_check(self.root, "--json")
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        self.assertEqual(self.hits_json(proc)[0]["type"],
                         "hardcoded-agent-worker-01")

    # --- 对齐逻辑豁免 -------------------------------------------------
    def test_fleet_bus_agent_alignment_no_hit(self):
        self.write("a.py",
                   'import os\n'
                   'AGENT = os.environ.get("FLEET_BUS_AGENT", "worker-01")\n')
        proc = run_check(self.root, "--json")
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertEqual(self.hits_json(proc), [])

    def test_chovy_candidate_alignment_no_agent_hit(self):
        self.write("a.py",
                   'CANDIDATES = ["chovy-agent-token.txt"]\n'
                   'payload = {"agent": "worker-01"}\n')
        proc = run_check(self.root, "--json")
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertEqual(self.hits_json(proc), [])

    # --- 退出码 / 参数 ------------------------------------------------
    def test_clean_file_exit_zero_text(self):
        self.write("a.py", 'AGENT = "chovy"\nTOKEN = "chovy-agent-token.txt"\n')
        proc = run_check(self.root)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("RESULT: OK", proc.stdout)

    def test_bad_root_exit_two(self):
        proc = run_check(os.path.join(self.root, "no-such-dir"))
        self.assertEqual(proc.returncode, 2, proc.stdout + proc.stderr)
        # 无脚本基线下 python 本身也退出 2，须排除"脚本不存在"假通过。
        self.assertNotIn("can't open file", proc.stderr)

    def test_unknown_arg_exit_two(self):
        proc = subprocess.run([sys.executable, SCRIPT, "--bogus"],
                              capture_output=True, text=True)
        self.assertEqual(proc.returncode, 2, proc.stdout + proc.stderr)
        self.assertNotIn("can't open file", proc.stderr)

    def test_agent_map_alignment_no_hit(self):
        self.write("a.py",
                   'AGENT_MAP = {"chovy": "chovy", "worker": "worker-01"}\n'
                   'payload = {"agent": "worker-01"}\n')
        proc = run_check(self.root, "--json")
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertEqual(self.hits_json(proc), [])

    # --- 输出结构 / 行号 / 口径 ---------------------------------------
    def test_json_fields(self):
        self.write("a.py", 'TOKEN = "worker-token.txt"\n')
        self.write("clean.py", "X = 1\n")
        proc = run_check(self.root, "--json")
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        data = json.loads(proc.stdout)
        for field in ("root", "scanned_files", "scanned", "hits",
                      "hit_count", "files_with_hits", "ok"):
            self.assertIn(field, data)
        self.assertEqual(data["scanned_files"], 2)
        self.assertEqual(data["hit_count"], 1)
        self.assertEqual(data["files_with_hits"], ["a.py"])
        self.assertFalse(data["ok"])

    def test_line_numbers_correct(self):
        self.write("a.py",
                   "# header\n"
                   "\n"
                   'TOKEN = "worker-token.txt"\n'
                   'payload = {"agent": "worker-01"}\n')
        proc = run_check(self.root, "--json")
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        hits = self.hits_json(proc)
        self.assertEqual([(h["line"], h["type"]) for h in hits],
                         [(3, "only-worker-token-candidate"),
                          (4, "hardcoded-agent-worker-01")])

    def test_both_types_same_file(self):
        self.write("a.py",
                   'TOKEN = "worker-token.txt"\n'
                   'AGENT = "worker-01"\n')
        proc = run_check(self.root, "--json")
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        data = json.loads(proc.stdout)
        self.assertEqual(data["hit_count"], 2)
        self.assertEqual(data["files_with_hits"], ["a.py"])

    def test_non_recursive_subdir_not_scanned(self):
        self.write("sub/archived.py", 'TOKEN = "worker-token.txt"\n')
        self.write("top.py", "X = 1\n")
        proc = run_check(self.root, "--json")
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        data = json.loads(proc.stdout)
        self.assertEqual(data["scanned"], ["top.py"])
        self.assertEqual(data["hits"], [])


if __name__ == "__main__":
    unittest.main()
