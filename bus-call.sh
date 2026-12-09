#!/usr/bin/env bash
# bus-call.sh - call one GhostBus MCP tool via the Tailscale tunnel proxy.
#
# Written for task #404 (tests/test_385_integration_system.py, layer 6),
# which calls: bus-call.sh <tool> <json-arguments>
# and parses stdout as the JSON-RPC response.
#
# Supported tools (allowlist):
#   read-only: bus_agents, bus_list_tasks, bus_inbox,
#              workspace_list_files, workspace_get_file
#   write:     bus_create_task, bus_comment_task, bus_claim_task,
#              bus_complete_task, bus_send, workspace_put_file
# (bus_send is the watchdog's report channel to chovy.)
# (workspace_* kept because fleet put scripts verify uploads with
# bus-call.sh workspace_get_file; large puts still go through the
# dedicated put scripts, argv cannot carry 100KB+ base64.)
# Write tools need explicit confirmation: BUS_CALL_ALLOW_WRITE=1
# (test_385's bus() helper sets it for its own write calls).
# Anything else is rejected before any request is sent.
#
# Credentials are read at runtime only, never printed, never embedded:
#   bus key:     $BUS_KEY_FILE   or <script-dir>/relay-key.txt
#   agent token: $BUS_TOKEN_FILE or <script-dir>/chovy-agent-token.txt
# (same layout as fleet_state.py: the key files live next to the script.)
#
# Transport: POST $BUS_URL (default http://100.126.115.63:8377/mcp),
# JSON-RPC method "tools/call", via the tunnel proxy derived from
# HTTPS_PROXY with its port replaced by 3130 (same as fleet_state.py).
# Without HTTPS_PROXY the request goes direct.
#
# Dry run (for tests): BUS_CALL_DRY_RUN=1 prints the request envelope
# (URL, proxy, masked headers, JSON-RPC body with the token masked)
# instead of sending anything.
#
# Exit codes: 0 ok; 1 transport failure; 2 usage/config error;
# 3 write not confirmed.
set -u

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUS_URL="${BUS_URL:-http://100.126.115.63:8377/mcp}"
KEY_FILE="${BUS_KEY_FILE:-$DIR/relay-key.txt}"
TOKEN_FILE="${BUS_TOKEN_FILE:-$DIR/chovy-agent-token.txt}"

die() { printf 'bus-call: error: %s\n' "$1" >&2; exit "${2:-2}"; }

[ $# -ge 1 ] && [ $# -le 2 ] || die "usage: bus-call.sh <tool> [json-arguments]" 2
TOOL="$1"
if [ $# -ge 2 ]; then ARGS="$2"; else ARGS='{}'; fi

case "$TOOL" in
    bus_agents|bus_list_tasks|bus_inbox|workspace_list_files|workspace_get_file) ;;
    bus_create_task|bus_comment_task|bus_claim_task|bus_complete_task|bus_send|workspace_put_file)
        case "${BUS_CALL_ALLOW_WRITE:-}" in
            1|yes|true) ;;
            *) die "write tool '$TOOL' needs explicit confirmation (BUS_CALL_ALLOW_WRITE=1); refusing" 3 ;;
        esac
        ;;
    *) die "unknown tool: $TOOL" 2 ;;
esac

[ -r "$KEY_FILE" ] || die "cannot read bus key file: $KEY_FILE" 2
[ -r "$TOKEN_FILE" ] || die "cannot read agent token file: $TOKEN_FILE" 2
BUS_KEY="$(tr -d '[:space:]' < "$KEY_FILE")"
TOKEN="$(tr -d '[:space:]' < "$TOKEN_FILE")"
[ -n "$BUS_KEY" ] || die "bus key file is empty: $KEY_FILE" 2
[ -n "$TOKEN" ] || die "agent token file is empty: $TOKEN_FILE" 2

PAYLOAD="$(TOKEN="$TOKEN" TOOL="$TOOL" ARGS="$ARGS" python3 -c '
import json, os, sys
try:
    args = json.loads(os.environ["ARGS"])
except Exception as e:
    print("bus-call: error: arguments must be valid JSON: %s" % e, file=sys.stderr)
    sys.exit(2)
if not isinstance(args, dict):
    print("bus-call: error: arguments must be a JSON object", file=sys.stderr)
    sys.exit(2)
args.setdefault("token", os.environ["TOKEN"])
print(json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                  "params": {"name": os.environ["TOOL"], "arguments": args}}))
')" || exit $?

if [ -n "${HTTPS_PROXY:-}" ]; then
    # 3130 组网口不需 egress 凭证：只取 host，不带 userinfo（curl 会把
    # userinfo 转成 Proxy-Authorization 头；凭证轮换过期后请求会被拒，
    # 2026-12-09 22:49 轮定位；无凭证的请求始终通过）。
    _host="${HTTPS_PROXY#*://}"; _host="${_host##*@}"; _host="${_host%%:*}"
    TUNNEL_PROXY="http://${_host}:3130"
    PROXY_ARGS=(--proxy "$TUNNEL_PROXY")
else
    TUNNEL_PROXY=""
    PROXY_ARGS=()
fi

if [ "${BUS_CALL_DRY_RUN:-}" = "1" ]; then
    # Request envelope for tests: secrets masked, token presence flagged.
    PAYLOAD="$PAYLOAD" TUNNEL_PROXY="$TUNNEL_PROXY" BUS_URL="$BUS_URL" python3 -c '
import json, os
body = json.loads(os.environ["PAYLOAD"])
body["params"]["arguments"]["token"] = "***"
print(json.dumps({"dryRun": True, "url": os.environ["BUS_URL"],
                  "proxy": os.environ["TUNNEL_PROXY"] or None,
                  "headers": {"Content-Type": "application/json",
                              "x-bus-key": "***", "x-agent-token": "***"},
                  "tokenPresent": True, "body": body}, ensure_ascii=False))
'
    exit 0
fi

curl -sS --max-time 60 "${PROXY_ARGS[@]}" -X POST \
  -H "Content-Type: application/json" \
  -H "x-bus-key: $BUS_KEY" \
  -H "x-agent-token: $TOKEN" \
  -d "$PAYLOAD" \
  "$BUS_URL" || die "request failed (curl exit $?)" 1
