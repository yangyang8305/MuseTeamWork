// #1014 测试耗时趋势 warning 进总览异常区测试。缺省 ../console/console.html
// （console/ 优先，不指向仓库根裸名 console.html），可用环境变量
// CONSOLE_HTML 或传参指定基线（预期至少 6 项失败）。
// 跑法: node tests/test_console_suite_duration_trend_1014.mjs [path-to-console.html]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || process.env.CONSOLE_HTML || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };

const mFmt = html.match(/const fmtTimeAbs = t => \{[\s\S]*?\n\};/);
const mBlock = html.match(/\/\* suite-duration-trend-1014:start \*\/([\s\S]*?)\/\* suite-duration-trend-1014:end \*\//);
check('测试耗时趋势逻辑块存在', !!mBlock);
const api = (mFmt && mBlock)
  ? new Function(mFmt[0] + '\n' + mBlock[1] +
      '; return { suiteDurationTrendModel, suiteDurationTrendParse, suiteDurationTrendLineText, suiteDurationTrendLineHtml, SUITE_DURATION_TREND_PATH, SUITE_DURATION_TREND_STALE_MS };')()
  : null;

const NOW = Date.parse('2026-12-12T10:52:34Z');
const base = { generatedAt: '2026-12-12T10:50:00Z', window: 20,
  suites: [
    { suite: 'tests-stubs', latest: 155.5, median: 100, pct: 55.5, diff: 55.5,
      prior_samples: 20, total_samples: 21, verdict: 'warning' },
    { suite: 'python', latest: 90, median: 100, pct: -10, diff: -10,
      prior_samples: 20, total_samples: 21, verdict: 'ok' },
  ],
  summary: { suites: 2, warning_suites: 1, bad_lines: 0, valid_records: 42, total_lines: 42 } };
const warn = api ? api.suiteDurationTrendModel(base, NOW) : null;
const warnLine = api ? api.suiteDurationTrendLineText(warn) : '';
check('warning 腿进异常计数1且行含腿名+涨幅数字与文件一致',
  !!warn && warn.exception === true && warn.exceptionCount === 1 &&
  warnLine.includes('tests-stubs +55.5%') &&
  warnLine.includes('最近 155.5s / 中位 100s'), warnLine);
check('判定时间以 JST 显示', warnLine.includes('2026-12-12 19:50:00 JST'), warnLine);
check('warning 行带 badge--warn 与可点进详情按钮',
  !!api && api.suiteDurationTrendLineHtml(warn).includes('badge badge--warn') &&
  api.suiteDurationTrendLineHtml(warn).includes('data-suite-duration-goto="workspace"') &&
  api.suiteDurationTrendLineHtml(warn).includes('查看详情'));
check('涨幅最多 3 位小数原样显示',
  !!api && api.suiteDurationTrendLineText(api.suiteDurationTrendModel(
    { ...base, suites: [{ ...base.suites[0], pct: 46.667 }] }, NOW)).includes('+46.667%'));

const okData = { ...base, suites: base.suites.map(s => ({ ...s, verdict: 'ok' })) };
const ok = api ? api.suiteDurationTrendModel(okData, NOW) : null;
check('无 warning 不进异常计数且显示腿数',
  !!ok && ok.exception === false && ok.exceptionCount === 0 &&
  api.suiteDurationTrendLineText(ok).includes('无 warning（2 腿）'));
const unkLeg = api ? api.suiteDurationTrendModel({ ...base, suites: [
  { suite: 'solo', latest: 42, median: null, pct: null, diff: null,
    prior_samples: 0, total_samples: 1, verdict: 'unknown' }] }, NOW) : null;
check('unknown 腿不进异常计数',
  !!unkLeg && unkLeg.known === true && unkLeg.exceptionCount === 0 &&
  api.suiteDurationTrendLineText(unkLeg).includes('无 warning（1 腿）'));
check('pct 为 inf 时显示 +inf% 且进计数',
  !!api && (() => { const m = api.suiteDurationTrendModel({ ...base, suites: [
    { ...base.suites[0], median: 0, pct: 'inf' }] }, NOW);
    return m.exceptionCount === 1 &&
      api.suiteDurationTrendLineText(m).includes('+inf%'); })());

check('文件缺失（null）显示 unknown 不进计数',
  !!api && api.suiteDurationTrendLineText(api.suiteDurationTrendModel(null, NOW)) === '测试耗时趋势：unknown' &&
  api.suiteDurationTrendModel(null, NOW).exceptionCount === 0);
check('坏 JSON 显示 unknown 不报错',
  !!api && api.suiteDurationTrendLineText(api.suiteDurationTrendParse('{oops', NOW)) === '测试耗时趋势：unknown');
const stale = api ? api.suiteDurationTrendModel(
  { ...base, generatedAt: '2026-12-10T10:50:00Z' }, NOW) : null;
check('过期（>48h）显示 unknown 不进计数',
  !!stale && stale.known === false && stale.stale === true &&
  stale.exceptionCount === 0 &&
  api.suiteDurationTrendLineText(stale) === '测试耗时趋势：unknown');
check('48h 内不算过期',
  !!api && api.suiteDurationTrendModel(
    { ...base, generatedAt: '2026-12-10T11:52:34Z' }, NOW).known === true);
check('字段非法显示 unknown',
  !!api &&
  api.suiteDurationTrendModel({ ...base, suites: 'x' }, NOW).known === false &&
  api.suiteDurationTrendModel({ ...base, generatedAt: 'not-a-date' }, NOW).known === false &&
  api.suiteDurationTrendModel({ ...base, suites: [{ ...base.suites[0], verdict: 'bad' }] }, NOW).known === false &&
  api.suiteDurationTrendModel({ ...base, suites: [{ ...base.suites[0], median: null }] }, NOW).known === false &&
  api.suiteDurationTrendModel({ ...base, suites: [{ ...base.suites[0], pct: '55' }] }, NOW).known === false &&
  api.suiteDurationTrendModel({ ...base, suites: [{ ...base.suites[0], latest: -1 }] }, NOW).known === false);
check('腿名 HTML 转义',
  !!api && (() => { const m = api.suiteDurationTrendModel({ ...base, suites: [
    { ...base.suites[0], suite: '<b>x</b>' }] }, NOW);
    const h = api.suiteDurationTrendLineHtml(m);
    return h.includes('&lt;b&gt;x&lt;/b&gt;') && !h.includes('<b>x</b>'); })());

check('总览测试耗时行元素存在且可换行防 390 溢出',
  html.includes('<span class="ov-diag-label">测试耗时趋势</span>') &&
  html.includes('class="ov-diag-value text-dim" id="ov-suite-duration-trend"') &&
  /\.ov-diag-value\{overflow-wrap:anywhere/.test(html));
check('复用现有 /api/ws/file 读约定 JSON，不新开接口',
  !!api && api.SUITE_DURATION_TREND_PATH === 'suite-duration-trend-latest.json' &&
  html.includes("apiFetch('/api/ws/file?path=' + encodeURIComponent(SUITE_DURATION_TREND_PATH))") &&
  !html.includes('/api/suite'));
check('刷新接线含 loadSuiteDurationTrend 且渲染后刷新异常区、请求序号防竞态',
  html.includes('loadArchiveTrigger(); loadSuiteDurationTrend();') &&
  /async function loadSuiteDurationTrend\(\)\{[\s\S]*?suiteDurationTrendReq[\s\S]*?renderSuiteDurationTrendLine\(\);\s*renderExceptionZone\(\);/.test(html));
check('异常区含测试耗时类并传入 suiteDurationTrendRaw、详情含腿名涨幅',
  html.includes("{ key: 'suiteDurationTrend', label: '测试耗时', tab: 'workspace', badge: 'badge--warn' }") &&
  html.includes('archiveTriggerRaw, suiteDurationTrendRaw)') &&
  html.includes("if (key === 'suiteDurationTrend') return item.items.length ? item.items.map(s => suiteDurationTrendWarningText(s))"));
check('未知时测试耗时类不进异常区正常计数行',
  html.includes("!(c.key === 'suiteDurationTrend' && !z.suiteDurationTrend.known)"));

console.log(`target=${target} pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
