#!/usr/bin/env python3
"""Regression tests for the proxy credential-stripping sweep (task #752).

Background (2026-12-09 22:49 round): several fleet scripts derived the
tunnel proxy with ``hp.rsplit(":", 1)[0] + ":3130"``. For an HTTPS_PROXY
like ``http://user:pass@host:8080`` that keeps the userinfo, and urllib
turns it into a Proxy-Authorization header; after the egress credential
rotates the stale header gets 407/empty replies. The fix (fleet_send.py
idiom, applied to 31 live files by the coordinator in the 2026-12-10
00:49 round) keeps only the host: ``http://<host>:3130``.

No network: the derivation is executed from the fixed files' own lines.
"""
import os
import re
import subprocess
import textwrap
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Files the sweep fixed (live code only; task-*/work*/verify/incoming are
# archives, fixtures or staging and are out of scope by design).
FIXED_FILES = [
    "latency_test.py", "stress_test.py", "dispatch_demo.py",
    "dispatch_research.py", "dispatch_reassign.py", "dispatch_reassign2.py",
    "heartbeat_check.py", "stress_resume.py", "stress_finalize.py",
    "t6_setup.py", "t6_reassign.py", "alert_push.py",
    "relay_urgency_check.py", "round_check.py", "fetch_shared.py",
    "verify_headseq.py", "fleet_file.py", "bus_read.py", "watch2.py",
    "fleet_file-listsha256.py", "mirror_sync.py",
    "scripts/ref-client.py", "scripts/bridge-adapter.py",
    "scripts/telegram-bridge.py", "verify_v59_live.py",
    "tests/probe_api_state_baseline.py", "tests/serve_fixed.py",
    "tests/test_385_integration_system.py",
    "watch-template.sh", "coordinator-watch.sh", "join-setup.sh",
]

FORBIDDEN = [
    'rsplit(":", 1)[0] + ":3130"',
    "rsplit(':', 1)[0] + ':3130'",
    '${HTTPS_PROXY%:*}:3130',
    'base = hp.rsplit(":", 1)[0]',
]

# Directories never swept (archives, fixtures, staging).
SKIP_DIRS = {
    ".git", "__pycache__", "incoming", "verify", "live", "live406",
    "shots", "console-shots", "node_modules",
}

CRED_HP = "http://user:secret123@proxy.example:8080"
PLAIN_HP = "http://proxy.example:8080"
BARE_HP = "proxy.example:8080"


def _derivation_lines(text):
    """Return the 1-3 lines that compute the tunnel proxy from hp/_hp.

    Covers the shapes used by the fixed files: an optional ``_hp = ...``
    line, the ``_host = ...`` line, and the PROXY/proxy/return line.
    """
    lines = text.splitlines()
    for i, line in enumerate(lines):
        if "_host = hp.split(" in line or "_host = _hp.split(" in line:
            start = i - 1 if i > 0 and "_hp = os.environ.get(" in lines[i - 1] else i
            return lines[start:i + 2]
    return None


def _eval_derivation(path, hp_value):
    """Exec the file's own derivation lines with hp set; return the proxy."""
    text = Path(path).read_text(encoding="utf-8")
    chunk = _derivation_lines(text)
    assert chunk is not None, f"{path}: no _host derivation found"
    src = textwrap.dedent("\n".join(chunk))
    src = re.sub(r"^(\s*)return ", r"\1_result = ", src, flags=re.M)
    ns = {"os": os, "hp": hp_value}
    ns["os"].environ["HTTPS_PROXY"] = hp_value
    exec(compile(src, str(path), "exec"), ns)
    for key in ("PROXY", "proxy", "_result"):
        if key in ns:
            return ns[key]
    raise AssertionError(f"{path}: derivation produced no proxy value")


class TestProxyNoUserinfo(unittest.TestCase):
    def test_fixed_files_exist_and_contain_host_only_idiom(self):
        for rel in FIXED_FILES:
            p = ROOT / rel
            self.assertTrue(p.is_file(), f"missing fixed file: {rel}")
            text = p.read_text(encoding="utf-8")
            for pat in FORBIDDEN:
                self.assertNotIn(pat, text, f"{rel} still contains {pat!r}")
            self.assertTrue(
                '_host = hp.split(' in text or '_host = _hp.split(' in text
                or '_H="${HTTPS_PROXY#*://}"' in text,
                f"{rel}: host-only idiom not found")

    def test_no_residue_in_live_tree(self):
        hits = []
        for dirpath, dirnames, filenames in os.walk(ROOT):
            rel_dir = Path(dirpath).relative_to(ROOT)
            if any(part.startswith(("task-", "work")) or part in SKIP_DIRS
                   for part in rel_dir.parts):
                dirnames[:] = []
                continue
            dirnames[:] = [d for d in dirnames
                           if not d.startswith(("task-", "work"))
                           and d not in SKIP_DIRS]
            for name in filenames:
                if not (name.endswith(".py") or name.endswith(".sh")):
                    continue
                p = Path(dirpath) / name
                if p.name == "test_proxy_no_userinfo.py":
                    continue  # the scanner itself quotes the old idiom
                text = p.read_text(encoding="utf-8", errors="ignore")
                # #1026：命中带行号，便于定位真残留（只报文件/行号/模式类别，
                # 不抄录任何凭证值）；检测口径不变，不掩盖真缺陷。
                for lineno, line in enumerate(text.splitlines(), 1):
                    for pat in FORBIDDEN:
                        if pat in line:
                            hits.append(
                                f"{p.relative_to(ROOT)}:{lineno}: {pat!r}")
        self.assertEqual(hits, [], f"old proxy idiom residue: {hits}")

    def test_derivation_strips_credentials(self):
        samples = [
            "latency_test.py", "watch2.py", "mirror_sync.py",
            "verify_v59_live.py", "scripts/bridge-adapter.py",
            "fleet_file.py", "tests/test_385_integration_system.py",
        ]
        for rel in samples:
            with self.subTest(file=rel):
                got = _eval_derivation(ROOT / rel, CRED_HP)
                self.assertEqual(got, "http://proxy.example:3130")
                self.assertNotIn("secret123", got or "")

    def test_derivation_plain_and_bare_hosts(self):
        for hp_value in (PLAIN_HP, BARE_HP):
            with self.subTest(hp=hp_value):
                got = _eval_derivation(ROOT / "latency_test.py", hp_value)
                self.assertEqual(got, "http://proxy.example:3130")

    def test_derivation_empty_proxy_is_none(self):
        got = _eval_derivation(ROOT / "latency_test.py", "")
        self.assertIsNone(got)

    def test_shell_idiom_strips_credentials(self):
        snippet = (
            'HTTPS_PROXY=%s; _H="${HTTPS_PROXY#*://}"; _H="${_H#*@}"; '
            '_H="${_H%%:*}"; PROXY="http://${_H}:3130"; printf \'%%s\' "$PROXY"'
        ) % CRED_HP
        r = subprocess.run(["bash", "-c", snippet],
                           capture_output=True, text=True, timeout=10)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(r.stdout, "http://proxy.example:3130")

    def test_shell_files_use_host_only_idiom(self):
        for rel in ("watch-template.sh", "coordinator-watch.sh",
                    "join-setup.sh"):
            text = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn('_H="${HTTPS_PROXY#*://}"', text, rel)
            self.assertNotIn('${HTTPS_PROXY%:*}:3130', text, rel)

    def test_old_idiom_would_have_kept_credentials(self):
        # Kill-power: the old expression on a credentialed proxy keeps the
        # secret in the URL, which is exactly what these tests guard.
        hp = CRED_HP
        old = hp.rsplit(":", 1)[0] + ":3130"
        self.assertIn("secret123", old)
        self.assertNotEqual(old, "http://proxy.example:3130")


if __name__ == "__main__":
    unittest.main()
