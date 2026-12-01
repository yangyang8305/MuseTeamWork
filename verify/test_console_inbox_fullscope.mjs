// test_console_inbox_fullscope.mjs — /api/inbox 全量读口回归测试（2026-12-01 热修复）。
// 背景：#303 初版经 busCall 调 console 号 bus_inbox，只返回发给 console 的消息，
// 现网实测收件箱为空；修复后 /api/inbox 改读本地中转数据文件（与 /api/state
// 同一来源），默认行为恢复为全量收件箱。本测试起真实 server-v18.mjs，
// 用 GHOSTBUS_DATA 指向临时假数据文件，发真实 HTTP 请求断言。
// 运行：node --test tests/test_console_inbox_fullscope.mjs
// （与 server-v18.mjs 配套：测试在 tests/ 下，服务端在父目录；本地也可把
// 两者放同一目录，程序先在同目录找服务端，找不到再找父目录。）
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = fs.existsSync(path.join(HERE, "server-v18.mjs"))
  ? path.join(HERE, "server-v18.mjs")
  : path.join(HERE, "..", "server-v18.mjs");
const PORT = 23000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;

function get(p) {
  return new Promise((resolve, reject) => {
    http.get(BASE + p, (res) => {
      let b = "";
      res.on("data", (c) => (b += c));
      res.on("end", () => resolve({ status: res.statusCode, body: b }));
    }).on("error", reject);
  });
}

let child;
let tmpDir;
test.before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "inbox-fullscope-"));
  // 假数据：消息发给各方（chovy、worker-01、worker-02），含 1 条紧急；
  // id 1..7，时间递增，urgent 的那条 id 3 在中间。
  const messages = [];
  for (let i = 1; i <= 7; i++) {
    messages.push({
      id: i,
      from: i % 2 ? "worker-01" : "worker-02",
      to: i % 3 === 0 ? "worker-02" : "chovy",
      createdAt: `2026-12-01T0${i}:00:00.000Z`,
      body: `msg ${i}`,
      urgency: i === 3 ? "urgent" : "normal",
    });
  }
  const dataFile = path.join(tmpDir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify({
    agents: [], tasks: [], messages, events: [], seq: 100,
  }));
  child = spawn("node", [SERVER_SRC], {
    env: { ...process.env, FLEET_CONSOLE_PORT: String(PORT), GHOSTBUS_DATA: dataFile },
    stdio: "ignore",
  });
  // 等服务起来
  for (let i = 0; i < 50; i++) {
    try {
      const r = await get("/api/inbox");
      if (r.status === 200) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("server did not come up");
});
test.after(() => { try { child.kill(); } catch {} try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {} });

test("默认返回全量收件箱：别人发给 chovy 的消息也在内，紧急在前", async () => {
  const r = await get("/api/inbox");
  assert.equal(r.status, 200);
  const d = JSON.parse(r.body);
  assert.equal(d.messages.length, 7);
  // 紧急 id 3 置顶，其余按时间倒序
  assert.deepEqual(d.messages.map((m) => m.id), [3, 7, 6, 5, 4, 2, 1]);
});

test("since 只返回 id 更大的消息", async () => {
  const r = await get("/api/inbox?since=5");
  assert.equal(r.status, 200);
  const d = JSON.parse(r.body);
  assert.deepEqual(d.messages.map((m) => m.id), [7, 6]);
});

test("since=2 能取到 #337 同类旧消息（id 大于 since 即在内）", async () => {
  const r = await get("/api/inbox?since=2&limit=50");
  assert.equal(r.status, 200);
  const d = JSON.parse(r.body);
  assert.ok(d.messages.some((m) => m.id === 3));
  assert.ok(!d.messages.some((m) => m.id <= 2));
});

test("limit 从最新端截取", async () => {
  const r = await get("/api/inbox?limit=3");
  assert.equal(r.status, 200);
  const d = JSON.parse(r.body);
  assert.deepEqual(d.messages.map((m) => m.id), [3, 7, 6]);
});

test("非法 since 按缺省、非法 limit 回落 50", async () => {
  const r1 = await get("/api/inbox?since=abc");
  assert.equal(r1.status, 200);
  assert.equal(JSON.parse(r1.body).messages.length, 7);
  const r2 = await get("/api/inbox?limit=abc");
  assert.equal(r2.status, 200);
  assert.equal(JSON.parse(r2.body).messages.length, 7);
});

test("since 越界返回空列表不报错", async () => {
  const r = await get("/api/inbox?since=999");
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(r.body).messages, []);
});
