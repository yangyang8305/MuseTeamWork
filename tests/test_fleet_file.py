#!/usr/bin/env python3
"""tests/test_fleet_file.py - fleet_file 模块合并测试（任务 #1686）。

按 #1680 test consolidation 合并计划第一批 fleet_file 组：共享区
tests/ 中 6 件 fleet_file 测试合并为一个模块文件候选，只出候选、
不删原件、不合入。原文件名作节名保追溯；各节同名辅助类/常量
（FakeBus、DECODED、ORIGINAL 等各节定义不同）按节加后缀改名，
测试类名、测试方法与断言原文不变；导入与 fleet_file 加载器六节
共用一份（原各节加载逻辑相同）。

分组（编码纪律卡第十二章单体/结合/系统）：6 件均为离线 FakeBus
结合型（桩中转调用 do_get/do_put/main，不碰现网），全部归结合组；
单体组与系统组暂无件，标题保留待新用例加入，不硬凑分类。

检查项对账：合并前 6 件共 52 例（8+8+9+10+9+8）、断言调用 225 处；
合并后同为 52 例、225 处（报告附实测）。

运行（在 fleet_file.py 所在目录下）：
  python3 -m unittest discover -s tests -v
或 python3 tests/test_fleet_file.py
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
        tmp = Path(tempfile.mkdtemp(prefix="fleet_file_test_"))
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

# =====================================================================
# 单体组（unit）：暂无件。纯函数级新用例今后加在此组。
# =====================================================================

# =====================================================================
# 结合组（integration）：离线 FakeBus 桩中转，覆盖 get/put 全路径。
# =====================================================================

# ---------------------------------------------------------------------
# 节：test_fleet_file_get_3arg.py（原文件节名保追溯）
# ---------------------------------------------------------------------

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


DECODED_get_3arg = b"#!/usr/bin/env python3\nprint('hello \xe4\xb8\xad\xe6\x96\x87')\n"
B64_TEXT_get_3arg = base64.b64encode(DECODED_get_3arg).decode()
B64_LIST_SHA_get_3arg = hashlib.sha256(B64_TEXT_get_3arg.encode("utf-8")).hexdigest()
DECODED_SHA_get_3arg = hashlib.sha256(DECODED_get_3arg).hexdigest()

RAW_MD_get_3arg = "# 评审报告\n\n中文内容：原始文本原样取回。\n"
RAW_MD_SHA_get_3arg = hashlib.sha256(RAW_MD_get_3arg.encode("utf-8")).hexdigest()


class FakeBus_get_3arg:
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
        fake = FakeBus_get_3arg({"x.py.b64": B64_TEXT_get_3arg})
        rc, printed, _ = self.run_main(
            fake, ["get", "x.py.b64", DECODED_SHA_get_3arg])
        self.assertEqual(rc, 0)
        self.assertEqual(Path("x.py").read_bytes(), DECODED_get_3arg)
        self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA_get_3arg)
        # 没有写出以 sha 命名的文件（总管实测的 bug）。
        self.assertFalse(Path(DECODED_SHA_get_3arg).exists())

    def test_3arg_full_sha_raw_default_name(self):
        """2. 三参数 64 位 sha 取回原始文本成功，默认名即共享名。"""
        fake = FakeBus_get_3arg({"notes.md": RAW_MD_get_3arg})
        rc, printed, _ = self.run_main(
            fake, ["get", "notes.md", RAW_MD_SHA_get_3arg])
        self.assertEqual(rc, 0)
        self.assertEqual(Path("notes.md").read_text(encoding="utf-8"),
                         RAW_MD_get_3arg)
        self.assertTrue(json.loads(printed)["raw"])
        self.assertEqual(json.loads(printed)["sha256"], RAW_MD_SHA_get_3arg)

    def test_3arg_non_sha_still_lookup(self):
        """3. 三参数非 sha 仍走查表（out=argv[2]，且查了列表）。"""
        fake = FakeBus_get_3arg({"x.py.b64": B64_TEXT_get_3arg})
        rc, _, _ = self.run_main(fake, ["get", "x.py.b64", "out.bin"])
        self.assertEqual(rc, 0)
        self.assertEqual(Path("out.bin").read_bytes(), DECODED_get_3arg)
        self.assertIn("workspace_list_files",
                      [c[0] for c in fake.calls])

    def test_4arg_explicit_sha_unchanged(self):
        """4. 四参数显式 sha 不变（out=argv[3]，不查列表）。"""
        fake = FakeBus_get_3arg({"x.py.b64": B64_TEXT_get_3arg})
        rc, printed, _ = self.run_main(
            fake, ["get", "x.py.b64", DECODED_SHA_get_3arg, "custom.out"])
        self.assertEqual(rc, 0)
        self.assertEqual(Path("custom.out").read_bytes(), DECODED_get_3arg)
        self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA_get_3arg)
        self.assertEqual([c[0] for c in fake.calls],
                         ["workspace_get_file"])

    def test_default_name_has_no_b64_suffix(self):
        """5. 默认名不含 .b64 后缀。"""
        fake = FakeBus_get_3arg({"x.py.b64": B64_TEXT_get_3arg})
        rc, _, _ = self.run_main(fake, ["get", "x.py.b64", DECODED_SHA_get_3arg])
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
        fake = FakeBus_get_3arg({"x.py.b64": B64_TEXT_get_3arg})
        rc, _, _ = self.run_main(
            fake, ["get", "x.py.b64", DECODED_SHA_get_3arg.upper()])
        self.assertEqual(rc, 0)
        self.assertEqual(Path("x.py").read_bytes(), DECODED_get_3arg)
        self.assertFalse(Path(DECODED_SHA_get_3arg.upper()).exists())

    def test_3arg_nested_default_name(self):
        """8. 三参数嵌套路径默认名（总管实测原样：tests/*.py.b64）。"""
        (Path(self.workdir.name) / "tests").mkdir()
        fake = FakeBus_get_3arg({"tests/test_fleet_file_sha_prefix.py.b64": B64_TEXT_get_3arg})
        rc, _, _ = self.run_main(
            fake,
            ["get", "tests/test_fleet_file_sha_prefix.py.b64",
             DECODED_SHA_get_3arg])
        self.assertEqual(rc, 0)
        self.assertEqual(
            Path("tests/test_fleet_file_sha_prefix.py").read_bytes(),
            DECODED_get_3arg)
        self.assertFalse(Path(DECODED_SHA_get_3arg).exists())

# ---------------------------------------------------------------------
# 节：test_fleet_file_get_b64_out.py（原文件节名保追溯）
# ---------------------------------------------------------------------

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


# 原文与它的 base64 文本（直接传原文，不再编一层）。
ORIGINAL_get_b64_out = b"hello fleet 671\nsecond line\n"
ORIGINAL_B64_get_b64_out = base64.b64encode(ORIGINAL_get_b64_out).decode()
ORIGINAL_SHA_get_b64_out = hashlib.sha256(ORIGINAL_get_b64_out).hexdigest()

# 原始 .mjs 文本（不是有效 base64：含空格、花括号与中文，严格解码失败）。
RAW_TEXT_get_b64_out = "// 原始 .mjs 文本：含中文与 base64 非法字符 {a: 1}\n"


class FakeBus_get_b64_out:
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
        self.bus = FakeBus_get_b64_out({"data.txt.b64": ORIGINAL_B64_get_b64_out,
                            "raw.mjs.b64": RAW_TEXT_get_b64_out})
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
        self.assertEqual(Path(stripped).read_bytes(), ORIGINAL_get_b64_out)
        self.assertFalse(Path(out_b64).exists())

    def test_2_written_field_is_renamed(self):
        """written 字段为改后名。"""
        out_b64 = str(self.dir / "data.txt.b64")
        rc, out, _err = self._run_main(["get", "data.txt.b64", out_b64])
        self.assertEqual(rc, 0)
        ref = json.loads(out)
        self.assertEqual(ref["written"], str(self.dir / "data.txt"))
        self.assertEqual(ref["size"], len(ORIGINAL_get_b64_out))
        self.assertEqual(ref["sha256"], ORIGINAL_SHA_get_b64_out)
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
            self.assertEqual(Path(out_b64).read_bytes(), ORIGINAL_get_b64_out)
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
                ["get", "data.txt.b64", ORIGINAL_SHA_get_b64_out])
        finally:
            os.chdir(old_cwd)
        self.assertEqual(rc, 0)
        self.assertTrue((self.dir / "data.txt").exists())
        self.assertEqual((self.dir / "data.txt").read_bytes(), ORIGINAL_get_b64_out)
        self.assertFalse((self.dir / "data.txt.b64").exists())
        ref = json.loads(out)
        self.assertEqual(ref["written"], "data.txt")

    def test_6_raw_text_fallback_no_rename(self):
        """raw-text fallback 不改名：仍写到 .b64 名。"""
        out_b64 = str(self.dir / "raw.mjs.b64")
        rc, out, err = self._run_main(["get", "raw.mjs.b64", out_b64])
        self.assertEqual(rc, 0)
        self.assertTrue(Path(out_b64).exists())
        self.assertEqual(Path(out_b64).read_text(encoding="utf-8"), RAW_TEXT_get_b64_out)
        self.assertFalse(Path(str(self.dir / "raw.mjs")).exists())
        ref = json.loads(out)
        self.assertEqual(ref["written"], out_b64)
        self.assertTrue(ref.get("raw_text_fallback"))
        self.assertNotIn("ends with .b64", err)

    def test_7_explicit_sha_four_arg_strips_suffix(self):
        """显式 sha 四参数 get 同样去后缀。"""
        out_b64 = str(self.dir / "data.txt.b64")
        rc, out, err = self._run_main(
            ["get", "data.txt.b64", ORIGINAL_SHA_get_b64_out, out_b64])
        self.assertEqual(rc, 0)
        self.assertTrue(Path(str(self.dir / "data.txt")).exists())
        self.assertEqual(Path(str(self.dir / "data.txt")).read_bytes(),
                         ORIGINAL_get_b64_out)
        self.assertFalse(Path(out_b64).exists())
        ref = json.loads(out)
        self.assertEqual(ref["written"], str(self.dir / "data.txt"))
        self.assertEqual(ref["sha256"], ORIGINAL_SHA_get_b64_out)
        self.assertIn("data.txt.b64", err)

    def test_8_non_b64_out_unchanged(self):
        """非 .b64 的 out 不变，不打印改名提示。"""
        out_plain = str(self.dir / "plain.txt")
        rc, out, err = self._run_main(["get", "data.txt.b64", out_plain])
        self.assertEqual(rc, 0)
        self.assertTrue(Path(out_plain).exists())
        self.assertEqual(Path(out_plain).read_bytes(), ORIGINAL_get_b64_out)
        ref = json.loads(out)
        self.assertEqual(ref["written"], out_plain)
        self.assertNotIn("ends with .b64", err)

# ---------------------------------------------------------------------
# 节：test_fleet_file_rawb64.py（原文件节名保追溯）
# ---------------------------------------------------------------------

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

FIXTURE_rawb64 = HERE.parent / "fixtures" / "test_flaky_first_run_log.mjs"


# 原始 .mjs 文本（直接传原文，不再编一层 base64）：含中文与 base64 非法字符。
RAW_MJS_rawb64 = ("// 任务 #451 同款：原始 .mjs 文本\n"
           "import test from 'node:test';\n"
           "const x = {a: 1, b: 'hello'}; // 中文注释：原始文本\n")
RAW_SHA_rawb64 = hashlib.sha256(RAW_MJS_rawb64.encode("utf-8")).hexdigest()

DECODED_rawb64 = b"#!/usr/bin/env python3\nprint('hello \xe4\xb8\xad\xe6\x96\x87')\n"
B64_TEXT_rawb64 = base64.b64encode(DECODED_rawb64).decode()
B64_SHA_rawb64 = hashlib.sha256(DECODED_rawb64).hexdigest()
DOUBLE_TEXT_rawb64 = base64.b64encode(B64_TEXT_rawb64.encode()).decode()

# ASCII 原文：全由 base64 字符组成，严格解码“成功”但解出垃圾字节。
RAW_ASCII_rawb64 = "abcdabcdabcdabcd"
RAW_ASCII_SHA_rawb64 = hashlib.sha256(RAW_ASCII_rawb64.encode("utf-8")).hexdigest()

RAW_MD_rawb64 = "# 评审报告\n\n中文内容：原始文本原样取回。\n"
RAW_MD_SHA_rawb64 = hashlib.sha256(RAW_MD_rawb64.encode("utf-8")).hexdigest()


class FakeBus_rawb64:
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
        fake = FakeBus_rawb64({"x.mjs.b64": RAW_MJS_rawb64})
        rc, printed, err = self.run_get(
            fake, "x.mjs.b64", sha=RAW_SHA_rawb64)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MJS_rawb64)
        self.assertIn("raw-text fallback", err)
        self.assertIn(RAW_SHA_rawb64, err)
        self.assertIn(RAW_SHA_rawb64, printed)
        self.assertTrue(json.loads(printed)["raw_text_fallback"])
        self.assertEqual([c[0] for c in fake.calls], ["workspace_get_file"])

    def test_b64_raw_text_lookup(self):
        """2. .b64 名原始文本、查表模式：成功、内容一致、有 WARNING。"""
        fake = FakeBus_rawb64({"x.mjs.b64": RAW_MJS_rawb64})
        rc, printed, err = self.run_get(fake, "x.mjs.b64")
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MJS_rawb64)
        self.assertIn("raw-text fallback", err)
        self.assertIn(RAW_SHA_rawb64, err)
        self.assertEqual([c[0] for c in fake.calls],
                         ["workspace_list_files", "workspace_get_file"])

    def test_b64_raw_text_wrong_sha_errors_no_file(self):
        """3. .b64 名原始文本、显式 sha 错误：报错且不写输出文件。"""
        fake = FakeBus_rawb64({"x.mjs.b64": RAW_MJS_rawb64})
        rc, _, err = self.run_get(fake, "x.mjs.b64", sha="0" * 64)
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())
        self.assertIn("MISMATCH", err)
        self.assertNotIn("raw-text fallback", err)

    def test_flaky_fixture_lookup(self):
        """4. #451 同款文件（夹具）：查表模式取回成功、内容与夹具一致。"""
        fixture = FIXTURE_rawb64.read_text(encoding="utf-8")
        fixture_sha = hashlib.sha256(fixture.encode("utf-8")).hexdigest()
        # 夹具即现网 #451 文件原文：8501 字节，sha 与中转列表一致。
        self.assertEqual(len(fixture.encode("utf-8")), 8501)
        self.assertEqual(
            fixture_sha,
            "e0a205b6c8a1a2e4f82f349aad19870ad6acfbbddc104c5ed219a256760b51b6")
        fake = FakeBus_rawb64({"tests/test_flaky_first_run_log.mjs.b64": fixture})
        rc, _, err = self.run_get(
            fake, "tests/test_flaky_first_run_log.mjs.b64")
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"), fixture)
        self.assertIn("raw-text fallback", err)
        self.assertIn(fixture_sha, err)

    def test_valid_b64_still_decodes_explicit(self):
        """5. 有效 base64 仍解码：内容为解码后字节，无 raw-text fallback。"""
        fake = FakeBus_rawb64({"x.py.b64": B64_TEXT_rawb64})
        rc, printed, err = self.run_get(fake, "x.py.b64", sha=B64_SHA_rawb64)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED_rawb64)
        self.assertNotIn("raw-text fallback", err)
        self.assertEqual(json.loads(printed)["sha256"], B64_SHA_rawb64)

    def test_valid_b64_lookup_wrapped(self):
        """6. 有效 base64 查表模式仍解码（含换行包裹的 base64 文本）。"""
        wrapped = "\n".join(B64_TEXT_rawb64[i:i + 76]
                            for i in range(0, len(B64_TEXT_rawb64), 76))
        fake = FakeBus_rawb64({"x.py.b64": wrapped})
        rc, _, err = self.run_get(fake, "x.py.b64")
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED_rawb64)
        self.assertNotIn("raw-text fallback", err)

    def test_double_encoded_still_fallback(self):
        """7. 双层编码仍容错（#420）：解码两次写盘、stderr 有 double-encoded。"""
        fake = FakeBus_rawb64({"x.py.b64": DOUBLE_TEXT_rawb64})
        rc, printed, err = self.run_get(fake, "x.py.b64", sha=B64_SHA_rawb64)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED_rawb64)
        self.assertIn("double-encoded", err)
        self.assertNotIn("raw-text fallback", err)
        self.assertTrue(json.loads(printed)["double_encoded"])

    def test_non_b64_raw_still_as_is(self):
        """8. 非 .b64 原始文本仍原样取回（#413）。"""
        fake = FakeBus_rawb64({"reviews40/report.md": RAW_MD_rawb64})
        rc, printed, err = self.run_get(
            fake, "reviews40/report.md", sha=RAW_MD_SHA_rawb64)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MD_rawb64)
        self.assertTrue(json.loads(printed)["raw"])
        self.assertNotIn("raw-text fallback", err)

    def test_ascii_raw_text_falls_back_on_raw_sha(self):
        """9. ASCII 原文恰好全由 base64 字符组成时：按原始文本哈希回退。"""
        fake = FakeBus_rawb64({"x.mjs.b64": RAW_ASCII_rawb64})
        rc, _, err = self.run_get(fake, "x.mjs.b64", sha=RAW_ASCII_SHA_rawb64)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_ASCII_rawb64)
        self.assertIn("raw-text fallback", err)
        self.assertIn(RAW_ASCII_SHA_rawb64, err)

# ---------------------------------------------------------------------
# 节：test_fleet_file_sha_prefix.py（原文件节名保追溯）
# ---------------------------------------------------------------------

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


DECODED_sha_prefix = b"#!/usr/bin/env python3\nprint('hello \xe4\xb8\xad\xe6\x96\x87')\n"
B64_TEXT_sha_prefix = base64.b64encode(DECODED_sha_prefix).decode()
# 列表 sha：所存文本（base64 文本本身）的 sha256；与解码后字节 sha 不同。
B64_LIST_SHA_sha_prefix = hashlib.sha256(B64_TEXT_sha_prefix.encode("utf-8")).hexdigest()
DECODED_SHA_sha_prefix = hashlib.sha256(DECODED_sha_prefix).hexdigest()

RAW_MD_sha_prefix = "# 评审报告\n\n中文内容：原始文本原样取回。\n"
RAW_MD_SHA_sha_prefix = hashlib.sha256(RAW_MD_sha_prefix.encode("utf-8")).hexdigest()


def text_sha_sha_prefix(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


class FakeBus_sha_prefix:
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
        fake = FakeBus_sha_prefix({"x.py.b64": B64_TEXT_sha_prefix})
        rc, printed, _ = self.run_get(fake, "x.py.b64",
                                      sha=B64_LIST_SHA_sha_prefix[:8])
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED_sha_prefix)
        self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA_sha_prefix)

    def test_list_prefix_16_get_raw_ok(self):
        """2. 列表 sha 前缀 16 位取回原始 .md 成功，内容原样写盘。"""
        fake = FakeBus_sha_prefix({"notes.md": RAW_MD_sha_prefix})
        rc, printed, _ = self.run_get(fake, "notes.md",
                                      sha=RAW_MD_SHA_sha_prefix[:16])
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_text(encoding="utf-8"), RAW_MD_sha_prefix)
        self.assertTrue(json.loads(printed)["raw"])
        self.assertEqual(json.loads(printed)["sha256"], RAW_MD_SHA_sha_prefix)

    def test_full_sha_still_explicit_no_list(self):
        """3. 完整 64 位 sha 仍走显式原路（不查列表），取回成功。"""
        fake = FakeBus_sha_prefix({"x.py.b64": B64_TEXT_sha_prefix})
        rc, printed, _ = self.run_get(fake, "x.py.b64", sha=DECODED_SHA_sha_prefix)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED_sha_prefix)
        self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA_sha_prefix)
        self.assertEqual([c[0] for c in fake.calls],
                         ["workspace_get_file"])

    def test_ambiguous_prefix_errors_lists_candidates(self):
        """4. 前缀多义报错：列出全部候选，且不写输出文件。"""
        shared_prefix = "ab12cd34"
        fake = FakeBus_sha_prefix(
            {"a.py.b64": B64_TEXT_sha_prefix, "b.py.b64": B64_TEXT_sha_prefix},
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
        self.assertFalse(B64_LIST_SHA_sha_prefix.startswith(prefix))
        self.assertFalse(DECODED_SHA_sha_prefix.startswith(prefix))
        fake = FakeBus_sha_prefix({"x.py.b64": B64_TEXT_sha_prefix})
        rc, _, err = self.run_get(fake, "x.py.b64", sha=prefix)
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())
        self.assertIn("NO MATCH", err)
        self.assertIn(prefix, err)

    def test_non_hex_prefix_errors_before_any_call(self):
        """6. 非十六进制前缀报错，且不发起任何中转调用。"""
        fake = FakeBus_sha_prefix({"x.py.b64": B64_TEXT_sha_prefix})
        rc, _, err = self.run_get(fake, "x.py.b64", sha="e03e24g5")
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())
        self.assertIn("INVALID", err)
        self.assertEqual(fake.calls, [])

    def test_decoded_sha_prefix_8_get_b64_ok(self):
        """7. 解码后文件 sha 前缀 8 位取回 .b64 成功（#509/#510 用法）。"""
        # 前提：该前缀不是列表 sha 的前缀，否则走的是第 1 条分支。
        self.assertFalse(B64_LIST_SHA_sha_prefix.startswith(DECODED_SHA_sha_prefix[:8]))
        fake = FakeBus_sha_prefix({"x.py.b64": B64_TEXT_sha_prefix})
        rc, printed, _ = self.run_get(fake, "x.py.b64",
                                      sha=DECODED_SHA_sha_prefix[:8])
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED_sha_prefix)
        self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA_sha_prefix)

    def test_decoded_sha_prefix_16_get_b64_ok(self):
        """8. 解码后文件 sha 前缀 16 位取回 .b64 成功。"""
        self.assertFalse(B64_LIST_SHA_sha_prefix.startswith(DECODED_SHA_sha_prefix[:16]))
        fake = FakeBus_sha_prefix({"x.py.b64": B64_TEXT_sha_prefix})
        rc, printed, _ = self.run_get(fake, "x.py.b64",
                                      sha=DECODED_SHA_sha_prefix[:16])
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED_sha_prefix)
        self.assertEqual(json.loads(printed)["sha256"], DECODED_SHA_sha_prefix)

    def test_prefix_matching_other_file_errors(self):
        """9. 前缀唯一匹配的是另一个文件时报错，不取错文件。"""
        fake = FakeBus_sha_prefix(
            {"a.py.b64": B64_TEXT_sha_prefix, "b.py.b64": B64_TEXT_sha_prefix},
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
        fake = FakeBus_sha_prefix({"x.py.b64": B64_TEXT_sha_prefix})
        rc, _, _ = self.run_get(fake, "x.py.b64",
                                sha=B64_LIST_SHA_sha_prefix[:8].upper())
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), DECODED_sha_prefix)

# ---------------------------------------------------------------------
# 节：test_fleet_file_put_double_b64.py（原文件节名保追溯）
# ---------------------------------------------------------------------

"""tests/test_fleet_file_put_double_b64.py - 任务 #570：put 双层编码防护。

背景：2026-12-06 总管传 server-v62.mjs.b64 时误把已编码文本当原文传，
fleet_file.py 的 do_put 又编一层 base64，悄无声息产出双层编码文件
server-v62.mjs.b64.b64（387816 字节），靠人工翻列表才发现并手动删除。
改后：本地文件名以 .b64 结尾、且内容本身就是严格 base64 文本（去空白
后 base64.b64decode(validate=True) 通过、且重编码后与原文一致，忽略
末尾 = 填充差异）时，put 直接拒绝：打印明确错误、退出码非零、共享区
不产生任何新文件。只有显式 --allow-double-b64 才放行；--force（同名
覆盖）不能代替它。正常原文 put 不受影响。

覆盖（全部离线：fleet_file.mcp 被替换为 FakeBus，不碰现网中转）：
  1. 已编码 .b64 拒绝且无新文件：退出 1、stderr 有 REFUSED、FakeBus
     未收到任何 workspace_put_file 调用（连列表都不查）
  2. --allow-double-b64 放行：退出 0、共享名是 <名>.b64.b64、所存文本
     为原文再编一层、参考块 sha 与原文一致
  3. 正常原文 put 不受影响：普通源码退出 0、正常上传、参考块正确
  4. 非 .b64 名的 base64 内容不受影响：data.txt 存严格 base64 文本
     仍正常上传
  5. --force 不绕过拒绝：已编码 .b64 加 --force 仍退出 1、无新文件
  6. 换行包裹的 base64 文本仍拒绝：多行折行的已编码文本照样拦截
  7. 末尾 = 填充差异仍拒绝：去掉填充符的已编码文本照样拦截
  8. .b64 名存非 base64 文本放行：含中文与非法字符的原文正常上传
  9. 命令行：main() 里 --allow-double-b64 放行、--force 单独仍拒绝

运行（在 task-570/ 目录下，即 fleet_file.py 与 tests/ 并排）：
  python3 -m unittest discover -s tests -v
或 python3 tests/test_fleet_file_double_b64.py

注意：基线 fleet_file.py 在导入时读同目录的 relay-key.txt /
chovy-agent-token.txt；本测试若在该目录找不到这两个文件，会把
fleet_file.py 拷进临时目录并写入仅供测试的占位密钥再导入，不动真凭证。
夹具直接传原文，不要把 .b64 文本再编一层。
"""


# 原文与它的 base64 文本（直接传原文，不再编一层）。
# 原文 46 字节（% 3 == 1），base64 文本带 == 填充，供填充差异测试用。
ORIGINAL_put_double_b64 = b"#!/usr/bin/env python3\nprint('hello fleet!!')\n"
ORIGINAL_B64_put_double_b64 = base64.b64encode(ORIGINAL_put_double_b64).decode()
ORIGINAL_SHA_put_double_b64 = hashlib.sha256(ORIGINAL_put_double_b64).hexdigest()

# 普通源码原文（本身不是有效 base64：含空格、引号与换行外的字符组合，
# 且 base64 字符集外的符号会使严格解码失败）。
SOURCE_put_double_b64 = ("#!/usr/bin/env python3\n"
          "def greet(name):\n"
          "    return f'hello, {name}!'\n")
SOURCE_SHA_put_double_b64 = hashlib.sha256(SOURCE_put_double_b64.encode("utf-8")).hexdigest()


class FakeBus_put_double_b64:
    """离线替代 fleet_file.mcp：只记录调用，不碰现网中转。"""

    def __init__(self):
        self.calls = []
        self.put_calls = []

    def __call__(self, name, args, timeout=120):
        self.calls.append((name, dict(args)))
        if name == "workspace_list_files":
            return {"files": []}
        if name == "workspace_put_file":
            self.put_calls.append(dict(args))
            return {"ok": True}
        raise AssertionError(f"unexpected bus call: {name}")


class TestDoubleB64Guard(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="ff570_")
        self.dir = Path(self.tmp.name)
        self.bus = FakeBus_put_double_b64()
        self._orig_mcp = fleet_file.mcp
        fleet_file.mcp = self.bus

    def tearDown(self):
        fleet_file.mcp = self._orig_mcp
        self.tmp.cleanup()

    def _write(self, name, data):
        p = self.dir / name
        if isinstance(data, str):
            data = data.encode("utf-8")
        p.write_bytes(data)
        return str(p)

    def _run_put(self, path, **kwargs):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            rc = fleet_file.do_put(path, **kwargs)
        return rc, out.getvalue(), err.getvalue()

    def test_1_encoded_b64_rejected_no_new_file(self):
        """已编码 .b64 拒绝且无新文件。"""
        p = self._write("server-v62.mjs.b64", ORIGINAL_B64_put_double_b64)
        rc, _out, err = self._run_put(p)
        self.assertEqual(rc, 1)
        self.assertIn("REFUSED", err)
        self.assertIn("double-encoded", err)
        self.assertEqual(self.bus.put_calls, [])
        self.assertEqual(self.bus.calls, [])

    def test_2_allow_double_b64_permits(self):
        """--allow-double-b64 放行，共享名多一层 .b64。"""
        p = self._write("server-v62.mjs.b64", ORIGINAL_B64_put_double_b64)
        rc, out, _err = self._run_put(p, allow_double_b64=True)
        self.assertEqual(rc, 0)
        self.assertEqual(len(self.bus.put_calls), 1)
        put = self.bus.put_calls[0]
        self.assertEqual(put["path"], "server-v62.mjs.b64.b64")
        self.assertEqual(put["text"],
                         base64.b64encode(ORIGINAL_B64_put_double_b64.encode()).decode())
        ref = json.loads(out)
        self.assertEqual(ref["file"], "server-v62.mjs.b64.b64")
        self.assertEqual(ref["size"], len(ORIGINAL_B64_put_double_b64.encode()))
        self.assertEqual(ref["sha256"],
                         hashlib.sha256(ORIGINAL_B64_put_double_b64.encode()).hexdigest())

    def test_3_normal_source_put_unaffected(self):
        """正常原文 put 不受影响。"""
        p = self._write("hello.py", SOURCE_put_double_b64)
        rc, out, _err = self._run_put(p)
        self.assertEqual(rc, 0)
        self.assertEqual(len(self.bus.put_calls), 1)
        put = self.bus.put_calls[0]
        self.assertEqual(put["path"], "hello.py.b64")
        self.assertEqual(put["text"],
                         base64.b64encode(SOURCE_put_double_b64.encode()).decode())
        ref = json.loads(out)
        self.assertEqual(ref["sha256"], SOURCE_SHA_put_double_b64)
        self.assertEqual(ref["size"], len(SOURCE_put_double_b64.encode()))

    def test_4_non_b64_name_base64_content_unaffected(self):
        """非 .b64 名的 base64 内容不受影响。"""
        p = self._write("data.txt", ORIGINAL_B64_put_double_b64)
        rc, _out, _err = self._run_put(p)
        self.assertEqual(rc, 0)
        self.assertEqual(len(self.bus.put_calls), 1)
        self.assertEqual(self.bus.put_calls[0]["path"], "data.txt.b64")

    def test_5_force_does_not_bypass(self):
        """--force 不绕过拒绝。"""
        p = self._write("server-v62.mjs.b64", ORIGINAL_B64_put_double_b64)
        rc, _out, err = self._run_put(p, force=True)
        self.assertEqual(rc, 1)
        self.assertIn("REFUSED", err)
        self.assertEqual(self.bus.put_calls, [])

    def test_6_wrapped_base64_rejected(self):
        """换行包裹的 base64 文本仍拒绝。"""
        wrapped = "\n".join(ORIGINAL_B64_put_double_b64[i:i + 16]
                            for i in range(0, len(ORIGINAL_B64_put_double_b64), 16))
        p = self._write("wrapped.b64", wrapped + "\n")
        rc, _out, err = self._run_put(p)
        self.assertEqual(rc, 1)
        self.assertIn("REFUSED", err)
        self.assertEqual(self.bus.put_calls, [])

    def test_7_padding_difference_still_rejected(self):
        """去掉末尾 = 填充的已编码文本照样拦截。"""
        stripped = ORIGINAL_B64_put_double_b64.rstrip("=")
        self.assertNotEqual(stripped, ORIGINAL_B64_put_double_b64)  # 夹具有填充可去
        p = self._write("nopad.b64", stripped)
        rc, _out, err = self._run_put(p)
        self.assertEqual(rc, 1)
        self.assertIn("REFUSED", err)
        self.assertEqual(self.bus.put_calls, [])

    def test_8_b64_name_non_base64_content_allowed(self):
        """.b64 名存非 base64 文本放行。"""
        raw = "// 原始 .mjs 文本：含中文与 base64 非法字符 {a: 1}\n"
        p = self._write("raw.mjs.b64", raw)
        rc, _out, _err = self._run_put(p)
        self.assertEqual(rc, 0)
        self.assertEqual(len(self.bus.put_calls), 1)

    def test_9_cli_allow_flag_and_force(self):
        """命令行：--allow-double-b64 放行、--force 单独仍拒绝。"""
        p = self._write("cli.b64", ORIGINAL_B64_put_double_b64)
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            rc_allow = fleet_file.main(["put", "--allow-double-b64", p])
        self.assertEqual(rc_allow, 0)
        self.assertEqual(len(self.bus.put_calls), 1)
        self.bus.put_calls.clear()
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            rc_force = fleet_file.main(["put", "--force", p])
        self.assertEqual(rc_force, 1)
        self.assertIn("REFUSED", err.getvalue())
        self.assertEqual(self.bus.put_calls, [])

# ---------------------------------------------------------------------
# 节：test_fleet_file_put_retry.py（原文件节名保追溯）
# ---------------------------------------------------------------------

"""tests/test_fleet_file_put_retry.py - 任务 #523：put 前列表读失败重试一次。

覆盖（全部离线：fleet_file.mcp 被替换为 FakeMcp，不碰现网中转；
time.sleep 被打桩，不真等 2 秒）：
  1. 第一次列表读失败、第二次成功时 put 正常写入（新文件）
  2. 第一次失败、第二次成功且同内容时放行（幂等重传不变）
  3. 第一次失败、第二次成功且异内容时仍拒绝（旧冲突逻辑不变）
  4. 两次列表读都失败时仍拒绝且不写文件（fail closed 不变）
  5. 重试间隔 2 秒：失败一次后 sleep(2) 被恰好调用一次
  6. 第一次成功时只查一次列表、不 sleep（既有行为不变）
  7. --force 仍完全跳过列表检查（既有行为不变）
  8. 经 main() CLI 走重试路径同样写入成功

运行：python3 -m unittest discover -s tests -v
（在 fleet_file.py 所在目录下；或 python3 tests/test_fleet_file_put_retry.py）
"""

SCRIPT_put_retry = ROOT / "fleet_file.py"

CONTENT_V1_put_retry = b"#!/usr/bin/env python3\nprint('version one')\n"
CONTENT_V2_put_retry = b"#!/usr/bin/env python3\nprint('version two, different')\n"


def b64_text_put_retry(data):
    return base64.b64encode(data).decode()


def text_sha_put_retry(text):
    return hashlib.sha256(text.encode()).hexdigest()


class FakeMcp_put_retry:
    """假中转：记录调用；按 files 字典回答列表与取文件。

    fail_list_times: workspace_list_files 开头连续抛错的次数
    （0 = 从不失败；1 = 第一次失败、第二次成功；>=2 = 两次都失败）。
    """

    def __init__(self, files=None, fail_list_times=0):
        # files: {shared-path: stored-text}
        self.files = dict(files or {})
        self.list_failures_left = fail_list_times
        self.calls = []

    def __call__(self, tool, arguments):
        self.calls.append((tool, dict(arguments)))
        if tool == "workspace_list_files":
            if self.list_failures_left > 0:
                self.list_failures_left -= 1
                raise ConnectionError("simulated list failure")
            return {"files": [
                {"path": p, "bytes": len(t.encode("utf-8")),
                 "sha256": text_sha_put_retry(t),
                 "updatedBy": "worker-02",
                 "updatedAt": "2026-12-04T01:00:00.000Z"}
                for p, t in self.files.items()]}
        if tool == "workspace_put_file":
            self.files[arguments["path"]] = arguments["text"]
            return {"ok": True}
        if tool == "workspace_get_file":
            p = arguments["path"]
            if p not in self.files:
                raise ValueError(f"file not found: {p}")
            return {"path": p, "text": self.files[p]}
        raise AssertionError(f"unexpected tool {tool}")

    def put_calls(self):
        return [c for c in self.calls if c[0] == "workspace_put_file"]

    def list_calls(self):
        return [c for c in self.calls if c[0] == "workspace_list_files"]


def load_script_put_retry():
    """把 fleet_file.py 拷到临时目录并导入（模块顶层读密钥文件，
    临时目录里放假密钥；mcp 全程打桩，不联网）。"""
    tmp = tempfile.mkdtemp(prefix="fleet523-")
    shutil.copy(SCRIPT_put_retry, os.path.join(tmp, "fleet_file.py"))
    Path(tmp, "relay-key.txt").write_text("TESTKEY")
    Path(tmp, "chovy-agent-token.txt").write_text("TESTTOKEN")
    spec = importlib.util.spec_from_file_location(
        "fleet_file_under_test", os.path.join(tmp, "fleet_file.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module._tmpdir = tmp
    return module


class PutRetryTests(unittest.TestCase):
    def setUp(self):
        self.ff = load_script_put_retry()
        self.tmp = tempfile.TemporaryDirectory()
        self.local = Path(self.tmp.name) / "demo.py"
        self.local.write_bytes(CONTENT_V1_put_retry)

    def tearDown(self):
        self.tmp.cleanup()
        shutil.rmtree(self.ff._tmpdir, ignore_errors=True)

    def run_put(self, fake, force=False):
        with mock.patch.object(self.ff, "mcp", fake),\
                mock.patch.object(self.ff.time, "sleep") as sleep_mock:
            err = io.StringIO()
            out = io.StringIO()
            with redirect_stderr(err), redirect_stdout(out):
                rc = self.ff.do_put(str(self.local), force=force)
        return rc, out.getvalue(), err.getvalue(), sleep_mock

    def run_main(self, fake, argv):
        with mock.patch.object(self.ff, "mcp", fake),\
                mock.patch.object(self.ff.time, "sleep") as sleep_mock:
            err = io.StringIO()
            out = io.StringIO()
            with redirect_stderr(err), redirect_stdout(out):
                rc = self.ff.main(argv)
        return rc, out.getvalue(), err.getvalue(), sleep_mock

    def test_first_list_failure_then_success_writes(self):
        """1. 第一次列表读失败、第二次成功时 put 正常写入。"""
        fake = FakeMcp_put_retry({}, fail_list_times=1)
        rc, printed, _, sleep_mock = self.run_put(fake)
        self.assertEqual(rc, 0)
        self.assertEqual(len(fake.put_calls()), 1)
        self.assertEqual(len(fake.list_calls()), 2)
        ref = json.loads(printed)
        self.assertEqual(ref["file"], "demo.py.b64")
        self.assertEqual(ref["size"], len(CONTENT_V1_put_retry))
        self.assertEqual(ref["sha256"],
                         hashlib.sha256(CONTENT_V1_put_retry).hexdigest())

    def test_retry_then_same_content_allowed(self):
        """2. 第一次失败、第二次成功且同内容时放行（幂等重传不变）。"""
        fake = FakeMcp_put_retry({"demo.py.b64": b64_text_put_retry(CONTENT_V1_put_retry)},
                       fail_list_times=1)
        rc, _, _, _ = self.run_put(fake)
        self.assertEqual(rc, 0)
        self.assertEqual(len(fake.put_calls()), 1)
        self.assertEqual(len(fake.list_calls()), 2)

    def test_retry_then_conflict_still_refused(self):
        """3. 第一次失败、第二次成功且异内容时仍拒绝（旧冲突逻辑不变）。"""
        existing = b64_text_put_retry(CONTENT_V2_put_retry)
        fake = FakeMcp_put_retry({"demo.py.b64": existing}, fail_list_times=1)
        rc, _, err, _ = self.run_put(fake)
        self.assertNotEqual(rc, 0)
        self.assertEqual(fake.put_calls(), [])
        self.assertEqual(len(fake.list_calls()), 2)
        self.assertIn("CONFLICT", err)
        self.assertIn(text_sha_put_retry(existing), err)

    def test_both_list_failures_still_refuse(self):
        """4. 两次列表读都失败时仍拒绝且不写文件（fail closed 不变）。"""
        fake = FakeMcp_put_retry({}, fail_list_times=2)
        rc, _, err, _ = self.run_put(fake)
        self.assertNotEqual(rc, 0)
        self.assertEqual(fake.put_calls(), [])
        self.assertEqual(len(fake.list_calls()), 2)
        self.assertIn("fail closed", err)

    def test_retry_sleeps_two_seconds(self):
        """5. 重试间隔 2 秒：失败一次后 sleep(2) 被恰好调用一次。"""
        fake = FakeMcp_put_retry({}, fail_list_times=1)
        rc, _, _, sleep_mock = self.run_put(fake)
        self.assertEqual(rc, 0)
        sleep_mock.assert_called_once_with(2)

    def test_no_failure_means_single_list_call_no_sleep(self):
        """6. 第一次成功时只查一次列表、不 sleep（既有行为不变）。"""
        fake = FakeMcp_put_retry({})
        rc, _, _, sleep_mock = self.run_put(fake)
        self.assertEqual(rc, 0)
        self.assertEqual(len(fake.list_calls()), 1)
        sleep_mock.assert_not_called()

    def test_force_still_skips_list(self):
        """7. --force 仍完全跳过列表检查（既有行为不变）。"""
        fake = FakeMcp_put_retry({"demo.py.b64": b64_text_put_retry(CONTENT_V2_put_retry)},
                       fail_list_times=2)
        rc, _, _, sleep_mock = self.run_put(fake, force=True)
        self.assertEqual(rc, 0)
        self.assertEqual(len(fake.put_calls()), 1)
        self.assertEqual(fake.list_calls(), [])
        sleep_mock.assert_not_called()

    def test_retry_via_main_cli(self):
        """8. 经 main() CLI 走重试路径同样写入成功。"""
        fake = FakeMcp_put_retry({}, fail_list_times=1)
        rc, printed, _, sleep_mock = self.run_main(fake, ["put", str(self.local)])
        self.assertEqual(rc, 0)
        self.assertEqual(len(fake.put_calls()), 1)
        self.assertEqual(len(fake.list_calls()), 2)
        sleep_mock.assert_called_once_with(2)
        ref = json.loads(printed)
        self.assertEqual(ref["sha256"],
                         hashlib.sha256(CONTENT_V1_put_retry).hexdigest())

# =====================================================================
# 系统组（system）：暂无件。真中转/真文件系统级用例今后加在此组。
# =====================================================================

if __name__ == "__main__":
    unittest.main(verbosity=2)
