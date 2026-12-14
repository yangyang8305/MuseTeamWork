// #972 探针汇总总览行测试。缺省 ../console/console.html，可传参指定基线（预期至少 3 项失败）。
// 跑法: node tests/test_console_probe_summary_972.mjs [path-to-console.html]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || (fs.existsSync(path.join(here, '..', 'console', 'console.html')) ? path.join(here, '..', 'console', 'console.html') : path.join(here, '..', 'console.html'));
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };

const mFmt = html.match(/const fmtTimeAbs = t => \{[\s\S]*?\n\};/);
const mBlock = html.match(/\/\* probe-summary-972:start \*\/([\s\S]*?)\/\* probe-summary-972:end \*\//);
check('探针汇总逻辑块存在', !!mBlock);
const api = (mFmt && mBlock)
  ? new Function(mFmt[0] + '\n' + mBlock[1] +
      '; return { probeSummaryModel, probeSummaryParse, probeSummaryLineText, probeSummaryLineHtml, PROBE_SUMMARY_PATH };')()
  : null;

const NOW = Date.parse('2026-12-12T00:00:00Z');
const fresh = {
  generatedAt: '2026-12-11T23:50:21.974635+00:00', windowHours: 24,
  services: {
    ghostbus: { count: 5, p95Ms: 309.2, jitterMs: 60.2, insufficient: false },
    'fleet-ws': { count: 5, p95Ms: 300.6, jitterMs: 71.6, insufficient: false },
    'fleet-console': { count: 5, p95Ms: 306.6, jitterMs: 81.6, insufficient: false },
  },
};
const line = api ? api.probeSummaryLineText(api.probeSummaryModel(fresh, NOW)) : '';
check('正常三服务数值齐全（count/p95/抖动）',
  line.includes('ghostbus count 5 · p95 309.2ms · 抖动 60.2ms') &&
  line.includes('fleet-ws count 5 · p95 300.6ms · 抖动 71.6ms') &&
  line.includes('fleet-console count 5 · p95 306.6ms · 抖动 81.6ms'), line);
check('生成时间以 JST 显示且新鲜不标过期',
  line.includes('2026-12-12 08:50:21 JST') && !line.includes('已过期'), line);
check('正常值不进异常计数',
  !!api && api.probeSummaryModel(fresh, NOW).exception === false &&
  api.probeSummaryModel(fresh, NOW).exceptionCount === 0);

const insuff = JSON.parse(JSON.stringify(fresh));
insuff.services.ghostbus = { count: 2, p95Ms: null, jitterMs: null, insufficient: true };
const insuffLine = api ? api.probeSummaryLineText(api.probeSummaryModel(insuff, NOW)) : '';
check('insufficient 显示样本不足且不显示 p95/抖动假数字',
  insuffLine.includes('ghostbus 样本不足（count 2）') &&
  !/ghostbus[^；]*p95/.test(insuffLine) && insuffLine.includes('fleet-ws count 5'), insuffLine);

check('文件缺失（null）显示未知不报错',
  !!api && api.probeSummaryLineText(api.probeSummaryModel(null, NOW)) === '探针 24h p95/抖动：未知');
check('坏 JSON 显示未知不报错',
  !!api && api.probeSummaryLineText(api.probeSummaryParse('{oops', NOW)) === '探针 24h p95/抖动：未知');

const stale = JSON.parse(JSON.stringify(fresh));
stale.generatedAt = '2026-12-11T21:59:59Z'; // 距 NOW 超 2 小时
const staleModel = api ? api.probeSummaryModel(stale, NOW) : null;
check('generatedAt 超 2 小时标过期（文本与徽标）',
  !!staleModel && staleModel.stale === true &&
  api.probeSummaryLineText(staleModel).includes('已过期') &&
  api.probeSummaryLineHtml(staleModel).includes('badge badge--bad">已过期'));
const borderline = JSON.parse(JSON.stringify(fresh));
borderline.generatedAt = '2026-12-11T22:00:00Z'; // 恰 2 小时，未超
check('恰 2 小时不算过期',
  !!api && api.probeSummaryModel(borderline, NOW).stale === false);

const over = JSON.parse(JSON.stringify(fresh));
over.services.ghostbus = { count: 9, p95Ms: 1500, jitterMs: 60, insufficient: false };
over.services['fleet-ws'] = { count: 9, p95Ms: 300, jitterMs: 900, insufficient: false };
const overModel = api ? api.probeSummaryModel(over, NOW) : null;
const overHtml = api && overModel ? api.probeSummaryLineHtml(overModel) : '';
check('p95>1000 或 jitter>500 标红（text-err）且进异常计数',
  !!overModel && overModel.exception === true && overModel.exceptionCount === 2 &&
  overHtml.includes('<span class="text-err">ghostbus count 9') &&
  overHtml.includes('<span class="text-err">fleet-ws count 9') &&
  !overHtml.includes('<span class="text-err">fleet-console'), overHtml);
const atLimit = JSON.parse(JSON.stringify(fresh));
atLimit.services.ghostbus = { count: 9, p95Ms: 1000, jitterMs: 500, insufficient: false };
check('恰在阈值（1000/500）不标红不进异常',
  !!api && api.probeSummaryModel(atLimit, NOW).exception === false);

const missingField = JSON.parse(JSON.stringify(fresh));
delete missingField.services['fleet-ws'].p95Ms;
delete missingField.services['fleet-console'];
const mfLine = api ? api.probeSummaryLineText(api.probeSummaryModel(missingField, NOW)) : '';
check('字段缺失/服务缺失该服务显示未知、其余照常',
  mfLine.includes('ghostbus count 5') && mfLine.includes('fleet-ws 未知') &&
  mfLine.includes('fleet-console 未知'), mfLine);
check('generatedAt 缺失或非法整体未知',
  !!api && api.probeSummaryModel({ services: fresh.services }, NOW).known === false &&
  api.probeSummaryModel({ generatedAt: 'not-a-date', services: fresh.services }, NOW).known === false);
check('负数/字符串数值不采信（该服务未知）',
  !!api && (() => { const d = JSON.parse(JSON.stringify(fresh));
    d.services.ghostbus = { count: -1, p95Ms: '309', jitterMs: 60, insufficient: false };
    return api.probeSummaryLineText(api.probeSummaryModel(d, NOW)).includes('ghostbus 未知'); })());

check('总览探针行元素存在且可换行防 390 溢出',
  html.includes('<span class="ov-diag-label">探针 24h p95/抖动</span>') &&
  html.includes('class="ov-diag-value text-dim" id="ov-probe-summary"') &&
  /\.ov-diag-value\{overflow-wrap:anywhere/.test(html));
check('复用现有 /api/ws/file 读 probe-summary.json，不新开接口',
  !!api && api.PROBE_SUMMARY_PATH === 'probe-summary.json' &&
  html.includes("apiFetch('/api/ws/file?path=' + encodeURIComponent(PROBE_SUMMARY_PATH))") &&
  !html.includes('/api/probe'));
check('刷新接线含 loadProbeSummary 且渲染后刷新异常区',
  html.includes('loadBootTunnel(); loadProbeSummary();') &&
  /async function loadProbeSummary\(\)\{[\s\S]*?renderProbeSummaryLine\(\);\s*renderExceptionZone\(\);/.test(html));
check('异常区含探针延迟类并传入 probeSummaryRaw',
  html.includes("{ key: 'probeSummary', label: '探针延迟', tab: 'workspace', badge: 'badge--bad' }") &&
  /computeExceptionZone\([^)]*bootTunnelRaw, probeSummaryRaw/.test(html));
check('未知时探针类不进异常区正常计数行',
  html.includes("!(c.key === 'probeSummary' && !z.probeSummary.known)"));

console.log(`target=${target} pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
