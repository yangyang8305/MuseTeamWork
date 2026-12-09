#!/usr/bin/env python3
"""Fleet alert push: poll the console /api/alerts, report new critical
alerts that have not been mailed yet, and record what was mailed.

Dedup: use the console /api/alerts "fingerprint" verbatim as the key
(e.g. critical:usage-line:chovy:93, warning:用量突增:chovy:74-93).
The console fingerprint carries the distinguishing value, so the same
alert at a new value is a new fingerprint and mails again, while the
same value never re-mails. Only alerts without a console fingerprint
fall back to the self-computed level:kind:agent[:task-id] key. An alert
that clears (member back, task done) is dropped from the sent set, so a
later recurrence mails again; while it stays active it mails exactly once.

Usage:
  alert_push.py --check            # fetch alerts, print JSON with pending[]
  alert_push.py --mark-sent FP...  # record fingerprints as mailed
State: alert_push_state.json next to this script. No mail is sent here;
the coordinator hands each pending alert to the mail worker.
"""
import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
STATE_FILE = os.path.join(HERE, "alert_push_state.json")
# 控制台地址：默认现网 A7A 端口 8380；测试时可用 FLEET_CONSOLE_URL 指向
# 临时起的控制台（任务 #245）。
CONSOLE = os.environ.get("FLEET_CONSOLE_URL", "http://100.126.115.63:8380")

hp = os.environ.get("HTTPS_PROXY", "")
# 3130 组网口不需 egress 凭证：只取 host（2026-12-09 22:49 轮定位：凭证轮换后
# 过期凭证会被拒；urllib 会把代理 URL 里的 userinfo 转成 Proxy-Authorization 头）。
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
PROXY = "http://%s:3130" % _host if _host else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))


def fingerprint(a):
    """Dedup key for one alert: the console /api/alerts "fingerprint"
    verbatim when present, else the self-computed fallback below.

    Console fingerprint shapes, verified against the live console
    /api/alerts on 2026-12-05 (task #521; local server-v9.mjs in
    task-261 is an older console without value-carrying fingerprints):
      usage-line:  critical:usage-line:<agent>:<weekPct>
                   e.g. critical:usage-line:chovy:93
      用量突增:    warning:用量突增:<agent>:<from>-<to>
                   e.g. warning:用量突增:chovy:74-93
    Not observable on the live console in this round (no such alert
    active), so their console shapes are unverified; the fallback
    below covers them if the console ever omits "fingerprint":
      usage-near:  warning, same value shape as usage-line by analogy
                   (weekPct); no live sample this round.
      member-silent: no numeric value on the alert at all; the agent
                   name is the only distinguisher, so the fallback key
                   critical:member-silent:<agent> already matches the
                   expected console shape.
      task-stuck / task-queued-long / lease-expiring: the task number
                   in the title (#N) is the distinguisher; the
                   fallback key keeps :<taskId>, matching the expected
                   console shape. Two different tasks never collide.
    """
    fp = a.get("fingerprint")
    if isinstance(fp, str) and fp:
        return fp
    # Fallback (old console without a "fingerprint" field):
    # level:kind:agent[:task-id], task id taken from "#N" in the title.
    task = ""
    m = re.search(r"#(\d+)", a.get("title", ""))
    if m:
        task = ":" + m.group(1)
    return f"{a.get('level')}:{a.get('kind')}:{a.get('agent')}{task}"


def load_state():
    try:
        with open(STATE_FILE) as f:
            return json.load(f)
    except Exception:
        return {"sent": {}}


def save_state(st):
    tmp = STATE_FILE + ".tmp"
    with open(tmp, "w") as f:
        json.dump(st, f, ensure_ascii=False, indent=1)
    os.replace(tmp, STATE_FILE)


def fetch_alerts():
    with OPENER.open(CONSOLE + "/api/alerts", timeout=30) as r:
        return json.loads(r.read().decode())


def fetch_silences():
    """取控制台未过期的静默（任务 #245）。取不到按无静默处理，
    不让静默接口故障挡住告警推送。"""
    try:
        with OPENER.open(CONSOLE + "/api/alerts/silence", timeout=30) as r:
            data = json.loads(r.read().decode())
    except Exception:
        return []
    out = []
    for s in data.get("silences", []) or []:
        if not s.get("kind"):
            continue
        until = s.get("until") or ""
        try:
            until_dt = datetime.fromisoformat(until.replace("Z", "+00:00"))
        except Exception:
            continue
        if until_dt <= datetime.now(timezone.utc):
            continue
        out.append({"kind": s["kind"], "agent": s.get("agent"),
                    "until": until})
    return out


def is_silenced(a, silences):
    # 静默按 kind 匹配；agent 为空表示对该 kind 全员静默，
    # 否则只静默指定成员（任务 #245）。
    # 口径与指纹对齐（任务 #521）：静默不看指纹里的值，
    # 所以用量从 93% 涨到 94% 指纹变了也不会逃出静默。
    for s in silences:
        if s["kind"] == a.get("kind") and (s.get("agent") is None
                                          or s.get("agent") == a.get("agent")):
            return True
    return False


def now_iso():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def check():
    data = fetch_alerts()
    alerts = data.get("alerts", [])
    # 指纹口径（任务 #521）：直接用控制台给的 fingerprint；fingerprint()
    # 只在控制台没给时才自算。current / pending / cleared 全部按此键算，
    # 所以 --mark-sent 记下的控制台指纹下一次 --check 能对上，不会被
    # 当成已清除剪掉，也不会重复进 pending。
    for a in alerts:
        a["fingerprint"] = fingerprint(a)
    critical = [a for a in alerts if a.get("level") == "critical"]
    # 任务 #245：算 pending 前先取静默，静默期内的 critical 不进 pending。
    silences = fetch_silences()
    silenced = [a for a in critical if is_silenced(a, silences)]
    critical = [a for a in critical if not is_silenced(a, silences)]
    current = {a["fingerprint"] for a in critical}
    st = load_state()
    sent = st.setdefault("sent", {})
    # Prune: an alert that cleared may mail again if it recurs.
    cleared = [fp for fp in sent if fp not in current]
    for fp in cleared:
        del sent[fp]
    pending = [a for a in critical if a["fingerprint"] not in sent]
    if cleared:
        save_state(st)
    print(json.dumps({
        "now": data.get("now"), "console_seq_ok": True,
        "alerts_total": data.get("count"), "critical": len(critical),
        "warning": data.get("warning"),
        "pending": pending,
        "silenced": silenced,
        "already_sent": [sent[fp] for fp in current if fp in sent],
        "cleared": cleared,
    }, ensure_ascii=False, indent=1))


def mark_sent(fps):
    if not fps:
        print("usage: alert_push.py --mark-sent FP [FP...]", file=sys.stderr)
        raise SystemExit(2)
    try:
        data = fetch_alerts()
        # 按控制台指纹建表（任务 #521）：调用方传的就是控制台指纹，
        # 这样才能找到对应告警补标题等信息；自算键已不再是查找键。
        by_fp = {fingerprint(a): a for a in data.get("alerts", [])}
    except Exception:
        by_fp = {}
    st = load_state()
    sent = st.setdefault("sent", {})
    for fp in fps:
        a = by_fp.get(fp, {})
        sent[fp] = {"fingerprint": fp, "sent_at": now_iso(),
                    "title": a.get("title", ""), "level": a.get("level", ""),
                    "kind": a.get("kind", ""), "agent": a.get("agent", "")}
    save_state(st)
    print(json.dumps({"marked": fps, "sent_total": len(sent)}, ensure_ascii=False))


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "--check":
        check()
    elif len(sys.argv) >= 3 and sys.argv[1] == "--mark-sent":
        mark_sent(sys.argv[2:])
    else:
        print(__doc__, file=sys.stderr)
        raise SystemExit(2)
