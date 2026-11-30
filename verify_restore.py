#!/usr/bin/env python3
"""verify_restore.py -- GhostBus restore-drill checker.

Called by restore_drill.py (and usable standalone) to verify that an
isolated GhostBus instance restored from a snapshot matches the live
network. It reads the isolated instance's task count and headSeq and
compares sampled task records (id / status / assignee / title) against
the live network.

Usage:
    python3 verify_restore.py --base <isolated instance base URL>
        --expected-tasks N --expected-headseq N
        --sample-ids 203,155 [--sample-json <path>] [--live-base <url>]

    --base            isolated instance to check, e.g. http://127.0.0.1:18377
    --expected-tasks  task count the snapshot manifest promises
    --expected-headseq
                      headSeq the snapshot manifest promises
    --sample-ids      comma-separated task ids to spot-check, e.g. 203,155
    --sample-json     JSON file with the live task records for the samples
                      (also accepts inline JSON, or @path). When given it
                      wins over --live-base. When omitted, live records
                      are fetched from --live-base instead.
    --live-base       live GhostBus base URL used when --sample-json is
                      absent (default http://100.126.115.63:8377).

Secrets: the bus key and agent token are read ONLY from the environment
(GHOSTBUS_KEY / GHOSTBUS_TOKEN) and are never printed, logged or put in
output. GHOSTBUS_KEY is required (the /api/events endpoint needs it);
GHOSTBUS_TOKEN is sent when present.

Output: one JSON object on stdout, always with the keys ok, tasks,
headSeq and samples:
    {"ok": true, "tasks": 229, "headSeq": 995,
     "expected_tasks": 229, "expected_headSeq": 995,
     "tasks_ok": true, "headSeq_ok": true,
     "samples": [{"id": 203, "ok": true}, ...],
     "base": "http://127.0.0.1:18377"}
"tasks" and "headSeq" are the ACTUAL values read from the isolated
instance, as plain ints, so restore_drill.py can compare them directly
with the manifest. Each samples entry is {"id", "ok"} on a match, plus
"mismatched_fields" + "expected"/"actual" on a field mismatch, or
"missing": true (+ "missing_in") when a record is absent on either
side.

Exit code: 0 when everything matches (tasks, headSeq and all samples),
1 otherwise (mismatch, or a transport / credential error). On a
mismatch the JSON is still printed to stdout; a one-line summary goes
to stderr as well. On a fatal error a JSON {"ok": false, "error": ...}
is printed to stdout with the same message on stderr.

Network: standard library only. The isolated instance is usually on
loopback (always reached directly); the live base is reached directly
when no proxy is configured, otherwise through the proxy named by the
environment (its port rewritten to 3130, the fleet tunnel proxy).

Pure comparison / parsing logic lives in standalone functions so the
unit tests can exercise it with synthetic data and no network.
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_LIVE_BASE = "http://100.126.115.63:8377"
TUNNEL_PROXY_PORT = 3130
SAMPLE_FIELDS = ("id", "status", "assignee", "title")


class VerifyError(Exception):
    """Fatal checker error (unreachable instance, bad credentials, ...)."""


def parse_sample_ids(text):
    """Parse a comma-separated id list such as '203,155' -> [203, 155]."""
    ids = []
    for part in str(text).split(","):
        part = part.strip()
        if part:
            ids.append(int(part))
    if not ids:
        raise ValueError("no sample ids given")
    return ids


def pick_task_fields(record):
    """Reduce a task record to the four compared fields."""
    return {field: record.get(field) for field in SAMPLE_FIELDS}


def _index_records(records):
    """Index task records (list of dicts, or dict keyed by id) by str id."""
    if isinstance(records, dict):
        return {str(k): v for k, v in records.items()}
    indexed = {}
    for rec in records or []:
        if isinstance(rec, dict) and "id" in rec:
            indexed[str(rec["id"])] = rec
    return indexed


def compare_samples(expected_records, actual_records, sample_ids):
    """Compare sampled task records on id/status/assignee/title.

    expected_records / actual_records are lists of task dicts (or dicts
    keyed by id). Returns a list of per-sample dicts, each with "id" and
    "ok", plus "mismatched_fields"/"expected"/"actual" on a field
    mismatch, or "missing": true with "missing_in" ("expected" or
    "actual") when a record is absent on one side.
    """
    expected = _index_records(expected_records)
    actual = _index_records(actual_records)
    results = []
    for sample_id in sample_ids:
        key = str(sample_id)
        if key not in expected:
            results.append({"id": sample_id, "ok": False, "missing": True,
                            "missing_in": "expected"})
        elif key not in actual:
            results.append({"id": sample_id, "ok": False, "missing": True,
                            "missing_in": "actual"})
        else:
            exp = pick_task_fields(expected[key])
            act = pick_task_fields(actual[key])
            diff = [f for f in SAMPLE_FIELDS if exp[f] != act[f]]
            if diff:
                results.append({"id": sample_id, "ok": False,
                                "mismatched_fields": diff,
                                "expected": exp, "actual": act})
            else:
                results.append({"id": sample_id, "ok": True})
    return results


def samples_ok(samples):
    """True when every sample entry reports ok."""
    return all(isinstance(s, dict) and s.get("ok") is True for s in samples)


def head_seq_from_status(status):
    """Extract headSeq from a bus_status payload.

    Accepts the canonical "events" count (which equals headSeq: the
    event log is sequential from 1) plus the headSeq/head_seq/seq
    aliases. Returns an int, or None when no usable field is present.
    """
    if not isinstance(status, dict):
        return None
    for name in ("headSeq", "head_seq", "headseq", "events", "seq"):
        value = status.get(name)
        if isinstance(value, int) and not isinstance(value, bool):
            return value
    events = status.get("events")
    if isinstance(events, dict):
        for name in ("headSeq", "head_seq", "headseq", "count", "total"):
            value = events.get(name)
            if isinstance(value, int) and not isinstance(value, bool):
                return value
    return None


def _parse_sample_data(raw):
    """Normalize parsed sample JSON to a list of record dicts."""
    if isinstance(raw, dict):
        for name in ("tasks", "samples", "records"):
            if isinstance(raw.get(name), list):
                return raw[name]
        return [v for v in raw.values() if isinstance(v, dict)]
    if isinstance(raw, list):
        return raw
    raise ValueError("sample JSON must be a list or an object of records")


def load_sample_json(spec):
    """Load live sample records from a --sample-json value.

    Accepts a file path, "@path", or inline JSON. File content may be a
    bare list of records, {"tasks": [...]}, {"samples": [...]} or a dict
    keyed by id. Returns a list of record dicts.
    """
    text = spec.strip()
    if text.startswith("@"):
        with open(text[1:], "r", encoding="utf-8") as f:
            return _parse_sample_data(json.load(f))
    if os.path.isfile(text):
        with open(text, "r", encoding="utf-8") as f:
            return _parse_sample_data(json.load(f))
    return _parse_sample_data(json.loads(text))


def _is_loopback(host):
    """True for localhost / loopback hosts (never proxied)."""
    host = (host or "").lower()
    return host in ("localhost", "127.0.0.1", "::1", "[::1]") \
        or host.endswith(".localhost")


def _proxy_url():
    """Proxy URL from the environment, port rewritten to the tunnel port.

    Returns None when no proxy is configured (direct connection).
    """
    for name in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"):
        value = os.environ.get(name)
        if value:
            parts = urllib.parse.urlsplit(value)
            host = parts.hostname or ""
            return "%s://%s:%d" % (
                parts.scheme or "http", host, TUNNEL_PROXY_PORT)
    return None


def _opener_for(url):
    """Opener for a URL: direct for loopback, proxy otherwise."""
    host = urllib.parse.urlsplit(url).hostname
    if _is_loopback(host):
        return urllib.request.build_opener(urllib.request.ProxyHandler({}))
    proxy = _proxy_url()
    if proxy:
        return urllib.request.build_opener(
            urllib.request.ProxyHandler({"http": proxy, "https": proxy}))
    return urllib.request.build_opener(urllib.request.ProxyHandler({}))


def _headers():
    """Auth headers from the environment. Secrets never leave here."""
    key = os.environ.get("GHOSTBUS_KEY")
    if not key:
        raise VerifyError("GHOSTBUS_KEY is not set in the environment")
    headers = {"x-bus-key": key}
    token = os.environ.get("GHOSTBUS_TOKEN")
    if token:
        headers["x-agent-token"] = token
    return headers


def _request_json(url, payload=None, timeout=30):
    """GET (payload None) or JSON-RPC POST; returns the parsed JSON body."""
    opener = _opener_for(url)
    data = None
    headers = dict(_headers())
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers)
    try:
        with opener.open(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raise VerifyError("HTTP %s from %s" % (exc.code, url))
    except urllib.error.URLError as exc:
        raise VerifyError("cannot reach %s: %s" % (url, exc.reason))
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise VerifyError("bad JSON from %s: %s" % (url, exc))


def _mcp_call(base, tool, args):
    """Call one MCP tool on a GhostBus instance; returns its result."""
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/call",
            "params": {"name": tool, "arguments": args}}
    reply = _request_json(base.rstrip("/") + "/mcp", payload=body)
    if isinstance(reply, dict) and "error" in reply:
        raise VerifyError("MCP %s failed: %s" % (tool, reply["error"]))
    try:
        text = reply["result"]["content"][0]["text"]
    except (KeyError, IndexError, TypeError):
        raise VerifyError("unexpected MCP reply for %s" % tool)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return text


def fetch_tasks(base):
    """All task records of an instance (bus_list_tasks, no filter)."""
    result = _mcp_call(base, "bus_list_tasks", {})
    tasks = result.get("tasks") if isinstance(result, dict) else None
    if not isinstance(tasks, list):
        raise VerifyError("bus_list_tasks returned no task list")
    return tasks


def fetch_head_seq(base):
    """headSeq of an instance.

    Primary source is bus_status ("events", which equals headSeq);
    the value is verified against the tail of /api/events, and when
    either step fails the whole event log is scanned (paged) for the
    maximum seq, so a stale or missing status field cannot pass.
    """
    head_seq = None
    try:
        head_seq = head_seq_from_status(_mcp_call(base, "bus_status", {}))
    except VerifyError:
        head_seq = None
    if head_seq is not None:
        try:
            tail = _http_events(base, after=head_seq - 5, limit=20)
            seen = [e["seq"] for e in tail
                    if isinstance(e, dict) and isinstance(e.get("seq"), int)]
            if seen and max(seen) == head_seq:
                return head_seq
        except VerifyError:
            pass
    return _scan_head_seq(base)


def _http_events(base, after=0, limit=500):
    """One page of /api/events; returns the event list."""
    url = "%s/api/events?after=%d&limit=%d" % (base.rstrip("/"), after, limit)
    reply = _request_json(url)
    events = reply.get("events") if isinstance(reply, dict) else None
    if not isinstance(events, list):
        raise VerifyError("/api/events returned no event list")
    return events


def _scan_head_seq(base):
    """Max seq in the whole event log, paged by `after` cursor."""
    after, best = 0, 0
    while True:
        page = _http_events(base, after=after, limit=500)
        if not page:
            break
        seqs = [e["seq"] for e in page
                if isinstance(e, dict) and isinstance(e.get("seq"), int)]
        if seqs:
            best = max(best, max(seqs))
        after = max(seqs) if seqs else after
        if len(page) < 500:
            break
    if best == 0:
        raise VerifyError("event log is empty; cannot determine headSeq")
    return best


def build_output(base, expected_tasks, expected_head_seq,
                 actual_tasks, actual_head_seq, samples):
    """Assemble the stdout JSON. "tasks"/"headSeq" are actual values."""
    tasks_ok = actual_tasks == expected_tasks
    head_ok = actual_head_seq == expected_head_seq
    ok = tasks_ok and head_ok and samples_ok(samples)
    return {
        "ok": ok,
        "tasks": actual_tasks,
        "headSeq": actual_head_seq,
        "expected_tasks": expected_tasks,
        "expected_headSeq": expected_head_seq,
        "tasks_ok": tasks_ok,
        "headSeq_ok": head_ok,
        "samples": samples,
        "base": base,
    }


def run_check(base, expected_tasks, expected_head_seq, sample_ids,
              sample_json=None, live_base=None,
              tasks=None, head_seq=None):
    """Full check against one instance; returns the output dict.

    tasks / head_seq may be injected (tests); otherwise they are read
    from the isolated instance over the network.
    """
    if tasks is None:
        tasks = fetch_tasks(base)
    if head_seq is None:
        head_seq = fetch_head_seq(base)
    if sample_json:
        expected_records = load_sample_json(sample_json)
    else:
        live = live_base or DEFAULT_LIVE_BASE
        expected_records = fetch_tasks(live)
    samples = compare_samples(expected_records, tasks, sample_ids)
    return build_output(base, expected_tasks, expected_head_seq,
                        len(tasks), head_seq, samples)


def parse_args(argv=None):
    """CLI. --sample-json wins over --live-base when both are given."""
    parser = argparse.ArgumentParser(
        description="Verify a restored GhostBus instance against live.")
    parser.add_argument("--base", required=True,
                        help="isolated instance base URL, e.g. "
                             "http://127.0.0.1:18377")
    parser.add_argument("--expected-tasks", required=True, type=int,
                        help="task count the snapshot manifest promises")
    parser.add_argument("--expected-headseq", required=True, type=int,
                        help="headSeq the snapshot manifest promises")
    parser.add_argument("--sample-ids", required=True,
                        help="comma-separated task ids, e.g. 203,155")
    parser.add_argument("--sample-json", default=None,
                        help="JSON file with the live task records "
                             "(also accepts inline JSON or @path)")
    parser.add_argument("--live-base", default=DEFAULT_LIVE_BASE,
                        help="live GhostBus base URL (used when "
                             "--sample-json is absent)")
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    try:
        sample_ids = parse_sample_ids(args.sample_ids)
        output = run_check(args.base, args.expected_tasks,
                           args.expected_headseq, sample_ids,
                           sample_json=args.sample_json,
                           live_base=args.live_base)
    except (VerifyError, ValueError, OSError) as exc:
        err = {"ok": False, "error": str(exc)}
        print(json.dumps(err, ensure_ascii=False))
        print("error: %s" % exc, file=sys.stderr)
        return 1
    print(json.dumps(output, ensure_ascii=False))
    if not output["ok"]:
        print("mismatch: tasks %s (expected %s), headSeq %s (expected %s), "
              "samples ok=%s"
              % (output["tasks"], output["expected_tasks"],
                 output["headSeq"], output["expected_headSeq"],
                 samples_ok(output["samples"])), file=sys.stderr)
    return 0 if output["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
