/**
 * test_console_review_writeback.mjs — #235 评审写回中转（控制台侧）验收测试。
 *
 * 对一个假中转（本地 HTTP，仿 MCP tools/call）跑真实 server-review.mjs，
 * 用合成的 ghostbus-data.json（含已完成任务 #901，带一条中转 comments，
 * 与排队任务 #902），断言：
 *   1）POST /api/review 过审 → 200，中转收到 bus_comment_task（第一行
 *      “评审：过审”，第二行评审人+时间），reviews.json 写了 approved；
 *   2）驳回无原因 → 400，且中转无写回、reviews.json 不变；
 *   3）驳回带原因 → 200，留言第一行“评审：驳回”且带“原因：…”行，
 *      reviews.json 变 rejected 且 history 留下过审记录；
 *   4）中转写回失败 → 502，reviews.json 不变，且响应里不含令牌/密钥值；
 *   5）GET /api/task?id=901 返回里带上该任务的中转 comments；
 *   6）启动后 console 号向中转发了 bus_heartbeat。
 *
 * 用法：与 server-review.mjs 放在同一目录，node test_console_review_writeback.mjs
 * 全部断言通过 exit 0，否则 exit 1。令牌/密钥只用测试假值，跑完删 reviews.json。
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PORT = 8396;
const DIR = path.dirname(fileURLToPath(import.meta.url));
const REVIEWS_FILE = path.join(DIR, "reviews.json");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ghostbus-console-review-test-"));
const wsRoot = path.join(tmp, "ws");
fs.mkdirSync(wsRoot, { recursive: true });

// ---- 假中转：只认 POST /mcp，记下每一次 tools/call ----
const fake = { calls: [], failComment: false };
const fakeBus = http.createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/mcp") {
    res.writeHead(404); return res.end('{"error":"no route"}');
  }
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let msg = {};
    try { msg = JSON.parse(body || "{}"); } catch {}
    const tool = msg?.params?.name;
    const args = msg?.params?.arguments || {};
    fake.calls.push({ tool, args,
      keyHeader: req.headers["x-bus-key"], tokenHeader: req.headers["x-agent-token"] });
    const ok = (payload) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id ?? 1,
        result: { content: [{ type: "text", text: JSON.stringify(payload) }] } }));
    };
    const fail = (text) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id ?? 1,
        result: { content: [{ type: "text", text }], isError: true } }));
    };
    if (tool === "bus_heartbeat") return ok({ agents: [{ name: "console", online: true }] });
    if (tool === "bus_comment_task") {
      if (fake.failComment) return fail("Error: bus down");
      return ok({ id: args.id, by: args.agent, body: args.body, at: new Date().toISOString() });
    }
    return fail(`Error: unknown tool ${tool}`);
  });
});
await new Promise((r) => fakeBus.listen(0, "127.0.0.1", r));
const fakePort = fakeBus.address().port;

// ---- 合成数据与假密钥（带换行/空格，验 trim） ----
const data = {
  seq: 100,
  workspace: null,
  agents: [
    { name: "worker-01", role: "worker", joinedAt: "2026-11-30T00:00:00.000Z", lastSeenAt: new Date().toISOString() },
    { name: "worker-old", role: "worker", joinedAt: "2026-11-30T00:00:00.000Z", lastSeenAt: new Date().toISOString(), archived: true, archivedAt: new Date().toISOString() },
  ],
  tasks: [
    { id: 901, title: "待评审任务", assignee: "worker-old", claimedBy: "worker-old",
      status: "done", createdAt: "2026-11-30T01:00:00.000Z", updatedAt: "2026-11-30T02:00:00.000Z", result: "done ok",
      comments: [{ by: "chovy", body: "评审：过审\n总管 2026-12-01T00:00:00.000Z", at: "2026-12-01T00:00:00.000Z" }] },
    { id: 902, title: "排队任务", assignee: "worker-01", claimedBy: null,
      status: "queued", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), result: "" },
  ],
  messages: [],
  events: [],
  files: {},
};
const dataFile = path.join(tmp, "ghostbus-data.json");
fs.writeFileSync(dataFile, JSON.stringify(data, null, 2));
const keyFile = path.join(tmp, "relay-key.txt");
const tokenFile = path.join(tmp, "console-agent-token.txt");
fs.writeFileSync(keyFile, "test-relay-key\n");
fs.writeFileSync(tokenFile, "  test-console-token  \n");

try { fs.unlinkSync(REVIEWS_FILE); } catch {}
process.env.GHOSTBUS_DATA = dataFile;
process.env.FLEET_WS_ROOT = wsRoot;
process.env.FLEET_CONSOLE_PORT = String(PORT);
process.env.GHOSTBUS_MCP_URL = `http://127.0.0.1:${fakePort}/mcp`;
process.env.RELAY_KEY_FILE = keyFile;
process.env.CONSOLE_AGENT_TOKEN_FILE = tokenFile;

// ---- 起真实 server ----
await import(pathToFileURL(path.resolve("server-review.mjs")).href);

const base = `http://127.0.0.1:${PORT}`;
async function waitUp() {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`${base}/api/state`); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not come up");
}
async function postReview(input) {
  const r = await fetch(`${base}/api/review`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, text, json };
}
function readReviewsRaw() {
  try { return fs.readFileSync(REVIEWS_FILE, "utf8"); } catch { return null; }
}
function comments() {
  return fake.calls.filter((c) => c.tool === "bus_comment_task");
}
async function waitHeartbeat() {
  for (let i = 0; i < 50; i++) {
    if (fake.calls.some((c) => c.tool === "bus_heartbeat")) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

let passed = 0;
let failed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL: ${name} — ${e.message}`);
  }
}

await waitUp();

const r1 = await postReview({ id: 901, decision: "approved" });
check("1a) 过审 POST /api/review 返回 200", () => {
  assert.equal(r1.status, 200);
  assert.equal(r1.json.status, "approved");
});
check("1b) 中转收到 bus_comment_task：console 号、id 901、第一行“评审：过审”、第二行评审人+时间", () => {
  assert.equal(comments().length, 1);
  const c = comments()[0];
  assert.equal(c.args.agent, "console");
  assert.equal(c.args.id, 901);
  assert.equal(c.args.token, "test-console-token");
  const lines = c.args.body.split("\n");
  assert.equal(lines[0], "评审：过审");
  assert.match(lines[1], /^总管 \d{4}-\d{2}-\d{2}T/);
  assert.equal(c.keyHeader, "test-relay-key");
  assert.equal(c.tokenHeader, "test-console-token");
});
check("1c) reviews.json 写了 approved", () => {
  const r = JSON.parse(readReviewsRaw());
  assert.equal(r["901"].status, "approved");
});

const before2 = readReviewsRaw();
const nComments2 = comments().length;
const r2 = await postReview({ id: 901, decision: "rejected" });
check("2a) 驳回无原因返回 400", () => { assert.equal(r2.status, 400); });
check("2b) 驳回无原因时中转无写回、reviews.json 不变", () => {
  assert.equal(comments().length, nComments2);
  assert.equal(readReviewsRaw(), before2);
});

const r3 = await postReview({ id: 901, decision: "rejected", note: "数据不对" });
check("3a) 驳回带原因返回 200，留言带“原因：数据不对”", () => {
  assert.equal(r3.status, 200);
  const c = comments()[comments().length - 1];
  const lines = c.args.body.split("\n");
  assert.equal(lines[0], "评审：驳回");
  assert.ok(lines.some((l) => l === "原因：数据不对"));
});
check("3b) reviews.json 变 rejected，history 留下过审记录", () => {
  const r = JSON.parse(readReviewsRaw());
  assert.equal(r["901"].status, "rejected");
  assert.equal(r["901"].note, "数据不对");
  assert.equal(r["901"].history.length, 1);
  assert.equal(r["901"].history[0].status, "approved");
});

fake.failComment = true;
const before4 = readReviewsRaw();
const r4 = await postReview({ id: 901, decision: "approved" });
fake.failComment = false;
check("4a) 中转写回失败时返回 502", () => { assert.equal(r4.status, 502); });
check("4b) 502 时 reviews.json 不变，且响应里不含令牌/密钥值", () => {
  assert.equal(readReviewsRaw(), before4);
  assert.ok(!r4.text.includes("test-relay-key"));
  assert.ok(!r4.text.includes("test-console-token"));
});

const task901 = await (await fetch(`${base}/api/task?id=901`)).json();
check("5) /api/task?id=901 返回里带上中转 comments", () => {
  assert.equal(task901.id, 901);
  assert.equal(task901.status, "done");
  assert.ok(Array.isArray(task901.comments));
  assert.equal(task901.comments.length, 1);
  assert.equal(task901.comments[0].by, "chovy");
  assert.ok(task901.comments[0].body.startsWith("评审：过审"));
});

const hb = await waitHeartbeat();
check("6) 启动后 console 号向中转发了 bus_heartbeat", () => {
  assert.ok(hb);
  const h = fake.calls.find((c) => c.tool === "bus_heartbeat");
  assert.equal(h.args.agent, "console");
});

console.log(`\n${passed} passed, ${failed} failed`);
fakeBus.close();
try { fs.unlinkSync(REVIEWS_FILE); } catch {}
process.exit(failed ? 1 : 0);
