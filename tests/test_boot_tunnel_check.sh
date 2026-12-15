#!/bin/bash
# tests/test_boot_tunnel_check.sh — 任务 #746 测试。
#
# 在沙箱里模拟 /tmp 文件丢失：用 FLEET_TMPDIR 指向沙箱目录，
# FLEET_DIR 指向放持久副本的沙箱目录；桩 ensure_tunnel.sh 按已文档化
# 的接口实现恢复（缺失/内容不同则恢复并打印 "restored"，在位且一致
# 则打印 "ok"，--no-ssh 时打印 "ssh: skipped"），不碰真实 /tmp。
# 断言：缺失恢复、在位不动、每次运行日志恰好一行、失败也不阻塞开机。
set -u

REPO_ROOT="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
WRAPPER="$REPO_ROOT/boot-tunnel-check.sh"
FAILURES=0

ok()   { echo "ok - $1"; }
fail() { echo "FAIL - $1"; FAILURES=$((FAILURES + 1)); }
check() { # check <描述> <命令...>
    local desc="$1"; shift
    if "$@" >/dev/null 2>&1; then ok "$desc"; else fail "$desc"; fi
}

SANDBOX="$(mktemp -d)"
trap 'rm -rf "$SANDBOX"' EXIT
REPO="$SANDBOX/repo"
FLEET_DIR="$SANDBOX/fleet"
TMPDIR_SBX="$SANDBOX/tmp"
mkdir -p "$REPO" "$FLEET_DIR" "$TMPDIR_SBX"
cp "$WRAPPER" "$REPO/boot-tunnel-check.sh"
chmod +x "$REPO/boot-tunnel-check.sh"

# 桩 ensure_tunnel.sh：只实现任务 #746 依赖的已文档化行为。
cat > "$REPO/ensure_tunnel.sh" <<'STUB'
#!/bin/sh
# 桩：从 $FLEET_DIR 恢复 $FLEET_TMPDIR/tunnel.py 与 askpass.sh。
set -u
[ "${1:-}" = "--no-ssh" ] && SSH="skipped" || SSH="ok"
fail=0
for name in tunnel.py askpass.sh; do
    src="${FLEET_DIR:-$HOME/workspace/muse-fleet}/$name"
    dst="${FLEET_TMPDIR:-/tmp}/$name"
    if [ ! -f "$src" ]; then
        echo "$name: FAIL"; fail=1; continue
    fi
    if [ ! -f "$dst" ] || ! cmp -s "$src" "$dst"; then
        cp "$src" "$dst"
        [ "$name" = "askpass.sh" ] && chmod 700 "$dst"
        echo "$name: restored"
    else
        echo "$name: ok"
    fi
done
echo "ssh: $SSH"
if [ "$fail" = 1 ]; then echo "ensure_tunnel: FAIL"; exit 1; fi
echo "ensure_tunnel: PASS"
STUB
chmod +x "$REPO/ensure_tunnel.sh"

# 持久副本。
printf '# fake tunnel.py persistent copy\n' > "$FLEET_DIR/tunnel.py"
printf 'echo $SSHPW\n' > "$FLEET_DIR/askpass.sh"

run_wrapper() {
    # 包装脚本会打印日志行到 stdout；退出码取命令替换的末行，
    # 不把日志行混进 rc（#1546 修脆弱断言，规格不变：仍断言退出 0）。
    (cd "$REPO" && FLEET_DIR="$FLEET_DIR" FLEET_TMPDIR="$TMPDIR_SBX" \
        ./boot-tunnel-check.sh >/dev/null)
    echo "$?"
}

LOG="$REPO/logs/boot-tunnel-check.log"

# 1. 两份都缺失：恢复、日志恰好一行且记 restored。
rc="$(run_wrapper)"
check "缺失时包装脚本退出 0" test "$rc" = 0
check "缺失时 tunnel.py 恢复" test -f "$TMPDIR_SBX/tunnel.py"
check "缺失时 askpass.sh 恢复" test -f "$TMPDIR_SBX/askpass.sh"
check "恢复后 askpass.sh 为 700" test "$(stat -c %a "$TMPDIR_SBX/askpass.sh")" = 700
check "恢复后 tunnel.py 内容一致" cmp -s "$FLEET_DIR/tunnel.py" "$TMPDIR_SBX/tunnel.py"
check "日志文件已建" test -f "$LOG"
check "缺失恢复后日志恰好一行" test "$(wc -l < "$LOG")" = 1
check "日志一行记 restored" grep -q restored "$LOG"

# 2. 两份都在：不改动、不重复记恢复（第二行记 ok，不含 restored）。
MT_TUNNEL="$(stat -c %Y "$TMPDIR_SBX/tunnel.py")"
MT_ASKPASS="$(stat -c %Y "$TMPDIR_SBX/askpass.sh")"
sleep 1
rc="$(run_wrapper)"
check "在位时包装脚本退出 0" test "$rc" = 0
check "在位时 tunnel.py 未改动" test "$(stat -c %Y "$TMPDIR_SBX/tunnel.py")" = "$MT_TUNNEL"
check "在位时 askpass.sh 未改动" test "$(stat -c %Y "$TMPDIR_SBX/askpass.sh")" = "$MT_ASKPASS"
check "第二轮日志共两行（每轮一行）" test "$(wc -l < "$LOG")" = 2
check "日志里 restored 只出现一次" test "$(grep -c restored "$LOG")" = 1
check "第二行记 ok" test "$(sed -n 2p "$LOG" | grep -c ' ok ')" = 1

# 3. 日志目录不存在时自动建。
rm -rf "$REPO/logs"
rc="$(run_wrapper)"
check "无日志目录时退出 0" test "$rc" = 0
check "日志目录自动建、日志一行" test "$(wc -l < "$LOG")" = 1

# 4. 恢复失败也不阻塞开机：持久副本缺失时包装脚本仍退出 0，只记 failed。
EMPTY_FLEET="$SANDBOX/empty-fleet"
mkdir -p "$EMPTY_FLEET"
rm -f "$TMPDIR_SBX/tunnel.py" "$TMPDIR_SBX/askpass.sh"
(cd "$REPO" && FLEET_DIR="$EMPTY_FLEET" FLEET_TMPDIR="$TMPDIR_SBX" \
    ./boot-tunnel-check.sh)
rc="$?"
check "恢复失败时包装脚本仍退出 0" test "$rc" = 0
check "失败记进日志" grep -q failed "$LOG"

if [ "$FAILURES" = 0 ]; then
    echo "test_boot_tunnel_check: ALL PASS"
    exit 0
fi
echo "test_boot_tunnel_check: $FAILURES FAILURES"
exit 1
