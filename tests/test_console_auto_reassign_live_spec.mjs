// #1330 重写 tests/test_console_auto_reassign_live.mjs
// （B 类，src_asserts 18）。
// 规格（#647/#661/#819）：自动改派前先问询、等 10 分钟；问询后
// 成员有进度（message.send/file.put 等）则不改派并顺延；等待期
// 内不重复问询、不改派；超时无动静才继续改派。预取消核查：
// 原成员最近 10 分钟内有进度事件（file.put/message.send/
// task.claim/task.complete）则暂缓，无则照常；未来/非法时间、
// 他人事件、无关类型不算进度。原测试把服务端单件拷到临时目录
// 起进程（现行 v132 有同目录模块导入，单件拷贝直接崩），且含
// 相对 v69 基线的 diff 范围/源码逐字断言；本重写原地导入服务端
// 导出的关卡纯函数，只测判定规格，不起进程、不联网。
// 运行：SERVER_UNDER_TEST=<server.mjs> node --test 本文件
// （缺省 ../console/server.mjs；服务端须与同目录模块一起在位。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
// 导入前把数据文件指到临时目录，避免碰任何真实路径。
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "reassign-spec-"));
process.env.GHOSTBUS_DATA = path.join(tmp, "ghostbus-data.json");
const serverPath = process.env.SERVER_UNDER_TEST
  ? path.resolve(process.env.SERVER_UNDER_TEST)
  : path.join(HERE, "..", "console", "server.mjs");
const srv = await import(pathToFileURL(serverPath).href);
const { findRecentProgress, autoReassignInquiryGate,
  AUTO_REASSIGN_RECENT_PROGRESS_MS, AUTO_REASSIGN_INQUIRY_WAIT_MS } = srv;
const NOW = Date.parse("2027-02-01T00:00:00.000Z");
const agoMin = (m) => new Date(NOW - m * 60000).toISOString();
const ev = (actor, type, at) => ({ actor, type, at });

test("常量规格：问询等待与近期进度窗口均为 10 分钟量级", () => {
  assert.ok(AUTO_REASSIGN_INQUIRY_WAIT_MS >= 5 * 60000);
  assert.ok(AUTO_REASSIGN_RECENT_PROGRESS_MS >= 5 * 60000);
  assert.ok(AUTO_REASSIGN_INQUIRY_WAIT_MS <= 30 * 60000);
});

test("近期进度：窗口内四类事件认，取最新一条", () => {
  const d = { events: [
    ev("worker-01", "message.send", agoMin(9)),
    ev("worker-01", "file.put", agoMin(2)),
    ev("worker-01", "task.claim", agoMin(5)),
  ] };
  const p = findRecentProgress(d, "worker-01", NOW);
  assert.equal(p.type, "file.put");
  assert.equal(p.at, agoMin(2));
  for (const type of ["file.put", "message.send",
      "task.claim", "task.complete"]) {
    assert.ok(findRecentProgress(
      { events: [ev("w", type, agoMin(1))] }, "w", NOW), type);
  }
});

test("近期进度负面：超窗/未来/非法/他人/无关类型/空 holder 不算", () => {
  const cases = [
    [ev("worker-01", "file.put", agoMin(11))],
    [ev("worker-01", "file.put", agoMin(-1))],
    [ev("worker-01", "file.put", "not-a-date")],
    [ev("worker-02", "file.put", agoMin(1))],
    [ev("worker-01", "task.create", agoMin(1))],
    [null, {}, ev("worker-01", "file.put", null)],
  ];
  for (const events of cases)
    assert.equal(findRecentProgress({ events }, "worker-01", NOW), null);
  assert.equal(findRecentProgress({ events: [] }, "", NOW), null);
  assert.equal(findRecentProgress({}, "worker-01", NOW), null);
  assert.equal(findRecentProgress({ events: [] }, "worker-01", NaN), null);
});

test("问询关卡：等待期内不改派（inquiry-waiting）", async () => {
  const state = { inquiries: { "42": { at: agoMin(3),
    waitUntil: new Date(NOW + 7 * 60000).toISOString() } } };
  const r = await autoReassignInquiryGate(state, { events: [] },
    { id: 42, claimedBy: "worker-01" }, "task-stuck", "卡住", NOW);
  assert.equal(r.decision, "wait");
  assert.equal(r.result.outcome, "inquiry-waiting");
  assert.ok(state.inquiries["42"], "等待记录保留");
});

test("问询关卡：问询后有进度则不改派并顺延（inquiry-answered）", async () => {
  const state = { inquiries: { "43": { at: agoMin(5),
    waitUntil: new Date(NOW + 5 * 60000).toISOString() } } };
  const d = { events: [ev("worker-01", "message.send", agoMin(1))] };
  const r = await autoReassignInquiryGate(state, d,
    { id: 43, claimedBy: "worker-01" }, "task-stuck", "卡住", NOW);
  assert.equal(r.decision, "wait");
  assert.equal(r.result.outcome, "inquiry-answered");
  assert.equal(state.inquiries["43"], undefined, "问询记录清除");
  assert.ok(state.progress["43"], "进度顺延记录在位");
});

test("问询关卡：超时无动静才继续改派（proceed）", async () => {
  const state = { inquiries: { "44": { at: agoMin(15),
    waitUntil: agoMin(5) } } };
  const r = await autoReassignInquiryGate(state, { events: [] },
    { id: 44, assignee: "worker-01" }, "member-silent", "静默", NOW);
  assert.equal(r.decision, "proceed");
  assert.equal(state.inquiries["44"], undefined);
});
