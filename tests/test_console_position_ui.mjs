// 任务 #332 桩测试：控制台职位与派活联动（console-v23.html 内联 JS，假 DOM）。
// 运行：node tests/test_console_position_ui.mjs（在 work-332 目录下）
// 覆盖（17 项）：
//   1. 派发区成员下拉按职位筛选：筛“技术”只剩 worker-01；筛“管理”只剩 worker-02；
//      清空筛选恢复两人。
//   2. 带 position“技术”的模板自动 preselect 该职位成员 worker-01（下拉选中态 + 内存已选）。
//   3. 手动改选为 worker-02 后保持（内存更新、重绘后仍选中 worker-02）。
//   4. 无该职位成员的模板（财务）：不 preselect、不报错——下拉显示“— 选择成员 —”占位
//      （value 为空、处于选中态），模板区正常渲染。
//   5. 未选成员时点派发不提交：不调派发接口，页内提示“请先选择成员再派发”；
//      手动选成员后派发正常提交（assignee 为所选成员）；职位筛选到无成员时派发提示
//      “该职位暂无成员，无法派发”且不提交。
// 桩说明：沿用 #328 的假 DOM（El/ClassList/documentStub/localStorageStub）与 fetch 桩；
//   profiles 桩给 worker-01=技术、worker-02=管理（无财务成员）；模板桩含技术/财务/通用三条。
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let rejections = 0;
process.on('unhandledRejection', () => { rejections++; });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, '..');
const html = fs.readFileSync(path.join(WORK, 'console-v23.html'), 'utf8');
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
if (!js) throw new Error('no inline script found');

// ---------- 假 DOM（沿用 #328 测试的 harness） ----------
class ClassList {
  constructor() { this.s = new Set(); }
  add(c) { this.s.add(c); }
  remove(c) { this.s.delete(c); }
  toggle(c, f) { if (f === undefined) f = !this.s.has(c); if (f) this.s.add(c); else this.s.delete(c); return f; }
  contains(c) { return this.s.has(c); }
}
const ctxStub = new Proxy({}, {
  get(t, k) { if (typeof k === 'symbol') return undefined; return (...a) => ({ width: 0 }); },
  set() { return true; },
});
const KIND_KEY = {
  'tpl-member': 'tplMember', 'tpl-posfilter': 'tplPosfilter', 'tpl-dispatch': 'tplDispatch',
  'tpl-delete': 'tplDelete', 'tpl-var': 'tplVar', 'tpl-msg': 'tplMsg',
  'vnc-open': 'vncOpen',
  dir: 'dir', file: 'file',
};
function parseChildren(htmlStr) {
  const out = [];
  const re = /<([a-z]+)[^>]*?\bdata-(tpl-member|tpl-posfilter|tpl-dispatch|tpl-delete|tpl-var|tpl-msg|vnc-open|dir|file)="([^"]*)"(?:[^>]*?\bdata-name="([^"]*)")?[^>]*>/g;
  let m;
  while ((m = re.exec(htmlStr))) {
    const el = new El('child:' + m[2] + ':' + m[3]);
    el._tag = m[1]; el._kind = m[2];
    el.dataset[KIND_KEY[m[2]]] = m[3];
    if (m[4] !== undefined) el.dataset.name = m[4];
    const close = htmlStr.indexOf('</' + m[1] + '>', re.lastIndex);
    if (close !== -1) {
      const inner = htmlStr.slice(re.lastIndex, close);
      el._html = inner;
      el.textContent = inner.replace(/<[^>]*>/g, '');
      re.lastIndex = close + m[1].length + 3;
    }
    out.push(el);
  }
  return out;
}
class El {
  constructor(id) {
    this.id = id; this._html = ''; this.textContent = ''; this.value = '';
    this.style = {}; this.dataset = {}; this.classList = new ClassList();
    this.onclick = null; this.onchange = null; this.disabled = false; this.files = null;
    this._kids = null; this._htmlCacheFor = null;
  }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = String(v); this._kids = null; this._htmlCacheFor = null; }
  querySelectorAll(sel) {
    if (this._htmlCacheFor !== this._html) { this._kids = parseChildren(this._html); this._htmlCacheFor = this._html; }
    const kids = this._kids || [];
    for (const kind of Object.keys(KIND_KEY)) {
      if (String(sel).includes('data-' + kind)) return kids.filter(k => k._kind === kind);
    }
    if (sel === 'a') return kids.filter(k => k._tag === 'a');
    return kids;
  }
  querySelector() { return null; }
  addEventListener() {}
  getContext() { return ctxStub; }
  getBoundingClientRect() { return { width: 600, height: 200 }; }
  appendChild() {}
  remove() {}
  click() { if (this.onclick) return this.onclick(); }
}
const els = new Map();
const documentStub = {
  getElementById(id) { if (!els.has(id)) els.set(id, new El(id)); return els.get(id); },
  querySelectorAll() { return []; },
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

// ---------- fetch 桩 ----------
const NOW = new Date().toISOString();
// profiles 桩：worker-01=技术、worker-02=管理；无人是财务（覆盖“无该职位成员”）。
const PROFILES = [
  { name: 'worker-01', position: '技术' },
  { name: 'worker-02', position: '管理' },
];
const TEMPLATES = [
  { id: 1, name: '技术模板', title: '技术任务', body: '做技术活', position: '技术' },
  { id: 2, name: '财务模板', title: '财务任务', body: '做财务活', position: '财务' },
  { id: 3, name: '通用模板', title: '通用任务', body: '做通用活', position: null },
];
const fetchCalls = [];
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
  fetchCalls.push({ url: u, method: (opts && opts.method) || 'GET', body: (opts && opts.body) || null });
  const parsed = new URL(u, 'http://stub');
  if (parsed.pathname === '/api/member') return resp({ member: { name: 'worker-01' } });
  if (parsed.pathname === '/api/state') return resp({
    seq: 1, counts: { total: 0, queued: 0, claimed: 0, done: 0, cancelled: 0 },
    agents: [
      { name: 'worker-01', role: 'member', position: '技术', present: true, lastSeenAt: NOW, currentTasks: [] },
      { name: 'worker-02', role: 'member', position: '管理', present: true, lastSeenAt: NOW, currentTasks: [] },
    ],
    usage: { members: [], alert_at_pct: 80 },
    queued: [], claimed: [], done: [], messages: [], events: [], wsCurrent: null,
  });
  if (parsed.pathname === '/api/profiles') return resp({ positions: ['财务', '技术', '管理', '秘书', '宣发'], profiles: PROFILES });
  if (parsed.pathname === '/api/templates' && (!opts.method || opts.method === 'GET')) return resp(TEMPLATES);
  if (/^\/api\/templates\/\d+\/dispatch$/.test(parsed.pathname) && opts.method === 'POST') {
    return resp({ taskId: 99 });
  }
  if (parsed.pathname === '/api/ws' && !parsed.searchParams.has('q')) return resp([]);
  if (parsed.pathname === '/api/ws/search') return resp([]);
  if (parsed.pathname === '/api/ws/file') return resp(null, { text: '' });
  if (parsed.pathname === '/api/ws/usage') return resp({ totalBytes: 0, totalFiles: 0, dirs: [] });
  if (parsed.pathname === '/api/usage/history') return resp([]);
  if (parsed.pathname === '/api/inbox') return resp({ messages: [] });
  if (parsed.pathname === '/api/auto-reassign') return resp({ enabled: false, history: [] });
  if (parsed.pathname === '/api/audit') return resp({ audit: [] });
  if (parsed.pathname === '/api/alerts') return resp({ alerts: [] });
  if (parsed.pathname === '/api/review') return resp({ counts: { pending: 0, approved: 0, rejected: 0 }, pending: [] });
  if (parsed.pathname === '/api/alerts/history') return resp({ history: [] });
  if (parsed.pathname === '/api/alerts/silence') return resp({ silences: [] });
  if (parsed.pathname === '/api/projects') return resp([]);
  if (parsed.pathname === '/api/outputs') return resp([]);
  return resp({});
}

// ---------- vm 沙箱 ----------
const sandbox = {
  document: documentStub,
  localStorage: localStorageStub,
  fetch: stubFetch,
  console,
  URL,
  Date, Math, JSON, Promise, Array, Object, String, Number, Set, Map,
  isNaN, isFinite, parseInt, parseFloat, encodeURIComponent, decodeURIComponent,
  window: { scrollTo() {}, devicePixelRatio: 1 },
  setTimeout: () => 0,
  clearTimeout: () => {},
  setInterval: () => 0,
  clearInterval: () => {},
  confirm: () => true,
  prompt: () => '',
  alert: () => {},
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(js, sandbox);

// ---------- 断言 ----------
let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const $ = id => documentStub.getElementById(id);
const tplBox = () => $('tpl-list');
// 取某模板成员下拉的 innerHTML（option 串）
function memberSelectHtml(id) {
  const m = tplBox().innerHTML.match(new RegExp('<select data-tpl-member="' + id + '">([\\s\\S]*?)</select>'));
  return m ? m[1] : null;
}
function memberSelectEl(id) {
  return tplBox().querySelectorAll('[data-tpl-member]').find(el => el.dataset.tplMember === String(id));
}
function posfilterEl(id) {
  return tplBox().querySelectorAll('[data-tpl-posfilter]').find(el => el.dataset.tplPosfilter === String(id));
}
function dispatchBtnEl(id) {
  return tplBox().querySelectorAll('[data-tpl-dispatch]').find(el => el.dataset.tplDispatch === String(id));
}
function dispatchCalls() {
  return fetchCalls.filter(c => /\/api\/templates\/\d+\/dispatch$/.test(c.url) && c.method === 'POST');
}
const vmVal = expr => vm.runInContext(expr, sandbox);

// 等顶层 refresh()/loadTemplates()/loadTplProfiles() 落定
await sleep(500);

// ---------- 1. 带 position 的模板自动 preselect 该职位成员 ----------
check('带 position“技术”的模板自动 preselect worker-01（内存已选）',
  vmVal('tplMember[1]') === 'worker-01', 'tplMember[1]=' + vmVal('tplMember[1]'));
check('技术模板成员下拉选中态为 worker-01',
  (memberSelectHtml(1) || '').includes('<option value="worker-01" selected>'),
  memberSelectHtml(1));
check('无 position 的通用模板默认首位成员 worker-01（原有行为）',
  (memberSelectHtml(3) || '').includes('<option value="worker-01" selected>'),
  memberSelectHtml(3));

// ---------- 2. 成员下拉按职位筛选 ----------
posfilterEl(1).onchange({ target: { value: '技术' } });
check('筛“技术”后技术模板成员下拉只剩 worker-01',
  (memberSelectHtml(1) || '').includes('value="worker-01"') && !(memberSelectHtml(1) || '').includes('value="worker-02"'),
  memberSelectHtml(1));
posfilterEl(1).onchange({ target: { value: '管理' } });
check('筛“管理”后技术模板成员下拉只剩 worker-02',
  (memberSelectHtml(1) || '').includes('value="worker-02"') && !(memberSelectHtml(1) || '').includes('value="worker-01"'),
  memberSelectHtml(1));
posfilterEl(1).onchange({ target: { value: '' } });
check('清空筛选后技术模板成员下拉恢复两人',
  (memberSelectHtml(1) || '').includes('value="worker-01"') && (memberSelectHtml(1) || '').includes('value="worker-02"'),
  memberSelectHtml(1));

// ---------- 3. 手动改选后保持 ----------
memberSelectEl(1).onchange({ target: { value: 'worker-02' } });
check('手动改选后内存 tplMember[1] 更新为 worker-02',
  vmVal('tplMember[1]') === 'worker-02', 'tplMember[1]=' + vmVal('tplMember[1]'));
vmVal('renderTemplates()');
check('重绘后手动改选仍保持 worker-02 选中',
  (memberSelectHtml(1) || '').includes('<option value="worker-02" selected>'),
  memberSelectHtml(1));

// ---------- 4. 无该职位成员：不 preselect、不报错 ----------
// （渲染在上面各步中已多次跑过；此处显式再跑一次并确认无异常、模板区完整）
let renderErr = null;
try { vmVal('renderTemplates()'); } catch (e) { renderErr = e; }
check('无该职位成员时 renderTemplates 不抛错、模板区正常渲染',
  renderErr === null && tplBox().innerHTML.includes('财务模板') &&
  tplBox().querySelectorAll('[data-tpl-dispatch]').some(el => el.dataset.tplDispatch === '2'),
  renderErr ? String(renderErr) : tplBox().innerHTML.slice(0, 300));
check('财务模板不 preselect：下拉显示“— 选择成员 —”占位（value 为空、选中态）',
  (memberSelectHtml(2) || '').includes('<option value="" selected>— 选择成员 —</option>'),
  memberSelectHtml(2));
check('财务模板 tplMember[2] 为空（未留任何选择）',
  vmVal('tplMember[2]') === undefined || vmVal('tplMember[2]') === '',
  'tplMember[2]=' + vmVal('tplMember[2]'));

// ---------- 5. 未选成员时派发不提交；手动选后正常派发 ----------
const callsBefore = dispatchCalls().length;
await dispatchBtnEl(2).click();
await sleep(100);
check('未选成员时点派发不调派发接口',
  dispatchCalls().length === callsBefore,
  'dispatch calls=' + JSON.stringify(dispatchCalls()));
check('未选成员时派发提示“请先选择成员再派发”',
  tplBox().innerHTML.includes('请先选择成员再派发'),
  tplBox().innerHTML.slice(0, 500));
memberSelectEl(2).onchange({ target: { value: 'worker-01' } });
await dispatchBtnEl(2).click();
await sleep(100);
const dc = dispatchCalls();
check('手动选成员后派发提交一次，assignee 为所选成员 worker-01',
  dc.length === callsBefore + 1 && JSON.parse(dc[dc.length - 1].body).assignee === 'worker-01',
  'dispatch calls=' + JSON.stringify(dc));
check('派发成功提示含成员与新任务号',
  tplBox().innerHTML.includes('已派发给 worker-01：新任务 #99'),
  tplBox().innerHTML.slice(0, 500));

// ---------- 6. 职位筛选到无成员时派发不提交 ----------
posfilterEl(1).onchange({ target: { value: '财务' } });
check('筛“财务”后技术模板成员下拉显示“无该职位成员”',
  (memberSelectHtml(1) || '').includes('无该职位成员'),
  memberSelectHtml(1));
const callsBefore2 = dispatchCalls().length;
await dispatchBtnEl(1).click();
await sleep(100);
check('筛选后无成员时派发不调接口并提示“该职位暂无成员，无法派发”',
  dispatchCalls().length === callsBefore2 && tplBox().innerHTML.includes('该职位暂无成员，无法派发'),
  'dispatch calls=' + JSON.stringify(dispatchCalls()));

console.log(`\n${pass} passed, ${fail} failed, unhandledRejections=${rejections}`);
if (fail) process.exit(1);
