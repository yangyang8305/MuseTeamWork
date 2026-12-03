// 任务 #428：收尾 #383 美学缺陷剩余五项。
// 基线 console-v44.html -> 改后 console-v44-fix428.html。
// #14 收件箱行宽约束＋摘要；#28 顶部横幅合并降权；用量页清理卡补内容；
// 文件夹图标改主色调；390 下用量台账列宽收敛（与 #8/#9/#24/#26 同法）。
// 用法：node tests/test_428.mjs（在 work-428/ 下运行）。
// 静态断言＋横幅渲染实跑＋diff 还原比对，不依赖浏览器与服务端。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const base = readFileSync(join(root, 'console-v44.html'), 'utf8');
const fixed = readFileSync(join(root, 'console-v44-fix428.html'), 'utf8');

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}
const count = (s, sub) => s.split(sub).length - 1;

// ---------- #14 收件箱 ----------
// 1. 行宽约束 CSS 存在：收件箱列表项收成 90ch 可读列。
check('1 #14 收件箱行宽约束 CSS 存在（#inbox .line-item max-width:90ch）',
  fixed.includes('#inbox .line-item{max-width:90ch}'));

// 2. 摘要逻辑：正文超 140 字只渲染前 140 字摘要，全文存 inboxText 备展开用。
check('2 #14 长正文只渲染 140 字摘要（inboxText 存全文/摘要）',
  fixed.includes("const summary = chars.length > 140 ? chars.slice(0, 140).join('') + '…' : body;") &&
  fixed.includes("inboxText['inb-' + i] = {full: body, summary};") &&
  fixed.includes('let inboxText = {};'));

// 3. 展开/收起切换全文与摘要（不再只靠 CSS 截断）。
check('3 #14 展开切换全文、收起回到摘要',
  fixed.includes('if (t) el.textContent = open ? t.full : t.summary;'));

// ---------- #28 横幅 ----------
// 4. 汇总条瘦身 CSS 存在。
check('4 #28 汇总条瘦身 CSS 存在（.notice--summary 小 padding）',
  fixed.includes('.notice--summary{padding:6px 12px;line-height:1.5}') &&
  fixed.includes('.notice--summary .alertbar-all{margin-top:6px;border-top:1px solid var(--border);padding-top:6px}'));

// 横幅渲染实跑：抽取改后 renderAlertbar（含 alertbarOpen 状态），用桩 DOM 跑。
function makeRenderer(alerts, pane) {
  const start = fixed.indexOf('let alertbarOpen = false;');
  const end = fixed.indexOf("if (typeof MutationObserver !== 'undefined') {");
  if (start < 0 || end < 0) throw new Error('renderAlertbar 源码未找到');
  const code = fixed.slice(start, end);
  const elements = {
    alertbar: { innerHTML: '' },
    'alertbar-toggle': { onclick: null },
  };
  const $ = id => elements[id] || null;
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const fn = new Function('$', 'visiblePane', 'currentAlerts', 'esc', code + '\nreturn renderAlertbar;');
  const render = fn($, () => pane, alerts, esc);
  return { elements, render };
}
const ALERTS = [
  { level: 'critical', kind: '任务超时', title: '任务 #415 超时', detail: 'worker-01 的任务 #415 执行超过 30 分钟' },
  { level: 'warning', kind: '用量突增', title: 'worker-02 用量突增', detail: '本周用量上涨 12 个百分点' },
];

// 5. 两条告警只渲染一条汇总条：计数＋最高级别标题＋展开按钮，详情默认收起。
{
  const { elements, render } = makeRenderer(ALERTS, 'overview');
  render();
  const html = elements.alertbar.innerHTML;
  check('5 #28 两条告警合并为一条汇总条（计数＋展开按钮，详情默认收起）',
    count(html, 'notice--summary') === 1 &&
    html.includes('当前告警 2 条（严重 1 · 注意 1）') &&
    html.includes('任务 #415 超时') &&
    html.includes('id="alertbar-toggle"') && html.includes('展开全部') &&
    html.includes(' hidden') &&
    count(html, '<div class="notice') === 1,
    html.slice(0, 200));
}

// 6. 点展开后显示全部两条告警，按钮变收起；再点收回。
{
  const { elements, render } = makeRenderer(ALERTS, 'overview');
  render();
  elements['alertbar-toggle'].onclick();
  const openHtml = elements.alertbar.innerHTML;
  const openOk = openHtml.includes('收起') && !openHtml.includes(' hidden') &&
    openHtml.includes('任务 #415 超时') && openHtml.includes('worker-02 用量突增');
  elements['alertbar-toggle'].onclick();
  const closedHtml = elements.alertbar.innerHTML;
  check('6 #28 展开显示全部告警、收起回到汇总条',
    openOk && closedHtml.includes('展开全部') && closedHtml.includes(' hidden'));
}

// 7. 用量页仍过滤「用量突增」告警（#410 行为不回归）；无告警时横幅为空。
{
  const u = makeRenderer(ALERTS, 'usage');
  u.render();
  const usageOk = u.elements.alertbar.innerHTML.includes('当前告警 1 条（严重 1）') &&
    !u.elements.alertbar.innerHTML.includes('worker-02 用量突增');
  const e = makeRenderer([], 'overview');
  e.render();
  check('7 #28 用量页仍过滤用量突增告警、无告警时横幅为空',
    usageOk && e.elements.alertbar.innerHTML === '');
}

// ---------- 清理卡 ----------
// 8. 清理卡补内容：规则文案＋动态汇总占位＋ renderWsUsage 填汇总。
check('8 用量页清理卡补内容（规则文案＋工作区汇总）',
  fixed.includes('只删超 30 天未改的文件，先列清单再删。') &&
  fixed.includes('id="ws-clean-summary"') &&
  fixed.includes("const cs = $('ws-clean-summary');") &&
  fixed.includes('工作区 ${fmtBytes(d.totalBytes)}') &&
  fixed.includes('先选目录，列出其中超期文件'));

// ---------- 文件夹图标 ----------
// 9. 黄色 📁 表情清零，两处文件夹行改用主色调 SVG；SVG 用 currentColor 跟随 --accent。
check('9 文件夹图标改主色调（无 📁、SVG currentColor、两处均用 FOLDER_ICON）',
  !fixed.includes('📁') && count(fixed, '📁') === 0 &&
  fixed.includes("const FOLDER_ICON = '<span class=\"file-icon\"><svg viewBox=\"0 0 16 16\" fill=\"currentColor\"") &&
  fixed.includes('.file-icon{display:inline-flex;vertical-align:-3px;color:var(--accent)}') &&
  count(fixed, '${FOLDER_ICON}') === 2);

// ---------- 用量台账 390 ----------
// 10. 用量表带 data-table--usage；窄屏固定布局＋允许换行（列宽收敛）。
check('10 390 用量台账列宽收敛（data-table--usage＋窄屏固定布局）',
  fixed.includes('<table class="data-table data-table--usage"><tr><th>成员</th>') &&
  fixed.includes('@media (max-width:500px){') &&
  fixed.includes('.table-scroll table.data-table.data-table--usage{width:100%;table-layout:fixed}') &&
  fixed.includes('.table-scroll table.data-table.data-table--usage td.num{white-space:normal}') &&
  fixed.includes('function shortTs(s){') &&
  fixed.includes('<span class="ts-short">${esc(shortTs(m.reset))}</span>') &&
  fixed.includes('.ts-short{display:none}'));

// ---------- 不回归 ----------
// 11. #420 的表格滚动提示未动（.table-scroll 渐隐规则与更新函数仍在）。
check('11 #420 表格滚动提示不回归（渐隐规则＋updateTableScrollHints 仍在）',
  fixed.includes('.table-scroll.is-scrollable:not(.is-at-end){-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 28px),transparent)}') &&
  fixed.includes('function updateTableScrollHints(){'));

// 12. diff 只动五处相关范围：把改动还原后，改后文件须与基线逐字节一致。
function sliceBetween(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a);
  if (a < 0 || b < 0) return null;
  return src.slice(a, b);
}
let reverted = fixed;
let ok12 = true;
function revertOnce(needle, replacement, label) {
  if (typeof needle !== 'string' || count(reverted, needle) !== 1) {
    ok12 = false;
    console.log(`  （还原失败：${label} 出现 ${typeof needle === 'string' ? count(reverted, needle) : 'n/a'} 次）`);
    return;
  }
  reverted = reverted.replace(needle, replacement);
}
// CSS：四块新增
revertOnce('\n/* #428 #28：顶部横幅合并降权——多条告警只留一条瘦身汇总条（条数＋最高级别标题），详情点展开再看；不再每页挂两条大横幅。 */\n.notice--summary{padding:6px 12px;line-height:1.5}\n.notice--summary .alertbar-all{margin-top:6px;border-top:1px solid var(--border);padding-top:6px}', '', '#28 CSS');
revertOnce('\n/* #428 #14：收件箱行宽约束——列表项收成可读列，不再通栏拉满成文字墙（390 不受影响）。 */\n#inbox .line-item{max-width:90ch}', '', '#14 CSS');
revertOnce('\n/* #428 文件夹图标改主色调：黄色文件夹表情换成主色调钢蓝内联 SVG 文件夹。 */\n.file-icon{display:inline-flex;vertical-align:-3px;color:var(--accent)}\n.file-icon svg{width:15px;height:15px}', '', '文件夹 CSS');
revertOnce('\n/* #428 390 下用量台账右列被裁：与 #8/#9/#24/#26 同法收敛列宽——窄屏下用量表改固定布局、允许换行，390 内一次看全五列，不再横向滚动。 */\n@media (max-width:500px){\n  .table-scroll table.data-table.data-table--usage{width:100%;table-layout:fixed}\n  .table-scroll table.data-table.data-table--usage th,.table-scroll table.data-table.data-table--usage td{padding:6px 4px;font-size:12px;white-space:normal;overflow-wrap:anywhere}\n  .table-scroll table.data-table.data-table--usage td.num{white-space:normal}\n  .table-scroll table.data-table.data-table--usage td.ident{white-space:normal}\n  .table-scroll table.data-table.data-table--usage .ts-full{display:none}\n  .table-scroll table.data-table.data-table--usage .ts-short{display:inline}\n}\n/* #428 390 下用量台账：窄屏显示去年份/去秒的短时间（与完整时间同值不同形）。 */\n.ts-short{display:none}', '', '用量表 CSS');
// HTML：清理卡两行
revertOnce('\n              <p class="text-dim" style="margin:8px 0 0">只删超 30 天未改的文件，先列清单再删。</p>\n              <div class="text-dim" id="ws-clean-summary" style="margin-top:6px">工作区用量读取中…</div>', '', '清理卡 HTML');
// JS：横幅整段（从基线取旧段、从改后取新段对换）
{
  const oldSpan = sliceBetween(base, 'function renderAlertbar(){', "if (typeof MutationObserver !== 'undefined') {");
  const newSpan = sliceBetween(fixed, 'let alertbarOpen = false;', "if (typeof MutationObserver !== 'undefined') {");
  if (!oldSpan || !newSpan || count(reverted, newSpan) !== 1) { ok12 = false; console.log('  （还原失败：横幅整段）'); }
  else reverted = reverted.replace(newSpan, oldSpan);
}
// JS：文件夹 const 段
{
  const newSpan = sliceBetween(fixed, '/* #428 文件夹图标：黄色文件夹表情换成主色调', 'function renderWs(){');
  if (!newSpan || count(reverted, newSpan) !== 1) { ok12 = false; console.log('  （还原失败：文件夹 const 段）'); }
  else reverted = reverted.replace(newSpan, '');
}
revertOnce('<span>${FOLDER_ICON} ${esc(f.name)}</span>', '<span>📁 ${esc(f.name)}</span>', '文件夹 renderWs');
revertOnce('<span>${FOLDER_ICON} ${esc(rel)}</span>', '<span>📁 ${esc(rel)}</span>', '文件夹 renderWsSearch');
// JS：收件箱
revertOnce('let inboxLoading = false;\nlet inboxText = {};', 'let inboxLoading = false;', 'inboxText 声明');
{
  const oldSpan = sliceBetween(base, "  $('inbox').innerHTML = list.length", "}).join('') : '<span class=\"text-dim\">空</span>';");
  const newSpan = sliceBetween(fixed, '  inboxText = {};', "}).join('') : '<span class=\"text-dim\">空</span>';");
  if (!oldSpan || !newSpan || count(reverted, newSpan) !== 1) { ok12 = false; console.log('  （还原失败：renderInbox 段）'); }
  else reverted = reverted.replace(newSpan, oldSpan);
}
revertOnce("    if (el) { const open = el.classList.toggle('is-open'); const t = inboxText[a.dataset.expand]; if (t) el.textContent = open ? t.full : t.summary; a.textContent = open ? '收起' : '展开'; }",
  "    if (el) { el.classList.toggle('is-open'); a.textContent = el.classList.contains('is-open') ? '收起' : '展开'; }", 'bindExpand');
// JS：用量表 shortTs helper 与短时间单元格
{
  const newSpan = sliceBetween(reverted, '/* #428 390 下用量台账：窄屏显示去年份/去秒的短时间', 'function renderUsage(){');
  if (!newSpan || count(reverted, newSpan) !== 1) { ok12 = false; console.log('  （还原失败：shortTs helper 段）'); }
  else reverted = reverted.replace(newSpan, '');
}
revertOnce('<td><span class="ts-full">${esc(m.reset)}</span><span class="ts-short">${esc(shortTs(m.reset))}</span></td><td><span class="ts-full">${esc(m.asof)}</span><span class="ts-short">${esc(shortTs(m.asof))}</span></td>', '<td>${esc(m.reset)}</td><td>${esc(m.asof)}</td>', '用量表短时间单元格');
// JS：用量表 class
revertOnce('<table class="data-table data-table--usage">', '<table class="data-table">', '用量表 class');
// JS：清理卡动态汇总（整段切除）
{
  const newSpan = sliceBetween(fixed, "  const cs = $('ws-clean-summary');", '}\nasync function loadWsUsage()');
  if (!newSpan || count(reverted, newSpan) !== 1) { ok12 = false; console.log('  （还原失败：清理卡动态汇总段）'); }
  else reverted = reverted.replace(newSpan, '');
}
revertOnce("    box.innerHTML = '<span class=\"text-dim\">先选目录，列出其中超期文件。</span>';",
  "    box.innerHTML = '<span class=\"text-dim\">先选目录并列出超期文件。</span>';", '清理卡占位文案');
check('12 diff 只动五处相关范围（还原后与基线逐字节一致）',
  ok12 && reverted === base,
  ok12 ? (reverted === base ? '' : `还原后仍与基线不一致（首个差异约在 ${(() => { for (let i = 0; i < Math.min(reverted.length, base.length); i++) if (reverted[i] !== base[i]) return i; return Math.min(reverted.length, base.length); })()} 字符，长度 ${reverted.length} vs ${base.length}）`) : '');

console.log(`\n${pass} 通过，${fail} 失败，共 ${pass + fail} 项`);
process.exit(fail ? 1 : 0);
