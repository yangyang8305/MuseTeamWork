#!/usr/bin/env bash
# tests/test_selfcheck.sh — join-setup-v2.sh 自检判定逻辑的桩数据测试。
#
# 用法（在 task-713 目录，或任意目录，脚本自行定位 v2 脚本）：
#   bash tests/test_selfcheck.sh
#
# 做法：从 join-setup-v2.sh 里抽出 selfcheck-lib 段（标记行之间）并 source，
# 再用桩 mcp / curl_proxy 跑判定逻辑与报告形状；不联网、不碰真实令牌。
# 断言用“桩数据”覆盖：心跳 lastSeen 推进／不变／取不到、令牌 HTTP 200／401／
# 无响应、看门狗标记有／无 enabled、三项全过与任一项失败的报告形状、
# dry-run 下零接口调用、桩环境下 run_selfcheck 全流程。
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
V2="$SCRIPT_DIR/join-setup-v2.sh"
[ -f "$V2" ] || { echo "FAIL - 找不到 $V2"; exit 1; }

pass=0; fail=0
ok() { # ok <描述> <命令...>
  local desc="$1"; shift
  if "$@" >/dev/null 2>&1; then pass=$((pass+1)); echo "ok - $desc";
  else fail=$((fail+1)); echo "FAIL - $desc"; fi
}
not_ok() { # not_ok <描述> <命令...>：期望命令返回非零
  local desc="$1"; shift
  if "$@" >/dev/null 2>&1; then fail=$((fail+1)); echo "FAIL - $desc（期望失败却通过）";
  else pass=$((pass+1)); echo "ok - $desc"; fi
}
has() { grep -qF -- "$2" "$1"; }        # has <文件> <子串>
nothas() { ! grep -qF -- "$2" "$1"; }   # nothas <文件> <子串>

# --- 抽出自检库段 ---
LIB_TMP=$(mktemp)
trap 'rm -rf "$TMPD" "$LIB_TMP" "$CALL_LOG" 2>/dev/null' EXIT
awk '/selfcheck-lib-begin/{f=1;next} /selfcheck-lib-end/{f=0} f' "$V2" > "$LIB_TMP"
[ -s "$LIB_TMP" ] || { echo "FAIL - 抽不出 selfcheck-lib 段"; exit 1; }

CALL_LOG=$(mktemp)
TMPD=$(mktemp -d)
STUB_AGENT="worker-99"
STUB_BEFORE="2026-12-09T07:00:00.000Z"
STUB_AFTER="2026-12-09T07:01:00.000Z"
STUB_WS_CODE="200"

# --- 桩：联网调用先记日志再返回设定好的假数据 ---
mcp() {
  echo "mcp $*" >> "$CALL_LOG"
  case "$1" in
    bus_agents) printf '{"agents":[{"name":"%s","lastSeenAt":"%s"}]}' "$STUB_AGENT" "$STUB_BEFORE";;
    bus_heartbeat) printf '{"agent":{"name":"%s","lastSeenAt":"%s"}}' "$STUB_AGENT" "$STUB_AFTER";;
    *) return 1;;
  esac
}
curl_proxy() {
  echo "curl $*" >> "$CALL_LOG"
  local args="$*" out="" prev=""
  for a in "$@"; do if [ "$prev" = "-o" ]; then out="$a"; fi; prev="$a"; done
  case "$args" in
    *"/list"*) printf '%s' "$STUB_WS_CODE"; return 0;;
    *"-X PUT"*) printf '200'; return 0;;
    *"/files/onboarding-selfcheck-"*)
      if [ -n "$out" ]; then cat "$STUB_REPORT_LOCAL" > "$out"; else cat "$STUB_REPORT_LOCAL"; fi
      return 0;;
    *) printf '404'; return 0;;
  esac
}

# shellcheck disable=SC1090
. "$LIB_TMP"

# --- 1. 心跳判定 ---
ok "心跳：lastSeen 推进 → 通过" sc_heartbeat_decide "$STUB_BEFORE" "$STUB_AFTER"
not_ok "心跳：lastSeen 不变 → 失败" sc_heartbeat_decide "$STUB_BEFORE" "$STUB_BEFORE"
not_ok "心跳：心跳前取不到 → 失败" sc_heartbeat_decide "" "$STUB_AFTER"
not_ok "心跳：心跳后取不到 → 失败" sc_heartbeat_decide "$STUB_BEFORE" ""

# --- 2. 共享工作区令牌判定 ---
ok "令牌：HTTP 200 → 通过" sc_ws_decide "200"
not_ok "令牌：HTTP 401 → 失败" sc_ws_decide "401"
not_ok "令牌：无响应 → 失败" sc_ws_decide ""

# --- 3. 看门狗判定 ---
ok "看门狗：标记含 enabled → 通过" sc_watchdog_decide "ghostbus-worker-99-watchdog every-20-min enabled"
ok "看门狗：登记含 enabled: true → 通过" sc_watchdog_decide "id: ghostbus-worker-99-watchdog
enabled: true"
not_ok "看门狗：无证据 → 失败" sc_watchdog_decide ""
not_ok "看门狗：标记为 disabled → 失败" sc_watchdog_decide "ghostbus-worker-99-watchdog every-20-min disabled"

# --- 4. 总体判定 ---
ok "总体：3 通过 → 通过" test "$(sc_overall 3 0)" = "通过"
ok "总体：2 通过 1 失败 → 失败" test "$(sc_overall 2 0)" = "失败"
ok "总体：3 未执行 → 未执行" test "$(sc_overall 0 3)" = "未执行"

# --- 5. 报告形状：三项全过 ---
R_ALL="$TMPD/report-all.md"
sc_write_report "$R_ALL" "99" "worker-99" \
  "通过" "核对方式：bus_heartbeat 前后 bus_agents lastSeenAt 对比（A → B）" \
  "通过" "核对方式：凭令牌调 fleet-ws /list，HTTP 200" \
  "通过" "核对方式：标记文件 watchdog-cron.txt（内容含 enabled）"
ok "报告全过：总体为通过" has "$R_ALL" "总体：通过（通过 3/3）"
ok "报告全过：三项均为通过" test "$(grep -c "通过" "$R_ALL")" -ge 4
ok "报告全过：无失败字样" nothas "$R_ALL" "失败"

# --- 6. 报告形状：任一项失败 ---
R_ONE="$TMPD/report-one-fail.md"
sc_write_report "$R_ONE" "99" "worker-99" \
  "通过" "核对方式：bus_heartbeat 前后 bus_agents lastSeenAt 对比（A → B）" \
  "失败" "核对方式：令牌文件不存在（总管尚未下发）" \
  "通过" "核对方式：标记文件 watchdog-cron.txt（内容含 enabled）"
ok "报告有失败：总体为失败" has "$R_ONE" "总体：失败（通过 2/3）"
ok "报告有失败：失败项如实写出" has "$R_ONE" "共享工作区令牌：失败 — 核对方式：令牌文件不存在"

# --- 7. dry-run：零接口调用，三项写“未执行” ---
mcp() { echo "mcp $*" >> "$CALL_LOG"; return 1; }
curl_proxy() { echo "curl $*" >> "$CALL_LOG"; return 1; }
export NN="99" AGENT="worker-99" TOKEN="stub-token" DRY_RUN=1
export DIR="$TMPD/home" WS_BASE="http://127.0.0.1:9" BASE="http://127.0.0.1:9"
: > "$CALL_LOG"
run_selfcheck > "$TMPD/dryrun.out" 2>&1; rc=$?
ok "dry-run：run_selfcheck 返回 0" test "$rc" = 0
R_DRY="$TMPD/home/onboarding-selfcheck-99.md"
ok "dry-run：报告已写" test -s "$R_DRY"
ok "dry-run：三项均为未执行" test "$(grep -c "未执行" "$R_DRY")" -ge 4
ok "dry-run：零接口调用" test ! -s "$CALL_LOG"

# --- 8. 桩环境全流程：三项全过且上传读回核对 ---
# 恢复可用的桩（第 7 节把桩改成了“调用即错”以验证 dry-run 零调用）
mcp() {
  echo "mcp $*" >> "$CALL_LOG"
  case "$1" in
    bus_agents) printf '{"agents":[{"name":"%s","lastSeenAt":"%s"}]}' "$STUB_AGENT" "$STUB_BEFORE";;
    bus_heartbeat) printf '{"agent":{"name":"%s","lastSeenAt":"%s"}}' "$STUB_AGENT" "$STUB_AFTER";;
    *) return 1;;
  esac
}
curl_proxy() {
  echo "curl $*" >> "$CALL_LOG"
  local args="$*" out="" prev=""
  for a in "$@"; do if [ "$prev" = "-o" ]; then out="$a"; fi; prev="$a"; done
  case "$args" in
    *"/list"*) printf '%s' "$STUB_WS_CODE"; return 0;;
    *"-X PUT"*) printf '200'; return 0;;
    *"/files/onboarding-selfcheck-"*)
      if [ -n "$out" ]; then cat "$STUB_REPORT_LOCAL" > "$out"; else cat "$STUB_REPORT_LOCAL"; fi
      return 0;;
    *) printf '404'; return 0;;
  esac
}
export DRY_RUN=0
printf '%s' "stub-token" > "$TMPD/fleet-ws-token.txt"
export WS_TOKEN_FILE="$TMPD/fleet-ws-token.txt"
printf '%s' "ghostbus-worker-99-watchdog every-20-min enabled" > "$TMPD/home/watchdog-cron.txt"
STUB_REPORT_LOCAL="$TMPD/home/onboarding-selfcheck-99.md"
: > "$CALL_LOG"
run_selfcheck > "$TMPD/live.out" 2>&1; rc=$?
ok "全流程：run_selfcheck 返回 0" test "$rc" = 0
ok "全流程：报告已写" test -s "$STUB_REPORT_LOCAL"
ok "全流程：三项均为通过" test "$(grep -c "通过" "$STUB_REPORT_LOCAL")" -ge 4
ok "全流程：上传成功并读回核对" has "$TMPD/live.out" "上传：成功（已读回核对）"
ok "全流程：心跳调了 bus_heartbeat" has "$CALL_LOG" "bus_heartbeat"
ok "全流程：令牌调了 fleet-ws /list" has "$CALL_LOG" "/list"
ok "全流程：报告 PUT 到了共享工作区" has "$CALL_LOG" "-X PUT"

echo ""
echo "通过 $pass 项，失败 $fail 项（共 $((pass+fail)) 项）"
[ "$fail" = 0 ]
