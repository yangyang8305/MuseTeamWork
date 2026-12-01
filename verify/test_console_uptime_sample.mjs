// test_console_uptime_sample.mjs — 在岗统计服务端定时采样单体测试（任务 #318）。
// 服务端：把 server-uptime-sample.mjs 拷进临时目录后 import（只导出函数，
//   不起服务、不发心跳、不起定时器），用假中转数据文件与可控时间测
//   sampleUptime / memberUptime；再另起一个真实服务进程（4 分钟节拍缩
//   为 1 秒），断言无 /api/state 调用也有新采样写入、/api/member 的
//   uptime 与手工算一致。
// 运行：node --test tests/test_console_uptime_sample.mjs
// （server-uptime-sample.mjs 在上一级目录；不碰任何令牌，不联网，
//   不动现网文件）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const DAY = 24 * 3600 * 1000;
const T0 = Date.parse("2026-12-01T10:00:00.000Z"); // 可控基准时刻
const iso = (ms) => new Date(ms).toISOString();
const PRESENT_MS = 10 * 60 * 1000;

// ---------- 临时目录 A：import 测试（假数据 + 可控时间） ----------
const tmpA = fs.mkdtempSync(path.join(os.tmpdir(), "task-uptime-sample-a-"));
const dataFileA = path.join(tmpA, "ghostbus-data.json");
const logFileA = path.join(tmpA, "heartbeat-log.json");
const serverFileA = path.join(tmpA, "server-uptime-sample.mjs");
const agentsA = [
  { name: "alice", role: "worker", joinedAt: iso(T0 - 30 * DAY), lastSeenAt: iso(T0 - 2 * 60 * 1000) },
  { name: "bob", role: "worker", joinedAt: iso(T0 - 30 * DAY), lastSeenAt: iso(T0 - 30 * 60 * 1000) },
  { name: "carol", role: "worker", joinedAt: iso(T0 - 30 * DAY), lastSeenAt: iso(T0 - 1 * 60 * 1000), archived: true },
];
fs.writeFileSync(dataFileA, JSON.stringify(
  { seq: 0, agents: agentsA, tasks: [], messages: [], events: [], files: {} }));
fs.copyFileSync(path.join(HERE, "..", "server-uptime-sample.mjs"), serverFileA);
process.env.GHOSTBUS_DATA = dataFileA;
const srv = await import(pathToFileURL(serverFileA).href);

const readLogA = () => fs.existsSync(logFileA)
  ? fs.readFileSync(logFileA, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l))
  : [];
const resetLogA = (lines = []) => fs.writeFileSync(logFileA,
  lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n")
  + (lines.length ? "\n" : ""));

// ---------- 临时目录 B：真实服务进程（节拍缩为 1 秒） ----------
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
const tmpB = fs.mkdtempSync(path.join(os.tmpdir(), "task-uptime-sample-b-"));
const dataFileB = path.join(tmpB, "ghostbus-data.json");
const logFileB = path.join(tmpB, "heartbeat-log.json");
const serverFileB = path.join(tmpB, "server-uptime-sample.mjs");
let child = null;
let childLog = "";
const nowB = Date.now(); // 写假数据时的真实时刻，采样 at 与之相差秒级
const agentsB = [
  { name: "alice", role: "worker", joinedAt: iso(nowB - 30 * DAY), lastSeenAt: iso(nowB - 2 * 60 * 1000) },
  { name: "bob", role: "worker", joinedAt: iso(nowB - 30 * DAY), lastSeenAt: iso(nowB - 30 * 60 * 1000) },
];
const readLogB = () => fs.existsSync(logFileB)
  ? fs.readFileSync(logFileB, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l))
  : [];

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFileB, JSON.stringify(
    { seq: 0, agents: agentsB, tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmpB, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmpB, "console-agent-token.txt"), "fake-console-token");
  fs.copyFileSync(path.join(HERE, "..", "server-uptime-sample.mjs"), serverFileB);
  child = spawn(process.execPath, [serverFileB], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFileB,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmpB, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmpB, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmpB, "console-agent-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "1000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
});

after(async () => {
  if (child) { child.kill("SIGTERM"); await new Promise((r) => setTimeout(r, 500)); child = null; }
  bus.close();
  fs.rmSync(tmpA, { recursive: true, force: true });
  fs.rmSync(tmpB, { recursive: true, force: true });
});

// ---------- import 测试：采样写入 ----------
test("采样：可控时刻给每位成员各记一行，格式与 /api/state 采样一致", () => {
  resetLogA();
  const r = srv.sampleUptime(agentsA.slice(0, 2), T0);
  assert.deepEqual(r, { ok: true, sampled: 2 });
  const lines = readLogA();
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0], { at: iso(T0), name: "alice", lastSeenAt: iso(T0 - 2 * 60 * 1000) });
  assert.deepEqual(lines[1], { at: iso(T0), name: "bob", lastSeenAt: iso(T0 - 30 * 60 * 1000) });
});

test("采样：缺 lastSeenAt 的成员记 null", () => {
  resetLogA();
  const r = srv.sampleUptime([{ name: "dave", role: "worker" }], T0);
  assert.deepEqual(r, { ok: true, sampled: 1 });
  assert.deepEqual(readLogA(), [{ at: iso(T0), name: "dave", lastSeenAt: null }]);
});

test("采样：无参读假中转数据文件，归档成员不采样", () => {
  resetLogA();
  const r = srv.sampleUptime();
  assert.deepEqual(r, { ok: true, sampled: 2 });
  const names = readLogA().map((l) => l.name).sort();
  assert.deepEqual(names, ["alice", "bob"]);
});

test("采样：空成员列表不写文件、不抛错", () => {
  fs.rmSync(logFileA, { force: true });
  const r = srv.sampleUptime([], T0);
  assert.deepEqual(r, { ok: true, sampled: 0 });
  assert.equal(fs.existsSync(logFileA), false);
});

test("采样：只追加不覆盖，旧行原样保留", () => {
  resetLogA([{ at: iso(T0 - DAY), name: "alice", lastSeenAt: iso(T0 - DAY) }]);
  srv.sampleUptime(agentsA.slice(0, 1), T0);
  const lines = readLogA();
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0], { at: iso(T0 - DAY), name: "alice", lastSeenAt: iso(T0 - DAY) });
  assert.equal(lines[1].at, iso(T0));
});

// ---------- import 测试：uptime 计算 ----------
test("uptime：手工算 3/4 在岗得 0.75，全在岗得 1", () => {
  resetLogA([
    { at: iso(T0), name: "alice", lastSeenAt: iso(T0 - 2 * 60 * 1000) },
    { at: iso(T0), name: "alice", lastSeenAt: iso(T0 - 5 * 60 * 1000) },
    { at: iso(T0), name: "alice", lastSeenAt: iso(T0 - 9 * 60 * 1000) },
    { at: iso(T0), name: "alice", lastSeenAt: iso(T0 - 30 * 60 * 1000) },
    { at: iso(T0), name: "bob", lastSeenAt: iso(T0 - 1 * 60 * 1000) },
  ]);
  assert.equal(srv.memberUptime("alice", DAY, T0), 0.75);
  assert.equal(srv.memberUptime("bob", DAY, T0), 1);
});

test("uptime：窗口外采样不计，窗口内无采样返回 null；正好 10 分钟边界算在岗", () => {
  resetLogA([
    { at: iso(T0 - DAY - 60 * 1000), name: "alice", lastSeenAt: iso(T0 - DAY - 60 * 1000) },
    { at: iso(T0), name: "alice", lastSeenAt: iso(T0 - PRESENT_MS) },
  ]);
  assert.equal(srv.memberUptime("alice", DAY, T0), 1);
  assert.equal(srv.memberUptime("alice", 60 * 1000, T0), 1);
  assert.equal(srv.memberUptime("nobody", DAY, T0), null);
  resetLogA([{ at: iso(T0 - 2 * DAY), name: "alice", lastSeenAt: iso(T0 - 2 * DAY) }]);
  assert.equal(srv.memberUptime("alice", DAY, T0), null);
});

test("uptime：解析失败的行跳过；lastSeenAt 缺失/非法按不在岗计入分母", () => {
  resetLogA([
    "{not json",
    { at: iso(T0), name: "alice", lastSeenAt: null },
    { at: iso(T0), name: "alice", lastSeenAt: iso(T0 - 2 * 60 * 1000) },
    { at: iso(T0), name: "alice", lastSeenAt: "garbage" },
  ]);
  // 解析失败的 1 行不计；其余 3 行已解析，1 行在岗 → 1/3。
  assert.equal(srv.memberUptime("alice", DAY, T0), 1 / 3);
});

// ---------- 真实服务进程：验收标准 ----------
test("验收：定时器节拍内无 /api/state 调用也有新采样写入", async () => {
  // 本测试全程不调 /api/state；只等节拍（1 秒）写日志。
  let lines = [];
  for (let i = 0; i < 50; i++) {
    lines = readLogB();
    if (lines.filter((l) => l.name === "alice").length >= 2
      && lines.filter((l) => l.name === "bob").length >= 2) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(lines.length >= 4, `应至少各采 2 笔，实际 ${lines.length} 行：` + JSON.stringify(lines));
  for (const l of lines) {
    assert.equal(typeof l.at, "string");
    assert.ok(["alice", "bob"].includes(l.name));
    assert.equal(typeof l.lastSeenAt, "string");
  }
  const aliceLast = agentsB[0].lastSeenAt;
  assert.ok(lines.filter((l) => l.name === "alice").every((l) => l.lastSeenAt === aliceLast));
});

test("验收：/api/member 的 uptime 与手工算一致，字段形状不变", async () => {
  const hand = (name) => {
    const samples = readLogB().filter((s) => s.name === name
      && Date.parse(s.at || 0) >= Date.now() - DAY);
    if (!samples.length) return null;
    const present = samples.filter((s) => {
      const at = Date.parse(s.at || 0);
      const last = s.lastSeenAt ? Date.parse(s.lastSeenAt) : NaN;
      return Number.isFinite(at) && Number.isFinite(last) && at - last <= PRESENT_MS;
    }).length;
    return present / samples.length;
  };
  for (const name of ["alice", "bob"]) {
    const r = await fetch(BASE + "/api/member?name=" + name);
    assert.equal(r.status, 200, `/${name}: ${r.status}`);
    const j = await r.json();
    assert.equal(j.member.name, name);
    assert.equal(typeof j.uptime24h, "number", JSON.stringify(j));
    assert.equal(typeof j.uptime7d, "number", JSON.stringify(j));
    assert.equal(j.uptime24h, hand(name), `${name} uptime24h 应与手工算一致`);
    assert.equal(j.uptime7d, hand(name), `${name} uptime7d 应与手工算一致`);
  }
  assert.equal(hand("alice"), 1, "alice 的 lastSeen 距采样时刻 2 分钟，应全在岗");
  assert.equal(hand("bob"), 0, "bob 的 lastSeen 距采样时刻 30 分钟，应全不在岗");
  const r404 = await fetch(BASE + "/api/member?name=nobody");
  assert.equal(r404.status, 404);
});
