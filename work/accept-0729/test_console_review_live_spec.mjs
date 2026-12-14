// #1372 重写 review_live 原测试（B 类 14）。
// 规格（#664/#467/#663）：评审列表按给定数据构建——
// done 任务按完成时间倒序分 pending/owner-decision/
// decided（approved/rejected），cancelled 且
// approved-cancelled 并入 decided 并单计；counts 与
// 各列一致；decided 至多 20 条；未完成任务不进任何
// 列；无评审记录为 pending，记录字段透传、result
// 截断。实时/快照取数不在本件（纯函数规格）。
// 原测试绑历史服务端交付件与整机桩 harness（现行缺省
// 路径无此文件，失败）；本重写抽取现行服务端同名纯
// 函数测规格，整机 HTTP 与实时回落未搬运（明说）。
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

function makeBuild(reviews) {
  return new Function("readReviews", "wsWalkCached", "taskOutputs",
    extractFn("reviewOf") + "\n" + extractFn("buildReviewFromData")
    + "\nreturn buildReviewFromData;")(
    () => reviews, () => [], () => []);
}
const task = (id, status, updatedAt, over = {}) => ({ id,
  title: "任务" + id, assignee: "worker-02", claimedBy: "worker-02",
  status, updatedAt, result: "ok", ...over });
const T = (h) => `2026-12-14T${String(h).padStart(2, "0")}:00:00Z`;

test("分列与计数：pending/owner-decision/decided 互斥", () => {
  const build = makeBuild({
    2: { status: "approved", by: "chovy", at: T(5) },
    3: { status: "rejected", by: "chovy", at: T(5) },
    4: { status: "owner-decision", by: "chovy", at: T(5) } });
  const r = build({ tasks: [task(1, "done", T(1)), task(2, "done", T(2)),
    task(3, "done", T(3)), task(4, "done", T(4))] });
  assert.deepEqual(r.pending.map(x => x.id), [1]);
  assert.deepEqual(r.ownerDecision.map(x => x.id), [4]);
  assert.deepEqual(r.decided.map(x => x.id), [3, 2]);
  assert.deepEqual(r.counts, { pending: 1, approved: 1, rejected: 1,
    approvedCancelled: 0, ownerDecision: 1 });
});

test("未完成任务不进任何列，空数据给零计数", () => {
  const build = makeBuild({});
  const r = build({ tasks: [task(1, "queued", T(1)),
    task(2, "claimed", T(2)), task(3, "cancelled", T(3))] });
  assert.equal(r.pending.length + r.decided.length
    + r.ownerDecision.length, 0);
  assert.deepEqual(build({}).counts, { pending: 0, approved: 0,
    rejected: 0, approvedCancelled: 0, ownerDecision: 0 });
  assert.deepEqual(build({ tasks: null }).pending, []);
});

test("cancelled 过审并入 decided 单计，不进 approved", () => {
  const build = makeBuild({
    5: { status: "approved-cancelled", by: "chovy", at: T(6) },
    6: { status: "approved", by: "chovy", at: T(6) } });
  const r = build({ tasks: [task(5, "cancelled", T(5)),
    task(6, "done", T(4))] });
  assert.deepEqual(r.decided.map(x => x.id), [5, 6]);
  assert.equal(r.counts.approvedCancelled, 1);
  assert.equal(r.counts.approved, 1);
});

test("倒序与 decided 上限 20", () => {
  const reviews = {}, tasks = [];
  for (let i = 1; i <= 25; i++) {
    reviews[i] = { status: "approved", by: "chovy", at: T(1) };
    tasks.push(task(i, "done",
      new Date(Date.parse(T(0)) + i * 60000).toISOString()));
  }
  const r = makeBuild(reviews)({ tasks });
  assert.equal(r.decided.length, 20);
  assert.equal(r.decided[0].id, 25, "最新在前");
  assert.equal(r.counts.approved, 25, "计数不受截断影响");
});

test("条目字段：无记录 pending 空字段，result 截断", () => {
  const build = makeBuild({});
  const r = build({ tasks: [task(1, "done", T(1),
    { result: "x".repeat(500), claimedBy: null })] });
  const item = r.pending[0];
  assert.equal(item.status, "pending");
  assert.equal(item.by, null);
  assert.equal(item.claimedBy, null);
  assert.equal(item.result.length, 300);
  assert.equal(item.completedAt, T(1));
});
