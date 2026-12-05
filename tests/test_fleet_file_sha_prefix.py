#!/usr/bin/env python3
"""tests/test_fleet_file_sha_prefix.py - 任务 #515：get 支持 sha256 前缀比对。

背景：总管核对 #509/#510 交付时传 sha256 前缀（如 e03e24b5）给
fleet_file.py get，脚本把它当完整值比对报 MISMATCH。改后：显式 sha
参数只给前缀时（短于 64 位十六进制），按前缀匹配取回。

解析顺序（见 fleet_file.py 模块说明）：
  1. 共享区列表 sha（所存文本的 sha256）以该前缀开头的唯一文件即命中，
     按查表模式核对所存文本 sha 再解码；
  2. 列表无匹配时，再试该文件自身的内容 sha 前缀（.b64 为解码后字节
     sha，原始文件为文本 sha）：命中则按完整 sha 重走显式取回；
  3. 前缀匹配到多个列表文件时报错并列出候选；无匹配时报错；
     非十六进制前缀在任何中转调用前报错；完整 64 位 sha 行为不变。

覆盖（全部离线：fleet_file.mcp 被替换为 FakeBus，不碰现网中转）：
  1. 列表 sha 前缀 8 位取回 .b64 成功，写盘为解码后字节
  2. 列表 sha 前缀 16 位取回原始 .md 成功，内容原样写盘
  3. 完整 64 位 sha 仍走显式原路（不查列表），取回成功
  4. 前缀多义报错：列出全部候选路径与完整 sha，且不写输出文件
  5. 前缀无匹配报错，且不写输出文件
  6. 非十六进制前缀报错，且不发起任何中转调用
  7. 解码后文件 sha 前缀 8 位取回 .b64 成功（#509/#510 用法）
  8. 解码后文件 sha 前缀 16 位取回 .b64 成功
  9. 前缀唯一匹配的是另一个文件时报错，不取错文件
 10. 大写十六进制前缀同样可用（大小写不敏感）

运行（在 fleet_file.py 所在目录下）：
  python3 -m unittest discover -s tests -v
或 python3 tests/test_fleet_file_sha_prefix.py

注意：基线 fleet_file.py 在导入时读同目录的 relay-key.txt /
chovy-agent-token.txt；本测试若在该目录找不到这两个文件，会把
fleet_file.py 拷进临时目录并写入仅供测试的占位密钥再导入，不动真凭证。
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


def _load_fleet_file():
    """导入待测 fleet_file.py；缺凭证文件时用临时目录 + 占位密钥导入。"""
    src = ROOT / "fleet_file.py"
    key = ROOT / "relay-key.txt"
    tok = ROOT / "chovy-agent-token.txt"
    if key.exists() and tok.exists():
        load_dir = ROOT
    else:
        tmp = Path(tempfile.mkdtemp(prefix="fleet_file_515_"))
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

DECODED = b"#!/usr/bin/env python3\nprint('hello \xe4\xb8\xad\xe6\x96\x87')\n"
B64_TEXT = base64.b64encode(DECODED).decode()
# 列表 sha：所存文本（base64 文本本身）的 sha256；与解码后字节 sha 不同。
B64_LIST_SHA = hashlib.sha256(B64_TEXT.encode("utf-8")).hexdigest()
DECODED_SHA = hashlib.sha256(DECODED).hexdigest()

RAW_MD = "# 评审报告\n\n中文内容：原始文本原样取回。\n"
RAW_MD_SHA = hashlib.sha256(RAW_MD.encode("utf-8")).hexdigest()


def text_sha(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


class FakeBus:
    """按 path 分发 workspace_get_file / workspace_list_files 的假中转。

    files: {path: text}；列表 sha256 默认即 text 的 UTF-8 sha256，
    可用 list_shas 按路径覆盖（用于构造前缀多义等固定夹具）。
    """

    def __init__(self, files, list_shas=None):
        self.files = dict(files)
        self.list_shas = dict(list_shas or {})
        self.calls = []

    def __call__(self, name, args, timeout=120):
        self.calls.append((name, dict(args)))
        if name == "workspace_list_files":
            return {"files": [
                {"path": p,
                 "bytes": len(t.encode("utf-8")),
                 "sha256": self.list_shas.get(
                     p, hashlib.sha256(t.encode("utf-8")).hexdigest()),
                 "updatedBy": "worker-01",
                 "updatedAt": "2026-12-05T01:00:00.000Z"}
                for p, t in self.files.items()]}
        if name == "workspace_get_file":
            p = args["path"]
            if p not in self.files:
                raise AssertionError(f"file not found: {p}")
            return {"path": p, "text": self.files[p],
                    "updatedBy": "worker-01",
                    "updatedAt": "2026-12-05T01:00:00.000Z"}
        raise AssertionError(f"unexpected tool {name}")


class ShaPrefixTests(unittest.TestCase):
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

    def test_list_prefix_8_get_b64_ok(self):
        """1. 列表 sha 前缀 8 位取回 .b64 成功，写盘为解码后字节。"""
        fake = FakeBus({"x.py.b64": B64_TEXT})
        rc, printed, _ = self.run_get(fake, "x.py.b64",
                                      sha=B64_LIST_SHA[:8])
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED)
        self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA)

    def test_list_prefix_16_get_raw_ok(self):
        """2. 列表 sha 前缀 16 位取回原始 .md 成功，内容原样写盘。"""
        fake = FakeBus({"notes.md": RAW_MD})
        rc, printed, _ = self.run_get(fake, "notes.md",
                                      sha=RAW_MD_SHA[:16])
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MD)
        self.assertTrue(json.loads(printed)["raw"])
        self.assertEqual(json.loads(printed)["sha256"], RAW_MD_SHA)

    def test_full_sha_still_explicit_no_list(self):
        """3. 完整 64 位 sha 仍走显式原路（不查列表），取回成功。"""
        fake = FakeBus({"x.py.b64": B64_TEXT})
        rc, printed, _ = self.run_get(fake, "x.py.b64", sha=DECODED_SHA)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED)
        self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA)
        self.assertEqual([c[0] for c in fake.calls],
                         ["workspace_get_file"])

    def test_ambiguous_prefix_errors_lists_candidates(self):
        """4. 前缀多义报错：列出全部候选，且不写输出文件。"""
        shared_prefix = "ab12cd34"
        fake = FakeBus(
            {"a.py.b64": B64_TEXT, "b.py.b64": B64_TEXT},
            list_shas={
                "a.py.b64": shared_prefix + "0" * 56,
                "b.py.b64": shared_prefix + "f" * 56})
        rc, _, err = self.run_get(fake, "a.py.b64", sha=shared_prefix)
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())
        self.assertIn("AMBIGUOUS", err)
        self.assertIn("a.py.b64", err)
        self.assertIn("b.py.b64", err)
        self.assertIn(shared_prefix + "0" * 56, err)
        self.assertIn(shared_prefix + "f" * 56, err)

    def test_no_match_prefix_errors_no_file(self):
        """5. 前缀无匹配报错，且不写输出文件。"""
        prefix = "deadbeef"
        # 夹具自洽：该前缀既不是列表 sha 前缀，也不是内容 sha 前缀。
        self.assertFalse(B64_LIST_SHA.startswith(prefix))
        self.assertFalse(DECODED_SHA.startswith(prefix))
        fake = FakeBus({"x.py.b64": B64_TEXT})
        rc, _, err = self.run_get(fake, "x.py.b64", sha=prefix)
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())
        self.assertIn("NO MATCH", err)
        self.assertIn(prefix, err)

    def test_non_hex_prefix_errors_before_any_call(self):
        """6. 非十六进制前缀报错，且不发起任何中转调用。"""
        fake = FakeBus({"x.py.b64": B64_TEXT})
        rc, _, err = self.run_get(fake, "x.py.b64", sha="e03e24g5")
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())
        self.assertIn("INVALID", err)
        self.assertEqual(fake.calls, [])

    def test_decoded_sha_prefix_8_get_b64_ok(self):
        """7. 解码后文件 sha 前缀 8 位取回 .b64 成功（#509/#510 用法）。"""
        # 前提：该前缀不是列表 sha 的前缀，否则走的是第 1 条分支。
        self.assertFalse(B64_LIST_SHA.startswith(DECODED_SHA[:8]))
        fake = FakeBus({"x.py.b64": B64_TEXT})
        rc, printed, _ = self.run_get(fake, "x.py.b64",
                                      sha=DECODED_SHA[:8])
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED)
        self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA)

    def test_decoded_sha_prefix_16_get_b64_ok(self):
        """8. 解码后文件 sha 前缀 16 位取回 .b64 成功。"""
        self.assertFalse(B64_LIST_SHA.startswith(DECODED_SHA[:16]))
        fake = FakeBus({"x.py.b64": B64_TEXT})
        rc, printed, _ = self.run_get(fake, "x.py.b64",
                                      sha=DECODED_SHA[:16])
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED)
        self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA)

    def test_prefix_matching_other_file_errors(self):
        """9. 前缀唯一匹配的是另一个文件时报错，不取错文件。"""
        fake = FakeBus(
            {"a.py.b64": B64_TEXT, "b.py.b64": B64_TEXT},
            list_shas={
                "a.py.b64": "c0ffee" + "0" * 58,
                "b.py.b64": "abcd1234" + "0" * 56})
        rc, _, err = self.run_get(fake, "a.py.b64", sha="abcd1234")
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())
        self.assertIn("b.py.b64", err)
        self.assertIn("not a.py.b64", err)

    def test_uppercase_prefix_ok(self):
        """10. 大写十六进制前缀同样可用（大小写不敏感）。"""
        fake = FakeBus({"x.py.b64": B64_TEXT})
        rc, _, _ = self.run_get(fake, "x.py.b64",
                                sha=B64_LIST_SHA[:8].upper())
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED)


if __name__ == "__main__":
    unittest.main(verbosity=2)
