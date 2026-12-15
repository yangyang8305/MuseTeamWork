// #868 焦点环样式统一测试：node tests/test_console_focus_ring_868.mjs [console.html 路径]
// 默认读 ../console.html；传基线路径可复现基线失败数。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, '..', 'console', 'console.html'); // 默认仓库真源，旧默认绑死 console-v113 历史版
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
// #1605 补强理由：v191 表单裸 :focus 用 outline:none + border/box-shadow 线索，
// 规格意图是鼠标聚焦不出现外环，outline:none 本身不构成外环；原件一刀切误红。
check('裸 :focus 规则不设可见 outline（仅许 none）',
  rules.filter(r => r.selectors.some(s => /:focus(?![-\w])/.test(s)))
       .every(r => !('outline' in r.decls) || r.decls.outline === 'none'));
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


// #1605 负面边界补强（规格：键盘焦点必须可见、不得被 none 吞掉）
check('补强：:focus-visible 规则无 outline:none/0', rules.filter(r=>r.selectors.some(x=>x.includes(':focus-visible'))).every(r=>!['none','0','0px'].includes(r.decls.outline)));
check('补强：:focus-visible 覆盖选择器数不少于 12', new Set(rules.flatMap(r=>r.selectors.filter(x=>x.includes(':focus-visible')))).size>=12);
check('补强：无 * {outline:none} 全局吞焦点', !rules.some(r=>r.selectors.includes('*')&&r.decls.outline==='none'));
check('补强：表单裸 :focus 有 border 或 shadow 线索', ['input:not(.cmdk-input):focus','select:focus','textarea:focus'].every(x=>{const d=(ruleFor(x)||{}).decls||{};return 'border-color' in d||'box-shadow' in d;}));

console.log(`\n${pass} passed, ${fail} failed (${file})`);
process.exit(fail ? 1 : 0);
