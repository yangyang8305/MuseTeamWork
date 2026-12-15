#!/usr/bin/env python3
"""test_probe.py — #1709 test consolidation probe 三件组合并候选（只出候选，不合入、不部署）。

由共享区 tests/ 下 3 件 test_probe*.py（合计 25132B）按 #1680 计划合并：
单体 test_probe_api_state_baseline.py / 结合 test_probe_history_stats_908.py /
系统 test_probe_console_live_wiring.py，原文件名作节名保追溯。
共用加载器一份（下方 HERE/ROOT/sys.path 与被测模块导入只此一处，原件各自的
import 与路径插入已并入此处）；同名顶层符号仅 HERE 一处（两件原件同义），
已并入共用加载器，其余辅助符号（fake_fetcher_factory/row/_canned_probe_output/
_write_fake_probe/_QuietHandler 等）三件间无同名，无需节后缀隔离；
测试类名、方法名、断言调用原文不变；各原件 __main__ 入口合并为末尾一处。
布局前提与原件一致：本文件在 tests/，probe_api_state_baseline.py 与
probe_console_live.py 在 tests/，run_tests.py 与 probe_history_stats.py 在上一级，
夹具在 tests/fixtures/。运行：python3 tests/test_probe.py
或 python3 -m unittest discover -s tests -p 'test_probe.py'。
共 33 项用例、123 处 assert* 断言调用（与原件逐件统计对账相等，见 task-1709/report.md）。
"""
import json
import os
import subprocess
import sys
import tempfile
import textwrap
import threading
import unittest
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
for _p in (ROOT, HERE):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import probe_api_state_baseline as probe  # noqa: E402
import probe_console_live  # noqa: E402
import run_tests  # noqa: E402

# ========================================================================
# 【单体（probe_api_state_baseline 桩 fetcher 离线计算/阈值/参数）】
# ========================================================================

# ---- 原件节：tests/test_probe_api_state_baseline.py ----
"""Tests for probe_api_state_baseline.py (task #734).

标准库 only，全部用桩数据（假响应字节串、假计时）离线跑：
不联网、不读令牌、不碰真实 /api/state。

跑法：
  python3 -m unittest discover -s tests -p 'test_probe_api_state_baseline.py'
"""

def fake_fetcher_factory(pairs):
    """桩 fetcher：按顺序返回 (字节数, 耗时 ms) 对；耗尽后重复最后一对。"""
    it = iter(pairs)
    last = pairs[-1]

    def fetch(url):
        nonlocal last
        try:
            last = next(it)
        except StopIteration:
            pass
        return last

    return fetch

class TestVolumeComputation(unittest.TestCase):
    def test_response_bytes_computed_from_body(self):
        # 体积计算：采样字节数即 fetcher 返回的响应字节数。
        samples = probe.run_samples(
            "http://example.invalid/api/state", 3,
            fake_fetcher_factory([(100, 10.0), (200, 20.0), (150, 15.0)]))
        self.assertEqual([s["bytes"] for s in samples], [100, 200, 150])

    def test_bytes_stats_mean_min_max(self):
        stats = probe.compute_stats([
            {"bytes": 55083, "ms": 100.0},
            {"bytes": 55083, "ms": 200.0},
            {"bytes": 55083, "ms": 300.0},
        ])
        self.assertEqual(stats["bytes"]["mean"], 55083)
        self.assertEqual(stats["bytes"]["min"], 55083)
        self.assertEqual(stats["bytes"]["max"], 55083)

class TestLatencyParsing(unittest.TestCase):
    def test_mean_latency(self):
        stats = probe.compute_stats([
            {"bytes": 10, "ms": 834.645},
            {"bytes": 10, "ms": 850.869},
            {"bytes": 10, "ms": 859.552},
            {"bytes": 10, "ms": 881.170},
            {"bytes": 10, "ms": 1528.965},
        ])
        self.assertAlmostEqual(stats["ms"]["mean"], 991.0402, places=3)

    def test_p95_nearest_rank(self):
        # 5 个值时 nearest-rank p95 = 第 ceil(0.95*5)=5 个 = 最大值。
        stats = probe.compute_stats([
            {"bytes": 10, "ms": 834.645},
            {"bytes": 10, "ms": 850.869},
            {"bytes": 10, "ms": 859.552},
            {"bytes": 10, "ms": 881.170},
            {"bytes": 10, "ms": 1528.965},
        ])
        self.assertAlmostEqual(stats["ms"]["p95"], 1528.965, places=3)
        # 10 个值时 p95 = 第 10 个（最大值）。
        vals = [{"bytes": 1, "ms": float(i)} for i in range(1, 11)]
        self.assertEqual(probe.compute_stats(vals)["ms"]["p95"], 10.0)

    def test_compute_stats_rejects_empty(self):
        with self.assertRaises(ValueError):
            probe.compute_stats([])

class TestThresholdDecision(unittest.TestCase):
    def test_threshold_fail_when_mean_ms_over(self):
        # 耗时均值超 2 倍基线均值 -> FAIL。
        stats = probe.compute_stats([
            {"bytes": 55083, "ms": 3000.0},
            {"bytes": 55083, "ms": 3000.0},
        ])
        ok, reasons = probe.evaluate(stats)
        self.assertFalse(ok)
        self.assertTrue(any("mean ms" in r for r in reasons))

    def test_threshold_fail_when_p95_bytes_over(self):
        # 即使均值未超，p95 字节数超限也 FAIL。
        stats = probe.compute_stats([
            {"bytes": 55083, "ms": 100.0},
            {"bytes": 55083, "ms": 100.0},
            {"bytes": 55083, "ms": 100.0},
            {"bytes": 55083, "ms": 100.0},
            {"bytes": 200000, "ms": 100.0},
        ])
        ok, reasons = probe.evaluate(stats)
        self.assertFalse(ok)
        self.assertTrue(any("p95 bytes" in r for r in reasons))

    def test_threshold_pass_within_limits(self):
        # 本次实测 5 次采样（均值 991.04 ms / 55083 字节）应为 PASS。
        stats = probe.compute_stats([
            {"bytes": 55083, "ms": 1528.965},
            {"bytes": 55083, "ms": 834.645},
            {"bytes": 55083, "ms": 850.869},
            {"bytes": 55083, "ms": 881.170},
            {"bytes": 55083, "ms": 859.552},
        ])
        ok, reasons = probe.evaluate(stats)
        self.assertTrue(ok)
        self.assertEqual(reasons, [])

class TestDeltaComparison(unittest.TestCase):
    def test_delta_smaller_than_full(self):
        full = probe.compute_stats([{"bytes": 55083, "ms": 900.0}] * 3)
        cmp_ = probe.compare_delta(full, {"bytes": 1200, "ms": 300.0})
        self.assertAlmostEqual(cmp_["ratio"], 1200 / 55083, places=4)
        self.assertLess(cmp_["ratio"], 1.0)

    def test_delta_ratio_one_when_equal(self):
        # ratio 算术：差量字节与全量均值相等时 ratio = 1.0。
        # 注：本次实测 sinceSeq=5484 返全量是因为 5484 是过期序号
        # （请求时当前 seq 已是 5489），不是服务端忽略 sinceSeq；
        # 新鲜序号复测只回 28 字节 changed:false。
        full = probe.compute_stats([{"bytes": 55083, "ms": 991.04}] * 5)
        cmp_ = probe.compare_delta(full, {"bytes": 55083, "ms": 1574.398})
        self.assertEqual(cmp_["ratio"], 1.0)
        self.assertEqual(cmp_["delta_bytes"], 55083)

class TestOutputAndArgs(unittest.TestCase):
    def test_sample_table_format(self):
        table = probe.format_table([
            {"bytes": 55083, "ms": 1528.965},
            {"bytes": 55083, "ms": 834.645},
        ])
        lines = table.splitlines()
        self.assertEqual(lines[0], "#  bytes  ms")
        self.assertEqual(lines[1], "1  55083  1528.965")
        self.assertEqual(lines[2], "2  55083  834.645")

    def test_samples_arg_parsing(self):
        args = probe.parse_args(["--samples", "3"])
        self.assertEqual(args.samples, 3)
        self.assertEqual(probe.parse_args([]).samples, 5)
        self.assertEqual(probe.parse_args(["--since-seq", "5484"]).since_seq, "5484")

# ========================================================================
# 【结合（probe_history_stats.py 子进程 CLI + 临时历史文件）】
# ========================================================================

# ---- 原件节：tests/test_probe_history_stats_908.py ----
"""probe_history_stats.py 测试（任务 #908），临时文件走 tempfile。"""

SCRIPT = os.path.join(os.path.dirname(HERE), "probe_history_stats.py")
if not os.path.exists(SCRIPT):  # 入仓后脚本在仓库根、测试在 tests/
    SCRIPT = os.path.join(os.path.dirname(HERE), "probe_history_stats.py")
NOW = datetime(2026, 12, 11, 8, 0, 0, tzinfo=timezone.utc)
NOW_ISO = NOW.isoformat()

def row(service, ms, ok=True, minutes_ago=10):
    ts = (NOW - timedelta(minutes=minutes_ago)).isoformat()
    return json.dumps({"ts": ts, "service": service, "ms": ms, "ok": ok})

class ProbeHistoryStatsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.file = os.path.join(self.tmp.name, "history.jsonl")

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, lines):
        with open(self.file, "w", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")

    def run_cli(self, *extra, env=None):
        full_env = dict(os.environ)
        full_env.pop("PROBE_P95_WARN_MS", None)
        full_env.pop("PROBE_JITTER_WARN_MS", None)
        if env:
            full_env.update(env)
        return subprocess.run(
            [sys.executable, SCRIPT, *extra],
            capture_output=True, text=True, env=full_env)

    def stats_json(self, *extra, env=None):
        r = self.run_cli("--stats", "--file", self.file, "--now", NOW_ISO,
                         "--json", *extra, env=env)
        return r, json.loads(r.stdout) if r.stdout.strip() else None

    def test_24_samples_median_p95_hand_computed(self):
        # 10,20,...,240 共 24 笔。线性插值 type-7：
        # 中位 rank=0.5*23=11.5 -> (120+130)/2=125.0
        # p95 rank=0.95*23=21.85 -> 220+0.85*10=228.5，抖动=103.5
        self.write([row("ghostbus", ms) for ms in range(10, 241, 10)])
        r, data = self.stats_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        s = data["services"]["ghostbus"]
        self.assertEqual(s["count"], 24)
        self.assertEqual(s["success_rate_pct"], 100.0)
        self.assertEqual(s["median_ms"], 125.0)
        self.assertEqual(s["p95_ms"], 228.5)
        self.assertEqual(s["jitter_ms"], 103.5)
        self.assertEqual(data["bad_lines"], 0)

    def test_huge_sample_moves_p95(self):
        base = [row("ghostbus", 100) for _ in range(19)]
        self.write(base + [row("ghostbus", 100)])
        _, data = self.stats_json()
        self.assertEqual(data["services"]["ghostbus"]["p95_ms"], 100.0)
        self.write(base + [row("ghostbus", 10000)])
        r, data = self.stats_json()
        # 20 笔 p95 rank=0.95*19=18.05，排序后第 18/19 位（0 起）
        # 为 100/10000：100*0.95+10000*0.05=595.0
        self.assertEqual(data["services"]["ghostbus"]["p95_ms"], 595.0)
        # 压低阈值验证 warning 退出码
        r, _ = self.stats_json("--p95-warn-ms", "500")
        self.assertEqual(r.returncode, 10)

    def test_jitter_over_threshold_exit_10(self):
        # 中位约 100、p95 远超，抖动 > 1500
        self.write([row("fleet-ws", 100) for _ in range(20)]
                   + [row("fleet-ws", 5000) for _ in range(4)])
        r = self.run_cli("--stats", "--file", self.file, "--now", NOW_ISO)
        self.assertEqual(r.returncode, 10)
        self.assertIn("warning: fleet-ws jitter", r.stdout)

    def test_normal_exit_0_no_warning(self):
        self.write([row(svc, 50 + i) for svc in
                    ("ghostbus", "fleet-ws", "fleet-console")
                    for i in range(6)])
        r = self.run_cli("--stats", "--file", self.file, "--now", NOW_ISO)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNotIn("warning:", r.stdout)
        self.assertIn("ghostbus: count=6", r.stdout)

    def test_bad_lines_skipped_and_counted(self):
        self.write([row("ghostbus", 100) for _ in range(5)]
                   + ["not json", '{"ts": "x"}',
                      row("unknown-svc", 100),
                      json.dumps({"ts": NOW_ISO, "service": "ghostbus",
                                  "ms": -1, "ok": True}),
                      json.dumps({"ts": NOW_ISO, "service": "ghostbus",
                                  "ms": 100, "ok": "yes"})])
        r, data = self.stats_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(data["bad_lines"], 5)
        self.assertEqual(data["services"]["ghostbus"]["count"], 5)

    def test_ok_false_counts_rate_not_percentiles(self):
        self.write([row("ghostbus", 100) for _ in range(5)]
                   + [row("ghostbus", 99999, ok=False) for _ in range(5)])
        r, data = self.stats_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        s = data["services"]["ghostbus"]
        self.assertEqual(s["count"], 10)
        self.assertEqual(s["ok_count"], 5)
        self.assertEqual(s["success_rate_pct"], 50.0)
        self.assertEqual(s["median_ms"], 100.0)
        self.assertEqual(s["p95_ms"], 100.0)

    def test_insufficient_below_5_ok(self):
        self.write([row("fleet-console", 100) for _ in range(4)])
        r, data = self.stats_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        s = data["services"]["fleet-console"]
        self.assertEqual(s["status"], "insufficient")
        self.assertIsNone(s["median_ms"])
        self.assertIsNone(s["p95_ms"])
        self.assertIsNone(s["jitter_ms"])

    def test_old_rows_outside_window_excluded(self):
        self.write([row("ghostbus", 100, minutes_ago=10) for _ in range(5)]
                   + [row("ghostbus", 9999, minutes_ago=60 * 25)
                      for _ in range(5)])
        r, data = self.stats_json("--hours", "24")
        self.assertEqual(r.returncode, 0, r.stderr)
        s = data["services"]["ghostbus"]
        self.assertEqual(s["count"], 5)
        self.assertEqual(s["p95_ms"], 100.0)
        self.assertEqual(data["rows_in_window"], 5)

    def test_json_structure(self):
        self.write([row("ghostbus", 100 + i) for i in range(6)])
        r, data = self.stats_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        for key in ("file", "hours", "generated_at", "bad_lines",
                    "rows_in_window", "thresholds", "services", "warnings"):
            self.assertIn(key, data)
        self.assertEqual(set(data["services"]),
                         {"ghostbus", "fleet-ws", "fleet-console"})
        self.assertEqual(data["thresholds"],
                         {"p95_warn_ms": 2000.0, "jitter_warn_ms": 1500.0})
        self.assertEqual(data["warnings"], [])

    def test_append_then_read_back(self):
        for i in range(5):
            r = self.run_cli("--append", "ghostbus", str(100 + i), "true",
                             "--file", self.file, "--now", NOW_ISO)
            self.assertEqual(r.returncode, 0, r.stderr)
        r = self.run_cli("--append", "ghostbus", "0", "false",
                         "--file", self.file, "--now", NOW_ISO)
        self.assertEqual(r.returncode, 0, r.stderr)
        r, data = self.stats_json()
        self.assertEqual(r.returncode, 0, r.stderr)
        s = data["services"]["ghostbus"]
        self.assertEqual(s["count"], 6)
        self.assertEqual(s["ok_count"], 5)
        self.assertEqual(s["median_ms"], 102.0)

    def test_missing_file_exit_nonzero_not_10(self):
        r = self.run_cli("--stats", "--file",
                         os.path.join(self.tmp.name, "nope.jsonl"),
                         "--now", NOW_ISO)
        self.assertEqual(r.returncode, 2)
        self.assertIn("not found", r.stderr)

    def test_all_bad_exit_nonzero_not_10(self):
        self.write(["garbage", "{bad json"])
        r = self.run_cli("--stats", "--file", self.file, "--now", NOW_ISO)
        self.assertEqual(r.returncode, 2)
        self.assertIn("no valid rows", r.stderr)

    def test_threshold_env_override(self):
        self.write([row("ghostbus", 100) for _ in range(5)]
                   + [row("ghostbus", 300) for _ in range(5)])
        r, _ = self.stats_json()
        self.assertEqual(r.returncode, 0)
        r, data = self.stats_json(env={"PROBE_P95_WARN_MS": "200"})
        self.assertEqual(r.returncode, 10)
        self.assertTrue(any("p95" in w for w in data["warnings"]))

# ========================================================================
# 【系统（probe_console_live 真实浏览器桩页 + run_tests 接线端到端）】
# ========================================================================

# ---- 原件节：tests/test_probe_console_live_wiring.py ----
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
