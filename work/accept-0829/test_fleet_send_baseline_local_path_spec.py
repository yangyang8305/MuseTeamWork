#!/usr/bin/env python3
"""#1387 重写 baseline_local_path 原测试（B 类 13）。

规格（#665/#659）：基线名去 .b64 与 -v<数字> 得本地
名；解析优先级 --local-path 显式 > 基线名自带子路径
> 裸名按内容 sha 消歧（根与子目录同名时内容一致者
胜、都一致取根）；多候选无一匹配抛 Ambiguous 并列
候选（fail closed 不猜）；单候选无匹配取之供滞后
比对；local-path 拒绝绝对/越界路径；新鲜度核对与
重放读回不一致须报错。
原测试绑历史事故夹具与 main 派发全链；本重写只测
现行真源解析/核对/重放纯逻辑，main 派发未搬运。
运行：FLEET_SEND=<fleet_send.py> python3 本文件
（缺省 ../fleet_send.py。）只用标准库、打桩密钥。
"""
import base64
import importlib.util
import os
import shutil
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent


def load_fleet_send():
    cands = [os.environ.get("FLEET_SEND"),
             str(HERE.parent / "fleet_send.py")]
    src = next((c for c in cands if c and Path(c).exists()), None)
    if not src:
        raise RuntimeError("fleet_send.py not found; set FLEET_SEND")
    tmp = Path(tempfile.mkdtemp(prefix="baseline-spec-"))
    shutil.copy(src, tmp / "fleet_send.py")
    (tmp / "relay-key.txt").write_text("stub-key")
    (tmp / "chovy-agent-token.txt").write_text("stub-token")
    spec = importlib.util.spec_from_file_location(
        "fleet_send_spec", tmp / "fleet_send.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


FS = load_fleet_send()


class BaselineSpec(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp(prefix="baseline-work-"))

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def write(self, rel, data):
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
        return p

    def test_local_name_strips_b64_and_version(self):
        self.assertEqual(
            FS.baseline_local_name("fleet_send-v659.py.b64"),
            "fleet_send.py")
        self.assertEqual(
            FS.baseline_local_name("console/server-v71.mjs.b64"),
            "console/server.mjs")
        self.assertEqual(
            FS.baseline_local_name("plain.py.b64"), "plain.py")

    def test_candidates_order_and_skip_hidden(self):
        self.write("server.mjs", b"root")
        self.write("console/server.mjs", b"cur")
        self.write(".git/server.mjs", b"hidden")
        self.write("node_modules/server.mjs", b"nm")
        self.assertEqual(
            FS.find_baseline_candidates("server.mjs", str(self.root)),
            ["server.mjs", "console/server.mjs"])

    def test_bare_name_content_disambiguation(self):
        self.write("server.mjs", b"old")
        self.write("console/server.mjs", b"current")
        got = FS.resolve_baseline_local_path(
            "server-v72.mjs.b64", str(self.root),
            baseline_bytes=b"current")
        self.assertEqual(got, "console/server.mjs")
        # 都与基线一致时取仓库根
        self.write("server.mjs", b"current")
        got = FS.resolve_baseline_local_path(
            "server-v72.mjs.b64", str(self.root),
            baseline_bytes=b"current")
        self.assertEqual(got, "server.mjs")

    def test_subpath_and_local_path_priority(self):
        self.write("server.mjs", b"root")
        self.write("console/server.mjs", b"cur")
        self.assertEqual(FS.resolve_baseline_local_path(
            "console/server-v71.mjs.b64", str(self.root)),
            "console/server.mjs")
        self.assertEqual(FS.resolve_baseline_local_path(
            "server-v72.mjs.b64", str(self.root),
            baseline_bytes=b"cur", local_path="server.mjs"),
            "server.mjs")

    def test_ambiguous_and_single_and_missing(self):
        self.write("server.mjs", b"old")
        self.write("console/server.mjs", b"cur")
        with self.assertRaises(FS.AmbiguousBaselineError) as cm:
            FS.resolve_baseline_local_path(
                "server-v72.mjs.b64", str(self.root),
                baseline_bytes=b"neither")
        self.assertEqual(
            [c["path"] for c in cm.exception.candidates],
            ["server.mjs", "console/server.mjs"])
        shutil.rmtree(self.root / "console")
        self.assertEqual(FS.resolve_baseline_local_path(
            "server-v72.mjs.b64", str(self.root),
            baseline_bytes=b"neither"), "server.mjs")
        with self.assertRaises(FileNotFoundError):
            FS.resolve_baseline_local_path(
                "nope-v1.py.b64", str(self.root))

    def test_local_path_validation(self):
        self.write("a.py", b"x")
        for bad in ("../a.py", "/abs/a.py", "", "a//b.py"):
            with self.assertRaises(ValueError, msg=bad):
                FS.resolve_baseline_local_path(
                    "a-v1.py.b64", str(self.root), local_path=bad)
        with self.assertRaises(FileNotFoundError):
            FS.resolve_baseline_local_path(
                "a-v1.py.b64", str(self.root),
                local_path="missing.py")

    def test_freshness_fresh_stale_ambiguous(self):
        self.write("console/server.mjs", b"cur")
        self.write("server.mjs", b"old")
        enc = lambda b: base64.b64encode(b).decode()
        fresh, info = FS.check_baseline_freshness(
            "server-v72.mjs.b64", str(self.root),
            lambda name: enc(b"cur"))
        self.assertTrue(fresh)
        self.assertEqual(info["local_name"], "console/server.mjs")
        fresh, info = FS.check_baseline_freshness(
            "server-v72.mjs.b64", str(self.root),
            lambda name: enc(b"neither"))
        self.assertFalse(fresh)
        self.assertTrue(info["ambiguous"])
        with self.assertRaises(ValueError):
            FS.decode_baseline_b64("!!!not-b64!!!")

    def test_refresh_and_readback_mismatch(self):
        self.write("console/server.mjs", b"cur")
        store = {}
        info = FS.refresh_baseline(
            "console/server-v71.mjs.b64", str(self.root),
            lambda name, text: store.__setitem__(name, text),
            read_shared_b64=lambda name: store[name])
        self.assertEqual(info["local_name"], "console/server.mjs")
        self.assertEqual(
            base64.b64decode(store["console/server-v71.mjs.b64"]),
            b"cur")
        with self.assertRaises(ValueError):
            FS.refresh_baseline(
                "console/server-v71.mjs.b64", str(self.root),
                lambda name, text: None,
                read_shared_b64=lambda name:
                    base64.b64encode(b"other").decode())


if __name__ == "__main__":
    unittest.main(verbosity=2)
