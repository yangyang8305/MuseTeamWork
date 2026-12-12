// 任务 #328 桩测试：控制台成员浏览器一键打开。
// 运行：node verify/test_console_member_browser.mjs（缺省指现行版
//   console/console.html（退 console.html）与 console/server.mjs
//   （退 server.mjs）；可用 CONSOLE_HTML_PATH / SERVER_MJS_PATH 或
//   argv[2]/argv[3] 覆盖，显式指定缺失时快速报错不回退。
//   #1026/#1045：原缺省 console-v23.html / server-v23.mjs 历史基线
//   已删（verify 腿 copyfile ENOENT 整文件崩），不造假基线、不 skip，
//   去掉对历史版的依赖，只测现行版——被测行为（vncUrl 映射、试点
//   状态、详情页链接）本就是现行版契约，判定强度不变。）
// 覆盖（9 项）：
//   服务端（起真实 server.mjs 现行版，桩 ghostbus-data.json）：
//     worker-01 的 vncUrl 为 6081、worker-02 的 vncUrl 为 6080、
//     无浏览器成员 chovy 的 vncUrl 为 null、非法成员名回 404、
//     browser-status.json 缺失时 vncUrl 仍在（pilot false）、
//     状态文件有试点记录时 pilot/cdp 照常且 vncUrl 不变。
//   界面（Node vm 跑现行版 console.html 内联 JS，假 DOM）：
//     有 vncUrl 的成员详情页出现“打开浏览器画面”链接（href 与新标签页正确）、
//     无 vncUrl 的成员详情页不出现该链接。
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let rejections = 0;
process.on('unhandledRejection', () => { rejections++; });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, '..');
function pickCurrent(label, explicit, defaults) {
  if (explicit) {
    if (!fs.existsSync(explicit))
      throw new Error(`${label} 显式指定路径不存在：${explicit}`);
    return explicit;
  }
  const found = defaults.find(c => fs.existsSync(c));
  if (!found)
    throw new Error(`${label} 现行版未找到，试过：${defaults.join('、')}`);
  return found;
}
const CONSOLE_PATH = pickCurrent('console.html',
  process.argv[2] || process.env.CONSOLE_HTML_PATH,
  [path.join(WORK, 'console', 'console.html'), path.join(WORK, 'console.html')]);
const html = fs.readFileSync(CONSOLE_PATH, 'utf8');
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
if (!js) throw new Error('no inline script found');

// ---------- 假 DOM（沿用 #323 测试的 harness） ----------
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
  // #1026：现行版控制台用到更多 DOM 方法，补空桩。
  setAttribute(k, v) { (this._attrs ||= {})[k] = String(v); }
  getAttribute(k) { return (this._attrs && this._attrs[k]) ?? null; }
  removeAttribute(k) { if (this._attrs) delete this._attrs[k]; }
  hasAttribute(k) { return !!(this._attrs && k in this._attrs); }
  scrollIntoView() {}
  focus() {}
  blur() {}
  closest() { return null; }
  matches() { return false; }
  insertAdjacentHTML() {}
  replaceChildren() {}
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
function memberDetailFixture(name) {
  const vnc = { 'worker-01': 'http://100.126.115.63:6081/vnc.html', 'worker-02': 'http://100.126.115.63:6080/vnc.html' }[name] || null;
  return {
    member: { name, role: name === 'chovy' ? 'coordinator' : 'member', displayName: name, position: null, avatarUrl: '', lastSeenAt: NOW, online: true },
    uptime24h: null, uptime7d: null,
    tasks: { active: [], done: [] }, messages: [],
    usage: { week_pct: null, extra: null, reset: null, asof: null, history: [] },
    browser: { pilot: false, cdp: null, note: '未试点', vncUrl: vnc },
  };
}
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
  const parsed = new URL(u, 'http://stub');
  if (parsed.pathname === '/api/member') {
    const name = parsed.searchParams.get('name') || '';
    if (!['worker-01', 'worker-02', 'chovy'].includes(name)) return resp({ error: 'no member' }, { ok: false, status: 404 });
    return resp(memberDetailFixture(name));
  }
  if (parsed.pathname === '/api/state') return resp({
    seq: 1, counts: { total: 0, queued: 0, claimed: 0, done: 0, cancelled: 0 },
    agents: [
      { name: 'worker-01', role: 'member', present: true, lastSeenAt: NOW, currentTasks: [] },
      { name: 'worker-02', role: 'member', present: true, lastSeenAt: NOW, currentTasks: [] },
    ],
    usage: { members: [], alert_at_pct: 80 },
    queued: [], claimed: [], done: [], messages: [], events: [], wsCurrent: null,
  });
  if (parsed.pathname === '/api/profiles') return resp({ positions: ['技术', '管理', '财务'], profiles: [] });
  if (parsed.pathname === '/api/templates') return resp([]);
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
  // #1026：现行版控制台顶层用到 window.addEventListener/location 等，补桩。
  window: { scrollTo() {}, devicePixelRatio: 1, addEventListener() {},
    removeEventListener() {}, location: { hash: '', search: '', pathname: '/', href: 'http://stub/' },
    history: { replaceState() {}, pushState() {} },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    navigator: { userAgent: 'node-test', clipboard: { writeText: async () => {} } } },
  setTimeout: () => 0,
  clearTimeout: () => {},
  setInterval: () => 0,
  clearInterval: () => {},
  confirm: () => true,
  prompt: () => '',
  alert: () => {},
};
// #1026：现行版顶层还用到观察器/rAF 等浏览器全局，补空桩（不影响被测逻辑）。
sandbox.MutationObserver = class { observe() {} disconnect() {} };
sandbox.ResizeObserver = class { observe() {} disconnect() {} };
sandbox.IntersectionObserver = class { observe() {} disconnect() {} };
sandbox.requestAnimationFrame = () => 0;
sandbox.cancelAnimationFrame = () => {};
sandbox.getComputedStyle = () => ({ getPropertyValue: () => '' });
sandbox.navigator = sandbox.window.navigator;
sandbox.location = sandbox.window.location;
sandbox.history = sandbox.window.history;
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

// ---------- 服务端：起真实 server.mjs（现行版） ----------
const fixtureData = {
  agents: [
    { name: 'worker-01', role: 'member', lastSeenAt: NOW },
    { name: 'worker-02', role: 'member', lastSeenAt: NOW },
    { name: 'chovy', role: 'coordinator', lastSeenAt: NOW },
  ],
  tasks: [], messages: [], events: [], files: {}, seq: 0,
};
async function runServer(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const serverSrc = pickCurrent('server.mjs',
    process.argv[3] || process.env.SERVER_MJS_PATH,
    [path.join(WORK, 'console', 'server.mjs'), path.join(WORK, 'server.mjs')]);
  fs.copyFileSync(serverSrc, path.join(dir, 'server.mjs'));
  // #1045：现行版 server 有同目录相对导入（如
  // server-usage-nudge-writeback.mjs），单拷 server.mjs 起不来
  // （ERR_MODULE_NOT_FOUND）。相对导入在源目录有真文件就一并拷，
  // 没有就按导入的命名导出写桩（被测 /api/member 不走这些函数；
  // 桩被调用即抛错，不会假绿）。
  const srcText = fs.readFileSync(serverSrc, 'utf8');
  for (const m of srcText.matchAll(
      /import\s*\{([^}]*)\}\s*from\s*['"]\.\/([^'"]+)['"]/g)) {
    const rel = m[2];
    const sibling = path.join(path.dirname(serverSrc), rel);
    const dest = path.join(dir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (fs.existsSync(sibling)) { fs.copyFileSync(sibling, dest); continue; }
    const names = m[1].split(',').map(x => x.trim().split(/\s+as\s+/)[0])
      .filter(Boolean);
    fs.writeFileSync(dest, names.map(n =>
      `export function ${n}(){throw new Error('stub ${rel}:${n}')}\n`).join(''));
  }
  fs.writeFileSync(path.join(dir, 'ghostbus-data.json'), JSON.stringify(fixtureData));
  const port = 18000 + (process.pid % 1000);
  const child = spawn('node', ['server.mjs'], {
    cwd: dir,
    env: { ...process.env, GHOSTBUS_DATA: path.join(dir, 'ghostbus-data.json'), FLEET_CONSOLE_PORT: String(port), FLEET_CONSOLE_HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let childErr = '';
  child.stderr.on('data', d => { childErr += d; });
  child.stdout.on('data', () => {});
  const base = `http://127.0.0.1:${port}`;
  const t0 = Date.now();
  for (;;) {
    if (child.exitCode !== null)
      throw new Error(`server 提前退出 code=${child.exitCode}：${childErr.slice(-500)}`);
    try { const r = await fetch(base + '/api/member?name=worker-01'); if (r.status === 200) break; } catch { /* 未起好继续等 */ }
    if (Date.now() - t0 > 10000)
      throw new Error('server did not start in ' + dir + '：' + childErr.slice(-500));
    await sleep(100);
  }
  return { child, base };
}
async function stopServer(child) {
  child.kill('SIGTERM');
  await sleep(300);
  if (!child.killed) child.kill('SIGKILL');
}
async function getMember(base, name) {
  const r = await fetch(base + '/api/member?name=' + encodeURIComponent(name));
  return { status: r.status, body: r.status === 200 ? await r.json() : await r.text() };
}

// A 组：browser-status.json 缺失
const dirA = fs.mkdtempSync(path.join(os.tmpdir(), 'srv328-a-'));
const srvA = await runServer(dirA);
try {
  const m01 = await getMember(srvA.base, 'worker-01');
  check('worker-01 vncUrl 为 6081', m01.status === 200 && m01.body.browser.vncUrl === 'http://100.126.115.63:6081/vnc.html', JSON.stringify(m01.body.browser));
  const m02 = await getMember(srvA.base, 'worker-02');
  check('worker-02 vncUrl 为 6080', m02.status === 200 && m02.body.browser.vncUrl === 'http://100.126.115.63:6080/vnc.html', JSON.stringify(m02.body.browser));
  const mc = await getMember(srvA.base, 'chovy');
  check('无浏览器成员 chovy vncUrl 为 null', mc.status === 200 && mc.body.browser.vncUrl === null, JSON.stringify(mc.body.browser));
  const bad = await getMember(srvA.base, '../evil');
  check('非法成员名回 404 不变', bad.status === 404, 'status=' + bad.status + ' body=' + bad.body);
  check('状态文件缺失时 vncUrl 仍在（pilot false、note 未试点）',
    m02.body.browser.pilot === false && m02.body.browser.note === '未试点' && m02.body.browser.vncUrl === 'http://100.126.115.63:6080/vnc.html',
    JSON.stringify(m02.body.browser));
} finally {
  await stopServer(srvA.child);
}

// B 组：browser-status.json 有试点记录
const dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'srv328-b-'));
fs.writeFileSync(path.join(dirB, 'browser-status.json'), JSON.stringify({
  members: {
    'worker-01': { pilot: true, cdp: 9222, note: '试点中' },
    'worker-02': { pilot: true, cdp: 9223, note: '试点中' },
  },
}));
const srvB = await runServer(dirB);
try {
  const m01 = await getMember(srvB.base, 'worker-01');
  check('试点记录照常：worker-01 pilot true、cdp 9222、vncUrl 仍为 6081',
    m01.status === 200 && m01.body.browser.pilot === true && m01.body.browser.cdp === 9222 &&
    m01.body.browser.vncUrl === 'http://100.126.115.63:6081/vnc.html',
    JSON.stringify(m01.body.browser));
} finally {
  await stopServer(srvB.child);
}

// ---------- 界面：vm 里直接调 renderMemberDetail ----------
function vncLinks() {
  // #1026：现行版控制台链接已无 data-vnc-open 钩子（href/target/文案不变，
  // 属期望漂移非功能缺陷），改按 noVNC href 解析 <a> 标签。
  const out = [];
  const re = /<a\b[^>]*\bhref="([^"]*\/vnc\.html)"[^>]*>([^<]*)<\/a>/g;
  let m;
  while ((m = re.exec($('member-detail').innerHTML))) {
    out.push({ href: m[1], textContent: m[2] });
  }
  return out;
}
sandbox.detailMember = 'worker-01';
sandbox.renderMemberDetail(memberDetailFixture('worker-01'), null, null);
const links01 = vncLinks();
check('有 vncUrl 的成员详情页出现“打开浏览器画面”链接',
  links01.length === 1 && links01[0].textContent.includes('打开浏览器画面'),
  $('member-detail').innerHTML.slice(-400));
check('链接 href 为 noVNC 地址且新标签页打开',
  links01.length === 1 && $('member-detail').innerHTML.includes('href="http://100.126.115.63:6081/vnc.html"') &&
  $('member-detail').innerHTML.includes('target="_blank"'),
  $('member-detail').innerHTML.slice(-400));
sandbox.detailMember = 'chovy';
sandbox.renderMemberDetail(memberDetailFixture('chovy'), null, null);
check('无 vncUrl 的成员详情页不出现该链接', vncLinks().length === 0, $('member-detail').innerHTML.slice(-400));

console.log(`\n${pass} passed, ${fail} failed, unhandledRejections=${rejections}`);
if (fail) process.exit(1);
