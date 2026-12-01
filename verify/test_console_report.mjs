// test_console_report.mjs — 控制台导出报表单体测试（任务 #263）。
// 用假中转数据（内存假数据文件 + 假 usage.json）跑真实 server-report.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 路由为 GET /api/report?week=YYYY-Www&format=json|csv（week 缺省本周，
// format 缺省 json；非法 week 或 format 回 400）。
// JSON 含全量任务数（与 /api/state 的 counts 一致）与本周统计；CSV 为用量行
// （表头 + 每成员一行，与 usage.json 数据一致）。
// 统计口径（与服务端注释一致）：完成数按任务完成时间（done 的 updatedAt）
// 落在本周计，归属 claimedBy（无则 assignee）；平均领取耗时 = 领取时间 -
// 创建时间，只计领取时间（task.claim 事件）落在本周且有两端时间戳的任务；
// 平均完成耗时 = 完成时间 - 领取时间，只计本周完成且有领取时间戳的任务；
// 失败 = 本周取消的任务数（按 updatedAt 落在本周计）；改派数 = 任务
// comments 里以“改派”开头的留言条数，按留言时间落在本周计，归属原任务
// 的 assignee。假数据以 2026-W49（周一 2026-11-30 至周一 2026-12-07）为准。
// 运行：node --test tests/test_console_report.mjs
// （server-report.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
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
const NOW = new Date().toISOString();
const WEEK = "2026-W49"; // 周一 2026-11-30 至周一 2026-12-07

// 假中转数据：7 个任务，覆盖本周完成、上周完成、本周取消、排队、领取中，
// 以及一条本周改派留言与一条上周改派留言（上周那条不应计入本周）。
const DATA = {
  seq: 10,
  agents: [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
  ],
  tasks: [
    { id: 1, title: "任务一", assignee: "worker-01", claimedBy: "worker-01", status: "done",
      createdAt: "2026-11-30T00:00:00.000Z", updatedAt: "2026-11-30T03:00:00.000Z",
      comments: [{ by: "chovy", body: "改派：旧留言", at: "2026-11-29T10:00:00.000Z" }] },
    { id: 2, title: "任务二", assignee: "worker-01", claimedBy: "worker-01", status: "done",
      createdAt: "2026-11-30T02:00:00.000Z", updatedAt: "2026-11-30T04:30:00.000Z" },
    { id: 3, title: "任务三", assignee: "worker-02", claimedBy: "worker-02", status: "done",
      createdAt: "2026-11-29T10:00:00.000Z", updatedAt: "2026-12-01T09:00:00.000Z" },
    { id: 4, title: "任务四", assignee: "worker-02", claimedBy: "worker-02", status: "cancelled",
      createdAt: "2026-11-30T05:00:00.000Z", updatedAt: "2026-12-02T00:00:00.000Z",
      comments: [{ by: "chovy", body: "改派：人手不足\n总管 2026-12-02T00:00:00.000Z\n原指派 worker-02，改派给 worker-01", at: "2026-12-02T00:00:00.000Z" }] },
    { id: 5, title: "任务五", assignee: "worker-01", status: "queued",
      createdAt: "2026-12-03T00:00:00.000Z", updatedAt: "2026-12-03T00:00:00.000Z" },
    { id: 6, title: "任务六", assignee: "worker-01", claimedBy: "worker-01", status: "claimed",
      createdAt: "2026-11-30T06:00:00.000Z", updatedAt: "2026-11-30T06:10:00.000Z" },
    { id: 7, title: "任务七", assignee: "worker-01", claimedBy: "worker-01", status: "done",
      createdAt: "2026-11-28T10:00:00.000Z", updatedAt: "2026-11-29T12:00:00.000Z" },
  ],
  messages: [],
  events: [
    { seq: 1, at: "2026-11-30T01:00:00.000Z", actor: "worker-01", type: "task.claim", summary: "task #1 claimed by worker-01" },
    { seq: 2, at: "2026-11-30T02:30:00.000Z", actor: "worker-01", type: "task.claim", summary: "task #2 claimed by worker-01" },
    { seq: 3, at: "2026-11-29T11:00:00.000Z", actor: "worker-02", type: "task.claim", summary: "task #3 claimed by worker-02" },
    { seq: 4, at: "2026-11-30T06:10:00.000Z", actor: "worker-01", type: "task.claim", summary: "task #6 claimed by worker-01" },
    { seq: 5, at: "2026-11-28T11:00:00.000Z", actor: "worker-01", type: "task.claim", summary: "task #7 claimed by worker-01" },
  ],
  files: {},
};

// 假 usage.json：两名成员，用量、额外池、重置时间各不相同。
const USAGE = {
  alert_at_pct: 80,
  members: [
    { name: "worker-01", week_pct: 10, extra: "1B tokens（0% 已用）",
      reset: "Dec 6 at 11:09 PM JST", asof: "2026-12-01T03:00:00.000Z" },
    { name: "worker-02", week_pct: 45, extra: "500M tokens（20% 已用）",
      reset: "Dec 6 at 11:09 PM JST", asof: "2026-12-01T03:00:00.000Z" },
  ],
  history: [],
};

// 假中转：只认 JSON-RPC tools/call，一律回 ok（供控制台启动心跳等基线调用）。
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify({ ok: true }) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-report-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, contentType: r.headers.get("content-type") || "" };
}
async function report(qs) {
  return req("GET", "/api/report" + (qs || ""));
}
function memberOf(json, name) {
  const m = (json.tasks.byMember || []).find((x) => x.member === name);
  assert.ok(m, `byMember 缺 ${name}：` + JSON.stringify(json.tasks.byMember));
  return m;
}
// 测试内独立算本周 ISO 周标签（不复用服务端函数）。
function currentIsoWeekLabel() {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dow = (d.getUTCDay() + 6) % 7;
  const thu = new Date(d.getTime() + (3 - dow) * 86400000);
  const year = thu.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const dowJan4 = (jan4.getUTCDay() + 6) % 7;
  const mondayWeek1 = new Date(jan4.getTime() - dowJan4 * 86400000);
  const week = Math.floor((thu.getTime() - mondayWeek1.getTime()) / (7 * 86400000)) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}
// 最小 CSV 解析（认引号与双引号转义），与服务端 csvCell 对应。
function parseCsv(text) {
  const rows = [];
  let row = [], cur = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false;
      } else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else if (c !== "\r") cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows;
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
  fs.writeFileSync(dataFile, JSON.stringify(DATA));
  fs.writeFileSync(path.join(tmp, "usage.json"), JSON.stringify(USAGE));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.writeFileSync(path.join(tmp, "fleet-ws-token.txt"), "fake-fleet-ws-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-report.mjs");
  fs.copyFileSync(path.join(HERE, "..", "server-report.mjs"), serverFile);
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_URL: "http://127.0.0.1:9",
      FLEET_WS_TOKEN_FILE: path.join(tmp, "fleet-ws-token.txt") },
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

test("JSON 任务总数与完成数与 /api/state 一致", async () => {
  const state = await req("GET", "/api/state");
  assert.equal(state.status, 200, JSON.stringify(state.json));
  const r = await report(`?week=${WEEK}`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.tasks.total, state.json.counts.total);
  assert.equal(r.json.tasks.done, state.json.counts.done);
  assert.equal(r.json.tasks.queued, state.json.counts.queued);
  assert.equal(r.json.tasks.claimed, state.json.counts.claimed);
  assert.equal(r.json.tasks.cancelled, state.json.counts.cancelled);
  assert.equal(r.json.tasks.total, 7);
  assert.equal(r.json.tasks.done, 4);
});

test("本周完成数与成员完成数：worker-01 完成 2，worker-02 完成 1", async () => {
  const r = await report(`?week=${WEEK}`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.week, WEEK);
  assert.equal(r.json.weekStart, "2026-11-30T00:00:00.000Z");
  assert.equal(r.json.weekEnd, "2026-12-07T00:00:00.000Z");
  assert.equal(r.json.tasks.week.completed, 3);
  assert.equal(r.json.tasks.week.created, 5);
  assert.equal(r.json.tasks.week.claimed, 3);
  assert.equal(memberOf(r.json, "worker-01").completed, 2);
  assert.equal(memberOf(r.json, "worker-02").completed, 1);
});

test("平均领取耗时与平均完成耗时：只计有时间戳的本周任务", async () => {
  const r = await report(`?week=${WEEK}`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const w1 = memberOf(r.json, "worker-01");
  // 领取：#1 3600 秒、#2 1800 秒、#6 600 秒，平均 2000 秒。
  assert.equal(w1.avgClaimSecs, 2000, JSON.stringify(w1));
  // 完成：#1 7200 秒、#2 7200 秒，平均 7200 秒。
  assert.equal(w1.avgWorkSecs, 7200, JSON.stringify(w1));
  const w2 = memberOf(r.json, "worker-02");
  // #3 的领取在上周，本周无领取记录，平均领取耗时为 null。
  assert.equal(w2.avgClaimSecs, null, JSON.stringify(w2));
  // #3 本周完成：2026-11-29T11:00 至 2026-12-01T09:00，共 46 小时 = 165600 秒。
  assert.equal(w2.avgWorkSecs, 165600, JSON.stringify(w2));
});

test("失败与改派数：worker-02 取消 1、改派 1，worker-01 均为 0", async () => {
  const r = await report(`?week=${WEEK}`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.tasks.week.cancelled, 1);
  assert.equal(r.json.tasks.week.reassigned, 1);
  const w2 = memberOf(r.json, "worker-02");
  assert.equal(w2.cancelled, 1, JSON.stringify(w2));
  assert.equal(w2.reassigned, 1, JSON.stringify(w2));
  const w1 = memberOf(r.json, "worker-01");
  assert.equal(w1.cancelled, 0, JSON.stringify(w1));
  // #1 上周的改派留言不应计入本周。
  assert.equal(w1.reassigned, 0, JSON.stringify(w1));
});

test("CSV 用量行与 usage.json 一致：表头 + 每成员一行", async () => {
  const r = await report(`?week=${WEEK}&format=csv`);
  assert.equal(r.status, 200, r.text);
  assert.ok(r.contentType.includes("text/csv"), r.contentType);
  const rows = parseCsv(r.text);
  assert.deepEqual(rows[0], ["member", "week_pct", "extra", "reset", "asof"]);
  assert.equal(rows.length, 1 + USAGE.members.length, r.text);
  for (let i = 0; i < USAGE.members.length; i++) {
    const m = USAGE.members[i];
    assert.deepEqual(rows[i + 1],
      [m.name, String(m.week_pct), m.extra, m.reset, m.asof], JSON.stringify(rows));
  }
});

test("缺 week 默认本周", async () => {
  const r = await report("");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.week, currentIsoWeekLabel(), JSON.stringify(r.json));
});

test("非法 format 回 400", async () => {
  for (const f of ["xml", "JSON", "yaml"]) {
    const r = await report(`?week=${WEEK}&format=${f}`);
    assert.equal(r.status, 400, `format=${f}: ` + JSON.stringify(r.json));
  }
});

test("非法 week 回 400：格式错、周数越界、不存在的第 53 周", async () => {
  for (const w of ["abc", "2026-13", "2026-W54", "2026-W00", "2025-W53", "2026W49"]) {
    const r = await report(`?week=${encodeURIComponent(w)}`);
    assert.equal(r.status, 400, `week=${w}: ` + JSON.stringify(r.json));
  }
});

test("空周返回零值不报错：2026-W01 无任务完成，各成员均为零", async () => {
  const r = await report("?week=2026-W01");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.tasks.week.completed, 0);
  assert.equal(r.json.tasks.week.cancelled, 0);
  assert.equal(r.json.tasks.week.reassigned, 0);
  for (const m of r.json.tasks.byMember) {
    assert.equal(m.completed, 0, JSON.stringify(m));
    assert.equal(m.avgClaimSecs, null, JSON.stringify(m));
    assert.equal(m.avgWorkSecs, null, JSON.stringify(m));
    assert.equal(m.cancelled, 0, JSON.stringify(m));
    assert.equal(m.reassigned, 0, JSON.stringify(m));
  }
  // 空周仍列出成员与用量。
  assert.ok(r.json.tasks.byMember.length >= 2, JSON.stringify(r.json.tasks.byMember));
  assert.equal(r.json.usage.members.length, USAGE.members.length);
});

test("默认 format 为 json", async () => {
  const r = await report(`?week=${WEEK}`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(r.contentType.includes("application/json"), r.contentType);
  assert.equal(typeof r.json, "object");
  assert.equal(r.json.week, WEEK);
});

test("完成时间口径：上周完成的任务不计入本周，计入上周", async () => {
  const r = await report("?week=2026-W48");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.week, "2026-W48");
  assert.equal(r.json.tasks.week.completed, 1, JSON.stringify(r.json.tasks.week));
  assert.equal(memberOf(r.json, "worker-01").completed, 1);
  assert.equal(memberOf(r.json, "worker-02").completed, 0);
});
