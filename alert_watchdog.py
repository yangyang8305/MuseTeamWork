#!/usr/bin/env python3
"""Fleet alert watchdog: push critical alerts out within 5 minutes.

One shot per run (a cron job runs this every 5 minutes; the script
itself never loops or sleeps). Each run:

  1. Runs ``alert_push.py --check`` (same directory) and reads its
     JSON: ``pending[]`` are critical alerts not mailed yet.
  2. Appends newly-seen pending alerts to the alert queue table
     (``alert_queue.json`` next to this script), deduplicated by
     fingerprint: an alert that is already queued stays one row
     (only ``last_seen`` is refreshed) and does NOT trigger again.
  3. Writes the trigger file (``alert_mail_trigger.json``):
     ``needs_mail`` is true only when this run queued at least one
     new fingerprint.

This script never sends mail and holds no credentials. Mail goes
through the coordinator's mail worker; see TRIGGER CHAIN below.

Trigger chain (deployment; the coordinator decides where this runs):
  1. cron runs ``alert_watchdog.py`` every 5 minutes (one-shot).
  2. When the run prints a ``TRIGGER mail N <fp...>`` line (or the
     trigger file flips to ``needs_mail: true``), the cron wrapper
     sends ONE bus message to chovy with the fingerprints -- the
     wrapper holds the agent token, exactly like bus-call.sh does.
  3. chovy hands the fingerprints to the mail worker, which sends
     the email and then runs ``alert_push.py --mark-sent <fp...>``
     on the deploy host.
  4. The next watchdog cycle sees those fingerprints in
     ``already_sent`` and flips the queue rows to ``sent``. No
     re-trigger while a fingerprint stays queued or sent.
  5. If the alert clears and later recurs, ``alert_push.py --check``
     lists it as pending again and the watchdog opens a NEW queue
     row (new episode) and triggers once more.

Why this does not burn quota by spinning every 5 minutes:
  - The script is plain Python: no LLM/agent call is involved in
    any run. An empty cycle costs one local HTTP GET and exits.
  - A fingerprint triggers the coordinator at most once per
    episode (queue dedup); a still-pending alert does not re-page
    chovy every 5 minutes.
  - No cron job is created by this script; deployment is the
    coordinator's call.

Queue row: {"fingerprint", "title", "level", "kind", "agent",
"first_seen", "last_seen", "status": "queued"|"sent",
"trigger_count"}.

Usage:
  alert_watchdog.py                 # one check cycle, real --check
  alert_watchdog.py --dry-run       # no network, no writes; prints pending 0
  alert_watchdog.py --state-dir DIR # queue/trigger files under DIR
  alert_watchdog.py --alert-push P  # path to alert_push.py
Exit code: 0 ok (pending 0, or queued + triggered); 1 if --check fails.
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_ALERT_PUSH = os.path.join(HERE, "alert_push.py")
QUEUE_NAME = "alert_queue.json"
TRIGGER_NAME = "alert_mail_trigger.json"


def now_iso():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def run_alert_push_check(alert_push=DEFAULT_ALERT_PUSH):
    """Run alert_push.py --check and return its parsed JSON."""
    proc = subprocess.run(
        [sys.executable, alert_push, "--check"],
        capture_output=True, text=True, timeout=60)
    if proc.returncode != 0:
        raise RuntimeError(
            f"alert_push.py --check failed (exit {proc.returncode}): "
            f"{proc.stderr.strip()[:500]}")
    try:
        return json.loads(proc.stdout)
    except json.JSONDecodeError as e:
        raise RuntimeError(f"alert_push.py --check printed bad JSON: {e}")


def empty_check_result():
    return {"pending": [], "already_sent": [], "cleared": []}


def load_queue(state_dir):
    path = os.path.join(state_dir, QUEUE_NAME)
    try:
        with open(path) as f:
            rows = json.load(f)
        if isinstance(rows, list):
            return rows
    except Exception:
        pass
    return []


def save_queue(state_dir, rows):
    path = os.path.join(state_dir, QUEUE_NAME)
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def write_trigger(state_dir, fingerprints, now):
    data = {"needs_mail": bool(fingerprints),
            "fingerprints": list(fingerprints),
            "updated_at": now}
    path = os.path.join(state_dir, TRIGGER_NAME)
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)
    return data


def sync_sent(rows, already_sent):
    """Flip queued rows to sent for fingerprints alert_push reports
    as already mailed. Returns True if any row changed."""
    sent_fps = {a.get("fingerprint") for a in already_sent
                if a.get("fingerprint")}
    sent_at = {a.get("fingerprint"): a.get("sent_at") for a in already_sent}
    changed = False
    for row in rows:
        if row.get("fingerprint") in sent_fps and row.get("status") == "queued":
            row["status"] = "sent"
            if sent_at.get(row["fingerprint"]):
                row["sent_at"] = sent_at[row["fingerprint"]]
            changed = True
    return changed


def enqueue(rows, pending, now):
    """Append new pending fingerprints to the queue (dedup by
    fingerprint). Returns (new_rows, triggered_fps).

    - No row yet -> new queued row, triggers.
    - Row with status queued -> refresh last_seen only, no trigger.
    - Row with status sent -> the alert cleared and recurred: open a
      new queued row for the new episode, triggers.
    """
    triggered = []
    for a in pending:
        fp = a.get("fingerprint")
        if not fp:
            continue
        existing = [r for r in rows if r.get("fingerprint") == fp]
        queued = [r for r in existing if r.get("status") == "queued"]
        if queued:
            for r in queued:
                r["last_seen"] = now
            continue
        rows.append({
            "fingerprint": fp,
            "title": a.get("title", ""),
            "level": a.get("level", ""),
            "kind": a.get("kind", ""),
            "agent": a.get("agent", ""),
            "first_seen": now,
            "last_seen": now,
            "status": "queued",
            "trigger_count": 1,
        })
        triggered.append(fp)
    return rows, triggered


def run_cycle(check_fn, state_dir, now=None):
    """One watchdog cycle. check_fn returns the --check JSON dict.
    Returns the summary dict (also printed by main)."""
    now = now or now_iso()
    os.makedirs(state_dir, exist_ok=True)
    result = check_fn()
    pending = result.get("pending", []) or []
    already_sent = result.get("already_sent", []) or []
    rows = load_queue(state_dir)
    changed = sync_sent(rows, already_sent)
    rows, triggered = enqueue(rows, pending, now)
    if triggered or changed:
        save_queue(state_dir, rows)
    write_trigger(state_dir, triggered, now)
    return {
        "now": now,
        "pending": len(pending),
        "queued_new": len(triggered),
        "triggered": triggered,
        "queue_total": len(rows),
        "queue_queued": sum(1 for r in rows if r.get("status") == "queued"),
        "queue_sent": sum(1 for r in rows if r.get("status") == "sent"),
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dry-run", action="store_true",
                    help="no network, no persistent writes; prints pending 0")
    ap.add_argument("--state-dir", default=HERE,
                    help="directory for alert_queue.json / alert_mail_trigger.json")
    ap.add_argument("--alert-push", default=DEFAULT_ALERT_PUSH,
                    help="path to alert_push.py")
    args = ap.parse_args(argv)
    if args.dry_run:
        with tempfile.TemporaryDirectory() as d:
            summary = run_cycle(empty_check_result, d)
        summary["dry_run"] = True
        print(json.dumps(summary, ensure_ascii=False, indent=1))
        print("pending 0")
        return 0
    try:
        summary = run_cycle(
            lambda: run_alert_push_check(args.alert_push), args.state_dir)
    except Exception as e:
        print(json.dumps({"error": str(e)}, ensure_ascii=False), file=sys.stderr)
        return 1
    print(json.dumps(summary, ensure_ascii=False, indent=1))
    if summary["triggered"]:
        print("TRIGGER mail {} {}".format(
            len(summary["triggered"]), " ".join(summary["triggered"])))
    else:
        print("pending {}".format(summary["pending"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
