// test_console_auto_reassign.mjs — 控制台自动改派单体测试（任务 #266）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-auto-reassign.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 自动改派：定时检查（本测试用 POST /api/auto-reassign/run 立刻触发，
// 定时器本身用 AUTO_REASSIGN_INTERVAL_MS=1 小时压住，避免测试中途触发）。
// 条件一：成员 lastSeen 超 40 分钟没动静且其任务排队超 15 分钟；
// 条件二：任务被领取后超 30 分钟无完成。
// 触发时顺序：bus_comment_task（留言原因）→ bus_cancel_task（取消原任务）→
// bus_create_task（同标题同正文建新任务给在岗成员）；无在岗成员只告警不改派；
// 同一任务只自动改派一次（auto_reassign.json 持久化，重启后仍有效）；
// 改派产物仍无人接只告警一次，不再循环；开关默认开，关闭后不改派；
// 成功后记一条审计 task.auto-reassigned。
// 运行：node --test tests/test_console_auto_reassign.mjs
// （server-auto-reassign.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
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

// 成员：worker-01 默认静默 50 分钟；worker-02/worker-03 默认在岗；
// overrides 按名字覆盖字段（如 { "worker-02": { archived: true } }）。
function agents(overrides = {}) {
  const base = [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(50) },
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
function claimEvent(id, by, minsAgo) {
  return { seq: id, at: mins(minsAgo), actor: by, type: "task.claim",
    summary: `task #${id} claimed by ${by}` };
}

// 假中转：只认 JSON-RPC tools/call，记录每次调用。bus_create_task 返回
// 自增的新任务 id（从 99 起）。
const busCalls = [];
let nextTaskId = 99;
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-auto-reassign-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const serverFile = path.join(tmp, "server-auto-reassign.mjs");

const REASSIGN_TOOLS = new Set(["bus_comment_task", "bus_cancel_task", "bus_create_task"]);
function reassignCallsSince(n) {
  return busCalls.slice(n).filter((c) => REASSIGN_TOOLS.has(c.name));
}
async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
async function runCheck() {
  const r = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
async function autoState() {
  const r = await req("GET", "/api/auto-reassign");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
async function auditList() {
  const r = await req("GET", "/api/audit");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(Array.isArray(r.json.audit), JSON.stringify(r.json));
  return r.json.audit;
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
  fs.copyFileSync(path.join(HERE, "..", "server-auto-reassign.mjs"), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("条件一触发：成员静默 50 分钟且任务排队 20 分钟，自动改派给在岗成员", async () => {
  setData([{ id: 31, title: "排队任务", body: "排队正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) }]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.enabled, true, JSON.stringify(r));
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.alerted, 0, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 31, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].condition, "member-silent", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.equal(r.results[0].newTaskId, 99, JSON.stringify(r));
  const calls = reassignCallsSince(before);
  assert.deepEqual(calls.map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(calls));
});

test("条件二触发：任务领取 40 分钟无完成，自动改派", async () => {
  setData([{ id: 32, title: "卡住任务", body: "卡住正文", assignee: "worker-01",
    claimedBy: "worker-01", status: "claimed",
    createdAt: mins(50), updatedAt: mins(40) }],
    {}, [claimEvent(32, "worker-01", 40)]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 32, JSON.stringify(r));
  assert.equal(r.results[0].condition, "task-stuck", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.equal(r.results[0].newTaskId, 100, JSON.stringify(r));
  const calls = reassignCallsSince(before);
  assert.deepEqual(calls.map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(calls));
  const comment = calls.find((c) => c.name === "bus_comment_task");
  assert.ok(comment.args.body.includes("领取后超 30 分钟"), JSON.stringify(comment.args));
});

test("只改派一次：同一任务再次检查不再改派，重启后仍有效", async () => {
  // 数据文件仍保留 31（排队）与 32（领取中），条件仍满足，但已改派过。
  setData([
    { id: 31, title: "排队任务", body: "排队正文", assignee: "worker-01",
      status: "queued", createdAt: mins(20), updatedAt: mins(20) },
    { id: 32, title: "卡住任务", body: "卡住正文", assignee: "worker-01",
      claimedBy: "worker-01", status: "claimed",
      createdAt: mins(50), updatedAt: mins(40) },
  ], {}, [claimEvent(32, "worker-01", 40)]);
  const before = busCalls.length;
  const r1 = await runCheck();
  assert.equal(r1.reassigned, 0, JSON.stringify(r1));
  assert.equal(r1.alerted, 0, JSON.stringify(r1));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  // 重启服务端：auto_reassign.json 在同一临时目录，记录应仍有效。
  await stopServer();
  startServer();
  await waitReady();
  const before2 = busCalls.length;
  const r2 = await runCheck();
  assert.equal(r2.reassigned, 0, JSON.stringify(r2));
  assert.equal(reassignCallsSince(before2).length, 0, JSON.stringify(busCalls.slice(before2)));
  const persisted = JSON.parse(fs.readFileSync(path.join(tmp, "auto_reassign.json"), "utf8"));
  assert.ok(persisted.reassigned["31"], JSON.stringify(persisted));
  assert.ok(persisted.reassigned["32"], JSON.stringify(persisted));
  assert.ok(persisted.autoCreated.includes(99), JSON.stringify(persisted));
  assert.ok(persisted.autoCreated.includes(100), JSON.stringify(persisted));
  const st = await autoState();
  const entries31 = st.history.filter((h) => h.taskId === 31 && h.outcome === "reassigned");
  assert.equal(entries31.length, 1, JSON.stringify(st.history));
});

test("无在岗成员只告警：不留言不取消不建任务；之后有人在岗可再改派", async () => {
  const allSilent = { "worker-02": { lastSeenAt: mins(50) }, "worker-03": { lastSeenAt: mins(50) } };
  setData([{ id: 33, title: "无人接手任务", body: "无人正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) }], allSilent);
  const before = busCalls.length;
  const r1 = await runCheck();
  assert.equal(r1.reassigned, 0, JSON.stringify(r1));
  assert.equal(r1.alerted, 1, JSON.stringify(r1));
  assert.equal(r1.results[0].reason, "no on-duty member", JSON.stringify(r1));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  const st1 = await autoState();
  const alert = st1.history.find((h) => h.taskId === 33 && h.outcome === "alert-only");
  assert.ok(alert, JSON.stringify(st1.history));
  assert.equal(alert.to, null, JSON.stringify(alert));
  // worker-02 回岗后再次检查：同一任务仍可改派（告警不消耗改派机会）。
  setData([{ id: 33, title: "无人接手任务", body: "无人正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) }]);
  const before2 = busCalls.length;
  const r2 = await runCheck();
  assert.equal(r2.reassigned, 1, JSON.stringify(r2));
  assert.equal(r2.results[0].newTaskId, 101, JSON.stringify(r2));
  assert.equal(reassignCallsSince(before2).length, 3, JSON.stringify(busCalls.slice(before2)));
});

test("开关关闭不改派：toggle 关后检查无动作，再打开恢复改派", async () => {
  setData([{ id: 34, title: "开关测试任务", body: "开关正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) }]);
  const off = await req("POST", "/api/auto-reassign/toggle", {});
  assert.equal(off.status, 200, JSON.stringify(off.json));
  assert.equal(off.json.enabled, false, JSON.stringify(off.json));
  const stOff = await autoState();
  assert.equal(stOff.enabled, false, JSON.stringify(stOff));
  const before = busCalls.length;
  const r1 = await runCheck();
  assert.equal(r1.enabled, false, JSON.stringify(r1));
  assert.equal(r1.reassigned, 0, JSON.stringify(r1));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  const on = await req("POST", "/api/auto-reassign/toggle", { enabled: true });
  assert.equal(on.status, 200, JSON.stringify(on.json));
  assert.equal(on.json.enabled, true, JSON.stringify(on.json));
  const r2 = await runCheck();
  assert.equal(r2.reassigned, 1, JSON.stringify(r2));
  assert.equal(r2.results[0].taskId, 34, JSON.stringify(r2));
  assert.equal(r2.results[0].newTaskId, 102, JSON.stringify(r2));
});

test("改派后新任务标题正文一致：bus_create_task 的 title/body 与原任务相同", async () => {
  setData([{ id: 35, title: "标题正文一致任务", body: "独特正文：算出 sha256 写回共享区",
    assignee: "worker-01", status: "queued", createdAt: mins(20), updatedAt: mins(20) }]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].newTaskId, 103, JSON.stringify(r));
  const calls = reassignCallsSince(before);
  const create = calls.find((c) => c.name === "bus_create_task");
  assert.ok(create, JSON.stringify(calls));
  assert.equal(create.args.title, "标题正文一致任务");
  assert.equal(create.args.body, "独特正文：算出 sha256 写回共享区");
  assert.equal(create.args.assignee, "worker-02");
  assert.equal(create.args.agent, "console");
});

test("原任务取消且有原因留言：comment 含原因与目标成员，cancel 在 create 之前", async () => {
  setData([{ id: 36, title: "留言取消任务", body: "留言正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) }]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].newTaskId, 104, JSON.stringify(r));
  const calls = reassignCallsSince(before);
  const comment = calls.find((c) => c.name === "bus_comment_task");
  const cancel = calls.find((c) => c.name === "bus_cancel_task");
  const create = calls.find((c) => c.name === "bus_create_task");
  assert.ok(comment && cancel && create, JSON.stringify(calls));
  assert.equal(comment.args.id, 36);
  assert.equal(comment.args.agent, "console");
  assert.ok(comment.args.body.startsWith("改派"), JSON.stringify(comment.args));
  assert.ok(comment.args.body.includes("成员 worker-01 超 40 分钟没动静"), JSON.stringify(comment.args));
  assert.ok(comment.args.body.includes("worker-02"), JSON.stringify(comment.args));
  assert.ok(comment.args.body.includes("原指派 worker-01"), JSON.stringify(comment.args));
  assert.equal(cancel.args.id, 36);
  assert.equal(cancel.args.agent, "console");
  assert.ok(calls.findIndex((c) => c.name === "bus_comment_task")
    < calls.findIndex((c) => c.name === "bus_cancel_task"));
  assert.ok(calls.findIndex((c) => c.name === "bus_cancel_task")
    < calls.findIndex((c) => c.name === "bus_create_task"));
});

test("审计有记录：成功改派后最新一条为 task.auto-reassigned，字段齐全", async () => {
  const list = await auditList();
  assert.ok(list.length > 0, JSON.stringify(list));
  const e = list[0]; // 最新在前
  assert.equal(e.action, "task.auto-reassigned");
  assert.equal(e.target, "task:36");
  assert.equal(e.actor, "系统");
  assert.ok(e.detail.includes("#104"), JSON.stringify(e));
  assert.ok(e.detail.includes("worker-02"), JSON.stringify(e));
  assert.ok(e.detail.includes("worker-01"), JSON.stringify(e));
  assert.equal(typeof e.at, "string");
});

test("改派产物仍无人接只告警不再循环：新任务 id 再次卡住也不改派，且只告警一次", async () => {
  // 任务 99 是测试 1 里自动改派产生的新任务 id，现模拟它领取 40 分钟无完成。
  setData([{ id: 99, title: "改派产物任务", body: "产物正文", assignee: "worker-02",
    claimedBy: "worker-02", status: "claimed",
    createdAt: mins(60), updatedAt: mins(40) }],
    {}, [claimEvent(99, "worker-02", 40)]);
  const before = busCalls.length;
  const r1 = await runCheck();
  assert.equal(r1.reassigned, 0, JSON.stringify(r1));
  assert.equal(r1.alerted, 1, JSON.stringify(r1));
  assert.equal(r1.results[0].condition, "task-stuck", JSON.stringify(r1));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  const r2 = await runCheck();
  assert.equal(r2.reassigned, 0, JSON.stringify(r2));
  assert.equal(r2.alerted, 0, JSON.stringify(r2)); // 告警只记一次，不循环刷
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  const st = await autoState();
  const alerts = st.history.filter((h) => h.taskId === 99 && h.outcome === "alert-only");
  assert.equal(alerts.length, 1, JSON.stringify(st.history));
  assert.ok(alerts[0].reason.includes("不再改派"), JSON.stringify(alerts[0]));
});

test("GET /api/auto-reassign 返回 enabled 与历史，历史最新在前字段齐全", async () => {
  const st = await autoState();
  assert.equal(st.enabled, true, JSON.stringify(st));
  assert.ok(Array.isArray(st.history), JSON.stringify(st));
  assert.ok(st.history.length >= 8, `history too short: ${st.history.length}`);
  const e31 = st.history.find((h) => h.taskId === 31 && h.outcome === "reassigned");
  assert.ok(e31, JSON.stringify(st.history));
  assert.equal(e31.from, "worker-01");
  assert.equal(e31.to, "worker-02");
  assert.equal(e31.newTaskId, 99);
  assert.equal(e31.condition, "member-silent");
  assert.equal(typeof e31.at, "string");
  assert.ok(e31.reason.includes("40 分钟"), JSON.stringify(e31));
  assert.ok(typeof st.history[0].at === "string", JSON.stringify(st.history[0]));
});

test("归档成员不算在岗：已归档的在岗成员被跳过，改派给另一名在岗成员", async () => {
  setData([{ id: 37, title: "归档排除任务", body: "归档正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) }],
    { "worker-02": { archived: true } });
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
  assert.equal(r.results[0].newTaskId, 105, JSON.stringify(r));
  const calls = reassignCallsSince(before);
  const create = calls.find((c) => c.name === "bus_create_task");
  assert.ok(create, JSON.stringify(calls));
  assert.equal(create.args.assignee, "worker-03");
  const comment = calls.find((c) => c.name === "bus_comment_task");
  assert.ok(comment.args.body.includes("worker-03"), JSON.stringify(comment.args));
});
