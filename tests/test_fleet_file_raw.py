#!/usr/bin/env python3
"""tests/test_fleet_file_raw.py - 任务 #413：get 按共享名区分取回方式。

仓库版 fleet_file.py 的 do_get/do_put 接口（成员 #413 交付的逻辑已由
总管集成进仓库版，保留 put 与位置参数 CLI；成员原脚本是按 #394 基线
重写的另一分支，不直接替换仓库版）。

覆盖（全部离线：fleet_file.mcp 被替换为 FakeMcp，不碰现网中转）：
  1. 原始 .md 取回成功（显式传文本 sha256），内容原样写盘，打印的
     JSON 里 sha256 与文本 sha256 一致且 raw 为 true
  2. 原始 .md 不传 sha 时走列表取 sha 再核对，同样原样写盘
  3. 原始 .md 取回时打印取回文本的 sha256
  4. .b64 取回仍按原路核对解码后字节的 sha256 再写盘
  5. .b64 不传 sha 时走列表核对编码文本 sha256 后解码写盘
  6. 原始 .md 显式 sha 不符时报错且不写输出文件
  7. .b64 解码后 sha 不符时报错且不写输出文件
  8. .b64 内容损坏（非合法 base64）时按原始文本回退写盘（#453 改行为：
     查表模式 rc=0、内容原样、JSON 含 raw_text_fallback；显式 sha 不符
     时仍报错且不写输出文件）
  9. 列表中没有该文件时报错
 10. put 仍在：上传为 <名>.b64，参考块含原文件大小与 sha256
 11. CLI 用法守卫：无参数 / put 缺参数 / get 参数个数不对时退出 2

验收锚点：reviews40/report-40review.md 内容 sha256
e981d92e652e4be8918c352cf1067184475ac6227a2de7eb21fb450ed6f74757
（实测命令：python3 fleet_file.py get reviews40/report-40review.md
/tmp/raw-check.md，需联网，见本文件末尾注释）。

运行：python3 -m unittest discover -s tests -v
（在 fleet_file.py 所在目录下；或 python3 tests/test_fleet_file_raw.py）
"""
import base64
import hashlib
import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve()
ROOT = HERE.parent.parent
SPEC = importlib.util.spec_from_file_location(
    "fleet_file_under_test", ROOT / "fleet_file.py")
fleet_file = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(fleet_file)

RAW_MD = "# 评审报告\n\n中文内容：原始文本原样取回，含中文标点，。\n"
RAW_SHA = hashlib.sha256(RAW_MD.encode("utf-8")).hexdigest()
# 验收命令给定的真实值（reviews40/report-40review.md 内容 sha256）
ACCEPTANCE_SHA = "e981d92e652e4be8918c352cf1067184475ac6227a2de7eb21fb450ed6f74757"

DECODED = b"#!/usr/bin/env python3\nprint('hello \xe4\xb8\xad\xe6\x96\x87')\n"
B64_TEXT = base64.b64encode(DECODED).decode()
B64_SHA = hashlib.sha256(B64_TEXT.encode("utf-8")).hexdigest()
DECODED_SHA = hashlib.sha256(DECODED).hexdigest()


class FakeMcp:
    """按 tool 分发 workspace_get_file / workspace_list_files 的假中转。"""

    def __init__(self, files):
        # files: {path: text}；列表 sha256 即 text 的 UTF-8 sha256
        self.files = dict(files)
        self.calls = []

    def __call__(self, name, args, timeout=120):
        self.calls.append((name, dict(args)))
        if name == "workspace_list_files":
            return {"files": [
                {"path": p, "bytes": len(t.encode("utf-8")),
                 "sha256": hashlib.sha256(t.encode("utf-8")).hexdigest(),
                 "updatedBy": "worker-01",
                 "updatedAt": "2026-12-02T15:40:35.098Z"}
                for p, t in self.files.items()]}
        if name == "workspace_get_file":
            p = args["path"]
            if p not in self.files:
                raise AssertionError(f"file not found: {p}")
            return {"path": p, "text": self.files[p],
                    "updatedBy": "worker-01",
                    "updatedAt": "2026-12-02T15:40:35.098Z"}
        if name == "workspace_put_file":
            self.files[args["path"]] = args["text"]
            return {"ok": True}
        raise AssertionError(f"unexpected tool {name}")


class GetRawTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.out = Path(self.tmp.name) / "out.md"
        self.bus = FakeMcp({
            "reviews40/report-40review.md": RAW_MD,
            "console-v40-fix408.html.b64": B64_TEXT,
            "bad.b64": "!!!not-base64!!!",
        })
        self.patch = mock.patch.object(fleet_file, "mcp", self.bus)
        self.patch.start()

    def tearDown(self):
        self.patch.stop()
        self.tmp.cleanup()

    def run_get(self, shared, sha):
        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = fleet_file.do_get(shared, sha, str(self.out))
        return rc, buf.getvalue()

    def test_raw_md_get_ok_sha_matches(self):
        "1. 原始 .md 取回成功，内容 sha256 与给定值一致，含中文原样写盘。"
        rc, printed = self.run_get("reviews40/report-40review.md", RAW_SHA)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MD)
        ref = json.loads(printed)
        self.assertEqual(ref["sha256"], RAW_SHA)
        self.assertTrue(ref["raw"])

    def test_raw_md_get_via_list(self):
        "2. 原始 .md 不传 sha 时走列表取 sha 再核对，同样原样写盘。"
        rc, _ = self.run_get("reviews40/report-40review.md", None)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MD)
        tools = [c[0] for c in self.bus.calls]
        self.assertIn("workspace_list_files", tools)

    def test_raw_md_sha256_printed(self):
        "3. 原始 .md 取回时打印取回文本的 sha256 供核对。"
        _, printed = self.run_get("reviews40/report-40review.md", RAW_SHA)
        self.assertIn(RAW_SHA, printed)

    def test_b64_get_still_decodes(self):
        "4. .b64 取回仍按原路核对解码后字节的 sha256 再写盘。"
        rc, printed = self.run_get("console-v40-fix408.html.b64",
                                   DECODED_SHA)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED)
        ref = json.loads(printed)
        self.assertEqual(ref["sha256"], DECODED_SHA)
        self.assertNotIn("raw", ref)

    def test_b64_get_via_list(self):
        "5. .b64 不传 sha 时走列表核对编码文本 sha256 后解码写盘。"
        rc, _ = self.run_get("console-v40-fix408.html.b64", None)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED)

    def test_raw_sha_mismatch_errors_no_file(self):
        "6. 原始 .md 显式 sha 不符时报错且不写输出文件。"
        rc, _ = self.run_get("reviews40/report-40review.md", "0" * 64)
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())

    def test_b64_decoded_sha_mismatch_errors_no_file(self):
        "7. .b64 解码后 sha 不符时报错且不写输出文件。"
        rc, _ = self.run_get("console-v40-fix408.html.b64", "0" * 64)
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())

    def test_b64_invalid_base64_errors_no_file(self):
        "8. .b64 内容损坏（非合法 base64）时按原始文本回退写盘（#453 改行为）。"
        rc, printed = self.run_get("bad.b64", None)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"),
                         "!!!not-base64!!!")
        ref = json.loads(printed)
        self.assertTrue(ref["raw_text_fallback"])
        self.assertEqual(ref["sha256"],
                         hashlib.sha256("!!!not-base64!!!".encode()).hexdigest())
        # 显式 sha 不符时仍报错且不写输出文件。
        self.out.unlink()
        rc, _ = self.run_get("bad.b64", "0" * 64)
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())

    def test_list_missing_file_errors(self):
        "9. 列表中没有该文件时报错。"
        rc, _ = self.run_get("reviews40/no-such-file.md", None)
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())

    def test_put_still_works(self):
        "10. put 仍在：上传为 <名>.b64，参考块含原文件大小与 sha256。"
        src = Path(self.tmp.name) / "hello.py"
        src.write_bytes(DECODED)
        buf = io.StringIO()
        with redirect_stdout(buf):
            # #470 起 do_put 按 do_get 同款返回退出码（成功 0），参考块
            # 从打印的 JSON 取，不再从返回值取 dict。
            rc = fleet_file.do_put(str(src))
        self.assertEqual(rc, 0)
        ref = json.loads(buf.getvalue())
        self.assertEqual(ref["file"], "hello.py.b64")
        self.assertEqual(ref["size"], len(DECODED))
        self.assertEqual(ref["sha256"], DECODED_SHA)
        self.assertEqual(self.bus.files["hello.py.b64"], B64_TEXT)

    def test_cli_usage_guard(self):
        "11. CLI 用法守卫：无参数 / put 缺参数 / get 参数个数不对时退出 2。"
        script = str(ROOT / "fleet_file.py")
        for argv in ([script], [script, "put"], [script, "get", "x"],
                     [script, "get", "a", "b", "c", "d"], [script, "bogus"]):
            r = subprocess.run([sys.executable] + argv,
                               capture_output=True, timeout=30)
            self.assertEqual(r.returncode, 2, argv)


if __name__ == "__main__":
    unittest.main()
