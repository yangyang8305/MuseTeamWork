#!/bin/bash
# T8 stress disconnect test orchestrator.
# Forwards the harness through a local relay on 127.0.0.1:3130, kills the
# relay for 25 s mid-run (after both tasks are created), restarts it, and
# checks whether the harness survives and both tasks complete.
set -u
DIR="$HOME/workspace/muse-fleet"
cd "$DIR" || exit 1

HP="${HTTPS_PROXY:-}"
UP_HOST="${HP#*://}"; UP_HOST="${UP_HOST#*@}"; UP_HOST="${UP_HOST%%:*}"
CREDS="${HP#*://}"; CREDS="${CREDS%%@*}"
[ -n "$UP_HOST" ] && [ -n "$CREDS" ] || { echo "no usable HTTPS_PROXY in env"; exit 2; }
export HTTPS_PROXY="http://${CREDS}@127.0.0.1:9999"

wait_port() { # wait_port <seconds>
  for _ in $(seq 1 "$1"); do
    python3 -c "import socket; socket.create_connection(('127.0.0.1', 3130), timeout=2)" 2>/dev/null && return 0
    sleep 1
  done
  return 1
}
start_fwd() {
  T8_UPSTREAM_HOST="$UP_HOST" nohup python3 "$DIR/t8_forward.py" > "$DIR/t8-forward.log" 2>&1 &
  FWD_PID=$!
  echo "$FWD_PID" > "$DIR/t8-forward.pid"
  wait_port 20 || { echo "forwarder did not come up"; return 1; }
  echo "forwarder up pid=$FWD_PID at $(date +%H:%M:%S)"
}

start_fwd || exit 1
trap 'kill $FWD_PID 2>/dev/null' EXIT
# quick liveness check through the relay before creating tasks
python3 -c "
__file__ = '$DIR/t8_stress.py'
src = open('$DIR/t8_stress.py').read()
exec(src.split('agents = ')[0])
a = mcp('bus_agents', {'agent': 'chovy', 'token': TOK})
print('relay probe ok, agents:', len(a['agents']))
" > "$DIR/t8-probe.log" 2>&1 || { echo "relay probe FAILED"; cat "$DIR/t8-probe.log"; tail -5 "$DIR/t8-forward.log"; exit 1; }
cat "$DIR/t8-probe.log"

python3 "$DIR/t8_stress.py" > "$DIR/t8-stress.log" 2>&1 &
HARNESS_PID=$!
echo "harness pid=$HARNESS_PID"
for _ in $(seq 1 120); do
  grep -q "T8_CREATED" "$DIR/t8-stress.log" 2>/dev/null && break
  kill -0 "$HARNESS_PID" 2>/dev/null || { echo "harness died before creating tasks"; cat "$DIR/t8-stress.log"; exit 1; }
  sleep 1
done
grep -q "T8_CREATED" "$DIR/t8-stress.log" || { echo "tasks not created in time"; cat "$DIR/t8-stress.log"; exit 1; }
CUT_S="${T8_CUT_S:-25}"
echo "tasks created at $(date +%H:%M:%S); cutting relay for ${CUT_S} s"
kill "$FWD_PID"
sleep "$CUT_S"
echo "restarting relay at $(date +%H:%M:%S)"
start_fwd || exit 1
wait "$HARNESS_PID"
RC=$?
kill "$FWD_PID" 2>/dev/null
echo "relay stopped; harness exit=$RC at $(date +%H:%M:%S)"
tail -15 "$DIR/t8-stress.log"
exit "$RC"
