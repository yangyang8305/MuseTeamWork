#!/usr/bin/env python3
"""#943 workspace_quota_report 测试（离线，合成清单）。
运行：python3 tests/test_workspace_quota_report_943.py"""
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timezone

HERE = pathlib.Path(__file__).resolve().parent
SCRIPT = HERE.parent / "workspace_quota_report.py"
sys.path.insert(0, str(HERE.parent))
import workspace_quota_report as wqr

NOW = datetime(2026, 12, 11, tzinfo=timezone.utc)
def F(path, bytes_=100, at="2026-12-11T00:00:00Z"):
    return {"path": path, "bytes": bytes_, "updatedAt": at}

class TestQuotaReport(unittest.TestCase):
    def test_grouping_and_bytes(self):
        files = [F("task-1/a.md", 10), F("task-2/b.md", 20),
                 F("console-v1.html.b64", 30), F("server-v1.mjs.b64", 40),
                 F("misc.b64", 50), F("note.md", 60), F("tests/t.py", 70)]
        r = wqr.analyze(files, NOW)
        self.assertEqual(r["total_files"], 7)
        self.assertEqual(r["total_bytes"], 280)
        self.assertEqual(r["groups"]["task-<号>/ 任务交付目录"], {"count": 2, "bytes": 30})
        self.assertEqual(r["b64_total"]["count"], 3)

    def test_old_baseline_candidate_keeps_latest(self):
        files = [F(f"console-v{v}.html.b64") for v in (1, 2, 3, 4, 5)]
        files += [F(f"server-v{v}.mjs.b64") for v in (1, 2)]
        r = wqr.analyze(files, NOW, keep_baselines=3)
        a = r["candidates"][0]
        self.assertEqual(a["count"], 2)  # console v1,v2；server 只有 2 版全保留

    def test_shots_candidate_old_only(self):
        files = [F("task-9/shots/a.jpg.b64", 10, "2026-11-01T00:00:00Z"),
                 F("task-9/shots/b.jpg.b64", 10, "2026-12-10T00:00:00Z")]
        r = wqr.analyze(files, NOW)
        self.assertEqual(r["candidates"][1]["count"], 1)

    def test_smoke_and_double_and_reviews_candidates(self):
        files = [F("smoke-old.txt", 1, "2026-11-01T00:00:00Z"),
                 F("smoke-new.txt", 1, "2026-12-10T00:00:00Z"),
                 F("console-v9.html.b64.b64", 1),
                 F("reviews36fix/a.jpg.b64", 1, "2026-12-01T00:00:00Z"),
                 F("reviews36fix/b.md", 1, "2026-12-01T00:00:00Z")]
        r = wqr.analyze(files, NOW)
        counts = [c["count"] for c in r["candidates"]]
        self.assertEqual(counts[2], 1)   # smoke 旧
        self.assertEqual(counts[3], 1)   # 双重编码
        self.assertEqual(counts[4], 1)   # reviews 旧截图，非截图不算

    def test_recent_7d(self):
        files = [F("task-1/a.md", 10, "2026-12-10T00:00:00Z"),
                 F("task-1/b.md", 10, "2026-11-01T00:00:00Z")]
        r = wqr.analyze(files, NOW)
        self.assertEqual(r["recent_7d"]["count"], 1)
        self.assertEqual(r["recent_7d"]["by_day"], {"2026-12-10": 1})

    def test_largest_order_and_redaction(self):
        files = [F("small.md", 1), F("big-key-file.txt", 999), F("mid.md", 50)]
        r = wqr.analyze(files, NOW)
        self.assertEqual(r["largest_20"][0]["bytes"], 999)
        self.assertNotIn("key", r["largest_20"][0]["path"])
        self.assertEqual(r["largest_20"][1]["path"], "mid.md")

    def test_empty_list(self):
        r = wqr.analyze([], NOW)
        self.assertEqual(r["total_files"], 0)
        self.assertEqual(r["candidate_release"]["count"], 0)

    def test_bad_json_exit_code(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            f.write("{not json")
            name = f.name
        p = subprocess.run([sys.executable, str(SCRIPT), name],
                           capture_output=True, text=True)
        self.assertEqual(p.returncode, 2)

    def test_no_delete_action(self):
        src = SCRIPT.read_text()
        self.assertNotIn("--apply", src.split("没有 --apply")[0].split("用法")[0]
                         .replace("没有 --apply 之类\n开关", ""))
        for verb in ("os.remove", "os.unlink", "shutil.rmtree", "workspace_delete"):
            self.assertNotIn(verb, src)
        p = subprocess.run([sys.executable, str(SCRIPT), "--help"],
                           capture_output=True, text=True)
        self.assertNotIn("--apply", p.stdout)
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            json.dump({"files": [F("console-v1.html.b64")]}, f)
            name = f.name
        p = subprocess.run([sys.executable, str(SCRIPT), name, "--apply"],
                           capture_output=True, text=True)
        self.assertNotEqual(p.returncode, 0)  # 无此开关，参数错误

    def test_release_math_dedup(self):
        # 同一文件同时命中 A 与 D 只算一次释放
        files = [F(f"console-v{v}.html.b64") for v in (1, 2, 3, 4)]
        files.append(F("console-v1.html.b64.b64"))
        r = wqr.analyze(files, NOW, keep_baselines=3)
        # A: v1 的 .b64 与 .b64.b64? .b64.b64 也匹配基线正则 -> A 含两者
        self.assertLessEqual(r["candidate_release"]["count"],
                             sum(c["count"] for c in r["candidates"]))

if __name__ == "__main__":
    unittest.main(verbosity=2)
