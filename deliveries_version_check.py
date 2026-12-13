#!/usr/bin/env python3
"""Read-only version-sequence check for a deliveries/ directory (#1082).

Scans one directory (non-recursive) for canonical version files named
``v<digits>.md`` and reports the minimum / maximum version, the number
of version files, any missing version numbers between min and max,
duplicate version numbers (e.g. ``v1.md`` and ``v01.md``), and the
non-canonical ``.md`` files in the same directory (listed separately;
they never count as missing versions).  Non-``.md`` files and
subdirectories are ignored.  Nothing is created, modified or deleted.

Usage:
    python3 deliveries_version_check.py [--dir <dir>] [--json]

``--dir`` defaults to ``deliveries`` (relative to the current working
directory).  Exit codes: 0 = no missing versions, 1 = missing versions
found, 2 = directory missing / not a directory, or no ``v<digits>.md``
files in it (also argparse usage errors).
"""
import argparse
import json
import os
import re
import sys
from collections import Counter

VERSION_RE = re.compile(r"^v(\d+)\.md$")


def scan(directory):
    """Return (result_dict, exit_code).  Read-only."""
    result = {
        "dir": directory,
        "file_count": 0,
        "min_version": None,
        "max_version": None,
        "versions": [],
        "missing": [],
        "duplicates": [],
        "noncanonical": [],
        "error": None,
    }
    if not os.path.isdir(directory):
        result["error"] = "directory does not exist or is not a directory: %s" % directory
        return result, 2
    try:
        names = os.listdir(directory)
    except OSError as exc:
        result["error"] = "cannot list directory %s: %s" % (directory, exc)
        return result, 2

    versions = []
    noncanonical = []
    for name in names:
        if not os.path.isfile(os.path.join(directory, name)):
            continue
        match = VERSION_RE.match(name)
        if match:
            versions.append(int(match.group(1)))
        elif name.lower().endswith(".md"):
            noncanonical.append(name)

    result["file_count"] = len(versions)
    result["noncanonical"] = sorted(noncanonical)
    if not versions:
        result["error"] = "no v<digits>.md files in directory: %s" % directory
        return result, 2

    counts = Counter(versions)
    unique = sorted(counts)
    result["versions"] = unique
    result["min_version"] = unique[0]
    result["max_version"] = unique[-1]
    result["duplicates"] = [v for v in unique if counts[v] > 1]
    present = set(unique)
    result["missing"] = [v for v in range(unique[0], unique[-1] + 1)
                         if v not in present]
    return result, (1 if result["missing"] else 0)


def format_list(values):
    return ", ".join(str(v) for v in values) if values else "(none)"


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Read-only v<digits>.md sequence check for a deliveries directory.")
    parser.add_argument("--dir", default="deliveries",
                        help="directory to scan (default: deliveries)")
    parser.add_argument("--json", action="store_true",
                        help="emit machine-readable JSON")
    args = parser.parse_args(argv)

    result, code = scan(args.dir)
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True))
    else:
        print("dir: %s" % result["dir"])
        print("file_count: %d" % result["file_count"])
        print("min_version: %s" % result["min_version"])
        print("max_version: %s" % result["max_version"])
        print("missing: %s" % format_list(result["missing"]))
        print("duplicates: %s" % format_list(result["duplicates"]))
        print("noncanonical: %s" % format_list(result["noncanonical"]))
        if result["error"]:
            print("error: %s" % result["error"], file=sys.stderr)
    return code


if __name__ == "__main__":
    sys.exit(main())
