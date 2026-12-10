#!/bin/sh
# boot-tunnel-check.sh — 开机自检：恢复 /tmp 隧道文件。
#
# 任务 #746：VM 重启后 /tmp 被清空，a7a.sh 依赖的 /tmp/tunnel.py 与
# /tmp/askpass.sh 丢失后 SSH 不通。本脚本只做恢复，不验 SSH：
# 调用仓库根的 ensure_tunnel.sh --no-ssh（恢复逻辑归它，不重写），
# 把结果追加记到 logs/boot-tunnel-check.log（每次运行恰好一行）。
# 任一步失败都不阻塞开机：本脚本始终退出 0，只记日志。
# 不写、不打印任何密钥内容；日志只记结果摘要，摘要里的
# token/key/password/secret/Bearer 值一律脱敏后再记（#865）。
#
# #865 补齐：
# - 日志轮转：追加后只保留最近 BOOT_TUNNEL_LOG_MAX_LINES 行
#   （默认 500；环境变量须为正整数，无效值回退 500），
#   防止日志无上限增长。轮转失败不影响退出码与本次日志行。
# - 失败可见：结果行同时打到 stdout（cron @reboot 可重定向到
#   文件或邮件），不再只有日志文件一处可见。
# 挂载办法见 README-865.md（cron @reboot 为准，不在本脚本内挂载）。
set -u

ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
LOG_DIR="$ROOT/logs"
LOG_FILE="$LOG_DIR/boot-tunnel-check.log"

LOG_MAX_LINES="${BOOT_TUNNEL_LOG_MAX_LINES:-500}"
case "$LOG_MAX_LINES" in
    ''|*[!0-9]*) LOG_MAX_LINES=500 ;;
esac
if [ "$LOG_MAX_LINES" -eq 0 ] 2>/dev/null; then
    LOG_MAX_LINES=500
fi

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
    # 日志只留摘要：把多行输出压成一行、去掉多余空白，并脱敏
    # 疑似密钥赋值，避免 ensure 输出意外带出令牌时落进日志。
    SUMMARY="$(printf '%s' "$OUT" | tr '\n' ';' | tr -s ' ' \
        | sed -E 's/((token|key|password|secret)[A-Za-z_-]*[=:][ ]?)[^ ;]+/\1REDACTED/Ig; s/(Bearer )[^ ;]+/\1REDACTED/Ig' \
        | sed 's/^ *//;s/ *$//' | cut -c1-200)"
    [ -n "$SUMMARY" ] || SUMMARY="(no output)"
fi

LINE="$TS $RESULT $SUMMARY"
printf '%s\n' "$LINE" >> "$LOG_FILE" 2>/dev/null || true
printf '%s\n' "$LINE"

# 日志轮转：超过上限时只留最近 LOG_MAX_LINES 行（先写临时文件
# 再 mv 覆盖；任一步失败都保留原日志，不阻塞开机）。
if [ -f "$LOG_FILE" ]; then
    LINES="$(wc -l < "$LOG_FILE" 2>/dev/null | tr -d ' ')"
    case "$LINES" in
        ''|*[!0-9]*) LINES=0 ;;
    esac
    if [ "$LINES" -gt "$LOG_MAX_LINES" ]; then
        TMP_LOG="$LOG_FILE.tmp.$$"
        if tail -n "$LOG_MAX_LINES" "$LOG_FILE" > "$TMP_LOG" 2>/dev/null; then
            mv "$TMP_LOG" "$LOG_FILE" 2>/dev/null || rm -f "$TMP_LOG" 2>/dev/null
        else
            rm -f "$TMP_LOG" 2>/dev/null || true
        fi
    fi
fi
exit 0
