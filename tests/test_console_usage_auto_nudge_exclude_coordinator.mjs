// test_console_usage_auto_nudge_exclude_coordinator.mjs — 用量过期自动催报排除总管行（任务 #600）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-auto-nudge-exclude-coordinator.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；bus_create_task
// 返回递增 id。默认用台账真实格式 asof（自由文本，
// 例：2026-12-06 04:05 任务 541 回报），覆盖：总管行 asof 超 24 小时不建
// 任务（中转成员表 role coordinator / 台账行 role“总管”/ 只凭名单 chovy
// 三种口径各一）、成员行超 24 小时仍触发、24 小时内已催过不重复、已有
// 未完成自报任务不重复、停派/离线成员不触发、总管行不记限流与审计；
// 同套检查跑 server-v64.mjs 基线应失败（基线仍催总管行，见末尾“基线检出”）。
// 运行：node --test tests/test_console_usage_auto_nudge_exclude_coordinator.mjs
// 跑基线对照：TEST_SERVER_SRC=server-v64.mjs node --test tests/test_console_usage_auto_nudge_exclude_coordinator.mjs
// （与 server-auto-nudge-exclude-coordinator.mjs / server-v64.mjs 放同一任务目录即可；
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
// 被测服务端：默认修复版；TEST_SERVER_SRC 可改成 server-v64.mjs 跑基线对照。
const SERVER_SRC = process.env.TEST_SERVER_SRC || "server-auto-nudge-exclude-coordinator.mjs";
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
function realAsof(date, suffix = " 任务 541 回报") {
  const p = tokyoParts(date);
  return `${p.y}-${p.mo}-${p.da} ${p.h}:${p.mi}${suffix}`;
}
const HOUR = 60 * 60 * 1000;
const STALE_REAL = realAsof(new Date(Date.now() - 25 * HOUR)); // 真实格式，25 小时前
const FRESH_REAL = realAsof(new Date(Date.now() - 1 * HOUR)); // 真实格式，1 小时前

function makeData(worker01Seen, tasks, chovyRole) {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: chovyRole || "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: worker01Seen },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: tasks || [], messages: [], events: [], files: {},
  };
}

// 假中转：只认 JSON-RPC tools/call，记录每次调用；bus_create_task 返回递增 id。
const busCalls = [];
const createdTaskIds = [];
let nextTaskId = 600;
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
    const result = name === "bus_create_task" ? { id: nextTaskId++ } : { ok: true };
    if (name === "bus_create_task") createdTaskIds.push(result.id);
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify(result) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-excl-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData(worker01Seen, tasks, chovyRole) {
  fs.writeFileSync(dataFile, JSON.stringify(makeData(worker01Seen, tasks, chovyRole)));
}
function writeUsage(members) {
  fs.writeFileSync(path.join(tmp, "usage.json"),
    JSON.stringify({ members, alert_at_pct: 80, pause_at_pct: 95 }));
}
// 默认：总管行与 worker-01 行都过期（25 小时前），worker-02 行新鲜。
function usageMembers(overrides) {
  const base = [
    { name: "chovy", role: "coordinator", week_pct: 10, asof: STALE_REAL, reset: "2026-12-07" },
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
async function audit() {
  const r = await fetch(BASE + "/api/audit?limit=100");
  return (await r.json()).audit;
}
function autoNudgeAudits(list) {
  return list.filter((a) => a.action === "usage.auto-nudge");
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

test("不触发-总管行：中转成员表 role coordinator 且 asof 超 24 小时——不建任务，记 coordinator", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  // worker-01 过期应被催，总管行不得被催。
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1, JSON.stringify(busCalls));
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
  assert.ok(!createCalls().slice(before).some((c) => c.args.assignee === "chovy"),
    "总管行过期也不得调 bus_create_task");
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
});

test("不触发-总管行 role 总管：台账行 role 为“总管”——不建任务，记 coordinator", async () => {
  // 中转成员表里总管改记 worker 角色，隔离出台账行 role 的判定。
  writeData(NOW, undefined, "worker");
  writeUsage(usageMembers({ chovy: { role: "总管" } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
  assert.ok(!createCalls().slice(before).some((c) => c.args.assignee === "chovy"));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
});

test("不触发-总管行只凭名单：台账行无 role、中转成员表也无 coordinator——仍不建任务", async () => {
  // 两处 role 都认不出时，名单 chovy 兜底。
  writeData(NOW, undefined, "worker");
  writeUsage(usageMembers({ chovy: { role: undefined } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
  assert.ok(!createCalls().slice(before).some((c) => c.args.assignee === "chovy"));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
});

test("触发-成员行：总管行与成员行同过期——只催成员行", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  const call = createCalls().at(-1);
  assert.equal(call.args.agent, "console");
  assert.equal(call.args.assignee, "worker-01");
  assert.equal(call.args.title, "用量自报");
  assert.match(call.args.body, /本周用量/);
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.nudged === true),
    JSON.stringify(r.json));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
});

test("限流-成员行：24 小时内已催过不重复催，超 24 小时后可再催；总管行始终不催", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  let r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  // 立刻再跑一次：成员行限流，总管行记 coordinator。
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1, "24 小时内不得重复催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "cooldown"),
    JSON.stringify(r.json));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  // 把成员上次催报时间改到 25 小时前：成员可再催，总管仍不催。
  const state = readAutoNudgeState();
  state.lastNudgedAt["worker-01"] = new Date(Date.now() - 25 * HOUR).toISOString();
  fs.writeFileSync(path.join(tmp, "usage-auto-nudge.json"), JSON.stringify(state, null, 2));
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 2);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
});

test("去重-成员行：已有未完成自报任务不重复催；总管行记 coordinator 而非 pending-task", async () => {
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
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  // 该任务完成后：成员不再挡路，可催；总管仍不催。
  writeData(NOW, [{ id: 900, title: "用量自报", assignee: "worker-01",
    status: "done", createdAt: NOW, updatedAt: NOW }]);
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
});

test("守门-停派：停派成员过期也不催；总管行记 coordinator", async () => {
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
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  writePause(false);
});

test("守门-离线：lastSeen 超 30 分钟过期也不催；总管行记 coordinator", async () => {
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
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  writeData(NOW);
});

test("无副作用-总管行：只有总管行过期——不建任务、不记限流、不记审计", async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: FRESH_REAL } }));
  writePause(false);
  clearAutoNudgeState();
  const beforeAudit = autoNudgeAudits(await audit()).length;
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "只有总管行过期也不得建任务");
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  assert.equal(readAutoNudgeState(), null, "总管行不得记上次催报时间");
  assert.equal(autoNudgeAudits(await audit()).length, beforeAudit, "总管行不得记成功审计");
});

test("基线检出：同套检查跑 server-v64.mjs 基线——总管行过期仍被催", async () => {
  const tmp3 = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-excl-base-"));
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
  const serverFile3 = path.join(tmp3, "server-v64.mjs");
  fs.copyFileSync(path.join(HERE, "..", "server-v64.mjs"), serverFile3);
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
    // 基线会催总管行与成员行：共 2 个。
    assert.equal(r.json.nudged, 2,
      "基线对总管行应仍触发（无排除）；log: " + log3);
    assert.ok(createCalls().slice(before).some((c) => c.args.assignee === "chovy"),
      "基线应为总管行建任务；" + JSON.stringify(r.json));
    assert.equal(createCalls().length, before + 2, "基线过期应建两个任务");
  } finally {
    child3.kill("SIGTERM");
    fs.rmSync(tmp3, { recursive: true, force: true });
  }
});
