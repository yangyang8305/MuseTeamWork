#!/usr/bin/env python3
"""Read-only permission scan for local credential-like files.

Scans one or more directories for files whose names match
``*token*.txt``, ``*key*.txt`` or ``*secret*`` (case-insensitive) and
lists those whose permission bits are wider than 0600, i.e. any bit
outside ``0o600`` is set (group/other access, or execute bits).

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
    scanned = 0
    for directory in directories:
        for path in sorted(iter_candidates(directory, recursive)):
            try:
                info = os.stat(path)
            except OSError:
                continue
            if not stat.S_ISREG(info.st_mode):
                continue
            scanned += 1
            mode = stat.S_IMODE(info.st_mode)
            if mode & ~ALLOWED_BITS:
                hits.append({
                    "path": path,
                    "mode": format(mode, "04o"),
                    "size": info.st_size,
                })
    hits.sort(key=lambda hit: hit["path"])
    return scanned, hits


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

    scanned, hits = scan(args.dirs, args.recursive)

    if args.json:
        print(json.dumps({
            "dirs": args.dirs,
            "recursive": args.recursive,
            "scanned": scanned,
            "hit_count": len(hits),
            "hits": hits,
        }, ensure_ascii=False, indent=2))
    else:
        for hit in hits:
            print("%s %d %s" % (hit["mode"], hit["size"], hit["path"]))
        print("scanned %d credential-like file(s), %d hit(s) wider than 0600"
              % (scanned, len(hits)))

    if hits and args.fail_on_hit:
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
