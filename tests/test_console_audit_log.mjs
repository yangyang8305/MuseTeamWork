// test_console_audit_log.mjs — 控制台操作审计日志单体测试（任务 #251）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-audit-log.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；audit.json
// 先不存在，后续由各操作逐步写入。
// 运行：node --test tests/test_console_audit_log.mjs
// （server-audit-log.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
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
const WRITE_TOKEN = "fake-write-token-1049"; // #1049 #808 写接口鉴权夹具令牌（非真实令牌）

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-audit-log-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function makeData() {
  return {
    seq: 9,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: [
      { id: 7, title: "待评审任务一", assignee: "worker-01", claimedBy: "worker-01",
        status: "done", createdAt: "2026-11-30T08:00:00.000Z",
        updatedAt: "2026-11-30T08:30:00.000Z" },
      { id: 8, title: "待评审任务二", assignee: "worker-01", claimedBy: "worker-01",
        status: "done", createdAt: "2026-11-30T07:00:00.000Z",
        updatedAt: "2026-11-30T07:30:00.000Z" },
      { id: 9, title: "进行中任务", assignee: "worker-01", claimedBy: "worker-01",
        status: "claimed", createdAt: "2026-11-30T09:00:00.000Z",
        updatedAt: "2026-11-30T09:05:00.000Z" },
    ],
    messages: [],
    events: [],
    files: {},
  };
}

// 假中转：只认 JSON-RPC tools/call。bus_create_task 返回新建任务 id 99，
// 其余调用返回 ok；临时目录出现 bus-fail 标志文件时一律返回 isError
// （模拟中转失败，派发/评审应回 502 且不记审计）。
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    res.writeHead(200, { "Content-Type": "application/json" });
    if (fs.existsSync(path.join(tmp, "bus-fail"))) {
      return res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
        result: { isError: true, content: [{ text: "boom" }] } }));
    }
    // #1049：现行服务端派发预检走 readDataLive，可能调 bus_agents/
    // bus_list_tasks/bus_sync 取实时成员与任务，假中转须按夹具数据应答，
    // 否则成员被判不存在、模板派发 400（连带最新在前用例失败）。
    const payload = name === "bus_create_task"
      ? { id: 99, task: { id: 99 } }
      : name === "bus_agents" ? { agents: makeData().agents }
      : name === "bus_list_tasks" ? { tasks: makeData().tasks }
      : name === "bus_sync" ? { headSeq: 9, events: [] }
      : { ok: true };
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify(payload) }] } }));
  });
});

let child = null;
let childLog = "";

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json", "x-console-token": WRITE_TOKEN },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
async function audit() {
  const r = await req("GET", "/api/audit");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(Array.isArray(r.json.audit), JSON.stringify(r.json));
  return r.json.audit;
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
  fs.writeFileSync(path.join(tmp, "usage.json"), JSON.stringify({ members: [], alert_at_pct: 80 }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  // #1049：#808 写鉴权只存令牌 SHA-256 摘要，夹具按同口径写摘要文件。
  fs.writeFileSync(path.join(tmp, "console-write-token.sha256"),
    crypto.createHash("sha256").update(WRITE_TOKEN, "utf8").digest("hex"));
  fs.mkdirSync(path.join(tmp, "ws"));
  fs.writeFileSync(path.join(tmp, "templates.json"), JSON.stringify([
    { id: 1, name: "t1", title: "模板标题一", body: "模板正文一",
      createdAt: "2026-11-30T00:00:00.000Z" },
    { id: 2, name: "t2", title: "模板标题二", body: "模板正文二",
      createdAt: "2026-11-30T00:00:00.000Z" },
  ]));
  // 注意：这里故意不写 audit.json，覆盖“文件不存在视为空数组”情形。
  const serverFile = path.join(tmp, "server-audit-log.mjs");
  // #1049：现行服务端有相对导入（如 ./server-usage-nudge-writeback.mjs），
  // 只拷单文件到 tmp 会 ERR_MODULE_NOT_FOUND 起不来；连同同目录相对导入一起拷。
  const serverSrc = [path.join(HERE, "..", "server-audit-log.mjs"),
    path.join(HERE, "..", "console", "server.mjs"),
    path.join(HERE, "..", "server.mjs")].find((p) => fs.existsSync(p));
  fs.copyFileSync(serverSrc, serverFile);
  const serverText = fs.readFileSync(serverSrc, "utf8");
  for (const mm of serverText.matchAll(/from\s+"\.\/([^"]+)"/g)) {
    const sibling = path.join(path.dirname(serverSrc), mm[1]);
    if (fs.existsSync(sibling)) fs.copyFileSync(sibling, path.join(tmp, mm[1]));
  }
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_CONSOLE_HOST: "127.0.0.1", // #1049 服务端 #786 默认绑组网 IP，测试须绑回环
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      CONSOLE_WRITE_TOKEN_FILE: path.join(tmp, "console-write-token.sha256"),
      CONSOLE_RATE_LIMIT_MAX: "1000" }, // #904 限速默认 10/分钟，审计用例写请求多于上限，测试覆盖抬高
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

test("audit.json 不存在时 GET /api/audit 返回空数组", async () => {
  assert.ok(!fs.existsSync(path.join(tmp, "audit.json")));
  const list = await audit();
  assert.deepEqual(list, []);
});

test("模板派发成功记一条：action/target/detail/actor 齐全", async () => {
  const beforeList = await audit();
  const r = await req("POST", "/api/templates/1/dispatch",
    { agent: "worker-01", by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.taskId, 99);
  const list = await audit();
  assert.equal(list.length, beforeList.length + 1, JSON.stringify(list));
  const e = list[0]; // 最新在前，刚记的在最前
  assert.equal(e.action, "template.dispatch");
  assert.equal(e.target, "template:1");
  assert.ok(e.detail.includes("#99"), JSON.stringify(e));
  assert.ok(e.detail.includes("worker-01"), JSON.stringify(e));
  assert.equal(e.actor, "chovy");
  assert.equal(typeof e.at, "string");
  // 磁盘上的 audit.json 与接口一致
  const onDisk = JSON.parse(fs.readFileSync(path.join(tmp, "audit.json"), "utf8"));
  assert.equal(onDisk.length, list.length);
  assert.equal(onDisk[onDisk.length - 1].action, "template.dispatch");
});

test("评审过审记一条：review.approved，actor 取 by", async () => {
  const beforeList = await audit();
  const r = await req("POST", "/api/review",
    { id: 7, decision: "approved", by: "YY" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const list = await audit();
  assert.equal(list.length, beforeList.length + 1, JSON.stringify(list));
  assert.equal(list[0].action, "review.approved");
  assert.equal(list[0].target, "task:7");
  assert.equal(list[0].actor, "YY");
  assert.equal(typeof list[0].at, "string");
});

test("评审驳回记一条：review.rejected，detail 含驳回原因", async () => {
  const beforeList = await audit();
  const r = await req("POST", "/api/review",
    { id: 8, decision: "rejected", by: "chovy", note: "质量不达标" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const list = await audit();
  assert.equal(list.length, beforeList.length + 1, JSON.stringify(list));
  assert.equal(list[0].action, "review.rejected");
  assert.equal(list[0].target, "task:8");
  assert.equal(list[0].actor, "chovy");
  assert.ok(list[0].detail.includes("质量不达标"), JSON.stringify(list[0]));
});

test("静默新建记一条：silence.create，target 为 kind", async () => {
  const beforeList = await audit();
  const r = await req("POST", "/api/alerts/silence",
    { kind: "member-silent", hours: 2, agent: "worker-01", by: "总管甲" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const list = await audit();
  assert.equal(list.length, beforeList.length + 1, JSON.stringify(list));
  assert.equal(list[0].action, "silence.create");
  assert.equal(list[0].target, "silence:member-silent");
  assert.equal(list[0].actor, "总管甲");
  assert.ok(list[0].detail.includes("worker-01"), JSON.stringify(list[0]));
});

test("静默删除记一条：silence.delete，actor 取查询参数 by", async () => {
  const beforeList = await audit();
  const r = await req("DELETE",
    "/api/alerts/silence?kind=member-silent&agent=worker-01&by=chovy");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const list = await audit();
  assert.equal(list.length, beforeList.length + 1, JSON.stringify(list));
  assert.equal(list[0].action, "silence.delete");
  assert.equal(list[0].target, "silence:member-silent");
  assert.equal(list[0].actor, "chovy");
});

test("最新在前：多次操作后第一条是最后一次操作", async () => {
  const list = await audit();
  assert.ok(list.length >= 5, JSON.stringify(list.map((e) => e.action)));
  assert.equal(list[0].action, "silence.delete");
  assert.equal(list[1].action, "silence.create");
  assert.equal(list[2].action, "review.rejected");
  assert.equal(list[3].action, "review.approved");
  assert.equal(list[4].action, "template.dispatch");
  for (let i = 1; i < list.length; i++)
    assert.ok(list[i - 1].at >= list[i].at, "at 应为倒序");
});

test("失败操作不记：400/404 的派发、评审、静默建/删都不产生审计", async () => {
  const beforeList = await audit();
  const badDispatchAgent = await req("POST", "/api/templates/1/dispatch",
    { agent: "ghost", by: "chovy" });
  assert.equal(badDispatchAgent.status, 400, JSON.stringify(badDispatchAgent.json));
  const badDispatchNoAgent = await req("POST", "/api/templates/1/dispatch",
    { by: "chovy" });
  assert.equal(badDispatchNoAgent.status, 400, JSON.stringify(badDispatchNoAgent.json));
  const badDispatchNoTpl = await req("POST", "/api/templates/999/dispatch",
    { agent: "worker-01", by: "chovy" });
  assert.equal(badDispatchNoTpl.status, 404, JSON.stringify(badDispatchNoTpl.json));
  const badReviewNotDone = await req("POST", "/api/review",
    { id: 9, decision: "approved", by: "YY" });
  assert.equal(badReviewNotDone.status, 400, JSON.stringify(badReviewNotDone.json));
  const badReviewNoNote = await req("POST", "/api/review",
    { id: 7, decision: "rejected", by: "YY", note: "" });
  assert.equal(badReviewNoNote.status, 400, JSON.stringify(badReviewNoNote.json));
  const badSilenceKind = await req("POST", "/api/alerts/silence",
    { kind: "  ", hours: 2, by: "chovy" });
  assert.equal(badSilenceKind.status, 400, JSON.stringify(badSilenceKind.json));
  const badSilenceHours = await req("POST", "/api/alerts/silence",
    { kind: "member-silent", hours: 0, by: "chovy" });
  assert.equal(badSilenceHours.status, 400, JSON.stringify(badSilenceHours.json));
  const badDelete = await req("DELETE", "/api/alerts/silence?kind=no-such-kind");
  assert.equal(badDelete.status, 404, JSON.stringify(badDelete.json));
  const afterList = await audit();
  assert.equal(afterList.length, beforeList.length,
    `失败操作不应记审计：${beforeList.length} -> ${afterList.length}`);
});

test("中转失败不记：派发 502 与评审写回 502 都不产生审计", async () => {
  const beforeList = await audit();
  fs.writeFileSync(path.join(tmp, "bus-fail"), "1");
  try {
    const d = await req("POST", "/api/templates/1/dispatch",
      { agent: "worker-01", by: "chovy" });
    assert.equal(d.status, 502, JSON.stringify(d.json));
    const rv = await req("POST", "/api/review",
      { id: 7, decision: "approved", by: "YY" });
    assert.equal(rv.status, 502, JSON.stringify(rv.json));
  } finally {
    fs.rmSync(path.join(tmp, "bus-fail"), { force: true });
  }
  const afterList = await audit();
  assert.equal(afterList.length, beforeList.length,
    `502 失败不应记审计：${beforeList.length} -> ${afterList.length}`);
});

test("缺 by 字段时 actor 默认“总管”：派发、静默建、静默删", async () => {
  const n0 = (await audit()).length;
  const d = await req("POST", "/api/templates/2/dispatch", { agent: "worker-02" });
  assert.equal(d.status, 200, JSON.stringify(d.json));
  let list = await audit();
  assert.equal(list.length, n0 + 1, JSON.stringify(list));
  assert.equal(list[0].action, "template.dispatch");
  assert.equal(list[0].actor, "总管");
  const s = await req("POST", "/api/alerts/silence",
    { kind: "usage-line", hours: 1 });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  list = await audit();
  assert.equal(list.length, n0 + 2, JSON.stringify(list));
  assert.equal(list[0].action, "silence.create");
  assert.equal(list[0].actor, "总管");
  const del = await req("DELETE", "/api/alerts/silence?kind=usage-line");
  assert.equal(del.status, 200, JSON.stringify(del.json));
  list = await audit();
  assert.equal(list.length, n0 + 3, JSON.stringify(list));
  assert.equal(list[0].action, "silence.delete");
  assert.equal(list[0].actor, "总管");
  // 空白 by 也按缺失处理
  const d2 = await req("POST", "/api/templates/2/dispatch",
    { agent: "worker-02", by: "   " });
  assert.equal(d2.status, 200, JSON.stringify(d2.json));
  list = await audit();
  assert.equal(list[0].actor, "总管");
});

test("默认 100 条与 limit 参数：105 条里只返回最新 100 条", async () => {
  const seeded = [];
  for (let i = 0; i < 105; i++) {
    seeded.push({ at: new Date(Date.parse("2026-11-30T00:00:00.000Z") + i * 1000).toISOString(),
      actor: "总管", action: `seed-${i}`, target: `t:${i}`, detail: "" });
  }
  fs.writeFileSync(path.join(tmp, "audit.json"), JSON.stringify(seeded, null, 2));
  const all = await audit();
  assert.equal(all.length, 100, JSON.stringify(all.length));
  assert.equal(all[0].action, "seed-104");
  assert.equal(all[99].action, "seed-5");
  const limited = await req("GET", "/api/audit?limit=2");
  assert.equal(limited.status, 200, JSON.stringify(limited.json));
  assert.equal(limited.json.audit.length, 2);
  assert.equal(limited.json.audit[0].action, "seed-104");
  assert.equal(limited.json.audit[1].action, "seed-103");
});
