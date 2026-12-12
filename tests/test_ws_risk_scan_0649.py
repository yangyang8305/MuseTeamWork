#!/usr/bin/env python3
"""ws_risk_scan.py 测试（任务 #1058）。样本清单构造，不碰真实共享区。

运行：python3 -m unittest tests/test_ws_risk_scan_0649.py
或：  python3 tests/test_ws_risk_scan_0649.py
脚本位置：缺省仓库根 ws_risk_scan.py，可用 WS_RISK_SCAN 环境变量指定
（基线对照时指向不存在路径，全部应失败）。
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get(
    "WS_RISK_SCAN",
    os.path.join(os.path.dirname(HERE), "ws_risk_scan.py"))


def run(args, listing=None, raw=None):
    """跑脚本；listing 写成临时 JSON 经 --from-json 传入。"""
    tmp = None
    argv = [sys.executable, SCRIPT]
    if listing is not None or raw is not None:
        fd, tmp = tempfile.mkstemp(suffix=".json")
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(raw if raw is not None
                     else json.dumps(listing, ensure_ascii=False))
        argv += ["--from-json", tmp]
    argv += args
    try:
        return subprocess.run(argv, capture_output=True, text=True,
                              timeout=60)
    finally:
        if tmp:
            os.unlink(tmp)


SAMPLE = {"files": [
    {"path": "a.sh", "bytes": 100, "updatedAt": "2026-12-01T00:00:00Z"},
    {"path": "task-1/b.py.b64", "bytes": 300, "updatedAt": "2026-12-02T00:00:00Z"},
    {"path": "c.mjs", "bytes": 200, "updatedAt": "2026-12-03T00:00:00Z"},
    {"path": "d.js.b64", "bytes": 50, "updatedAt": "2026-12-03T00:00:00Z"},
    {"path": "e.exe", "bytes": 1000, "updatedAt": "2026-12-01T00:00:00Z"},
    {"path": "f.bin.b64", "bytes": 500, "updatedAt": "2026-12-01T00:00:00Z"},
    {"path": "g.zip", "bytes": 700, "updatedAt": "2026-12-01T00:00:00Z"},
    {"path": "h.tar.gz", "bytes": 800, "updatedAt": "2026-12-01T00:00:00Z"},
    {"path": "i.tgz.b64", "bytes": 600, "updatedAt": "2026-12-01T00:00:00Z"},
    {"path": "j.md.b64", "bytes": 400, "updatedAt": "2026-12-01T00:00:00Z"},
    {"path": "README", "bytes": 10, "updatedAt": "2026-12-01T00:00:00Z"},
    {"path": "k.py.b64.b64", "bytes": 20, "updatedAt": "2026-12-01T00:00:00Z"},
]}


class TestWsRiskScan(unittest.TestCase):
    def test_four_categories_counts_and_bytes(self):
        r = run(["--json"], SAMPLE)
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout)
        self.assertEqual(out["categories"]["script"],
                         {"count": 4, "bytes": 650})
        self.assertEqual(out["categories"]["executable"],
                         {"count": 2, "bytes": 1500})
        self.assertEqual(out["categories"]["archive"],
                         {"count": 3, "bytes": 2100})
        # .md.b64、无扩展名、双层 .b64.b64 都归 other
        self.assertEqual(out["categories"]["other"],
                         {"count": 3, "bytes": 430})
        self.assertEqual(out["total"], {"count": 12, "bytes": 4680})

    def test_top_scripts_sorted_desc_with_fields(self):
        r = run(["--json"], SAMPLE)
        top = json.loads(r.stdout)["top_scripts"]
        self.assertEqual([f["path"] for f in top],
                         ["task-1/b.py.b64", "c.mjs", "a.sh", "d.js.b64"])
        self.assertEqual(top[0]["bytes"], 300)
        self.assertEqual(top[0]["updatedAt"], "2026-12-02T00:00:00Z")

    def test_top_scripts_capped_at_10(self):
        listing = {"files": [
            {"path": "s%02d.py" % i, "bytes": i,
             "updatedAt": "2026-12-01T00:00:00Z"} for i in range(15)]}
        r = run(["--json"], listing)
        out = json.loads(r.stdout)
        self.assertEqual(len(out["top_scripts"]), 10)
        self.assertEqual(out["top_scripts"][0]["bytes"], 14)
        self.assertEqual(out["categories"]["script"]["count"], 15)

    def test_empty_listing(self):
        r = run(["--json"], {"files": []})
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout)
        self.assertEqual(out["total"], {"count": 0, "bytes": 0})
        for cat in ("script", "executable", "archive", "other"):
            self.assertEqual(out["categories"][cat],
                             {"count": 0, "bytes": 0})
        self.assertEqual(out["top_scripts"], [])

    def test_bare_array_listing(self):
        r = run(["--json"], [{"path": "x.py", "bytes": 5}])
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout)
        self.assertEqual(out["categories"]["script"]["count"], 1)
        self.assertIsNone(out["top_scripts"][0]["updatedAt"])

    def test_bad_json_exit_1(self):
        r = run([], raw="{不是 JSON")
        self.assertEqual(r.returncode, 1)

    def test_missing_file_exit_1(self):
        r = run(["--from-json", "/nonexistent/no-such-list.json"])
        self.assertEqual(r.returncode, 1)

    def test_wrong_shape_exit_1(self):
        r = run([], {"nope": []})
        self.assertEqual(r.returncode, 1)

    def test_fail_on_script_exit_3(self):
        r = run(["--fail-on-script"], SAMPLE)
        self.assertEqual(r.returncode, 3)

    def test_fail_on_script_clean_exit_0(self):
        listing = {"files": [{"path": "a.md", "bytes": 1},
                             {"path": "b.zip", "bytes": 2}]}
        r = run(["--fail-on-script"], listing)
        self.assertEqual(r.returncode, 0, r.stderr)

    def test_bad_argument_exit_2(self):
        r = run(["--no-such-flag"], SAMPLE)
        self.assertEqual(r.returncode, 2)

    def test_text_output_has_categories_and_top(self):
        r = run([], SAMPLE)
        self.assertEqual(r.returncode, 0, r.stderr)
        for word in ("script", "executable", "archive", "other",
                     "task-1/b.py.b64"):
            self.assertIn(word, r.stdout)

    def test_case_insensitive_extension(self):
        listing = {"files": [{"path": "A.PY.B64", "bytes": 7},
                             {"path": "B.EXE", "bytes": 8}]}
        r = run(["--json"], listing)
        out = json.loads(r.stdout)
        self.assertEqual(out["categories"]["script"]["count"], 1)
        self.assertEqual(out["categories"]["executable"]["count"], 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
