// #1426 重写 test_console_task_card_durations.mjs（B+C 类 11）。
// 规格（#702 任务卡耗时两段式）：排队=created→claimed、
// 执行=claimed→completed/现在，各为带标签独立片段
// .task-dur，顺序排队在前；优先服务端 claimSecs/workSecs，
// 缺失由时间戳推算；排队中执行段为「—」；未知/负时长
// 显示「—」不崩。看板已完成列同口径（secs 格式）。
// 原测试绑 console-ui-702.html.b64 与 console-v79.html
// 历史文件名、task-dur 精确计数 5、逆向还原逐字节一致、
// CDP 固定视口高度 1350，且 vm 沙箱依赖清单写死——
// 对 console-v191 实跑 2 过/6 红/1 跳（jst 已改走
// timeHtml、renderBoard 新增 boardNarrativeText 等依赖，
// 沙箱缺桩即红，与耗时规格无关）。本重写只测耗时规格
// 本身：纯函数边界手算 + taskHtml 闭包行为 + 看板渲染
// 两段；无关依赖一律桩掉，不绑历史文件/计数/像素。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
// （缺省 ../console/console.html。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console.html not found; set CONSOLE_HTML");
}
const HTML = loadHtml();
// 花括号配对提取函数/闭包原文，测真实代码而非副本。
function extractBalanced(src, startIdx) {
  let i = src.indexOf("{", startIdx), depth = 0;
  assert.ok(i > 0, "找不到函数体");
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}" && --depth === 0) return src.slice(startIdx, j + 1);
  }
  throw new Error("花括号不配对");
}
function extractFunction(src, name) {
  const m = new RegExp(`function ${name}\\s*\\(`).exec(src);
  assert.ok(m, `找不到 function ${name}`);
  return extractBalanced(src, m.index);
}
function extractConst(src, name) {
  const s = src.indexOf(`const ${name} = `);
  assert.ok(s >= 0, `找不到 const ${name}`);
  const e = src.indexOf("\n", s);
  return src.slice(s, e < 0 ? undefined : e);
}
// 成员详情 taskHtml 是 renderMemberDetail 内闭包：提取
// 其 const 定义原文（到配对的 "};"），桩掉 taskLine/jst。
function extractTaskHtml(src) {
  const s = src.indexOf("const taskHtml = (t, isDone) => {");
  assert.ok(s >= 0, "找不到 taskHtml 闭包");
  return extractBalanced(src, s) + ";";
}
let fakeNowMs = Date.parse("2026-12-09T02:00:00.000Z");
class FakeDate extends Date { static now() { return fakeNowMs; } }
function makeCtx(extra = {}) {
  const ctx = {
    Date: FakeDate, Math, console,
    esc: undefined, // 由真实 esc 覆盖
    jst: (iso) => (iso ? "T" : "—"),
    timeHtml: (iso) => (iso ? "T" : "—"),
    taskLine: (t, meta) => meta,
    avatarHtml: () => "",
    hl: (s) => String(s ?? ""),
    bdBulkSelected: new Set(), autoReassignedIds: new Set(),
    boardResults: null, boardVisibleLimit: 100,
    boardFilter: { agent: "", q: "" },
    boardNarrativeText: () => "",
    boardIncrementalModel: (lens) => ({ caps: lens.slice(), hasMore: false }),
    emptyStateHtml: () => "",
    renderBoardMore: () => {}, bdBulkSyncBar: () => {},
    fmtNum: (n) => String(n),
    document: { querySelectorAll: () => [] },
    ...extra,
  };
  vm.createContext(ctx);
  vm.runInContext([
    extractConst(HTML, "esc"), extractConst(HTML, "secs"),
    extractFunction(HTML, "fmtDur"), extractFunction(HTML, "taskLine"),
    extractFunction(HTML, "boardMeta"),
    extractFunction(HTML, "setBoardHeader"),
    extractFunction(HTML, "renderBoard"),
    extractTaskHtml(HTML),
    "globalThis.__api = { fmtDur, secs, taskHtml, renderBoard };",
  ].join("\n"), ctx);
  return ctx;
}
const segs = (html) =>
  [...html.matchAll(/<span class="task-dur">([^<]*)<\/span>/g)].map((m) => m[1]);

test("fmtDur 边界手算：秒/分/小时/天进位与向下取整", () => {
  const { fmtDur } = makeCtx().__api;
  // 手算：0→0秒；999ms 不足 1 秒→0秒；59s→59秒；
  // 60s→1分0秒；3599s=59分59秒；3600s→1小时0分；
  // 86399s=23小时59分（秒丢弃）；86400s→1天0小时；
  // 90061s=1天1小时（分秒丢弃）。
  const cases = [[0, "0秒"], [999, "0秒"], [59000, "59秒"],
    [60000, "1分0秒"], [3599000, "59分59秒"], [3600000, "1小时0分"],
    [86399000, "23小时59分"], [86400000, "1天0小时"],
    [90061000, "1天1小时"]];
  for (const [ms, want] of cases) assert.equal(fmtDur(ms), want, `fmtDur(${ms})`);
});

test("secs 边界手算与未知值：null→—、0、59/60 进位", () => {
  const { secs } = makeCtx().__api;
  assert.equal(secs(null), "—");
  assert.equal(secs(undefined), "—");
  assert.equal(secs(0), "0 秒");
  assert.equal(secs(59), "59 秒");
  assert.equal(secs(60), "1 分 0 秒");
  assert.equal(secs(125), "2 分 5 秒"); // 125=2*60+5
});

test("详情已完成卡：claimSecs/workSecs 优先于时间戳，两段有序", () => {
  const { taskHtml } = makeCtx().__api;
  // 时间戳推算 would be 999s/999s，字段给 45/125 须以字段为准。
  const html = taskHtml({
    id: 1, status: "done", claimSecs: 45, workSecs: 125,
    createdAt: "2026-12-09T00:00:00.000Z",
    claimedAt: "2026-12-09T00:16:39.000Z",
    completedAt: "2026-12-09T00:33:18.000Z",
  }, true);
  assert.deepEqual(segs(html), ["排队 45秒", "执行 2分5秒"]);
});

test("详情已完成卡无字段由时间戳推算；缺时间戳显示—不崩", () => {
  const { taskHtml } = makeCtx().__api;
  const html = taskHtml({
    id: 2, status: "done",
    createdAt: "2026-12-09T01:00:00.000Z",
    claimedAt: "2026-12-09T01:00:45.000Z",   // 排队 45 秒
    completedAt: "2026-12-09T01:02:50.000Z", // 执行 125 秒
  }, true);
  assert.deepEqual(segs(html), ["排队 45秒", "执行 2分5秒"]);
  const bare = taskHtml({ id: 3, status: "done" }, true);
  assert.deepEqual(segs(bare), ["排队 —", "执行 —"]);
  // 负时长（时钟倒挂）同样显示—，不出现负数。
  const neg = taskHtml({
    id: 4, status: "done",
    createdAt: "2026-12-09T01:02:00.000Z",
    claimedAt: "2026-12-09T01:00:00.000Z",
    completedAt: "2026-12-09T01:01:00.000Z",
  }, true);
  assert.deepEqual(segs(neg), ["排队 —", "执行 1分0秒"]);
});

test("进行中执行段随现在走、排队段不动；排队中执行段—", () => {
  const { taskHtml } = makeCtx().__api;
  const claimed = {
    id: 5, status: "claimed", claimSecs: 300,
    createdAt: "2026-12-09T01:53:30.000Z",
    claimedAt: "2026-12-09T01:58:30.000Z",
  };
  fakeNowMs = Date.parse("2026-12-09T02:00:00.000Z"); // 领取后 90 秒
  assert.deepEqual(segs(taskHtml(claimed, false)),
    ["排队 5分0秒", "执行 1分30秒"]);
  fakeNowMs = Date.parse("2026-12-09T02:01:00.000Z"); // 再过 60 秒
  assert.deepEqual(segs(taskHtml(claimed, false)),
    ["排队 5分0秒", "执行 2分30秒"]);
  const queued = {
    id: 6, status: "queued",
    createdAt: "2026-12-09T01:59:00.000Z",
  };
  // 现在 02:01，排队 120 秒；未领取执行段—。
  assert.deepEqual(segs(taskHtml(queued, false)),
    ["排队 2分0秒", "执行 —"]);
});

test("看板已完成列同口径两段；缺字段显示—；内联 JS 可编译", () => {
  const cols = {};
  const ctx = makeCtx({
    state: {
      counts: { queued: 0, claimed: 0, done: 2 },
      queued: [], claimed: [],
      done: [
        { id: 7, title: "甲", status: "done", assignee: "worker-01",
          claimedBy: "worker-01", completedAt: "2026-12-09T01:02:50.000Z",
          claimSecs: 45, workSecs: 125, review: "approved", result: "ok" },
        { id: 8, title: "乙", status: "done", assignee: "worker-02",
          claimedBy: "worker-02", completedAt: "2026-12-09T01:02:50.000Z",
          review: "pending", result: "" },
      ],
    },
    $: (id) => (cols[id] ??= { innerHTML: "", textContent: "" }),
  });
  ctx.__api.renderBoard();
  const doneHtml = cols["col-d"].innerHTML;
  assert.deepEqual(segs(doneHtml),
    ["排队 45 秒", "执行 2 分 5 秒", "排队 —", "执行 —"]);
  const scripts = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1]);
  assert.ok(scripts.length >= 1, "应含内联 script");
  for (const s of scripts) new vm.Script(s); // 编译失败即抛
});
