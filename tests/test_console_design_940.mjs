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
// mask-image 渐隐（#389/#420/#1112 导航边缘提示）是功能性遮罩非背景渐变，先剔除再查；
// #1140 待审代码块滚动阴影（.review-card pre 的 background-image 多层渐变，只用令牌）同为功能性提示，剔除该声明后查
ok('无渐变/发光充设计感', !/linear-gradient|radial-gradient|text-shadow|filter:\s*drop-shadow/.test(css.replace(/-webkit-mask-image:[^;}]+;?/g,'').replace(/(^|[;{])mask-image:[^;}]+;?/g,'$1').replace(/\.review-card pre,\.review-card pre\.plain\{[^}]*\}/,'')));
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
// #1075 期望漂移同步：.panel padding 已令牌化为 var(--card-pad)（令牌定义
// --card-pad:20px），不再写死 padding:20px。仍断言实际值 20px：令牌定义
// 与 .panel 引用令牌（或旧写死 20px）二者须同时成立，改令牌值仍会红。
ok('面板 padding 20 + 软阴影', css.includes('--card-pad:20px')
   && /\.panel\{[^}]*padding:(?:20px|var\(--card-pad\));box-shadow:var\(--shadow-card\)/.test(css));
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
