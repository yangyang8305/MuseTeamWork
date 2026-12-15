#!/usr/bin/env python3
"""Tests for task #830: --fallback-bus default credential fallback.

fleet_send.py / fleet_file.py / fleet_ws.py 的取回口径默认回落本仓库
脚本旁的 relay-key.txt 与 chovy-agent-token.txt；显式环境变量
FLEET_BUS_KEY_FILE / FLEET_BUS_TOKEN_FILE 仍优先；凭证文件缺失时
明确报错（消息只有路径与补救办法，不含凭证值）。

只用标准库与本地临时文件，不连现网、不读真实凭证：三份脚本各拷一份
到临时目录（附虚拟 relay-key.txt / chovy-agent-token.txt）再加载；
fleet-ws 一侧与中转一侧均不调用，只测凭证口径解析本身。

运行（在 task-830/ 目录下）：
  python3 -m unittest discover -s tests -v
"""
import importlib.util
import os
import shutil
import sys
import tempfile
import unittest

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _find_src_dir():
    """待测脚本所在目录：仓库布局（与 tests/ 平级）优先，否则 task-830/work/。"""
    for cand in (WORK, os.path.join(WORK, "work")):
        if os.path.exists(os.path.join(cand, "fleet_ws.py")):
            return cand
    return WORK


# 待测的三份改后版；基线对照时把该目录换成基线副本即可。
SRC_DIR = _find_src_dir()

FAKE_KEY = "FAKE-BUS-KEY-830-test-only"
FAKE_TOKEN = "FAKE-CHOVY-TOKEN-830-test-only"

ENV_VARS = ("FLEET_BUS_KEY_FILE", "FLEET_BUS_TOKEN_FILE", "FLEET_BUS_BASE_URL")


def load_copy(name, with_fixtures=True):
    """把 work/<name>.py 拷到临时目录（附虚拟凭证文件）再加载，返回 (mod, tmpdir)。"""
    tmp = tempfile.mkdtemp(prefix="fleet830-test-")
    shutil.copy(os.path.join(SRC_DIR, name + ".py"),
                os.path.join(tmp, name + ".py"))
    if with_fixtures:
        with open(os.path.join(tmp, "relay-key.txt"), "w",
                  encoding="utf-8") as f:
            f.write(FAKE_KEY + "\n")
        with open(os.path.join(tmp, "chovy-agent-token.txt"), "w",
                  encoding="utf-8") as f:
            f.write(FAKE_TOKEN + "\n")
    spec = importlib.util.spec_from_file_location(
        name + "_under_test_830", os.path.join(tmp, name + ".py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod, tmp


class EnvGuard:
    """setUp/tearDown 保存与恢复三枚环境变量。"""

    def setUp(self):
        self._saved = {v: os.environ.get(v) for v in ENV_VARS}
        for v in ENV_VARS:
            os.environ.pop(v, None)

    def tearDown(self):
        for v in ENV_VARS:
            if self._saved[v] is None:
                os.environ.pop(v, None)
            else:
                os.environ[v] = self._saved[v]


class FleetWsFallbackTest(EnvGuard, unittest.TestCase):
    def setUp(self):
        super().setUp()
        self.mod, self.tmp = load_copy("fleet_ws")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)
        super().tearDown()

    def test_default_key_file_is_repo_relay_key(self):
        _, key_file, _ = self.mod._bus_config()
        self.assertEqual(key_file, os.path.join(self.tmp, "relay-key.txt"))

    def test_default_token_file_is_repo_chovy_token(self):
        _, _, token_file = self.mod._bus_config()
        self.assertEqual(token_file,
                         os.path.join(self.tmp, "chovy-agent-token.txt"))
        self.assertNotIn("worker-token", token_file)

    def test_env_vars_override_defaults(self):
        os.environ["FLEET_BUS_KEY_FILE"] = os.path.join(tempfile.gettempdir(), "env-key-830.txt")
        os.environ["FLEET_BUS_TOKEN_FILE"] = os.path.join(tempfile.gettempdir(), "env-token-830.txt")
        _, key_file, token_file = self.mod._bus_config()
        self.assertEqual(key_file, os.path.join(tempfile.gettempdir(), "env-key-830.txt"))
        self.assertEqual(token_file, os.path.join(tempfile.gettempdir(), "env-token-830.txt"))

    def test_missing_files_raise_clear_error_without_token(self):
        missing_key = os.path.join(self.tmp, "no-such-relay-key.txt")
        missing_tok = os.path.join(self.tmp, "no-such-token.txt")
        with self.assertRaises(self.mod.FleetWsError) as ctx:
            self.mod.read_bus_credentials(missing_key, missing_tok)
        msg = str(ctx.exception)
        self.assertIn("relay-key", msg)
        self.assertNotIn(FAKE_KEY, msg)
        self.assertNotIn(FAKE_TOKEN, msg)

    def test_empty_key_file_raises_clear_error(self):
        empty_key = os.path.join(self.tmp, "empty-key.txt")
        open(empty_key, "w").close()
        tok = os.path.join(self.tmp, "chovy-agent-token.txt")
        with self.assertRaises(self.mod.FleetWsError) as ctx:
            self.mod.read_bus_credentials(empty_key, tok)
        self.assertIn("empty", str(ctx.exception))


class FleetSendFallbackTest(EnvGuard, unittest.TestCase):
    def setUp(self):
        super().setUp()
        self.mod, self.tmp = load_copy("fleet_send")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)
        super().tearDown()

    def test_default_files_are_repo_files(self):
        key_file, token_file = self.mod._bus_credential_files()
        self.assertEqual(key_file, os.path.join(self.tmp, "relay-key.txt"))
        self.assertEqual(token_file,
                         os.path.join(self.tmp, "chovy-agent-token.txt"))

    def test_env_vars_override_defaults(self):
        os.environ["FLEET_BUS_KEY_FILE"] = os.path.join(tempfile.gettempdir(), "env-key-830.txt")
        os.environ["FLEET_BUS_TOKEN_FILE"] = os.path.join(tempfile.gettempdir(), "env-token-830.txt")
        key_file, token_file = self.mod._bus_credential_files()
        self.assertEqual(key_file, os.path.join(tempfile.gettempdir(), "env-key-830.txt"))
        self.assertEqual(token_file, os.path.join(tempfile.gettempdir(), "env-token-830.txt"))

    def test_missing_key_file_raises_clear_error_without_token(self):
        os.environ["FLEET_BUS_KEY_FILE"] = os.path.join(
            self.tmp, "no-such-relay-key.txt")
        with self.assertRaises(self.mod.BusCredentialError) as ctx:
            self.mod._read_bus_credentials()
        msg = str(ctx.exception)
        self.assertIn("relay-key", msg)
        self.assertIn("FLEET_BUS_KEY_FILE", msg)
        self.assertNotIn(FAKE_KEY, msg)
        self.assertNotIn(FAKE_TOKEN, msg)

    def test_missing_token_file_raises_clear_error_without_token(self):
        os.environ["FLEET_BUS_TOKEN_FILE"] = os.path.join(
            self.tmp, "no-such-token.txt")
        with self.assertRaises(self.mod.BusCredentialError) as ctx:
            self.mod._read_bus_credentials()
        msg = str(ctx.exception)
        self.assertIn("chovy-agent-token", msg)
        self.assertIn("FLEET_BUS_TOKEN_FILE", msg)
        self.assertNotIn(FAKE_KEY, msg)
        self.assertNotIn(FAKE_TOKEN, msg)

    def test_module_credentials_match_fixture_files(self):
        self.assertEqual(self.mod._secrets()[0], FAKE_KEY)
        self.assertEqual(self.mod._secrets()[1], FAKE_TOKEN)


class FleetFileFallbackTest(EnvGuard, unittest.TestCase):
    def setUp(self):
        super().setUp()
        self.mod, self.tmp = load_copy("fleet_file")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)
        super().tearDown()

    def test_default_files_are_repo_files(self):
        key_file, token_file = self.mod._bus_credential_files()
        self.assertEqual(key_file, os.path.join(self.tmp, "relay-key.txt"))
        self.assertEqual(token_file,
                         os.path.join(self.tmp, "chovy-agent-token.txt"))

    def test_env_vars_override_defaults(self):
        os.environ["FLEET_BUS_KEY_FILE"] = os.path.join(tempfile.gettempdir(), "env-key-830.txt")
        os.environ["FLEET_BUS_TOKEN_FILE"] = os.path.join(tempfile.gettempdir(), "env-token-830.txt")
        key_file, token_file = self.mod._bus_credential_files()
        self.assertEqual(key_file, os.path.join(tempfile.gettempdir(), "env-key-830.txt"))
        self.assertEqual(token_file, os.path.join(tempfile.gettempdir(), "env-token-830.txt"))

    def test_missing_key_file_raises_clear_error_without_token(self):
        os.environ["FLEET_BUS_KEY_FILE"] = os.path.join(
            self.tmp, "no-such-relay-key.txt")
        with self.assertRaises(self.mod.BusCredentialError) as ctx:
            self.mod._read_bus_credentials()
        msg = str(ctx.exception)
        self.assertIn("relay-key", msg)
        self.assertIn("FLEET_BUS_KEY_FILE", msg)
        self.assertNotIn(FAKE_KEY, msg)
        self.assertNotIn(FAKE_TOKEN, msg)

    def test_module_credentials_match_fixture_files(self):
        # 规格变更（#1565）：fleet_file 延迟读凭证，导入期不再有
        # KEY/TOK 全局，首次调用 _secrets() 才读并缓存。
        self.assertEqual(self.mod._secrets()[0], FAKE_KEY)
        self.assertEqual(self.mod._secrets()[1], FAKE_TOKEN)


if __name__ == "__main__":
    unittest.main(verbosity=2)
