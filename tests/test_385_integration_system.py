#!/usr/bin/env python3
"""任务 #385 第 5/6 层：前后端结合对账 + 系统全链路现网跑通。

两阶段跑法（任务 #415：中转拒绝冒充领取/完成，harness 不许再以他人身份
claim/complete，改轮询等真实成员走完链路）：
  A 阶段（默认，不带参数）：
      python3 tests/test_385_integration_system.py
      跑第 5 层全量 + 第 6 层 A 阶段：经控制台模板派发真实任务给 worker-01，
      核对 /api/task 可见后即退出；任务号与模板 id 写进
      run-integration-system.json。A 阶段不领取、不完成任务。
  B 阶段（真实成员已领取并完成之后）：
      python3 tests/test_385_integration_system.py --phase-b [TASK_ID]
      TASK_ID 不给则读 run-integration-system.json 里 A 阶段记下的任务号；
      轮询 /api/task?id= 等任务状态变 done（上限 1500 秒，每 10 秒一次），
      再走评审（/api/review 通过）与模板清理；结果写进
      run-integration-system-phase-b.json。
  验收示例：B 阶段对本轮已派的 #414（worker-01 已领取并完成）跑：
      python3 tests/test_385_integration_system.py --phase-b 414

任务 #404 改动：bus() 对写调用显式传 BUS_CALL_ALLOW_WRITE=1——bus-call.sh
写操作默认拒绝，须显式确认；其余逻辑未动。
任务 #415 改动：
  (1) 第 5 层改用 chc._ForwardProxy(*chc.tunnel_proxy_from_env())（原
      _LocalForwardProxy 不存在）；代理地址用 f'http://127.0.0.1:{proxy.port}'，
      用 with 语句结束（_ForwardProxy 是上下文管理器，有 .port，无 .url/.stop()）。
  (2) bus() 解析失败时从 _raw 的 JSON-RPC 里提错误：isError 为真或文本以
      Error: 开头就返回 {'error': ...}，不再把中转拒绝误判为成功；
      L6-review-visible 先确认任务状态为 done 再判不在待审列表。
  (3) 第 6 层改两阶段（见上），不再以他人身份 bus_claim_task/bus_complete_task。
  (4) 第 5 层两处计数口径（harness 侧，与产品无关）：评审 pane 卡片含已决
      历史，L5-review-pending 按 pending+decided 对；KPI“已完成”是累计数，
      L5-kpi-done 按 state.counts.done 对，不再按当前已完成列长度对。
"""
import argparse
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
POLL_TIMEOUT = 1500
POLL_INTERVAL = 10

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


def _rpc_error_text(stdout):
    """从 bus-call.sh 的原始 JSON-RPC 输出里提错误文本。

    中转拒绝（如以他人令牌 claim）时返回 isError 的 JSON-RPC 或
    以 Error: 开头的文本；提不到就返回 None。"""
    try:
        d = json.loads(stdout)
        content = d["result"]["content"]
        txt = content[0]["text"] if content else ""
        if d.get("result", {}).get("isError") or (isinstance(txt, str) and txt.startswith("Error:")):
            return txt
    except Exception:
        pass
    return None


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
        if d.get("result", {}).get("isError"):
            return {"error": txt}
        if isinstance(txt, str) and txt.startswith("Error:"):
            return {"error": txt}
        return json.loads(txt)
    except Exception:
        pass
    # 任务 #415：解析失败也别直接当成功——先看 _raw 里是不是中转拒绝。
    err = _rpc_error_text(r.stdout)
    if err is not None:
        return {"error": err}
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
        # 评审 pane 的卡片含已决历史：pending + decided。
        "review_total": len((review or {}).get("pending", [])) + len((review or {}).get("decided", [])),
        # KPI 的“已完成”是累计数（state.counts.done），不是当前已完成列长度。
        "done_cumulative": (state.get("counts") or {}).get("done"),
        "projects": len(projects or []),
        "tasks_total": len(tasks or []),
        "usage_members": len(usage or []),
    }
    log(f"API 数字：{json.dumps(api, ensure_ascii=False)}")
    chc = load_chc()
    profile = tempfile.mkdtemp(prefix="chrome-385-")
    dom = {}
    try:
        # 任务 #415：_ForwardProxy(upstream_host, upstream_port, auth=None)，
        # 上下文管理器，端口在 .port；用 with 结束，不再调不存在的 .url/.stop()。
        with chc._ForwardProxy(*chc.tunnel_proxy_from_env()) as proxy:
            args = [CHROME, "--headless=new", "--no-sandbox", "--disable-gpu",
                    "--disable-dev-shm-usage", "--hide-scrollbars",
                    "--proxy-server=" + f"http://127.0.0.1:{proxy.port}",
                    "--disable-features=LocalNetworkAccessChecks",
                    "--disable-background-networking", "--disable-component-update",
                    "--disable-sync", "--no-first-run", "--disable-breakpad",
                    "--disable-crash-reporter", "--disable-domain-reliability",
                    f"--remote-debugging-port={PORT}",
                    "--window-size=1600,900",
                    f"--user-data-dir={profile}", "about:blank"]
            args += chc._webgl_policy_args(CHROME)
            proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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
    finally:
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
    check("layer5", "L5-review-pending", dom.get("reviewCards") == api["review_total"],
          f"DOM 评审卡片 {dom.get('reviewCards')} vs /api/review pending+decided "
          f"{api['review_pending']}+{len((review or {}).get('decided', []))}={api['review_total']}")
    kpis = dom.get("kpis") or ""
    kpi_expected = {"queued": api["queued"], "claimed": api["claimed"],
                    "done": api["done_cumulative"] if api["done_cumulative"] is not None else api["done"]}
    for key, label in (("queued", "待领取"), ("claimed", "进行中"), ("done", "已完成")):
        present = str(kpi_expected[key]) in kpis
        check("layer5", f"L5-kpi-{key}", present,
              f"KPI 文本含 {label}={kpi_expected[key]}：{'是' if present else '否'}；KPI 文本={kpis[:200]!r}")
    check("layer5", "L5-inbox-nonempty", (dom.get("inboxText") or 0) > 100,
          f"收件箱 pane 文本长度 {dom.get('inboxText')}")


def layer6_phase_a():
    """第 6 层 A 阶段：派发真实任务、核对可见后即退出，不领取、不完成。"""
    log("== 第 6 层 A 阶段：派发真实任务并核对可见（不领取、不完成）==")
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
            return None, None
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
        return None, tpl_id
    time.sleep(1.0)
    code, task, _ = curl_json("GET", f"/api/task?id={task_id}")
    check("layer6", "L6-task-visible", code == 200 and task and task.get("id") == task_id,
          f"HTTP {code} status={(task or {}).get('status')} assignee={(task or {}).get('assignee')}")
    log(f"A 阶段完成：测试任务 #{task_id}（派发字段 {used_field}）已派给 worker-01，"
        f"测试模板 id={tpl_id}；等真实成员领取与完成后再跑 B 阶段："
        f"python3 {os.path.basename(__file__)} --phase-b {task_id}")
    return task_id, tpl_id


def poll_task_done(task_id):
    """轮询 /api/task?id= 等任务变 done，上限 POLL_TIMEOUT 秒。

    返回 (task, seen_claimed, seen_statuses)：task 为最后一次取到的任务记录
    （None 表示一直取不到）；seen_claimed 表示轮询中是否观测到 claimed 状态。"""
    seen_claimed = False
    seen_statuses = []
    task = None
    start = time.time()
    deadline = start + POLL_TIMEOUT
    while True:
        code, task, _ = curl_json("GET", f"/api/task?id={task_id}")
        status = (task or {}).get("status") if code == 200 else None
        if status and (not seen_statuses or seen_statuses[-1] != status):
            seen_statuses.append(status)
            log(f"轮询 #{task_id}：status={status}（已等 {int(time.time() - start)} 秒）")
        if status == "claimed":
            seen_claimed = True
        if status == "done":
            break
        if time.time() >= deadline:
            break
        time.sleep(POLL_INTERVAL)
    return task, seen_claimed, seen_statuses


def layer6_phase_b(task_id):
    """第 6 层 B 阶段：轮询等真实成员完成，再走评审与模板清理。"""
    log(f"== 第 6 层 B 阶段：轮询 #{task_id} 等真实成员完成（上限 {POLL_TIMEOUT} 秒）==")
    task, seen_claimed, seen_statuses = poll_task_done(task_id)
    done = bool(task) and task.get("status") == "done"
    check("layer6", "L6-wait-done", done,
          f"#{task_id} 在 {POLL_TIMEOUT} 秒内变 done：{'是' if done else '否'}；"
          f"观测到的状态序列={seen_statuses}；当前状态={(task or {}).get('status')}")
    if not done:
        return None
    claimed_ok = seen_claimed or bool(task.get("claimedAt")) or task.get("claimedBy") == "worker-01"
    check("layer6", "L6-claim-visible", claimed_ok,
          f"领取证据：轮询见过 claimed={seen_claimed}；"
          f"claimedBy={task.get('claimedBy')} claimedAt={task.get('claimedAt')}")
    check("layer6", "L6-complete-visible", task.get("status") == "done",
          f"完成后状态={task.get('status')} result={str(task.get('result'))[:100]}")
    code, rev, raw = curl_json("POST", "/api/review",
                               {"id": task_id, "decision": "approved", "by": "总管", "note": "【385测试】全链路验证通过"})
    check("layer6", "L6-review", code == 200,
          f"HTTP {code} body={raw[:300]}")
    # 任务 #415：不能只看不在待审列表——未完成任务本来就不在列表里；
    # 须先确认任务状态为 done 再判。
    code, task_now, _ = curl_json("GET", f"/api/task?id={task_id}")
    is_done = code == 200 and (task_now or {}).get("status") == "done"
    code, review, _ = curl_json("GET", "/api/review")
    pend_ids = [t.get("id") for t in (review or {}).get("pending", [])]
    check("layer6", "L6-review-visible", is_done and task_id not in pend_ids,
          f"任务状态={'done' if is_done else (task_now or {}).get('status')}；"
          f"评审后待审列表是否仍含 #{task_id}：{'是（异常）' if task_id in pend_ids else '否（已移出）'}")
    tpl_id = read_phase_a_template_id(task_id)
    cleaned = cleanup_template(tpl_id)
    check("layer6", "L6-template-cleanup", cleaned[0], cleaned[1])
    log(f"链路完成：测试任务 #{task_id} 已走完派发→领取→完成→评审；"
        f"测试模板已清理；任务记录保留在看板/审计中备查。")


def read_phase_a_template_id(task_id):
    """B 阶段清理模板用的 id：若任务号与 A 阶段记录一致就用记录的模板 id，
    否则按模板名查找（A 阶段未跑过、如直接对 #414 跑 B 阶段时）。"""
    try:
        with open(os.path.join(HERE, "run-integration-system.json")) as f:
            rec = json.load(f)
        if rec.get("task_id") == task_id and rec.get("template_id"):
            return rec["template_id"]
    except Exception:
        pass
    code, tpls, _ = curl_json("GET", "/api/templates")
    hit = [t for t in (tpls or []) if t.get("name") == TPL_NAME]
    return hit[0]["id"] if hit else None


def cleanup_template(tpl_id):
    """删除测试模板。模板已不存在（此前已删）也算通过。"""
    if tpl_id is None:
        code, tpls, _ = curl_json("GET", "/api/templates")
        hit = [t for t in (tpls or []) if t.get("name") == TPL_NAME]
        if not hit:
            return True, "同名测试模板已不存在（此前已删）"
        tpl_id = hit[0]["id"]
    code, dele, raw = curl_json("DELETE", f"/api/templates?id={tpl_id}")
    if code != 200:
        code, dele, raw = curl_json("DELETE", f"/api/templates/{tpl_id}")
    if code == 200:
        return True, f"删除测试模板 id={tpl_id} HTTP {code}"
    code2, tpls, _ = curl_json("GET", "/api/templates")
    if not [t for t in (tpls or []) if t.get("name") == TPL_NAME]:
        return True, f"模板 id={tpl_id} 删除返回 HTTP {code}，但同名模板已不存在（视为已删）"
    return False, f"删除测试模板 id={tpl_id} HTTP {code} body={raw[:200]}"


def finish(out_name):
    fails = [r for v in (results["layer5"], results["layer6"]) for r in v if not r["ok"]]
    results["verdict"] = "PASS" if not fails else "FAIL"
    log(f"== 汇总：第 5 层 {sum(r['ok'] for r in results['layer5'])}/{len(results['layer5'])} 通过；"
        f"第 6 层 {sum(r['ok'] for r in results['layer6'])}/{len(results['layer6'])} 通过；"
        f"verdict={results['verdict']} ==")
    with open(os.path.join(HERE, out_name), "w") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    return 0 if results["verdict"] == "PASS" else 1


def phase_a():
    try:
        layer5()
    except Exception as e:
        log(f"第 5 层异常：{e!r}")
        results["layer5"].append({"name": "L5-exception", "ok": False, "detail": repr(e)[:300]})
    task_id, tpl_id = None, None
    try:
        task_id, tpl_id = layer6_phase_a()
    except Exception as e:
        log(f"第 6 层 A 阶段异常：{e!r}")
        results["layer6"].append({"name": "L6-exception", "ok": False, "detail": repr(e)[:300]})
    results["phase"] = "A"
    results["task_id"] = task_id
    results["template_id"] = tpl_id
    sys.exit(finish("run-integration-system.json"))


def phase_b(task_id_arg):
    if task_id_arg == "__from_json__":
        try:
            with open(os.path.join(HERE, "run-integration-system.json")) as f:
                rec = json.load(f)
            task_id = rec.get("task_id")
        except Exception as e:
            log(f"B 阶段读不到任务号：run-integration-system.json 缺失或无 task_id（{e!r}）；"
                "请给 --phase-b TASK_ID 显式传任务号")
            sys.exit(2)
        if not task_id:
            log("B 阶段读不到任务号：run-integration-system.json 里 task_id 为空；"
                "请给 --phase-b TASK_ID 显式传任务号")
            sys.exit(2)
    else:
        try:
            task_id = int(task_id_arg)
        except Exception:
            log(f"B 阶段任务号非法：{task_id_arg!r}")
            sys.exit(2)
    try:
        layer6_phase_b(task_id)
    except Exception as e:
        log(f"第 6 层 B 阶段异常：{e!r}")
        results["layer6"].append({"name": "L6-exception", "ok": False, "detail": repr(e)[:300]})
    results["phase"] = "B"
    results["task_id"] = task_id
    sys.exit(finish("run-integration-system-phase-b.json"))


def main():
    ap = argparse.ArgumentParser(description="任务 #385 第 5/6 层（两阶段，见文件头注释）")
    ap.add_argument("--phase-b", nargs="?", const="__from_json__", default=None,
                    metavar="TASK_ID",
                    help="跑 B 阶段：轮询 TASK_ID 等真实成员完成；不给 TASK_ID 则读 "
                         "run-integration-system.json 里 A 阶段记下的任务号")
    args = ap.parse_args()
    if args.phase_b is None:
        phase_a()
    else:
        phase_b(args.phase_b)


if __name__ == "__main__":
    main()
