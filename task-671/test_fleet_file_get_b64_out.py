#!/usr/bin/env python3
"""tests/test_fleet_file_get_b64_out.py - 任务 #671：get 取 .b64 文件时落盘名去 .b64 后缀。

改动：get 写盘前，若本次实际写的是解码后字节（非 raw-text fallback），
且 out 以 .b64 结尾，把 out 去掉 .b64 后缀再写；输出 JSON 的 written
字段写实际落盘名，另附一行 stderr 提示原名与改后名；显式
--keep-b64-name 可越过（保留原名）；raw-text fallback 与非 .b64 共享名
行为不变；三参数显式 sha 的默认输出名本来就已去后缀，不变。

覆盖（全部离线：fleet_file.mcp 被替换为 FakeBus，不碰现网中转）：
  1. 两参数 get 且 out 带 .b64 时落盘去后缀：解码字节写到去后缀名，
     原 .b64 名不存在
  2. written 字段为改后名：stdout JSON 的 written、size、sha256 均为
     实际落盘值
  3. stderr 有提示：提示行同时提到原名与改后名，并提到 --keep-b64-name
  4. --keep-b64-name 保留原名：标志放 get 参数前、后两种位置都保留原名，
     且不打印改名提示
  5. 三参数默认名行为不变：get <shared> <sha> 默认落盘名仍是共享名去
     .b64 后缀，不多出文件
  6. raw-text fallback 不改名：.b64 名存原始文本时原样写到 .b64 名，
     去后缀名不存在，JSON 带 raw_text_fallback
  7. 显式 sha 四参数 get 同样去后缀：get <shared> <sha> <out.b64>
     落盘去后缀、written 为改后名
  8. 非 .b64 的 out 不变：out 不带 .b64 时原样写盘，不打印改名提示

运行（在 task-671/ 目录下，即 fleet_file.py 与 tests/ 并排）：
  python3 -m unittest discover -s tests -v
或 python3 tests/test_fleet_file_get_b64_out.py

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
import os
import shutil
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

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
        tmp = Path(tempfile.mkdtemp(prefix="fleet_file_671_"))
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

# 原文与它的 base64 文本（直接传原文，不再编一层）。
ORIGINAL = b"hello fleet 671\nsecond line\n"
ORIGINAL_B64 = base64.b64encode(ORIGINAL).decode()
ORIGINAL_SHA = hashlib.sha256(ORIGINAL).hexdigest()

# 原始 .mjs 文本（不是有效 base64：含空格、花括号与中文，严格解码失败）。
RAW_TEXT = "// 原始 .mjs 文本：含中文与 base64 非法字符 {a: 1}\n"


class FakeBus:
    """离线替代 fleet_file.mcp：只记录调用，不碰现网中转。

    files: {共享名: 所存文本}；列表 sha256 按所存文本哈希（与中转口径一致）。
    """

    def __init__(self, files):
        self.files = dict(files)
        self.calls = []

    def __call__(self, name, args, timeout=120):
        self.calls.append((name, dict(args)))
        if name == "workspace_list_files":
            return {"files": [
                {"path": p,
                 "sha256": hashlib.sha256(t.encode()).hexdigest()}
                for p, t in self.files.items()]}
        if name == "workspace_get_file":
            path = args["path"]
            if path not in self.files:
                raise AssertionError(f"unexpected get: {path}")
            return {"text": self.files[path]}
        raise AssertionError(f"unexpected bus call: {name}")


class TestGetB64Out(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="ff671_")
        self.dir = Path(self.tmp.name)
        self.bus = FakeBus({"data.txt.b64": ORIGINAL_B64,
                            "raw.mjs.b64": RAW_TEXT})
        self._orig_mcp = fleet_file.mcp
        fleet_file.mcp = self.bus

    def tearDown(self):
        fleet_file.mcp = self._orig_mcp
        self.tmp.cleanup()

    def _run_main(self, argv):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            rc = fleet_file.main(argv)
        return rc, out.getvalue(), err.getvalue()

    def test_1_two_arg_get_b64_out_stripped(self):
        """两参数 get 且 out 带 .b64 时落盘去后缀。"""
        out_b64 = str(self.dir / "data.txt.b64")
        rc, _out, _err = self._run_main(["get", "data.txt.b64", out_b64])
        self.assertEqual(rc, 0)
        stripped = str(self.dir / "data.txt")
        self.assertTrue(Path(stripped).exists())
        self.assertEqual(Path(stripped).read_bytes(), ORIGINAL)
        self.assertFalse(Path(out_b64).exists())

    def test_2_written_field_is_renamed(self):
        """written 字段为改后名。"""
        out_b64 = str(self.dir / "data.txt.b64")
        rc, out, _err = self._run_main(["get", "data.txt.b64", out_b64])
        self.assertEqual(rc, 0)
        ref = json.loads(out)
        self.assertEqual(ref["written"], str(self.dir / "data.txt"))
        self.assertEqual(ref["size"], len(ORIGINAL))
        self.assertEqual(ref["sha256"], ORIGINAL_SHA)
        self.assertNotIn("raw_text_fallback", ref)

    def test_3_stderr_hint_names_both(self):
        """stderr 有提示，同时提到原名与改后名。"""
        out_b64 = str(self.dir / "data.txt.b64")
        rc, _out, err = self._run_main(["get", "data.txt.b64", out_b64])
        self.assertEqual(rc, 0)
        self.assertIn("data.txt.b64", err)
        self.assertIn("data.txt", err)
        self.assertIn("--keep-b64-name", err)

    def test_4_keep_b64_name_keeps_original(self):
        """--keep-b64-name 保留原名（标志放前、放后两种位置）。"""
        cases = [
            ["get", "--keep-b64-name", "data.txt.b64",
             str(self.dir / "keep0.txt.b64")],
            ["get", "data.txt.b64",
             str(self.dir / "keep1.txt.b64"), "--keep-b64-name"],
        ]
        for i, argv in enumerate(cases):
            out_b64 = str(self.dir / f"keep{i}.txt.b64")
            rc, out, err = self._run_main(argv)
            self.assertEqual(rc, 0)
            self.assertTrue(Path(out_b64).exists())
            self.assertEqual(Path(out_b64).read_bytes(), ORIGINAL)
            self.assertFalse(Path(str(self.dir / f"keep{i}.txt")).exists())
            ref = json.loads(out)
            self.assertEqual(ref["written"], out_b64)
            self.assertNotIn("ends with .b64", err)

    def test_5_three_arg_default_name_unchanged(self):
        """三参数默认名行为不变：默认落盘名仍是共享名去 .b64 后缀。"""
        old_cwd = os.getcwd()
        try:
            os.chdir(self.dir)
            rc, out, _err = self._run_main(
                ["get", "data.txt.b64", ORIGINAL_SHA])
        finally:
            os.chdir(old_cwd)
        self.assertEqual(rc, 0)
        self.assertTrue((self.dir / "data.txt").exists())
        self.assertEqual((self.dir / "data.txt").read_bytes(), ORIGINAL)
        self.assertFalse((self.dir / "data.txt.b64").exists())
        ref = json.loads(out)
        self.assertEqual(ref["written"], "data.txt")

    def test_6_raw_text_fallback_no_rename(self):
        """raw-text fallback 不改名：仍写到 .b64 名。"""
        out_b64 = str(self.dir / "raw.mjs.b64")
        rc, out, err = self._run_main(["get", "raw.mjs.b64", out_b64])
        self.assertEqual(rc, 0)
        self.assertTrue(Path(out_b64).exists())
        self.assertEqual(Path(out_b64).read_text(encoding="utf-8"), RAW_TEXT)
        self.assertFalse(Path(str(self.dir / "raw.mjs")).exists())
        ref = json.loads(out)
        self.assertEqual(ref["written"], out_b64)
        self.assertTrue(ref.get("raw_text_fallback"))
        self.assertNotIn("ends with .b64", err)

    def test_7_explicit_sha_four_arg_strips_suffix(self):
        """显式 sha 四参数 get 同样去后缀。"""
        out_b64 = str(self.dir / "data.txt.b64")
        rc, out, err = self._run_main(
            ["get", "data.txt.b64", ORIGINAL_SHA, out_b64])
        self.assertEqual(rc, 0)
        self.assertTrue(Path(str(self.dir / "data.txt")).exists())
        self.assertEqual(Path(str(self.dir / "data.txt")).read_bytes(),
                         ORIGINAL)
        self.assertFalse(Path(out_b64).exists())
        ref = json.loads(out)
        self.assertEqual(ref["written"], str(self.dir / "data.txt"))
        self.assertEqual(ref["sha256"], ORIGINAL_SHA)
        self.assertIn("data.txt.b64", err)

    def test_8_non_b64_out_unchanged(self):
        """非 .b64 的 out 不变，不打印改名提示。"""
        out_plain = str(self.dir / "plain.txt")
        rc, out, err = self._run_main(["get", "data.txt.b64", out_plain])
        self.assertEqual(rc, 0)
        self.assertTrue(Path(out_plain).exists())
        self.assertEqual(Path(out_plain).read_bytes(), ORIGINAL)
        ref = json.loads(out)
        self.assertEqual(ref["written"], out_plain)
        self.assertNotIn("ends with .b64", err)


if __name__ == "__main__":
    unittest.main(verbosity=2)
