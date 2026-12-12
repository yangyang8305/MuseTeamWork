// tests/test_console_quota_alert.mjs — 共享区文件数配额监控告警（任务 #640）。
// 在 server-quota-alert.mjs（v68 全本 + 配额告警）上跑桩数据断言：
// 不起服务端、不联网、不动现网文件；GHOSTBUS_DATA 指向临时夹具文件，
// computeAlerts 每次现读该文件，所以改写夹具即可换文件数。
// 运行：node --test tests/test_console_quota_alert.mjs
// （从 task-640 目录；只需 Node.js 标准库）
//
// 覆盖（10 项）：
//   1. 80% 触发 warning；2. 95% 触发 critical；3. 低于阈值不触发
//   （含现网 1009/2000 约 50% 不触发）；4. 恰好 80%/95% 边界；
//   5. 指纹带当前计数；6. 清除后计数再涨可复发（同一计数不重复推）；
//   7. 上限取自配置而非写死（GHOSTBUS_MAX_FILES=100 时 80 个文件即 warning）；
//   8. 告警带 fileCount/fileMax/filePct 数值字段；
//   9. files 为空或缺失时不报警；10. 现有告警无回归（同夹具下新旧模块
//   除 workspace-quota 外告警集完全一致）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(HERE, "..", "server-quota-alert.mjs");
const BASELINE = path.join(HERE, "..", "server-v68.mjs");
const CLEARS_FILE = path.join(HERE, "..", "alerts-cleared.json");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-640-quota-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

// 夹具：一个在岗成员（不触发 member-silent）、一个排队超时的任务
// （触发 task-queued-long，供回归比对用）；其余段为空。
function writeData(fileCount) {
  const files = {};
  for (let i = 0; i < fileCount; i++)
    files[`task-${String(i).padStart(4, "0")}/note.txt`] = {
      text: "x", updatedBy: "worker-02",
      updatedAt: "2026-12-08T04:00:00.000Z", history: [],
    };
  const now = new Date().toISOString();
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 1,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: now },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: now },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: now },
    ],
    tasks: [{ id: 1, title: "old queued", body: "", from: "chovy",
      assignee: "worker-01", priority: "normal", status: "queued",
      needsApproval: false, approvedBy: null, claimedBy: null,
      claimExpiresAt: null, result: null, comments: [], blockedBy: [],
      createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z",
      history: [{ at: "2026-12-08T00:00:00.000Z", by: "chovy", action: "created" }] }],
    messages: [], events: [], files,
  }));
  return files;
}

process.env.GHOSTBUS_DATA = dataFile;
delete process.env.GHOSTBUS_MAX_FILES;
delete process.env.GHOSTBUS_QUOTA_WARN_PCT;
delete process.env.GHOSTBUS_QUOTA_CRIT_PCT;

const mod = await import(pathToFileURL(SERVER).href);
const { computeAlerts, alertFingerprint, visibleAlerts } = mod;

function quotaAlerts(alerts) {
  return alerts.filter((a) => a.kind === "workspace-quota");
}

test("80% 触发 warning（1600/2000）", () => {
  writeData(1600);
  const { alerts } = computeAlerts();
  const q = quotaAlerts(alerts);
  assert.equal(q.length, 1);
  assert.equal(q[0].level, "warning");
  assert.equal(q[0].fileCount, 1600);
  assert.equal(q[0].fileMax, 2000);
  assert.equal(q[0].filePct, 80);
});

test("95% 触发 critical（1900/2000），且只报一条配额告警", () => {
  writeData(1900);
  const { alerts } = computeAlerts();
  const q = quotaAlerts(alerts);
  assert.equal(q.length, 1);
  assert.equal(q[0].level, "critical");
  assert.equal(q[0].fileCount, 1900);
  assert.equal(q[0].filePct, 95);
});

test("低于阈值不触发：1599 个文件无配额告警，现网 1009/2000（约 50%）不触发", () => {
  writeData(1599);
  assert.equal(quotaAlerts(computeAlerts().alerts).length, 0);
  writeData(1009);
  assert.equal(quotaAlerts(computeAlerts().alerts).length, 0);
});

test("恰好 80% 报 warning、恰好 95% 报 critical；1899 个文件仍是 warning", () => {
  writeData(1600);
  assert.equal(quotaAlerts(computeAlerts().alerts)[0].level, "warning");
  writeData(1899);
  assert.equal(quotaAlerts(computeAlerts().alerts)[0].level, "warning");
  writeData(1900);
  assert.equal(quotaAlerts(computeAlerts().alerts)[0].level, "critical");
});

test("指纹带当前计数：warning:workspace-quota:console:1600", () => {
  writeData(1600);
  const q = quotaAlerts(computeAlerts().alerts)[0];
  assert.equal(q.fingerprint, "warning:workspace-quota:console:1600");
  assert.equal(alertFingerprint(q), "warning:workspace-quota:console:1600");
  writeData(1900);
  const c = quotaAlerts(computeAlerts().alerts)[0];
  assert.equal(c.fingerprint, "critical:workspace-quota:console:1900");
});

test("清除后计数再涨可复发：清掉 1600 的指纹后 1650 重新出现，1600 本身仍被抑制", () => {
  writeData(1600);
  const old = quotaAlerts(computeAlerts().alerts)[0];
  fs.writeFileSync(CLEARS_FILE, JSON.stringify([{
    fingerprint: old.fingerprint, level: old.level, kind: old.kind,
    agent: old.agent, taskId: null, title: old.title,
    clearedAt: new Date().toISOString(), clearedBy: "test",
    clearedHow: "manual",
  }]));
  try {
    // 同一计数：仍被清除记录抑制。
    assert.equal(visibleAlerts(computeAlerts().alerts)
      .filter((a) => a.kind === "workspace-quota").length, 0);
    // 计数再涨：新指纹，不被旧清除记录抑制，重新出现。
    writeData(1650);
    const again = visibleAlerts(computeAlerts().alerts)
      .filter((a) => a.kind === "workspace-quota");
    assert.equal(again.length, 1);
    assert.equal(again[0].fingerprint, "warning:workspace-quota:console:1650");
  } finally {
    fs.unlinkSync(CLEARS_FILE);
  }
});

test("上限取自配置而非写死：GHOSTBUS_MAX_FILES=100 时 80 个文件即 warning、95 个即 critical", async () => {
  process.env.GHOSTBUS_MAX_FILES = "100";
  const cfg = await import(pathToFileURL(SERVER).href + "?max=100");
  try {
    writeData(80);
    const w = cfg.computeAlerts().alerts.filter((a) => a.kind === "workspace-quota");
    assert.equal(w.length, 1);
    assert.equal(w[0].level, "warning");
    assert.equal(w[0].fileMax, 100);
    writeData(95);
    const c = cfg.computeAlerts().alerts.filter((a) => a.kind === "workspace-quota");
    assert.equal(c.length, 1);
    assert.equal(c[0].level, "critical");
    writeData(79);
    assert.equal(cfg.computeAlerts().alerts
      .filter((a) => a.kind === "workspace-quota").length, 0);
  } finally {
    delete process.env.GHOSTBUS_MAX_FILES;
  }
});

test("告警带 fileCount/fileMax/filePct 数值字段，标题含计数与上限", () => {
  writeData(1700);
  const q = quotaAlerts(computeAlerts().alerts)[0];
  assert.equal(q.fileCount, 1700);
  assert.equal(q.fileMax, 2000);
  assert.equal(q.filePct, 85);
  assert.match(q.title, /1700\/2000/);
  assert.equal(typeof q.detail, "string");
});

test("files 为空或缺失时不报警", () => {
  writeData(0);
  assert.equal(quotaAlerts(computeAlerts().alerts).length, 0);
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 1, agents: [], tasks: [], messages: [], events: [],
  }));
  assert.equal(quotaAlerts(computeAlerts().alerts).length, 0);
});

test("现有告警无回归：同夹具下新旧模块除 workspace-quota 外告警集完全一致", async () => {
  // #1037：v68 基线已删，新旧模块对照无从比起；基线缺失时改查两点：
  // (1) 现行 server 仍带 workspace-quota 接线（warning/critical 两档）；
  // (2) 配额快照自身在文件数变化时，非配额告警集保持不变（配额告警
  // 只增不扰动既有告警）。基线在时仍走原新旧对照判定。
  if (!fs.existsSync(BASELINE)) {
    const cur = [path.join(HERE, "..", "console", "server.mjs"),
      path.join(HERE, "..", "server.mjs")].find((p) => fs.existsSync(p));
    assert.ok(cur, "现行 server.mjs 未找到");
    const curSrc = fs.readFileSync(cur, "utf8");
    for (const marker of ['kind: "workspace-quota"', 'level: "warning"',
      'level: "critical"', "fileCount"]) {
      assert.ok(curSrc.includes(marker), `现行 server 缺配额接线：${marker}`);
    }
    const strip = (list) => list.filter((a) => a.kind !== "workspace-quota")
      .map((a) => [a.level, a.kind, a.agent, a.title, a.fingerprint]);
    writeData(0);
    const before = strip(computeAlerts().alerts);
    assert.ok(before.length > 0, "夹具应触发既有告警供对照");
    for (const n of [1009, 1600, 1900]) {
      writeData(n);
      assert.deepEqual(strip(computeAlerts().alerts), before,
        `fileCount=${n} 时非配额告警被扰动`);
    }
    return;
  }
  const base = await import(pathToFileURL(BASELINE).href);
  for (const n of [0, 1009, 1600, 1900]) {
    writeData(n);
    // v68 之后新增的告警种类（usage-line/usage-forecast 读现行
    // usage.json）不在旧基线里，与 workspace-quota 一并排除后比对；
    // 其余既有告警仍须逐项一致（2026-12-13 01:49 轮套件内定位）。
    const NEW_KINDS = new Set(["workspace-quota", "usage-line", "usage-forecast"]);
    const strip = (list) => list.filter((a) => !NEW_KINDS.has(a.kind))
      .map((a) => [a.level, a.kind, a.agent, a.title, a.fingerprint]);
    assert.deepEqual(strip(computeAlerts().alerts), strip(base.computeAlerts().alerts),
      `fileCount=${n} 时旧告警不一致`);
  }
});
