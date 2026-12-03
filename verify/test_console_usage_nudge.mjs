// test_console_usage_nudge.mjs — 用量催报接口单体测试（任务 #429）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-usage-nudge.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；bus_create_task
// 返回递增 id，可按需模拟失败。覆盖放行、三类拒绝（静默超 30 分钟、
// 停派成员、本周用量 ≥80%）、审计与校验。
// 运行：node --test tests/test_console_usage_nudge.mjs
// （与 server-usage-nudge.mjs 放同一任务目录即可；不碰任何令牌，
// 不联网，不动现网文件）。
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
const NOW = new Date().toISOString();
const SILENT = new Date(Date.now() - 40 * 60 * 1000).toISOString(); // 静默 40 分钟

function makeData(worker01Seen) {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: worker01Seen },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: [], messages: [], events: [], files: {},
  };
}

// 假中转：只认 JSON-RPC tools/call，记录每次调用；bus_create_task 返回
// 递增 id（failCreate 为真时返回 isError，模拟中转建任务失败）。
const busCalls = [];
let nextTaskId = 500;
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
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify(result) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-nudge-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData(worker01Seen) {
  fs.writeFileSync(dataFile, JSON.stringify(makeData(worker01Seen)));
}
function writeUsage(weekPct) {
  const members = weekPct === null ? []
    : [{ name: "worker-01", week_pct: weekPct, asof: "2026-12-03", reset: "2026-12-07" }];
  fs.writeFileSync(path.join(tmp, "usage.json"),
    JSON.stringify({ members, alert_at_pct: 80, pause_at_pct: 95 }));
}
function writePause(paused) {
  fs.writeFileSync(path.join(tmp, "dispatch-pause.json"), JSON.stringify(
    paused ? [{ name: "worker-01", pausedAt: NOW, by: "总管" }] : []));
}
function createCalls() {
  return busCalls.filter((c) => c.name === "bus_create_task");
}
async function audit() {
  const r = await fetch(BASE + "/api/audit?limit=100");
  return (await r.json()).audit;
}
function nudgeAudits(list, action) {
  return list.filter((a) => a.action === action);
}

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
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

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  writeData(NOW);
  writeUsage(45);
  writePause(false);
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-usage-nudge.mjs");
  fs.copyFileSync(path.join(HERE, "..", "server-usage-nudge.mjs"), serverFile);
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

test("放行：在岗、用量 45%、未停派——建「用量自报」任务并返回任务 id", async () => {
  writeData(NOW);
  writeUsage(45);
  writePause(false);
  const before = createCalls().length;
  const r = await req("POST", "/api/usage/nudge", { member: "worker-01" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(typeof r.json.taskId, "number");
  assert.equal(r.json.id, r.json.taskId);
  assert.equal(r.json.member, "worker-01");
  assert.equal(r.json.title, "用量自报");
  assert.equal(r.json.weekPct, 45);
  assert.equal(createCalls().length, before + 1, JSON.stringify(busCalls));
  const call = createCalls().at(-1);
  assert.equal(call.args.agent, "console");
  assert.equal(call.args.assignee, "worker-01");
  assert.equal(call.args.title, "用量自报");
  assert.match(call.args.body, /本周用量/);
  assert.match(call.args.body, /额外池/);
  assert.match(call.args.body, /重置时间/);
});

test("放行记审计：成功后 audit 有一条 usage.nudge", async () => {
  const list = await audit();
  const hits = nudgeAudits(list, "usage.nudge")
    .filter((a) => a.target === "member:worker-01");
  assert.ok(hits.length >= 1, JSON.stringify(list));
  assert.match(hits[0].detail, /用量自报任务 #\d+ 给 worker-01/);
});

test("拒绝-静默：lastSeen 超 30 分钟回 409，不建任务、不记成功审计", async () => {
  writeData(SILENT);
  writeUsage(45);
  writePause(false);
  const beforeCalls = createCalls().length;
  const beforeAudit = nudgeAudits(await audit(), "usage.nudge").length;
  const r = await req("POST", "/api/usage/nudge", { member: "worker-01" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent");
  assert.match(r.json.reason, /静默 40 分钟/);
  assert.equal(r.json.member, "worker-01");
  assert.equal(createCalls().length, beforeCalls, "拒绝时不得调 bus_create_task");
  assert.equal(nudgeAudits(await audit(), "usage.nudge").length, beforeAudit,
    "拒绝时不得记 usage.nudge 成功审计");
  const refused = nudgeAudits(await audit(), "usage.nudge-refused")
    .filter((a) => a.target === "member:worker-01");
  assert.ok(refused.length >= 1, JSON.stringify(await audit()));
  assert.match(refused[0].detail, /静默 40 分钟/);
  writeData(NOW);
});

test("拒绝-停派：停派成员回 409，不建任务、不记成功审计", async () => {
  writeData(NOW);
  writeUsage(45);
  writePause(true);
  const beforeCalls = createCalls().length;
  const beforeAudit = nudgeAudits(await audit(), "usage.nudge").length;
  const r = await req("POST", "/api/usage/nudge", { member: "worker-01" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-dispatch-paused");
  assert.match(r.json.reason, /已暂停派活/);
  assert.equal(createCalls().length, beforeCalls, "拒绝时不得调 bus_create_task");
  assert.equal(nudgeAudits(await audit(), "usage.nudge").length, beforeAudit,
    "拒绝时不得记 usage.nudge 成功审计");
  const refused = nudgeAudits(await audit(), "usage.nudge-refused")
    .filter((a) => a.target === "member:worker-01");
  assert.ok(refused.some((a) => /已暂停派活/.test(a.detail)), JSON.stringify(await audit()));
  writePause(false);
});

test("拒绝-用量 80%：恰到线回 409，不建任务、不记成功审计", async () => {
  writeData(NOW);
  writeUsage(80);
  writePause(false);
  const beforeCalls = createCalls().length;
  const beforeAudit = nudgeAudits(await audit(), "usage.nudge").length;
  const r = await req("POST", "/api/usage/nudge", { member: "worker-01" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "usage-at-limit");
  assert.match(r.json.reason, /80%/);
  assert.equal(r.json.weekPct, 80);
  assert.equal(createCalls().length, beforeCalls, "拒绝时不得调 bus_create_task");
  assert.equal(nudgeAudits(await audit(), "usage.nudge").length, beforeAudit,
    "拒绝时不得记 usage.nudge 成功审计");
});

test("拒绝-用量 95%：超线回 409，不建任务", async () => {
  writeData(NOW);
  writeUsage(95);
  writePause(false);
  const beforeCalls = createCalls().length;
  const r = await req("POST", "/api/usage/nudge", { member: "worker-01" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "usage-at-limit");
  assert.equal(r.json.weekPct, 95);
  assert.equal(createCalls().length, beforeCalls, "拒绝时不得调 bus_create_task");
});

test("放行-用量 79%：线下放行，返回 weekPct 79", async () => {
  writeData(NOW);
  writeUsage(79);
  writePause(false);
  const before = createCalls().length;
  const r = await req("POST", "/api/usage/nudge", { member: "worker-01" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.weekPct, 79);
  assert.equal(createCalls().length, before + 1);
});

test("放行-无用量记录：weekPct 为 null，仍建任务", async () => {
  writeData(NOW);
  writeUsage(null);
  writePause(false);
  const before = createCalls().length;
  const r = await req("POST", "/api/usage/nudge", { member: "worker-01" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.weekPct, null);
  assert.equal(createCalls().length, before + 1);
  writeUsage(45);
});

test("校验：缺 member 与非注册成员回 400，不建任务", async () => {
  writeData(NOW);
  writeUsage(45);
  writePause(false);
  const before = createCalls().length;
  const noMember = await req("POST", "/api/usage/nudge", {});
  assert.equal(noMember.status, 400, JSON.stringify(noMember.json));
  const unknown = await req("POST", "/api/usage/nudge", { member: "worker-99" });
  assert.equal(unknown.status, 400, JSON.stringify(unknown.json));
  assert.equal(unknown.json.error, "no member");
  assert.equal(createCalls().length, before, "校验失败不得调 bus_create_task");
});

test("中转建任务失败回 502，不记成功审计", async () => {
  writeData(NOW);
  writeUsage(45);
  writePause(false);
  const beforeAudit = nudgeAudits(await audit(), "usage.nudge").length;
  failCreate = true;
  try {
    const r = await req("POST", "/api/usage/nudge", { member: "worker-01" });
    assert.equal(r.status, 502, JSON.stringify(r.json));
    assert.equal(r.json.error, "nudge failed");
  } finally {
    failCreate = false;
  }
  assert.equal(nudgeAudits(await audit(), "usage.nudge").length, beforeAudit,
    "建任务失败不得记 usage.nudge 成功审计");
});
