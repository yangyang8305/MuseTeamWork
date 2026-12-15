// #940 UI 设计语言测试：令牌阶梯 / 组件一致性 / 无廉价效果 / 不动逻辑。
// 用法：node test_console_design_940.mjs [console.html] [基线 console.html]
// 对基线 v124 跑应多项失败（无设计层）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = process.argv[2] || path.join(here, '..', 'console', 'console.html');
const basePath = process.argv[3] || null;
const html = fs.readFileSync(htmlPath, 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : fail++; console.log((cond ? 'ok - ' : 'FAIL - ') + name); };

const layer = html.match(/#940 控制台 UI 设计语言整体提升[\s\S]*?<\/style>/);
ok('设计层存在', !!layer);
const css = layer ? layer[0] : '';
// 令牌：字体阶梯 / 间距 / 圆角 / 阴影一档
ok('字体阶梯令牌 20/15.5/14/13/12', ['--fs-page:20px','--fs-panel:15.5px','--fs-body:14px','--fs-sub:13px','--fs-note:12px'].every(t => css.includes(t)));
ok('强调色浅底派生档', css.includes('--accent-soft:#e3ebf4') && css.includes('--accent-softer:#eef3f9'));
ok('卡片圆角 14 / 控件 8', css.includes('--radius-card:14px') && /\.btn\{[^}]*border-radius:8px/.test(css));
ok('阴影克制一档', css.includes('--shadow-card:0 1px 2px'));
// #1598 补强：规格意图是「不用渐变/发光充设计感」；现行层中渐变仅作功能用途
// （导航滚动 mask-image 淡出、表格横滚阴影 background-image），故改为：
// 无 text-shadow/drop-shadow，且渐变不得出现在装饰性 background/background-color 声明中。
ok('无渐变/发光充设计感（功能性 mask/滚动阴影除外）',
  !/text-shadow|filter:\s*drop-shadow/.test(css) &&
  ![...css.matchAll(/(?:^|[;{])\s*background\s*:[^;}]*?(?:linear|radial)-gradient/g)].length &&
  [...css.matchAll(/(?:linear|radial)-gradient/g)].every(m => {
    const segStart = Math.max(css.lastIndexOf(';', m.index), css.lastIndexOf('{', m.index)) + 1;
    const before = css.slice(segStart, m.index);
    return /mask-image\s*:[^;}]*$/.test(before) || /background-image\s*:[^;}]*$/.test(before);
  }));
// 排版层级
ok('页标题 20/650', /\.top-bar-title\{font-size:var\(--fs-page\);font-weight:650/.test(css));
ok('面板标题 15.5/650', /\.panel-title\{font-size:var\(--fs-panel\);font-weight:650/.test(css));
ok('KPI 数字 26px tabular', /\.kpi-card__value\{font-size:26px/.test(css));
ok('表格数字 tabular', /table\.data-table\{[^}]*tabular-nums/.test(css));
// 组件一致性与状态
ok('导航选中 accent-soft', /\.nav-item\.is-active\{background:var\(--accent-soft\)/.test(css));
ok('按钮悬停/主按钮/禁用保留', css.includes('.btn:not(:disabled)') && css.includes('.btn--primary{') && html.includes('.btn:disabled'));
ok('chip 选中态', /\.chip\.is-on\{background:var\(--accent\)/.test(css));
ok('输入白底+焦点环', /input\[type="text"\][\s\S]*?background:var\(--surface-1\)/.test(css) && css.includes('box-shadow:0 0 0 3px var(--accent-soft)'));
ok('表格表头带+行悬停、无斑马纹', /table\.data-table th\{[^}]*background:var\(--surface-2\)/.test(css)
   && css.includes('table.data-table tbody tr:hover td')
   && /tr:nth-child\(even\) td\{background:transparent\}/.test(css));
ok('看板列分层+卡片悬停', /\.board-column\{[^}]*background:var\(--surface-2\)/.test(css) && css.includes('.task-card:hover'));
ok('成员卡悬停', css.includes('.member-card:hover'));
ok('抽屉/空状态层级', css.includes('.drawer-head .t{font-size:15.5px') && css.includes('.empty-state__title'));
// 布局与窄屏
// #1598 补强：padding 已令牌化为 var(--card-pad)，且令牌值仍为 20px；按意图断言令牌+值。
ok('面板 padding 令牌(--card-pad:20px) + 软阴影',
  /\.panel\{[^}]*padding:var\(--card-pad\);box-shadow:var\(--shadow-card\)/.test(css) &&
  html.includes('--card-pad:20px'));
ok('补强: 阴影仅克制两档(card/hover)无散写大阴影',
  (css.match(/--shadow-[a-z]+:/g) || []).length === 2 && !/box-shadow:\s*0\s+\d{2,}px/.test(css));
ok('补强: 设计层不滥用 !important（至多 3 处既有）', (css.match(/!important/g) || []).length <= 3);
ok('补强: 圆角令牌只一档 card 且控件 8px 不散写大圆角',
  (css.match(/--radius-[a-z]+:/g) || []).length === 1 && !/border-radius:\s*(?:1[5-9]|[2-9]\d)px/.test(css));
ok('移动端外壳恢复（767）', /@media \(max-width:767px\)\{\s*\.side-nav\{width:auto;flex:none/.test(css));
ok('窄屏间距收档', /@media \(max-width:720px\)/.test(css));
// 不动逻辑：与基线比脚本与 id 集合（给基线路径时）
if (basePath) {
  const base = fs.readFileSync(basePath, 'utf8');
  const scripts = s => [...s.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
  const ids = s => new Set([...s.matchAll(/ id="([^"]+)"/g)].map(m => m[1]));
  ok('内联脚本与基线逐字一致（未动逻辑）', scripts(html) === scripts(base));
  const a = ids(html), b = ids(base);
  ok('id 集合与基线一致', a.size === b.size && [...a].every(x => b.has(x)));
  const tabs = s => [...s.matchAll(/data-tab="([^"]+)"/g)].map(m => m[1]).sort().join(',');
  ok('标签页集合与基线一致', tabs(html) === tabs(base));
}
console.log(`\n${pass} passed, ${fail} failed (${htmlPath})`);
process.exit(fail ? 1 : 0);
