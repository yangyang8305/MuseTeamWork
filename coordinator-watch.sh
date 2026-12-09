#!/usr/bin/env bash
# 总管守候：长轮询中转 /api/wait，worker 有动静（发消息给 chovy、任务领取/完成/评论）立刻退出并打印事件；
# 守满约 50 分钟无事以退出码 0 结束。退出码 10 = 有事件。
set -u
DIR="$HOME/workspace/muse-fleet"
KEY="$(cat "$DIR/relay-key.txt")"
TOKEN="$(cat "$DIR/chovy-agent-token.txt")"
# 只取 host（egress 凭证会轮换，带 userinfo 的代理 URL 会被拒）；见 fleet_send.py 同款修法。
_H="${HTTPS_PROXY#*://}"; _H="${_H#*@}"; _H="${_H%%:*}"; PROXY="http://${_H}:3130"
BASE="http://100.126.115.63:8377"
SEQ_FILE="$DIR/chovy-seq.txt"
[ -f "$SEQ_FILE" ] || echo 0 > "$SEQ_FILE"
SEQ="$(cat "$SEQ_FILE")"
END=$(( $(date +%s) + 3000 ))
while [ "$(date +%s)" -lt "$END" ]; do
  RESP="$(curl -s --max-time 70 --proxy "$PROXY" "$BASE/api/wait?agent=chovy&timeout=55&sinceSeq=$SEQ" -H "x-agent-token: $TOKEN" -H "x-bus-key: $KEY")" || { sleep 5; continue; }
  OUT="$(printf '%s' "$RESP" | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    print("0|0|"); sys.exit(0)
head = d.get("headSeq", 0)
hits = []
for ev in d.get("events", []):
    if ev.get("actor") == "chovy":
        continue
    t = ev.get("type", "")
    if t == "message.send" or t.startswith("task."):
        hits.append(ev)
print(f"{head}|{len(hits)}|" + (json.dumps(hits, ensure_ascii=False) if hits else ""))
')"
  NEWSEQ="${OUT%%|*}"
  REST="${OUT#*|}"
  NHITS="${REST%%|*}"
  HITS="${REST#*|}"
  if [ -n "$NEWSEQ" ] && [ "$NEWSEQ" != "0" ]; then echo "$NEWSEQ" > "$SEQ_FILE"; SEQ="$NEWSEQ"; fi
  if [ "$NHITS" != "0" ]; then
    printf '%s' "$HITS" > "$DIR/chovy-last-event.json"
    echo "EVENT: $HITS"
    exit 10
  fi
done
exit 0
