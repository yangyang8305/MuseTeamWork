#!/usr/bin/env python3
"""#853 watch2 single-instance dedup tests.

Usage: python3 test_watch2_single_instance_853.py <watch2.py>
Loads the module with dummy credentials (env only, no real tokens),
stubs network calls, and exercises the flock behaviour. The same suite
run against the baseline (no lock) must fail at least 2 tests.
"""
import importlib.util
import io
import os
import signal
import subprocess
import sys
import tempfile
import time
from contextlib import redirect_stderr


def _run():
    global passed, failed
    PATH = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "watch2.py"))
    os.environ.setdefault("BUS_KEY", "dummy-key")
    os.environ.setdefault("BUS_TOKEN", "dummy-token")
    os.environ.setdefault("BUS_AGENT", "worker-test")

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


    tmp = tempfile.mkdtemp(prefix="watch2-853-")
    lock = os.path.join(tmp, "watch2.lock")
    acquire = getattr(mod, "acquire_single_instance_lock", None)

    # 1) lock helper exists and first acquire succeeds, pid recorded
    fd1 = acquire(lock) if acquire else None
    check("first instance acquires lock", fd1 is not None)
    pid_in_file = open(lock).read().strip() if os.path.exists(lock) else ""
    check("lock file records holder pid", pid_in_file == str(os.getpid()), pid_in_file)

    # 2) second acquire while held is refused (no double instance)
    fd2 = acquire(lock) if acquire else "missing"
    check("second instance refused while first holds lock", fd2 is None, fd2)

    # 3) after the holder releases, a new instance can start
    if fd1 is not None:
        os.close(fd1)
    fd3 = acquire(lock) if acquire else None
    check("re-acquire after holder exits/releases", fd3 is not None)
    if fd3 is not None:
        os.close(fd3)

    # 4) stale lock file (dead pid, nobody holding) does not block
    with open(lock, "w") as f:
        f.write("999999\n")
    fd4 = acquire(lock) if acquire else None
    check("stale lock file does not block", fd4 is not None)
    if fd4 is not None:
        os.close(fd4)

    # 5) abnormal exit (kill -9) releases the lock: child holds, parent waits
    child_code = (
        "import importlib.util, os, time\n"
        "os.environ['BUS_KEY']='x'; os.environ['BUS_TOKEN']='y'; os.environ['BUS_AGENT']='worker-test'\n"
        "spec = importlib.util.spec_from_file_location('w', %r)\n"
        "m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)\n"
        "fd = m.acquire_single_instance_lock(%r)\n"
        "print('locked' if fd is not None else 'refused', flush=True)\n"
        "time.sleep(30)\n" % (PATH, lock)
    )
    child = subprocess.Popen([sys.executable, "-c", child_code],
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    line = child.stdout.readline().strip()
    check("child process acquires lock", line == "locked", line)
    fd_while_child = acquire(lock) if acquire else "missing"
    check("parent refused while child holds lock", fd_while_child is None, fd_while_child)
    child.send_signal(signal.SIGKILL)
    child.wait()
    fd_after_kill = acquire(lock) if acquire else None
    check("lock freed after kill -9 (no dead lock)", fd_after_kill is not None)
    if fd_after_kill is not None:
        os.close(fd_after_kill)

    # 6) main() as second instance: exits 0, one log line, never polls/claims
    mod.LOCK_FILE = lock
    mod.SEQ_FILE = os.path.join(tmp, "seq.txt")
    mod.EVENT_FILE = os.path.join(tmp, "last-event.json")
    with open(mod.SEQ_FILE, "w") as f:
        f.write("7")
    polls = []
    mod.http_get = lambda url, timeout: (polls.append(url), time.sleep(0.02),
                                         {"headSeq": 7, "events": []})[2]
    mod.mcp_call = lambda name, args, timeout=20: {"tasks": []}
    mod.HOLD_SECONDS = 0.3
    holder = acquire(lock) if acquire else None
    err = io.StringIO()
    with redirect_stderr(err):
        rc = mod.main()
    log_lines = [l for l in err.getvalue().splitlines() if l.strip()]
    check("second main() exits 0 quietly", rc == 0, rc)
    check("second main() leaves exactly one log line", len(log_lines) == 1, log_lines)
    check("second main() never long-polls", polls == [], polls)
    if holder is not None:
        os.close(holder)

    # 7) normal single instance unchanged: event -> exit 10 + event file
    polls.clear()
    mod.http_get = lambda url, timeout: {"headSeq": 8, "events": [{"seq": 8}]}
    if hasattr(mod, "auto_claim"):
        mod.auto_claim = lambda: []
    rc = mod.main()
    check("single instance event path exits 10", rc == 10, rc)
    check("single instance writes last-event.json",
          os.path.exists(mod.EVENT_FILE) and '"autoClaimed"' in open(mod.EVENT_FILE).read())
    fd_after_main = acquire(lock) if acquire else None
    # main() keeps its fd in-process, so a same-process re-acquire must refuse;
    # that proves the lock is held for the whole hold, not dropped early.
    check("lock held for process lifetime after main()",
          (fd_after_main is None) if acquire else False, fd_after_main)
    if fd_after_main is not None:
        os.close(fd_after_main)

    print("\n%d passed, %d failed (%s)" % (passed, failed, PATH))
    sys.exit(1 if failed else 0)



import unittest

class Watch2SingleInstance853Tests(unittest.TestCase):
    def test_script_suite(self):
        r = subprocess.run([sys.executable, os.path.abspath(__file__)],
                           capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("14 passed, 0 failed", r.stdout)

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1].endswith(".py"):
        _run()
    elif os.environ.get("WATCH2_853_SCRIPT") == "1":
        _run()
    else:
        # direct run without args also runs the script suite
        _run()
