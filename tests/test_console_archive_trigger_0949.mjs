// #975 归档触发判定总览行测试（交付目录 task-0949a）。
// 跑法: node tests/test_console_archive_trigger_0949.mjs [path-to-console.html]
// 基线路径用参数或环境变量 CONSOLE_HTML_PATH 传入；缺省优先 console/console.html
// 分支（#949 守卫口径），再退到同级候选 console.html，不指向仓库根裸名。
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
const mBlock = html.match(/\/\* archive-trigger-0949:start \*\/([\s\S]*?)\/\* archive-trigger-0949:end \*\//);
check('归档触发逻辑块存在', !!mBlock);
const api = (mFmt && mBlock)
  ? new Function(mFmt[0] + '\n' + mBlock[1] +
      '; return { archiveTriggerModel, archiveTriggerParse, archiveTriggerLineText, archiveTriggerLineHtml, ARCHIVE_TRIGGER_PATH };')()
  : null;

const trigger = { at: '2026-12-12T00:49:00Z', decision: 'trigger',
  consecutive_warn_or_above: 3, required_consecutive: 3, latest_level: 'warn' };
const tModel = api ? api.archiveTriggerModel(trigger) : null;
const tLine = api && tModel ? api.archiveTriggerLineText(tModel) : '';
check('trigger 显示建议触发归档且进异常区计数1',
  !!tModel && tModel.known && tModel.exception === true && tModel.exceptionCount === 1 &&
  tLine.includes('建议触发归档'), tLine);
check('trigger 行内标红或徽标',
  !!api && !!tModel && (api.archiveTriggerLineHtml(tModel).includes('text-err') ||
    api.archiveTriggerLineHtml(tModel).includes('badge badge--bad')),
  api && tModel ? api.archiveTriggerLineHtml(tModel) : '');
check('判定时间以 JST 显示',
  tLine.includes('2026-12-12 09:49:00 JST'), tLine);
check('连续次数与最近 level 显示',
  tLine.includes('连续 warn 以上 3/3') && tLine.includes('最近 level warn'), tLine);

const noTrig = { ...trigger, decision: 'no-trigger', consecutive_warn_or_above: 1, latest_level: 'ok' };
check('no-trigger 显示不触发且不进异常计数',
  !!api && api.archiveTriggerModel(noTrig).exception === false &&
  api.archiveTriggerModel(noTrig).exceptionCount === 0 &&
  api.archiveTriggerLineText(api.archiveTriggerModel(noTrig)).includes('不触发'));
check('insufficient-history 显示历史不足且不进异常',
  !!api && api.archiveTriggerLineText(api.archiveTriggerModel(
    { ...trigger, decision: 'insufficient-history', consecutive_warn_or_above: 0, latest_level: null }))
    .includes('历史不足') &&
  api.archiveTriggerLineText(api.archiveTriggerModel(
    { ...trigger, decision: 'insufficient-history', consecutive_warn_or_above: 0, latest_level: null }))
    .includes('最近 level null') &&
  api.archiveTriggerModel({ ...trigger, decision: 'insufficient-history' }).exceptionCount === 0);
check('unreadable-history 显示历史不可读且不进异常',
  !!api && api.archiveTriggerLineText(api.archiveTriggerModel(
    { ...trigger, decision: 'unreadable-history', latest_level: 'critical' })).includes('历史不可读') &&
  api.archiveTriggerModel({ ...trigger, decision: 'unreadable-history' }).exceptionCount === 0);

check('文件缺失（null）显示未知不报错',
  !!api && api.archiveTriggerLineText(api.archiveTriggerModel(null)) === '归档触发判定：未知');
check('坏 JSON 显示未知不报错',
  !!api && api.archiveTriggerLineText(api.archiveTriggerParse('{oops')) === '归档触发判定：未知');
check('非法 decision 显示未知',
  !!api && api.archiveTriggerModel({ ...trigger, decision: 'maybe' }).known === false &&
  api.archiveTriggerLineText(api.archiveTriggerModel({ ...trigger, decision: 'maybe' })) === '归档触发判定：未知');
check('非法 latest_level 显示未知',
  !!api && api.archiveTriggerModel({ ...trigger, latest_level: 'fatal' }).known === false);
check('字段缺失显示未知',
  !!api && (() => { const d = { ...trigger }; delete d.required_consecutive;
    return api.archiveTriggerModel(d).known === false; })() &&
  (() => { const d = { ...trigger }; delete d.latest_level;
    return api.archiveTriggerModel(d).known === false; })());
check('时间不可解析显示未知',
  !!api && api.archiveTriggerModel({ ...trigger, at: 'not-a-date' }).known === false);
check('负数/非整数连续次数不采信',
  !!api && api.archiveTriggerModel({ ...trigger, consecutive_warn_or_above: -1 }).known === false &&
  api.archiveTriggerModel({ ...trigger, required_consecutive: 0 }).known === false &&
  api.archiveTriggerModel({ ...trigger, consecutive_warn_or_above: '3' }).known === false);

check('总览归档触发行元素存在且可换行防 390 溢出',
  html.includes('<span class="ov-diag-label">归档触发判定</span>') &&
  html.includes('class="ov-diag-value text-dim" id="ov-archive-trigger"') &&
  /\.ov-diag-value\{overflow-wrap:anywhere/.test(html));
check('复用现有 /api/ws/file 读 archive-trigger-latest.json，不新开接口',
  !!api && api.ARCHIVE_TRIGGER_PATH === 'archive-trigger-latest.json' &&
  html.includes("apiFetch('/api/ws/file?path=' + encodeURIComponent(ARCHIVE_TRIGGER_PATH))") &&
  !html.includes('/api/archive-trigger'));
check('刷新接线含 loadArchiveTrigger 且渲染后刷新异常区',
  html.includes('loadProbeSummary(); loadArchiveTrigger();') &&
  /async function loadArchiveTrigger\(\)\{[\s\S]*?renderArchiveTriggerLine\(\);\s*renderExceptionZone\(\);/.test(html));
check('异常区含归档触发类并传入 archiveTriggerRaw',
  html.includes("{ key: 'archiveTrigger', label: '归档触发', tab: 'workspace', badge: 'badge--bad' }") &&
  /computeExceptionZone\([^)]*probeSummaryRaw, archiveTriggerRaw/.test(html));
check('未知时归档触发类不进异常区正常计数行',
  html.includes("!(c.key === 'archiveTrigger' && !z.archiveTrigger.known)"));

console.log(`target=${target} pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
