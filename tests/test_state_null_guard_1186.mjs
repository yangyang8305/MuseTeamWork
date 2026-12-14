// #1186 state 为空时看板筛选抛错修复测试（含负面用例）
// 运行：CONSOLE_HTML=./console-v187.html node tests/test_state_null_guard_1186.mjs
// 基线对照：CONSOLE_HTML=./baseline.html（应多项失败：renderBoard 等抛 TypeError）
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = process.env.CONSOLE_HTML || path.join(DIR, '..', 'console-v187.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');
let pass = 0, fail = 0;
function check(name, ok, extra = '') {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, extra); }
}
function sliceBetween(startMark, endMark) {
  const a = html.indexOf(startMark);
  const b = html.indexOf(endMark, a + 1);
  if (a < 0 || b < 0) throw new Error('marker not found: ' + startMark + ' / ' + endMark);
  return html.slice(a, b);
}
// 最小 DOM 桩：元素记录 innerHTML/textContent/hidden/disabled/style
function makeCtx(extra = {}) {
  const els = {};
  const mk = () => ({ innerHTML: '', textContent: '', hidden: false, disabled: false,
    style: {}, classList: { toggle() {} }, querySelectorAll: () => [], dataset: {} });
  const ctx = {
    console, Date, Math, JSON, Number, String, Array, Object, Set, Map,
    $: id => (els[id] = els[id] || mk()),
    document: { querySelectorAll: () => [] },
    esc: s => String(s == null ? '' : s),
    fmtNum: n => String(n == null ? '—' : n),
    fmtPct: n => String(n == null ? '—' : n) + '%',
    jst: () => '—', secs: () => '—', timeHtml: () => '—',
    emptyStateHtml: o => '<div class="empty-state">' + o.title + '</div>',
    taskLine: t => '<div class="task-card">#' + t.id + '</div>',
    bdBulkSyncBar: () => {}, bdBulkToggle: () => {}, showTask: () => {},
    openReassign: () => {}, avatarHtml: () => '', hl: s => String(s || ''),
    fmtTimeAbs: () => '2026-12-14 14:43:00',
    BOARD_INCREMENTAL_STEP: 60,
    TPL_MEMBERS: ['chovy', 'worker-01', 'worker-02'],
    isDispatchPausedMember: () => false,
    usageFreshnessBadge: () => '', shortTs: s => String(s || ''),
    usageForecastText: '', eventLine: () => '', usageNudgeMsg: {}, usageNudgeBusy: {},
    reviewData: null,
    __els: els,
    ...extra,
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  return vm.createContext(ctx);
}
function run(ctx, code) { return vm.runInContext(code, ctx); }

// ---- 看板：抽真实 boardCaps..renderBoard 段 ----
const boardSrc = sliceBetween('function boardCaps(', '/* ---------- 看板批量操作')
  .replace('let boardResults = null;', '');
function boardCtx(stateVal, resultsVal) {
  const ctx = makeCtx();
  run(ctx, 'let state = ' + JSON.stringify(stateVal) + '; let boardResults = ' +
    JSON.stringify(resultsVal) + '; let boardFilter = { agent: "", q: "" };');
  run(ctx, boardSrc);
  return ctx;
}
const NORMAL = { counts: { queued: 2, claimed: 1, done: 41 },
  queued: [], claimed: [], done: [], agents: [], events: [], usage: { members: [] } };

// 1) 负面：state 为空 + 未筛选（boardResults=null）renderBoard 不抛错且显示占位
try {
  const ctx = boardCtx(null, null);
  run(ctx, 'renderBoard()');
  check('board: state null + unfiltered does not throw, placeholder shown',
    ctx.__els['col-q'].innerHTML.includes('看板数据还没加载出来') &&
    ctx.__els['h-q'].innerHTML.includes('（0）'));
} catch (e) { check('board: state null + unfiltered does not throw, placeholder shown', false, e.message); }

// 2) 负面：state 为空时反复触发（清空筛选/board-more 路径）仍不抛错
try {
  const ctx = boardCtx(null, null);
  run(ctx, 'renderBoard(); renderBoard(); boardVisibleLimit += 60; renderBoard()');
  check('board: repeated renderBoard with state null does not throw', true);
} catch (e) { check('board: repeated renderBoard with state null does not throw', false, e.message); }

// 3) state 正常时计数渲染不变
try {
  const ctx = boardCtx(NORMAL, null);
  run(ctx, 'renderBoard()');
  check('board: normal state counts unchanged (2/1/41 + 最近 20)',
    ctx.__els['h-q'].innerHTML.includes('（2）') &&
    ctx.__els['h-c'].innerHTML.includes('（1）') &&
    ctx.__els['h-d'].innerHTML.includes('（41）') &&
    ctx.__els['h-d'].innerHTML.includes('最近 20') &&
    ctx.__els['board-counts'].textContent === '');
} catch (e) { check('board: normal state counts unchanged', false, e.message); }

// 4) boardResults 非空分支不变（state 为空也照常渲染筛选结果）
try {
  const ctx = boardCtx(null, [{ id: 7, status: 'queued' }, { id: 8, status: 'done' }]);
  run(ctx, 'renderBoard()');
  check('board: boardResults branch unchanged with state null',
    ctx.__els['board-counts'].textContent === '筛选出 2 条' &&
    ctx.__els['col-q'].innerHTML.includes('#7') &&
    ctx.__els['h-d'].innerHTML.includes('（1）'));
} catch (e) { check('board: boardResults branch unchanged with state null', false, e.message); }

// 5) boardResults 为空数组（筛选无匹配）分支不变，不误入 state 占位
try {
  const ctx = boardCtx(null, []);
  run(ctx, 'renderBoard()');
  check('board: empty boardResults shows no-match, not state placeholder',
    ctx.__els['col-q'].innerHTML.includes('没有匹配的任务'));
} catch (e) { check('board: empty boardResults shows no-match', false, e.message); }

// ---- 同类路径守卫（行为级）----
// 6) renderKpis / renderAgents / renderEvents / renderUsage state 为空不抛错
const miscSrc =
  sliceBetween('function renderKpis()', '/* #693') +
  sliceBetween('function renderAgents()', '// 中转事件摘要') +
  sliceBetween('function renderEvents()', '/* #755') +
  sliceBetween('function renderUsage()', '/* #430') +
  sliceBetween('function usageNudgeCell(m)', 'async function nudgeUsage') +
  sliceBetween('function reassignTargets(current)', 'function isDispatchPausedMember');
try {
  const ctx = makeCtx({ usageCardAsof: () => '' });
  run(ctx, 'let state = null; let eventsPage = 0;');
  run(ctx, miscSrc);
  run(ctx, 'renderKpis(); renderAgents(); renderEvents(); renderUsage()');
  check('misc: renderKpis/Agents/Events/Usage with state null do not throw', true);
} catch (e) { check('misc: renderKpis/Agents/Events/Usage with state null do not throw', false, e.message); }

// 7) 负面：reassignTargets / usageNudgeCell 在 state 为空时回落不抛错
try {
  const ctx = makeCtx({ usageCardAsof: () => '' });
  run(ctx, 'let state = null; let eventsPage = 0;');
  run(ctx, miscSrc);
  const targets = run(ctx, 'reassignTargets("worker-01")');
  const cell = run(ctx, 'usageNudgeCell({ name: "worker-01" })');
  check('misc: reassignTargets falls back to TPL_MEMBERS, usageNudgeCell renders',
    Array.isArray(targets) && targets.includes('worker-02') && !targets.includes('worker-01') &&
    String(cell).includes('催报'));
} catch (e) { check('misc: reassignTargets/usageNudgeCell fallback', false, e.message); }

// 8) state 正常时 renderKpis 计数不变
try {
  const ctx = makeCtx({ usageCardAsof: () => '' });
  run(ctx, 'let state = ' + JSON.stringify({ ...NORMAL,
    counts: { queued: 2, claimed: 1, done: 41, cancelled: 3 },
    agents: [{ name: 'chovy', present: true }] }) + '; let eventsPage = 0;');
  run(ctx, miscSrc);
  run(ctx, 'renderKpis()');
  check('misc: renderKpis normal counts unchanged',
    ctx.__els['kpis'].innerHTML.includes('>2<') && ctx.__els['kpis'].innerHTML.includes('>41<'));
} catch (e) { check('misc: renderKpis normal counts unchanged', false, e.message); }

// ---- 静态守卫存在性（防回归删守卫）----
check('static: renderBoard state-null branch before state.counts read',
  html.includes('} else if (!state) {') &&
  html.indexOf('} else if (!state) {') < html.indexOf("setBoardHeader('h-q', '排队', state.counts.queued)"));
check('static: renderKpis/renderAgents/renderUsage early-return guards',
  html.includes('function renderKpis(){\n  if (!state) return;') &&
  html.includes('function renderAgents(){\n  if (!state) return;') &&
  html.includes('function renderUsage(){\n  if (!state || !state.usage) return;'));
check('static: no unguarded (state.agents || []) / state.events.slice / state.usage.members reads',
  !html.includes('const fromState = (state.agents || [])') &&
  !html.includes('const a = (state.agents || [])') &&
  !html.includes('const all = state.events.slice()') &&
  !html.includes('(state.usage.members || [])'));
check('static: review search already guarded by reviewData (negative: unchanged)',
  html.includes('function renderReview(){\n  if (!reviewData) return;') &&
  html.includes('if (!reviewData) return [];'));

console.log(`\n${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
