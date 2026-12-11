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
#
# #942 补齐（控制台总览另一半）：每次运行在日志/stdout 之外，把
# {at, result, summary} 写成本地 boot-tunnel-latest.json
# （ok/restored→PASS，failed→FAIL；at 为带时区 ISO8601；summary
# 沿用上方脱敏摘要并截断 200 字内），并尝试上传共享区供控制台
# 经 /api/ws/file?path=boot-tunnel-latest.json 读取。
# 上传落名：fleet_file.py put 的共享名恒为 <文件名>.b64（内容为
# base64 文本），且写的是中转共享区；控制台 /api/ws/file 读的是
# fleet-ws 工作区根目录的原始名 boot-tunnel-latest.json，两处
# 都对不上（#942 实测：只有 .b64 时控制台原始名 404）。故上传
# 分两步：先 fleet_file.py put --force（既有引用通道），再向
# fleet-ws（默认 http://100.126.115.63:8378，可用
# BOOT_TUNNEL_FLEET_WS_URL 覆盖）PUT /files/boot-tunnel-latest.json
# 原样写入；x-fleet-token 只从既有 token 文件读（
# BOOT_TUNNEL_FLEET_TOKEN_FILE 指定，或脚本目录 / $HOME 下的
# fleet-ws-token.txt），不打印、不落日志，找不到就跳过这步。
# BOOT_TUNNEL_UPLOAD=0/no/false/off 可关上传（默认开，供离线测试）；
# BOOT_TUNNEL_UPLOAD_CMD 可覆盖上传命令（$1 为本地 json 路径，
# 供测试注入成功/失败）。上传任何一步失败都不阻塞：仍退出 0，
# 日志与 stdout 行为不变（上传输出全部抑制）。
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

# #942：本地 boot-tunnel-latest.json + 尝试上传（失败不阻塞）。
case "$RESULT" in
    ok|restored) JSON_RESULT="PASS" ;;
    *)           JSON_RESULT="FAIL" ;;
esac
AT="$(date '+%Y-%m-%dT%H:%M:%S%:z' 2>/dev/null || echo "$TS")"
# JSON 转义：反斜杠、引号、制表/回车先转义，其余控制字符去掉，
# 保证引号/反斜杠/控制字符不破格式。SUMMARY 已脱敏并截断 200 字。
JSON_SUMMARY="$(printf '%s' "$SUMMARY" | cut -c1-200 \
    | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' \
          -e 's/	/\\t/g' -e 's/\r/\\r/g' \
    | tr -d '\000-\010\013\014\016-\037\177')"
LATEST_FILE="$ROOT/boot-tunnel-latest.json"
TMP_JSON="$LATEST_FILE.tmp.$$"
if printf '{"at":"%s","result":"%s","summary":"%s"}\n' \
        "$AT" "$JSON_RESULT" "$JSON_SUMMARY" > "$TMP_JSON" 2>/dev/null; then
    mv "$TMP_JSON" "$LATEST_FILE" 2>/dev/null || rm -f "$TMP_JSON" 2>/dev/null
else
    rm -f "$TMP_JSON" 2>/dev/null || true
fi

UPLOAD="${BOOT_TUNNEL_UPLOAD:-1}"
case "$UPLOAD" in
    0|no|NO|false|FALSE|off|OFF) UPLOAD=0 ;;
    *) UPLOAD=1 ;;
esac
if [ "$UPLOAD" -eq 1 ] && [ -f "$LATEST_FILE" ]; then
    if [ -n "${BOOT_TUNNEL_UPLOAD_CMD:-}" ]; then
        sh -c "$BOOT_TUNNEL_UPLOAD_CMD" sh "$LATEST_FILE" \
            >/dev/null 2>&1 || true
    else
        # 第一步：既有 fleet_file.py put（落名 .b64，引用通道）。
        if [ -f "$ROOT/fleet_file.py" ] && command -v python3 >/dev/null 2>&1; then
            python3 "$ROOT/fleet_file.py" put --force "$LATEST_FILE" \
                >/dev/null 2>&1 || true
        fi
        # 第二步：fleet-ws 原始名原样写入，控制台才能按固定名读到。
        # token 只从既有文件读，不打印、不落日志。
        if command -v python3 >/dev/null 2>&1; then
            BOOT_TUNNEL_ROOT="$ROOT" python3 - "$LATEST_FILE" \
                >/dev/null 2>&1 <<'PYEOF' || true
import os, sys, urllib.request
root = os.environ["BOOT_TUNNEL_ROOT"]
candidates = [os.environ.get("BOOT_TUNNEL_FLEET_TOKEN_FILE", ""),
              os.path.join(root, "fleet-ws-token.txt"),
              os.path.expanduser("~/fleet-ws-token.txt")]
tok = ""
for path in candidates:
    if path and os.path.isfile(path):
        tok = open(path).read().strip()
        break
if not tok:
    sys.exit(1)
data = open(sys.argv[1], "rb").read()
base = os.environ.get("BOOT_TUNNEL_FLEET_WS_URL",
                      "http://100.126.115.63:8378").rstrip("/")
hp = os.environ.get("HTTPS_PROXY", "")
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0].split("/")[0] if hp else ""
proxy = "http://" + _host + ":3130" if _host else None
opener = urllib.request.build_opener(urllib.request.ProxyHandler(
    {"http": proxy, "https": proxy} if proxy else {}))
req = urllib.request.Request(
    base + "/files/boot-tunnel-latest.json", data=data, method="PUT",
    headers={"x-fleet-token": tok,
             "Content-Type": "application/json"})
with opener.open(req, timeout=30) as resp:
    resp.read()
PYEOF
        fi
    fi
fi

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
