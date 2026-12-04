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
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
