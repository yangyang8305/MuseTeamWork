"""#1138 凭证候选对齐修复续测试（只读文本/功能核对，不读真实令牌值）。

SUBJECT_DIR 环境变量指定被测目录（缺省为 tests/ 上一级交付目录；
基线对照时指向 orig/ 原件目录，应有多项失败）。
检查器位置可用 CREDENTIAL_CHECKER 指定，缺省在交付目录及其上级找
credential_candidate_check.py。
"""
import ast
import importlib.util
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
SUBJECT = Path(os.environ.get("SUBJECT_DIR") or HERE.parent)
FILES = ["audit_check_871.py", "deliverable_dual_patrol.py",
         "smoke_dual_check.py", "task_timeline_export.py",
         "watch2.py", "ws_risk_scan.py", "fleet_file-listsha256.py"]


def text(name):
    return (SUBJECT / name).read_text(encoding="utf-8")


def load(name, mod_name):
    spec = importlib.util.spec_from_file_location(mod_name, SUBJECT / name)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class AlignmentFix2Test(unittest.TestCase):
    def test_all_seven_files_present_and_compile(self):
        for name in FILES:
            ast.parse(text(name), filename=name)

    def test_every_file_has_chovy_candidate(self):
        for name in FILES:
            self.assertIn("chovy-agent-token.txt", text(name), name)

    def test_worker_candidate_still_first(self):
        for name in FILES:
            src = text(name)
            self.assertLess(src.index("worker-token.txt"),
                            src.index("chovy-agent-token.txt"), name)

    def test_no_hardcoded_agent_worker01(self):
        for name in FILES:
            self.assertNotRegex(
                text(name),
                r'"agent"\s*:\s*"worker-01"|agent\s*=\s*"worker-01"'
                r'|^AGENT\s*=\s*"worker-01"\s*$',
                name)

    def test_checker_zero_hits_on_seven(self):
        candidates = [os.environ.get("CREDENTIAL_CHECKER"),
                      HERE.parent / "credential_candidate_check.py",
                      HERE.parent.parent / "credential_candidate_check.py",
                      SUBJECT / "credential_candidate_check.py"]
        checker = next((Path(c) for c in candidates
                        if c and Path(c).exists()), None)
        if checker is None:
            self.skipTest("credential_candidate_check.py not found")
        with tempfile.TemporaryDirectory() as td:
            for name in FILES:
                shutil.copy(SUBJECT / name, Path(td, name))
            r = subprocess.run([sys.executable, str(checker),
                                "--root", td],
                               capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("scanned=7", r.stdout)
        self.assertIn("no hits", r.stdout)

    def test_ws_risk_token_agent_behavior(self):
        mod = load("ws_risk_scan.py", "ws_risk_scan_subject2")
        self.assertTrue(hasattr(mod, "_token_and_agent"))
        with tempfile.TemporaryDirectory() as td:
            Path(td, "chovy-agent-token.txt").write_text("dummy-chovy")
            mod._cred_candidates = lambda name: [os.path.join(td, name)]
            with mock.patch.dict(os.environ):
                os.environ.pop("FLEET_BUS_AGENT", None)
                self.assertEqual(mod._token_and_agent(),
                                 ("dummy-chovy", "chovy"))
                Path(td, "worker-token.txt").write_text("dummy-worker")
                self.assertEqual(mod._token_and_agent(),
                                 ("dummy-worker", "worker-01"))
                os.environ["FLEET_BUS_AGENT"] = "custom-agent"
                self.assertEqual(mod._token_and_agent(),
                                 ("dummy-worker", "custom-agent"))

    def test_fleet_file_read_token_behavior(self):
        mod = load("fleet_file-listsha256.py", "fleet_file_subject2")
        self.assertTrue(hasattr(mod, "read_token"))
        with tempfile.TemporaryDirectory() as td:
            with mock.patch.dict(os.environ):
                os.environ.pop("FLEET_BUS_AGENT", None)
                Path(td, "chovy-agent-token.txt").write_text("dummy-chovy")
                self.assertEqual(mod.read_token(default_dir=td),
                                 ("dummy-chovy", "chovy"))
                Path(td, "worker-token.txt").write_text("dummy-worker")
                # worker 候选优先，既有行为不变
                self.assertEqual(mod.read_token(default_dir=td),
                                 ("dummy-worker", "worker-01"))
                # 显式路径指向 chovy 候选时 agent 对齐 chovy
                self.assertEqual(
                    mod.read_token(
                        file_arg=os.path.join(td, "chovy-agent-token.txt")),
                    ("dummy-chovy", "chovy"))
                # $WORKER_TOKEN 值优先口径保留
                self.assertEqual(
                    mod.read_token(env_value="dummy-env",
                                   default_dir=td),
                    ("dummy-env", "worker-01"))
                os.environ["FLEET_BUS_AGENT"] = "custom-agent"
                self.assertEqual(mod.read_token(default_dir=td),
                                 ("dummy-worker", "custom-agent"))
            # 两候选都不存在时仍按 worker 路径报错
            with tempfile.TemporaryDirectory() as empty:
                with self.assertRaises(mod.FleetFileError) as ctx:
                    mod.read_token(default_dir=empty)
                self.assertIn("worker-token.txt", str(ctx.exception))

    def test_watch2_and_timeline_alignment(self):
        src = text("watch2.py")
        self.assertIn("FLEET_BUS_AGENT", src)
        self.assertIn('AGENT = "chovy"', src)
        self.assertIn('fallback_file="chovy-agent-token.txt"', src)
        m = re.search(r"TOKEN_FILES = \(([^)]*)\)",
                      text("task_timeline_export.py"))
        self.assertIsNotNone(m)
        names = re.findall(r'"([^"]+)"', m.group(1))
        self.assertEqual(names[:2],
                         ["worker-token.txt", "chovy-agent-token.txt"])

    def test_env_overrides_preserved(self):
        self.assertIn("WORKER_TOKEN_FILE", text("audit_check_871.py"))
        self.assertIn("FLEET_BUS_TOKEN_FILE",
                      text("deliverable_dual_patrol.py"))
        self.assertIn("FLEET_BUS_TOKEN_FILE", text("smoke_dual_check.py"))
        self.assertIn("BUS_TOKEN_FILE", text("watch2.py"))
        self.assertIn("WORKER_TOKEN_FILE",
                      text("fleet_file-listsha256.py"))
        self.assertIn("WORKER_TOKEN", text("fleet_file-listsha256.py"))

    def test_current_version_features_retained(self):
        # 现行版特征不得因移植对齐补丁被回退
        self.assertIn("urllib.parse.urlparse", text("audit_check_871.py"))
        self.assertIn('filename + ".b64"', text("smoke_dual_check.py"))
        self.assertIn('hp.split("://", 1)', text("smoke_dual_check.py"))
        self.assertIn('hp.split("://", 1)',
                      text("task_timeline_export.py"))
        self.assertIn('hp.split("://", 1)', text("ws_risk_scan.py"))

    def test_no_token_like_strings(self):
        for name in FILES:
            self.assertNotRegex(text(name), r"[A-Za-z0-9_\-]{40,}", name)


if __name__ == "__main__":
    unittest.main()
