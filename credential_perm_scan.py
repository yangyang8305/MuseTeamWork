#!/usr/bin/env python3
"""Read-only permission scan for local credential-like files.

Scans one or more directories for files whose names match
``*token*.txt``, ``*key*.txt`` or ``*secret*`` (case-insensitive) and
lists those whose permission bits are wider than 0600, i.e. any bit
outside ``0o600`` is set (group/other access, or execute bits).

Code files (``.py``/``.mjs``/``.js``/``.sh`` and other source
extensions) whose names happen to match -- e.g. a scanner script named
``git_tracked_secret_scan.py`` -- are NOT credential hits: they are
listed separately in a ``code`` category (only when wider than 0600)
and never trigger ``--fail-on-hit``.  Credential-like files
(``.txt``/``.json``/no extension, etc.) keep the original rule.

Only ``os.stat`` metadata (mode and size) is inspected. File contents
are never opened, read or printed.

Usage:
    credential_perm_scan.py [DIR ...] [--recursive] [--json]
                            [--fail-on-hit]

Exit codes:
    0  scan completed (no hits, or hits without --fail-on-hit)
    2  bad directory argument (missing or not a directory)
    3  hits found and --fail-on-hit was given
"""
import argparse
import fnmatch
import json
import os
import stat
import sys

PATTERNS = ("*token*.txt", "*key*.txt", "*secret*")
ALLOWED_BITS = 0o600
CODE_EXTENSIONS = frozenset({
    ".py", ".mjs", ".js", ".cjs", ".ts", ".tsx", ".jsx", ".sh",
    ".bash", ".zsh", ".fish", ".ps1", ".bat", ".cmd", ".rb", ".pl",
    ".php", ".go", ".rs", ".java", ".c", ".h", ".cpp", ".hpp", ".cs",
    ".swift", ".kt", ".scala", ".lua", ".r",
})


def is_code_file(name):
    return os.path.splitext(name)[1].lower() in CODE_EXTENSIONS


def matches(name):
    lower = name.lower()
    return any(fnmatch.fnmatch(lower, pattern) for pattern in PATTERNS)


def iter_candidates(directory, recursive):
    if recursive:
        for root, _dirs, files in os.walk(directory):
            for name in files:
                if matches(name):
                    yield os.path.join(root, name)
    else:
        with os.scandir(directory) as entries:
            for entry in entries:
                if matches(entry.name):
                    yield entry.path


def scan(directories, recursive):
    hits = []
    code_files = []
    scanned = 0
    code_scanned = 0
    for directory in directories:
        for path in sorted(iter_candidates(directory, recursive)):
            try:
                info = os.stat(path)
            except OSError:
                continue
            if not stat.S_ISREG(info.st_mode):
                continue
            mode = stat.S_IMODE(info.st_mode)
            if is_code_file(os.path.basename(path)):
                code_scanned += 1
                if mode & ~ALLOWED_BITS:
                    code_files.append({
                        "path": path,
                        "mode": format(mode, "04o"),
                        "size": info.st_size,
                        "category": "code",
                    })
                continue
            scanned += 1
            if mode & ~ALLOWED_BITS:
                hits.append({
                    "path": path,
                    "mode": format(mode, "04o"),
                    "size": info.st_size,
                    "category": "credential",
                })
    hits.sort(key=lambda hit: hit["path"])
    code_files.sort(key=lambda entry: entry["path"])
    return scanned, hits, code_scanned, code_files


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="List credential-like files with permissions wider than 0600 "
                    "(stat only; contents are never read).")
    parser.add_argument("dirs", nargs="*", default=["."],
                        help="directories to scan (default: current directory)")
    parser.add_argument("--recursive", action="store_true",
                        help="recurse into subdirectories")
    parser.add_argument("--json", action="store_true",
                        help="emit JSON instead of text lines")
    parser.add_argument("--fail-on-hit", action="store_true",
                        help="exit 3 when any hit is found")
    args = parser.parse_args(argv)

    for directory in args.dirs:
        if not os.path.isdir(directory):
            print("error: not a directory: %s" % directory, file=sys.stderr)
            return 2

    scanned, hits, code_scanned, code_files = scan(args.dirs, args.recursive)

    if args.json:
        print(json.dumps({
            "dirs": args.dirs,
            "recursive": args.recursive,
            "scanned": scanned,
            "hit_count": len(hits),
            "hits": hits,
            "code_scanned": code_scanned,
            "code_count": len(code_files),
            "code_files": code_files,
        }, ensure_ascii=False, indent=2))
    else:
        for hit in hits:
            print("%s %d %s" % (hit["mode"], hit["size"], hit["path"]))
        for entry in code_files:
            print("code %s %d %s (excluded, not a credential hit)"
                  % (entry["mode"], entry["size"], entry["path"]))
        print("scanned %d credential-like file(s), %d hit(s) wider than 0600"
              "; %d code file(s) excluded (%d wider than 0600)"
              % (scanned, len(hits), code_scanned, len(code_files)))

    if hits and args.fail_on_hit:
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
