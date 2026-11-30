// test_console_task_search.mjs — GET /api/tasks 搜索接口单体测试（任务 #237）。
// 用假数据跑真实 server-search.mjs：起一个临时端口的真实服务，
// 发真实 HTTP 请求断言。独立运行：node test_console_task_search.mjs
// （与 server-search.mjs 放同一目录即可；不碰任何令牌，不联网）。
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = 20000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;

const DATA = {
  seq: 10, agents: [], messages: [], files: {},
  events: [
    { seq: 1, type: "task.claim", actor: "worker-01",
      at: "2026-11-30T10:00:00.000Z", summary: "task #1 claimed by worker-01" },
    { seq: 2, type: "task.claim", actor: "worker-02",
      at: "2026-11-30T11:00:00.000Z", summary: "task #2 claimed by worker-02" },
    { seq: 3, type: "task.complete", actor: "worker-01",
      at: "2026-11-30T10:30:00.000Z", summary: "task #1 completed" },
  ],
  tasks: [
    { id: 1, title: "冒烟：读文件算sha256回写",
      body: "从共享工作区读 smoke.txt 算 sha256 写回",
      from: "chovy", assignee: "worker-01", status: "done", claimedBy: "worker-01",
      createdAt: "2026-11-30T09:00:00.000Z", updatedAt: "2026-11-30T10:30:00.000Z" },
    { id: 2, title: "控制台任务搜索", body: "给控制台加搜索接口",
      from: "chovy", assignee: "worker-02", status: "claimed", claimedBy: "worker-02",
      createdAt: "2026-11-30T09:05:00.000Z", updatedAt: "2026-11-30T11:00:00.000Z" },
    { id: 3, title: "备份恢复演练", body: "修 manifest 解析适配真实格式",
      from: "chovy", assignee: "worker-01", status: "queued", claimedBy: null,
      createdAt: "2026-11-30T09:10:00.000Z", updatedAt: "2026-11-30T09:10:00.000Z" },
    { id: 4, title: "用量台账", body: "SMOKE 关键字只在正文里",
      from: "chovy", assignee: "worker-02", status: "done", claimedBy: "worker-02",
      createdAt: "2026-11-30T09:15:00.000Z", updatedAt: "2026-11-30T10:00:00.000Z" },
  ],
};

let n = 0;
let failed = 0;
function check(name, cond, extra = "") {
  n++;
  if (cond) console.log(`ok ${n} ${name}`);
  else { failed++; console.log(`not ok ${n} ${name} ${extra}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ids = (arr) => arr.map((t) => t.id);

async function get(p) {
  const r = await fetch(BASE + p);
  return { status: r.status, json: await r.json() };
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/tasks");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start");
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-search-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
fs.writeFileSync(dataFile, JSON.stringify(DATA));
const serverFile = path.join(tmp, "server-search.mjs");
fs.copyFileSync(path.join(HERE, "server-search.mjs"), serverFile);
const child = spawn(process.execPath, [serverFile], {
  env: { ...process.env, GHOSTBUS_DATA: dataFile, FLEET_CONSOLE_PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
let childLog = "";
child.stdout.on("data", (c) => { childLog += c; });
child.stderr.on("data", (c) => { childLog += c; });
try {
  await waitReady();
  const all = (await get("/api/tasks")).json;
  check("按成员筛 agent=worker-01",
    eq(ids((await get("/api/tasks?agent=worker-01")).json), [1, 3]),
    JSON.stringify(all));
  check("按关键词筛 q=冒烟",
    eq(ids((await get("/api/tasks?q=" + encodeURIComponent("冒烟"))).json), [1]));
  check("大小写不敏感 q=MANIFEST",
    eq(ids((await get("/api/tasks?q=MANIFEST")).json), [3]));
  check("两条件叠加 agent=worker-01&q=冒烟",
    eq(ids((await get("/api/tasks?agent=worker-01&q=" + encodeURIComponent("冒烟"))).json), [1]));
  check("无参数全量",
    eq(ids(all), [1, 2, 3, 4]), JSON.stringify(ids(all)));
  const empty = await get("/api/tasks?q=" + encodeURIComponent("不存在的词"));
  check("空结果返回 [] 不报错",
    empty.status === 200 && Array.isArray(empty.json) && empty.json.length === 0,
    `status=${empty.status} body=${JSON.stringify(empty.json)}`);
  check("q 只匹配正文 q=smoke",
    eq(ids((await get("/api/tasks?q=smoke")).json), [1, 4]));
  check("非法 agent 返回 []",
    eq((await get("/api/tasks?agent=nobody")).json, []));
  const byId = Object.fromEntries(all.map((t) => [t.id, t]));
  const fields = ["assignee", "claimedAt", "completedAt", "createdAt", "id", "status", "title"];
  check("返回项字段齐全且时间派生正确",
    all.every((t) => eq(Object.keys(t).sort(), fields))
    && byId[1].claimedAt === "2026-11-30T10:00:00.000Z"
    && byId[1].completedAt === "2026-11-30T10:30:00.000Z"
    && byId[2].claimedAt === "2026-11-30T11:00:00.000Z"
    && byId[2].completedAt === null
    && byId[3].claimedAt === null && byId[3].completedAt === null,
    JSON.stringify(all));
  check("大小写不敏感覆盖正文小写 q=SHA256",
    eq(ids((await get("/api/tasks?q=SHA256")).json), [1]));
} catch (e) {
  failed++;
  console.log(`not ok ${n + 1} harness error: ${e.message}`);
  console.log("--- server log ---");
  console.log(childLog);
} finally {
  child.kill("SIGTERM");
  fs.rmSync(tmp, { recursive: true, force: true });
}
if (failed) {
  console.log(`${failed} CHECK(S) FAILED`);
  process.exit(1);
}
console.log(`ALL ${n} CHECKS PASSED`);
