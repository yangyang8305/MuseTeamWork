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
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pickFreePort } from "./stub_ports.mjs";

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
