#!/usr/bin/env python3
"""suite_red_batches.py — read-only: batch red (failed) test files from a suite log / run-summary.

Reads failed_tests from a JSON run-summary ({"failed_tests": [...]}) or a plain
suite log (one entry per line / paths embedded in lines), extracts tests/ file
paths (absolute paths normalised to repo-relative), de-duplicates preserving
first-appearance order, excludes in-flight / already-fixed batch files
(--exclude repeatable and/or --exclude-file), and prints the next batch
(default 6) plus the remaining total. Non-file entries (bare case names) are
counted separately and never mixed into a batch. Glob entries such as
tests/test_*.mjs are likewise excluded from batches and counted separately
(glob_count), never treated as a dispatchable file.

Suite-log summaries (task #1028): a full suite log carries one summary line
per suite leg, `run_tests: {<JSON record>}`, printed after that leg's output,
with failed_tests inside the record. Such lines are recognised and their
failed_tests are fed into the same normalise / dedupe / exclude / batch
pipeline. Which summary lines count as real is the delicate part, because
tests under run echo look-alike lines (small fixture JSON such as
{"failed_tests": ["test_x", "test_y"]}, or even full-shape records with a
fixed sample timestamp). The convention adopted here:

* Tier A (real run_tests.py record shape): the line, after optional leading
  whitespace, starts with `run_tests:` and the remainder parses as one JSON
  object carrying suite (non-empty str), total/passed/failed/skipped
  (ints >= 0), elapsed_seconds (number >= 0), timestamp (parseable ISO 8601)
  and exit_code (int), with self-consistent counts
  (passed + failed + skipped <= total; a non-empty failed_tests requires
  failed > 0; failed_tests, when present, is a list of strings).
  Small fixture JSON without the count/record fields never qualifies.
* Tier B (fallback, only when no tier-A line exists anywhere in the log):
  a `run_tests:` JSON object with a failed_tests list plus total and failed
  ints that are self-consistent (failed <= total, and passed + failed <=
  total when passed is present). This keeps older/trimmed summaries usable
  without letting fixture lines compete with real records.
* Per suite leg, only the LAST qualifying summary is used, not all of them:
  summaries are appended as legs finish and a log may contain a rerun, so
  the last summary per suite is that leg's current state — an earlier red
  that a later summary no longer lists (fixed, or the leg now passes) must
  not be re-dispatched. Different suites each contribute their last
  summary, in the order those summaries appear in the log. A candidate
  whose timestamp is strictly older than the summary already held for the
  same suite is ignored: fixture records echoed by a later leg carry a
  fixed, older sample timestamp, while a genuine rerun is newer (equal
  timestamps: the later line wins). Residual risk, accepted explicitly:
  a fixture that forges a full-shape record with a current-or-newer
  timestamp for a suite whose real summary has already printed cannot be
  distinguished from a rerun by any log-only rule.
* When at least one qualifying summary exists, only its failed_tests are
  used; the rest of the log (FAIL lines, echoed fixtures) is not mined.
  When none exists, the previous plain-log behaviour applies, except that
  `run_tests:` lines are dropped first so a lone fixture line cannot be
  picked up by the embedded-failed_tests fallback.

Read-only: never modifies the input, never dispatches work.
Usage:
  python3 suite_red_batches.py <input|-> [--exclude PATH]... [--exclude-file FILE]
                               [--batch-size N] [--json]
"""
import argparse
import json
import re
import sys
from datetime import datetime

# A tests/ file path inside an entry. Stops at whitespace, quotes, brackets,
# or a :: / :line suffix.
_PATH_RE = re.compile(r"(tests/[^\s'\"\)\],]+?\.(?:mjs|cjs|js|py|ts|tsx))(?=$|[\s'\"\)\],:]|::)")

_RUN_TESTS_PREFIX = "run_tests:"
_COUNT_FIELDS = ("total", "passed", "failed", "skipped")
_GLOB_CHARS = "*?[]"


def normalise_path(raw):
    """Normalise a path-ish string to repo-relative tests/... form, or None."""
    if not raw:
        return None
    s = str(raw).strip().strip("'\"")
    m = _PATH_RE.search(s.replace("\\", "/"))
    if m:
        return m.group(1)
    s2 = s.replace("\\", "/")
    if s2.startswith("./"):
        s2 = s2[2:]
    if s2.startswith("tests/") and " " not in s2:
        return s2.split("::")[0].split(":")[0]
    return None


def is_glob_entry(raw):
    """True for a glob path entry such as tests/test_*.mjs (never a file).

    Single whitespace-free token containing a path separator and a glob
    metacharacter. Bare case names that merely contain '*' or brackets
    (they contain spaces, or no '/') are not glob entries.
    """
    if not raw:
        return False
    s = str(raw).strip().strip("'\"").replace("\\", "/")
    if not s or any(ch.isspace() for ch in s):
        return False
    return "/" in s and any(ch in s for ch in _GLOB_CHARS)


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _parse_timestamp(value):
    """Parse an ISO-8601 timestamp to an aware datetime, or None."""
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    if text.endswith(("Z", "z")):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return None
    return parsed


def _failed_tests_of(record):
    """The record's failed_tests as a list of str, [] if absent, None if bad."""
    if "failed_tests" not in record:
        return []
    value = record["failed_tests"]
    if not isinstance(value, list) or not all(isinstance(x, str) for x in value):
        return None
    return list(value)


def _tier_a_record(record):
    """True if record has the full, self-consistent run_tests.py shape."""
    if not isinstance(record, dict):
        return False
    suite = record.get("suite")
    if not isinstance(suite, str) or not suite.strip():
        return False
    for field in _COUNT_FIELDS:
        if not _is_int(record.get(field)) or record[field] < 0:
            return False
    if record["passed"] + record["failed"] + record["skipped"] > record["total"]:
        return False
    elapsed = record.get("elapsed_seconds")
    if isinstance(elapsed, bool) or not isinstance(elapsed, (int, float)) or elapsed < 0:
        return False
    if _parse_timestamp(record.get("timestamp")) is None:
        return False
    if not _is_int(record.get("exit_code")):
        return False
    failed_tests = _failed_tests_of(record)
    if failed_tests is None:
        return False
    if failed_tests and record["failed"] == 0:
        return False
    return True


def _tier_b_record(record):
    """True for a trimmed summary: failed_tests plus consistent total/failed."""
    if not isinstance(record, dict):
        return False
    failed_tests = _failed_tests_of(record)
    if not failed_tests:
        return False
    total, failed = record.get("total"), record.get("failed")
    if not _is_int(total) or not _is_int(failed) or total < 0 or failed <= 0:
        return False
    if failed > total:
        return False
    passed = record.get("passed")
    if passed is not None:
        if not _is_int(passed) or passed < 0 or passed + failed > total:
            return False
    return True


def summary_entries(text):
    """Entries from qualifying `run_tests:` summary lines, or None if none.

    Returns (entries, suite_names) using the last qualifying summary per
    suite (see module docstring for the convention), or None when the log
    contains no qualifying summary line at all.
    """
    tier_a, tier_b = [], []
    for index, line in enumerate(text.splitlines()):
        stripped = line.lstrip()
        if not stripped.startswith(_RUN_TESTS_PREFIX):
            continue
        payload = stripped[len(_RUN_TESTS_PREFIX):].strip()
        try:
            record = json.loads(payload)
        except ValueError:
            continue
        if _tier_a_record(record):
            tier_a.append((index, record))
        elif _tier_b_record(record):
            tier_b.append((index, record))
    candidates = tier_a if tier_a else tier_b
    if not candidates:
        return None
    # Last summary per suite wins; a strictly older timestamp never
    # replaces the summary already held for that suite (fixture echo).
    held = {}
    for index, record in candidates:
        suite = record.get("suite")
        key = suite.strip() if isinstance(suite, str) and suite.strip() else ""
        stamp = _parse_timestamp(record.get("timestamp"))
        current = held.get(key)
        if current is not None:
            current_stamp = _parse_timestamp(current[1].get("timestamp"))
            if stamp is not None and current_stamp is not None and stamp < current_stamp:
                continue
        held[key] = (index, record)
    chosen = sorted(held.values(), key=lambda item: item[0])
    entries, suites = [], []
    for _index, record in chosen:
        entries.extend(_failed_tests_of(record) or [])
        suite = record.get("suite")
        suites.append(suite.strip() if isinstance(suite, str) and suite.strip() else "")
    return entries, suites


def extract_entries(text):
    """Return the raw failed-test entries from JSON or plain-log text."""
    return extract_entries_with_suites(text)[0]


def extract_entries_with_suites(text):
    """(entries, summary_suites) — suites is [] unless summary lines were used."""
    text = text.strip()
    if not text:
        return [], []
    # JSON run-summary / bare list.
    try:
        data = json.loads(text)
    except (ValueError, TypeError):
        data = None
    if isinstance(data, dict):
        for key in ("failed_tests", "failedTests", "failures", "failed"):
            if isinstance(data.get(key), list):
                return [str(x) for x in data[key]], []
        return [], []
    if isinstance(data, list):
        return [str(x) for x in data], []
    # Suite log: qualifying run_tests: summary lines win over everything else.
    summary = summary_entries(text)
    if summary is not None:
        return summary
    # Plain log: drop run_tests: lines first so fixture echoes cannot be
    # mined, then prefer an embedded failed_tests JSON array if present.
    kept = [ln for ln in text.splitlines()
            if not ln.lstrip().startswith(_RUN_TESTS_PREFIX)]
    body = "\n".join(kept)
    m = re.search(r'"failed_tests"\s*:\s*(\[.*?\])', body, re.S)
    if m:
        try:
            arr = json.loads(m.group(1))
            if isinstance(arr, list):
                return [str(x) for x in arr], []
        except ValueError:
            pass
    # Otherwise one entry per non-empty line.
    return [ln.strip() for ln in kept if ln.strip()], []


def classify(entries):
    """Split entries into (deduped file paths, non-file entries, glob entries)."""
    files, seen, non_files, globs = [], set(), [], []
    for entry in entries:
        if is_glob_entry(entry):
            globs.append(entry)
            continue
        path = normalise_path(entry)
        if path is None:
            non_files.append(entry)
        elif path not in seen:
            seen.add(path)
            files.append(path)
    return files, non_files, globs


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
    seen, out = set(), []
    for p in excluded:
        if p not in seen:
            seen.add(p)
            out.append(p)
    return out


def compute(entries, excludes, batch_size=6, summary_suites=None):
    files, non_files, globs = classify(entries)
    exclude_set = set(excludes)
    remaining = [f for f in files if f not in exclude_set]
    excluded_present = [f for f in files if f in exclude_set]
    return {
        "total_entries": len(entries),
        "unique_files": len(files),
        "non_file_count": len(non_files),
        "non_file_entries": non_files,
        "glob_count": len(globs),
        "glob_entries": globs,
        "summary_suites": list(summary_suites or []),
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
    entries, suites = extract_entries_with_suites(text)
    result = compute(entries,
                     load_excludes(args.exclude, args.exclude_file),
                     args.batch_size, suites)
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(f"unique_files: {result['unique_files']}")
        print(f"non_file_count: {result['non_file_count']}")
        print(f"glob_count: {result['glob_count']}")
        if result["summary_suites"]:
            print(f"summary_suites: {','.join(result['summary_suites'])}")
        print(f"excluded_count: {result['excluded_count']}")
        print(f"remaining_total: {result['remaining_total']}")
        print(f"next_batch ({len(result['next_batch'])}):")
        for p in result["next_batch"]:
            print(f"  {p}")
        print(f"remaining_after_batch: {result['remaining_after_batch']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
