// test_console_bulk_ops_762.mjs — 控制台任务批量操作测试（任务 #762）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-bulk-762.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；bus_create_task
// 返回递增 id，可按需模拟取消失败。覆盖：批量取消 3 件、批量改派 2 件、
// 非法 id 跳过、空列表 400、非法 action/超 50/改派缺 assignee 400、
// 取消中转失败记 failed 不中断整批、改派目标非法逐项 failed、
// 改派默认 reason、改派已终态任务跳过；另断言逐项审计
// （task.bulk-cancelled / task.bulk-reassigned）与汇总审计 task.bulk。
// 运行：node --test tests/test_console_bulk_ops_762.mjs
// 跑基线对照：TEST_SERVER_SRC=server-v89.mjs node --test tests/test_console_bulk_ops_762.mjs
// （基线无 /api/tasks/bulk 路由，预期 9 项 0 过，证明测试能检出改动）。
// （与 server-bulk-762.mjs / server-v89.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测服务端：默认批量版；TEST_SERVER_SRC 可改成 server-v89.mjs 跑基线对照。
const SERVER_SRC = process.env.TEST_SERVER_SRC || "server-bulk-762.mjs";
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const NOW = new Date().toISOString();

function makeData(tasks) {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: tasks || [], messages: [], events: [], files: {},
  };
}
const T = (id, status, assignee = "worker-01") => ({
  id, title: `批量测试任务 ${id}`, body: `正文 ${id}`,
  assignee, claimedBy: status === "claimed" ? assignee : null,
  status, createdAt: NOW, updatedAt: NOW,
});

// 假中转：只认 JSON-RPC tools/call，记录每次调用；bus_create_task 返回
// 递增 id；failCancelIds 里的 id 调 bus_cancel_task 返回 isError，模拟取消失败。
const busCalls = [];
let nextTaskId = 900;
const failCancelIds = new Set();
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
    if (name === "bus_cancel_task" && failCancelIds.has(args.id)) {
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
        result: { isError: true, content: [{ text: "cancel failed" }] } }));
      return;
    }
    const result = name === "bus_create_task" ? { id: nextTaskId++ } : { ok: true };
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify(result) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-console-bulk-762-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData(tasks) {
  fs.writeFileSync(dataFile, JSON.stringify(makeData(tasks)));
}
function calls(name) {
  return busCalls.filter((c) => c.name === name);
}
async function audit() {
  const r = await fetch(BASE + "/api/audit?limit=100");
  return (await r.json()).audit;
}
function auditsOf(list, action) {
  return list.filter((a) => a.action === action);
}
async function bulk(body) {
  const r = await fetch(BASE + "/api/tasks/bulk", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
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
  writeData([]);
  fs.writeFileSync(path.join(tmp, "usage.json"),
    JSON.stringify({ members: [{ name: "worker-02", week_pct: 10 }], pause_at_pct: 95 }));
  fs.writeFileSync(path.join(tmp, "dispatch-pause.json"), "[]");
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-bulk-762.mjs");
  fs.copyFileSync(path.join(HERE, "..", SERVER_SRC), serverFile);
  // v89 起服务端 import ./server-usage-nudge-writeback.mjs（任务 #690）：
  // 与批量操作无关，测试只放同款桩（任务 #706 同法），不从共享区取原文件。
  fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
    "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n"
    + "export function writeUsageFile() {}\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n");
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

test("批量取消 3 件：逐个取消、记审计、汇总计数全对", async () => {
  writeData([T(101, "queued"), T(102, "claimed"), T(103, "queued")]);
  const beforeCancel = calls("bus_cancel_task").length;
  const beforeAudit = auditsOf(await audit(), "task.bulk-cancelled").length;
  const r = await bulk({ ids: [101, 102, 103], action: "cancel", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.deepEqual(r.json.counts, { total: 3, ok: 3, skipped: 0, failed: 0 });
  assert.deepEqual(r.json.results.map((x) => [x.id, x.outcome]),
    [[101, "cancelled"], [102, "cancelled"], [103, "cancelled"]]);
  assert.equal(calls("bus_cancel_task").length, beforeCancel + 3, JSON.stringify(busCalls));
  assert.deepEqual(calls("bus_cancel_task").slice(-3).map((c) => c.args.id), [101, 102, 103]);
  assert.ok(calls("bus_cancel_task").slice(-3).every((c) => c.args.agent === "console"));
  const after = auditsOf(await audit(), "task.bulk-cancelled");
  assert.equal(after.length, beforeAudit + 3, JSON.stringify(await audit()));
  // /api/audit 按时间倒序：最新 3 条即本次的，集合比较（同毫秒时序不保证）。
  assert.deepEqual(after.slice(0, 3).map((a) => a.target).sort(),
    ["task:101", "task:102", "task:103"]);
  const summary = auditsOf(await audit(), "task.bulk")[0];
  assert.ok(summary && summary.target === "task:bulk", JSON.stringify(await audit()));
  assert.match(summary.detail, /共 3 项，成功 3/);
});

test("批量改派 2 件：复用单任务改派流程、记批量审计、不记单任务审计", async () => {
  writeData([T(111, "queued"), T(112, "claimed")]);
  const beforeCreate = calls("bus_create_task").length;
  const beforeRe = auditsOf(await audit(), "task.bulk-reassigned").length;
  const beforeSingle = auditsOf(await audit(), "task.reassigned").length;
  const r = await bulk({ ids: [111, 112], action: "reassign",
    assignee: "worker-02", reason: "批量改派测试", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.counts, { total: 2, ok: 2, skipped: 0, failed: 0 });
  assert.equal(r.json.assignee, "worker-02");
  assert.deepEqual(r.json.results.map((x) => [x.id, x.outcome]),
    [[111, "reassigned"], [112, "reassigned"]]);
  assert.ok(r.json.results.every((x) => typeof x.newTaskId === "number"
    && x.newTaskId >= 900 && x.fromAssignee === "worker-01"));
  assert.equal(calls("bus_create_task").length, beforeCreate + 2);
  assert.ok(calls("bus_create_task").slice(-2)
    .every((c) => c.args.assignee === "worker-02" && c.args.agent === "console"));
  assert.equal(calls("bus_comment_task").length >= 2, true);
  assert.equal(calls("bus_cancel_task").filter((c) => [111, 112].includes(c.args.id)).length, 2);
  const afterRe = auditsOf(await audit(), "task.bulk-reassigned");
  assert.equal(afterRe.length, beforeRe + 2, JSON.stringify(await audit()));
  assert.deepEqual(afterRe.slice(0, 2).map((a) => a.target).sort(),
    ["task:111", "task:112"]);
  assert.match(afterRe[0].detail, /改派给 worker-02/);
  // 批量改派只记 task.bulk-reassigned，不混记单任务的 task.reassigned。
  assert.equal(auditsOf(await audit(), "task.reassigned").length, beforeSingle);
});

test("非法 id 跳过：查无任务、非数字、已终态都记 skipped，不整体失败", async () => {
  writeData([T(101, "queued"), T(105, "done"), T(106, "cancelled")]);
  const beforeCancel = calls("bus_cancel_task").length;
  const r = await bulk({ ids: [101, 99999, "abc", 105, 106], action: "cancel" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.counts, { total: 5, ok: 1, skipped: 4, failed: 0 });
  assert.deepEqual(r.json.results.map((x) => [x.id, x.outcome, x.error]),
    [[101, "cancelled", undefined], [99999, "skipped", "no task"],
     ["abc", "skipped", "invalid id"], [105, "skipped", "task already finished"],
     [106, "skipped", "task already finished"]]);
  // 只有有效未终态的 101 真调了中转取消。
  assert.equal(calls("bus_cancel_task").length, beforeCancel + 1);
  assert.equal(calls("bus_cancel_task").at(-1).args.id, 101);
});

test("空列表 400：ids 为空数组或缺失都回 400，不调中转", async () => {
  writeData([T(101, "queued")]);
  const beforeCancel = calls("bus_cancel_task").length;
  for (const body of [{ ids: [], action: "cancel" }, { action: "cancel" }]) {
    const r = await bulk(body);
    assert.equal(r.status, 400, JSON.stringify(r.json));
    assert.ok(r.json.error, JSON.stringify(r.json));
  }
  assert.equal(calls("bus_cancel_task").length, beforeCancel, "空列表不得调中转");
});

test("请求非法 400：action 非法、超 50 项、改派缺 assignee", async () => {
  writeData([T(101, "queued")]);
  let r = await bulk({ ids: [101], action: "delete" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  r = await bulk({ ids: Array.from({ length: 51 }, (_, i) => 1000 + i), action: "cancel" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  r = await bulk({ ids: [101], action: "reassign" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  r = await bulk({ ids: [101], action: "reassign", assignee: "   " });
  assert.equal(r.status, 400, JSON.stringify(r.json));
});

test("取消中转失败记 failed 不中断整批：失败项无审计，其余照常取消", async () => {
  writeData([T(101, "queued"), T(102, "queued"), T(103, "queued")]);
  failCancelIds.add(102);
  const beforeAudit = auditsOf(await audit(), "task.bulk-cancelled").length;
  try {
    const r = await bulk({ ids: [101, 102, 103], action: "cancel" });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json.counts, { total: 3, ok: 2, skipped: 0, failed: 1 });
    assert.deepEqual(r.json.results.map((x) => [x.id, x.outcome]),
      [[101, "cancelled"], [102, "failed"], [103, "cancelled"]]);
    assert.equal(r.json.results[1].error, "cancel failed");
    const after = auditsOf(await audit(), "task.bulk-cancelled");
    assert.equal(after.length, beforeAudit + 2, JSON.stringify(await audit()));
    assert.deepEqual(after.slice(0, 2).map((a) => a.target).sort(),
      ["task:101", "task:103"]);
  } finally {
    failCancelIds.delete(102);
  }
});

test("改派目标非法逐项 failed：console 当目标不建任务、不记改派审计", async () => {
  writeData([T(111, "queued"), T(112, "queued")]);
  const beforeCreate = calls("bus_create_task").length;
  const beforeRe = auditsOf(await audit(), "task.bulk-reassigned").length;
  const r = await bulk({ ids: [111, 112], action: "reassign", assignee: "console", reason: "x" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.counts, { total: 2, ok: 0, skipped: 0, failed: 2 });
  assert.ok(r.json.results.every((x) => x.outcome === "failed" && x.error === "service-account"));
  assert.equal(calls("bus_create_task").length, beforeCreate, "非法目标不得建任务");
  assert.equal(auditsOf(await audit(), "task.bulk-reassigned").length, beforeRe);
  // 未知成员同样逐项 failed。
  const r2 = await bulk({ ids: [111], action: "reassign", assignee: "ghost-99", reason: "x" });
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(r2.json.results[0].outcome, "failed");
  assert.equal(r2.json.results[0].error, "unknown agent");
});

test("改派默认 reason：reason 缺省时留言用“批量改派”，改派照常成功", async () => {
  writeData([T(121, "queued")]);
  const beforeComment = calls("bus_comment_task").length;
  const r = await bulk({ ids: [121], action: "reassign", assignee: "worker-02" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].outcome, "reassigned");
  const comment = calls("bus_comment_task").at(-1);
  assert.equal(comment.args.id, 121);
  assert.match(comment.args.body, /批量改派/);
});

test("改派已终态任务跳过：done 任务不建新任务，有效任务照常改派", async () => {
  writeData([T(131, "queued"), T(132, "done")]);
  const beforeCreate = calls("bus_create_task").length;
  const r = await bulk({ ids: [131, 132], action: "reassign",
    assignee: "worker-02", reason: "批量改派测试" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.counts, { total: 2, ok: 1, skipped: 1, failed: 0 });
  assert.deepEqual(r.json.results.map((x) => [x.id, x.outcome]),
    [[131, "reassigned"], [132, "skipped"]]);
  assert.equal(r.json.results[1].error, "task already finished");
  assert.equal(calls("bus_create_task").length, beforeCreate + 1);
  assert.equal(calls("bus_create_task").at(-1).args.title, "批量测试任务 131");
});
