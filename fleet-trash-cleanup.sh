#!/bin/sh
# fleet-trash-cleanup.sh — 任务 #785：每天调一次 fleet-ws 的 POST /trash/cleanup，
# 清除回收站里 deletedAt 超过 7 天的条目（服务端逻辑见任务 #774，清理明细由
# fleet-ws 记进工作区 .trash/cleanup.log；控制台审计 ws.trash-cleanup 由
# server-trash-cleanup-audit-785.patch 把该日志并入 /api/audit）。
#
# 鉴权：与 fleet-ws 其他接口一致，请求头 x-fleet-token。令牌绝不硬编码，
# 按以下顺序取（只取其一）：
#   1）环境变量 FLEET_WS_TOKEN（非空时直接用）；
#   2）环境变量 FLEET_WS_TOKEN_FILE 指定的文件；
#   3）默认令牌文件 "$HOME/fleet-ws-token.txt"（A7A 上以 radxa 运行时即
#      /home/radxa/fleet-ws-token.txt；文件须由总管事先放好，权限 600）。
# 令牌值只进请求头，绝不打印、不进日志、不出现在报错里。
#
# 管理令牌（#849 起 POST /trash/cleanup 要求）：环境变量
# FLEET_WS_ADMIN_TOKEN，或 FLEET_WS_ADMIN_TOKEN_FILE 指定文件，或默认
# 脚本同目录 / $HOME 下 fleet-ws-admin-token.txt。只进 x-fleet-admin-token
# 请求头，不打印。缺失时报错退出 1（服务端无令牌必回 403）。
#
# 服务地址：环境变量 FLEET_WS_BASE_URL，默认 http://100.126.115.63:8378。
#
# 用法：
#   fleet-trash-cleanup.sh [--dry-run] [--base-url URL] [--token-file PATH]
#   --dry-run 只打印将要做的事并校验令牌文件可读，不发任何请求。
# 退出码：0 清理成功（或干跑通过）；1 配置错误（令牌缺失/不可读）；
#        2 请求失败（连不上、非 2xx、响应解析失败）。
set -eu

BASE_URL="${FLEET_WS_BASE_URL:-http://100.126.115.63:8378}"
TOKEN="${FLEET_WS_TOKEN:-}"
TOKEN_FILE="${FLEET_WS_TOKEN_FILE:-$HOME/fleet-ws-token.txt}"
DRY_RUN=0
ADMIN_TOKEN="${FLEET_WS_ADMIN_TOKEN:-}"
ADMIN_TOKEN_FILE="${FLEET_WS_ADMIN_TOKEN_FILE:-}"

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1; shift ;;
    --base-url) BASE_URL="$2"; shift 2 ;;
    --token-file) TOKEN_FILE="$2"; shift 2 ;;
    --help|-h)
      echo "usage: $0 [--dry-run] [--base-url URL] [--token-file PATH]"
      exit 0 ;;
    *) echo "error: unknown argument: $1" >&2; exit 1 ;;
  esac
done

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

if [ -z "$TOKEN" ]; then
  if [ ! -r "$TOKEN_FILE" ]; then
    echo "error: token file not found or unreadable: $TOKEN_FILE" >&2
    echo "error: set FLEET_WS_TOKEN or FLEET_WS_TOKEN_FILE, or place the" >&2
    echo "error: fleet-ws token at the default path (ask chovy to re-issue it)" >&2
    exit 1
  fi
  TOKEN=$(tr -d '[:space:]' < "$TOKEN_FILE")
  if [ -z "$TOKEN" ]; then
    echo "error: token file is empty: $TOKEN_FILE" >&2
    exit 1
  fi
fi

if [ -z "$ADMIN_TOKEN" ]; then
  if [ -z "$ADMIN_TOKEN_FILE" ]; then
    SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
    if [ -r "$SCRIPT_DIR/fleet-ws-admin-token.txt" ]; then
      ADMIN_TOKEN_FILE="$SCRIPT_DIR/fleet-ws-admin-token.txt"
    else
      ADMIN_TOKEN_FILE="$HOME/fleet-ws-admin-token.txt"
    fi
  fi
  if [ ! -r "$ADMIN_TOKEN_FILE" ]; then
    echo "error: admin token file not found or unreadable: $ADMIN_TOKEN_FILE" >&2
    echo "error: set FLEET_WS_ADMIN_TOKEN or FLEET_WS_ADMIN_TOKEN_FILE" >&2
    exit 1
  fi
  ADMIN_TOKEN=$(tr -d '[:space:]' < "$ADMIN_TOKEN_FILE")
  if [ -z "$ADMIN_TOKEN" ]; then
    echo "error: admin token file is empty: $ADMIN_TOKEN_FILE" >&2
    exit 1
  fi
fi

URL="$BASE_URL/trash/cleanup"
if [ "$DRY_RUN" -eq 1 ]; then
  log "dry-run: would POST $URL with x-fleet-token from ${FLEET_WS_TOKEN_FILE:-$TOKEN_FILE} (token value not shown)"
  log "dry-run: no request sent"
  exit 0
fi

# 响应体写临时文件，不进 argv、不进日志原文（只解析出数字与路径）。
TMP=$(mktemp)
trap 'rm -f "$TMP"' EXIT INT TERM
HTTP_CODE=$(curl -sS -o "$TMP" -w '%{http_code}' -X POST \
  -H "x-fleet-token: $TOKEN" \
  -H "x-fleet-admin-token: $ADMIN_TOKEN" \
  --max-time 30 "$URL") || {
  echo "error: POST $URL failed (curl exit $?)" >&2
  exit 2
}
if [ "$HTTP_CODE" != "200" ]; then
  echo "error: POST $URL returned HTTP $HTTP_CODE: $(head -c 200 "$TMP")" >&2
  exit 2
fi

# 解析 {removed: [...], kept: N}：只用 python3 标准库；解析失败即报错。
SUMMARY=$(python3 - "$TMP" <<'PYEOF' || echo PARSE_ERROR
import json, sys
try:
    doc = json.load(open(sys.argv[1], encoding="utf-8"))
    removed = doc.get("removed", [])
    kept = doc.get("kept", 0)
    paths = [e.get("path", "?") for e in removed if isinstance(e, dict)]
    print("removed=%d kept=%d" % (len(paths), kept))
    for p in paths:
        print("removed-path: %s" % p)
except Exception as e:
    print("PARSE_ERROR %s" % e, file=sys.stderr)
    sys.exit(1)
PYEOF
)
case "$SUMMARY" in
  PARSE_ERROR*) echo "error: could not parse cleanup response" >&2; exit 2 ;;
esac
FIRST_LINE=$(printf '%s\n' "$SUMMARY" | head -n 1)
log "trash cleanup: $FIRST_LINE"
printf '%s\n' "$SUMMARY" | tail -n +2 | while IFS= read -r line; do log "$line"; done
exit 0
