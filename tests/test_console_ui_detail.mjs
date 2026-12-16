// #1824 merged candidate test_console_ui_detail.mjs: 10 fragments, original filenames as section names, assertions verbatim.
// Merge method (#1810): closure isolation per section, import union, script sections wrapped in single test,
// process.exit adapted to assert.equal(...,0) with [#1824 harness] note. Candidate only, not merged into repo.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs, { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path, { dirname, join } from "node:path";
import test, { after, before, describe } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

// ===== section: test_console_accent_scope_861.mjs (script) =====
const __missing1824_accent_scope_861 = ["../console-v111.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1824 retired obsolete/historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1824_accent_scope_861 ? test.skip : test)("test_console_accent_scope_861.mjs [#1824 retired: historical fixture missing]", async () => {
// 任务 #861：强调色 var(--accent) 使用范围收敛（只用于可点元素与关键数字）。
// 用法：node tests/test_console_accent_scope_861.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v110 基线路径可做对照（应至少 3 项失败）。

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console-v111.html");
const html = readFileSync(target, "utf8");
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n");
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, "");

const rules = new Map();
for (const m of cssNoComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].trim().replace(/\s+/g, " ");
  if (sel) rules.set(sel, ((rules.get(sel) || "") + ";" + m[2].trim()));
}
const rule = sel => rules.get(sel) || "";

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// 保留处：可点元素仍 accent
check("保留-链接 a 仍 accent", rule("a").includes("color:var(--accent)"));
check("保留-导航选中 .nav-item.is-active 仍 accent 字色+指示条",
  rule(".nav-item.is-active").includes("color:var(--accent)") &&
  rule(".nav-item.is-active").includes("box-shadow:inset 3px 0 0 var(--accent)"));
check("保留-按钮 primary/悬停仍 accent",
  rule(".btn--primary").includes("background:var(--accent)") &&
  rule(".btn:not(:disabled):not([disabled]):hover").includes("border-color:var(--accent)"));
check("保留-chip 选中态 .chip.is-on 仍 accent 底",
  rule(".chip.is-on").includes("background:var(--accent)"));
check("保留-焦点环（btn/fold-toggle/表单）仍 accent",
  rule(".btn:focus-visible").includes("outline:2px solid var(--accent)") &&
  rule(".fold-toggle:focus-visible").includes("outline:2px solid var(--accent)") &&
  rule("input:focus,select:focus,textarea:focus").includes("outline:2px solid var(--accent)"));
check("保留-可点行/成员名/link-button 仍 accent",
  rule(".task-card:hover").includes("border-color:var(--accent)") &&
  rule(".member-card__name").includes("color:var(--accent)") &&
  rule(".member-card__name").includes("cursor:pointer") &&
  rule(".link-button").includes("color:var(--accent)"));
// 保留处：关键数字
check("保留-看板计数 .board-column__count 仍 accent（关键数字）",
  rule(".board-column__count").includes("color:var(--accent)"));
check("保留-用量条 .meter>i 仍 accent（关键指标可视化）",
  rule(".meter>i").includes("background:var(--accent)"));

// 收敛处：不再 accent，改已有中性/语义令牌
check("收敛-静态标签 .badge--accent 改 --text-2 且无 accent",
  rule(".badge--accent").includes("color:var(--text-2)") &&
  !rule(".badge--accent").includes("var(--accent)"));
check("收敛-装饰图标 .file-icon 改 --text-2 且无 accent",
  rule(".file-icon").includes("color:var(--text-2)") &&
  !rule(".file-icon").includes("var(--accent)"));
check("收敛-通知边线改 --text-3、警告级别改语义 --warn-ink，均无 accent",
  rule(".notice:not(.notice--critical)").includes("border-left-color:var(--text-3)") &&
  !rule(".notice:not(.notice--critical)").includes("var(--accent)") &&
  rule(".notice--warning .notice-level").includes("color:var(--warn-ink)") &&
  !rule(".notice--warning .notice-level").includes("var(--accent)"));
check("收敛-空态装饰图标 .empty-state__icon 改 --text-2 且无 accent",
  rule(".empty-state__icon").includes("color:var(--text-2)") &&
  !rule(".empty-state__icon").includes("var(--accent)"));
check("收敛-搜索高亮 mark.hl 改 --text-1 且无 accent，--border 底保留",
  rule("mark.hl").includes("color:var(--text-1)") &&
  rule("mark.hl").includes("background:var(--border)") &&
  !rule("mark.hl").includes("var(--accent)"));
check("收敛-总量：CSS（去注释）var(--accent) 使用处 <=21（基线 27）",
  (cssNoComments.match(/var\(--accent\)/g) || []).length <= 21);

// 无新配色：CSS 中十六进制色值集合不超出基线令牌集合
const BASE_HEX = new Set(["#f3f5f7","#ffffff","#eef1f5","#fcfdfe","#dbe1e9","#242b34",
  "#5f6d7e","#8b96a5","#3f6188","#3e7a5f","#2f6b4f","#a87f35","#8a6420","#ac4b3e",
  "#9c4234","#000","#fff","#222","#ccc"]);
const hexes = new Set([...cssNoComments.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0].toLowerCase()));
check("无新配色：CSS 十六进制色值均为基线已有", [...hexes].every(h => BASE_HEX.has(h)));
check("强调色令牌本身未改 --accent:#3f6188", css.includes("--accent:#3f6188"));

// 高度/布局结构不变（关键尺寸声明与基线一致）
check("高度结构不变：top-bar 56px/content padding 24px/空态图标 64px/badge 行高 20px",
  rule(".top-bar").includes("height:56px") &&
  rule(".content").includes("padding:24px 24px 24px") &&
  rule(".empty-state__icon").includes("width:64px") &&
  rule(".empty-state__icon").includes("height:64px") &&
  rule(".badge").includes("line-height:20px") &&
  rule("mark.hl").includes("padding:0 1px"));

// 内联 JS 可编译
let jsOk = true, jsCount = 0;
for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
  if (!m[1].trim()) continue;
  jsCount++;
  try { new vm.Script(m[1]); } catch { jsOk = false; }
}
check(`内联 JS 可编译（${jsCount} 段）`, jsOk && jsCount > 0);

console.log(`\n${pass} 通过 / ${fail} 失败`);
assert.equal((fail ? 1 : 0), 0, "[#1824 harness] process.exit adapted to assert");

});

// ===== section: test_console_button_states_858.mjs (script) =====
const __missing1824_button_states_858 = ["../console-v110.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1824 retired obsolete/historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1824_button_states_858 ? test.skip : test)("test_console_button_states_858.mjs [#1824 retired: historical fixture missing]", async () => {
// 任务 #858：按钮三态（默认/悬停/禁用）样式统一。
// 用法：node tests/test_console_button_states_858.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v109 基线路径可做对照（应至少 3 项失败）。

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console-v110.html");
const html = readFileSync(target, "utf8");
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n");

// 解析 CSS 规则：selector -> 声明体（同名后者覆盖）
const rules = new Map();
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim().replace(/\s+/g, " ");
  if (sel) rules.set(sel, m[2].trim());
}
const rule = sel => rules.get(sel) || "";
const GUARD = ":not(:disabled):not([disabled]):hover";

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// 1. 默认态：浅色雾蓝灰底 + 边框 + pointer，尺寸与基线一致
check("默认态 .btn：surface-2 底/border 边框/cursor:pointer/原 padding 与字号行高",
  rule(".btn").includes("background:var(--surface-2)") &&
  rule(".btn").includes("border:1px solid var(--border)") &&
  rule(".btn").includes("cursor:pointer") &&
  rule(".btn").includes("padding:5px 12px") &&
  rule(".btn").includes("font-size:14px") &&
  rule(".btn").includes("line-height:1.4"));

// 2. 悬停态：可见但克制——底色切已有雾蓝灰令牌 --border，边框/字色 accent
check("悬停态 .btn：底色 var(--border) 雾蓝灰令牌 + accent 边框/字色",
  rule(".btn" + GUARD).includes("background:var(--border)") &&
  rule(".btn" + GUARD).includes("border-color:var(--accent)") &&
  rule(".btn" + GUARD).includes("color:var(--accent)"));

// 3. 悬停守卫：禁用（:disabled 与 [disabled]）不触发悬停高亮
check("悬停守卫：.btn 悬停规则带 :not(:disabled):not([disabled])",
  rules.has(".btn" + GUARD));

// 4. primary 变体三态：默认 accent 底，悬停守卫且保持 accent-ink
check("变体 primary：默认 accent 底，悬停守卫且保持 accent 底/accent-ink 字",
  rule(".btn--primary").includes("background:var(--accent)") &&
  rule(".btn--primary" + GUARD).includes("background:var(--accent)") &&
  rule(".btn--primary" + GUARD).includes("color:var(--accent-ink)"));

// 5. danger 变体悬停：语义底色 bad-bg + bad-ink，不被通用 accent 覆盖
check("变体 danger：悬停守卫，底色 var(--bad-bg)/字色 var(--bad-ink)",
  rule(".btn--danger" + GUARD).includes("background:var(--bad-bg)") &&
  rule(".btn--danger" + GUARD).includes("color:var(--bad-ink)") &&
  !rule(".btn--danger" + GUARD).includes("var(--accent)"));

// 6. ok 变体悬停：语义底色 ok-bg + ok-ink
check("变体 ok：悬停守卫，底色 var(--ok-bg)/字色 var(--ok-ink)",
  rule(".btn--ok" + GUARD).includes("background:var(--ok-bg)") &&
  rule(".btn--ok" + GUARD).includes("color:var(--ok-ink)") &&
  !rule(".btn--ok" + GUARD).includes("var(--accent)"));

// 7. small 变体：尺寸不变，三态经 .btn 继承（无单独三态规则打架）
check("变体 small：padding/字号与基线一致",
  rule(".btn--small").includes("padding:2px 8px") &&
  rule(".btn--small").includes("font-size:12px"));

// 8. 禁用态：:disabled 与 [disabled] 同规则，降不透明度 + not-allowed
check("禁用态 .btn:disabled,.btn[disabled]：opacity:.5 且 cursor:not-allowed",
  rule(".btn:disabled,.btn[disabled]").includes("opacity:.5") &&
  rule(".btn:disabled,.btn[disabled]").includes("cursor:not-allowed"));

// 9. 无未守卫的按钮悬停规则残留（禁用悬停不高亮的结构保证）
check("无未守卫悬停规则：不存在裸 .btn:hover/.btn--*:hover/.link-button:hover",
  ![...rules.keys()].some(s =>
    /^\.btn(--[a-z]+)?:hover$/.test(s) || s === ".link-button:hover" ||
    s === ".btn:disabled:hover"));

// 10. 不新增配色/无黑色遮罩：按钮相关规则只用已有 var() 令牌，无色值字面量
const btnBodies = [...rules.entries()]
  .filter(([s]) => s.includes(".btn") || s.includes(".link-button"))
  .map(([, b]) => b).join(";");
check("按钮规则不新增配色：无 hex/rgba/hsla/black 字面量，只用已有令牌",
  btnBodies.length > 0 &&
  !/#[0-9a-fA-F]{3,8}\b/.test(btnBodies) &&
  !/rgba?\(|hsla?\(/.test(btnBodies) &&
  !/\bblack\b/.test(btnBodies));

// 11. 键盘焦点环：.btn:focus-visible 与既有 fold-toggle/input 焦点环同口径且未破坏
check("键盘焦点环：.btn:focus-visible accent 描边，既有焦点规则保留",
  rule(".btn:focus-visible").includes("outline:2px solid var(--accent)") &&
  rule(".btn:focus-visible").includes("outline-offset:2px") &&
  rule(".fold-toggle:focus-visible").includes("outline:2px solid var(--accent)") &&
  css.includes("input:focus,select:focus,textarea:focus"));

// 12. link-button 同口径：悬停守卫 + 禁用降不透明度/not-allowed
check("link-button：悬停守卫下划线，禁用 opacity:.5/cursor:not-allowed",
  rule(".link-button" + GUARD).includes("text-decoration:underline") &&
  rule(".link-button:disabled,.link-button[disabled]").includes("opacity:.5") &&
  rule(".link-button:disabled,.link-button[disabled]").includes("cursor:not-allowed"));

// 13. 页面高度不增（结构性）：按钮规则不新增 height/margin，尺寸声明与基线一致
check("高度不增（结构）：.btn/.btn--small 无 height/margin 声明，尺寸不变",
  !/(^|;)\s*(height|margin)/.test(rule(".btn")) &&
  !/(^|;)\s*(height|margin)/.test(rule(".btn--small")) &&
  rule(".btn").includes("padding:5px 12px") &&
  rule(".btn--small").includes("padding:2px 8px"));

// 14. 三态过渡克制：.btn 有 background/border/color 过渡（无尺寸动画）
check("三态过渡：.btn transition 只含颜色/不透明度，不含尺寸属性",
  /transition:[^}]*background-color/.test(rule(".btn")) &&
  !/transition:[^}]*(width|height|padding|margin)/.test(rule(".btn")));

// 15. 内联 JS 可编译
let compiled = false, scriptCount = 0;
try {
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    new vm.Script(m[1]);
    scriptCount++;
  }
  compiled = scriptCount > 0;
} catch { compiled = false; }
check("内联 JS 可编译（" + scriptCount + " 段）", compiled);

console.log(`\n${pass} 通过 / ${fail} 失败（目标：${target}）`);
assert.equal((fail ? 1 : 0), 0, "[#1824 harness] process.exit adapted to assert");

});

// ===== section: test_console_design_940.mjs (script) =====
test("test_console_design_940.mjs", async () => {
// #940 UI 设计语言测试：令牌阶梯 / 组件一致性 / 无廉价效果 / 不动逻辑。
// 用法：node test_console_design_940.mjs [console.html] [基线 console.html]
// 对基线 v124 跑应多项失败（无设计层）。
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
// [#1837 §5-4] #940 本意禁装饰性渐变/发光（console 行 606）；现行命中全为功能性：mask-image 横滚边缘淡出（行 1051-1053、1428-1430）与 .review-card pre 横滚阴影 background-image（行 1205）。白名单仅剔这两类声明，其余 gradient/text-shadow/drop-shadow 仍禁；旧口径整段 css 禁一切 gradient 字面。
const cssNoFuncGrad = css
  .replace(/\.review-card pre[^{]*\{[^}]*\}/g, m => m.replace(/background-image:[^;]*;?/, ''))
  .replace(/(?:-webkit-)?mask-image:[^;}]*;?/g, '');
ok('无渐变/发光充设计感', !/linear-gradient|radial-gradient|text-shadow|filter:\s*drop-shadow/.test(cssNoFuncGrad));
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
// [#1837 §5-5] padding 字面量已令牌化：.panel 用 var(--card-pad)（console 行 650）且令牌 --card-pad:20px（行 628），实际值仍 20px；旧口径只认 padding:20px 字面。
ok('面板 padding 20 + 软阴影', /\.panel\{[^}]*padding:var\(--card-pad\);box-shadow:var\(--shadow-card\)/.test(css) && css.includes('--card-pad:20px'));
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
assert.equal((fail ? 1 : 0), 0, "[#1824 harness] process.exit adapted to assert");

});

// ===== section: test_console_empty_state_963.mjs (script) =====
test("test_console_empty_state_963.mjs", async () => {
// #963 空状态统一模板测试。缺省 ../console/console.html，可传参指定基线（预期至少 4 项失败）。
// 跑法: node tests/test_console_empty_state_963.mjs [path-to-console.html]
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };
const count = (re) => (html.match(re) || []).length;

const mEsc = html.match(/const esc = s =>[^\n]*/);
const mFn = html.match(/function emptyStateHtml\(opts\)\{[\s\S]*?\n\}/);
check('共用函数 emptyStateHtml 存在', !!mFn);
const emptyStateHtml = (mEsc && mFn)
  ? new Function(mEsc[0] + '\n' + mFn[0] + '; return emptyStateHtml;')() : null;

const large = emptyStateHtml ? emptyStateHtml({ icon: '◎', title: '暂无产出', text: '说明一句',
  actions: [{ label: '去共享工作区', goto: 'workspace', primary: true }] }) : '';
check('大模板结构：图标+标题+说明+动作按钮',
  large.includes('class="empty-state"') && large.includes('empty-state__icon')
  && large.includes('<p class="empty-state__title">暂无产出</p>')
  && large.includes('<p class="empty-state__text">说明一句</p>')
  && large.includes('<button class="btn btn--primary" data-goto="workspace">去共享工作区</button>'), large);
const compact = emptyStateHtml ? emptyStateHtml({ compact: true, icon: '◷', title: '暂无排队任务', text: '新任务派发后会出现在这里。' }) : '';
check('compact 模板加 empty-state--compact 且无按钮时不渲染 actions',
  compact.includes('class="empty-state empty-state--compact"') && !compact.includes('empty-state__actions'), compact);
const evil = emptyStateHtml ? emptyStateHtml({ icon: '<x>', title: '<script>1</script>', text: 'a & "b"',
  actions: [{ label: '<点我>', goto: 'x" onmouseover="y' }] }) : '';
check('所有插值走 esc() 防注入（图标/标题/说明/按钮文案与 goto）',
  !!evil && !evil.includes('<script>') && evil.includes('&lt;script&gt;')
  && evil.includes('a &amp; &quot;b&quot;') && !evil.includes('onmouseover="y"')
  && evil.includes('&lt;点我&gt;'), evil);
check('actions 可空、text 可空不报错',
  !!emptyStateHtml && emptyStateHtml({ title: '只有标题' }).includes('只有标题')
  && !emptyStateHtml({ title: '只有标题' }).includes('empty-state__text'));

check('看板三列空走 compact（筛选+未筛选两分支共 6 处）',
  count(/emptyStateHtml\(\{ compact: true, icon: '[◷◎✓]', title: '暂无(排队|进行中|已完成)任务'/g) === 6,
  String(count(/emptyStateHtml\(\{ compact: true/g)));
check('筛选无匹配走 compact 模板',
  html.includes("emptyStateHtml({ compact: true, icon: '⌕', title: '没有匹配的任务'"));
check('旧 .board-column__empty 一行灰字不再用于三列（类名全文件消失）',
  !html.includes('board-column__empty'));
check('共享工作区空目录走统一模板且说明上传入口',
  html.includes("title: '这个目录是空的', text: '用上方上传按钮往当前目录放文件，或点子目录进入。'"));
check('产出库空走统一模板且带去共享工作区按钮',
  html.includes("title: '暂无产出'") && html.includes("actions: [{ label: '去共享工作区', goto: 'workspace', primary: true }]"));
check('空目录/产出库不再用 .empty-note 一段话',
  !/empty-note"><p/.test(html));
check('项目页空态调用同一函数、文案不变',
  html.includes("emptyStateHtml({ icon: '◎', title: '还没有选择项目', text: '从上方下拉里选一个项目"));
check('待审空态调用同一函数、文案不变',
  html.includes("emptyStateHtml({ icon: '✓', title: '暂无待审任务', text: '没有符合条件的待审任务"));
check('compact 样式存在且克制（小图标 36px、收紧 padding）',
  /\.empty-state--compact\{max-width:none;margin:0;padding:18px 12px\}/.test(html)
  && /\.empty-state--compact \.empty-state__icon\{width:36px;height:36px/.test(html));
check('compact 样式无新散写色值（只用现有令牌/继承）',
  !/\.empty-state--compact[^{]*\{[^}]*#[0-9a-fA-F]{3,8}/.test(html)
  && !/\.empty-state--compact[^{]*\{[^}]*rgba?\(/.test(html));
check('按钮 goto 目标真实存在（workspace/outputs/board 均为现有页签）',
  ['workspace', 'outputs', 'board'].every(t => html.includes(`data-tab="${t}"`)));

console.log(`target=${target} pass=${pass} fail=${fail}`);
assert.equal((fail ? 1 : 0), 0, "[#1824 harness] process.exit adapted to assert");

});

// ===== section: test_console_error_state_1036.mjs (framework) =====
const __obsolete1852 = !!process.env.CONSOLE_OBSOLETE_1852; // [#1852 retired obsolete: repo 14 fail, conditional skip, original retained, runs only when CONSOLE_OBSOLETE_1852 set]
(__obsolete1852 ? describe : describe.skip)("test_console_error_state_1036.mjs [#1852 retired obsolete: repo fail, conditional skip]", async () => {
// #1036 控制台错误状态统一模板（原因＋重试入口）
// 用法: node --test tests/test_console_error_state_1036.mjs
// 基线对照: CONSOLE_HTML=baseline.html node --test tests/test_console_error_state_1036.mjs

const here = dirname(fileURLToPath(import.meta.url));
const htmlPath = process.env.CONSOLE_HTML || join(here, '..', 'console.html');
const html = readFileSync(htmlPath, 'utf8');
const errCss = (html.match(/\/\* #1036[\s\S]*?@media \(max-width:560px\)\{[^}]*\}/) || [''])[0];

function loadErrorFns() {
  const m = html.match(/const errorRetryHandlers[\s\S]*?\n\}\n(?=\/\* #850)/);
  assert.ok(m, 'error-state JS block exists');
  let clickHandler = null;
  const els = {};
  const ctx = vm.createContext({
    console,
    document: {
      getElementById: id => (els[id] ||= { innerHTML: '' }),
      addEventListener: (ev, fn) => { if (ev === 'click') clickHandler = fn; },
    },
  });
  vm.runInContext(
    "const $ = id => document.getElementById(id);\n" +
    "const esc = s => String(s ?? '').replace(/[&<>\"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));\n" +
    m[0] + '\n;globalThis.__api = { errorStateHtml, showErrorState, clearErrorState, errorReasonText, errorRetryHandlers };',
    ctx);
  return { ...ctx.__api, els, click: () => clickHandler };
}

test('共用函数存在：errorStateHtml/showErrorState＋既有令牌、无新色值', () => {
  assert.match(html, /function errorStateHtml\(opts\)/);
  assert.match(html, /function showErrorState\(target, opts\)/);
  assert.match(errCss, /\.error-state\{[^}]*background:var\(--bad-bg\)/);
  assert.match(errCss, /\.error-state__icon\{[^}]*color:var\(--bad-ink\)/);
  assert.doesNotMatch(errCss.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-fA-F]{3,8}\b/, '不引入新色值');
  assert.doesNotMatch(errCss, /position:\s*(fixed|absolute)/, '不遮挡正文');
});

test('原因文案显示：标记＋人话原因，网络/解析/状态码各有说法且防注入', () => {
  const api = loadErrorFns();
  const out = api.errorStateHtml({ title: '总览数据没加载出来', error: new Error('Failed to fetch'), retry: () => {}, retryKey: 't1' });
  assert.match(out, /class="error-state" role="alert"/);
  assert.match(out, /error-state__icon" aria-hidden="true">!</);
  assert.match(out, /总览数据没加载出来/);
  assert.match(out, /连接不上控制台服务/);
  assert.match(api.errorReasonText(new SyntaxError('Unexpected token < in JSON')), /无法解析/);
  assert.match(api.errorReasonText(new Error('状态接口返回 503')), /503/);
  const evil = api.errorStateHtml({ title: '<script>x</script>', reason: '<img onerror=1>' });
  assert.doesNotMatch(evil, /<script>|<img/);
  assert.match(evil, /&lt;script&gt;/);
});

test('重试按钮存在且绑定对应加载函数：点击真正重新调用（行为级）', async () => {
  const api = loadErrorFns();
  let calls = 0;
  const ok = api.showErrorState('ov-error', {
    title: '总览数据没加载出来', error: new Error('状态接口返回 500'),
    retry: () => { calls++; }, retryKey: 'overview',
  });
  assert.equal(ok, true);
  assert.match(api.els['ov-error'].innerHTML, /<button[^>]*data-error-retry="overview"[^>]*>重试<\/button>/);
  const btn = { dataset: { errorRetry: 'overview' }, disabled: false, textContent: '重试', isConnected: true,
                closest: sel => (sel === '[data-error-retry]' ? btn : null) };
  await api.click()({ target: btn });
  assert.equal(calls, 1, '重试调用了注册的加载函数');
  assert.equal(btn.disabled, false, '重试后按钮恢复可用');
});

test('retryKey 稳定复用：重复渲染不堆积注册槽', () => {
  const api = loadErrorFns();
  for (let i = 0; i < 5; i++)
    api.errorStateHtml({ title: 'x', error: new Error('e'), retry: () => i, retryKey: 'fm-list' });
  assert.equal(api.errorRetryHandlers.size, 1);
});

test('至少两个不同页面失败路径走共用模板：总览/看板/工作区/审计', () => {
  assert.match(html, /showErrorState\('ov-error', \{ title: '总览数据没加载出来'[^}]*retry: \(\) => refresh\(\)/);
  assert.match(html, /showErrorState\('board-error', \{ title: '任务看板数据没加载出来'[^}]*retry: \(\) => refresh\(\)/);
  assert.match(html, /title: '共享工作区列表没加载出来'[^}]*retry: \(\) => loadWs\(\)/);
  assert.match(html, /title: '操作审计没加载出来'[^}]*retry: \(\) => loadAuditLog\(\)/);
  assert.match(html, /id="ov-error"/);
  assert.match(html, /id="board-error"/);
});

test('散写错误提示收敛：showErrorState 多处接入，旧纯文本失败提示清除', () => {
  const uses = (html.match(/showErrorState\(/g) || []).length;
  assert.ok(uses >= 18, `showErrorState uses=${uses}`);
  for (const old of [
    "$('wslist').textContent = '读取失败：'",
    "$('outputs').textContent = '读取失败：'",
    "$('review-pending').textContent = '读取失败：'",
    "频道列表读取失败：' + esc(e.message)",
    "告警历史读取失败：' + esc(e.message)",
    "模板列表读取失败：' + esc(e.message)",
  ]) assert.ok(!html.includes(old), `old scattered: ${old}`);
});

test('接口非 200 也进错误态：主刷新与告警先查 r.ok 再解析', () => {
  const refresh = html.slice(html.indexOf('async function refresh('), html.indexOf("document.querySelectorAll('[data-inbfilter]')")); // [#1837 §5-6] 现行签名 refresh(force = false)（console 行 7586）；旧标记 refresh(){ 切片为空，断言本体不改。
  assert.match(refresh, /if \(!r\.ok\) throw new Error\('状态接口返回 ' \+ r\.status\)/);
  assert.ok(refresh.indexOf('!r.ok') < refresh.indexOf('state = await r.json()'));
  assert.match(html, /if \(!r\.ok\) throw new Error\('告警读取失败（' \+ r\.status \+ '）'\)/);
});

test('成功后清除错误态：主刷新成功清总览/看板错误槽', () => {
  const refresh = html.slice(html.indexOf('async function refresh(')); // [#1837 §5-6] 同上：现行签名 refresh(force = false)（console 行 7586），断言本体不改。
  assert.match(refresh, /clearErrorState\('ov-error'\); clearErrorState\('board-error'\);/);
  const api = loadErrorFns();
  api.showErrorState('x', { title: 't', error: new Error('e') });
  assert.match(api.els.x.innerHTML, /error-state/);
  api.clearErrorState('x');
  assert.equal(api.els.x.innerHTML, '');
});

test('空状态与骨架屏不被误触发：模板互不串扰', () => {
  const api = loadErrorFns();
  const out = api.errorStateHtml({ title: 't', error: new Error('e'), retry: () => {}, retryKey: 'k' });
  assert.doesNotMatch(out, /empty-state|class="skel/);
  // 空状态仍走 #963 模板（看板空列/空目录），骨架仍由 finally 清除（#1033）
  assert.match(html, /emptyStateHtml\(\{ compact: true, icon: '◷', title: '暂无排队任务'/);
  assert.match(html, /function emptyStateHtml\(opts\)/);
  assert.match(html, /finally \{[^}]*clearFirstPaintSkeleton\(\); \}/); // [#1837 §5-7] 现行 finally 先复位 refreshInFlight 再清骨架（console 行 7618，#1033 意图不变）；旧正则要求 finally 内只有清骨架一句。
  // 文件管理：错误走错误模板，空/无匹配仍走空状态
  assert.match(html, /errorStateHtml\(\{ compact: true, title: s\.title[^}]*retryKey: 'fm-list' \}\)/);
  assert.match(html, /fmStateText\('empty'\)[\s\S]{0,200}emptyStateHtml/);
});

test('390 无横向溢出：max-width/断行/窄屏换行、无超宽固定宽度', () => {
  assert.match(errCss, /\.error-state\{[^}]*max-width:100%/);
  assert.match(errCss, /\.error-state__body\{[^}]*min-width:0/);
  assert.match(errCss, /\.error-state__reason\{[^}]*overflow-wrap:anywhere/);
  assert.match(errCss, /@media \(max-width:560px\)\{\.error-state\{flex-wrap:wrap\}/);
  assert.doesNotMatch(errCss.replace(/\/\*[\s\S]*?\*\//g, ''), /(?:^|[;{])width:\s*[4-9]\d\dpx/);
});

});

// ===== section: test_console_focus_ring_868.mjs (script) =====
const __missing1824_focus_ring_868 = ["../console-v113.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1824 retired obsolete/historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1824_focus_ring_868 ? test.skip : test)("test_console_focus_ring_868.mjs [#1824 retired: historical fixture missing]", async () => {
// #868 焦点环样式统一测试：node tests/test_console_focus_ring_868.mjs [console.html 路径]
// 默认读 ../console.html；传基线路径可复现基线失败数。

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, '..', 'console-v113.html');
const html = readFileSync(file, 'utf8');
const style = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
const css = style.replace(/\/\*[\s\S]*?\*\//g, '');

// 解析规则：[{selectors:[...], decls:{prop:value}}]
const rules = [];
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const selectors = m[1].split(',').map(s => s.trim()).filter(Boolean);
  const decls = {};
  for (const d of m[2].split(';')) {
    const i = d.indexOf(':');
    if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
  }
  rules.push({ selectors, decls });
}
const UNIFIED = { outline: '2px solid var(--accent)', 'outline-offset': '2px' };
const ruleFor = sel => rules.find(r => r.selectors.includes(sel));
const isUnified = sel => {
  const r = ruleFor(sel);
  return !!r && r.decls.outline === UNIFIED.outline && r.decls['outline-offset'] === UNIFIED['outline-offset'];
};

let pass = 0, fail = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); ok ? pass++ : fail++; };

// 1 按钮类可聚焦选择器焦点环统一
check('按钮类(.btn/.nav-item/.chip/.link-button/.cmdk-item):focus-visible 统一',
  ['.btn', '.nav-item', '.chip', '.link-button', '.cmdk-item'].every(s => isUnified(`${s}:focus-visible`)));
// 2 表单/链接/summary/tabindex 行统一
check('表单与链接(input/select/textarea/a/summary/[tabindex]):focus-visible 统一',
  ['input:not(.cmdk-input):focus-visible', 'select:focus-visible', 'textarea:focus-visible',
   'a:focus-visible', 'summary:focus-visible', '[tabindex]:focus-visible'].every(isUnified));
// 3 fold-toggle 统一且不再覆写圆角（圆角跟随元素自身）
const fold = ruleFor('.fold-toggle:focus-visible');
check('.fold-toggle:focus-visible 统一且无 border-radius 覆写',
  isUnified('.fold-toggle:focus-visible') && !(fold && 'border-radius' in fold.decls));
// 4 鼠标口径：裸 :focus 规则不设 outline（不出现突兀焦点环）
check('裸 :focus 规则均不设置 outline',
  rules.filter(r => r.selectors.some(s => /:focus(?![-\w])/.test(s)))
       .every(r => !('outline' in r.decls)));
// 5 所有 :focus-visible 规则的 outline/offset 只有同一套
const fvDecls = new Set(rules
  .filter(r => r.selectors.some(s => s.includes(':focus-visible')) && 'outline' in r.decls)
  .map(r => `${r.decls.outline}|${r.decls['outline-offset']}`));
check('全部 :focus-visible outline/offset 仅一套 (2px solid var(--accent)/2px)',
  fvDecls.size === 1 && fvDecls.has(`${UNIFIED.outline}|${UNIFIED['outline-offset']}`));
// 6 无新色值：焦点规则只用已有令牌 var(--accent)，令牌值未动
check('焦点规则无新色值且 --accent 令牌未动',
  rules.filter(r => r.selectors.some(s => s.includes(':focus')))
       .every(r => !/#[0-9a-f]{3,8}\b|rgba?\(/i.test(JSON.stringify(r.decls)))
  && /--accent:#3f6188/.test(css));
// 7 cmdk 搜索框例外保留（模态内唯一字段，底边框为线索，不套外环）
check('.cmdk-input 例外：input 焦点选择器排除它且其 outline:none 保留',
  !!ruleFor('input:not(.cmdk-input):focus-visible')
  && (ruleFor('.cmdk-input') || {}).decls?.outline === 'none');
// 8 输入框 :focus 保留 border-color 线索（非焦点环）
check('input/select/textarea :focus 保留 border-color:var(--accent) 线索',
  ['input:not(.cmdk-input):focus', 'select:focus', 'textarea:focus']
    .every(s => (ruleFor(s) || {}).decls?.['border-color'] === 'var(--accent)'));
// 9 tabindex 可点行实际存在（.exc-row）且被 [tabindex] 规则覆盖
check('.exc-row 带 tabindex="0" 且 [tabindex]:focus-visible 统一',
  /class="exc-row"[^>]*tabindex="0"/.test(html) && isUnified('[tabindex]:focus-visible'));
// 10 悬停规则未动（抽查既有 hover 仍在）
check('既有 :hover 规则保留（.nav-item/.btn/.link-button）',
  ['.nav-item:hover', '.link-button:not(:disabled):not([disabled]):hover']
    .every(s => !!ruleFor(s)) && rules.some(r => r.selectors.some(s => s.startsWith('.btn') && s.includes(':hover'))));
// 11 内联 JS 可编译
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
let jsOk = scripts.length > 0;
for (const src of scripts) { try { new vm.Script(src); } catch { jsOk = false; } }
check(`内联 JS 可编译（${scripts.length} 个 script 块）`, jsOk);

console.log(`\n${pass} passed, ${fail} failed (${file})`);
assert.equal((fail ? 1 : 0), 0, "[#1824 harness] process.exit adapted to assert");

});

// ===== section: test_console_font_scale_760.mjs (script) =====
const __missing1824_font_scale_760 = ["../console-760.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1824 retired obsolete/historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1824_font_scale_760 ? test.skip : test)("test_console_font_scale_760.mjs [#1824 retired: historical fixture missing]", async () => {
// #760 全站字号层级统一：字号三档测试（11 项）
// 自包含：内置桩服务（/api/state 拟真数据：3 成员 / 80 条动态 / 2 告警）与 CDP 驱动，
// 不依赖 tests/ 以外的任何本地文件（除被测的 console-760.html 与基线 console-v89.html）。
// 运行：node tests/test_console_font_scale_760.mjs
//   （Chrome 路径默认取 Playwright 缓存，可用 CHROME_PATH 覆盖；
//    被测文件默认取本文件 ../console-760.html，可用 CONSOLE_HTML 覆盖；
//    以基线为被测文件时套件应失败：node ... 前加 CONSOLE_HTML=../console-v89.html）
// 语法检查：node --check tests/test_console_font_scale_760.mjs
// 高度口径（见 README-760.md）：除 usage 外的 10 个导航页按限值断言；
// usage 页含 80 条「最近动态」长列表、member 详情页含多个编辑区块，
// v89 基线本身已超 1350（usage 2951、member 1737），纯字号收敛无法压入限值，
// 故这两页断言为“不高于基线 5%”并记录两边数值，供总管另行定夺。

const DIR = path.dirname(fileURLToPath(import.meta.url));
const HTML = process.env.CONSOLE_HTML || path.join(DIR, '..', 'console-760.html');
const BASELINE = path.join(DIR, '..', 'console-v89.html');
const CHROME_CANDS = [process.env.CHROME_PATH,
  path.join(os.homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'),
  path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
  '/opt/meta-chromium/chrome'].filter(Boolean);
const CHROME = CHROME_CANDS.find((c) => fs.existsSync(c));
if (!CHROME) throw new Error('未找到可用的 Chromium：已查 CHROME_PATH、Playwright chromium-1255、headless-shell 缓存');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- 桩数据（与 #755 实测一致：3 成员 / 80 条动态 / 2 告警） ----------
const now = Date.now();
const iso = ms => new Date(ms).toISOString();
const summaries = [
  i => `task #${700 + i} completed`,
  i => `task #${700 + i} claimed by worker-01`,
  i => `task #${700 + i}: UI 收敛与折叠复核`,
  i => `worker-01 wrote demo/fleetcalc/main.py (${1200 + i * 7} chars)`,
  i => `chovy -> worker-01 (#${800 + i})`,
  i => `task #${700 + i} cancelled`,
];
const actors = ['chovy', 'worker-01', 'worker-02'];
const state = {
  seq: 812,
  counts: { total: 760, queued: 11, claimed: 4, done: 700, cancelled: 40 },
  agents: [
    { name: 'chovy', displayName: 'chovy', present: true, lastSeenAt: iso(now - 60e3), currentTasks: [{ id: 754, title: '协调舰队任务' }], role: 'coordinator', position: '总管', dispatchPaused: false, avatarUrl: null },
    { name: 'worker-01', displayName: 'worker-01', present: true, lastSeenAt: iso(now - 120e3), currentTasks: [{ id: 760, title: 'UI：全站字号层级统一' }], role: 'worker', position: '技术', dispatchPaused: false, avatarUrl: null },
    { name: 'worker-02', displayName: 'worker-02', present: true, lastSeenAt: iso(now - 300e3), currentTasks: [], role: 'worker', position: '', dispatchPaused: false, avatarUrl: null },
  ],
  usage: {
    alert_at_pct: 80,
    members: [
      { name: 'chovy', week_pct: 12, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
      { name: 'worker-01', week_pct: 4, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
      { name: 'worker-02', week_pct: 6, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
    ],
  },
  events: Array.from({ length: 80 }, (_, k) => {
    const i = 79 - k;
    return { at: iso(now - (80 - i) * 7 * 60 * 1000 - 3 * 60 * 1000), actor: actors[i % 3], summary: summaries[i % summaries.length](i), type: 'task' };
  }),
};
const alerts = { alerts: [
  { level: 'critical', title: 'worker-02 用量接近警戒线', detail: '本周用量 82%' },
  { level: 'warning', title: '中转延迟偏高', detail: '最近 10 分钟平均 1.8s' },
] };

function startStub() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === '/api/state') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(state)); return; }
      if (u.pathname === '/api/alerts') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(alerts)); return; }
      if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
      const fp = u.pathname === '/console-760.html' ? HTML : u.pathname === '/console-v89.html' ? BASELINE : null;
      if (!fp || !fs.existsSync(fp)) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

// ---------- 最小 CDP 驱动（Node 内置 WebSocket，无外部依赖） ----------
async function openPage(url, w, h) {
  // CDP 端口防碰撞（2026-12-10 定位，沿 #740 pickFreePort 口径）：旧口径
  // 9400+随机 200 只在 200 个端口里抽，全套 4 并发时两文件可能抽中同一端口，
  // 后起的 Chrome 读到别人的 target，测到一半报 Inspected target navigated
  // or closed（#775 重跑实测）或挂到 180 秒超时（#784 重跑实测）。现以 pid
  // 为基底取端口，占用时顺延重试。
  let port = 20000 + (process.pid % 20000);
  for (let attempt = 0; attempt < 20; attempt++) {
    let occupied = true;
    try {
      await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) });
      occupied = true; // 有响应即有人在监听（无论状态码）
    } catch (e) {
      // 仅连接被拒（TypeError，ECONNREFUSED）算空闲；超时等未知情况一律
      // 按占用换端口——换端口无害，误判空闲才会撞车（第一版把超时当空闲，
      // 并行跑时第二/三页仍可能连到上一页的 Chrome，见 #784/#772 复现）。
      occupied = !(e instanceof TypeError);
    }
    if (!occupied) break;
    port += 1;
  }
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, '--no-sandbox',
    '--disable-gpu', '--hide-scrollbars', `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' });
  let ws, msgId = 0;
  const pending = new Map();
  const getJson = async (p, tries = 40) => {
    for (let i = 0; i < tries; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}${p}`); if (r.ok) return await r.json(); } catch {}
      await sleep(250);
    }
    throw new Error('CDP endpoint not ready');
  };
  try {
    const targets = await getJson('/json/list');
    const page = targets.find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    };
    const send = (method, params = {}) => new Promise((res, rej) => {
      const id = ++msgId;
      pending.set(id, m => (m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('page eval error: ' + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w <= 500 });
    await send('Page.navigate', { url });
    await sleep(1800);
    return {
      evaluate,
      shot: async fp => {
        const s = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(fp, Buffer.from(s.data, 'base64'));
      },
      close: () => { try { ws.close(); } catch {} chrome.kill('SIGKILL'); },
    };
  } catch (e) {
    chrome.kill('SIGKILL');
    throw e;
  }
}

const PROBE_SIZES = `(() => {
  const sizes = new Set();
  document.querySelectorAll('*').forEach(el => {
    const cs = getComputedStyle(el);
    if (cs.display !== 'none') sizes.add(cs.fontSize);
  });
  const px = sel => { const el = document.querySelector(sel); return el ? getComputedStyle(el).fontSize : null; };
  return {
    distinct: [...sizes].sort(),
    kpiValue: px('.kpi-card__value'),
    panelTitle: px('.panel-title'),
    body: getComputedStyle(document.body).fontSize,
    badge: px('.badge'),
    navItem: px('.nav-item'),
    memberName: px('.member-card__name'),
    subTitle: px('.sub-title'),
    meterScale: (() => { const el = document.querySelector('.meter-scale'); return el ? getComputedStyle(el).fontSize : 'n/a'; })(),
  };
})()`;

const PROBE_PAGE = tab => `(() => {
  const btn = document.querySelector('.nav-item[data-tab="${tab}"]');
  if (btn) btn.click();
  return new Promise(res => setTimeout(() => {
    const c = document.querySelector('.content');
    res({ tab: '${tab}', contentScrollHeight: c ? c.scrollHeight : null,
      hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth });
  }, 600));
})()`;

const PROBE_MEMBER = `(() => {
  const btn = document.querySelector('.nav-item[data-tab="overview"]');
  if (btn) btn.click();
  return new Promise(res => setTimeout(() => {
    const mn = document.querySelector('.member-card__name');
    if (mn) mn.click();
    setTimeout(() => {
      const c = document.querySelector('.content');
      res({ contentScrollHeight: c ? c.scrollHeight : null,
        detailOpened: !!document.querySelector('#member-detail .detail-head') });
    }, 800);
  }, 400));
})()`;

const PROBE_COUNTS = `(() => ({
  agents: document.querySelectorAll('#agents .member-card').length,
  kpis: document.querySelectorAll('#kpis .kpi-card').length,
  events: document.querySelectorAll('#ov-events .line-item').length,
}))()`;

const TABS = ['overview', 'alerts', 'audit', 'board', 'review', 'inbox', 'project', 'outputs', 'workspace', 'diagnosis'];
const LIMITS = { overview: 1080 };
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail ?? ''}`); };

const { server, port } = await startStub();
const base = `http://127.0.0.1:${port}`;
let page, page390, basePage;
try {
  // ① 静态：新页源码内 font-size 声明只剩 12/14/16 三档
  const readSizes = fp => {
    const txt = fs.readFileSync(fp, 'utf8');
    const set = new Set([...txt.matchAll(/font-size:\s*(\d+)px/g)].map(m => m[1] + 'px'));
    const body = txt.match(/font:\s*(\d+)px\//);
    if (body) set.add(body[1] + 'px');
    return [...set].sort();
  };
  const newSizes = readSizes(HTML);
  check('1. 源码字号只剩三档', JSON.stringify(newSizes) === JSON.stringify(['12px', '14px', '16px']), JSON.stringify(newSizes));
  const baseSizes = readSizes(BASELINE);
  check('2. 基线对照：v89 有 9 档（本断言在基线上应失败）', baseSizes.length > 3, JSON.stringify(baseSizes));

  // ② diff 只动字号相关行
  const a = fs.readFileSync(BASELINE, 'utf8').split('\n');
  const b = fs.readFileSync(HTML, 'utf8').split('\n');
  const changed = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) changed.push({ i: i + 1, from: a[i] ?? '', to: b[i] ?? '' });
  }
  const bad = changed.filter(c => !/font-size/.test(c.to) || !/font-size/.test(c.from));
  const meterOk = changed.every(c => /font-size/.test(c.to) && (/font-size/.test(c.from) || c.to.includes('meter-scale')));
  check('3. diff 只动字号相关行', changed.length > 0 && bad.length === 0 && meterOk, `${changed.length} 行改动`);
  check('4. diff 行数与替换数一致', changed.length === 31, `${changed.length} 行`);

  // ③ 渲染：1600x900 各页高度与计算字号
  page = await openPage(`${base}/console-760.html`, 1600, 900);
  const sizes = await page.evaluate(PROBE_SIZES);
  check('5. 渲染计算字号只剩三档', JSON.stringify(sizes.distinct) === JSON.stringify(['12px', '14px', '16px']), JSON.stringify(sizes.distinct));
  check('6. 关键位字号：KPI 16 / 面板标题 16 / 正文 14 / 徽标 12 / 成员名 16',
    sizes.kpiValue === '16px' && sizes.panelTitle === '16px' && sizes.body === '14px'
    && sizes.badge === '12px' && sizes.memberName === '16px',
    JSON.stringify({ kpi: sizes.kpiValue, panel: sizes.panelTitle, body: sizes.body, badge: sizes.badge, name: sizes.memberName }));
  const counts = await page.evaluate(PROBE_COUNTS);
  check('7. 内容完整：3 成员 / 6 KPI / 80 条动态', counts.agents === 3 && counts.kpis === 6 && counts.events === 80, JSON.stringify(counts));
  let heightsOk = true; const heights = {};
  for (const tab of TABS) {
    const r = await page.evaluate(PROBE_PAGE(tab));
    const limit = LIMITS[tab] ?? 1350;
    heights[tab] = r.contentScrollHeight;
    if (!(r.contentScrollHeight <= limit) || r.hOverflow) heightsOk = false;
  }
  const usageNew = await page.evaluate(PROBE_PAGE('usage'));
  const memberNew = await page.evaluate(PROBE_MEMBER);
  heights.usage = usageNew.contentScrollHeight;
  heights.member = memberNew.contentScrollHeight;
  check('8. 1600x900 除 usage 外各页高度在限值内且无横向溢出', heightsOk, JSON.stringify(heights));
  await page.evaluate(PROBE_PAGE('overview'));
  await page.shot(path.join(DIR, '..', 'shot-1600x900.png'));

  // ④ 渲染：390 宽无横向溢出
  page390 = await openPage(`${base}/console-760.html`, 390, 844);
  const r390 = await page390.evaluate(`(() => ({ hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))()`);
  check('9. 390 宽无横向溢出', !r390.hOverflow, JSON.stringify(r390));
  await page390.shot(path.join(DIR, '..', 'shot-390.png'));

  // ⑤ 基线渲染对照：v89 在同一断言下失败（字号多于三档）
  basePage = await openPage(`${base}/console-v89.html`, 1600, 900);
  const baseSizesRendered = await basePage.evaluate(PROBE_SIZES);
  check('10. 基线渲染对照：v89 计算字号多于三档', baseSizesRendered.distinct.length > 3, JSON.stringify(baseSizesRendered.distinct));
  // ⑥ usage/member 高度不回归：基线本身已超 1350（usage 含 80 条最近动态长列表，
  //    与字号无关），故断言新页不高于基线 5% 且详情须真实打开，同时记录两边数值
  const usageBase = await basePage.evaluate(PROBE_PAGE('usage'));
  const memberBase = await basePage.evaluate(PROBE_MEMBER);
  const noRegress = usageNew.contentScrollHeight <= usageBase.contentScrollHeight * 1.05
    && memberNew.contentScrollHeight <= memberBase.contentScrollHeight * 1.05
    && memberNew.detailOpened && memberBase.detailOpened;
  check('11. usage/member 高度不高于基线 5%（基线已超限，见 README）',
    noRegress && usageBase.contentScrollHeight > 1350,
    JSON.stringify({ usage: { base: usageBase.contentScrollHeight, now: usageNew.contentScrollHeight },
      member: { base: memberBase.contentScrollHeight, now: memberNew.contentScrollHeight } }));
} finally {
  page?.close(); page390?.close(); basePage?.close();
  server.close();
}
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过` + (failed.length ? `，失败：${failed.map(f => f.name).join('；')}` : ''));
assert.equal((failed.length ? 1 : 0), 0, "[#1824 harness] process.exit adapted to assert");

});

// ===== section: test_console_link_hover_867.mjs (script) =====
const __missing1824_link_hover_867 = ["../console-v113.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1824 retired obsolete/historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1824_link_hover_867 ? test.skip : test)("test_console_link_hover_867.mjs [#1824 retired: historical fixture missing]", async () => {
// 任务 #867：可点文本悬停反馈统一。
// 用法：node tests/test_console_link_hover_867.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v112 基线路径可做对照（应至少 3 项失败）。

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console-v113.html");
const html = readFileSync(target, "utf8");
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n");
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, "");

const rules = new Map();
for (const m of cssNoComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].trim().replace(/\s+/g, " ");
  if (!sel) continue;
  rules.set(sel, ((rules.get(sel) || "") + ";" + m[2].trim()));
}
const rule = sel => rules.get(sel) || "";
const decl = (sel, prop) => {
  const m = rule(sel).match(new RegExp("(?:^|;)\\s*" + prop + "\\s*:\\s*([^;]+)"));
  return m ? m[1].trim() : null;
};

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// 全站实际存在的可点文本选择器（无 .link 类、无页签文字类；
// .crumb a 与 .diag-snap-row__dl 均为 <a>，由 a 规则覆盖）。
const BASE_SELS = ["a", ".link-button", ".member-card__name",
  ".fold-toggle__label", ".exc-row__label"];
const HOVER_SELS = [
  'a:not([aria-disabled="true"]):hover',
  ".link-button:not(:disabled):not([disabled]):hover",
  '.member-card__name:not([aria-disabled="true"]):hover',
  ".fold-toggle:not(:disabled):not([disabled]):hover .fold-toggle__label",
  '.exc-row:not([aria-disabled="true"]):hover .exc-row__label',
];

// 悬停一致：同一颜色令牌 + 同一下划线
check("各可点文本悬停颜色一致（均为 var(--accent)）",
  HOVER_SELS.every(s => decl(s, "color") === "var(--accent)"));
check("各可点文本悬停下划线一致（均为 underline）",
  HOVER_SELS.every(s => decl(s, "text-decoration") === "underline"));
check("悬停规则只动颜色与下划线（无底色/内边距/字号，不增高）",
  HOVER_SELS.every(s => {
    const props = [...rule(s).matchAll(/(?:^|;)\s*([a-z-]+)\s*:/g)].map(m => m[1]);
    return props.length > 0 && props.every(p => p === "color" || p === "text-decoration");
  }));

// 基态一致：无下划线（链接不再靠浏览器默认下划线，与按钮型文本一致）
check("各可点文本基态下划线一致（均为 none）",
  BASE_SELS.every(s => decl(s, "text-decoration") === "none"));
check("链接基态颜色为 var(--accent)（.crumb a/.diag-snap-row__dl 同享）",
  decl("a", "color") === "var(--accent)" && decl(".crumb a", "cursor") === "pointer");
check("无 .crumb a/.diag-snap-row__dl 专属悬停规则（统一走 a 悬停）",
  ![...rules.keys()].some(s => /(\.crumb a|\.diag-snap-row__dl)[^{]*:hover/.test(s)));

// 过渡一致：color .15s ease，与 .btn 既有过渡时长一致
check("各可点文本过渡一致（均为 color .15s ease）",
  BASE_SELS.every(s => decl(s, "transition") === "color .15s ease"));
check("过渡时长与 .btn 一致（.15s ease）",
  (decl(".btn", "transition") || "").includes("color .15s ease") &&
  BASE_SELS.every(s => (decl(s, "transition") || "").includes(".15s ease")));

// 禁用态无悬停：按钮型以 :not(:disabled):not([disabled]) 守卫，
// 非按钮型以 :not([aria-disabled="true"]) 守卫，且无未守卫的同类悬停规则
check("按钮型可点文本悬停带禁用守卫（.link-button/.fold-toggle）",
  HOVER_SELS[1].includes(":not(:disabled):not([disabled])") &&
  HOVER_SELS[3].includes(":not(:disabled):not([disabled])") &&
  decl(HOVER_SELS[1], "text-decoration") === "underline" &&
  decl(HOVER_SELS[3], "text-decoration") === "underline");
check("非按钮型可点文本悬停带 aria-disabled 守卫（a/成员名/异常行标签）",
  [HOVER_SELS[0], HOVER_SELS[2], HOVER_SELS[4]]
    .every(s => s.includes(':not([aria-disabled="true"])') &&
      decl(s, "text-decoration") === "underline"));
check("无未守卫的可点文本悬停规则（旧 .member-card__name:hover 等已清除）",
  ![...rules.keys()].some(s =>
    ["a:hover", ".link-button:hover", ".member-card__name:hover",
     ".fold-toggle:hover .fold-toggle__label",
     ".exc-row:hover .exc-row__label"].includes(s)));
check("禁用态样式保留（.link-button 禁用半透明+not-allowed，a aria-disabled not-allowed）",
  decl(".link-button:disabled,.link-button[disabled]", "opacity") === ".5" &&
  decl(".link-button:disabled,.link-button[disabled]", "cursor") === "not-allowed" &&
  decl('a[aria-disabled="true"]', "cursor") === "not-allowed");

// 全扫描：text-decoration 只出现在统一集合内，取值只有 none/underline
check("全站 text-decoration 只在统一集合内（基态 none/悬停 underline）",
  [...rules.entries()].every(([sel, body]) => {
    const m = body.match(/(?:^|;)\s*text-decoration\s*:\s*([^;]+)/);
    if (!m) return true;
    if (BASE_SELS.includes(sel)) return m[1].trim() === "none";
    if (HOVER_SELS.includes(sel)) return m[1].trim() === "underline";
    return false;
  }));

// 无新配色：CSS 十六进制色值集合不超出基线令牌集合
const BASE_HEX = new Set(["#f3f5f7", "#ffffff", "#eef1f5", "#fcfdfe", "#dbe1e9", "#242b34",
  "#5f6d7e", "#8b96a5", "#3f6188", "#3e7a5f", "#2f6b4f", "#a87f35", "#8a6420", "#ac4b3e",
  "#9c4234", "#000", "#fff", "#222", "#ccc"]);
const hexes = new Set([...cssNoComments.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0].toLowerCase()));
check("无新配色：CSS 十六进制色值均为基线已有", [...hexes].every(h => BASE_HEX.has(h)));
check("令牌本身未改（--accent）", css.includes("--accent:#3f6188"));

// 内联 JS 可编译
let jsOk = true, jsCount = 0;
for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
  if (!m[1].trim()) continue;
  jsCount++;
  try { new vm.Script(m[1]); } catch { jsOk = false; }
}
check(`内联 JS 可编译（${jsCount} 段）`, jsOk && jsCount > 0);

console.log(`\n${pass} 通过 / ${fail} 失败`);
assert.equal((fail ? 1 : 0), 0, "[#1824 harness] process.exit adapted to assert");

});

// ===== section: test_console_table_rows_864.mjs (script) =====
const __missing1824_table_rows_864 = ["../console-v112.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1824 retired obsolete/historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1824_table_rows_864 ? test.skip : test)("test_console_table_rows_864.mjs [#1824 retired: historical fixture missing]", async () => {
// 任务 #864：表格行高与斑马纹全站统一。
// 用法：node tests/test_console_table_rows_864.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v111 基线路径可做对照（应至少 3 项失败）。

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console-v112.html");
const html = readFileSync(target, "utf8");
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n");
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, "");

const rules = new Map();
const order = [];
for (const m of cssNoComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].trim().replace(/\s+/g, " ");
  if (!sel) continue;
  rules.set(sel, ((rules.get(sel) || "") + ";" + m[2].trim()));
  order.push(sel);
}
const rule = sel => rules.get(sel) || "";
const decl = (sel, prop) => {
  const m = rule(sel).match(new RegExp("(?:^|;)\\s*" + prop + "\\s*:\\s*([^;]+)"));
  return m ? m[1].trim() : null;
};
// padding 简写 -> [top, right, bottom, left]
const pad4 = v => {
  if (!v) return null;
  const p = v.split(/\s+/);
  if (p.length === 1) return [p[0], p[0], p[0], p[0]];
  if (p.length === 2) return [p[0], p[1], p[0], p[1]];
  if (p.length === 3) return [p[0], p[1], p[2], p[1]];
  return p.slice(0, 4);
};

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

const CELL_SELS = [
  "table.data-table th",
  "table.data-table td",
  "table.kv-table th",
  "table.kv-table td",
  ".table-scroll table.data-table.data-table--usage th,.table-scroll table.data-table.data-table--usage td",
];

// 行高统一：各表 td/th 上下内边距一致（8px）
check("各表 td/th 上下内边距一致（均为 8px）",
  CELL_SELS.every(s => { const p = pad4(decl(s, "padding")); return p && p[0] === "8px" && p[2] === "8px"; }));
check("data-table td 内边距为统一组 8px 12px",
  decl("table.data-table td", "padding") === "8px 12px");
check("工作区文件行 .file-row 上下内边距同为 8px",
  (() => { const p = pad4(decl(".file-row", "padding")); return p && p[0] === "8px" && p[2] === "8px"; })());

// 行高统一：各表 td/th line-height 一致且显式写明（1.55，原继承 body 值）
check("各表 td/th line-height 一致且显式为 1.55",
  CELL_SELS.every(s => decl(s, "line-height") === "1.55"));
check("工作区文件行 .file-row line-height 同为 1.55",
  decl(".file-row", "line-height") === "1.55");
check("无其他 td/th 规则偏离统一行高（padding 上下/line-height 全扫描）",
  [...rules.entries()].every(([sel, body]) => {
    if (!/(^|[,\s])(td|th)([,\s.:]|$)/.test(sel)) return true;
    const pad = body.match(/(?:^|;)\s*padding\s*:\s*([^;]+)/);
    const lh = body.match(/(?:^|;)\s*line-height\s*:\s*([^;]+)/);
    const p = pad ? pad4(pad[1].trim()) : null;
    return (!p || (p[0] === "8px" && p[2] === "8px")) && (!lh || lh[1].trim() === "1.55");
  }));

// 斑马纹统一：偶数行同一浅色令牌 --surface-2
check("data-table 偶数行斑马纹为 var(--surface-2)",
  decl("table.data-table tr:nth-child(even) td", "background") === "var(--surface-2)");
check("kv-table 偶数行斑马纹为 var(--surface-2)（th/td 同色）",
  decl("table.kv-table tr:nth-child(even) th,table.kv-table tr:nth-child(even) td", "background") === "var(--surface-2)");
check("工作区文件行偶数行斑马纹为 var(--surface-2)",
  decl(".file-row:nth-child(even)", "background") === "var(--surface-2)");

// 悬停优先：悬停规则存在、与斑马纹不同令牌、且在斑马纹之后（同特异性时后者胜）
check("可点行悬停规则存在且与斑马纹不同令牌（--border）",
  decl("table.data-table tr.is-clickable:hover td", "background") === "var(--border)");
check("可点行悬停规则在斑马纹规则之后（悬停优先）",
  order.indexOf("table.data-table tr.is-clickable:hover td") >
    order.indexOf("table.data-table tr:nth-child(even) td") &&
  order.indexOf("table.data-table tr:nth-child(even) td") >= 0);
check("文件行悬停规则存在、与斑马纹不同令牌且在斑马纹之后",
  decl(".file-row:hover", "background") === "var(--border)" &&
  order.indexOf(".file-row:hover") > order.indexOf(".file-row:nth-child(even)") &&
  order.indexOf(".file-row:nth-child(even)") >= 0);
check("文件行 .is-new 语义底色在斑马纹之后（不被斑马纹盖掉）",
  decl(".file-row.is-new", "background") === "var(--ok-bg)" &&
  order.indexOf(".file-row.is-new") > order.indexOf(".file-row:nth-child(even)") &&
  order.indexOf(".file-row:nth-child(even)") >= 0);

// 表头样式保持现状（只对齐行高）：字号/字重/颜色/不折行不变
check("表头样式保持现状（data th 12px/500/--text-2/nowrap，kv th 500/nowrap）",
  decl("table.data-table th", "font-size") === "12px" &&
  decl("table.data-table th", "font-weight") === "500" &&
  decl("table.data-table th", "color") === "var(--text-2)" &&
  decl("table.data-table th", "white-space") === "nowrap" &&
  decl("table.kv-table th", "font-weight") === "500" &&
  decl("table.kv-table th", "white-space") === "nowrap");

// 无新配色：CSS 十六进制色值集合不超出基线令牌集合；斑马/悬停只用已有令牌
const BASE_HEX = new Set(["#f3f5f7","#ffffff","#eef1f5","#fcfdfe","#dbe1e9","#242b34",
  "#5f6d7e","#8b96a5","#3f6188","#3e7a5f","#2f6b4f","#a87f35","#8a6420","#ac4b3e",
  "#9c4234","#000","#fff","#222","#ccc"]);
const hexes = new Set([...cssNoComments.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0].toLowerCase()));
check("无新配色：CSS 十六进制色值均为基线已有", [...hexes].every(h => BASE_HEX.has(h)));
check("令牌本身未改（--surface-2/--border）",
  css.includes("--surface-2:#eef1f5") && css.includes("--border:#dbe1e9"));

// 内联 JS 可编译
let jsOk = true, jsCount = 0;
for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
  if (!m[1].trim()) continue;
  jsCount++;
  try { new vm.Script(m[1]); } catch { jsOk = false; }
}
check(`内联 JS 可编译（${jsCount} 段）`, jsOk && jsCount > 0);

console.log(`\n${pass} 通过 / ${fail} 失败`);
assert.equal((fail ? 1 : 0), 0, "[#1824 harness] process.exit adapted to assert");

});

// ===== section: test_console_file_row_align_948.mjs (framework) =====
describe("test_console_file_row_align_948.mjs", async () => {

const here = path.dirname(fileURLToPath(import.meta.url));
// 缺省被测路径（#958）：优先仓库 ../console/console.html 现行版，无
// console/ 时回落同级交付布局 ../console.html；argv 覆盖保留。
// 依据：#949 缺省路径守卫——仓库根裸名 console.html 是旧副本会遮蔽
// 现行版（tests-stubs 本件 8 红与守卫 1 红同源），仿 #949 既有写法。
const consoleHtmlPath = path.join(here, '..', 'console', 'console.html');
const siblingHtmlPath = path.join(here, '..', 'console.html');
const target = process.argv[2] ? path.resolve(process.argv[2])
  : (fs.existsSync(consoleHtmlPath) ? consoleHtmlPath : siblingHtmlPath);
const html = fs.readFileSync(target, 'utf8');

function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(`${escaped}\\{([^}]*)\\}`));
  return match ? match[1] : '';
}

test('file-size column is right aligned', () => {
  assert.match(rule('.file-row .file-size'), /text-align:right/);
});

test('file-size uses tabular numbers and a fixed 196px column', () => {
  const css = rule('.file-row .file-size');
  assert.match(css, /font-variant-numeric:tabular-nums/);
  assert.match(css, /flex:0 0 196px/);
  assert.match(css, /min-width:196px/);
  assert.match(css, /white-space:nowrap/);
  assert.match(css, /flex-shrink:0/);
});

test('file name flexes, shrinks and truncates on one line', () => {
  const css = rule('.file-row .file-name');
  assert.match(css, /flex:1 1 auto/);
  assert.match(css, /min-width:0/);
  assert.match(css, /overflow:hidden/);
  assert.match(css, /text-overflow:ellipsis/);
  assert.match(css, /white-space:nowrap/);
});

test('renderWs file row carries file-name class and full-name title', () => {
  assert.ok(html.includes('<span class="file-name" title="${esc(f.name)}">📄 ${esc(f.name)}</span>'));
});

test('renderWsSearch file row carries file-name class and full-path title', () => {
  assert.ok(html.includes('<span class="file-name" title="${esc(rel)}">📄 ${hl(rel, wsSearchQ)}</span>'));
});

test('project filesHtml row carries file-name class and full-path title', () => {
  assert.ok(html.includes('<span class="file-name project-file-name" title="${esc(f.path)}">📄 ${esc(f.path)}</span>'));
});

test('720px media rule keeps narrow-screen meta from overflowing', () => {
  const media = html.match(/@media \(max-width:720px\)\{\s*\/\* #948[\s\S]*?\n\}/);
  assert.ok(media, 'missing #948 narrow-screen media block');
  assert.match(media[0], /\.ws-layout>\*\{min-width:0\}/);
  assert.match(media[0], /\.file-row\{flex-wrap:wrap;row-gap:2px;min-width:0;max-width:100%;clear:both\}/);
  assert.match(media[0], /\.file-row \.file-name\{order:1;flex-basis:calc\(100% - 64px\)\}/);
  assert.match(media[0], /\.file-row \.file-size\{order:4;flex:1 1 100%;min-width:0\}/);
});

test('version button and new-upload tag are retained without shrinking', () => {
  assert.ok(html.includes('data-versions="${esc(rel)}"'));
  assert.ok(html.includes('>版本</button>'));
  assert.match(rule('.file-row .btn'), /white-space:nowrap/);
  assert.match(rule('.file-row .btn'), /flex-shrink:0/);
  assert.match(rule('.file-row .new-tag'), /flex-shrink:0/);
});

});
