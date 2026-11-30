#!/usr/bin/env bash
# fleet-browser-template.sh -- 通用成员浏览器启动模板
#
# 以 worker-02 的浏览器启动脚本为蓝本：先起 Xvfb 虚拟显示，再 exec 启动
# Chrome（远程调试端口 + 专属 profile 目录），打开 https://muse.ai。
#
# 用法：
#   fleet-browser-template.sh <成员编号> [--dry-run] [--force]
#   fleet-browser-template.sh --help
#
# 成员编号：1~2 位数字，可带前导零，如 02、03。
# 按编号推导（与蓝本一致）：
#   profile 目录：/home/radxa/fleet-browsers/worker-NN/profile
#   CDP 端口：    9221 + 编号（02 -> 9223，03 -> 9224）
#   Xvfb 显示：   :97 + 编号（02 -> :99，03 -> :100）
#
# 选项：
#   --dry-run  只打印将执行的命令，不启动任何进程、不写任何文件。
#   --force    profile 目录已存在时仍继续启动（默认拒绝启动）。
#   --help     打印用法并退出。
#
# 安全保护：profile 目录已存在时默认拒绝启动，避免误用他人已建好的
# profile；只有确认是该成员自己的旧 profile 时才加 --force 重启。
set -u

PROG="$(basename "$0")"
CHROME="/home/radxa/fleet-browsers/cft/chrome-linux-arm64/chrome"
BROWSERS_BASE="/home/radxa/fleet-browsers"
URL="https://muse.ai"

usage() {
    cat <<EOF
用法：$PROG <成员编号> [--dry-run] [--force]
       $PROG --help

成员编号：1~2 位数字，如 02、03。
按编号推导：
  profile 目录  /home/radxa/fleet-browsers/worker-NN/profile
  CDP 端口      9221 + 编号（02 -> 9223，03 -> 9224）
  Xvfb 显示     :97 + 编号（02 -> :99，03 -> :100）

选项：
  --dry-run  只打印将执行的命令，不启动任何进程、不写任何文件
  --force    profile 目录已存在时仍继续启动（默认拒绝启动）
  --help     打印用法并退出
EOF
}

DRY_RUN=0
FORCE=0
MEMBER=""

while [ $# -gt 0 ]; do
    case "$1" in
        --dry-run) DRY_RUN=1; shift ;;
        --force)   FORCE=1; shift ;;
        --help|-h) usage; exit 0 ;;
        --*) echo "未知选项：$1" >&2; usage >&2; exit 2 ;;
        *)
            if [ -n "$MEMBER" ]; then
                echo "多余参数：$1" >&2; usage >&2; exit 2
            fi
            MEMBER="$1"; shift ;;
    esac
done

if [ -z "$MEMBER" ]; then
    echo "缺少成员编号" >&2; usage >&2; exit 2
fi

case "$MEMBER" in
    ''|*[!0-9]*)
        echo "成员编号须为数字：$MEMBER" >&2; exit 2 ;;
esac

N=$((10#$MEMBER))
if [ "$N" -lt 1 ] || [ "$N" -gt 99 ]; then
    echo "成员编号须在 01~99 之间：$MEMBER" >&2; exit 2
fi

NN="$(printf '%02d' "$N")"
DISPLAY_NUM=$((97 + N))
CDP_PORT=$((9221 + N))
PROFILE="${BROWSERS_BASE}/worker-${NN}/profile"

CMD_XVFB="Xvfb :${DISPLAY_NUM} -screen 0 1280x900x24 -nolisten tcp"
CMD_CHROME="${CHROME} --remote-debugging-port=${CDP_PORT} --remote-debugging-address=127.0.0.1 --user-data-dir=${PROFILE} --no-sandbox --disable-dev-shm-usage --disable-extensions --hide-crash-restore-bubble --mute-audio --no-first-run --window-size=1280,860 ${URL}"

if [ "$DRY_RUN" -eq 1 ]; then
    printf 'export DISPLAY=:%s\n' "$DISPLAY_NUM"
    printf '%s &\n' "$CMD_XVFB"
    printf 'sleep 1\n'
    printf 'exec %s\n' "$CMD_CHROME"
    exit 0
fi

if [ -e "$PROFILE" ] && [ "$FORCE" -eq 0 ]; then
    echo "拒绝启动：profile 目录已存在：$PROFILE" >&2
    echo "确认是该成员自己的旧 profile 后可加 --force 重启。" >&2
    exit 3
fi

export DISPLAY=":${DISPLAY_NUM}"
$CMD_XVFB &
sleep 1
exec $CMD_CHROME
