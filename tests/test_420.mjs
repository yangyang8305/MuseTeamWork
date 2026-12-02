// 任务 #420 桩测试：#383 修四处首屏截断与告警操作列。
// 只改 console.html（基线 console-v42.html -> 改后 console-v42-fix420.html）。
// 用法：node tests/test_420.mjs（在共享区根目录运行，测试文件位于 tests/ 下，
// 与两份 console.html 同级）。全部为静态断言，不依赖浏览器与服务端。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const base = readFileSync(join(root, 'console-v42.html'), 'utf8');
const fixed = readFileSync(join(root, 'console-v42-fix420.html'), 'utf8');

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}
const count = (s, sub) => s.split(sub).length - 1;

// 1. 四处共用的边缘渐隐规则存在（.table-scroll 滚动提示）。
check('1 #8/#9/#24/#26 表格滚动提示 CSS 规则存在',
  fixed.includes('.table-scroll.is-scrollable:not(.is-at-end){-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 28px),transparent)}'));

// 2. 渐隐手法与 #3 已用做法（#389 导航）一致：同一渐变值。
const navFade = '.nav-list.is-scrollable:not(.is-at-end){-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 28px),transparent)}';
check('2 渐隐渐变值与 #389 导航做法一致（同为 28px 右缘淡出）',
  fixed.includes(navFade) && fixed.includes('.table-scroll.is-scrollable:not(.is-at-end)'));

// 3. JS 更新函数存在：扫描 .table-scroll、滚到底取消、监听 scroll/resize、MutationObserver 覆盖动态渲染。
check('3 表格滚动提示 JS（updateTableScrollHints + MutationObserver）存在',
  fixed.includes('function updateTableScrollHints(){') &&
  fixed.includes("document.querySelectorAll('.table-scroll')") &&
  fixed.includes("el.classList.toggle('is-scrollable', over)") &&
  fixed.includes("el.classList.toggle('is-at-end'") &&
  fixed.includes('new MutationObserver(updateTableScrollHints)') &&
  fixed.includes("window.addEventListener('resize', updateTableScrollHints)") &&
  fixed.includes("el.addEventListener('scroll', updateTableScrollHints"));

// 4. #8 告警页：当前告警表与告警历史表均在 .table-scroll 内（提示规则覆盖）。
check('4 #8 告警页两处表格均在 .table-scroll 内',
  fixed.includes('<div class="table-scroll"><table class="data-table data-table--alerts"><tr><th>类型</th><th>成员</th><th>级别</th><th>任务</th><th>次数</th><th>首次</th><th>最后</th><th>清除</th></tr>') &&
  fixed.includes('<div class="table-scroll"><table class="data-table data-table--alerts"><tr><th>类型</th><th>成员</th><th>级别</th><th>任务</th><th>次数</th><th>首次</th><th>最后</th><th>已持续</th><th>操作</th></tr>'));

// 5. #9 审计页表格在 .table-scroll 内。
check('5 #9 审计页表格在 .table-scroll 内',
  fixed.includes('<div class="table-scroll"><table class="data-table"><tr><th>类别</th><th>操作者</th><th>动作</th><th>对象</th><th>时间</th><th>详情</th></tr>'));

// 6. #26 诊断页表格在 .table-scroll 内。
check('6 #26 诊断页表格在 .table-scroll 内',
  fixed.includes('<div class="table-scroll"><table class="data-table"><tr><th>时间</th><th>成员</th><th>原任务号</th><th>trigger</th><th>新任务号</th></tr>'));

// 7. #24 用量页表格在 .table-scroll 内。
check('7 #24 用量页表格在 .table-scroll 内',
  fixed.includes('<div class="table-scroll"><table class="data-table"><tr><th>成员</th><th class="num">本周用量</th><th>额外池</th><th>重置时间</th><th>数据时间</th></tr>'));

// 8. #411 当前告警表用 #7 同法：带 data-table--alerts 类（桌面端按容器宽排布，操作列不截断）。
check('8 #411 当前告警表带 data-table--alerts（与 #7 同法）',
  count(fixed, 'data-table--alerts') === count(base, 'data-table--alerts') + 1 &&
  fixed.includes('<th>已持续</th><th>操作</th>'));

// 9. #7 的桌面端规则（min-width:1000px 下 width:100%）覆盖 data-table--alerts。
check('9 #7 桌面端 width:100% 规则覆盖 data-table--alerts',
  /\.table-scroll table\.data-table\.data-table--alerts\{width:100%\}/.test(fixed) &&
  fixed.includes('@media (min-width:1000px){'));

// 10. diff 只动五处相关范围：把 #420 新增块与两处单行改动还原后，改后文件须与基线逐字节一致
// （即其余页面、用量页清理卡、文件夹图标等不在范围处一字未动，高度不回归）。
const cssAdd = '/* #420 #8/#9/#24/#26：390 下表格横向滚动提示——与 #3 已用做法（#389 导航右缘淡出）一致：有未滚内容时右缘淡出，滚到底后取消；四处共用同一规则。 */\n.table-scroll.is-scrollable:not(.is-at-end){-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 28px),transparent)}\n';
const c7Old = '   1600 下不横向滚动即可看全清除列时间戳；窄屏仍保持横向滚动。 */';
const c7New = '   1600 下不横向滚动即可看全清除列时间戳；窄屏仍保持横向滚动。\n   #420 #411：同法覆盖当前告警表（操作列同理不截断）。 */';
const jsAdd = `/* #420 #8/#9/#24/#26：表格横向滚动提示——与 #3 已用做法（#389 导航）同法：
   .table-scroll 有未滚内容时加 .is-scrollable，滚到底加 .is-at-end；
   表格为动态渲染，用 MutationObserver 覆盖新增节点，四处手法一致。 */
function updateTableScrollHints(){
  document.querySelectorAll('.table-scroll').forEach(el => {
    const over = el.scrollWidth > el.clientWidth + 1;
    el.classList.toggle('is-scrollable', over);
    el.classList.toggle('is-at-end', over && el.scrollLeft + el.clientWidth >= el.scrollWidth - 1);
    if (!el.dataset.hintBound) { el.dataset.hintBound = '1'; el.addEventListener('scroll', updateTableScrollHints, {passive:true}); }
  });
}
(function(){
  window.addEventListener('resize', updateTableScrollHints);
  new MutationObserver(updateTableScrollHints).observe(document.body, {childList:true, subtree:true});
  updateTableScrollHints();
})();
`;
const tblNew = '<div class="table-scroll"><table class="data-table data-table--alerts"><tr><th>类型</th><th>成员</th><th>级别</th><th>任务</th><th>次数</th><th>首次</th><th>最后</th><th>已持续</th><th>操作</th></tr>';
const tblOld = '<div class="table-scroll"><table class="data-table"><tr><th>类型</th><th>成员</th><th>级别</th><th>任务</th><th>次数</th><th>首次</th><th>最后</th><th>已持续</th><th>操作</th></tr>';
let reverted = fixed;
let ok10 = true;
for (const [needle, replacement, label] of [
  [cssAdd, '', 'CSS 新增块'], [jsAdd, '', 'JS 新增块'],
  [c7New, c7Old, '#7 注释'], [tblNew, tblOld, '当前告警表 class'],
]) {
  if (count(reverted, needle) !== 1) { ok10 = false; console.log(`  （还原失败：${label} 出现 ${count(reverted, needle)} 次）`); }
  else reverted = reverted.replace(needle, replacement);
}
check('10 diff 只动五处相关范围（还原后与基线逐字节一致）', ok10 && reverted === base,
  ok10 ? (reverted === base ? '' : '还原后仍与基线不一致') : '');

console.log(`\n${pass} 通过，${fail} 失败，共 ${pass + fail} 项`);
process.exit(fail ? 1 : 0);
