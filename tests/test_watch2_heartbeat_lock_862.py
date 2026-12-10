#!/usr/bin/env python3
"""#862 watch2 heartbeat lock-state tests.

Usage: python3 test_watch2_heartbeat_lock_862.py [watch2.py]
Default target is ../watch2.py relative to this file. Loads the module
with dummy credentials (env only, no real tokens), stubs network calls,
and exercises lockPid/lockRejected in the heartbeat. The same suite run
against the #853 baseline (no lock fields) must fail at least 3 tests.
"""
import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
from contextlib import redirect_stderr, redirect_stdout

import unittest

class Watch2HeartbeatLock862Tests(unittest.TestCase):
    def test_script_suite(self):
        r = subprocess.run([sys.executable, os.path.abspath(__file__),
                            os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "watch2.py")],
                           capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("16 passed, 0 failed", r.stdout)

def _run():
    global passed, failed
    HERE = os.path.dirname(os.path.abspath(__file__))
    PATH = os.path.abspath(sys.argv[1] if len(sys.argv) > 1
                           else os.path.join(HERE, "..", "watch2.py"))
    os.environ["BUS_KEY"] = "dummy-key-862"
    os.environ["BUS_TOKEN"] = "dummy-token-862"
    os.environ["BUS_AGENT"] = "worker-test"

    spec = importlib.util.spec_from_file_location("watch2_under_test", PATH)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    passed = failed = 0


    def check(name, cond, extra=""):
        global passed, failed
        if cond:
            passed += 1
            print("PASS", name)
        else:
            failed += 1
            print("FAIL", name, (":: " + str(extra)) if extra else "")


    tmp = tempfile.mkdtemp(prefix="watch2-862-")
    lock = os.path.join(tmp, "watch2.lock")
    mod.LOCK_FILE = lock
    acquire = getattr(mod, "acquire_single_instance_lock", None)
    send_heartbeat = getattr(mod, "send_heartbeat", None)
    lock_status = getattr(mod, "lock_status", None)

    beats = []
    mod.mcp_call = lambda name, args, timeout=20: (
        beats.append((name, dict(args))), {"ok": True})[1]

    # 1) no lock information at all: fields unknown/null, no error
    status = lock_status(lock) if lock_status else None
    check("no lock info -> lockPid/lockRejected unknown, no error",
          status == {"lockPid": None, "lockRejected": None}, status)
    ok = send_heartbeat() if send_heartbeat else None
    check("heartbeat without lock info sends null fields, no error",
          ok is True and beats and beats[-1][0] == "bus_heartbeat"
          and beats[-1][1].get("lockPid") is None
          and beats[-1][1].get("lockRejected") is None,
          beats[-1] if beats else None)

    # 2) holder heartbeat carries both numeric fields
    fd1 = acquire(lock) if acquire else None
    check("first instance acquires lock", fd1 is not None)
    beats.clear()
    ok = send_heartbeat() if send_heartbeat else None
    args = beats[-1][1] if beats else {}
    check("heartbeat carries lockPid (holder pid, numeric)",
          ok is True and args.get("lockPid") == os.getpid(), args)
    check("heartbeat carries lockRejected (numeric, starts 0)",
          args.get("lockRejected") == 0
          and isinstance(args.get("lockRejected"), int), args)

    # 3) second instance refused -> counter increments by one, heartbeat sees it
    fd2 = acquire(lock) if acquire else "missing"
    check("second instance refused while first holds lock", fd2 is None, fd2)
    beats.clear()
    if send_heartbeat:
        send_heartbeat()
    args = beats[-1][1] if beats else {}
    check("rejected second instance increments lockRejected to 1",
          args.get("lockRejected") == 1, args)
    fd2b = acquire(lock) if acquire else "missing"
    status = lock_status(lock) if lock_status else {}
    check("another rejection increments lockRejected to 2",
          fd2b is None and status.get("lockRejected") == 2, status)

    # 4) counter accumulates across processes: a child second instance is
    #    refused and bumps the same counter file; the parent then reads 3.
    child_code = (
        "import importlib.util, os\n"
        "os.environ['BUS_KEY']='x'; os.environ['BUS_TOKEN']='y'\n"
        "os.environ['BUS_AGENT']='worker-test'\n"
        "spec = importlib.util.spec_from_file_location('w', %r)\n"
        "m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)\n"
        "fd = m.acquire_single_instance_lock(%r)\n"
        "print('locked' if fd is not None else 'refused', flush=True)\n"
        % (PATH, lock)
    )
    out = subprocess.run([sys.executable, "-c", child_code],
                         capture_output=True, text=True, timeout=30)
    status = lock_status(lock) if lock_status else {}
    check("counter accumulates across processes (child rejection -> 3)",
          out.stdout.strip() == "refused"
          and status.get("lockRejected") == 3,
          (out.stdout, out.stderr, status))

    # 5) counter survives holder exit: release, re-acquire, count unchanged
    if fd1 is not None:
        os.close(fd1)
        mod._lock_fd = None
    fd3 = acquire(lock) if acquire else None
    status = lock_status(lock) if lock_status else {}
    check("counter persists across holder restart",
          fd3 is not None and status.get("lockRejected") == 3
          and status.get("lockPid") == os.getpid(), status)

    # 6) heartbeat exception (e.g. old relay rejecting new fields) is
    #    swallowed: send_heartbeat reports False, main loop keeps watching.
    def boom(name, args, timeout=20):
        raise RuntimeError("relay exploded")

    mod.mcp_call = boom
    ok = send_heartbeat() if send_heartbeat else "missing"
    check("heartbeat exception swallowed, returns False", ok is False, ok)

    mod.SEQ_FILE = os.path.join(tmp, "seq.txt")
    mod.EVENT_FILE = os.path.join(tmp, "last-event.json")
    with open(mod.SEQ_FILE, "w") as f:
        f.write("7")
    mod.http_get = lambda url, timeout: {"headSeq": 8, "events": [{"seq": 8}]}
    if hasattr(mod, "auto_claim"):
        mod.auto_claim = lambda: []
    # main() re-acquires in-process and would be refused by fd3; release it
    # first so main() is the holder, with the heartbeat still exploding.
    if fd3 is not None:
        os.close(fd3)
        mod._lock_fd = None
    err = io.StringIO()
    with redirect_stderr(err):
        rc = mod.main()
    check("main() survives heartbeat failure, event path exits 10",
          rc == 10 and os.path.exists(mod.EVENT_FILE), (rc, err.getvalue()))

    # 7) corrupt counter / lock contents: unknown or 0, never an error
    bad_lock = os.path.join(tmp, "bad.lock")
    with open(bad_lock, "w") as f:
        f.write("not-a-pid\n")
    with open(bad_lock + ".rejected", "w") as f:
        f.write("garbage\n")
    status = lock_status(bad_lock) if lock_status else None
    check("corrupt lock/counter -> unknown fields, no error",
          status == {"lockPid": None, "lockRejected": None}, status)

    # 8) counter write failure does not affect rejection/watching: counter
    #    path is a directory, increment fails quietly, refusal still works.
    inc = getattr(mod, "increment_lock_rejected", None)
    dir_lock = os.path.join(tmp, "dir.lock")
    os.mkdir(dir_lock + ".rejected")
    result = inc(dir_lock) if inc else "missing"
    check("counter write failure returns None, no exception",
          result is None, result)

    # 9) output carries no token / no paths: lock_status and the second
    #    instance log line contain neither the dummy token nor tmp paths.
    status = lock_status(lock) if lock_status else {}
    blob = json.dumps(status)
    check("lock_status output has no token and no path",
          "dummy-token-862" not in blob and "dummy-key-862" not in blob
          and tmp not in blob, blob)
    holder = acquire(lock) if acquire else None
    # main() in-process is now the second instance (holder fd open above,
    # unless main() earlier left its fd open -- either way it must refuse).
    out_buf, err_buf = io.StringIO(), io.StringIO()
    with redirect_stdout(out_buf), redirect_stderr(err_buf):
        rc = mod.main()
    printed = out_buf.getvalue() + err_buf.getvalue()
    check("second main() exits 0, printed output has no token/path",
          rc == 0 and "dummy-token-862" not in printed
          and "dummy-key-862" not in printed and tmp not in printed,
          (rc, printed))
    if holder is not None:
        os.close(holder)

    print("\n%d passed, %d failed (%s)" % (passed, failed, PATH))
    sys.exit(1 if failed else 0)

if __name__ == "__main__":
    _run()
