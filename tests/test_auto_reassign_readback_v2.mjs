// test_auto_reassign_readback_v2.mjs — 自动改派取消步读回确认加固测试（任务 #493）。
// 基线 server-v56.mjs -> 改后 server-auto-reassign-readback-v2.mjs。
// 用假中转（fake bus MCP）加临时目录跑真实改后服务端：起一个临时端口的
// 真实服务，发真实 HTTP 请求断言（POST /api/auto-reassign/run 立刻触发，
// 定时器用 AUTO_REASSIGN_INTERVAL_MS=1 小时压住，避免测试中途触发）。
// 另起一个假 fleet-ws（FLEET_WS_URL 指向它），记录诊断快照的 PUT，供断言
// 快照内容；FLEET_WS_TOKEN 用假令牌，不碰任何真令牌，不联网，不动现网文件。
// 背景：#488 现网事故——自动改派取消步 busCall 10 秒超时后，读回确认
// （fetchTaskForReassign 单次、无延迟、10 秒）赶在取消落地前返回 claimed，
// 误判失败、任务被取消且无替代（history outcome failed step cancel，
// journal 11:43:29 仅一条 cancel failed 日志；#455 的读回确认在慢中转
// 窗口下不够用）。
// 修法（只动取消步与读回确认）：(1) 取消步超时后读回确认重试一次、间隔
// 2 秒、读回超时放宽到 30 秒（与 #484 同法）；(2) 两次读回仍未确认取消落地
// 时，再等 5 秒读一次，确认已取消则继续建新任务；(3) 三次读回均未确认时
// history 记 failed（step=cancel），并写一份诊断快照进 fleet-ws
// diagnosis/（字段与成功快照相同，newTaskId 为 null）。
// 假中转说明：bus_list_tasks 返回假中转持有的任务状态（中转实时记录）；
// bus_cancel_task 按用例配置：ok（立即落地立即回）、timeout（11 秒后才回，
// 服务端 10 秒即断开，取消落地由读回次数驱动——在第 N 次读回后落地，
// 可精确复现“取消在首次读回后落地”）、fail（500 且永不落地）。
// 运行：node --test tests/test_auto_reassign_readback_v2.mjs
// （server-auto-reassign-readback-v2.mjs 在上一级目录；SERVER_UNDER_TEST
// 环境变量可指定另一服务端文件，如基线 server-v56.mjs，用于验证同套
// 测试在基线上能检出缺陷。）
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
const WS_PORT = 23000 + Math.floor(Math.random() * 9999);
const T0 = Date.now();
const mins = (m) => new Date(T0 - m * 60000).toISOString();

// 成员：worker-01 默认静默 50 分钟（卡住任务的持有人）；worker-02/worker-03
// 默认在岗；overrides 按名字覆盖字段。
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
// 本地 ghostbus-data.json（服务端候选扫描用）与假中转任务状态分开写：
// 本地文件在改派重跑场景里可能是旧快照（如已取消仍显示 claimed），
// 读回确认一律以假中转为准。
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
// 领取 40 分钟无完成、持有人静默 50 分钟的卡住任务（task-stuck，阈值 30 分钟）。
function stuckTask(id, title = "卡住任务") {
  return { id, title, body: "卡住正文", assignee: "worker-01",
    claimedBy: "worker-01", status: "claimed",
    createdAt: mins(60), updatedAt: mins(40) };
}

// ---- 假中转状态（每用例前 resetBus 重置）----
const busCalls = [];
let nextTaskId = 900;
const busTasks = new Map();
let cfg = {};
function resetBus() {
  busCalls.length = 0;
  nextTaskId = 900;
  busTasks.clear();
  cfg = { cancel: "ok", cancelApplyAfterLists: null, cancelApplyDelayMs: 0,
    slowFirstConfirmListMs: 0, listFail: false };
  busRuntime.cancelReceived = false;
  busRuntime.listsSinceCancel = 0;
  busRuntime.slowUsed = false;
}
const busRuntime = { cancelReceived: false, listsSinceCancel: 0, slowUsed: false };
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, comments: t.comments || [] })));
}
function applyCancel(id) {
  const t = busTasks.get(Number(id));
  if (t && t.status !== "cancelled") t.status = "cancelled";
}
function reply(res, status, obj) {
  if (res.destroyed) return;
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
}
function mcpResult(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload) }] };
}
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const done = (result) => {
      if (res.destroyed) return;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
    };
    if (name === "bus_list_tasks") {
      if (cfg.listFail) return reply(res, 500, { error: "list failed" });
      let delay = 0;
      if (busRuntime.cancelReceived) {
        busRuntime.listsSinceCancel += 1;
        if (cfg.cancelApplyAfterLists !== null
          && busRuntime.listsSinceCancel === cfg.cancelApplyAfterLists) {
          // 取消落地针对本次改派的原任务：由外层 pendingCancelId 指定。
          setTimeout(() => { if (busRuntime.pendingCancelId != null) applyCancel(busRuntime.pendingCancelId); },
            cfg.cancelApplyDelayMs || 0);
        }
        if (!busRuntime.slowUsed && cfg.slowFirstConfirmListMs > 0) {
          busRuntime.slowUsed = true;
          delay = cfg.slowFirstConfirmListMs;
        }
      }
      const tasks = [...busTasks.values()].map((t) => JSON.parse(JSON.stringify(t)));
      if (delay > 0) setTimeout(() => done(mcpResult({ tasks })), delay);
      else done(mcpResult({ tasks }));
      return;
    }
    if (name === "bus_comment_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.comments.push({ body: args.body });
      done(mcpResult({ ok: true }));
      return;
    }
    if (name === "bus_cancel_task") {
      busRuntime.cancelReceived = true;
      busRuntime.listsSinceCancel = 0;
      busRuntime.pendingCancelId = Number(args.id);
      if (cfg.cancel === "ok") {
        applyCancel(args.id);
        done(mcpResult({ ok: true }));
      } else if (cfg.cancel === "fail") {
        reply(res, 500, { error: "cancel failed" });
      } else if (cfg.cancel === "timeout") {
        // 响应 11 秒后才回：服务端 busCall 10 秒即断开；取消落地不由
        // 本调用驱动，改由读回次数驱动（见 bus_list_tasks）。
        setTimeout(() => done(mcpResult({ ok: true })), 11000);
      } else if (cfg.cancel === "timeout-applied") {
        // 取消调用里立即落地、响应 11 秒后才回：服务端同样 10 秒断开，
        // 但读回时取消已落地；用于验证慢读回本身（读回 30 秒超时）。
        applyCancel(args.id);
        setTimeout(() => done(mcpResult({ ok: true })), 11000);
      } else {
        done(mcpResult({ ok: true }));
      }
      return;
    }
    if (name === "bus_create_task") {
      const id = nextTaskId;
      nextTaskId += 1;
      busTasks.set(id, { id, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued", createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(), comments: [] });
      done(mcpResult({ id, task: { id }, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" }));
      return;
    }
    done(mcpResult({ ok: true }));
  });
});

// ---- 假 fleet-ws：只记录 PUT /files/<path>（诊断快照）----
const wsPuts = [];
const ws = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => { chunks.push(c); });
  req.on("end", () => {
    if (req.method === "PUT" && req.url.startsWith("/files/")) {
      const p = req.url.slice("/files/".length).split("/")
        .map((s) => decodeURIComponent(s)).join("/");
      wsPuts.push({ path: p, body: Buffer.concat(chunks).toString("utf8"),
        token: req.headers["x-fleet-token"] || null });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ files: [] }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-493-readback-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const autoFile = path.join(tmp, "auto_reassign.json");
const serverFile = path.join(tmp, "server-under-test.mjs");

function callsSince(n, names) {
  return busCalls.slice(n).filter((c) => !names || names.has(c.name));
}
function listCallsSince(n) {
  return callsSince(n, new Set(["bus_list_tasks"]));
}
function reassignCallsSince(n) {
  return callsSince(n, new Set(["bus_comment_task", "bus_cancel_task", "bus_create_task"]));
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
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "server-auto-reassign-readback-v2.mjs"),
    path.join(HERE, "server-auto-reassign-readback-v2.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-auto-reassign-readback-v2.mjs not found next to tests/");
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
      FLEET_WS_TOKEN: "fake-fleet-ws-token",
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}/`,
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
  await new Promise((resolve) => ws.listen(WS_PORT, "127.0.0.1", resolve));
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
  ws.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// 每用例的准备：清空假中转与假 fleet-ws 记录、重置自动改派状态、
// 本地与中转各放一份卡住任务（中转状态可按用例另行改动）。
function setupStuck(id, busStatus = "claimed") {
  resetBus();
  wsPuts.length = 0;
  seedAutoState();
  const t = stuckTask(id);
  setData([t], {}, [claimEvent(id, "worker-01", 40)]);
  seedBusTask({ ...t, status: busStatus });
}
function snapshots() {
  return wsPuts.filter((p) => p.path.startsWith("diagnosis/"))
    .map((p) => ({ path: p.path, snap: JSON.parse(p.body) }));
}

let successSnapshot = null;
let failureSnapshot = null;

test("1 取消超时、取消在两次读回后落地：第三次读回确认后仍建出新任务，不丢任务", async () => {
  setupStuck(501);
  cfg.cancel = "timeout";
  cfg.cancelApplyAfterLists = 2; // 第 2 次读回响应后 1 秒落地
  cfg.cancelApplyDelayMs = 1000;
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].taskId, 501, JSON.stringify(r));
  assert.ok(Number.isInteger(r.results[0].newTaskId), JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(busCalls.slice(before)));
  // 读回共 5 次：留言预检 1 + 取消前 1 + 确认 2 + 等 5 秒后第 3 次。
  assert.equal(listCallsSince(before).length, 5, JSON.stringify(busCalls.slice(before)));
  // 原任务已取消、新任务已建出且在岗：没有任务丢失。
  assert.equal(busTasks.get(501).status, "cancelled");
  const created = busTasks.get(r.results[0].newTaskId);
  assert.ok(created, "new task missing in fake bus");
  assert.equal(created.assignee, "worker-02");
  assert.equal(created.status, "queued");
  const snaps = snapshots();
  assert.equal(snaps.length, 1, JSON.stringify(wsPuts));
  assert.equal(snaps[0].snap.taskId, 501);
  assert.equal(snaps[0].snap.newTaskId, r.results[0].newTaskId);
  successSnapshot = snaps[0].snap;
});

test("2 取消真失败：三读回均未确认——原任务保持 claimed、history 记 failed、快照已写且 newTaskId 为 null、不建新任务", async () => {
  setupStuck(502);
  cfg.cancel = "fail";
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.failed, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "failed", JSON.stringify(r));
  assert.equal(r.results[0].step, "cancel", JSON.stringify(r));
  assert.equal(r.results[0].taskId, 502, JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task"], JSON.stringify(busCalls.slice(before)));
  assert.equal(listCallsSince(before).length, 5, JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(502).status, "claimed", "original task must stay claimed");
  const state = await autoState();
  const failedEntry = state.history.find((h) => h.taskId === 502 && h.outcome === "failed");
  assert.ok(failedEntry, JSON.stringify(state.history));
  assert.equal(failedEntry.step, "cancel");
  const snaps = snapshots();
  assert.equal(snaps.length, 1, JSON.stringify(wsPuts));
  assert.equal(snaps[0].snap.taskId, 502);
  assert.equal(snaps[0].snap.newTaskId, null);
  assert.equal(snaps[0].snap.trigger, "task-stuck");
  failureSnapshot = snaps[0].snap;
});

test("3 正常取消与建任务流程不变", async () => {
  setupStuck(503);
  cfg.cancel = "ok";
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(503).status, "cancelled");
  const created = busTasks.get(r.results[0].newTaskId);
  assert.ok(created);
  assert.equal(created.assignee, "worker-02");
  const snaps = snapshots();
  assert.equal(snaps.length, 1, JSON.stringify(wsPuts));
  assert.equal(snaps[0].snap.newTaskId, r.results[0].newTaskId);
});

test("4 慢读回 12 秒（超旧 10 秒、在新 30 秒内）仍能确认取消", async () => {
  setupStuck(504);
  cfg.cancel = "timeout-applied";
  cfg.slowFirstConfirmListMs = 12000; // 首次确认读回 12 秒才回
  // 取消在取消调用里已落地（读回次数驱动不启用）：慢的是读回本身。
  cfg.cancelApplyAfterLists = null;
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(busTasks.get(504).status, "cancelled");
});

test("5 取消在第一次与第二次读回之间落地：重试读回确认后建任务，不走 5 秒第三读", async () => {
  setupStuck(505);
  cfg.cancel = "timeout";
  cfg.cancelApplyAfterLists = 1; // 第 1 次读回响应后 0.5 秒落地
  cfg.cancelApplyDelayMs = 500;
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  // 读回共 4 次：留言预检 1 + 取消前 1 + 确认 2（第 2 次已确认，无第三读）。
  assert.equal(listCallsSince(before).length, 4, JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(505).status, "cancelled");
});

test("6 取消前读回已是 cancelled：跳过取消调用直接建新任务（#455 行为不变）", async () => {
  // 本地文件仍显示 claimed（旧快照），中转上已是 cancelled。
  setupStuck(506, "cancelled");
  cfg.cancel = "ok";
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_create_task"], JSON.stringify(busCalls.slice(before)));
});

test("7 取消失败快照字段与成功快照字段相同（newTaskId 除外）", async () => {
  assert.ok(successSnapshot, "test 1 must have stored a success snapshot");
  assert.ok(failureSnapshot, "test 2 must have stored a failure snapshot");
  const successKeys = Object.keys(successSnapshot).sort();
  const failureKeys = Object.keys(failureSnapshot).sort();
  assert.deepEqual(failureKeys, successKeys,
    `failure snapshot keys differ: ${JSON.stringify(failureKeys)} vs ${JSON.stringify(successKeys)}`);
  assert.equal(failureSnapshot.newTaskId, null);
  assert.ok(Number.isInteger(successSnapshot.newTaskId));
  assert.equal(failureSnapshot.agent, successSnapshot.agent);
  assert.equal(failureSnapshot.trigger, successSnapshot.trigger);
});

test("8 读回本身失败（三读回均失败）：按真失败处理，history 记 failed、快照已写", async () => {
  setupStuck(508);
  cfg.cancel = "fail";
  cfg.listFail = true; // bus_list_tasks 一律 500：预检、取消前、确认三次全失败
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.failed, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "failed", JSON.stringify(r));
  assert.equal(r.results[0].step, "cancel", JSON.stringify(r));
  assert.equal(busTasks.get(508).status, "claimed");
  assert.equal(callsSince(before, new Set(["bus_create_task"])).length, 0,
    JSON.stringify(busCalls.slice(before)));
  const state = await autoState();
  const failedEntry = state.history.find((h) => h.taskId === 508 && h.outcome === "failed");
  assert.ok(failedEntry, JSON.stringify(state.history));
  assert.equal(failedEntry.step, "cancel");
  const snaps = snapshots();
  assert.equal(snaps.length, 1, JSON.stringify(wsPuts));
  assert.equal(snaps[0].snap.taskId, 508);
  assert.equal(snaps[0].snap.newTaskId, null);
});
