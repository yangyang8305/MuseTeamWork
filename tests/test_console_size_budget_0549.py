#!/usr/bin/env python3
"""任务 #1054：console_size_budget.py 预算判定测试（标准库 unittest）。

覆盖：在预算内、原始超、gzip 超、文件缺失、恰好等于预算边界，
另加 --json 字段、负预算参数错、gzip 可复算三项，共 8 项。
脚本位置按仓库根（tests/ 的上级）定位；脚本不存在时全部失败（基线对照）。
"""
import gzip
import json
import os
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT = os.path.join(ROOT, "console_size_budget.py")


def run(args, cwd=None):
    return subprocess.run([sys.executable, SCRIPT] + args,
                          capture_output=True, text=True, cwd=cwd)


class SizeBudgetTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def make(self, name, data):
        path = os.path.join(self.tmp.name, name)
        with open(path, "wb") as f:
            f.write(data)
        return path

    def test_within_budget_exit0(self):
        p = self.make("small.html", b"<html>hi</html>" * 10)
        r = run(["--file", p])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("within_budget: yes", r.stdout)
        self.assertIn("bytes: 150", r.stdout)

    def test_raw_over_budget_exit1(self):
        p = self.make("big.html", b"a" * 1000)
        r = run(["--file", p, "--budget-bytes", "999",
                 "--gzip-budget-bytes", "100000"])
        self.assertEqual(r.returncode, 1)
        self.assertIn("over_by: 1", r.stdout)

    def test_gzip_over_budget_exit1(self):
        # 伪随机数据 gzip 压不动，gzip 字节接近原始字节
        data = bytes((i * 137 + 41) % 251 for i in range(4000))
        p = self.make("rand.html", data)
        gz = len(gzip.compress(data, compresslevel=9, mtime=0))
        r = run(["--file", p, "--budget-bytes", "100000",
                 "--gzip-budget-bytes", str(gz - 1)])
        self.assertEqual(r.returncode, 1)
        self.assertIn("gzip_over_by: 1", r.stdout)

    def test_missing_file_exit2(self):
        r = run(["--file", os.path.join(self.tmp.name, "nope.html")])
        self.assertEqual(r.returncode, 2)
        self.assertIn("error", r.stderr)

    def test_exactly_equal_budget_exit0(self):
        data = b"b" * 500
        p = self.make("exact.html", data)
        gz = len(gzip.compress(data, compresslevel=9, mtime=0))
        r = run(["--file", p, "--budget-bytes", "500",
                 "--gzip-budget-bytes", str(gz)])
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("within_budget: yes", r.stdout)

    def test_json_fields(self):
        data = b"c" * 123
        p = self.make("j.html", data)
        r = run(["--file", p, "--json"])
        self.assertEqual(r.returncode, 0, r.stderr)
        d = json.loads(r.stdout)
        self.assertEqual(d["bytes"], 123)
        self.assertEqual(d["gzip_bytes"],
                         len(gzip.compress(data, compresslevel=9, mtime=0)))
        self.assertEqual(d["gzip_level"], 9)
        self.assertEqual(d["budget_bytes"], 500000)
        self.assertEqual(d["gzip_budget_bytes"], 150000)
        self.assertTrue(d["within_budget"])
        self.assertEqual(d["over_by"], 0)
        self.assertEqual(d["gzip_over_by"], 0)
        self.assertAlmostEqual(d["compression_ratio"],
                               d["gzip_bytes"] / 123, places=6)

    def test_negative_budget_exit2(self):
        p = self.make("n.html", b"x")
        r = run(["--file", p, "--budget-bytes", "-1"])
        self.assertEqual(r.returncode, 2)

    def test_default_file_and_gzip_recomputable(self):
        # 缺省 --file 为 console/console.html（相对 cwd）；gzip 字节可复算
        os.makedirs(os.path.join(self.tmp.name, "console"))
        data = b"<p>hello</p>" * 100
        with open(os.path.join(self.tmp.name, "console", "console.html"),
                  "wb") as f:
            f.write(data)
        r = run(["--json"], cwd=self.tmp.name)
        self.assertEqual(r.returncode, 0, r.stderr)
        d = json.loads(r.stdout)
        self.assertEqual(d["bytes"], len(data))
        self.assertEqual(d["gzip_bytes"],
                         len(gzip.compress(data, compresslevel=9, mtime=0)))


if __name__ == "__main__":
    unittest.main()
