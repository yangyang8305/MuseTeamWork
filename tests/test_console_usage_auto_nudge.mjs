// test_console_usage_auto_nudge.mjs — 用量过期自动催报测试（任务 #581）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-auto-nudge-fix.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；bus_create_task
// 返回递增 id，可按需模拟失败。默认用台账真实格式 asof（自由文本，
// 例：2026-12-06 04:05 任务 541 回报），覆盖：真实格式超 24 小时触发、
// 真实格式 1 小时前不触发、ISO 格式仍可用、ISO +09:00 时区、真实格式
// 带秒、24 小时边界、无法解析记 no-asof、24 小时内限流、已有未完成
// 自报任务去重、停派/离线不触发、审计 usage.auto-nudge、无 80% 用量门、
// 建任务失败下轮再试、4 分钟定时器节拍自动触发；同套测试跑 v63 基线
// 应失败（基线对真实格式 asof 记 no-asof，永不触发，见末尾“基线检出”）。
// 运行：node --test tests/test_console_usage_auto_nudge.mjs
// 跑基线对照：TEST_SERVER_SRC=server-v63.mjs node --test tests/test_console_usage_auto_nudge.mjs
// （与 server-auto-nudge-fix.mjs / server-v63.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pickPorts, listenStubsWithRetry, pickFreePort } from "./stub_ports.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测服务端：默认修复版；TEST_SERVER_SRC 可改成 server-v63.mjs 跑基线对照。
const SERVER_SRC = process.env.TEST_SERVER_SRC || "server-auto-nudge-fix.mjs";
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const NOW = new Date().toISOString();
const SILENT = new Date(Date.now() - 40 * 60 * 1000).toISOString(); // 静默 40 分钟

// —— 台账真实格式 asof：YYYY-MM-DD HH:MM + 自由文本，按 Asia/Tokyo 计 ——
const pad2 = (n) => String(n).padStart(2, "0");
function tokyoParts(d) {
  const t = new Date(d.getTime() + 9 * 60 * 60 * 1000); // 转东京墙钟时间
  return { y: t.getUTCFullYear(), mo: pad2(t.getUTCMonth() + 1),
    da: pad2(t.getUTCDate()), h: pad2(t.getUTCHours()),
    mi: pad2(t.getUTCMinutes()), s: pad2(t.getUTCSeconds()) };
}
function realAsof(date, withSeconds = false, suffix = " 任务 541 回报") {
  const p = tokyoParts(date);
  return `${p.y}-${p.mo}-${p.da} ${p.h}:${p.mi}${withSeconds ? ":" + p.s : ""}${suffix}`;
}
function isoPlus0900(date) {
  const p = tokyoParts(date);
  return `${p.y}-${p.mo}-${p.da}T${p.h}:${p.mi}:${p.s}+09:00`;
}
const HOUR = 60 * 60 * 1000;
const STALE_REAL = realAsof(new Date(Date.now() - 25 * HOUR)); // 真实格式，25 小时前
const FRESH_REAL = realAsof(new Date(Date.now() - 1 * HOUR)); // 真实格式，1 小时前
const STALE_ISO = new Date(Date.now() - 25 * HOUR).toISOString(); // ISO，25 小时前
const FRESH_ISO = new Date(Date.now() - 1 * HOUR).toISOString(); // ISO，1 小时前

function makeData(worker01Seen, tasks) {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: worker01Seen },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: tasks || [], messages: [], events: [], files: {},
  };
}

// 假中转：只认 JSON-RPC tools/call，记录每次调用；bus_create_task 返回
// 递增 id（failCreate 为真时返回 isError，模拟中转建任务失败）。
const busCalls = [];
const createdTaskIds = [];
let nextTaskId = 600;
let failCreate = false;
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    res.writeHead(200, { "Content-Type": "application/json" });
    if (name === "bus_create_task" && failCreate) {
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
        result: { isError: true, content: [{ text: "create failed" }] } }));
      return;
    }
    const result = name === "bus_create_task" ? { id: nextTaskId++ } : { ok: true };
    if (name === "bus_create_task") createdTaskIds.push(result.id);
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify(result) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData(worker01Seen, tasks) {
  fs.writeFileSync(dataFile, JSON.stringify(makeData(worker01Seen, tasks)));
}
function writeUsage(members) {
  fs.writeFileSync(path.join(tmp, "usage.json"),
    JSON.stringify({ members, alert_at_pct: 80, pause_at_pct: 95 }));
}
function usageMembers(overrides) {
  const base = [
    { name: "worker-01", week_pct: 45, asof: STALE_REAL, reset: "2026-12-07" },
    { name: "worker-02", week_pct: 45, asof: FRESH_REAL, reset: "2026-12-07" },
  ];
  return overrides ? base.map((m) => ({ ...m, ...(overrides[m.name] || {}) })) : base;
}
function writePause(paused) {
  fs.writeFileSync(path.join(tmp, "dispatch-pause.json"), JSON.stringify(
    paused ? [{ name: "worker-01", pausedAt: NOW, by: "总管" }] : []));
}
function clearAutoNudgeState() {
  fs.rmSync(path.join(tmp, "usage-auto-nudge.json"), { force: true });
}
function readAutoNudgeState() {
  try { return JSON.parse(fs.readFileSync(path.join(tmp, "usage-auto-nudge.json"), "utf8")); }
  catch { return null; }
}
function createCalls() {
  return busCalls.filter((c) => c.name === "bus_create_task");
}
function createdCount() {
  return createdTaskIds.length; // 只计建任务成功的调用，失败调用不计
}
async function audit() {
  const r = await fetch(BASE + "/api/audit?limit=100");
  return (await r.json()).audit;
}
function autoNudgeAudits(list) {
  return list.filter((a) => a.action === "usage.auto-nudge");
}

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
async function runAutoNudge(base) {
  const r = await fetch((base || BASE) + "/api/usage/auto-nudge/run", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
  });
  return { status: r.status, json: await r.json() };
}
async function waitReady(base) {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch((base || BASE) + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus],
    () => ({ PORT, BUS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; });
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-auto-nudge.mjs");
  fs.copyFileSync(path.join(HERE, "..", SERVER_SRC), serverFile);
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("触发-真实格式：asof 为“YYYY-MM-DD HH:MM 任务 541 回报”且超 24 小时——真实建「用量自报」任务", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1, JSON.stringify(busCalls));
  const call = createCalls().at(-1);
  assert.equal(call.args.agent, "console");
  assert.equal(call.args.assignee, "worker-01");
  assert.equal(call.args.title, "用量自报");
  assert.match(call.args.body, /本周用量/);
  assert.match(call.args.body, /额外池/);
  assert.match(call.args.body, /重置时间/);
  // worker-02 的 asof 只有 1 小时，不应被催。
  assert.ok(!createCalls().slice(before).some((c) => c.args.assignee === "worker-02"));
  // 限流状态已持久化。
  const state = readAutoNudgeState();
  assert.ok(state && state.lastNudgedAt["worker-01"], JSON.stringify(state));
  assert.ok(Date.now() - Date.parse(state.lastNudgedAt["worker-01"]) < 60 * 1000);
});

test("不触发-真实格式：asof 为真实格式但只有 1 小时前——不建任务", async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: FRESH_REAL } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "未过期不得调 bus_create_task");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "fresh"),
    JSON.stringify(r.json));
});

test("触发-ISO：asof 为 ISO 格式且超 24 小时——仍能触发", async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: STALE_ISO } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
});

test("不触发-ISO：asof 为 ISO 格式但只有 1 小时前——不建任务", async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: FRESH_ISO } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "未过期不得调 bus_create_task");
});

test("触发-ISO 时区：asof 为带 +09:00 时区的 ISO 且超 24 小时——仍能触发", async () => {
  writeData(NOW);
  writeUsage(usageMembers({
    "worker-01": { asof: isoPlus0900(new Date(Date.now() - 25 * HOUR)) },
  }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
});

test("触发-真实格式带秒：asof 为“YYYY-MM-DD HH:MM:SS 任务 541 回报”且超 24 小时——仍能触发", async () => {
  writeData(NOW);
  writeUsage(usageMembers({
    "worker-01": { asof: realAsof(new Date(Date.now() - 25 * HOUR), true) },
  }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
});

test("边界-真实格式：asof 24 小时内不触发，超 24 小时触发", async () => {
  writeData(NOW);
  writePause(false);
  clearAutoNudgeState();
  // 取 24 小时减 2 分钟为“未超”，加 2 分钟为“已超”（留出分钟截断余量）。
  const within24h = realAsof(new Date(Date.now() - 24 * HOUR + 2 * 60 * 1000));
  writeUsage(usageMembers({ "worker-01": { asof: within24h }, "worker-02": { asof: FRESH_REAL } }));
  const before = createCalls().length;
  let r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before);
  const over24h = realAsof(new Date(Date.now() - 24 * HOUR - 2 * 60 * 1000));
  writeUsage(usageMembers({ "worker-01": { asof: over24h }, "worker-02": { asof: FRESH_REAL } }));
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
});

test("不触发-无法解析：asof 无日期时间——记 no-asof，不建任务", async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: "尚未回报" } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "解析不到不得调 bus_create_task");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "no-asof"),
    JSON.stringify(r.json));
});

test("限流-真实格式：24 小时内已催过不重复催，超 24 小时后可再催", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  let r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  // 立刻再跑一次：限流，不建任务。
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1, "24 小时内不得重复催报");
  // 把上次催报时间改到 25 小时前：可再催。
  const state = readAutoNudgeState();
  state.lastNudgedAt["worker-01"] = new Date(Date.now() - 25 * HOUR).toISOString();
  fs.writeFileSync(path.join(tmp, "usage-auto-nudge.json"), JSON.stringify(state, null, 2));
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 2);
});

test("去重：已有未完成自报任务不重复催，已完成的不挡", async () => {
  writeData(NOW, [{ id: 900, title: "用量自报", assignee: "worker-01",
    status: "queued", createdAt: NOW, updatedAt: NOW }]);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  let r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "已有未完成自报任务不得重复催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "pending-task"),
    JSON.stringify(r.json));
  // 该任务完成后：不再挡路，可催。
  writeData(NOW, [{ id: 900, title: "用量自报", assignee: "worker-01",
    status: "done", createdAt: NOW, updatedAt: NOW }]);
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
});

test("守门-停派：停派成员过期也不催", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(true);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "停派成员不得催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "paused"),
    JSON.stringify(r.json));
  writePause(false);
});

test("守门-离线：lastSeen 超 30 分钟过期也不催", async () => {
  writeData(SILENT);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "离线成员不得催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "silent"),
    JSON.stringify(r.json));
  writeData(NOW);
});

test("审计：自动催报成功记一条 usage.auto-nudge", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const beforeAudit = autoNudgeAudits(await audit()).length;
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  const taskId = createCalls().at(-1) && r.json.results.find((x) => x.nudged)?.taskId;
  assert.equal(typeof taskId, "number");
  assert.equal(createCalls().length, before + 1);
  const hits = autoNudgeAudits(await audit())
    .filter((a) => a.target === "member:worker-01");
  assert.equal(hits.length, beforeAudit + 1, JSON.stringify(await audit()));
  assert.equal(hits[0].actor, "系统");
  assert.match(hits[0].detail, new RegExp(`用量自报任务 #${taskId} 给 worker-01`));
  assert.match(hits[0].detail, /已超 24 小时/);
});

test("无 80% 门：本周用量 95% 且过期仍催报", async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-02": { week_pct: 95, asof: STALE_REAL } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  // worker-01（45%，过期）与 worker-02（95%，过期）都应被催。
  assert.equal(r.json.nudged, 2, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 2);
  assert.ok(createCalls().slice(before).some((c) => c.args.assignee === "worker-02"),
    "95% 用量不得挡住自动催报");
});

test("失败重试：中转建任务失败不记审计、不记限流，下轮再试能成功", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const beforeAudit = autoNudgeAudits(await audit()).length;
  const before = createdCount();
  failCreate = true;
  try {
    const r = await runAutoNudge();
    assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
    assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "create-failed"),
      JSON.stringify(r.json));
  } finally {
    failCreate = false;
  }
  assert.equal(createdCount(), before, "失败调用不计入成功建任务");
  assert.equal(autoNudgeAudits(await audit()).length, beforeAudit, "失败不得记成功审计");
  assert.equal(readAutoNudgeState(), null, "失败不得记上次催报时间");
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createdCount(), before + 1);
});

test("定时器：4 分钟节拍（环境变量加速）自动触发，无需手动跑", async () => {
  const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-tick-"));
  const port2 = await pickFreePort(21000); // 撞车即重选（任务 #740）。
  const base2 = `http://127.0.0.1:${port2}`;
  const dataFile2 = path.join(tmp2, "ghostbus-data.json");
  fs.writeFileSync(dataFile2, JSON.stringify(makeData(NOW)));
  fs.writeFileSync(path.join(tmp2, "usage.json"),
    JSON.stringify({ members: usageMembers(), alert_at_pct: 80, pause_at_pct: 95 }));
  fs.writeFileSync(path.join(tmp2, "dispatch-pause.json"), "[]");
  fs.writeFileSync(path.join(tmp2, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp2, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp2, "ws"));
  const serverFile2 = path.join(tmp2, "server-auto-nudge.mjs");
  fs.copyFileSync(path.join(HERE, "..", SERVER_SRC), serverFile2);
  const child2 = spawn(process.execPath, [serverFile2], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile2,
      FLEET_CONSOLE_PORT: String(port2),
      FLEET_WS_ROOT: path.join(tmp2, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp2, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp2, "console-agent-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "800" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log2 = "";
  child2.stdout.on("data", (c) => { log2 += c; });
  child2.stderr.on("data", (c) => { log2 += c; });
  try {
    await waitReady(base2);
    const before = createCalls().length;
    // 只等节拍，不调 /run：3 秒内至少一次节拍应自动建任务。
    for (let i = 0; i < 30; i++) {
      if (createCalls().length > before) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(createCalls().length > before,
      "定时器节拍应自动建任务；log: " + log2);
    assert.ok(createCalls().slice(before).some((c) => c.args.assignee === "worker-01"
      && c.args.title === "用量自报"));
  } finally {
    child2.kill("SIGTERM");
    fs.rmSync(tmp2, { recursive: true, force: true });
  }
});

test("基线检出：同套检查跑 v63 基线——真实格式 asof 记 no-asof，过期也不建任务", async () => {
  const tmp3 = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-base-"));
  const port3 = await pickFreePort(21000); // 撞车即重选（任务 #740）。
  const base3 = `http://127.0.0.1:${port3}`;
  const dataFile3 = path.join(tmp3, "ghostbus-data.json");
  fs.writeFileSync(dataFile3, JSON.stringify(makeData(NOW)));
  fs.writeFileSync(path.join(tmp3, "usage.json"),
    JSON.stringify({ members: usageMembers(), alert_at_pct: 80, pause_at_pct: 95 }));
  fs.writeFileSync(path.join(tmp3, "dispatch-pause.json"), "[]");
  fs.writeFileSync(path.join(tmp3, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp3, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp3, "ws"));
  const serverFile3 = path.join(tmp3, "server-v63.mjs");
  fs.copyFileSync(path.join(HERE, "..", "server-v63.mjs"), serverFile3);
  const child3 = spawn(process.execPath, [serverFile3], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile3,
      FLEET_CONSOLE_PORT: String(port3),
      FLEET_WS_ROOT: path.join(tmp3, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp3, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp3, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log3 = "";
  child3.stdout.on("data", (c) => { log3 += c; });
  child3.stderr.on("data", (c) => { log3 += c; });
  try {
    await waitReady(base3);
    const before = createCalls().length;
    const r = await runAutoNudge(base3);
    assert.equal(r.status, 200, "基线有 /api/usage/auto-nudge/run 路由；log: " + log3);
    assert.equal(r.json.nudged, 0,
      "基线对真实格式 asof 应不触发（Date.parse 得 NaN）；log: " + log3);
    assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "no-asof"),
      JSON.stringify(r.json));
    assert.equal(createCalls().length, before, "基线过期也不应建任务");
  } finally {
    child3.kill("SIGTERM");
    fs.rmSync(tmp3, { recursive: true, force: true });
  }
});
