// test_406.mjs — 任务 #406 桩测试：对本地复现服务（假 fleet-ws + 真实
// server-fix406.mjs + console-fix406.html，端口 18406/18407）跑 HTTP 级测试。
// 用法：node tests/test_406.mjs
// 本脚本自启自停服务；结果写 tests/test_406_results.json，失败时退出码 1。
// 覆盖任务要求的四类用例：清除成功、清除不存在的告警、清除后列表与历史
// 状态、审计落笔；另加幂等、重新出现语义、静默不动、自动清除不变、
// 语法与界面改动范围检查。
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, "..");
const LIVE = path.join(WORK, "live406");
const BASE = "http://127.0.0.1:18406";
const FP501 = "warning:task-queued-long:worker-02:501";
const FP502 = "warning:task-stuck:worker-02:502";

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || "" });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
}
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 非 JSON */ }
  return { status: r.status, json, text };
}
const getAlerts = async () => (await req("GET", "/api/alerts")).json;
const getHistory = async () => (await req("GET", "/api/alerts/history")).json.history;
const getAudit = async () => (await req("GET", "/api/audit?limit=100")).json.audit;
const histOf = (h, fp) => h.find((x) => x.fingerprint === fp);

function editData(fn) {
  const p = path.join(LIVE, "ghostbus-data.json");
  const d = JSON.parse(fs.readFileSync(p, "utf8"));
  fn(d);
  fs.writeFileSync(p, JSON.stringify(d, null, 2));
}
function readClearsFile() {
  try { return JSON.parse(fs.readFileSync(path.join(LIVE, "alerts-cleared.json"), "utf8")); }
  catch { return null; }
}

let fleetws, server;
async function start() {
  execSync("node tests/gen-fixture406.mjs", { cwd: WORK, stdio: "pipe" });
  fs.copyFileSync(path.join(WORK, "tests/fixtures/console-fix406.html"), path.join(LIVE, "console.html"));
  fs.copyFileSync(path.join(WORK, "server-fix406.mjs"), path.join(LIVE, "server.mjs"));
  for (const f of ["alerts-history.json", "alerts-cleared.json", "alerts-silence.json"])
    try { fs.unlinkSync(path.join(LIVE, f)); } catch { /* 不存在 */ }
  const env = { ...process.env,
    FLEET_WS_TOKEN: "test-token-406", FLEET_CONSOLE_PORT: "18406",
    GHOSTBUS_DATA: path.join(LIVE, "ghostbus-data.json"),
    FLEET_WS_ROOT: path.join(LIVE, "wsroot"), FLEET_WS_URL: "http://127.0.0.1:18407",
    GHOSTBUS_MCP_URL: "http://127.0.0.1:1/mcp" };
  fleetws = spawn("node", [path.join(WORK, "..", "work-398", "fleetws-stub.mjs")], {
    env: { ...env, FLEETWS_PORT: "18407", FLEETWS_VERSIONS: path.join(LIVE, "versions-seed.json") },
    stdio: "pipe" });
  server = spawn("node", [path.join(LIVE, "server.mjs")], { env, stdio: "pipe" });
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(BASE + "/api/audit"); if (r.ok) return; } catch { /* 未起 */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("server did not start");
}
function stop() {
  for (const p of [server, fleetws]) try { p.kill("SIGTERM"); } catch { /* 已停 */ }
}

async function main() {
  try { await start(); } catch (e) { console.error("启动失败：", e.message); process.exit(2); }
  try {
    // 1. 基线：恰好 2 条告警，均带 fingerprint
    let a = await getAlerts();
    check("1 基线告警 2 条且带 fingerprint", a.count === 2
      && a.alerts.every((x) => typeof x.fingerprint === "string")
      && eq(a.alerts.map((x) => x.fingerprint).sort(), [FP501, FP502].sort()),
      `count=${a.count}`);
    check("1b 指纹格式 level:kind:agent:taskId", a.alerts.every((x) =>
      x.fingerprint === `${x.level}:${x.kind}:${x.agent}:${x.title.match(/#(\d+)/)?.[1]}`));

    // 2. 清除成功
    let r = await req("POST", "/api/alerts/clear", { fingerprint: FP501, by: "worker-02" });
    check("2 清除成功 200 且回 cleared", r.status === 200 && r.json?.ok === true
      && r.json.cleared?.fingerprint === FP501 && r.json.cleared?.clearedHow === "manual"
      && r.json.cleared?.clearedBy === "worker-02" && !!r.json.cleared?.clearedAt,
      `status=${r.status} ${JSON.stringify(r.json?.cleared || r.json)}`);

    // 3. 清除后列表：只剩 502；多次读取仍不重现（条件持续存在）
    a = await getAlerts();
    check("3a 清除后列表只剩 502", a.count === 1 && a.alerts[0].fingerprint === FP502,
      `count=${a.count}`);
    a = await getAlerts();
    check("3b 条件持续存在时不重新出现", a.count === 1 && a.alerts[0].fingerprint === FP502,
      `count=${a.count}`);

    // 4. 清除后历史状态
    let h = await getHistory();
    const h501 = histOf(h, FP501), h502 = histOf(h, FP502);
    check("4a 历史 501 记 clearedAt+手动+worker-02", !!h501?.clearedAt
      && h501.clearedHow === "manual" && h501.clearedBy === "worker-02",
      JSON.stringify(h501));
    check("4b 历史 502 仍进行中", h502 && h502.clearedAt === null,
      JSON.stringify(h502));
    check("4c 历史总数仍为 2", h.length === 2, `len=${h.length}`);
    check("4d 清除记录文件落盘", Array.isArray(readClearsFile())
      && readClearsFile().length === 1 && readClearsFile()[0].fingerprint === FP501);

    // 5. 清除不存在的告警
    r = await req("POST", "/api/alerts/clear", { fingerprint: "warning:task-queued-long:worker-02:999", by: "worker-02" });
    check("5a 清除不存在的告警回 404", r.status === 404 && r.json?.error === "no alert",
      `status=${r.status} ${r.text}`);
    r = await req("POST", "/api/alerts/clear", { fingerprint: "" });
    check("5b 缺指纹回 400", r.status === 400 && r.json?.error === "need fingerprint",
      `status=${r.status} ${r.text}`);
    r = await req("POST", "/api/alerts/clear", {});
    check("5c 无 fingerprint 字段回 400", r.status === 400, `status=${r.status}`);

    // 6. 重复清除幂等，不重复记审计
    r = await req("POST", "/api/alerts/clear", { fingerprint: FP501, by: "worker-02" });
    check("6a 重复清除回 alreadyCleared", r.status === 200 && r.json?.alreadyCleared === true,
      `status=${r.status} ${r.text}`);
    const clears = (await getAudit()).filter((x) => x.action === "alert.clear");
    check("6b 审计 alert.clear 仍只有 1 条", clears.length === 1, `n=${clears.length}`);

    // 7. 审计落笔
    const entry = clears[0];
    check("7 审计记清谁何时清哪条", !!entry && entry.target === `alert:${FP501}`
      && entry.actor === "worker-02" && entry.detail.includes("任务 #501")
      && entry.detail.includes("手动清除") && !!entry.at,
      JSON.stringify(entry));

    // 8. 静默不动：建一条静默，再清除 502，静默仍在
    r = await req("POST", "/api/alerts/silence", { kind: "task-stuck", agent: "worker-02", hours: 2, by: "worker-02" });
    check("8a 静默创建成功", r.status === 200 && r.json?.ok === true, `status=${r.status}`);
    r = await req("POST", "/api/alerts/clear", { fingerprint: FP502, by: "worker-02" });
    check("8b 清除 502 成功", r.status === 200 && r.json?.ok === true, `status=${r.status}`);
    const sil = await req("GET", "/api/alerts/silence");
    check("8c 清除后静默仍在", sil.json?.silences?.length === 1
      && sil.json.silences[0].kind === "task-stuck" && sil.json.silences[0].agent === "worker-02",
      JSON.stringify(sil.json));
    a = await getAlerts();
    check("8d 两条都清后列表为空", a.count === 0, `count=${a.count}`);

    // 9. 重新出现语义：501 条件消失 → 清除记录失效；再触发 → 重现
    editData((d) => { d.tasks = d.tasks.filter((t) => t.id !== 501); });
    a = await getAlerts();
    check("9a 条件消失后清除记录被清理", Array.isArray(readClearsFile())
      && !readClearsFile().some((c) => c.fingerprint === FP501),
      JSON.stringify(readClearsFile()));
    editData((d) => {
      const t = { id: 501, title: "排队很久的任务", status: "queued", assignee: "worker-02",
        createdAt: new Date(Date.now() - 3600e3).toISOString(),
        updatedAt: new Date(Date.now() - 3600e3).toISOString() };
      d.tasks.push(t);
    });
    a = await getAlerts();
    check("9b 条件再次触发时告警重新出现", a.count === 1 && a.alerts[0].fingerprint === FP501,
      `count=${a.count} ${JSON.stringify(a.alerts.map((x) => x.fingerprint))}`);
    h = await getHistory();
    const h501b = histOf(h, FP501);
    check("9c 重现后历史 clearedAt 清回 null 且 count 递增", h501b?.clearedAt === null
      && (h501b?.count || 0) >= 2, JSON.stringify(h501b));

    // 10. 自动清除不变：501 条件消失 → 自动清除记 clearedHow auto，不多记审计
    const auditBefore = (await getAudit()).filter((x) => x.action === "alert.clear").length;
    editData((d) => { d.tasks = d.tasks.filter((t) => t.id !== 501); });
    a = await getAlerts();
    h = await getHistory();
    const h501c = histOf(h, FP501);
    check("10a 自动清除写 clearedAt 且方式为 auto", !!h501c?.clearedAt
      && h501c.clearedHow === "auto" && !("clearedBy" in h501c),
      JSON.stringify(h501c));
    const auditAfter = (await getAudit()).filter((x) => x.action === "alert.clear").length;
    check("10b 自动清除不多记 alert.clear 审计", auditAfter === auditBefore,
      `before=${auditBefore} after=${auditAfter}`);

    // 11. 语法检查
    try {
      execSync(`node --check ${path.join(WORK, "server-fix406.mjs")}`, { stdio: "pipe" });
      check("11a 服务端 node --check 通过", true);
    } catch { check("11a 服务端 node --check 通过", false); }
    try {
      execSync("python3 -c \"import re; html=open('tests/fixtures/console-fix406.html',encoding='utf-8').read(); open('tests/fixtures/console-fix406.html.inline.js','w',encoding='utf-8').write('\\n'.join(re.findall(r'<script>(.*?)</script>', html, re.S)))\"",
        { cwd: WORK, stdio: "pipe" });
      execSync(`node --check ${path.join(WORK, "tests/fixtures/console-fix406.html.inline.js")}`, { stdio: "pipe" });
      check("11b 界面内联 JS node --check 通过", true);
    } catch { check("11b 界面内联 JS node --check 通过", false); }

    // 12. 界面改动范围：diff 只动告警相关行（diff 有差异时退出码为 1，需接住）
    const diff = (() => {
      try { return execSync(`diff -U0 ${path.join(WORK, "console-v40-live.html")} ${path.join(WORK, "tests/fixtures/console-fix406.html")}`, { encoding: "utf8" }); }
      catch (e) { return e.stdout?.toString() || ""; }
    })();
    const hunks = [...diff.matchAll(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/gm)]
      .map((m) => [Number(m[1]), Number(m[2])]);
    const inAlertSection = hunks.every(([o, n]) => o >= 1880 && o <= 1960 && n >= 1880 && n <= 1960);
    check("12a 界面 diff 全部 hunk 在告警区 1880–1960 行内", hunks.length > 0 && inAlertSection,
      `hunks=${JSON.stringify(hunks)}`);
    check("12b 界面 diff 含清除按钮与手动标记、不碰静默", diff.includes("data-alert-clear")
      && diff.includes("clearAlert") && diff.includes("（手动）")
      && !diff.split("\n").some((l) => (l.startsWith("+") || l.startsWith("-"))
        && !l.startsWith("+++") && !l.startsWith("---") && l.includes("silence")),
      `${diff.split("\n").filter((l) => l.startsWith("@@")).join(" ")}`);
    // 12c 空态文案保持
    const html = fs.readFileSync(path.join(WORK, "tests/fixtures/console-fix406.html"), "utf8");
    check("12c 无告警空态文案保持", html.includes("当前没有未清除的告警")
      && html.includes("当前没有未清除的告警。"), "空态文案缺失");
    // 12d 服务端 diff：删除行只限预期的几处（其余全是新增）
    const sdiff = (() => {
      try { return execSync(`diff -U0 ${path.join(WORK, "server-shared.mjs")} ${path.join(WORK, "server-fix406.mjs")}`, { encoding: "utf8" }); }
      catch (e) { return e.stdout?.toString() || ""; }
    })();
    const removed = sdiff.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"))
      .map((l) => l.slice(1).trim());
    const expectedRemoved = [
      "const list = alerts ?? computeAlerts().alerts;",
      "updateAlertsHistory(alerts, new Date(now).toISOString());",
      "return { now: new Date(now).toISOString(), alert_at_pct: alertAt, count: alerts.length,",
      "critical: alerts.filter((a) => a.level === \"critical\").length,",
      "warning: alerts.filter((a) => a.level === \"warning\").length, alerts };",
      "alertFingerprint, alertTaskId, listAlertsHistory, soulDispatchBody, soulView, wsSearch,",
      "if (!current.has(h.fingerprint) && !h.clearedAt) h.clearedAt = now;",
    ];
    check("12d 服务端删除行只限预期改动处", removed.length > 0
      && removed.every((l) => expectedRemoved.includes(l)),
      `removed=${JSON.stringify(removed)}`);
  } finally {
    stop();
  }
  const passed = results.filter((r) => r.ok).length;
  const out = { at: new Date().toISOString(), passed, total: results.length, results };
  fs.writeFileSync(path.join(HERE, "test_406_results.json"), JSON.stringify(out, null, 2));
  console.log(`\n${passed}/${results.length} 通过，结果见 tests/test_406_results.json`);
  process.exit(passed === results.length ? 0 : 1);
}

main();
