#!/bin/bash
# ensure_tunnel.sh -- 轮次开头隧道自检与自动恢复。
#
# 背景：本机 VM 频繁重启，/tmp 随重启清空，a7a.sh 依赖的 /tmp/tunnel.py
# 与 /tmp/askpass.sh 丢失后 SSH 不通，每轮都要手工从持久副本拷回。
# 本脚本把这一步固定下来：缺失或内容不一致就从持久副本恢复，修好权限，
# 再验一次到 A7A 的 SSH 通道；只读不写持久副本，不打印任何密钥内容。
#
# 用法：./ensure_tunnel.sh [--no-ssh]
#   --no-ssh：跳过 SSH 通道检查（只做文件恢复）。
# 环境变量（供测试覆盖，正常使用不用设）：
#   FLEET_DIR     持久副本所在目录，默认脚本所在目录
#   FLEET_TMPDIR  目标目录，默认 /tmp
#   FLEET_A7A_SH  SSH 助手脚本，默认 $FLEET_DIR/a7a.sh
#   FLEET_SSH_RETRY_DELAY  SSH 首试失败后重试前的等待秒数，默认 5
# 退出码：全部通过 0，任一项失败 1。
set -u

FLEET_DIR="${FLEET_DIR:-$(cd "$(dirname "$0")" && pwd)}"
FLEET_TMPDIR="${FLEET_TMPDIR:-/tmp}"
FLEET_A7A_SH="${FLEET_A7A_SH:-$FLEET_DIR/a7a.sh}"
DO_SSH=1
if [ "${1:-}" = "--no-ssh" ]; then DO_SSH=0; fi

fail=0

ensure_file() {
    local name="$1" mode="$2"
    local src="$FLEET_DIR/$name" dst="$FLEET_TMPDIR/$name"
    if [ ! -f "$src" ]; then
        echo "$name: FAIL (persistent copy missing: $src)"
        fail=1
        return
    fi
    if [ ! -f "$dst" ]; then
        cp "$src" "$dst" || { echo "$name: FAIL (copy failed)"; fail=1; return; }
        echo "$name: restored"
    elif ! cmp -s "$src" "$dst"; then
        cp "$src" "$dst" || { echo "$name: FAIL (copy failed)"; fail=1; return; }
        echo "$name: restored (content differed)"
    else
        echo "$name: ok"
    fi
    if [ -n "$mode" ]; then
        chmod "$mode" "$dst" || { echo "$name: FAIL (chmod failed)"; fail=1; return; }
        local cur
        cur=$(stat -c %a "$dst" 2>/dev/null || stat -f %Lp "$dst" 2>/dev/null)
        if [ "$cur" != "$mode" ]; then
            echo "$name: FAIL (mode $cur, want $mode)"
            fail=1
        fi
    fi
}

ensure_file "tunnel.py" ""
ensure_file "askpass.sh" "700"

if [ "$DO_SSH" = "1" ]; then
    if [ ! -x "$FLEET_A7A_SH" ]; then
        echo "ssh: FAIL (a7a.sh not executable: $FLEET_A7A_SH)"
        fail=1
    else
        # SSH 首试失败只重试一次：组网代理偶发瞬断（proxy closed connection）
        # 时首试即 FAIL 是误报，本轮实测重试后即通；服务本身 inactive 时
        # 重试只是多等几秒，不改结论。
        ssh_ok=0
        out=""
        last=""
        attempt=1
        while [ "$attempt" -le 2 ]; do
            out=$("$FLEET_A7A_SH" 'systemctl is-active ghostbus' 2>&1) || true
            # 末尾非空行才是判定依据：首次 SSH 时 known_hosts 警告行会混进输出
            # （VM 重启后 /root 丢失，每轮首次连接都会再出现一次）。
            last=$(printf '%s\n' "$out" | grep -v '^$' | tail -n 1)
            if [ "$last" = "active" ]; then
                ssh_ok=1
                break
            fi
            if [ "$attempt" = "1" ]; then
                echo "ssh: retrying after transient failure (attempt 1: $last)"
                sleep "${FLEET_SSH_RETRY_DELAY:-5}"
            fi
            attempt=$((attempt + 1))
        done
        if [ "$ssh_ok" = "1" ]; then
            echo "ssh: ok (ghostbus active)"
        else
            echo "ssh: FAIL (ghostbus not active: $out)"
            fail=1
        fi
    fi
else
    echo "ssh: skipped"
fi

if [ "$fail" = "0" ]; then
    echo "ensure_tunnel: PASS"
    exit 0
else
    echo "ensure_tunnel: FAIL"
    exit 1
fi
