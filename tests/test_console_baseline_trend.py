import json, os, subprocess, sys, tempfile, unittest
HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get("TREND_SCRIPT") or os.path.join(HERE, "..", "console_baseline_trend.py")

def run(*args):
    return subprocess.run([sys.executable, SCRIPT, *args],
                          capture_output=True, text=True)

class TrendTest(unittest.TestCase):
    def write_json(self, obj):
        fd, path = tempfile.mkstemp(suffix=".json"); os.close(fd)
        self.addCleanup(os.unlink, path)
        with open(path, "w", encoding="utf-8") as f:
            f.write(obj if isinstance(obj, str) else json.dumps(obj))
        return path
    def report(self, obj):
        r = run("--from-json", self.write_json(obj), "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)

    def test_out_of_order_sorted_and_totals(self):
        r = self.report({"files": [
            {"name": "console-v3.html", "size": 130},
            {"name": "console-v1.html", "size": 100},
            {"name": "console-v2.html", "size": 110}]})
        self.assertEqual([e["version"] for e in r["entries"]], [1, 2, 3])
        self.assertEqual((r["count"], r["first"]["size"], r["last"]["size"]), (3, 100, 130))
        self.assertEqual(r["total_delta"], 30)
        self.assertEqual(r["total_delta_pct"], 30.0)

    def test_missing_versions_listed(self):
        r = self.report([{"name": "console-v1.html", "size": 10},
                         {"name": "console-v4.html", "size": 40}])
        self.assertEqual(r["missing_versions"], [2, 3])

    def test_duplicate_version_exit2(self):
        r = run("--from-json", self.write_json([
            {"name": "console-v2.html", "size": 10},
            {"name": "console-v2.html", "size": 12}]))
        self.assertEqual(r.returncode, 2)
        self.assertIn("重复", r.stderr)

    def test_bad_fields_exit2(self):
        for bad in ([{"name": "console.html", "size": 1}],
                    [{"name": "console-v1.html", "size": -1}],
                    [{"name": "console-v1.html", "size": "10"}],
                    [{"name": "console-v1.html"}],
                    [{"size": 10}], [], {"files": "x"}, 42):
            r = run("--from-json", self.write_json(bad))
            self.assertEqual(r.returncode, 2, bad)
            self.assertTrue(r.stderr.strip(), bad)

    def test_top5_and_average_hand_computed(self):
        sizes = [100, 150, 160, 300, 290, 400, 405]  # deltas 50,10,140,-10,110,5
        r = self.report([{"name": f"console-v{i+1}.html", "size": s}
                         for i, s in enumerate(sizes)])
        self.assertEqual([d["delta"] for d in r["top5_deltas"]],
                         [140, 110, 50, 10, 5])
        self.assertEqual(r["top5_deltas"][0]["to_version"], 4)
        self.assertEqual(r["avg_delta_per_version"], round(305 / 6, 2))

    def test_dir_scan_ignores_other_files(self):
        with tempfile.TemporaryDirectory() as d:
            for name, n in [("console-v2.html", 25), ("console-v1.html", 10),
                            ("other.html", 99)]:
                with open(os.path.join(d, name), "wb") as f:
                    f.write(b"x" * n)
            r = run("--dir", d, "--json")
            self.assertEqual(r.returncode, 0, r.stderr)
            rep = json.loads(r.stdout)
            self.assertEqual((rep["count"], rep["total_delta"]), (2, 15))
            self.assertEqual(rep["missing_versions"], [])

    def test_bad_inputs_exit2(self):
        self.assertEqual(run("--from-json", "/nonexistent/x.json").returncode, 2)
        self.assertEqual(run("--from-json", self.write_json("{坏 json")).returncode, 2)
        self.assertEqual(run("--dir", "/nonexistent-dir-1098").returncode, 2)
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(run("--dir", d).returncode, 2)

    def test_text_output_and_single_version(self):
        r = run("--from-json", self.write_json(
            [{"name": "console-v164.html", "size": 471472}]))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("版本数: 1", r.stdout)
        self.assertIn("console-v164.html 471472 字节", r.stdout)
        self.assertIn("缺号: 无", r.stdout)

    def test_negative_delta_kept_in_top5_tail(self):
        r = self.report([{"name": "console-v1.html", "size": 200},
                         {"name": "console-v2.html", "size": 150}])
        self.assertEqual(r["total_delta"], -50)
        self.assertEqual(r["top5_deltas"][0]["delta"], -50)

if __name__ == "__main__":
    unittest.main()
