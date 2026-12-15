// #1431 重写 test_console_task_review_live.mjs（C 类 0）。
// 规格：journal 比快照新时，任务轨迹与评审状态核对读
// 实时数据（刚完成任务显示 done 且可过审）；实时必需
// 三路任一失败回落快照（queued 仍拒审、不写留言）；
// journal 不比快照新时不调中转、只读快照；非必需的
// 文件表/journal 消息失败不拖垮实时任务状态。
// 原测试绑 server-v75.mjs 历史布局且整文件复制导入
// （现行服务端有同级模块导入，复制即崩）；本重写抽
// journalIsNewer/readDataLive/taskTimelineLive/
// applyReview 等现行函数，中转/本地评审用 FAKE 桩，
// 期望手算。HTTP 层未搬运（见报告）。
// 运行：SERVER_MJS=<server.mjs> node --test 本文件
// （缺省 ../console/server.mjs。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadServer() {
  const cands = [process.env.SERVER_MJS,
    path.join(HERE, "..", "console", "server.mjs")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("server.mjs not found; set SERVER_MJS");
}
const srcText = loadServer();
function grab(re, name) {
  const m = srcText.match(re);
  assert.ok(m, name + " 应存在");
  return m[0];
}
const fn = (name) =>
  grab(new RegExp("^(?:async )?function " + name + "\\([\\s\\S]*?\\n\\}", "m"), name);
const src = [
  fn("journalIsNewer"), fn("journalStat"),
  grab(/^const _liveCache = .*$/m, "_liveCache"),
  fn("clearLiveCache"), fn("readJournalMessages"), fn("msgTime"),
  fn("mergeJournalMessages"), fn("readDataLive"), fn("urgencyOf"),
  fn("taskTimelineFromData"), fn("taskTimelineLive"), fn("applyReview"),
].join("\n");

// ---- FAKE 桩 ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "review-live-spec-"));
const DATA_FILE = path.join(tmp, "ghostbus-data.json");
const T = (hhmm) => "2026-01-01T" + hhmm + ":00.000Z";
let snapshot, live, busMode, calls, reviews, audits;
function task(id, status, updatedAt) {
  return { id, title: "t" + id, assignee: "worker-02", status,
    createdAt: T("10:00"), updatedAt, claimedBy: "worker-02",
    result: status === "done" ? "done " + id : undefined, comments: [] };
}
function reset(journalNewer = true) {
  snapshot = { seq: 10, agents: [], files: {}, messages: [
      { id: 1, from: "chovy", to: "worker-02", createdAt: T("10:01"), body: "old #7" }],
    tasks: [task(7, "queued", T("10:00")), task(8, "queued", T("10:00"))],
    events: [{ seq: 11, at: T("10:02"), actor: "worker-02",
      type: "task.claim", summary: "task #7 claimed by worker-02" }] };
  live = { agents: [{ name: "worker-02" }],
    tasks: [task(7, "done", T("10:07")), task(8, "queued", T("10:00"))],
    events: [{ seq: 12, at: T("10:07"), actor: "worker-02",
      type: "task.complete", summary: "task #7 completed" }], headSeq: 12 };
  busMode = "ok"; calls = []; reviews = {}; audits = [];
  fs.writeFileSync(DATA_FILE, JSON.stringify(snapshot));
  fs.writeFileSync(DATA_FILE + ".journal",
    JSON.stringify({ v: 1, base: { seq: 10 } }) + "\n" +
    JSON.stringify({ v: 1, gen: 2, a: { messages: { add: [
      { id: 2, from: "chovy", to: "worker-02", createdAt: T("10:07"), body: "live #7" }] } } }) + "\n");
  const snapMs = Date.parse(T("10:00"));
  const jMs = journalNewer ? Date.parse(T("10:07")) : snapMs;
  fs.utimesSync(DATA_FILE, new Date(snapMs), new Date(snapMs));
  fs.utimesSync(DATA_FILE + ".journal", new Date(jMs), new Date(jMs));
  api.clearLiveCache();
}
async function busCall(tool) {
  calls.push(tool);
  if (busMode === "failAll") throw new Error("FAKE bus down");
  if (busMode === "failSync" && tool === "bus_sync") throw new Error("FAKE sync down");
  if (busMode === "failFiles" && tool === "workspace_list_files") throw new Error("FAKE files down");
  if (tool === "bus_agents") return { agents: live.agents };
  if (tool === "bus_list_tasks") return { tasks: live.tasks };
  if (tool === "bus_sync") return { events: live.events, headSeq: live.headSeq, truncated: false };
  if (tool === "workspace_list_files") return { files: [] };
  if (tool === "bus_comment_task") return { ok: true };
  throw new Error("FAKE unknown " + tool);
}
const api = new Function(
  "fs", "DATA_FILE", "readDataCached", "busCall", "CONSOLE_AGENT",
  "INQUIRY_EVENT_MAX", "INQUIRY_EVENT_PAGE", "INQUIRY_EVENT_PAGES",
  "readReviews", "writeReviews", "appendAudit", "readUsage",
  "applyApprovedUsageReport", "writeUsageFile", "USAGE_FILE",
  "fetchTaskForReview", "hasReviewVerdict",
  src + "\nreturn { journalIsNewer, clearLiveCache, taskTimelineLive, applyReview };")(
  fs, DATA_FILE, () => snapshot, busCall, "console", 200, 100, 8,
  () => reviews, (r) => { reviews = r; },
  (action) => audits.push(action), () => ({ members: [] }),
  () => ({ status: "skipped" }), () => {}, path.join(tmp, "usage.json"),
  async () => null, () => false);

test("journal 新+实时已完成：轨迹 done、完成时刻与耗时手算", async () => {
  reset();
  assert.equal(api.journalIsNewer(), true);
  const tl = await api.taskTimelineLive(7);
  assert.equal(tl.status, "done");
  assert.equal(tl.completedAt, T("10:07"));
  assert.equal(tl.result, "done 7");
  // 10:00 建、10:02 领、10:07 完：claim 120s、work 300s。
  assert.equal(tl.claimSecs, 120);
  assert.equal(tl.workSecs, 300);
  assert.ok(tl.events.some((e) => e.type === "task.complete"));
  assert.ok(tl.messages.some((m) => m.body === "live #7"));
});

test("快照 queued、实时 done：评审过审且只写一条留言", async () => {
  reset();
  const r = await api.applyReview(7, "approved", "总管", "");
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.error, null);
  assert.equal(calls.filter((c) => c === "bus_comment_task").length, 1);
  assert.equal(reviews["7"].status, "approved");
});

test("实时全失败回落快照：轨迹 queued、评审拒且不写留言", async () => {
  reset(); busMode = "failAll";
  const tl = await api.taskTimelineLive(7);
  assert.equal(tl.status, "queued");
  assert.equal(tl.completedAt, null);
  api.clearLiveCache();
  const r = await api.applyReview(7, "approved", "总管", "");
  assert.equal(r.ok, false);
  assert.equal(r.error, "task not done");
  assert.equal(calls.filter((c) => c === "bus_comment_task").length, 0);
});

test("排队/不存在/非法评审一律拒，不写留言不写本地", async () => {
  reset();
  for (const args of [[8, "approved", "总管", ""],
                      [999, "approved", "总管", ""],
                      [7, "maybe", "总管", ""],
                      [7, "rejected", "总管", "  "]]) {
    const r = await api.applyReview(...args);
    assert.equal(r.ok, false, JSON.stringify(args));
  }
  assert.equal(calls.filter((c) => c === "bus_comment_task").length, 0);
  assert.deepEqual(reviews, {});
  const tl = await api.taskTimelineLive(8);
  assert.equal(tl.status, "queued");
  assert.equal(await api.taskTimelineLive(999), null);
});

test("journal 不比快照新：不调中转，只读快照", async () => {
  reset(false);
  assert.equal(api.journalIsNewer(), false);
  const tl = await api.taskTimelineLive(7);
  assert.equal(tl.status, "queued");
  assert.deepEqual(calls, []);
  fs.rmSync(DATA_FILE + ".journal");
  assert.equal(api.journalIsNewer(), false);
});

test("部分失败分级：文件表失败仍实时，sync 失败整体回落", async () => {
  reset(); busMode = "failFiles";
  assert.equal((await api.taskTimelineLive(7)).status, "done");
  reset(); busMode = "failSync";
  assert.equal((await api.taskTimelineLive(7)).status, "queued");
  // journal 坏行只拖 messages，任务状态仍实时。
  reset();
  fs.writeFileSync(DATA_FILE + ".journal", "{bad json\n");
  const jMs = Date.parse(T("10:08"));
  fs.utimesSync(DATA_FILE + ".journal", new Date(jMs), new Date(jMs));
  const tl = await api.taskTimelineLive(7);
  assert.equal(tl.status, "done");
  assert.ok(!tl.messages.some((m) => m.body === "live #7"));
});
