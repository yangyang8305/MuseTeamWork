// test_console_soul_guard.mjs — 自动改派跳过成员专属任务单体测试（任务 #358）。
// 用假中转（fake bus MCP，记录全部调用、bus_create_task 返回递增 id）
// 加临时目录跑真实 server-soul-guard.mjs：起一个临时端口的真实服务，
// 发真实 HTTP 请求断言；中转数据一律用假 ghostbus-data.json，不碰现网
// 文件与令牌。规则：标题以「SOUL 更新：」开头的任务是成员专属任务——
// 自动改派候选判断里跳过，只告警、不改派，首次跳过记审计
// auto-reassign-skipped；手动改派给原 assignee 以外的人回 400，记审计
// manual-reassign-refused，改派给本人放行；soulDispatchBody 生成的任务
// 正文首行加防线「此任务只由 <name> 执行；如果你不是 <name>，不要执行，
// 立即回报。」。普通任务两条改派路径行为不变。
// 运行：node --test tests/test_console_soul_guard.mjs
// （server-soul-guard.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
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
const NOW = mins(0);

function agent(name, role, lastSeenAt) {
  return { name, role, joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt };
}
function task(id, title, assignee, status, createdMinsAgo, extra) {
  return { id, title, assignee, status, body: `正文 #${id}`,
    from: "chovy", priority: "normal",
    createdAt: mins(createdMinsAgo), updatedAt: mins(createdMinsAgo),
    claimedBy: status === "claimed" ? assignee : null, ...(extra || {}) };
}
function claimEvent(id, by, minsAgo) {
  return { seq: id, type: "task.claim", actor: by, at: mins(minsAgo),
    summary: `task #${id} claimed by ${by}` };
}
function makeData(worker02Seen, tasks, events) {
  return {
    seq: 5,
    agents: [
      agent("chovy", "coordinator", NOW),
      agent("worker-01", "worker", NOW),
      agent("worker-02", "worker", worker02Seen),
      agent("console", "console", NOW),
    ],
    tasks, messages: [], events: events || [], files: {},
  };
}

// 假中转：记录全部 tools/call 调用；bus_create_task 返回递增 id，
// 其余调用返回 {ok:true}。busCall 只解析 result.content[0].text 的 JSON。
const busCalls = [];
let nextId = 900;
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload = {};
    try { payload = JSON.parse(body).params || {}; } catch {}
    const tool = payload.name || "";
    const args = payload.arguments || {};
    busCalls.push({ tool, args });
    if (tool === "bus_create_task") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
        result: { content: [{ text: JSON.stringify({ id: nextId++ }) }] } }));
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
      result: { content: [{ text: JSON.stringify({ ok: true }) }] } }));
  });
});
function callsFor(tool, taskId) {
  return busCalls.filter((c) => c.tool === tool
    && (taskId === undefined || c.args.id === taskId));
}

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-soul-guard-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData(d) {
  fs.writeFileSync(dataFile, JSON.stringify(d));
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
async function runAutoReassign() {
  const r = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
async function getAudit() {
  const r = await req("GET", "/api/audit?limit=200");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.audit;
}
function auditOf(list, action, taskId) {
  return list.filter((a) => a.action === action
    && (taskId === undefined || a.target === `task:${taskId}`));
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  // A 组数据：SOUL 任务 #401 与普通任务 #402 都被 worker-02 领取 40 分钟
  // 未完成（超 30 分钟 STUCK 门槛），worker-01 在岗可接手。
  writeData(makeData(NOW,
    [task(401, "SOUL 更新：worker-02", "worker-02", "claimed", 50),
     task(402, "普通任务", "worker-02", "claimed", 50)],
    [claimEvent(401, "worker-02", 40), claimEvent(402, "worker-02", 40)]));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-soul-guard.mjs");
  fs.copyFileSync(path.join(HERE, "..", "server-soul-guard.mjs"), serverFile);
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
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

test("SOUL 任务超时不改派且只告警：#401 领取 40 分钟未完成，只出 alert-only", async () => {
  const r = await runAutoReassign();
  const soul = r.results.find((x) => x.taskId === 401);
  assert.ok(soul, JSON.stringify(r.results));
  assert.equal(soul.outcome, "alert-only");
  assert.equal(soul.condition, "task-stuck");
  assert.equal(soul.soulSkipped, true);
  assert.ok(soul.reason.includes("SOUL 专属任务只告警"), soul.reason);
  assert.equal(r.reassigned, 1, JSON.stringify(r)); // 只有普通任务 #402 被改派
  assert.equal(r.alerted, 1, JSON.stringify(r));
  assert.equal(callsFor("bus_create_task").length, 1, JSON.stringify(busCalls));
  assert.equal(callsFor("bus_cancel_task", 401).length, 0);
  assert.equal(callsFor("bus_comment_task", 401).length, 0);
  const h = await req("GET", "/api/auto-reassign");
  const entry = h.json.history.find((x) => x.taskId === 401);
  assert.ok(entry, JSON.stringify(h.json.history));
  assert.equal(entry.outcome, "alert-only");
  assert.equal(entry.soulSkipped, true);
});

test("审计在列：跳过 #401 记一条 auto-reassign-skipped", async () => {
  const list = await getAudit();
  const rows = auditOf(list, "auto-reassign-skipped", 401);
  assert.equal(rows.length, 1, JSON.stringify(list));
  assert.ok(rows[0].detail.includes("SOUL"), rows[0].detail);
  assert.equal(rows[0].actor, "系统");
});

test("普通任务仍正常改派：#402 改派给在岗的 worker-01，中转调用与审计齐全", async () => {
  const created = callsFor("bus_create_task");
  assert.equal(created.length, 1, JSON.stringify(busCalls));
  assert.equal(created[0].args.assignee, "worker-01");
  assert.equal(created[0].args.title, "普通任务");
  assert.equal(created[0].args.body, "正文 #402");
  assert.equal(callsFor("bus_comment_task", 402).length, 1);
  assert.equal(callsFor("bus_cancel_task", 402).length, 1);
  const list = await getAudit();
  const rows = auditOf(list, "task.auto-reassigned", 402);
  assert.equal(rows.length, 1, JSON.stringify(list));
  assert.ok(rows[0].detail.includes("worker-01"), rows[0].detail);
});

test("重复跑不刷审计：再跑一次，auto-reassign-skipped 仍 1 条，history 计数合并", async () => {
  const before = callsFor("bus_create_task").length;
  const r = await runAutoReassign();
  assert.ok(!r.results.some((x) => x.taskId === 402 && x.outcome === "reassigned"),
    JSON.stringify(r.results));
  assert.equal(callsFor("bus_create_task").length, before, "普通任务不重复改派");
  const list = await getAudit();
  assert.equal(auditOf(list, "auto-reassign-skipped", 401).length, 1,
    JSON.stringify(list));
  const h = await req("GET", "/api/auto-reassign");
  const entry = h.json.history.find((x) => x.taskId === 401 && x.soulSkipped);
  assert.ok(entry, JSON.stringify(h.json.history));
  assert.equal(entry.count, 2, JSON.stringify(entry));
});

test("手动改派 SOUL 给他人回 400：#401 改派给 worker-01 被拒，原因写明", async () => {
  const before = busCalls.length;
  const r = await req("POST", "/api/tasks/401/reassign",
    { agent: "worker-01", reason: "测试改派", by: "总管" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "soul-task");
  assert.ok(r.json.reason.includes("worker-02"), r.json.reason);
  assert.ok(r.json.reason.includes("不得改派"), r.json.reason);
  assert.equal(busCalls.length, before, "拒绝时不调中转、不留言不取消不建任务");
  const list = await getAudit();
  const rows = auditOf(list, "manual-reassign-refused", 401);
  assert.equal(rows.length, 1, JSON.stringify(list));
  assert.ok(rows[0].detail.includes("worker-01"), rows[0].detail);
});

test("手动改派 SOUL 给本人放行：#401 改派给 worker-02 成功，新任务归本人", async () => {
  const r = await req("POST", "/api/tasks/401/reassign",
    { agent: "worker-02", reason: "本人重派", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02");
  assert.ok(typeof r.json.taskId === "number", JSON.stringify(r.json));
  const created = callsFor("bus_create_task")
    .filter((c) => c.args.assignee === "worker-02" && c.args.title === "SOUL 更新：worker-02");
  assert.equal(created.length, 1, JSON.stringify(busCalls));
  const list = await getAudit();
  assert.equal(auditOf(list, "task.reassigned", 401).length, 1, JSON.stringify(list));
});

test("普通任务手动改派不受影响：#402 改派给 worker-01 成功", async () => {
  const r = await req("POST", "/api/tasks/402/reassign",
    { agent: "worker-01", reason: "正常改派", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-01");
  const list = await getAudit();
  assert.equal(auditOf(list, "task.reassigned", 402).length, 1, JSON.stringify(list));
});

test("排队静默路径：SOUL 排队任务 #404 只告警不改派，普通排队任务 #405 正常改派", async () => {
  // worker-02 静默 50 分钟（超 40 分钟 SILENT 门槛）；两任务排队 20 分钟
  // （超 15 分钟 QUEUED 门槛）。worker-01 在岗可接手。
  writeData(makeData(mins(50),
    [task(404, "SOUL 更新：worker-02", "worker-02", "queued", 20),
     task(405, "普通排队任务", "worker-02", "queued", 20)],
    []));
  const beforeCreate = callsFor("bus_create_task").length;
  const r = await runAutoReassign();
  const soul = r.results.find((x) => x.taskId === 404);
  assert.ok(soul, JSON.stringify(r.results));
  assert.equal(soul.outcome, "alert-only");
  assert.equal(soul.condition, "member-silent");
  assert.equal(soul.soulSkipped, true);
  const normal = r.results.find((x) => x.taskId === 405);
  assert.ok(normal, JSON.stringify(r.results));
  assert.equal(normal.outcome, "reassigned");
  assert.equal(normal.to, "worker-01");
  assert.equal(callsFor("bus_create_task").length, beforeCreate + 1);
  const created = callsFor("bus_create_task").slice(-1)[0];
  assert.equal(created.args.title, "普通排队任务");
  const list = await getAudit();
  assert.equal(auditOf(list, "auto-reassign-skipped", 404).length, 1,
    JSON.stringify(list));
});

test("前缀精确：标题「SOUL 更新说明」（无全角冒号）不算专属任务，正常改派", async () => {
  writeData(makeData(NOW,
    [task(403, "SOUL 更新说明", "worker-02", "claimed", 50)],
    [claimEvent(403, "worker-02", 40)]));
  const r = await runAutoReassign();
  const row = r.results.find((x) => x.taskId === 403);
  assert.ok(row, JSON.stringify(r.results));
  assert.equal(row.outcome, "reassigned", JSON.stringify(row));
  assert.equal(row.soulSkipped, undefined);
  assert.equal(row.to, "worker-01");
  const list = await getAudit();
  assert.equal(auditOf(list, "auto-reassign-skipped", 403).length, 0,
    JSON.stringify(list));
});

test("下发正文首行含防线：dispatch 给 worker-01 的任务正文首行即防线", async () => {
  writeData(makeData(NOW, [], []));
  fs.writeFileSync(path.join(tmp, "souls.json"), JSON.stringify([
    { name: "worker-01", soul: "假 SOUL 文本", status: "未下发",
      taskId: null, dispatchedAt: null, effectiveAt: null, updatedAt: NOW },
  ]));
  const before = callsFor("bus_create_task").length;
  const r = await req("POST", "/api/soul/dispatch", { name: "worker-01", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.title, "SOUL 更新：worker-01");
  assert.equal(callsFor("bus_create_task").length, before + 1);
  const created = callsFor("bus_create_task").slice(-1)[0];
  assert.equal(created.args.assignee, "worker-01");
  const firstLine = String(created.args.body).split("\n")[0];
  assert.equal(firstLine,
    "此任务只由 worker-01 执行；如果你不是 worker-01，不要执行，立即回报。");
  assert.ok(String(created.args.body).includes("假 SOUL 文本"));
});
