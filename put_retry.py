#!/usr/bin/env python3
"""Read-back-confirm retry for GhostBus operations (task #796).

Why this exists
---------------
Large (291 KB) MCP puts usually succeed first time (2-7 s), but the
transport is intermittently ambiguous: the 30 s server body deadline
(#751, now live as a readable HTTP 408) and transient tunnel/proxy
resets can both drop the response while the operation may or may not
have landed. The plain bus.py caller cannot tell the two apart: any
failure raises with an empty stdout, so a blind retry risks a
duplicate task, and giving up silently loses the file.

This module makes every ambiguous failure decidable before any retry:

* workspace_put_file: on any failure (empty reply, timeout, HTTP 408,
  ...), read the file back first. Landed with matching sha256 -> the
  put already succeeded (outcome ``timeout_confirmed``), no re-put.
  Confirmed not landed -> retry the put once. Same path + same content
  is idempotent (the #498 same-name guard accepts byte-identical
  re-uploads), so a retry after an *unknown* outcome is also safe.
  Only when the outcome stays undecided after all attempts -- or the
  read-back confirmation itself keeps failing -- does it raise
  :class:`ConfirmFailed` with a manual-check hint; it never
  blind-retries a third time and never silently drops the file.
* bus_create_task: the same pattern as fleet_send's ``create_task``
  (#573/#579), which already does this on the dispatch side. On an
  ambiguous failure, confirm via ``bus_list_tasks`` (exact title +
  assignee + createdAt window); found -> ``timeout_confirmed``, no
  re-create, so a dispatch can never build a duplicate task. Not
  found -> :class:`ConfirmFailed` (no blind re-create: the list call
  itself could have missed a created task).

Both helpers take an ``mcp`` callable ``(tool, args) -> dict`` so they
can be unit-tested against a stub server; in production pass
``bus.mcp_call``. No secrets are read, printed or stored here -- the
caller (bus.py) owns credentials.

Identity (agent / token) -- task #812
--------------------------------------
Every call this module makes carries an ``agent`` argument (default
``"worker-02"``, so existing member callers that pass nothing keep
behaving exactly as before) and, when one is supplied, a ``token``.
The caller chooses the identity: a member passes its own name (or
nothing, for the worker-02 default); the coordinator passes
``agent="chovy"`` so the file/task is recorded under the coordinator
(``updatedBy`` == ``"chovy"`` on the relay) instead of under a member.
The read-back call (``workspace_get_file``) carries the *same* agent
and token as the put it confirms -- the relay rejects a read-back
that omits them, so a bare ``{"path": ...}`` read-back cannot confirm
anything.

``token`` is optional and is only sent when explicitly given. In
production the ``mcp`` callable injects the caller's token itself
(``bus.mcp_call`` / ``ws-file.mcp_call`` add ``token`` to every call),
so callers normally leave ``token=None`` and rely on that injection.
A caller whose ``mcp`` does *not* inject a token must pass it
explicitly, otherwise the relay rejects the call for a missing token.
This module never reads a token from disk and never prints one.
"""

import hashlib
import time

CONFIRM_RETRY_DELAY_S = 5
MANUAL_CHECK_HINT = ("outcome undecided: check the relay task/file list "
                     "by hand before retrying, to avoid a duplicate")


class ConfirmFailed(Exception):
    """Raised when an operation's outcome cannot be established.

    The operation may or may not have landed. The caller must check the
    relay by hand (see MANUAL_CHECK_HINT) instead of retrying blindly.
    """


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _as_bytes(text) -> bytes:
    return text.encode("utf-8") if isinstance(text, str) else bytes(text)


def _read_back_state(mcp, path, agent="worker-02", token=None):
    """Read a file back and classify: 'landed' | 'not_landed' | 'corrupt' | 'unknown'.

    Raises the underlying exception when the read-back call itself fails,
    so the caller can retry the confirmation.

    The read-back carries the same ``agent`` (and ``token`` when given)
    as the put it confirms; the relay requires both.
    """
    args = {"path": path, "agent": agent}
    if token is not None:
        args["token"] = token
    res = mcp("workspace_get_file", args)
    if isinstance(res, dict) and "text" in res:
        return "landed", _as_bytes(res["text"])
    if isinstance(res, dict) and "_raw" in res and "file not found" in str(res["_raw"]):
        return "not_landed", None
    return "unknown", None


def confirm_put(mcp, path, data, retries=2, delay_s=CONFIRM_RETRY_DELAY_S,
                agent="worker-02", token=None):
    """Read-back confirmation for a put: 'landed' | 'not_landed' | 'corrupt' | 'unknown'."""
    last_exc = None
    for i in range(retries):
        try:
            state, back = _read_back_state(mcp, path, agent=agent, token=token)
            if state == "landed":
                return "landed" if back == data else "corrupt"
            if state in ("not_landed", "unknown"):
                return state
        except Exception as exc:  # read-back itself failed; retry it
            last_exc = exc
            if i < retries - 1:
                time.sleep(delay_s)
    if last_exc is not None:
        raise ConfirmFailed(
            f"read-back confirmation failed ({last_exc}); {MANUAL_CHECK_HINT}")
    return "unknown"


def put_file_verified(mcp, path, text, max_attempts=2, confirm_retries=2,
                      confirm_delay_s=CONFIRM_RETRY_DELAY_S,
                      agent="worker-02", token=None):
    """Put ``text`` to ``path`` with read-back-confirm retry.

    Returns {"path", "bytes", "sha256", "attempts", "outcome",
    "confirmed_by"} where outcome is "created" (put answered and the
    read-back matches) or "timeout_confirmed" (the put's response was
    lost but the read-back proves the file landed with matching sha).
    Raises ConfirmFailed when the outcome stays undecided.

    ``agent`` selects the identity the file is recorded under
    (default "worker-02"; pass "chovy" for a coordinator direct put).
    ``token`` is only sent when given; normally the ``mcp`` callable
    injects it (see the module docstring).
    """
    data = _as_bytes(text)
    want = sha256_hex(data)
    last_error = None
    for attempt in range(1, max_attempts + 1):
        try:
            put_args = {"agent": agent, "path": path, "text": text}
            if token is not None:
                put_args["token"] = token
            mcp("workspace_put_file", put_args)
            state, back = _read_back_state(mcp, path, agent=agent, token=token)
            if state == "landed" and back == data:
                return {"path": path, "bytes": len(data), "sha256": want,
                        "attempts": attempt, "outcome": "created",
                        "confirmed_by": "read-back", "agent": agent}
            if state == "landed":  # same path, different bytes: do not retry
                raise ConfirmFailed(
                    f"read-back mismatch for {path}: stored bytes differ from "
                    f"the put payload (want sha256 {want[:12]}); not retrying")
            # Success response but the file is not (yet) visible: ambiguous.
            raise _Ambiguous("put answered but file not visible on read-back")
        except ConfirmFailed:
            raise
        except _Ambiguous as exc:
            last_error = exc
        except Exception as exc:  # empty reply / timeout / HTTP 408 / reset
            last_error = exc
        # Ambiguous outcome: confirm before deciding anything.
        try:
            status = confirm_put(mcp, path, data, retries=confirm_retries,
                                 delay_s=confirm_delay_s,
                                 agent=agent, token=token)
        except ConfirmFailed:
            raise
        if status == "landed":
            return {"path": path, "bytes": len(data), "sha256": want,
                    "attempts": attempt, "outcome": "timeout_confirmed",
                    "confirmed_by": "read-back",
                    "dispatch_error": str(last_error), "agent": agent}
        if status == "corrupt":
            raise ConfirmFailed(
                f"read-back mismatch for {path} (want sha256 {want[:12]}); "
                "not retrying")
        if status == "not_landed" and attempt >= max_attempts:
            raise ConfirmFailed(
                f"put failed ({last_error}); read-back confirms the file did "
                f"NOT land, but all {max_attempts} attempts are used; "
                "safe to retry manually with the same path and content")
        if status == "unknown" and attempt >= max_attempts:
            raise ConfirmFailed(
                f"put outcome undecided after {max_attempts} attempts "
                f"(last error: {last_error}); {MANUAL_CHECK_HINT}")
        # status is not_landed (attempts left) or unknown (same path +
        # same content re-put is idempotent): retry once.
    raise ConfirmFailed(f"put failed ({last_error}); {MANUAL_CHECK_HINT}")


class _Ambiguous(Exception):
    """Internal: the attempt finished without a decidable outcome."""


def confirm_created_task(mcp, title, assignee, since, now=None):
    """Read-back confirmation for a dispatch (same rules as fleet_send #573).

    ``since`` is the aware datetime the create call started. Matches on
    exact title + assignee, status != cancelled, createdAt within
    [since - 60s, since + 300s]. Returns the newest match or None.
    """
    from datetime import datetime, timedelta, timezone
    now = now or datetime.now(timezone.utc)
    window_start = since - timedelta(seconds=60)
    window_end = min(since + timedelta(seconds=300),
                     now + timedelta(seconds=60))
    data = mcp("bus_list_tasks", {})
    matches = []
    for t in data.get("tasks", []):
        if t.get("title") != title or t.get("assignee") != assignee:
            continue
        if t.get("status") == "cancelled":
            continue
        try:
            created = datetime.fromisoformat(
                str(t.get("createdAt", "")).replace("Z", "+00:00"))
        except Exception:
            continue
        if window_start <= created <= window_end:
            matches.append(t)
    if not matches:
        return None
    matches.sort(key=lambda t: str(t.get("createdAt", "")))
    return matches[-1]


def create_task_verified(mcp, title, body, assignee, since=None,
                         confirm_retries=2, confirm_delay_s=CONFIRM_RETRY_DELAY_S,
                         agent="worker-02", token=None):
    """Create a task with read-back-confirm on ambiguous failure (#573 pattern).

    Returns the create result (outcome "created") or the confirmed task
    with timeout_confirmed=True (outcome "timeout_confirmed"). Never
    re-creates: if confirmation finds nothing, raises ConfirmFailed so
    a human checks before any re-dispatch -- a blind re-create would
    duplicate the task if the first create actually landed.

    ``agent`` selects the identity the task is recorded under
    (default "worker-02"; pass "chovy" for a coordinator dispatch).
    ``token`` is only sent when given; normally the ``mcp`` callable
    injects it (see the module docstring).
    """
    from datetime import datetime, timezone
    started = since or datetime.now(timezone.utc)
    try:
        create_args = {"agent": agent, "title": title,
                       "body": body, "assignee": assignee}
        if token is not None:
            create_args["token"] = token
        result = mcp("bus_create_task", create_args)
        return {**result, "outcome": "created"}
    except Exception as exc:
        last_error = exc
    found = None
    confirm_error = None
    for attempt in range(confirm_retries):
        try:
            found = confirm_created_task(mcp, title, assignee, started)
            confirm_error = None
            break
        except Exception as exc:
            confirm_error = exc
            if attempt < confirm_retries - 1:
                time.sleep(confirm_delay_s)
    if confirm_error is not None:
        raise ConfirmFailed(
            f"create call failed ({last_error}) and read-back confirmation "
            f"failed too ({confirm_error}); {MANUAL_CHECK_HINT}")
    if found is not None:
        return {**found, "timeout_confirmed": True, "outcome": "timeout_confirmed",
                "dispatch_error": str(last_error)}
    raise ConfirmFailed(
        f"create call failed ({last_error}) and read-back confirms the task "
        f"was NOT created; {MANUAL_CHECK_HINT} (do not re-dispatch blindly)")
