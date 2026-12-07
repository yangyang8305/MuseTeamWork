#!/usr/bin/env python3
"""取回共享区 tests/ 镜像全部文本文件到本地目录（解码 .b64），供 tests-stubs 复核用。"""
import json
import os
import subprocess
import sys

FLEET = "/home/hatch/workspace/muse-fleet"
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/mirror-tests"


def bus_list():
    r = subprocess.run(
        [os.path.join(FLEET, "bus-call.sh"), "workspace_list_files", "{}"],
        capture_output=True, text=True, cwd=FLEET, timeout=120)
    d = json.loads(r.stdout)
    txt = d["result"]["content"][0]["text"]
    data = json.loads(txt)
    return data["files"] if isinstance(data, dict) else data


def main():
    files = bus_list()
    tests = [f for f in files if f["path"].startswith("tests/")]
    print(f"mirror tests/ entries: {len(tests)}", flush=True)
    ok, fail, skip = 0, 0, 0
    for f in tests:
        path = f["path"]
        dest = os.path.join(OUT, path)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        r = subprocess.run(
            ["python3", "fleet_file.py", "get", path, dest],
            capture_output=True, text=True, cwd=FLEET, timeout=120)
        if r.returncode != 0:
            print(f"FAIL {path}: {r.stdout.strip()[:120]} {r.stderr.strip()[:120]}", flush=True)
            fail += 1
        else:
            ok += 1
    print(f"done: ok={ok} fail={fail}", flush=True)


if __name__ == "__main__":
    main()
