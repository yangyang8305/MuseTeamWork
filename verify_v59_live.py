#!/usr/bin/env python3
"""控制台 v59 现网验收：模板派发与手动改派用量守门（#536）。
只读 + 两次受控派发验证；不写共享区、不动仓库。
用法：python3 verify_v59_live.py
"""
import json
import os
import urllib.parse
import urllib.request

BASE = "http://100.126.115.63:8380"


def proxy_url():
    hp = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy") or ""
    if not hp:
        return None
    _host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
    return "http://%s:3130" % _host if _host else None


def call(method, path, body=None, timeout=30):
    px = proxy_url()
    opener = urllib.request.build_opener(
        urllib.request.ProxyHandler({"http": px, "https": px}) if px else urllib.request.ProxyHandler({}))
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    if data:
        req.add_header("Content-Type", "application/json")
    try:
        with opener.open(req, timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def main():
    ok = True

    def check(name, cond, detail=""):
        nonlocal ok
        print(("PASS " if cond else "FAIL ") + name + (" " + detail if detail else ""))
        if not cond:
            ok = False

    s, b = call("GET", "/")
    check("首页 200", s == 200, f"status={s} bytes={len(b)}")
    s, b = call("GET", "/api/state")
    st = json.loads(b)
    seq = st.get("seq")
    check("/api/state 200", s == 200, f"seq={seq}")
    s, b = call("GET", "/api/templates")
    tpls = json.loads(b)
    tpl1 = next((t for t in tpls if t.get("id") == 1), None)
    check("模板 id 1 存在", tpl1 is not None, f"templates={len(tpls)} tpl1={json.dumps(tpl1, ensure_ascii=False)[:200] if tpl1 else None}")
    members = {m["name"]: m for m in st.get("members", [])}
    w02 = members.get("worker-02", {})
    print(f"worker-02 lastSeen={w02.get('lastSeenAt')} usage={w02.get('week_pct')}")
    head_before = seq

    # 1) 模板派发给 worker-02（81%）应回 409 且不建任务
    s, b = call("POST", "/api/templates/1/dispatch", {"assignee": "worker-02"})
    try:
        rj = json.loads(b)
    except Exception:
        rj = {}
    check("模板派发 worker-02 回 409 用量守门",
          s == 409 and rj.get("error") == "member-usage-over-limit",
          f"status={s} body={b.decode()[:200]}")
    s2, b2 = call("GET", "/api/state")
    st2 = json.loads(b2)
    total2 = st2.get("tasks", {}).get("total") if isinstance(st2.get("tasks"), dict) else None
    total1 = st.get("tasks", {}).get("total") if isinstance(st.get("tasks"), dict) else None
    print(f"任务总数 before={total1} after-409={total2} headSeq={st2.get('seq')}")

    # 2) 模板派发给 worker-01 应回 200 建出任务（本轮冒烟任务）
    s, b = call("POST", "/api/templates/1/dispatch", {"assignee": "worker-01"})
    rj = json.loads(b) if b else {}
    task_id = rj.get("id") or rj.get("taskId")
    check("模板派发 worker-01 回 200 建出任务", s == 200 and task_id,
          f"status={s} task={task_id} body={b.decode()[:200]}")

    # 3) 手动改派该任务给 worker-02 应回 400，原任务不被取消
    if task_id:
        s, b = call("POST", f"/api/tasks/{task_id}/reassign",
                    {"agent": "worker-02", "reason": "v59 现网验收：超线目标应拒绝", "by": "总管"})
        rj = json.loads(b) if b else {}
        check("手动改派 worker-02 回 400 用量守门",
              s == 400 and "usage" in str(rj.get("error", "")),
              f"status={s} body={b.decode()[:200]}")
        s, b = call("GET", f"/api/task?id={task_id}")
        tj = json.loads(b) if b else {}
        t = tj.get("task", tj)
        check("原任务仍 queued 未取消",
              t.get("status") in ("queued", "claimed") and t.get("assignee") == "worker-01",
              f"status={t.get('status')} assignee={t.get('assignee')}")
    print("SMOKE_TASK_ID=" + str(task_id))
    print("RESULT " + ("ALL PASS" if ok else "HAS FAIL"))
    raise SystemExit(0 if ok else 1)


if __name__ == "__main__":
    main()
