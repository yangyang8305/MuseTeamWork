#!/usr/bin/env python3
"""Read-only evidence-checkbox checker for a deliveries/ directory.

Usage:
    deliveries_evidence_check.py [--dir <directory>] [--json] [--fail-on-gap]

Default directory: deliveries/ next to this script. Scans the top-level
*.md files in that directory (non-recursive), parses checkbox lines
("- [ ]", "- [x]", "- [X]"; leading indentation allowed), and reports
per-file total/checked/unchecked counts plus every unchecked item
(file, line number, first 80 characters of the item text). Files with
no checkboxes are counted separately and are not an error.

Exit codes: 0 ok; 1 directory missing/unreadable (or a file unreadable);
2 argument error; 3 unchecked items exist and --fail-on-gap was given.
Read-only: never modifies any file. Stdlib only.
"""
import json
import os
import re
import sys

CHECKBOX_RE = re.compile(r"^\s*-\s+\[( |x|X)\]\s?(.*)$")
USAGE = "usage: deliveries_evidence_check.py [--dir <directory>] [--json] [--fail-on-gap]"


def parse_args(argv):
    """Return (directory_or_None, as_json, fail_on_gap) or raise ValueError."""
    directory = None
    as_json = False
    fail_on_gap = False
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg == "--dir":
            if i + 1 >= len(argv):
                raise ValueError("--dir requires a directory argument")
            directory = argv[i + 1]
            i += 2
        elif arg.startswith("--dir="):
            directory = arg[len("--dir="):]
            if not directory:
                raise ValueError("--dir requires a directory argument")
            i += 1
        elif arg == "--json":
            as_json = True
            i += 1
        elif arg == "--fail-on-gap":
            fail_on_gap = True
            i += 1
        elif arg in ("-h", "--help"):
            print(USAGE)
            raise SystemExit(0)
        else:
            raise ValueError(f"unknown argument: {arg}")
    return directory, as_json, fail_on_gap


def scan(directory):
    """Scan directory; return result dict. Raise OSError with a message."""
    if not os.path.isdir(directory):
        raise OSError(f"directory does not exist or is not a directory: {directory}")
    try:
        names = sorted(os.listdir(directory))
    except OSError as exc:
        raise OSError(f"cannot list directory {directory}: {exc}") from exc

    files = []
    no_checkbox_files = []
    unchecked_items = []
    for name in names:
        path = os.path.join(directory, name)
        if not name.lower().endswith(".md") or not os.path.isfile(path):
            continue
        try:
            with open(path, "r", encoding="utf-8", errors="replace") as fh:
                lines = fh.read().splitlines()
        except OSError as exc:
            raise OSError(f"cannot read file {path}: {exc}") from exc
        total = checked = 0
        file_unchecked = []
        for lineno, line in enumerate(lines, start=1):
            m = CHECKBOX_RE.match(line)
            if not m:
                continue
            total += 1
            if m.group(1) in ("x", "X"):
                checked += 1
            else:
                item = {"file": name, "line": lineno,
                        "summary": m.group(2).strip()[:80]}
                file_unchecked.append(item)
                unchecked_items.append(item)
        if total == 0:
            no_checkbox_files.append(name)
        files.append({
            "file": name,
            "total": total,
            "checked": checked,
            "unchecked": total - checked,
            "unchecked_items": file_unchecked,
        })

    totals = {
        "files": len(files),
        "files_with_checkboxes": len(files) - len(no_checkbox_files),
        "files_without_checkboxes": len(no_checkbox_files),
        "total": sum(f["total"] for f in files),
        "checked": sum(f["checked"] for f in files),
        "unchecked": sum(f["unchecked"] for f in files),
    }
    return {
        "dir": directory,
        "files": files,
        "no_checkbox_files": no_checkbox_files,
        "unchecked_items": unchecked_items,
        "totals": totals,
    }


def print_text(result):
    t = result["totals"]
    print(f"dir: {result['dir']}")
    for f in result["files"]:
        print(f"{f['file']}: total={f['total']} checked={f['checked']} "
              f"unchecked={f['unchecked']}")
    print(f"files={t['files']} files_with_checkboxes={t['files_with_checkboxes']} "
          f"files_without_checkboxes={t['files_without_checkboxes']}")
    if result["no_checkbox_files"]:
        print("no_checkbox_files: " + ", ".join(result["no_checkbox_files"]))
    print(f"total={t['total']} checked={t['checked']} unchecked={t['unchecked']}")
    if result["unchecked_items"]:
        print("unchecked_items:")
        for item in result["unchecked_items"]:
            print(f"  {item['file']}:{item['line']}: {item['summary']}")


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    try:
        directory, as_json, fail_on_gap = parse_args(argv)
    except ValueError as exc:
        print(f"error: {exc}\n{USAGE}", file=sys.stderr)
        return 2
    if directory is None:
        directory = os.path.join(
            os.path.dirname(os.path.abspath(__file__)), "deliveries")
    try:
        result = scan(directory)
    except OSError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    if as_json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print_text(result)
    if fail_on_gap and result["totals"]["unchecked"] > 0:
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
