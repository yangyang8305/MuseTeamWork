#!/usr/bin/env python3
"""#961 盘点脚本测试。CATALOG_SCRIPT 环境变量可指向被测脚本（基线对照用）。"""
import importlib.util, os, pathlib, sys, tempfile, unittest

SCRIPT = os.environ.get("CATALOG_SCRIPT") or str(
    pathlib.Path(__file__).resolve().parent.parent / "scripts" / "repo_root_catalog.py")
spec = importlib.util.spec_from_file_location("repo_root_catalog", SCRIPT)
mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)

class TestCatalog961(unittest.TestCase):
    def fixture(self):
        d = tempfile.mkdtemp()
        files = {
            "console.html": 100, "console-v10.html": 90, "console-v11.html.b64": 120,
            "server.mjs": 80, "server-v9.mjs": 70, "server-v10.mjs.b64": 75,
            "test_foo.mjs": 10, "probe_bar.py": 5, "shot.png": 200,
            "run.log": 30, "data.json": 20, "smoke-x.txt": 3,
            "worker-token.txt": 9, ".env": 9, "README.md": 50, "tool.py": 40,
        }
        for n, sz in files.items():
            pathlib.Path(d, n).write_bytes(b"x" * sz)
        pathlib.Path(d, "tests").mkdir(); pathlib.Path(d, ".hidden-dir").mkdir()
        return d

    def test_classify_historical(self):
        self.assertEqual(mod.classify("console-v131.html.b64"), "控制台历史版本 html")
        self.assertEqual(mod.classify("server-v118.mjs"), "server 历史版本 mjs")
        self.assertEqual(mod.classify("console.html"), "现行源码与脚本")

    def test_classify_secret_names_only(self):
        self.assertEqual(mod.classify("worker-token.txt"), "密钥类（只记文件名）")
        self.assertEqual(mod.classify(".env"), "密钥类（只记文件名）")

    def test_classify_test_media_data(self):
        self.assertEqual(mod.classify("test_x.py"), "测试与探针")
        self.assertEqual(mod.classify("a.jpg"), "截图与媒体")
        self.assertEqual(mod.classify("a.jsonl"), "数据与日志")

    def test_fixture_counts(self):
        s = mod.summarize(mod.scan_dir(self.fixture()))
        self.assertEqual(s["total"], 18)  # 16 文件 + 2 目录（含隐藏）
        self.assertEqual(s["dirs"], 2)
        self.assertEqual(sum(c["count"] for c in s["categories"].values()), 18)

    def test_fixture_category_counts(self):
        s = mod.summarize(mod.scan_dir(self.fixture()))
        c = {k: v["count"] for k, v in s["categories"].items()}
        self.assertEqual(c["控制台历史版本 html"], 2)
        self.assertEqual(c["server 历史版本 mjs"], 2)
        self.assertEqual(c["密钥类（只记文件名）"], 2)
        self.assertEqual(c["测试与探针"], 3)  # test_foo, probe_bar, tests/

    def test_total_fields_and_advice(self):
        s = mod.summarize(mod.scan_dir(self.fixture()))
        for k in ("total", "files", "dirs", "total_bytes", "ext_counts", "categories", "movable"):
            self.assertIn(k, s)
        for cat, d in s["categories"].items():
            self.assertTrue(d["advice"], cat)

    def test_ext_counts_strip_b64(self):
        s = mod.summarize(mod.scan_dir(self.fixture()))
        self.assertEqual(s["ext_counts"][".html"], 3)
        self.assertEqual(s["ext_counts"][".mjs"], 4)

    def test_movable_keeps_latest(self):
        s = mod.summarize(mod.scan_dir(self.fixture()))
        names = [x["name"] for x in s["movable"]]
        self.assertIn("console-v10.html", names)
        self.assertNotIn("console-v11.html.b64", names)
        self.assertNotIn("server-v10.mjs.b64", names)

    def test_render_md_sections(self):
        md, s = mod.render_md(mod.scan_dir(self.fixture()), "fixture")
        for k in ("条目总数", "分类汇总", "疑似可移出清单", "处置建议", "计数口径"):
            self.assertIn(k, md)

if __name__ == "__main__":
    unittest.main(verbosity=2)
