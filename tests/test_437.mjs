// 任务 #437：待审区批量操作界面。
// 基线 console-v46.html -> 改后 console-v46-bulk-ui.html。
// 新增：待审行多选框、顶部全选 +「批量过审」「批量驳回」按钮、驳回原因输入框
// （无原因不提交）、POST /api/review/bulk {ids, decision, by, note}、
// 成功后刷新待审列表并显示成功/失败数、失败项保留勾选。只改界面，不改服务端。
// 用法：node tests/test_437.mjs（在 work-437/ 下运行）。
// 抽取改后待审区整段源码实跑（桩 fetch + 桩 DOM），不依赖浏览器与服务端。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const base = readFileSync(join(root, 'console-v46.html'), 'utf8');
const fixed = readFileSync(join(root, 'console-v46-bulk-ui.html'), 'utf8');

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}
const count = (s, sub) => s.split(sub).length - 1;

// 桩数据：12 条待审（>=8 项）+ 2 条已评审。
function makePending() {
  return Array.from({ length: 12 }, (_, i) => ({
    id: 101 + i, title: `任务 ${101 + i} 产出`, status: 'pending',
    claimedBy: i % 2 ? 'worker-01' : 'worker-02', completedAt: '2026-12-03T02:00:00Z',
    result: '', outputs: [],
  }));
}
function makeDecided() {
  return [
    { id: 90, title: '已过审任务', status: 'approved', claimedBy: 'worker-02',
      completedAt: '2026-12-02T02:00:00Z', result: '', outputs: [], by: '总管', at: '2026-12-02T03:00:00Z', note: '' },
    { id: 91, title: '已驳回任务', status: 'rejected', claimedBy: 'worker-01',
      completedAt: '2026-12-02T02:00:00Z', result: '', outputs: [], by: '总管', at: '2026-12-02T03:00:00Z', note: '质量不达标' },
  ];
}

// 桩 DOM：仅实现待审区用到的接口。
function makeEls() {
  const mk = (id, extra = {}) => ({
    id, value: '', textContent: '', innerHTML: '', checked: false, disabled: false,
    style: { display: '' }, dataset: {},
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener() {}, focus() {}, onclick: null, onchange: null, ...extra,
  });
  const els = {};
  for (const id of ['review-counts', 'review-bdg', 'decided-sum', 'review-pending', 'rv-page',
    'rv-prev', 'rv-next', 'review-decided', 'rv-select-all', 'rv-bulk-approve', 'rv-bulk-reject',
    'rv-bulk-note-ok', 'rv-bulk-note-cancel', 'rv-bulk-count', 'rv-bulk-msg',
    'rv-bulk-note-box', 'rv-bulk-note']) els[id] = mk(id);
  els['reviewer'] = mk('reviewer', { value: '总管' });
  els['review-q'] = mk('review-q', { value: '' });
  return els;
}

function makeEnv() {
  const env = {
    els: makeEls(),
    fetchCalls: [], alerts: [], refreshCount: 0,
    serverPending: makePending(),
    serverDecided: makeDecided(),
    // 默认批量行为：全部成功，首项标记 deduped（服务端去重仍算成功）。
    bulkBehavior: (ids) => ids.map((id, i) => ({ id, ok: true, deduped: i === 0 })),
  };
  const fetchStub = async (url, opts = {}) => {
    env.fetchCalls.push({ url, method: opts.method || 'GET', body: opts.body || null });
    if (url === '/api/review' && (opts.method || 'GET') === 'GET') {
      return { ok: true, json: async () => ({
        counts: { pending: env.serverPending.length, approved: 3, rejected: 1 },
        pending: env.serverPending, decided: env.serverDecided }) };
    }
    if (url === '/api/review/bulk' && opts.method === 'POST') {
      const body = JSON.parse(opts.body);
      const results = env.bulkBehavior(body.ids, body);
      const okIds = results.filter(r => r.ok).map(r => r.id);
      env.serverPending = env.serverPending.filter(t => !okIds.includes(t.id));
      return { ok: true, json: async () => ({ results }) };
    }
    throw new Error('unexpected fetch ' + url);
  };
  const $ = (id) => env.els[id];
  const documentStub = { querySelectorAll: () => [] };
  const alertStub = (m) => env.alerts.push(String(m));
  const refreshStub = () => { env.refreshCount++; };

  const start = fixed.indexOf('/* ---------- 待审区 ---------- */');
  const end = fixed.indexOf('/* ---------- 告警 ---------- */');
  if (start < 0 || end < 0 || end <= start) throw new Error('待审区源码未找到');
  const code = fixed.slice(start, end);
  const prelude = `
let reviewData = null; let reviewPage = 0; const RV_SIZE = 15; let state = null;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const jst = s => s || '';
function renderKpis(){}
function bindExpand(){}
function showTask(){}
`;
  const fn = new Function('$', 'document', 'fetch', 'alert', 'prompt', 'refresh', prelude + code +
    '\nreturn { get reviewData(){ return reviewData; }, get bulkSelected(){ return bulkSelected; },' +
    ' bulkSetAll, bulkToggle, bulkSubmit, bulkRejectOpen, bulkRejectConfirm, renderReview, loadReview, reviewItem };');
  env.api = fn($, documentStub, fetchStub, alertStub, () => '', refreshStub);
  env.bulkCalls = () => env.fetchCalls.filter(c => c.url === '/api/review/bulk');
  return env;
}

async function init(env) { await env.api.loadReview(false); }

// 1. 全选：选中当前页全部 12 项，渲染出的复选框全部勾选；已评审行无复选框。
{
  const env = makeEnv(); await init(env);
  env.api.bulkSetAll(true);
  const sel = env.api.bulkSelected;
  const pendHtml = env.els['review-pending'].innerHTML;
  const decidedHtml = env.els['review-decided'].innerHTML;
  check('1 全选：12 项全选中、全选框勾选、行复选框全 checked、已评审行无复选框',
    sel.size === 12 && [...sel].every(id => id >= 101 && id <= 112)
    && env.els['rv-select-all'].checked === true
    && count(pendHtml, 'data-bulk-id') === 12 && count(pendHtml, ' checked') === 12
    && count(decidedHtml, 'data-bulk-id') === 0,
    `size=${sel.size} checked=${count(pendHtml, ' checked')}`);
}

// 2. 取消全选：清空勾选，行复选框全部不勾选。
{
  const env = makeEnv(); await init(env);
  env.api.bulkSetAll(true);
  env.api.bulkSetAll(false);
  const pendHtml = env.els['review-pending'].innerHTML;
  check('2 取消全选：勾选清空、全选框取消、行复选框无 checked',
    env.api.bulkSelected.size === 0 && env.els['rv-select-all'].checked === false
    && count(pendHtml, ' checked') === 0 && count(pendHtml, 'data-bulk-id') === 12,
    `size=${env.api.bulkSelected.size}`);
}

// 3. 单选：勾选/取消单项；全选框跟随（未全选不勾、全选后勾选）；已选计数显示。
{
  const env = makeEnv(); await init(env);
  env.api.bulkToggle(101, true);
  const c1 = env.api.bulkSelected.size === 1 && env.api.bulkSelected.has(101)
    && env.els['rv-select-all'].checked === false
    && env.els['rv-bulk-count'].textContent === '已选 1 项';
  env.api.bulkToggle(101, false);
  const c2 = env.api.bulkSelected.size === 0 && env.els['rv-bulk-count'].textContent === '';
  for (let id = 101; id <= 112; id++) env.api.bulkToggle(id, true);
  const c3 = env.api.bulkSelected.size === 12 && env.els['rv-select-all'].checked === true;
  check('3 单选：单项增减正确、全选框跟随、已选计数正确', c1 && c2 && c3, `c1=${c1} c2=${c2} c3=${c3}`);
}

// 4. 批量过审调用参数：POST /api/review/bulk {ids, decision, by, note}。
{
  const env = makeEnv(); await init(env);
  env.api.bulkToggle(105, true); env.api.bulkToggle(101, true); env.api.bulkToggle(103, true);
  const res = await env.api.bulkSubmit('approved', '');
  const call = env.bulkCalls()[0];
  const body = call ? JSON.parse(call.body) : null;
  check('4 批量过审：调用 /api/review/bulk，ids 升序、decision/by/note 正确',
    env.bulkCalls().length === 1 && call.method === 'POST'
    && JSON.stringify(body.ids) === '[101,103,105]' && body.decision === 'approved'
    && body.by === '总管' && body.note === '' && res && res.ok === 3 && res.fail === 0,
    JSON.stringify(body));
}

// 5. 驳回无原因不提交：原因框弹出、空原因不发请求、保留勾选。
{
  const env = makeEnv(); await init(env);
  env.api.bulkToggle(101, true); env.api.bulkToggle(102, true);
  env.api.bulkRejectOpen();
  const shown = env.els['rv-bulk-note-box'].style.display === '';
  env.els['rv-bulk-note'].value = '';
  const res = await env.api.bulkRejectConfirm();
  check('5 驳回无原因不提交：原因框弹出、空原因不发请求、提示原因必填、勾选保留',
    shown && res === null && env.bulkCalls().length === 0
    && env.alerts.some(a => a.includes('驳回需要写原因'))
    && env.api.bulkSelected.size === 2,
    `calls=${env.bulkCalls().length} alerts=${env.alerts.join('|')}`);
}

// 6. 驳回有原因提交：note 正确传入，成功后原因框关闭、输入清空。
{
  const env = makeEnv(); await init(env);
  env.api.bulkToggle(101, true); env.api.bulkToggle(102, true);
  env.els['rv-bulk-note'].value = '质量不达标';
  const res = await env.api.bulkRejectConfirm();
  const call = env.bulkCalls()[0];
  const body = call ? JSON.parse(call.body) : null;
  check('6 驳回有原因提交：decision=rejected、note 传入，成功后原因框关闭输入清空',
    env.bulkCalls().length === 1 && body.decision === 'rejected' && body.note === '质量不达标'
    && JSON.stringify(body.ids) === '[101,102]' && res && res.ok === 2
    && env.els['rv-bulk-note-box'].style.display === 'none' && env.els['rv-bulk-note'].value === '',
    JSON.stringify(body));
}

// 7. 成功后刷新：成功数显示、待审列表刷新（pending 清空）、勾选清除、refresh 被调。
{
  const env = makeEnv(); await init(env);
  env.api.bulkSetAll(true);
  const before = env.refreshCount;
  const res = await env.api.bulkSubmit('approved', '');
  check('7 成功后刷新：成功 12·失败 0、待审列表刷新为空、勾选清除、refresh 被调',
    res && res.ok === 12 && res.fail === 0
    && env.els['rv-bulk-msg'].textContent === '批量过审：成功 12 · 失败 0'
    && env.api.reviewData.pending.length === 0 && env.api.bulkSelected.size === 0
    && env.refreshCount > before,
    `pending=${env.api.reviewData.pending.length} msg=${env.els['rv-bulk-msg'].textContent}`);
}

// 8. 失败保留勾选：部分失败 + 未返回结果的都算失败、保留勾选；成功项清除勾选。
{
  const env = makeEnv(); await init(env);
  env.bulkBehavior = (ids) => [
    { id: 101, ok: true, deduped: true },
    { id: 102, ok: false },
    // 103 故意不返回：按失败处理
  ];
  env.api.bulkToggle(101, true); env.api.bulkToggle(102, true); env.api.bulkToggle(103, true);
  const res = await env.api.bulkSubmit('approved', '');
  const sel = env.api.bulkSelected;
  check('8 失败保留勾选：成功 1·失败 2（含未返回项）、失败项保留勾选、成功项清除',
    res && res.ok === 1 && res.fail === 2 && sel.size === 2
    && sel.has(102) && sel.has(103) && !sel.has(101)
    && env.els['rv-bulk-msg'].textContent === '批量过审：成功 1 · 失败 2'
    && env.api.reviewData.pending.some(t => t.id === 102)
    && env.api.reviewData.pending.some(t => t.id === 103)
    && !env.api.reviewData.pending.some(t => t.id === 101),
    `res=${JSON.stringify(res)} sel=${[...sel]}`);
}

// 9. diff 范围：去掉批量相关新增块后，改后文件与基线逐字节相同。
{
  let stripped = fixed;
  const cut = (from, to) => {
    const i = stripped.indexOf(from);
    if (i < 0) throw new Error('剥离块未找到: ' + from.slice(0, 40));
    const j = to == null ? i + from.length : stripped.indexOf(to, i);
    if (j < 0) throw new Error('剥离块结束未找到: ' + String(to).slice(0, 40));
    stripped = stripped.slice(0, i) + stripped.slice(j);
  };
  // 批量操作栏 + 驳回原因输入框（到待审列表 div 之前）
  cut('            <div class="toolbar" id="rv-bulk-bar">', '            <div id="review-pending">');
  // 批量 JS 块（到 reviewItem 之前）
  cut('/* ---------- 待审区批量操作 #437 ---------- */', 'function reviewItem(t){');
  // 待审行多选框（到模板字面量闭合处）
  {
    const needle = "${t.status === 'pending' ? `";
    const i = stripped.indexOf(needle);
    if (i < 0) throw new Error('行多选框未找到');
    const endMark = "` : ''}";
    const j = stripped.indexOf(endMark, i);
    if (j < 0) throw new Error('行多选框结束未找到');
    stripped = stripped.slice(0, i) + stripped.slice(j + endMark.length);
  }
  // renderReview 内两行绑定 + 同步
  cut("  document.querySelectorAll('.rv-bulk-check').forEach(c => c.onchange = () => bulkToggle(Number(c.dataset.bulkId), c.checked));\n", null);
  cut('  bulkSyncBar();\n', null);
  // 接线五行
  cut("$('rv-select-all').onchange = e => bulkSetAll(e.target.checked);\n", null);
  cut("$('rv-bulk-approve').onclick = () => bulkSubmit('approved', '');\n", null);
  cut("$('rv-bulk-reject').onclick = () => bulkRejectOpen();\n", null);
  cut("$('rv-bulk-note-ok').onclick = () => bulkRejectConfirm();\n", null);
  cut("$('rv-bulk-note-cancel').onclick = () => { $('rv-bulk-note-box').style.display = 'none'; $('rv-bulk-note').value = ''; };\n", null);
  check('9 diff 范围：剥离批量新增块后改后文件与基线逐字节相同', stripped === base,
    `stripped=${stripped.length} base=${base.length}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
