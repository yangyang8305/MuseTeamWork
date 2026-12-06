#!/usr/bin/env python3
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
        tmp = Path(tempfile.mkdtemp(prefix="fleet_file_570_"))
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
# 原文 46 字节（% 3 == 1），base64 文本带 == 填充，供填充差异测试用。
ORIGINAL = b"#!/usr/bin/env python3\nprint('hello fleet!!')\n"
ORIGINAL_B64 = base64.b64encode(ORIGINAL).decode()
ORIGINAL_SHA = hashlib.sha256(ORIGINAL).hexdigest()

# 普通源码原文（本身不是有效 base64：含空格、引号与换行外的字符组合，
# 且 base64 字符集外的符号会使严格解码失败）。
SOURCE = ("#!/usr/bin/env python3\n"
          "def greet(name):\n"
          "    return f'hello, {name}!'\n")
SOURCE_SHA = hashlib.sha256(SOURCE.encode("utf-8")).hexdigest()


class FakeBus:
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
        self.bus = FakeBus()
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
        p = self._write("server-v62.mjs.b64", ORIGINAL_B64)
        rc, _out, err = self._run_put(p)
        self.assertEqual(rc, 1)
        self.assertIn("REFUSED", err)
        self.assertIn("double-encoded", err)
        self.assertEqual(self.bus.put_calls, [])
        self.assertEqual(self.bus.calls, [])

    def test_2_allow_double_b64_permits(self):
        """--allow-double-b64 放行，共享名多一层 .b64。"""
        p = self._write("server-v62.mjs.b64", ORIGINAL_B64)
        rc, out, _err = self._run_put(p, allow_double_b64=True)
        self.assertEqual(rc, 0)
        self.assertEqual(len(self.bus.put_calls), 1)
        put = self.bus.put_calls[0]
        self.assertEqual(put["path"], "server-v62.mjs.b64.b64")
        self.assertEqual(put["text"],
                         base64.b64encode(ORIGINAL_B64.encode()).decode())
        ref = json.loads(out)
        self.assertEqual(ref["file"], "server-v62.mjs.b64.b64")
        self.assertEqual(ref["size"], len(ORIGINAL_B64.encode()))
        self.assertEqual(ref["sha256"],
                         hashlib.sha256(ORIGINAL_B64.encode()).hexdigest())

    def test_3_normal_source_put_unaffected(self):
        """正常原文 put 不受影响。"""
        p = self._write("hello.py", SOURCE)
        rc, out, _err = self._run_put(p)
        self.assertEqual(rc, 0)
        self.assertEqual(len(self.bus.put_calls), 1)
        put = self.bus.put_calls[0]
        self.assertEqual(put["path"], "hello.py.b64")
        self.assertEqual(put["text"],
                         base64.b64encode(SOURCE.encode()).decode())
        ref = json.loads(out)
        self.assertEqual(ref["sha256"], SOURCE_SHA)
        self.assertEqual(ref["size"], len(SOURCE.encode()))

    def test_4_non_b64_name_base64_content_unaffected(self):
        """非 .b64 名的 base64 内容不受影响。"""
        p = self._write("data.txt", ORIGINAL_B64)
        rc, _out, _err = self._run_put(p)
        self.assertEqual(rc, 0)
        self.assertEqual(len(self.bus.put_calls), 1)
        self.assertEqual(self.bus.put_calls[0]["path"], "data.txt.b64")

    def test_5_force_does_not_bypass(self):
        """--force 不绕过拒绝。"""
        p = self._write("server-v62.mjs.b64", ORIGINAL_B64)
        rc, _out, err = self._run_put(p, force=True)
        self.assertEqual(rc, 1)
        self.assertIn("REFUSED", err)
        self.assertEqual(self.bus.put_calls, [])

    def test_6_wrapped_base64_rejected(self):
        """换行包裹的 base64 文本仍拒绝。"""
        wrapped = "\n".join(ORIGINAL_B64[i:i + 16]
                            for i in range(0, len(ORIGINAL_B64), 16))
        p = self._write("wrapped.b64", wrapped + "\n")
        rc, _out, err = self._run_put(p)
        self.assertEqual(rc, 1)
        self.assertIn("REFUSED", err)
        self.assertEqual(self.bus.put_calls, [])

    def test_7_padding_difference_still_rejected(self):
        """去掉末尾 = 填充的已编码文本照样拦截。"""
        stripped = ORIGINAL_B64.rstrip("=")
        self.assertNotEqual(stripped, ORIGINAL_B64)  # 夹具有填充可去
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
        p = self._write("cli.b64", ORIGINAL_B64)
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


if __name__ == "__main__":
    unittest.main(verbosity=2)
