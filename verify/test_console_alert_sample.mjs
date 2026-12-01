// test_console_alert_sample.mjs — 告警历史主动采样单体测试（任务 #309）。
// 隔离实例：假数据文件（GHOSTBUS_DATA）+ 可控采样函数 sampleAlertsHistory，
// 不碰令牌、不联网、不动现网文件；被测服务端每次拷进全新临时目录再 import，
// 历史只写进该临时目录，跑完删除。
// 运行：node --test tests/test_console_alert_sample.mjs
// （与 server-alert-sample.mjs 保持同一相对布局：测试在 tests/ 下，
//  import ../server-alert-sample.mjs；交付到中转共享区后同样是根目录
//  server-alert-sample.mjs + tests/ 下本文件，相对路径不变。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = path.join(HERE, "..", "server-alert-sample.mjs");

// 复现 2026-12-01 12:25 worker-02 member-silent 场景的假告警。
const silent02 = { level: "critical", kind: "member-silent", agent: "worker-02",
  title: "成员 worker-02 超 40 分钟没动静",
  detail: "最近出现 2026-12-01T12:25:00.000Z，心跳与任务活动均已停",
  at: "2026-12-01T12:25:00.000Z" };
const stuck123 = { level: "warning", kind: "task-stuck", agent: "worker-02",
  title: "任务 #123 领取后超 30 分钟无完成", detail: "假任务", at: "2026-12-01T12:25:00.000Z" };
const stuck124 = { level: "warning", kind: "task-stuck", agent: "worker-02",
  title: "任务 #124 领取后超 30 分钟无完成", detail: "假任务", at: "2026-12-01T12:25:00.000Z" };
const T1 = "2026-12-01T12:25:00.000Z";
const T2 = "2026-12-01T12:29:00.000Z";
const T3 = "2026-12-01T12:33:00.000Z";

// 新隔离实例：拷一份服务端进临时目录，写假数据文件，import 后返回模块与目录。
// fakeData 为 null 时不设 GHOSTBUS_DATA（模块读不到数据文件时返回空集）。
async function makeServer(t, fakeData) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alert-sample-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const serverFile = path.join(dir, "server-alert-sample.mjs");
  fs.copyFileSync(SERVER_SRC, serverFile);
  if (fakeData) {
    const dataFile = path.join(dir, "ghostbus-data.json");
    fs.writeFileSync(dataFile, JSON.stringify(fakeData));
    process.env.GHOSTBUS_DATA = dataFile;
  }
  const mod = await import(pathToFileURL(serverFile).href);
  return { dir, mod };
}
const readHistory = (dir) => {
  const f = path.join(dir, "alerts-history.json");
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : [];
};
// worker-02 静默 60 分钟、worker-01 在岗的假数据文件（无任务、无用量告警）。
function silentWorker02Data() {
  const now = Date.now();
  return { agents: [
      { name: "worker-02", role: "worker", lastSeenAt: new Date(now - 60 * 60 * 1000).toISOString() },
      { name: "worker-01", role: "worker", lastSeenAt: new Date(now).toISOString() },
      { name: "chovy", role: "coordinator", lastSeenAt: new Date(now).toISOString() },
    ], tasks: [], messages: [], events: [], files: {}, seq: 0 };
}

test("新告警记入：firstSeen/lastSeen 为采样时刻，count 1，clearedAt null", async (t) => {
  const { dir, mod } = await makeServer(t);
  const r = mod.sampleAlertsHistory([silent02], T1);
  assert.equal(r.ok, true);
  assert.equal(r.sampled, 1);
  const h = readHistory(dir);
  assert.equal(h.length, 1);
  assert.equal(h[0].fingerprint, "critical:member-silent:worker-02");
  assert.equal(h[0].level, "critical");
  assert.equal(h[0].kind, "member-silent");
  assert.equal(h[0].agent, "worker-02");
  assert.equal(h[0].taskId, null);
  assert.equal(h[0].firstSeen, T1);
  assert.equal(h[0].lastSeen, T1);
  assert.equal(h[0].clearedAt, null);
  assert.equal(h[0].count, 1);
});

test("重复采样不重复记：同一告警仍一条记录，firstSeen 不变，lastSeen/count 推进", async (t) => {
  const { dir, mod } = await makeServer(t);
  mod.sampleAlertsHistory([silent02], T1);
  mod.sampleAlertsHistory([silent02], T2);
  const h = readHistory(dir);
  assert.equal(h.length, 1);
  assert.equal(h[0].firstSeen, T1);
  assert.equal(h[0].lastSeen, T2);
  assert.equal(h[0].count, 2);
  assert.equal(h[0].clearedAt, null);
});

test("消失记清除时间：告警不在本轮集合里，写 clearedAt，firstSeen/count 不变", async (t) => {
  const { dir, mod } = await makeServer(t);
  mod.sampleAlertsHistory([silent02], T1);
  mod.sampleAlertsHistory([], T2);
  const h = readHistory(dir);
  assert.equal(h.length, 1);
  assert.equal(h[0].clearedAt, T2);
  assert.equal(h[0].firstSeen, T1);
  assert.equal(h[0].count, 1);
  assert.equal(h[0].lastSeen, T1);
});

test("复发 clearedAt 清回 null：count 继续累加，firstSeen 仍为首次", async (t) => {
  const { dir, mod } = await makeServer(t);
  mod.sampleAlertsHistory([silent02], T1);
  mod.sampleAlertsHistory([], T2);
  assert.equal(readHistory(dir)[0].clearedAt, T2);
  mod.sampleAlertsHistory([silent02], T3);
  const h = readHistory(dir);
  assert.equal(h.length, 1);
  assert.equal(h[0].clearedAt, null);
  assert.equal(h[0].firstSeen, T1);
  assert.equal(h[0].lastSeen, T3);
  assert.equal(h[0].count, 2);
});

test("静默期内行为不变：静默中的告警照常记入历史，静默文件本身不动", async (t) => {
  const { dir, mod } = await makeServer(t);
  const silenceFile = path.join(dir, "alerts-silence.json");
  const silences = [{ kind: "member-silent", agent: "worker-02",
    until: "2026-12-01T14:00:00.000Z" }];
  fs.writeFileSync(silenceFile, JSON.stringify(silences));
  mod.sampleAlertsHistory([silent02], T1);
  mod.sampleAlertsHistory([silent02], T2);
  const h = readHistory(dir);
  assert.equal(h.length, 1);
  assert.equal(h[0].fingerprint, "critical:member-silent:worker-02");
  assert.equal(h[0].firstSeen, T1);
  assert.equal(h[0].lastSeen, T2);
  assert.equal(h[0].count, 2);
  assert.equal(h[0].clearedAt, null);
  assert.deepEqual(JSON.parse(fs.readFileSync(silenceFile, "utf8")), silences);
});

test("指纹规则：level:kind:agent[:taskId]，不同 taskId 各记一条，无 taskId 不带尾段", async (t) => {
  const { dir, mod } = await makeServer(t);
  assert.equal(mod.alertFingerprint(stuck123), "warning:task-stuck:worker-02:123");
  assert.equal(mod.alertFingerprint(silent02), "critical:member-silent:worker-02");
  mod.sampleAlertsHistory([stuck123, stuck124, silent02], T1);
  const h = readHistory(dir);
  assert.equal(h.length, 3);
  const fps = new Set(h.map((x) => x.fingerprint));
  assert.ok(fps.has("warning:task-stuck:worker-02:123"));
  assert.ok(fps.has("warning:task-stuck:worker-02:124"));
  assert.ok(fps.has("critical:member-silent:worker-02"));
  assert.equal(h.find((x) => x.taskId === 123).kind, "task-stuck");
});

test("无参采样用当前告警集：假数据文件里 worker-02 静默，采样即记入", async (t) => {
  const { dir, mod } = await makeServer(t, silentWorker02Data());
  const r = mod.sampleAlertsHistory();
  assert.equal(r.ok, true);
  assert.equal(r.sampled, 1);
  const h = readHistory(dir);
  assert.equal(h.length, 1);
  assert.equal(h[0].fingerprint, "critical:member-silent:worker-02");
  assert.equal(h[0].count, 1);
  assert.equal(h[0].clearedAt, null);
});

test("12:25–12:50 窗口重现：无人调 /api/alerts，7 次采样历史仍完整", async (t) => {
  const { dir, mod } = await makeServer(t);
  // 每 4 分钟一轮，与自动改派同节拍；全程只调采样函数，不调 buildAlerts。
  for (const at of ["2026-12-01T12:25:00.000Z", "2026-12-01T12:29:00.000Z",
    "2026-12-01T12:33:00.000Z", "2026-12-01T12:37:00.000Z", "2026-12-01T12:41:00.000Z",
    "2026-12-01T12:45:00.000Z", "2026-12-01T12:49:00.000Z"])
    mod.sampleAlertsHistory([silent02], at);
  const h = readHistory(dir);
  assert.equal(h.length, 1);
  assert.equal(h[0].firstSeen, "2026-12-01T12:25:00.000Z");
  assert.equal(h[0].lastSeen, "2026-12-01T12:49:00.000Z");
  assert.equal(h[0].count, 7);
  assert.equal(h[0].clearedAt, null);
});

test("采样失败不抛错：坏输入返回 ok:false，已有历史不受损", async (t) => {
  const { dir, mod } = await makeServer(t);
  mod.sampleAlertsHistory([silent02], T1);
  const r = mod.sampleAlertsHistory([null], T2);
  assert.equal(r.ok, false);
  assert.equal(typeof r.error, "string");
  const h = readHistory(dir);
  assert.equal(h.length, 1);
  assert.equal(h[0].fingerprint, "critical:member-silent:worker-02");
  assert.equal(h[0].count, 1);
});

test("定时器同节拍端到端：起真实服务、节拍改 500ms，不调 /api/alerts 历史也出现", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alert-sample-e2e-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const serverFile = path.join(dir, "server-alert-sample.mjs");
  fs.copyFileSync(SERVER_SRC, serverFile);
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(silentWorker02Data()));
  const port = 20000 + Math.floor(Math.random() * 9999);
  const server = spawn("node", [serverFile], {
    env: { ...process.env, GHOSTBUS_DATA: dataFile, FLEET_CONSOLE_PORT: String(port),
      AUTO_REASSIGN_INTERVAL_MS: "500" },
    stdio: "ignore",
  });
  t.after(() => server.kill());
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let history = null;
  for (let i = 0; i < 25 && !history; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/alerts/history`);
      if (res.status === 200) {
        const body = await res.json();
        if (Array.isArray(body.history) && body.history.length > 0) history = body.history;
      }
    } catch {}
    if (!history) await sleep(200);
  }
  assert.ok(history, "5 秒内定时采样应已写出历史");
  assert.equal(history.length, 1);
  assert.equal(history[0].fingerprint, "critical:member-silent:worker-02");
  assert.equal(history[0].clearedAt, null);
  assert.ok(history[0].count >= 1);
});

test("/api/alerts 行为不变：改版后仍返回告警集并照常更新历史", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alert-sample-e2e-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const serverFile = path.join(dir, "server-alert-sample.mjs");
  fs.copyFileSync(SERVER_SRC, serverFile);
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(silentWorker02Data()));
  const port = 20000 + Math.floor(Math.random() * 9999);
  const server = spawn("node", [serverFile], {
    env: { ...process.env, GHOSTBUS_DATA: dataFile, FLEET_CONSOLE_PORT: String(port),
      AUTO_REASSIGN_INTERVAL_MS: "60000" },
    stdio: "ignore",
  });
  t.after(() => server.kill());
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let alerts = null;
  for (let i = 0; i < 25 && !alerts; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/alerts`);
      if (res.status === 200) alerts = await res.json();
    } catch {}
    if (!alerts) await sleep(200);
  }
  assert.ok(alerts, "服务应在 5 秒内就绪");
  assert.equal(alerts.count, 1);
  assert.equal(alerts.critical, 1);
  assert.equal(alerts.alerts[0].kind, "member-silent");
  assert.equal(alerts.alerts[0].agent, "worker-02");
  const histRes = await fetch(`http://127.0.0.1:${port}/api/alerts/history`);
  const hist = (await histRes.json()).history;
  assert.equal(hist.length, 1);
  assert.equal(hist[0].fingerprint, "critical:member-silent:worker-02");
  assert.equal(hist[0].count, 1);
});
