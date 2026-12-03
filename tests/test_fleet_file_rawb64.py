#!/usr/bin/env python3
"""tests/test_fleet_file_rawb64.py - 任务 #453：.b64 名存原始文本时取回容错。

背景：任务 #451 的测试文件以 tests/test_flaky_first_run_log.mjs.b64 之名
存原始 .mjs 文本（不是 base64），fleet_file.py get 走 .b64 分支解码直接报
INVALID base64 退出 1，取不回文件。改后：base64 解码失败时不再直接报错退出，
改按原始文本原样写盘并打印 WARNING（含 raw-text fallback 字样与原始文本
sha256）；查表模式（不传 sha）下列表 sha 即所存文本哈希，直接核对通过；
显式 sha 模式下按原始文本哈希核对。

覆盖（全部离线：fleet_file.mcp 被替换为 FakeBus，不碰现网中转）：
  1. .b64 名原始文本、显式 sha：取回成功、内容一致、stderr 有 WARNING
  2. .b64 名原始文本、查表模式：同样取回成功、内容一致、有 WARNING
  3. .b64 名原始文本、显式 sha 错误：报错且不写输出文件
  4. #451 同款文件（夹具 tests/fixtures/test_flaky_first_run_log.mjs，
     与测试同批交付）：查表模式取回成功、内容与夹具一致
  5. 有效 base64 仍解码：显式 sha、内容为解码后字节、无 raw-text fallback
  6. 有效 base64 查表模式仍解码（含换行包裹的 base64 文本）
  7. 双层编码仍容错（#420）：解码两次写盘、stderr 有 double-encoded
  8. 非 .b64 原始文本仍原样取回（#413）
  9. ASCII 原文恰好全由 base64 字符组成时：按原始文本哈希回退写盘

运行（在 fleet_file.py 所在目录下）：
  python3 -m unittest discover -s tests -v
或 python3 tests/test_fleet_file_rawb64.py

注意：基线 fleet_file.py 在导入时读同目录的 relay-key.txt /
chovy-agent-token.txt；本测试若在该目录找不到这两个文件，会把
fleet_file.py 拷进临时目录并写入仅供测试的占位密钥再导入，不动真凭证。
夹具直接传原文，不要把 .b64 文本再编一层。
"""
import base64
import hashlib
import importlib.util
import io
import json
import shutil
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve()
ROOT = HERE.parent.parent
FIXTURE = HERE.parent / "fixtures" / "test_flaky_first_run_log.mjs"


def _load_fleet_file():
    """导入待测 fleet_file.py；缺凭证文件时用临时目录 + 占位密钥导入。"""
    src = ROOT / "fleet_file.py"
    key = ROOT / "relay-key.txt"
    tok = ROOT / "chovy-agent-token.txt"
    if key.exists() and tok.exists():
        load_dir = ROOT
    else:
        tmp = Path(tempfile.mkdtemp(prefix="fleet_file_453_"))
        shutil.copy(src, tmp / "fleet_file.py")
        (tmp / "relay-key.txt").write_text("dummy-key-for-test",
                                            encoding="utf-8")
        (tmp / "chovy-agent-token.txt").write_text("dummy-token-for-test",
                                                   encoding="utf-8")
        load_dir = tmp
    spec = importlib.util.spec_from_file_location(
        "fleet_file_under_test", load_dir / "fleet_file.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


fleet_file = _load_fleet_file()

# 原始 .mjs 文本（直接传原文，不再编一层 base64）：含中文与 base64 非法字符。
RAW_MJS = ("// 任务 #451 同款：原始 .mjs 文本\n"
           "import test from 'node:test';\n"
           "const x = {a: 1, b: 'hello'}; // 中文注释：原始文本\n")
RAW_SHA = hashlib.sha256(RAW_MJS.encode("utf-8")).hexdigest()

DECODED = b"#!/usr/bin/env python3\nprint('hello \xe4\xb8\xad\xe6\x96\x87')\n"
B64_TEXT = base64.b64encode(DECODED).decode()
B64_SHA = hashlib.sha256(DECODED).hexdigest()
DOUBLE_TEXT = base64.b64encode(B64_TEXT.encode()).decode()

# ASCII 原文：全由 base64 字符组成，严格解码“成功”但解出垃圾字节。
RAW_ASCII = "abcdabcdabcdabcd"
RAW_ASCII_SHA = hashlib.sha256(RAW_ASCII.encode("utf-8")).hexdigest()

RAW_MD = "# 评审报告\n\n中文内容：原始文本原样取回。\n"
RAW_MD_SHA = hashlib.sha256(RAW_MD.encode("utf-8")).hexdigest()


class FakeBus:
    """按 path 分发 workspace_get_file / workspace_list_files 的假中转。"""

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
                 "updatedBy": "worker-02",
                 "updatedAt": "2026-12-03T11:04:13.837Z"}
                for p, t in self.files.items()]}
        if name == "workspace_get_file":
            p = args["path"]
            if p not in self.files:
                raise AssertionError(f"file not found: {p}")
            return {"path": p, "text": self.files[p],
                    "updatedBy": "worker-02",
                    "updatedAt": "2026-12-03T11:04:13.837Z"}
        raise AssertionError(f"unexpected tool {name}")


class RawB64Tests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.out = Path(self.tmp.name) / "out.bin"

    def tearDown(self):
        self.tmp.cleanup()

    def run_get(self, fake, path, sha=None):
        with mock.patch.object(fleet_file, "mcp", fake):
            out_buf, err_buf = io.StringIO(), io.StringIO()
            with redirect_stdout(out_buf), redirect_stderr(err_buf):
                rc = fleet_file.do_get(path, sha, str(self.out))
        return rc, out_buf.getvalue(), err_buf.getvalue()

    def test_b64_raw_text_explicit_sha(self):
        """1. .b64 名原始文本、显式 sha：成功、内容一致、stderr 有 WARNING。"""
        fake = FakeBus({"x.mjs.b64": RAW_MJS})
        rc, printed, err = self.run_get(
            fake, "x.mjs.b64", sha=RAW_SHA)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MJS)
        self.assertIn("raw-text fallback", err)
        self.assertIn(RAW_SHA, err)
        self.assertIn(RAW_SHA, printed)
        self.assertTrue(json.loads(printed)["raw_text_fallback"])
        self.assertEqual([c[0] for c in fake.calls], ["workspace_get_file"])

    def test_b64_raw_text_lookup(self):
        """2. .b64 名原始文本、查表模式：成功、内容一致、有 WARNING。"""
        fake = FakeBus({"x.mjs.b64": RAW_MJS})
        rc, printed, err = self.run_get(fake, "x.mjs.b64")
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MJS)
        self.assertIn("raw-text fallback", err)
        self.assertIn(RAW_SHA, err)
        self.assertEqual([c[0] for c in fake.calls],
                         ["workspace_list_files", "workspace_get_file"])

    def test_b64_raw_text_wrong_sha_errors_no_file(self):
        """3. .b64 名原始文本、显式 sha 错误：报错且不写输出文件。"""
        fake = FakeBus({"x.mjs.b64": RAW_MJS})
        rc, _, err = self.run_get(fake, "x.mjs.b64", sha="0" * 64)
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())
        self.assertIn("MISMATCH", err)
        self.assertNotIn("raw-text fallback", err)

    def test_flaky_fixture_lookup(self):
        """4. #451 同款文件（夹具）：查表模式取回成功、内容与夹具一致。"""
        fixture = FIXTURE.read_text(encoding="utf-8")
        fixture_sha = hashlib.sha256(fixture.encode("utf-8")).hexdigest()
        # 夹具即现网 #451 文件原文：8501 字节，sha 与中转列表一致。
        self.assertEqual(len(fixture.encode("utf-8")), 8501)
        self.assertEqual(
            fixture_sha,
            "e0a205b6c8a1a2e4f82f349aad19870ad6acfbbddc104c5ed219a256760b51b6")
        fake = FakeBus({"tests/test_flaky_first_run_log.mjs.b64": fixture})
        rc, _, err = self.run_get(
            fake, "tests/test_flaky_first_run_log.mjs.b64")
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"), fixture)
        self.assertIn("raw-text fallback", err)
        self.assertIn(fixture_sha, err)

    def test_valid_b64_still_decodes_explicit(self):
        """5. 有效 base64 仍解码：内容为解码后字节，无 raw-text fallback。"""
        fake = FakeBus({"x.py.b64": B64_TEXT})
        rc, printed, err = self.run_get(fake, "x.py.b64", sha=B64_SHA)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED)
        self.assertNotIn("raw-text fallback", err)
        self.assertEqual(json.loads(printed)["sha256"], B64_SHA)

    def test_valid_b64_lookup_wrapped(self):
        """6. 有效 base64 查表模式仍解码（含换行包裹的 base64 文本）。"""
        wrapped = "\n".join(B64_TEXT[i:i + 76]
                            for i in range(0, len(B64_TEXT), 76))
        fake = FakeBus({"x.py.b64": wrapped})
        rc, _, err = self.run_get(fake, "x.py.b64")
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED)
        self.assertNotIn("raw-text fallback", err)

    def test_double_encoded_still_fallback(self):
        """7. 双层编码仍容错（#420）：解码两次写盘、stderr 有 double-encoded。"""
        fake = FakeBus({"x.py.b64": DOUBLE_TEXT})
        rc, printed, err = self.run_get(fake, "x.py.b64", sha=B64_SHA)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED)
        self.assertIn("double-encoded", err)
        self.assertNotIn("raw-text fallback", err)
        self.assertTrue(json.loads(printed)["double_encoded"])

    def test_non_b64_raw_still_as_is(self):
        """8. 非 .b64 原始文本仍原样取回（#413）。"""
        fake = FakeBus({"reviews40/report.md": RAW_MD})
        rc, printed, err = self.run_get(
            fake, "reviews40/report.md", sha=RAW_MD_SHA)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MD)
        self.assertTrue(json.loads(printed)["raw"])
        self.assertNotIn("raw-text fallback", err)

    def test_ascii_raw_text_falls_back_on_raw_sha(self):
        """9. ASCII 原文恰好全由 base64 字符组成时：按原始文本哈希回退。"""
        fake = FakeBus({"x.mjs.b64": RAW_ASCII})
        rc, _, err = self.run_get(fake, "x.mjs.b64", sha=RAW_ASCII_SHA)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_ASCII)
        self.assertIn("raw-text fallback", err)
        self.assertIn(RAW_ASCII_SHA, err)


if __name__ == "__main__":
    unittest.main(verbosity=2)
