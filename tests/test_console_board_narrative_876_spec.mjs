// #1322 重写 tests/test_console_board_narrative_876.mjs（B 类，src_asserts 20）。
// 规格（#876）：看板页顶叙事一句——今日完成（东京当日，done 最近
// 20 件全今日时用「至少」下限）、卡住（claimed/queued 超 30 分钟
// 合并，恰 30 分钟不算）、待审（现成字段优先，否则由 review
// 推导）；零值文案变化；数字千分位；坏数据不抛错。原测试缺省绑
// console-v116.html 历史文件，且只抽标记块、漏抽 fmtTimeAbs/
// fmtNum 依赖，对 v191 直接 ReferenceError exit 1；另逐字断言
// class 与 renderBoard 接线正则。本重写抽函数与依赖实跑，固定
// 注入时刻手算东京日界，新数据构造，不抄实现输出。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html"),
    path.join(HERE, "..", "console-v191.html"),
    path.join(HERE, "console-v191.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
const html = loadHtml();
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
function extractConst(src, name) {
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `常量 ${name} 应存在`);
  let depth = 0, seenBrace = false;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "{") { depth++; seenBrace = true; }
    else if (src[i] === "}") depth--;
    else if (src[i] === ";" && depth === 0) return src.slice(start, i + 1);
    if (seenBrace && depth === 0 && src[i] === "}") {
      return src.slice(start, src.indexOf(";", i) + 1);
    }
  }
  throw new Error(`常量 ${name} 抽取失败`);
}
const api = new Function(
  [extractConst(html, "fmtTimeAbs"), extractConst(html, "fmtNum"),
   extractFn(html, "boardTokyoDay"), extractFn(html, "boardNarrativeStats"),
   extractFn(html, "boardNarrativeText"),
   "return { boardTokyoDay, boardNarrativeStats, boardNarrativeText };"].join("\n"))();
// 固定 now：2027-01-15T03:00:00Z = 东京 2027-01-15 12:00
const NOW = Date.parse("2027-01-15T03:00:00Z");
const stats = (st) => api.boardNarrativeStats(st, NOW);
const text = (st) => api.boardNarrativeText(st, NOW);

test("今日完成：东京当日计数、日界、completedAt 缺失回退 updatedAt", () => {
  assert.equal(api.boardTokyoDay(Date.parse("2027-01-14T15:00:00Z")), "2027-01-15",
    "UTC 15:00 = 东京次日 00:00");
  assert.equal(api.boardTokyoDay(Date.parse("2027-01-14T14:59:59Z")), "2027-01-14",
    "日界前一秒仍前一日");
  const s = stats({ done: [
    { completedAt: "2027-01-15T01:00:00Z", review: "approved" },
    { completedAt: "2027-01-14T16:00:00Z", review: "approved" }, // 东京 01-15 01:00
    { completedAt: "2027-01-14T14:59:00Z", review: "approved" }, // 东京 01-14 23:59
    { updatedAt: "2027-01-15T02:00:00Z", review: "approved" },
  ], queued: [], claimed: [] });
  assert.equal(s.todayDone, 3, "手算：前两件+回退件=3，日界外不计");
});

test("下限文案：20 件全今日用至少，含非今日则确切计数", () => {
  const full = Array.from({ length: 20 }, () =>
    ({ completedAt: "2027-01-15T01:00:00Z", review: "approved" }));
  assert.ok(text({ done: full, queued: [], claimed: [] }).includes("今日已完成至少 20 件"));
  const mixed = full.slice(0, 19).concat(
    [{ completedAt: "2027-01-13T01:00:00Z", review: "approved" }]);
  const t = text({ done: mixed, queued: [], claimed: [] });
  assert.ok(t.includes("今日已完成 19 件") && !t.includes("至少"), "确切计数无至少");
});

test("卡住：超 30 分钟合并计数，恰 30 分钟与未来时刻不算", () => {
  const s = stats({ done: [], claimed: [
    { claimedAt: "2027-01-15T02:29:59Z" }, // 30 分 01 秒
    { claimedAt: "2027-01-15T02:30:00Z" }, // 恰 30 分钟
    { claimedAt: "2027-01-15T03:10:00Z" }, // 未来
  ], queued: [
    { createdAt: "2027-01-15T00:00:00Z" }, // 3 小时
    { createdAt: "2027-01-15T02:59:00Z" },
  ]});
  assert.equal(s.stuck, 2, "手算：claimed 1 + queued 1");
  assert.ok(text({ done: [], queued: [], claimed: [{ claimedAt: "2027-01-15T01:00:00Z" }] })
    .includes("1 件卡住超 30 分钟"));
});

test("待审：现成字段优先，否则 review 推导；零值文案", () => {
  const done = [
    { completedAt: "2027-01-15T01:00:00Z", review: "approved" },
    { completedAt: "2027-01-15T01:00:00Z", review: "rejected" },
    { completedAt: "2027-01-15T01:00:00Z", review: "pending" },
    { completedAt: "2027-01-15T01:00:00Z" },
  ];
  assert.equal(stats({ done, queued: [], claimed: [] }).pending, 2, "非批准/驳回即待审");
  assert.equal(stats({ review: { pending: 9 }, done, queued: [], claimed: [] }).pending, 9,
    "现成字段优先");
  const t0 = text({ done: [done[0]], queued: [], claimed: [] });
  assert.ok(t0.includes("无卡住项") && t0.includes("无待审"), "零值文案变化");
  assert.ok(text({ done: [], queued: [], claimed: [] }).startsWith("今日暂无完成"));
});

test("负面与千分位：坏数据不抛错，大数字千分位", () => {
  assert.ok(text(null).includes("今日暂无完成"));
  assert.ok(text({}).includes("无卡住项"));
  const s = stats({ done: [{ completedAt: "不是时间" }, null],
    queued: [{ createdAt: "" }], claimed: [{}] });
  assert.equal(s.todayDone, 0); assert.equal(s.stuck, 0);
  const many = Array.from({ length: 1234 }, () => ({ createdAt: "2027-01-15T01:00:00Z" }));
  assert.ok(text({ done: [], queued: many, claimed: [] }).includes("1,234 件卡住"),
    "千分位手算");
});
