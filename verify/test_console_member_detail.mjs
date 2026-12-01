// test_console_member_detail.mjs — 成员详情接口单体测试（任务 #248）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-member-detail.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；browser-status.json
// 先缺失、后写入，覆盖两种情形。
// 运行：node --test test_console_member_detail.mjs
// （与 server-member-detail.mjs 放同一目录即可；不碰任何令牌，
//  不联网，不动现网文件）。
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
const OLD = "2026-11-01T00:00:00.000Z"; // 超 120 秒没动静，online 为 false

const LONG_BODY = "长消息".repeat(150); // 450 字，详情里应截到 200 字

function makeData() {
  const tasks = [
    { id: 1, title: "排队任务", assignee: "worker-01", status: "queued",
      createdAt: "2026-11-30T10:00:00.000Z", updatedAt: "2026-11-30T10:00:00.000Z" },
    { id: 2, title: "进行中任务", assignee: "worker-01", claimedBy: "worker-01",
      status: "claimed", createdAt: "2026-11-30T09:00:00.000Z",
      updatedAt: "2026-11-30T09:05:00.000Z" },
    { id: 3, title: "已完成任务", assignee: "worker-01", claimedBy: "worker-01",
      status: "done", createdAt: "2026-11-30T08:00:00.000Z",
      updatedAt: "2026-11-30T08:30:00.000Z" },
    { id: 4, title: "代领的已完成任务", assignee: "chovy", claimedBy: "worker-01",
      status: "done", createdAt: "2026-11-30T07:00:00.000Z",
      updatedAt: "2026-11-30T07:30:00.000Z" },
    { id: 5, title: "别人的已完成任务", assignee: "worker-02", claimedBy: "worker-02",
      status: "done", createdAt: "2026-11-30T06:00:00.000Z",
      updatedAt: "2026-11-30T06:30:00.000Z" },
    { id: 6, title: "已取消任务", assignee: "worker-01", status: "cancelled",
      createdAt: "2026-11-30T05:00:00.000Z", updatedAt: "2026-11-30T05:00:00.000Z" },
  ];
  // 再加 25 条 worker-01 的已完成任务（id 10..34，updatedAt 逐小时递增，
  // 2026-11-29T00:00 起），与 #3/#4 合计 27 条 done，检验只取最近 20 条。
  for (let i = 0; i < 25; i++) {
    const h = new Date(Date.parse("2026-11-29T00:00:00.000Z") + i * 3600 * 1000)
      .toISOString();
    tasks.push({ id: 10 + i, title: `批量已完成 ${10 + i}`, assignee: "worker-01",
      claimedBy: "worker-01", status: "done",
      createdAt: h, updatedAt: h });
  }
  const messages = [];
  for (let i = 1; i <= 12; i++) {
    const at = new Date(Date.parse("2026-11-30T00:00:00.000Z") + i * 3600 * 1000)
      .toISOString();
    messages.push({ id: i, from: i % 2 ? "chovy" : "worker-01",
      to: i % 2 ? "worker-01" : "chovy", createdAt: at,
      body: i === 12 ? LONG_BODY : `消息 ${i}` });
  }
  messages.push({ id: 101, from: "chovy", to: "worker-02",
    createdAt: "2026-11-30T12:00:00.000Z", body: "给 worker-02 的消息" });
  messages.push({ id: 102, from: "worker-02", to: "chovy",
    createdAt: "2026-11-30T13:00:00.000Z", body: "worker-02 的回复" });
  return {
    seq: 9,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: OLD },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks, messages,
    events: [
      { seq: 1, at: "2026-11-30T09:05:00.000Z", actor: "worker-01",
        type: "task.claim", summary: "task #2 claimed by worker-01" },
      { seq: 2, at: "2026-11-30T08:05:00.000Z", actor: "worker-01",
        type: "task.claim", summary: "task #3 claimed by worker-01" },
    ],
    files: {},
  };
}

function makeUsage() {
  return {
    alert_at_pct: 80,
    members: [
      { name: "chovy", week_pct: 3, extra: "已用 7%，剩 2.7B",
        reset: "2026-12-06 14:06 JST", asof: "2026-11-29 23:36 自查" },
      { name: "worker-01", week_pct: 4, extra: "0% 已用，剩 1B",
        reset: "2026-12-06 23:09 JST", asof: "2026-11-30 11:07 任务 15 回报" },
    ],
    history: [
      { member: "worker-01", week_pct: 3, extra: "0% 已用，剩 1B",
        asof: "2026-11-29 11:07 任务 15 回报", recorded_at: "2026-11-29T11:07:00+09:00" },
      { member: "worker-01", week_pct: 4, extra: "0% 已用，剩 1B",
        asof: "2026-11-30 11:07 任务 15 回报", recorded_at: "2026-11-30T11:07:00+09:00" },
      { member: "chovy", week_pct: 3, extra: "已用 7%，剩 2.7B",
        asof: "2026-11-29 23:36 自查", recorded_at: "2026-11-29T23:36:00+09:00" },
    ],
  };
}

// 假中转：只认 JSON-RPC tools/call，一律返回 ok。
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-member-detail-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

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
  fs.writeFileSync(dataFile, JSON.stringify(makeData()));
  fs.writeFileSync(path.join(tmp, "usage.json"), JSON.stringify(makeUsage()));
  // 注意：这里故意不写 browser-status.json，覆盖“文件缺失”情形。
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-member-detail.mjs");
  fs.copyFileSync(path.join(HERE, "server-member-detail.mjs"), serverFile);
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

test("详情四项齐全：member/tasks/messages/usage/browser 都有", async () => {
  const r = await req("GET", "/api/member?name=worker-01");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.member.name, "worker-01");
  assert.equal(r.json.member.role, "worker");
  assert.equal(r.json.member.lastSeenAt, NOW);
  assert.equal(r.json.member.online, true);
  assert.ok(Array.isArray(r.json.tasks.active), JSON.stringify(r.json.tasks));
  assert.ok(Array.isArray(r.json.tasks.done), JSON.stringify(r.json.tasks));
  assert.ok(Array.isArray(r.json.messages), JSON.stringify(r.json.messages));
  assert.equal(typeof r.json.usage, "object");
  assert.equal(typeof r.json.browser, "object");
});

test("任务分进行中与已完成：active 含排队与领取中，done 含已完成", async () => {
  const r = await req("GET", "/api/member?name=worker-01");
  assert.equal(r.status, 200);
  const activeIds = r.json.tasks.active.map((t) => t.id);
  assert.deepEqual(activeIds, [1, 2], JSON.stringify(r.json.tasks.active));
  const t2 = r.json.tasks.active.find((t) => t.id === 2);
  assert.equal(t2.status, "claimed");
  assert.equal(t2.claimedAt, "2026-11-30T09:05:00.000Z");
  assert.equal(t2.completedAt, null);
  const t1 = r.json.tasks.active.find((t) => t.id === 1);
  assert.equal(t1.status, "queued");
  assert.equal(t1.claimedAt, null);
  assert.equal(t1.completedAt, null);
  const doneIds = r.json.tasks.done.map((t) => t.id);
  assert.ok(doneIds.includes(3), JSON.stringify(doneIds));
  assert.ok(doneIds.includes(4), JSON.stringify(doneIds)); // claimedBy 匹配也算
  assert.ok(!doneIds.includes(5), JSON.stringify(doneIds)); // 别人的任务不在
  assert.ok(!activeIds.includes(6) && !doneIds.includes(6),
    "已取消的任务两边都不出现");
  const t3 = r.json.tasks.done.find((t) => t.id === 3);
  assert.equal(t3.completedAt, "2026-11-30T08:30:00.000Z");
  assert.equal(t3.claimedAt, "2026-11-30T08:05:00.000Z");
});

test("done 只取最近 20 条：27 条已完成里最新 20 条在前", async () => {
  const r = await req("GET", "/api/member?name=worker-01");
  assert.equal(r.status, 200);
  assert.equal(r.json.tasks.done.length, 20, JSON.stringify(r.json.tasks.done.map((t) => t.id)));
  assert.equal(r.json.tasks.done[0].id, 3); // updatedAt 最晚
  assert.equal(r.json.tasks.done[1].id, 4);
  assert.equal(r.json.tasks.done[2].id, 34);
  const ids = r.json.tasks.done.map((t) => t.id);
  assert.ok(ids.includes(17), JSON.stringify(ids));
  assert.ok(!ids.includes(16), JSON.stringify(ids)); // 最旧的被截掉
  assert.ok(!ids.includes(10), JSON.stringify(ids));
});

test("消息最近 10 条：12 条相关消息里最新 10 条，body 截到 200 字", async () => {
  const r = await req("GET", "/api/member?name=worker-01");
  assert.equal(r.status, 200);
  assert.equal(r.json.messages.length, 10, JSON.stringify(r.json.messages.map((m) => m.id)));
  assert.equal(r.json.messages[0].id, 12); // 最新在前
  assert.equal(r.json.messages[9].id, 3);
  assert.equal(r.json.messages[0].body.length, 200);
  assert.equal(r.json.messages[0].body, LONG_BODY.slice(0, 200));
  const ids = r.json.messages.map((m) => m.id);
  assert.ok(!ids.includes(101) && !ids.includes(102),
    "只和 worker-02 有关的消息不在");
  for (const m of r.json.messages) {
    assert.equal(typeof m.from, "string");
    assert.equal(typeof m.createdAt, "string");
    assert.ok(m.body.length <= 200);
  }
});

test("用量含 history：本周用量与该成员的历史记录", async () => {
  const r = await req("GET", "/api/member?name=worker-01");
  assert.equal(r.status, 200);
  assert.equal(r.json.usage.week_pct, 4);
  assert.equal(r.json.usage.extra, "0% 已用，剩 1B");
  assert.equal(r.json.usage.reset, "2026-12-06 23:09 JST");
  assert.equal(r.json.usage.asof, "2026-11-30 11:07 任务 15 回报");
  assert.equal(r.json.usage.history.length, 2, JSON.stringify(r.json.usage.history));
  assert.deepEqual(r.json.usage.history[0],
    { asof: "2026-11-29 11:07 任务 15 回报", week_pct: 3 });
  assert.deepEqual(r.json.usage.history[1],
    { asof: "2026-11-30 11:07 任务 15 回报", week_pct: 4 });
});

test("browser 文件缺失时 pilot false：cdp null、note 未试点", async () => {
  assert.ok(!fs.existsSync(path.join(tmp, "browser-status.json")));
  const r = await req("GET", "/api/member?name=worker-01");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.browser, { pilot: false, cdp: null, note: "未试点" });
});

test("不存在的成员 404：未知 name 与缺 name 都回 404", async () => {
  const ghost = await req("GET", "/api/member?name=ghost");
  assert.equal(ghost.status, 404, JSON.stringify(ghost.json));
  assert.equal(typeof ghost.json.error, "string");
  const noName = await req("GET", "/api/member");
  assert.equal(noName.status, 404, JSON.stringify(noName.json));
  assert.equal(typeof noName.json.error, "string");
});

test("离线成员 online false：lastSeenAt 很久以前", async () => {
  const r = await req("GET", "/api/member?name=worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.member.name, "worker-02");
  assert.equal(r.json.member.role, "worker");
  assert.equal(r.json.member.online, false);
});

test("browser 文件存在时读出 pilot/cdp/note：整文件式状态", async () => {
  fs.writeFileSync(path.join(tmp, "browser-status.json"), JSON.stringify(
    { pilot: true, cdp: 9222, note: "试点中，CDP 9222" }));
  const r = await req("GET", "/api/member?name=worker-01");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.browser, { pilot: true, cdp: 9222, note: "试点中，CDP 9222" });
});

test("browser 按成员分键时只取本成员：members 键下的状态", async () => {
  fs.writeFileSync(path.join(tmp, "browser-status.json"), JSON.stringify(
    { members: {
      "worker-01": { pilot: true, cdp: 9333, note: "worker-01 试点中" },
      chovy: { pilot: false, cdp: null, note: "未试点" },
    } }));
  const w1 = await req("GET", "/api/member?name=worker-01");
  assert.equal(w1.status, 200);
  assert.deepEqual(w1.json.browser,
    { pilot: true, cdp: 9333, note: "worker-01 试点中" });
  const ch = await req("GET", "/api/member?name=chovy");
  assert.equal(ch.status, 200);
  assert.deepEqual(ch.json.browser, { pilot: false, cdp: null, note: "未试点" });
});
