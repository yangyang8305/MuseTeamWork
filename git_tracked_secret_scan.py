#!/usr/bin/env python3
"""Scan Git-tracked files for secret-like filenames and content patterns.

Only the Python standard library is used.  Hits are reported as path,
category, line number, matched length and the first 8 hex chars of the
matched string's sha256 -- the matched text itself is never printed,
including in error messages.

Exit codes: 0 = no unallowlisted hits, 10 = hits found,
1 = usage error, 2 = git failure / not a repository.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys

# Allowlist: tracked path (POSIX, repo-relative) -> reason string.
# Allowlisted hits are counted separately as "allowed" and do not fail
# the scan.  Intentionally empty: real hits in a real repository are
# reported as-is for the coordinator to adjudicate, not pre-silenced.
ALLOWLIST = {
    # 2026-12-12 总管真仓库实跑（tracked=1295）后逐件核实：以下均为
    # 测试夹具假值（EXAMPLE/FAKE/TEST 字样）或文件名含词的测试脚本，
    # 无真实密钥。新增白名单须同样逐件核实并写理由。
    "tests/test_bus_credential_fallback_830.py": "文件名含 credential 的测试脚本",
    "tests/test_fleet_ws_scan.mjs": "密钥扫描测试的假密钥夹具",
    "tests/test_ws_file_secret_fallback.py": "文件名含 secret 的测试脚本",
    "work-711-714/task-714/README-714.md": "历史任务说明含假密钥示例",
    "work-711-714/task-714/tests/test_fleet_ws_scan.mjs": "历史副本，假密钥夹具",
}

# Any path segment containing one of these words (case-insensitive)
# marks the file as secret-like by name.
FILENAME_WORDS = ("token", "secret", "credential", "password")
FILENAME_SUFFIXES = (".pem", ".key")
FILENAME_EXACT = ("id_rsa", "id_ed25519", ".env")
# .env.example / .env.sample / .env.template are placeholder templates,
# not real secrets; reporting them would train people to ignore the
# scanner.  Their *contents* are still scanned, so a real key pasted
# into an example file is still caught by the content patterns below.
ENV_EXAMPLE_MARKERS = ("example", "sample", "template")

BINARY_EXTENSIONS = {
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".tiff",
    ".pdf", ".zip", ".gz", ".tgz", ".bz2", ".xz", ".7z", ".rar",
    ".exe", ".dll", ".so", ".dylib", ".o", ".a", ".class", ".pyc",
    ".woff", ".woff2", ".ttf", ".otf", ".eot",
    ".mp3", ".mp4", ".mov", ".avi", ".wav", ".ogg", ".webm",
    ".db", ".sqlite", ".sqlite3", ".bin", ".dat", ".pkl", ".pickle",
}

CONTENT_PATTERNS = [
    ("aws_access_key", re.compile(r"AKIA[0-9A-Z]{16}")),
    ("private_key_header",
     re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----")),
    ("github_token", re.compile(r"ghp_[A-Za-z0-9]{20,}")),
    ("github_pat", re.compile(r"github_pat_[A-Za-z0-9_]*")),
    ("slack_token", re.compile(r"xox[baprs]-[A-Za-z0-9-]*")),
    ("bearer_token",
     re.compile(r"Bearer\s+[A-Za-z0-9._~+/=-]{20,}")),
]


class _Parser(argparse.ArgumentParser):
    def error(self, message):
        # Usage errors exit 1 (argparse defaults to 2, which here
        # means git failure).  The message names flags, never secrets.
        self.print_usage(sys.stderr)
        self.exit(1, "%s: error: %s\n" % (self.prog, message))


def _hit(path, category, line, matched):
    return {
        "path": path,
        "category": category,
        "line": line,
        "length": len(matched),
        "sha256_8": hashlib.sha256(matched.encode("utf-8")).hexdigest()[:8],
    }


def filename_hits(path):
    """Secret-like filename hits for one repo-relative POSIX path."""
    hits = []
    segments = [s for s in path.split("/") if s not in ("", ".")]
    if not segments:
        return hits
    name = segments[-1]
    lower_name = name.lower()
    is_env_example = (
        lower_name.startswith(".env.")
        and any(m in lower_name for m in ENV_EXAMPLE_MARKERS)
    )
    if not is_env_example:
        for segment in segments:
            lower = segment.lower()
            for word in FILENAME_WORDS:
                if word in lower:
                    hits.append(_hit(path, "filename:" + word, None, segment))
                    break
        if lower_name.endswith(FILENAME_SUFFIXES):
            hits.append(_hit(path, "filename:suffix", None, name))
        if lower_name in FILENAME_EXACT:
            hits.append(_hit(path, "filename:exact", None, name))
    return hits


def content_hits(path, text):
    hits = []
    for lineno, line in enumerate(text.splitlines(), 1):
        for category, pattern in CONTENT_PATTERNS:
            for match in pattern.finditer(line):
                hits.append(_hit(path, "content:" + category,
                                 lineno, match.group(0)))
    return hits


def is_binary(path, data):
    ext = os.path.splitext(path)[1].lower()
    if ext in BINARY_EXTENSIONS:
        return True
    return b"\x00" in data[:8192]


def list_tracked(repo):
    """Return tracked paths, or None on git failure / non-repository."""
    try:
        proc = subprocess.run(
            ["git", "-C", repo, "ls-files", "-z"],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
    except (OSError, subprocess.SubprocessError):
        return None
    if proc.returncode != 0:
        return None
    raw = proc.stdout.decode("utf-8", "surrogateescape")
    return [p for p in raw.split("\x00") if p]


def scan(repo):
    """Scan repo; return (result_dict, exit_code)."""
    tracked = list_tracked(repo)
    if tracked is None:
        return None, 2
    hits, allowed = [], []
    scanned = skipped_binary = skipped_missing = 0
    for path in tracked:
        found = filename_hits(path)
        full = os.path.join(repo, path)
        try:
            with open(full, "rb") as fh:
                data = fh.read()
        except OSError:
            skipped_missing += 1
            data = None
        if data is not None:
            if is_binary(path, data):
                skipped_binary += 1
            else:
                scanned += 1
                text = data.decode("utf-8", "replace")
                found.extend(content_hits(path, text))
        if path in ALLOWLIST:
            allowed.extend(found)
        else:
            hits.extend(found)
    result = {
        "repo": repo,
        "tracked": len(tracked),
        "scanned": scanned,
        "skipped_binary": skipped_binary,
        "skipped_missing": skipped_missing,
        "hit_count": len(hits),
        "allowed_count": len(allowed),
        "hits": hits,
        "allowed": allowed,
    }
    return result, (10 if hits else 0)


def main(argv=None):
    parser = _Parser(
        description="Scan Git-tracked files for secret-like names/content. "
                    "Matched text is never printed.")
    parser.add_argument("--repo", default=".",
                        help="repository path (default: current directory)")
    parser.add_argument("--json", action="store_true",
                        help="emit machine-readable JSON")
    args = parser.parse_args(argv)

    result, code = scan(args.repo)
    if result is None:
        print("error: git ls-files failed (not a repository?): %s"
              % args.repo, file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        for hit in result["hits"]:
            line = hit["line"] if hit["line"] is not None else "-"
            print("%s:%s %s len=%d sha256_8=%s" % (
                hit["path"], line, hit["category"],
                hit["length"], hit["sha256_8"]))
        print("tracked=%d scanned=%d skipped_binary=%d "
              "skipped_missing=%d hits=%d allowed=%d" % (
                  result["tracked"], result["scanned"],
                  result["skipped_binary"], result["skipped_missing"],
                  result["hit_count"], result["allowed_count"]))
    return code


if __name__ == "__main__":
    sys.exit(main())
