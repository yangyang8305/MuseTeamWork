// #1372 重写 auto_reassign_progress 原测试（B 类 14）。
// 规格（#661）：自动改派取消前核对原成员最近 10 分钟
// 进度事件（file.put/message.send/task.claim/
// task.complete 任一，窗口 (now-10min, now]，未来与
// 非法时间不算）；有近期进度暂缓改派、只发问询并记
// 审计，问询发送失败仍暂缓；无近期进度照常改派且
// 不发消息不记审计；连续暂缓合并计数。
// 原测试绑历史服务端交付件与整机桩 harness（现行缺省
// 路径无此文件，失败）；本重写抽取现行服务端同名函数
// 测判定规格，整机 HTTP 改派全链未搬运（明说）。
// 运行：CONSOLE_SERVER=<server.mjs> node --test 本文件
// （缺省 ../console/server.mjs，tests/ 下直接可跑。）

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadServer() {
  const cands = [process.env.CONSOLE_SERVER,
    path.join(HERE, "..", "console", "server.mjs")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console server not found; set CONSOLE_SERVER");
}
const src = loadServer();
function extractFn(name) {
  const re = new RegExp("(async\\s+)?function\\s+" + name + "\\s*\\(");
  const m = src.match(re);
  assert.ok(m, "函数 " + name + " 应存在");
  const start = m.index;
  let paren = src.indexOf("(", start), pd = 0;
  for (; paren < src.length; paren++) {
    if (src[paren] === "(") pd++;
    else if (src[paren] === ")" && --pd === 0) break;
  }
  let i = src.indexOf("{", paren), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error("函数 " + name + " 抽取失败");
}

const consts = ["AUTO_REASSIGN_RECENT_PROGRESS_MS",
  "AUTO_REASSIGN_RECENT_PROGRESS_EVENT_TYPES"].map(n => {
  const m = src.match(new RegExp("const " + n + " = [^;]+;"));
  assert.ok(m, n + " 应存在"); return m[0];
}).join("\n");
function makeEnv(opts = {}) {
  const sent = [], audits = [];
  const busCall = async (tool, args) => {
    sent.push([tool, args]);
    if (opts.sendFails) throw new Error("bus down");
    return {};
  };
  const fns = new Function("busCall", "appendAudit", "CONSOLE_AGENT",
    consts + "\n"
    + extractFn("findRecentProgress") + "\n"
    + extractFn("buildDeferralMessage") + "\n"
    + extractFn("autoReassignProgressDeferral")
    + "\nreturn { findRecentProgress, buildDeferralMessage,"
    + " autoReassignProgressDeferral, AUTO_REASSIGN_RECENT_PROGRESS_MS };")(
    busCall, (k, target, detail, by) => audits.push([k, target, detail, by]),
    "console");
  return { sent, audits, ...fns };
}
const NOW = Date.parse("2026-12-15T00:00:00Z");
const ago = (min) => new Date(NOW - min * 60000).toISOString();
const ev = (type, min, actor = "worker-02") =>
  ({ type, actor, at: ago(min) });

test("窗口量级与四类进度事件都认，取最近一条", () => {
  const e = makeEnv();
  assert.ok(e.AUTO_REASSIGN_RECENT_PROGRESS_MS >= 5 * 60000);
  assert.ok(e.AUTO_REASSIGN_RECENT_PROGRESS_MS <= 20 * 60000);
  for (const type of ["file.put", "message.send", "task.claim",
      "task.complete"]) {
    const got = e.findRecentProgress({ events: [ev(type, 3)] },
      "worker-02", NOW);
    assert.equal(got.type, type);
  }
  const got = e.findRecentProgress(
    { events: [ev("file.put", 9), ev("message.send", 1)] },
    "worker-02", NOW);
  assert.equal(got.type, "message.send", "取最近一条");
});

test("边界：恰 10 分钟算近期，超窗/未来/异类/他人不算", () => {
  const e = makeEnv();
  assert.ok(e.findRecentProgress({ events: [ev("file.put", 10)] },
    "worker-02", NOW), "恰在窗口边沿算近期");
  assert.equal(e.findRecentProgress({ events: [ev("file.put", 11)] },
    "worker-02", NOW), null);
  assert.equal(e.findRecentProgress(
    { events: [{ type: "file.put", actor: "worker-02",
        at: new Date(NOW + 60000).toISOString() }] },
    "worker-02", NOW), null, "未来时间不算");
  assert.equal(e.findRecentProgress({ events: [ev("task.create", 1)] },
    "worker-02", NOW), null);
  assert.equal(e.findRecentProgress(
    { events: [ev("file.put", 1, "worker-01")] }, "worker-02", NOW),
    null);
});

test("负面：空/坏事件/坏参数返回 null 不崩", () => {
  const e = makeEnv();
  assert.equal(e.findRecentProgress({}, "worker-02", NOW), null);
  assert.equal(e.findRecentProgress({ events: [null, {},
    { type: "file.put", actor: "worker-02", at: "坏时间" }] },
    "worker-02", NOW), null);
  assert.equal(e.findRecentProgress({ events: [ev("file.put", 1)] },
    "", NOW), null);
  assert.equal(e.findRecentProgress({ events: [ev("file.put", 1)] },
    "worker-02", NaN), null);
});

test("无近期进度照常改派：不发消息不记审计", async () => {
  const e = makeEnv();
  const state = { history: [] };
  const r = await e.autoReassignProgressDeferral(state,
    { events: [ev("file.put", 30)] },
    { id: 7, claimedBy: "worker-02" }, "lease-expiry", "x", NOW);
  assert.equal(r.decision, "proceed");
  assert.equal(e.sent.length, 0);
  assert.equal(e.audits.length, 0);
  assert.equal(state.history.length, 0);
});

test("有近期进度暂缓：发问询、记审计、连续暂缓合并计数", async () => {
  const e = makeEnv();
  const state = { history: [] };
  const d = { events: [ev("file.put", 2)] };
  const t = { id: 7, claimedBy: "worker-02" };
  const r1 = await e.autoReassignProgressDeferral(
    state, d, t, "lease-expiry", "x", NOW);
  assert.equal(r1.decision, "defer");
  assert.equal(r1.result.outcome, "deferred");
  assert.equal(e.sent.length, 1);
  assert.match(e.sent[0][1].body, /任务 #7/);
  assert.match(e.sent[0][1].body, /暂缓自动改派/);
  assert.equal(e.audits[0][0], "auto-reassign.deferred");
  const r2 = await e.autoReassignProgressDeferral(
    state, d, t, "lease-expiry", "x", NOW + 60000);
  assert.equal(r2.decision, "defer");
  assert.equal(state.history.length, 1, "同任务同条件合并");
  assert.equal(state.history[0].count, 2);
});

test("问询发送失败仍暂缓并标 sendFailed", async () => {
  const e = makeEnv({ sendFails: true });
  const state = { history: [] };
  const r = await e.autoReassignProgressDeferral(state,
    { events: [ev("task.complete", 1)] },
    { id: 9, assignee: "worker-02" }, "task-stuck", "x", NOW);
  assert.equal(r.decision, "defer");
  assert.ok(r.result.sendFailed);
  assert.match(e.audits[0][2], /失败/);
});
