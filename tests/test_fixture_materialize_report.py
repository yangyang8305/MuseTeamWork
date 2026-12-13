#!/usr/bin/env python3
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get(
    "FIXTURE_MATERIALIZE_REPORT",
    os.path.join(HERE, "..", "fixture_materialize_report.py"))

SUMMARY = "run_tests: 夹具预检：现存 187 组，已从 Git 历史物化 3 组，真缺失 0 组（共 190 组）\n"
def row(name, size):
    return ("run_tests: 夹具已物化 %s（Git 提交 abc123 的 %s，%d 字节，"
            "临时链接 2 处，跑完清理）\n" % (name, name, size))


class FixtureMaterializeReportTest(unittest.TestCase):
    def run_log(self, text, *extra):
        with tempfile.NamedTemporaryFile(
                "w", suffix=".log", delete=False, encoding="utf-8") as f:
            f.write(text)
            path = f.name
        try:
            return subprocess.run(
                [sys.executable, SCRIPT, "--from-log", path, *extra],
                capture_output=True, text=True)
        finally:
            os.unlink(path)

    def run_json(self, text, *extra):
        r = self.run_log(text, "--json", *extra)
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)

    def test_basic_counts_and_total(self):
        d = self.run_json(SUMMARY + row("a.html", 100) + row("b.mjs", 250)
                          + row("c.html", 50))
        self.assertEqual(d["existing"], 187)
        self.assertEqual(d["materialized_summary"], 3)
        self.assertEqual(d["missing"], 0)
        self.assertEqual(d["total_groups"], 190)
        self.assertEqual(d["materialized_count"], 3)
        self.assertEqual(d["total_bytes"], 400)

    def test_duplicate_same_name_counted_once(self):
        d = self.run_json(SUMMARY + row("a.html", 100) + row("a.html", 100)
                          + row("b.mjs", 30))
        self.assertEqual(d["materialized_rows"], 3)
        self.assertEqual(d["materialized_count"], 2)
        self.assertEqual(d["duplicate_rows"], 1)
        self.assertEqual(d["total_bytes"], 130)

    def test_zero_materialization_ok(self):
        d = self.run_json(
            "run_tests: 夹具预检：现存 5 组，已从 Git 历史物化 0 组，"
            "真缺失 0 组（共 5 组）\n")
        self.assertEqual(d["materialized_count"], 0)
        self.assertEqual(d["total_bytes"], 0)
        self.assertEqual(d["top"], [])

    def test_bad_lines_skipped_and_counted(self):
        d = self.run_json(SUMMARY + row("a.html", 10)
                          + "run_tests: 夹具已物化 坏行没有字节数\n"
                          + "run_tests: 夹具预检：格式不对\n")
        self.assertEqual(d["materialized_count"], 1)
        self.assertEqual(d["bad_lines"], 2)

    def test_top_truncation_and_order(self):
        text = SUMMARY + "".join(
            row("f%d.html" % i, i * 10) for i in range(1, 8))
        d = self.run_json(text, "--top", "3")
        self.assertEqual([t["name"] for t in d["top"]],
                         ["f7.html", "f6.html", "f5.html"])
        self.assertEqual([t["bytes"] for t in d["top"]], [70, 60, 50])

    def test_json_fields(self):
        d = self.run_json(SUMMARY + row("a.html", 10))
        for key in ("existing", "materialized_summary", "missing",
                    "total_groups", "materialized_count",
                    "materialized_rows", "duplicate_rows", "bad_lines",
                    "total_bytes", "top"):
            self.assertIn(key, d)
        self.assertEqual(d["top"][0], {"name": "a.html", "bytes": 10})

    def test_missing_file_exit_2(self):
        r = subprocess.run(
            [sys.executable, SCRIPT, "--from-log", "/no/such/suite.log"],
            capture_output=True, text=True)
        self.assertEqual(r.returncode, 2)
        self.assertIn("错误", r.stderr)

    def test_no_rows_no_summary_exit_2(self):
        r = self.run_log("普通日志一行\n另一行\n")
        self.assertEqual(r.returncode, 2)
        self.assertIn("无物化行", r.stderr)

    def test_bad_top_exit_2(self):
        for bad in ("0", "-1", "abc", "1.5"):
            r = self.run_log(SUMMARY + row("a.html", 1), "--top", bad)
            self.assertEqual(r.returncode, 2, bad)

    def test_multiple_summaries_summed(self):
        d = self.run_json(
            SUMMARY + row("a.html", 10)
            + "run_tests: 夹具预检：现存 0 组，已从 Git 历史物化 1 组，"
              "真缺失 0 组（共 1 组）\n" + row("old.mjs", 7))
        self.assertEqual(d["materialized_summary"], 4)
        self.assertEqual(d["materialized_count"], 2)
        self.assertEqual(d["total_bytes"], 17)

    def test_text_output(self):
        r = self.run_log(SUMMARY + row("a.html", 123))
        self.assertEqual(r.returncode, 0)
        self.assertIn("总字节 123", r.stdout)
        self.assertIn("a.html 123", r.stdout)


if __name__ == "__main__":
    unittest.main()
