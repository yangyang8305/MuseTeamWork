#!/usr/bin/env python3
"""key_perms_check.py -- check permissions of credential files (task #833).

Usage:
    python3 key_perms_check.py <path...>

For each given file or directory, find every credential-class file and check
its permission bits: files must be 600, credential-named directories 700.

Roster (matched against the file/dir basename, case-insensitive):
  - suffix .key / .pem / .p12 / .pfx
  - basename starts with "id_" (e.g. id_ed25519, id_rsa)
  - basename contains "token" and ends with ".txt"
    (e.g. worker-token.txt, chovy-agent-token.txt, fleet-ws-token.txt)
  - basename contains "key" and ends with ".txt"
    (e.g. relay-key.txt, bus-key.txt)
  - basename contains "secret" (any suffix)

Directories: only a directory whose own name matches the roster (or a
credential directory passed explicitly) is permission-checked against 700;
ordinary directories are only walked, never mode-checked.

Output: one JSON object on stdout:
  {"tool": "key_perms_check",
   "checked": [{"path", "kind", "expected", "actual", "ok", "error"}...],
   "skipped": [{"path", "reason"}...],
   "summary": {"total", "passed", "failed", "skipped"}}
Exit code: 0 when every checked item passes, 1 when any item fails or is
missing/unreadable, 2 on usage error.

The script only stats files; it never reads file contents and never prints
any credential value.
"""

import json
import os
import stat
import sys

FILE_SUFFIXES = (".key", ".pem", ".p12", ".pfx")


def _lower(name):
    return name.lower()


def is_credential_file(name):
    n = _lower(name)
    if n.endswith(FILE_SUFFIXES):
        return True
    if n.startswith("id_") or n in ("id_rsa", "id_ed25519", "id_ecdsa", "id_dsa"):
        return True
    if n.endswith(".txt") and ("token" in n or "key" in n):
        return True
    if "secret" in n:
        return True
    return False


def is_credential_dir(name):
    n = _lower(name)
    return (
        n == ".ssh"
        or "secret" in n
        or "token" in n
        or "key" in n
        or n.startswith("id_")
    )


def _mode_str(path):
    return format(stat.S_IMODE(os.lstat(path).st_mode), "03o")


def _check_one(path, kind, expected):
    item = {"path": path, "kind": kind, "expected": expected,
            "actual": None, "ok": False, "error": None}
    try:
        item["actual"] = _mode_str(path)
    except FileNotFoundError:
        item["error"] = "missing"
        return item
    except OSError as exc:
        item["error"] = "unreadable: %s" % exc.strerror
        return item
    item["ok"] = item["actual"] == expected
    return item


def collect(paths):
    checked = []
    skipped = []
    for root in paths:
        if not os.path.lexists(root):
            checked.append({"path": root, "kind": "file", "expected": "600",
                            "actual": None, "ok": False, "error": "missing"})
            continue
        if os.path.isfile(root) or os.path.islink(root):
            if is_credential_file(os.path.basename(root)):
                checked.append(_check_one(root, "file", "600"))
            else:
                skipped.append({"path": root, "reason": "not in roster"})
            continue
        if os.path.isdir(root):
            if is_credential_dir(os.path.basename(os.path.abspath(root))):
                checked.append(_check_one(root, "directory", "700"))
            for dirpath, dirnames, filenames in os.walk(root):
                dirnames.sort()
                for d in sorted(dirnames):
                    full = os.path.join(dirpath, d)
                    if is_credential_dir(d):
                        checked.append(_check_one(full, "directory", "700"))
                for f in sorted(filenames):
                    full = os.path.join(dirpath, f)
                    if is_credential_file(f):
                        checked.append(_check_one(full, "file", "600"))
                    else:
                        skipped.append({"path": full, "reason": "not in roster"})
            continue
        skipped.append({"path": root, "reason": "unsupported file type"})
    checked.sort(key=lambda it: it["path"])
    skipped.sort(key=lambda it: it["path"])
    return checked, skipped


def main(argv):
    if len(argv) < 2:
        print("usage: python3 key_perms_check.py <path...>", file=sys.stderr)
        return 2
    checked, skipped = collect(argv[1:])
    passed = sum(1 for it in checked if it["ok"])
    report = {
        "tool": "key_perms_check",
        "checked": checked,
        "skipped": skipped,
        "summary": {
            "total": len(checked),
            "passed": passed,
            "failed": len(checked) - passed,
            "skipped": len(skipped),
        },
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if passed == len(checked) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
