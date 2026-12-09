#!/usr/bin/env python3
"""任务 #731：现网 CDP 冒烟探针接入 run_tests.py 的接线测试。

覆盖验收四项：
  1. 超限桩页判 FAIL（真实浏览器 + 本地桩页，1600x900 基准视口）。
  2. 不超限桩页 PASS（同上）。
  3. 探针文件缺失时套件明确报错（退出码 2、note 写明缺失），
     而非静默通过或静默跳过。
  4. 超时有界（挂住的探针在给定时限内被杀，退出码 124；时限
     解析上限 120 秒，不可改大）。
另覆盖：探针 PASS/FAIL 结果写进 tests/run-summary.jsonl（单独一行，
含各页高度、截图路径与 PASS/FAIL）；探针层在默认全套里；探针
FAIL 时整轮汇总退出码非 0。

桩页夹具见 tests/fixtures/stub_short.html 与 stub_tall.html（与
probe_console_live.py 的 --url 本地桩页用法一致）；真实浏览器
测试只跑 1600x900 单视口以控制耗时，浏览器发现与 chrome-error
换候选逻辑复用 console_height_check.py（与探针同一口径）。
只用标准库；不碰现网服务与真实数据。
"""

import json
import os
import sys
import tempfile
import textwrap
import threading
import unittest
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
for _p in (ROOT, HERE):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import probe_console_live  # noqa: E402
import run_tests  # noqa: E402

FIXTURES = os.path.join(HERE, "fixtures")
TABS = ["overview", "alerts", "audit", "board", "review",
        "inbox", "project", "outputs", "workspace", "usage"]


def _canned_probe_output(result="PASS", failures=(), height=800):
    """Fake probe 打印的 stdout：状态行 + 各视口行 + 末尾 JSON 行。"""
    heights = {tab: height for tab in TABS}
    viewports = {}
    for label in ("1600x900", "390x844", "2560x1440", "3840x2160"):
        viewports[label] = {
            "heights": dict(heights),
            "scrollWidths": {tab: 1600 for tab in TABS},
            "missing": [],
            "screenshot": "/tmp/probe/overview-%s.png" % label}
    payload = {"url": "http://100.126.115.63:8380",
               "homepageStatus": 200,
               "viewports": viewports,
               "failures": list(failures),
               "result": result}
    return ("首页 http://100.126.115.63:8380 状态码：200\n"
            "== 1600x900 ==\n"
            + json.dumps(payload, ensure_ascii=False) + "\n")


def _write_fake_probe(root, body):
    """在临时仓库根写一个假探针脚本 tests/probe_console_live.py。"""
    tests_dir = os.path.join(root, "tests")
    os.makedirs(tests_dir, exist_ok=True)
    path = os.path.join(tests_dir, "probe_console_live.py")
    with open(path, "w", encoding="utf-8") as f:
        f.write(textwrap.dedent(body))
    return path


class _QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=FIXTURES, **kwargs)

    def log_message(self, *args):
        pass


class ProbeLiveWiringTests(unittest.TestCase):
    """真实浏览器 + 本地桩页：超限判 FAIL、不超限 PASS。"""

    def setUp(self):
        self.server = ThreadingHTTPServer(("127.0.0.1", 0),
                                          _QuietHandler)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever,
                                       daemon=True)
        self.thread.start()
        self.tmp = tempfile.TemporaryDirectory()
        self.out_dir = os.path.join(self.tmp.name, "shots")

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.tmp.cleanup()

    def _probe_single_viewport(self, page):
        url = f"http://127.0.0.1:{self.port}/{page}"
        return probe_console_live.probe(url, [(1600, 900)],
                                        self.out_dir, timeout=120,
                                        use_proxy=False)

    def test_over_limit_stub_fails(self):
        result = self._probe_single_viewport("stub_tall.html")
        self.assertEqual(result["homepageStatus"], 200)
        # probe() 本身不设 "result" 键（那是 main() 加的）；以
        # failures 是否为空判定 PASS/FAIL，与 main() 同口径。
        self.assertTrue(result["failures"],
                        "超限桩页应列出超限页")
        self.assertTrue(
            any("overview" in f and "1080" in f
                for f in result["failures"]),
            "应含总览页超 1080 的失败：%r" % (result["failures"],))
        heights = result["viewports"]["1600x900"]["heights"]
        self.assertEqual(set(heights), set(TABS))
        # 夹具设计（#707 README-707）：stub_tall 只有总览页是 2000px
        # 高页，其余九页均为 900（视口高）。断言超限的是总览页，
        # 其余页在限内——不要断言全部 >1350，那与夹具设计矛盾
        # （2026-12-09 20:49 轮：原 all(h > 1350) 写法在首跑即失败）。
        self.assertTrue(heights["overview"] > 1350)
        self.assertTrue(all(
            h <= 1080 for tab, h in heights.items()
            if tab != "overview"))

    def test_within_limit_stub_passes(self):
        result = self._probe_single_viewport("stub_short.html")
        self.assertEqual(result["homepageStatus"], 200)
        self.assertEqual(result["failures"], [])
        heights = result["viewports"]["1600x900"]["heights"]
        self.assertEqual(set(heights), set(TABS))
        self.assertTrue(all(h <= 1080 for h in heights.values()))
        shot = result["viewports"]["1600x900"]["screenshot"]
        self.assertTrue(os.path.isfile(shot),
                        "应留下总览截图：%s" % shot)


class ProbeWiringTests(unittest.TestCase):
    """接线层：缺失、超时、摘要行、汇总退出码（假探针脚本）。"""

    def _temp_root(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        return tmp.name

    def _summary_records(self, path):
        with open(path, encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]

    def test_missing_probe_script_fails_explicitly(self):
        root = self._temp_root()
        os.makedirs(os.path.join(root, "tests"))
        record, output = run_tests.run_suite("probe-console-live", root)
        self.assertEqual(record["exit_code"], 2)
        self.assertIn("missing", record.get("note", ""))
        self.assertNotIn("heights", record)
        summary = os.path.join(root, "tests", "run-summary.jsonl")
        code = run_tests.run_all(["probe-console-live"], root, summary)
        self.assertEqual(code, 1, "缺失探针时整轮汇总退出码应非 0")
        records = self._summary_records(summary)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["suite"], "probe-console-live")
        self.assertEqual(records[0]["exit_code"], 2)
        self.assertIn("missing", records[0].get("note", ""))

    def test_probe_timeout_is_bounded(self):
        root = self._temp_root()
        _write_fake_probe(root, """
            import time
            time.sleep(30)
            print("should never be reached")
            """)
        record, _output = run_tests.run_suite(
            "probe-console-live", root, probe_timeout=3)
        self.assertEqual(record["exit_code"], 124)
        self.assertLess(record["elapsed_seconds"], 10,
                        "挂住的探针应在 3 秒超时附近被杀，不可久挂")
        self.assertIn("timeout", record.get("note", ""))

    def test_probe_timeout_capped_at_120(self):
        self.assertEqual(run_tests.resolve_probe_timeout(600), 120)
        self.assertEqual(run_tests.resolve_probe_timeout(120), 120)
        self.assertEqual(run_tests.resolve_probe_timeout(60), 60)

    def test_probe_suite_in_default_suites(self):
        self.assertIn("probe-console-live", run_tests.SUITES)
        cmd = run_tests.build_command("probe-console-live", ROOT)
        self.assertEqual(cmd[0], sys.executable)
        self.assertIn(os.path.join("tests", "probe_console_live.py"),
                      cmd)

    def test_probe_pass_record_written_to_summary(self):
        root = self._temp_root()
        _write_fake_probe(root, """
            import sys
            sys.stdout.write(%r)
            """ % _canned_probe_output("PASS"))
        summary = os.path.join(root, "tests", "run-summary.jsonl")
        code = run_tests.run_all(["probe-console-live"], root, summary)
        self.assertEqual(code, 0)
        records = self._summary_records(summary)
        self.assertEqual(len(records), 1, "探针结果应单独写一行摘要")
        rec = records[0]
        self.assertEqual(rec["suite"], "probe-console-live")
        self.assertEqual(rec["exit_code"], 0)
        self.assertEqual(rec["probe_result"], "PASS")
        self.assertEqual(rec["homepage_status"], 200)
        self.assertEqual(rec["total"], len(TABS))
        self.assertEqual(rec["passed"], len(TABS))
        self.assertEqual(rec["failed"], 0)
        self.assertEqual(set(rec["heights"]), set(TABS))
        self.assertEqual(set(rec["viewports"]), {
            "1600x900", "390x844", "2560x1440", "3840x2160"})
        self.assertEqual(set(rec["screenshots"]), set(rec["viewports"]))
        self.assertTrue(all(p.endswith(".png")
                            for p in rec["screenshots"].values()))
        self.assertEqual(rec["failures"], [])

    def test_probe_fail_fails_aggregate(self):
        root = self._temp_root()
        _write_fake_probe(root, """
            import sys
            sys.stdout.write(%r)
            sys.exit(1)
            """ % _canned_probe_output(
                "FAIL",
                ["1600x900 overview 2000>1080",
                 "1600x900 alerts 2000>1350"], height=2000))
        record, _output = run_tests.run_suite("probe-console-live", root)
        self.assertEqual(record["exit_code"], 1)
        self.assertEqual(record["probe_result"], "FAIL")
        self.assertEqual(record["failed"], 2)
        self.assertEqual(record["passed"], len(TABS) - 2)
        self.assertIn("overview", " ".join(record["failures"]))
        summary = os.path.join(root, "tests", "run-summary.jsonl")
        code = run_tests.run_all(["probe-console-live"], root, summary)
        self.assertEqual(code, 1, "探针 FAIL 时整轮汇总退出码应非 0")


if __name__ == "__main__":
    unittest.main()
