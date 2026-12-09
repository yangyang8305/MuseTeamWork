#!/usr/bin/env python3
"""Latency baseline sampler for the GhostBus fleet (coordinator side).

Each run measures, 5 times each, the relay ``bus_agents`` MCP call and the
console ``GET /api/state`` endpoint, takes the median in milliseconds, and
appends one ``{at, bus_ms, console_ms}`` record to ``latency-baseline.jsonl``
in the repository root (the directory containing this script).

Segment timing (task #614): the bus total is split into two segments and the
console total is reported as its own segment, so a regression flag can be
traced to the segment that grew:

- ``connect_tls_ms`` — median time to establish the tunnel to the relay
  host through the proxy: the proxy ``CONNECT`` handshake, plus the TLS
  handshake when the relay URL is ``https`` (plain ``http`` targets have
  no TLS step, so this is the CONNECT time alone). Measured with separate
  probes (same sample count) against the relay host. Floored at 0.1 ms,
  like ``mcp_ms``, so the segment stays positive after rounding.
- ``mcp_ms`` — median MCP call time inside the tunnel: ``bus_ms`` minus
  ``connect_tls_ms``, floored at 0.1 ms so the segment stays positive.
- ``console_http_ms`` — median console ``GET /api/state`` time; the same
  measurement as ``console_ms``, reported under the segment name.

The three segments sum to approximately ``bus_ms + console_ms``
(``connect_tls_ms + mcp_ms`` reconstructs ``bus_ms``). The original fields
``bus_ms`` / ``console_ms``, the baseline values, the 2x regression line,
the sample count, and the old jsonl fields are unchanged.

Medians are compared against the 2026-12-01 baseline (bus 570ms, console
804ms, recorded in ``latency-test-results.json``).  A median strictly greater
than twice the baseline is flagged as a regression in the output, naming the
item that exceeded it and the segment that contributed most to it.  If a
measurement itself fails (relay or console unreachable / error response)
the script exits non-zero and reports which step failed; no partial record
is appended.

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
import socket
import ssl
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
# Floor keeping the in-tunnel MCP segment positive when the measured
# CONNECT time is (transiently) almost as large as the whole MCP call.
SEGMENT_FLOOR_MS = 0.1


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


def regression_segments(record, flags):
    """Map each flagged item to the segment that contributed most to it.

    A ``bus_ms`` regression is attributed to whichever bus segment is
    larger — the proxy CONNECT+TLS handshake (``connect_tls_ms``) or the
    in-tunnel MCP call (``mcp_ms``). A ``console_ms`` regression is the
    console HTTP segment (``console_http_ms``). Returns
    ``{flagged_item: segment_name}``.
    """
    segments = {}
    for name in flags:
        if name == "bus_ms":
            segments[name] = (
                "connect_tls_ms"
                if record["connect_tls_ms"] >= record["mcp_ms"]
                else "mcp_ms"
            )
        elif name == "console_ms":
            segments[name] = "console_http_ms"
    return segments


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


def _read_http_headers(sock, timeout):
    """Read one HTTP response head (up to the blank line); return its status.

    Raises MeasurementError('connect', ...) on timeout, EOF, or a malformed
    response. The socket is left open for the caller to close.
    """
    sock.settimeout(timeout)
    buf = b""
    try:
        while b"\r\n\r\n" not in buf:
            chunk = sock.recv(4096)
            if not chunk:
                raise MeasurementError("connect", "EOF reading proxy reply")
            buf += chunk
            if len(buf) > 65536:
                raise MeasurementError("connect", "proxy reply too large")
    except socket.timeout as exc:
        raise MeasurementError("connect", "proxy reply timed out") from exc
    except OSError as exc:
        raise MeasurementError("connect", f"proxy reply failed: {exc}") from exc
    try:
        status_line = buf.split(b"\r\n", 1)[0].decode("ascii")
        return int(status_line.split()[1])
    except (ValueError, IndexError) as exc:
        raise MeasurementError(
            "connect", f"malformed proxy reply: {buf[:80]!r}") from exc


def measure_connect_tls_ms(proxy_url, target_url, count=SAMPLES, timeout=30):
    """Median ms of the proxy CONNECT (+TLS) handshake to the target host.

    With a proxy, opens a TCP connection to the proxy, issues CONNECT for
    the target host:port, and measures until the proxy's 200 reply; with
    an ``https`` target the TLS handshake over the tunnel is included.
    Without a proxy, measures a direct TCP connect (+TLS for https) to the
    target host. A non-200 proxy reply or any connection failure raises
    MeasurementError with step 'connect'.
    """
    parsed = urllib.parse.urlparse(target_url)
    host = parsed.hostname
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    use_tls = parsed.scheme == "https"
    if not host:
        raise MeasurementError("connect", f"no host in target URL {target_url!r}")
    proxy = urllib.parse.urlparse(proxy_url) if proxy_url else None
    samples = []
    for _ in range(count):
        start = time.perf_counter()
        sock = None
        try:
            if proxy is not None:
                if not proxy.hostname:
                    raise MeasurementError(
                        "connect", f"no host in proxy URL {proxy_url!r}")
                sock = socket.create_connection(
                    (proxy.hostname, proxy.port or 8080), timeout=timeout)
                request = (f"CONNECT {host}:{port} HTTP/1.1\r\n"
                           f"Host: {host}:{port}\r\n\r\n").encode("ascii")
                sock.sendall(request)
                status = _read_http_headers(sock, timeout)
                if status != 200:
                    raise MeasurementError(
                        "connect", f"proxy CONNECT refused: HTTP {status}")
            else:
                sock = socket.create_connection((host, port), timeout=timeout)
            if use_tls:
                context = ssl.create_default_context()
                sock = context.wrap_socket(sock, server_hostname=host)
        except MeasurementError:
            raise
        except (OSError, ssl.SSLError) as exc:
            raise MeasurementError("connect", f"handshake failed: {exc}") from exc
        finally:
            if sock is not None:
                try:
                    sock.close()
                except OSError:
                    pass
        samples.append((time.perf_counter() - start) * 1000.0)
    # Floor at SEGMENT_FLOOR_MS: a loopback CONNECT median can be under
    # 0.05 ms and would round to 0.0 in the record, breaking the
    # "segments stay positive" invariant the end-to-end test asserts
    # (2026-12-09: test_run_end_to_end_stub flaked 5/12 parallel runs
    # with connect_tls_ms 0.0; same flake seen 2026-12-06/07/08 rounds).
    return max(median_ms(samples), SEGMENT_FLOOR_MS)


def split_bus_segments(bus_ms, connect_tls_ms):
    """Split the bus total into (connect_tls_ms, mcp_ms) segments.

    The in-tunnel MCP segment is the bus total minus the CONNECT+TLS
    handshake, floored at SEGMENT_FLOOR_MS so it stays positive even when
    a slow handshake transiently eats (nearly) the whole call.
    """
    return connect_tls_ms, max(bus_ms - connect_tls_ms, SEGMENT_FLOOR_MS)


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
        connect_tls_ms = measure_connect_tls_ms(
            proxy, args.bus_url, count=args.samples, timeout=args.timeout)
        bus_ms = sample_bus(opener, args.bus_url, relay_key, agent_token,
                            count=args.samples, timeout=args.timeout)
        console_ms = sample_console(opener, args.console_url,
                                    count=args.samples, timeout=args.timeout)
    except MeasurementError as exc:
        print(f"FAIL {exc.step}: measurement failed ({exc})", file=sys.stderr)
        return 1
    _, mcp_ms = split_bus_segments(bus_ms, connect_tls_ms)

    record = {
        "at": utc_now_iso(),
        "bus_ms": round(bus_ms, 1),
        "console_ms": round(console_ms, 1),
        "connect_tls_ms": round(connect_tls_ms, 1),
        "mcp_ms": round(mcp_ms, 1),
        "console_http_ms": round(console_ms, 1),
    }
    append_sample(args.out, record)

    flags = regression_flags(bus_ms, console_ms, baseline)
    segments = regression_segments(record, flags)
    print(json.dumps({**record, "baseline": baseline, "regression": flags,
                      "regression_segments": segments},
                     ensure_ascii=False))
    for name in flags:
        value = bus_ms if name == "bus_ms" else console_ms
        segment = segments[name]
        print(f"regression: {name} median {value:.1f}ms exceeds "
              f"{REGRESSION_FACTOR:g}x baseline {baseline[name]:.1f}ms "
              f"(segment: {segment} {record[segment]:.1f}ms)")
    return 0


if __name__ == "__main__":
    sys.exit(run())
