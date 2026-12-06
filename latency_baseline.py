#!/usr/bin/env python3
"""Latency baseline sampler for the GhostBus fleet (coordinator side).

Each run measures, 5 times each, the relay ``bus_agents`` MCP call and the
console ``GET /api/state`` endpoint, takes the median in milliseconds, and
appends one ``{at, bus_ms, console_ms}`` record to ``latency-baseline.jsonl``
in the repository root (the directory containing this script).

Medians are compared against the 2026-12-01 baseline (bus 570ms, console
804ms, recorded in ``latency-test-results.json``).  A median strictly greater
than twice the baseline is flagged as a regression in the output, naming the
item that exceeded it.  If a measurement itself fails (relay or console
unreachable / error response) the script exits non-zero and reports which
step failed; no partial record is appended.

Proxy and credentials follow ``latency_test.py``: the proxy is derived from
``HTTPS_PROXY`` by keeping its host and using port 3130, and the relay key /
agent token are read at runtime from ``relay-key.txt`` and
``chovy-agent-token.txt`` next to this script.  Secrets are never written
into this script, its output, or the jsonl file.

Standard library only.
"""

import argparse
import datetime
import json
import os
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent
DEFAULT_BUS_URL = "http://100.126.115.63:8377/mcp"
DEFAULT_CONSOLE_URL = "http://100.126.115.63:8380/api/state"
DEFAULT_BASELINE = {"bus_ms": 570.0, "console_ms": 804.0}
REGRESSION_FACTOR = 2.0
SAMPLES = 5


class MeasurementError(RuntimeError):
    """A measurement step failed; ``step`` is 'bus' or 'console'."""

    def __init__(self, step, message):
        super().__init__(f"{step}: {message}")
        self.step = step


def median_ms(samples):
    """Median of a non-empty list of millisecond samples, as a float."""
    if not samples:
        raise ValueError("no samples")
    return float(statistics.median(samples))


def regression_flags(bus_ms, console_ms, baseline, factor=REGRESSION_FACTOR):
    """Names of items whose median strictly exceeds ``factor`` x baseline.

    Exactly ``factor`` times the baseline is not a regression.
    """
    flags = []
    if bus_ms > factor * baseline["bus_ms"]:
        flags.append("bus_ms")
    if console_ms > factor * baseline["console_ms"]:
        flags.append("console_ms")
    return flags


def _coerce_ms(value):
    """Best-effort extraction of a millisecond number from a JSON value."""
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, dict):
        for key in ("median_ms", "ms", "median", "value"):
            if isinstance(value.get(key), (int, float)):
                return float(value[key])
    return None


def load_baseline(path):
    """Load {bus_ms, console_ms} baseline from ``latency-test-results.json``.

    Missing, unreadable, or incomplete files fall back to the built-in
    2026-12-01 baseline so sampling still works.
    """
    baseline = dict(DEFAULT_BASELINE)
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return baseline
    if not isinstance(data, dict):
        return baseline
    for field, keys in (
        ("bus_ms", ("bus_ms", "bus_median_ms", "bus")),
        ("console_ms", ("console_ms", "console_median_ms", "console")),
    ):
        for key in keys:
            value = _coerce_ms(data.get(key))
            if value is not None and value > 0:
                baseline[field] = value
                break
    return baseline


def proxy_from_env(env=None):
    """Derive the tunnel proxy URL from HTTPS_PROXY (host kept, port 3130)."""
    env = os.environ if env is None else env
    raw = env.get("HTTPS_PROXY") or env.get("https_proxy") or ""
    if not raw:
        return None
    parsed = urllib.parse.urlparse(raw if "://" in raw else "//" + raw)
    if not parsed.hostname:
        return None
    scheme = parsed.scheme or "http"
    return f"{scheme}://{parsed.hostname}:3130"


def build_opener(proxy_url):
    if proxy_url:
        handler = urllib.request.ProxyHandler(
            {"http": proxy_url, "https": proxy_url})
    else:
        handler = urllib.request.ProxyHandler({})
    return urllib.request.build_opener(handler)


def read_secret(path):
    return Path(path).read_text(encoding="utf-8").strip()


def _timed(opener, request, timeout, step):
    start = time.perf_counter()
    try:
        with opener.open(request, timeout=timeout) as response:
            body = response.read()
            status = response.status
    except (urllib.error.URLError, OSError) as exc:
        raise MeasurementError(step, f"request failed: {exc}") from exc
    elapsed_ms = (time.perf_counter() - start) * 1000.0
    if status != 200:
        raise MeasurementError(step, f"HTTP {status}")
    return elapsed_ms, body


def sample_bus(opener, url, relay_key, agent_token, count=SAMPLES, timeout=30):
    """Median ms of ``count`` relay bus_agents MCP calls."""
    payload = json.dumps({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {"name": "bus_agents", "arguments": {"token": agent_token}},
    }).encode("utf-8")
    samples = []
    for _ in range(count):
        request = urllib.request.Request(
            url,
            data=payload,
            headers={
                "Content-Type": "application/json",
                "x-bus-key": relay_key,
                "x-agent-token": agent_token,
            },
        )
        elapsed, body = _timed(opener, request, timeout, "bus")
        try:
            result = json.loads(body).get("result") or {}
        except ValueError as exc:
            raise MeasurementError("bus", "non-JSON response") from exc
        if result.get("isError"):
            raise MeasurementError("bus", "bus_agents returned an error")
        samples.append(elapsed)
    return median_ms(samples)


def sample_console(opener, url, count=SAMPLES, timeout=30):
    """Median ms of ``count`` console GET /api/state calls."""
    samples = []
    for _ in range(count):
        request = urllib.request.Request(url, method="GET")
        elapsed, _body = _timed(opener, request, timeout, "console")
        samples.append(elapsed)
    return median_ms(samples)


def append_sample(path, record):
    """Append one JSON record as a single line to the jsonl file."""
    with open(path, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(record, ensure_ascii=False) + "\n")


def utc_now_iso():
    return datetime.datetime.now(datetime.timezone.utc).strftime(
        "%Y-%m-%dT%H:%M:%SZ")


def run(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--samples", type=int, default=SAMPLES)
    parser.add_argument("--bus-url", default=DEFAULT_BUS_URL)
    parser.add_argument("--console-url", default=DEFAULT_CONSOLE_URL)
    parser.add_argument("--baseline-file",
                        default=str(REPO_ROOT / "latency-test-results.json"))
    parser.add_argument("--out",
                        default=str(REPO_ROOT / "latency-baseline.jsonl"))
    parser.add_argument("--relay-key-file",
                        default=str(REPO_ROOT / "relay-key.txt"))
    parser.add_argument("--token-file",
                        default=str(REPO_ROOT / "chovy-agent-token.txt"))
    parser.add_argument("--timeout", type=float, default=30)
    parser.add_argument("--proxy", default=None,
                        help="proxy URL; default derives from HTTPS_PROXY "
                             "(host kept, port 3130), empty string disables")
    args = parser.parse_args(argv)

    baseline = load_baseline(args.baseline_file)
    proxy = proxy_from_env() if args.proxy is None else (args.proxy or None)
    opener = build_opener(proxy)
    try:
        relay_key = read_secret(args.relay_key_file)
        agent_token = read_secret(args.token_file)
    except OSError as exc:
        print(f"FAIL credentials: cannot read key/token file: {exc}",
              file=sys.stderr)
        return 1

    try:
        bus_ms = sample_bus(opener, args.bus_url, relay_key, agent_token,
                            count=args.samples, timeout=args.timeout)
        console_ms = sample_console(opener, args.console_url,
                                    count=args.samples, timeout=args.timeout)
    except MeasurementError as exc:
        print(f"FAIL {exc.step}: measurement failed ({exc})", file=sys.stderr)
        return 1

    record = {
        "at": utc_now_iso(),
        "bus_ms": round(bus_ms, 1),
        "console_ms": round(console_ms, 1),
    }
    append_sample(args.out, record)

    flags = regression_flags(bus_ms, console_ms, baseline)
    print(json.dumps({**record, "baseline": baseline, "regression": flags},
                     ensure_ascii=False))
    for name in flags:
        value = bus_ms if name == "bus_ms" else console_ms
        print(f"regression: {name} median {value:.1f}ms exceeds "
              f"{REGRESSION_FACTOR:g}x baseline {baseline[name]:.1f}ms")
    return 0


if __name__ == "__main__":
    sys.exit(run())
