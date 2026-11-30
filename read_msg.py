#!/usr/bin/env python3
"""Read full inbox messages by id. Usage: read_msg.py 210 212"""
import sys
sys.path.insert(0, "/home/hatch/workspace/muse-fleet")
import importlib.util
spec = importlib.util.spec_from_file_location("fs", "/home/hatch/workspace/muse-fleet/fleet_state.py")
# fleet_state.py runs on import; instead reuse its helpers by exec with __file__ set
ns = {"__file__": "/home/hatch/workspace/muse-fleet/fleet_state.py", "__name__": "fsmod"}
src = open("/home/hatch/workspace/muse-fleet/fleet_state.py").read().split("since = ")[0]
exec(compile(src, "fleet_state.py", "exec"), ns)
mcp = ns["mcp"]
TOK = ns["TOK"]
want = {int(a) for a in sys.argv[1:]}
inbox = mcp("bus_inbox", {"agent": "chovy", "token": TOK})
msgs = inbox.get("messages", inbox if isinstance(inbox, list) else [])
for m in msgs:
    if m.get("id") in want:
        print("===== msg #%s from %s at %s =====" % (m.get("id"), m.get("from"), m.get("createdAt")))
        print(m.get("body") or "")
        print()
