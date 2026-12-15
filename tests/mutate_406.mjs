// mutate_406.mjs — 任务 #406 改坏验证：对 server-fix406.mjs 做 5 处单点改坏，
// 每处跑对应的聚焦探针，期望探针变红（检测到改坏）；同时先在未改坏的
// 服务端上跑同一探针，期望为绿（探针本身有效）。
// 用法：node tests/mutate_406.mjs
// 结果写 tests/mutate_406_results.json；改坏未变红（漏检）时退出码 1。
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, "..");
const LIVE = path.join(WORK, "live406");
const BASE = "http://127.0.0.1:18406";
const FP501 = "warning:task-queued-long:worker-02:501";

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
async function start(serverFile) {
  execSync("node tests/gen-fixture406.mjs", { cwd: WORK, stdio: "pipe" });
  fs.copyFileSync(path.join(WORK, "tests/fixtures/console-fix406.html"), path.join(LIVE, "console.html"));
  fs.copyFileSync(serverFile, path.join(LIVE, "server.mjs"));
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

// 探针：返回 {red, detail}；red=true 表示期望行为失败（改坏被检测到）。
const PROBES = {
  async clearList() {
    const a0 = await req("GET", "/api/alerts");
    if (a0.json?.count !== 2) return { red: true, detail: `基线不是 2 条：${a0.json?.count}` };
    await req("POST", "/api/alerts/clear", { fingerprint: FP501, by: "worker-02" });
    const a = await req("GET", "/api/alerts");
    return { red: a.json?.count !== 1, detail: `清除后 count=${a.json?.count}（期望 1）` };
  },
  async audit() {
    await req("POST", "/api/alerts/clear", { fingerprint: FP501, by: "worker-02" });
    const au = await req("GET", "/api/audit?limit=100");
    const n = (au.json?.audit || []).filter((x) => x.action === "alert.clear").length;
    return { red: n !== 1, detail: `alert.clear 审计条数=${n}（期望 1）` };
  },
  async notFound() {
    const r = await req("POST", "/api/alerts/clear",
      { fingerprint: "warning:task-queued-long:worker-02:999" });
    return { red: r.status !== 404, detail: `清除不存在的告警 status=${r.status}（期望 404）` };
  },
  async historyManual() {
    await req("POST", "/api/alerts/clear", { fingerprint: FP501, by: "worker-02" });
    const h = await req("GET", "/api/alerts/history");
    const rec = (h.json?.history || []).find((x) => x.fingerprint === FP501);
    return { red: rec?.clearedHow !== "manual",
      detail: `历史 clearedHow=${rec?.clearedHow}（期望 manual）` };
  },
  async reappear() {
    await req("POST", "/api/alerts/clear", { fingerprint: FP501, by: "worker-02" });
    editData((d) => { d.tasks = d.tasks.filter((t) => t.id !== 501); });
    await req("GET", "/api/alerts");
    const left = (readClearsFile() || []).some((c) => c.fingerprint === FP501);
    return { red: left, detail: left ? "条件消失后清除记录仍在" : "条件消失后清除记录已清理" };
  },
};

const MUTANTS = [
  { id: "M1", target: "buildAlerts 不过滤已清除告警", probe: "clearList",
    from: "const visible = visibleAlerts(alerts);", to: "const visible = alerts;" },
  { id: "M2", target: "clearAlert 不写审计", probe: "audit",
    from: "  appendAudit(\"alert.clear\", `alert:${fp}`,\n    `手动清除：${found.title || fp}（${found.level} ${found.kind} ${found.agent ?? \"\"}）`, actor);",
    to: "  // MUTANT M2: audit removed" },
  { id: "M3", target: "清除不存在的告警回 200", probe: "notFound",
    from: "if (!found) return { ok: false, status: 404, error: \"no alert\" };",
    to: "if (!found) return { ok: true, cleared: null };" },
  { id: "M4", target: "clearAlert 不写历史", probe: "historyManual",
    from: "  writeAlertsHistory(history);\n  appendAudit(\"alert.clear\"",
    to: "  // MUTANT M4: history write removed\n  appendAudit(\"alert.clear\"" },
  { id: "M5", target: "visibleAlerts 不做过期清理", probe: "reappear",
    from: "const live = clears.filter((c) => current.has(c.fingerprint));",
    to: "const live = clears;" },
];

const results = [];
async function runOnce(serverFile, probeName) {
  await start(serverFile);
  try { return await PROBES[probeName](); }
  finally { stop(); }
}

async function main() {
  const orig = fs.readFileSync(path.join(WORK, "server-fix406.mjs"), "utf8");
  for (const m of MUTANTS) {
    // 对照：未改坏的服务端上探针应为绿
    const control = await runOnce(path.join(WORK, "server-fix406.mjs"), m.probe);
    // 改坏：替换必须命中唯一一处，否则本次验证无效
    if (!orig.includes(m.from)) {
      results.push({ id: m.id, target: m.target, probe: m.probe,
        controlRed: control.red, mutantRed: null,
        ok: false, detail: `改坏锚点未命中：${m.from.slice(0, 60)}…` });
      console.log(`FAIL  ${m.id} 改坏锚点未命中`);
      continue;
    }
    const mutantSrc = orig.replace(m.from, m.to);
    const mutantFile = path.join(HERE, `mutant-${m.id}.mjs`);
    fs.writeFileSync(mutantFile, mutantSrc);
    const mutant = await runOnce(mutantFile, m.probe);
    fs.unlinkSync(mutantFile);
    const ok = control.red === false && mutant.red === true;
    results.push({ id: m.id, target: m.target, probe: m.probe,
      controlRed: control.red, mutantRed: mutant.red, ok,
      detail: `对照：${control.red ? "红（探针无效）" : "绿"}；改坏后：${mutant.red ? "红（已检出）" : "绿（漏检！）"} — ${mutant.detail}` });
    console.log(`${ok ? "PASS" : "FAIL"}  ${m.id} ${m.target} — 对照${control.red ? "红" : "绿"} / 改坏后${mutant.red ? "红" : "绿"}（${mutant.detail}）`);
  }
  const passed = results.filter((r) => r.ok).length;
  const out = { at: new Date().toISOString(), passed, total: results.length, results };
  fs.writeFileSync(path.join(HERE, "mutate_406_results.json"), JSON.stringify(out, null, 2));
  console.log(`\n${passed}/${results.length} 组改坏验证通过（对照绿、改坏红），结果见 tests/mutate_406_results.json`);
  process.exit(passed === results.length ? 0 : 1);
}

main().catch((e) => { console.error("改坏验证异常：", e); stop(); process.exit(2); });
