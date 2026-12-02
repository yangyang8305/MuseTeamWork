#!/usr/bin/env python3
"""tests/test_fleet_file_double_b64.py - 双层编码容错（任务 #420）。

#420 的交付文件 console-v42-fix420.html.b64 是 base64 套 base64：
成员把 .b64 文本又编了一层再上传，fleet_file.py get 按回报的内层
sha256 核对时首层失配而报错。修法：显式 sha 失配时，若解码后仍是
严格 base64 文本、重编码能还原、且内层 sha 与给定值一致，则再解
一层写盘并告警；否则仍按失配报错。查表模式不走这里（列表 sha 是
所存文本的哈希，无法判定内层）。

覆盖（全部离线：fleet_file.mcp 被替换为 FakeMcp，不碰现网中转）：
  1. 双层编码文件 + 内层 sha：成功写盘，内容为内层字节，JSON 含
     double_encoded true 与内层 sha
  2. 单层 .b64 仍按原路通过，JSON 里没有 double_encoded
  3. 内层 sha 也不符时报错且不写输出文件
  4. 解码后不是合法 base64 文本时报错且不写输出文件
  5. 内层 base64 非规范编码（重编码还原失败）时报错且不写文件
  6. 查表模式（不传 sha）对双层文件仍按原行为写盘一次解码结果
     （不做内层判定，见模块说明）
  7. 空 .b64 文件不触发容错、不写盘

运行：python3 -m unittest discover -s tests -v
（在 fleet_file.py 所在目录下；或 python3 tests/test_fleet_file_double_b64.py）
"""
import base64
import hashlib
import importlib.util
import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve()
ROOT = HERE.parent.parent
SPEC = importlib.util.spec_from_file_location(
    "fleet_file_under_test_db64", ROOT / "fleet_file.py")
fleet_file = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(fleet_file)

INNER = b"<!DOCTYPE html>\n<html>test \xe4\xb8\xad\xe6\x96\x87</html>\n"
INNER_SHA = hashlib.sha256(INNER).hexdigest()
INNER_B64 = base64.b64encode(INNER).decode()
# 双层：把 .b64 文本再编一层
DOUBLE_B64 = base64.b64encode(INNER_B64.encode()).decode()
DOUBLE_OUTER_SHA = hashlib.sha256(
    base64.b64decode(DOUBLE_B64)).hexdigest()

PLAIN = b"hello plain text, not base64 at all!!!"
PLAIN_B64 = base64.b64encode(PLAIN).decode()

# 非规范编码："AB==" 解码后重编码为 "AA=="，还原失败
NONCANON_B64 = base64.b64encode(b"AB==").decode()


class FakeMcp:
    """只实现 get/list 的假中转（与 test_fleet_file_raw.py 同款口径）。"""

    def __init__(self, files):
        self.files = dict(files)

    def __call__(self, name, args, timeout=120):
        if name == "workspace_list_files":
            return {"files": [
                {"path": p, "bytes": len(t.encode("utf-8")),
                 "sha256": hashlib.sha256(t.encode("utf-8")).hexdigest(),
                 "updatedBy": "worker-02",
                 "updatedAt": "2026-12-02T19:09:23.713Z"}
                for p, t in self.files.items()]}
        if name == "workspace_get_file":
            p = args["path"]
            if p not in self.files:
                raise AssertionError(f"file not found: {p}")
            return {"path": p, "text": self.files[p],
                    "updatedBy": "worker-02",
                    "updatedAt": "2026-12-02T19:09:23.713Z"}
        raise AssertionError(f"unexpected tool {name}")


class DoubleB64Tests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.out = Path(self.tmp.name) / "out.html"
        self.bus = FakeMcp({
            "double.html.b64": DOUBLE_B64,
            "single.html.b64": INNER_B64,
            "plain.html.b64": PLAIN_B64,
            "noncanon.html.b64": NONCANON_B64,
            "empty.html.b64": "",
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

    def test_double_encoded_rescued(self):
        "1. 双层编码 + 内层 sha：成功写盘内层字节，JSON 标 double_encoded。"
        rc, printed = self.run_get("double.html.b64", INNER_SHA)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), INNER)
        ref = json.loads(printed)
        self.assertEqual(ref["sha256"], INNER_SHA)
        self.assertTrue(ref["double_encoded"])

    def test_single_layer_unchanged(self):
        "2. 单层 .b64 仍按原路通过，JSON 里没有 double_encoded。"
        rc, printed = self.run_get("single.html.b64", INNER_SHA)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), INNER)
        ref = json.loads(printed)
        self.assertNotIn("double_encoded", ref)

    def test_inner_sha_mismatch_errors_no_file(self):
        "3. 内层 sha 也不符时报错且不写输出文件。"
        rc, _ = self.run_get("double.html.b64", "0" * 64)
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())

    def test_decoded_not_base64_errors_no_file(self):
        "4. 解码后不是合法 base64 文本时报错且不写输出文件。"
        rc, _ = self.run_get("plain.html.b64", "0" * 64)
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())

    def test_noncanonical_inner_errors_no_file(self):
        "5. 内层 base64 非规范编码（重编码还原失败）时报错且不写文件。"
        rc, _ = self.run_get("noncanon.html.b64", "0" * 64)
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())

    def test_lookup_mode_unchanged(self):
        "6. 查表模式对双层文件仍按原行为写盘一次解码结果（不做内层判定）。"
        rc, _ = self.run_get("double.html.b64", None)
        self.assertEqual(rc, 0)
        self.assertEqual(self.out.read_bytes(), INNER_B64.encode())

    def test_empty_b64_no_rescue(self):
        "7. 空 .b64 文件不触发容错、不写盘。"
        rc, _ = self.run_get("empty.html.b64", "0" * 64)
        self.assertEqual(rc, 1)
        self.assertFalse(self.out.exists())


if __name__ == "__main__":
    unittest.main()
