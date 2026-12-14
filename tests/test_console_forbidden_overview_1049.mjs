// #978 越权尝试计数进控制台总览行测试（交付目录 task-1049）。
// 跑法: node tests/test_console_forbidden_overview_1049.mjs [path-to-console.html]
// 候选路径口径仿既有控制台测试：参数或环境变量 CONSOLE_HTML_PATH 可覆盖，
// 缺省优先 console/ 现行版，再退到同级候选 console.html。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const candidates = [
  process.argv[2],
  process.env.CONSOLE_HTML_PATH,
  path.join(here, '..', 'console', 'console.html'),
  path.join(here, '..', 'console.html'),
].filter(Boolean);
const target = candidates.find(p => fs.existsSync(p)) || candidates[0];
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };

const mFmt = html.match(/const fmtTimeAbs = t => \{[\s\S]*?\n\};/);
const mBlock = html.match(/\/\* forbidden-overview-1049:start \*\/([\s\S]*?)\/\* forbidden-overview-1049:end \*\//);
check('越权尝试逻辑块存在', !!mBlock);
const api = (mFmt && mBlock)
  ? new Function(mFmt[0] + '\n' + mBlock[1] +
      '; return { forbiddenAttemptModel, forbiddenAttemptLineText, forbiddenAttemptLineHtml, FORBIDDEN_ATTEMPT_TYPE };')()
  : null;

const NOW = Date.parse('2026-12-12T02:00:00Z');
const ev = (actor, at, type = 'forbidden.attempt') => ({ type, actor, at, summary: 'x' });

// 0 次：只显示计数、不计异常、无最近一次
const m0 = api ? api.forbiddenAttemptModel([], NOW) : null;
check('0 次计数为 0 且不计异常',
  !!m0 && m0.known && m0.recent24h === 0 && m0.total === 0 &&
  m0.exception === false && m0.exceptionCount === 0 &&
  api.forbiddenAttemptLineText(m0) === '越权尝试：近 24 小时 0 次 · 累计 0 次',
  m0 ? api.forbiddenAttemptLineText(m0) : '');
check('0 次不标红',
  !!api && !!m0 && !api.forbiddenAttemptLineHtml(m0).includes('text-err'));

// 24h 内：计数、标红、进异常计数（按近 24h 次数）
const mIn = api ? api.forbiddenAttemptModel([
  ev('worker-02', '2026-12-12T01:30:00Z'),
  ev('console', '2026-12-11T03:00:00Z'),
  ev('worker-01', '2026-12-10T02:00:00Z'),
], NOW) : null;
check('24h 内计数与累计分离',
  !!mIn && mIn.recent24h === 2 && mIn.total === 3, JSON.stringify(mIn));
check('24h 内有尝试计入异常区计数',
  !!mIn && mIn.exception === true && mIn.exceptionCount === 2);
check('24h 内行内用错误色',
  !!api && !!mIn && api.forbiddenAttemptLineHtml(mIn).includes('<span class="text-err">近 24 小时 2 次</span>'),
  api && mIn ? api.forbiddenAttemptLineHtml(mIn) : '');
check('最近一次取最新且时间以 JST 显示',
  !!api && !!mIn && mIn.latestActor === 'worker-02' &&
  api.forbiddenAttemptLineText(mIn).includes('最近一次 worker-02（2026-12-12 10:30:00 JST）'),
  api && mIn ? api.forbiddenAttemptLineText(mIn) : '');

// 24h 外：只计累计、不计异常；恰好 24h 前计入近 24 小时
const mOut = api ? api.forbiddenAttemptModel([ev('worker-02', '2026-12-10T01:59:59Z')], NOW) : null;
check('24h 外只计累计不计异常',
  !!mOut && mOut.recent24h === 0 && mOut.total === 1 &&
  mOut.exception === false && mOut.exceptionCount === 0 &&
  api.forbiddenAttemptLineText(mOut).includes('累计 1 次'));
check('恰好 24h 前计入近 24 小时',
  !!api && api.forbiddenAttemptModel([ev('a', '2026-12-11T02:00:00Z')], NOW).recent24h === 1);
check('乱序事件最近一次仍取时间最大者',
  !!api && api.forbiddenAttemptModel([
    ev('newer', '2026-12-12T01:00:00Z'), ev('older', '2026-12-12T00:00:00Z'),
  ], NOW).latestActor === 'newer');
check('其他事件类型不计入',
  !!api && api.forbiddenAttemptModel([
    ev('a', '2026-12-12T01:00:00Z', 'task_created'),
    ev('b', '2026-12-12T01:00:00Z', 'file.put'),
  ], NOW).total === 0);

// 畸形与缺失：跳过/未知，不报错
check('畸形条目跳过不报错',
  !!api && (() => {
    const m = api.forbiddenAttemptModel(
      [null, 'x', 42, [], {}, { type: 'forbidden.attempt' },
       { type: 'forbidden.attempt', at: 'not-a-date', actor: 'a' },
       ev('ok', '2026-12-12T01:00:00Z')], NOW);
    return m.known && m.total === 1 && m.recent24h === 1 && m.latestActor === 'ok';
  })());
check('actor 缺失时最近一次显示未知但仍计数',
  !!api && (() => {
    const m = api.forbiddenAttemptModel([{ type: 'forbidden.attempt', at: '2026-12-12T01:00:00Z' }], NOW);
    return m.total === 1 && m.latestActor === '未知';
  })());
check('events 缺失/非数组显示未知不计异常',
  !!api && [null, undefined, {}, 'x', 42].every(v => {
    const m = api.forbiddenAttemptModel(v, NOW);
    return m.known === false && m.exceptionCount === 0 &&
      api.forbiddenAttemptLineText(m) === '越权尝试：未知';
  }));
check('actor 中的 HTML 被转义',
  !!api && (() => {
    const m = api.forbiddenAttemptModel([ev('<b>x</b>', '2026-12-12T01:00:00Z')], NOW);
    const h = api.forbiddenAttemptLineHtml(m);
    return h.includes('&lt;b&gt;x&lt;/b&gt;') && !h.includes('<b>x</b>');
  })());

// 异常区联动：抽 computeExceptionZone 以桩模型验证 total 与 forbidden 类
const mExc = html.match(/const EXC_STUCK_MS[\s\S]*?\nfunction excDetail/);
check('异常区计算块可抽取', !!mExc);
let zone = null, zone0 = null;
if (mExc && api) {
  const stubs = `
    const depCooldownModel = () => ({ known: false, exception: false, exceptionCount: 0 });
    const bootTunnelModel = () => ({ known: false, exception: false, exceptionCount: 0 });
    const probeSummaryModel = () => ({ known: false, exception: false, exceptionCount: 0, services: [] });
    const archiveTriggerModel = () => ({ known: false, exception: false, exceptionCount: 0 });
  `;
  const body = mExc[0].replace(/\nfunction excDetail$/, '');
  const compute = new Function('forbiddenAttemptModel',
    stubs + body + '; return computeExceptionZone;')(api.forbiddenAttemptModel);
  const base = { claimed: [], agents: [], done: [] };
  zone = compute({ ...base, events: [ev('worker-02', new Date().toISOString())] }, [], 0, null, null, null, null);
  zone0 = compute({ ...base, events: [] }, [], 0, null, null, null, null);
}
check('异常区联动：24h 内尝试进 forbidden 类与 total',
  !!zone && zone.forbidden && zone.forbidden.count === 1 && zone.total >= 1 && zone.allOk === false,
  JSON.stringify(zone && zone.forbidden));
check('异常区联动：0 次不进异常且可全正常',
  !!zone0 && zone0.forbidden && zone0.forbidden.count === 0 && zone0.total === 0 && zone0.allOk === true);

// 接线与元素
check('总览越权尝试行元素存在且可换行防 390 溢出',
  html.includes('<span class="ov-diag-label">越权尝试</span>') &&
  html.includes('class="ov-diag-value text-dim" id="ov-forbidden-attempts"') &&
  /\.ov-diag-value\{overflow-wrap:anywhere/.test(html));
check('异常区含越权尝试类（审计页、错误徽标）',
  html.includes("{ key: 'forbidden', label: '越权尝试', tab: 'audit', badge: 'badge--bad' }"));
check('未知时越权尝试类不进异常区正常计数行',
  html.includes("!(c.key === 'forbidden' && !z.forbidden.known)"));
check('主刷新渲染越权尝试行后刷异常区，数据只用 state.events',
  html.includes('renderForbiddenAttemptLine();\n    renderExceptionZone();') &&
  html.includes('forbiddenAttemptModel(state ? state.events : null)') &&
  !html.includes('/api/forbidden'));

console.log(`target=${target} pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
