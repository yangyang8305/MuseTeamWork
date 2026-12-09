#!/bin/sh
# boot-tunnel-check.sh — 开机自检：恢复 /tmp 隧道文件。
#
# 任务 #746：VM 重启后 /tmp 被清空，a7a.sh 依赖的 /tmp/tunnel.py 与
# /tmp/askpass.sh 丢失后 SSH 不通。本脚本只做恢复，不验 SSH：
# 调用仓库根的 ensure_tunnel.sh --no-ssh（恢复逻辑归它，不重写），
# 把结果追加记到 logs/boot-tunnel-check.log（每次运行恰好一行）。
# 任一步失败都不阻塞开机：本脚本始终退出 0，只记日志。
# 不写、不打印任何密钥内容；日志只记结果摘要。
set -u

ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
LOG_DIR="$ROOT/logs"
LOG_FILE="$LOG_DIR/boot-tunnel-check.log"

mkdir -p "$LOG_DIR" 2>/dev/null || true

TS="$(date '+%Y-%m-%dT%H:%M:%S%z' 2>/dev/null || echo unknown)"

RESULT="failed"
SUMMARY="ensure_tunnel.sh not found"
if [ -x "$ROOT/ensure_tunnel.sh" ]; then
    if OUT="$("$ROOT/ensure_tunnel.sh" --no-ssh 2>&1)"; then
        case "$OUT" in
            *restored*) RESULT="restored" ;;
            *)           RESULT="ok" ;;
        esac
    else
        RESULT="failed"
    fi
    # 日志只留摘要：把多行输出压成一行、去掉多余空白，不含密钥。
    SUMMARY="$(printf '%s' "$OUT" | tr '\n' ';' | tr -s ' ' | sed 's/^ *//;s/ *$//' | cut -c1-200)"
    [ -n "$SUMMARY" ] || SUMMARY="(no output)"
fi

printf '%s %s %s\n' "$TS" "$RESULT" "$SUMMARY" >> "$LOG_FILE" 2>/dev/null || true
exit 0
