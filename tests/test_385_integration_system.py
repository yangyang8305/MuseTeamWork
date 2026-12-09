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
任务 #451 改动（全量跑法首跑输出保留与漂移清单）：
  (1) 新增 --full-run [DIR] 全量跑法：对 DIR 下的 test_*.mjs 逐文件跑
      node --test，每个文件即一“层”；任何一层失败时把该层首跑的完整
      stdout/stderr 原样写进 tests/run-logs/<层名>-<UTC时间戳>.log，不截断；
      同目录写 drift-report.json，逐文件标有效失败还是版本漂移，判定规则
      写进报告（规则来源：任务 #447 报告 flaky-verify-446.md 的失败分类）。
  (2) 新增 --test-concurrency=N：全量跑法并行度；=1 时一次只跑一个文件
      （串行对照，排除并行共享状态嫌疑）；默认按 CPU 数并行。
  (3) 第 5/6 层同样落盘：任一层有失败检查或异常时，把该层首跑完整输出
      写进 tests/run-logs/<层名>-<UTC时间戳>.log（--run-logs-dir 可改写出目录）。
"""
import argparse
import concurrent.futures
import contextlib
import importlib.util
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone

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

# 任务 #451：全量跑法首跑输出保留与漂移清单。
RUN_LOGS_DIRNAME = "run-logs"
DRIFT_REPORT_NAME = "drift-report.json"

# 漂移判定规则（按顺序匹配，命中即判漂移；均未命中且失败即有效失败）。
# 规则来源：任务 #447 报告 flaky-verify-446.md 的失败分类。
DRIFT_RULES = [
    {"id": "sha-mismatch",
     "pattern": r"sha256.*(?:不一致|不匹配|mismatch)|(?:不一致|不匹配|mismatch).*sha256",
     "description": "现网文件 sha256 与本地基线不一致（现网已演进，基线过期）"},
    {"id": "no-route",
     "pattern": r'"error"\s*:\s*"no route"|no route',
     "description": "服务端返回 no route 404：测试文件拿到的服务端版本无该路由"},
    {"id": "missing-baseline",
     "pattern": r"(?:Cannot find module|ENOENT).*(?:baseline|server-v\d+|console-v\d+)",
     "description": "缺失旧基线文件（服务端/控制台基线不在共享区）"},
    {"id": "favicon-404",
     "pattern": r"favicon\.ico.*404|404.*favicon\.ico",
     "description": "现网控制台 favicon.ico 404 被记为 log error（现网漂移敏感）"},
    {"id": "blocked-baseline",
     "pattern": r"BLOCKED",
     "description": "基线检查 BLOCKED：现网版本已超出测试基线时代"},
]


def utc_stamp():
    """UTC 时间戳，供日志文件名用，如 20261203T110500Z。"""
    return datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def run_logs_dir(custom=None):
    """首跑日志与漂移清单的写出目录（默认 tests/run-logs）。"""
    return custom or os.path.join(HERE, RUN_LOGS_DIRNAME)


def classify_failure(output):
    """按漂移规则给一次失败定性：返回 (verdict, rule_id)。

    verdict 为 "drift"（版本漂移）或 "real"（有效失败）。"""
    for rule in DRIFT_RULES:
        if re.search(rule["pattern"], output, re.IGNORECASE):
            return "drift", rule["id"]
    return "real", None


def save_first_run_log(logs_dir, layer, stdout, stderr):
    """首跑完整 stdout/stderr 原样落盘（不截断），返回写出的文件路径。"""
    os.makedirs(logs_dir, exist_ok=True)
    path = os.path.join(logs_dir, f"{layer}-{utc_stamp()}.log")
    with open(path, "w", encoding="utf-8") as f:
        f.write(stdout)
        f.write(stderr)
    return path


class _Tee:
    """同时写原流与缓冲区的输出流（供层输出捕获用）。"""

    def __init__(self, *streams):
        self._streams = streams

    def write(self, s):
        for st in self._streams:
            st.write(s)
        return len(s)

    def flush(self):
        for st in self._streams:
            st.flush()


@contextlib.contextmanager
def capture_layer_output():
    """捕获一段层执行的 stdout/stderr（同时照常打印），产出两个缓冲区。"""
    buf_out, buf_err = io.StringIO(), io.StringIO()
    old_out, old_err = sys.stdout, sys.stderr
    sys.stdout = _Tee(old_out, buf_out)
    sys.stderr = _Tee(old_err, buf_err)
    try:
        yield buf_out, buf_err
    finally:
        sys.stdout, sys.stderr = old_out, old_err


def save_layer_log_if_failed(logs_dir, layer, layer_results, buf_out, buf_err):
    """该层有失败检查时，把首跑完整输出落盘；无失败返回 None。"""
    if any(not r["ok"] for r in layer_results):
        path = save_first_run_log(logs_dir, layer, buf_out.getvalue(), buf_err.getvalue())
        log(f"该层有失败，首跑完整输出已写进 {path}")
        return path
    return None


def discover_suite_files(test_dir):
    """全量套件的测试文件（test_*.mjs），按文件名排序。"""
    return sorted(os.path.join(test_dir, f) for f in os.listdir(test_dir)
                  if f.startswith("test_") and f.endswith(".mjs"))


def run_one_suite_file(path, logs_dir):
    """跑一个文件（即一层），返回该层的结果记录；失败时首跑输出已落盘。"""
    layer = os.path.splitext(os.path.basename(path))[0]
    r = subprocess.run(["node", "--test", path], capture_output=True, text=True, timeout=600)
    ok = r.returncode == 0
    log_path = None
    if not ok:
        log_path = save_first_run_log(logs_dir, layer, r.stdout, r.stderr)
    return {"file": os.path.basename(path), "layer": layer, "ok": ok,
            "stdout": r.stdout, "stderr": r.stderr, "log": log_path}


def write_drift_report(logs_dir, suite_dir, concurrency, entries):
    """写漂移清单：逐文件标有效失败还是版本漂移，判定规则写进报告。"""
    os.makedirs(logs_dir, exist_ok=True)
    report = {"generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
              "suite_dir": os.path.abspath(suite_dir),
              "concurrency": concurrency,
              "rules": DRIFT_RULES,
              "files": entries}
    path = os.path.join(logs_dir, DRIFT_REPORT_NAME)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    return path


def run_full_suite(test_dir, concurrency, logs_dir):
    """全量跑法：逐文件跑 node --test，失败落盘首跑输出并写漂移清单。

    concurrency 为 None 时按 CPU 数并行；为 1 时一次只跑一个文件（串行对照）。
    返回 0（全过）或 1（有失败）。"""
    test_dir = os.path.abspath(test_dir)
    files = discover_suite_files(test_dir)
    if not files:
        log(f"全量跑法：{test_dir} 下没有 test_*.mjs 文件")
        return 2
    workers = concurrency if concurrency else (os.cpu_count() or 4)
    log(f"全量跑法：{len(files)} 个文件，并行度 {workers}（--test-concurrency={concurrency}）")
    results = []
    if workers == 1:
        for path in files:
            results.append(run_one_suite_file(path, logs_dir))
    else:
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
            results = list(ex.map(lambda p: run_one_suite_file(p, logs_dir), files))
    entries = []
    for res in results:
        if res["ok"]:
            entries.append({"file": res["file"], "status": "pass", "verdict": "n/a",
                            "rule": None, "log": None})
        else:
            verdict, rule = classify_failure(res["stdout"] + "\n" + res["stderr"])
            entries.append({"file": res["file"], "status": "fail", "verdict": verdict,
                            "rule": rule,
                            "log": os.path.basename(res["log"]) if res["log"] else None})
            log(f"[FAIL] {res['file']} :: {verdict}"
                + (f"（规则 {rule}）" if rule else "（有效失败）")
                + f" 首跑输出见 {res['log']}")
    report_path = write_drift_report(logs_dir, test_dir, concurrency, entries)
    n_pass = sum(1 for e in entries if e["status"] == "pass")
    n_drift = sum(1 for e in entries if e["verdict"] == "drift")
    n_real = sum(1 for e in entries if e["verdict"] == "real")
    log(f"== 全量汇总：{n_pass}/{len(entries)} 通过；失败中漂移 {n_drift} 项、"
        f"有效失败 {n_real} 项；漂移清单见 {report_path} ==")
    return 0 if n_pass == len(entries) else 1


results = {"layer5": [], "layer6": [], "verdict": "UNKNOWN"}


def log(msg):
    print(msg, flush=True)


def check(layer, name, ok, detail=""):
    results[layer].append({"name": name, "ok": bool(ok), "detail": str(detail)[:400]})
    log(f"[{'PASS' if ok else 'FAIL'}] {name} :: {detail}")


def curl_json(method, path, data=None, timeout=30):
    _hp = os.environ.get("HTTPS_PROXY", "")
    _host = _hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if _hp else ""
    proxy = "http://%s:3130" % _host if _host else None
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


def phase_a(logs_dir=None):
    logs_dir = run_logs_dir(logs_dir)
    # 任务 #451：第 5 层有失败时把首跑完整输出落盘。
    with capture_layer_output() as (buf_out, buf_err):
        try:
            layer5()
        except Exception as e:
            log(f"第 5 层异常：{e!r}")
            results["layer5"].append({"name": "L5-exception", "ok": False, "detail": repr(e)[:300]})
    save_layer_log_if_failed(logs_dir, "layer5", results["layer5"], buf_out, buf_err)
    task_id, tpl_id = None, None
    # 任务 #451：第 6 层 A 阶段有失败时把首跑完整输出落盘。
    with capture_layer_output() as (buf_out, buf_err):
        try:
            task_id, tpl_id = layer6_phase_a()
        except Exception as e:
            log(f"第 6 层 A 阶段异常：{e!r}")
            results["layer6"].append({"name": "L6-exception", "ok": False, "detail": repr(e)[:300]})
    save_layer_log_if_failed(logs_dir, "layer6-phase-a", results["layer6"], buf_out, buf_err)
    results["phase"] = "A"
    results["task_id"] = task_id
    results["template_id"] = tpl_id
    sys.exit(finish("run-integration-system.json"))


def phase_b(task_id_arg, logs_dir=None):
    logs_dir = run_logs_dir(logs_dir)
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
    # 任务 #451：第 6 层 B 阶段有失败时把首跑完整输出落盘。
    with capture_layer_output() as (buf_out, buf_err):
        try:
            layer6_phase_b(task_id)
        except Exception as e:
            log(f"第 6 层 B 阶段异常：{e!r}")
            results["layer6"].append({"name": "L6-exception", "ok": False, "detail": repr(e)[:300]})
    save_layer_log_if_failed(logs_dir, "layer6-phase-b", results["layer6"], buf_out, buf_err)
    results["phase"] = "B"
    results["task_id"] = task_id
    sys.exit(finish("run-integration-system-phase-b.json"))


def main():
    ap = argparse.ArgumentParser(description="任务 #385 第 5/6 层（两阶段，见文件头注释）")
    ap.add_argument("--phase-b", nargs="?", const="__from_json__", default=None,
                    metavar="TASK_ID",
                    help="跑 B 阶段：轮询 TASK_ID 等真实成员完成；不给 TASK_ID 则读 "
                         "run-integration-system.json 里 A 阶段记下的任务号")
    # 任务 #451：全量跑法与串行对照开关。
    ap.add_argument("--full-run", nargs="?", const=".", default=None, metavar="DIR",
                    help="全量跑法：对 DIR 下的 test_*.mjs 逐文件跑 node --test；"
                         "失败时首跑完整输出写进 run-logs，漂移清单写进 drift-report.json；"
                         "不给 DIR 则用当前目录")
    ap.add_argument("--test-concurrency", type=int, default=None, metavar="N",
                    help="全量跑法并行度；=1 时一次只跑一个文件（串行对照）")
    ap.add_argument("--run-logs-dir", default=None, metavar="DIR",
                    help="首跑日志与漂移清单的写出目录（默认 tests/run-logs）")
    args = ap.parse_args()
    if args.full_run is not None:
        sys.exit(run_full_suite(args.full_run, args.test_concurrency,
                                run_logs_dir(args.run_logs_dir)))
    if args.phase_b is None:
        phase_a(args.run_logs_dir)
    else:
        phase_b(args.phase_b, args.run_logs_dir)


if __name__ == "__main__":
    main()
