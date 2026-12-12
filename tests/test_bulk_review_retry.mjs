// test_bulk_review_retry.mjs — 批量评审写回超时后读回确认再重试（任务 #484）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-bulk-review-retry.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；假中转维护任务留言
// 状态，可模拟写回超时（先落留言、12 秒后才回包，服务端 busCall 10 秒
// 到时断开）、确认读回首次失败、确认读回两次都失败、读回慢响应（12 秒）。
// 覆盖：1 写回超时＋确认读回首次失败→重试后 deduped=true 且只写本地一次；
// 2 两次读回都失败→批量结果为“写回未确认”，不是失败，不写本地、不重复留言，
//   记可见日志；3 读回慢响应 12 秒→30 秒读回超时下仍确认 deduped；
// 4 写回真失败仍回 "review write-back failed"；5 批量正常过审回归；
// 6 预检读回失败重试一次回归（#445）；7 单条接口写回未确认回 502 且正文
//   加以区分；8 批量汇总审计单列未确认数；9 node --check 通过；
// 10 diff 只动写回确认相关处（与 server-v55.mjs 基线比）。
// 运行：node --test tests/test_bulk_review_retry.mjs
// 同套测试跑未改的 v55 基线，1、2、3、7、10 五项新断言应失败，证明能检出缺陷：
//   SERVER_UNDER_TEST=$PWD/server-v55.mjs node --test tests/test_bulk_review_retry.mjs
// （与 server-bulk-review-retry.mjs、server-v55.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const SERVER_FILE = process.env.SERVER_UNDER_TEST
  || path.join(ROOT, "server-bulk-review-retry.mjs");
const BASELINE_FILE = path.join(ROOT, "server-v55.mjs");
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const NOW = new Date().toISOString();

// 假中转任务状态：id -> { id, status, comments: [{by, body, at}] }
const fakeTasks = new Map();
function resetFake(ids) {
  fakeTasks.clear();
  for (const id of ids) fakeTasks.set(id, { id, status: "done", comments: [] });
}
let commentMode = "ok"; // ok | timeout
let failCommentIds = new Set();
let listFailCount = 0; // 接下来 N 次 bus_list_tasks 回 isError
let listDelayOnceMs = 0; // 下一次 bus_list_tasks 延迟这么久才回
let armListFailAfterComment = 0; // 写回超时留言落地后，让接下来 N 次读回失败
let armListDelayAfterComment = 0; // 写回超时留言落地后，让下一次读回延迟这么久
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
      if (listFailCount > 0) {
        listFailCount -= 1;
        return reply({ isError: true, content: [{ text: "list failed" }] });
      }
      if (listDelayOnceMs > 0) {
        const delay = listDelayOnceMs;
        listDelayOnceMs = 0;
        setTimeout(() => reply({ content: [{ text: JSON.stringify(
          { tasks: [...fakeTasks.values()] }) }] }), delay);
        return;
      }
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
        // 读回模拟在此布防：预检已在写回前完成，不受影响。
        if (armListFailAfterComment > 0) listFailCount = armListFailAfterComment;
        if (armListDelayAfterComment > 0) listDelayOnceMs = armListDelayAfterComment;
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-484-review-retry-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");
const auditFile = path.join(tmp, "audit.json");
const fixtureTasks = [423, 424, 425, 426, 427, 428, 429, 430].map((id) => (
  { assignee: "worker-01", comments: [], id, status: "done", title: `#${id}` }));

function makeData() {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: fixtureTasks,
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
function listCalls() { return busCalls.filter((c) => c.name === "bus_list_tasks"); }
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
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  writeData();
  resetReviews();
  resetAudit();
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-bulk-review-retry.mjs");
  fs.copyFileSync(SERVER_FILE, serverFile);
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
  listFailCount = 0;
  listDelayOnceMs = 0;
  armListFailAfterComment = 0;
  armListDelayAfterComment = 0;
}

test("1 写回超时＋确认读回首次失败：重试后 deduped=true，只写本地一次，不重复留言", async () => {
  resetAll([424]);
  commentMode = "timeout";
  armListFailAfterComment = 1;
  const beforeComments = commentCalls().length;
  const beforeLists = listCalls().length;
  const t0 = Date.now();
  const r = await bulk([424], "approved");
  const elapsed = Date.now() - t0;
  assert.ok(elapsed >= 9000, `超时路径应等满 10 秒 busCall 超时，实际 ${elapsed}ms`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results.length, 1);
  assert.equal(r.json.results[0].ok, true, JSON.stringify(r.json.results));
  assert.equal(r.json.results[0].deduped, true, JSON.stringify(r.json.results));
  assert.equal(r.json.results[0].unconfirmed, undefined, JSON.stringify(r.json.results));
  assert.equal(commentCalls().length, beforeComments + 1, "确认重试不得再写回");
  assert.equal(verdictCount(424, "评审：过审"), 1, "中转只应有 1 条过审留言");
  assert.ok(listCalls().length >= beforeLists + 3, "预检 1 次＋确认 2 次，读回应至少 3 次");
  assert.equal(Object.keys(readReviews()).length, 1, "本地只写一次");
  assert.equal(readReviews()["424"].status, "approved");
  assert.equal(readAudit().filter((a) => a.action === "review.approved").length, 1, "本地审计只记一次过审");
});

test("2 两次读回都失败：批量结果为“写回未确认”，不是失败，不写本地、不重复留言、记可见日志", async () => {
  resetAll([424]);
  commentMode = "timeout";
  armListFailAfterComment = 2;
  const beforeComments = commentCalls().length;
  const logBefore = childLog.length;
  const t0 = Date.now();
  const r = await bulk([424], "approved");
  const elapsed = Date.now() - t0;
  assert.ok(elapsed >= 9000, `超时路径应等满 10 秒 busCall 超时，实际 ${elapsed}ms`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results.length, 1);
  const item = r.json.results[0];
  assert.equal(item.ok, false, JSON.stringify(item));
  assert.equal(item.unconfirmed, true, JSON.stringify(item));
  assert.equal(item.status, "写回未确认", JSON.stringify(item));
  assert.equal(item.error, "review write-back unconfirmed", JSON.stringify(item));
  assert.equal(item.deduped, false, JSON.stringify(item));
  assert.equal(commentCalls().length, beforeComments + 1, "未确认不得重试写回");
  assert.equal(verdictCount(424, "评审：过审"), 1, "留言已落地 1 条，不得重复写");
  assert.equal(readReviews()["424"], undefined, "未确认不得写本地");
  assert.equal(readAudit().filter((a) => a.action === "review.approved").length, 0, "未确认不得记过审审计");
  const newLog = childLog.slice(logBefore);
  assert.ok(newLog.includes("review write-back unconfirmed: task:424"), `应记可见日志，新增日志：${newLog}`);
  const bulks = readAudit().filter((a) => a.action === "review.bulk");
  assert.equal(bulks.length, 1);
  assert.ok(bulks[0].detail.includes("未确认 1"), bulks[0].detail);
  assert.ok(bulks[0].detail.includes("失败 0"), bulks[0].detail);
});

test("3 读回慢响应 12 秒：30 秒读回超时下仍确认 deduped=true", async () => {
  resetAll([424]);
  commentMode = "timeout";
  armListDelayAfterComment = 12000;
  const t0 = Date.now();
  const r = await bulk([424], "approved");
  const elapsed = Date.now() - t0;
  assert.ok(elapsed >= 20000, `写回超时 10 秒＋读回慢响应 12 秒，实际 ${elapsed}ms`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true, JSON.stringify(r.json.results));
  assert.equal(r.json.results[0].deduped, true, JSON.stringify(r.json.results));
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
});

test("4 写回真失败仍回 review write-back failed：失败项不写本地，成功项照常", async () => {
  resetAll([423, 424]);
  failCommentIds = new Set([424]);
  const r = await bulk([423, 424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true);
  assert.equal(r.json.results[1].ok, false);
  assert.equal(r.json.results[1].deduped, false);
  assert.equal(r.json.results[1].error, "review write-back failed");
  assert.equal(r.json.results[1].unconfirmed, undefined, JSON.stringify(r.json.results));
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(verdictCount(424, "评审：过审"), 0);
  assert.equal(readReviews()["423"].status, "approved");
  assert.equal(readReviews()["424"], undefined);
  failCommentIds = new Set();
});

test("5 批量正常过审回归：200，每项 ok 且 deduped=false，中转各 1 条留言，本地 2 条", async () => {
  resetAll([423, 424]);
  const before = commentCalls().length;
  const r = await bulk([423, 424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results.length, 2);
  assert.ok(r.json.results.every((x) => x.ok === true && x.deduped === false), JSON.stringify(r.json.results));
  assert.equal(commentCalls().length, before + 2);
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 2);
});

test("6 预检读回失败重试一次回归（#445）：首次读回失败后预检重试成功，照常写回", async () => {
  resetAll([423]);
  listFailCount = 1;
  const before = commentCalls().length;
  const r = await bulk([423], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true, JSON.stringify(r.json.results));
  assert.equal(r.json.results[0].deduped, false, JSON.stringify(r.json.results));
  assert.equal(commentCalls().length, before + 1);
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(readReviews()["423"].status, "approved");
});

test("7 单条接口写回未确认：回 502，但正文以 unconfirmed 与 status 区分，不与写回失败混同", async () => {
  resetAll([426]);
  commentMode = "timeout";
  armListFailAfterComment = 2;
  const r = await review(426, "approved");
  assert.equal(r.status, 502, JSON.stringify(r.json));
  assert.equal(r.json.error, "review write-back unconfirmed", JSON.stringify(r.json));
  assert.equal(r.json.unconfirmed, true, JSON.stringify(r.json));
  assert.equal(r.json.status, "写回未确认", JSON.stringify(r.json));
  assert.equal(verdictCount(426, "评审：过审"), 1, "留言已落地 1 条");
  assert.equal(readReviews()["426"], undefined, "未确认不得写本地");
});

test("8 批量汇总审计单列未确认数：未确认 1 项的批量，汇总含“未确认 1，失败 0”", async () => {
  resetAll([424]);
  commentMode = "timeout";
  armListFailAfterComment = 2;
  const r = await bulk([424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const bulks = readAudit().filter((a) => a.action === "review.bulk");
  assert.equal(bulks.length, 1);
  assert.ok(bulks[0].detail.includes("共 1 项"), bulks[0].detail);
  assert.ok(bulks[0].detail.includes("成功 0"), bulks[0].detail);
  assert.ok(bulks[0].detail.includes("未确认 1"), bulks[0].detail);
  assert.ok(bulks[0].detail.includes("失败 0"), bulks[0].detail);
});

test("9 node --check 通过", () => {
  execFileSync(process.execPath, ["--check", SERVER_FILE], { stdio: "pipe" });
});

test("10 diff 只动写回确认相关处：与 server-v55.mjs 基线比，每个改动块都在允许范围内", () => {
  const src = fs.readFileSync(SERVER_FILE, "utf8");
  // #1030：v55 基线已删，diff 无从比起；基线缺失时改查现行 server 接线：
  // #484 写回读回确认 helpers 仍在。
  if (!fs.existsSync(BASELINE_FILE)) {
    const cur = [path.join(ROOT, "console", "server.mjs"),
      path.join(ROOT, "server.mjs")].find(p => fs.existsSync(p));
    assert.ok(cur, "现行 server.mjs 未找到");
    const curSrc = fs.readFileSync(cur, "utf8");
    for (const marker of ["async function fetchTaskForReview(",
      "async function applyReview(", '"/api/review/bulk"']) {
      assert.ok(curSrc.includes(marker), `现行 server 缺 #484 接线：${marker}`);
    }
    return;
  }
  // diff 有差异时退出码为 1，属预期：取其 stdout 继续判定。
  let diff;
  try {
    diff = execFileSync("diff", ["-u", BASELINE_FILE, SERVER_FILE], { encoding: "utf8" });
  } catch (e) {
    assert.equal(e.status, 1, "diff 应以退出码 1 表示有差异");
    diff = e.stdout;
  }
  // 允许范围：行号区间（新文件内），由函数/处理段边界算出。
  const lineOf = (needle, from = 0) => {
    const i = src.indexOf(needle, from);
    assert.ok(i >= 0, `未找到：${needle}`);
    return src.slice(0, i).split("\n").length;
  };
  const fnEnd = (startLine) => {
    const lines = src.split("\n");
    for (let i = startLine; i < lines.length; i++) {
      if (lines[i] === "}") return i + 1;
    }
    throw new Error("函数结尾未找到");
  };
  const ranges = [];
  // 文件头注释：从 #484 注释块起到“只读 GhostBus”行之前。
  ranges.push([lineOf("// 任务 #484：批量评审写回超时后读回确认再重试"),
    lineOf("// 只读 GhostBus 数据文件") - 1]);
  // busCall：函数起止。
  ranges.push([lineOf("async function busCall("), fnEnd(lineOf("async function busCall("))]);
  // fetchTaskForReview：#484 注释块起，函数结尾止。
  ranges.push([lineOf("// 任务 #484：写回后读回确认也重试一次"),
    fnEnd(lineOf("async function fetchTaskForReview("))]);
  // applyReview：#436 注释块起，函数结尾止。
  ranges.push([lineOf("// 任务 #436：批量评审服务端"),
    fnEnd(lineOf("async function applyReview("))]);
  // 单条 /api/review handler：从 POST 分支起到批量 handler 注释之前。
  ranges.push([lineOf('if (url.pathname === "/api/review" && req.method === "POST")'),
    lineOf("  // 任务 #436：批量评审。入参") - 1]);
  // 批量 /api/review/bulk handler：从批量注释起到 owner-decision handler 之前。
  ranges.push([lineOf("  // 任务 #436：批量评审。入参"),
    lineOf('  if (url.pathname === "/api/review/owner-decision"') - 1]);
  const hunks = [...diff.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)];
  assert.ok(hunks.length > 0, "与基线无改动，diff 为空");
  // 逐块解析：只校验新增行（+ 行）落在允许区间；hunk 自带的 3 行上下文
  // 不计入（上下文行可能落在区间外，那只是 diff 的显示需要）。
  const hunkBodies = diff.split(/^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@$/m).slice(1);
  assert.equal(hunkBodies.length, hunks.length, "hunk 解析数量不一致");
  hunkBodies.forEach((body, i) => {
    let line = Number(hunks[i][1]);
    for (const l of body.split("\n")) {
      if (l.startsWith("+++") || l.startsWith("---") || l.startsWith("\\")) continue;
      if (l.startsWith("+")) {
        const inside = ranges.some(([a, b]) => line >= a && line <= b);
        assert.ok(inside, `新增行 ${line} 超出写回确认相关范围，允许区间：${JSON.stringify(ranges)}`);
        line++;
      } else if (l.startsWith("-")) {
        // 删除行不占新文件行号
      } else if (l !== "") {
        line++; // 上下文行占新文件行号
      }
    }
  });
});
