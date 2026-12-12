// test_auto_reassign_timeout.mjs — 自动改派写操作超时读回确认测试（任务 #455）。
// 基线 server-v50.mjs -> 改后 server-auto-reassign-timeout-fix.mjs。
// 背景：#452 事故（2026-12-03 15:07–15:51Z）：worker-02 领取冒烟任务 #452
// 后 30 分钟无完成，控制台 4 分钟定时器连续四轮触发 task-stuck 自动改派；
// 每轮 busCall（AbortSignal.timeout 10000）报超时，但中转上留言实际已落地——
// 同一任务留下四条相同改派留言；第四轮取消调用同样超时、取消实际已落地，
// 代码按失败 continue，没建新任务；任务 #452 被取消且无替代任务，
// auto_reassign.json 里没有任何 #452 的历史记录，任务就这么丢了。
// 修法（只改 runAutoReassign 内留言→取消→建任务三步）：每步 busCall 超时或
// 抛错后先读回中转确认该步是否已落地再定成败，不一抛错就 continue；读回走
// bus_list_tasks（中转实时记录），不用本地快照；留言前先查任务上是否已有
// 相同改派留言，有则跳过留言直接往下走；取消已落地时仍要建新任务；建任务
// 超时后读回找是否已有同标题同正文的新任务，有则复用其 id，不重复建；
// 三步都真正失败时不取消原任务，history 记一条 failed，不重复留言。
// 用假中转（有状态任务表）加临时目录跑真实改后服务端：起一个临时端口的
// 真实服务，发真实 HTTP 请求断言（POST /api/auto-reassign/run 立刻触发，
// 定时器用 AUTO_REASSIGN_INTERVAL_MS=1 小时压住，避免测试中途触发）。
// 假中转的写操作可按脚本执行：ok（落地并回包）、hangup（落地后挂断不回包，
// 模拟写操作已落地、响应丢失，与 10 秒超时同一代码路径：busCall 抛错）、
// throw（不落地、回 500，真失败）、delay-<ms>（落地后延迟回包）、
// no-id-created / no-id（bus_create_task 专有：回包不带 id，任务建/没建）。
// 其中第 1 项用真实 11 秒延迟响应，验证服务端 AbortSignal.timeout(10000)
// 的超时路径本身（耗时约 10 秒）；其余超时项用 hangup 快速模拟同一抛错
// 路径。诊断快照因无 fleet-ws 令牌而失败，只记审计，不阻断改派——
// 本测试不断言快照成功，只断言改派本身。
// 运行：node --test tests/test_auto_reassign_timeout.mjs
// （server-auto-reassign-timeout-fix.mjs 在上一级目录；不碰任何令牌，
// 不联网，不动现网文件。）
// 基线对照：TEST_SERVER=server-v50.mjs node --test tests/test_auto_reassign_timeout.mjs
// （未修基线应有 12 项失败、2 项通过：正常路径与 diff 检查不受基线影响；
// 失败的 12 项即本修法覆盖的缺陷项。）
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
const TEST_SERVER = process.env.TEST_SERVER || "server-auto-reassign-timeout-fix.mjs";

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
function seedAutoState({ reassigned = {}, autoCreated = [], alerted = {}, history = [] } = {}) {
  fs.writeFileSync(autoFile, JSON.stringify(
    { enabled: true, reassigned, autoCreated, alerted, history }, null, 2));
}
// 领取 40 分钟无完成、持有人 worker-01 静默 50 分钟的卡住任务（#452 同款）。
function stuckTask(id = 452, title = "冒烟任务", body = "冒烟正文") {
  return { id, title, body, assignee: "worker-01", claimedBy: "worker-01",
    status: "claimed", createdAt: mins(50), updatedAt: mins(40) };
}
function stuckReason(id) { return `任务 #${id} 领取后超 30 分钟无完成`; }
function silentReason(assignee, id) {
  return `成员 ${assignee} 超 40 分钟没动静，任务 #${id} 排队超 15 分钟未被领取`;
}
function reassignFirstLine(reason, target) { return `改派：${reason}，自动改派给 ${target}`; }
function countCommentsWithFirstLine(task, firstLine) {
  return ((task && task.comments) || [])
    .filter((c) => String(c.body || "").split("\n")[0].trim() === firstLine).length;
}
// 本地数据文件与假中转任务表同时播种同一任务（候选判定读本地文件，
// 读回确认读假中转）；events 默认给一条 40 分钟前的领取事件。
function seedBoth(task, agentOverrides = {}, events = null) {
  setData([task], agentOverrides,
    events === null ? [claimEvent(task.id, task.claimedBy || task.assignee, 40)] : events);
  seedBus([task]);
  seedAutoState();
}

// 假中转：只认 JSON-RPC tools/call，维护一份任务表（中转实时记录）。
// bus_list_tasks 返回整张表；写操作按 busScript 执行，见文件头注释。
const busCalls = [];
const busTasks = new Map();
let nextTaskId = 900;
const busScript = { comment: "ok", cancel: "ok", create: "ok", list: "ok" };
function setScript(s) {
  Object.assign(busScript, { comment: "ok", cancel: "ok", create: "ok", list: "ok" }, s);
}
function seedBus(tasks) {
  busTasks.clear();
  for (const t of tasks) {
    busTasks.set(t.id, { ...t, comments: (t.comments || []).map((c) => ({ ...c })) });
  }
  nextTaskId = 900;
}
function busTask(id) { return busTasks.get(Number(id)) || null; }
function replyOk(res, rpc, payload) {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
    result: { content: [{ text: JSON.stringify(payload) }] } }));
}
function replyErr(res, rpc, msg) {
  res.writeHead(500, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
    error: { code: -32000, message: msg } }));
}
const bus = http.createServer((req, res) => {
  req.on("error", () => {});
  res.on("error", () => {});
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const hangup = () => { try { req.socket.destroy(); } catch {} };
    const delayed = (ms, fn) => {
      setTimeout(() => {
        try { if (!res.writableEnded && !req.destroyed) fn(); } catch {}
      }, ms);
    };
    const delayMs = (script) => {
      const m = /^delay-(\d+)$/.exec(script || "");
      return m ? Number(m[1]) : 0;
    };
    if (name === "bus_list_tasks") {
      if (busScript.list === "throw") return replyErr(res, rpc, "fake bus list failed");
      return replyOk(res, rpc, { tasks: [...busTasks.values()] });
    }
    if (name === "bus_comment_task") {
      if (busScript.comment === "throw") return replyErr(res, rpc, "fake bus comment failed");
      const t = busTasks.get(Number(args.id));
      if (t) t.comments.push({ by: "console", body: args.body });
      if (busScript.comment === "hangup") return hangup();
      const ms = delayMs(busScript.comment);
      if (ms > 0) return delayed(ms, () => replyOk(res, rpc, { ok: true }));
      return replyOk(res, rpc, { ok: true });
    }
    if (name === "bus_cancel_task") {
      if (busScript.cancel === "throw") return replyErr(res, rpc, "fake bus cancel failed");
      const t = busTasks.get(Number(args.id));
      if (t) t.status = "cancelled";
      if (busScript.cancel === "hangup") return hangup();
      const ms = delayMs(busScript.cancel);
      if (ms > 0) return delayed(ms, () => replyOk(res, rpc, { ok: true }));
      return replyOk(res, rpc, { ok: true });
    }
    if (name === "bus_create_task") {
      if (busScript.create === "throw") return replyErr(res, rpc, "fake bus create failed");
      if (busScript.create === "no-id") return replyOk(res, rpc, { ok: true });
      const id = nextTaskId++;
      const nt = { id, title: args.title, body: args.body, assignee: args.assignee,
        claimedBy: null, status: "queued", comments: [],
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      busTasks.set(id, nt);
      const createdPayload = { id, task: { id }, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" };
      if (busScript.create === "hangup") return hangup();
      if (busScript.create === "no-id-created") return replyOk(res, rpc, { ok: true });
      const ms = delayMs(busScript.create);
      if (ms > 0) return delayed(ms, () => replyOk(res, rpc, createdPayload));
      return replyOk(res, rpc, createdPayload);
    }
    return replyOk(res, rpc, { ok: true });
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-455-reassign-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const autoFile = path.join(tmp, "auto_reassign.json");
const serverFile = path.join(tmp, "server-under-test.mjs");

const REASSIGN_TOOLS = new Set(["bus_comment_task", "bus_cancel_task", "bus_create_task"]);
function callsSince(n, names) {
  return busCalls.slice(n).filter((c) => !names || names.has(c.name));
}
function countSince(n, name) { return callsSince(n, new Set([name])).length; }
function reassignCallsSince(n) { return callsSince(n, REASSIGN_TOOLS); }
function sendCallsSince(n) { return callsSince(n, new Set(["bus_send"])); }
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
function resolveServerSource(name) {
  for (const cand of [
    path.join(HERE, "..", name),
    path.join(HERE, name),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error(`${name} not found next to tests/`);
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
  fs.copyFileSync(resolveServerSource(TEST_SERVER), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("1 留言真实超时已落地：11 秒延迟响应触发 AbortSignal.timeout(10000)，读回确认留言已落地后继续走完、改派成功、留言恰 1 条", async () => {
  seedBoth(stuckTask());
  setScript({ comment: "delay-11000" });
  const before = busCalls.length;
  const t0 = Date.now();
  const r = await runCheck();
  const spent = Date.now() - t0;
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].newTaskId, 900, JSON.stringify(r));
  assert.ok(spent >= 9000, `本次检查应等满 10 秒超时才继续，实际耗时 ${spent}ms`);
  assert.equal(countSince(before, "bus_comment_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(countSince(before, "bus_cancel_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(countSince(before, "bus_create_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(countCommentsWithFirstLine(busTask(452), reassignFirstLine(stuckReason(452), "worker-02")), 1,
    JSON.stringify(busTask(452).comments));
  assert.equal(busTask(452).status, "cancelled", JSON.stringify(busTask(452)));
});

test("2 留言超时已落地（挂断模拟）：留言落地后响应丢失，读回确认后继续走完、改派成功、留言恰 1 条", async () => {
  seedBoth(stuckTask());
  setScript({ comment: "hangup" });
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].newTaskId, 900, JSON.stringify(r));
  assert.equal(countSince(before, "bus_comment_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(countSince(before, "bus_cancel_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(countSince(before, "bus_create_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(countCommentsWithFirstLine(busTask(452), reassignFirstLine(stuckReason(452), "worker-02")), 1,
    JSON.stringify(busTask(452).comments));
});

test("3 取消超时已落地：取消落地后响应丢失，读回确认已取消后仍建新任务、改派成功", async () => {
  seedBoth(stuckTask());
  setScript({ cancel: "hangup" });
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].newTaskId, 900, JSON.stringify(r));
  assert.equal(countSince(before, "bus_cancel_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(countSince(before, "bus_create_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(busTask(452).status, "cancelled", JSON.stringify(busTask(452)));
  const created = busTask(900);
  assert.ok(created, "应建出新任务 #900");
  assert.equal(created.title, "冒烟任务", JSON.stringify(created));
  assert.equal(created.body, "冒烟正文", JSON.stringify(created));
  assert.equal(created.assignee, "worker-02", JSON.stringify(created));
});

test("4 建任务超时已落地：建任务落地后响应丢失，读回复用其 id、不重复建、改派成功", async () => {
  seedBoth(stuckTask());
  setScript({ create: "hangup" });
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].newTaskId, 900, JSON.stringify(r));
  assert.equal(countSince(before, "bus_create_task"), 1, JSON.stringify(busCalls.slice(before)));
  const sameTitleBody = [...busTasks.values()].filter((x) => x.id !== 452
    && x.title === "冒烟任务" && x.body === "冒烟正文" && x.status !== "cancelled");
  assert.equal(sameTitleBody.length, 1, JSON.stringify([...busTasks.values()]));
  assert.equal(sameTitleBody[0].id, 900, JSON.stringify(sameTitleBody));
  const st = await autoState();
  const rec = st.history.find((h) => h.taskId === 452 && h.outcome === "reassigned");
  assert.ok(rec, JSON.stringify(st.history));
  assert.equal(rec.newTaskId, 900, JSON.stringify(rec));
});

test("5 预检跳过已有留言：任务上已有相同改派留言（首行相同、时间戳不同），留言步 0 次调用、直接取消建任务成功", async () => {
  const firstLine = reassignFirstLine(stuckReason(452), "worker-02");
  const seeded = stuckTask();
  seeded.comments = [{ by: "console",
    body: `${firstLine}\n系统 2026-12-03T15:39:00.000Z\n原指派 worker-01，改派给 worker-02` }];
  seedBoth(seeded);
  setScript({});
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(countSince(before, "bus_comment_task"), 0, JSON.stringify(busCalls.slice(before)));
  assert.equal(countSince(before, "bus_cancel_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(countSince(before, "bus_create_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(countCommentsWithFirstLine(busTask(452), firstLine), 1,
    JSON.stringify(busTask(452).comments));
});

test("6 留言真失败：留言抛错且读回确认无留言，不取消、不建任务、history 记 failed（step=comment）", async () => {
  seedBoth(stuckTask());
  setScript({ comment: "throw" });
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.failed, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "failed", JSON.stringify(r));
  assert.equal(r.results[0].step, "comment", JSON.stringify(r));
  assert.equal(countSince(before, "bus_comment_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(countSince(before, "bus_cancel_task"), 0, JSON.stringify(busCalls.slice(before)));
  assert.equal(countSince(before, "bus_create_task"), 0, JSON.stringify(busCalls.slice(before)));
  assert.equal(busTask(452).status, "claimed", JSON.stringify(busTask(452)));
  const st = await autoState();
  const failed = st.history.filter((h) => h.taskId === 452 && h.outcome === "failed");
  assert.equal(failed.length, 1, JSON.stringify(st.history));
  assert.equal(failed[0].step, "comment", JSON.stringify(failed[0]));
  assert.equal(failed[0].newTaskId, null, JSON.stringify(failed[0]));
});

test("7 取消真失败：取消抛错且读回确认未取消，不建任务、原任务未取消、history 记 failed（step=cancel）", async () => {
  seedBoth(stuckTask());
  setScript({ cancel: "throw" });
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.failed, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "failed", JSON.stringify(r));
  assert.equal(r.results[0].step, "cancel", JSON.stringify(r));
  assert.equal(countSince(before, "bus_comment_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(countSince(before, "bus_cancel_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(countSince(before, "bus_create_task"), 0, JSON.stringify(busCalls.slice(before)));
  assert.equal(busTask(452).status, "claimed", JSON.stringify(busTask(452)));
  const st = await autoState();
  const failed = st.history.filter((h) => h.taskId === 452 && h.outcome === "failed");
  assert.equal(failed.length, 1, JSON.stringify(st.history));
  assert.equal(failed[0].step, "cancel", JSON.stringify(failed[0]));
});

test("8 建任务真失败：建任务抛错且读回无新任务，history 记 failed（step=create），原任务已被取消、无替代任务可查", async () => {
  seedBoth(stuckTask());
  setScript({ create: "throw" });
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.failed, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "failed", JSON.stringify(r));
  assert.equal(r.results[0].step, "create", JSON.stringify(r));
  assert.equal(countSince(before, "bus_create_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(busTask(452).status, "cancelled", JSON.stringify(busTask(452)));
  const sameTitleBody = [...busTasks.values()].filter((x) => x.id !== 452
    && x.title === "冒烟任务" && x.body === "冒烟正文" && x.status !== "cancelled");
  assert.equal(sameTitleBody.length, 0, JSON.stringify([...busTasks.values()]));
  const st = await autoState();
  const failed = st.history.filter((h) => h.taskId === 452 && h.outcome === "failed");
  assert.equal(failed.length, 1, JSON.stringify(st.history));
  assert.equal(failed[0].step, "create", JSON.stringify(failed[0]));
});

test("9 多轮触发同一任务：四轮留言都超时落地、取消都真失败，相同改派留言恰 1 条、comment 只调 1 次、每轮 history 记 failed", async () => {
  seedBoth(stuckTask());
  setScript({ comment: "hangup", cancel: "throw" });
  const firstLine = reassignFirstLine(stuckReason(452), "worker-02");
  const before = busCalls.length;
  for (let round = 1; round <= 4; round++) {
    const r = await runCheck();
    assert.equal(r.reassigned, 0, JSON.stringify(r));
    assert.equal(r.failed, 1, JSON.stringify(r));
    assert.equal(r.results[0].step, "cancel", JSON.stringify(r));
  }
  assert.equal(countSince(before, "bus_comment_task"), 1,
    `四轮留言步应只在第一轮调 1 次，其余三轮由预检跳过：${JSON.stringify(busCalls.slice(before))}`);
  assert.equal(countSince(before, "bus_cancel_task"), 4, JSON.stringify(busCalls.slice(before)));
  assert.equal(countSince(before, "bus_create_task"), 0, JSON.stringify(busCalls.slice(before)));
  assert.equal(countCommentsWithFirstLine(busTask(452), firstLine), 1,
    JSON.stringify(busTask(452).comments));
  assert.equal(busTask(452).status, "claimed", JSON.stringify(busTask(452)));
  const st = await autoState();
  const failed = st.history.filter((h) => h.taskId === 452 && h.outcome === "failed");
  assert.equal(failed.length, 4, JSON.stringify(st.history));
  assert.ok(failed.every((h) => h.step === "cancel"), JSON.stringify(failed));
});

test("10 建任务成功但无 id 返回、读回找到已建任务：复用其 id、改派成功、不重复建", async () => {
  seedBoth(stuckTask());
  setScript({ create: "no-id-created" });
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].newTaskId, 900, JSON.stringify(r));
  assert.equal(countSince(before, "bus_create_task"), 1, JSON.stringify(busCalls.slice(before)));
  const sameTitleBody = [...busTasks.values()].filter((x) => x.id !== 452
    && x.title === "冒烟任务" && x.body === "冒烟正文" && x.status !== "cancelled");
  assert.equal(sameTitleBody.length, 1, JSON.stringify([...busTasks.values()]));
});

test("11 建任务成功但无 id 返回、读回找不到：failed（step=create）、history 记 failed", async () => {
  seedBoth(stuckTask());
  setScript({ create: "no-id" });
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.failed, 1, JSON.stringify(r));
  assert.equal(r.results[0].step, "create", JSON.stringify(r));
  assert.equal(countSince(before, "bus_create_task"), 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(busTask(452).status, "cancelled", JSON.stringify(busTask(452)));
  const st = await autoState();
  const failed = st.history.filter((h) => h.taskId === 452 && h.outcome === "failed");
  assert.equal(failed.length, 1, JSON.stringify(st.history));
  assert.equal(failed[0].step, "create", JSON.stringify(failed[0]));
});

test("12 读回本身失败：留言抛错且 bus_list_tasks 抛错，按真失败处理，不取消、不建任务、history 记 failed", async () => {
  seedBoth(stuckTask());
  setScript({ comment: "throw", list: "throw" });
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.failed, 1, JSON.stringify(r));
  assert.equal(r.results[0].step, "comment", JSON.stringify(r));
  assert.equal(countSince(before, "bus_cancel_task"), 0, JSON.stringify(busCalls.slice(before)));
  assert.equal(countSince(before, "bus_create_task"), 0, JSON.stringify(busCalls.slice(before)));
  assert.equal(busTask(452).status, "claimed", JSON.stringify(busTask(452)));
  assert.ok(countSince(before, "bus_list_tasks") >= 3,
    `应至少读回 3 次（预检重试 2 次＋确认 1 次）：${JSON.stringify(busCalls.slice(before))}`);
  const st = await autoState();
  const failed = st.history.filter((h) => h.taskId === 452 && h.outcome === "failed");
  assert.equal(failed.length, 1, JSON.stringify(st.history));
  assert.equal(failed[0].step, "comment", JSON.stringify(failed[0]));
});

test("13 正常路径回归：排队任务成员静默，三步都成功，改派成功、审计与通知不变", async () => {
  const queued = { id: 480, title: "排队任务", body: "排队正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) };
  seedBoth(queued, {}, []);
  setScript({});
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].condition, "member-silent", JSON.stringify(r));
  assert.equal(r.results[0].from, "worker-01", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.ok(Number.isInteger(r.results[0].newTaskId), JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(busCalls.slice(before)));
  const comment = reassignCallsSince(before).find((c) => c.name === "bus_comment_task");
  assert.ok(comment.args.body.includes("成员 worker-01 超 40 分钟没动静"), JSON.stringify(comment.args));
  const audit = await auditList();
  const e = audit.find((x) => x.action === "task.auto-reassigned" && x.target === "task:480");
  assert.ok(e, JSON.stringify(audit.slice(0, 5)));
  assert.equal(e.actor, "系统", JSON.stringify(e));
  assert.ok(e.detail.includes("worker-02"), JSON.stringify(e));
  const sends = sendCallsSince(before);
  assert.equal(sends.length, 1, JSON.stringify(sends));
  assert.equal(sends[0].args.to, "worker-01", JSON.stringify(sends[0]));
  assert.ok(sends[0].args.body.includes("#480"), JSON.stringify(sends[0].args));
  assert.ok(sends[0].args.body.includes("worker-02"), JSON.stringify(sends[0].args));
  assert.ok(sends[0].args.body.includes("请立即停手，不要再做这件；不用回复"), JSON.stringify(sends[0].args));
});

test("14 diff 只动自动改派相关处：剥离 #455 新增 helpers 与新三步后与 v50 基线逐字节相同", async () => {
  const fixedSrc = fs.readFileSync(resolveServerSource("server-auto-reassign-timeout-fix.mjs"), "utf8");
  // #1030：v50 基线已删（仓库根无此文件），逐字节 diff 无从比起；
  // 基线缺失时改查现行 server 接线：#455 三件套 helpers 仍在且被三步调用。
  let baseSrc = null;
  try { baseSrc = fs.readFileSync(resolveServerSource("server-v50.mjs"), "utf8"); } catch (e) { /* 基线已删 */ }
  if (!baseSrc) {
    const cur = [path.join(HERE, "..", "console", "server.mjs"),
      path.join(HERE, "..", "server.mjs")].find(p => fs.existsSync(p));
    assert.ok(cur, "现行 server.mjs 未找到");
    const curSrc = fs.readFileSync(cur, "utf8");
    for (const marker of ["async function fetchTaskForReassign(",
      "function findReassignCreatedTask(", "function pushAutoReassignFailed("]) {
      assert.ok(curSrc.includes(marker), `现行 server 缺 #455 接线：${marker}`);
      assert.ok(fixedSrc.includes(marker), `改后快照缺：${marker}`);
    }
    return;
  }
  const sliceBetween = (src, start, end, label) => {
    const s = src.indexOf(start);
    const e = src.indexOf(end, s);
    assert.ok(s >= 0 && e > s, `${label} 锚点缺失`);
    return src.slice(s, e);
  };
  const newHelpers = sliceBetween(fixedSrc,
    "// 任务 #455：自动改派写操作超时读回确认",
    "// 任务模板：GET/POST/DELETE /api/templates", "新 helpers");
  const stepStart = "      const comment = `改派：${reason}，自动改派给 ${target}";
  const stepEnd = "      state.reassigned[String(t.id)] = { at, from: from || null, to: target,";
  const newSteps = sliceBetween(fixedSrc, stepStart, stepEnd, "新三步");
  const oldSteps = sliceBetween(baseSrc, stepStart, stepEnd, "旧三步");
  assert.ok(newHelpers.length > 100, `helpers 块不应为空：${newHelpers.length} 字节`);
  assert.notEqual(newSteps, oldSteps, "新三步应与旧三步不同");
  assert.ok(newSteps.includes("fetchTaskForReassign"), "新三步应调用读回确认");
  assert.ok(newSteps.includes("pushAutoReassignFailed"), "新三步真失败应记 history");
  assert.ok(newSteps.includes("findReassignCreatedTask"), "新三步应复用已建任务");
  const stripped = fixedSrc.replace(newHelpers, "").replace(newSteps, () => oldSteps);
  assert.equal(stripped, baseSrc, "剥离 #455 新增/改动块后应与基线逐字节相同");
});
