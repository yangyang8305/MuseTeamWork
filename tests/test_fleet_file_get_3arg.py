#!/usr/bin/env python3
"""tests/test_fleet_file_get_3arg.py - 任务 #518：get 三参数形式歧义修复。

背景：总管实测 python3 fleet_file.py get tests/test_fleet_file_sha_prefix.py
<64 位 sha>（三参数）时，脚本把 sha 当成输出文件名，写出一个以 sha 命名的
文件——用法 get <shared> [sha256] <out> 含糊，三参数时 argv[2] 被当作 out。
修法：get 三参数时若 argv[2] 是 64 位十六进制（大小写不敏感），按显式 sha
处理，out 默认为共享名去 .b64 后缀的解码文件名（.b64 文件解码后写盘，
非 .b64 原样写盘）；argv[2] 不是 64 位十六进制时保持现有查表模式
（out=argv[2]）。四参数形式行为不变；用法文案同步改清。

覆盖（全部离线：fleet_file.mcp 被替换为 FakeBus，不碰现网中转）：
  1. 三参数 64 位 sha 取回 .b64 成功且写到默认名
  2. 三参数 64 位 sha 取回原始文本成功，默认名即共享名
  3. 三参数非 sha 仍走查表（out=argv[2]，且查了列表）
  4. 四参数显式 sha 不变（out=argv[3]，不查列表）
  5. 默认名不含 .b64 后缀
  6. 用法文案含三参数说明
  7. 三参数大写 64 位 sha 同样按显式处理
  8. 三参数嵌套路径默认名（总管实测原样：tests/*.py.b64）

运行（在 fleet_file.py 所在目录下）：
  python3 -m unittest discover -s tests -v
或 python3 tests/test_fleet_file_get_3arg.py

注意：基线 fleet_file.py 在导入时读同目录的 relay-key.txt /
chovy-agent-token.txt；本测试若在该目录找不到这两个文件，会把
fleet_file.py 拷进临时目录并写入仅供测试的占位密钥再导入，不动真凭证。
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
        tmp = Path(tempfile.mkdtemp(prefix="fleet_file_518_"))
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
B64_LIST_SHA = hashlib.sha256(B64_TEXT.encode("utf-8")).hexdigest()
DECODED_SHA = hashlib.sha256(DECODED).hexdigest()

RAW_MD = "# 评审报告\n\n中文内容：原始文本原样取回。\n"
RAW_MD_SHA = hashlib.sha256(RAW_MD.encode("utf-8")).hexdigest()


class FakeBus:
    """按 path 分发 workspace_get_file / workspace_list_files 的假中转。"""

    def __init__(self, files):
        self.files = dict(files)
        self.calls = []

    def __call__(self, name, args, timeout=120):
        self.calls.append((name, dict(args)))
        if name == "workspace_list_files":
            return {"files": [
                {"path": p,
                 "bytes": len(t.encode("utf-8")),
                 "sha256": hashlib.sha256(t.encode("utf-8")).hexdigest(),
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


class Get3ArgTests(unittest.TestCase):
    def setUp(self):
        self.workdir = tempfile.TemporaryDirectory()
        self.old_cwd = os.getcwd()
        os.chdir(self.workdir.name)

    def tearDown(self):
        os.chdir(self.old_cwd)
        self.workdir.cleanup()

    def run_main(self, fake, argv):
        with mock.patch.object(fleet_file, "mcp", fake):
            out_buf, err_buf = io.StringIO(), io.StringIO()
            with redirect_stdout(out_buf), redirect_stderr(err_buf):
                rc = fleet_file.main(argv)
        return rc, out_buf.getvalue(), err_buf.getvalue()

    def test_3arg_full_sha_b64_default_name(self):
        """1. 三参数 64 位 sha 取回 .b64 成功且写到默认名。"""
        fake = FakeBus({"x.py.b64": B64_TEXT})
        rc, printed, _ = self.run_main(
            fake, ["get", "x.py.b64", DECODED_SHA])
        self.assertEqual(rc, 0)
        self.assertEqual(Path("x.py").read_bytes(), DECODED)
        self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA)
        # 没有写出以 sha 命名的文件（总管实测的 bug）。
        self.assertFalse(Path(DECODED_SHA).exists())

    def test_3arg_full_sha_raw_default_name(self):
        """2. 三参数 64 位 sha 取回原始文本成功，默认名即共享名。"""
        fake = FakeBus({"notes.md": RAW_MD})
        rc, printed, _ = self.run_main(
            fake, ["get", "notes.md", RAW_MD_SHA])
        self.assertEqual(rc, 0)
        self.assertEqual(Path("notes.md").read_text(encoding="utf-8"),
                         RAW_MD)
        self.assertTrue(json.loads(printed)["raw"])
        self.assertEqual(json.loads(printed)["sha256"], RAW_MD_SHA)

    def test_3arg_non_sha_still_lookup(self):
        """3. 三参数非 sha 仍走查表（out=argv[2]，且查了列表）。"""
        fake = FakeBus({"x.py.b64": B64_TEXT})
        rc, _, _ = self.run_main(fake, ["get", "x.py.b64", "out.bin"])
        self.assertEqual(rc, 0)
        self.assertEqual(Path("out.bin").read_bytes(), DECODED)
        self.assertIn("workspace_list_files",
                      [c[0] for c in fake.calls])

    def test_4arg_explicit_sha_unchanged(self):
        """4. 四参数显式 sha 不变（out=argv[3]，不查列表）。"""
        fake = FakeBus({"x.py.b64": B64_TEXT})
        rc, printed, _ = self.run_main(
            fake, ["get", "x.py.b64", DECODED_SHA, "custom.out"])
        self.assertEqual(rc, 0)
        self.assertEqual(Path("custom.out").read_bytes(), DECODED)
        self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA)
        self.assertEqual([c[0] for c in fake.calls],
                         ["workspace_get_file"])

    def test_default_name_has_no_b64_suffix(self):
        """5. 默认名不含 .b64 后缀。"""
        fake = FakeBus({"x.py.b64": B64_TEXT})
        rc, _, _ = self.run_main(fake, ["get", "x.py.b64", DECODED_SHA])
        self.assertEqual(rc, 0)
        self.assertTrue(Path("x.py").exists())
        self.assertFalse(Path("x.py.b64").exists())

    def test_usage_mentions_3arg_form(self):
        """6. 用法文案含三参数说明。"""
        out_buf, err_buf = io.StringIO(), io.StringIO()
        with redirect_stdout(out_buf), redirect_stderr(err_buf):
            rc = fleet_file.main([])
        self.assertEqual(rc, 2)
        usage = err_buf.getvalue()
        self.assertIn("三参数", usage)
        self.assertIn("64 位", usage)
        self.assertIn("get <shared> <sha256>", usage)

    def test_3arg_uppercase_sha_ok(self):
        """7. 三参数大写 64 位 sha 同样按显式处理。"""
        fake = FakeBus({"x.py.b64": B64_TEXT})
        rc, _, _ = self.run_main(
            fake, ["get", "x.py.b64", DECODED_SHA.upper()])
        self.assertEqual(rc, 0)
        self.assertEqual(Path("x.py").read_bytes(), DECODED)
        self.assertFalse(Path(DECODED_SHA.upper()).exists())

    def test_3arg_nested_default_name(self):
        """8. 三参数嵌套路径默认名（总管实测原样：tests/*.py.b64）。"""
        (Path(self.workdir.name) / "tests").mkdir()
        fake = FakeBus({"tests/test_fleet_file_sha_prefix.py.b64": B64_TEXT})
        rc, _, _ = self.run_main(
            fake,
            ["get", "tests/test_fleet_file_sha_prefix.py.b64",
             DECODED_SHA])
        self.assertEqual(rc, 0)
        self.assertEqual(
            Path("tests/test_fleet_file_sha_prefix.py").read_bytes(),
            DECODED)
        self.assertFalse(Path(DECODED_SHA).exists())


if __name__ == "__main__":
    unittest.main()
