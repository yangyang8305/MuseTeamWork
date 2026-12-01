// 任务 #320 桩测试：直接在 Node vm 里跑 console-overview-slim.html 的内联 JS，
// 用假 DOM + 可控 fetch 桩验证总览瘦身行为。真实执行，非静态检查。
// 运行：node tests/test_console_overview_slim.mjs（在 work-320 目录下）
// 覆盖：总览只含摘要区段；告警/审计/模板已移出总览且经标签可达；全部原有 id 保留；
//   长列表容器有界（max-height）；切换标签功能正常；静默/模板新建/派发交互仍可触发；
//   用量页动态仍渲染且删除 ov-events 后刷新不报错；用量曲线重画不报错。
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.on('unhandledRejection', () => { /* 顶层加载器在桩环境下的残留拒绝与被测行为无关 */ });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(HERE, '..', 'console-overview-slim.html'), 'utf8');
const baseline = fs.readFileSync(path.join(HERE, '..', 'console-v20.html'), 'utf8');
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
if (!js) throw new Error('no inline script found');

// ---------- 假 DOM ----------
class ClassList {
  constructor(init = []) { this.s = new Set(init); }
  add(c) { this.s.add(c); }
  remove(c) { this.s.delete(c); }
  toggle(c, f) { if (f === undefined) f = !this.s.has(c); if (f) this.s.add(c); else this.s.delete(c); return f; }
  contains(c) { return this.s.has(c); }
}
const ctxStub = new Proxy({}, {
  get(t, k) { if (typeof k === 'symbol') return undefined; return (...a) => ({ width: 0 }); },
  set() { return true; },
});
function camelDash(s) { return s.replace(/-([a-z])/g, (_, c) => c.toUpperCase()); }
// 从一段 innerHTML 里解析带 data-* 属性的元素（列表行、按钮、面包屑共用）
function parseChildren(htmlStr) {
  const out = [];
  const re = /<([a-z]+)((?:\s+[a-zA-Z-]+(?:="[^"]*")?)*)\s*\/?>/g;
  let m;
  while ((m = re.exec(htmlStr))) {
    const attrs = m[2];
    if (!/\bdata-/.test(attrs) && !/^a$/.test(m[1])) continue;
    const el = new El('child:' + out.length);
    el._tag = m[1];
    for (const am of attrs.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)) {
      const k = am[1], v = am[2];
      if (k === 'class') { for (const c of v.split(/\s+/)) if (c) el.classList.add(c); }
      else if (k.startsWith('data-')) el.dataset[camelDash(k.slice(5))] = v;
      else if (k === 'value') el.value = v;
    }
    out.push(el);
  }
  return out;
}
class El {
  constructor(id) {
    this.id = id; this._html = ''; this.textContent = ''; this.value = '';
    this.style = {}; this.dataset = {}; this.classList = new ClassList();
    this.onclick = null; this.onchange = null; this.oninput = null; this.disabled = false; this.files = null;
    this._kids = null; this._htmlCacheFor = null;
  }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = String(v); this._kids = null; this._htmlCacheFor = null; }
  get textContent() { return this._text; }
  set textContent(v) { this._text = String(v); }
  querySelectorAll(sel) {
    if (this._htmlCacheFor !== this._html) { this._kids = parseChildren(this._html); this._htmlCacheFor = this._html; }
    const kids = this._kids || [];
    if (sel === 'a') return kids.filter(k => k._tag === 'a');
    const m = String(sel).match(/^\[data-([a-z-]+)(?:="([^"]*)")?\]$/);
    if (m) {
      const key = camelDash(m[1]);
      return kids.filter(k => k.dataset[key] !== undefined && (m[2] === undefined || k.dataset[key] === m[2]));
    }
    return kids;
  }
  querySelector(sel) {
    if (sel === 'video') return this._html.includes('<video') ? new El('video') : null;
    return null;
  }
  addEventListener() {}
  getContext() { return ctxStub; }
  getBoundingClientRect() { return { width: 600, height: 200 }; }
  appendChild() {}
  remove() {}
  click() { if (this.onclick) return this.onclick(); }
}
// 静态 id：只在新文件里出现过的 id 才有元素（贴近真实浏览器；JS 再引用已删 id 会抛错）
const staticIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
const els = new Map();
function getEl(id) {
  if (!staticIds.has(id)) return null;
  if (!els.has(id)) els.set(id, new El(id));
  return els.get(id);
}
// 标签按钮与 panes：从静态 HTML 解析，switchTab 靠它们切换 .on
function parseTabs() {
  const tabs = [];
  for (const m of html.matchAll(/<button class="tab([^"]*)" data-tab="([^"]+)">/g)) {
    const el = new El('tab:' + m[2]);
    el.dataset.tab = m[2];
    el.classList.add('tab');
    if (m[1].includes('on')) el.classList.add('on');
    tabs.push(el);
  }
  return tabs;
}
function parsePanes() {
  const panes = [];
  for (const m of html.matchAll(/<div class="pane([^"]*)" data-pane="([^"]+)">/g)) {
    const el = new El('pane:' + m[2]);
    el.dataset.pane = m[2];
    el.classList.add('pane');
    if (m[1].includes('on')) el.classList.add('on');
    panes.push(el);
  }
  return panes;
}
const tabs = parseTabs();
const panes = parsePanes();
const documentStub = {
  getElementById: getEl,
  querySelectorAll(sel) {
    if (sel === '.tab') return tabs;
    if (sel === '.pane') return panes;
    return [];
  },
  querySelector() { return null; },
  addEventListener() {},
  createElement(tag) { return new El(tag); },
  body: new El('body'),
};
const ls = new Map();
const localStorageStub = {
  getItem: k => (ls.has(k) ? ls.get(k) : null),
  setItem: (k, v) => { ls.set(k, String(v)); },
  removeItem: k => { ls.delete(k); },
};
const $ = id => documentStub.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- fetch 桩：数据量偏大，贴近或超过线上真实量 ----------
const NOW = '2026-12-01T08:00:00.000Z';
const fetchCalls = [];
const mkEvents = n => Array.from({ length: n }, (_, i) => ({ at: NOW, actor: 'worker-0' + (i % 2 + 1), summary: '动态 ' + (i + 1), type: 'task' }));
const mkTasks = (n, status, assignee) => Array.from({ length: n }, (_, i) => ({
  id: 300 + i, title: '任务 ' + status + ' ' + (i + 1), status, assignee,
  createdAt: NOW, claimedAt: NOW, claimedBy: assignee, completedAt: NOW,
  claimSecs: 60, workSecs: 120, result: '结果 ' + (i + 1), review: 'approved',
}));
const TEMPLATES = Array.from({ length: 20 }, (_, i) => ({
  id: i + 1, name: '模板' + (i + 1), title: '标题' + (i + 1),
  body: i === 0 ? '你好 {{name}}，请处理。' : '正文' + (i + 1),
}));
function resp(data, { ok = true, status = 200, text = null } = {}) {
  return Promise.resolve({
    ok, status,
    json: async () => data,
    text: async () => (text !== null ? text : JSON.stringify(data)),
    arrayBuffer: async () => new ArrayBuffer(0),
    headers: { get: () => '' },
  });
}
async function stubFetch(url, opts = {}) {
  const u = String(url);
  const method = opts.method || 'GET';
  fetchCalls.push({ url: u, method, body: opts.body || null });
  const parsed = new URL(u, 'http://stub');
  const p = parsed.pathname;
  if (p === '/api/state') return resp({
    seq: 99, counts: { total: 30, queued: 15, claimed: 10, done: 5, cancelled: 0 },
    agents: [
      { name: 'worker-01', role: 'member', present: true, lastSeenAt: NOW, currentTasks: [], displayName: 'worker-01' },
      { name: 'worker-02', role: 'member', present: true, lastSeenAt: NOW, currentTasks: [], displayName: 'worker-02' },
    ],
    usage: { members: [
      { name: 'worker-01', week_pct: 40, extra: '10h', reset: '周一', asof: NOW },
      { name: 'worker-02', week_pct: 55, extra: '8h', reset: '周一', asof: NOW },
    ], alert_at_pct: 80 },
    queued: mkTasks(15, 'queued', 'worker-01'), claimed: mkTasks(10, 'claimed', 'worker-02'),
    done: mkTasks(5, 'done', 'worker-01'), messages: [], events: mkEvents(40), wsCurrent: null,
  });
  if (p === '/api/ws' && !parsed.searchParams.has('q')) {
    return resp([{ name: 'sub', type: 'dir' }, { name: 'root.txt', type: 'file', size: 10, mtime: NOW }]);
  }
  if (p === '/api/ws/file') return resp(null, { text: 'file content' });
  if (p === '/api/ws/usage') return resp({ totalBytes: 123456, totalFiles: 42, dirs: [{ name: 'a', bytes: 1000, files: 3 }, { name: 'b', bytes: 2000, files: 5 }] });
  if (p === '/api/usage/history') return resp([]);
  if (p === '/api/inbox') return resp({ messages: [] });
  if (p === '/api/templates' && method === 'GET') return resp(TEMPLATES);
  if (p === '/api/templates' && method === 'POST') return resp({ ok: true, id: 21 });
  if (/^\/api\/templates\/\d+\/dispatch$/.test(p) && method === 'POST') return resp({ taskId: 999 });
  if (/^\/api\/templates\/\d+$/.test(p) && method === 'DELETE') return resp({ ok: true });
  if (p === '/api/auto-reassign') return resp({ enabled: false, history: [{ from: 1, to: 2, reason: '离线改派', at: NOW }] });
  if (p === '/api/alerts') return resp({ alerts: [
    { level: 'critical', title: '告警甲', detail: '详情甲' },
    { level: 'warning', title: '告警乙', detail: '详情乙' },
    { level: 'warning', title: '告警丙', detail: '详情丙' },
  ] });
  if (p === '/api/alerts/history') return resp({ history: Array.from({ length: 30 }, (_, i) => ({
    fingerprint: 'fp' + i, level: i % 3 ? 'warning' : 'critical', kind: 'kind-' + (i % 3),
    agent: 'worker-01', taskId: 300 + i, firstSeen: NOW, lastSeen: NOW, clearedAt: null, count: i + 1,
  })) });
  if (p === '/api/alerts/silence' && method === 'GET') return resp({ silences: [{ kind: 'kind-0', agent: '', until: NOW }] });
  if (p === '/api/alerts/silence' && method === 'POST') return resp({ ok: true });
  if (p === '/api/alerts/silence' && method === 'DELETE') return resp({ ok: true });
  if (p === '/api/audit') return resp({ audit: Array.from({ length: 40 }, (_, i) => ({
    at: NOW, actor: 'chovy', action: ['template.dispatch', 'review.approved', 'silence.create'][i % 3],
    target: '目标' + i, detail: '审计详情 ' + i,
  })) });
  if (p === '/api/review') return resp({
    counts: { pending: 2, approved: 1, rejected: 0 },
    pending: [
      { id: 301, title: '待审任务一', claimedBy: 'worker-01', assignee: 'worker-01', completedAt: NOW, result: '结果一', outputs: [], status: 'pending' },
      { id: 302, title: '待审任务二', claimedBy: 'worker-02', assignee: 'worker-02', completedAt: NOW, result: '结果二', outputs: [], status: 'pending' },
    ],
    decided: [{ id: 300, title: '已审任务', claimedBy: 'worker-01', assignee: 'worker-01', completedAt: NOW, result: '结果', outputs: [], status: 'approved', by: '总管', at: NOW, note: '' }],
  });
  if (p === '/api/projects') return resp([]);
  if (p === '/api/outputs') return resp(Array.from({ length: 60 }, (_, i) => ({
    path: 'out/file' + i + (i % 3 === 0 ? '.png' : i % 3 === 1 ? '.mp4' : '.md'),
    name: 'file' + i, kind: i % 3 === 0 ? 'image' : i % 3 === 1 ? 'video' : 'doc',
    size: 100 + i, mtime: NOW,
  })));
  return resp({});
}

// ---------- vm 沙箱 ----------
const sandbox = {
  document: documentStub,
  localStorage: localStorageStub,
  fetch: stubFetch,
  console,
  URL, URLSearchParams,
  Date, Math, JSON, Promise, Array, Object, String, Number, Set, Map,
  isNaN, isFinite, parseInt, parseFloat, encodeURIComponent, decodeURIComponent,
  btoa: s => Buffer.from(String(s), 'binary').toString('base64'),
  window: { scrollTo() {}, devicePixelRatio: 1 },
  setTimeout: () => 0, // 防抖定时器在桩里不需要
  clearTimeout: () => {},
  setInterval: () => 0, // 10 秒自动刷新在桩里不调度
  clearInterval: () => {},
  confirm: () => true,
  prompt: () => '',
  alert: () => {},
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(js, sandbox);

// 等顶层 refresh() 与各 load* 跑完
await sleep(200);

// ---------- 断言 ----------
let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}
const ovPane = html.match(/<div class="pane on" data-pane="overview">([\s\S]*?)<\/div>\n\n  <div class="pane" data-pane="alerts">/);
const ovHtml = ovPane ? ovPane[1] : '';
const postCalls = (re) => fetchCalls.filter(c => c.method === 'POST' && re.test(c.url));

// 1. 总览只含摘要区段
check('总览只含 kpis/告警摘要/成员状态',
  ovHtml.includes('id="kpis"') && ovHtml.includes('id="alert-count"') && ovHtml.includes('id="agents"'));
check('总览不含告警历史/审计/模板/最近动态副本',
  !ovHtml.includes('alert-history-list') && !ovHtml.includes('audit-list') && !ovHtml.includes('tpl-list')
  && !ovHtml.includes('ov-events') && !ovHtml.includes('sil-create'));

// 2. 告警/审计标签与 pane 存在
check('新增告警、审计标签按钮',
  tabs.some(t => t.dataset.tab === 'alerts') && tabs.some(t => t.dataset.tab === 'audit'));
check('新增告警、审计 pane',
  panes.some(p => p.dataset.pane === 'alerts') && panes.some(p => p.dataset.pane === 'audit'));

// 3. 全部原有 id 保留（只删 ov-events 副本）
const oldIds = new Set([...baseline.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
const newIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
const lost = [...oldIds].filter(i => !newIds.has(i));
check('原有 id 全部保留（仅删 ov-events）', lost.length === 1 && lost[0] === 'ov-events', 'lost=' + lost.join(','));

// 4. 长列表容器有界（max-height）
const bounded = ['alert-history-list', 'sil-list', 'audit-list', 'tpl-list', 'ar-history',
  'review-pending', 'review-decided', 'outputs', 'project', 'usage', 'ws-usage',
  'ws-clean-list', 'events', 'alertbar', 'member-detail'];
const css = html.match(/<style>([\s\S]*)<\/style>/)[1];
const unbounded = bounded.filter(id => {
  const re = new RegExp('id="' + id + '"[^>]*max-height|max-height[^;]*;[^}]*#[^}]*' + id, 's');
  if (html.includes('id="' + id + '"')) {
    const tag = html.match(new RegExp('<[^>]*id="' + id + '"[^>]*>'))?.[0] || '';
    if (/max-height/.test(tag)) return false;
  }
  if (id === 'alertbar') return !/max-height:\d+px/.test(css.split('#alertbar')[1].split('}')[0]);
  if (id === 'member-detail') return !/#member-detail\s*\{[^}]*max-height/.test(css);
  return true;
});
check('14 个长列表容器全部有 max-height 定高', unbounded.length === 0, 'unbounded=' + unbounded.join(','));
check('看板三列 .items 有 max-height 定高', /\.col \.items\s*\{[^}]*max-height/.test(css));
check('用量曲线 canvas 高度已降到 150', html.includes('<canvas id="usage-chart" height="150"'));

// 5. 切换标签功能正常（真实执行 switchTab）
const tab = n => tabs.find(t => t.dataset.tab === n);
const pane = n => panes.find(p => p.dataset.pane === n);
tab('alerts').onclick();
check('切到告警页：告警 pane on、总览 off',
  pane('alerts').classList.contains('on') && !pane('overview').classList.contains('on'));
tab('board').onclick();
check('切到看板页：看板 pane on、告警 off',
  pane('board').classList.contains('on') && !pane('alerts').classList.contains('on'));
tab('overview').onclick();
check('切回总览页：总览 pane on', pane('overview').classList.contains('on'));

// 6. 告警摘要运行时更新
check('当前告警数摘要为 3', $('alert-count').textContent === '3', $('alert-count').textContent);
check('告警历史条数摘要为 30', $('alert-history-count').textContent === '30', $('alert-history-count').textContent);

// 7. 告警历史/审计/模板运行时渲染进新 pane
check('告警历史渲染 30 条进告警页', ($('alert-history-list').innerHTML.match(/class="hist"/g) || []).length === 30);
check('操作审计渲染 40 条进审计页', ($('audit-list').innerHTML.match(/class="hist"/g) || []).length === 40);
check('任务模板渲染 20 条进看板页', ($('tpl-list').innerHTML.match(/class="tpl"/g) || []).length === 20);

// 8. 静默交互仍可触发
$('sil-hours').value = '4';
$('sil-agent').value = '';
await $('sil-create').onclick();
await sleep(50);
check('点静默发 POST /api/alerts/silence', postCalls(/^\/api\/alerts\/silence$/).length >= 1);
check('静默后提示已静默', $('sil-msg').textContent.includes('已静默'), $('sil-msg').textContent);

// 9. 模板新建交互仍可触发
$('tpl-name').value = '新模板';
$('tpl-title').value = '新标题';
$('tpl-body').value = '新正文';
await $('tpl-create').onclick();
await sleep(50);
check('点新建模板发 POST /api/templates', postCalls(/^\/api\/templates$/).length >= 1);
check('新建模板后提示已新建', $('tpl-form-msg').textContent.includes('已新建'), $('tpl-form-msg').textContent);

// 10. 模板派发交互仍可触发（含占位符缺值拦截）
const dispatchBtns = () => $('tpl-list').querySelectorAll('[data-tpl-dispatch]');
const btn2 = dispatchBtns().find(b => b.dataset.tplDispatch === '2');
check('找到无占位符模板的派发按钮', !!btn2);
if (btn2) {
  await btn2.onclick();
  await sleep(50);
  check('派发模板 2 发 POST /api/templates/2/dispatch',
    postCalls(/^\/api\/templates\/2\/dispatch$/).length >= 1);
  check('派发后模板区显示已派发', $('tpl-list').innerHTML.includes('已派发给'), $('tpl-list').innerHTML.slice(0, 300));
}
const btn1 = dispatchBtns().find(b => b.dataset.tplDispatch === '1');
check('找到有占位符模板的派发按钮', !!btn1);
if (btn1) {
  const before = postCalls(/^\/api\/templates\/1\/dispatch$/).length;
  await btn1.onclick();
  await sleep(50);
  check('占位符缺值时不派发', postCalls(/^\/api\/templates\/1\/dispatch$/).length === before);
  check('占位符缺值时提示填写占位符', $('tpl-list').innerHTML.includes('请填写占位符'));
}

// 11. 用量页动态仍渲染；删除 ov-events 后刷新全程无错
check('用量页最近动态渲染 40 条事件', ($('events').innerHTML.match(/class="ev"/g) || []).length === 40);
check('刷新全程无错（连接指示为绿）', $('dot').style.background === '#3ddc84', $('dot').style.background);
check('看板三列渲染任务', $('col-q').innerHTML.includes('任务 queued') && $('col-c').innerHTML.includes('任务 claimed'));

// 12. 切用量页重画曲线不报错
tab('usage').onclick();
await sleep(50);
check('切用量页后曲线备注有文案', $('usage-chart-note').textContent.length > 0, $('usage-chart-note').textContent);
check('用量台账渲染成员行', $('usage').innerHTML.includes('worker-01') && $('usage').innerHTML.includes('worker-02'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
