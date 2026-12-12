#!/usr/bin/env python3
"""suite_red_batches.py — read-only: batch red (failed) test files from a suite log / run-summary.

Reads failed_tests from a JSON run-summary ({"failed_tests": [...]}) or a plain
suite log (one entry per line / paths embedded in lines), extracts tests/ file
paths (absolute paths normalised to repo-relative), de-duplicates preserving
first-appearance order, excludes in-flight / already-fixed batch files
(--exclude repeatable and/or --exclude-file), and prints the next batch
(default 6) plus the remaining total. Non-file entries (bare case names) are
counted separately and never mixed into a batch.

Read-only: never modifies the input, never dispatches work.
Usage:
  python3 suite_red_batches.py <input|-> [--exclude PATH]... [--exclude-file FILE]
                               [--batch-size N] [--json]
"""
import argparse
import json
import re
import sys

# A tests/ file path inside an entry. Stops at whitespace, quotes, brackets,
# or a :: / :line suffix.
_PATH_RE = re.compile(r"(tests/[^\s'\"\)\],*?]+?\.(?:mjs|cjs|js|py|ts|tsx))(?=$|[\s'\"\)\],:]|::)")


def normalise_path(raw):
    """Normalise a path-ish string to repo-relative tests/... form, or None."""
    if not raw:
        return None
    s = str(raw).strip().strip("'\"")
    m = _PATH_RE.search(s.replace("\\", "/"))
    if m:
        return m.group(1)
    # Bare relative path without recognised extension handling above.
    s2 = s.replace("\\", "/")
    if s2.startswith("./"):
        s2 = s2[2:]
    if s2.startswith("tests/") and " " not in s2 and "*" not in s2 and "?" not in s2:
        return s2.split("::")[0].split(":")[0]
    return None


def extract_entries(text):
    """Return the raw failed-test entries from JSON or plain-log text."""
    text = text.strip()
    if not text:
        return []
    # JSON run-summary / bare list.
    try:
        data = json.loads(text)
    except (ValueError, TypeError):
        data = None
    if isinstance(data, dict):
        for key in ("failed_tests", "failedTests", "failures", "failed"):
            if isinstance(data.get(key), list):
                return [str(x) for x in data[key]]
        return []
    if isinstance(data, list):
        return [str(x) for x in data]
    # Plain log: if it embeds a failed_tests JSON array, prefer that.
    m = re.search(r'"failed_tests"\s*:\s*(\[.*?\])', text, re.S)
    if m:
        try:
            arr = json.loads(m.group(1))
            if isinstance(arr, list):
                return [str(x) for x in arr]
        except ValueError:
            pass
    # Otherwise one entry per non-empty line.
    return [ln.strip() for ln in text.splitlines() if ln.strip()]


def classify(entries):
    """Split entries into (deduped file paths in order, non-file entries)."""
    files, seen, non_files = [], set(), []
    for entry in entries:
        path = normalise_path(entry)
        if path is None:
            non_files.append(entry)
        elif path not in seen:
            seen.add(path)
            files.append(path)
    return files, non_files


def load_excludes(exclude_args, exclude_file):
    excluded = []
    for raw in exclude_args or []:
        p = normalise_path(raw) or str(raw).strip()
        if p:
            excluded.append(p)
    if exclude_file:
        with open(exclude_file, "r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#"):
                    continue
                p = normalise_path(line) or line
                excluded.append(p)
    # De-duplicate, keep order.
    seen, out = set(), []
    for p in excluded:
        if p not in seen:
            seen.add(p)
            out.append(p)
    return out


def compute(entries, excludes, batch_size=6):
    files, non_files = classify(entries)
    exclude_set = set(excludes)
    remaining = [f for f in files if f not in exclude_set]
    excluded_present = [f for f in files if f in exclude_set]
    return {
        "total_entries": len(entries),
        "unique_files": len(files),
        "non_file_count": len(non_files),
        "non_file_entries": non_files,
        "excluded_count": len(excluded_present),
        "excluded_files": excluded_present,
        "remaining_total": len(remaining),
        "batch_size": batch_size,
        "next_batch": remaining[:batch_size],
        "remaining_after_batch": max(0, len(remaining) - batch_size),
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("input", help="suite log / run-summary JSON path, or - for stdin")
    ap.add_argument("--exclude", action="append", default=[],
                    help="in-flight/fixed test file to exclude (repeatable)")
    ap.add_argument("--exclude-file", default=None,
                    help="file with one excluded test path per line (# comments ok)")
    ap.add_argument("--batch-size", type=int, default=6)
    ap.add_argument("--json", action="store_true", help="emit JSON instead of text")
    args = ap.parse_args(argv)
    if args.batch_size < 1:
        ap.error("--batch-size must be >= 1")
    if args.input == "-":
        text = sys.stdin.read()
    else:
        with open(args.input, "r", encoding="utf-8", errors="replace") as fh:
            text = fh.read()
    result = compute(extract_entries(text),
                     load_excludes(args.exclude, args.exclude_file),
                     args.batch_size)
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(f"unique_files: {result['unique_files']}")
        print(f"non_file_count: {result['non_file_count']}")
        print(f"excluded_count: {result['excluded_count']}")
        print(f"remaining_total: {result['remaining_total']}")
        print(f"next_batch ({len(result['next_batch'])}):")
        for p in result["next_batch"]:
            print(f"  {p}")
        print(f"remaining_after_batch: {result['remaining_after_batch']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
