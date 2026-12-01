// test_console_liveness_gate.mjs — 控制台派发前在岗预检单体测试（任务 #271）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-liveness-gate.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 预检：模板派发（POST /api/templates/:id/dispatch）与手动改派
// （POST /api/tasks/:id/reassign）在建新任务前读目标成员 lastSeen：
// 静默超 30 分钟拒绝（409，原因写明静默分钟数），不建任务、不留言、不取消，
// 只记一条审计 task.dispatch-refused（含成员与静默时长），不记成功审计；
// 在岗成员正常放行；lastSeen 缺失按拒绝处理；与自动改派开关无关。
// 运行：node --test tests/test_console_liveness_gate.mjs
// （server-liveness-gate.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const T0 = Date.now();
const mins = (m) => new Date(T0 - m * 60000).toISOString();
// 边界用执行时 now 算：29 分 55 秒前放行、30 分 05 秒前拒绝，留 5 秒余量。
const agoMs = (ms) => new Date(Date.now() - ms).toISOString();

// 成员：worker-01 默认静默 45 分钟；worker-02/worker-03 默认在岗；
// overrides 按名字覆盖字段（如 { "worker-01": { lastSeenAt: undefined } }）。
function agents(overrides = {}) {
  const base = [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(45) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
  ];
  return base.map((a) => ({ ...a, ...(overrides[a.name] || {}) }));
}
function setData(tasks, agentOverrides = {}, events = []) {
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 12, agents: agents(agentOverrides), tasks, messages: [], events, files: {},
  }));
}

// 假中转：只认 JSON-RPC tools/call，记录每次调用。bus_create_task 返回
// 自增的新任务 id（从 500 起）。
const busCalls = [];
let nextTaskId = 500;
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    let result;
    if (name === "bus_create_task") {
      result = { content: [{ text: JSON.stringify({
        id: nextTaskId, task: { id: nextTaskId },
        title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" }) }] };
      nextTaskId += 1;
    } else {
      result = { content: [{ text: JSON.stringify({ ok: true }) }] };
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-liveness-gate-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const serverFile = path.join(tmp, "server-liveness-gate.mjs");

// 心跳是服务启动/定时自发的，与派发无关：断言“无中转写操作”时排除它。
function writeCallsSince(n) {
  return busCalls.slice(n).filter((c) => c.name !== "bus_heartbeat");
}
async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
async function auditList() {
  const r = await req("GET", "/api/audit");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(Array.isArray(r.json.audit), JSON.stringify(r.json));
  return r.json.audit;
}
function refusedEntries(list) {
  return list.filter((e) => e.action === "task.dispatch-refused");
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
}
async function stopServer() {
  if (!child) return;
  const c = child;
  child = null;
  c.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  fs.writeFileSync(path.join(tmp, "templates.json"), JSON.stringify([
    { id: 1, name: "liveness-tpl", title: "模板任务标题", body: "模板任务正文",
      createdAt: "2026-12-01T00:00:00.000Z" },
  ]));
  fs.copyFileSync(path.join(HERE, "..", "server-liveness-gate.mjs"), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("派发在岗放行：在岗成员派发成功，建任务并记 template.dispatch 成功审计", async () => {
  setData([]);
  const before = busCalls.length;
  const auditBefore = await auditList();
  const r = await req("POST", "/api/templates/1/dispatch", { agent: "worker-02", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.ok(r.json.taskId, JSON.stringify(r.json));
  const calls = writeCallsSince(before);
  assert.equal(calls.filter((c) => c.name === "bus_create_task").length, 1, JSON.stringify(calls));
  const create = calls.find((c) => c.name === "bus_create_task");
  assert.equal(create.args.assignee, "worker-02");
  assert.equal(create.args.title, "模板任务标题");
  const audit = await auditList();
  assert.equal(audit.length, auditBefore.length + 1, JSON.stringify(audit));
  assert.equal(audit[0].action, "template.dispatch", JSON.stringify(audit[0]));
  assert.ok(audit[0].detail.includes("worker-02"), JSON.stringify(audit[0]));
  assert.equal(refusedEntries(audit).length, refusedEntries(auditBefore).length, JSON.stringify(audit));
});

test("派发静默拒绝：静默 45 分钟回 409、原因含分钟数，中转无新任务且只记一条拒绝审计", async () => {
  setData([]);
  const before = busCalls.length;
  const auditBefore = await auditList();
  const r = await req("POST", "/api/templates/1/dispatch", { agent: "worker-01", by: "总管" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent", JSON.stringify(r.json));
  assert.ok(r.json.reason.includes("worker-01"), JSON.stringify(r.json));
  assert.ok(r.json.reason.includes("45 分钟"), JSON.stringify(r.json));
  assert.equal(r.json.silentMinutes, 45, JSON.stringify(r.json));
  assert.equal(writeCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  const audit = await auditList();
  assert.equal(audit.length, auditBefore.length + 1, JSON.stringify(audit));
  const refused = refusedEntries(audit);
  assert.equal(refused.length, refusedEntries(auditBefore).length + 1, JSON.stringify(audit));
  assert.equal(audit[0].action, "task.dispatch-refused", JSON.stringify(audit[0]));
  assert.ok(audit[0].detail.includes("worker-01"), JSON.stringify(audit[0]));
  assert.ok(audit[0].detail.includes("45 分钟"), JSON.stringify(audit[0]));
  assert.ok(audit[0].detail.includes("未建任务"), JSON.stringify(audit[0]));
  assert.equal(audit.filter((e) => e.action === "template.dispatch").length,
    auditBefore.filter((e) => e.action === "template.dispatch").length, JSON.stringify(audit));
});

test("派发边界：29 分 55 秒前放行，30 分 05 秒前拒绝", async () => {
  setData([], { "worker-02": { lastSeenAt: agoMs(29 * 60000 + 55000) } });
  const r1 = await req("POST", "/api/templates/1/dispatch", { agent: "worker-02" });
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  setData([], { "worker-02": { lastSeenAt: agoMs(30 * 60000 + 5000) } });
  const r2 = await req("POST", "/api/templates/1/dispatch", { agent: "worker-02" });
  assert.equal(r2.status, 409, JSON.stringify(r2.json));
  assert.ok(r2.json.reason.includes("30 分钟"), JSON.stringify(r2.json));
});

test("派发 lastSeen 缺失按拒绝处理：无记录回 409，原因说明无记录且不建任务", async () => {
  setData([], { "worker-01": { lastSeenAt: undefined } });
  const before = busCalls.length;
  const auditBefore = await auditList();
  const r = await req("POST", "/api/templates/1/dispatch", { agent: "worker-01" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent", JSON.stringify(r.json));
  assert.ok(r.json.reason.includes("无 lastSeen 记录"), JSON.stringify(r.json));
  assert.equal(r.json.silentMinutes, null, JSON.stringify(r.json));
  assert.equal(writeCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  const audit = await auditList();
  assert.equal(audit.length, auditBefore.length + 1, JSON.stringify(audit));
  assert.equal(audit[0].action, "task.dispatch-refused", JSON.stringify(audit[0]));
  assert.ok(audit[0].detail.includes("worker-01"), JSON.stringify(audit[0]));
  assert.ok(audit[0].detail.includes("无 lastSeen 记录"), JSON.stringify(audit[0]));
});

test("改派在岗放行：在岗成员改派成功，留言→取消→建任务顺序正确并记 task.reassigned", async () => {
  setData([{ id: 41, title: "待改派任务", body: "待改派正文", assignee: "worker-01",
    status: "queued", createdAt: mins(5), updatedAt: mins(5) }]);
  const before = busCalls.length;
  const auditBefore = await auditList();
  const r = await req("POST", "/api/tasks/41/reassign", { agent: "worker-02", reason: "在岗接手", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.ok(r.json.taskId, JSON.stringify(r.json));
  const calls = writeCallsSince(before);
  assert.deepEqual(calls.map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(calls));
  const create = calls.find((c) => c.name === "bus_create_task");
  assert.equal(create.args.title, "待改派任务");
  assert.equal(create.args.body, "待改派正文");
  const audit = await auditList();
  assert.equal(audit[0].action, "task.reassigned", JSON.stringify(audit[0]));
  assert.ok(audit[0].detail.includes("worker-02"), JSON.stringify(audit[0]));
  assert.equal(refusedEntries(audit).length, refusedEntries(auditBefore).length, JSON.stringify(audit));
});

test("改派静默拒绝：静默 60 分钟回 409，中转零写操作，不记 task.reassigned", async () => {
  setData([{ id: 42, title: "待改派任务二", body: "待改派正文二", assignee: "worker-02",
    status: "queued", createdAt: mins(5), updatedAt: mins(5) }],
    { "worker-01": { lastSeenAt: mins(60) } });
  const before = busCalls.length;
  const auditBefore = await auditList();
  const r = await req("POST", "/api/tasks/42/reassign", { agent: "worker-01", reason: "改派给静默成员", by: "总管" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.ok(r.json.reason.includes("worker-01"), JSON.stringify(r.json));
  assert.ok(r.json.reason.includes("60 分钟"), JSON.stringify(r.json));
  assert.equal(writeCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  const audit = await auditList();
  assert.equal(audit.length, auditBefore.length + 1, JSON.stringify(audit));
  assert.equal(audit[0].action, "task.dispatch-refused", JSON.stringify(audit[0]));
  assert.equal(audit[0].target, "task:42", JSON.stringify(audit[0]));
  assert.ok(audit[0].detail.includes("60 分钟"), JSON.stringify(audit[0]));
  assert.equal(audit.filter((e) => e.action === "task.reassigned").length,
    auditBefore.filter((e) => e.action === "task.reassigned").length, JSON.stringify(audit));
});

test("改派 lastSeen 缺失按拒绝处理：回 409 且原任务不受影响", async () => {
  setData([{ id: 43, title: "待改派任务三", body: "待改派正文三", assignee: "worker-02",
    status: "queued", createdAt: mins(5), updatedAt: mins(5) }],
    { "worker-01": { lastSeenAt: undefined } });
  const before = busCalls.length;
  const r = await req("POST", "/api/tasks/43/reassign", { agent: "worker-01", reason: "改派给无记录成员" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.ok(r.json.reason.includes("无 lastSeen 记录"), JSON.stringify(r.json));
  assert.equal(writeCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
});

test("开关无关：自动改派关掉后，静默仍拒绝、在岗仍放行", async () => {
  const off = await req("POST", "/api/auto-reassign/toggle", { enabled: false });
  assert.equal(off.status, 200, JSON.stringify(off.json));
  assert.equal(off.json.enabled, false, JSON.stringify(off.json));
  const st = await req("GET", "/api/auto-reassign");
  assert.equal(st.json.enabled, false, JSON.stringify(st.json));
  setData([]);
  const rSilent = await req("POST", "/api/templates/1/dispatch", { agent: "worker-01" });
  assert.equal(rSilent.status, 409, JSON.stringify(rSilent.json));
  const rPresent = await req("POST", "/api/templates/1/dispatch", { agent: "worker-02" });
  assert.equal(rPresent.status, 200, JSON.stringify(rPresent.json));
  const on = await req("POST", "/api/auto-reassign/toggle", { enabled: true });
  assert.equal(on.json.enabled, true, JSON.stringify(on.json));
});

test("拒绝审计恰好一条：两次拒绝各记一条，不多不少，且无成功审计混入", async () => {
  setData([]);
  const auditBefore = await auditList();
  const refusedBefore = refusedEntries(auditBefore).length;
  const dispatchBefore = auditBefore.filter((e) => e.action === "template.dispatch").length;
  await req("POST", "/api/templates/1/dispatch", { agent: "worker-01" });
  await req("POST", "/api/templates/1/dispatch", { agent: "worker-01" });
  const audit = await auditList();
  assert.equal(refusedEntries(audit).length, refusedBefore + 2, JSON.stringify(audit));
  assert.equal(audit.filter((e) => e.action === "template.dispatch").length,
    dispatchBefore, JSON.stringify(audit));
  assert.equal(audit[0].action, "task.dispatch-refused", JSON.stringify(audit[0]));
  assert.equal(audit[1].action, "task.dispatch-refused", JSON.stringify(audit[1]));
});

test("未知成员仍回 400：不是预检拒绝，不记 task.dispatch-refused", async () => {
  setData([]);
  const before = busCalls.length;
  const auditBefore = await auditList();
  const r = await req("POST", "/api/templates/1/dispatch", { agent: "ghost-member" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(writeCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  const audit = await auditList();
  assert.equal(refusedEntries(audit).length, refusedEntries(auditBefore).length, JSON.stringify(audit));
  assert.equal(audit.length, auditBefore.length, JSON.stringify(audit));
});
