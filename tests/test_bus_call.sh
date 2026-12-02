#!/usr/bin/env bash
# tests/test_bus_call.sh - bus-call.sh 自测（任务 #404）。
# 跑法：在 work-404/ 下运行 `bash tests/test_bus_call.sh`。
# 全部用假密钥文件 + BUS_CALL_DRY_RUN=1，不发任何现网请求；
# 现网调用由总管在交付后实测。
# 用法/配置/写确认/请求构造共 17 项。
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUS_CALL="$SCRIPT_DIR/bus-call.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

FAKE_KEY="FAKE-BUS-KEY-404-TEST"
FAKE_TOKEN="FAKE-AGENT-TOKEN-404-TEST"
printf '%s' "$FAKE_KEY" > "$TMP/relay-key.txt"
printf '%s' "$FAKE_TOKEN" > "$TMP/chovy-agent-token.txt"

PASS=0
FAIL=0
run_case() { # run_case <name> <expected-exit> <command...>
    local name="$1" want="$2"; shift 2
    local out rc
    out="$("$@" 2>&1)"; rc=$?
    if [ "$rc" = "$want" ]; then
        PASS=$((PASS+1)); echo "[PASS] $name"
    else
        FAIL=$((FAIL+1)); echo "[FAIL] $name :: want exit $want, got $rc :: ${out:0:300}"
    fi
}

env_base() {
    env -i PATH="$PATH" HOME="$HOME" \
        BUS_KEY_FILE="$TMP/relay-key.txt" \
        BUS_TOKEN_FILE="$TMP/chovy-agent-token.txt" \
        BUS_URL="http://100.126.115.63:8377/mcp" \
        HTTPS_PROXY="http://127.0.0.1:18080" \
        BUS_CALL_DRY_RUN=1 "$@"
}

# 1. 无参数：用法错误
run_case "T01-no-args-usage-error" 2 env_base "$BUS_CALL"
# 2. 参数过多：用法错误
run_case "T02-too-many-args" 2 env_base "$BUS_CALL" bus_list_tasks '{}' extra
# 3. 未知命令：报错，不发请求
run_case "T03-unknown-tool" 2 env_base "$BUS_CALL" bus_nope '{}'
# 4. 参数不是合法 JSON：报错
run_case "T04-invalid-json-args" 2 env_base "$BUS_CALL" bus_list_tasks '{bad'
# 5. 参数不是 JSON 对象：报错
run_case "T05-non-object-args" 2 env_base "$BUS_CALL" bus_list_tasks '[1,2]'
# 6. 密钥文件缺失：干净报错
run_case "T06-missing-key-file" 2 env -i PATH="$PATH" HOME="$HOME" \
    BUS_KEY_FILE="$TMP/no-such-key.txt" BUS_TOKEN_FILE="$TMP/chovy-agent-token.txt" \
    BUS_CALL_DRY_RUN=1 "$BUS_CALL" bus_list_tasks '{}'
# 7. token 文件缺失：干净报错
run_case "T07-missing-token-file" 2 env -i PATH="$PATH" HOME="$HOME" \
    BUS_KEY_FILE="$TMP/relay-key.txt" BUS_TOKEN_FILE="$TMP/no-such-token.txt" \
    BUS_CALL_DRY_RUN=1 "$BUS_CALL" bus_list_tasks '{}'
# 8. 密钥文件为空：报错
: > "$TMP/empty-key.txt"
run_case "T08-empty-key-file" 2 env -i PATH="$PATH" HOME="$HOME" \
    BUS_KEY_FILE="$TMP/empty-key.txt" BUS_TOKEN_FILE="$TMP/chovy-agent-token.txt" \
    BUS_CALL_DRY_RUN=1 "$BUS_CALL" bus_list_tasks '{}'

# 9-11. 只读调用请求构造正确（dry-run 信封）
check_dry() { # check_dry <name> <tool> <args-json> <expect-grep...>
    local name="$1" tool="$2" args="$3"; shift 3
    local out rc ok=1
    out="$(env_base "$BUS_CALL" "$tool" "$args" 2>&1)"; rc=$?
    [ "$rc" = 0 ] || ok=0
    for pat in "$@"; do echo "$out" | grep -Fq "$pat" || ok=0; done
    if [ "$ok" = 1 ]; then PASS=$((PASS+1)); echo "[PASS] $name";
    else FAIL=$((FAIL+1)); echo "[FAIL] $name :: rc=$rc :: ${out:0:400}"; fi
}
check_dry "T09-dryrun-list-tasks" bus_list_tasks '{}' \
    '"dryRun": true' '"url": "http://100.126.115.63:8377/mcp"' \
    '"proxy": "http://127.0.0.1:3130"' '"method": "tools/call"' \
    '"name": "bus_list_tasks"' '"token": "***"' '"tokenPresent": true'
check_dry "T10-dryrun-inbox-args" bus_inbox '{"agent": "worker-02", "unreadOnly": true}' \
    '"name": "bus_inbox"' '"agent": "worker-02"' '"unreadOnly": true'
check_dry "T11-dryrun-agents" bus_agents '{"agent": "worker-02"}' \
    '"name": "bus_agents"' '"agent": "worker-02"'

# 12. 写操作默认拒绝（即使 dry-run 也不发请求）
run_case "T12-write-denied-by-default" 3 env_base "$BUS_CALL" bus_claim_task '{"agent": "worker-01", "id": 1}'
# 13. 写操作显式确认后放行（请求构造正确）
out="$(env -i PATH="$PATH" HOME="$HOME" BUS_KEY_FILE="$TMP/relay-key.txt" \
    BUS_TOKEN_FILE="$TMP/chovy-agent-token.txt" BUS_URL="http://100.126.115.63:8377/mcp" \
    HTTPS_PROXY="http://127.0.0.1:18080" BUS_CALL_DRY_RUN=1 BUS_CALL_ALLOW_WRITE=1 \
    "$BUS_CALL" bus_complete_task '{"agent": "worker-01", "id": 1, "result": "385-OK"}' 2>&1)"; rc=$?
if [ "$rc" = 0 ] && echo "$out" | grep -Fq '"name": "bus_complete_task"' \
    && echo "$out" | grep -Fq '"result": "385-OK"'; then
    PASS=$((PASS+1)); echo "[PASS] T13-write-allowed-with-confirm"
else
    FAIL=$((FAIL+1)); echo "[FAIL] T13-write-allowed-with-confirm :: rc=$rc :: ${out:0:300}"
fi
# 14. 任何输出都不泄露密钥内容
out="$(env_base "$BUS_CALL" bus_list_tasks '{}' 2>&1; env_base "$BUS_CALL" bus_nope '{}' 2>&1; echo x)"
if echo "$out" | grep -Fq "$FAKE_KEY" || echo "$out" | grep -Fq "$FAKE_TOKEN"; then
    FAIL=$((FAIL+1)); echo "[FAIL] T14-no-secret-leak :: 假密钥出现在输出中"
else
    PASS=$((PASS+1)); echo "[PASS] T14-no-secret-leak"
fi
# 15. 共享区读文件请求构造正确（舰队 put 脚本用它读回核对）
check_dry "T15-dryrun-workspace-get-file" workspace_get_file '{"path": "test_385_integration_system.py.b64"}' \
    '"name": "workspace_get_file"' '"path": "test_385_integration_system.py.b64"'
# 16. 共享区写文件默认拒绝
run_case "T16-workspace-put-denied-by-default" 3 env_base "$BUS_CALL" workspace_put_file '{"path": "x.b64", "text": "eA=="}'
# 17. 回报消息 bus_send 显式确认后放行（看门狗向总管回报的通道）
out="$(env -i PATH="$PATH" HOME="$HOME" BUS_KEY_FILE="$TMP/relay-key.txt" \
    BUS_TOKEN_FILE="$TMP/chovy-agent-token.txt" BUS_URL="http://100.126.115.63:8377/mcp" \
    HTTPS_PROXY="http://127.0.0.1:18080" BUS_CALL_DRY_RUN=1 BUS_CALL_ALLOW_WRITE=1 \
    "$BUS_CALL" bus_send '{"agent": "worker-02", "to": "chovy", "body": "hi"}' 2>&1)"; rc=$?
if [ "$rc" = 0 ] && echo "$out" | grep -Fq '"name": "bus_send"' \
    && echo "$out" | grep -Fq '"to": "chovy"'; then
    PASS=$((PASS+1)); echo "[PASS] T17-send-allowed-with-confirm"
else
    FAIL=$((FAIL+1)); echo "[FAIL] T17-send-allowed-with-confirm :: rc=$rc :: ${out:0:300}"
fi

echo "== 汇总：$PASS 通过，$FAIL 失败，共 $((PASS+FAIL)) 项 =="
[ "$FAIL" = 0 ]
