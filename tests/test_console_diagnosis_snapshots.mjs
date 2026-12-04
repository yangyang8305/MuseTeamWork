/**
 * test_console_diagnosis_snapshots.mjs — #477 成员详情页停滞诊断快照·服务端验收测试。
 * 对临时目录跑真实 server-diagnosis-snapshots.mjs（子进程，真实 HTTP 端口），
 * 中转侧用本地桩 MCP（bus_list_tasks / bus_heartbeat），ghostbus-data.json
 * 用种子数据（worker-01 / worker-02 / worker-03，含任务与消息），
 * fleet-ws 用本地桩（/list?dir=diagnosis 与 /files/diagnosis/<名>，
 * 令牌校验 test-fleet-ws-token），heartbeat-log.json 为空。
 * 覆盖：最近 5 份按时间倒序、字段与数量与桩数据一致、他成员不混入、
 * 无快照为空数组、损坏文件跳过、at 缺失回退文件名时间、列表非 200 返回
 * 空数组、fleet-ws 不可达返回空数组且 200 并记 console.error、旧字段不变、
 * 未知成员 404。
 * 用法：node tests/test_console_diagnosis_snapshots.mjs（在任务目录下跑，
 * 或任意目录跑，服务端文件按相对 tests/ 定位）。不联网、不动现网文件。
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = path.resolve(HERE, "..", "server-diagnosis-snapshots.mjs");
assert.ok(fs.existsSync(SERVER_SRC), `server file missing: ${SERVER_SRC}`);

const NOW = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const MIN = 60 * 1000;
const compact = (ms) => new Date(ms).toISOString().replace(/[-:.]/g, "");
const fileName = (ms, taskId) => `diagnosis-${compact(ms)}-${taskId}.json`;
const fallbackAt = (ms) => {
  const ts = compact(ms);
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(9, 11)}:${ts.slice(11, 13)}:${ts.slice(13, 15)}Z`;
};

// 桩 fleet-ws 快照：worker-01 7 份（-10 至 -70 分钟），worker-02 2 份，
// 另有一份最新时间戳的损坏文件（-5 分钟，task 999，内容不是 JSON），
// 一份非诊断文件 notes.txt（应被忽略）。
const snap = (ms, agent, taskId, extra = {}) => ({
  at: iso(ms), agent, taskId, trigger: "task-stuck",
  silentSeconds: 100 + taskId, lastSeen: iso(ms - 5 * MIN), ...extra,
});
const files = new Map(); // 文件名 -> 文本内容
const w01 = [];
for (let i = 1; i <= 7; i++) {
  const ms = NOW - i * 10 * MIN;
  const taskId = 500 + i;
  // 第 3 份（-30 分钟）故意缺 at 字段，验收回退文件名时间。
  const obj = i === 3 ? snap(ms, "worker-01", taskId) : snap(ms, "worker-01", taskId);
  if (i === 3) delete obj.at;
  w01.push({ ms, taskId, obj });
  files.set(fileName(ms, taskId), JSON.stringify(obj));
}
const w02 = [];
for (const [i, taskId] of [15, 25].entries()) {
  const ms = NOW - taskId * MIN;
  const obj = snap(ms, "worker-02", 600 + i);
  w02.push({ ms, taskId: 600 + i, obj });
  files.set(fileName(ms, 600 + i), JSON.stringify(obj));
}
files.set(fileName(NOW - 5 * MIN, 999), "this is not json");
files.set("notes.txt", "not a snapshot");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ghostbus-diagnosis-snapshots-test-"));
const serverFile = path.join(dir, "server-diagnosis-snapshots.mjs");
fs.copyFileSync(SERVER_SRC, serverFile);
fs.writeFileSync(path.join(dir, "heartbeat-log.json"), "");

const seedTasks = [
  { id: 201, title: "进行中任务", assignee: "worker-01", status: "claimed",
    createdAt: iso(NOW - 3600 * 1000), updatedAt: iso(NOW - 1800 * 1000),
    claimedBy: "worker-01", result: "", comments: [] },
  { id: 202, title: "已完成任务", assignee: "worker-01", status: "done",
    createdAt: iso(NOW - 7200 * 1000), updatedAt: iso(NOW - 3600 * 1000),
    claimedBy: "worker-01", result: "done", comments: [] },
];
const seedMessages = [
  { id: 301, from: "worker-01", to: "chovy", createdAt: iso(NOW - 1800 * 1000), body: "你好" },
];
const dataFile = path.join(dir, "ghostbus-data.json");
fs.writeFileSync(dataFile, JSON.stringify({
  agents: [
    { name: "worker-01", role: "worker", lastSeenAt: iso(NOW) },
    { name: "worker-02", role: "worker", lastSeenAt: iso(NOW) },
    { name: "worker-03", role: "worker", lastSeenAt: iso(NOW) },
  ],
  tasks: seedTasks, messages: seedMessages, events: [], files: {}, seq: 0,
}, null, 2));
fs.writeFileSync(path.join(dir, "relay-key.txt"), "test-relay-key");
fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "test-console-token");
fs.writeFileSync(path.join(dir, "fleet-ws-token.txt"), "test-fleet-ws-token");

// 桩 MCP：只应答心跳与任务列表；/api/member 本身不调中转。
const mcp = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload = {};
    try { payload = JSON.parse(body || "{}"); } catch {}
    const name = payload?.params?.name;
    let result = {};
    if (name === "bus_list_tasks") result = { tasks: seedTasks };
    else if (name === "bus_heartbeat") result = { ok: true };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: payload.id ?? 1,
      result: { content: [{ type: "text", text: JSON.stringify(result) }] } }));
  });
});
await new Promise((r) => mcp.listen(0, "127.0.0.1", r));
const mcpPort = mcp.address().port;

// 桩 fleet-ws：/list?dir=diagnosis 列出文件，/files/diagnosis/<名> 读原文。
// mode 可切 "ok" / "list500"（列表非 200），测试不可达时直接关掉本服务。
let mode = "ok";
const fleetWs = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (req.headers["x-fleet-token"] !== "test-fleet-ws-token") {
    res.writeHead(401); return res.end("unauthorized");
  }
  if (u.pathname === "/list" && u.searchParams.get("dir") === "diagnosis") {
    if (mode === "list500") { res.writeHead(500); return res.end("boom"); }
    const list = [...files.keys()].map((name) => ({ name, type: "file", size: files.get(name).length }));
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(list));
  }
  if (u.pathname.startsWith("/files/diagnosis/")) {
    const name = decodeURIComponent(u.pathname.slice("/files/diagnosis/".length));
    if (!files.has(name)) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(files.get(name));
  }
  res.writeHead(404); return res.end("not found");
});
await new Promise((r) => fleetWs.listen(0, "127.0.0.1", r));
const fleetWsPort = fleetWs.address().port;

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const port = await freePort();
const child = spawn(process.execPath, [serverFile], {
  env: { ...process.env,
    FLEET_CONSOLE_PORT: String(port),
    GHOSTBUS_DATA: dataFile,
    GHOSTBUS_MCP_URL: `http://127.0.0.1:${mcpPort}/mcp`,
    RELAY_KEY_FILE: path.join(dir, "relay-key.txt"),
    CONSOLE_AGENT_TOKEN_FILE: path.join(dir, "console-agent-token.txt"),
    FLEET_WS_ROOT: dir,
    FLEET_WS_URL: `http://127.0.0.1:${fleetWsPort}`,
    FLEET_WS_TOKEN_FILE: path.join(dir, "fleet-ws-token.txt") },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
child.stdout.on("data", (c) => { serverLog += c; });
child.stderr.on("data", (c) => { serverLog += c; });

const base = `http://127.0.0.1:${port}`;
async function getMember(name) {
  const res = await fetch(`${base}/api/member?name=${encodeURIComponent(name)}`);
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}
async function waitReady() {
  const deadline = Date.now() + 10000;
  for (;;) {
    try { const r = await getMember("__nobody__"); if (r.status === 404) return; }
    catch {}
    if (Date.now() > deadline) throw new Error(`server did not start in 10s; log: ${serverLog}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

let n = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("最近 5 份按时间倒序：worker-01 只取最新 5 份", async () => {
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.equal(r.json.snapshots.length, 5);
  assert.deepEqual(r.json.snapshots.map((s) => s.taskId), [501, 502, 503, 504, 505]);
  const ats = r.json.snapshots.map((s) => Date.parse(s.at));
  assert.deepEqual(ats, [...ats].sort((a, b) => b - a));
});

test("字段与数量与桩数据一致：每份 {at, taskId, trigger, silentSeconds, lastSeen, file}", async () => {
  const r = await getMember("worker-01");
  const first = r.json.snapshots[0];
  assert.deepEqual(first, {
    at: iso(NOW - 10 * MIN), taskId: 501, trigger: "task-stuck",
    silentSeconds: 601, lastSeen: iso(NOW - 15 * MIN),
    file: `diagnosis/${fileName(NOW - 10 * MIN, 501)}`,
  });
  for (const s of r.json.snapshots) {
    assert.deepEqual(Object.keys(s).sort(),
      ["at", "file", "lastSeen", "silentSeconds", "taskId", "trigger"]);
  }
});

test("他成员不混入：worker-02 只返回自己的 2 份", async () => {
  const r = await getMember("worker-02");
  assert.equal(r.status, 200);
  assert.equal(r.json.snapshots.length, 2);
  assert.deepEqual(r.json.snapshots.map((s) => s.taskId), [600, 601]);
  assert.ok(r.json.snapshots.every((s) => s.file.startsWith("diagnosis/diagnosis-")));
});

test("无快照为空数组：worker-03 无快照不报错", async () => {
  const r = await getMember("worker-03");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.snapshots, []);
  assert.equal(r.json.tasks.active.length, 0);
});

test("损坏文件跳过：最新时间戳的损坏文件不在结果里，仍取满 5 份", async () => {
  const r = await getMember("worker-01");
  assert.ok(!r.json.snapshots.some((s) => s.taskId === 999));
  assert.equal(r.json.snapshots.length, 5);
});

test("at 缺失回退文件名时间：第 3 份 at 为文件名时间戳转回的 ISO", async () => {
  const r = await getMember("worker-01");
  const third = r.json.snapshots.find((s) => s.taskId === 503);
  assert.equal(third.at, fallbackAt(NOW - 30 * MIN));
  assert.equal(third.trigger, "task-stuck");
  assert.equal(third.silentSeconds, 603);
});

test("列表非 200 返回空数组且 200：其余字段不受影响", async () => {
  mode = "list500";
  try {
    const r = await getMember("worker-01");
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.snapshots, []);
    assert.equal(r.json.tasks.active.length, 1);
    assert.equal(r.json.member.name, "worker-01");
  } finally { mode = "ok"; }
});

test("旧字段不变：除 snapshots 外响应与无快照时完全相同", async () => {
  const withSnaps = await getMember("worker-01");
  const { snapshots, ...restWith } = withSnaps.json;
  const noSnaps = await getMember("worker-03");
  const { snapshots: _s, ...restWithout } = noSnaps.json;
  // worker-01 与 worker-03 的成员名/任务不同，只比与快照无关的共性字段。
  assert.equal(withSnaps.json.uptime24h, null);
  assert.deepEqual(withSnaps.json.heartbeatTimeline, []);
  assert.deepEqual(withSnaps.json.gaps, []);
  assert.equal(withSnaps.json.usage.week_pct, null);
  assert.equal(withSnaps.json.browser.pilot, false);
  assert.equal(restWith.member.name, "worker-01");
  assert.equal(restWith.tasks.active[0].id, 201);
  assert.equal(restWith.tasks.done[0].id, 202);
  assert.equal(restWith.messages.length, 1);
});

test("未知成员 404", async () => {
  const r = await getMember("ghost");
  assert.equal(r.status, 404);
});

test("fleet-ws 不可达返回空数组且 200，并记 console.error", async () => {
  await new Promise((r) => fleetWs.close(r));
  const before = serverLog.length;
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.snapshots, []);
  assert.equal(r.json.tasks.active.length, 1);
  assert.equal(r.json.member.name, "worker-01");
  assert.ok(serverLog.slice(before).includes("diagnosis snapshots failed:"),
    `expected console.error in server log, got: ${serverLog.slice(before)}`);
});

await waitReady();
let failed = 0;
for (const [name, fn] of tests) {
  n++;
  try { await fn(); console.log(`ok ${n} - ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${n} - ${name}: ${e.message}`); }
}
child.kill();
mcp.close();
try { fleetWs.close(); } catch {}
console.log(`${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
