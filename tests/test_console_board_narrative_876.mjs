// 任务 #876：看板叙事摘要（看板页顶当日进展一句）。
// 用法：node tests/test_console_board_narrative_876.mjs [console.html 路径]
// 缺省测仓库 ../console.html（现行版，#1015 改指；原缺省 console-v116.html 已删）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console", "console.html");
const html = readFileSync(target, "utf8");

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

const m = html.match(/\/\* board-narrative-876:start \*\/([\s\S]*?)\/\* board-narrative-876:end \*\//);
check("存在 board-narrative-876 纯函数块", !!m);
// #1015：#951 后纯函数块依赖同页 fmtTimeAbs（东京日界走它），抽取时一并带上其定义。
const fmtM = html.match(/const fmtTimeAbs = t => \{[\s\S]*?\n\};/);
check("存在 fmtTimeAbs 定义（纯函数块依赖）", !!fmtM);
let api = null;
if (m && fmtM) {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fmtM[0] + "\n" + m[1] + "\nthis.__api = { boardTokyoDay, boardNarrativeStats, boardNarrativeText };", ctx);
  api = ctx.__api;
}
check("纯函数可运行", !!api);

// 固定 now：2026-12-11T03:00:00Z = Asia/Tokyo 2026-12-11 12:00
const NOW = Date.parse("2026-12-11T03:00:00Z");
const stats = st => api && api.boardNarrativeStats(st, NOW);
const text = st => api && api.boardNarrativeText(st, NOW);

// 今日完成计数（completedAt 落在东京当日）
const s1 = stats({ done: [
  { completedAt: "2026-12-11T01:00:00Z", review: "approved" },
  { completedAt: "2026-12-10T16:00:00Z", review: "approved" }, // JST 12-11 01:00
  { completedAt: "2026-12-09T16:00:00Z", review: "approved" }, // JST 12-10
], queued: [], claimed: [] });
check("今日完成计数正确", !!s1 && s1.todayDone === 2);

// 东京日界：UTC 前一日 14:59Z = JST 当日 23:59 不计；15:00Z = JST 次日 00:00 计入
const s2 = stats({ done: [
  { completedAt: "2026-12-10T14:59:00Z", review: "approved" },
  { completedAt: "2026-12-10T15:00:00Z", review: "approved" },
], queued: [], claimed: [] });
check("东京日界（UTC 前一日晚间完成件不计入今日）", !!s2 && s2.todayDone === 1);
check("boardTokyoDay 用 Asia/Tokyo", !!api && api.boardTokyoDay(Date.parse("2026-12-10T15:00:00Z")) === "2026-12-11");

// completedAt 缺失时用 updatedAt
const s3 = stats({ done: [{ updatedAt: "2026-12-11T02:00:00Z", review: "approved" }], queued: [], claimed: [] });
check("completedAt 缺失用 updatedAt", !!s3 && s3.todayDone === 1);

// done 最近 20 件全为今日 → 只能确证下限，文案「至少」
const full = Array.from({ length: 20 }, () => ({ completedAt: "2026-12-11T01:00:00Z", review: "approved" }));
check("20 件全今日时文案为至少", !!api && text({ done: full, queued: [], claimed: [] }).includes("今日已完成至少 20 件"));
const notFull = full.slice(0, 19).concat([{ completedAt: "2026-12-09T01:00:00Z", review: "approved" }]);
check("20 件含非今日时计数确切无至少", !!api && text({ done: notFull, queued: [], claimed: [] }).includes("今日已完成 19 件"));

// 卡住：claimed 超 30 分钟 + queued 超 30 分钟合并；恰好 30 分钟不算超
const s4 = stats({ done: [], claimed: [
  { claimedAt: "2026-12-11T02:29:00Z" }, // 31 分钟
  { claimedAt: "2026-12-11T02:30:00Z" }, // 恰好 30 分钟
  { claimedAt: "2026-12-11T02:50:00Z" }, // 10 分钟
], queued: [
  { createdAt: "2026-12-11T01:00:00Z" }, // 2 小时
  { createdAt: "2026-12-11T02:59:00Z" },
] });
check("卡住计数正确（claimed+queued，超 30 分钟）", !!s4 && s4.stuck === 2);
check("有卡住文案", !!api && text({ done: [], claimed: [{ claimedAt: "2026-12-11T01:00:00Z" }], queued: [] }).includes("1 件卡住超 30 分钟"));

// 无卡住 / 待审为 0 的文案变化
const t0 = text({ done: [{ completedAt: "2026-12-11T01:00:00Z", review: "approved" }], queued: [], claimed: [] });
check("无卡住文案变化", !!t0 && t0.includes("无卡住项") && !t0.includes("0 件卡住"));
check("待审为 0 文案变化", !!t0 && t0.includes("无待审") && !t0.includes("0 件待审"));
check("今日暂无完成文案", !!api && text({ done: [], queued: [], claimed: [] }).startsWith("今日暂无完成"));

// 待审由 done.review 推导（非 approved/rejected）
const s5 = stats({ done: [
  { completedAt: "2026-12-11T01:00:00Z", review: "approved" },
  { completedAt: "2026-12-11T01:00:00Z", review: "rejected" },
  { completedAt: "2026-12-11T01:00:00Z", review: "pending" },
  { completedAt: "2026-12-11T01:00:00Z" },
], queued: [], claimed: [] });
check("待审数由 review 字段推导", !!s5 && s5.pending === 2);
check("待审文案", !!api && text({ done: [{ completedAt: "2026-12-11T01:00:00Z", review: "pending" }], queued: [], claimed: [] }).includes("1 件待审"));

// state 有现成待审字段时优先用它
const s6 = stats({ review: { pending: 7 }, done: [{ completedAt: "2026-12-11T01:00:00Z", review: "pending" }], queued: [], claimed: [] });
check("现成待审字段优先", !!s6 && s6.pending === 7);

// 数字不写死：换桩数据文案随变
const ta = text({ done: [{ completedAt: "2026-12-11T01:00:00Z", review: "pending" }], queued: [], claimed: [] });
const tb = text({ done: [
  { completedAt: "2026-12-11T01:00:00Z", review: "pending" },
  { completedAt: "2026-12-11T01:30:00Z", review: "pending" },
  { completedAt: "2026-12-11T02:00:00Z", review: "pending" },
], queued: [{ createdAt: "2026-12-11T01:00:00Z" }], claimed: [] });
check("数字不写死（换桩数据文案随变）", !!ta && !!tb && ta !== tb && tb.includes("今日已完成 3 件") && tb.includes("3 件待审"));

// 千分位
const manyQueued = Array.from({ length: 1234 }, () => ({ createdAt: "2026-12-11T01:00:00Z" }));
check("数字千分位", !!api && text({ done: [], queued: manyQueued, claimed: [] }).includes("1,234 件卡住"));

// 坏数据不抛错
check("null/空 state 安全", !!api && text(null).includes("今日暂无完成") && text({}).includes("无卡住项"));
const s7 = stats({ done: [{ completedAt: "不是时间" }, null], queued: [{ createdAt: "" }], claimed: [{}] });
check("无效时间忽略", !!s7 && s7.todayDone === 0 && s7.stuck === 0);

// 页面结构：叙事行在看板页顶、筛选条（board-agent）上方，一行低权重文本
const idxNarr = html.indexOf('id="board-narrative"');
const idxFilter = html.indexOf('id="board-agent"');
const idxBoard = html.indexOf('data-pane="board"');
check("看板页顶有叙事摘要行", idxNarr > idxBoard && idxBoard >= 0);
check("叙事行在筛选条上方", idxNarr >= 0 && idxFilter > idxNarr);
check("叙事行样式沿用 text-dim 且无新色值", html.includes('class="text-dim board-narrative"') &&
  /\.board-narrative\{[^}]*\}/.test(html) && !/\.board-narrative\{[^}]*#[0-9a-fA-F]{3,8}/.test(html));
check("renderBoard 接线实时拼文案", /renderBoard\(\)\{[\s\S]{0,300}board-narrative[\s\S]{0,200}boardNarrativeText\(state, Date\.now\(\)\)/.test(html));
check("既有筛选元素 id 未删", html.includes('id="board-q"') && html.includes('id="board-counts"') && html.includes('id="col-q"'));

// 内联 JS 可编译
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(x => x[1]).filter(s => s.trim());
let compiles = scripts.length > 0;
for (const s of scripts) { try { new vm.Script(s); } catch { compiles = false; } }
check("内联 JS 可编译（" + scripts.length + " 段）", compiles);

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
