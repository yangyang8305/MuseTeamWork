// test_console_member_uptime.mjs — 成员在岗统计服务端测试（任务 #284）。
// 用假中转（fake bus MCP）加临时端口跑真实 server-member-uptime.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 采样：每次 GET /api/state 把各成员 lastSeen 记一笔进 heartbeat-log.json（只追加）；
// uptime：GET /api/member 返回 uptime24h 与 uptime7d，采样窗口内 lastSeen 距
//   采样时刻 ≤10 分钟算在岗的比例，窗口内无采样返回 null。
// 覆盖：采样追加且只追加、uptime24h 计算、uptime7d 与 24h 窗口、10 分钟窗口边界、
//   缺采样返回 null、lastSeen 缺失不算在岗、24h 窗口外采样不计入 uptime24h、
//   不存在成员回 404、uptime 字段不影响其他详情字段。
// 运行：node --test tests/test_console_member_uptime.mjs
// （server-member-uptime.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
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
const MIN_MS = 60 * 1000;
const HOUR_MS = 60 * MIN_MS;
const DAY_MS = 24 * HOUR_MS;

// 假中转：只认 JSON-RPC tools/call，一律回 ok（心跳只用它）。
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify({ ok: true }) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-member-uptime-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const wsRoot = path.join(tmp, "ws");
const serverFile = path.join(tmp, "server-member-uptime.mjs");
const heartbeatLog = path.join(tmp, "heartbeat-log.json");

const T0 = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const AGENTS = [
  { name: "chovy", role: "coordinator", joinedAt: iso(T0 - 30 * DAY_MS), lastSeenAt: iso(T0) },
  { name: "worker-01", role: "worker", joinedAt: iso(T0 - 30 * DAY_MS), lastSeenAt: iso(T0 - 45 * MIN_MS) },
  { name: "worker-02", role: "worker", joinedAt: iso(T0 - 30 * DAY_MS), lastSeenAt: iso(T0) },
];

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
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
      FLEET_WS_ROOT: wsRoot,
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
function readLog() {
  try {
    return fs.readFileSync(heartbeatLog, "utf8").split("\n")
      .filter((l) => l.trim()).map((l) => JSON.parse(l));
  } catch { return []; }
}
function writeLog(samples) {
  fs.writeFileSync(heartbeatLog, samples.map((s) => JSON.stringify(s)).join("\n") + "\n");
}
// 采样记录：at 为采样时刻，lastSeenAt 为该成员当时的 lastSeen（null = 缺失）。
function sample(name, atMs, lastSeenMs) {
  return { at: iso(atMs), name, lastSeenAt: lastSeenMs == null ? null : iso(lastSeenMs) };
}
async function getMember(name) {
  const r = await req("GET", "/api/member?name=" + encodeURIComponent(name));
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: AGENTS, tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(wsRoot, { recursive: true });
  fs.copyFileSync(path.join(HERE, "..", "server-member-uptime.mjs"), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("采样追加：每次 /api/state 给每名成员记一笔", async () => {
  const r = await req("GET", "/api/state");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const lines = readLog();
  assert.equal(lines.length, 3, JSON.stringify(lines));
  assert.deepEqual(lines.map((l) => l.name).sort(), ["chovy", "worker-01", "worker-02"]);
  for (const l of lines) {
    const a = AGENTS.find((x) => x.name === l.name);
    assert.equal(l.lastSeenAt, a.lastSeenAt, JSON.stringify(l));
    assert.ok(Math.abs(Date.parse(l.at) - Date.now()) < 60 * 1000, "采样时刻应接近现在：" + JSON.stringify(l));
  }
});

test("采样只追加不覆盖：再刷一次 state，旧行不动、新行追加", async () => {
  const beforeLines = readLog();
  assert.equal(beforeLines.length, 3, "上一个用例应已留下 3 行采样");
  const r = await req("GET", "/api/state");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const afterLines = readLog();
  assert.equal(afterLines.length, 6, JSON.stringify(afterLines));
  assert.deepEqual(afterLines.slice(0, 3), beforeLines, "旧采样行应原样保留");
  assert.deepEqual(afterLines.slice(3).map((l) => l.name).sort(), ["chovy", "worker-01", "worker-02"]);
});

test("uptime24h 计算：10 采 7 在岗为 0.7", async () => {
  const samples = [];
  for (let i = 0; i < 10; i++) {
    const at = T0 - i * HOUR_MS;
    // 前 7 个在岗（距采样 5 分钟），后 3 个离线（距采样 30 分钟）
    samples.push(sample("worker-01", at, at - (i < 7 ? 5 * MIN_MS : 30 * MIN_MS)));
  }
  writeLog(samples);
  const md = await getMember("worker-01");
  assert.equal(md.uptime24h, 0.7, JSON.stringify(md));
});

test("uptime7d 与 24h 窗口：7 天窗 2/4，24 小时窗 1/2", async () => {
  writeLog([
    sample("worker-01", T0 - 1 * HOUR_MS, T0 - 1 * HOUR_MS - 5 * MIN_MS),   // 24h 内，在岗
    sample("worker-01", T0 - 2 * HOUR_MS, T0 - 2 * HOUR_MS - 30 * MIN_MS),  // 24h 内，离线
    sample("worker-01", T0 - 3 * DAY_MS, T0 - 3 * DAY_MS - 5 * MIN_MS),     // 7d 内，在岗
    sample("worker-01", T0 - 4 * DAY_MS, T0 - 4 * DAY_MS - 30 * MIN_MS),    // 7d 内，离线
    sample("worker-01", T0 - 8 * DAY_MS, T0 - 8 * DAY_MS - 5 * MIN_MS),     // 7d 外，应排除
  ]);
  const md = await getMember("worker-01");
  assert.equal(md.uptime7d, 0.5, JSON.stringify(md));
  assert.equal(md.uptime24h, 0.5, JSON.stringify(md));
});

test("10 分钟窗口边界：恰好 10 分钟算在岗，10 分 1 秒不算", async () => {
  writeLog([
    sample("worker-01", T0 - 1 * HOUR_MS, T0 - 1 * HOUR_MS - 10 * MIN_MS),
    sample("worker-01", T0 - 2 * HOUR_MS, T0 - 2 * HOUR_MS - 10 * MIN_MS - 1000),
  ]);
  const md = await getMember("worker-01");
  assert.equal(md.uptime24h, 0.5, JSON.stringify(md));
});

test("缺采样返回 null：无采样记录的成员两项都为 null", async () => {
  writeLog([sample("worker-01", T0 - 1 * HOUR_MS, T0 - 1 * HOUR_MS - 5 * MIN_MS)]);
  const md = await getMember("chovy");
  assert.equal(md.uptime24h, null, JSON.stringify(md));
  assert.equal(md.uptime7d, null, JSON.stringify(md));
});

test("lastSeen 缺失的采样不算在岗", async () => {
  writeLog([
    sample("worker-01", T0 - 1 * HOUR_MS, null),
    sample("worker-01", T0 - 2 * HOUR_MS, T0 - 2 * HOUR_MS - 5 * MIN_MS),
  ]);
  const md = await getMember("worker-01");
  assert.equal(md.uptime24h, 0.5, JSON.stringify(md));
});

test("24h 窗口外采样不计入 uptime24h：两天前的采样只算进 7d", async () => {
  writeLog([
    sample("worker-01", T0 - 2 * DAY_MS, T0 - 2 * DAY_MS - 5 * MIN_MS),
    sample("worker-01", T0 - 2 * DAY_MS - HOUR_MS, T0 - 2 * DAY_MS - HOUR_MS - 30 * MIN_MS),
  ]);
  const md = await getMember("worker-01");
  assert.equal(md.uptime24h, null, JSON.stringify(md));
  assert.equal(md.uptime7d, 0.5, JSON.stringify(md));
});

test("不存在成员回 404", async () => {
  const r = await req("GET", "/api/member?name=nobody");
  assert.equal(r.status, 404, JSON.stringify(r.json));
});

test("uptime 字段不影响其他详情字段", async () => {
  writeLog([sample("worker-01", T0 - 1 * HOUR_MS, T0 - 1 * HOUR_MS - 5 * MIN_MS)]);
  const md = await getMember("worker-01");
  assert.equal(md.member.name, "worker-01", JSON.stringify(md));
  assert.equal(md.member.lastSeenAt, AGENTS[1].lastSeenAt, JSON.stringify(md));
  assert.ok(md.tasks && typeof md.tasks === "object", JSON.stringify(md));
  assert.ok(md.usage && typeof md.usage === "object", JSON.stringify(md));
  assert.ok(md.browser && typeof md.browser === "object", JSON.stringify(md));
  assert.equal(md.uptime24h, 1, JSON.stringify(md));
});
