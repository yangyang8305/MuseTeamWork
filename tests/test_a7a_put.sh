#!/bin/bash
# test_a7a_put.sh — a7a-put.sh 规格测试（总管自写，2026-12-15，替代 #460 成员件）
# 规格：2 参数否则 exit 2；本地文件不存在 exit 2；先 scp，失败退 ssh 管道；
# 两路都失败 exit 1；传完远端 sha 与本地不一致或为空 exit 1；一致 exit 0。
# scp 与 a7a.sh 全用桩，不联网。
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/bin" "$TMP/work"
cp "$ROOT/a7a-put.sh" "$TMP/work/"
# 桩 a7a.sh：cat > 时按 STUB_CAT 决定成败；sha256sum 时输出 STUB_SHA
cat > "$TMP/work/a7a.sh" <<'EOF'
#!/bin/bash
case "$1" in
  "cat > "*) cat >/dev/null; [ "${STUB_CAT:-ok}" = ok ] ;;
  "sha256sum "*) [ -n "${STUB_SHA:-}" ] && echo "$STUB_SHA  $2"; exit 0 ;;
  *) exit 1 ;;
esac
EOF
# 桩 scp：按 STUB_SCP 决定成败
cat > "$TMP/bin/scp" <<'EOF'
#!/bin/bash
[ "${STUB_SCP:-ok}" = ok ]
EOF
chmod +x "$TMP/work/a7a.sh" "$TMP/bin/scp" "$TMP/work/a7a-put.sh"
touch "$TMP/work/tunnel.py" "$TMP/work/askpass.sh"
echo "hello-fleet" > "$TMP/src.txt"
REAL_SHA="$(sha256sum "$TMP/src.txt" | awk '{print $1}')"
PASS=0; FAIL=0
run() { # run <期望退出码> <说明> <env...> -- <参数...>
  local want="$1" desc="$2"; shift 2
  local envs=()
  while [ "$1" != "--" ]; do envs+=("$1"); shift; done; shift
  PATH="$TMP/bin:$PATH" env "${envs[@]}" "$TMP/work/a7a-put.sh" "$@" >/dev/null 2>&1
  local got=$?
  if [ "$got" -eq "$want" ]; then PASS=$((PASS+1)); echo "ok - $desc"
  else FAIL=$((FAIL+1)); echo "FAIL - $desc (want $want got $got)"; fi
}
run 2 "缺参数 exit 2" -- 
run 2 "1 参数 exit 2" -- "$TMP/src.txt"
run 2 "本地文件不存在 exit 2" -- "$TMP/nope.txt" /remote/x
run 0 "scp 成功 sha 一致 exit 0" STUB_SCP=ok "STUB_SHA=$REAL_SHA" -- "$TMP/src.txt" /remote/x
run 0 "scp 失败退 ssh 管道 exit 0" STUB_SCP=fail STUB_CAT=ok "STUB_SHA=$REAL_SHA" -- "$TMP/src.txt" /remote/x
run 1 "两路失败 exit 1" STUB_SCP=fail STUB_CAT=fail "STUB_SHA=$REAL_SHA" -- "$TMP/src.txt" /remote/x
run 1 "远端 sha 不一致 exit 1" STUB_SCP=ok "STUB_SHA=0000000000000000000000000000000000000000000000000000000000000000" -- "$TMP/src.txt" /remote/x
run 1 "远端 sha 为空 exit 1" STUB_SCP=ok "STUB_SHA=" -- "$TMP/src.txt" /remote/x
echo "test_a7a_put: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
