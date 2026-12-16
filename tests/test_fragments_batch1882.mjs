// test_fragments_batch1882.mjs - fragments retire next40 first-half merge candidate (task #1882).
// Pool: shared tests/test_*.mjs|py 269 logical, excluding merged console 43
// + misc 59 = pool 167 alphabetical; prior batches covered 1-40 (#1865/#1866),
// 81-120 (#1871), 121-160 (#1875); this is the missing next40 (41-80) first
// half 41-60, disjoint from #1883 second half 61-80. Sources 20 fragments:
// // - #41 tests/test_console_review_dedup.mjs 18505B sha256 bf732c7eb8fc0f9cfabffd77def3314623c8e92e229eb01959412d0999bd2c26 decoded 18505B sha256 bf732c7eb8fc0f9cfabffd77def3314623c8e92e229eb01959412d0999bd2c26
// - #42 tests/test_console_review_live.mjs 19990B sha256 f3f83820966640cf73949e1927a0900c471b49c52ebc6de4f0a73ab65e943038 decoded 19990B sha256 f3f83820966640cf73949e1927a0900c471b49c52ebc6de4f0a73ab65e943038
// - #43 tests/test_console_review_owner_decision_server.mjs.b64 15960B sha256 776e6584f34de2b12be6dee7863ca8de649725e6be0dbfae1501f5115b0bc712 decoded 11969B sha256 d6211ea5671aa7a58d9b4d83e95f6cbdc20ffe2dcafd3e66e94776005b1ee692
// - #44 tests/test_console_review_owner_decision_ui.mjs 18647B sha256 b97430e3c20866df23b775803d3d0e7033075fc46e2bab53737b6ef34c24ba1c decoded 18647B sha256 b97430e3c20866df23b775803d3d0e7033075fc46e2bab53737b6ef34c24ba1c
// - #45 tests/test_console_scrollbar_870.mjs 5470B sha256 7857e33a960e6616c26739fb302e2a3fceab5d7fca01cd6a1acfac4bebc288cd decoded 5470B sha256 7857e33a960e6616c26739fb302e2a3fceab5d7fca01cd6a1acfac4bebc288cd
// - #46 tests/test_console_spacing_scale_761.mjs 18817B sha256 9b916ee8730d23a2f451a7c8c578a11e6ca4a4269a4b4e83de4d1a9a7ce345cf decoded 18817B sha256 9b916ee8730d23a2f451a7c8c578a11e6ca4a4269a4b4e83de4d1a9a7ce345cf
// - #47 tests/test_console_state_delta.mjs 9929B sha256 1cc85a9d1a28a8bc315b8eb40453817bad20da5d4deafa827b10d64069a3c19f decoded 9929B sha256 1cc85a9d1a28a8bc315b8eb40453817bad20da5d4deafa827b10d64069a3c19f
// - #48 tests/test_console_state_relayfiles.mjs 16530B sha256 714ab7018eb560fda4411f3eef005a5b27b21a4c064317d26d113d6b21a29147 decoded 16530B sha256 714ab7018eb560fda4411f3eef005a5b27b21a4c064317d26d113d6b21a29147
// - #49 tests/test_console_state_slim.mjs 11905B sha256 71da7afb2d026808c5461243bf8bd1715765ddea78a47c165a6d5352728b8d9d decoded 11905B sha256 71da7afb2d026808c5461243bf8bd1715765ddea78a47c165a6d5352728b8d9d
// - #50 tests/test_console_task_card_durations.mjs 24935B sha256 1eea1ab5b634def5f4d1af56f1cbadf55d83cebe197b4cfdfc0fa18810206786 decoded 24935B sha256 1eea1ab5b634def5f4d1af56f1cbadf55d83cebe197b4cfdfc0fa18810206786
// - #51 tests/test_console_task_copy_ref_957.mjs 4561B sha256 36998ae045b625804a6e4ea88f9a1514bbc887f8bd9c0b13176a36dc0bd9f928 decoded 4561B sha256 36998ae045b625804a6e4ea88f9a1514bbc887f8bd9c0b13176a36dc0bd9f928
// - #52 tests/test_console_task_review_live.mjs 14649B sha256 4befc75bbb939b635f7945a843f270164f2c4d0c75dadc80865d18904789f048 decoded 14649B sha256 4befc75bbb939b635f7945a843f270164f2c4d0c75dadc80865d18904789f048
// - #53 tests/test_console_template_manual_usage_gate.mjs 25501B sha256 d5da7f529882fbe9ca47b51acec497d5d031f87e3465f53f7d6e53db547b2fe0 decoded 25501B sha256 d5da7f529882fbe9ca47b51acec497d5d031f87e3465f53f7d6e53db547b2fe0
// - #54 tests/test_console_theme_light_373.mjs.b64 14468B sha256 5ff5f4d44d30fbf0de536a90f95b2c81719774d095df11bf963ccf8253fb15d2 decoded 10850B sha256 78095bb0db58d1da90e5b097d1f621e068f7bcc1f5c10ca26560593e048f8337
// - #55 tests/test_console_thread_stale.mjs 10533B sha256 608e5354f3b38977438ea7fa97e29d6e43cbe601e5cf7f2ad1c80f62baff9e4c decoded 10533B sha256 608e5354f3b38977438ea7fa97e29d6e43cbe601e5cf7f2ad1c80f62baff9e4c
// - #56 tests/test_console_thread_stale_ui.mjs 9931B sha256 512772749dfa96dabd2392e36ef6356fe6641e024a8249450dd91fd4fc1c5792 decoded 9931B sha256 512772749dfa96dabd2392e36ef6356fe6641e024a8249450dd91fd4fc1c5792
// - #57 tests/test_console_topic_check.mjs 17559B sha256 8cd5726792b17f7e402317857776a68c23f126dc640a21dc3b8d9b3780f68e45 decoded 17559B sha256 8cd5726792b17f7e402317857776a68c23f126dc640a21dc3b8d9b3780f68e45
// - #58 tests/test_console_topic_check_ui_730.mjs 16307B sha256 e5c0b872d8ccec0d91443e46ae20cdd9aae8efbdaa90981d69ee3ce0aa52e063 decoded 16307B sha256 e5c0b872d8ccec0d91443e46ae20cdd9aae8efbdaa90981d69ee3ce0aa52e063
// - #59 tests/test_console_usage_auto_nudge.mjs 23980B sha256 3fa8500de8f43094b1e3a7878226ba382b052e7c748c79fcd7d372474d8c7e2b decoded 23980B sha256 3fa8500de8f43094b1e3a7878226ba382b052e7c748c79fcd7d372474d8c7e2b
// - #60 tests/test_console_usage_auto_nudge_exclude_coordinator.mjs 18335B sha256 fb4f54f4a71262f85d7eed1ec1525c0c29852a5ecf98cbd53348d981c56225ac decoded 18335B sha256 fb4f54f4a71262f85d7eed1ec1525c0c29852a5ecf98cbd53348d981c56225ac
// Original filename as section name, test names/assertions verbatim, closure
// isolation, imports union. Sections referencing historical snapshot fixtures
// (console-v*/server-v*) or a missing candidate server file are conditionally
// retired: default skip, original text retained, set CONSOLE_OBSOLETE_1882=1
// to run them when fixtures are present. Live-spec section runs normally.
// Candidate only: not merged into repo, originals not deleted, not deployed.
import test, { describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs, { readFileSync, existsSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path, { dirname, join } from "node:path";
import vm, { Script, createContext } from "node:vm";
import crypto, { createHash } from "node:crypto";
import zlib from "node:zlib";
import { spawn, spawnSync, execFileSync, execFile, execSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pickPorts, listenAsync, listenStubsWithRetry, pickFreePort, closeServer, pickPort } from "./stub_ports.mjs";
const RUN_RETIRED_1882 = process.env.CONSOLE_OBSOLETE_1882 === "1";

// ---- framework section #41: test_console_review_dedup.mjs RETIRED hist=server-v45.mjs ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_review_dedup.mjs", async () => {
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
});

// ---- framework section #42: test_console_review_live.mjs RETIRED hist=server-v72.mjs,server-v72.mjs.b64 ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_review_live.mjs", async () => {
// test_console_review_live.mjs — 控制台评审列表读实时数据（任务 #664）。
// 基线 server-v72.mjs -> 改后 server-review-live.mjs。
// 复用 #663 的桩 harness：假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实
// 改后服务端，起临时端口真实服务，发真实 HTTP 请求断言。
// 背景：GET /api/review 的 buildReview 用 readData() 直接读快照
// （ghostbus-data.json，只在压实时重写）；#662/#663 完成于 13:01/13:05Z，
// 评审记录已进 reviews.json（approved 570 条），但 /api/review counts.approved
// 仍为 568，差的 2 条正是 #662/#663——刚完成的任务在下次压实前不进待审列、
// 计数也滞后。评审单件 POST 已走 readDataLive（#639 修法），只剩列表/计数
// 口径没改。修法：buildReview 抽成 buildReviewFromData(d)（纯函数），同步
// buildReview() 保持原行为（读快照）；新增 buildReviewLive()（await
// readDataLive()，与 /api/state 同一实时分支；实时失败回落快照并记可见日志），
// GET /api/review 走实时分支、失败再兜底同步版。只改评审列表相关处；不改
// applyReview、自动改派、告警、用量代码；不部署。
// 覆盖：1 快照旧、任务已完成且已有评审记录时 counts 含它；
// 2 实时失败回落快照并记可见日志；3 任务真未完成时 pending 不含它；
// 4 decided 含新完成任务；5 现网行为对照（journal 不比快照新时与现网一致，
//   只读快照）；6 基线 v72 对照（同场景在基线计数滞后、新行为失败）；
// 7 pending/decided/counts 形状与现有测试不变。
// 运行：node --test tests/test_console_review_live.mjs
// （server-review-live.mjs 在上一级目录；SERVER_UNDER_TEST 环境变量可指定
// 另一服务端文件，如基线 server-v72.mjs：用例 1/4/6 在基线分支中断言旧行为
// 计数滞后，其余用例两边行为一致；用例 1/4/6 的基线分支即对照新行为失败的证明。
// resolveBaseline 写版本化基线优先：先找 server-v72.mjs，找不到再解码同目录
// server-v72.mjs.b64 并核对 sha256；绝不用仓库根 server.mjs（12 月 3 日旧夹具，
// 见 #661 教训）。）
// 实测：改后服务端 7/7 通过；基线 v72 7 通过（用例 1/4/6 走基线分支断言旧行为）。
// （node:test，无外部依赖。）
const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
const T0 = Date.now();
const MIN = 60 * 1000;
const mins = (m) => new Date(T0 - m * MIN).toISOString();
const BASELINE_SHA256 = "94d553ae98726f4857390c073152dc05794311c5a5c00ecd68a0f50c915a0c6c";

// ---- 任务夹具 ----
// 快照里仍排队、实时里已完成（复现 #662/#663：快照滞后、评审记录已进 reviews.json）
function staleDoneTask(id, updatedMins) {
  return { id, title: `刚完成任务 ${id}`, body: "已完成正文",
    assignee: "worker-02", claimedBy: "worker-02", status: "queued",
    createdAt: mins(120), updatedAt: mins(updatedMins), result: "done ok", comments: [] };
}
function doneTask(id = 901, updatedMins = 60) {
  return { id, title: "待评审任务", body: "已完成正文",
    assignee: "worker-01", claimedBy: "worker-01", status: "done",
    createdAt: mins(120), updatedAt: mins(updatedMins), result: "done ok", comments: [] };
}
function cancelledTask(id = 905, updatedMins = 45) {
  return { id, title: "已取消任务", body: "已取消正文",
    assignee: "worker-01", claimedBy: "worker-01", status: "cancelled",
    createdAt: mins(120), updatedAt: mins(updatedMins), result: "cancelled ok", comments: [] };
}
function queuedTask(id = 666) {
  return { id, title: "真未完成任务", body: "还在排队",
    assignee: "worker-02", claimedBy: null, status: "queued",
    createdAt: mins(120), updatedAt: mins(30), result: "", comments: [] };
}
function snapshotAgents() {
  return [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
  ];
}
function reviewRecord(status, atMins, extra = {}) {
  return { status, by: "总管", at: mins(atMins), note: "评审记录", ...extra };
}
// reviews.json：662/663 已过审（生产 570 条里的那 2 条）；902 过审、903 驳回、
// 904 待主人决定、905 已取消过审；666 虽有过审记录但任务真未完成（异常记录）。
const REVIEWS = {
  662: reviewRecord("approved", 30),
  663: reviewRecord("approved", 25),
  902: reviewRecord("approved", 50),
  903: reviewRecord("rejected", 40),
  904: reviewRecord("owner-decision", 35),
  905: reviewRecord("approved-cancelled", 20, { verifiedBy: "总管", evidence: "交付核对" }),
  666: reviewRecord("approved", 10),
};
function snapshotTasks() {
  return [staleDoneTask(662, 5), staleDoneTask(663, 10), doneTask(901, 70),
    doneTask(902, 60), doneTask(903, 55), doneTask(904, 50), cancelledTask(),
    queuedTask()];
}
function liveTasks() {
  return snapshotTasks().map((t) => {
    if (t.id === 662 || t.id === 663) return { ...t, status: "done" };
    return t;
  });
}

// ---- 假中转：实时数据唯一来源（busTasks 即实时任务表） ----
const busCalls = [];
const busTasks = new Map();
let busFailTasks = false;
function resetBus() { busCalls.length = 0; busTasks.clear(); busFailTasks = false; }
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, comments: t.comments || [] })));
}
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
      if (busFailTasks) { errReply("simulated live failure: bus_list_tasks unavailable"); return; }
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_inbox") { done(mcpResult({ messages: [] })); return; }
    if (name === "bus_sync") {
      done(mcpResult({ events: [], headSeq: 4411, truncated: false })); return;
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-664-review-live-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
let journalSeq = 0;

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
function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "server-review-live.mjs"),
    path.join(HERE, "server-review-live.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-review-live.mjs not found next to tests/");
}
// 版本化基线优先（#661 教训）：先找 server-v72.mjs；找不到再解码同目录
// server-v72.mjs.b64 并核对 sha256；绝不用仓库根 server.mjs（12 月 3 日旧夹具）。
function resolveBaseline() {
  for (const cand of [
    path.join(HERE, "..", "server-v72.mjs"),
    path.join(HERE, "server-v72.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  for (const cand of [
    path.join(HERE, "..", "server-v72.mjs.b64"),
    path.join(HERE, "server-v72.mjs.b64"),
  ]) {
    if (fs.existsSync(cand)) {
      const raw = Buffer.from(fs.readFileSync(cand, "utf8").trim(), "base64");
      const sha = createHash("sha256").update(raw).digest("hex");
      assert.equal(sha, BASELINE_SHA256, "基线 .b64 解码后 sha256 不符: " + sha);
      const out = path.join(os.tmpdir(), "task-664-baseline-v72.mjs");
      fs.writeFileSync(out, raw);
      return out;
    }
  }
  throw new Error("versioned baseline server-v72.mjs(.b64) not found; refusing bare server.mjs (see #661)");
}
function isBaselineServer() {
  const src = fs.readFileSync(resolveServerSource(), "utf8");
  return !src.includes("buildReviewLive");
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
  c.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus, ws],
    () => ({ PORT, BUS_PORT, WS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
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

function setData(tasks, journalMode = "newer") {
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 4400, agents: snapshotAgents(), tasks, messages: [], events: [], files: {},
  }));
  if (journalMode === "absent") {
    fs.rmSync(dataFile + ".journal", { force: true });
    return;
  }
  journalSeq += 1;
  fs.writeFileSync(dataFile + ".journal", `journal-stub-${journalSeq}\n`);
  const nowMs = Date.now();
  fs.utimesSync(dataFile, new Date(nowMs - 65 * MIN), new Date(nowMs - 65 * MIN));
  fs.utimesSync(dataFile + ".journal", new Date(nowMs), new Date(nowMs));
}
function setupReview({ journal = "newer", failLive = false } = {}) {
  resetBus();
  busFailTasks = failLive;
  fs.writeFileSync(reviewsFile, JSON.stringify(REVIEWS));
  setData(snapshotTasks(), journal);
  for (const t of liveTasks()) seedBusTask(t);
}
async function getReview() {
  const r = await req("GET", "/api/review");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r;
}
function idsOf(list) { return list.map((t) => t.id); }

// 1. 快照旧、任务已完成且已有评审记录时 counts 含它
test("1 快照滞后已完成任务：counts.approved 含 662/663（生产 568 变 570 的同款场景）", async () => {
  setupReview();
  const list = await getReview();
  if (isBaselineServer()) {
    assert.equal(list.json.counts.approved, 1, "基线只算快照里的 902: " + JSON.stringify(list.json.counts));
    assert.ok(!idsOf(list.json.decided).includes(662), "基线 decided 不得含 662");
    assert.ok(!idsOf(list.json.decided).includes(663), "基线 decided 不得含 663");
    assert.ok(!busCalls.some((c) => c.name === "bus_list_tasks"),
      "基线评审列表不调中转: " + JSON.stringify(busCalls.map((c) => c.name)));
    return;
  }
  assert.equal(list.json.counts.approved, 3, "应含 662、663、902: " + JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.pending, 1, JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.rejected, 1, JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.approvedCancelled, 1, JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.ownerDecision, 1, JSON.stringify(list.json.counts));
  assert.ok(busCalls.some((c) => c.name === "bus_list_tasks"),
    "改后评审列表应走实时分支调 bus_list_tasks: " + JSON.stringify(busCalls.map((c) => c.name)));
});

// 2. 实时失败回落快照并记可见日志
test("2 实时失败回落快照：bus_list_tasks 失败时返回快照计数并记 falling back 日志", async () => {
  setupReview({ failLive: true });
  const logBefore = childLog.length;
  const list = await getReview();
  assert.equal(list.json.counts.approved, 1, "回落快照只算 902: " + JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.pending, 1, JSON.stringify(list.json.counts));
  assert.ok(!idsOf(list.json.decided).includes(662), "回落快照 decided 不得含 662");
  assert.ok(!idsOf(list.json.decided).includes(663), "回落快照 decided 不得含 663");
  assert.deepEqual(idsOf(list.json.pending), [901], "回落快照 pending 仍为 901: " + JSON.stringify(list.json.pending));
  if (!isBaselineServer()) {
    assert.match(childLog.slice(logBefore), /falling back to snapshot/,
      "实时失败须记可见回落日志: " + JSON.stringify(childLog.slice(logBefore)));
  }
});

// 3. 任务真未完成时 pending 不含它
test("3 真未完成任务：666 排队中，纵有过审记录也不进 pending/decided/计数", async () => {
  setupReview();
  const list = await getReview();
  assert.ok(!idsOf(list.json.pending).includes(666), "pending 不得含 666: " + JSON.stringify(list.json.pending));
  assert.ok(!idsOf(list.json.decided).includes(666), "decided 不得含 666: " + JSON.stringify(list.json.decided));
  assert.ok(!idsOf(list.json.ownerDecision).includes(666), "ownerDecision 不得含 666");
  assert.equal(list.json.counts.approved, isBaselineServer() ? 1 : 3,
    "666 的过审记录不得计入 approved（只算 done 任务）: " + JSON.stringify(list.json.counts));
});

// 4. decided 含新完成任务
test("4 decided 含新完成任务：662/663 以 approved 进 decided", async () => {
  setupReview();
  const list = await getReview();
  if (isBaselineServer()) {
    assert.ok(!idsOf(list.json.decided).includes(662), "基线 decided 不得含 662");
    assert.ok(!idsOf(list.json.decided).includes(663), "基线 decided 不得含 663");
    assert.equal(list.json.decided.length, 3, "基线 decided 只有 902/903/905: " + JSON.stringify(idsOf(list.json.decided)));
    return;
  }
  const d662 = list.json.decided.find((t) => t.id === 662);
  const d663 = list.json.decided.find((t) => t.id === 663);
  assert.ok(d662, "decided 应含 662: " + JSON.stringify(idsOf(list.json.decided)));
  assert.ok(d663, "decided 应含 663: " + JSON.stringify(idsOf(list.json.decided)));
  assert.equal(d662.status, "approved", JSON.stringify(d662));
  assert.equal(d663.status, "approved", JSON.stringify(d663));
  assert.equal(list.json.decided.length, 5, "decided 应为 662/663/902/903/905: " + JSON.stringify(idsOf(list.json.decided)));
});

// 5. 现网行为对照：journal 不比快照新时与现网一致，只读快照
test("5 现网行为对照：无新 journal 时改后与现网一致（662/663 不进计数）", async () => {
  setupReview({ journal: "absent" });
  const list = await getReview();
  assert.equal(list.json.counts.approved, 1, "无新 journal 时只读快照、只算 902: " + JSON.stringify(list.json.counts));
  assert.ok(!idsOf(list.json.decided).includes(662), "无新 journal 时 decided 不得含 662");
  assert.ok(!idsOf(list.json.decided).includes(663), "无新 journal 时 decided 不得含 663");
  assert.deepEqual(idsOf(list.json.pending), [901], "pending 仍为 901: " + JSON.stringify(list.json.pending));
});

// 6. 基线 v72 对照：同场景在基线计数滞后（新行为失败）
test("6 基线 v72 对照：版本化基线 sha 核对通过；同场景基线 approved 为 1、改后为 3", async () => {
  const baselinePath = resolveBaseline();
  assert.match(path.basename(baselinePath), /v72/, "对照基线须是版本化 v72，不得是仓库根 server.mjs: " + baselinePath);
  const baselineBytes = fs.readFileSync(baselinePath);
  assert.equal(createHash("sha256").update(baselineBytes).digest("hex"), BASELINE_SHA256,
    "对照基线 sha256 须为 v72: " + baselinePath);
  setupReview();
  const list = await getReview();
  if (isBaselineServer()) {
    assert.equal(list.json.counts.approved, 1, "基线对照：同场景 approved 仍为 1（新行为失败）: " + JSON.stringify(list.json.counts));
    return;
  }
  assert.equal(list.json.counts.approved, 3, "改后同场景 approved 为 3: " + JSON.stringify(list.json.counts));
});

// 7. pending/decided/counts 形状与现有测试不变
test("7 形状不变：顶层键、counts 键、单项字段与现有评审列表一致", async () => {
  setupReview();
  const list = await getReview();
  assert.deepEqual(Object.keys(list.json).sort(), ["counts", "decided", "ownerDecision", "pending"],
    JSON.stringify(Object.keys(list.json)));
  assert.deepEqual(Object.keys(list.json.counts).sort(),
    ["approved", "approvedCancelled", "ownerDecision", "pending", "rejected"],
    JSON.stringify(list.json.counts));
  const item = list.json.pending[0];
  assert.equal(item.id, 901, JSON.stringify(item));
  assert.deepEqual(Object.keys(item).sort(), ["assignee", "at", "by", "claimedBy", "completedAt",
    "evidence", "history", "id", "note", "outputs", "result", "status", "title", "verifiedBy"],
    JSON.stringify(Object.keys(item).sort()));
  assert.equal(item.status, "pending", JSON.stringify(item));
});
});

// ---- script section #43: test_console_review_owner_decision_server.mjs CONDITIONAL-SKIP missing=server-owner-decision.mjs ----
(RUN_RETIRED_1882 ? test : test.skip)("test_console_review_owner_decision_server.mjs (script section)", async () => {
/**
 * test_console_review_owner_decision.mjs — #467 待审区「待主人决定」标记验收测试。
 * 对临时目录跑真实 server-owner-decision.mjs（子进程，真实 HTTP 端口），
 * 中转侧用本地桩 MCP（bus_list_tasks / bus_comment_task / bus_heartbeat），
 * ghostbus-data.json 用种子数据（3 个 done 任务 + 1 个 queued 任务）。
 * 覆盖：note 为空回 400、ids 为空回 400、ids 超 50 回 400、正常标记写
 * reviews.json（status owner-decision，含原因与时间）、不向中转写 verdict、
 * 审计有 review.owner-decision、GET /api/review 两列分开、未完成任务逐项
 * 失败不中断整批、完整流程（标记→分列→再决定清除）、重复标记更新原因。
 * 用法：node tests/test_console_review_owner_decision.mjs（在任务目录下跑，
 * 或任意目录跑，服务端文件按相对 tests/ 定位）。不联网、不动现网文件。
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = path.resolve(HERE, "..", "server-owner-decision.mjs");
assert.ok(fs.existsSync(SERVER_SRC), `server file missing: ${SERVER_SRC}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ghostbus-owner-decision-test-"));
const serverFile = path.join(dir, "server-owner-decision.mjs");
fs.copyFileSync(SERVER_SRC, serverFile);

// 种子数据：101/102/103 已完成（进待审区），104 未完成（逐项失败用）。
const stubTasks = [
  { id: 101, title: "测试任务 A", assignee: "worker-01", status: "done",
    updatedAt: "2026-12-04T00:00:00.000Z", result: "产出 A", comments: [] },
  { id: 102, title: "测试任务 B", assignee: "worker-01", status: "done",
    updatedAt: "2026-12-04T01:00:00.000Z", result: "产出 B", comments: [] },
  { id: 103, title: "测试任务 C", assignee: "worker-01", status: "done",
    updatedAt: "2026-12-04T02:00:00.000Z", result: "产出 C", comments: [] },
  { id: 104, title: "未完成任务 D", assignee: "worker-01", status: "queued",
    updatedAt: "2026-12-04T03:00:00.000Z", result: "", comments: [] },
];
const dataFile = path.join(dir, "ghostbus-data.json");
fs.writeFileSync(dataFile, JSON.stringify(
  { agents: [], tasks: stubTasks, messages: [], events: [], files: {}, seq: 0 }, null, 2));
// 桩密钥文件（仅测试用假值，不连真实中转）。
fs.writeFileSync(path.join(dir, "relay-key.txt"), "test-relay-key");
fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "test-console-token");

// 桩 MCP：记录每次 tools/call，供断言“不向中转写 verdict”。
const mcpCalls = [];
const mcp = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload = {};
    try { payload = JSON.parse(body || "{}"); } catch {}
    const name = payload?.params?.name;
    const args = payload?.params?.arguments || {};
    mcpCalls.push({ tool: name, args });
    let result = {};
    if (name === "bus_list_tasks") result = { tasks: stubTasks };
    else if (name === "bus_comment_task") {
      const t = stubTasks.find((x) => Number(x.id) === Number(args.id));
      if (t) t.comments.push({ body: args.body });
      result = { ok: true };
    } else if (name === "bus_heartbeat") result = { ok: true };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: payload.id ?? 1,
      result: { content: [{ type: "text", text: JSON.stringify(result) }] } }));
  });
});
await new Promise((r) => mcp.listen(0, "127.0.0.1", r));
const mcpPort = mcp.address().port;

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
    FLEET_WS_ROOT: dir },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
child.stdout.on("data", (c) => { serverLog += c; });
child.stderr.on("data", (c) => { serverLog += c; });

const base = `http://127.0.0.1:${port}`;
async function call(method, p, body) {
  const res = await fetch(base + p, method === "GET" ? {} : {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}
async function waitReady() {
  const deadline = Date.now() + 10000;
  for (;;) {
    try { const r = await call("GET", "/api/review"); if (r.status === 200) return; }
    catch {}
    if (Date.now() > deadline) throw new Error(`server did not start in 10s; log: ${serverLog}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}
const readReviews = () => JSON.parse(fs.readFileSync(path.join(dir, "reviews.json"), "utf8"));
const commentCalls = () => mcpCalls.filter((c) => c.tool === "bus_comment_task");

let n = 0;
const ok = (label) => { n += 1; console.log(`ok ${n} - ${label}`); };

try {
  await waitReady();

  // 1. note 为空回 400。
  let r = await call("POST", "/api/review/owner-decision", { ids: [101], by: "总管", note: "" });
  assert.equal(r.status, 400);
  ok("note 为空回 400");

  // 2. note 只有空白回 400。
  r = await call("POST", "/api/review/owner-decision", { ids: [101], by: "总管", note: "   " });
  assert.equal(r.status, 400);
  ok("note 只有空白回 400");

  // 3. ids 为空回 400。
  r = await call("POST", "/api/review/owner-decision", { ids: [], by: "总管", note: "等主人定" });
  assert.equal(r.status, 400);
  ok("ids 为空回 400");

  // 4. ids 超 50 回 400。
  r = await call("POST", "/api/review/owner-decision",
    { ids: Array.from({ length: 51 }, (_, i) => 200 + i), by: "总管", note: "等主人定" });
  assert.equal(r.status, 400);
  ok("ids 超 50 回 400");

  // 5. 正常标记 101/102：200，reviews.json 里 status 为 owner-decision，
  //    含原因 note、标记人 by 与 ISO 时间 at。
  const beforeComments = commentCalls().length;
  r = await call("POST", "/api/review/owner-decision",
    { ids: [101, 102], by: "总管", note: "等主人定夺方向" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.results.map((x) => [x.id, x.ok]), [[101, true], [102, true]]);
  const reviews = readReviews();
  for (const id of [101, 102]) {
    assert.equal(reviews[String(id)].status, "owner-decision");
    assert.equal(reviews[String(id)].note, "等主人定夺方向");
    assert.equal(reviews[String(id)].by, "总管");
    assert.match(reviews[String(id)].at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  }
  ok("正常标记：reviews.json status=owner-decision，含原因与时间");

  // 6. 不向中转写 verdict：标记前后 bus_comment_task 调用数不变，
  //    且中转任务 101/102 的 comments 仍为空。
  assert.equal(commentCalls().length, beforeComments);
  assert.deepEqual(stubTasks.find((t) => t.id === 101).comments, []);
  assert.deepEqual(stubTasks.find((t) => t.id === 102).comments, []);
  ok("标记不向中转写 verdict 留言");

  // 7. 审计有 review.owner-decision（逐项 + 汇总），detail 含原因。
  r = await call("GET", "/api/audit?limit=100");
  assert.equal(r.status, 200);
  const odAudits = (r.json.audit || []).filter((a) => a.action === "review.owner-decision");
  assert.ok(odAudits.some((a) => a.target === "task:101" && a.detail.includes("等主人定夺方向")));
  assert.ok(odAudits.some((a) => a.target === "task:102"));
  assert.ok(odAudits.some((a) => a.target === "review:owner-decision"));
  ok("审计有 review.owner-decision（逐项与汇总）");

  // 8. GET /api/review 两列分开：pending 只剩 103，ownerDecision 有
  //    101/102 且带原因，decided 为空，counts.ownerDecision=2。
  r = await call("GET", "/api/review");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.pending.map((t) => t.id), [103]);
  assert.deepEqual(r.json.ownerDecision.map((t) => t.id).sort(), [101, 102]);
  assert.equal(r.json.ownerDecision.find((t) => t.id === 101).note, "等主人定夺方向");
  assert.equal(r.json.ownerDecision.find((t) => t.id === 101).status, "owner-decision");
  assert.deepEqual(r.json.decided, []);
  assert.equal(r.json.counts.pending, 1);
  assert.equal(r.json.counts.ownerDecision, 2);
  assert.equal(r.json.counts.approved, 0);
  assert.equal(r.json.counts.rejected, 0);
  ok("GET /api/review：pending 与 owner-decision 两列分开");

  // 9. 未完成任务逐项失败不中断整批：103 成功标记，104 报 task not done。
  r = await call("POST", "/api/review/owner-decision",
    { ids: [103, 104], by: "总管", note: "等主人定夺方向" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.results, [
    { id: 103, ok: true, error: null }, { id: 104, ok: false, error: "task not done" }]);
  assert.equal(readReviews()["103"].status, "owner-decision");
  assert.equal(readReviews()["104"], undefined);
  ok("未完成任务逐项失败不中断整批");

  // 10. 完整流程：103 已标记→分列显示→再决定过审清除标记。
  //     标记后分列确认，再 POST /api/review approved。
  r = await call("GET", "/api/review");
  assert.deepEqual(r.json.ownerDecision.map((t) => t.id).sort(), [101, 102, 103]);
  assert.deepEqual(r.json.pending.map((t) => t.id), []);
  const commentsBeforeDecide = commentCalls().length;
  r = await call("POST", "/api/review", { id: 103, decision: "approved", by: "总管", note: "" });
  assert.equal(r.status, 200);
  assert.equal(r.json.status, "approved");
  // 再决定走了正常写回通道：中转收到一条「评审：过审」verdict。
  assert.equal(commentCalls().length, commentsBeforeDecide + 1);
  assert.match(stubTasks.find((t) => t.id === 103).comments[0].body, /^评审：过审/);
  // 标记已清除：ownerDecision 不再含 103，decided 含 103 且为 approved；
  // reviews.json 里 status 已改，history 保留 owner-decision 旧记录。
  r = await call("GET", "/api/review");
  assert.deepEqual(r.json.ownerDecision.map((t) => t.id).sort(), [101, 102]);
  assert.equal(r.json.decided.find((t) => t.id === 103).status, "approved");
  assert.equal(readReviews()["103"].status, "approved");
  assert.ok(readReviews()["103"].history.some((h) => h.status === "owner-decision"));
  ok("完整流程：标记→分列→再决定清除");

  // 11. 重复标记更新原因与时间：101 再次标记新原因，旧记录进 history。
  const prevAt = readReviews()["101"].at;
  await new Promise((res2) => setTimeout(res2, 5));
  r = await call("POST", "/api/review/owner-decision",
    { ids: [101], by: "总管", note: "主人改主意了，再等等" });
  assert.equal(r.status, 200);
  assert.equal(readReviews()["101"].note, "主人改主意了，再等等");
  assert.notEqual(readReviews()["101"].at, prevAt);
  assert.equal(readReviews()["101"].history.length, 1);
  assert.equal(readReviews()["101"].history[0].status, "owner-decision");
  assert.equal(readReviews()["101"].history[0].note, "等主人定夺方向");
  ok("重复标记更新原因与时间，旧记录进 history");

  console.log(`\nPASS: ${n}/11 tests passed`);
} finally {
  child.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 300));
  if (!child.killed) child.kill("SIGKILL");
  mcp.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
});

// ---- framework section #44: test_console_review_owner_decision_ui.mjs RETIRED hist=console-v47.html ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_review_owner_decision_ui.mjs", async () => {
// test_console_review_owner_decision.mjs — 待审区「待主人决定」标记·界面（任务 #468）。
// 用桩服务 + headless Chromium（Playwright 缓存的 stock chrome-headless-shell，
// 非 Meta 定制版，故无 WebGL 策略检查）跑真实页面断言：
// 覆盖：待审行有「待主人决定」按钮、原因框必填（空不提交）、填原因标记后
// POST /api/review/owner-decision 且两列刷新、待主人决定行可决定（决定后两列
// 刷新）、待审计数只计 pending、页面高度不回归（1600x900：总览 ≤1080px，其余
// ≤1350px；空待主人决定时与 v47 基线差 ≤80px）、服务端字段名兼容
// （ownerDecision / 'owner-decision'）、原有过审/驳回回归。
// 运行：node --test tests/test_console_review_owner_decision.mjs
// （与 console-owner-decision.html、console-v47.html 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const CHROME = process.env.OD_CHROME ||
  path.join(os.homedir(), ".cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell");
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let PORT = pickPort(23100, 900);
let CDP_PORT = pickPort(24100, 900);
let BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 桩数据 ---------- */
function mkTask(id, title, by, result = "") {
  return { id, title, status: "pending", claimedBy: by, assignee: by, completedAt: "2026-12-03T20:00:00.000Z", result, outputs: [] };
}
function freshReview(odCount = 1, pendingCount = 3) {
  const all = [mkTask(101, "测试任务 A", "worker-01", "完成说明 A"), mkTask(102, "测试任务 B", "worker-02", "完成说明 B"), mkTask(103, "测试任务 C", "worker-01", "")];
  const od = odCount ? [{ id: 100, title: "测试任务 OD", status: "owner-decision", claimedBy: "worker-01", assignee: "worker-01", completedAt: "2026-12-03T19:00:00.000Z", result: "完成说明 OD", outputs: [], ownerDecisionNote: "等主人确认口径", ownerDecidedAt: "2026-12-03T21:00:00.000Z", by: "总管" }] : [];
  return {
    pending: all.slice(0, pendingCount),
    ownerDecision: od,
    decided: [{ id: 99, title: "已评审任务", status: "approved", claimedBy: "worker-02", assignee: "worker-02", completedAt: "2026-12-03T18:00:00.000Z", result: "", outputs: [], by: "总管", at: "2026-12-03T20:30:00.000Z", note: "" }],
  };
}
let review = freshReview();
let odKey = "camel"; // 'camel' -> ownerDecision；'dash' -> 'owner-decision'
let posts = []; // 记录发到 /api/review* 的 POST
const STATE = {
  seq: 2946,
  counts: { total: 10, queued: 2, claimed: 3, done: 4, cancelled: 1 },
  agents: [
    { name: "worker-01", displayName: "worker-01", present: true, role: "member", position: "", dispatchPaused: false, avatarUrl: null, currentTasks: [] },
    { name: "worker-02", displayName: "worker-02", present: true, role: "member", position: "", dispatchPaused: false, avatarUrl: null, currentTasks: [] },
  ],
  usage: { members: [{ name: "worker-01", week_pct: 12, extra: "剩余 80%", reset: "2026-12-07 09:00", asof: "2026-12-03 23:00" }], alert_at_pct: 80 },
  wsCurrent: "", events: [], tasks: [],
};
function reviewPayload() {
  const counts = {
    pending: review.pending.length,
    approved: review.decided.filter((t) => t.status === "approved").length,
    rejected: review.decided.filter((t) => t.status === "rejected").length,
  };
  const v = { counts, pending: review.pending, decided: review.decided };
  if (odKey === "camel") v.ownerDecision = review.ownerDecision;
  else v["owner-decision"] = review.ownerDecision;
  return v;
}
function readBody(req) {
  return new Promise((resolve) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => { try { resolve(JSON.parse(s || "{}")); } catch { resolve({}); } }); });
}
function send(res, code, obj) { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); }

/* ---------- 桩服务 ---------- */
let server;
async function startServer() {
  // 端口随机碰撞重试（任务 #740）：桩服务 listen 失败 EADDRINUSE 时重选再试，最多 5 次。
  server = http.createServer(async (req, res) => {
      const u = new URL(req.url, BASE);
      const p = u.pathname;
      if (req.method === "GET" && (p === "/console-owner-decision.html" || p === "/console-v47.html" || p === "/")) {
        const file = p === "/console-v47.html" ? "console-v47.html" : "console-owner-decision.html";
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(fs.readFileSync(path.join(ROOT, file)));
        return;
      }
      if (req.method === "GET" && p === "/api/review") { send(res, 200, reviewPayload()); return; }
      if (req.method === "POST" && p === "/api/review/owner-decision") {
        const b = await readBody(req);
        posts.push({ path: p, body: b });
        if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 50) { send(res, 400, { error: "ids 为空或超过 50" }); return; }
        if (!String(b.note || "").trim()) { send(res, 400, { error: "note 必填" }); return; }
        const results = [];
        for (const id of b.ids) {
          const i = review.pending.findIndex((t) => t.id === id);
          if (i < 0) { results.push({ id, ok: false, error: "不在待审列" }); continue; }
          const t = review.pending.splice(i, 1)[0];
          t.status = "owner-decision"; t.ownerDecisionNote = b.note.trim(); t.ownerDecidedAt = new Date().toISOString(); t.by = b.by || "";
          review.ownerDecision.push(t);
          results.push({ id, ok: true });
        }
        send(res, 200, { ok: true, results });
        return;
      }
      if (req.method === "POST" && p === "/api/review") {
        const b = await readBody(req);
        posts.push({ path: p, body: b });
        const src = review.pending.findIndex((t) => t.id === b.id) >= 0 ? review.pending : review.ownerDecision;
        const i = src.findIndex((t) => t.id === b.id);
        if (i < 0) { send(res, 400, { error: "任务不在待审/待主人决定列" }); return; }
        const t = src.splice(i, 1)[0];
        t.status = b.decision; t.by = b.by || ""; t.at = new Date().toISOString(); t.note = b.note || "";
        review.decided.unshift(t);
        send(res, 200, { ok: true });
        return;
      }
      if (req.method === "POST" && p === "/api/review/bulk") {
        const b = await readBody(req);
        posts.push({ path: p, body: b });
        send(res, 200, { results: (b.ids || []).map((id) => ({ id, ok: true })) });
        return;
      }
      if (req.method === "GET" && p === "/api/state") { send(res, 200, STATE); return; }
      if (req.method === "GET" && p === "/__test__/reset") {
        review = freshReview(Number(u.searchParams.get("od") ?? 1), Number(u.searchParams.get("pending") ?? 3));
        posts = [];
        send(res, 200, { ok: true });
        return;
      }
      if (req.method === "GET" && p === "/__test__/posts") { send(res, 200, { posts }); return; }
      if (req.method === "GET" && p === "/__test__/review") { send(res, 200, reviewPayload()); return; }
      if (req.method === "GET" && p === "/__test__/odkey") { odKey = u.searchParams.get("key") === "dash" ? "dash" : "camel"; send(res, 200, { ok: true, odKey }); return; }
      if (p.startsWith("/api/")) { send(res, 200, {}); return; } // 其余接口桩：空对象，各 loader 自带 try/catch
      res.writeHead(404); res.end("not found");
    });
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await listenAsync(server, PORT);
      return;
    } catch (e) {
      await closeServer(server);
      if (e?.code !== "EADDRINUSE" || attempt === 4) throw e;
      PORT = pickPort(23100, 900);
      BASE = `http://127.0.0.1:${PORT}`;
    }
  }
}

/* ---------- CDP ---------- */
let chrome, ws, msgId = 0;
const cdpPending = new Map();
const pageErrors = [];
function cdp(method, params = {}) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    cdpPending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evalJs(expression, awaitPromise = false) {
  const r = await cdp("Runtime.evaluate", { expression, awaitPromise, returnByValue: true });
  if (r.exceptionDetails) throw new Error("页面 JS 异常：" + JSON.stringify(r.exceptionDetails).slice(0, 600));
  return r.result ? r.result.value : undefined;
}
async function waitFor(expression, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { if (await evalJs(expression)) return true; } catch { /* 再试 */ }
    await sleep(200);
  }
  throw new Error("等待超时：" + expression);
}
async function loadPage(file) {
  await cdp("Page.navigate", { url: BASE + "/" + file });
  await waitFor(`document.readyState === 'complete' && document.querySelectorAll('#review-pending .review-card').length >= 1`);
  // 桩掉弹窗，避免 headless 下 alert/prompt 阻塞脚本
  await evalJs(`window.__alerts = []; window.alert = (m) => { window.__alerts.push(String(m)); }; window.prompt = () => (window.__promptValue || '');`);
  await sleep(300);
}
async function testReset(query = "") {
  await fetch(BASE + "/__test__/reset" + query);
  await fetch(BASE + "/__test__/odkey?key=camel");
}
async function measureHeights() {
  const panes = ["overview", "alerts", "audit", "board", "review", "inbox", "project", "outputs", "workspace", "usage", "diagnosis"];
  const out = {};
  for (const name of panes) {
    out[name] = await evalJs(`switchTab(${JSON.stringify(name)}); document.querySelector('.page[data-pane="${name}"]').scrollHeight`);
  }
  return out;
}

before(async () => {
  await startServer();
  CDP_PORT = await pickFreePort(24100, 900); // CDP 端口先探查，撞车即重选（任务 #740）。
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "od-chrome-"));
  chrome = spawn(CHROME, ["--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
    `--remote-debugging-port=${CDP_PORT}`, "--window-size=1600,900", `--user-data-dir=${profile}`, "about:blank"],
    { stdio: "ignore" });
  const t0 = Date.now();
  let targets;
  while (Date.now() - t0 < 30000) {
    try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); break; }
    catch { await sleep(300); }
  }
  assert.ok(targets, "CDP 未启动");
  const page = targets.find((t) => t.type === "page");
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && cdpPending.has(m.id)) { cdpPending.get(m.id).resolve(m.result || {}); cdpPending.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") pageErrors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 300));
  };
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
});

after(async () => {
  try { ws && ws.close(); } catch {}
  try { chrome && chrome.kill(); } catch {}
  await new Promise((r) => server.close(r));
});

test("待审行有「待主人决定」按钮，待主人决定区单独列出", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  assert.equal(await evalJs(`document.querySelectorAll('[data-owner-decide]').length`), 3);
  assert.match(await evalJs(`document.querySelector('[data-owner-decide="101"]').textContent`), /待主人决定/);
  assert.equal(await evalJs(`document.querySelectorAll('#review-owner-decision .review-card').length`), 1);
  assert.match(await evalJs(`document.getElementById('review-owner-decision').textContent`), /#100/);
});

test("原因框必填：空原因不提交，取消不标记", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('[data-owner-decide="101"]').click()`);
  assert.notEqual(await evalJs(`document.getElementById('rv-od-note-box').style.display`), "none");
  await evalJs(`document.getElementById('rv-od-note-ok').click()`);
  await sleep(500);
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  assert.equal(posts.posts.filter((p) => p.path === "/api/review/owner-decision").length, 0, "空原因不应发 POST");
  assert.match((await evalJs(`window.__alerts.join(' ')`)), /原因/);
  assert.notEqual(await evalJs(`document.getElementById('rv-od-note-box').style.display`), "none", "空原因提交后原因框应仍打开");
  await evalJs(`document.getElementById('rv-od-note-cancel').click()`);
  assert.equal(await evalJs(`document.getElementById('rv-od-note-box').style.display`), "none");
  assert.equal(await evalJs(`document.querySelectorAll('#review-pending .review-card').length`), 3);
});

test("填原因标记：POST /api/review/owner-decision，两列刷新", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('[data-owner-decide="102"]').click()`);
  await evalJs(`document.getElementById('rv-od-note').value = '等主人拍板'; document.getElementById('rv-od-note-ok').click()`);
  await waitFor(`document.querySelectorAll('#review-pending .review-card').length === 2 && document.querySelectorAll('#review-owner-decision .review-card').length === 2`);
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  const mark = posts.posts.find((p) => p.path === "/api/review/owner-decision");
  assert.ok(mark, "应 POST /api/review/owner-decision");
  assert.deepEqual(mark.body.ids, [102]);
  assert.equal(mark.body.note, "等主人拍板");
  assert.equal(mark.body.by, "总管");
  const odText = await evalJs(`document.getElementById('review-owner-decision').textContent`);
  assert.match(odText, /#102/);
  assert.match(odText, /等主人拍板/);
  assert.match(odText, /标记/);
  assert.match(await evalJs(`document.getElementById('review-counts').textContent`), /待主人决定 2/);
});

test("待主人决定行可决定：过审后两列刷新", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('#review-owner-decision [data-decide="approved"]').click()`);
  await waitFor(`document.querySelectorAll('#review-owner-decision .review-card').length === 0`);
  assert.match(await evalJs(`document.getElementById('review-decided').textContent`), /#100/);
  assert.equal(await evalJs(`document.querySelectorAll('#review-pending .review-card').length`), 3, "决定待主人决定项不应动 pending 列");
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  const d = posts.posts.find((p) => p.path === "/api/review");
  assert.ok(d && d.body.id === 100 && d.body.decision === "approved");
});

test("待审计数只计 pending，不含待主人决定", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  assert.equal(await evalJs(`document.getElementById('review-bdg').textContent`), "3");
  assert.match(await evalJs(`document.getElementById('review-counts').textContent`), /待审 3 · 待主人决定 1/);
  const kpi = await evalJs(`[...document.querySelectorAll('.kpi-card')].find(c => c.textContent.includes('待审')).querySelector('.kpi-card__value').textContent`);
  assert.equal(kpi, "3");
});

test("页面高度不回归（1600x900）：总览 ≤1080px，其余 ≤1350px；空待主人决定时与 v47 基线差 ≤80px", { timeout: 120000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  const h = await measureHeights();
  assert.ok(h.overview <= 1080, `总览高度 ${h.overview} 超过 1080`);
  for (const [k, v] of Object.entries(h)) {
    if (k === "overview") continue;
    assert.ok(v <= 1350, `${k} 高度 ${v} 超过 1350`);
  }
  // 空待主人决定时，与 v47 基线同数据对比
  await testReset("?od=0");
  await loadPage("console-owner-decision.html");
  const hNew = await evalJs(`switchTab('review'); document.querySelector('.page[data-pane="review"]').scrollHeight`);
  await loadPage("console-v47.html");
  const hOld = await evalJs(`switchTab('review'); document.querySelector('.page[data-pane="review"]').scrollHeight`);
  assert.ok(hNew - hOld <= 80, `空待主人决定时待审页比基线高 ${hNew - hOld}px（新 ${hNew}，基线 ${hOld}），超过 80px`);
});

test("字段名兼容：服务端用 'owner-decision' 键返回时同样渲染", { timeout: 60000 }, async () => {
  await testReset();
  await fetch(BASE + "/__test__/odkey?key=dash");
  await loadPage("console-owner-decision.html");
  assert.equal(await evalJs(`document.querySelectorAll('#review-owner-decision .review-card').length`), 1);
  assert.match(await evalJs(`document.getElementById('review-owner-decision').textContent`), /#100/);
});

test("回归：原有过审/驳回仍可用", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('#review-pending [data-decide="approved"][data-id="101"]').click()`);
  await waitFor(`document.querySelectorAll('#review-pending .review-card').length === 2`);
  assert.match(await evalJs(`document.getElementById('review-decided').textContent`), /#101/);
  await evalJs(`window.__promptValue = '数据口径不对'; document.querySelector('#review-pending [data-decide="rejected"][data-id="102"]').click()`);
  await waitFor(`document.querySelectorAll('#review-pending .review-card').length === 1`);
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  const rej = posts.posts.filter((p) => p.path === "/api/review").find((p) => p.body.decision === "rejected");
  assert.ok(rej && rej.body.id === 102 && rej.body.note === "数据口径不对");
});
});

// ---- script section #45: test_console_scrollbar_870.mjs RETIRED hist=console-v114.html ----
(RUN_RETIRED_1882 ? test : test.skip)("test_console_scrollbar_870.mjs (script section)", async () => {
// 任务 #870：滚动条样式与主色调一致。
// 用法：node tests/test_console_scrollbar_870.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v113 基线路径可做对照（应至少 3 项失败）。
const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console-v114.html");
const html = readFileSync(target, "utf8");
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n");
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, "");

const rules = new Map();
for (const m of cssNoComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].trim().replace(/\s+/g, " ");
  if (!sel) continue;
  rules.set(sel, ((rules.get(sel) || "") + ";" + m[2].trim()));
}
const rule = sel => rules.get(sel) || "";
const decl = (sel, prop) => {
  const m = rule(sel).match(new RegExp("(?:^|;)\\s*" + prop + "\\s*:\\s*([^;]+)"));
  return m ? m[1].trim() : null;
};

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// Firefox 等价规则：全站细滚动条 + 滑块/轨道同色口径
check("Firefox：* scrollbar-width 为 thin", decl("*", "scrollbar-width") === "thin");
check("Firefox：* scrollbar-color 为 var(--text-3) transparent",
  decl("*", "scrollbar-color") === "var(--text-3) transparent");

// WebKit 伪元素齐全：尺寸/轨道/滑块/悬停/拐角
check("WebKit：*::-webkit-scrollbar 宽高均为 8px（细滚动条）",
  decl("*::-webkit-scrollbar", "width") === "8px" &&
  decl("*::-webkit-scrollbar", "height") === "8px");
check("WebKit：轨道透明", decl("*::-webkit-scrollbar-track", "background") === "transparent");
check("WebKit：滑块用已有雾蓝灰令牌 var(--text-3)",
  decl("*::-webkit-scrollbar-thumb", "background") === "var(--text-3)");
check("WebKit：滑块圆角 + 透明边框收细（padding-box 裁剪）",
  decl("*::-webkit-scrollbar-thumb", "border-radius") === "999px" &&
  decl("*::-webkit-scrollbar-thumb", "border") === "2px solid transparent" &&
  decl("*::-webkit-scrollbar-thumb", "background-clip") === "padding-box");
check("WebKit：滑块悬停加深一档 var(--text-2)",
  decl("*::-webkit-scrollbar-thumb:hover", "background") === "var(--text-2)" &&
  decl("*::-webkit-scrollbar-thumb:hover", "background-clip") === "padding-box");
check("WebKit：拐角透明", decl("*::-webkit-scrollbar-corner", "background") === "transparent");

// 全站覆盖：实际存在的 overflow:auto 容器都在，靠 * 统一规则覆盖，无专属滚动条规则
const CONTAINERS = [".nav-list", ".content", ".table-scroll", "pre.plain",
  ".ws-trash-list", ".drawer-body", ".board-column", ".cmdk-list"];
check("盘点容器均存在且为 overflow auto（纵/横）",
  CONTAINERS.every(s => /overflow(-[xy])?\s*:\s*auto/.test(rule(s))));
check("无容器专属 ::-webkit-scrollbar 规则（统一走 *）",
  [...rules.keys()].filter(s => s.includes("::-webkit-scrollbar"))
    .every(s => s.startsWith("*::")));
check("scrollbar 声明只出现在统一集合与既有 thin 声明内",
  [...rules.entries()].every(([sel, body]) => {
    if (!/scrollbar/.test(body)) return true;
    if (sel === "*" || sel.startsWith("*::")) return true;
    // 基线既有：.table-scroll / 移动端 .nav-list / .board-column 的 scrollbar-width:thin
    return /(?:^|;)\s*scrollbar-width\s*:\s*thin\s*(;|$)/.test(body) &&
      !/scrollbar-color|::-webkit-scrollbar/.test(sel + body);
  }));

// 颜色只用已有令牌、无新色值、令牌未改
check("滚动条颜色只用已有令牌（--text-3/--text-2/transparent，无十六进制）",
  ["*", "*::-webkit-scrollbar-track", "*::-webkit-scrollbar-thumb",
   "*::-webkit-scrollbar-thumb:hover", "*::-webkit-scrollbar-corner"]
    .every(s => !/#[0-9a-fA-F]{3,8}\b/.test(rule(s))));
const BASE_HEX = new Set(["#f3f5f7", "#ffffff", "#eef1f5", "#fcfdfe", "#dbe1e9", "#242b34",
  "#5f6d7e", "#8b96a5", "#3f6188", "#3e7a5f", "#2f6b4f", "#a87f35", "#8a6420", "#ac4b3e",
  "#9c4234", "#000", "#fff", "#222", "#ccc"]);
const hexes = new Set([...cssNoComments.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0].toLowerCase()));
check("无新配色：CSS 十六进制色值均为基线已有", [...hexes].every(h => BASE_HEX.has(h)));
check("令牌本身未改（--text-2/--text-3/--surface-2）",
  css.includes("--text-2:#5f6d7e") && css.includes("--text-3:#8b96a5") &&
  css.includes("--surface-2:#eef1f5"));

// 布局口径不变：不预留 gutter、页面高度口径不变
check("不加 scrollbar-gutter（不常驻预留槽宽，保布局尺寸）",
  !/scrollbar-gutter/.test(cssNoComments));
check("页面高度口径不变（html,body 100% / .app-shell 100dvh）",
  decl("html,body", "height") === "100%" &&
  (rule(".app-shell").includes("height:100vh") && rule(".app-shell").includes("height:100dvh")));

// 内联 JS 可编译
let jsOk = true, jsCount = 0;
for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
  if (!m[1].trim()) continue;
  jsCount++;
  try { new vm.Script(m[1]); } catch { jsOk = false; }
}
check(`内联 JS 可编译（${jsCount} 段）`, jsOk && jsCount > 0);

console.log(`\n${pass} 通过 / ${fail} 失败`);
{ assert.equal((fail ? 1 : 0), 0, 'script section exit code (harness adaptation #1882)'); return; }
});

// ---- script section #46: test_console_spacing_scale_761.mjs RETIRED hist=console-v89.html,console-v89.html.b64 ----
(RUN_RETIRED_1882 ? test : test.skip)("test_console_spacing_scale_761.mjs (script section)", async () => {
/**
 * test_console_spacing_scale_761.mjs — #761 全站间距刻度统一。
 *
 * 刻度表（8/12/16/24 四档，0 与 auto 不动）：
 *   8  = 紧凑：小卡片内边距、行距、微间距（任务卡片、文件行、表元）
 *   12 = 默认：小卡片内边距、区块标题间距、中等 gap（看板列、通知、抽屉行）
 *   16 = 标准：标准卡片内边距、区块 gap（面板、看板网格、成员卡片）
 *   24 = 大：页面内边距、大区块间距（.content、空态）
 * 值映射（就近刻度）：2,3,4,5,6,7->8；10->12；14->16；18->16；20->16
 * （.empty-state__text margin-bottom 20px 特例 ->24）；28,32,40,48->24。
 * 例外（不在刻度范围内，见 README-761.md）：
 *   控件内部：.btn/.btn--small/.chip/输入框/.badge/.new-tag/.task-dur/.nav-badge
 *   像素定位：.hb-dot/.hb-dot--key/.hb-track/.hb-gaps/.meter/.meter-scale/
 *             .ch-field>label
 *
 * 静态断言（纯 node，不联网）：刻度合规、刻度表抽查、例外未动、
 * 字号与配色未动、diff 只动间距。
 * 渲染断言（有 headless 浏览器时跑 CDP + 本地桩服务，无浏览器时 SKIP）：
 * 1600x900 各页高度在限值内（总览≤1080、其余≤1350），且每页不比同种子
 * 数据的基线高出超过一档（24px）；390 总览与看板均无横向溢出。
 * 高度取两项：documentElement.scrollHeight（验收口径）与 .content
 * scrollHeight（真正滚动的列；文档高被 100dvh 外壳锁死在视口高）。
 * SCREENSHOT_DIR 设置时存截图。
 *
 * 页面定位：CONSOLE_UI_HTML 环境变量优先；否则按仓库布局找
 *   ../task-761/console-ui-761.html.b64 或 ../task-761/console-ui-761.html；
 * 基线：CONSOLE_V89_HTML 环境变量优先，否则 ../console-v89.html.b64。
 *
 * 用法：node tests/test_console_spacing_scale_761.mjs（仓库根目录下跑）
 * 退出码：0 = 全部通过（渲染项无浏览器时记 SKIP）；1 = 有检查失败；
 *   2 = 找不到页面文件或基线文件。
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCALE = new Set([0, 8, 12, 16, 24]);
const EXCEPT_SELECTORS = new Set([
  ".btn", ".btn--small", ".chip",
  'input[type="text"],input[type="search"],input[type="number"],select,textarea',
  ".badge", ".new-tag", ".task-dur", ".nav-badge",
  ".hb-dot", ".hb-dot--key", ".hb-track", ".hb-gaps",
  ".meter", ".meter-scale", ".ch-field>label",
]);
const SPACING_PROPS = ["padding", "padding-top", "padding-right",
  "padding-bottom", "padding-left", "margin", "margin-top", "margin-right",
  "margin-bottom", "margin-left", "gap", "row-gap", "column-gap"];

function readMaybeB64(p) {
  const raw = fs.readFileSync(p);
  return p.endsWith(".b64")
    ? Buffer.from(raw.toString("utf8").replace(/\s+/g, ""), "base64").toString("utf8")
    : raw.toString("utf8");
}
function firstExisting(cands) {
  for (const p of cands) if (fs.existsSync(p)) return p;
  return null;
}
const uiPath = firstExisting([
  process.env.CONSOLE_UI_HTML,
  path.resolve(HERE, "..", "task-761", "console-ui-761.html.b64"),
  path.resolve(HERE, "..", "task-761", "console-ui-761.html"),
  path.resolve(HERE, "console-ui-761.html.b64"),
  path.resolve(HERE, "console-ui-761.html"),
].filter(Boolean));
const basePath = firstExisting([
  process.env.CONSOLE_V89_HTML,
  path.resolve(HERE, "..", "console-v89.html.b64"),
  path.resolve(HERE, "..", "console-v89.html"),
  path.resolve(HERE, "console-v89.html.b64"),
].filter(Boolean));
if (!uiPath || !basePath) {
  console.error("找不到页面文件或基线文件：ui=" + uiPath + " base=" + basePath);
  { assert.equal((2), 0, 'script section exit code (harness adaptation #1882)'); return; }
}
const html = readMaybeB64(uiPath);
const baseline = readMaybeB64(basePath);
console.log("页面文件：" + uiPath);
console.log("基线文件：" + basePath);

function styleBlock(h) {
  const m = h.match(/<style[^>]*>([\s\S]*?)<\/style>/);
  return m ? m[1] : "";
}
function stripComments(css) { return css.replace(/\/\*[\s\S]*?\*\//g, ""); }
// {selector: [body, ...]}（去掉注释、空白归一）
function rulesOf(h) {
  const out = new Map();
  for (const m of stripComments(styleBlock(h)).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].replace(/\s+/g, " ").trim();
    if (!out.has(sel)) out.set(sel, []);
    out.get(sel).push(m[2]);
  }
  return out;
}
function spacingDecls(body) {
  const out = [];
  for (const m of body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) {
    if (SPACING_PROPS.includes(m[1].trim())) out.push([m[1].trim(), m[2].trim()]);
  }
  return out;
}
function pxNums(v) { return [...v.matchAll(/(-?\d+)px/g)].map((m) => Number(m[1])); }
// 把间距声明里的 px 数值归一为 Npx（其余不动），用于“diff 只动间距”判定
function normalizeSpacing(h) {
  const re = new RegExp(
    `((?:${SPACING_PROPS.join("|")})\\s*:\\s*)([^;}{]+)`, "g");
  return h.replace(re, (m, head, vals) =>
    head + vals.replace(/-?\d+px/g, "Npx"));
}

const tests = [];
function test(name, fn) { tests.push([name, fn]); }

// 1. 刻度合规：除例外选择器外，所有间距 px 值都在 8/12/16/24（或 0/auto）
test("刻度合规：布局间距 px 值全在 8/12/16/24（0/auto 除外，例外选择器除外）", () => {
  const bad = [];
  for (const [sel, bodies] of rulesOf(html)) {
    if (EXCEPT_SELECTORS.has(sel)) continue;
    for (const b of bodies) for (const [, v] of spacingDecls(b)) {
      for (const n of pxNums(v)) if (!SCALE.has(n)) bad.push(`${sel} ${v}`);
    }
  }
  for (const m of html.matchAll(/style="([^"]*)"/g)) {
    for (const [, v] of spacingDecls(m[1])) {
      for (const n of pxNums(v)) if (!SCALE.has(n)) bad.push(`inline ${v}`);
    }
  }
  assert.equal(bad.length, 0, "仍有非刻度值：\n" + bad.slice(0, 10).join("\n"));
});

// 2. 刻度表抽查：四档各有代表、且值符合角色
test("刻度表抽查：页面/标准卡/小卡/行距四档齐全且值符合角色", () => {
  const rules = rulesOf(html);
  const get = (sel, prop) => {
    for (const b of (rules.get(sel) || [])) {
      for (const [p, v] of spacingDecls(b)) if (p === prop) return v;
    }
    return null;
  };
  assert.equal(get(".content", "padding"), "24px 24px 24px");
  assert.equal(get(".panel", "padding"), "16px 16px");
  assert.equal(get(".board-column", "padding"), "12px 16px");
  assert.equal(get(".task-card", "padding"), "8px 12px");
  assert.equal(get(".board-grid", "gap"), "16px");
  assert.equal(get(".review-card__head", "gap"), "12px");
  assert.equal(get(".file-row", "padding"), "8px 8px");
  assert.equal(get(".empty-state", "padding"), "24px 24px");
});

// 3. 例外未动：控件内部与像素定位选择器与基线完全一致
test("例外未动：控件内部与像素定位选择器与基线完全一致", () => {
  const a = rulesOf(baseline), b = rulesOf(html);
  for (const sel of EXCEPT_SELECTORS) {
    assert.deepEqual(b.get(sel) || null, a.get(sel) || null,
      "例外选择器被改动：" + sel);
  }
});

// 4. 字号与配色未动
test("字号与配色未动：font-size 与颜色声明分布与基线一致", () => {
  const dist = (h, re) => {
    const c = new Map();
    for (const m of h.matchAll(re)) c.set(m[1].trim(), (c.get(m[1].trim()) || 0) + 1);
    return c;
  };
  assert.deepEqual(dist(html, /font-size\s*:\s*([^;}{]+)/g),
    dist(baseline, /font-size\s*:\s*([^;}{]+)/g), "font-size 分布变了");
  assert.deepEqual(
    dist(html, /(?:color|background|border-color)\s*:\s*([^;}{]+)/g),
    dist(baseline, /(?:color|background|border-color)\s*:\s*([^;}{]+)/g),
    "颜色分布变了");
});

// 5. diff 只动间距：把间距数值归一后两文件应完全相同
test("diff 只动间距：间距数值归一后改后文件与基线完全相同", () => {
  assert.equal(normalizeSpacing(html), normalizeSpacing(baseline),
    "归一后仍有差异：改动超出间距范围");
});

// 6. 渲染断言（CDP + 桩服务；无浏览器时 SKIP）
test("渲染：1600x900 各页高度在限值内（总览≤1080、其余≤1350），390 无横向溢出", async () => {
  const shell = findShell();
  if (!shell) {
    console.log("  (SKIP：无 headless 浏览器)");
    return "skip";
  }
  const res = await runRenderChecks(shell);
  assert.ok(res.overview <= 1080, "总览高度超限：" + res.overview);
  for (const [tab, h] of Object.entries(res.tabs)) {
    assert.ok(h <= 1350, `${tab} 页高度超限：${h}`);
  }
  for (const [tab, h] of Object.entries(res.tabs)) {
    assert.ok(h <= res.baseTabs[tab] + 24,
      `${tab} 页比基线高出超过一档（24px）：改后 ${h}，基线 ${res.baseTabs[tab]}`);
  }
  // .content 是真正滚动的列：文档高被 100dvh 外壳锁死在视口高，
  // 内容列高度才是各页实际高度；同样断言限值与相对基线增量
  assert.ok(res.overviewContent <= 1080, "总览内容列高度超限：" + res.overviewContent);
  for (const [tab, h] of Object.entries(res.contentTabs)) {
    assert.ok(h <= 1350, `${tab} 页内容列高度超限：${h}`);
    assert.ok(h <= res.baseContentTabs[tab] + 24,
      `${tab} 页内容列比基线高出超过一档（24px）：改后 ${h}，基线 ${res.baseContentTabs[tab]}`);
  }
  assert.ok(res.overflow390 === false, "390 宽有横向溢出");
});

function findShell() {
  const cands = [
    process.env.CHROME_PATH,
    "/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell",
    "/opt/meta-chromium/chrome",
  ].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return c;
  return null;
}

async function runRenderChecks(chrome) {
  const LONG_TITLE = "这是一个超过六十字的很长很长的任务标题用来验证看板截断行为是否正常工作不会溢出换行在三列与单列下都应单行省略悬停可见全文的";
  const NOW = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const tasks = [
    { id: 901, title: LONG_TITLE, assignee: "worker-02", status: "queued", createdAt: iso(NOW - 3600e3) },
    { id: 902, title: "短标题冒烟", assignee: "worker-01", status: "queued", createdAt: iso(NOW - 7200e3) },
    { id: 903, title: "进行中任务", assignee: "worker-02", status: "claimed", createdAt: iso(NOW - 5400e3), claimedAt: iso(NOW - 3000e3), claimExpiresAt: iso(NOW + 3600e3) },
    { id: 904, title: "已完成任务", assignee: "worker-02", status: "done", createdAt: iso(NOW - 9000e3), completedAt: iso(NOW - 1800e3), result: "完成结果文本", review: "approved", claimSecs: 120, workSecs: 300 },
  ];
  const state = {
    seq: 5900,
    counts: { total: 4, queued: 2, claimed: 1, done: 1, cancelled: 0 },
    agents: [
      { name: "worker-02", role: "worker", present: true, avatarUrl: null, currentTasks: [], displayName: "worker-02" },
      { name: "worker-01", role: "worker", present: true, avatarUrl: null, currentTasks: [], displayName: "worker-01" },
      { name: "chovy", role: "coordinator", present: true, avatarUrl: null, currentTasks: [], displayName: "chovy" },
    ],
    usage: { week_pct: 43, extra: "0% used, 1B tokens left", reset: "2026-12-13 15:46 UTC", alert_at_pct: 80, pause_at_pct: 95, members: [] },
    queued: tasks.filter((t) => t.status === "queued"),
    claimed: tasks.filter((t) => t.status === "claimed"),
    done: tasks.filter((t) => t.status === "done"),
    events: [], messages: [],
  };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://127.0.0.1");
    const json = (o) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
    if (u.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html); return;
    }
    if (u.pathname === "/base") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(baseline); return;
    }
    if (u.pathname === "/api/state") return json(state);
    if (u.pathname === "/api/tasks") {
      let list = tasks.slice();
      const q = u.searchParams.get("q");
      const agent = u.searchParams.get("agent");
      if (q) list = list.filter((t) => (t.title + (t.result || "")).includes(q));
      if (agent) list = list.filter((t) => (t.claimedBy || t.assignee) === agent);
      return json(list);
    }
    if (u.pathname === "/api/task") {
      const t = tasks.find((x) => String(x.id) === u.searchParams.get("id"));
      if (!t) { res.writeHead(404); res.end("not found"); return; }
      return json({ ...t, events: [], messages: [], comments: [] });
    }
    if (u.pathname.startsWith("/api/")) return json({});
    res.writeHead(404); res.end("not found");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const dbgPort = 19431 + Math.floor(Math.random() * 500);
  const child = spawn(chrome,
    ["--remote-debugging-port=" + dbgPort, "--no-sandbox", "--disable-gpu",
     "--disable-dev-shm-usage", "--no-proxy-server", "about:blank"],
    { stdio: "ignore" });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    let target = null;
    for (let i = 0; i < 50 && !target; i++) {
      await sleep(300);
      try {
        const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
        target = list.find((t) => t.type === "page");
      } catch { /* 未就绪 */ }
    }
    if (!target) throw new Error("浏览器 DevTools 端点未就绪");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let msgId = 0;
    const pending = new Map();
    const errors = [];
    ws.onmessage = (ev) => {
      const d = JSON.parse(ev.data);
      if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
      if (d.method === "Runtime.exceptionThrown") errors.push("pageerror");
      if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push("console.error");
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++msgId;
      pending.set(id, (d) => (d.error ? reject(new Error(d.error.message)) : resolve(d.result)));
      ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error("CDP 超时：" + method)); } }, 30000);
    });
    const evalJs = async (expr) => {
      const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error("页面 JS 异常");
      return r.result.value;
    };
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
    for (let i = 0; i < 50; i++) {
      await sleep(300);
      if (await evalJs(`document.querySelectorAll('.task-card').length`)) break;
    }
    const tabs = ["overview", "alerts", "audit", "board", "review", "inbox",
      "project", "outputs", "workspace", "usage", "diagnosis"];
    const heights = {};
    const contentHeights = {};
    const measureAll = async (store, contentStore) => {
      for (const tab of tabs) {
        await evalJs(`switchTab('${tab}')`);
        await sleep(400);
        const h = await evalJs(`({doc: document.documentElement.scrollHeight, content: document.querySelector('.content').scrollHeight})`);
        store[tab] = h.doc;
        contentStore[tab] = h.content;
      }
    };
    await measureAll(heights, contentHeights);
    console.log("  各页文档高度 1600x900（改后）：" + JSON.stringify(heights));
    console.log("  各页内容列高度 1600x900（改后）：" + JSON.stringify(contentHeights));
    // 同种子数据量基线各页高度：改后每页不得比基线高出超过一档（24px）
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/base` });
    for (let i = 0; i < 50; i++) {
      await sleep(300);
      if (await evalJs(`document.querySelectorAll('.task-card').length`)) break;
    }
    const baseHeights = {};
    const baseContentHeights = {};
    await measureAll(baseHeights, baseContentHeights);
    console.log("  各页文档高度 1600x900（基线）：" + JSON.stringify(baseHeights));
    console.log("  各页内容列高度 1600x900（基线）：" + JSON.stringify(baseContentHeights));
    // 回到改后页：总览截图（1600）与看板截图（390）
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
    for (let i = 0; i < 50; i++) {
      await sleep(300);
      if (await evalJs(`document.querySelectorAll('.task-card').length`)) break;
    }
    await evalJs(`switchTab('overview')`);
    await sleep(400);
    const shotDir = process.env.SCREENSHOT_DIR;
    if (shotDir) {
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(shotDir, "shot-1600.png"), Buffer.from(r.data, "base64"));
    }
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await sleep(600);
    const overflow390 = await evalJs(`document.documentElement.scrollWidth > window.innerWidth`);
    await evalJs(`switchTab('board')`);
    await sleep(400);
    const overflow390Board = await evalJs(`document.documentElement.scrollWidth > window.innerWidth`);
    if (shotDir) {
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(shotDir, "shot-390.png"), Buffer.from(r.data, "base64"));
    }
    assert.equal(errors.length, 0, "页面有 JS 异常/console.error：" + errors.join(","));
    ws.close();
    return { overview: heights.overview, tabs: heights, baseTabs: baseHeights,
      overviewContent: contentHeights.overview, contentTabs: contentHeights,
      baseContentTabs: baseContentHeights,
      overflow390: overflow390 || overflow390Board };
  } finally {
    child.kill();
    server.close();
  }
}

let failed = 0, skipped = 0;
for (const [name, fn] of tests) {
  try {
    const r = await fn();
    if (r === "skip") { skipped++; console.log("SKIP " + name); }
    else console.log("PASS " + name);
  } catch (e) {
    failed++;
    console.log("FAIL " + name + "\n  " + String(e.message).split("\n").join("\n  "));
  }
}
console.log(`\n${tests.length - failed - skipped}/${tests.length} 通过，${skipped} 项跳过`);
if (failed) { assert.equal((1), 0, 'script section exit code (harness adaptation #1882)'); return; }
});

// ---- framework section #47: test_console_state_delta.mjs RETIRED hist=server-v80.mjs,server-v81.mjs ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_state_delta.mjs", async () => {
// 任务 #705：控制台 /api/state 差量模式服务端测试（桩数据跑，不碰现网）。
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-v81.mjs）：
//   node tests/test_console_state_delta.mjs
// 换被测模块（同套测试跑 v80 基线，应至少 5 项失败——v80 未导出 buildStateDelta）：
//   STATE_MODULE=../server-v80.mjs node tests/test_console_state_delta.mjs
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件。被测模块顶层 import 的 server-usage-nudge-writeback.mjs
// 若在模块同目录找不到，测试写一个仅满足 import 的桩（差量测试不调用它）。
const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-v81.mjs", import.meta.url);
const MODULE_PATH = fileURLToPath(MODULE_URL);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "state-delta-"));
const DATA_FILE = path.join(TMP, "ghostbus-data.json");
const REVIEWS_FILE = path.join(TMP, "reviews.json");

const nowISO = (agoMs = 0) => new Date(Date.now() - agoMs).toISOString();
const atMin = (id) => new Date(Date.UTC(2026, 11, 9, 0, 0, 0) + id * 60000).toISOString();

// ---- 桩数据：11 任务（3 queued / 2 claimed / 5 done / 1 cancelled），
// 6 消息（1 urgent），12 事件，seq 3598 ----
function stubData(extra = {}) {
  const agents = [
    { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(30000) },
    { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
    { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
  ];
  const tasks = [];
  for (const id of [1, 2, 3])
    tasks.push({ id, title: `queued ${id}`, assignee: "worker-01", status: "queued", createdAt: atMin(id), updatedAt: atMin(id) });
  for (const id of [4, 5])
    tasks.push({ id, title: `claimed ${id}`, assignee: "worker-01", claimedBy: "worker-01", status: "claimed",
      createdAt: atMin(id), updatedAt: atMin(id), claimExpiresAt: "2026-12-09T09:00:00.000Z" });
  for (let id = 100; id <= 104; id++)
    tasks.push({ id, title: `done ${id}`, assignee: "worker-01", claimedBy: "worker-01", status: "done",
      createdAt: atMin(id), updatedAt: atMin(id), result: `result ${id} ` + "x".repeat(200) });
  tasks.push({ id: 200, title: "cancelled 200", assignee: "worker-01", status: "cancelled", createdAt: atMin(200), updatedAt: atMin(200) });
  const messages = [];
  for (let id = 1; id <= 6; id++)
    messages.push({ id, from: "chovy", to: "worker-01", createdAt: atMin(id),
      body: `msg ${id}`, ...(id === 2 ? { urgency: "urgent" } : {}) });
  const events = [];
  for (let seq = 1; seq <= 10; seq++)
    events.push({ seq, at: atMin(seq), actor: seq % 2 ? "chovy" : "worker-01", type: "message.send", summary: `event ${seq}` });
  events.push({ seq: 11, at: atMin(11), actor: "worker-01", type: "task.claim", summary: "task #4 claimed by worker-01" });
  events.push({ seq: 12, at: atMin(12), actor: "worker-01", type: "task.claim", summary: "task #5 claimed by worker-01" });
  return { agents, tasks, messages, events, files: {}, seq: 3598, workspace: "test-ws", ...extra };
}

const data = stubData();
fs.writeFileSync(DATA_FILE, JSON.stringify(data));
fs.writeFileSync(REVIEWS_FILE, JSON.stringify({}));
fs.writeFileSync(path.join(TMP, "usage.json"), JSON.stringify({ members: [], alert_at_pct: 80 }));
const wsroot = path.join(TMP, "wsroot");
fs.mkdirSync(wsroot);
for (const n of ["a.txt", "b.txt"]) fs.writeFileSync(path.join(wsroot, n), "x");
fs.writeFileSync(path.join(TMP, "relay-key.txt"), "stub-relay-key");
fs.writeFileSync(path.join(TMP, "console-agent-token.txt"), "stub-token");

process.env.GHOSTBUS_DATA = DATA_FILE;
process.env.FLEET_WS_ROOT = wsroot;
fs.copyFileSync(MODULE_PATH, path.join(TMP, "server-under-test.mjs"));
// 被测模块顶层 import 的 writeback 模块：模块同目录有就用真的，没有写桩。
const writebackDst = path.join(TMP, "server-usage-nudge-writeback.mjs");
const writebackCandidates = [
  process.env.WRITEBACK_SRC,
  path.join(path.dirname(MODULE_PATH), "server-usage-nudge-writeback.mjs"),
].filter(Boolean);
const writebackSrc = writebackCandidates.find((p) => fs.existsSync(p));
if (writebackSrc) fs.copyFileSync(writebackSrc, writebackDst);
else fs.writeFileSync(writebackDst,
  "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
  "export function writeUsageFile() {}\n");
const mod = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);
const { buildState, buildStateDelta, parseSinceSeq } = mod;

function needDelta() {
  assert.equal(typeof buildStateDelta, "function",
    "被测模块未导出 buildStateDelta：没有差量模式（v80 基线缺陷）");
}
const stripNow = (st) => { const { now, ...rest } = st; return rest; };
const fullBytes = () => JSON.stringify(stripNow(buildState(null))).length;

test("1 全量调用行为不变：不带 sinceSeq 与 buildState 除 now 外逐字节一致", () => {
  needDelta();
  const a = stripNow(buildStateDelta(null, null));
  const b = stripNow(buildState(null));
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.seq, 3598);
  assert.equal("changed" in a, false, "全量响应不应带 changed 字段");
  assert.deepEqual(a.counts, { queued: 3, claimed: 2, done: 5, cancelled: 1, total: 11 });
});

test("2 无新事件：sinceSeq 等于当前 seq 只回小响应", () => {
  needDelta();
  const d = buildStateDelta(3598, null);
  assert.deepEqual(d, { seq: 3598, changed: false });
  assert.ok(JSON.stringify(d).length < fullBytes() / 10,
    `小响应 ${JSON.stringify(d).length} 字节应小于全量 ${fullBytes()} 字节的 1/10`);
});

test("3 旧 seq：sinceSeq 小于当前 seq 回全量", () => {
  needDelta();
  const d = stripNow(buildStateDelta(3597, null));
  assert.equal(d.seq, 3598);
  assert.equal("changed" in d, false);
  assert.deepEqual(d.queued.map((t) => t.id), [1, 2, 3]);
  assert.deepEqual(d.counts, { queued: 3, claimed: 2, done: 5, cancelled: 1, total: 11 });
});

test("4 未来 seq：sinceSeq 大于当前 seq 也只回小响应", () => {
  needDelta();
  assert.deepEqual(buildStateDelta(9999, null), { seq: 3598, changed: false });
});

test("5 非法 sinceSeq：非数字/负数/小数视为未带，回全量", () => {
  needDelta();
  assert.equal(typeof parseSinceSeq, "function", "被测模块未导出 parseSinceSeq（v80 基线缺陷）");
  assert.equal(parseSinceSeq("abc"), null);
  assert.equal(parseSinceSeq("-5"), null);
  assert.equal(parseSinceSeq("3.5"), null);
  assert.equal(parseSinceSeq(""), null);
  assert.equal(parseSinceSeq(null), null);
  assert.equal(parseSinceSeq("3598"), 3598);
  assert.equal(parseSinceSeq("3598.0"), 3598);
  for (const bad of ["abc", "-5", "3.5"]) {
    const d = stripNow(buildStateDelta(parseSinceSeq(bad), null));
    assert.equal(d.seq, 3598);
    assert.equal("changed" in d, false);
    assert.equal(d.counts.total, 11);
  }
});

test("6 有新事件：seq 变大且新增任务，一次刷新即见新任务", () => {
  needDelta();
  const next = stubData({ seq: 3599 });
  next.tasks.push({ id: 99, title: "queued 99", assignee: "worker-01", status: "queued",
    createdAt: atMin(99), updatedAt: atMin(99) });
  next.events.push({ seq: 13, at: atMin(13), actor: "chovy", type: "task.create", summary: "task #99 created" });
  fs.writeFileSync(DATA_FILE, JSON.stringify(next));
  mod.clearStateSlimCache();
  const d = stripNow(buildStateDelta(3598, null));
  assert.equal(d.seq, 3599);
  assert.equal("changed" in d, false);
  assert.deepEqual(d.queued.map((t) => t.id), [1, 2, 3, 99]);
  assert.equal(d.counts.queued, 4);
  // 恢复桩数据，供后续测试用。
  fs.writeFileSync(DATA_FILE, JSON.stringify(data));
  mod.clearStateSlimCache();
});

test("7 新事件后用新 seq 再刷新：又回小响应", () => {
  needDelta();
  const next = stubData({ seq: 3599 });
  fs.writeFileSync(DATA_FILE, JSON.stringify(next));
  mod.clearStateSlimCache();
  assert.deepEqual(buildStateDelta(3599, null), { seq: 3599, changed: false });
  fs.writeFileSync(DATA_FILE, JSON.stringify(data));
  mod.clearStateSlimCache();
});

test("8 urgency 过滤：等 seq 仍小响应，旧 seq 回全量且只含 urgent 消息", () => {
  needDelta();
  assert.deepEqual(buildStateDelta(3598, "urgent"), { seq: 3598, changed: false });
  const d = stripNow(buildStateDelta(3597, "urgent"));
  assert.equal(d.seq, 3598);
  assert.ok(d.messages.length >= 1);
  for (const m of d.messages) assert.equal(m.urgency, "urgent");
});

test("9 小响应不含全量字段：无 agents/queued/claimed/done/messages/counts", () => {
  needDelta();
  const d = buildStateDelta(3598, null);
  for (const k of ["agents", "queued", "claimed", "done", "messages", "counts", "events", "usage", "relayFiles", "wsRoot", "now"])
    assert.equal(k in d, false, `小响应不应含 ${k}`);
  assert.deepEqual(Object.keys(d).sort(), ["changed", "seq"]);
});

test("10 全量 seq 稳定：连续两次全量 seq 相同且无 changed 字段", () => {
  needDelta();
  const a = buildStateDelta(null, null);
  const b = buildStateDelta(null, null);
  assert.equal(a.seq, 3598);
  assert.equal(b.seq, 3598);
  assert.equal("changed" in a, false);
  assert.equal("changed" in b, false);
});

test("11 sinceSeq=0：从头算起，回全量", () => {
  needDelta();
  const d = stripNow(buildStateDelta(0, null));
  assert.equal(d.seq, 3598);
  assert.equal(d.counts.total, 11);
});
});

// ---- framework section #48: test_console_state_relayfiles.mjs RETIRED hist=server-v61-export.mjs ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_state_relayfiles.mjs", async () => {
// 任务 #564：控制台 /api/state 再瘦身（relayFiles）服务端测试（桩数据跑，不碰现网）。
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-relayfiles-slim.mjs）：
//   node tests/test_console_state_relayfiles.mjs
// 换被测模块（同套测试跑 v61 基线，应在摘要/分页项上红）：
//   STATE_MODULE=../server-v61-export.mjs node tests/test_console_state_relayfiles.mjs
//   （v61 本身不导出 buildState，server-v61-export.mjs = v61 仅追加 export { buildState }；
//    基线对比第 8/9 项另需 BASELINE_MODULE，缺省 ../server-v61-export.mjs，文件不存在时跳过）
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件（v61 与瘦身版都支持该变量）。
const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-relayfiles-slim.mjs", import.meta.url);
const BASELINE_URL = new URL(process.env.BASELINE_MODULE || "../server-v61-export.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "state-relayfiles-"));
const DATA_FILE = path.join(TMP, "ghostbus-data.json");
const REVIEWS_FILE = path.join(TMP, "reviews.json");

const nowISO = (agoMs = 0) => new Date(Date.now() - agoMs).toISOString();
const atMin = (id) => new Date(Date.UTC(2026, 11, 6, 0, 0, 0) + id * 60000).toISOString();

// ---- 桩数据：31 任务（3 queued / 2 claimed / 25 done / 1 cancelled），
// 12 消息（2 urgent），32 事件，823 文件（贴近现网 823 项），seq 3598 ----
// 文件三态：每 10 个一个纯数字项；每 7 个一个无 bytes 对象项（贴近现网登记项）；
// 其余为带数字 bytes 的对象项。数字 bytes 总和可精确预言。
function stubData() {
  const agents = [
    { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(30000) },
    { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
    { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
    { name: "old-bot", role: "worker", archived: true, joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
  ];
  const tasks = [];
  for (const id of [1, 2, 3])
    tasks.push({ id, title: `queued ${id}`, assignee: "worker-01", status: "queued", createdAt: atMin(id), updatedAt: atMin(id) });
  for (const id of [4, 5])
    tasks.push({ id, title: `claimed ${id}`, assignee: "worker-01", claimedBy: "worker-01", status: "claimed",
      createdAt: atMin(id), updatedAt: atMin(id), claimExpiresAt: "2026-12-06T09:00:00.000Z" });
  for (let id = 100; id <= 124; id++)
    tasks.push({ id, title: `done ${id}`, assignee: "worker-01", claimedBy: "worker-01", status: "done",
      createdAt: atMin(id), updatedAt: atMin(id), result: `result ${id} ` + "x".repeat(200) });
  tasks.push({ id: 200, title: "cancelled 200", assignee: "worker-01", status: "cancelled", createdAt: atMin(200), updatedAt: atMin(200) });
  const messages = [];
  for (let id = 1; id <= 12; id++)
    messages.push({ id, from: "chovy", to: "worker-01", createdAt: atMin(id),
      body: `msg ${id}`, ...(id === 2 || id === 7 ? { urgency: "urgent" } : {}) });
  const events = [];
  for (let seq = 1; seq <= 30; seq++)
    events.push({ seq, at: atMin(seq), actor: seq % 2 ? "chovy" : "worker-01", type: "message.send", summary: `event ${seq}` });
  events.push({ seq: 31, at: atMin(31), actor: "worker-01", type: "task.claim", summary: "task #4 claimed by worker-01" });
  events.push({ seq: 32, at: atMin(32), actor: "worker-01", type: "task.claim", summary: "task #5 claimed by worker-01" });
  const files = {};
  for (let i = 0; i < 823; i++) {
    const name = `file-${String(i).padStart(3, "0")}.txt`;
    if (i % 10 === 0) files[name] = 1000 + i;
    else if (i % 7 === 0) files[name] = { updatedBy: "worker-01", updatedAt: atMin(i) };
    else files[name] = { bytes: 1000 + i, updatedBy: "worker-01", updatedAt: atMin(i) };
  }
  return { agents, tasks, messages, events, files, seq: 3598, workspace: "test-ws" };
}
function expectedTotalBytes() {
  let sum = 0;
  for (let i = 0; i < 823; i++) {
    if (i % 7 === 0 && i % 10 !== 0) continue; // 无 bytes 对象项不计入
    sum += 1000 + i;
  }
  return sum;
}
function stubReviews() {
  return {
    105: { status: "approved", by: "chovy", at: atMin(105), note: "ok", history: [] },
    110: { status: "rejected", by: "chovy", at: atMin(110), note: "no", history: [] },
    124: { status: "owner-decision", by: "chovy", at: atMin(124), note: "hold", history: [] },
  };
}

const data = stubData();
fs.writeFileSync(DATA_FILE, JSON.stringify(data));
fs.writeFileSync(REVIEWS_FILE, JSON.stringify(stubReviews()));
fs.writeFileSync(path.join(TMP, "usage.json"), JSON.stringify({ members: [], alert_at_pct: 80 }));
const wsroot = path.join(TMP, "wsroot");
fs.mkdirSync(wsroot);
for (const n of ["a.txt", "b.txt", "c.txt"]) fs.writeFileSync(path.join(wsroot, n), "x");

process.env.GHOSTBUS_DATA = DATA_FILE;
process.env.FLEET_WS_ROOT = wsroot;
const MODULE_COPY = path.join(TMP, "server-under-test.mjs");
fs.copyFileSync(fileURLToPath(MODULE_URL), MODULE_COPY);
const mod = await import(pathToFileURL(MODULE_COPY).href);
const { buildState, relayFilesList, relayFilesSummary, relayFilesPage } = mod;
const stripNow = (st) => { const { now, ...rest } = st; return rest; };

test("1 摘要：/api/state 的 relayFiles 只返 {total, totalBytes}，不再是全量数组", () => {
  assert.equal(typeof relayFilesSummary, "function",
    "被测模块未导出 relayFilesSummary：仍返回全量数组（v61 基线行为）");
  const st = buildState(null);
  assert.ok(!Array.isArray(st.relayFiles), "relayFiles 不应再是数组");
  assert.deepEqual(Object.keys(st.relayFiles).sort(), ["total", "totalBytes"]);
  assert.equal(st.relayFiles.total, 823);
  assert.equal(st.relayFiles.totalBytes, expectedTotalBytes());
});

test("2 列表：relayFilesList 823 项、按名字排序、单项四字段、三种登记形态都保留", () => {
  assert.equal(typeof relayFilesList, "function", "被测模块未导出 relayFilesList");
  const list = relayFilesList(data);
  assert.equal(list.length, 823);
  const names = list.map((f) => f.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)), "应按名字排序");
  for (const f of list) assert.deepEqual(Object.keys(f).sort(), ["bytes", "name", "updatedAt", "updatedBy"]);
  assert.equal(list[0].name, "file-000.txt");
  assert.equal(list[0].bytes, 1000, "纯数字项 bytes 取数字本身");
  const noBytes = list.find((f) => f.name === "file-007.txt");
  assert.equal(noBytes.bytes, null, "无 bytes 对象项 bytes 为 null");
  assert.equal(noBytes.updatedBy, "worker-01");
  const withBytes = list.find((f) => f.name === "file-001.txt");
  assert.equal(withBytes.bytes, 1001);
  assert.equal(list.reduce((a, f) => a + (typeof f.bytes === "number" ? f.bytes : 0), 0), expectedTotalBytes());
});

test("3 摘要边界：登记项全不带 bytes 时 totalBytes 为 null，不编造 0", () => {
  const s = relayFilesSummary({ files: { "a.txt": { updatedBy: "worker-01", updatedAt: atMin(1) },
    "b.txt": { updatedBy: "chovy", updatedAt: atMin(2) } } });
  assert.deepEqual(s, { total: 2, totalBytes: null });
  assert.deepEqual(relayFilesSummary({ files: {} }), { total: 0, totalBytes: null });
  assert.deepEqual(relayFilesSummary({}), { total: 0, totalBytes: null });
});

test("4 分页缺省：relayFilesPage 无参数返回 limit 50、offset 0、前 50 项", () => {
  assert.equal(typeof relayFilesPage, "function", "被测模块未导出 relayFilesPage");
  const p = relayFilesPage(data, null, null);
  assert.deepEqual({ total: p.total, totalBytes: p.totalBytes, limit: p.limit, offset: p.offset },
    { total: 823, totalBytes: expectedTotalBytes(), limit: 50, offset: 0 });
  assert.equal(p.files.length, 50);
  assert.equal(p.files[0].name, "file-000.txt");
  assert.equal(p.files[49].name, "file-049.txt");
});

test("5 分页无缝：limit 200 各页并集等于全量排序列表，无重无漏", () => {
  const full = relayFilesList(data).map((f) => f.name);
  const got = [];
  for (let off = 0; off < 823; off += 200) {
    const p = relayFilesPage(data, 200, off);
    assert.equal(p.limit, 200);
    assert.equal(p.offset, off);
    got.push(...p.files.map((f) => f.name));
  }
  assert.deepEqual(got, full);
  const p50 = relayFilesPage(data, 50, 800);
  assert.equal(p50.files.length, 23, "尾页只剩 23 项");
  assert.equal(p50.files[22].name, "file-822.txt");
});

test("6 分页容错：limit 上限 200、非法回落缺省；offset 非法回落 0、越界返回空页", () => {
  assert.equal(relayFilesPage(data, 500, 0).limit, 200);
  assert.equal(relayFilesPage(data, 500, 0).files.length, 200);
  for (const bad of [0, -3, "abc", NaN]) assert.equal(relayFilesPage(data, bad, 0).limit, 50, `limit=${bad} 应回落 50`);
  for (const bad of [-5, "abc", NaN]) assert.equal(relayFilesPage(data, 10, bad).offset, 0, `offset=${bad} 应回落 0`);
  const over = relayFilesPage(data, 50, 900);
  assert.deepEqual(over.files, []);
  assert.equal(over.total, 823);
  assert.equal(relayFilesPage(data, "25", "100").files.length, 25, "字符串数字应接受");
  assert.equal(relayFilesPage(data, "25", "100").files[0].name, "file-100.txt");
});

test("7 其余数据不变：除 relayFiles 外，state 与桩数据的其余断言与 #554 一致", () => {
  const st = buildState(null);
  assert.deepEqual(st.counts, { queued: 3, claimed: 2, done: 25, cancelled: 1, total: 31 });
  assert.equal(st.seq, 3598);
  assert.equal(st.workspace, "test-ws");
  assert.deepEqual(st.queued.map((t) => t.id), [1, 2, 3]);
  assert.deepEqual(st.claimed.map((t) => t.id), [4, 5]);
  assert.deepEqual(st.done.map((t) => t.id), Array.from({ length: 20 }, (_, i) => 124 - i));
  assert.equal(st.messages.length, 10);
  assert.equal(st.events.length, 25);
  assert.equal(st.wsRoot.length, 3);
  assert.deepEqual(st.agents.map((a) => a.name), ["worker-01", "chovy"]);
  assert.equal(st.done.find((t) => t.id === 105).review, "approved");
});

test("8 基线对比：除 relayFiles 外与 v61 逐字段深相等；v61 的 relayFiles 为 823 项数组", async (t) => {
  if (!fs.existsSync(fileURLToPath(BASELINE_URL))) {
    t.skip("无基线模块 server-v61-export.mjs，跳过基线对比");
    return;
  }
  const basePath = path.join(TMP, "server-baseline.mjs");
  fs.copyFileSync(fileURLToPath(BASELINE_URL), basePath);
  const base = await import(pathToFileURL(basePath).href);
  const a = stripNow(buildState(null));
  const b = stripNow(base.buildState(null));
  const { relayFiles: ra, ...restA } = a;
  const { relayFiles: rb, ...restB } = b;
  assert.deepEqual(restA, restB, "除 relayFiles 外其余字段应与 v61 完全一致");
  assert.ok(Array.isArray(rb) && rb.length === 823, "v61 的 relayFiles 应为 823 项数组");
  assert.deepEqual(rb.map((f) => f.name).sort(),
    relayFilesList(data).map((f) => f.name), "v61 数组与新列表同源同内容");
});

test("9 体积：新 state 小于 80KB；且瘦身量恰好等于旧数组减摘要", async (t) => {
  const st = buildState(null);
  const stateBytes = Buffer.byteLength(JSON.stringify(st));
  assert.ok(stateBytes < 80000, `新 state ${stateBytes} 字节应小于 80000`);
  const summaryBytes = Buffer.byteLength(JSON.stringify(st.relayFiles));
  assert.ok(summaryBytes < 200, `摘要 ${summaryBytes} 字节应小于 200`);
  if (!fs.existsSync(fileURLToPath(BASELINE_URL))) {
    t.skip("无基线模块，跳过瘦身量恒等式");
    return;
  }
  const basePath = path.join(TMP, "server-baseline.mjs");
  if (!fs.existsSync(basePath)) fs.copyFileSync(fileURLToPath(BASELINE_URL), basePath);
  const base = await import(pathToFileURL(basePath).href);
  const bst = base.buildState(null);
  const baseBytes = Buffer.byteLength(JSON.stringify(bst));
  const relayBytes = Buffer.byteLength(JSON.stringify(bst.relayFiles));
  assert.ok(baseBytes > 80000, `同桩 v61 state ${baseBytes} 字节应大于 80000（瘦身前超标）`);
  assert.equal(baseBytes - stateBytes, relayBytes - summaryBytes,
    "瘦身量应恰好等于旧 relayFiles 数组字节减摘要字节");
});

test("10 缓存未坏：两次 buildState 摘要一致，数据只读一次、reviews 各读一次", () => {
  assert.equal(typeof mod.clearStateSlimCache, "function", "被测模块未导出 clearStateSlimCache");
  mod.clearStateSlimCache();
  const a = buildState(null);
  const b = buildState(null);
  assert.deepEqual(stripNow(a), stripNow(b));
  const s = mod.stateSlimStats();
  assert.equal(s.dataReads, 1, "数据文件只应读一次");
  assert.ok(s.dataCacheHits >= 1, "第二次应命中缓存");
  assert.equal(s.reviewsReads, 2, "两次 buildState 各读一次 reviews");
});

test("11 HTTP：GET /api/files 分页正确，缺省 50 项", async () => {
  const { base, close } = await startServer();
  try {
    let r = await fetch(`${base}/api/files?limit=3&offset=2`);
    assert.equal(r.status, 200);
    let p = await r.json();
    assert.deepEqual({ total: p.total, limit: p.limit, offset: p.offset }, { total: 823, limit: 3, offset: 2 });
    assert.deepEqual(p.files.map((f) => f.name), ["file-002.txt", "file-003.txt", "file-004.txt"]);
    r = await fetch(`${base}/api/files`);
    assert.equal(r.status, 200);
    p = await r.json();
    assert.equal(p.files.length, 50);
    assert.equal(p.total, 823);
    r = await fetch(`${base}/api/files?limit=abc&offset=-1`);
    p = await r.json();
    assert.equal(p.limit, 50);
    assert.equal(p.offset, 0);
  } finally { await close(); }
});

test("12 HTTP：GET /api/state 摘要一致、体积小于 80KB、其余键齐全", async () => {
  const { base, close } = await startServer();
  try {
    const r = await fetch(`${base}/api/state`);
    assert.equal(r.status, 200);
    const raw = await r.text();
    assert.ok(Buffer.byteLength(raw) < 80000, `HTTP state ${Buffer.byteLength(raw)} 字节应小于 80000`);
    const st = JSON.parse(raw);
    assert.deepEqual(st.relayFiles, { total: 823, totalBytes: expectedTotalBytes() });
    assert.deepEqual(Object.keys(st).sort(), ["agents", "claimed", "counts", "done", "events",
      "messages", "now", "queued", "relayFiles", "seq", "usage", "workspace", "wsRoot"]);
  } finally { await close(); }
});

test("13 浏览器无回归：工作区浏览器的数据源 /api/ws 仍正常，state 里本就没有 wsCurrent", async () => {
  const src = fs.readFileSync(fileURLToPath(MODULE_URL), "utf8");
  assert.ok(src.includes('if (url.pathname === "/api/ws")'), "服务端 /api/ws 路由应保留");
  const st = buildState(null);
  assert.ok(!("wsCurrent" in st), "state 不应含浏览器自有状态 wsCurrent");
  const { base, close } = await startServer();
  try {
    const r = await fetch(`${base}/api/ws?dir=`);
    assert.equal(r.status, 200);
    const items = await r.json();
    assert.deepEqual(items.map((f) => f.name), ["a.txt", "b.txt", "c.txt"]);
    const bad = await fetch(`${base}/api/ws?dir=../..`);
    assert.equal(bad.status, 404);
  } finally { await close(); }
});

async function startServer() {
  const port = await pickFreePort(18741, 200); // 撞车即重选（任务 #740）。
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [MODULE_COPY], {
    env: { ...process.env, FLEET_CONSOLE_PORT: String(port),
      GHOSTBUS_DATA: DATA_FILE, FLEET_WS_ROOT: wsroot, FLEET_CONSOLE_REVIEWS: REVIEWS_FILE },
    stdio: "ignore",
  });
  const deadline = Date.now() + 15000;
  for (;;) {
    try {
      const r = await fetch(`${base}/api/state`);
      if (r.status === 200) break;
    } catch { /* 未起好继续等 */ }
    if (Date.now() > deadline) {
      child.kill("SIGTERM");
      throw new Error("被测服务端 15 秒内未起好");
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return { base, close: async () => {
    child.kill("SIGTERM");
    await new Promise((r) => child.once("exit", r));
  } };
}
});

// ---- framework section #49: test_console_state_slim.mjs RETIRED hist=server-v59-export.mjs ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_state_slim.mjs", async () => {
// 任务 #554：控制台 /api/state 瘦身服务端测试（桩数据跑，不碰现网）。
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-state-slim.mjs）：
//   node tests/test_console_state_slim.mjs
// 换被测模块（同套测试跑 v59 基线，应检出缓存缺陷）：
//   STATE_MODULE=../server-v59-export.mjs node tests/test_console_state_slim.mjs
//   （v59 本身不导出 buildState，server-v59-export.mjs = v59 仅追加 export { buildState }）
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件（v59 与瘦身版都支持该变量）。
const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-state-slim.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "state-slim-"));
const DATA_FILE = path.join(TMP, "ghostbus-data.json");
const REVIEWS_FILE = path.join(TMP, "reviews.json");
// 测试跑完清临时目录：本文件每次在 /tmp 留一个 15MB 桩文件目录不删，
// 全套反复跑会把 512M tmpfs 占满（2026-12-10 12:49 轮实测 100%）。
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const nowISO = (agoMs = 0) => new Date(Date.now() - agoMs).toISOString();
const atMin = (id) => new Date(Date.UTC(2026, 11, 6, 0, 0, 0) + id * 60000).toISOString();

// ---- 桩数据：31 任务（3 queued / 2 claimed / 25 done / 1 cancelled），
// 12 消息（2 urgent），30 事件，200 文件，seq 3598 ----
function stubData() {
  const agents = [
    { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(30000) },
    { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
    { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
    { name: "old-bot", role: "worker", archived: true, joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
  ];
  const tasks = [];
  for (const id of [1, 2, 3])
    tasks.push({ id, title: `queued ${id}`, assignee: "worker-01", status: "queued", createdAt: atMin(id), updatedAt: atMin(id) });
  for (const id of [4, 5])
    tasks.push({ id, title: `claimed ${id}`, assignee: "worker-01", claimedBy: "worker-01", status: "claimed",
      createdAt: atMin(id), updatedAt: atMin(id), claimExpiresAt: "2026-12-06T09:00:00.000Z" });
  for (let id = 100; id <= 124; id++)
    tasks.push({ id, title: `done ${id}`, assignee: "worker-01", claimedBy: "worker-01", status: "done",
      createdAt: atMin(id), updatedAt: atMin(id), result: `result ${id} ` + "x".repeat(200) });
  tasks.push({ id: 200, title: "cancelled 200", assignee: "worker-01", status: "cancelled", createdAt: atMin(200), updatedAt: atMin(200) });
  const messages = [];
  for (let id = 1; id <= 12; id++)
    messages.push({ id, from: "chovy", to: "worker-01", createdAt: atMin(id),
      body: `msg ${id}`, ...(id === 2 || id === 7 ? { urgency: "urgent" } : {}) });
  const events = [];
  for (let seq = 1; seq <= 30; seq++)
    events.push({ seq, at: atMin(seq), actor: seq % 2 ? "chovy" : "worker-01", type: "message.send", summary: `event ${seq}` });
  events.push({ seq: 31, at: atMin(31), actor: "worker-01", type: "task.claim", summary: "task #4 claimed by worker-01" });
  events.push({ seq: 32, at: atMin(32), actor: "worker-01", type: "task.claim", summary: "task #5 claimed by worker-01" });
  const files = {};
  for (let i = 0; i < 200; i++) {
    const v = { bytes: 1000 + i, updatedBy: "worker-01", updatedAt: atMin(i) };
    files[`file-${String(i).padStart(3, "0")}.txt`] = i % 10 === 0 ? 1000 + i : v; // 每 10 个一个纯数字项，走另一分支
  }
  return { agents, tasks, messages, events, files, seq: 3598, workspace: "test-ws" };
}
function stubReviews() {
  return {
    105: { status: "approved", by: "chovy", at: atMin(105), note: "ok", history: [] },
    110: { status: "rejected", by: "chovy", at: atMin(110), note: "no", history: [] },
    124: { status: "owner-decision", by: "chovy", at: atMin(124), note: "hold", history: [] },
  };
}

const data = stubData();
fs.writeFileSync(DATA_FILE, JSON.stringify(data));
fs.writeFileSync(REVIEWS_FILE, JSON.stringify(stubReviews()));
fs.writeFileSync(path.join(TMP, "usage.json"), JSON.stringify({ members: [], alert_at_pct: 80 }));
const wsroot = path.join(TMP, "wsroot");
fs.mkdirSync(wsroot);
for (const n of ["a.txt", "b.txt", "c.txt"]) fs.writeFileSync(path.join(wsroot, n), "x");

process.env.GHOSTBUS_DATA = DATA_FILE;
process.env.FLEET_WS_ROOT = wsroot;
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
const mod = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);
const { buildState } = mod;

function slimStats() {
  // 瘦身版导出 stateSlimStats；v59 基线没有——这本身就是待检出的缺陷。
  assert.equal(typeof mod.stateSlimStats, "function",
    "被测模块未导出 stateSlimStats：没有解析缓存（v59 基线缺陷）");
  return mod.stateSlimStats();
}
const stripNow = (st) => { const { now, ...rest } = st; return rest; };
const expectedDoneIds = Array.from({ length: 20 }, (_, i) => 124 - i); // updatedAt 倒序取 20 条

test("1 数据一致：counts 与队列内容与桩数据完全一致", () => {
  const st = buildState(null);
  assert.deepEqual(st.counts, { queued: 3, claimed: 2, done: 25, cancelled: 1, total: 31 });
  assert.equal(st.seq, 3598);
  assert.equal(st.workspace, "test-ws");
  assert.deepEqual(st.queued.map((t) => t.id), [1, 2, 3]);
  assert.deepEqual(st.claimed.map((t) => t.id), [4, 5]);
  assert.deepEqual(st.done.map((t) => t.id), expectedDoneIds);
  assert.equal(st.messages.length, 10);
  assert.equal(st.events.length, 25);
  assert.equal(st.wsRoot.length, 3);
});

test("2 数据一致：done[].review 取自 reviews.json，无记录为 pending", () => {
  const st = buildState(null);
  const byId = Object.fromEntries(st.done.map((t) => [t.id, t.review]));
  assert.equal(byId[105], "approved");
  assert.equal(byId[110], "rejected");
  assert.equal(byId[124], "owner-decision");
  assert.equal(byId[106], "pending");
  assert.equal(byId[123], "pending");
  for (const t of st.done) assert.ok(t.result.length <= 120, "result 截断到 120 字");
});

test("3 relayFiles 体积：200 项、字段齐全、总字节与桩一致且占响应主体", () => {
  const st = buildState(null);
  assert.equal(st.relayFiles.length, 200);
  for (const f of st.relayFiles)
    assert.deepEqual(Object.keys(f).sort(), ["bytes", "name", "updatedAt", "updatedBy"]);
  const expectedBytes = Array.from({ length: 200 }, (_, i) => 1000 + i).reduce((a, b) => a + b, 0);
  assert.equal(st.relayFiles.reduce((a, f) => a + f.bytes, 0), expectedBytes);
  const relayBytes = Buffer.byteLength(JSON.stringify(st.relayFiles));
  const stateBytes = Buffer.byteLength(JSON.stringify(st));
  assert.ok(relayBytes > stateBytes / 2,
    `relayFiles ${relayBytes} 字节应占 state ${stateBytes} 字节的一半以上`);
});

test("4 成员墙：排除 console 与已归档，在线/在岗与当前任务正确", () => {
  const st = buildState(null);
  assert.deepEqual(st.agents.map((a) => a.name), ["worker-01", "chovy"]);
  const w = st.agents[0];
  assert.equal(w.online, true);
  assert.equal(w.present, true);
  assert.equal(w.dispatchPaused, false);
  assert.deepEqual(w.currentTasks.map((t) => t.id), [4, 5]);
  assert.equal(w.currentTasks[0].claimedAt, atMin(31));
});

test("5 缓存命中：数据文件不变时重复 buildState 不再重读解析", () => {
  const before = slimStats();
  buildState(null);
  const after = slimStats();
  assert.equal(after.dataReads, before.dataReads, "不应新增数据文件读取");
  assert.equal(after.dataCacheHits, before.dataCacheHits + 1, "应命中一次缓存");
});

test("6 缓存失效：改动数据文件后下一次 buildState 读到新数据", () => {
  const d = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  d.tasks.push({ id: 300, title: "queued 300", assignee: "worker-01", status: "queued",
    createdAt: atMin(300), updatedAt: atMin(300) });
  fs.writeFileSync(DATA_FILE, JSON.stringify(d));
  const before = slimStats();
  const st = buildState(null);
  const after = slimStats();
  assert.ok(after.dataReads > before.dataReads, "文件变化后应重新读取");
  assert.equal(st.counts.total, 32);
  assert.ok(st.queued.some((t) => t.id === 300));
});

test("7 reviews 每请求只读一次", () => {
  const before = slimStats();
  buildState(null);
  const after = slimStats();
  assert.equal(after.reviewsReads, before.reviewsReads + 1, "一次 buildState 只读一次 reviews.json");
});

test("8 now 新鲜且重复调用除 now 外深相等", () => {
  const a = buildState(null);
  const b = buildState(null);
  assert.deepEqual(stripNow(a), stripNow(b));
  assert.ok(Math.abs(Date.now() - Date.parse(a.now)) < 10000, "now 应为本次请求时间");
  assert.match(a.now, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
});

test("9 大文件计时：缓存命中远快于首次解析", () => {
  const d = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  for (let i = 0; i < 3000; i++)
    d.tasks.push({ id: 1000 + i, title: `filler ${i}`, assignee: "worker-01", status: "done",
      createdAt: atMin(1), updatedAt: atMin(1), result: "y".repeat(5000) });
  fs.writeFileSync(DATA_FILE, JSON.stringify(d));
  assert.ok(fs.statSync(DATA_FILE).size > 10 * 1024 * 1024, "桩数据应大于 10MB");
  assert.equal(typeof mod.clearStateSlimCache, "function",
    "被测模块未导出 clearStateSlimCache：没有解析缓存（v59 基线缺陷）");
  // 2026-12-10 定位（总管）：本项在 12-08/12-09/12-10 三轮全套里偶发失败，
  // 失败形如“缓存命中 51ms 应不到首次 53ms 的一半”。根因不是缓存失效——
  // 隔离实测：15MB 桩文件 read+parse 约 50ms，缓存命中 buildState 约 3ms，
  // 单文件连跑 10 次、加负载并行跑 6 次全部通过；失败只在全套并行跑时出现，
  // 是单次 Date.now() 计时被一次调度/GC 停顿（约 50ms）冲掉：缓存命中本身
  // 只有约 3ms，一次停顿就让 second 追上 first。修法（只改本测试的量法，
  // 不动被测模块）：每轮清缓存后各测一次、共 5 轮取最小值，停顿只抬高个别
  // 样本、最小值过滤掉；另加确定性断言（末轮 dataReads=1、dataCacheHits=1）
  // 证明第二次调用确实命中缓存——若是真的缓存失效，该断言确定性失败。
  const firsts = [];
  const seconds = [];
  for (let r = 0; r < 5; r++) {
    mod.clearStateSlimCache();
    const t0 = Date.now(); buildState(null); firsts.push(Date.now() - t0);
    const t1 = Date.now(); buildState(null); seconds.push(Date.now() - t1);
  }
  const first = Math.min(...firsts);
  const second = Math.min(...seconds);
  const stats = slimStats();
  assert.equal(stats.dataReads, 1, "末轮首次解析应只读一次文件");
  assert.equal(stats.dataCacheHits, 1, "末轮第二次调用应命中一次缓存");
  assert.ok(second < first / 2, `缓存命中 ${second}ms 应不到首次 ${first}ms 的一半（5 轮最小值）`);
  assert.ok(second < 500, `缓存命中 ${second}ms 应小于 500ms`);
});

test("10 urgency 过滤：urgent 只返回紧急消息", () => {
  const urgent = buildState("urgent");
  assert.equal(urgent.messages.length, 2);
  assert.ok(urgent.messages.every((m) => m.urgency === "urgent"));
  assert.equal(buildState(null).messages.length, 10);
});
});

// ---- framework section #50: test_console_task_card_durations.mjs RETIRED hist=console-v79.html ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_task_card_durations.mjs", async () => {
// test_console_task_card_durations.mjs — 任务卡片耗时「排队／执行」两段式显示测试（任务 #702）。
// 测交付件 console-ui-702.html.b64 解码后的真实代码：看板已完成列与成员详情页
// taskHtml 的耗时显示改成「排队 Ns」「执行 Ms」两段带标签独立片段（.task-dur），
// 排队中卡执行段显示“—”；不碰 /api/task 轨迹、不改 claimSecs/workSecs 计算。
// 覆盖：看板已完成卡两段数值与 claimSecs/workSecs 一致、详情页已完成卡同口径
// （有字段与无字段两种来源）、进行中卡执行段随时间走、排队中卡口径、
// 详情页与看板同口径、内联 JS 经 node --check、其他处未动（逆向还原与 v79
// 基线逐字节一致）、CDP 真实浏览器（1600x900 看板 scrollHeight≤1350、
// 已完成卡两段可视、成员详情页两段可视、390 无横向溢出）。
// 运行：node --test tests/test_console_task_card_durations.mjs
// （在 task-702 目录下；与 console-ui-702.html.b64 放同一任务目录即可。
//  也可 CONSOLE_HTML=/path/to/console.html node --test ... 指定另一份 HTML
//  跑同一套用例：跑 v79 基线应至少 4 项失败。
//  高度测试需要本机无头 chrome（/opt/meta-chromium/chrome），若该路径不存在
//  则该单项跳过并注明，其余项照常跑。）
const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = process.env.CONSOLE_HTML || path.join(HERE, "..", "console-ui-702.html.b64");
const BASELINE_PATH = process.env.CONSOLE_BASELINE || path.join(HERE, "..", "console-v79.html");
function loadHtml(p) {
  const raw = fs.readFileSync(p, "utf8");
  if (p.endsWith(".b64")) return Buffer.from(raw.replace(/\s/g, ""), "base64").toString("utf8");
  return raw;
}
const HTML = loadHtml(HTML_PATH);
// 基线只用于“其他处未动”的逆向还原对照：文件不存在时跳过该项（其余项照常跑），
// 避免在只有交付件的目录里独立复跑时加载即崩。基线可用 CONSOLE_BASELINE 指定。
let BASELINE = null;
try { BASELINE = loadHtml(BASELINE_PATH); } catch { /* 基线不在身边时跳过还原对照 */ }

// —— 从交付 HTML 提取函数原文（花括号配对截取），测真实代码 ——
function extractFunction(src, name) {
  const re = new RegExp(`function ${name}\\s*\\(`);
  const m = re.exec(src);
  assert.ok(m, `交付 HTML 里找不到 function ${name}`);
  let i = src.indexOf("{", m.index);
  assert.ok(i > 0, `${name} 无函数体`);
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") {
      depth--;
      if (depth === 0) return src.slice(m.index, j + 1);
    }
  }
  throw new Error(`${name} 花括号不配对`);
}
function extractConst(src, name) {
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `交付 HTML 里找不到 const ${name}`);
  const end = src.indexOf("\n", start);
  return src.slice(start, end < 0 ? undefined : end);
}
const SHARED_SRC = [
  extractConst(HTML, "esc"),
  extractConst(HTML, "jst"),
  extractConst(HTML, "ago"),
  extractConst(HTML, "secs"),
  extractFunction(HTML, "fmtDur"),
  extractFunction(HTML, "fmtUptime"),
  extractFunction(HTML, "taskLine"),
].join("\n");
const count = (html, sub) => html.split(sub).length - 1;
// 从一段渲染 HTML 里取某任务卡的 meta 区（.task-card__meta 内 HTML）。
function cardMeta(html, id) {
  const m = new RegExp(`<div class="task-card" data-task="${id}"[\\s\\S]*?<div class="task-card__meta">([\\s\\S]*?)</div>`).exec(html);
  assert.ok(m, `找不到任务 #${id} 的卡片 meta 区`);
  return m[1];
}
// 两段式断言：meta 区里恰好两个 .task-dur 片段，标签与文本如预期。
function assertTwoSegs(meta, queueText, workText) {
  assert.equal(count(meta, 'class="task-dur"'), 2, `meta 区须恰好两个 .task-dur 片段，实测：${meta}`);
  assert.match(meta, new RegExp(`<span class="task-dur">排队 ${queueText}</span>`), `排队段须为“排队 ${queueText}”`);
  assert.match(meta, new RegExp(`<span class="task-dur">执行 ${workText}</span>`), `执行段须为“执行 ${workText}”`);
}

// —— 看板 renderBoard：vm 沙箱跑真实代码 ——
function renderBoardHtml(doneTasks, queuedTasks = [], claimedTasks = []) {
  const cols = {};
  const elFor = (id) => {
    if (!cols[id]) cols[id] = { _html: "", set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html; }, textContent: "" };
    return cols[id];
  };
  const ctx = {
    Date, Math,
    state: {
      counts: { queued: queuedTasks.length, claimed: claimedTasks.length, done: doneTasks.length },
      queued: queuedTasks, claimed: claimedTasks, done: doneTasks,
    },
    boardResults: null,
    autoReassignedIds: new Set(),
    $: (id) => elFor(id),
    document: { querySelectorAll: () => [] },
    avatarHtml: () => "",
  };
  vm.createContext(ctx);
  vm.runInContext(SHARED_SRC + "\n" + [
    extractFunction(HTML, "boardMeta"),
    extractFunction(HTML, "setBoardHeader"),
    extractFunction(HTML, "renderBoard"),
  ].join("\n"), ctx);
  vm.runInContext("renderBoard()", ctx);
  return cols;
}
function boardTask(id, overrides = {}) {
  return {
    id, title: "测试任务", status: "done", assignee: "worker-01",
    claimedBy: "worker-01", createdAt: "2026-12-09T01:00:00.000Z",
    claimedAt: "2026-12-09T01:00:45.000Z", completedAt: "2026-12-09T01:02:50.000Z",
    claimSecs: 45, workSecs: 125, review: "approved", result: "ok",
    ...overrides,
  };
}

// —— 成员详情 renderMemberDetail：vm 沙箱跑真实代码，可控时钟 ——
let fakeNowMs = Date.parse("2026-12-09T02:00:00.000Z");
class FakeDate extends Date {
  static now() { return fakeNowMs; }
}
function renderMemberDetailHtml(active, done) {
  let detailHtml = "";
  const el = {
    set innerHTML(v) { detailHtml = v; },
    get innerHTML() { return detailHtml; },
    querySelectorAll: () => [],
  };
  const ctx = {
    Date: FakeDate, Math,
    detailMember: "worker-01",
    avatarCache: {},
    autoReassignedIds: new Set(),
    $: () => el,
    avatarHtml: () => "",
    profileEditHtml: () => "",
    avatarUploadHtml: () => "",
    soulEditHtml: () => "",
    heartbeatTimelineHtml: () => "",
    diagnosisSnapshotsHtml: () => "",
    drawUsageChart: () => {},
    historySeries: () => [],
  };
  vm.createContext(ctx);
  vm.runInContext(SHARED_SRC + "\n" + extractFunction(HTML, "renderMemberDetail"), ctx);
  vm.runInContext(`renderMemberDetail({
    member: { name: "worker-01", displayName: "worker-01", role: "member", present: true, lastSeenAt: "2026-12-09T01:59:00.000Z", avatarUrl: null },
    tasks: { active: ${JSON.stringify(active)}, done: ${JSON.stringify(done)} },
    messages: [], usage: {}, browser: {},
  }, null, null)`, ctx);
  return detailHtml;
}
function memberTask(id, overrides = {}) {
  return {
    id, title: "测试任务", status: "done", assignee: "worker-01",
    claimedBy: "worker-01", createdAt: "2026-12-09T01:00:00.000Z",
    claimedAt: "2026-12-09T01:00:45.000Z", completedAt: "2026-12-09T01:02:50.000Z",
    ...overrides,
  };
}

test("看板已完成卡两段数值与 claimSecs/workSecs 一致", () => {
  const cols = renderBoardHtml([boardTask(702)]);
  const meta = cardMeta(cols["col-d"].innerHTML, 702);
  // secs(45)="45 秒"，secs(125)="2 分 5 秒"；旧串“· 领取 45 秒 · 执行”须消失。
  assertTwoSegs(meta, "45 秒", "2 分 5 秒");
  assert.doesNotMatch(meta, /领取 45 秒 · 执行/, "旧式一串纯文本须消失");
  assert.match(meta, /完成 /, "完成时间仍保留");
  assert.match(meta, /已过审/, "评审 pill 仍保留");
});

test("详情页已完成卡两段与 claimSecs/workSecs 一致（有字段）", () => {
  const html = renderMemberDetailHtml([], [memberTask(702, { claimSecs: 45, workSecs: 125 })]);
  const meta = cardMeta(html, 702);
  // fmtDur(45s)="45秒"，fmtDur(125s)="2分5秒"；旧串“耗时 …”须消失。
  assertTwoSegs(meta, "45秒", "2分5秒");
  assert.doesNotMatch(meta, /耗时/, "旧式“耗时 总时长”须消失");
  assert.match(meta, /完成 /, "完成时间仍保留");
});

test("详情页已完成卡无 claimSecs/workSecs 时由时间戳推算", () => {
  const html = renderMemberDetailHtml([], [memberTask(703)]);
  const meta = cardMeta(html, 703);
  // created→claimed 45 秒，claimed→completed 125 秒，与有字段时同一口径。
  assertTwoSegs(meta, "45秒", "2分5秒");
});

test("详情页进行中卡执行段随时间走，排队段不动", () => {
  const claimed = memberTask(704, {
    status: "claimed", claimedAt: "2026-12-09T01:58:30.000Z",
    completedAt: undefined, claimSecs: 300,
  });
  delete claimed.completedAt;
  fakeNowMs = Date.parse("2026-12-09T02:00:00.000Z"); // claimed 后 90 秒
  const html1 = renderMemberDetailHtml([claimed], []);
  assertTwoSegs(cardMeta(html1, 704), "5分0秒", "1分30秒");
  fakeNowMs = Date.parse("2026-12-09T02:01:00.000Z"); // 再过 60 秒
  const html2 = renderMemberDetailHtml([claimed], []);
  assertTwoSegs(cardMeta(html2, 704), "5分0秒", "2分30秒");
  assert.doesNotMatch(html2, /已进行/, "旧式“已进行 总时长”须消失");
});

test("详情页排队中卡：排队=created→现在，执行段显示—", () => {
  const queued = memberTask(705, { status: "queued", createdAt: "2026-12-09T01:58:00.000Z", claimedAt: undefined, completedAt: undefined });
  delete queued.claimedAt;
  delete queued.completedAt;
  fakeNowMs = Date.parse("2026-12-09T02:00:00.000Z"); // created 后 120 秒
  const html = renderMemberDetailHtml([queued], []);
  assertTwoSegs(cardMeta(html, 705), "2分0秒", "—");
});

test("详情页与看板同口径：同一任务两处排队／执行秒数相等", () => {
  const cols = renderBoardHtml([boardTask(706, { claimSecs: 45, workSecs: 30 })]);
  const boardMeta = cardMeta(cols["col-d"].innerHTML, 706);
  const html = renderMemberDetailHtml([], [memberTask(706, { claimSecs: 45, workSecs: 30 })]);
  const detailMeta = cardMeta(html, 706);
  const num = (meta, label) => {
    const m = new RegExp(`<span class="task-dur">${label} (\\d+)`).exec(meta);
    assert.ok(m, `${label}段须有秒数，实测：${meta}`);
    return Number(m[1]);
  };
  assert.equal(num(boardMeta, "排队"), 45);
  assert.equal(num(boardMeta, "执行"), 30);
  assert.equal(num(detailMeta, "排队"), 45);
  assert.equal(num(detailMeta, "执行"), 30);
});

test("内联 JS 全部通过 node --check", () => {
  const scripts = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length >= 1, "交付 HTML 须含内联 <script>");
  for (let i = 0; i < scripts.length; i++) {
    const tmp = path.join(os.tmpdir(), `console702-check-${i}.js`);
    fs.writeFileSync(tmp, scripts[i]);
    const r = spawnSync("node", ["--check", tmp], { encoding: "utf8" });
    assert.equal(r.status, 0, `第 ${i + 1} 段内联 JS 未通过 node --check：${r.stderr}`);
  }
});

test("其他处未动：逆向还原三处改动后与 v79 基线逐字节一致", (t) => {
  if (!BASELINE) {
    t.skip("身边无 v79 基线文件（CONSOLE_BASELINE 未指到），跳过逆向还原对照（其余项已覆盖两段式与数值）");
    return;
  }
  let reverted = HTML;
  const revert = (from, to, label) => {
    assert.ok(reverted.includes(from), `交付 HTML 里找不到待还原的改动：${label}`);
    reverted = reverted.replace(from, to);
  };
  revert(
    `/* #702 任务卡片耗时两段式：排队／执行各为一段带标签的独立片段，沿用现有
   边框与圆角变量作分段样式，不引入新颜色。 */
.task-dur{display:inline-block;border:1px solid var(--border);border-radius:8px;padding:0 6px}
`,
    "", "分段样式规则");
  revert(
    ' · 完成 ${jst(t.completedAt)} <span class="task-dur">排队 ${secs(t.claimSecs)}</span> <span class="task-dur">执行 ${secs(t.workSecs)}</span> ${pill}',
    ' · 完成 ${jst(t.completedAt)} · 领取 ${secs(t.claimSecs)} · 执行 ${secs(t.workSecs)} ${pill}', "看板已完成列 meta 行");
  revert(
    `  /* #702 任务卡片耗时两段式：排队（created→claimed）与执行（claimed→
     completed／现在）各为一段带标签的独立片段；排队中卡执行段显示“—”。
     优先用服务端 claimSecs／workSecs，缺失时由时间戳推算；只改显示。 */
  const taskHtml = (t, isDone) => {
    const created = Date.parse(t.createdAt || 0);
    const claimed = t.claimedAt ? Date.parse(t.claimedAt) : NaN;
    const completed = isDone && t.completedAt ? Date.parse(t.completedAt) : NaN;
    const queueMs = t.claimSecs != null ? t.claimSecs * 1000
      : (Number.isFinite(claimed) ? claimed - created : (isDone ? NaN : Date.now() - created));
    const workMs = t.workSecs != null ? t.workSecs * 1000
      : (isDone ? (Number.isFinite(completed) && Number.isFinite(claimed) ? completed - claimed : NaN)
        : (Number.isFinite(claimed) ? Date.now() - claimed : NaN));
    const when = isDone
      ? \`完成 \${t.completedAt ? jst(t.completedAt) : '—'}\`
      : \`领取 \${t.claimedAt ? jst(t.claimedAt) : jst(t.createdAt)}\`;
    return taskLine(t, \`\${when} <span class="task-dur">排队 \${fmtDur(queueMs)}</span> <span class="task-dur">执行 \${fmtDur(workMs)}</span>\`);
  };`,
    `  const taskHtml = (t, isDone) => {
    const start = Date.parse(t.claimedAt || t.createdAt || 0);
    const end = isDone ? Date.parse(t.completedAt || 0) : Date.now();
    const meta = isDone
      ? \`完成 \${t.completedAt ? jst(t.completedAt) : '—'} · 耗时 \${fmtDur(end - start)}\`
      : \`领取 \${t.claimedAt ? jst(t.claimedAt) : jst(t.createdAt)} · 已进行 \${fmtDur(end - start)}\`;
    return taskLine(t, meta);
  };`, "详情页 taskHtml");
  assert.equal(reverted, BASELINE, "除三处耗时显示改动外，交付 HTML 须与 v79 基线逐字节一致");
  // .task-dur 只出现在三处改动里：1 条 CSS 规则 + 看板 2 段 + 详情页 2 段。
  assert.equal(count(HTML, "task-dur"), 5, "task-dur 出现次数须为 5（CSS 规则 1 + 看板 2 + 详情页 2）");
  // claimSecs/workSecs 的计算未动：/api/task 轨迹行与 secs 定义与基线一致。
  assert.equal(extractConst(HTML, "secs"), extractConst(BASELINE, "secs"), "secs 定义须与基线一致");
  for (const line of ["领取耗时", "执行耗时"]) {
    assert.equal(count(HTML, line), count(BASELINE, line), `/api/task 轨迹里的“${line}”行数须与基线一致`);
  }
});

// —— CDP 真实浏览器：无头 chrome 打开交付 HTML（file://），桩掉 window.fetch ——
const CHROME = "/opt/meta-chromium/chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("看板与详情页实测：CDP 1600x900 看板 scrollHeight≤1350、两段可视、390 无横向溢出", { timeout: 120000 }, async (t) => {
  if (!fs.existsSync(CHROME)) {
    t.skip("本机无 /opt/meta-chromium/chrome，跳过浏览器实测（vm 与源码断言已覆盖两段式）");
    return;
  }
  const NOW_ISO = new Date().toISOString();
  const doneTask = {
    id: 702, title: "UI：任务卡片耗时分段显示", status: "done", assignee: "worker-01",
    claimedBy: "worker-01", createdAt: "2026-12-09T01:00:00.000Z",
    claimedAt: "2026-12-09T01:00:45.000Z", completedAt: "2026-12-09T01:02:50.000Z",
    claimSecs: 45, workSecs: 125, review: "approved", result: "ok",
  };
  const STATE = {
    seq: 99, counts: { total: 3, queued: 1, claimed: 1, done: 1, cancelled: 0 },
    agents: [
      { name: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [{ id: 702, title: "UI：任务卡片耗时分段显示" }], displayName: "worker-01" },
      { name: "worker-02", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-02" },
      { name: "chovy", role: "coordinator", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "chovy" },
    ],
    usage: { members: [
      { name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
      { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
      { name: "chovy", week_pct: 27, extra: "5h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
    ], alert_at_pct: 80 },
    queued: [{ id: 701, title: "排队中的任务", status: "queued", assignee: "worker-01", createdAt: NOW_ISO }],
    claimed: [{ id: 703, title: "进行中的任务", status: "claimed", assignee: "worker-01", claimedBy: "worker-01", claimedAt: NOW_ISO }],
    done: [doneTask],
    events: [], messages: [], wsCurrent: null,
  };
  const MEMBER = {
    member: { name: "worker-01", displayName: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, avatarUrl: null },
    tasks: {
      active: [
        { id: 701, title: "排队中的任务", status: "queued", assignee: "worker-01", createdAt: "2026-12-09T01:58:00.000Z" },
        { id: 703, title: "进行中的任务", status: "claimed", assignee: "worker-01", claimedBy: "worker-01", createdAt: "2026-12-09T01:00:00.000Z", claimedAt: "2026-12-09T01:00:45.000Z", claimSecs: 45 },
      ],
      done: [doneTask],
    },
    messages: [], usage: { week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报", history: [] },
    browser: { pilot: false, cdp: null },
  };
  const stub = `(function(){
    const STATE = ${JSON.stringify(STATE)};
    const MEMBER = ${JSON.stringify(MEMBER)};
    const routes = {"/api/state": STATE, "/api/member": MEMBER, "/api/soul": {}, "/api/usage/history": [], "/api/ws/usage": {totalBytes:123456,totalFiles:42,dirs:[]}, "/api/alerts": {alerts:[]}, "/api/alerts/history": {history:[]}, "/api/alerts/silence": {silences:[]}, "/api/audit": {audit:[]}, "/api/review": {counts:{pending:0,approved:0,rejected:0},pending:[],decided:[]}, "/api/inbox": {messages:[]}, "/api/templates": [], "/api/projects": [], "/api/outputs": [], "/api/ws": [], "/api/profiles": {profiles:[],positions:[]}};
    window.fetch = async (url) => {
      const p = String(url).split("?")[0];
      const data = routes[p] !== undefined ? routes[p] : {};
      const status = routes[p] !== undefined ? 200 : 404;
      return { ok: status === 200, status, json: async () => JSON.parse(JSON.stringify(data)), text: async () => JSON.stringify(data) };
    };
  })();`;
  const POLICY_FILE = path.join(os.tmpdir(), "webgl-policy-702.txt");
  fs.writeFileSync(POLICY_FILE, "hatch-webgl-allowed-domains-v1\nexample.com\n");
  const { createHash } = await import("node:crypto");
  const POLICY_SHA = createHash("sha256").update(fs.readFileSync(POLICY_FILE)).digest("hex");
  const TMP_HTML = path.join(os.tmpdir(), `console-ui-702.cdp.html`); // #841：运行时写目标（非夹具；模板字符串，免 #719 预检误拦）
  fs.writeFileSync(TMP_HTML, HTML);
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
    "--no-proxy-server",
    "--disable-features=LocalNetworkAccessChecks",
    "--hatch-webgl-allowed-domains-file=" + POLICY_FILE,
    "--hatch-webgl-allowed-domains-sha256=" + POLICY_SHA,
    "--remote-debugging-port=9226", "--window-size=1600,900",
    "--user-data-dir=" + path.join(os.tmpdir(), "chrome-702-profile"), "about:blank",
  ], { stdio: "ignore" });
  let ws = null;
  try {
    let target = null;
    for (let i = 0; i < 50; i++) {
      await sleep(200);
      try {
        const list = await (await fetch("http://127.0.0.1:9226/json/list")).json();
        target = list.find((x) => x.type === "page");
        if (target) break;
      } catch { /* 还没起来 */ }
    }
    assert.ok(target, "chrome DevTools endpoint did not come up");
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const pending = new Map();
    let idSeq = 0;
    let loadFired = null;
    const loadPromise = new Promise((r) => { loadFired = r; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === "Page.loadEventFired" && loadFired) { const f = loadFired; loadFired = null; f(); }
      if (msg.id && pending.has(msg.id)) {
        const h = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) h.reject(new Error(JSON.stringify(msg.error)));
        else h.resolve(msg.result);
      }
    };
    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++idSeq;
      const to = setTimeout(() => reject(new Error("CDP timeout " + method)), 30000);
      pending.set(id, { resolve: (v) => { clearTimeout(to); resolve(v); }, reject: (e) => { clearTimeout(to); reject(e); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async (expr) => {
      const r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error("page JS error: " + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp("Page.enable");
    await cdp("Page.addScriptToEvaluateOnNewDocument", { source: stub });
    await cdp("Page.navigate", { url: "file://" + TMP_HTML });
    await Promise.race([loadPromise, sleep(10000)]);
    await sleep(2500);
    assert.ok(!(await evalJs("location.href")).startsWith("chrome-error://"), "导航被浏览器拦掉（chrome-error 页）");
    // 看板：切到 board 页，已完成卡须有两段 .task-dur，排队 45 秒／执行 2 分 5 秒。
    await evalJs("switchTab('board')");
    await sleep(800);
    const boardSegs = await evalJs(`(() => {
      const cards = document.querySelectorAll('#col-d .task-card');
      const segs = document.querySelectorAll('#col-d .task-dur');
      return { cards: cards.length, segs: segs.length,
        texts: [...segs].map((s) => s.textContent),
        meta: cards.length ? cards[0].querySelector('.task-card__meta').textContent : '' };
    })()`);
    assert.equal(boardSegs.cards, 1, "已完成列须有一张卡");
    assert.equal(boardSegs.segs, 2, `已完成卡须有两个 .task-dur 片段，实测 ${boardSegs.segs}`);
    assert.deepEqual(boardSegs.texts, ["排队 45 秒", "执行 2 分 5 秒"], `两段文本须为排队 45 秒／执行 2 分 5 秒，实测 ${JSON.stringify(boardSegs.texts)}`);
    assert.ok(!boardSegs.meta.includes("领取 45 秒"), "看板旧式一串文本须消失");
    const boardH = await evalJs("document.documentElement.scrollHeight");
    assert.ok(boardH <= 1350, `1600x900 看板 scrollHeight ${boardH} 超过 1350px 上限`);
    // 成员详情页：点成员卡打开，排队中／进行中／已完成三张卡各两段。
    await evalJs("switchTab('overview')");
    await sleep(500);
    await evalJs("document.querySelector('[data-member=\"worker-01\"]').click()");
    await sleep(1500);
    const detailSegs = await evalJs(`(() => {
      const box = document.querySelector('#member-detail');
      if (!box) return { cards: 0, segs: 0, texts: [] };
      return { cards: box.querySelectorAll('.task-card').length,
        segs: box.querySelectorAll('.task-dur').length,
        texts: [...box.querySelectorAll('.task-dur')].map((s) => s.textContent) };
    })()`);
    assert.equal(detailSegs.cards, 3, `详情页须有三张任务卡（排队中／进行中／已完成），实测 ${detailSegs.cards}`);
    assert.equal(detailSegs.segs, 6, `详情页三张卡须共六个 .task-dur 片段，实测 ${detailSegs.segs}`);
    assert.ok(detailSegs.texts.includes("执行 —"), `排队中卡执行段须显示“—”，实测 ${JSON.stringify(detailSegs.texts)}`);
    // 390 宽度：无横向溢出。
    await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await sleep(1200);
    const sw = await evalJs("document.documentElement.scrollWidth");
    assert.ok(sw <= 390, `390 下横向溢出：scrollWidth ${sw}`);
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
    await sleep(500);
  }
});
});

// ---- script section #51: test_console_task_copy_ref_957.mjs live ----
test("test_console_task_copy_ref_957.mjs (script section)", async () => {
// #957 任务详情一键复制引用测试。缺省 ../console/console.html，可传参指定基线（预期至少 3 项失败）。
// 跑法: node tests/test_console_task_copy_ref_957.mjs [console.html 路径]
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };

check('按钮存在且文案为「复制引用」', html.includes('id="task-copy-ref">复制引用</button>'));
check('按钮沿用 .btn（全站三态与焦点环）', /<button type="button" class="btn" id="task-copy-ref">/.test(html));
check('按钮绑定 copyTaskRef(t)', html.includes("$('task-copy-ref').onclick = () => copyTaskRef(t);"));
check('轻提示区 role=status aria-live', html.includes('id="task-copy-ref-msg" role="status" aria-live="polite"'));
check('回退文本框 readonly 且初始 hidden', /id="task-copy-ref-text" readonly hidden/.test(html));

const mText = html.match(/function taskCopyRefText\(t\)\{[\s\S]*?\n\}/);
const mCopy = html.match(/async function copyTaskRef\(t\)\{[\s\S]*?\n\}/);
check('taskCopyRefText 与 copyTaskRef 函数存在', !!mText && !!mCopy);
const taskCopyRefText = mText ? new Function(mText[0] + '; return taskCopyRefText;')() : null;
check('复制文本格式逐字', taskCopyRefText
  ? taskCopyRefText({ id: 957, title: 'UI：任务详情一键复制引用', status: 'claimed', assignee: 'worker-01' })
    === '#957 UI：任务详情一键复制引用（claimed，worker-01）' : false);
check('特殊字符标题原样保留', taskCopyRefText
  ? taskCopyRefText({ id: 12, title: 'a<b> & "c" （x，y） #tag', status: 'done', assignee: 'worker-02' })
    === '#12 a<b> & "c" （x，y） #tag（done，worker-02）' : false);
check('状态与成员取记录原值（不译中文）', taskCopyRefText
  ? taskCopyRefText({ id: 3, title: 't', status: 'queued', assignee: 'chovy' }) === '#3 t（queued，chovy）' : false);

function makeEnv(clipboard) {
  const els = {
    'task-copy-ref-msg': { textContent: '' },
    'task-copy-ref-text': { hidden: true, value: '', focused: false, selected: false,
      focus() { this.focused = true; }, select() { this.selected = true; } },
  };
  const $ = id => els[id] || null;
  const navigator = clipboard === undefined ? {} : { clipboard };
  const fn = mCopy && mText
    ? new Function('$', 'navigator', mText[0] + '\n' + mCopy[0] + '; return copyTaskRef;')($, navigator)
    : null;
  return { els, fn };
}
const task = { id: 957, title: '标题', status: 'claimed', assignee: 'worker-01' };
const expectText = '#957 标题（claimed，worker-01）';

let written = null;
let env = makeEnv({ writeText: async s => { written = s; } });
if (env.fn) await env.fn(task);
check('剪贴板成功写入逐字文本', written === expectText, String(written));
check('剪贴板成功轻提示出现且回退框隐藏',
  env.els['task-copy-ref-msg'].textContent === '引用已复制' && env.els['task-copy-ref-text'].hidden === true);

env = makeEnv({ writeText: async () => { throw new Error('denied'); } });
if (env.fn) await env.fn(task);
check('剪贴板被拒回退：文本框显示、值逐字、已选中',
  env.els['task-copy-ref-text'].hidden === false
  && env.els['task-copy-ref-text'].value === expectText
  && env.els['task-copy-ref-text'].selected === true);
check('剪贴板被拒提示手动复制', env.els['task-copy-ref-msg'].textContent.includes('手动复制'));

env = makeEnv(undefined);
if (env.fn) await env.fn(task);
check('剪贴板不可用回退不报错、内容不丢',
  env.els['task-copy-ref-text'].hidden === false && env.els['task-copy-ref-text'].value === expectText);

// CSS / 390 结构断言
const rowCss = (html.match(/\.copy-ref-row\{[^}]*\}/) || [''])[0];
check('复制行 flex 可换行（390 不溢出）', /display:flex/.test(rowCss) && /flex-wrap:wrap/.test(rowCss), rowCss);
check('回退文本框 min-width:0 可收缩', /\.copy-ref-text\{[^}]*min-width:0/.test(html));
check('copy-ref CSS 无散写十六进制色值', !/\.copy-ref[^{]*\{[^}]*#[0-9a-fA-F]{3,8}/.test(html));
check('提示色用现有语义令牌 --ok-ink', /\.copy-ref-msg\{[^}]*color:var\(--ok-ink\)/.test(html));

console.log(`target=${target} pass=${pass} fail=${fail}`);
{ assert.equal((fail ? 1 : 0), 0, 'script section exit code (harness adaptation #1882)'); return; }
});

// ---- framework section #52: test_console_task_review_live.mjs RETIRED hist=server-v75.mjs,server-v75.mjs.b64 ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_task_review_live.mjs", async () => {
// 任务 #683：评审与任务轨迹读实时数据验证——回归测试。
//
// 背景（PRODUCT.md 缺陷清单 2026-12-08 12:49 轮）：#638 完成 90 秒后
// 评审两次回 400 task not done，当时 /api/task 仍显示 queued；#639 已把
// POST /api/review 的任务状态核对与 GET /api/task 改走 readDataLive，
// 但从未现网验证闭合。本测试用桩数据验证 v75 的实时分支：
//   1）桩快照过期 + journal 含完成事件时 taskTimeline 返回 done（不是 queued）；
//   2）applyReview 对刚完成任务放行；
//   3）实时失败回落快照时行为与旧口径一致；
//   4）其他状态（queued 任务）仍拒绝。
// 只用桩数据，不连现网，不碰真实中转与真实 A7A。
//
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-v75.mjs）：
//   解码基线：console/server-v75.mjs.b64 -> task-683/server-v75.mjs
//   node --test task-683/tests/test_console_task_review_live.mjs
// 换被测模块：STATE_MODULE=/path/to/server-xxx.mjs node --test tests/test_console_task_review_live.mjs
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件；journal 桩就是数据文件同目录的 .journal 文件；
// 中转用本地桩 MCP 服务（GHOSTBUS_MCP_URL 指向它），不碰真实 A7A 与真实中转。
// 时间夹具全部相对测试启动时刻（NOW）生成，不依赖固定钟点：快照任务
// #682 为 NOW-10 分钟的 queued（过期快照），实时 #682 为 NOW-90 秒的 done
// （刚完成，复现 #638 缺陷窗口）；#684 两边都是 queued（对照）。
// （node:test，无外部依赖。）
const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-v75.mjs", import.meta.url);
const NOW = Date.now();
const MIN = 60 * 1000;
const SEC = 1000;
const iso = (ms) => new Date(ms).toISOString();
const SNAP_UPDATED = iso(NOW - 10 * MIN); // 快照 #682：10 分钟前的 queued（过期快照）
const LIVE_UPDATED = iso(NOW - 90 * SEC); // 实时 #682：90 秒前完成（复现 #638 缺陷窗口）
const DONE_681 = iso(NOW - 70 * MIN); // #681 两边都是 done（对照）

// ---- 桩 MCP 服务：记录每次调用，可注入失败、可改实时数据 ----
const stub = {
  calls: {},
  failTool: null,
  failAll: false,
  headSeq: 4900,
  taskStatus: { 682: "done", 684: "queued" },
};
function liveAgents() {
  return [
    { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 5 * MIN) },
    { name: "worker-02", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 5 * MIN) },
    { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 5 * MIN) },
    { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 5 * MIN) },
  ];
}
function liveTasks() {
  const st = (id) => stub.taskStatus[id];
  const doneAt = (id) => (st(id) === "done" ? LIVE_UPDATED : SNAP_UPDATED);
  return [
    { id: 681, title: "t681", assignee: "worker-01", status: "done", createdAt: iso(NOW - 70 * MIN), updatedAt: DONE_681, result: "done 681", comments: [] },
    { id: 682, title: "t682", assignee: "worker-02", status: st(682), createdAt: iso(NOW - 10 * MIN), updatedAt: doneAt(682), claimedBy: "worker-02", result: "done 682", comments: [] },
    { id: 683, title: "t683", assignee: "worker-01", status: "claimed", createdAt: iso(NOW - 2 * MIN), updatedAt: iso(NOW - 2 * MIN), claimedBy: "worker-01", comments: [] },
    { id: 684, title: "t684", assignee: "worker-02", status: st(684), createdAt: iso(NOW - 5 * MIN), updatedAt: iso(NOW - 5 * MIN), comments: [] },
  ];
}
function liveMessages() {
  return [
    { id: 910, from: "chovy", to: "worker-02", createdAt: iso(NOW - 90 * SEC), body: "live msg #682 done" },
  ];
}
function stubPayload(tool) {
  if (tool === "bus_agents") return { agents: liveAgents() };
  if (tool === "bus_list_tasks") return { tasks: liveTasks() };
  if (tool === "bus_inbox") return { messages: liveMessages() };
  // 缺口事件：快照 seq 4880 之后的 task.complete（#682 刚完成），
  // readDataLive 应把它合并进 live.events，供 taskTimeline 展示。
  if (tool === "bus_sync") return { events: [
    { seq: 4891, at: LIVE_UPDATED, actor: "worker-02", type: "task.complete", summary: "task #682 completed" },
  ], headSeq: stub.headSeq, truncated: false };
  if (tool === "bus_comment_task") return { ok: true };
  if (tool === "bus_heartbeat") return { ok: true };
  throw new Error(`stub: unknown tool ${tool}`);
}
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload;
    try {
      const rpc = JSON.parse(body || "{}");
      const tool = rpc?.params?.name;
      stub.calls[tool] = (stub.calls[tool] || 0) + 1;
      const errReply = (text) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
          result: { content: [{ type: "text", text }], isError: true } }));
      };
      if (stub.failAll) { errReply(`Error: stub ${tool} failed`); return; }
      if (stub.failTool === tool) { errReply(`Error: stub ${tool} failed`); return; }
      payload = stubPayload(tool);
    } catch (e) {
      res.writeHead(500); res.end(String(e.message)); return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
      result: { content: [{ type: "text", text: JSON.stringify(payload) }] } }));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const STUB_URL = `http://127.0.0.1:${server.address().port}/mcp`;
after(() => server.close());

// ---- 快照夹具：内容旧（#682 是 queued），文件 mtime 旧（NOW-10 分钟），
// journal 桩 mtime 新（NOW-90 秒），journal 内容含 #682 相关消息 ----
// journal 是 NDJSON：首行 {v:1, base} 头，其后每条 {v:1, gen, a:{messages:{add:[...]}}}。
function snapshotData() {
  return {
    agents: [
      { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 10 * MIN) },
      { name: "worker-02", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 10 * MIN) },
      { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 10 * MIN) },
      { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 10 * MIN) },
    ],
    tasks: [
      { id: 681, title: "t681", assignee: "worker-01", status: "done", createdAt: iso(NOW - 70 * MIN), updatedAt: DONE_681, result: "done 681", comments: [] },
      { id: 682, title: "t682", assignee: "worker-02", status: "queued", createdAt: iso(NOW - 10 * MIN), updatedAt: SNAP_UPDATED, comments: [] },
      { id: 683, title: "t683", assignee: "worker-01", status: "claimed", createdAt: iso(NOW - 2 * MIN), updatedAt: iso(NOW - 2 * MIN), claimedBy: "worker-01", comments: [] },
      { id: 684, title: "t684", assignee: "worker-02", status: "queued", createdAt: iso(NOW - 5 * MIN), updatedAt: iso(NOW - 5 * MIN), comments: [] },
    ],
    messages: [
      { id: 900, from: "chovy", to: "worker-02", createdAt: iso(NOW - 10 * MIN), body: "old snapshot msg" },
    ],
    events: [
      { seq: 4887, at: iso(NOW - 10 * MIN), actor: "worker-02", type: "task.claim", summary: "task #682 claimed by worker-02" },
    ],
    files: {},
    workspace: null,
    seq: 4880,
  };
}
function journalText() {
  const lines = [
    JSON.stringify({ v: 1, base: { seq: 4880 } }),
    JSON.stringify({ v: 1, gen: 2, a: { messages: { add: [
      { id: 910, from: "chovy", to: "worker-02", createdAt: LIVE_UPDATED, body: "live msg #682 done" },
    ] } } }),
  ];
  return lines.join("\n") + "\n";
}

// ---- 被测模块：复制进临时目录，DIR 指向临时目录 ----
function makeModuleDir(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `task-review-live-683-${tag}-`));
  fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(dir, "server-v75.mjs"));
  fs.writeFileSync(path.join(dir, "relay-key.txt"), "stub-relay-key");
  fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "stub-token");
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(snapshotData()));
  fs.writeFileSync(dataFile + ".journal", journalText());
  const snapMs = NOW - 10 * MIN, journalMs = NOW - 90 * SEC;
  fs.utimesSync(dataFile, new Date(snapMs), new Date(snapMs));
  fs.utimesSync(dataFile + ".journal", new Date(journalMs), new Date(journalMs));
  fs.writeFileSync(path.join(dir, "reviews.json"), "{}");
  return { dir, dataFile };
}
const main = makeModuleDir("main");
process.env.GHOSTBUS_DATA = main.dataFile;
process.env.GHOSTBUS_MCP_URL = STUB_URL;
process.env.FLEET_CONSOLE_REVIEWS = path.join(main.dir, "reviews.json");
const mod = await import(pathToFileURL(path.join(main.dir, "server-v75.mjs")).href);

function resetStub() {
  stub.failAll = false;
  stub.failTool = null;
  stub.taskStatus = { 682: "done", 684: "queued" };
  stub.headSeq = 4900;
  mod.clearStateSlimCache();
}

// 1. 桩快照过期 + journal 含完成事件时 taskTimeline 返回 done（不是 queued）
test("1 任务轨迹读实时：快照 #682 queued、实时已完成时 taskTimelineLive 返回 done", async () => {
  resetStub();
  assert.equal(mod.journalIsNewer(), true, "journal 应比快照新，触发实时分支");
  const sync = mod.taskTimeline(682);
  assert.equal(sync.status, "queued", "快照时间线应为 queued（对照，复现 #638 缺陷时的旧读数）");
  assert.equal(sync.completedAt, null);
  const live = await mod.taskTimelineLive(682);
  assert.equal(live.status, "done", "实时时间线应为 done");
  assert.equal(live.completedAt, LIVE_UPDATED);
  assert.equal(live.result, "done 682");
  assert.ok(live.events.some((e) => e.type === "task.complete" && e.summary === "task #682 completed"),
    "缺口事件应把刚完成的 task.complete 合并进轨迹 events: " + JSON.stringify(live.events));
});

// 2. applyReview 对刚完成任务放行
test("2 评审放行：快照 #682 未完成、实时已完成时 applyReview 过审", async () => {
  resetStub();
  const before = stub.calls.bus_comment_task || 0;
  const r = await mod.applyReview(682, "approved", "总管", "");
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.error, null);
  assert.ok((stub.calls.bus_comment_task || 0) > before, "应写回中转 verdict 留言");
});

// 3. 实时失败回落快照时行为与旧口径一致
test("3 实时失败回落快照：实时调用全失败时评审按快照判 task not done、轨迹回 queued", async () => {
  resetStub();
  stub.failAll = true;
  const r = await mod.applyReview(682, "approved", "总管", "");
  assert.equal(r.ok, false);
  assert.equal(r.error, "task not done");
  const live = await mod.taskTimelineLive(682);
  assert.equal(live.status, "queued", "实时失败时轨迹应回落快照 queued，与旧口径一致");
  assert.equal(live.completedAt, null);
});

// 4. 其他状态（queued 任务）仍拒绝
test("4 排队任务仍拒绝：实时 #684 也是 queued 时评审回 task not done 且不写回留言", async () => {
  resetStub();
  const before = stub.calls.bus_comment_task || 0;
  const r = await mod.applyReview(684, "approved", "总管", "");
  assert.equal(r.ok, false);
  assert.equal(r.error, "task not done");
  assert.equal(stub.calls.bus_comment_task || 0, before, "未完成任务不得写回 verdict");
  const tl = await mod.taskTimelineLive(684);
  assert.equal(tl.status, "queued");
  assert.equal(tl.completedAt, null);
});

// ---- HTTP 端到端：另起一个临时目录跑真服务端（不碰真实 A7A） ----
function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const httpDir = makeModuleDir("http");
const httpPort = await freePort();
let child = null;
async function httpJson(method, p, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: httpPort, path: p, method,
      headers: body ? { "Content-Type": "application/json" } : {} }, (res) => {
      let d = ""; res.on("data", (c) => { d += c; });
      res.on("end", () => resolve({ status: res.statusCode, json: JSON.parse(d) }));
    });
    req.on("error", reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}
async function waitUp() {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try { const r = await httpJson("GET", "/api/task?id=681"); if (r.status === 200) return; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("http server did not come up");
}
test("5 HTTP /api/task：GET /api/task?id=682 返回已完成状态", async () => {
  resetStub();
  if (!child) {
    child = spawn(process.execPath, [path.join(httpDir.dir, "server-v75.mjs")], {
      env: { ...process.env, GHOSTBUS_DATA: httpDir.dataFile, GHOSTBUS_MCP_URL: STUB_URL,
        FLEET_CONSOLE_PORT: String(httpPort),
        FLEET_CONSOLE_REVIEWS: path.join(httpDir.dir, "reviews.json") },
      stdio: "ignore",
    });
    await waitUp();
  }
  const r = await httpJson("GET", "/api/task?id=682");
  assert.equal(r.status, 200);
  assert.equal(r.json.status, "done");
  assert.equal(r.json.completedAt, LIVE_UPDATED);
});

test("6 HTTP POST /api/review：刚完成 #682 过审回 200，排队 #684 回 400 task not done", async () => {
  resetStub();
  const ok = await httpJson("POST", "/api/review", { id: 682, decision: "approved", by: "总管" });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.status, "approved");
  const bad = await httpJson("POST", "/api/review", { id: 684, decision: "approved", by: "总管" });
  assert.equal(bad.status, 400, JSON.stringify(bad.json));
  assert.equal(bad.json.error, "task not done");
});
after(() => { if (child) child.kill(); });
});

// ---- framework section #53: test_console_template_manual_usage_gate.mjs RETIRED hist=server-v58.mjs,server-v58.mjs.b64 ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_template_manual_usage_gate.mjs", async () => {
// test_console_template_manual_usage_gate.mjs — 模板派发与手动改派
// 用量守门测试（任务 #536）。
// 基线 server-v58.mjs -> 改后 server-template-manual-usage-gate.mjs。
// 用假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实改后服务端：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言（POST
// /api/templates/:id/dispatch 与 POST /api/tasks/:id/reassign；自动
// 改派定时器用 AUTO_REASSIGN_INTERVAL_MS 压到 1 小时，回归用例经
// POST /api/auto-reassign/run 立刻触发）。usage.json / templates.json /
// audit.json / dispatch-pause.json 桩在临时目录（服务端 DIR 即临时
// 目录），每用例按需写/删；不碰任何真令牌，不联网，不动现网文件。
// 背景：#534 只修了自动改派；模板派发与手动改派建任务前同样只查
// 在岗/停派，不读 usage.json，本周用量 ≥80% 的成员仍能从控制台拿到
// 新任务，与 fleet_send.py 派活守门不一致。
// 修法（只动两处派发目标选择相关处）：两处建任务前与 #534 同口径
// （共用 readUsageGate）拒绝本周用量 ≥ alert_at_pct（usage.json 的
// alert_at_pct，缺省 80）的目标：模板派发回 409（原因写明用量与
// 警戒线，中转上无新任务，不写审计成功记录，只记拒绝审计）；手动
// 改派回 400（与 console/桩号目标同类拒绝口径，不留言、不取消原
// 任务、不建新任务）；usage.json 读失败时按原有行为放行并记一条
// console.error 可见日志，不阻断派发。不改自动改派、不改 95% 自动
// 停派、不改告警计算。
// 覆盖：模板 81% 回 409 无新任务、79% 回 200 建出、usage 缺失放行
// +日志、恰好到线/自定义警戒线；手动 81% 回 400 原任务不取消、
// 79% 正常改派、usage 缺失放行+日志；与在岗预检/停派/console/桩号
// 既有拒绝不冲突回归；自动改派超线排除不回归（共用函数）；diff 范围。
// 运行：node --test tests/test_console_template_manual_usage_gate.mjs
// （server-template-manual-usage-gate.mjs 在上一级目录；
// SERVER_UNDER_TEST 环境变量可指定另一服务端文件，如基线
// server-v58.mjs，用于验证同套测试在基线上能检出缺陷——超线拒绝
// 那几项在基线上应失败。diff 范围检查的基线取 BASELINE_SERVER，或
// 上一级 server-v58.mjs / server-v58.mjs.b64，找不到时跳过该项。）
const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
const T0 = Date.now();
const mins = (m) => new Date(T0 - m * 60000).toISOString();

// 成员：worker-01/worker-02/worker-03 默认心跳新鲜（在岗预检放行）；
// console 服务号、stub-bot-341 测试桩都在册（手动改派既有 400 回归）。
function agents(overrides = {}) {
  const base = [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "console", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "stub-bot-341", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: mins(0) },
  ];
  return base.map((a) => ({ ...a, ...(overrides[a.name] || {}) }));
}
function setData(tasks, agentOverrides = {}, events = []) {
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 12, agents: agents(agentOverrides), tasks, messages: [], events, files: {},
  }));
}
function seedAutoState() {
  fs.writeFileSync(autoFile, JSON.stringify(
    { enabled: true, reassigned: {}, autoCreated: [], alerted: {}, history: [] }, null, 2));
}
// 桩 usage.json：members 为 {name: week_pct}；alertAt 为 undefined 时
// 不写 alert_at_pct 字段（测缺省 80）。
function setUsage(members, alertAt) {
  const usage = { members: Object.entries(members)
    .map(([name, week_pct]) => ({ name, week_pct })) };
  if (alertAt !== undefined) usage.alert_at_pct = alertAt;
  fs.writeFileSync(usageFile, JSON.stringify(usage, null, 2));
}
function removeUsage() {
  fs.rmSync(usageFile, { force: true });
}
function setDispatchPause(names) {
  fs.writeFileSync(pauseFile, JSON.stringify(
    names.map((name) => ({ name, pausedAt: mins(5), by: "总管" })), null, 2));
}
function seedTemplate() {
  fs.writeFileSync(templatesFile, JSON.stringify([
    { id: 1, name: "冒烟模板", title: "模板任务", body: "模板正文",
      position: null, createdAt: mins(60) },
  ], null, 2));
}
function resetAudit() {
  fs.writeFileSync(auditFile, "[]");
}
function readAudit() {
  try { return JSON.parse(fs.readFileSync(auditFile, "utf8")); } catch { return []; }
}
// 原任务：worker-01 名下排队任务（手动改派对象）。
function queuedTask(id, assignee = "worker-01") {
  return { id, title: "原任务", body: "原正文", assignee,
    status: "queued", createdAt: mins(20), updatedAt: mins(20) };
}

// ---- 假中转：记录每次调用，持有任务状态供读回确认 ----
const busCalls = [];
let nextTaskId = 900;
const busTasks = new Map();
function resetBus() {
  busCalls.length = 0;
  nextTaskId = 900;
  busTasks.clear();
}
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, comments: t.comments || [] })));
}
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
    if (name === "bus_list_tasks") {
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_comment_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.comments.push({ body: args.body });
      done(mcpResult({ ok: true }));
      return;
    }
    if (name === "bus_cancel_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.status = "cancelled";
      done(mcpResult({ ok: true }));
      return;
    }
    if (name === "bus_create_task") {
      const id = nextTaskId;
      nextTaskId += 1;
      busTasks.set(id, { id, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        comments: [] });
      done(mcpResult({ id, task: { id }, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" }));
      return;
    }
    done(mcpResult({ ok: true }));
  });
});

// ---- 假 fleet-ws：只记录 PUT（诊断快照），其余回空列表 ----
const wsPuts = [];
const ws = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => { chunks.push(c); });
  req.on("end", () => {
    if (req.method === "PUT" && req.url.startsWith("/files/")) {
      wsPuts.push({ path: req.url.slice("/files/".length),
        body: Buffer.concat(chunks).toString("utf8") });
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, files: [] }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-536-usage-gate-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const autoFile = path.join(tmp, "auto_reassign.json");
const usageFile = path.join(tmp, "usage.json");
const pauseFile = path.join(tmp, "dispatch-pause.json");
const templatesFile = path.join(tmp, "templates.json");
const auditFile = path.join(tmp, "audit.json");
const serverFile = path.join(tmp, "server-under-test.mjs");

const WRITE_TOOLS = new Set(["bus_comment_task", "bus_cancel_task", "bus_create_task"]);
function writeCallsSince(n) {
  return busCalls.slice(n).filter((c) => WRITE_TOOLS.has(c.name));
}
async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
function dispatchTemplate(agent) {
  return req("POST", "/api/templates/1/dispatch", { agent, by: "总管" });
}
function reassign(id, agent) {
  return req("POST", `/api/tasks/${id}/reassign`,
    { agent, reason: "总管手动指定", by: "总管" });
}
// 等子进程日志里出现某段文字（console.error 经管道异步到达）。
async function waitLogSince(n, needle) {
  for (let i = 0; i < 50; i++) {
    if (childLog.slice(n).includes(needle)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return childLog.slice(n).includes(needle);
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
function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "server-template-manual-usage-gate.mjs"),
    path.join(HERE, "server-template-manual-usage-gate.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-template-manual-usage-gate.mjs not found next to tests/");
}
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_TOKEN: "fake-ws-token",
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
  c.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus, ws],
    () => ({ PORT, BUS_PORT, WS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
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

// 每用例准备：重置假中转/模板/审计/停派表，本地与中转各放一份
// worker-01 名下排队任务；usage 由各用例自己桩。
function setup(id, agentOverrides = {}) {
  resetBus();
  wsPuts.length = 0;
  seedAutoState();
  setDispatchPause([]);
  seedTemplate();
  resetAudit();
  const t = queuedTask(id);
  setData([t], agentOverrides);
  seedBusTask(t);
}

test("1 模板派发给本周用量 81% 的成员回 409，无新任务、无审计成功记录", async () => {
  setup(701);
  setUsage({ "worker-01": 10, "worker-02": 81, "worker-03": 10 }, 80);
  const before = busCalls.length;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-usage-over-limit", JSON.stringify(r.json));
  assert.equal(r.json.agent, "worker-02", JSON.stringify(r.json));
  assert.equal(r.json.week_pct, 81, JSON.stringify(r.json));
  assert.equal(r.json.alert_at_pct, 80, JSON.stringify(r.json));
  assert.match(r.json.reason, /81%/, JSON.stringify(r.json));
  assert.match(r.json.reason, /80%/, JSON.stringify(r.json));
  // 中转上无新任务：不建任务（也不留言/取消）。
  assert.deepEqual(writeCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.size, 1, "只有原任务，无新任务");
  // 不写审计成功记录；只记一条拒绝审计。
  const audit = readAudit();
  assert.ok(!audit.some((a) => a.action === "template.dispatch"), JSON.stringify(audit));
  assert.ok(audit.some((a) => a.action === "task.dispatch-refused"
    && /81%/.test(a.detail) && /80%/.test(a.detail)), JSON.stringify(audit));
});

test("2 模板派发给本周用量 79% 的成员回 200 建出", async () => {
  setup(702);
  setUsage({ "worker-01": 10, "worker-02": 79, "worker-03": 10 }, 80);
  const before = busCalls.length;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  const create = writeCallsSince(before).find((c) => c.name === "bus_create_task");
  assert.ok(create, JSON.stringify(busCalls.slice(before)));
  assert.equal(create.args.assignee, "worker-02", JSON.stringify(create));
  assert.ok(readAudit().some((a) => a.action === "template.dispatch"),
    JSON.stringify(readAudit()));
});

test("3 模板派发 usage.json 缺失时按原有行为放行，并记一条可见日志", async () => {
  setup(703);
  removeUsage();
  const logBefore = childLog.length;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.ok(await waitLogSince(logBefore, "template dispatch usage gate"),
    "usage 读失败应记 console.error 可见日志; log: " + childLog.slice(logBefore));
});

test("4 模板派发恰好到线/自定义警戒线：80%=线回 409，线 50 时 60% 回 409、49% 放行", async () => {
  setup(704);
  setUsage({ "worker-01": 10, "worker-02": 80, "worker-03": 10 }, 80);
  let r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  setup(705);
  setUsage({ "worker-01": 10, "worker-02": 60, "worker-03": 10 }, 50);
  r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.match(r.json.reason, /60%/, JSON.stringify(r.json));
  assert.match(r.json.reason, /50%/, JSON.stringify(r.json));
  setup(706);
  setUsage({ "worker-01": 10, "worker-02": 49, "worker-03": 10 }, 50);
  r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  // alert_at_pct 缺失缺省 80：81% 仍拒绝。
  setup(707);
  setUsage({ "worker-01": 10, "worker-02": 81, "worker-03": 10 });
  r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.alert_at_pct, 80, JSON.stringify(r.json));
});

test("5 手动改派给本周用量 81% 的成员回 400，原任务不取消、无新任务", async () => {
  setup(708);
  setUsage({ "worker-01": 10, "worker-02": 81, "worker-03": 10 }, 80);
  const before = busCalls.length;
  const r = await reassign(708, "worker-02");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-usage-over-limit", JSON.stringify(r.json));
  assert.equal(r.json.week_pct, 81, JSON.stringify(r.json));
  assert.equal(r.json.alert_at_pct, 80, JSON.stringify(r.json));
  assert.match(r.json.reason, /81%/, JSON.stringify(r.json));
  assert.match(r.json.reason, /80%/, JSON.stringify(r.json));
  // 不留言、不取消原任务、不建新任务。
  assert.deepEqual(writeCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(708).status, "queued", "原任务未取消");
  assert.equal(busTasks.size, 1, "无新任务");
  assert.ok(!readAudit().some((a) => a.action === "task.reassigned"),
    JSON.stringify(readAudit()));
});

test("6 手动改派给本周用量 79% 的成员正常改派", async () => {
  setup(709);
  setUsage({ "worker-01": 10, "worker-02": 79, "worker-03": 10 }, 80);
  const before = busCalls.length;
  const r = await reassign(709, "worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.deepEqual(writeCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"],
    JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(709).status, "cancelled", "原任务已取消");
});

test("7 手动改派 usage.json 缺失时按原有行为放行，并记一条可见日志", async () => {
  setup(710);
  removeUsage();
  const logBefore = childLog.length;
  const r = await reassign(710, "worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.ok(await waitLogSince(logBefore, "manual reassign usage gate"),
    "usage 读失败应记 console.error 可见日志; log: " + childLog.slice(logBefore));
});

test("8 既有拒绝不冲突回归：停派成员两处仍回 409 member-dispatch-paused", async () => {
  setup(711);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10 }, 80);
  setDispatchPause(["worker-02"]);
  let r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-dispatch-paused", JSON.stringify(r.json));
  r = await reassign(711, "worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-dispatch-paused", JSON.stringify(r.json));
  assert.equal(busTasks.get(711).status, "queued", "原任务未取消");
});

test("9 既有拒绝不冲突回归：静默成员两处仍回 409 member-silent（在岗预检）", async () => {
  setup(712, { "worker-02": { lastSeenAt: mins(50) } });
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10 }, 80);
  let r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent", JSON.stringify(r.json));
  r = await reassign(712, "worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent", JSON.stringify(r.json));
  assert.equal(busTasks.get(712).status, "queued", "原任务未取消");
});

test("10 既有拒绝不冲突回归：手动改派给 console/桩号仍回 400", async () => {
  setup(713);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10,
    console: 10, "stub-bot-341": 10 }, 80);
  let r = await reassign(713, "console");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "service-account", JSON.stringify(r.json));
  r = await reassign(713, "stub-bot-341");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "stub-member", JSON.stringify(r.json));
  assert.equal(busTasks.get(713).status, "queued", "原任务未取消");
});

test("11 自动改派超线排除不回归：共用 readUsageGate 后 81% 仍被排除", async () => {
  // 原指派 worker-01 静默 50 分钟、排队 20 分钟（member-silent）；
  // worker-02 用量 81%、worker-03 用量 10%，自动改派应选 worker-03。
  setup(714, { "worker-01": { lastSeenAt: mins(50) } });
  setUsage({ "worker-01": 10, "worker-02": 81, "worker-03": 10 }, 80);
  const r = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.reassigned, 1, JSON.stringify(r.json));
  assert.equal(r.json.results[0].to, "worker-03", JSON.stringify(r.json));
});

test("12 diff 范围：相对 v58 基线只动两处派发目标选择相关处", async (t) => {
  const baseline = resolveBaseline();
  if (!baseline) {
    t.skip("找不到 v58 基线（BASELINE_SERVER / ../server-v58.mjs[.b64]），跳过 diff 检查");
    return;
  }
  const current = fs.readFileSync(resolveServerSource(), "utf8");
  const { added, deleted } = diffLines(baseline, current);
  // 被测文件就是基线本身时无 diff，范围检查平凡通过（缺陷检出靠
  // 上面的超线拒绝用例在基线上失败）。
  if (added.length === 0 && deleted.length === 0) return;
  // 删除的基线行只允许落在基线 autoReassignUsageExcluded 函数体内
  // （抽共用 readUsageGate 时改写的日志/集合构造行）。
  const baseLines = baseline.split("\n");
  const baseGateStart = baseLines.findIndex(
    (l) => l.startsWith("function autoReassignUsageExcluded"));
  assert.ok(baseGateStart >= 0, "基线应含 autoReassignUsageExcluded");
  let baseGateEnd = baseGateStart;
  while (baseGateEnd < baseLines.length && baseLines[baseGateEnd] !== "}") baseGateEnd += 1;
  for (const d of deleted) {
    assert.ok(d.line - 1 >= baseGateStart && d.line - 1 <= baseGateEnd,
      `基线第 ${d.line} 行被删改，超出两处派发相关范围: ${d.text}`);
  }
  // 新增行只允许是注释，或落在共用用量守门函数区（readUsageGate 到
  // onDutyWorkers 之前）、模板派发 handler、手动改派 handler 内
  // （自动改派选择、95% 自动停派、告警计算均未动）。
  const lines = current.split("\n");
  const gateStart = lines.findIndex((l) => l.startsWith("function readUsageGate"));
  const dutyStart = lines.findIndex((l) => l.startsWith("function onDutyWorkers"));
  assert.ok(gateStart >= 0 && dutyStart > gateStart,
    "改后服务端应含 readUsageGate 且在 onDutyWorkers 之前");
  const tplStart = lines.findIndex((l) => l.includes("match(/^\\/api\\/templates\\/(\\d+)\\/dispatch$/)"));
  const tplEnd = lines.findIndex((l, i) => i > tplStart && l.includes('url.pathname === "/api/tasks"'));
  const manStart = lines.findIndex((l) => l.includes("match(/^\\/api\\/tasks\\/(\\d+)\\/reassign$/)"));
  const manEnd = lines.findIndex((l, i) => i > manStart && l.includes("/api/ws/upload"));
  assert.ok(tplStart >= 0 && tplEnd > tplStart, "应能定位模板派发 handler");
  assert.ok(manStart >= 0 && manEnd > manStart, "应能定位手动改派 handler");
  const inRange = (line) => {
    const i = line - 1;
    return (i >= gateStart && i < dutyStart)
      || (i >= tplStart && i < tplEnd)
      || (i >= manStart && i < manEnd);
  };
  for (const a of added) {
    if (a.text.trim().startsWith("//")) continue;
    assert.ok(inRange(a.line),
      `新增第 ${a.line} 行超出两处派发相关范围: ${a.text}`);
  }
});

function resolveBaseline() {
  const candidates = [];
  if (process.env.BASELINE_SERVER) candidates.push(process.env.BASELINE_SERVER);
  candidates.push(path.join(HERE, "..", "server-v58.mjs"));
  candidates.push(path.join(HERE, "server-v58.mjs"));
  for (const cand of candidates) {
    if (fs.existsSync(cand)) return fs.readFileSync(cand, "utf8");
  }
  for (const cand of [path.join(HERE, "..", "server-v58.mjs.b64"),
    path.join(HERE, "server-v58.mjs.b64")]) {
    if (fs.existsSync(cand)) {
      return Buffer.from(fs.readFileSync(cand, "utf8").trim(), "base64").toString("utf8");
    }
  }
  return null;
}

// 行级 diff（LCS）：返回 added/deleted，每条 {line（1 起）, text}。
function diffLines(oldText, newText) {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  const n = a.length;
  const m = b.length;
  const dp = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * (m + 1) + j] = a[i] === b[j]
        ? dp[(i + 1) * (m + 1) + j + 1] + 1
        : Math.max(dp[(i + 1) * (m + 1) + j], dp[i * (m + 1) + j + 1]);
    }
  }
  const added = [];
  const deleted = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { i++; j++; }
    else if (dp[(i + 1) * (m + 1) + j] >= dp[i * (m + 1) + j + 1]) {
      deleted.push({ line: i + 1, text: a[i] }); i++;
    } else {
      added.push({ line: j + 1, text: b[j] }); j++;
    }
  }
  while (i < n) { deleted.push({ line: i + 1, text: a[i] }); i++; }
  while (j < m) { added.push({ line: j + 1, text: b[j] }); j++; }
  return { added, deleted };
}
});

// ---- framework section #54: test_console_theme_light_373.mjs RETIRED hist=console-v30-baseline.html,console-v31.html ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_theme_light_373.mjs", async () => {
// test_console_theme_light_373.mjs — 桩测试（任务 #373，全站改浅色主题）。
// 对 console-v31.html 做纯字符串样式断言，不联网、不起服务、不碰现网文件。
// 规范：docs/ui-design.md 第二节令牌表（中转共享区，5959 字节，
// sha256 98c8fdb7c0fec0bf776ca5be5395df21183c7cc9398702cc32a70988bff63575）。
// 1）:root 令牌逐项等于新规范值（浅色「雾蓝灰」B）；旧变量名保留为同值别名。
// 2）状态色一律浅色调底加深同色文字：告警条、徽标、pill、评审按钮、KPI 数字；
//    用量页突增警告条（.alert.warning）为 warn 浅底 rgba(168,127,53,.13)。
// 3）外壳（顶栏、左侧导航）底 #fcfdfe；硬编码深色值清零，全走令牌。
// 4）图表线条与进度条颜色随令牌走。
// 5）只换颜色：行数与布局结构不变（与 v30 基线逐行 diff 只有颜色行）。
// 运行：node --test tests/test_console_theme_light_373.mjs
const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML = fs.readFileSync(path.join(HERE, "..", "console-v31.html"), "utf8");
const BASE = fs.readFileSync(path.join(HERE, "..", "console-v30-baseline.html"), "utf8");

const style = HTML.match(/<style>([\s\S]*?)<\/style>/)[1];
const root = style.match(/:root\s*\{([^}]*)\}/)[1];
const noComment = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "");
const rule = (sel) => {
  const m = style.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}", "s"));
  assert.ok(m, `缺少样式规则 ${sel}`);
  return m[1];
};
const token = (name) => {
  const m = root.match(new RegExp("--" + name + "\\s*:\\s*([^;]+);"));
  assert.ok(m, `:root 缺少 --${name}`);
  return m[1].trim();
};

// ---- 1) :root 令牌值与新规范第二节一致 ----
test("#373 :root 令牌逐项等于新规范值（浅色雾蓝灰）", () => {
  const expected = {
    "bg": "#f3f5f7", "surface-1": "#ffffff", "surface-2": "#eef1f5",
    "surface-3": "#ffffff", "border": "#dbe1e9",
    "text-1": "#242b34", "text-2": "#5f6d7e", "text-3": "#8b96a5",
    "accent": "#3f6188", "ok": "#3e7a5f", "ok-bg": "rgba(62,122,95,.12)",
    "ok-text": "#2f6b4f", "warn": "#a87f35", "warn-bg": "rgba(168,127,53,.13)",
    "warn-text": "#8a6420", "bad": "#ac4b3e", "bad-bg": "rgba(172,75,62,.11)",
    "bad-text": "#9c4234", "shell": "#fcfdfe",
  };
  for (const [k, v] of Object.entries(expected)) assert.equal(token(k), v, `--${k} 应为 ${v}`);
  assert.ok(/color-scheme\s*:\s*light/.test(root), ":root 应写 color-scheme:light");
  assert.ok(/--maxw\s*:\s*1560px/.test(root), "--maxw 仍为 1560px（规范第三节，不动）");
  assert.ok(!/color-scheme\s*:\s*dark/.test(noComment(HTML)), "全站不应再有 color-scheme:dark");
});

test("#373 旧变量名保留为同值别名", () => {
  const alias = {
    "panel": "#ffffff", "panel2": "#eef1f5", "line": "#dbe1e9",
    "text": "#242b34", "muted": "#5f6d7e", "violet": "#3f6188",
    "green": "#3e7a5f", "amber": "#a87f35", "red": "#ac4b3e",
  };
  for (const [k, v] of Object.entries(alias)) assert.equal(token(k), v, `--${k} 别名应为 ${v}`);
});

// ---- 2) 状态色：浅色调底 + 深同色文字 ----
test("#373 用量突增警告条为 warn 浅底加深同色文字", () => {
  const w = rule(".alert.warning");
  assert.ok(/background\s*:\s*var\(--warn-bg\)/.test(w), ".alert.warning 背景应为 var(--warn-bg)");
  assert.ok(/border\s*:\s*1px solid rgba\(168,127,53,.35\)/.test(w), ".alert.warning 边框应为 warn 色弱化");
  assert.ok(/\.alert\.warning \.lvl\s*\{\s*color\s*:\s*var\(--warn-text\)/.test(style), "警告标题应为 warn 深同色文字");
  assert.ok(/\.alert\.critical \.lvl\s*\{\s*color\s*:\s*var\(--bad-text\)/.test(style), "严重标题应为 bad 深同色文字");
  const c = rule(".alert.critical");
  assert.ok(/background\s*:\s*var\(--bad-bg\)/.test(c), ".alert.critical 背景应为 var(--bad-bg)");
  assert.ok(/border\s*:\s*1px solid rgba\(172,75,62,.35\)/.test(c), ".alert.critical 边框应为 bad 色弱化");
  const spikeFn = HTML.match(/function usageSpikeHtml\([\s\S]*?\n\}/);
  assert.ok(spikeFn, "缺少 usageSpikeHtml 函数");
  assert.ok(spikeFn[0].includes("alert warning"), "用量突增渲染应走 .alert.warning（即 warn 浅底条）");
});

test("#373 徽标与 pill 一律浅底加深同色文字", () => {
  const bdg = rule(".tab .bdg");
  assert.ok(/background\s*:\s*var\(--warn-bg\)/.test(bdg), "导航角标背景应为 warn 浅底");
  assert.ok(/color\s*:\s*var\(--warn-text\)/.test(bdg), "导航角标文字应为 warn 深同色");
  const pill = style.match(/\.pill\.green\s*\{([^}]*)\} \.pill\.amber\s*\{([^}]*)\} \.pill\.red\s*\{([^}]*)\}/);
  assert.ok(pill, "缺少三色 pill 规则");
  assert.ok(/background\s*:\s*var\(--ok-bg\)/.test(pill[1]) && /color\s*:\s*var\(--ok-text\)/.test(pill[1]), "pill.green 应为 ok 浅底加深同色");
  assert.ok(/background\s*:\s*var\(--warn-bg\)/.test(pill[2]) && /color\s*:\s*var\(--warn-text\)/.test(pill[2]), "pill.amber 应为 warn 浅底加深同色");
  assert.ok(/background\s*:\s*var\(--bad-bg\)/.test(pill[3]) && /color\s*:\s*var\(--bad-text\)/.test(pill[3]), "pill.red 应为 bad 浅底加深同色");
  const urg = rule(".badge-urgent");
  assert.ok(/background\s*:\s*var\(--bad-bg\)/.test(urg) && /color\s*:\s*var\(--bad-text\)/.test(urg), "紧急徽标应为 bad 浅底加深同色");
  assert.ok(/background\s*:\s*var\(--ok-bg\)/.test(rule(".rbtn.ok")) && /color\s*:\s*var\(--ok-text\)/.test(rule(".rbtn.ok")), "过审按钮应为 ok 浅底加深同色");
  assert.ok(/background\s*:\s*var\(--bad-bg\)/.test(rule(".rbtn.no")) && /color\s*:\s*var\(--bad-text\)/.test(rule(".rbtn.no")), "驳回按钮应为 bad 浅底加深同色");
  assert.ok(/\.ev\.urgent\s*\{[^}]*background\s*:\s*var\(--bad-bg\)/.test(style), "紧急消息行应为 bad 浅底");
});

test("#373 KPI 数字与报错文字用深同色", () => {
  assert.ok(/\.kpi\.warn \.num\s*\{\s*color\s*:\s*var\(--warn-text\)/.test(style), "KPI warn 数字应走 warn-text");
  assert.ok(/\.kpi\.bad \.num\s*\{\s*color\s*:\s*var\(--bad-text\)/.test(style), "KPI bad 数字应走 bad-text");
  assert.ok(/\.kpi\.good \.num\s*\{\s*color\s*:\s*var\(--ok-text\)/.test(style), "KPI good 数字应走 ok-text");
  for (const sel of ["#ws-upload-msg.err", ".report-msg.err", ".ar-msg.err"]) {
    assert.ok(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{[^}]*color\\s*:\\s*var\\(--bad-text\\)").test(style),
      `${sel} 应为 bad-text 色文字`);
  }
});

// ---- 3) 外壳与硬编码深色清零 ----
test("#373 外壳顶栏与导航底为 #fcfdfe", () => {
  const header = rule("header");
  assert.ok(/background\s*:\s*var\(--shell\)/.test(header), "顶栏背景应为 var(--shell)");
  const nav = rule("nav.tabs");
  assert.ok(/background\s*:\s*var\(--shell\)/.test(nav), "导航栏背景应为 var(--shell)");
  assert.ok(/--shell\s*:\s*#fcfdfe/.test(root), "--shell 应为 #fcfdfe（规范第二节）");
});

test("#373 旧深色值全站清零（去注释后）", () => {
  const old = ["#0c0c15", "#14141f", "#1c1c2a", "#262638", "#eceaf4", "#a5a1bd",
    "#6d6a86", "#7c6cf0", "#43b581", "#d9a441", "#e05d6f",
    "rgba(255,255,255,.08)", "rgba(12,12,21", "rgba(224,93,111", "rgba(217,164,65",
    "rgba(67,181,129", "color-scheme:dark"];
  for (const h of old) assert.ok(!noComment(HTML).includes(h), `旧深色值不应残留：${h}`);
  // 唯一允许的 #fff 是主按钮强调色底上的白字（规范第四节）；其余白字不得出现。
  const whites = [...noComment(HTML).matchAll(/#fff\b/g)].length;
  assert.equal(whites, 1, "只允许一处 #fff（.fbtn.on 主按钮白字）");
  assert.ok(/\.fbtn\.on\s*\{[^}]*color\s*:\s*#fff/.test(style), "唯一的 #fff 应在 .fbtn.on（主按钮强调色底白字）");
});

// ---- 4) 图表与进度条随令牌走 ----
test("#373 图表线条与进度条颜色随令牌走", () => {
  assert.ok(/CHART_COLORS = \{ 'worker-01': '#3f6188', 'worker-02': '#3e7a5f' \}/.test(HTML),
    "图表主线色应为 accent/ok");
  assert.ok(/CHART_FALLBACK = \['#a87f35', '#ac4b3e', '#3f6188'\]/.test(HTML),
    "图表备用线色只许用令牌色（warn/bad/accent）");
  assert.ok(/ctx\.fillStyle = '#5f6d7e'/.test(HTML), "图表文字应随 --text-2");
  assert.ok(/ctx\.strokeStyle = '#dbe1e9'/.test(HTML), "图表网格线应随 --border");
  assert.ok(/ctx\.fillStyle = '#242b34'/.test(HTML), "图例文字应随 --text-1");
  assert.ok(/\.bar i\s*\{[^}]*background\s*:\s*var\(--accent\)/.test(style), "进度条填充应随强调色");
  assert.ok(/\.bar\s*\{[^}]*background\s*:\s*var\(--surface-2\)/.test(style), "进度条轨道应为 surface-2");
  assert.ok(/\$\('dot'\)\.style\.background = '#3e7a5f'/.test(HTML), "在线指示点应随 --ok");
  assert.ok(/\$\('dot'\)\.style\.background = '#ac4b3e'/.test(HTML), "断开指示点应随 --bad");
});

// ---- 5) 只换颜色：结构不变 ----
test("#373 不动布局结构：与 v30 基线同行数、关键结构规则仍在", () => {
  assert.equal(HTML.split("\n").length, BASE.split("\n").length, "行数应与 v30 基线相同");
  assert.ok(/--maxw\s*:\s*1560px/.test(style), "限宽 1560px 不变");
  assert.ok(/header\s*\{[^}]*height\s*:\s*56px/.test(style), "顶部栏 56px 不变");
  assert.ok(/flex\s*:\s*0 0 232px/.test(style), "左侧导航 232px 不变");
  assert.ok(/\.tab\.on\s*\{[^}]*border-left-color\s*:\s*var\(--accent\)/.test(style),
    "桌面选中标签左侧强调色仍走 --accent");
  assert.ok(/id="usage-spike"[^>]*>/.test(HTML) && !/id="usage-spike"[^>]*max-height/.test(HTML),
    "#usage-spike 仍无定高（#371 成果保留）");
  assert.ok(/\.task \.ttl \.t\s*\{[^}]*-webkit-line-clamp\s*:\s*2/.test(style), "任务标题两行截断仍在（#368）");
  assert.ok(/@media \(min-width:1200px\)\{\s*\.kpis\s*\{\s*grid-template-columns:repeat\(4,1fr\)/.test(style),
    "KPI 宽屏 4 列仍在（#369）");
  // 逐行 diff：变化的行只含颜色相关改动（令牌值、色值、color-scheme、注释里的 #373 标记）。
  const a = HTML.split("\n"), b = BASE.split("\n");
  const changed = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) changed.push(i + 1);
  assert.ok(changed.length > 0 && changed.length <= 40, `变化行数应在合理范围，实际 ${changed.length} 行：${changed.join(",")}`);
  for (const ln of changed) {
    const line = a[ln - 1];
    assert.ok(/color|background|border|fillStyle|strokeStyle|CHART|#373|rgba?\(|#[0-9a-f]{6}/i.test(line),
      `第 ${ln} 行变化应只涉及颜色：${line.slice(0, 120)}`);
  }
});
});

// ---- framework section #55: test_console_thread_stale.mjs RETIRED hist=server-v85.mjs,server-v87.mjs ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_thread_stale.mjs", async () => {
// 任务 #741：频道讨论串停滞提醒服务端。
//
// 背景：GET /api/channel（串列表与整串视图）每串加 stale 与 lastActivityAt；
// /api/alerts 对最后活动超 24 小时无新消息的串出一条 warning（kind
// thread-stale，指纹 warning:thread-stale:<频道>:<串号>）；阈值 24 小时
// 只写成常量 STALE_THREAD_HOURS 一处。
//
// 用法（仓库布局默认测版本化文件 server-v87.mjs，即 #741 落地版；
// 仓库根 server.mjs 是 12 月 3 日钉住的旧版共享夹具，绝不覆盖，
// 故默认不指向它；共享区布局可用 STATE_MODULE 指回 ../server.mjs）：
//   node --test tests/test_console_thread_stale.mjs
// 换被测模块（同套测试跑 v85 基线，应失败——基线无新导出与新字段）：
//   STATE_MODULE=../server-v85.mjs node --test tests/test_console_thread_stale.mjs
// 测试只调导出的纯函数与编排函数，bus 全部用桩，不碰真实中转。
// 被测模块按 #722 同款做法复制进临时目录再导入：DIR 指向临时目录，
// 与运行位置无关；其兄弟 import ./server-usage-nudge-writeback.mjs
// （#690 用量自报写回，只在定时器里用，停滞代码不碰它）在临时目录里
// 用同名桩补齐导出（runUsageNudgeWriteback / writeUsageFile）。
// （node:test，无外部依赖。）
const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-v87.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "console-thread-stale-741-"));
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
fs.writeFileSync(path.join(TMP, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
  "export function writeUsageFile() {}\n");

const {
  STALE_THREAD_HOURS,
  isThreadStale,
  channelThreadActivity,
  buildChannelThreadView,
  summarizeChannelThread,
  listChannelThreads,
  computeAlertsFromData,
} = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);

const H = 3600 * 1000;
const NOW = Date.now();
const iso = (ms) => new Date(ms).toISOString();

// 桩 bus：按工具名分发到 handlers，记下每次调用（工具名与参数原文）。
function stubBus(handlers) {
  const calls = [];
  const bus = async (tool, args) => {
    calls.push({ tool, args });
    if (typeof handlers[tool] !== "function") throw new Error(`unexpected bus call: ${tool}`);
    return handlers[tool](args, calls);
  };
  bus.calls = calls;
  return bus;
}

// 空数据骨架：只留 messages，令 computeAlertsFromData 仅产出 thread-stale
//（无成员/任务/用量/文件数告警干扰）。
function dataWith(messages) {
  return { agents: [], tasks: [], messages, events: [], files: {} };
}
function staleAlerts(d) {
  return computeAlertsFromData(d, {}).alerts.filter((a) => a.kind === "thread-stale");
}

test("阈值常量一处：STALE_THREAD_HOURS 为 24，定义恰一次，两处使用都走常量", () => {
  assert.equal(STALE_THREAD_HOURS, 24);
  const src = fs.readFileSync(fileURLToPath(MODULE_URL), "utf8");
  assert.equal(src.match(/const STALE_THREAD_HOURS = 24;/g)?.length, 1,
    "阈值定义应恰有一处");
  assert.equal(src.match(/STALE_THREAD_HOURS \* 3600 \* 1000/g)?.length, 2,
    "判定与告警两处使用都应走常量，不另写字面量");
  // 边界：恰 24 小时不算停滞（严格大于），多 1 毫秒即停滞。
  assert.equal(isThreadStale(iso(NOW - 24 * H), NOW), false);
  assert.equal(isThreadStale(iso(NOW - 24 * H - 1), NOW), true);
  // 非法/缺失时间不判停滞。
  assert.equal(isThreadStale("", NOW), false);
  assert.equal(isThreadStale("not-a-date", NOW), false);
});

test("串摘要：超 24 小时无新消息判 stale，lastActivityAt 取末条时间", () => {
  const view = { name: "algorithms", thread: 806, messages: [
    { id: 806, from: "chovy", body: "全套测试怎么更快、更稳", at: iso(NOW - 30 * H) },
    { id: 807, from: "worker-01", body: "我先看一眼", at: iso(NOW - 29 * H) },
  ] };
  const s = summarizeChannelThread("algorithms", 806, view, NOW);
  assert.equal(s.stale, true);
  assert.equal(s.lastActivityAt, iso(NOW - 29 * H));
  assert.equal(s.lastAt, iso(NOW - 29 * H));
  assert.equal(s.count, 2);
});

test("串摘要：24 小时内有消息不判 stale", () => {
  const view = { name: "algorithms", thread: 806, messages: [
    { id: 806, from: "chovy", body: "全套测试怎么更快、更稳", at: iso(NOW - 2 * H) },
    { id: 807, from: "worker-01", body: "我先看一眼", at: iso(NOW - 1 * H) },
  ] };
  const s = summarizeChannelThread("algorithms", 806, view, NOW);
  assert.equal(s.stale, false);
  assert.equal(s.lastActivityAt, iso(NOW - 1 * H));
});

test("整串视图：带 stale 与 lastActivityAt（取排序后末条时间）", () => {
  const res = { messages: [
    { id: 808, from: "worker-02", to: "*", channel: "algorithms", body: "同意",
      threadId: 806, createdAt: iso(NOW - 30 * H) },
    { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "全套测试怎么更快、更稳",
      threadId: null, createdAt: iso(NOW - 31 * H) },
  ] };
  const v = buildChannelThreadView("algorithms", 806, res, NOW);
  assert.equal(v.lastActivityAt, iso(NOW - 30 * H));
  assert.equal(v.stale, true);
  assert.equal(v.messages.length, 2);
});

test("告警：停滞串出一条 warning，指纹带频道与串号，含最后活动与静默小时数", () => {
  const messages = [
    { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "根",
      threadId: null, createdAt: iso(NOW - 30 * H) },
    { id: 807, from: "worker-01", to: "*", channel: "algorithms", body: "回复",
      threadId: 806, createdAt: iso(NOW - 30 * H) },
  ];
  const found = staleAlerts(dataWith(messages));
  assert.equal(found.length, 1);
  const a = found[0];
  assert.equal(a.level, "warning");
  assert.equal(a.kind, "thread-stale");
  assert.equal(a.fingerprint, "warning:thread-stale:algorithms:806");
  assert.equal(a.channel, "algorithms");
  assert.equal(a.thread, 806);
  assert.equal(a.lastActivityAt, iso(NOW - 30 * H));
  assert.equal(a.silentHours, 30);
  assert.equal(a.at, iso(NOW - 30 * H));
});

test("告警：24 小时内不报警；串里有新回复后下一次计算即不再停滞", () => {
  const fresh = [
    { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "根",
      threadId: null, createdAt: iso(NOW - 2 * H) },
  ];
  assert.equal(staleAlerts(dataWith(fresh)).length, 0);
  // 同一串先停滞（末条 30 小时前），再追加一条新回复后重算即消失。
  const before = [
    { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "根",
      threadId: null, createdAt: iso(NOW - 31 * H) },
    { id: 807, from: "worker-01", to: "*", channel: "algorithms", body: "旧回复",
      threadId: 806, createdAt: iso(NOW - 30 * H) },
  ];
  assert.equal(staleAlerts(dataWith(before)).length, 1);
  const after = [...before,
    { id: 808, from: "worker-02", to: "*", channel: "algorithms", body: "新回复",
      threadId: 806, createdAt: iso(NOW - 10 * 60 * 1000) }];
  assert.equal(staleAlerts(dataWith(after)).length, 0);
});

test("告警：两串各一条不串扰——同频道一 stale 一 fresh，只报 stale 那条", () => {
  const messages = [
    { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "旧串根",
      threadId: null, createdAt: iso(NOW - 30 * H) },
    { id: 810, from: "chovy", to: "*", channel: "algorithms", body: "新串根",
      threadId: null, createdAt: iso(NOW - 1 * H) },
    { id: 811, from: "worker-01", to: "*", channel: "algorithms", body: "新串回复",
      threadId: 810, createdAt: iso(NOW - 30 * 60 * 1000) },
    { id: 900, from: "chovy", to: "worker-01", channel: "algorithms", body: "直发不是串",
      threadId: null, createdAt: iso(NOW - 40 * H) },
    { id: 100, from: "chovy", to: "*", channel: "general", body: "别频道旧串根",
      threadId: null, createdAt: iso(NOW - 50 * H) },
  ];
  const found = staleAlerts(dataWith(messages));
  assert.deepEqual(found.map((a) => a.fingerprint).sort(), [
    "warning:thread-stale:algorithms:806",
    "warning:thread-stale:general:100",
  ]);
  // 直发消息 900 不成串，不出告警；806 与 810 互不干扰。
  assert.ok(!found.some((a) => a.thread === 900 || a.thread === 810));
  // 汇总本身：根 + 回复归入同串取最晚时间，直发排除。
  assert.deepEqual(channelThreadActivity(messages), [
    { channel: "algorithms", thread: 806, lastActivityAt: iso(NOW - 30 * H) },
    { channel: "algorithms", thread: 810, lastActivityAt: iso(NOW - 30 * 60 * 1000) },
    { channel: "general", thread: 100, lastActivityAt: iso(NOW - 50 * H) },
  ]);
});

test("串列表：经桩 bus 列出的串带 stale 与 lastActivityAt", async () => {
  const bus = stubBus({
    bus_channels: () => ({ channels: [{ channel: "algorithms", messages: 5 }] }),
    bus_inbox: () => ({ messages: [
      { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "旧串",
        threadId: null, createdAt: iso(NOW - 30 * H) },
      { id: 810, from: "chovy", to: "*", channel: "algorithms", body: "新串",
        threadId: null, createdAt: iso(NOW - 1 * H) },
    ] }),
    bus_thread: (args) => {
      if (args.id === 806) return { messages: [
        { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "旧串",
          threadId: null, createdAt: iso(NOW - 30 * H) },
      ] };
      if (args.id === 810) return { messages: [
        { id: 810, from: "chovy", to: "*", channel: "algorithms", body: "新串",
          threadId: null, createdAt: iso(NOW - 1 * H) },
      ] };
      throw new Error(`unexpected thread id: ${args.id}`);
    },
  });
  const r = await listChannelThreads("algorithms", bus);
  assert.equal(r.threads.length, 2);
  const t806 = r.threads.find((t) => t.thread === 806);
  const t810 = r.threads.find((t) => t.thread === 810);
  assert.equal(t806.stale, true);
  assert.equal(t806.lastActivityAt, iso(NOW - 30 * H));
  assert.equal(t810.stale, false);
  assert.equal(t810.lastActivityAt, iso(NOW - 1 * H));
  // 串仍按串号倒序。
  assert.deepEqual(r.threads.map((t) => t.thread), [810, 806]);
});
});

// ---- framework section #56: test_console_thread_stale_ui.mjs RETIRED hist=console-v86.html ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_thread_stale_ui.mjs", async () => {
// test_console_thread_stale_ui.mjs — 任务 #747 频道讨论串停滞提醒（界面）。
// 测交付件 console.html（基线 work/console-v86.html + #747 改动）：频道视图里
// stale 的串显示「停滞」标记（文字＋静默时长，如“停滞 26 小时”，复用既有
// .badge--warn 琥珀徽标，不用大面积红色）；标记只以服务端 stale 字段为准，
// 前端不自己判停滞，有新回复后 stale 变假标记即消失；告警页 thread-stale
// 告警正常列出（告警行按 kind 通用渲染，无需改代码）。
// 覆盖：stale 串显示标记与静默时长、非 stale 串无标记、新回复后标记消失、
// 时间非法只显「停滞」、无 lastActivityAt 时用 lastAt 回退、告警页列出
// thread-stale、列表渲染挂标记、串详情标题挂标记、页面高度不回归、内联 JS
// 语法通过、基线对照。
// 运行（在 task-747 目录下）：node --test tests/test_console_thread_stale_ui.mjs
// 仓库布局下默认测 console/console.html（现行控制台源码）；共享区布局可用
// CONSOLE_HTML 指回另一份 HTML。跑 v86 基线应在抽取处失败（基线无停滞标记函数）。
// CONSOLE_HTML / CONSOLE_BASELINE 可指定另一份 HTML 跑同一套用例：
// 注意：仓库根 console.html 是 2026-12-02 的旧副本，不要再用它当默认路径
// （2026-12-10 00:49 轮全套测试因此红过一次）。
// 与本地桩，不连现网、不读真实凭证文件。
const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = process.env.CONSOLE_HTML || path.join(HERE, "..", "console", "console.html");
const BASELINE_PATH = process.env.CONSOLE_BASELINE || path.join(HERE, "..", "work", "console-v86.html");
const HTML = fs.readFileSync(HTML_PATH, "utf8");
let BASELINE = null;
try { BASELINE = fs.readFileSync(BASELINE_PATH, "utf8"); } catch { /* 基线不在身边时跳过对照 */ }

const scriptMatch = HTML.match(/<script>\n([\s\S]*?)\n<\/script>/);
assert.ok(scriptMatch, "内联 script 块可抽出");
const script = scriptMatch[1];

function extractFn(src, name) {
  let start = src.indexOf("function " + name + "(");
  if (start < 0) return null;
  if (src.slice(Math.max(0, start - 6), start) === "async ") start -= 6;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
function extractConst(src, name) {
  const line = src.split("\n").find((l) => l.startsWith("const " + name + " = "));
  return line || null;
}

// #958：#951 时间显示统一后 jst/fmtTs 改走 timeHtml（fmtTimeAbs/
// fmtTimeRel/timeHtml 一组多行 const），alertRowHtml 另依赖
// alertKindLabel（#954 前后告警 kind 中文标签）与 alertLevelHtml
// （#954 等级呈现）及 ALERT_KIND_ZH；抽取清单须随被测代码补齐，
// 断言口径不变（仍查 thread-stale 文案与 warning「注意」）。
const FN_NAMES = ["staleHoursSince", "staleThreadMark", "alertKindLabel",
  "alertLevelHtml", "alertRowHtml", "renderChannelThreads"];
const CONST_NAMES = ["esc"];
function extractTimeHelpers(src) {
  const a = src.indexOf("const fmtTimeAbs = ");
  const b = src.indexOf("const fmtTs = ");
  if (a < 0 || b < 0 || b <= a) return null;
  const end = src.indexOf("\n", b);
  return src.slice(a, end < 0 ? undefined : end);
}
function extractAlertKindZh(src) {
  const a = src.indexOf("const ALERT_KIND_ZH = ");
  if (a < 0) return null;
  const end = src.indexOf("};", a);
  return end < 0 ? null : src.slice(a, end + 2);
}
const fnParts = FN_NAMES.map((n) => extractFn(script, n));
const constParts = CONST_NAMES.map((n) => extractConst(script, n));
const timeHelpers = extractTimeHelpers(script);
const alertKindZh = extractAlertKindZh(script);
assert.ok(fnParts.every(Boolean), "待测函数均可抽出：" + FN_NAMES.filter((n, i) => !fnParts[i]).join("、"));
assert.ok(constParts.every(Boolean), "待测常量均可抽出");
assert.ok(timeHelpers, "#951 时间 helper 组（fmtTimeAbs..fmtTs）可抽出");
assert.ok(alertKindZh, "ALERT_KIND_ZH 可抽出");

// 沙箱：$ 桩只服务 ch-threads 盒子；chThreads / chThreadId 为 renderChannelThreads 的全局量。
function build() {
  let boxHtml = "";
  const box = {
    set innerHTML(v) { boxHtml = v; },
    get innerHTML() { return boxHtml; },
    querySelectorAll() { return []; },
  };
  const $ = (id) => (id === "ch-threads" ? box : { innerHTML: "", querySelectorAll() { return []; } });
  const factory = new Function("$", "box", [
    ...constParts,
    timeHelpers,
    alertKindZh,
    ...fnParts,
    "let chThreads = [];",
    "let chThreadId = null;",
    "return { staleHoursSince, staleThreadMark, alertRowHtml, renderChannelThreads,",
    "  setThreads(t, sel) { chThreads = t; chThreadId = sel == null ? null : sel; },",
    "  boxHtml() { return box.innerHTML; } };",
  ].join("\n"));
  return factory($, box);
}

const NOW = Date.parse("2026-12-09T15:00:00.000Z");
const hoursAgo = (h) => new Date(NOW - h * 3600000).toISOString();
const STALE_ALERT = {
  kind: "thread-stale", agent: "console", level: "warning", taskId: null,
  count: 1, firstSeen: hoursAgo(30), lastSeen: hoursAgo(26),
  channel: "algorithms", thread: 806,
};

test("stale 串显示「停滞 26 小时」＋既有告警徽标", () => {
  const s = build();
  const mark = s.staleThreadMark({ stale: true, lastActivityAt: hoursAgo(26) }, NOW);
  assert.match(mark, /停滞 26 小时/);
  assert.match(mark, /class="badge badge--warn"/);
  assert.equal(s.staleHoursSince(hoursAgo(26), NOW), 26);
});

test("非 stale 串无标记", () => {
  const s = build();
  assert.equal(s.staleThreadMark({ stale: false, lastActivityAt: hoursAgo(26) }, NOW), "");
  assert.equal(s.staleThreadMark({ lastActivityAt: hoursAgo(26) }, NOW), "");
  assert.equal(s.staleThreadMark(null, NOW), "");
});

test("新回复后标记消失：只以 stale 字段为准", () => {
  const s = build();
  const thread = { stale: true, lastActivityAt: hoursAgo(30) };
  assert.match(s.staleThreadMark(thread, NOW), /停滞 30 小时/);
  thread.stale = false; // 服务端有新回复后 stale 变假
  assert.equal(s.staleThreadMark(thread, NOW), "");
  // 即便最后活动是很久以前，stale 为假也不显示：前端不自己算时间判停滞。
  assert.equal(s.staleThreadMark({ stale: false, lastActivityAt: hoursAgo(100) }, NOW), "");
});

test("时间非法时只显「停滞」不带时长", () => {
  const s = build();
  const mark = s.staleThreadMark({ stale: true, lastActivityAt: "not-a-date" }, NOW);
  assert.match(mark, /停滞/);
  assert.doesNotMatch(mark, /小时/);
  assert.equal(s.staleHoursSince("not-a-date", NOW), null);
});

test("无 lastActivityAt 时用 lastAt 回退", () => {
  const s = build();
  const mark = s.staleThreadMark({ stale: true, lastAt: hoursAgo(30) }, NOW);
  assert.match(mark, /停滞 30 小时/);
});

test("告警页列出 thread-stale 告警", () => {
  const s = build();
  const row = s.alertRowHtml(STALE_ALERT, "已持续 26 小时", "");
  assert.match(row, /thread-stale/);
  assert.match(row, /注意/); // level warning 的中文级别
  assert.match(row, /已持续 26 小时/);
});

test("列表渲染：stale 串挂标记，非 stale 串不挂", () => {
  const s = build();
  s.setThreads([
    { thread: 806, title: "算法讨论", stale: true, lastActivityAt: hoursAgo(26), firstAt: hoursAgo(50), lastAt: hoursAgo(26), count: 3 },
    { thread: 807, title: "新鲜串", stale: false, lastActivityAt: hoursAgo(1), firstAt: hoursAgo(2), lastAt: hoursAgo(1), count: 2 },
  ]);
  s.renderChannelThreads();
  const html = s.boxHtml();
  // renderChannelThreads 内部用真实 Date.now()，不以固定 NOW 为准：
  // 期望小时数按真实时钟算，不写死 26，避免 15:00Z 之后跑就漂移变红。
  const want = Math.floor((Date.now() - Date.parse(hoursAgo(26))) / 3600000);
  assert.match(html, new RegExp("#806.*停滞 " + want + " 小时", "s"));
  assert.doesNotMatch(html, /#807.*停滞/s);
});

test("串详情标题也挂标记（源码级）", () => {
  assert.ok(HTML.includes("staleThreadMark(d)"), "串详情标题调用 staleThreadMark(d)");
  assert.ok(HTML.includes("staleThreadMark(t)"), "串列表调用 staleThreadMark(t)");
});

test("页面高度不回归：标记是行内 span，且无新增 CSS", () => {
  const s = build();
  const mark = s.staleThreadMark({ stale: true, lastActivityAt: hoursAgo(26) }, NOW);
  assert.match(mark, /^ <span class="badge badge--warn">停滞 26 小时<\/span>$/);
  assert.doesNotMatch(mark, /<div|<p|<br/);
  if (BASELINE) {
    const styleOf = (h) => (h.match(/<style>([\s\S]*?)<\/style>/) || [null, null])[1];
    assert.equal(styleOf(HTML), styleOf(BASELINE), "style 块与基线完全一致，无新增样式");
  }
});

test("内联 JS 语法通过 node --check", () => {
  const tmp = path.join(os.tmpdir(), "console-747-check-" + process.pid + ".js");
  fs.writeFileSync(tmp, script);
  try {
    const r = spawnSync("node", ["--check", tmp], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  } finally { fs.unlinkSync(tmp); }
});

test("基线对照：v86 基线无停滞标记函数", () => {
  if (!BASELINE) { test.skip("基线文件不在身边"); return; }
  const baseScript = (BASELINE.match(/<script>\n([\s\S]*?)\n<\/script>/) || [null, ""])[1];
  assert.equal(extractFn(baseScript, "staleThreadMark"), null);
  assert.equal(extractFn(baseScript, "staleHoursSince"), null);
  assert.doesNotMatch(BASELINE, /停滞 \d+ 小时/);
});
});

// ---- framework section #57: test_console_topic_check.mjs RETIRED hist=server-v84.mjs,server-v85.mjs ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_topic_check.mjs", async () => {
// test_console_topic_check.mjs — 控制台主题查重预检接口（任务 #729）。
// 基线 server-v84.mjs -> 改后 server.mjs（只加 GET /api/topic-check）。
// 覆盖（13 项）：纯函数 5 项（提词、通用词-only、真重复、仓库文件名 token、
// 近 30 天过滤）+ 真实服务 8 项（假中转 MCP + 临时共享区目录跑真实改后服务端，
// 起临时端口发真实 HTTP 请求断言）。
// 运行：node --test tests/test_console_topic_check.mjs
// 默认被测文件为仓库根 server-v85.mjs（总管部署 v85 时按 #722 惯例适配；
// 仓库根 server.mjs 是 12 月 3 日钉住的旧版共享夹具，不可作被测文件）。
// （SERVER_UNDER_TEST 环境变量可指定另一服务端文件，如基线：
// SERVER_UNDER_TEST=../server-v84.mjs node --test tests/test_console_topic_check.mjs
// 换基线跑时纯函数 5 项因导出缺失失败，before() 就绪探针 15 秒内等不到 200
// 而抛错、真实服务 8 项随之失败——负对照成立（测试能检出接口缺失）。
// 注意：不碰真实中转、不联网、不动现网文件；桩中转只认本地回环地址。）
const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const T0 = Date.now();
const MIN = 60 * 1000;
const mins = (m) => new Date(T0 - m * MIN).toISOString();
const BASELINE_SHA256 = "fefb06aa8f761b860479fee43837e094536541370005fb00cb618eb20905f72b";
const TITLE_701 = "UI：总览页告警摘要区只留最高等级＋计数，其余折叠";

function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "server-v85.mjs"),
    path.join(HERE, "server-v85.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server.mjs not found next to tests/");
}
function resolveBaseline() {
  for (const cand of [
    path.join(HERE, "..", "server-v84.mjs"),
    path.join(HERE, "server-v84.mjs"),
  ]) {
    if (fs.existsSync(cand)) {
      const sha = createHash("sha256").update(fs.readFileSync(cand)).digest("hex");
      assert.equal(sha, BASELINE_SHA256, "基线 sha256 不符: " + sha);
      return cand;
    }
  }
  return null; // 共享区交付件里不含基线：无基线时第 13 项只做自查，不抛错。
}
function isBaselineServer() {
  const src = fs.readFileSync(resolveServerSource(), "utf8");
  return !src.includes("buildTopicCheckLive");
}

/* ---------- 纯函数：导入被测模块（临时目录 + 桩数据文件） ---------- */
const TMP_PURE = fs.mkdtempSync(path.join(os.tmpdir(), "task-729-topic-pure-"));
const PURE_DATA = path.join(TMP_PURE, "ghostbus-data.json");
const PURE_SERVER = path.join(TMP_PURE, "server-under-test.mjs");
const WRITEBACK_STUB = "export function runUsageNudgeWriteback() { return { ok: true, results: []}; }\nexport function writeUsageFile() {}\n";
fs.copyFileSync(resolveServerSource(), PURE_SERVER);
fs.writeFileSync(path.join(TMP_PURE, "server-usage-nudge-writeback.mjs"), WRITEBACK_STUB);
fs.writeFileSync(PURE_DATA, JSON.stringify({ agents: [], tasks: [], messages: [], events: [], files: {}, seq: 0 }));
process.env.GHOSTBUS_DATA = PURE_DATA;
const mod = await import(pathToFileURL(PURE_SERVER).href);

const STUB_FILES = [
  "console-overview.html",
  "snapshot-heartbeat-drill.mjs",
  "test_console_alert_summary_collapse.mjs",
  "usage-weekly-report.mjs",
];
function stubTasks() {
  return [
    { id: 701, title: TITLE_701, createdAt: mins(60) },
    { id: 702, title: "控制台用量总览周报", createdAt: mins(120) },
    { id: 703, title: "告警摘要折叠方式调整", createdAt: mins(180) },
    { id: 704, title: "总览页告警摘要折叠", createdAt: mins(40 * 24 * 60) },
    { id: 705, title: "总览页告警摘要折叠重做", status: "cancelled", createdAt: mins(30) },
    { id: 706, title: "看门狗心跳超时告警", createdAt: mins(240) },
  ];
}

// 1. 提词：与 fleet_send.py extract_topic_words 逐字一致（见差分核对）。
test("1 提词：#701 标题提词与 Python 版一致，版本号与停用词跳过", () => {
  assert.equal(typeof mod.extractTopicWords, "function", "被测模块未导出 extractTopicWords（v84 基线缺陷）");
  assert.deepEqual([...mod.extractTopicWords(TITLE_701)].sort(), [
    "alert", "collapse", "count", "overview", "summary", "ui",
    "区只留最高等级", "告警", "总览", "折叠", "摘要", "计数",
  ]);
  const v = mod.extractTopicWords("控制台 v84 冒烟测试");
  assert.ok(v.has("console") && v.has("控制台") && v.has("smoke") && v.has("冒烟"));
  assert.ok(!v.has("v84") && !v.has("test") && !v.has("测试"), "版本号 v84 与测试/停用词须跳过");
  assert.ok(!mod.extractTopicWords(TITLE_701).has("其余"), "停用词“其余”须跳过，只留“折叠”定位主题");
  assert.deepEqual([...mod.extractTopicWords("")], []);
});

// 2. 通用词-only 不构成命中（纯函数）。
test("2 通用词-only 不构成命中：全通用词标题放行，只进 generic_only", () => {
  assert.equal(typeof mod.buildTopicCheck, "function", "被测模块未导出 buildTopicCheck（v84 基线缺陷）");
  // 先过近 30 天过滤（与服务端 buildTopicCheckLive 同一步），再算命中。
  const recent = mod.listRecentTasks(stubTasks());
  const r = mod.buildTopicCheck("控制台用量总览", STUB_FILES, recent);
  assert.equal(r.decision, "allow");
  assert.deepEqual(r.repo_hits, []);
  assert.deepEqual(r.task_hits, []);
  assert.equal(r.repo_total, 0);
  assert.equal(r.task_total, 0);
  assert.equal(r.generic_only.repo_count, 3, "console-overview / test_console_alert_summary_collapse / usage-weekly 只含通用词");
  assert.equal(r.generic_only.task_count, 2, "#701 与 #702 只含通用词");
});

// 3. 真重复仍拦截（纯函数）。
test("3 真重复仍拦截：改述标题共享核心词“折叠”即拦截", () => {
  const recent = mod.listRecentTasks(stubTasks());
  const r = mod.buildTopicCheck("总览页告警折叠方式调整", STUB_FILES, recent);
  assert.equal(r.decision, "block");
  assert.deepEqual(r.task_hits.map((h) => h.id), [701, 703]);
  assert.deepEqual(r.repo_hits.map((h) => h.path), ["test_console_alert_summary_collapse.mjs"]);
  assert.ok(r.task_hits[0].matched.includes("折叠") && r.task_hits[0].matched.includes("collapse"));
});

// 4. 仓库文件名 token（纯函数）。
test("4 仓库命中只比文件名 token：含 collapse 的文件命中，通用词-only 文件不命中", () => {
  const terms = mod.extractTopicWords(TITLE_701);
  assert.deepEqual(
    mod.checkTopicRepo(terms, STUB_FILES).map((c) => c.path),
    ["test_console_alert_summary_collapse.mjs"]);
  assert.deepEqual(
    mod.checkTopicRepo(terms, STUB_FILES)[0].matched,
    ["alert", "collapse", "summary"]);
  assert.deepEqual(
    mod.checkTopicRepoGenericOnly(terms, STUB_FILES).map((c) => c.path),
    ["console-overview.html"]);
  // .b64 后缀不影响 token 切分。
  assert.deepEqual(
    mod.checkTopicRepo(terms, ["test_console_alert_summary_collapse.mjs.b64"]).map((c) => c.path),
    ["test_console_alert_summary_collapse.mjs.b64"]);
});

// 5. 近 30 天过滤（纯函数）。
test("5 近 30 天过滤：30 天外、已取消、非法 createdAt 排除", () => {
  const tasks = [
    { id: 1, title: "折叠", createdAt: mins(10), status: "done" },
    { id: 2, title: "折叠", createdAt: mins(31 * 24 * 60), status: "done" },
    { id: 3, title: "折叠", createdAt: mins(10), status: "cancelled" },
    { id: 4, title: "折叠", createdAt: "not-a-date", status: "done" },
    { id: 5, title: "折叠", createdAt: mins(29 * 24 * 60), status: "queued" },
  ];
  assert.deepEqual(mod.listRecentTasks(tasks).map((t) => t.id), [1, 5]);
});

/* ---------- 真实服务：假中转 + 临时共享区目录 ---------- */
const busCalls = [];
const busTasks = new Map();
let busListFail = false;
function resetBus() {
  busCalls.length = 0; busTasks.clear(); busListFail = false;
}
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, status: t.status || "done", comments: [] })));
}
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
    if (name === "bus_list_tasks") {
      if (busListFail) { errReply("simulated bus_list_tasks failure"); return; }
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_heartbeat") { done(mcpResult({ ok: true })); return; }
    done(mcpResult({ ok: true }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-729-topic-live-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
const wsRoot = path.join(tmp, "ws");
fs.mkdirSync(wsRoot, { recursive: true });
for (const f of STUB_FILES) fs.writeFileSync(path.join(wsRoot, f), "// stub\n");

async function req(method, p) {
  const r = await fetch(BASE + p, { method });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, text, json };
}
const topicCheck = (title) => req("GET", "/api/topic-check?title=" + encodeURIComponent(title));

before(async () => {
  resetBus();
  for (const t of stubTasks()) seedBusTask(t);
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus],
    () => ({ PORT, BUS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; });
  fs.copyFileSync(resolveServerSource(), serverFile);
  fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"), WRITEBACK_STUB);
  fs.writeFileSync(dataFile, JSON.stringify({ agents: [], tasks: [], messages: [], events: [], files: {}, seq: 0 }));
  fs.writeFileSync(path.join(tmp, "console.html"), "<html></html>");
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "stub-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "stub-agent-token");
  child = spawn("node", [serverFile], {
    cwd: tmp,
    env: {
      ...process.env,
      FLEET_CONSOLE_PORT: String(PORT),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      GHOSTBUS_DATA: dataFile,
      FLEET_WS_ROOT: wsRoot,
      FLEET_WS_URL: "http://127.0.0.1:9/",
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "3600000",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  const deadline = Date.now() + 15000;
  for (;;) {
    try {
      const r = await topicCheck("hello world");
      if (r.status === 200) break;
    } catch {}
    if (Date.now() > deadline) throw new Error("server did not start in 15s; log:\n" + childLog);
    await new Promise((r) => setTimeout(r, 200));
  }
});
after(async () => {
  if (child) { child.kill("SIGTERM"); await new Promise((r) => setTimeout(r, 300)); }
  await new Promise((resolve) => bus.close(resolve));
});

// 6. #701 同款标题报拦截且命中含 #701 自身。
test("6 #701 同款标题报拦截，任务命中含 #701 自身，30 天外与已取消不进命中", async () => {
  const r = await topicCheck(TITLE_701);
  assert.equal(r.status, 200);
  assert.equal(r.json.decision, "block");
  assert.equal(r.json.title, TITLE_701);
  assert.deepEqual(r.json.task_hits.map((h) => h.id), [701, 703]);
  assert.deepEqual(r.json.repo_hits.map((h) => h.path), ["test_console_alert_summary_collapse.mjs"]);
  assert.equal(r.json.repo_total, 1);
  assert.equal(r.json.task_total, 2);
  const hit701 = r.json.task_hits.find((h) => h.id === 701);
  assert.ok(hit701.matched.includes("折叠") && hit701.matched.includes("collapse"));
  assert.equal(hit701.title, TITLE_701);
  assert.ok(!r.json.task_hits.some((h) => h.id === 704), "40 天前的 #704 不进命中");
  assert.ok(!r.json.task_hits.some((h) => h.id === 705), "已取消的 #705 不进命中");
  assert.deepEqual(
    { repo: r.json.generic_only.repo_count, task: r.json.generic_only.task_count },
    { repo: 1, task: 2 });
  assert.ok(r.json.topic_terms.includes("折叠"));
});

// 7. 新标题报放行。
test("7 新标题报放行：无仓库命中、无任务命中、无通用词候选", async () => {
  const r = await topicCheck("舰队成员头像裁剪圆角");
  assert.equal(r.status, 200);
  assert.equal(r.json.decision, "allow");
  assert.deepEqual(r.json.repo_hits, []);
  assert.deepEqual(r.json.task_hits, []);
  assert.equal(r.json.repo_total, 0);
  assert.equal(r.json.task_total, 0);
  assert.deepEqual(r.json.generic_only, { repo_count: 0, task_count: 0, examples: [] });
});

// 8. 真重复仍拦截（改述标题）。
test("8 改述重复仍拦截：共享核心词“折叠”即拦截", async () => {
  const r = await topicCheck("总览页告警折叠方式调整");
  assert.equal(r.status, 200);
  assert.equal(r.json.decision, "block");
  assert.deepEqual(r.json.task_hits.map((h) => h.id), [701, 703]);
  assert.equal(r.json.repo_total, 1);
  assert.equal(r.json.task_total, 2);
});

// 9. 通用词-only 不构成命中。
test("9 通用词-only 不构成命中：放行且 generic_only 计数正确", async () => {
  const r = await topicCheck("控制台用量总览");
  assert.equal(r.status, 200);
  assert.equal(r.json.decision, "allow");
  assert.equal(r.json.repo_total, 0);
  assert.equal(r.json.task_total, 0);
  assert.deepEqual(
    { repo: r.json.generic_only.repo_count, task: r.json.generic_only.task_count },
    { repo: 3, task: 2 });
});

// 10. 非法标题 400。
test("10 非法标题 400：缺参、空串、空白、超 500 字", async () => {
  const missing = await req("GET", "/api/topic-check");
  assert.equal(missing.status, 400);
  const empty = await topicCheck("");
  assert.equal(empty.status, 400);
  const blank = await topicCheck("   ");
  assert.equal(blank.status, 400);
  const long = await topicCheck("x".repeat(501));
  assert.equal(long.status, 400);
  assert.equal(long.json.error, "title too long");
  const ok501 = await topicCheck("x".repeat(500));
  assert.equal(ok501.status, 200, "500 字整应放行处理，不回 400");
});

// 11. 中转读失败 502。
test("11 中转读失败 502：bus_list_tasks 报错时不按“无命中”误放行", async () => {
  busListFail = true;
  try {
    const r = await topicCheck(TITLE_701);
    assert.equal(r.status, 502);
    assert.equal(r.json.error, "relay_unavailable");
  } finally {
    busListFail = false;
  }
  const r2 = await topicCheck(TITLE_701);
  assert.equal(r2.status, 200, "中转恢复后接口恢复");
});

// 12. 不建任务。
test("12 不建任务：全部 topic-check 调用均未调 bus_create_task", async () => {
  assert.ok(busCalls.length > 0, "桩中转应已收到调用");
  assert.ok(busCalls.some((c) => c.name === "bus_list_tasks"), "应读过中转任务表");
  assert.ok(!busCalls.some((c) => c.name === "bus_create_task"), "topic-check 只读不建任务");
  assert.ok(!busCalls.some((c) => c.name === "bus_send"), "topic-check 不发消息");
});

// 13. 基线对照：路由集合差集仅为 /api/topic-check。
test("13 基线对照：除 topic-check 外无其他路由增减", () => {
  const src = fs.readFileSync(resolveServerSource(), "utf8");
  assert.ok(src.includes("任务 #729"));
  const routesOf = (s) => new Set(
    [...s.matchAll(/url\.pathname === "(\/api\/[^"]+)"/g)].map((m) => m[1]));
  const newRoutes = routesOf(src);
  assert.ok(newRoutes.has("/api/topic-check"), "新版应有 topic-check");
  assert.equal([...newRoutes].filter((r) => r === "/api/topic-check").length, 1);
  const baseline = resolveBaseline();
  if (!baseline) return; // 共享区交付件里不含基线：无基线时只做自查。
  const baseRoutes = routesOf(fs.readFileSync(baseline, "utf8"));
  assert.ok(!baseRoutes.has("/api/topic-check"), "基线不应已有 topic-check");
  const added = [...newRoutes].filter((r) => !baseRoutes.has(r));
  const removed = [...baseRoutes].filter((r) => !newRoutes.has(r));
  assert.deepEqual(added, ["/api/topic-check"]);
  assert.deepEqual(removed, []);
});
});

// ---- framework section #58: test_console_topic_check_ui_730.mjs RETIRED hist=console-v84.html,console-v86.html ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_topic_check_ui_730.mjs", async () => {
// test_console_topic_check_ui_730.mjs — 任务 #730 模板派发前主题查重预检提示（界面）。
// 测交付件 console.html（基线 console-v84.html + #730 改动）：模板卡片内预检
// 提示行（放行／拦截＋命中摘要／未就绪／待输入四态）、输入标题时实时调
// GET /api/topic-check、被拦未越过不派发、显式越过后派发调用带
// topicCheckOverride 标记、接口失败时提示未就绪且表单仍可用。
// 覆盖：#701 同款标题拦截且命中含 #701 自身、新标题放行、越过后派发带标记、
// 接口失败未就绪且表单可用、空标题不调接口、改标题重查、基线对照、语法与
// diff 范围（只动模板派发相关处，纯新增）。
// 运行：node --test tests/test_console_topic_check_ui_730.mjs
// 仓库布局默认测 console-v86.html（#730 交付版），基线 console-v84.html；
// CONSOLE_HTML / CONSOLE_BASELINE 可指定另一份 HTML。
// （在 task-730 目录下；CONSOLE_HTML / CONSOLE_BASELINE 可指定另一份 HTML 跑
// 同一套用例：跑 v84 基线应至少 7 项失败。只用 Node 自带测试器与本地桩，
// 不连现网、不读真实凭证文件。）
const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = process.env.CONSOLE_HTML || path.join(HERE, "..", "console-v86.html");
const BASELINE_PATH = process.env.CONSOLE_BASELINE || path.join(HERE, "..", "console-v84.html");
const HTML = fs.readFileSync(HTML_PATH, "utf8");
let BASELINE = null;
try { BASELINE = fs.readFileSync(BASELINE_PATH, "utf8"); } catch { /* 基线不在身边时跳过还原对照 */ }

const scriptMatch = HTML.match(/<script>\n([\s\S]*?)\n<\/script>/);
assert.ok(scriptMatch, "内联 script 块可抽出");
const script = scriptMatch[1];

function extractFn(src, name) {
  let start = src.indexOf("function " + name + "(");
  if (start < 0) return null;
  if (src.slice(Math.max(0, start - 6), start) === "async ") start -= 6;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
function extractConst(src, name) {
  const line = src.split("\n").find((l) => l.startsWith("const " + name + " = "));
  return line || null;
}

const FN_NAMES = ["templateVars", "missingTplVars", "tplSubstitutedTitle",
  "topicCheckSummary", "tplTopicLineHtml", "bindTopicOverride", "refreshTopicLine",
  "runTopicCheck", "scheduleTopicCheck", "tplVarBoxHtml", "tplExcerpt",
  "tplVisibleMembers", "tplDefaultMember", "tplMemberPosition", "memberOptionLabel",
  "isDispatchPausedMember", "isSilentMember", "tplPositionsList",
  "renderTemplates", "dispatchTemplate"];
const CONST_NAMES = ["esc", "TPL_MEMBERS", "TEMPLATE_VAR_RE", "LIVENESS_SILENT_MS"];
const fnParts = FN_NAMES.map((n) => extractFn(script, n));
const constParts = CONST_NAMES.map((n) => extractConst(script, n));
assert.ok(fnParts.every(Boolean), "待测函数均可抽出：" + FN_NAMES.filter((n, i) => !fnParts[i]).join("、"));
assert.ok(constParts.every(Boolean), "待测常量均可抽出");

// #701 同款标题（#729 README 给出的命中例）与一条新标题。
const TITLE_701 = "UI：总览页告警摘要区只留最高等级＋计数，其余折叠";
const TITLE_NEW = "控制台新增一个完全不重样的实验性小部件标题 xyz123";
const BLOCK_701 = {
  decision: "block", title: TITLE_701,
  topic_terms: ["alert", "collapse", "count", "overview", "summary", "ui"],
  repo_hits: [{ type: "repo", path: "test_console_alert_summary_collapse.mjs", where: "共享区", matched: ["alert", "collapse", "summary"] }],
  repo_total: 1,
  task_hits: [{ type: "task", id: 701, title: TITLE_701, matched: ["alert", "collapse", "count", "overview", "summary", "ui"] }],
  task_total: 1,
  generic_only: { repo_count: 0, task_count: 0, examples: [] },
};
const ALLOW_NEW = {
  decision: "allow", title: TITLE_NEW, topic_terms: ["xyz123"],
  repo_hits: [], repo_total: 0, task_hits: [], task_total: 0,
  generic_only: { repo_count: 0, task_count: 0, examples: [] },
};

// 沙箱构造：把桩 fetch/document/$ 与待测函数拼进同一 Function 作用域。
function build(fetchImpl) {
  const fetchCalls = [];
  const renderCalls = [];
  const replaced = [];
  const box = { innerHTML: "", querySelectorAll: () => [] };
  const docEls = {};
  const documentStub = {
    querySelector(sel) {
      // 预检提示行在 DOM 里：走就地刷新分支，不触发整页重渲染。
      if (String(sel).startsWith('[data-tpl-topic="')) {
        return { replaceWith(node) { replaced.push({ sel, node }); } };
      }
      return docEls[sel] || null;
    },
    querySelectorAll() { return []; },
    createElement() {
      const el = {};
      let html = "";
      Object.defineProperty(el, "innerHTML", {
        set(v) { html = v; el.firstChild = { outerHTML: v }; },
        get() { return html; },
      });
      return el;
    },
  };
  const okJson = (data) => ({ ok: true, status: 200, json: async () => data });
  const fetchStub = async (url, opts) => {
    fetchCalls.push({ url, opts });
    return fetchImpl(url, opts, okJson);
  };
  const factory = new Function("fetch", "document", "$", "setTimeout", "clearTimeout", [
    "let state = null;",
    "let templates = null;",
    "let tplMember = {};",
    "let tplMsg = {};",
    "let tplVars = {};",
    "let tplProfiles = null;",
    "let tplPositions = null;",
    "let tplFilter = {};",
    "let tplTopic = {};",
    "let tplTopicOverride = {};",
    "let tplTopicTimer = {};",
    "let profilePositions = ['财务', '技术', '管理', '秘书', '宣发'];",
    "let renderCalls = [];",
    "const __renderTemplates = null;",
    ...constParts, ...fnParts,
    // renderTemplates 被 dispatchTemplate 经 setMsg 调用：包一层记调用。
    "const __origRender = renderTemplates;",
    "renderTemplates = function(){ renderCalls.push(1); return __origRender(); };",
    "return { getState: () => state, setState(v){ state = v; },",
    "  getTemplates: () => templates, setTemplates(v){ templates = v; },",
    "  getTplMember: () => tplMember, getTplMsg: () => tplMsg,",
    "  getTplVars: () => tplVars, setTplVars(v){ tplVars = v; },",
    "  getTplTopic: () => tplTopic, getTplTopicOverride: () => tplTopicOverride,",
    "  setTplTopic(v){ tplTopic = v; }, setTplTopicOverride(v){ tplTopicOverride = v; },",
    "  esc, templateVars, tplSubstitutedTitle, topicCheckSummary, tplTopicLineHtml,",
    "  runTopicCheck, scheduleTopicCheck, refreshTopicLine, renderTemplates, dispatchTemplate,",
    "  renderCalls };",
  ].join("\n"));
  const $stub = (id) => (id === "tpl-list" ? box : null);
  const sandbox = factory(fetchStub, documentStub, $stub, setTimeout, clearTimeout);
  return { sandbox, fetchCalls, renderCalls, replaced, box, docEls, documentStub, okJson, fetchStub };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function twoTemplates() {
  return [
    { id: 1, name: "告警摘要折叠", title: TITLE_701, body: "把总览页告警摘要区折叠起来", position: "" },
    { id: 2, name: "新部件", title: "控制台新增一个完全不重样的实验性小部件标题 {{thing}}", body: "做一个新部件 {{thing}}", position: "" },
  ];
}
function topicFetch(map) {
  return (url, opts, okJson) => {
    if (String(url).startsWith("/api/topic-check?title=")) {
      const title = decodeURIComponent(String(url).split("title=")[1]);
      return okJson(map(title));
    }
    if (String(url).includes("/dispatch")) return okJson({ taskId: 9001 });
    throw new Error("unexpected fetch: " + url);
  };
}

// ---------- 1. #701 同款标题显示拦截与命中 ----------
test("1 #701 同款标题：预检拦截，命中含 #701 自身与命中词", async () => {
  const { sandbox, fetchCalls } = build(topicFetch((t) => (t === TITLE_701 ? BLOCK_701 : ALLOW_NEW)));
  sandbox.setTemplates(twoTemplates());
  sandbox.setState({ agents: [{ name: "worker-01", lastSeenAt: new Date().toISOString() }] });
  await sandbox.runTopicCheck(1);
  const st = sandbox.getTplTopic()[1];
  assert.equal(st.state, "block");
  assert.equal(fetchCalls.length, 1);
  assert.match(fetchCalls[0].url, /^\/api\/topic-check\?title=/);
  assert.equal(decodeURIComponent(fetchCalls[0].url.split("title=")[1]), TITLE_701);
  const line = sandbox.tplTopicLineHtml(sandbox.getTemplates()[0]);
  assert.match(line, /拦截/);
  assert.match(line, /#701/);
  assert.match(line, /命中/);
  assert.match(line, /仍要派发/);
});

// ---------- 2. 新标题显示放行 ----------
test("2 新标题：预检放行，提示含放行且无拦截", async () => {
  const { sandbox, fetchCalls } = build(topicFetch((t) => (t === TITLE_701 ? BLOCK_701 : ALLOW_NEW)));
  sandbox.setTemplates(twoTemplates());
  sandbox.setTplVars({ 2: { thing: "xyz123" } });
  await sandbox.runTopicCheck(2);
  const st = sandbox.getTplTopic()[2];
  assert.equal(st.state, "allow");
  assert.equal(fetchCalls.length, 1);
  const line = sandbox.tplTopicLineHtml(sandbox.getTemplates()[1]);
  assert.match(line, /预检放行/);
  assert.doesNotMatch(line, /拦截/);
});

// ---------- 3. 被拦未越过不派发 ----------
test("3 被拦未越过：点派发不调接口，提示拦截与越过方法", async () => {
  const { sandbox, fetchCalls } = build(topicFetch((t) => (t === TITLE_701 ? BLOCK_701 : ALLOW_NEW)));
  sandbox.setTemplates(twoTemplates());
  sandbox.setState({ agents: [{ name: "worker-01", lastSeenAt: new Date().toISOString() }] });
  sandbox.getTplMember()[1] = "worker-01";
  await sandbox.runTopicCheck(1);
  assert.equal(sandbox.getTplTopic()[1].state, "block");
  const nBefore = fetchCalls.length;
  await sandbox.dispatchTemplate(1);
  const dispatchCalls = fetchCalls.filter((c) => String(c.url).includes("/dispatch"));
  assert.equal(dispatchCalls.length, 0, "被拦未越过不得调派发接口");
  assert.equal(fetchCalls.length, nBefore, "除预检外不得多调接口");
  assert.match(sandbox.getTplMsg()[1] || "", /拦截/);
});

// ---------- 4. 越过后派发调用带越过标记 ----------
test("4 被拦已越过：派发调用带 topicCheckOverride 标记且成功", async () => {
  const { sandbox, fetchCalls } = build(topicFetch((t) => (t === TITLE_701 ? BLOCK_701 : ALLOW_NEW)));
  sandbox.setTemplates(twoTemplates());
  sandbox.setState({ agents: [{ name: "worker-01", lastSeenAt: new Date().toISOString() }] });
  sandbox.getTplMember()[1] = "worker-01";
  await sandbox.runTopicCheck(1);
  sandbox.setTplTopicOverride({ 1: true });
  await sandbox.dispatchTemplate(1);
  const dispatchCalls = fetchCalls.filter((c) => String(c.url).includes("/dispatch"));
  assert.equal(dispatchCalls.length, 1);
  const body = JSON.parse(dispatchCalls[0].opts.body);
  assert.equal(body.topicCheckOverride, true);
  assert.equal(body.assignee, "worker-01");
  assert.match(sandbox.getTplMsg()[1] || "", /已派发/);
  assert.equal(sandbox.getTplTopicOverride()[1], undefined, "越过只对本次派发有效");
});

// ---------- 5. 接口失败时提示未就绪且表单仍可用 ----------
test("5 接口失败：提示未就绪，派发不受拦", async () => {
  const { sandbox, fetchCalls } = build(async (url, opts, okJson) => {
    if (String(url).startsWith("/api/topic-check")) throw new Error("boom");
    if (String(url).includes("/dispatch")) return okJson({ taskId: 9002 });
    throw new Error("unexpected fetch: " + url);
  });
  sandbox.setTemplates(twoTemplates());
  sandbox.setState({ agents: [{ name: "worker-01", lastSeenAt: new Date().toISOString() }] });
  sandbox.getTplMember()[1] = "worker-01";
  await sandbox.runTopicCheck(1);
  assert.equal(sandbox.getTplTopic()[1].state, "unavailable");
  const line = sandbox.tplTopicLineHtml(sandbox.getTemplates()[0]);
  assert.match(line, /预检未就绪/);
  assert.match(line, /仍可派发/);
  await sandbox.dispatchTemplate(1);
  const dispatchCalls = fetchCalls.filter((c) => String(c.url).includes("/dispatch"));
  assert.equal(dispatchCalls.length, 1, "未就绪时表单仍可用");
});

// ---------- 6. 空标题不调接口 ----------
test("6 空标题：不调预检接口，提示行回待输入态", async () => {
  const { sandbox, fetchCalls } = build(topicFetch(() => ALLOW_NEW));
  sandbox.setTemplates([{ id: 3, name: "空", title: "{{thing}}", body: "空 {{thing}}", position: "" }]);
  sandbox.setTplVars({ 3: { thing: "" } });
  await sandbox.runTopicCheck(3);
  assert.equal(fetchCalls.length, 0);
  assert.equal(sandbox.getTplTopic()[3], undefined);
  const line = sandbox.tplTopicLineHtml(sandbox.getTemplates()[0]);
  assert.match(line, /输入标题后自动查重预检/);
});

// ---------- 7. 改标题重查 ----------
test("7 改标题重查：变量改动后新标题重新调接口", async () => {
  const seen = [];
  const { sandbox, fetchCalls } = build(topicFetch((t) => { seen.push(t); return t === TITLE_701 ? BLOCK_701 : ALLOW_NEW; }));
  sandbox.setTemplates(twoTemplates());
  await sandbox.runTopicCheck(2);
  assert.equal(seen.length, 1);
  sandbox.setTplVars({ 2: { thing: "换一个标题 abc" } });
  sandbox.scheduleTopicCheck(2);
  await sleep(500);
  assert.equal(seen.length, 2, "标题变了须重查");
  assert.match(seen[1], /换一个标题/);
  // 同标题再调度不重复查。
  sandbox.scheduleTopicCheck(2);
  await sleep(500);
  assert.equal(seen.length, 2, "同标题不得重复查");
});

// ---------- 8. 命中摘要拼法 ----------
test("8 命中摘要：任务命中与仓库命中拼成一行，总数超 3 显示等 N 处", () => {
  const { sandbox } = build(topicFetch(() => ALLOW_NEW));
  const s = sandbox.topicCheckSummary(BLOCK_701);
  assert.equal(s.total, 2);
  assert.match(s.shown, /#701/);
  assert.match(s.shown, /test_console_alert_summary_collapse\.mjs/);
  assert.match(s.matched, /collapse/);
  const many = { task_total: 5, repo_total: 2, task_hits: [{ id: 701, matched: ["a"] }], repo_hits: [] };
  assert.equal(sandbox.topicCheckSummary(many).total, 7);
});

// ---------- 9. 渲染接线：卡片含预检行，变量输入触发重查 ----------
test("9 渲染接线：模板卡片含预检提示行", async () => {
  const { sandbox, box } = build(topicFetch((t) => (t === TITLE_701 ? BLOCK_701 : ALLOW_NEW)));
  sandbox.setTemplates(twoTemplates());
  sandbox.setState({ agents: [{ name: "worker-01", lastSeenAt: new Date().toISOString() }] });
  sandbox.renderTemplates();
  assert.match(box.innerHTML, /data-tpl-topic="1"/);
  assert.match(box.innerHTML, /data-tpl-topic="2"/);
  assert.match(box.innerHTML, /输入标题后自动查重预检/);
  await sleep(600);
  assert.equal(sandbox.getTplTopic()[1].state, "block", "渲染后无变量标题自动预检");
});

// ---------- 10. 基线对照与语法、diff 范围 ----------
test("10 基线对照：v84 无预检代码；新版内联 JS 语法通过；diff 纯新增", () => {
  assert.ok(BASELINE, "基线 console-v84.html 在身边");
  for (const needle of ["tplTopic", "runTopicCheck", "topicCheckOverride", "topic-check", "tplSubstitutedTitle"]) {
    assert.doesNotMatch(BASELINE, new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), "基线不应含 " + needle);
    assert.match(HTML, new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), "新版须含 " + needle);
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "730-check-"));
  const jsPath = path.join(tmp, "script.js");
  fs.writeFileSync(jsPath, script);
  const chk = spawnSync("node", ["--check", jsPath], { encoding: "utf8" });
  assert.equal(chk.status, 0, "node --check 通过：" + (chk.stderr || ""));
  const d = spawnSync("diff", [BASELINE_PATH, HTML_PATH], { encoding: "utf8" });
  const removed = d.stdout.split("\n").filter((l) => l.startsWith("< "));
  assert.equal(removed.length, 0, "diff 不得删基线行，实测删了 " + removed.length + " 行");
  fs.rmSync(tmp, { recursive: true, force: true });
});
});

// ---- framework section #59: test_console_usage_auto_nudge.mjs RETIRED hist=server-v63.mjs ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_usage_auto_nudge.mjs", async () => {
// test_console_usage_auto_nudge.mjs — 用量过期自动催报测试（任务 #581）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-auto-nudge-fix.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；bus_create_task
// 返回递增 id，可按需模拟失败。默认用台账真实格式 asof（自由文本，
// 例：2026-12-06 04:05 任务 541 回报），覆盖：真实格式超 24 小时触发、
// 真实格式 1 小时前不触发、ISO 格式仍可用、ISO +09:00 时区、真实格式
// 带秒、24 小时边界、无法解析记 no-asof、24 小时内限流、已有未完成
// 自报任务去重、停派/离线不触发、审计 usage.auto-nudge、无 80% 用量门、
// 建任务失败下轮再试、4 分钟定时器节拍自动触发；同套测试跑 v63 基线
// 应失败（基线对真实格式 asof 记 no-asof，永不触发，见末尾“基线检出”）。
// 运行：node --test tests/test_console_usage_auto_nudge.mjs
// 跑基线对照：TEST_SERVER_SRC=server-v63.mjs node --test tests/test_console_usage_auto_nudge.mjs
// （与 server-auto-nudge-fix.mjs / server-v63.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。
const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测服务端：默认修复版；TEST_SERVER_SRC 可改成 server-v63.mjs 跑基线对照。
const SERVER_SRC = process.env.TEST_SERVER_SRC || "server-auto-nudge-fix.mjs";
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const NOW = new Date().toISOString();
const SILENT = new Date(Date.now() - 40 * 60 * 1000).toISOString(); // 静默 40 分钟

// —— 台账真实格式 asof：YYYY-MM-DD HH:MM + 自由文本，按 Asia/Tokyo 计 ——
const pad2 = (n) => String(n).padStart(2, "0");
function tokyoParts(d) {
  const t = new Date(d.getTime() + 9 * 60 * 60 * 1000); // 转东京墙钟时间
  return { y: t.getUTCFullYear(), mo: pad2(t.getUTCMonth() + 1),
    da: pad2(t.getUTCDate()), h: pad2(t.getUTCHours()),
    mi: pad2(t.getUTCMinutes()), s: pad2(t.getUTCSeconds()) };
}
function realAsof(date, withSeconds = false, suffix = " 任务 541 回报") {
  const p = tokyoParts(date);
  return `${p.y}-${p.mo}-${p.da} ${p.h}:${p.mi}${withSeconds ? ":" + p.s : ""}${suffix}`;
}
function isoPlus0900(date) {
  const p = tokyoParts(date);
  return `${p.y}-${p.mo}-${p.da}T${p.h}:${p.mi}:${p.s}+09:00`;
}
const HOUR = 60 * 60 * 1000;
const STALE_REAL = realAsof(new Date(Date.now() - 25 * HOUR)); // 真实格式，25 小时前
const FRESH_REAL = realAsof(new Date(Date.now() - 1 * HOUR)); // 真实格式，1 小时前
const STALE_ISO = new Date(Date.now() - 25 * HOUR).toISOString(); // ISO，25 小时前
const FRESH_ISO = new Date(Date.now() - 1 * HOUR).toISOString(); // ISO，1 小时前

function makeData(worker01Seen, tasks) {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: worker01Seen },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: tasks || [], messages: [], events: [], files: {},
  };
}

// 假中转：只认 JSON-RPC tools/call，记录每次调用；bus_create_task 返回
// 递增 id（failCreate 为真时返回 isError，模拟中转建任务失败）。
const busCalls = [];
const createdTaskIds = [];
let nextTaskId = 600;
let failCreate = false;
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
    if (name === "bus_create_task" && failCreate) {
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
        result: { isError: true, content: [{ text: "create failed" }] } }));
      return;
    }
    const result = name === "bus_create_task" ? { id: nextTaskId++ } : { ok: true };
    if (name === "bus_create_task") createdTaskIds.push(result.id);
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify(result) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData(worker01Seen, tasks) {
  fs.writeFileSync(dataFile, JSON.stringify(makeData(worker01Seen, tasks)));
}
function writeUsage(members) {
  fs.writeFileSync(path.join(tmp, "usage.json"),
    JSON.stringify({ members, alert_at_pct: 80, pause_at_pct: 95 }));
}
function usageMembers(overrides) {
  const base = [
    { name: "worker-01", week_pct: 45, asof: STALE_REAL, reset: "2026-12-07" },
    { name: "worker-02", week_pct: 45, asof: FRESH_REAL, reset: "2026-12-07" },
  ];
  return overrides ? base.map((m) => ({ ...m, ...(overrides[m.name] || {}) })) : base;
}
function writePause(paused) {
  fs.writeFileSync(path.join(tmp, "dispatch-pause.json"), JSON.stringify(
    paused ? [{ name: "worker-01", pausedAt: NOW, by: "总管" }] : []));
}
function clearAutoNudgeState() {
  fs.rmSync(path.join(tmp, "usage-auto-nudge.json"), { force: true });
}
function readAutoNudgeState() {
  try { return JSON.parse(fs.readFileSync(path.join(tmp, "usage-auto-nudge.json"), "utf8")); }
  catch { return null; }
}
function createCalls() {
  return busCalls.filter((c) => c.name === "bus_create_task");
}
function createdCount() {
  return createdTaskIds.length; // 只计建任务成功的调用，失败调用不计
}
async function audit() {
  const r = await fetch(BASE + "/api/audit?limit=100");
  return (await r.json()).audit;
}
function autoNudgeAudits(list) {
  return list.filter((a) => a.action === "usage.auto-nudge");
}

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
async function runAutoNudge(base) {
  const r = await fetch((base || BASE) + "/api/usage/auto-nudge/run", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
  });
  return { status: r.status, json: await r.json() };
}
async function waitReady(base) {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch((base || BASE) + "/api/templates");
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
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-auto-nudge.mjs");
  fs.copyFileSync(path.join(HERE, "..", SERVER_SRC), serverFile);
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

test("触发-真实格式：asof 为“YYYY-MM-DD HH:MM 任务 541 回报”且超 24 小时——真实建「用量自报」任务", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1, JSON.stringify(busCalls));
  const call = createCalls().at(-1);
  assert.equal(call.args.agent, "console");
  assert.equal(call.args.assignee, "worker-01");
  assert.equal(call.args.title, "用量自报");
  assert.match(call.args.body, /本周用量/);
  assert.match(call.args.body, /额外池/);
  assert.match(call.args.body, /重置时间/);
  // worker-02 的 asof 只有 1 小时，不应被催。
  assert.ok(!createCalls().slice(before).some((c) => c.args.assignee === "worker-02"));
  // 限流状态已持久化。
  const state = readAutoNudgeState();
  assert.ok(state && state.lastNudgedAt["worker-01"], JSON.stringify(state));
  assert.ok(Date.now() - Date.parse(state.lastNudgedAt["worker-01"]) < 60 * 1000);
});

test("不触发-真实格式：asof 为真实格式但只有 1 小时前——不建任务", async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: FRESH_REAL } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "未过期不得调 bus_create_task");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "fresh"),
    JSON.stringify(r.json));
});

test("触发-ISO：asof 为 ISO 格式且超 24 小时——仍能触发", async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: STALE_ISO } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
});

test("不触发-ISO：asof 为 ISO 格式但只有 1 小时前——不建任务", async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: FRESH_ISO } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "未过期不得调 bus_create_task");
});

test("触发-ISO 时区：asof 为带 +09:00 时区的 ISO 且超 24 小时——仍能触发", async () => {
  writeData(NOW);
  writeUsage(usageMembers({
    "worker-01": { asof: isoPlus0900(new Date(Date.now() - 25 * HOUR)) },
  }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
});

test("触发-真实格式带秒：asof 为“YYYY-MM-DD HH:MM:SS 任务 541 回报”且超 24 小时——仍能触发", async () => {
  writeData(NOW);
  writeUsage(usageMembers({
    "worker-01": { asof: realAsof(new Date(Date.now() - 25 * HOUR), true) },
  }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
});

test("边界-真实格式：asof 24 小时内不触发，超 24 小时触发", async () => {
  writeData(NOW);
  writePause(false);
  clearAutoNudgeState();
  // 取 24 小时减 2 分钟为“未超”，加 2 分钟为“已超”（留出分钟截断余量）。
  const within24h = realAsof(new Date(Date.now() - 24 * HOUR + 2 * 60 * 1000));
  writeUsage(usageMembers({ "worker-01": { asof: within24h }, "worker-02": { asof: FRESH_REAL } }));
  const before = createCalls().length;
  let r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before);
  const over24h = realAsof(new Date(Date.now() - 24 * HOUR - 2 * 60 * 1000));
  writeUsage(usageMembers({ "worker-01": { asof: over24h }, "worker-02": { asof: FRESH_REAL } }));
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
});

test("不触发-无法解析：asof 无日期时间——记 no-asof，不建任务", async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: "尚未回报" } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "解析不到不得调 bus_create_task");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "no-asof"),
    JSON.stringify(r.json));
});

test("限流-真实格式：24 小时内已催过不重复催，超 24 小时后可再催", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  let r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  // 立刻再跑一次：限流，不建任务。
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1, "24 小时内不得重复催报");
  // 把上次催报时间改到 25 小时前：可再催。
  const state = readAutoNudgeState();
  state.lastNudgedAt["worker-01"] = new Date(Date.now() - 25 * HOUR).toISOString();
  fs.writeFileSync(path.join(tmp, "usage-auto-nudge.json"), JSON.stringify(state, null, 2));
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 2);
});

test("去重：已有未完成自报任务不重复催，已完成的不挡", async () => {
  writeData(NOW, [{ id: 900, title: "用量自报", assignee: "worker-01",
    status: "queued", createdAt: NOW, updatedAt: NOW }]);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  let r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "已有未完成自报任务不得重复催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "pending-task"),
    JSON.stringify(r.json));
  // 该任务完成后：不再挡路，可催。
  writeData(NOW, [{ id: 900, title: "用量自报", assignee: "worker-01",
    status: "done", createdAt: NOW, updatedAt: NOW }]);
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
});

test("守门-停派：停派成员过期也不催", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(true);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "停派成员不得催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "paused"),
    JSON.stringify(r.json));
  writePause(false);
});

test("守门-离线：lastSeen 超 30 分钟过期也不催", async () => {
  writeData(SILENT);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "离线成员不得催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "silent"),
    JSON.stringify(r.json));
  writeData(NOW);
});

test("审计：自动催报成功记一条 usage.auto-nudge", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const beforeAudit = autoNudgeAudits(await audit()).length;
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  const taskId = createCalls().at(-1) && r.json.results.find((x) => x.nudged)?.taskId;
  assert.equal(typeof taskId, "number");
  assert.equal(createCalls().length, before + 1);
  const hits = autoNudgeAudits(await audit())
    .filter((a) => a.target === "member:worker-01");
  assert.equal(hits.length, beforeAudit + 1, JSON.stringify(await audit()));
  assert.equal(hits[0].actor, "系统");
  assert.match(hits[0].detail, new RegExp(`用量自报任务 #${taskId} 给 worker-01`));
  assert.match(hits[0].detail, /已超 24 小时/);
});

test("无 80% 门：本周用量 95% 且过期仍催报", async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-02": { week_pct: 95, asof: STALE_REAL } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  // worker-01（45%，过期）与 worker-02（95%，过期）都应被催。
  assert.equal(r.json.nudged, 2, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 2);
  assert.ok(createCalls().slice(before).some((c) => c.args.assignee === "worker-02"),
    "95% 用量不得挡住自动催报");
});

test("失败重试：中转建任务失败不记审计、不记限流，下轮再试能成功", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const beforeAudit = autoNudgeAudits(await audit()).length;
  const before = createdCount();
  failCreate = true;
  try {
    const r = await runAutoNudge();
    assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
    assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "create-failed"),
      JSON.stringify(r.json));
  } finally {
    failCreate = false;
  }
  assert.equal(createdCount(), before, "失败调用不计入成功建任务");
  assert.equal(autoNudgeAudits(await audit()).length, beforeAudit, "失败不得记成功审计");
  assert.equal(readAutoNudgeState(), null, "失败不得记上次催报时间");
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createdCount(), before + 1);
});

test("定时器：4 分钟节拍（环境变量加速）自动触发，无需手动跑", async () => {
  const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-tick-"));
  const port2 = await pickFreePort(21000); // 撞车即重选（任务 #740）。
  const base2 = `http://127.0.0.1:${port2}`;
  const dataFile2 = path.join(tmp2, "ghostbus-data.json");
  fs.writeFileSync(dataFile2, JSON.stringify(makeData(NOW)));
  fs.writeFileSync(path.join(tmp2, "usage.json"),
    JSON.stringify({ members: usageMembers(), alert_at_pct: 80, pause_at_pct: 95 }));
  fs.writeFileSync(path.join(tmp2, "dispatch-pause.json"), "[]");
  fs.writeFileSync(path.join(tmp2, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp2, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp2, "ws"));
  const serverFile2 = path.join(tmp2, "server-auto-nudge.mjs");
  fs.copyFileSync(path.join(HERE, "..", SERVER_SRC), serverFile2);
  const child2 = spawn(process.execPath, [serverFile2], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile2,
      FLEET_CONSOLE_PORT: String(port2),
      FLEET_WS_ROOT: path.join(tmp2, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp2, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp2, "console-agent-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "800" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log2 = "";
  child2.stdout.on("data", (c) => { log2 += c; });
  child2.stderr.on("data", (c) => { log2 += c; });
  try {
    await waitReady(base2);
    const before = createCalls().length;
    // 只等节拍，不调 /run：3 秒内至少一次节拍应自动建任务。
    for (let i = 0; i < 30; i++) {
      if (createCalls().length > before) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(createCalls().length > before,
      "定时器节拍应自动建任务；log: " + log2);
    assert.ok(createCalls().slice(before).some((c) => c.args.assignee === "worker-01"
      && c.args.title === "用量自报"));
  } finally {
    child2.kill("SIGTERM");
    fs.rmSync(tmp2, { recursive: true, force: true });
  }
});

test("基线检出：同套检查跑 v63 基线——真实格式 asof 记 no-asof，过期也不建任务", async () => {
  const tmp3 = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-base-"));
  const port3 = await pickFreePort(21000); // 撞车即重选（任务 #740）。
  const base3 = `http://127.0.0.1:${port3}`;
  const dataFile3 = path.join(tmp3, "ghostbus-data.json");
  fs.writeFileSync(dataFile3, JSON.stringify(makeData(NOW)));
  fs.writeFileSync(path.join(tmp3, "usage.json"),
    JSON.stringify({ members: usageMembers(), alert_at_pct: 80, pause_at_pct: 95 }));
  fs.writeFileSync(path.join(tmp3, "dispatch-pause.json"), "[]");
  fs.writeFileSync(path.join(tmp3, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp3, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp3, "ws"));
  const serverFile3 = path.join(tmp3, "server-v63.mjs");
  fs.copyFileSync(path.join(HERE, "..", "server-v63.mjs"), serverFile3);
  const child3 = spawn(process.execPath, [serverFile3], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile3,
      FLEET_CONSOLE_PORT: String(port3),
      FLEET_WS_ROOT: path.join(tmp3, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp3, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp3, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log3 = "";
  child3.stdout.on("data", (c) => { log3 += c; });
  child3.stderr.on("data", (c) => { log3 += c; });
  try {
    await waitReady(base3);
    const before = createCalls().length;
    const r = await runAutoNudge(base3);
    assert.equal(r.status, 200, "基线有 /api/usage/auto-nudge/run 路由；log: " + log3);
    assert.equal(r.json.nudged, 0,
      "基线对真实格式 asof 应不触发（Date.parse 得 NaN）；log: " + log3);
    assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "no-asof"),
      JSON.stringify(r.json));
    assert.equal(createCalls().length, before, "基线过期也不应建任务");
  } finally {
    child3.kill("SIGTERM");
    fs.rmSync(tmp3, { recursive: true, force: true });
  }
});
});

// ---- framework section #60: test_console_usage_auto_nudge_exclude_coordinator.mjs RETIRED hist=server-v64.mjs ----
(RUN_RETIRED_1882 ? describe : describe.skip)("test_console_usage_auto_nudge_exclude_coordinator.mjs", async () => {
// test_console_usage_auto_nudge_exclude_coordinator.mjs — 用量过期自动催报排除总管行（任务 #600）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-auto-nudge-exclude-coordinator.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；bus_create_task
// 返回递增 id。默认用台账真实格式 asof（自由文本，
// 例：2026-12-06 04:05 任务 541 回报），覆盖：总管行 asof 超 24 小时不建
// 任务（中转成员表 role coordinator / 台账行 role“总管”/ 只凭名单 chovy
// 三种口径各一）、成员行超 24 小时仍触发、24 小时内已催过不重复、已有
// 未完成自报任务不重复、停派/离线成员不触发、总管行不记限流与审计；
// 同套检查跑 server-v64.mjs 基线应失败（基线仍催总管行，见末尾“基线检出”）。
// 运行：node --test tests/test_console_usage_auto_nudge_exclude_coordinator.mjs
// 跑基线对照：TEST_SERVER_SRC=server-v64.mjs node --test tests/test_console_usage_auto_nudge_exclude_coordinator.mjs
// （与 server-auto-nudge-exclude-coordinator.mjs / server-v64.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。
const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测服务端：默认修复版；TEST_SERVER_SRC 可改成 server-v64.mjs 跑基线对照。
const SERVER_SRC = process.env.TEST_SERVER_SRC || "server-auto-nudge-exclude-coordinator.mjs";
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const NOW = new Date().toISOString();
const SILENT = new Date(Date.now() - 40 * 60 * 1000).toISOString(); // 静默 40 分钟

// —— 台账真实格式 asof：YYYY-MM-DD HH:MM + 自由文本，按 Asia/Tokyo 计 ——
const pad2 = (n) => String(n).padStart(2, "0");
function tokyoParts(d) {
  const t = new Date(d.getTime() + 9 * 60 * 60 * 1000); // 转东京墙钟时间
  return { y: t.getUTCFullYear(), mo: pad2(t.getUTCMonth() + 1),
    da: pad2(t.getUTCDate()), h: pad2(t.getUTCHours()),
    mi: pad2(t.getUTCMinutes()), s: pad2(t.getUTCSeconds()) };
}
function realAsof(date, suffix = " 任务 541 回报") {
  const p = tokyoParts(date);
  return `${p.y}-${p.mo}-${p.da} ${p.h}:${p.mi}${suffix}`;
}
const HOUR = 60 * 60 * 1000;
const STALE_REAL = realAsof(new Date(Date.now() - 25 * HOUR)); // 真实格式，25 小时前
const FRESH_REAL = realAsof(new Date(Date.now() - 1 * HOUR)); // 真实格式，1 小时前

function makeData(worker01Seen, tasks, chovyRole) {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: chovyRole || "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: worker01Seen },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: tasks || [], messages: [], events: [], files: {},
  };
}

// 假中转：只认 JSON-RPC tools/call，记录每次调用；bus_create_task 返回递增 id。
const busCalls = [];
const createdTaskIds = [];
let nextTaskId = 600;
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
    const result = name === "bus_create_task" ? { id: nextTaskId++ } : { ok: true };
    if (name === "bus_create_task") createdTaskIds.push(result.id);
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify(result) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-excl-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData(worker01Seen, tasks, chovyRole) {
  fs.writeFileSync(dataFile, JSON.stringify(makeData(worker01Seen, tasks, chovyRole)));
}
function writeUsage(members) {
  fs.writeFileSync(path.join(tmp, "usage.json"),
    JSON.stringify({ members, alert_at_pct: 80, pause_at_pct: 95 }));
}
// 默认：总管行与 worker-01 行都过期（25 小时前），worker-02 行新鲜。
function usageMembers(overrides) {
  const base = [
    { name: "chovy", role: "coordinator", week_pct: 10, asof: STALE_REAL, reset: "2026-12-07" },
    { name: "worker-01", week_pct: 45, asof: STALE_REAL, reset: "2026-12-07" },
    { name: "worker-02", week_pct: 45, asof: FRESH_REAL, reset: "2026-12-07" },
  ];
  return overrides ? base.map((m) => ({ ...m, ...(overrides[m.name] || {}) })) : base;
}
function writePause(paused) {
  fs.writeFileSync(path.join(tmp, "dispatch-pause.json"), JSON.stringify(
    paused ? [{ name: "worker-01", pausedAt: NOW, by: "总管" }] : []));
}
function clearAutoNudgeState() {
  fs.rmSync(path.join(tmp, "usage-auto-nudge.json"), { force: true });
}
function readAutoNudgeState() {
  try { return JSON.parse(fs.readFileSync(path.join(tmp, "usage-auto-nudge.json"), "utf8")); }
  catch { return null; }
}
function createCalls() {
  return busCalls.filter((c) => c.name === "bus_create_task");
}
async function audit() {
  const r = await fetch(BASE + "/api/audit?limit=100");
  return (await r.json()).audit;
}
function autoNudgeAudits(list) {
  return list.filter((a) => a.action === "usage.auto-nudge");
}

async function runAutoNudge(base) {
  const r = await fetch((base || BASE) + "/api/usage/auto-nudge/run", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
  });
  return { status: r.status, json: await r.json() };
}
async function waitReady(base) {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch((base || BASE) + "/api/templates");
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
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-auto-nudge.mjs");
  fs.copyFileSync(path.join(HERE, "..", SERVER_SRC), serverFile);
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

test("不触发-总管行：中转成员表 role coordinator 且 asof 超 24 小时——不建任务，记 coordinator", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  // worker-01 过期应被催，总管行不得被催。
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1, JSON.stringify(busCalls));
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
  assert.ok(!createCalls().slice(before).some((c) => c.args.assignee === "chovy"),
    "总管行过期也不得调 bus_create_task");
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
});

test("不触发-总管行 role 总管：台账行 role 为“总管”——不建任务，记 coordinator", async () => {
  // 中转成员表里总管改记 worker 角色，隔离出台账行 role 的判定。
  writeData(NOW, undefined, "worker");
  writeUsage(usageMembers({ chovy: { role: "总管" } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
  assert.ok(!createCalls().slice(before).some((c) => c.args.assignee === "chovy"));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
});

test("不触发-总管行只凭名单：台账行无 role、中转成员表也无 coordinator——仍不建任务", async () => {
  // 两处 role 都认不出时，名单 chovy 兜底。
  writeData(NOW, undefined, "worker");
  writeUsage(usageMembers({ chovy: { role: undefined } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
  assert.ok(!createCalls().slice(before).some((c) => c.args.assignee === "chovy"));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
});

test("触发-成员行：总管行与成员行同过期——只催成员行", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  const call = createCalls().at(-1);
  assert.equal(call.args.agent, "console");
  assert.equal(call.args.assignee, "worker-01");
  assert.equal(call.args.title, "用量自报");
  assert.match(call.args.body, /本周用量/);
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.nudged === true),
    JSON.stringify(r.json));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
});

test("限流-成员行：24 小时内已催过不重复催，超 24 小时后可再催；总管行始终不催", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  let r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  // 立刻再跑一次：成员行限流，总管行记 coordinator。
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1, "24 小时内不得重复催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "cooldown"),
    JSON.stringify(r.json));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  // 把成员上次催报时间改到 25 小时前：成员可再催，总管仍不催。
  const state = readAutoNudgeState();
  state.lastNudgedAt["worker-01"] = new Date(Date.now() - 25 * HOUR).toISOString();
  fs.writeFileSync(path.join(tmp, "usage-auto-nudge.json"), JSON.stringify(state, null, 2));
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 2);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
});

test("去重-成员行：已有未完成自报任务不重复催；总管行记 coordinator 而非 pending-task", async () => {
  writeData(NOW, [{ id: 900, title: "用量自报", assignee: "worker-01",
    status: "queued", createdAt: NOW, updatedAt: NOW }]);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  let r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "已有未完成自报任务不得重复催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "pending-task"),
    JSON.stringify(r.json));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  // 该任务完成后：成员不再挡路，可催；总管仍不催。
  writeData(NOW, [{ id: 900, title: "用量自报", assignee: "worker-01",
    status: "done", createdAt: NOW, updatedAt: NOW }]);
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
});

test("守门-停派：停派成员过期也不催；总管行记 coordinator", async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(true);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "停派成员不得催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "paused"),
    JSON.stringify(r.json));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  writePause(false);
});

test("守门-离线：lastSeen 超 30 分钟过期也不催；总管行记 coordinator", async () => {
  writeData(SILENT);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "离线成员不得催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "silent"),
    JSON.stringify(r.json));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  writeData(NOW);
});

test("无副作用-总管行：只有总管行过期——不建任务、不记限流、不记审计", async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: FRESH_REAL } }));
  writePause(false);
  clearAutoNudgeState();
  const beforeAudit = autoNudgeAudits(await audit()).length;
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "只有总管行过期也不得建任务");
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  assert.equal(readAutoNudgeState(), null, "总管行不得记上次催报时间");
  assert.equal(autoNudgeAudits(await audit()).length, beforeAudit, "总管行不得记成功审计");
});

test("基线检出：同套检查跑 server-v64.mjs 基线——总管行过期仍被催", async () => {
  const tmp3 = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-excl-base-"));
  const port3 = await pickFreePort(21000); // 撞车即重选（任务 #740）。
  const base3 = `http://127.0.0.1:${port3}`;
  const dataFile3 = path.join(tmp3, "ghostbus-data.json");
  fs.writeFileSync(dataFile3, JSON.stringify(makeData(NOW)));
  fs.writeFileSync(path.join(tmp3, "usage.json"),
    JSON.stringify({ members: usageMembers(), alert_at_pct: 80, pause_at_pct: 95 }));
  fs.writeFileSync(path.join(tmp3, "dispatch-pause.json"), "[]");
  fs.writeFileSync(path.join(tmp3, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp3, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp3, "ws"));
  const serverFile3 = path.join(tmp3, "server-v64.mjs");
  fs.copyFileSync(path.join(HERE, "..", "server-v64.mjs"), serverFile3);
  const child3 = spawn(process.execPath, [serverFile3], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile3,
      FLEET_CONSOLE_PORT: String(port3),
      FLEET_WS_ROOT: path.join(tmp3, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp3, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp3, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log3 = "";
  child3.stdout.on("data", (c) => { log3 += c; });
  child3.stderr.on("data", (c) => { log3 += c; });
  try {
    await waitReady(base3);
    const before = createCalls().length;
    const r = await runAutoNudge(base3);
    assert.equal(r.status, 200, "基线有 /api/usage/auto-nudge/run 路由；log: " + log3);
    // 基线会催总管行与成员行：共 2 个。
    assert.equal(r.json.nudged, 2,
      "基线对总管行应仍触发（无排除）；log: " + log3);
    assert.ok(createCalls().slice(before).some((c) => c.args.assignee === "chovy"),
      "基线应为总管行建任务；" + JSON.stringify(r.json));
    assert.equal(createCalls().length, before + 2, "基线过期应建两个任务");
  } finally {
    child3.kill("SIGTERM");
    fs.rmSync(tmp3, { recursive: true, force: true });
  }
});
});
