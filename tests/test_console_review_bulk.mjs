// test_console_review_bulk.mjs — 批量评审服务端（任务 #436）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-review-bulk.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；假中转维护任务留言
// 状态，可模拟写回超时（先落留言、12 秒后才回包，服务端 busCall 10 秒
// 到时断开）、指定任务写回失败未落地。
// 覆盖：批量过审两件各 1 条留言、连续批量两次不重复（含同一批内重复
// 任务号）、驳回带原因、空 ids 回 400、超 50 回 400、decision 非法回
// 400、驳回无原因回 400、单项失败不中断其余、写回失败单项记 error、
// 每项审计加一条 review.bulk 汇总、单条 /api/review 回归、批量写回
// 超时读回确认、diff 范围只动批量相关处。
// 运行：node --test tests/test_console_review_bulk.mjs
// （与 server-review-bulk.mjs、server-v46.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pickPorts, listenStubsWithRetry } from "./stub_ports.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const NOW = new Date().toISOString();

// 假中转任务状态：id -> { id, status, comments: [{by, body, at}] }
const fakeTasks = new Map();
function resetFake(ids) {
  fakeTasks.clear();
  for (const id of ids) fakeTasks.set(id, { id, status: "done", comments: [] });
}
let commentMode = "ok"; // ok | timeout
let failCommentIds = new Set();
let listFail = false;
const busCalls = [];
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const reply = (obj) => {
      try {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result: obj }));
      } catch {}
    };
    if (name === "bus_list_tasks") {
      if (listFail) return reply({ isError: true, content: [{ text: "list failed" }] });
      return reply({ content: [{ text: JSON.stringify(
        { tasks: [...fakeTasks.values()] }) }] });
    }
    if (name === "bus_comment_task") {
      if (failCommentIds.has(Number(args.id))) {
        return reply({ isError: true, content: [{ text: "comment failed" }] });
      }
      const t = fakeTasks.get(Number(args.id));
      if (t) t.comments.push({ by: args.agent, body: args.body, at: NOW });
      if (commentMode === "timeout") {
        // 留言已落地，响应 12 秒后才回：服务端 busCall 10 秒超时先断开。
        res.on("error", () => {});
        setTimeout(() => reply({ content: [{ text: JSON.stringify({ ok: true }) }] }), 12000);
        return;
      }
      return reply({ content: [{ text: JSON.stringify({ ok: true }) }] });
    }
    return reply({ content: [{ text: JSON.stringify({ ok: true }) }] });
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-436-review-bulk-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");
const auditFile = path.join(tmp, "audit.json");
const fixture = JSON.parse(fs.readFileSync(
  path.join(HERE, "fixtures", "review-bulk-tasks.json"), "utf8"));

function makeData() {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: fixture.tasks,
    messages: [], events: [], files: {},
  };
}
function writeData() { fs.writeFileSync(dataFile, JSON.stringify(makeData())); }
function readReviews() {
  try { return JSON.parse(fs.readFileSync(reviewsFile, "utf8")); } catch { return {}; }
}
function readAudit() {
  try { return JSON.parse(fs.readFileSync(auditFile, "utf8")); } catch { return []; }
}
function resetReviews() { fs.writeFileSync(reviewsFile, "{}"); }
function resetAudit() { fs.writeFileSync(auditFile, "[]"); }
function commentCalls() { return busCalls.filter((c) => c.name === "bus_comment_task"); }
function verdictCount(id, line) {
  const t = fakeTasks.get(id);
  if (!t) return 0;
  return t.comments.filter((c) => String(c.body || "").split("\n")[0].trim().startsWith(line)).length;
}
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
async function bulk(ids, decision, extra = {}) {
  return req("POST", "/api/review/bulk", { ids, decision, by: "总管", ...extra });
}
async function review(id, decision, extra = {}) {
  return req("POST", "/api/review", { id, decision, by: "总管", ...extra });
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
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus],
    () => ({ PORT, BUS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; });
  writeData();
  resetReviews();
  resetAudit();
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-review-bulk.mjs");
  fs.copyFileSync(path.join(ROOT, "server-review-bulk.mjs"), serverFile);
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

function resetAll(ids) {
  resetFake(ids);
  resetReviews();
  resetAudit();
  commentMode = "ok";
  failCommentIds = new Set();
  listFail = false;
}

test("1 批量过审两件：200，每项 ok 且 deduped=false，中转各 1 条留言，本地 2 条", async () => {
  resetAll([423, 424]);
  const before = commentCalls().length;
  const r = await bulk([423, 424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results.length, 2);
  assert.deepEqual(r.json.results.map((x) => x.id), [423, 424]);
  assert.ok(r.json.results.every((x) => x.ok === true && x.deduped === false), JSON.stringify(r.json.results));
  assert.equal(commentCalls().length, before + 2);
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 2);
  assert.equal(readReviews()["423"].status, "approved");
  assert.equal(readReviews()["424"].status, "approved");
});

test("2 连续批量两次不重复：第二次每项 deduped=true，中转仍各 1 条；同一批内重复任务号也不写第二条", async () => {
  resetAll([423, 424]);
  const r1 = await bulk([423, 424], "approved");
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  const before = commentCalls().length;
  const r2 = await bulk([423, 424], "approved");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.ok(r2.json.results.every((x) => x.ok === true && x.deduped === true), JSON.stringify(r2.json.results));
  assert.equal(commentCalls().length, before, "第二次批量不得再写回");
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 2);
  const r3 = await bulk([423, 423], "approved");
  assert.equal(r3.status, 200, JSON.stringify(r3.json));
  assert.ok(r3.json.results.every((x) => x.ok === true && x.deduped === true), JSON.stringify(r3.json.results));
  assert.equal(commentCalls().length, before, "同一批内重复任务号不得写第二条");
  assert.equal(verdictCount(423, "评审：过审"), 1);
});

test("3 驳回带原因：每项写驳回留言，本地记 rejected 与原因", async () => {
  resetAll([425]);
  const r = await bulk([425], "rejected", { note: "质量不达标" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true);
  assert.equal(r.json.results[0].deduped, false);
  assert.equal(verdictCount(425, "评审：驳回"), 1);
  assert.equal(readReviews()["425"].status, "rejected");
  assert.equal(readReviews()["425"].note, "质量不达标");
  const body = fakeTasks.get(425).comments[0].body;
  assert.ok(body.includes("原因：质量不达标"), body);
});

test("4 空 ids 回 400，不写回、不写本地、不记审计", async () => {
  resetAll([423]);
  const before = commentCalls().length;
  const r = await bulk([], "approved");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(Object.keys(readReviews()).length, 0);
  assert.equal(readAudit().filter((a) => a.action === "review.bulk").length, 0);
});

test("5 超 50 个回 400，不写回、不写本地", async () => {
  resetAll([423]);
  const ids = Array.from({ length: 51 }, (_, i) => 423 + (i % 8));
  const before = commentCalls().length;
  const r = await bulk(ids, "approved");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(Object.keys(readReviews()).length, 0);
});

test("6 decision 非法回 400，不写回", async () => {
  resetAll([423]);
  const before = commentCalls().length;
  const r = await bulk([423], "maybe");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(readReviews()["423"], undefined);
});

test("7 驳回无原因回 400，不写回、不写本地", async () => {
  resetAll([425]);
  const before = commentCalls().length;
  const r = await bulk([425], "rejected", { note: "  " });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(readReviews()["425"], undefined);
});

test("8 单项失败不中断其余：不存在的任务记 error，其余照常成功", async () => {
  resetAll([423]);
  const r = await bulk([999, 423], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results.length, 2);
  assert.equal(r.json.results[0].id, 999);
  assert.equal(r.json.results[0].ok, false);
  assert.equal(r.json.results[0].error, "task not done");
  assert.equal(r.json.results[1].ok, true);
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(readReviews()["423"].status, "approved");
  assert.equal(readReviews()["999"], undefined);
});

test("9 写回失败单项记 error 不中断其余：失败项不写本地，成功项照常", async () => {
  resetAll([423, 424]);
  failCommentIds = new Set([424]);
  const r = await bulk([423, 424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true);
  assert.equal(r.json.results[1].ok, false);
  assert.equal(r.json.results[1].deduped, false);
  assert.equal(r.json.results[1].error, "review write-back failed");
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(verdictCount(424, "评审：过审"), 0);
  assert.equal(readReviews()["423"].status, "approved");
  assert.equal(readReviews()["424"], undefined);
  failCommentIds = new Set();
});

test("10 审计：每项写 review.approved，另记一条 review.bulk 汇总", async () => {
  resetAll([423, 424]);
  const r = await bulk([423, 424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const audit = readAudit();
  assert.equal(audit.filter((a) => a.action === "review.approved").length, 2);
  const bulks = audit.filter((a) => a.action === "review.bulk");
  assert.equal(bulks.length, 1);
  assert.equal(bulks[0].target, "review:bulk");
  assert.ok(bulks[0].detail.includes("共 2 项"), bulks[0].detail);
  assert.ok(bulks[0].detail.includes("成功 2"), bulks[0].detail);
  const r2 = await bulk([999], "approved");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  const bulks2 = readAudit().filter((a) => a.action === "review.bulk");
  assert.equal(bulks2.length, 2, "失败项在内的批量也应记汇总");
  assert.ok(bulks2[1].detail.includes("失败 1"), bulks2[1].detail);
});

test("11 单条回归：POST /api/review 仍回 200、响应与旧格式一致（无 ok 字段）", async () => {
  resetAll([426]);
  const r = await review(426, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.id, 426);
  assert.equal(r.json.status, "approved");
  assert.equal(r.json.deduped, false);
  assert.equal("ok" in r.json, false, "单条响应不应多出 ok 字段");
  assert.equal(verdictCount(426, "评审：过审"), 1);
  const r2 = await review(999, "approved");
  assert.equal(r2.status, 400, JSON.stringify(r2.json));
  const r3 = await review(426, "rejected", { note: "" });
  assert.equal(r3.status, 400, JSON.stringify(r3.json));
});

test("12 批量写回超时读回确认：留言已落地、响应 12 秒后才回，批量仍回 200 且 deduped=true", async () => {
  resetAll([424]);
  commentMode = "timeout";
  const t0 = Date.now();
  const r = await bulk([424], "approved");
  const elapsed = Date.now() - t0;
  assert.ok(elapsed >= 9000, `超时路径应等满 10 秒 busCall 超时，实际 ${elapsed}ms`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true);
  assert.equal(r.json.results[0].deduped, true);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  commentMode = "ok";
});

test("13 diff 只动批量相关处：去掉新增 helper、还原单条 handler 后与基线逐字节一致", () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, "server-review-bulk.mjs"), "utf8");
  // #1030：v46 基线已删，逐字节还原无从比起；基线缺失时改查现行
  // server 接线：#436 applyReview 与批量 handler 仍在。
  if (!fs.existsSync(path.join(ROOT, "server-v46.mjs"))) {
    const cur = [path.join(ROOT, "console", "server.mjs"),
      path.join(ROOT, "server.mjs")].find(p => fs.existsSync(p));
    assert.ok(cur, "现行 server.mjs 未找到");
    const curSrc = fs.readFileSync(cur, "utf8");
    for (const marker of ["async function applyReview(",
      '"/api/review/bulk"', '"/api/review"']) {
      assert.ok(curSrc.includes(marker), `现行 server 缺 #436 接线：${marker}`);
      assert.ok(serverSrc.includes(marker), `改后快照缺：${marker}`);
    }
    return;
  }
  const base = fs.readFileSync(path.join(ROOT, "server-v46.mjs"), "utf8");
  let reverted = serverSrc;
  // 去掉 #436 新增的 helper 块（注释 + 常量 + applyReview）。
  const hStart = reverted.indexOf("\n// 任务 #436：批量评审服务端");
  assert.ok(hStart >= 0, "helper 块未找到");
  const fnStart = reverted.indexOf("async function applyReview(id, decision, by, note) {", hStart);
  assert.ok(fnStart > hStart, "applyReview 未找到");
  const fnEnd = reverted.indexOf("\n}\n", fnStart);
  assert.ok(fnEnd > fnStart, "applyReview 结尾未找到");
  reverted = reverted.slice(0, hStart) + reverted.slice(fnEnd + 3);
  // 还原单条 handler：基线中从 const d = readData() 到 GET /api/review 之前
  // 的整段（旧单条后半段），替换改后文件中从 #436 注释到 GET handler 之前
  // 的整段（新单条后半段 + 整个批量 handler）。
  const postStart = base.indexOf('if (url.pathname === "/api/review" && req.method === "POST")');
  const oldMidStart = base.indexOf("      const d = readData();", postStart);
  const getStart = base.indexOf('  if (url.pathname === "/api/review") {', postStart);
  assert.ok(oldMidStart > 0 && getStart > oldMidStart, "基线 handler 边界未找到");
  const oldMiddle = base.slice(oldMidStart, getStart);
  const newStart = reverted.indexOf("      // 任务 #436：单条评审走共用流程 applyReview");
  const newEnd = reverted.indexOf('  if (url.pathname === "/api/review") {', newStart);
  assert.ok(newStart >= 0 && newEnd > newStart, "改后 handler 边界未找到");
  reverted = reverted.slice(0, newStart) + oldMiddle + reverted.slice(newEnd);
  assert.equal(reverted, base, "还原后与基线不一致：改动超出批量评审范围");
});
