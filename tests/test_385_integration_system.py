#!/usr/bin/env python3
"""任务 #385 第 5/6 层：前后端结合对账 + 系统全链路现网跑通。
任务 #404 改动：bus() 对写调用显式传 BUS_CALL_ALLOW_WRITE=1——bus-call.sh
写操作默认拒绝，须显式确认；其余逻辑未动。"""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = "http://100.126.115.63:8380"
CHROME = "/opt/meta-chromium/chrome"
CHC331 = "/home/hatch/workspace/muse-fleet/task-331/console_height_check.py"
BUS_CALL = "/home/hatch/workspace/muse-fleet/bus-call.sh"
PORT = 19546
TPL_NAME = "【385测试】v36全链路"
TPL_TITLE = "【385测试】v36全链路派发验证"
TPL_BODY = "【385测试】请回复“385-OK”并完成本任务，不要做其他事。"

results = {"layer5": [], "layer6": [], "verdict": "UNKNOWN"}


def log(msg):
    print(msg, flush=True)


def check(layer, name, ok, detail=""):
    results[layer].append({"name": name, "ok": bool(ok), "detail": str(detail)[:400]})
    log(f"[{'PASS' if ok else 'FAIL'}] {name} :: {detail}")


def curl_json(method, path, data=None, timeout=30):
    proxy = (os.environ.get("HTTPS_PROXY", "").rsplit(":", 1)[0] + ":3130") if os.environ.get("HTTPS_PROXY") else None
    cmd = ["curl", "-sS", "--max-time", str(timeout)]
    if proxy:
        cmd += ["--proxy", proxy]
    cmd += ["-w", "\n%{http_code}", "-X", method, BASE + path]
    if data is not None:
        cmd += ["-H", "Content-Type: application/json", "-d", json.dumps(data, ensure_ascii=False)]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout + 10)
    out = r.stdout
    try:
        code = int(out.rsplit("\n", 1)[-1])
        body = out.rsplit("\n", 1)[0]
    except Exception:
        code, body = -1, out
    try:
        parsed = json.loads(body) if body.strip() else None
    except Exception:
        parsed = None
    return code, parsed, body


WRITE_TOOLS = {"bus_create_task", "bus_comment_task", "bus_claim_task", "bus_complete_task"}


def bus(tool, args):
    env = dict(os.environ)
    if tool in WRITE_TOOLS:
        # 任务 #404：bus-call.sh 写操作默认拒绝，写调用须显式确认。
        env["BUS_CALL_ALLOW_WRITE"] = "1"
    r = subprocess.run([BUS_CALL, tool, json.dumps(args, ensure_ascii=False)],
                       capture_output=True, text=True, timeout=60, env=env)
    try:
        d = json.loads(r.stdout)
        txt = d["result"]["content"][0]["text"]
        return json.loads(txt)
    except Exception:
        return {"_raw": r.stdout, "_stderr": r.stderr[-500:]}


def load_chc():
    spec = importlib.util.spec_from_file_location("chc331", CHC331)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def layer5():
    log("== 第 5 层：前后端对账（现网）==")
    code, state, _ = curl_json("GET", "/api/state")
    check("layer5", "L5-state-200", code == 200, f"HTTP {code}")
    if code != 200 or not isinstance(state, dict):
        return
    code, tasks, _ = curl_json("GET", "/api/tasks?limit=1000")
    code2, alerts, _ = curl_json("GET", "/api/alerts")
    code3, review, _ = curl_json("GET", "/api/review")
    code4, projects, _ = curl_json("GET", "/api/projects")
    code5, usage, _ = curl_json("GET", "/api/usage/history")
    api = {
        "queued": len(state.get("queued", [])),
        "claimed": len(state.get("claimed", [])),
        "done": len(state.get("done", [])),
        "agents": len(state.get("agents", [])),
        "alerts_count": (alerts or {}).get("count"),
        "review_pending": len((review or {}).get("pending", [])),
        "projects": len(projects or []),
        "tasks_total": len(tasks or []),
        "usage_members": len(usage or []),
    }
    log(f"API 数字：{json.dumps(api, ensure_ascii=False)}")
    chc = load_chc()
    proxy = chc._LocalForwardProxy(chc.tunnel_proxy_from_env())
    profile = tempfile.mkdtemp(prefix="chrome-385-")
    args = [CHROME, "--headless=new", "--no-sandbox", "--disable-gpu",
            "--disable-dev-shm-usage", "--hide-scrollbars",
            "--proxy-server=" + proxy.url,
            "--disable-features=LocalNetworkAccessChecks",
            "--disable-background-networking", "--disable-component-update",
            "--disable-sync", "--no-first-run", "--disable-breakpad",
            "--disable-crash-reporter", "--disable-domain-reliability",
            f"--remote-debugging-port={PORT}",
            "--window-size=1600,900",
            f"--user-data-dir={profile}", "about:blank"]
    args += chc._webgl_policy_args(CHROME)
    proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    dom = {}
    try:
        chc.wait_for_devtools(PORT, timeout=30)
        targets = chc.http_get_json(f"http://127.0.0.1:{PORT}/json/list")
        page = next(t for t in targets if t.get("type") == "page")
        cdp = chc.CDP(page["webSocketDebuggerUrl"], timeout=60)
        cdp.call("Runtime.enable")
        cdp.call("Page.enable")
        cdp.call("Page.navigate", {"url": BASE + "/"})
        ready = False
        for _ in range(60):
            time.sleep(0.5)
            try:
                ready = bool(cdp.eval_js(
                    "document.readyState === 'complete' && "
                    "document.querySelectorAll('[data-tab]').length > 0 && "
                    "(document.getElementById('kpis')||{textContent:''})"
                    ".textContent.trim().length > 0"))
            except Exception:
                ready = False
            if ready:
                break
        check("layer5", "L5-page-ready", ready, "总览 KPI 已回填" if ready else "60 次轮询未就绪")
        if not ready:
            return
        time.sleep(2.0)
        dom = cdp.eval_js(
            "(function(){"
            " function n(s){ var e=document.querySelector(s); return e ? e.textContent.trim() : null; }"
            " function c(s){ return document.querySelectorAll(s).length; }"
            " return { kpis: n('#kpis'),"
            "  colQ: c('#col-q .task-card'), colC: c('#col-c .task-card'), colD: c('#col-d .task-card'),"
            "  reviewCards: c('.review-card'),"
            "  inboxText: (n('#inbox')||'').length,"
            "  memberCards: c('.member-card, [data-member]') };"
            "})()")
        log(f"DOM 数字：{json.dumps(dom, ensure_ascii=False)}")
    finally:
        try:
            proc.kill()
        except Exception:
            pass
        try:
            proc.wait(timeout=5)
        except Exception:
            pass
        proxy.stop()
        import shutil
        shutil.rmtree(profile, ignore_errors=True)
    if not dom:
        return
    check("layer5", "L5-board-queued", dom.get("colQ") == api["queued"],
          f"DOM 待领取列 {dom.get('colQ')} vs /api/state queued {api['queued']}")
    check("layer5", "L5-board-claimed", dom.get("colC") == api["claimed"],
          f"DOM 进行中列 {dom.get('colC')} vs /api/state claimed {api['claimed']}")
    check("layer5", "L5-board-done", dom.get("colD") == api["done"],
          f"DOM 已完成列 {dom.get('colD')} vs /api/state done {api['done']}")
    check("layer5", "L5-review-pending", dom.get("reviewCards") == api["review_pending"],
          f"DOM 待审卡片 {dom.get('reviewCards')} vs /api/review pending {api['review_pending']}")
    kpis = dom.get("kpis") or ""
    for key, label in (("queued", "待领取"), ("claimed", "进行中"), ("done", "已完成")):
        present = str(api[key]) in kpis
        check("layer5", f"L5-kpi-{key}", present,
              f"KPI 文本含 {label}={api[key]}：{'是' if present else '否'}；KPI 文本={kpis[:200]!r}")
    check("layer5", "L5-inbox-nonempty", (dom.get("inboxText") or 0) > 100,
          f"收件箱 pane 文本长度 {dom.get('inboxText')}")


def layer6():
    log("== 第 6 层：全链路现网跑通（派发→领取→完成→评审）==")
    code, tpls, _ = curl_json("GET", "/api/templates")
    old = [t for t in (tpls or []) if t.get("name") == TPL_NAME]
    tpl_id = None
    if old:
        tpl_id = old[0]["id"]
        log(f"已存在同名测试模板 id={tpl_id}，复用（不重复创建）")
    else:
        code, tpl, _ = curl_json("POST", "/api/templates",
                                 {"name": TPL_NAME, "title": TPL_TITLE, "body": TPL_BODY})
        check("layer6", "L6-template-create", code == 200 and tpl and tpl.get("id"),
              f"HTTP {code} tpl={json.dumps(tpl, ensure_ascii=False)[:300]}")
        if not (code == 200 and tpl and tpl.get("id")):
            return
        tpl_id = tpl["id"]
    task_id = None
    used_field = None
    for field in ("assignee", "agent"):
        code, disp, raw = curl_json("POST", f"/api/templates/{tpl_id}/dispatch",
                                    {field: "worker-01"})
        log(f"派发尝试字段 {field}：HTTP {code} body={raw[:300]}")
        if code == 200 and disp and (disp.get("taskId") or disp.get("id")):
            task_id = disp.get("taskId") or disp.get("id")
            used_field = field
            break
        if code not in (400,):
            break
    check("layer6", "L6-dispatch", task_id is not None,
          f"接受的字段={used_field} 新任务 #{task_id}（界面写法 assignee {'被接受' if used_field == 'assignee' else '未被接受'})")
    if not task_id:
        return
    time.sleep(1.0)
    code, task, _ = curl_json("GET", f"/api/task?id={task_id}")
    check("layer6", "L6-task-visible", code == 200 and task and task.get("id") == task_id,
          f"HTTP {code} status={(task or {}).get('status')} assignee={(task or {}).get('assignee')}")
    claimed = bus("bus_claim_task", {"agent": "worker-01", "id": task_id})
    ok_claim = isinstance(claimed, dict) and (claimed.get("ok") is True or "error" not in claimed or claimed.get("claimedBy") == "worker-01")
    check("layer6", "L6-claim", ok_claim, f"bus_claim_task 返回={json.dumps(claimed, ensure_ascii=False)[:300]}")
    code, task2, _ = curl_json("GET", f"/api/task?id={task_id}")
    check("layer6", "L6-claim-visible", code == 200 and (task2 or {}).get("status") == "claimed",
          f"领取后状态={(task2 or {}).get('status')}")
    done = bus("bus_complete_task", {"agent": "worker-01", "id": task_id, "result": "385-OK：v36 全链路测试任务完成"})
    ok_done = isinstance(done, dict) and ("error" not in done or done.get("ok") is True)
    check("layer6", "L6-complete", ok_done, f"bus_complete_task 返回={json.dumps(done, ensure_ascii=False)[:300]}")
    code, task3, _ = curl_json("GET", f"/api/task?id={task_id}")
    check("layer6", "L6-complete-visible", code == 200 and (task3 or {}).get("status") == "done",
          f"完成后状态={(task3 or {}).get('status')}")
    code, rev, raw = curl_json("POST", "/api/review",
                               {"id": task_id, "decision": "approved", "by": "总管", "note": "【385测试】全链路验证通过"})
    check("layer6", "L6-review", code == 200,
          f"HTTP {code} body={raw[:300]}")
    code, review, _ = curl_json("GET", "/api/review")
    pend_ids = [t.get("id") for t in (review or {}).get("pending", [])]
    check("layer6", "L6-review-visible", task_id not in pend_ids,
          f"评审后待审列表是否仍含 #{task_id}：{'是（异常）' if task_id in pend_ids else '否（已移出）'}")
    code, dele, raw = curl_json("DELETE", f"/api/templates?id={tpl_id}")
    if code != 200:
        code, dele, raw = curl_json("DELETE", f"/api/templates/{tpl_id}")
    check("layer6", "L6-template-cleanup", code == 200,
          f"删除测试模板 HTTP {code} body={raw[:200]}")
    log(f"链路完成：测试任务 #{task_id}（派发字段 {used_field}）已走完派发→领取→完成→评审；"
        f"测试模板 id={tpl_id} 已删除；任务记录保留在看板/审计中备查。")


def main():
    try:
        layer5()
    except Exception as e:
        log(f"第 5 层异常：{e!r}")
        results["layer5"].append({"name": "L5-exception", "ok": False, "detail": repr(e)[:300]})
    try:
        layer6()
    except Exception as e:
        log(f"第 6 层异常：{e!r}")
        results["layer6"].append({"name": "L6-exception", "ok": False, "detail": repr(e)[:300]})
    fails = [r for v in (results["layer5"], results["layer6"]) for r in v if not r["ok"]]
    results["verdict"] = "PASS" if not fails else "FAIL"
    log(f"== 汇总：第 5 层 {sum(r['ok'] for r in results['layer5'])}/{len(results['layer5'])} 通过；"
        f"第 6 层 {sum(r['ok'] for r in results['layer6'])}/{len(results['layer6'])} 通过；"
        f"verdict={results['verdict']} ==")
    with open(os.path.join(HERE, "run-integration-system.json"), "w") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    sys.exit(0 if results["verdict"] == "PASS" else 1)


if __name__ == "__main__":
    main()
