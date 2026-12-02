#!/usr/bin/env python3
"""Sync member browser status from local Chrome DevTools Protocol (CDP).

Runs on A7A next to the console directory. Reads ``browsers.json`` in the
same directory (member name -> CDP port mapping) and probes each browser:

  * GET http://127.0.0.1:<port>/json/version  -> Chrome version
  * GET http://127.0.0.1:<port>/json/list     -> whether any open page is on
    muse.ai, reported only as logged-in yes/no

Writes the result to ``browser-status.json`` in the same directory, with a
``sampledAt`` timestamp. Each member entry carries the fields the
console's ``memberBrowser`` reads — ``pilot: true``, ``cdp: <port>`` and
``note`` ("浏览器：已登录（<YYYY-MM-DD HH:MM UTC> 核查）" /
"浏览器：未登录（… 核查）"；登录态未定为"浏览器：未核查（… 核查）") —
alongside the retained ``port``/``reachable``/``browser``/``loggedIn``.
The console's /api/member ``browser`` field already reads that file, so
no console change is needed.

Privacy: this script NEVER reads, writes, or transmits cookie values or
tokens. It only reports the presence/absence of a muse.ai page and the
public Chrome version string. Unreachable ports are skipped, not errors.

Usage:
    python3 browser_sync.py [--dir DIR] [--timeout SECONDS]

Exit code is 0 as long as the output file was written, even if individual
ports were unreachable.
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone

DEFAULT_PORTS = {"worker-01": 9222, "worker-02": 9223}
BROWSERS_FILE = "browsers.json"
STATUS_FILE = "browser-status.json"


def load_ports(directory):
    """Return {member: port}. Falls back to DEFAULT_PORTS when the file
    is missing; an unreadable/invalid file also falls back (logged)."""
    path = os.path.join(directory, BROWSERS_FILE)
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except FileNotFoundError:
        return dict(DEFAULT_PORTS)
    except (OSError, ValueError) as exc:
        print(f"warning: {BROWSERS_FILE} unreadable ({exc}); "
              f"using default ports", file=sys.stderr)
        return dict(DEFAULT_PORTS)
    ports = {}
    for member, port in data.items():
        try:
            ports[str(member)] = int(port)
        except (TypeError, ValueError):
            print(f"warning: skipping {member!r}: bad port {port!r}",
                  file=sys.stderr)
    return ports or dict(DEFAULT_PORTS)


def format_check_time(moment):
    """Format a datetime as the check time used in ``note``.

    ``YYYY-MM-DD HH:MM``; callers pass a UTC datetime, matching the live
    console note wording ("浏览器：已登录（2026-12-02 12:50 核查）",
    whose clock tracks UTC).
    """
    return moment.strftime("%Y-%m-%d %H:%M")


def build_note(logged_in, checked_at):
    """Build the console ``note`` for one member.

    ``logged_in`` True -> 已登录, False -> 未登录, None (unreachable or
    /json/list failed, so the state is unknown) -> 未核查. The time is
    the ``YYYY-MM-DD HH:MM`` string from :func:`format_check_time`.
    """
    if logged_in is True:
        state = "已登录"
    elif logged_in is False:
        state = "未登录"
    else:
        state = "未核查"
    return f"浏览器：{state}（{checked_at} 核查）"


def _http_json(url, timeout):
    """GET url and parse the JSON body. Raises on any transport/HTTP/JSON
    failure; callers decide how to handle it."""
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def probe_member(port, timeout):
    """Probe one CDP port. Returns a status dict; never raises.

    Only two facts are collected: the Chrome version string and whether a
    muse.ai page is open (logged-in yes/no). No cookies or tokens are read.
    """
    version_url = f"http://127.0.0.1:{port}/json/version"
    list_url = f"http://127.0.0.1:{port}/json/list"
    try:
        version_info = _http_json(version_url, timeout)
    except Exception:
        return {"port": port, "reachable": False,
                "browser": None, "loggedIn": None}
    browser = version_info.get("Browser")
    try:
        targets = _http_json(list_url, timeout)
    except Exception:
        return {"port": port, "reachable": True,
                "browser": browser, "loggedIn": None}
    logged_in = False
    if isinstance(targets, list):
        for target in targets:
            if not isinstance(target, dict):
                continue
            url = target.get("url") or ""
            if "muse.ai" in url:
                logged_in = True
                break
    return {"port": port, "reachable": True,
            "browser": browser, "loggedIn": logged_in}


def sync(directory, timeout=3.0):
    """Probe every configured member and write browser-status.json.

    Returns the status dict that was written.
    """
    ports = load_ports(directory)
    now = datetime.now(timezone.utc)
    sampled_at = now.isoformat().replace("+00:00", "Z")
    checked_at = format_check_time(now)
    members = {}
    for member in sorted(ports):
        entry = probe_member(ports[member], timeout)
        # Fields the console's memberBrowser reads: pilot members only.
        entry["pilot"] = True
        entry["cdp"] = ports[member]
        entry["note"] = build_note(entry["loggedIn"], checked_at)
        members[member] = entry
    status = {
        "sampledAt": sampled_at,
        "members": members,
    }
    out_path = os.path.join(directory, STATUS_FILE)
    tmp_path = out_path + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(status, f, indent=2, ensure_ascii=False)
        f.write("\n")
    os.replace(tmp_path, out_path)
    return status


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Sync member browser status from local CDP endpoints.")
    parser.add_argument(
        "--dir", default=os.path.dirname(os.path.abspath(__file__)),
        help="directory holding browsers.json / browser-status.json "
             "(default: script directory)")
    parser.add_argument("--timeout", type=float, default=3.0,
                        help="per-request timeout in seconds (default 3)")
    args = parser.parse_args(argv)
    status = sync(args.dir, timeout=args.timeout)
    n_ok = sum(1 for m in status["members"].values() if m["reachable"])
    n_total = len(status["members"])
    print(f"sampled {n_ok}/{n_total} browsers reachable; "
          f"wrote {STATUS_FILE} at {status['sampledAt']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
