// test_console_review_dedup.mjs — 评审写回 502 后重试去重（任务 #433）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-review-dedup.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；假中转维护任务留言
// 状态，可模拟写回超时（先落留言、12 秒后才回包，服务端 busCall 10 秒
// 到时断开）、写回 500 但留言已落地、写回失败未落地、读回失败。
// 覆盖：正常评审、连续评审两次、超时读回确认、500 后读回确认、失败未
// 落地仍 502、驳回去重与不同 verdict、旧格式一行留言、非评审留言不跳过、
// 校验 400、读回失败时的 fail-open / 不误判、事故夹具、diff 范围。
// 运行：node --test tests/test_console_review_dedup.mjs
// （与 server-review-dedup.mjs、server-v45.mjs 放同一任务目录即可；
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
let commentMode = "ok"; // ok | timeout | errorAfterCommit | failNoCommit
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
      const t = fakeTasks.get(Number(args.id));
      if (commentMode === "failNoCommit") {
        return reply({ isError: true, content: [{ text: "comment failed" }] });
      }
      if (t) t.comments.push({ by: args.agent, body: args.body, at: NOW });
      if (commentMode === "errorAfterCommit") {
        try { res.writeHead(500, { "Content-Type": "application/json" }); res.end("{}"); }
        catch {}
        return;
      }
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-433-review-dedup-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");

function makeData() {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: [423, 424, 425, 426, 427, 428, 429, 430].map((id) => ({
      id, title: `#${id}`, status: "done", assignee: "worker-01", comments: [],
    })),
    messages: [], events: [], files: {},
  };
}
function writeData() { fs.writeFileSync(dataFile, JSON.stringify(makeData())); }
function readReviews() {
  try { return JSON.parse(fs.readFileSync(reviewsFile, "utf8")); } catch { return {}; }
}
function resetReviews() { fs.writeFileSync(reviewsFile, "{}"); }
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
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-review-dedup.mjs");
  fs.copyFileSync(path.join(ROOT, "server-review-dedup.mjs"), serverFile);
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

// 从改后 server 文件里抽出 hasReviewVerdict 纯函数实跑（与 test_423.mjs 同法）。
function extractHasReviewVerdict(src) {
  const start = src.indexOf("function hasReviewVerdict(task, verdictLine) {");
  if (start < 0) throw new Error("hasReviewVerdict not found");
  let depth = 0, i = src.indexOf("{", start);
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) break; }
  }
  const fnSrc = src.slice(start, i + 1);
  return new Function(fnSrc + "; return hasReviewVerdict;")();
}
const serverSrc = fs.readFileSync(path.join(ROOT, "server-review-dedup.mjs"), "utf8");
const hasReviewVerdict = extractHasReviewVerdict(serverSrc);

test("1 纯函数：相同 verdict 首行命中，不同 verdict 与非评审留言不命中，旧一行格式也命中", () => {
  const t = { comments: [
    { body: "评审：过审\n总管 2026-12-03T01:00:00.000Z" },
    { body: "辛苦了" },
  ] };
  assert.equal(hasReviewVerdict(t, "评审：过审"), true);
  assert.equal(hasReviewVerdict(t, "评审：驳回"), false);
  assert.equal(hasReviewVerdict({ comments: [{ body: "评审：过审（总管，2026-12-01）。" }] }, "评审：过审"), true);
  assert.equal(hasReviewVerdict({ comments: [] }, "评审：过审"), false);
  assert.equal(hasReviewVerdict(null, "评审：过审"), false);
  assert.equal(hasReviewVerdict({ comments: [{ body: null }] }, "评审：过审"), false);
});

test("2 正常过审：200 且 deduped=false，中转 1 条留言，本地 reviews.json 1 条", async () => {
  resetFake([423]); resetReviews(); commentMode = "ok"; listFail = false;
  const before = commentCalls().length;
  const r = await review(423, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deduped, false);
  assert.equal(commentCalls().length, before + 1);
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  assert.equal(readReviews()["423"].status, "approved");
});

test("3 验收：同一任务连续评审两次，中转只有 1 条 verdict 留言，本地仍只记 1 条", async () => {
  resetFake([423]); resetReviews(); commentMode = "ok"; listFail = false;
  const before423 = commentCalls().filter((c) => c.args.id === 423).length;
  const r1 = await review(423, "approved");
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  const r2 = await review(423, "approved");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(r2.json.deduped, true, "第二次应命中写前检查、跳过写回");
  assert.equal(commentCalls().filter((c) => c.args.id === 423).length, before423 + 1, "两次评审只写回一次");
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
});

test("4 验收：写回超时模拟——首试留言已落地、响应 12 秒后才回，请求应回 200 而非 502；再评审一次仍只有 1 条留言", async () => {
  resetFake([424]); resetReviews(); commentMode = "timeout"; listFail = false;
  const t0 = Date.now();
  const r1 = await review(424, "approved");
  const elapsed = Date.now() - t0;
  assert.ok(elapsed >= 9000, `超时路径应等满 10 秒 busCall 超时，实际 ${elapsed}ms`);
  assert.equal(r1.status, 200, "读回确认留言已落地，应回 200 而非 502：" + JSON.stringify(r1.json));
  assert.equal(r1.json.deduped, true);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  commentMode = "ok";
  const r2 = await review(424, "approved");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(verdictCount(424, "评审：过审"), 1, "超时后的重试不得再写第二条");
  assert.equal(Object.keys(readReviews()).length, 1);
});

test("5 写回回 500 但留言已落地：读回确认后回 200，中转只有 1 条留言", async () => {
  resetFake([425]); resetReviews(); commentMode = "errorAfterCommit"; listFail = false;
  const r = await review(425, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deduped, true);
  assert.equal(verdictCount(425, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  commentMode = "ok";
});

test("6 写回失败且留言未落地：仍回 502，不写本地，本地无记录", async () => {
  resetFake([426]); resetReviews(); commentMode = "failNoCommit"; listFail = false;
  const r = await review(426, "approved");
  assert.equal(r.status, 502, JSON.stringify(r.json));
  assert.equal(r.json.error, "review write-back failed");
  assert.equal(verdictCount(426, "评审：过审"), 0);
  assert.equal(readReviews()["426"], undefined);
  commentMode = "ok";
});

test("7 驳回去重：驳回两次只有 1 条驳回留言；改判过审是不同 verdict，才写第二条；本地仍只记 1 条", async () => {
  resetFake([427]); resetReviews(); commentMode = "ok"; listFail = false;
  const r1 = await review(427, "rejected", { note: "质量不达标" });
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  const r2 = await review(427, "rejected", { note: "质量不达标" });
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(r2.json.deduped, true);
  assert.equal(verdictCount(427, "评审：驳回"), 1);
  const r3 = await review(427, "approved");
  assert.equal(r3.status, 200, JSON.stringify(r3.json));
  assert.equal(r3.json.deduped, false, "不同 verdict 不应跳过");
  assert.equal(verdictCount(427, "评审：驳回"), 1);
  assert.equal(verdictCount(427, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  assert.equal(readReviews()["427"].status, "approved");
  assert.equal(readReviews()["427"].history.length, 2, "三次写入各归档一次前态，仍只一条记录");
});

test("8 预存旧格式一行留言：写前检查命中，0 次新写回，仍回 200 且写本地", async () => {
  resetFake([428]); resetReviews(); commentMode = "ok"; listFail = false;
  fakeTasks.get(428).comments.push(
    { by: "console", body: "评审：过审（总管，2026-12-01）。", at: NOW });
  const before = commentCalls().length;
  const r = await review(428, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deduped, true);
  assert.equal(commentCalls().length, before, "已有相同 verdict 不得再写回");
  assert.equal(verdictCount(428, "评审：过审"), 1);
  assert.equal(readReviews()["428"].status, "approved");
});

test("9 非评审留言不触发跳过：正常写回，留言总数 2 条", async () => {
  resetFake([429]); resetReviews(); commentMode = "ok"; listFail = false;
  fakeTasks.get(429).comments.push({ by: "chovy", body: "辛苦了", at: NOW });
  const r = await review(429, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deduped, false);
  assert.equal(verdictCount(429, "评审：过审"), 1);
  assert.equal(fakeTasks.get(429).comments.length, 2);
});

test("10 校验：任务未完成回 400 不写回；驳回无原因回 400 不写回", async () => {
  resetFake([430]); resetReviews(); commentMode = "ok"; listFail = false;
  const before = commentCalls().length;
  const r1 = await review(999, "approved");
  assert.equal(r1.status, 400, JSON.stringify(r1.json));
  const r2 = await review(430, "rejected", { note: "" });
  assert.equal(r2.status, 400, JSON.stringify(r2.json));
  assert.equal(commentCalls().length, before, "校验失败不得调写回");
  assert.equal(readReviews()["430"], undefined);
});

test("11 读回失败时：写回成功仍放行回 200（写前检查 fail-open）；写回失败则仍回 502，不误判成功", async () => {
  resetFake([423]); resetReviews(); commentMode = "ok"; listFail = true;
  const r1 = await review(423, "approved");
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  assert.equal(verdictCount(423, "评审：过审"), 1);
  resetFake([424]); resetReviews(); commentMode = "failNoCommit"; listFail = true;
  const r2 = await review(424, "approved");
  assert.equal(r2.status, 502, JSON.stringify(r2.json));
  assert.equal(readReviews()["424"], undefined);
  commentMode = "ok"; listFail = false;
});

test("12 事故夹具：#423 原样有两条相同首行「评审：过审」留言，去重判定识别为已有 verdict", () => {
  const fixture = JSON.parse(fs.readFileSync(
    path.join(HERE, "fixtures", "task-423-duplicate-comments.json"), "utf8"));
  const task = fixture.task;
  assert.equal(task.id, 423);
  const lines = task.comments.map((c) => c.body.split("\n")[0]);
  assert.deepEqual(lines, ["评审：过审", "评审：过审"]);
  assert.equal(hasReviewVerdict(task, "评审：过审"), true);
  assert.equal(hasReviewVerdict(task, "评审：驳回"), false);
});

test("13 diff 只动评审写回：还原新增 helpers 与 handler 新段后，改后文件与基线逐字节一致", () => {
  // #1037：v45 基线已删，逐字节还原无从比起；基线缺失时改查现行
  // server 接线：#433 去重 helpers 与 finishReview 落定仍在，且改后
  // 快照同样带这些标记。基线在时仍走原逐字节还原判定。
  if (!fs.existsSync(path.join(ROOT, "server-v45.mjs"))) {
    const cur = [path.join(ROOT, "console", "server.mjs"),
      path.join(ROOT, "server.mjs")].find((p) => fs.existsSync(p));
    assert.ok(cur, "现行 server.mjs 未找到");
    const curSrc = fs.readFileSync(cur, "utf8");
    for (const marker of ["function hasReviewVerdict(",
      "async function fetchTaskForReview(", "finishReview"]) {
      assert.ok(curSrc.includes(marker), `现行 server 缺 #433 接线：${marker}`);
      assert.ok(serverSrc.includes(marker), `改后快照缺：${marker}`);
    }
    return;
  }
  const base = fs.readFileSync(path.join(ROOT, "server-v45.mjs"), "utf8");
  let reverted = serverSrc;
  const hStart = reverted.indexOf("\n// 任务 #433：评审写回去重");
  assert.ok(hStart >= 0, "helpers 块未找到");
  const fnStart = reverted.indexOf("async function fetchTaskForReview(id) {", hStart);
  const fnEnd = reverted.indexOf("\n}\n", fnStart);
  assert.ok(fnEnd > fnStart, "fetchTaskForReview 结尾未找到");
  reverted = reverted.slice(0, hStart) + reverted.slice(fnEnd + 3);
  const oldHandler = `      // 先把 verdict 写回中转任务记录，再写本地 reviews.json；写回失败则
      // 整个请求返回 502 且不写本地，避免两处不一致。
      const at = new Date().toISOString();
      const verdictLine = decision === "approved" ? "评审：过审" : "评审：驳回";
      let comment = \`\${verdictLine}\\n\${by} \${at}\`;
      if (decision === "rejected") comment += \`\\n原因：\${note}\`;
      try {
        await busCall("bus_comment_task", { agent: CONSOLE_AGENT, id, body: comment });
      } catch (e) {
        console.error("review write-back failed:", e.message);
        res.writeHead(502); return res.end(JSON.stringify({ error: "review write-back failed" }));
      }
      const reviews = readReviews();
      const prev = reviews[String(id)];
      const rec = { status: decision, by, at, note,
        history: prev ? [...(prev.history || []), { status: prev.status, by: prev.by, at: prev.at, note: prev.note || "" }] : [] };
      reviews[String(id)] = rec;
      writeReviews(reviews);
      appendAudit(decision === "approved" ? "review.approved" : "review.rejected",
        \`task:\${id}\`, decision === "approved" ? "评审过审" : \`评审驳回：\${note}\`, by);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id, ...rec }));
`;
  const newStart = reverted.indexOf("      // 先把 verdict 写回中转任务记录，再写本地 reviews.json。");
  assert.ok(newStart >= 0, "新 handler 未找到");
  const newEndMarker = "      finishReview(false);\n";
  const newEnd = reverted.indexOf(newEndMarker, newStart);
  assert.ok(newEnd >= 0, "finishReview(false) 未找到");
  reverted = reverted.slice(0, newStart) + oldHandler
    + reverted.slice(newEnd + newEndMarker.length);
  assert.equal(reverted, base, "还原后与基线不一致：改动超出评审写回范围");
});
