#!/usr/bin/env python3
"""tests/test_diag_bundle.py - diag_bundle 模块合并测试（任务 #1690）。

按 #1680 test consolidation 合并计划 diag_bundle 组：共享区 tests/
中 5 件 diag_bundle 测试（901/907/917/925/926）合并为一个模块文件
候选，只出候选、不删原件、不合入。原文件名作节名保追溯；各节同名
辅助类/常量（FakeTransport 五节定义不同、FAKE_* 等）按节加后缀
改名，测试类名、测试方法与断言原文不变；导入与 diag_bundle
加载器五节共用一份（原各节加载逻辑等价：DIAG_BUNDLE_PATH 覆盖，
默认仓库根 diag_bundle.py）。

分组（编码纪律卡第十二章单体/结合/系统）：5 件均为假传输 +
tempfile 结合型（桩网络调用 db.main/build_bundle 真写临时包文件，
不连现网、不读真令牌），全部归结合组；单体组与系统组暂无件，
标题保留待新用例加入，不硬凑分类。

检查项对账：合并前 5 件共 47 例（13+8+9+9+8）、断言调用 239 处；
合并后同为 47 例、239 处（报告附实测）。

运行（在 diag_bundle.py 所在目录下）：
  python3 -m unittest discover -s tests -v
或 python3 tests/test_diag_bundle.py
"""
import hashlib
import importlib.util
import json
import os
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path


def load_module():
    path = os.environ.get("DIAG_BUNDLE_PATH") or str(
        Path(__file__).resolve().parent.parent / "diag_bundle.py")
    spec = importlib.util.spec_from_file_location("diag_bundle", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


db = load_module()

# =====================================================================
# 单体组（unit）：暂无件。纯函数级新用例今后加在此组。
# =====================================================================

# =====================================================================
# 结合组（integration）：假传输 + tempfile 真写包，覆盖
# 901 基础包 / 907 共现 / 917 保留 / 925 审计扫描 / 926 冒烟五节。
# =====================================================================

# ---------------------------------------------------------------------
# 节：test_diag_bundle_901.py（原文件节名保追溯）
# ---------------------------------------------------------------------

"""test_diag_bundle_901.py - diag_bundle.py 测试（桩网络/桩文件，不连现网、
不读真令牌；临时目录走 tempfile）。

跑法：python3 tests/test_diag_bundle_901.py
被测脚本默认取仓库根 diag_bundle.py，可用环境变量 DIAG_BUNDLE_PATH 覆盖。
"""


FAKE_TOKEN_901 = "FAKE_TOKEN_0123456789abcdef0123456789abcdefXYZ"


class FakeTransport_901:
    """桩传输：按 URL 路由返回桩数据，可模拟不可达。"""

    def __init__(self, down=(), round_check="ok"):
        self.down = set(down)          # 含这些子串的 URL 抛 Unavailable
        self.round_check = round_check  # ok / missing / fail-exit

    def _check(self, url):
        for frag in self.down:
            if frag in url:
                raise db.Unavailable(f"GET {url} 失败: 桩不可达")

    def get_json(self, url, headers=None):
        self._check(url)
        if url.endswith("/api/state"):
            return 200, {
                "seq": 4242,
                "counts": {"queued": 1, "claimed": 2, "done": 800,
                           "cancelled": 90, "total": 893},
                "relayFiles": {"total": 10, "totalBytes": 12345},
                "agents": [{"name": "chovy", "online": True},
                           {"name": "worker-01", "online": True}],
                "wsRoot": [
                    {"name": "server-v99.mjs.b64"},
                    {"name": "server-v111.mjs.b64"},
                    {"name": "console-v99.html.b64"},
                    {"name": "console-v116.html.b64"},
                    {"name": "round_check2.py.b64"},
                ],
            }, 12
        if url.endswith("/api/alerts"):
            return 200, {
                "count": 3, "critical": 1, "warning": 2,
                "alerts": [
                    {"level": "critical", "kind": "usage",
                     "agent": "worker-01", "title": "用量告警",
                     "detail": f"token={FAKE_TOKEN_901} 明细",
                     "at": "2026-12-11T00:00:00Z",
                     "fingerprint": "fp1"},
                    {"level": "warning", "kind": "usage",
                     "agent": "worker-02", "title": "用量提醒",
                     "detail": "普通明细", "at": "2026-12-11T01:00:00Z",
                     "fingerprint": "fp2"},
                    {"level": "warning", "kind": "usage",
                     "agent": "chovy", "title": "第三条",
                     "detail": "x" * 500, "at": "2026-12-11T02:00:00Z",
                     "fingerprint": "fp3"},
                ],
            }, 8
        if url.endswith("/api/audit"):
            return 200, {"audit": [
                {"at": f"2026-12-11T0{i}:00:00Z", "actor": "chovy",
                 "action": "task.create", "target": f"#{900 + i}",
                 "detail": "派任务"} for i in range(5)
            ]}, 9
        raise AssertionError(f"未桩的 URL: {url}")

    def http_probe(self, url, headers=None):
        self._check(url)
        if "/files/__round_check_probe__" in url:
            return 404, 5
        return 200, 6

    def tcp_probe(self, host, port):
        if "tcp-down" in self.down:
            return False, 3
        return True, 4

    def run_round_check(self, path, cfg):
        if self.round_check == "missing":
            raise db.Unavailable(f"round_check2 脚本不存在: {path}")
        if self.round_check == "fail-exit":
            return 1, '{"ok": false, "note": "有 FAIL 项"}\n'
        return 0, f'{{"ok": true, "leak": "{FAKE_TOKEN_901}"}}\n'


def make_cfg_901(**kw):
    base = dict(alert_limit=2, audit_limit=3,
                known_secrets=(FAKE_TOKEN_901,),
                credentials_available={"bus_key": True})
    base.update(kw)
    return db.Config(**base)


class TestDiagBundle(unittest.TestCase):
    def build(self, transport=None, cfg=None, out_name="bundle", **kw):
        tmp = tempfile.mkdtemp(prefix="diag-bundle-test-")
        out = os.path.join(tmp, out_name)
        code, manifest = db.build_bundle(
            out, transport or FakeTransport_901(), cfg or make_cfg_901(), **kw)
        return out, code, manifest

    def read(self, out, name):
        with open(os.path.join(out, name), "rb") as f:
            return f.read()

    # 1. 清单逐项存在且 sha256 对得上
    def test_manifest_entries_exist_and_sha_match(self):
        out, code, manifest = self.build()
        self.assertEqual(code, db.EXIT_OK)
        names = {f["name"] for f in manifest["files"]}
        self.assertEqual(names, {"manifest.json", "round_check2.txt",
                                 "services.json", "alerts.json",
                                 "audit.json", "state-summary.json",
                                 "cooccur.json", "retention.json", "audit-scan.json", "smoke.json",
                                 "archive-trigger.json",
                                 # forbidden-attempts.json 同为模块文档头所列固定节
                                 #（无事件源时标 unknown 照常出包），期望集随规格同步
                                 "forbidden-attempts.json"})
        for entry in manifest["files"]:
            path = os.path.join(out, entry["name"])
            self.assertTrue(os.path.isfile(path), entry["name"])
            if entry["sha256"] is None:
                self.assertEqual(entry["name"], "manifest.json")
                continue
            data = self.read(out, entry["name"])
            self.assertEqual(len(data), entry["bytes"])
            self.assertEqual(hashlib.sha256(data).hexdigest(),
                             entry["sha256"])
        on_disk = json.loads(self.read(out, "manifest.json"))
        self.assertEqual(on_disk["files"], manifest["files"])

    # 2. 包内 grep 不到构造的假令牌串
    def test_fake_token_not_in_bundle(self):
        out, code, _ = self.build()
        for name in os.listdir(out):
            data = self.read(out, name)
            self.assertNotIn(FAKE_TOKEN_901.encode(), data, name)
        self.assertIn(db.REDACTED.encode(),
                      self.read(out, "round_check2.txt"))
        self.assertIn(db.REDACTED.encode(), self.read(out, "alerts.json"))

    # 3. 服务不可达时包仍生成且退出码可区分（1）
    def test_unreachable_still_builds_partial_exit(self):
        out, code, manifest = self.build(
            transport=FakeTransport_901(down=["8380", "tcp-down"]))
        self.assertEqual(code, db.EXIT_PARTIAL)
        self.assertTrue(manifest["partial"])
        self.assertTrue(os.path.isfile(os.path.join(out, "manifest.json")))
        alerts = json.loads(self.read(out, "alerts.json"))
        self.assertFalse(alerts["available"])
        self.assertIn("error", alerts)
        services = json.loads(self.read(out, "services.json"))
        self.assertFalse(services["services"]["ghostbus"]["listening"])

    # 4. manifest 含版本号与任务计数字段（桩数据，数值取最大 N）
    def test_manifest_versions_and_task_counts(self):
        _, _, manifest = self.build()
        self.assertEqual(manifest["versions"],
                         {"server": "v111", "console_html": "v116"})
        self.assertEqual(manifest["task_counts"]["total"], 893)
        self.assertIn("generated_at_jst", manifest)
        self.assertTrue(manifest["generated_at_jst"].endswith("+09:00"))

    # 5. 脱敏打码生效（键值对 / Bearer / 长串 / 已知秘密）
    def test_redact_patterns(self):
        s = (f"token=abc123 secret: xyz Bearer {FAKE_TOKEN_901} "
             f"plain {FAKE_TOKEN_901} short ok")
        out = db.redact(s, known_secrets=(FAKE_TOKEN_901,))
        self.assertNotIn("abc123", out)
        self.assertNotIn("xyz", out)
        self.assertNotIn(FAKE_TOKEN_901, out)
        self.assertIn("short ok", out)
        obj = db.redact_obj({"api_key": "whatever", "note": FAKE_TOKEN_901},
                            known_secrets=(FAKE_TOKEN_901,))
        self.assertEqual(obj["api_key"], db.REDACTED)
        self.assertEqual(obj["note"], db.REDACTED)

    # 6. 参数错误退出非 0（且与 partial 的 1 可区分，为 2）
    def test_param_errors_exit_2(self):
        with self.assertRaises(db.ParamError):
            self.build(cfg=make_cfg_901(alert_limit=-1))
        with tempfile.TemporaryDirectory() as tmp:
            out = os.path.join(tmp, "b")
            code = db.main(["--out", out, "--alert-limit", "-1"],
                           transport=FakeTransport_901())
            self.assertEqual(code, db.EXIT_PARAM)
            self.assertFalse(os.path.exists(out))
        with self.assertRaises(SystemExit) as cm:  # 缺 --out
            db.main([], transport=FakeTransport_901())
        self.assertEqual(cm.exception.code, 2)

    # 7. 重复导出不覆盖旧包；--force 才覆盖
    def test_repeat_export_refuses_overwrite(self):
        out, code, _ = self.build()
        self.assertEqual(code, db.EXIT_OK)
        before = self.read(out, "manifest.json")
        with self.assertRaises(db.ParamError):
            db.build_bundle(out, FakeTransport_901(), make_cfg_901())
        self.assertEqual(self.read(out, "manifest.json"), before)
        code2, _ = db.build_bundle(out, FakeTransport_901(), make_cfg_901(),
                                   force=True)
        self.assertEqual(code2, db.EXIT_OK)

    # 8. 告警/审计摘要条数上限与截断（不整表倾倒）
    def test_summary_limits_and_truncation(self):
        out, _, _ = self.build()
        alerts = json.loads(self.read(out, "alerts.json"))
        self.assertEqual(alerts["total"], 3)
        self.assertEqual(alerts["shown"], 2)      # alert_limit=2
        self.assertEqual(alerts["limit"], 2)
        audit = json.loads(self.read(out, "audit.json"))
        self.assertEqual(audit["total_returned"], 5)
        self.assertEqual(audit["shown"], 3)       # audit_limit=3
        summary = db.summarize_alerts(
            {"alerts": [{"detail": "y" * 500}]}, 20)
        self.assertLessEqual(len(summary["alerts"][0]["detail"]), 201)

    # 9. round_check2 取不到时写明原因、包仍生成、退出码 1
    def test_round_check_missing_reason(self):
        out, code, manifest = self.build(
            transport=FakeTransport_901(round_check="missing"))
        self.assertEqual(code, db.EXIT_PARTIAL)
        text = self.read(out, "round_check2.txt").decode()
        self.assertIn("取不到", text)
        self.assertIn("不存在", text)
        self.assertIsNone(manifest["round_check_exit"])

    # 10. round_check2 有 FAIL（exit 非 0）但输出取到：不算 partial
    def test_round_check_fail_exit_still_collected(self):
        out, code, manifest = self.build(
            transport=FakeTransport_901(round_check="fail-exit"))
        self.assertEqual(code, db.EXIT_OK)
        self.assertEqual(manifest["round_check_exit"], 1)
        self.assertIn("有 FAIL 项",
                      self.read(out, "round_check2.txt").decode())

    # 11. zip 输出：包内件齐全、manifest 可读、假令牌不在包内
    def test_zip_output(self):
        out, code, manifest = self.build(out_name="bundle.zip")
        self.assertEqual(code, db.EXIT_OK)
        with zipfile.ZipFile(out) as z:
            names = set(z.namelist())
            self.assertEqual(names, {f["name"] for f in manifest["files"]})
            for name in names:
                self.assertNotIn(FAKE_TOKEN_901.encode(), z.read(name), name)
            m = json.loads(z.read("manifest.json"))
            self.assertEqual(m["task_counts"]["total"], 893)
        with self.assertRaises(db.ParamError):  # zip 已存在不覆盖
            db.build_bundle(out, FakeTransport_901(), make_cfg_901())

    # 12. 禁止收集 *token*/*secret*/*.key 文件名判定
    def test_forbidden_filenames(self):
        for name in ("worker-token.txt", "fleet-ws-token.txt",
                     "my-secret.json", "id_rsa.key", "TOKEN.txt"):
            self.assertTrue(db.is_forbidden_filename(name), name)
        for name in ("round_check2.py", "diag_bundle.py", "manifest.json"):
            self.assertFalse(db.is_forbidden_filename(name), name)

    # 13. 三服务探针口径：端口/HTTP 状态/耗时/预期齐全
    def test_services_shape(self):
        out, _, _ = self.build()
        services = json.loads(
            self.read(out, "services.json"))["services"]
        self.assertEqual(set(services),
                         {"ghostbus", "fleet-ws", "fleet-console"})
        self.assertEqual(services["ghostbus"]["port"], 8377)
        self.assertEqual(services["fleet-ws"]["port"], 8378)
        self.assertEqual(services["fleet-console"]["port"], 8380)
        self.assertEqual(services["fleet-ws"]["http_status"], 404)
        self.assertEqual(services["fleet-ws"]["http_expected"], 404)
        for entry in services.values():
            self.assertTrue(entry["listening"])
            self.assertTrue(entry["ok"])
            self.assertIn("tcp_ms", entry)
            self.assertIn("http_ms", entry)

# ---------------------------------------------------------------------
# 节：test_diag_bundle_cooccur_907.py（原文件节名保追溯）
# ---------------------------------------------------------------------

"""任务 #907：异常共现扫描结果进故障诊断包。

假传输 + tempfile，不连现网；凭证文件指向临时空文件，不读真实密钥。
DIAG_BUNDLE_PATH 可指向基线版 diag_bundle.py 跑对照（应至少 3 项失败）。
"""


class FakeTransport_cooccur_907:
    def get_json(self, url, headers=None):
        if url.endswith("/api/state"):
            return 200, {"seq": 1, "counts": {"done": 1}, "wsRoot": [],
                         "agents": []}, 1
        if url.endswith("/api/alerts"):
            return 200, {"count": 0, "alerts": []}, 1
        if url.endswith("/api/audit"):
            return 200, {"audit": []}, 1
        return 404, None, 1

    def http_probe(self, url, headers=None):
        return (404 if "__round_check_probe__" in url else 200), 1

    def tcp_probe(self, host, port):
        return True, 1

    def run_round_check(self, path, cfg):
        return 0, '{"ok": true}\n'


def window_cooccur_907(start, kinds, summary="代表事件"):
    return {
        "start": start, "end": start, "kind_count": len(kinds),
        "event_count": len(kinds), "kinds": kinds,
        "counts": {k: 1 for k in kinds},
        "representatives": [
            {"kind": kinds[0], "at": start, "summary": summary}],
    }


class CooccurBundleTest(unittest.TestCase):
    def run_bundle(self, tmp, cooccur_arg="__none__", cwd=None):
        out = os.path.join(tmp, "bundle")
        empty = os.path.join(tmp, "empty-cred.txt")
        Path(empty).write_text("")
        argv = ["--out", out,
                "--bus-key-file", empty, "--bus-token-file", empty,
                "--fleet-ws-token-file", empty]
        if cooccur_arg != "__none__":
            argv += ["--cooccur", cooccur_arg]
        old = os.getcwd()
        try:
            if cwd:
                os.chdir(cwd)
            code = db.main(argv, transport=FakeTransport_cooccur_907())
        finally:
            os.chdir(old)
        manifest = json.loads(Path(out, "manifest.json").read_text())
        cooccur = json.loads(Path(out, "cooccur.json").read_text())
        return code, manifest, cooccur, Path(out, "cooccur.json").read_text()

    def write_json(self, tmp, data, name="scan.json"):
        p = os.path.join(tmp, name)
        Path(p).write_text(json.dumps(data, ensure_ascii=False))
        return p

    def test_one_window_manifest_and_summary(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, [window_cooccur_907(
                "2026-12-11T08:32:00+09:00",
                ["alert:usage-near", "alert:workspace-quota",
                 "task:cancelled"])])
            code, manifest, cooccur, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(manifest["cooccur_window_count"], 1)
            self.assertEqual(manifest["cooccur_status"], "ok")
            self.assertEqual(cooccur["window_count"], 1)
            self.assertEqual(cooccur["max_kind_count"], 3)
            self.assertIn("alert:usage-near", cooccur["summary"])
            self.assertTrue(
                cooccur["windows"][0]["start_jst"].startswith(
                    "2026-12-11T08:32:00"))

    def test_missing_file_unknown_exit_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            code, manifest, cooccur, _ = self.run_bundle(
                tmp, os.path.join(tmp, "nope.json"))
            self.assertEqual(code, 0)
            self.assertEqual(cooccur["status"], "unknown")
            self.assertEqual(cooccur["reason_category"], "missing")
            self.assertIsNone(manifest["cooccur_window_count"])

    def test_bad_json_unknown_no_crash(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = os.path.join(tmp, "bad.json")
            Path(src).write_text("{not json")
            code, manifest, cooccur, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(cooccur["status"], "unknown")
            self.assertEqual(cooccur["reason_category"], "invalid_json")
            self.assertIsNone(manifest["cooccur_max_kind_count"])

    def test_multi_window_max_kind_count(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, [
                window_cooccur_907("2026-12-11T01:00:00+09:00", ["a", "b", "c"]),
                window_cooccur_907("2026-12-11T02:00:00+09:00",
                       ["a", "b", "c", "d", "e"]),
                window_cooccur_907("2026-12-11T03:00:00+09:00", ["a", "b"]),
            ])
            code, manifest, cooccur, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(cooccur["window_count"], 3)
            self.assertEqual(cooccur["max_kind_count"], 5)
            self.assertEqual(manifest["cooccur_max_kind_count"], 5)

    def test_redaction_token_summary_not_raw(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, [window_cooccur_907(
                "2026-12-11T08:32:00+09:00", ["a", "b", "c"],
                summary="boom token=supersecretvalue123 end")])
            code, manifest, cooccur, raw = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertNotIn("supersecretvalue123", raw)
            self.assertIn("REDACTED", raw)

    def test_auto_detect_latest_in_cwd(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.write_json(tmp, [window_cooccur_907(
                "2026-12-11T08:32:00+09:00", ["a", "b", "c"])],
                name="anomaly-cooccur-latest.json")
            code, manifest, cooccur, _ = self.run_bundle(tmp, cwd=tmp)
            self.assertEqual(code, 0)
            self.assertEqual(cooccur["status"], "ok")
            self.assertEqual(manifest["cooccur_window_count"], 1)
            self.assertEqual(cooccur["source"],
                             "anomaly-cooccur-latest.json")

    def test_empty_list_is_ok_zero_not_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, [])
            code, manifest, cooccur, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(cooccur["status"], "ok")
            self.assertEqual(cooccur["window_count"], 0)
            self.assertEqual(cooccur["max_kind_count"], 0)
            self.assertEqual(manifest["cooccur_window_count"], 0)

    def test_invalid_shape_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, {"unexpected": 1})
            code, manifest, cooccur, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(cooccur["status"], "unknown")
            self.assertEqual(cooccur["reason_category"], "invalid_shape")

# ---------------------------------------------------------------------
# 节：test_diag_bundle_retention_917.py（原文件节名保追溯）
# ---------------------------------------------------------------------

"""任务 #917：历史分层保留核查结果进故障诊断包。

假传输 + tempfile，不连现网；凭证文件指向临时空文件，不读真实密钥。
DIAG_BUNDLE_PATH 可指向基线版 diag_bundle_1849.py 跑对照（应至少 3 项失败）。
核查结果形状按 history_retention_check_1849.py --json 真实输出构造。
"""


CATEGORIES_retention_917 = ("events", "alerts", "audit", "usage", "probe")
RETENTION_DAYS_retention_917 = {"events": 90, "alerts": 180, "audit": 365,
                  "usage": 180, "probe": 30}


class FakeTransport_retention_917:
    def get_json(self, url, headers=None):
        if url.endswith("/api/state"):
            return 200, {"seq": 1, "counts": {"done": 1}, "wsRoot": [],
                         "agents": []}, 1
        if url.endswith("/api/alerts"):
            return 200, {"count": 0, "alerts": []}, 1
        if url.endswith("/api/audit"):
            return 200, {"audit": []}, 1
        return 404, None, 1

    def http_probe(self, url, headers=None):
        return (404 if "__round_check_probe__" in url else 200), 1

    def tcp_probe(self, host, port):
        return True, 1

    def run_round_check(self, path, cfg):
        return 0, '{"ok": true}\n'


def check_payload_retention_917(over=(), note=""):
    categories = []
    for i, cat in enumerate(CATEGORIES_retention_917):
        status = "over" if cat in over else "ok"
        categories.append({
            "category": cat,
            "path": "/srv/history/%s.jsonl" % cat,
            "status": status,
            "size_bytes": 1000 * (i + 1),
            "record_count": 10 * (i + 1),
            "oldest_time": "2026-01-01T00:00:00Z",
            "oldest_epoch": 1767225600.0,
            "age_days": 400.0 if status == "over" else 10.0,
            "retention_days": RETENTION_DAYS_retention_917[cat],
            "unknown_records": 0,
            "note": note,
        })
    summary = {s: sum(1 for c in categories if c["status"] == s)
               for s in ("ok", "over", "missing", "unknown")}
    return {"generated_at": "2026-12-11T09:49:00Z",
            "exit_code": 10 if over else 0,
            "summary": summary, "categories": categories}


class RetentionBundleTest(unittest.TestCase):
    def run_bundle(self, tmp, retention_arg="__none__", cwd=None):
        out = os.path.join(tmp, "bundle")
        empty = os.path.join(tmp, "empty-cred.txt")
        Path(empty).write_text("")
        argv = ["--out", out,
                "--cooccur", os.path.join(tmp, "no-cooccur.json"),
                "--bus-key-file", empty, "--bus-token-file", empty,
                "--fleet-ws-token-file", empty]
        if retention_arg != "__none__":
            argv += ["--retention-result", retention_arg]
        old = os.getcwd()
        try:
            if cwd:
                os.chdir(cwd)
            code = db.main(argv, transport=FakeTransport_retention_917())
        finally:
            os.chdir(old)
        manifest = json.loads(Path(out, "manifest.json").read_text())
        retention = json.loads(Path(out, "retention.json").read_text())
        return code, manifest, retention, Path(out, "retention.json").read_text()

    def write_json(self, tmp, data, name="check.json"):
        p = os.path.join(tmp, name)
        Path(p).write_text(json.dumps(data, ensure_ascii=False))
        return p

    def test_one_over_manifest_and_summary(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, check_payload_retention_917(over=("probe",)))
            code, manifest, retention, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(manifest["retention_over_count"], 1)
            self.assertEqual(manifest["retention_status"], "ok")
            self.assertEqual(retention["over_count"], 1)
            self.assertEqual(retention["over_categories"], ["probe"])
            self.assertEqual(len(retention["categories"]), 5)
            probe = [c for c in retention["categories"]
                     if c["category"] == "probe"][0]
            self.assertTrue(probe["over_retention"])
            self.assertEqual(probe["size_bytes"], 5000)
            self.assertEqual(probe["record_count"], 50)
            self.assertIn("- probe status=over", retention["summary"])
            self.assertIn("over_retention=true", retention["summary"])

    def test_missing_file_unknown_exit_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            code, manifest, retention, _ = self.run_bundle(
                tmp, os.path.join(tmp, "nope.json"))
            self.assertEqual(code, 0)
            self.assertEqual(retention["status"], "unknown")
            self.assertEqual(retention["reason_category"], "missing")
            self.assertIsNone(manifest["retention_over_count"])

    def test_bad_json_unknown_no_crash(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = os.path.join(tmp, "bad.json")
            Path(src).write_text("{not json")
            code, manifest, retention, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(retention["status"], "unknown")
            self.assertEqual(retention["reason_category"], "invalid_json")
            self.assertIsNone(manifest["retention_over_count"])

    def test_zero_over_is_ok_zero_not_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, check_payload_retention_917())
            code, manifest, retention, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(retention["status"], "ok")
            self.assertEqual(manifest["retention_over_count"], 0)

    def test_all_five_over(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, check_payload_retention_917(over=CATEGORIES_retention_917))
            code, manifest, retention, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(manifest["retention_over_count"], 5)
            self.assertEqual(retention["over_categories"], list(CATEGORIES_retention_917))

    def test_missing_field_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            payload = check_payload_retention_917(over=("events",))
            del payload["categories"][0]["size_bytes"]
            src = self.write_json(tmp, payload)
            code, manifest, retention, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(retention["status"], "unknown")
            self.assertEqual(retention["reason_category"], "invalid_shape")
            self.assertIsNone(manifest["retention_over_count"])

    def test_missing_category_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            payload = check_payload_retention_917()
            payload["categories"] = payload["categories"][:4]
            src = self.write_json(tmp, payload)
            code, manifest, retention, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(retention["status"], "unknown")
            self.assertEqual(retention["reason_category"], "invalid_shape")

    def test_auto_detect_latest_in_cwd(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.write_json(tmp, check_payload_retention_917(over=("audit",)),
                            name="history-retention-latest.json")
            code, manifest, retention, _ = self.run_bundle(tmp, cwd=tmp)
            self.assertEqual(code, 0)
            self.assertEqual(retention["status"], "ok")
            self.assertEqual(manifest["retention_over_count"], 1)
            self.assertEqual(retention["source"],
                             "history-retention-latest.json")

    def test_source_path_not_in_bundle(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, check_payload_retention_917())
            code, manifest, retention, raw = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertNotIn("/srv/history/", raw)
            for c in retention["categories"]:
                self.assertNotIn("path", c)

# ---------------------------------------------------------------------
# 节：test_diag_bundle_audit_scan_925.py（原文件节名保追溯）
# ---------------------------------------------------------------------

"""任务 #925：审计敏感值扫描结果进故障诊断包。

假传输 + tempfile，不连现网、不读密钥；凭证文件指向临时空文件。
DIAG_BUNDLE_PATH 可指向基线版 diag_bundle-2049 解码版跑对照
（应至少 3 项失败）。扫描汇总形状按 audit_sensitive_scan.py --json
构造：{files, findings, counts}，findings 每条含文件/行号/类别/长度/
sha 前 8 位；另塞一条假命中值原文，断言包内 grep 不到。
"""


FAKE_HIT_audit_scan_925 = "FAKE-HIT-VALUE-925-abcdef"
FAKE_PATH_audit_scan_925 = "fake-dir-925/fake-file-925.txt"
FAKE_SHA_audit_scan_925 = "deadbeef"


class FakeTransport_audit_scan_925:
    def get_json(self, url, headers=None):
        if url.endswith("/api/state"):
            return 200, {"seq": 1, "counts": {"done": 1}, "wsRoot": [],
                         "agents": []}, 1
        if url.endswith("/api/alerts"):
            return 200, {"count": 0, "alerts": []}, 1
        if url.endswith("/api/audit"):
            return 200, {"audit": []}, 1
        return 404, None, 1

    def http_probe(self, url, headers=None):
        return (404 if "__round_check_probe__" in url else 200), 1

    def tcp_probe(self, host, port):
        return True, 1

    def run_round_check(self, path, cfg):
        return 0, '{"ok": true}\n'


def scan_payload_audit_scan_925():
    return {
        "generated_at": "2026-12-11T10:49:00Z",
        "files": 12,
        "findings": [
            {"file": FAKE_PATH_audit_scan_925, "line": 42, "category": "token_like",
             "length": 24, "sha256_prefix": FAKE_SHA_audit_scan_925, "value": FAKE_HIT_audit_scan_925},
            {"file": FAKE_PATH_audit_scan_925, "line": 77, "category": "token_like",
             "length": 24, "sha256_prefix": FAKE_SHA_audit_scan_925, "value": FAKE_HIT_audit_scan_925},
            {"file": "other-925.txt", "line": 3,
             "category": "password_like", "length": 10,
             "sha256_prefix": "cafef00d", "value": FAKE_HIT_audit_scan_925},
        ],
        "counts": {"token_like": 2, "password_like": 1},
    }


class AuditScanBundleTest(unittest.TestCase):
    def run_bundle(self, tmp, audit_arg="__none__", cwd=None):
        out = os.path.join(tmp, "bundle")
        empty = os.path.join(tmp, "empty-cred.txt")
        Path(empty).write_text("")
        argv = ["--out", out,
                "--cooccur", os.path.join(tmp, "no-cooccur.json"),
                "--retention-result", os.path.join(tmp, "no-retention.json"),
                "--bus-key-file", empty, "--bus-token-file", empty,
                "--fleet-ws-token-file", empty]
        if audit_arg != "__none__":
            argv += ["--audit-scan", audit_arg]
        old = os.getcwd()
        try:
            if cwd:
                os.chdir(cwd)
            code = db.main(argv, transport=FakeTransport_audit_scan_925())
        finally:
            os.chdir(old)
        manifest = json.loads(Path(out, "manifest.json").read_text())
        section = json.loads(Path(out, "audit-scan.json").read_text())
        bundle_text = "\n".join(
            p.read_text(errors="replace")
            for p in sorted(Path(out).iterdir()) if p.is_file())
        return code, manifest, section, bundle_text

    def write_json(self, tmp, data, name="scan.json"):
        p = os.path.join(tmp, name)
        Path(p).write_text(json.dumps(data, ensure_ascii=False))
        return p

    def test_findings_counts_only_no_detail_in_bundle(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, scan_payload_audit_scan_925())
            code, manifest, section, bundle_text = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(manifest["audit_scan_status"], "ok")
            self.assertEqual(manifest["audit_scan_finding_count"], 3)
            self.assertEqual(manifest["audit_scan_file_count"], 12)
            self.assertEqual(section["status"], "ok")
            self.assertEqual(section["scanned_file_count"], 12)
            self.assertEqual(section["finding_count"], 3)
            self.assertEqual(
                {i["category"]: i["count"]
                 for i in section["counts_by_category"]},
                {"password_like": 1, "token_like": 2})
            self.assertEqual(section["scanned_at"], "2026-12-11T10:49:00Z")
            self.assertTrue(section["scanned_at_jst"].startswith(
                "2026-12-11T19:49:00"))
            self.assertFalse(section["scanned_at_unknown"])
            self.assertNotIn(FAKE_HIT_audit_scan_925, bundle_text)
            self.assertNotIn(FAKE_PATH_audit_scan_925, bundle_text)
            self.assertNotIn(FAKE_SHA_audit_scan_925, bundle_text)
            self.assertNotIn("other-925.txt", bundle_text)
            self.assertNotIn('"line"', Path(
                tmp, "bundle", "audit-scan.json").read_text())

    def test_missing_file_unknown_exit_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            code, manifest, section, _ = self.run_bundle(
                tmp, os.path.join(tmp, "nope.json"))
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "missing")
            self.assertIsNone(manifest["audit_scan_finding_count"])
            self.assertIsNone(section["finding_count"])

    def test_bad_json_unknown_no_crash(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = os.path.join(tmp, "bad.json")
            Path(src).write_text("{not json")
            code, manifest, section, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "invalid_json")
            self.assertIsNone(manifest["audit_scan_finding_count"])

    def test_zero_findings_ok_zero_not_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, {"files": 5, "findings": [],
                                        "counts": {}})
            code, manifest, section, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "ok")
            self.assertEqual(section["finding_count"], 0)
            self.assertEqual(manifest["audit_scan_finding_count"], 0)
            self.assertEqual(section["counts_by_category"], [])
            self.assertIsNone(section["scanned_at"])
            self.assertTrue(section["scanned_at_unknown"])

    def test_counts_by_category_correct(self):
        with tempfile.TemporaryDirectory() as tmp:
            payload = scan_payload_audit_scan_925()
            payload["counts"] = {"token_like": 2, "password_like": 1,
                                 "key_like": 0}
            src = self.write_json(tmp, payload)
            code, manifest, section, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            by_cat = {i["category"]: i["count"]
                      for i in section["counts_by_category"]}
            self.assertEqual(by_cat["token_like"], 2)
            self.assertEqual(by_cat["password_like"], 1)
            self.assertEqual(by_cat["key_like"], 0)
            self.assertIn("- token_like 2 条", section["summary"])

    def test_auto_detect_conventional_filename(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.write_json(tmp, scan_payload_audit_scan_925(),
                            name="audit-sensitive-latest.json")
            code, manifest, section, _ = self.run_bundle(tmp, cwd=tmp)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "ok")
            self.assertEqual(section["source"],
                             "audit-sensitive-latest.json")
            self.assertEqual(manifest["audit_scan_finding_count"], 3)

    def test_invalid_shape_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, {"files": 3, "findings": "nope",
                                        "counts": {}})
            code, manifest, section, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "invalid_shape")
            self.assertIsNone(manifest["audit_scan_finding_count"])

    def test_missing_fields_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, {"findings": []})
            code, manifest, section, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "invalid_shape")

    def test_forbidden_filename_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, scan_payload_audit_scan_925(),
                                  name="scan-token.json")
            code, manifest, section, bundle_text = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"],
                             "forbidden_filename")
            self.assertNotIn(FAKE_HIT_audit_scan_925, bundle_text)

# ---------------------------------------------------------------------
# 节：test_diag_bundle_smoke_926.py（原文件节名保追溯）
# ---------------------------------------------------------------------

"""任务 #926：冒烟双向核对结果进故障诊断包。

假传输 + tempfile，不连现网、不读密钥（凭证文件指向临时空文件）。
DIAG_BUNDLE_PATH 可指向基线版 diag_bundle.py 跑对照（应至少 3 项
失败：基线无 --smoke-file 参数、无 smoke.json 节、manifest 无
smoke_verdict）。
约定文件形状：{member, at, sourceBytes, sourceSha256, replyBytes,
replySha256, verdict}，verdict 为 pass/fail。
注意：包内文件集新增 smoke.json，现有 diag_bundle 测试对包内文件
集的断言可能需同步（总管集成时处理仓库旧测试）。
"""


SOURCE_SHA_smoke_926 = "419d8daa38576c4e6d2ea44bfac54926c4fa104193496085493f5e0fec2d553b"
REPLY_SHA_smoke_926 = "9be91b7eb0328e380967a01cf5b0751c8fc3a435fb5a9257ef26f9a910675492"
SMOKE_BODY_smoke_926 = "smoke-body-text-926-must-not-enter-bundle"


class FakeTransport_smoke_926:
    def get_json(self, url, headers=None):
        if url.endswith("/api/state"):
            return 200, {"seq": 1, "counts": {"done": 1}, "wsRoot": [],
                         "agents": []}, 1
        if url.endswith("/api/alerts"):
            return 200, {"count": 0, "alerts": []}, 1
        if url.endswith("/api/audit"):
            return 200, {"audit": []}, 1
        return 404, None, 1

    def http_probe(self, url, headers=None):
        return (404 if "__round_check_probe__" in url else 200), 1

    def tcp_probe(self, host, port):
        return True, 1

    def run_round_check(self, path, cfg):
        return 0, '{"ok": true}\n'


def smoke_payload_smoke_926(**over):
    payload = {
        "member": "worker-01",
        "at": "2026-12-11T12:52:33Z",
        "sourceBytes": 23,
        "sourceSha256": SOURCE_SHA_smoke_926,
        "replyBytes": 32,
        "replySha256": REPLY_SHA_smoke_926,
        "verdict": "pass",
        "body": SMOKE_BODY_smoke_926,
    }
    payload.update(over)
    return payload


class SmokeBundleTest(unittest.TestCase):
    def run_bundle(self, tmp, smoke_arg="__none__", cwd=None):
        out = os.path.join(tmp, "bundle")
        empty = os.path.join(tmp, "empty-cred.txt")
        Path(empty).write_text("")
        argv = ["--out", out,
                "--cooccur", os.path.join(tmp, "no-cooccur.json"),
                "--retention-result", os.path.join(tmp, "no-ret.json"),
                "--audit-scan", os.path.join(tmp, "no-audit.json"),
                "--bus-key-file", empty, "--bus-token-file", empty,
                "--fleet-ws-token-file", empty]
        if smoke_arg != "__none__":
            argv += ["--smoke-file", smoke_arg]
        old = os.getcwd()
        try:
            if cwd:
                os.chdir(cwd)
            code = db.main(argv, transport=FakeTransport_smoke_926())
        finally:
            os.chdir(old)
        manifest = json.loads(Path(out, "manifest.json").read_text())
        section = json.loads(Path(out, "smoke.json").read_text())
        bundle_text = "\n".join(
            p.read_text(errors="replace")
            for p in sorted(Path(out).iterdir()) if p.is_file())
        return code, manifest, section, bundle_text, out

    def write_json(self, tmp, data, name="smoke-result.json"):
        p = os.path.join(tmp, name)
        Path(p).write_text(json.dumps(data, ensure_ascii=False))
        return p

    def test_pass_manifest_and_shas_in_bundle(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, smoke_payload_smoke_926())
            code, manifest, section, bundle_text, out = self.run_bundle(
                tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "ok")
            self.assertEqual(section["verdict"], "pass")
            self.assertEqual(section["member"], "worker-01")
            self.assertEqual(section["sourceBytes"], 23)
            self.assertEqual(section["replyBytes"], 32)
            self.assertEqual(section["sourceSha256"], SOURCE_SHA_smoke_926)
            self.assertEqual(section["replySha256"], REPLY_SHA_smoke_926)
            self.assertIn(SOURCE_SHA_smoke_926, bundle_text)
            self.assertIn(REPLY_SHA_smoke_926, bundle_text)
            self.assertNotIn(SMOKE_BODY_smoke_926, bundle_text)
            self.assertEqual(manifest["smoke_status"], "ok")
            self.assertEqual(manifest["smoke_verdict"], "pass")
            entry = [f for f in manifest["files"]
                     if f["name"] == "smoke.json"]
            self.assertEqual(len(entry), 1)
            data = Path(out, "smoke.json").read_bytes()
            self.assertEqual(entry[0]["bytes"], len(data))
            self.assertEqual(entry[0]["sha256"],
                             hashlib.sha256(data).hexdigest())

    def test_missing_unknown_exit_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            code, manifest, section, _, _ = self.run_bundle(
                tmp, os.path.join(tmp, "no-such-smoke.json"))
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "missing")
            self.assertIsNone(section["verdict"])
            self.assertEqual(manifest["smoke_status"], "unknown")
            self.assertIsNone(manifest["smoke_verdict"])

    def test_bad_json_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, "bad.json")
            Path(p).write_text("{not json")
            code, manifest, section, _, _ = self.run_bundle(tmp, p)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "invalid_json")
            self.assertIsNone(manifest["smoke_verdict"])

    def test_bad_sha_format_unknown_not_pass(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, smoke_payload_smoke_926(
                sourceSha256="xyz-not-a-sha"))
            code, manifest, section, _, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "invalid_shape")
            self.assertIsNone(section["verdict"])
            self.assertIsNone(manifest["smoke_verdict"])

    def test_missing_field_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            payload = smoke_payload_smoke_926()
            del payload["replySha256"]
            src = self.write_json(tmp, payload)
            code, manifest, section, _, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "unknown")
            self.assertEqual(section["reason_category"], "invalid_shape")
            self.assertIsNone(manifest["smoke_verdict"])

    def test_fail_verdict_carried_as_is(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = self.write_json(tmp, smoke_payload_smoke_926(verdict="fail"))
            code, manifest, section, bundle_text, _ = self.run_bundle(
                tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "ok")
            self.assertEqual(section["verdict"], "fail")
            self.assertEqual(manifest["smoke_verdict"], "fail")
            self.assertIn(SOURCE_SHA_smoke_926, bundle_text)

    def test_smoke_file_arg_path_honored(self):
        with tempfile.TemporaryDirectory() as tmp:
            sub = os.path.join(tmp, "elsewhere")
            os.makedirs(sub)
            src = self.write_json(sub, smoke_payload_smoke_926(member="worker-02"),
                                  name="custom-name.json")
            code, manifest, section, _, _ = self.run_bundle(tmp, src)
            self.assertEqual(code, 0)
            self.assertEqual(section["member"], "worker-02")
            self.assertEqual(section["source"], "custom-name.json")
            self.assertEqual(manifest["smoke_member"], "worker-02")

    def test_auto_detect_smoke_latest_in_cwd(self):
        with tempfile.TemporaryDirectory() as tmp:
            work = os.path.join(tmp, "work")
            os.makedirs(work)
            Path(work, "smoke-latest.json").write_text(
                json.dumps(smoke_payload_smoke_926()))
            code, manifest, section, _, _ = self.run_bundle(
                tmp, cwd=work)
            self.assertEqual(code, 0)
            self.assertEqual(section["status"], "ok")
            self.assertEqual(section["verdict"], "pass")
            self.assertEqual(section["source"], "smoke-latest.json")
            self.assertEqual(manifest["smoke_verdict"], "pass")

# =====================================================================
# 系统组（system）：暂无件。真中转/真服务级用例今后加在此组。
# =====================================================================

if __name__ == "__main__":
    unittest.main(verbosity=2)
