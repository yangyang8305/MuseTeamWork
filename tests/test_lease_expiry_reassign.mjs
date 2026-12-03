// test_lease_expiry_reassign.mjs — 租约到期自动改派测试（任务 #449）。
// 基线 server-v49.mjs -> 改后 server-lease-expiry-reassign.mjs。
// 用假中转（fake bus MCP）加临时目录跑真实改后服务端：起一个临时端口的
// 真实服务，发真实 HTTP 请求断言（POST /api/auto-reassign/run 立刻触发，
// 定时器用 AUTO_REASSIGN_INTERVAL_MS=1 小时压住，避免测试中途触发）。
// 背景：#446 领取 30 分钟无完成被自动改派为 #447；#447 又领取 30 分钟
// 无完成、成员静默超 75 分钟，控制台按“同一任务只自动改派一次”只告警
// 不再改派，任务只能等 2 小时租约到期再由总管手动处理；租约到期后中转
// 10 秒内把任务返回排队、成员守听 10 秒内又重新领取（新租约 2 小时），
// 被拒绝执行的任务会被反复重新锁定。
// 本任务选“租约到期前取消重建”，不选“回队列后按排队规则改派”：回队列
// 窗口只有约 10 秒，控制台每 4 分钟检查一次几乎撞不上，等排队超 15 分钟
// 更不可能（任务早已被重新领取）；而 claimExpiresAt 事先已知，租约到期
// 前 15 分钟窗口内取消重建，可在中转回队列、守听重领之前把任务交给在岗
// 成员，确定性打破重领循环。边界：claimExpiresAt 缺失/非法不走本路径；
// 窗口外（租约还长）不走本路径，仍按 v49 只告警一次；窗口内且领取超
// 30 分钟、成员静默超 40 分钟时才改派；SOUL 专属任务永不改派；无在岗
// 成员只告警。防循环：同一 lineage 内自动改派总次数上限 3 次（含首次
// 正常改派），到上限后只告警、不再改派；计数由 reassigned 链反推，
// 不新增持久字段，重启后仍有效。改派成功后与正常改派同一流程：留言→
// 取消→建任务→审计 task.auto-reassigned→诊断快照→通知原成员停手
// （bus_send，正文含任务号、原因、新成员与“请立即停手，不要再做这件；
// 不用回复”；通知失败只记审计，不阻断改派）。
// 运行：node --test tests/test_lease_expiry_reassign.mjs
// （server-lease-expiry-reassign.mjs 在上一级目录；不碰任何令牌，
// 不联网，不动现网文件；诊断快照因无 fleet-ws 令牌而失败，只记审计，
// 不阻断改派——本测试不断言快照成功，只断言改派本身。）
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
const minsFromNow = (m) => new Date(Date.now() + m * 60000).toISOString();

// 成员：worker-01 默认静默 50 分钟；worker-02/worker-03 默认在岗；
// overrides 按名字覆盖字段（如 { "worker-02": { lastSeenAt: mins(50) } }）。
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
// 直接写 auto_reassign.json，模拟“某任务已自动改派一次、产物 id 在
// autoCreated 里”的持久状态（reassigned 链即 lineage 计数来源）。
function seedAutoState({ reassigned = {}, autoCreated = [], alerted = {}, history = [] } = {}) {
  fs.writeFileSync(autoFile, JSON.stringify(
    { enabled: true, reassigned, autoCreated, alerted, history }, null, 2));
}
function seedLeaseProduct(productId, rootId = 446) {
  seedAutoState({
    reassigned: { [String(rootId)]: { at: mins(60), from: "worker-01", to: "worker-02",
      newTaskId: productId, reason: "seed", condition: "task-stuck" } },
    autoCreated: [productId],
  });
}
// 领取 40 分钟无完成、持有人静默 50 分钟的改派产物任务；expiryMins 为
// 租约到期距现在的分钟数（负数=已过期），null=无 claimExpiresAt。
function leaseProductTask(id, expiryMins, title = "卡住任务") {
  const t = { id, title, body: "卡住正文", assignee: "worker-02",
    claimedBy: "worker-02", status: "claimed",
    createdAt: mins(60), updatedAt: mins(40) };
  if (expiryMins !== null && expiryMins !== undefined)
    t.claimExpiresAt = minsFromNow(expiryMins);
  return t;
}
const silentWorker02 = { "worker-02": { lastSeenAt: mins(50) } };

// 假中转：只认 JSON-RPC tools/call，记录每次调用。bus_create_task 返回
// 自增的新任务 id（从 900 起）；其余调用一律返回 {ok:true}。
const busCalls = [];
let nextTaskId = 900;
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-449-lease-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const autoFile = path.join(tmp, "auto_reassign.json");
const serverFile = path.join(tmp, "server-lease-expiry-reassign.mjs");

const REASSIGN_TOOLS = new Set(["bus_comment_task", "bus_cancel_task", "bus_create_task"]);
function callsSince(n, names) {
  return busCalls.slice(n).filter((c) => !names || names.has(c.name));
}
function reassignCallsSince(n) {
  return callsSince(n, REASSIGN_TOOLS);
}
function sendCallsSince(n) {
  return callsSince(n, new Set(["bus_send"]));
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
function resolveServerSource() {
  for (const cand of [
    path.join(HERE, "..", "server-lease-expiry-reassign.mjs"),
    path.join(HERE, "server-lease-expiry-reassign.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-lease-expiry-reassign.mjs not found next to tests/");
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
      FLEET_WS_TOKEN: "",
      FLEET_WS_URL: "http://127.0.0.1:9/",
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
  fs.copyFileSync(resolveServerSource(), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("1 租约到期前窗口内：改派产物领取 40 分钟、持有人静默、租约 10 分钟后到期，改派给在岗成员并通知原成员", async () => {
  seedLeaseProduct(447);
  setData([leaseProductTask(447, 10)], silentWorker02, [claimEvent(447, "worker-02", 40)]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 447, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].condition, "lease-expiry", JSON.stringify(r));
  assert.equal(r.results[0].from, "worker-02", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
  assert.ok(Number.isInteger(r.results[0].newTaskId), JSON.stringify(r));
  const calls = reassignCallsSince(before);
  assert.deepEqual(calls.map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(calls));
  const create = calls.find((c) => c.name === "bus_create_task");
  assert.equal(create.args.assignee, "worker-03");
  assert.equal(create.args.title, "卡住任务");
  const comment = calls.find((c) => c.name === "bus_comment_task");
  assert.ok(comment.args.body.includes("租约"), JSON.stringify(comment.args));
  const sends = sendCallsSince(before);
  assert.equal(sends.length, 1, JSON.stringify(sends));
  assert.equal(sends[0].args.to, "worker-02", JSON.stringify(sends[0]));
  assert.ok(sends[0].args.body.includes("#447"), JSON.stringify(sends[0].args));
  assert.ok(sends[0].args.body.includes("worker-03"), JSON.stringify(sends[0].args));
  assert.ok(sends[0].args.body.includes("请立即停手，不要再做这件；不用回复"), JSON.stringify(sends[0].args));
});

test("2 租约已过期：claimExpiresAt 在 5 分钟前，仍被领取的改派产物照样改派", async () => {
  seedLeaseProduct(448);
  setData([leaseProductTask(448, -5)], silentWorker02, [claimEvent(448, "worker-02", 40)]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].condition, "lease-expiry", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
  assert.equal(reassignCallsSince(before).length, 3, JSON.stringify(busCalls.slice(before)));
  const sends = sendCallsSince(before);
  assert.equal(sends.length, 1, JSON.stringify(sends));
  assert.equal(sends[0].args.to, "worker-02");
});

test("3 未到期不改派：租约 60 分钟后才到期，改派产物只告警一次、不改派、不通知", async () => {
  seedLeaseProduct(460, 459);
  setData([leaseProductTask(460, 60)], silentWorker02, [claimEvent(460, "worker-02", 40)]);
  const before = busCalls.length;
  const r1 = await runCheck();
  assert.equal(r1.reassigned, 0, JSON.stringify(r1));
  assert.equal(r1.alerted, 1, JSON.stringify(r1));
  assert.equal(r1.results[0].condition, "task-stuck", JSON.stringify(r1));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  assert.equal(sendCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  // 再跑一次：告警只记一次，不循环刷。
  const r2 = await runCheck();
  assert.equal(r2.reassigned, 0, JSON.stringify(r2));
  assert.equal(r2.alerted, 0, JSON.stringify(r2));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
});

test("4 窗口边界：租约 16 分钟后到期不改派，14 分钟后到期改派", async () => {
  seedLeaseProduct(461, 459);
  setData([leaseProductTask(461, 16)], silentWorker02, [claimEvent(461, "worker-02", 40)]);
  const before = busCalls.length;
  const r1 = await runCheck();
  assert.equal(r1.reassigned, 0, JSON.stringify(r1));
  assert.equal(r1.alerted, 1, JSON.stringify(r1));
  setData([leaseProductTask(461, 14)], silentWorker02, [claimEvent(461, "worker-02", 40)]);
  const r2 = await runCheck();
  assert.equal(r2.reassigned, 1, JSON.stringify(r2));
  assert.equal(r2.results[0].condition, "lease-expiry", JSON.stringify(r2));
  assert.equal(reassignCallsSince(before).length, 3, JSON.stringify(busCalls.slice(before)));
});

test("5 claimExpiresAt 缺失不改派：无租约信息时只告警、不走租约到期路径", async () => {
  seedLeaseProduct(462, 459);
  setData([leaseProductTask(462, null)], silentWorker02, [claimEvent(462, "worker-02", 40)]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.alerted, 1, JSON.stringify(r));
  assert.equal(r.results[0].condition, "task-stuck", JSON.stringify(r));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  assert.equal(sendCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
});

test("6 持有人不静默不改派：持有人在岗时不抢走租约将到期的任务", async () => {
  seedLeaseProduct(463, 459);
  // worker-02 默认在岗（lastSeen 0 分钟），不是静默持有人。
  setData([leaseProductTask(463, 10)], {}, [claimEvent(463, "worker-02", 40)]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.alerted, 1, JSON.stringify(r));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
});

test("7 无在岗成员只告警：之后有人回岗可再改派，告警不消耗改派机会", async () => {
  seedLeaseProduct(464, 459);
  const allSilent = { "worker-02": { lastSeenAt: mins(50) }, "worker-03": { lastSeenAt: mins(50) } };
  setData([leaseProductTask(464, 10)], allSilent, [claimEvent(464, "worker-02", 40)]);
  const before = busCalls.length;
  const r1 = await runCheck();
  assert.equal(r1.reassigned, 0, JSON.stringify(r1));
  assert.equal(r1.alerted, 1, JSON.stringify(r1));
  assert.equal(r1.results[0].reason, "no on-duty member", JSON.stringify(r1));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  // worker-03 回岗后再次检查：同一任务仍可改派。
  setData([leaseProductTask(464, 10)], silentWorker02, [claimEvent(464, "worker-02", 40)]);
  const r2 = await runCheck();
  assert.equal(r2.reassigned, 1, JSON.stringify(r2));
  assert.equal(r2.results[0].condition, "lease-expiry", JSON.stringify(r2));
  assert.equal(r2.results[0].to, "worker-03", JSON.stringify(r2));
});

test("8 SOUL 专属任务永不改派：租约将到期也不改派，只告警并记 soulSkipped", async () => {
  seedLeaseProduct(465, 459);
  setData([leaseProductTask(465, 10, "SOUL 更新：worker-02")], silentWorker02,
    [claimEvent(465, "worker-02", 40)]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.alerted, 1, JSON.stringify(r));
  assert.equal(r.results[0].soulSkipped, true, JSON.stringify(r));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  assert.equal(sendCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
});

test("9 正常任务不受影响：非改派产物的卡住任务仍走旧 task-stuck 路径改派", async () => {
  seedAutoState();
  setData([{ id: 470, title: "正常卡住任务", body: "正常正文", assignee: "worker-01",
    claimedBy: "worker-01", status: "claimed", createdAt: mins(50), updatedAt: mins(40),
    claimExpiresAt: minsFromNow(60) }],
    {}, [claimEvent(470, "worker-01", 40)]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].condition, "task-stuck", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.equal(reassignCallsSince(before).length, 3, JSON.stringify(busCalls.slice(before)));
});

test("10 未卡住的任务不受影响：改派产物领取仅 10 分钟、租约将到期也不改派", async () => {
  seedLeaseProduct(471, 459);
  setData([{ id: 471, title: "未卡住任务", body: "未卡住正文", assignee: "worker-02",
    claimedBy: "worker-02", status: "claimed", createdAt: mins(20), updatedAt: mins(10),
    claimExpiresAt: minsFromNow(10) }],
    silentWorker02, [claimEvent(471, "worker-02", 10)]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.alerted, 0, JSON.stringify(r));
  assert.deepEqual(r.results, [], JSON.stringify(r));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
});

test("11 审计与通知：租约到期改派后记 task.auto-reassigned，通知含任务号、原因、新成员与停手句", async () => {
  seedLeaseProduct(472, 459);
  setData([leaseProductTask(472, 10)], silentWorker02, [claimEvent(472, "worker-02", 40)]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].condition, "lease-expiry", JSON.stringify(r));
  const audit = await auditList();
  const e = audit.find((x) => x.action === "task.auto-reassigned" && x.target === "task:472");
  assert.ok(e, JSON.stringify(audit.slice(0, 5)));
  assert.equal(e.actor, "系统", JSON.stringify(e));
  assert.ok(e.detail.includes("worker-03"), JSON.stringify(e));
  assert.ok(e.detail.includes("租约"), JSON.stringify(e));
  const sends = sendCallsSince(before);
  assert.equal(sends.length, 1, JSON.stringify(sends));
  assert.equal(sends[0].args.agent, "console", JSON.stringify(sends[0]));
  assert.equal(sends[0].args.to, "worker-02", JSON.stringify(sends[0]));
  assert.ok(sends[0].args.body.includes("#472"), JSON.stringify(sends[0].args));
  assert.ok(sends[0].args.body.includes("租约"), JSON.stringify(sends[0].args));
  assert.ok(sends[0].args.body.includes("worker-03"), JSON.stringify(sends[0].args));
  assert.ok(sends[0].args.body.includes("请立即停手，不要再做这件；不用回复"), JSON.stringify(sends[0].args));
});

test("12 lineage 上限：连续自动改派 3 次后，第 4 次只告警、不再改派", async () => {
  seedAutoState();
  // 第 1 次：正常改派（排队任务，worker-01 静默 50 分钟、排队 20 分钟）。
  setData([{ id: 500, title: "链路任务", body: "链路正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) }]);
  let r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].condition, "member-silent", JSON.stringify(r));
  const n1 = r.results[0].newTaskId;
  assert.ok(Number.isInteger(n1), JSON.stringify(r));
  // 第 2 次：改派产物领取 40 分钟、持有人 worker-02 静默、租约 10 分钟后到期。
  setData([leaseProductTask(n1, 10, "链路任务")], silentWorker02, [claimEvent(n1, "worker-02", 40)]);
  r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].condition, "lease-expiry", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
  const n2 = r.results[0].newTaskId;
  // 第 3 次：产物再卡住，持有人 worker-03 静默、租约 10 分钟后到期，改派给 worker-02。
  setData([{ id: n2, title: "链路任务", body: "链路正文", assignee: "worker-03",
    claimedBy: "worker-03", status: "claimed", createdAt: mins(60), updatedAt: mins(40),
    claimExpiresAt: minsFromNow(10) }],
    { "worker-03": { lastSeenAt: mins(50) } }, [claimEvent(n2, "worker-03", 40)]);
  r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].condition, "lease-expiry", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  const n3 = r.results[0].newTaskId;
  // 第 4 次：lineage 已达 3 次上限，只告警、不再改派。
  const before = busCalls.length;
  setData([{ id: n3, title: "链路任务", body: "链路正文", assignee: "worker-02",
    claimedBy: "worker-02", status: "claimed", createdAt: mins(60), updatedAt: mins(40),
    claimExpiresAt: minsFromNow(10) }],
    silentWorker02, [claimEvent(n3, "worker-02", 40)]);
  r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.alerted, 1, JSON.stringify(r));
  assert.equal(r.results[0].condition, "lease-expiry", JSON.stringify(r));
  assert.ok(r.results[0].reason.includes("已达上限"), JSON.stringify(r));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  assert.equal(sendCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
  const st = await autoState();
  const capAlert = st.history.find((h) => h.taskId === n3 && h.outcome === "alert-only"
    && h.condition === "lease-expiry");
  assert.ok(capAlert, JSON.stringify(st.history));
  assert.ok(capAlert.reason.includes("已达上限"), JSON.stringify(capAlert));
});
