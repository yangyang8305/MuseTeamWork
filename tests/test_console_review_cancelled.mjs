// test_console_review_cancelled.mjs — 控制台评审已取消任务（任务 #663）。
// 基线 server-v71.mjs -> 改后 server-review-cancelled.mjs。
// 复用 #661 的桩 harness：假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实
// 改后服务端，起临时端口真实服务，发真实 HTTP 请求断言。
// 背景：控制台 POST /api/review 只认 done 状态的任务；#656 被自动改派取消后
// 总管已按实际产出验收通过（交付取回核对、全套测试通过），却走不了控制台评审，
// 评审记录与任务历史分在两处。修法：POST /api/review 允许对 cancelled 状态的
// 任务评审，请求须附总管核对证据 verifiedBy 与 evidence（如交付 sha256 与测试
// 结果）；本地 reviews.json 记 outcome approved-cancelled（与 approved 区分开）；
// 任务轨迹页（/api/task）显示该评审；无证据时回 400；done 任务路径不变（仍走
// 现有写回与 outcome）。写回中转与现有过审一致（任务上留「评审：过审」留言，
// 带总管核对说明）。只改评审相关处；不改自动改派、告警、用量代码；不部署。
// 覆盖：1 cancelled 带证据 200 且 outcome 为 approved-cancelled；
// 2 cancelled 无证据 400；3 cancelled 只有 verifiedBy、无 evidence 400；
// 4 cancelled 驳回 400（只接受过审）；5 done 照常（200、approved、无核对行）；
// 6 轨迹页 /api/task 显示该评审；7 重复评审写回只一条留言（deduped）；
// 8 GET /api/review 的 decided 含已取消过审任务、counts.approvedCancelled 为 1；
// 9 基线 v71 对照：同请求在基线返回 400 task not done（新行为失败）。
// 运行：node --test tests/test_console_review_cancelled.mjs
// （server-review-cancelled.mjs 在上一级目录；SERVER_UNDER_TEST 环境变量可指定
// 另一服务端文件，如基线 server-v71.mjs：用例 1/6/7/8/9 在基线分支中断言旧行为
// 400/无评审，其余用例两边行为一致；用例 1/6/7/8/9 的基线分支即对照新行为失败的证明。）
// 实测：改后服务端 9/9 通过；基线 v71 9 通过（用例 1/6/7/8/9 走基线分支断言旧行为）。
// （node:test，无外部依赖。）
// 任务 #727：挂起修复——原有 fetch 均无超时，被测服务接受连接但不响应时永久挂起
// （合跑 180 秒单文件超时杀掉，last_output 为 Promise resolution is still pending…）。
// 复现定位：黑洞服务（接受连接、永不响应）下，waitReady 与 req() 的无超时 fetch
// 均无限挂起、与合跑特征一致；修法只动本文件：所有 fetch 走 fetchWithTimeout
// （AbortSignal.timeout，超时即抛错），waitReady 加总时限，listen 加 error 拒绝，
// 停服等退出、3 秒不退改 SIGKILL。新增回归用例 10、11，原 9 项断言不动。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口随机重选（2026-12-09 19:49 轮：合跑 4 并发下十余文件共用
// 21000–32999 随机段，EADDRINUSE 即重选端口再试，见 before）。
let PORT = 21000 + Math.floor(Math.random() * 9999);
let BASE = `http://127.0.0.1:${PORT}`;
let BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
let WS_PORT = 23000 + Math.floor(Math.random() * 9999);
function pickPorts() {
  PORT = 21000 + Math.floor(Math.random() * 9999);
  BASE = `http://127.0.0.1:${PORT}`;
  BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
  WS_PORT = 23000 + Math.floor(Math.random() * 9999);
}
function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}
const T0 = Date.now();
const MIN = 60 * 1000;

// ---- 任务 #727：带超时的 fetch 与监听（挂起点快速失败） ----
// 单次请求超时 20 秒：正常请求 <1 秒，20 秒留足余量（含服务端写回重试）；
// waitReady 单次探测 2 秒、总时限 15 秒：冷启动慢也不超 15 秒即抛错。
const FETCH_TIMEOUT_MS = 20000;
const WAIT_READY_FETCH_MS = 2000;
const WAIT_READY_DEADLINE_MS = 15000;
async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
}
function listenAsync(server, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
}
const mins = (m) => new Date(T0 - m * MIN).toISOString();
const EVIDENCE = "交付 task-656/run_tests.py sha256 9cbda21c53b90e5c36525b32eecd35a749a09b1c7c56885fba3266af50fb8572；测试 10/10 通过";
const VERIFIED_BY = "总管";

// ---- 任务夹具 ----
function cancelledTask(id = 901) {
  return { id, title: "run_tests.py 逐文件跑有界并行", body: "交付 task-656/run_tests.py",
    assignee: "worker-01", claimedBy: "worker-01", status: "cancelled",
    createdAt: mins(120), updatedAt: mins(60), result: "交付 task-656/run_tests.py，全套测试通过",
    comments: [] };
}
function doneTask(id = 902) {
  return { id, title: "待评审任务", body: "已完成正文",
    assignee: "worker-01", claimedBy: "worker-01", status: "done",
    createdAt: mins(120), updatedAt: mins(60), result: "done ok", comments: [] };
}
function snapshotAgents() {
  return [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
  ];
}

// ---- 假中转：实时数据唯一来源（busTasks 即实时任务表） ----
const busCalls = [];
const busTasks = new Map();
function resetBus() { busCalls.length = 0; busTasks.clear(); }
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, comments: t.comments || [] })));
}
function commentsOf(id) { return busTasks.get(Number(id))?.comments || []; }
function mcpResult(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload) }] };
}
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const done = (result) => {
      if (res.destroyed) return;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
    };
    const errReply = (text) => done(
      { content: [{ type: "text", text }], isError: true });
    if (name === "bus_agents") { done(mcpResult({ agents: snapshotAgents() })); return; }
    if (name === "bus_list_tasks") {
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_inbox") { done(mcpResult({ messages: [] })); return; }
    if (name === "bus_sync") {
      done(mcpResult({ events: [], headSeq: 4411, truncated: false })); return;
    }
    if (name === "bus_comment_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.comments.push({ by: args.agent, body: args.body, at: new Date().toISOString() });
      done(mcpResult({ ok: true })); return;
    }
    if (name === "bus_heartbeat") { done(mcpResult({ ok: true })); return; }
    if (name === "bus_send") { done(mcpResult({ ok: true })); return; }
    done(mcpResult({ ok: true }));
  });
});

// ---- 假 fleet-ws：其余回空列表 ----
const ws = http.createServer((req, res) => {
  req.on("data", () => {});
  req.on("end", () => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, files: [] }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-663-review-cancelled-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
let journalSeq = 0;

async function req(method, p, body) {
  const r = await fetchWithTimeout(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
async function postReview(input) { return req("POST", "/api/review", input); }
function readReviews() {
  try { return JSON.parse(fs.readFileSync(reviewsFile, "utf8")); } catch { return {}; }
}
async function waitReady(base = BASE, { fetchMs = WAIT_READY_FETCH_MS, deadlineMs = WAIT_READY_DEADLINE_MS } = {}) {
  const deadline = Date.now() + deadlineMs;
  for (;;) {
    try {
      const r = await fetchWithTimeout(base + "/api/templates", {}, fetchMs);
      if (r.ok) return;
    } catch { /* 未起或探测超时，继续轮询直至总时限 */ }
    if (Date.now() >= deadline) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}
function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "server-review-cancelled.mjs"),
    path.join(HERE, "server-review-cancelled.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-review-cancelled.mjs not found next to tests/");
}
function isBaselineServer() {
  const src = fs.readFileSync(resolveServerSource(), "utf8");
  return !src.includes("approved-cancelled");
}
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      FLEET_CONSOLE_REVIEWS: reviewsFile,
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_TOKEN: "fake-fleet-ws-token",
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}/`,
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
  if (c.exitCode !== null) return; // 子进程已退出，无需等
  const exited = new Promise((resolve) => c.once("exit", resolve));
  c.kill("SIGTERM");
  const died = await Promise.race([
    exited.then(() => true),
    new Promise((r) => setTimeout(() => r(false), 3000)),
  ]);
  if (!died) c.kill("SIGKILL"); // 3 秒不退出则强制杀，不让进程因管道句柄滞留
}

before(async () => {
  // 端口随机碰撞重试：合跑 4 并发下十余文件共用 21000–32999 随机段，
  // 两个文件同批随机到同一端口即 EADDRINUSE；重选端口再试，最多 5 次，
  // 非 EADDRINUSE 错误直接抛（2026-12-09 19:49 轮，11 项曾因此全灭）。
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await listenAsync(bus, BUS_PORT);
      await listenAsync(ws, WS_PORT);
      break;
    } catch (e) {
      await closeServer(bus);
      await closeServer(ws);
      if (e?.code !== "EADDRINUSE" || attempt === 4) throw e;
      pickPorts();
    }
  }
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "stub-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  fs.copyFileSync(resolveServerSource(), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  ws.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function setData(tasks, events = []) {
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 4400, agents: snapshotAgents(), tasks, messages: [], events, files: {},
  }));
  journalSeq += 1;
  fs.writeFileSync(dataFile + ".journal", `journal-stub-${journalSeq}\n`);
  const nowMs = Date.now();
  fs.utimesSync(dataFile, new Date(nowMs - 65 * MIN), new Date(nowMs - 65 * MIN));
  fs.utimesSync(dataFile + ".journal", new Date(nowMs), new Date(nowMs));
}
function setup(tasks) {
  resetBus();
  fs.writeFileSync(reviewsFile, JSON.stringify({}));
  setData(tasks);
  for (const t of tasks) seedBusTask(t);
}
// 写回中转后会产生新事件、journal 更新，实时缓存才失效；测试里模拟这一步，
// 使 /api/task 的实时分支重新读中转（否则读到写回前的缓存任务，comments 为空）。
function bumpJournal() {
  journalSeq += 1;
  fs.writeFileSync(dataFile + ".journal", `journal-stub-${journalSeq}\n`);
  fs.utimesSync(dataFile + ".journal", new Date(), new Date());
}
const cancelledInput = (overrides = {}) => ({
  id: 901, decision: "approved", by: "总管", note: "总管已按实际产出验收通过",
  verifiedBy: VERIFIED_BY, evidence: EVIDENCE, ...overrides });

// 1. cancelled 带证据 200 且 outcome 为 approved-cancelled
test("1 已取消带证据过审：200、reviews.json 为 approved-cancelled、写回带总管核对", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    assert.match(String(r.json?.error || ""), /task not done/, JSON.stringify(r.json));
    assert.equal(commentsOf(901).length, 0, "基线不得写回");
    assert.equal(readReviews()["901"], undefined, "基线不得写 reviews.json");
    return;
  }
  const r = await postReview(cancelledInput());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, "approved-cancelled", JSON.stringify(r.json));
  assert.equal(r.json.verifiedBy, VERIFIED_BY, JSON.stringify(r.json));
  assert.equal(r.json.evidence, EVIDENCE, JSON.stringify(r.json));
  assert.notEqual(r.json.status, "approved", "outcome 须与 approved 区分开");
  const rec = readReviews()["901"];
  assert.equal(rec.status, "approved-cancelled", JSON.stringify(rec));
  assert.equal(rec.verifiedBy, VERIFIED_BY, JSON.stringify(rec));
  assert.equal(rec.evidence, EVIDENCE, JSON.stringify(rec));
  assert.equal(commentsOf(901).length, 1, JSON.stringify(commentsOf(901)));
  assert.equal(commentsOf(901)[0].body.split("\n")[0], "评审：过审", JSON.stringify(commentsOf(901)));
  assert.match(commentsOf(901)[0].body, /总管核对/, JSON.stringify(commentsOf(901)));
  assert.match(commentsOf(901)[0].body, /9cbda21c53b90e5c36525b32eecd35a749a09b1c7c56885fba3266af50fb8572/, JSON.stringify(commentsOf(901)));
});

// 2. cancelled 无证据 400
test("2 已取消无证据：400、无写回、reviews.json 不变", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview({ id: 901, decision: "approved", by: "总管" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  // 基线：已取消任务在状态核对就被拦下，错误为 task not done；
  // 改后：通过状态核对后才校验证据，错误为 evidence 相关。
  assert.match(String(r.json?.error || ""),
    isBaselineServer() ? /task not done/ : /evidence/, JSON.stringify(r.json));
  assert.equal(commentsOf(901).length, 0, JSON.stringify(commentsOf(901)));
  assert.equal(readReviews()["901"], undefined, JSON.stringify(readReviews()));
});

// 3. cancelled 只有 verifiedBy、无 evidence 400
test("3 已取消只有核对人无证据文本：400、无写回", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview(cancelledInput({ evidence: "   " }));
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.match(String(r.json?.error || ""),
    isBaselineServer() ? /task not done/ : /evidence/, JSON.stringify(r.json));
  assert.equal(commentsOf(901).length, 0, JSON.stringify(commentsOf(901)));
  assert.equal(readReviews()["901"], undefined, JSON.stringify(readReviews()));
});

// 4. cancelled 驳回 400（只接受过审）
test("4 已取消驳回：400、无写回、reviews.json 不变", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview(cancelledInput({ decision: "rejected", note: "不行" }));
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentsOf(901).length, 0, JSON.stringify(commentsOf(901)));
  assert.equal(readReviews()["901"], undefined, JSON.stringify(readReviews()));
});

// 5. done 照常（200、approved、无核对行）
test("5 done 照常：200、outcome 仍为 approved、不要求证据", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview({ id: 902, decision: "approved", by: "总管", note: "好" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, "approved", JSON.stringify(r.json));
  assert.equal(readReviews()["902"].status, "approved", JSON.stringify(readReviews()));
  assert.equal(readReviews()["902"].verifiedBy, undefined, "done 路径不记 verifiedBy");
  assert.equal(commentsOf(902).length, 1, JSON.stringify(commentsOf(902)));
  assert.equal(commentsOf(902)[0].body.split("\n")[0], "评审：过审", JSON.stringify(commentsOf(902)));
  assert.doesNotMatch(commentsOf(902)[0].body, /总管核对/, JSON.stringify(commentsOf(902)));
});

// 6. 轨迹页 /api/task 显示该评审
test("6 轨迹页显示评审：/api/task 的 review 为 approved-cancelled 且带证据", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    const tl = await req("GET", "/api/task?id=901");
    assert.equal(tl.status, 200, JSON.stringify(tl.json));
    assert.ok(!tl.json.review, "基线轨迹页无评审记录: " + JSON.stringify(tl.json.review));
    return;
  }
  const r = await postReview(cancelledInput());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  bumpJournal();
  const tl = await req("GET", "/api/task?id=901");
  assert.equal(tl.status, 200, JSON.stringify(tl.json));
  assert.equal(tl.json.status, "cancelled", JSON.stringify(tl.json));
  assert.equal(tl.json.review.status, "approved-cancelled", JSON.stringify(tl.json.review));
  assert.equal(tl.json.review.verifiedBy, VERIFIED_BY, JSON.stringify(tl.json.review));
  assert.equal(tl.json.review.evidence, EVIDENCE, JSON.stringify(tl.json.review));
  assert.equal(tl.json.comments.length, 1, JSON.stringify(tl.json.comments));
  assert.match(tl.json.comments[0].body, /评审：过审/, JSON.stringify(tl.json.comments));
});

// 7. 重复评审写回只一条留言（deduped）
test("7 写回只一条留言：重复过审同一已取消任务时 deduped 且留言仍为 1 条", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    assert.equal(commentsOf(901).length, 0, "基线不得写回");
    return;
  }
  const first = await postReview(cancelledInput());
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(first.json.deduped, false, JSON.stringify(first.json));
  const second = await postReview(cancelledInput());
  assert.equal(second.status, 200, JSON.stringify(second.json));
  assert.equal(second.json.deduped, true, "重复评审应去重: " + JSON.stringify(second.json));
  assert.equal(second.json.status, "approved-cancelled", JSON.stringify(second.json));
  assert.equal(commentsOf(901).length, 1, "写回只一条留言: " + JSON.stringify(commentsOf(901)));
});

// 8. GET /api/review 的 decided 含已取消过审任务
test("8 评审列表显示已取消过审：decided 含 901、counts.approvedCancelled 为 1", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    const list = await req("GET", "/api/review");
    assert.equal(list.status, 200, JSON.stringify(list.json));
    assert.ok(!list.json.decided.some((t) => t.id === 901), "基线 decided 不得含 901");
    return;
  }
  const r = await postReview(cancelledInput());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const list = await req("GET", "/api/review");
  assert.equal(list.status, 200, JSON.stringify(list.json));
  const found = list.json.decided.find((t) => t.id === 901);
  assert.ok(found, "decided 应含 901: " + JSON.stringify(list.json.decided));
  assert.equal(found.status, "approved-cancelled", JSON.stringify(found));
  assert.equal(found.verifiedBy, VERIFIED_BY, JSON.stringify(found));
  assert.equal(found.evidence, EVIDENCE, JSON.stringify(found));
  assert.equal(list.json.counts.approvedCancelled, 1, JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.approved, 0, "approved 计数不得把 approved-cancelled 算进去");
});

// 9. 基线 v71 对照：同请求在基线返回 400 task not done（新行为失败）
test("9 基线对照：已取消带证据在基线 400、在改后 200", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview(cancelledInput());
  if (isBaselineServer()) {
    assert.equal(r.status, 400, JSON.stringify(r.json));
    assert.match(String(r.json?.error || ""), /task not done/, JSON.stringify(r.json));
    return;
  }
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, "approved-cancelled", JSON.stringify(r.json));
});

// 10. 回归（任务 #727）：黑洞服务下请求快速失败——被测服务接受连接但永不响应时，
// 带超时的 fetch 应在超时内抛 TimeoutError，而不是无限挂起。
test("10 回归：黑洞服务下请求在超时内失败、不无限挂起", async () => {
  const hole = http.createServer((req, res) => { /* 永不响应 */ });
  await listenAsync(hole, 0);
  const port = hole.address().port;
  const t0 = Date.now();
  try {
    await assert.rejects(
      fetchWithTimeout(`http://127.0.0.1:${port}/api/review`, { method: "POST" }, 1000),
      (e) => e && e.name === "TimeoutError",
    );
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 10000, `应在 10 秒内快速失败，实际 ${elapsed}ms`);
  } finally {
    hole.closeAllConnections();
    await new Promise((resolve) => hole.close(resolve));
  }
});

// 11. 回归（任务 #727）：waitReady 总时限——黑洞服务下就绪探测应在总时限内抛错，
// 而不是无限轮询。
test("11 回归：黑洞服务下 waitReady 在总时限内抛错、不无限轮询", async () => {
  const hole = http.createServer((req, res) => { /* 永不响应 */ });
  await listenAsync(hole, 0);
  const port = hole.address().port;
  const t0 = Date.now();
  try {
    await assert.rejects(
      waitReady(`http://127.0.0.1:${port}`, { fetchMs: 200, deadlineMs: 1500 }),
    );
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 10000, `应在 10 秒内抛错，实际 ${elapsed}ms`);
  } finally {
    hole.closeAllConnections();
    await new Promise((resolve) => hole.close(resolve));
  }
});
