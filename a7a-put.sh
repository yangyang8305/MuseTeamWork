#!/bin/bash
# a7a-put.sh — 把本地文件传到 A7A（GhostBus 设备，100.126.115.63）。
# 用法：a7a-put.sh <本地文件> <远端路径>
# 先走 scp（ProxyCommand 用冒号写法 %h:%p，空格写法会报 Connection closed
# by UNKNOWN port 65535，见 2026-12-04 03:49 轮）；scp 不通时退回 ssh stdin
# 管道（cat | a7a.sh 'cat > 远端路径'）。传完两边算 sha256 核对一致才算成功。
# /tmp/tunnel.py 与 /tmp/askpass.sh 随 VM 重启丢失时，先从本目录持久副本拷回。
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
[ $# -eq 2 ] || { echo "用法：a7a-put.sh <本地文件> <远端路径>" >&2; exit 2; }
LOCAL="$1"; DEST="$2"
[ -f "$LOCAL" ] || { echo "本地文件不存在：$LOCAL" >&2; exit 2; }
for f in tunnel.py askpass.sh; do
  [ -f "/tmp/$f" ] || cp "$HERE/$f" "/tmp/$f"
done
chmod 700 /tmp/askpass.sh 2>/dev/null
export SSHPW="${SSHPW:-radxa}"
export SSH_ASKPASS=/tmp/askpass.sh
export SSH_ASKPASS_REQUIRE=force
SHA_LOCAL="$(sha256sum "$LOCAL" | awk '{print $1}')"
OK=0
scp -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
  -o "ProxyCommand=python3 /tmp/tunnel.py %h:%p" \
  "$LOCAL" "radxa@100.126.115.63:$DEST" </dev/null >/dev/null 2>&1 && OK=1
if [ "$OK" -eq 0 ]; then
  echo "scp 失败，改走 ssh stdin 管道" >&2
  "$HERE/a7a.sh" "cat > $DEST" < "$LOCAL" >/dev/null 2>&1 && OK=1
fi
[ "$OK" -eq 1 ] || { echo "传输失败：$LOCAL -> $DEST" >&2; exit 1; }
SHA_REMOTE="$("$HERE/a7a.sh" "sha256sum $DEST" 2>/dev/null | awk '{print $1}')"
if [ "$SHA_LOCAL" = "$SHA_REMOTE" ]; then
  echo "$DEST sha256 $SHA_REMOTE"
  exit 0
else
  echo "sha256 不一致：本地 $SHA_LOCAL，远端 $SHA_REMOTE" >&2
  exit 1
fi
