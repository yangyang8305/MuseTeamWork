#!/bin/sh
# #942 tests: boot-tunnel-check.sh writes boot-tunnel-latest.json
# {at,result,summary} and attempts upload (disable-able, failure
# never blocks). Offline: upload is stubbed via
# BOOT_TUNNEL_UPLOAD_CMD / BOOT_TUNNEL_UPLOAD=0; no network.
#
# Usage: sh tests/test_boot_tunnel_latest_942.sh
# Baseline comparison: BOOT_TUNNEL_SCRIPT=/path/to/baseline.sh \
#   sh tests/test_boot_tunnel_latest_942.sh   (expect >=4 failures)
set -u
HERE="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
SCRIPT="${BOOT_TUNNEL_SCRIPT:-$HERE/../boot-tunnel-check.sh}"
PASS_N=0; FAIL_N=0
ok()   { PASS_N=$((PASS_N+1)); printf 'ok   %s\n' "$1"; }
bad()  { FAIL_N=$((FAIL_N+1)); printf 'FAIL %s\n' "$1"; }
check() { # check <name> <condition...>
    name="$1"; shift
    if "$@" >/dev/null 2>&1; then ok "$name"; else bad "$name"; fi
}

# run_case <ensure-body|MISSING> [extra env assignments...]
# Sets SANDBOX, STDOUT, EXIT_CODE. Upload off unless overridden.
run_case() {
    body="$1"; shift
    SANDBOX="$(mktemp -d)"
    cp "$SCRIPT" "$SANDBOX/boot-tunnel-check.sh"
    if [ "$body" != "MISSING" ]; then
        printf '#!/bin/sh\n%s\n' "$body" > "$SANDBOX/ensure_tunnel.sh"
        chmod +x "$SANDBOX/ensure_tunnel.sh"
    fi
    STDOUT="$(cd "$SANDBOX" && env BOOT_TUNNEL_UPLOAD=0 "$@" \
        sh ./boot-tunnel-check.sh 2>/dev/null)"
    EXIT_CODE=$?
}
json_field() { # json_field <file> <key>
    python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])' \
        "$1" "$2" 2>/dev/null
}
json_ok() { python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert set(d)=={"at","result","summary"}' "$1" 2>/dev/null; }

# 1. ok -> PASS, fields complete, at parseable ISO with tz
run_case 'echo "tunnel ok"'
check "ok: json parseable, fields exactly at/result/summary" \
    json_ok "$SANDBOX/boot-tunnel-latest.json"
[ "$(json_field "$SANDBOX/boot-tunnel-latest.json" result)" = "PASS" ] \
    && ok "ok -> PASS" || bad "ok -> PASS"
check "at is ISO8601 with timezone" python3 -c \
    'import json,sys,datetime; d=json.load(open(sys.argv[1])); t=datetime.datetime.fromisoformat(d["at"]); assert t.tzinfo is not None' \
    "$SANDBOX/boot-tunnel-latest.json"

# 2. restored -> PASS
run_case 'echo "restored /tmp files"'
[ "$(json_field "$SANDBOX/boot-tunnel-latest.json" result)" = "PASS" ] \
    && ok "restored -> PASS" || bad "restored -> PASS"

# 3. ensure failure -> FAIL, still exit 0
run_case 'echo "boom"; exit 1'
[ "$(json_field "$SANDBOX/boot-tunnel-latest.json" result)" = "FAIL" ] \
    && ok "ensure exit 1 -> FAIL" || bad "ensure exit 1 -> FAIL"
[ "$EXIT_CODE" -eq 0 ] && ok "failure still exits 0" || bad "failure still exits 0"

# 4. missing ensure_tunnel.sh -> FAIL with summary
run_case 'MISSING'
[ "$(json_field "$SANDBOX/boot-tunnel-latest.json" result)" = "FAIL" ] \
    && ok "missing ensure -> FAIL" || bad "missing ensure -> FAIL"

# 5. summary redaction: token/Bearer values never land in json
run_case 'echo "token=supersecretvalue Bearer abcdefghij done"'
if grep -q 'supersecretvalue\|abcdefghij' "$SANDBOX/boot-tunnel-latest.json" 2>/dev/null; then
    bad "summary redacted in json"
else
    ok "summary redacted in json"
fi

# 6. quote / backslash / tab / control char do not break JSON
run_case 'printf "say \"hi\" back\\slash tab\there ctrl\001end\n"'
check "quote/backslash/control: json still parseable" \
    json_ok "$SANDBOX/boot-tunnel-latest.json"
case "$(json_field "$SANDBOX/boot-tunnel-latest.json" summary)" in
    *'"hi"'*'back\slash'*) ok "quote/backslash preserved in summary" ;;
    *) bad "quote/backslash preserved in summary" ;;
esac

# 7. summary truncated to 200 chars
run_case 'python3 -c "print(\"x\"*500)"'
check "summary <= 200 chars" python3 -c \
    'import json,sys; assert len(json.load(open(sys.argv[1]))["summary"])<=200' \
    "$SANDBOX/boot-tunnel-latest.json"

# 8. upload off: upload command is never invoked (no network path)
MARKER="$(mktemp -u)"
run_case 'echo ok' BOOT_TUNNEL_UPLOAD=0 \
    BOOT_TUNNEL_UPLOAD_CMD="touch $MARKER"
[ ! -e "$MARKER" ] && ok "upload off: command not invoked" \
    || bad "upload off: command not invoked"

# 9. upload failure: exit 0, json + log still written
run_case 'echo ok' BOOT_TUNNEL_UPLOAD=1 \
    BOOT_TUNNEL_UPLOAD_CMD='exit 1'
if [ "$EXIT_CODE" -eq 0 ] && [ -f "$SANDBOX/boot-tunnel-latest.json" ] \
   && [ -s "$SANDBOX/logs/boot-tunnel-check.log" ]; then
    ok "upload failure: exit 0, json and log written"
else
    bad "upload failure: exit 0, json and log written"
fi

# 10. upload command receives the exact-named json, valid at call time
COPY="$(mktemp -u)"
run_case 'echo ok' BOOT_TUNNEL_UPLOAD=1 \
    BOOT_TUNNEL_UPLOAD_CMD="cp \"\$1\" $COPY; basename \"\$1\" > $COPY.name"
if [ "$(cat "$COPY.name" 2>/dev/null)" = "boot-tunnel-latest.json" ] \
   && json_ok "$COPY"; then
    ok "upload receives boot-tunnel-latest.json, valid json"
else
    bad "upload receives boot-tunnel-latest.json, valid json"
fi

# 11. log/stdout regression: exactly one stdout line, same as log line,
#     original "<ts> <result> <summary>" shape
run_case 'echo "tunnel ok"'
LOG_LINE="$(cat "$SANDBOX/logs/boot-tunnel-check.log" 2>/dev/null)"
if [ "$STDOUT" = "$LOG_LINE" ] \
   && printf '%s' "$STDOUT" | grep -Eq '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]{8}[+-][0-9]{4} ok tunnel ok$'; then
    ok "log/stdout one line, original format"
else
    bad "log/stdout one line, original format"
fi

printf '%s passed, %s failed (script: %s)\n' "$PASS_N" "$FAIL_N" "$SCRIPT"
[ "$FAIL_N" -eq 0 ]
