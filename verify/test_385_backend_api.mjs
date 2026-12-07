// test_385_backend_api.mjs — 任务 #385「v36 代码审查加全套测试」后端交互测试（第 4 层）。
//
// 测什么：用假中转（fake bus MCP 服务）+ 假 fleet-ws + 临时目录启动真实
// server.mjs，发真实 HTTP 请求断言：主要接口的状态码、错误路径
// （404/400/409/405 语义上的 404/500/502）、参数校验（缺参、错类型、
// 非法 id、越界分页）、方法不匹配、未知路由。只测 server.mjs.dec 里
// 实际存在的路由（路由清单见文件末尾注释）。
//
// 运行（在 task-385 目录下）：
//   node --test tests/test_385_backend_api.mjs
// 依赖：基线 server.mjs.dec 与 console-v36.html.dec——优先读本文件同目录
//   下的同名文件，若不存在则读 ../baseline/ 下的；两个位置都找不到时报错
//   并写明缺哪个文件（见 resolveBaseline）。不联网，不调真实 bus，不改
//   现网文件；假中转与假 fleet-ws 只监听 127.0.0.1 临时端口，用完关闭。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
function resolveBaseline(name) {
  const sameDir = path.join(HERE, name);
  if (fs.existsSync(sameDir)) return sameDir;
  const baseline = path.join(HERE, "..", "baseline", name);
  if (fs.existsSync(baseline)) return baseline;
  throw new Error(
    `找不到基线 ${name}：已尝试 ${sameDir} 与 ${baseline}` +
    "（测试文件应与基线文件同目录，或放在其 ../baseline/ 下）");
}
const SERVER_FILE = resolveBaseline("server.mjs.dec");
const UI_FILE = resolveBaseline("console-v36.html.dec");

// ---------- 固定装置（相对时间，跑在任何一天都成立） ----------
const NOW = Date.now();
const iso = (msAgo) => new Date(NOW - msAgo).toISOString();
const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const DATA = {
  seq: 12,
  workspace: "fleet-workspace",
  agents: [
    { name: "chovy", role: "coordinator", joinedAt: iso(3 * DAY), lastSeenAt: iso(30 * 1000) },
    { name: "worker-01", role: "worker", joinedAt: iso(3 * DAY), lastSeenAt: iso(30 * 1000) },
    { name: "worker-02", role: "worker", joinedAt: iso(3 * DAY), lastSeenAt: iso(30 * 1000) },
    { name: "worker-03", role: "worker", joinedAt: iso(3 * DAY), lastSeenAt: iso(45 * MIN) }, // 静默 45 分钟
    { name: "console", role: "console", joinedAt: iso(3 * DAY), lastSeenAt: iso(30 * 1000) },
  ],
  tasks: [
    { id: 1, title: "静默成员的排队任务", body: "等改派", assignee: "worker-03", claimedBy: null,
      status: "queued", createdAt: iso(20 * MIN), updatedAt: iso(20 * MIN) },
    { id: 2, title: "projA 相关任务", body: "正文提到 projA", assignee: "worker-01", claimedBy: null,
      status: "queued", createdAt: iso(5 * MIN), updatedAt: iso(5 * MIN),
      comments: [{ by: "chovy", body: "改派：早先一次改派", at: iso(10 * MIN) }] },
    { id: 3, title: "领取后卡住的任务", body: "卡住正文", assignee: "worker-01", claimedBy: "worker-01",
      status: "claimed", createdAt: iso(2 * HOUR), updatedAt: iso(40 * MIN) },
    { id: 4, title: "本周完成的任务", body: "完成正文", assignee: "worker-01", claimedBy: "worker-01",
      status: "done", createdAt: iso(3 * HOUR), updatedAt: iso(1 * HOUR), result: "done ok" },
    { id: 5, title: "上周完成的任务", body: "旧正文", assignee: "worker-02", claimedBy: "worker-02",
      status: "done", createdAt: iso(9 * DAY), updatedAt: iso(8 * DAY), result: "old ok" },
    { id: 6, title: "本周取消的任务", body: "取消正文", assignee: "worker-02", claimedBy: null,
      status: "cancelled", createdAt: iso(2 * HOUR), updatedAt: iso(30 * MIN) },
  ],
  messages: [
    { id: 1, from: "worker-01", to: "chovy", createdAt: iso(10 * MIN), body: "urgent body projA", urgency: "urgent" },
    { id: 2, from: "chovy", to: "worker-01", createdAt: iso(20 * MIN), body: "normal hello" },
    { id: 3, from: "worker-02", to: "worker-01", createdAt: iso(30 * MIN), body: "another normal" },
  ],
  events: [
    { seq: 1, at: iso(40 * MIN), actor: "worker-01", type: "task.claim", summary: "task #3 claimed by worker-01" },
    { seq: 2, at: iso(2 * HOUR), actor: "worker-01", type: "task.claim", summary: "task #4 claimed by worker-01" },
    { seq: 3, at: iso(9 * DAY), actor: "worker-02", type: "task.claim", summary: "task #5 claimed by worker-02" },
  ],
  files: { "notes.txt": { bytes: 12, updatedBy: "worker-01", updatedAt: iso(1 * HOUR) } },
};
const USAGE = {
  alert_at_pct: 80,
  members: [
    { name: "worker-01", week_pct: 45, extra: 0, reset: "2026-12-06T23:09:00.000Z", asof: "2026-12-02T10:00:00.000Z" },
    { name: "worker-02", week_pct: 75, extra: 5, reset: "2026-12-06T23:09:00.000Z", asof: "2026-12-02T10:00:00.000Z" },
  ],
  history: [
    { member: "worker-01", asof: "2026-12-01T10:00:00.000Z", week_pct: 40 },
    { member: "worker-02", asof: "2026-12-01T10:00:00.000Z", week_pct: 70 },
  ],
};

// ---------- 假中转（fake bus MCP） ----------
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const WS_PORT = 23000 + Math.floor(Math.random() * 9999);
const busCalls = [];
let nextTaskId = 100;
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    // 定向失败：标题为 FAIL-TRIGGER 的建任务、留言含 FAIL-COMMENT 的改派
    // 返回 isError，让 server.mjs 的 busCall 抛错，从而走 502 分支。
    let result;
    if (name === "bus_create_task" && args.title === "FAIL-TRIGGER") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
        result: { isError: true, content: [{ text: "bus boom" }] } }));
    }
    if (name === "bus_comment_task" && typeof args.body === "string" && args.body.includes("FAIL-COMMENT")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
        result: { isError: true, content: [{ text: "comment boom" }] } }));
    }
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

// ---------- 假 fleet-ws（内存存文件；boom 名字/路径直接断开连接，触发 502） ----------
const wsStore = new Map(); // name -> Buffer
const fleetWs = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (req.method === "PUT" && url.pathname.startsWith("/files/")) {
    const name = decodeURIComponent(url.pathname.slice("/files/".length));
    if (name === "boom.bin") { req.socket.destroy(); return; } // 模拟 fleet-ws 不可达
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      wsStore.set(name, Buffer.concat(chunks));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, name }));
    });
    return;
  }
  if (req.method === "GET" && url.pathname === "/versions") {
    const p = url.searchParams.get("path") || "";
    if (p === "boom") { req.socket.destroy(); return; }
    if (p === "projA") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify([{ name: "v1", size: 15, at: "2026-12-02T00:00:00.000Z" }]));
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "no versions" }));
  }
  if (req.method === "GET" && url.pathname === "/version") {
    const p = url.searchParams.get("path") || "";
    const n = url.searchParams.get("name") || "";
    if (p === "projA" && n === "v1") {
      res.writeHead(200, { "Content-Type": "application/octet-stream" });
      return res.end(Buffer.from("version-content"));
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "no version" }));
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "no route" }));
});

// ---------- 启动真实 server ----------
let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-385-api-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = {};
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, headers: r.headers };
}
async function reqRaw(method, p, rawBody) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: rawBody,
  });
  return { status: r.status, text: await r.text() };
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
async function auditList() {
  const r = await req("GET", "/api/audit");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(Array.isArray(r.json.audit));
  return r.json.audit;
}
const auditCount = async (action) =>
  (await auditList()).filter((e) => e.action === action).length;

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  await new Promise((resolve) => fleetWs.listen(WS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify(DATA));
  fs.writeFileSync(path.join(tmp, "usage.json"), JSON.stringify(USAGE));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.writeFileSync(path.join(tmp, "fleet-ws-token.txt"), "fake-fleet-ws-token");
  // 工作区装置：projA 4 文件（200 字节）、projB 1 文件（200 字节）、根文件 10 字节
  const ws = path.join(tmp, "ws");
  fs.mkdirSync(path.join(ws, "projA", "sub"), { recursive: true });
  fs.mkdirSync(path.join(ws, "projB"), { recursive: true });
  fs.writeFileSync(path.join(ws, "projA", "a.png"), Buffer.alloc(100));
  fs.writeFileSync(path.join(ws, "projA", "sub", "doc.md"), Buffer.alloc(50));
  const oldF = path.join(ws, "projA", "old.txt");
  fs.writeFileSync(oldF, Buffer.alloc(30));
  const fortyDaysAgo = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
  fs.utimesSync(oldF, fortyDaysAgo, fortyDaysAgo);
  fs.writeFileSync(path.join(ws, "projA", "new.txt"), "new-content-12345678"); // 20 字节
  fs.writeFileSync(path.join(ws, "projB", "vid.mp4"), Buffer.alloc(200));
  fs.writeFileSync(path.join(ws, "root.txt"), Buffer.alloc(10));
  fs.copyFileSync(SERVER_FILE, path.join(tmp, "server.mjs"));
  fs.copyFileSync(UI_FILE, path.join(tmp, "console.html"));
  child = spawn(process.execPath, [path.join(tmp, "server.mjs")], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: ws,
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_TOKEN_FILE: path.join(tmp, "fleet-ws-token.txt"),
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}`,
      AUTO_REASSIGN_INTERVAL_MS: "3600000" }, // 关掉 4 分钟定时自动改派，测试手动触发
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fleetWs.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ---------- C1-C2. 总览 ----------
test("C1 /api/state：计数、在岗标志、消息排序、用量与工作区根目录", async () => {
  const r = await req("GET", "/api/state");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.counts, { queued: 2, claimed: 1, done: 2, cancelled: 1, total: 6 });
  assert.equal(r.json.seq, 12);
  assert.equal(r.json.agents.length, 5);
  const w1 = r.json.agents.find((a) => a.name === "worker-01");
  assert.equal(w1.present, true);
  assert.equal(w1.online, true);
  assert.deepEqual(w1.currentTasks.map((t) => t.id), [3]); // 已领取的任务 #3
  const w3 = r.json.agents.find((a) => a.name === "worker-03");
  assert.equal(w3.present, false);
  assert.equal(w3.online, false);
  assert.deepEqual(w3.currentTasks, []);
  assert.equal(r.json.messages[0].urgency, "urgent"); // urgent 在前
  assert.equal(r.json.messages.length, 3);
  assert.equal(r.json.done[0].id, 4); // 最近完成的在前
  assert.equal(r.json.done[0].review, "pending");
  assert.equal(r.json.usage.members.length, 2);
  assert.ok(r.json.wsRoot.some((i) => i.name === "projA" && i.type === "dir"));
  assert.ok(r.json.relayFiles.some((f) => f.name === "notes.txt" && f.bytes === 12));
});

test("C2 /api/state?urgency=urgent：只留 urgent 消息", async () => {
  const r = await req("GET", "/api/state?urgency=urgent");
  assert.equal(r.status, 200);
  assert.equal(r.json.messages.length, 1);
  assert.equal(r.json.messages[0].urgency, "urgent");
  const all = await req("GET", "/api/state?urgency=bogus");
  assert.equal(all.json.messages.length, 3); // 非 urgent 值不过滤
});

// ---------- C3. 成员详情 ----------
test("C3 /api/member：详情字段齐全；在岗者 uptime 为 1、静默者为 0；未知/缺名 404", async () => {
  const r = await req("GET", "/api/member?name=worker-01");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.member.name, "worker-01");
  assert.equal(r.json.member.displayName, "worker-01"); // 未设档案显示系统名
  assert.equal(r.json.member.position, null);
  assert.equal(r.json.uptime24h, 1); // /api/state 已采样，在岗
  assert.equal(r.json.uptime7d, 1);
  assert.equal(r.json.tasks.active.length, 2); // #2 排队 + #3 已领取
  assert.equal(r.json.tasks.done.length, 1); // #4
  assert.equal(r.json.usage.week_pct, 45);
  assert.equal(r.json.browser.pilot, false);
  assert.equal(r.json.browser.note, "未试点");
  const w3 = await req("GET", "/api/member?name=worker-03");
  assert.equal(w3.json.uptime24h, 0); // 静默 45 分钟，采样全缺席
  assert.equal(w3.json.usage.week_pct, null); // usage.json 无此成员
  assert.equal((await req("GET", "/api/member?name=ghost")).status, 404);
  assert.equal((await req("GET", "/api/member")).status, 404);
});

// ---------- C4-C5. 任务时间线与搜索 ----------
test("C4 /api/task：时间线含领取耗时；未知/非法/缺 id 均 404", async () => {
  const r = await req("GET", "/api/task?id=4");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.id, 4);
  assert.equal(r.json.status, "done");
  assert.equal(r.json.claimedAt, iso(2 * HOUR)); // 取 task.claim 事件
  assert.equal(r.json.claimSecs, 3600); // 领取 - 创建 = 3h - 2h
  assert.equal(r.json.workSecs, 3600); // 完成 - 领取 = 2h - 1h
  assert.equal(r.json.completedAt, iso(1 * HOUR));
  assert.equal((await req("GET", "/api/task?id=999")).status, 404);
  assert.equal((await req("GET", "/api/task?id=abc")).status, 404);
  assert.equal((await req("GET", "/api/task")).status, 404);
});

test("C5 /api/tasks：agent 精确匹配，q 大小写不敏感搜标题正文，都不给返回全部", async () => {
  const all = await req("GET", "/api/tasks");
  assert.equal(all.status, 200);
  assert.equal(all.json.length, 6);
  assert.deepEqual((await req("GET", "/api/tasks?agent=worker-01")).json.map((t) => t.id), [2, 3, 4]);
  assert.deepEqual((await req("GET", "/api/tasks?q=proja")).json.map((t) => t.id), [2]);
  assert.deepEqual((await req("GET", "/api/tasks?q=卡住")).json.map((t) => t.id), [3]);
  assert.deepEqual((await req("GET", "/api/tasks?agent=worker-02&q=取消")).json.map((t) => t.id), [6]);
  assert.deepEqual((await req("GET", "/api/tasks?agent=worker-0")).json, []);
  assert.deepEqual((await req("GET", "/api/tasks?q=zzz")).json, []);
  assert.deepEqual((await req("GET", "/api/tasks?agent=ghost")).json, []);
});

// ---------- C6. 报表 ----------
// 本周口径按 ISO 周（周一 00:00 UTC 起）动态算期望：固定装置用相对时间，
// #1/#2/#3/#4/#6 建于数小时内，#5 建于 9 天前。平时 5 件都在本周；但周一
// 00:00–03:00 UTC 之间跑，2–3 小时前的 #3/#4/#6 仍在上个 ISO 周，硬编码 5
// 就会误红（2026-12-07 周一 01:0x UTC 实测 actual 2）。服务端按 ISO 周计数
// 是对的，错的是测试的硬编码：期望值改按同一规则从固定装置现算。
function isoWeekStartMs(nowMs) {
  const d = new Date(nowMs);
  const day = (d.getUTCDay() + 6) % 7; // 周一为 0
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - day * 86400000;
}
test("C6 /api/report：本周统计口径；CSV 表头与行；非法 week/format 回 400", async () => {
  const r = await req("GET", "/api/report");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.tasks.total, 6);
  const ws = isoWeekStartMs(NOW);
  const we = ws + 7 * 86400000;
  const inWeek = (s) => { const ms = Date.parse(s); return ms >= ws && ms < we; };
  const claimAtOf = (id) => { const e = DATA.events.find((x) => x.type === "task.claim" && x.summary.includes(`task #${id}`)); return e ? e.at : null; };
  assert.equal(r.json.tasks.week.created, DATA.tasks.filter((t) => inWeek(t.createdAt)).length); // #5 建于 9 天前，不在本周
  assert.equal(r.json.tasks.week.claimed, DATA.tasks.filter((t) => claimAtOf(t.id) && inWeek(claimAtOf(t.id))).length); // #3、#4 的领取事件在本周
  assert.equal(r.json.tasks.week.completed, DATA.tasks.filter((t) => t.status === "done" && inWeek(t.updatedAt)).length); // #4
  assert.equal(r.json.tasks.week.cancelled, DATA.tasks.filter((t) => t.status === "cancelled" && inWeek(t.updatedAt)).length); // #6
  assert.equal(r.json.tasks.week.reassigned, DATA.tasks.flatMap((t) => t.comments || []).filter((c) => typeof c.body === "string" && c.body.startsWith("改派") && inWeek(c.at)).length); // #2 上一条“改派”留言
  const w1 = r.json.tasks.byMember.find((m) => m.member === "worker-01");
  // 成员分项同样按本周口径现算：周一凌晨 #4 的领取事件（2 小时前）落在上周，
  // avgClaimSecs 只剩 #3 的 4800；updatedAt（1 小时前）仍在本周，completed 仍为 1。
  const mine1 = (t) => (t.claimedBy || t.assignee) === "worker-01";
  const avg = (arr) => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null;
  const claimSecs1 = DATA.tasks.filter((t) => mine1(t) && claimAtOf(t.id) && inWeek(claimAtOf(t.id)))
    .map((t) => (Date.parse(claimAtOf(t.id)) - Date.parse(t.createdAt)) / 1000)
    .filter((s) => Number.isFinite(s) && s >= 0);
  const completed1 = DATA.tasks.filter((t) => t.status === "done" && mine1(t) && inWeek(t.updatedAt));
  const workSecs1 = completed1.filter((t) => claimAtOf(t.id))
    .map((t) => (Date.parse(t.updatedAt) - Date.parse(claimAtOf(t.id))) / 1000)
    .filter((s) => Number.isFinite(s) && s >= 0);
  assert.equal(w1.completed, completed1.length);
  // 领取耗时：#3 为 4800 秒（2h-40min），#4 为 3600 秒，平均 4200；完成耗时只有 #4 的 3600
  assert.equal(w1.avgClaimSecs, avg(claimSecs1));
  assert.equal(w1.avgWorkSecs, avg(workSecs1));
  assert.equal(w1.reassigned, DATA.tasks.filter((t) => t.assignee === "worker-01").flatMap((t) => t.comments || []).filter((c) => typeof c.body === "string" && c.body.startsWith("改派") && inWeek(c.at)).length);
  const w2 = r.json.tasks.byMember.find((m) => m.member === "worker-02");
  const mine2 = (t) => (t.claimedBy || t.assignee) === "worker-02";
  assert.equal(w2.cancelled, DATA.tasks.filter((t) => t.status === "cancelled" && mine2(t) && inWeek(t.updatedAt)).length);
  assert.equal(w2.avgClaimSecs, avg(DATA.tasks.filter((t) => mine2(t) && claimAtOf(t.id) && inWeek(claimAtOf(t.id))).map((t) => (Date.parse(claimAtOf(t.id)) - Date.parse(t.createdAt)) / 1000).filter((s) => Number.isFinite(s) && s >= 0)));
  assert.equal(r.json.usage.members.length, 2);
  const csv = await req("GET", "/api/report?format=csv");
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get("content-type"), /text\/csv/);
  assert.equal(csv.text,
    "member,week_pct,extra,reset,asof\n" +
    "worker-01,45,0,2026-12-06T23:09:00.000Z,2026-12-02T10:00:00.000Z\n" +
    "worker-02,75,5,2026-12-06T23:09:00.000Z,2026-12-02T10:00:00.000Z\n");
  assert.equal((await req("GET", "/api/report?week=2026-W01")).status, 200);
  assert.equal((await req("GET", "/api/report?week=bad")).status, 400);
  assert.equal((await req("GET", "/api/report?week=2025-W53")).status, 400); // 2025 无 W53
  assert.equal((await req("GET", "/api/report?format=xml")).status, 400);
  assert.equal((await req("GET", "/api/report?format=CSV")).status, 400); // 大小写敏感
});

// ---------- C7. 告警与历史 ----------
test("C7 /api/alerts 与 /api/alerts/history：静默/卡住/排队/用量近线各一例，历史有指纹", async () => {
  const r = await req("GET", "/api/alerts");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.count, 4);
  assert.equal(r.json.critical, 1);
  assert.equal(r.json.warning, 3);
  const kinds = r.json.alerts.map((a) => a.kind).sort();
  assert.deepEqual(kinds, ["member-silent", "task-queued-long", "task-stuck", "usage-near"]);
  assert.ok(r.json.alerts.some((a) => a.kind === "member-silent" && a.agent === "worker-03" && a.level === "critical"));
  assert.ok(r.json.alerts.some((a) => a.kind === "task-queued-long" && a.title.includes("#1")));
  assert.ok(r.json.alerts.some((a) => a.kind === "task-stuck" && a.title.includes("#3")));
  assert.ok(r.json.alerts.some((a) => a.kind === "usage-near" && a.agent === "worker-02"));
  const h = await req("GET", "/api/alerts/history");
  assert.equal(h.status, 200);
  assert.ok(h.json.history.some((x) => x.fingerprint === "critical:member-silent:worker-03"));
  assert.ok(h.json.history.some((x) => x.fingerprint === "warning:task-queued-long:worker-03:1"));
});

// ---------- C8-C9. 审计与用量历史 ----------
test("C8 /api/audit：初始为空数组；limit 非法时默认返回全部", async () => {
  const r = await req("GET", "/api/audit");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.audit, []);
  assert.deepEqual((await req("GET", "/api/audit?limit=0")).json.audit, []);
  assert.deepEqual((await req("GET", "/api/audit?limit=abc")).json.audit, []);
});

test("C9 /api/usage/history：原样返回 usage.json 的 history", async () => {
  const r = await req("GET", "/api/usage/history");
  assert.equal(r.status, 200);
  assert.equal(r.json.length, 2);
  assert.deepEqual(r.json.map((h) => h.member), ["worker-01", "worker-02"]);
});

// ---------- C10. 告警静默 ----------
test("C10 /api/alerts/silence：校验 → 建 → 去重 → 删；删不存在的 404", async () => {
  for (const body of [{}, { kind: "" }, { kind: "  " }, { kind: "x" }, { kind: "x", hours: 0 },
    { kind: "x", hours: -1 }, { kind: "x", hours: "abc" }, { kind: "x", hours: null }]) {
    const r = await req("POST", "/api/alerts/silence", body);
    assert.equal(r.status, 400, JSON.stringify(body) + " -> " + JSON.stringify(r.json));
  }
  const before = await auditCount("silence.create");
  const r = await req("POST", "/api/alerts/silence", { kind: "member-silent", agent: "worker-03", hours: 2, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.silence.kind, "member-silent");
  assert.equal(r.json.silence.agent, "worker-03");
  assert.ok(Date.parse(r.json.silence.until) > Date.now() + 60 * 60 * 1000);
  assert.equal(await auditCount("silence.create"), before + 1);
  const list = await req("GET", "/api/alerts/silence");
  assert.equal(list.json.silences.length, 1);
  // 同 kind+agent 再建一条：替换而非追加
  await req("POST", "/api/alerts/silence", { kind: "member-silent", agent: "worker-03", hours: 3 });
  assert.equal((await req("GET", "/api/alerts/silence")).json.silences.length, 1);
  // agent 不匹配删不到
  assert.equal((await req("DELETE", "/api/alerts/silence?kind=member-silent&agent=worker-01")).status, 404);
  assert.equal((await req("DELETE", "/api/alerts/silence")).status, 400);
  assert.equal((await req("DELETE", "/api/alerts/silence?kind=nope")).status, 404);
  const del = await req("DELETE", "/api/alerts/silence?kind=member-silent&agent=worker-03&by=chovy");
  assert.equal(del.status, 200, JSON.stringify(del.json));
  assert.equal(del.json.deleted.kind, "member-silent");
  assert.deepEqual((await req("GET", "/api/alerts/silence")).json.silences, []);
  assert.equal((await req("DELETE", "/api/alerts/silence?kind=member-silent&agent=worker-03")).status, 404);
  assert.equal(await auditCount("silence.delete"), 1);
});

// ---------- C11. 成员档案 ----------
test("C11 /api/profiles：校验 → 建档 → 显示名进详情；只改职责不记审计", async () => {
  const g0 = await req("GET", "/api/profiles");
  assert.equal(g0.status, 200);
  assert.deepEqual(g0.json.profiles, []);
  assert.deepEqual(g0.json.positions, ["财务", "技术", "管理", "秘书", "宣发"]);
  for (const body of [{}, { name: "" }, { name: "ghost" }, { name: "worker-01", displayName: 123 },
    { name: "worker-01", position: true }, { name: "worker-01", duty: 5 }]) {
    const r = await req("POST", "/api/profiles", body);
    assert.equal(r.status, 400, JSON.stringify(body) + " -> " + JSON.stringify(r.json));
  }
  const before = await auditCount("profile.updated");
  const r = await req("POST", "/api/profiles",
    { name: "worker-01", displayName: "阿一", position: "技术", duty: "写代码", by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.profile.displayName, "阿一");
  assert.equal(r.json.profile.position, "技术");
  assert.equal(await auditCount("profile.updated"), before + 1);
  assert.equal((await req("GET", "/api/member?name=worker-01")).json.member.displayName, "阿一");
  assert.equal((await req("GET", "/api/member?name=worker-01")).json.member.position, "技术");
  // 只改职责：200 但不记审计
  const r2 = await req("POST", "/api/profiles", { name: "worker-01", duty: "写代码兼测试" });
  assert.equal(r2.status, 200);
  assert.equal(await auditCount("profile.updated"), before + 1);
  // 改显示名：记审计
  await req("POST", "/api/profiles", { name: "worker-01", displayName: "阿二" });
  assert.equal(await auditCount("profile.updated"), before + 2);
  assert.equal((await req("GET", "/api/profiles")).json.profiles.length, 1);
});

// ---------- C12-C16. 模板 ----------
test("C12 /api/templates CRUD：校验、重名 400、删不存在 404", async () => {
  for (const body of [{}, { name: "t", title: "T" }, { name: "t", body: "B" },
    { name: "", title: "T", body: "B" }, { name: "t", title: "   ", body: "B" }]) {
    const r = await req("POST", "/api/templates", body);
    assert.equal(r.status, 400, JSON.stringify(body) + " -> " + JSON.stringify(r.json));
  }
  const t1 = await req("POST", "/api/templates", { name: "t1", title: "派发测试", body: "正文无占位符" });
  assert.equal(t1.status, 200, JSON.stringify(t1.json));
  assert.equal(t1.json.id, 1);
  assert.equal((await req("POST", "/api/templates", { name: "t1", title: "重名", body: "B" })).status, 400);
  const tv = await req("POST", "/api/templates", { name: "tpl-vars", title: "做事", body: "做 {{a}} 次，耗时 {{b}} 分钟" });
  assert.equal(tv.json.id, 2);
  const tf = await req("POST", "/api/templates", { name: "tpl-fail", title: "FAIL-TRIGGER", body: "x" });
  assert.equal(tf.json.id, 3);
  assert.equal((await req("GET", "/api/templates")).json.length, 3);
  assert.equal((await req("DELETE", "/api/templates")).status, 400);
  assert.equal((await req("DELETE", "/api/templates?id=abc")).status, 400);
  assert.equal((await req("DELETE", "/api/templates?id=999")).status, 404);
});

test("C13 模板派发校验：模板不存在 404；缺 agent、未知成员、占位符缺值/非数字 400", async () => {
  assert.equal((await req("POST", "/api/templates/999/dispatch", { agent: "worker-01" })).status, 404);
  assert.equal((await req("POST", "/api/templates/1/dispatch", {})).status, 400);
  assert.equal((await req("POST", "/api/templates/1/dispatch", { agent: "" })).status, 400);
  assert.equal((await req("POST", "/api/templates/1/dispatch", { agent: "ghost" })).status, 400);
  const miss = await req("POST", "/api/templates/2/dispatch", { agent: "worker-01", vars: {} });
  assert.equal(miss.status, 400);
  assert.equal(miss.json.error, "missing template vars");
  assert.deepEqual(miss.json.vars, ["a", "b"]);
  const nonNum = await req("POST", "/api/templates/2/dispatch", { agent: "worker-01", vars: { a: "x", b: 2 } });
  assert.equal(nonNum.status, 400);
  assert.equal(nonNum.json.error, "non-numeric template vars");
  assert.deepEqual(nonNum.json.vars, ["a"]);
  // 缺值优先于非数字：a 非数字且 b 缺值时报 missing
  const both = await req("POST", "/api/templates/2/dispatch", { agent: "worker-01", vars: { a: "x" } });
  assert.equal(both.json.error, "missing template vars");
  assert.deepEqual(both.json.vars, ["b"]);
  // vars 传数组按缺值处理
  const arr = await req("POST", "/api/templates/2/dispatch", { agent: "worker-01", vars: [1, 2] });
  assert.equal(arr.status, 400);
  assert.equal(arr.json.error, "missing template vars");
});

test("C14 模板派发给静默成员：409 member-silent，不调中转建任务，只记拒绝审计", async () => {
  const before = await auditCount("task.dispatch-refused");
  const mark = busCalls.length;
  const r = await req("POST", "/api/templates/1/dispatch", { agent: "worker-03", by: "chovy" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent");
  assert.match(r.json.reason, /静默 4[0-9] 分钟/);
  assert.equal(r.json.agent, "worker-03");
  assert.equal(busCalls.slice(mark).filter((c) => c.name === "bus_create_task").length, 0);
  assert.equal(await auditCount("task.dispatch-refused"), before + 1);
});

test("C15 模板派发成功：占位符替换后建任务，审计记替换值", async () => {
  const before = await auditCount("template.dispatch");
  const mark = busCalls.length;
  const r = await req("POST", "/api/templates/2/dispatch", { agent: "worker-01", vars: { a: 3, b: "2.5" }, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-01");
  assert.equal(r.json.body, "做 3 次，耗时 2.5 分钟");
  assert.ok(Number.isInteger(r.json.taskId));
  const created = busCalls.slice(mark).find((c) => c.name === "bus_create_task");
  assert.ok(created);
  assert.equal(created.args.assignee, "worker-01");
  assert.equal(created.args.title, "做事");
  assert.equal(created.args.body, "做 3 次，耗时 2.5 分钟");
  assert.equal(await auditCount("template.dispatch"), before + 1);
  const audit = (await auditList()).find((e) => e.action === "template.dispatch");
  assert.match(audit.detail, /a=3，b=2\.5/);
  // 无占位符模板：审计 detail 不带占位符段
  const r2 = await req("POST", "/api/templates/1/dispatch", { agent: "worker-01" });
  assert.equal(r2.status, 200);
  assert.equal(r2.json.body, "正文无占位符");
  assert.equal(await auditCount("template.dispatch"), before + 2);
});

test("C16 模板派发中转失败：502，不记成功审计", async () => {
  const before = await auditCount("template.dispatch");
  const mark = busCalls.length;
  const r = await req("POST", "/api/templates/3/dispatch", { agent: "worker-01" });
  assert.equal(r.status, 502, JSON.stringify(r.json));
  assert.equal(r.json.error, "dispatch failed");
  assert.equal(busCalls.slice(mark).map((c) => c.name).join(","), "bus_create_task");
  assert.equal(await auditCount("template.dispatch"), before);
});

// ---------- C17-C18. 手动改派 ----------
test("C17 手动改派校验：任务不存在 404；已完成/已取消、缺参、未知成员、console 服务号 400；静默目标 409 且无写调用", async () => {
  assert.equal((await req("POST", "/api/tasks/999/reassign", { agent: "worker-02", reason: "x" })).status, 404);
  assert.equal((await req("POST", "/api/tasks/abc/reassign", { agent: "worker-02", reason: "x" })).status, 404);
  assert.equal((await req("POST", "/api/tasks/4/reassign", { agent: "worker-02", reason: "x" })).status, 400); // done
  assert.equal((await req("POST", "/api/tasks/6/reassign", { agent: "worker-02", reason: "x" })).status, 400); // cancelled
  for (const body of [{}, { agent: "worker-02" }, { reason: "x" },
    { agent: "", reason: "x" }, { agent: "worker-02", reason: "   " }]) {
    const r = await req("POST", "/api/tasks/2/reassign", body);
    assert.equal(r.status, 400, JSON.stringify(body) + " -> " + JSON.stringify(r.json));
  }
  assert.equal((await req("POST", "/api/tasks/2/reassign", { agent: "ghost", reason: "x" })).status, 400);
  const svc = await req("POST", "/api/tasks/2/reassign", { agent: "console", reason: "x" });
  assert.equal(svc.status, 400);
  assert.equal(svc.json.error, "service-account");
  const mark = busCalls.length;
  const silent = await req("POST", "/api/tasks/2/reassign", { agent: "worker-03", reason: "改派给静默成员", by: "chovy" });
  assert.equal(silent.status, 409, JSON.stringify(silent.json));
  assert.equal(silent.json.error, "member-silent");
  assert.deepEqual(busCalls.slice(mark).map((c) => c.name), []);
});

test("C18 手动改派留言失败 502 且不继续取消/建任务；成功时按留言→取消→建任务顺序调用", async () => {
  const mark = busCalls.length;
  const fail = await req("POST", "/api/tasks/2/reassign", { agent: "worker-02", reason: "FAIL-COMMENT trigger" });
  assert.equal(fail.status, 502, JSON.stringify(fail.json));
  assert.deepEqual(busCalls.slice(mark).map((c) => c.name), ["bus_comment_task"]);
  const before = await auditCount("task.reassigned");
  const mark2 = busCalls.length;
  const r = await req("POST", "/api/tasks/2/reassign", { agent: "worker-02", reason: "改派测试", by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.oldTaskId, 2);
  assert.equal(r.json.assignee, "worker-02");
  assert.equal(r.json.fromAssignee, "worker-01");
  assert.equal(r.json.title, "projA 相关任务");
  assert.ok(Number.isInteger(r.json.taskId));
  assert.deepEqual(busCalls.slice(mark2).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"]);
  const created = busCalls.slice(mark2).find((c) => c.name === "bus_create_task");
  assert.equal(created.args.assignee, "worker-02");
  assert.equal(created.args.title, "projA 相关任务");
  assert.equal(created.args.body, "正文提到 projA");
  assert.equal(await auditCount("task.reassigned"), before + 1);
  const audit = (await auditList()).find((e) => e.action === "task.reassigned");
  assert.equal(audit.actor, "chovy");
});

// ---------- C19. 评审 ----------
test("C19 /api/review：校验 → 驳回须理由 → 过审/驳回写回中转并记审计", async () => {
  const g0 = await req("GET", "/api/review");
  assert.equal(g0.status, 200);
  assert.equal(g0.json.counts.pending, 2);
  assert.deepEqual(g0.json.pending.map((t) => t.id), [4, 5]); // 最近完成在前
  for (const body of [{}, { decision: "approved" }, { id: 4 }, { id: 4, decision: "maybe" },
    { id: "abc", decision: "approved" }, { id: 999, decision: "approved" },
    { id: 1, decision: "approved" }, // #1 未完成
    { id: 4, decision: "rejected" }, // 驳回无理由
    { id: 4, decision: "rejected", note: "   " }]) {
    const r = await req("POST", "/api/review", body);
    assert.equal(r.status, 400, JSON.stringify(body) + " -> " + JSON.stringify(r.json));
  }
  const mark = busCalls.length;
  const rej = await req("POST", "/api/review", { id: 4, decision: "rejected", note: "质量不行", by: "chovy" });
  assert.equal(rej.status, 200, JSON.stringify(rej.json));
  assert.equal(rej.json.status, "rejected");
  assert.equal(rej.json.note, "质量不行");
  assert.equal(busCalls.slice(mark).filter((c) => c.name === "bus_comment_task").length, 1);
  assert.match(busCalls.slice(mark).find((c) => c.name === "bus_comment_task").args.body, /评审：驳回/);
  assert.equal((await req("GET", "/api/review")).json.counts.pending, 1);
  assert.equal((await req("GET", "/api/review")).json.counts.rejected, 1);
  const ok = await req("POST", "/api/review", { id: 5, decision: "approved", by: "chovy" });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.status, "approved");
  const g1 = await req("GET", "/api/review");
  assert.equal(g1.json.counts.pending, 0);
  assert.equal(g1.json.counts.approved, 1);
  assert.equal(g1.json.counts.rejected, 1);
  assert.equal(await auditCount("review.approved"), 1);
  assert.equal(await auditCount("review.rejected"), 1);
});

// ---------- C20. 自动改派 ----------
test("C20 /api/auto-reassign：开关 → 关时 run 不跑 → 开后跑一次改派两个任务且只改派一次", async () => {
  const g0 = await req("GET", "/api/auto-reassign");
  assert.equal(g0.status, 200);
  assert.equal(g0.json.enabled, true);
  assert.deepEqual(g0.json.history, []);
  assert.equal((await req("POST", "/api/auto-reassign/toggle", {})).json.enabled, false);
  const off = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(off.status, 200);
  assert.equal(off.json.enabled, false);
  assert.equal(off.json.reassigned, 0);
  assert.equal((await req("POST", "/api/auto-reassign/toggle", { enabled: true })).json.enabled, true);
  const before = await auditCount("task.auto-reassigned");
  const mark = busCalls.length;
  const r1 = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  assert.equal(r1.json.reassigned, 2, JSON.stringify(r1.json));
  assert.equal(r1.json.failed, 0);
  const byId = Object.fromEntries(r1.json.results.map((x) => [x.taskId, x]));
  assert.equal(byId[1].outcome, "reassigned");
  assert.equal(byId[1].condition, "member-silent");
  assert.equal(byId[1].to, "worker-02"); // 在岗候选中进行中任务最少者
  assert.equal(byId[3].outcome, "reassigned");
  assert.equal(byId[3].condition, "task-stuck");
  assert.equal(byId[3].to, "worker-02");
  assert.equal(busCalls.slice(mark).filter((c) => c.name === "bus_create_task").length, 2);
  assert.ok(busCalls.slice(mark).filter((c) => c.name === "bus_create_task")
    .every((c) => c.args.assignee === "worker-02"));
  assert.equal(await auditCount("task.auto-reassigned"), before + 2);
  // 同一任务只自动改派一次：再跑一次，两个任务都不再改派
  const r2 = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(r2.json.reassigned, 0);
  assert.deepEqual(r2.json.results, []);
  assert.equal((await req("GET", "/api/auto-reassign")).json.history.length, 2);
});

// ---------- C21-C22. 工作区上传与版本透传 ----------
test("C21 /api/ws/upload：校验 → 文本/二进制上传成功并记审计；fleet-ws 不可达 502", async () => {
  const b64 = (s) => Buffer.from(s).toString("base64");
  for (const body of [{}, { name: "x.txt" }, { data: b64("hi") },
    { name: "", data: b64("hi") }, { name: "   ", data: b64("hi") },
    { name: "../evil.txt", data: b64("hi") }, { name: "/abs.txt", data: b64("hi") },
    { name: "a.txt", data: "!!!not-base64!!!" }, { name: "a.txt", data: "abc" },
    { name: "a.txt", data: "" }, { name: "a.txt", data: "   " }]) {
    const r = await req("POST", "/api/ws/upload", body);
    assert.equal(r.status, 400, JSON.stringify(body) + " -> " + JSON.stringify(r.json));
  }
  const before = await auditCount("ws.upload");
  const hello = "hello fleet";
  const r = await req("POST", "/api/ws/upload", { name: "hello.txt", data: b64(hello), by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.name, "hello.txt");
  assert.equal(r.json.size, 11);
  assert.equal(r.json.sha256, crypto.createHash("sha256").update(hello).digest("hex"));
  assert.equal(wsStore.get("hello.txt").toString(), hello);
  // 二进制无损：含 0x00 与 0xFF 的字节原样落地
  const bin = Buffer.from([0, 1, 2, 255, 254, 13, 10]);
  const r2 = await req("POST", "/api/ws/upload", { name: "bin.dat", data: bin.toString("base64") });
  assert.equal(r2.status, 200);
  assert.equal(r2.json.size, 7);
  assert.equal(r2.json.sha256, crypto.createHash("sha256").update(bin).digest("hex"));
  assert.ok(wsStore.get("bin.dat").equals(bin));
  // 路径穿越名字取 basename 后仍可上传
  const r3 = await req("POST", "/api/ws/upload", { name: "dir/sub/nested.txt", data: b64("n") });
  assert.equal(r3.status, 200);
  assert.equal(r3.json.name, "nested.txt");
  assert.equal(await auditCount("ws.upload"), before + 3);
  // fleet-ws 断开连接 → 502，不记审计
  const r4 = await req("POST", "/api/ws/upload", { name: "boom.bin", data: b64("x") });
  assert.equal(r4.status, 502, JSON.stringify(r4.json));
  assert.equal(r4.json.error, "workspace write failed");
  assert.equal(await auditCount("ws.upload"), before + 3);
});

test("C22 /api/ws/versions 与 /api/ws/version：非法路径 400；fleet-ws 状态原样透传；不可达 502", async () => {
  for (const p of ["/api/ws/versions", "/api/ws/versions?path=", "/api/ws/versions?path=../x",
    "/api/ws/versions?path=a\\b", "/api/ws/versions?path=/abs"]) {
    assert.equal((await req("GET", p)).status, 400, p);
  }
  const ok = await req("GET", "/api/ws/versions?path=projA");
  assert.equal(ok.status, 200);
  assert.equal(ok.json[0].name, "v1");
  assert.equal((await req("GET", "/api/ws/versions?path=missing-dir")).status, 404);
  assert.equal((await req("GET", "/api/ws/versions?path=boom")).status, 502);
  for (const p of ["/api/ws/version", "/api/ws/version?path=projA",
    "/api/ws/version?path=projA&name=", "/api/ws/version?path=projA&name=a/b",
    "/api/ws/version?path=projA&name=..", "/api/ws/version?path=../x&name=v1"]) {
    assert.equal((await req("GET", p)).status, 400, p);
  }
  const v = await req("GET", "/api/ws/version?path=projA&name=v1");
  assert.equal(v.status, 200);
  assert.equal(v.text, "version-content");
  assert.equal((await req("GET", "/api/ws/version?path=projA&name=nope")).status, 404);
});

// ---------- C23. 工作区浏览与用量 ----------
test("C23 /api/ws、/api/ws/usage、/api/ws/file：列表、用量汇总、文件读取与穿越 404", async () => {
  const root = await req("GET", "/api/ws");
  assert.equal(root.status, 200);
  assert.ok(root.json.some((i) => i.name === "projA" && i.type === "dir"));
  assert.ok(root.json.some((i) => i.name === "projB" && i.type === "dir"));
  assert.ok(root.json.some((i) => i.name === "root.txt" && i.type === "file" && i.size === 10));
  const projA = await req("GET", "/api/ws?dir=projA");
  assert.equal(projA.json.length, 4); // a.png、sub 目录、old.txt、new.txt
  assert.ok(projA.json.some((i) => i.name === "sub" && i.type === "dir"));
  assert.equal((await req("GET", "/api/ws?dir=nope")).status, 404);
  assert.equal((await req("GET", "/api/ws?dir=../x")).status, 404);
  const usage = await req("GET", "/api/ws/usage");
  assert.equal(usage.status, 200);
  assert.equal(usage.json.totalFiles, 6);
  assert.equal(usage.json.totalBytes, 410);
  assert.deepEqual(usage.json.dirs, [
    { name: "projA", bytes: 200, files: 4 },
    { name: "projB", bytes: 200, files: 1 },
  ]); // 根文件只计总量，不进目录
  const f = await req("GET", "/api/ws/file?path=projA/new.txt");
  assert.equal(f.status, 200);
  assert.match(f.headers.get("content-type"), /text\/plain/);
  assert.equal(f.text, "new-content-12345678");
  const img = await req("GET", "/api/ws/file?path=projA/a.png");
  assert.equal(img.status, 200);
  assert.equal(img.headers.get("content-type"), "image/png");
  assert.equal((await req("GET", "/api/ws/file?path=projA/nope.txt")).status, 404);
  assert.equal((await req("GET", "/api/ws/file?path=../secret.txt")).status, 404);
  assert.equal((await req("GET", "/api/ws/file")).status, 404);
});

// ---------- C24. 项目与产出 ----------
test("C24 /api/projects、/api/project、/api/outputs：汇总计数、详情关联、按类型过滤", async () => {
  const ps = await req("GET", "/api/projects");
  assert.equal(ps.status, 200);
  assert.deepEqual(ps.json.map((p) => p.name), ["projA", "projB"]);
  assert.deepEqual(ps.json.find((p) => p.name === "projA"), { name: "projA", files: 4, images: 1, videos: 0, docs: 3 });
  assert.deepEqual(ps.json.find((p) => p.name === "projB"), { name: "projB", files: 1, images: 0, videos: 1, docs: 0 });
  const d = await req("GET", "/api/project?name=projA");
  assert.equal(d.status, 200);
  assert.equal(d.json.files.length, 4);
  assert.ok(d.json.tasks.some((t) => t.id === 2)); // 标题提到 projA
  assert.ok(d.json.messages.some((m) => m.id === 1)); // 正文提到 projA
  // 注意：name 缺省时按根目录返回 200（wsWalk("") 非空），只有不存在的目录才 404
  const noName = await req("GET", "/api/project");
  assert.equal(noName.status, 200);
  assert.equal(noName.json.name, "");
  assert.equal((await req("GET", "/api/project?name=nope")).status, 404);
  assert.equal((await req("GET", "/api/outputs")).json.length, 6); // 默认图片+视频+文档
  assert.deepEqual((await req("GET", "/api/outputs?kind=image")).json.map((f) => f.name), ["a.png"]);
  assert.deepEqual((await req("GET", "/api/outputs?kind=video")).json.map((f) => f.name), ["vid.mp4"]);
  assert.equal((await req("GET", "/api/outputs?kind=doc")).json.length, 4);
  assert.equal((await req("GET", "/api/outputs?kind=bogus")).json.length, 6); // 非法 kind 回默认
});

// ---------- C25. 工作区清理 ----------
test("C25 /api/ws/cleanup：校验 → 只删超期文件并记审计；再跑一次删 0 个", async () => {
  for (const body of [{}, { dir: "" }, { dir: "a/b" }, { dir: "a\\b" }, { dir: "." }, { dir: ".." },
    { dir: "projA", days: -1 }, { dir: "projA", days: "abc" }]) {
    // 注意：days: null 是合法缺省（回 30），NaN 经 JSON 传输会变 null，故不在此列
    const r = await req("POST", "/api/ws/cleanup", body);
    assert.equal(r.status, 400, JSON.stringify(body) + " -> " + JSON.stringify(r.json));
  }
  assert.equal((await req("POST", "/api/ws/cleanup", { dir: "nope" })).status, 404);
  const before = await auditCount("ws.cleanup");
  const r = await req("POST", "/api/ws/cleanup", { dir: "projA", days: 30, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.dir, "projA");
  assert.equal(r.json.days, 30);
  assert.deepEqual(r.json.deleted, [{ path: "projA/old.txt", bytes: 30 }]);
  assert.equal(r.json.deletedFiles, 1);
  assert.equal(r.json.deletedBytes, 30);
  assert.equal(await auditCount("ws.cleanup"), before + 1);
  assert.equal(fs.existsSync(path.join(tmp, "ws", "projA", "old.txt")), false);
  assert.equal(fs.existsSync(path.join(tmp, "ws", "projA", "new.txt")), true);
  const r2 = await req("POST", "/api/ws/cleanup", { dir: "projA", days: 30 });
  assert.equal(r2.json.deletedFiles, 0);
  // days 缺省 30
  const r3 = await req("POST", "/api/ws/cleanup", { dir: "projB" });
  assert.equal(r3.status, 200);
  assert.equal(r3.json.days, 30);
  assert.equal(r3.json.deletedFiles, 0); // vid.mp4 是新建的，未超期
});

// ---------- C26. 审计分页、方法不匹配、未知路由、坏 JSON、根页面 ----------
test("C26 审计分页与 misc：limit 生效；方法错/未知路由 404；坏 JSON 400；根页面返回 HTML", async () => {
  const all = await auditList();
  assert.ok(all.length >= 10, "前面各用例应已产生 ≥10 条审计，实际 " + all.length);
  const actions = new Set(all.map((e) => e.action));
  for (const a of ["template.dispatch", "task.dispatch-refused", "task.reassigned",
    "review.approved", "review.rejected", "silence.create", "silence.delete",
    "profile.updated", "task.auto-reassigned", "ws.upload", "ws.cleanup"])
    assert.ok(actions.has(a), "缺审计 " + a);
  const limited = await req("GET", "/api/audit?limit=2");
  assert.equal(limited.json.audit.length, 2);
  assert.ok(Date.parse(limited.json.audit[0].at) >= Date.parse(limited.json.audit[1].at)); // 最新在前
  assert.equal((await req("GET", "/api/audit?limit=1")).json.audit.length, 1);
  // 方法不匹配：这些路由只认指定方法，其余方法落到 404 no route
  assert.equal((await req("GET", "/api/templates/1/dispatch")).status, 404);
  assert.equal((await req("DELETE", "/api/templates/1/dispatch")).status, 404);
  assert.equal((await req("PUT", "/api/templates", {})).status, 404);
  assert.equal((await req("GET", "/api/ws/upload")).status, 404);
  assert.equal((await req("POST", "/api/alerts/history", {})).status, 404);
  assert.equal((await req("POST", "/api/tasks/2/reassignx", {})).status, 404);
  // 未知路由
  const no = await req("GET", "/api/nope");
  assert.equal(no.status, 404);
  assert.equal(no.json.error, "no route");
  assert.equal((await req("GET", "/favicon.ico")).status, 404);
  // 坏 JSON 请求体
  const bad = await reqRaw("POST", "/api/templates", "{not json");
  assert.equal(bad.status, 400);
  assert.match(bad.text, /bad json/);
  // 根页面
  const home = await req("GET", "/");
  assert.equal(home.status, 200);
  assert.match(home.headers.get("content-type"), /text\/html/);
  assert.ok(home.text.length > 1000);
});

// 路由清单（server.mjs.dec 实际存在，本文件覆盖情况）：
//   GET  /api/state /api/report /api/auto-reassign /api/usage/history /api/audit
//        /api/alerts /api/alerts/history /api/alerts/silence /api/task /api/member
//        /api/profiles /api/templates /api/tasks /api/ws /api/ws/usage /api/projects
//        /api/project /api/outputs /api/ws/file /api/ws/versions /api/ws/version /
//   POST /api/review /api/auto-reassign/toggle /api/auto-reassign/run
//        /api/alerts/silence /api/profiles /api/templates /api/templates/:id/dispatch
//        /api/tasks/:id/reassign /api/ws/upload /api/ws/cleanup
//   DELETE /api/alerts/silence /api/templates
// 未覆盖：无（POST /api/review 的 502 分支需中转写回失败，见 C16 同类覆盖）。
