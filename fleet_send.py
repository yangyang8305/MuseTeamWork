#!/usr/bin/env python3
"""Fleet send helper: bus_send message or bus_create_task. Usage:
  fleet_send.py msg <to> <body...>
  fleet_send.py task [--force] [--deliverables <path[,path...]>] <assignee> <title> <body...>
  --deliverables 可重复，值是拟交付的仓库相对路径；派发前查重，
  已存在则拒绝建任务（exit 6），--force 可越过。"""
import json
import os
import sys
import urllib.request

BASE = "http://100.126.115.63:8377"
HERE = os.path.dirname(os.path.abspath(__file__))
KEY = open(os.path.join(HERE, "relay-key.txt")).read().strip()
TOK = open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip()
USAGE_FILE = os.environ.get("FLEET_USAGE_FILE",
                            os.path.join(HERE, "console", "usage.json"))
CONSOLE = os.environ.get("FLEET_CONSOLE_URL", "http://100.126.115.63:8380")


def usage_guard(assignee):
    """用量强制：成员本周用量到停派线就停派。返回 (blocked, info)。
    任务 #556：停派线取 usage.json 的 pause_at_pct（缺省 95）；80% 的
    alert_at_pct 只告警（告警逻辑不在此），不再拦派活。"""
    try:
        u = json.load(open(USAGE_FILE))
    except Exception as ex:
        return False, {"warning": f"usage data unreadable ({ex}), guard skipped"}
    limit = u.get("pause_at_pct", 95)
    for m in u.get("members", []):
        if m.get("name") == assignee and isinstance(m.get("week_pct"), (int, float)):
            if m["week_pct"] >= limit:
                return True, {"agent": assignee, "week_pct": m["week_pct"],
                              "pause_at_pct": limit, "asof": m.get("asof"),
                              "reason": "weekly usage at/over pause line, dispatch blocked"}
            return False, {"agent": assignee, "week_pct": m["week_pct"],
                           "pause_at_pct": limit, "asof": m.get("asof")}
    return False, {"warning": f"no usage record for {assignee}, guard skipped"}


LIVENESS_MAX_AGE_S = 1800  # 派发前在岗预检：成员 30 分钟内无动静就停派。
# 30 分钟的依据：看门狗每 20 分钟拉活守听，守听心跳约 4 分钟一次，
# 轮次间隙 lastSeen 正常可停 20 分钟以上；10 分钟阈值会把在岗成员
# 误拦（2026-12-01 实测 worker-01 静默 12.7 分钟被误拦）。40 分钟是
# 控制台 member-silent 告警线，30 分钟留 10 分钟提前量。


def is_silent(last_seen_iso, now=None, threshold_s=LIVENESS_MAX_AGE_S):
    """纯函数：lastSeen 距 now 是否超过阈值。返回 (silent_bool, age_seconds|None)。
    lastSeen 解析失败返回 (False, None)，由调用方按“只告警、不拦截”处理。"""
    from datetime import datetime, timezone
    if not last_seen_iso:
        return False, None
    try:
        ts = datetime.fromisoformat(str(last_seen_iso).replace("Z", "+00:00"))
    except Exception:
        return False, None
    now = now or datetime.now(timezone.utc)
    return (now - ts).total_seconds() > threshold_s, round((now - ts).total_seconds())


def liveness_guard(assignee):
    """派发前在岗预检：读中转成员名单，lastSeen 超 30 分钟就停派。
    返回 (blocked, info)。成员查无此人或中转读失败时只告警、不拦截。"""
    try:
        agents = mcp("bus_agents", {"agent": "chovy", "token": TOK})["agents"]
    except Exception as ex:
        return False, {"warning": f"bus_agents unreadable ({ex}), liveness guard skipped"}
    for a in agents:
        if a.get("name") != assignee:
            continue
        last = a.get("lastSeenAt") or ""
        silent, age = is_silent(last)
        if age is None:
            return False, {"warning": f"no parseable lastSeen for {assignee}, guard skipped"}
        if silent:
            return True, {"agent": assignee, "last_seen": last,
                          "silent_seconds": age,
                          "reason": "member silent over 30 minutes, dispatch blocked"}
        return False, {"agent": assignee, "last_seen": last,
                       "silent_seconds": age}
    return False, {"warning": f"no agent named {assignee}, liveness guard skipped"}
def pause_guard(assignee):
    """停派守门（任务 #363）：读控制台 /api/state，目标成员 dispatchPaused
    为真就停派。控制台读不到或成员不在列表时只告警、不拦截（与用量、
    在岗两道守门的失败口径一致）。返回 (blocked, info)。"""
    try:
        req = urllib.request.Request(CONSOLE + "/api/state", method="GET")
        with OPENER.open(req, timeout=10) as r:
            state = json.loads(r.read().decode())
    except Exception as ex:
        return False, {"warning": f"console state unreadable ({ex}), pause guard skipped"}
    for a in state.get("agents", []):
        if a.get("name") == assignee:
            if a.get("dispatchPaused") is True:
                return True, {"agent": assignee, "dispatchPaused": True,
                              "reason": "member dispatch paused in console, dispatch blocked"}
            return False, {"agent": assignee, "dispatchPaused": False}
    return False, {"warning": f"no agent named {assignee} in console state, pause guard skipped"}


TITLE_MAX_LEN = 300  # 中转任务标题上限（任务 #363 补充第 7 点，单位：字/字符）


def prepare_title_body(title, body):
    """标题截断防护（任务 #363 补充第 7 点）。

    返回 (title_out, body_out, truncated)：标题 ≤300 字时原样返回，
    不动正文；超 300 字时标题截到 300 字，并把完整标题全文追加进
    任务正文开头（格式「完整标题：<全文>」另起一段），truncated 为 True。
    与停派守门无关，调用方在守门通过后、建任务前调用。
    """
    if len(title) <= TITLE_MAX_LEN:
        return title, body, False
    truncated = title[:TITLE_MAX_LEN]
    header = f"完整标题：{title}"
    body_out = f"{header}\n\n{body}" if body else header
    return truncated, body_out, True


def check_deliverables(deliverables, work_root, shared_names):
    """纯函数：逐项查拟交付路径是否已存在（任务 #465，取 #464 的实现思路）。

    work_root：本地工作树根目录；shared_names：中转共享区文件路径集合。
    返回 [(path, location)]，location 为 "工作树" 或 "共享区"；
    共享区以 .b64 名存放也算同名已存在。只列出已存在的项，
    全部不存在返回 []。
    """
    existing = []
    for path in deliverables:
        if os.path.exists(os.path.join(work_root, path)):
            existing.append((path, "工作树"))
        elif path in shared_names or (path + ".b64") in shared_names:
            existing.append((path, "共享区"))
    return existing


def list_shared_files():
    """读中转共享区文件列表，返回路径名集合（任务 #465）。
    失败时抛异常，由调用方按 fail closed 处理（不建任务）。"""
    data = mcp("workspace_list_files", {"token": TOK})
    return {f["path"] for f in data.get("files", [])}


hp = os.environ.get("HTTPS_PROXY", "")
PROXY = hp.rsplit(":", 1)[0] + ":3130" if hp else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))


def mcp(name, args, timeout=30):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": args}}).encode()
    req = urllib.request.Request(BASE + "/mcp", data=body, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": KEY, "x-agent-token": TOK})
    with OPENER.open(req, timeout=30) as r:
        d = json.loads(r.read().decode())
    return json.loads(d["result"]["content"][0]["text"])


def main(argv):
    cmd = argv[1]
    if cmd == "msg":
        to, body = argv[2], " ".join(argv[3:])
        print(json.dumps(mcp("bus_send", {"agent": "chovy", "token": TOK, "to": to, "body": body}),
                         ensure_ascii=False))
    elif cmd == "task":
        args = argv[2:]
        force = False
        deliverables = []
        while args and args[0].startswith("--"):
            flag = args[0]
            if flag == "--force":
                force = True
                args = args[1:]
            elif flag == "--deliverables":
                if len(args) < 2:
                    raise SystemExit(
                        "usage: --deliverables 需要至少一个路径")
                deliverables.extend(p for p in args[1].split(",") if p)
                args = args[2:]
            elif flag.startswith("--deliverables="):
                deliverables.extend(
                    p for p in flag.split("=", 1)[1].split(",") if p)
                args = args[1:]
            else:
                raise SystemExit(f"未知选项：{flag}，用法：fleet_send.py task "
                                 "[--force] [--deliverables <路径,...>] "
                                 "<成员> <标题> <正文>")
        if len(args) < 3:
            raise SystemExit("usage: fleet_send.py task [--force] "
                             "[--deliverables <路径,...>] <成员> <标题> <正文>")
        assignee, title, body = args[0], args[1], " ".join(args[2:])
        blocked, info = usage_guard(assignee)
        if blocked and not force:
            print(json.dumps({"blocked": True, **info}, ensure_ascii=False))
            raise SystemExit(3)
        live_blocked, live_info = liveness_guard(assignee)
        if live_blocked and not force:
            print(json.dumps({"blocked": True, "usage_guard": info,
                              "liveness_guard": live_info}, ensure_ascii=False))
            raise SystemExit(4)
        pause_blocked, pause_info = pause_guard(assignee)
        if pause_blocked and not force:
            print(json.dumps({"blocked": True, "usage_guard": info,
                              "liveness_guard": live_info,
                              "pause_guard": pause_info}, ensure_ascii=False))
            raise SystemExit(5)
        if deliverables and not force:
            try:
                shared = list_shared_files()
            except Exception as ex:
                print(json.dumps({"blocked": True, "usage_guard": info,
                                  "liveness_guard": live_info,
                                  "pause_guard": pause_info,
                                  "error": f"无法确认共享区文件列表（{ex}），"
                                           "拒绝建任务"},
                                 ensure_ascii=False))
                raise SystemExit(1)
            existing = check_deliverables(deliverables, os.getcwd(), shared)
            if existing:
                print(json.dumps({"blocked": True, "usage_guard": info,
                                  "liveness_guard": live_info,
                                  "pause_guard": pause_info,
                                  "reason": "deliverables already exist, "
                                            "dispatch blocked",
                                  "existing": [{"path": p, "where": w}
                                               for p, w in existing]},
                                 ensure_ascii=False))
                for p, w in existing:
                    print(f"已存在：{p}（{w}）", file=sys.stderr)
                raise SystemExit(6)
        orig_title_len = len(title)
        title, body, title_truncated = prepare_title_body(title, body)
        title_info = {"title_truncated": title_truncated}
        if title_truncated:
            title_info["title_warning"] = (
                f"警告：标题共 {orig_title_len} 字，超 300 字上限，"
                f"已截断到 {TITLE_MAX_LEN} 字；完整标题已追加进正文开头")
        print(json.dumps({"guard": info, "liveness": live_info,
                          "pause_guard": pause_info, "forced": force,
                          "deliverables_checked": deliverables,
                          **title_info} | mcp("bus_create_task", {"agent": "chovy", "token": TOK,
                                                 "title": title, "body": body,
                                                 "assignee": assignee}), ensure_ascii=False))
    else:
        raise SystemExit("usage: fleet_send.py msg|task [--force] [--deliverables <路径,...>] ...")


if __name__ == "__main__":
    main(sys.argv)
