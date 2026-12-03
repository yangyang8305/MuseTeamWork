// 任务 #430 桩测试：用量页每成员一行「催报」按钮（只做界面，服务端 #429 并行开发）。
// 基线 console-v44.html -> 改后 console-v44-nudge-ui.html。
// 用法：node tests/test_430.mjs（在 work-430/ 下运行）。
// 1-8 项：抽取改后文件里的 renderUsage / usageNudgeCell / nudgeUsage 源码，
// 在 node 里用假 DOM + fetch 桩实跑断言，不依赖浏览器与服务端。
// 9 项：diff 只动催报界面相关处（还原用量块后与基线逐字节一致）。
// 10 项：起本地桩服务（stub_server.py），用 task-331/console_height_check.py
// 经真浏览器实测两份文件各页高度（总览 ≤1080、其余 ≤1350），结果写
// height-before.txt / height-after.txt。
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const base = readFileSync(join(root, 'console-v44.html'), 'utf8');
const fixed = readFileSync(join(root, 'console-v44-nudge-ui.html'), 'utf8');

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}

// ---------- 假 DOM：只实现 renderUsage / nudgeUsage 用到的部分 ----------
function makeDom() {
  const usageEl = { innerHTML: '' };
  const elements = { usage: usageEl };
  const $ = id => elements[id] || null;
  let cacheHtml = null, cacheBtns = null;
  function buttons() {
    if (usageEl.innerHTML === cacheHtml && cacheBtns) return cacheBtns;
    cacheHtml = usageEl.innerHTML;
    cacheBtns = [];
    const re = /<button([^>]*)>(.*?)<\/button>/g;
    let m;
    while ((m = re.exec(usageEl.innerHTML))) {
      const attrs = m[1];
      const dm = /data-nudge="([^"]*)"/.exec(attrs);
      if (!dm) continue;
      const btn = {
        dataset: { nudge: dm[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&') },
        disabled: /(?:^|\s)disabled(?:\s|$|=)/.test(attrs),
        onclick: null,
        click() { return this.onclick ? this.onclick() : undefined; },
      };
      cacheBtns.push(btn);
    }
    return cacheBtns;
  }
  const document = { querySelectorAll: sel => sel === '#usage [data-nudge]' ? buttons() : [] };
  return { $, document, usageEl, buttons };
}

// 从改后文件抽取 esc + 用量块（renderUsage ~ nudgeUsage），实跑。
function makeEnv(stateObj, fetchFn) {
  const escSrc = /const esc = [^\n]+\n/.exec(fixed)[0];
  const shortTsM = /^function shortTs\(s\)\{.*$/m.exec(fixed);
  const shortTsSrc = shortTsM ? shortTsM[0] + '\n' : '';
  const start = fixed.indexOf('function renderUsage(){');
  const end = fixed.indexOf('const WS_CLEAN_DAYS', start);
  if (start < 0 || end < 0) throw new Error('用量块抽取失败');
  const code = fixed.slice(start, end);
  const dom = makeDom();
  const factory = new Function('$', 'document', 'fetch', 'state',
    escSrc + '\n' + shortTsSrc + code + '\nreturn {renderUsage, nudgeUsage};');
  const fns = factory(dom.$, dom.document, fetchFn, stateObj);
  return { ...fns, dom };
}

function stubFetch(handler) {
  const calls = [];
  const fetch = async (url, opts = {}) => {
    let body;
    try { body = opts.body ? JSON.parse(opts.body) : undefined; } catch { body = undefined; }
    calls.push({ url, method: opts.method, body });
    return handler(url, opts, body);
  };
  return { fetch, calls };
}
const resp = (ok, status, data, { jsonThrows = false } = {}) => ({
  ok, status,
  json: async () => { if (jsonThrows) throw new Error('Unexpected token < in JSON'); return data; },
});

const members = [
  { name: 'worker-01', week_pct: 45, extra: '0% used / 1B left', reset: '2026-12-07 00:45 JST', asof: '2026/12/2 10:00:00' },
  { name: 'worker-02', week_pct: 61, extra: '0% used / 1B left', reset: '2026-12-07 00:45 JST', asof: '2026/12/2 10:00:00' },
];
const agentsOk = [
  { name: 'chovy', present: true },
  { name: 'worker-01', present: true },
  { name: 'worker-02', present: true },
];
const stateOk = { usage: { alert_at_pct: 80, members }, agents: agentsOk };
const statePaused = { usage: { alert_at_pct: 80, members }, agents: agentsOk.map(a => a.name === 'worker-02' ? { ...a, dispatchPaused: true } : a) };
const stateOffline = { usage: { alert_at_pct: 80, members }, agents: agentsOk.map(a => a.name === 'worker-02' ? { ...a, present: false } : a) };

function rowHtml(html, name) {
  const rows = html.match(/<tr>[\s\S]*?<\/tr>/g) || [];
  return rows.find(r => r.includes(`data-nudge="${name}"`)) || '';
}
function nudgeNote(html, name) {
  const m = /<span class="text-dim">([^<]*)<\/span>/.exec(rowHtml(html, name));
  return m ? m[1] : '';
}

// 1. 按钮存在且每成员一行。
{
  const env = makeEnv(stateOk, stubFetch(() => resp(true, 200, { id: 431 })).fetch);
  env.renderUsage();
  const btns = env.dom.buttons();
  check('1 用量表每成员一行都有「催报」按钮（基线无此按钮）',
    !base.includes('data-nudge') && fixed.includes('<th>催报</th>') &&
    btns.length === 2 && btns.map(b => b.dataset.nudge).join(',') === 'worker-01,worker-02' &&
    btns.every(b => !b.disabled),
    `buttons=${btns.map(b => b.dataset.nudge + (b.disabled ? '(置灰)' : '')).join(',')}`);
}

// 2. 点后 POST /api/usage/nudge {member}；3. 成功显示任务号；8. 刷新后状态保留。
const f2 = stubFetch(() => resp(true, 200, { id: 431 }));
const env2 = makeEnv(stateOk, f2.fetch);
env2.renderUsage();
await env2.dom.buttons().find(b => b.dataset.nudge === 'worker-02').click();
check('2 点击后 POST /api/usage/nudge {member}',
  f2.calls.length === 1 && f2.calls[0].url === '/api/usage/nudge' &&
  f2.calls[0].method === 'POST' &&
  JSON.stringify(f2.calls[0].body) === JSON.stringify({ member: 'worker-02' }),
  JSON.stringify(f2.calls));
check('3 成功时行内显示已派发任务号',
  nudgeNote(env2.dom.usageEl.innerHTML, 'worker-02') === '已派发任务 #431',
  nudgeNote(env2.dom.usageEl.innerHTML, 'worker-02'));
env2.renderUsage();
check('8 催报成功状态在刷新重渲染后仍保留',
  nudgeNote(env2.dom.usageEl.innerHTML, 'worker-02') === '已派发任务 #431');

// 4. 失败显示服务端返回的原因。
{
  const f4 = stubFetch(() => resp(false, 400, { error: '成员已停派' }));
  const env4 = makeEnv(stateOk, f4.fetch);
  env4.renderUsage();
  await env4.dom.buttons().find(b => b.dataset.nudge === 'worker-01').click();
  check('4 失败时行内显示服务端返回的原因',
    nudgeNote(env4.dom.usageEl.innerHTML, 'worker-01') === '催报失败：成员已停派',
    nudgeNote(env4.dom.usageEl.innerHTML, 'worker-01'));
}

// 5. 停派成员置灰并注明原因（且不发请求）。
{
  const f5 = stubFetch(() => { throw new Error('停派成员不应发请求'); });
  const env5 = makeEnv(statePaused, f5.fetch);
  env5.renderUsage();
  const b5 = env5.dom.buttons().find(b => b.dataset.nudge === 'worker-02');
  const b5other = env5.dom.buttons().find(b => b.dataset.nudge === 'worker-01');
  check('5 停派成员按钮置灰并注明「停派中」，其他成员不受影响',
    b5.disabled && nudgeNote(env5.dom.usageEl.innerHTML, 'worker-02') === '停派中' &&
    !b5other.disabled && f5.calls.length === 0,
    `worker-02 disabled=${b5.disabled} note=${nudgeNote(env5.dom.usageEl.innerHTML, 'worker-02')}`);
}

// 6. 离线成员置灰并注明原因。
{
  const env6 = makeEnv(stateOffline, stubFetch(() => resp(true, 200, { id: 431 })).fetch);
  env6.renderUsage();
  const b6 = env6.dom.buttons().find(b => b.dataset.nudge === 'worker-02');
  check('6 离线成员按钮置灰并注明「离线」',
    b6.disabled && nudgeNote(env6.dom.usageEl.innerHTML, 'worker-02') === '离线',
    `disabled=${b6.disabled} note=${nudgeNote(env6.dom.usageEl.innerHTML, 'worker-02')}`);
}

// 7. 接口 404（#429 未合入）时不抛错、行内显示原因。
{
  const f7 = stubFetch(() => resp(false, 404, null, { jsonThrows: true }));
  const env7 = makeEnv(stateOk, f7.fetch);
  env7.renderUsage();
  let threw = false;
  try { await env7.dom.buttons().find(b => b.dataset.nudge === 'worker-02').click(); } catch { threw = true; }
  check('7 接口 404 时不抛错、行内显示接口未就绪原因',
    !threw && nudgeNote(env7.dom.usageEl.innerHTML, 'worker-02') === '催报失败：接口未就绪（404）',
    `threw=${threw} note=${nudgeNote(env7.dom.usageEl.innerHTML, 'worker-02')}`);
}

// 9. diff 只动催报界面相关处：把用量块（renderUsage ~ nudgeUsage）还原为基线版，改后文件须与基线逐字节一致。
{
  const start = fixed.indexOf('function renderUsage(){');
  const end = fixed.indexOf('const WS_CLEAN_DAYS', start);
  const oldStart = base.indexOf('function renderUsage(){');
  const oldEnd = base.indexOf('const WS_CLEAN_DAYS', oldStart);
  const reverted = fixed.slice(0, start) + base.slice(oldStart, oldEnd) + fixed.slice(end);
  check('9 diff 只动催报界面相关处（还原用量块后与基线逐字节一致）',
    start > 0 && end > start && reverted === base,
    reverted === base ? '' : '还原后仍与基线不一致');
}

// 10. 页面高度不回归：起桩服务，真浏览器实测基线与改后各页高度。
{
  const PORT = 8933;
  const server = spawn('python3', ['stub_server.py', String(PORT)], { cwd: root, stdio: 'ignore' });
  let heightOk = false, heightDetail = '';
  try {
    let ready = false;
    for (let i = 0; i < 50 && !ready; i++) {
      try { const r = await fetch(`http://127.0.0.1:${PORT}/console-v44.html`); ready = r.ok; } catch { /* 未起 */ }
      if (!ready) await new Promise(r => setTimeout(r, 200));
    }
    if (!ready) throw new Error('桩服务未就绪');
    const heightScript = join(root, 'task-331', 'console_height_check.py');
    const runCheck = file => spawnSync('python3', [heightScript, '--url', `http://127.0.0.1:${PORT}/${file}`], { encoding: 'utf8', timeout: 180000 });
    const before = runCheck('console-v44.html');
    const after = runCheck('console-v44-nudge-ui.html');
    writeFileSync(join(root, 'height-before.txt'), before.stdout || '');
    writeFileSync(join(root, 'height-after.txt'), after.stdout || '');
    heightOk = before.status === 0 && after.status === 0 && /PASS/.test(after.stdout || '');
    heightDetail = `基线 exit=${before.status}，改后 exit=${after.status}` +
      (after.stdout ? `；改后：${(after.stdout.match(/usage:.*/) || [''])[0]}` : '') +
      (after.stderr ? `；stderr：${after.stderr.slice(0, 200)}` : '');
  } catch (e) {
    heightDetail = '异常：' + e.message;
  } finally {
    server.kill();
  }
  check('10 页面高度不回归（总览 ≤1080、其余 ≤1350；桩服务＋真浏览器实测）', heightOk, heightDetail);
}

console.log(`\n${pass} 通过，${fail} 失败，共 ${pass + fail} 项`);
process.exit(fail ? 1 : 0);
