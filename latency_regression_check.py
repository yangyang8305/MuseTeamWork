#!/usr/bin/env python3
"""Latency regression check for the GhostBus fleet (task #750).

Reads ``latency-baseline.jsonl`` (all samples, read-only, never modified),
groups the samples by kind, and checks the latest value of every metric
against a threshold derived from that metric's own history.

Threshold rule (task #750, written here and in README-750.md):

    threshold = max(2 x mean, 1.5 x p95)

computed per (kind, metric) over that metric's history, i.e. all of its
samples except the latest one (the latest value is what gets checked,
it does not set its own threshold), p95 by the nearest-rank rule (the
ceil(0.95 x n)-th order statistic, same as task #734). The "2 x mean" leg is the task #734 rule ("mean x 2"); the
"1.5 x p95" leg only ever raises the threshold above it, never below,
so this rule is consistent with #734 and strictly more tolerant of a
history with a long tail.

Relation to the #734 numbers (api_state, 5 samples 2026-12-09):

- bytes: mean 55083, p95 55083 -> threshold max(110166, 82624.5) = 110166,
  exactly the #734 bytes threshold.
- ms: mean 991.0402, p95 1528.965 -> 2 x mean = 1982.0804 (the #734 ms
  threshold, 1982.08), but 1.5 x p95 = 2293.4475 is larger, so the
  threshold under this rule is 2293.4475 ms, not 1982.08 ms. The first
  #734 sample (1528.965 ms) was an outlier, so the p95 leg dominates.
  The #734 probe thresholds themselves are unchanged; this script only
  applies the rule above to jsonl history. See test_threshold_reproduces_734.

Verdict rules:

- Latest value of any checked metric strictly greater than its threshold
  -> FAIL, listing metric, measured value, threshold and ratio.
  Exactly equal to the threshold is PASS (same "strictly greater"
  convention as ``latency_baseline.py``).
- All checked metrics within threshold -> PASS.
- A metric with fewer than 3 samples is SKIP: listed explicitly, never
  counted as a pass. If no metric has enough samples, verdict is SKIP.

Grouping ("kind"): the jsonl has three record shapes, all handled.

- Sampler records ``{"at": ..., "bus_ms": ..., "console_ms": ...,
  "connect_tls_ms": ..., "mcp_ms": ..., "console_http_ms": ...}``:
  bus_ms / connect_tls_ms -> kind "bus", mcp_ms -> kind "mcp",
  console_ms / console_http_ms -> kind "console". Any other numeric
  field groups under its own stem (field name minus the unit suffix).
- Records with a ``"kind"`` field (e.g. ``{"kind": "api_state",
  "bytes": ..., "ms": ...}``): group is the kind value, metrics are all
  other numeric fields.
- Records with an ``"op"`` field (e.g. ``{"op": "bus_list_tasks",
  "ms": 781}``): group is the op value, metric is ``ms`` (plus any other
  numeric field).

The "latest" value of a metric is its last value in file order. A
metric's threshold history is all of its earlier values in the file,
latest excluded: a spike must not raise its own threshold, or a lone
outlier could never fail (its own value would set the p95 leg to
1.5x itself). A coordinator can reproduce the numbers by hand from
the file alone: drop the last value of the metric, take mean and p95
of the rest, threshold = max(2 x mean, 1.5 x p95).

Usage (standard library only, no network, no credentials):

  python3 latency_regression_check.py [PATH] [--json]

PATH defaults to ``latency-baseline.jsonl`` next to this script.
``--json`` prints one verdict line for callers (round_check2,
run_tests.py): {"verdict", "checked", "failed", "skipped"} where
``checked`` is the list of "kind.metric" names checked, ``failed`` is
a list of {"metric", "value", "threshold", "ratio"} objects and
``skipped`` is a list of {"metric", "samples"} objects. Default output
is human-readable.

Exit codes: 0 PASS (or SKIP when nothing was checkable), 1 FAIL,
2 error (missing file, unparsable JSON, or a record that is not a
JSON object). Errors are never reported as PASS.
"""

import argparse
import json
import math
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent
DEFAULT_PATH = REPO_ROOT / "latency-baseline.jsonl"

MIN_SAMPLES = 3
MEAN_FACTOR = 2.0
P95_FACTOR = 1.5

# Sampler field -> kind. Segment fields of latency_baseline.py: the bus
# total splits into connect_tls_ms + mcp_ms, the console total is
# console_http_ms (same measurement as console_ms).
SAMPLER_FIELD_KIND = {
    "bus_ms": "bus",
    "connect_tls_ms": "bus",
    "mcp_ms": "mcp",
    "console_ms": "console",
    "console_http_ms": "console",
}

# Record keys that are never metrics.
META_KEYS = {"at", "ts", "round", "seq", "n", "count", "samples", "note",
             "op", "kind"}


class CheckError(RuntimeError):
    """Missing file, unparsable JSON, or a non-object record."""


def percentile_nearest_rank(values, pct=95):
    """Nearest-rank percentile: the ceil(pct/100 * n)-th order statistic."""
    if not values:
        raise ValueError("percentile of empty list")
    ordered = sorted(values)
    rank = math.ceil(pct / 100.0 * len(ordered))
    return ordered[max(1, rank) - 1]


def threshold_for(values):
    """Return (mean, p95, threshold) for a list of samples.

    threshold = max(MEAN_FACTOR x mean, P95_FACTOR x p95).
    """
    if not values:
        raise ValueError("threshold of empty list")
    mean = sum(values) / len(values)
    p95 = percentile_nearest_rank(values, 95)
    return mean, p95, max(MEAN_FACTOR * mean, P95_FACTOR * p95)


def _kind_for_sampler_field(field):
    """Kind for a sampler-record numeric field."""
    if field in SAMPLER_FIELD_KIND:
        return SAMPLER_FIELD_KIND[field]
    for suffix in ("_ms", "_bytes", "_count"):
        if field.endswith(suffix):
            return field[: -len(suffix)]
    return field


def extract_series(records):
    """Group numeric values into {(kind, metric): [values in file order]}.

    Records with "kind" group under it; records with "op" group under
    the op name; plain sampler records group per SAMPLER_FIELD_KIND.
    """
    series = {}
    for record in records:
        if isinstance(record.get("kind"), str):
            group = record["kind"]
            fields = {k: v for k, v in record.items()
                      if k not in META_KEYS and isinstance(v, (int, float))
                      and not isinstance(v, bool)}
            for field, value in fields.items():
                series.setdefault((group, field), []).append(float(value))
        elif isinstance(record.get("op"), str):
            group = record["op"]
            fields = {k: v for k, v in record.items()
                      if k not in META_KEYS and isinstance(v, (int, float))
                      and not isinstance(v, bool)}
            for field, value in fields.items():
                series.setdefault((group, field), []).append(float(value))
        else:
            for field, value in record.items():
                if field in META_KEYS:
                    continue
                if isinstance(value, (int, float)) and not isinstance(
                        value, bool):
                    group = _kind_for_sampler_field(field)
                    series.setdefault((group, field), []).append(float(value))
    return series


def load_records(path):
    """Read jsonl records; blank lines skipped, anything else that is
    not a JSON object (or not JSON at all) is an error, not a pass."""
    try:
        text = Path(path).read_text(encoding="utf-8")
    except OSError as exc:
        raise CheckError(f"cannot read {path}: {exc}") from exc
    records = []
    for lineno, line in enumerate(text.splitlines(), 1):
        if not line.strip():
            continue
        try:
            record = json.loads(line)
        except ValueError as exc:
            raise CheckError(
                f"{path}:{lineno}: invalid JSON: {exc}") from exc
        if not isinstance(record, dict):
            raise CheckError(
                f"{path}:{lineno}: record is not a JSON object: "
                f"{line.strip()[:80]!r}")
        records.append(record)
    return records


def evaluate(records):
    """Check the latest value of every metric against its history.

    Returns a result dict with keys verdict ("PASS"/"FAIL"/"SKIP"),
    checked (["kind.metric", ...]), failed ([{"metric", "value",
    "threshold", "ratio"}]), skipped ([{"metric", "samples"}]) and
    details ([{"metric", "latest", "mean", "p95", "threshold", "n",
    "history_n"}]) for human-readable output.
    """
    series = extract_series(records)
    checked = []
    failed = []
    skipped = []
    details = []
    for (kind, metric) in sorted(series):
        name = f"{kind}.{metric}"
        values = series[(kind, metric)]
        if len(values) < MIN_SAMPLES:
            skipped.append({"metric": name, "samples": len(values)})
            continue
        # History is all values except the latest; see module docstring.
        history = values[:-1]
        mean, p95, threshold = threshold_for(history)
        latest = values[-1]
        checked.append(name)
        details.append({"metric": name, "latest": latest, "mean": mean,
                        "p95": p95, "threshold": threshold,
                        "n": len(values), "history_n": len(history)})
        if latest > threshold:
            ratio = latest / threshold if threshold else 0.0
            failed.append({"metric": name, "value": latest,
                           "threshold": threshold, "ratio": ratio})
    verdict = "FAIL" if failed else ("PASS" if checked else "SKIP")
    return {"verdict": verdict, "checked": checked, "failed": failed,
            "skipped": skipped, "details": details}


def verdict_json(result):
    """The --json line: exactly {verdict, checked, failed, skipped}."""
    return json.dumps({key: result[key] for key in
                       ("verdict", "checked", "failed", "skipped")},
                      ensure_ascii=False)


def _fmt(value):
    """Compact number for human output: 55083, 991.04, 2293.448."""
    return f"{value:.3f}".rstrip("0").rstrip(".")


def format_human(path, n_records, result):
    """Human-readable report."""
    lines = [f"{path}: {n_records} record(s)",
             f"verdict: {result['verdict']}"]
    for item in result["details"]:
        lines.append(
            f"  {item['metric']}: latest {_fmt(item['latest'])} "
            f"(n={item['n']}, history {item['history_n']}, "
            f"mean {_fmt(item['mean'])}, "
            f"p95 {_fmt(item['p95'])}, threshold {_fmt(item['threshold'])})")
    for item in result["failed"]:
        lines.append(
            f"  FAIL {item['metric']}: latest {_fmt(item['value'])} > "
            f"threshold {_fmt(item['threshold'])} "
            f"({item['ratio']:.2f}x)")
    for item in result["skipped"]:
        lines.append(
            f"  SKIP {item['metric']}: only {item['samples']} sample(s) "
            f"(< {MIN_SAMPLES})")
    return "\n".join(lines)


def run(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("path", nargs="?", default=str(DEFAULT_PATH),
                        help="latency-baseline.jsonl to check "
                             "(default: next to this script)")
    parser.add_argument("--json", action="store_true",
                        help="print one verdict JSON line "
                             "{verdict, checked, failed, skipped}")
    args = parser.parse_args(argv)
    try:
        records = load_records(args.path)
    except CheckError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    if not records:
        print(f"error: {args.path}: no records", file=sys.stderr)
        return 2
    result = evaluate(records)
    if args.json:
        print(verdict_json(result))
    else:
        print(format_human(args.path, len(records), result))
    return 0 if result["verdict"] in ("PASS", "SKIP") else 1


if __name__ == "__main__":
    sys.exit(run())
