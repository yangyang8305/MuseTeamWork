#!/usr/bin/env python3
"""fleet_file.py get 不传 sha 时的列表查 sha 模式（任务 #394 移植）。

用假 mcp 覆盖 fleet_file.mcp，不联网、不调真实中转。
"""
import base64
import hashlib
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import fleet_file

DATA = b"hello fleet file"
B64 = base64.b64encode(DATA).decode()
SHA = hashlib.sha256(DATA).hexdigest()
# 列表的 sha256 是所存文本（.b64 文件即 base64 文本本身）的哈希，
# 与原文件字节的哈希不同（任务 #394 的口径）。
TEXT_SHA = hashlib.sha256(B64.encode()).hexdigest()


def fake_mcp_factory(list_result, file_text=B64):
    def fake_mcp(name, args, timeout=120):
        if name == "workspace_list_files":
            return list_result
        if name == "workspace_get_file":
            return {"text": file_text}
        raise AssertionError(f"unexpected tool {name}")
    return fake_mcp


class TestGetWithoutSha(unittest.TestCase):
    def setUp(self):
        self._orig = fleet_file.mcp
        self.tmp = tempfile.mkdtemp()

    def tearDown(self):
        fleet_file.mcp = self._orig

    def out(self, name="out.bin"):
        return os.path.join(self.tmp, name)

    def test_lookup_sha_then_verify(self):
        """列表里有 sha256（所存文本的哈希）：不传 sha 也能取回并核对通过。"""
        fleet_file.mcp = fake_mcp_factory(
            {"files": [{"path": "a.txt.b64", "sha256": TEXT_SHA}]})
        out = self.out()
        self.assertEqual(fleet_file.do_get("a.txt.b64", None, out), 0)
        with open(out, "rb") as f:
            self.assertEqual(f.read(), DATA)

    def test_lookup_mismatch_fails(self):
        """列表 sha 与取回文本不符：核对失败、不写文件。"""
        fleet_file.mcp = fake_mcp_factory(
            {"files": [{"path": "a.txt.b64", "sha256": "0" * 64}]})
        out = self.out()
        self.assertEqual(fleet_file.do_get("a.txt.b64", None, out), 1)
        self.assertFalse(os.path.exists(out))

    def test_lookup_decoded_bytes_sha_is_not_the_list_sha(self):
        """列表 sha 是所存文本的哈希，不是解码后字节的哈希：传原文件字节
        的哈希当列表值时，查表模式必须报不匹配（口径不能混用）。"""
        fleet_file.mcp = fake_mcp_factory(
            {"files": [{"path": "a.txt.b64", "sha256": SHA}]})
        self.assertEqual(fleet_file.do_get("a.txt.b64", None, self.out()), 1)

    def test_lookup_missing_file_fails(self):
        """列表里没有该文件：明确失败。"""
        fleet_file.mcp = fake_mcp_factory({"files": []})
        self.assertEqual(fleet_file.do_get("nope.b64", None, self.out()), 1)

    def test_lookup_no_sha_field_fails(self):
        """旧版中转列表条目无 sha256 字段：明确失败，不静默跳过核对。"""
        fleet_file.mcp = fake_mcp_factory(
            {"files": [{"path": "a.txt.b64", "bytes": len(DATA)}]})
        self.assertEqual(fleet_file.do_get("a.txt.b64", None, self.out()), 1)

    def test_explicit_sha_still_works(self):
        """传 sha 时走原路，不查列表。"""
        def no_list(name, args, timeout=120):
            if name == "workspace_list_files":
                raise AssertionError("list must not be called with explicit sha")
            return {"text": B64}
        fleet_file.mcp = no_list
        out = self.out()
        self.assertEqual(fleet_file.do_get("a.txt.b64", SHA, out), 0)
        with open(out, "rb") as f:
            self.assertEqual(f.read(), DATA)

    def test_explicit_sha_mismatch_fails(self):
        fleet_file.mcp = fake_mcp_factory({"files": []})
        self.assertEqual(
            fleet_file.do_get("a.txt.b64", "1" * 64, self.out()), 1)


if __name__ == "__main__":
    unittest.main()
