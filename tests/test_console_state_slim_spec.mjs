// #1422 重写 test_console_state_slim.mjs（C 类 1）。
// 规格（/api/state 瘦身投影）：counts 按状态计数且
// total 为全部任务数；queued/claimed 只带摘要字段；
// done 按 updatedAt 倒序最多 20 条，result 截 120 字，
// review 无记录为 pending；成员墙排除 console 与已
// 归档，online 为 120 秒内、present 为 10 分钟内有
// lastSeenAt，在办任务带事件里的 claimedAt；messages
// urgent 在前、组内时间倒序、最多 10 条、body 截
// 200 字，urgency 过滤只留同级；events 只留末 25 条；
// 缺字段时回空集合/零计数不抛错。
// 原测试绑已不存在的 server-state-slim.mjs/v59 布局、
// 31 任务/200 文件/seq 3598 精确计数、体积占比与大
// 文件计时；本重写抽现行 buildStateFromData 及
// urgencyOf/sortMessages/reviewOf/isArchived，余依赖
// 用桩，期望手算。缓存读次/HTTP 层未搬运（见报告）。
// 运行：SERVER_MJS=<server.mjs> node --test 本文件
// （缺省 ../console/server.mjs。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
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
const src = [
  grab(/function reviewOf\(reviews, id\) \{[\s\S]*?\n\}/, "reviewOf"),
  grab(/function isArchived\(a\) \{[\s\S]*?\n\}/, "isArchived"),
  grab(/function urgencyOf\(m\) \{[\s\S]*?\n\}/, "urgencyOf"),
  grab(/function sortMessages\(list\) \{[\s\S]*?\n\}/, "sortMessages"),
  grab(/function buildStateFromData\(d, urgencyFilter\) \{[\s\S]*?\n\}/, "buildStateFromData"),
].join("\n");
// 桩：档案/停派/评审/用量/文件摘要/工作区列表非本规格对象。
let reviews = {};
const api = new Function(
  "readProfiles", "readDispatchPause", "profileView", "avatarUrlFor",
  "isDispatchPaused", "readReviewsCounted", "relayFilesSummary",
  "readUsage", "wsList", "CONSOLE_AGENT", "ONLINE_MS", "PRESENT_MS",
  src + "\nreturn { buildStateFromData };")(
  () => ({}), () => [],
  () => ({ displayName: "", position: "", account: "" }),
  () => "", () => false, () => reviews,
  (d) => ({ total: Object.keys(d.files || {}).length }),
  () => ({ members: [] }), () => [],
  "console", 120 * 1000, 10 * 60 * 1000);
const T = (min) => new Date(Date.UTC(2026, 0, 1, 0, min)).toISOString();
function baseData() {
  const tasks = [
    { id: 1, title: "q1", assignee: "w1", status: "queued", createdAt: T(1), updatedAt: T(1) },
    { id: 2, title: "q2", assignee: "w1", status: "queued", createdAt: T(2), updatedAt: T(2) },
    { id: 3, title: "c3", assignee: "w1", claimedBy: "w1", status: "claimed", createdAt: T(3), updatedAt: T(4) },
    { id: 4, title: "x4", assignee: "w1", status: "cancelled", createdAt: T(4), updatedAt: T(4) },
  ];
  // 22 条 done，updatedAt 随 id 递增：倒序取 20 条应为 124..105。
  for (let id = 103; id <= 124; id++)
    tasks.push({ id, title: "d" + id, assignee: "w1", claimedBy: "w1",
      status: "done", createdAt: T(id - 100), updatedAt: T(id - 80),
      result: "r".repeat(150) });
  return { seq: 77, workspace: "ws-x", tasks, agents: [], messages: [],
    events: [], files: { "a.txt": { bytes: 3 } } };
}

test("counts/队列投影：手算计数，done 倒序截 20", () => {
  reviews = {};
  const st = api.buildStateFromData(baseData(), null);
  assert.equal(st.seq, 77);
  assert.equal(st.workspace, "ws-x");
  // 2 queued + 1 claimed + 22 done + 1 cancelled = 26。
  assert.deepEqual(st.counts,
    { queued: 2, claimed: 1, done: 22, cancelled: 1, total: 26 });
  assert.deepEqual(st.queued.map((t) => t.id), [1, 2]);
  assert.deepEqual(Object.keys(st.queued[0]).sort(),
    ["assignee", "createdAt", "id", "title"]);
  assert.deepEqual(st.claimed.map((t) => t.id), [3]);
  assert.deepEqual(st.done.map((t) => t.id),
    Array.from({ length: 20 }, (_, i) => 124 - i));
  assert.equal(st.relayFiles.total, 1);
});

test("done 评审/截断/耗时：无记录 pending，result 截 120", () => {
  reviews = { "124": { status: "approved" } };
  const d = baseData();
  d.events = [{ seq: 9, at: T(30), type: "task.claim",
    summary: "task #124 claimed by w1" }];
  const st = api.buildStateFromData(d, null);
  const top = st.done[0];
  assert.equal(top.id, 124);
  assert.equal(top.review, "approved");
  assert.equal(st.done[1].review, "pending");
  assert.equal(top.result.length, 120);
  // createdAt=T(24)，claimedAt=T(30)，completedAt=T(44)。
  assert.equal(top.claimSecs, 360);
  assert.equal(top.workSecs, 840);
  assert.equal(st.done[1].claimedAt, null);
  assert.equal(st.done[1].claimSecs, null);
});

test("成员墙：排除 console/归档，online/present 阈值与在办", () => {
  reviews = {};
  const ago = (s) => new Date(Date.now() - s * 1000).toISOString();
  const d = baseData();
  d.agents = [
    { name: "w1", role: "worker", lastSeenAt: ago(60) },
    { name: "w2", role: "worker", lastSeenAt: ago(300) },
    { name: "w3", role: "worker", lastSeenAt: ago(3600) },
    { name: "console", role: "console", lastSeenAt: ago(10) },
    { name: "old", role: "worker", archived: true, lastSeenAt: ago(10) },
  ];
  d.events = [{ seq: 5, at: T(9), type: "task.claim",
    summary: "task #3 claimed by w1" }];
  const st = api.buildStateFromData(d, null);
  assert.deepEqual(st.agents.map((a) => a.name), ["w1", "w2", "w3"]);
  assert.deepEqual(st.agents.map((a) => [a.online, a.present]),
    [[true, true], [false, true], [false, false]]);
  assert.deepEqual(st.agents[0].currentTasks,
    [{ id: 3, title: "c3", claimedAt: T(9) }]);
  assert.deepEqual(st.agents[1].currentTasks, []);
});

test("messages/events：urgent 在前倒序截 10，events 末 25", () => {
  reviews = {};
  const d = baseData();
  d.messages = [];
  for (let id = 1; id <= 12; id++)
    d.messages.push({ id, from: "chovy", to: "w1", createdAt: T(id),
      body: "b".repeat(250), ...(id === 2 ? { urgency: "urgent" } : {}) });
  d.events = Array.from({ length: 30 }, (_, i) =>
    ({ seq: i + 1, at: T(i), actor: "w1", type: "message.send", summary: "e" + (i + 1) }));
  const st = api.buildStateFromData(d, null);
  // urgent 的 2 在前，其余按时间倒序 12..4，共 10 条。
  assert.deepEqual(st.messages.map((m) => m.id),
    [2, 12, 11, 10, 9, 8, 7, 6, 5, 4]);
  assert.equal(st.messages[0].body.length, 200);
  assert.equal(st.messages[0].urgency, "urgent");
  assert.equal(st.messages[1].urgency, "normal");
  assert.equal(st.events.length, 25);
  assert.equal(st.events[0].seq, 6);
  assert.equal(st.events[24].seq, 30);
});

test("urgency 过滤：urgent 只留紧急，未知过滤回空", () => {
  reviews = {};
  const d = baseData();
  d.messages = [
    { id: 1, from: "a", createdAt: T(1), body: "x" },
    { id: 2, from: "a", createdAt: T(2), body: "y", urgency: "urgent" },
    { id: 3, from: "a", createdAt: T(3), body: "z", urgency: "urgent" },
  ];
  assert.deepEqual(
    api.buildStateFromData(d, "urgent").messages.map((m) => m.id), [3, 2]);
  assert.deepEqual(api.buildStateFromData(d, "bogus").messages, []);
  assert.equal(api.buildStateFromData(d, null).messages.length, 3);
});

test("边界/负面：空数据与缺字段回空集合不抛错", () => {
  reviews = {};
  const st = api.buildStateFromData({}, null);
  assert.deepEqual(st.counts,
    { queued: 0, claimed: 0, done: 0, cancelled: 0, total: 0 });
  assert.deepEqual([st.agents, st.queued, st.claimed, st.done,
    st.messages, st.events], [[], [], [], [], [], []]);
  assert.equal(st.workspace, null);
  const d = baseData();
  d.tasks = [{ id: 1, title: "d", status: "done",
    createdAt: T(1), updatedAt: T(2) }];
  d.messages = [{ id: 1, from: "a", createdAt: T(1) }];
  const st2 = api.buildStateFromData(d, null);
  assert.equal(st2.done[0].result, "");
  assert.equal(st2.messages[0].body, "");
  assert.equal(st2.messages[0].to, null);
});
