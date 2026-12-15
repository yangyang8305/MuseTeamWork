// #954 告警等级色点＋文字双编码测试。缺省 console/console.html，可传参指定基线（预期失败）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };

const m = html.match(/function alertLevelHtml\(level\)\{[\s\S]*?\n\}/);
check('统一函数 alertLevelHtml 存在', !!m);
let fn = null;
if (m) fn = new Function(m[0] + '; return alertLevelHtml;')();
const crit = fn ? fn('critical') : '';
const warn = fn ? fn('warning') : '';
check('严重级有色点', crit.includes('alert-level__dot') && crit.includes('alert-level--critical'), crit);
check('严重级有文字「严重」', crit.includes('alert-level__text">严重<'), crit);
check('注意级有色点', warn.includes('alert-level__dot') && warn.includes('alert-level--warning'), warn);
check('注意级有文字「注意」', warn.includes('alert-level__text">注意<'), warn);
check('色点 aria-hidden', crit.includes('alert-level__dot" aria-hidden="true"') && warn.includes('aria-hidden="true"'));
check('文字非 title-only（无 title 属性、正文常显）', !/title=/.test(crit + warn) && crit.includes('>严重<') && warn.includes('>注意<'));
check('未知等级回落注意级双编码', fn ? fn('other').includes('alert-level--warning') : false);
// CSS：只用现有变量、无新散写色值；对齐与行高
const css = (html.match(/\.alert-level\{[^}]*\}/) || [''])[0];
check('CSS inline-flex 对齐', /display:inline-flex/.test(css) && /align-items:center/.test(css), css);
check('CSS 行高 20px 不撑高', /line-height:20px/.test(css), css);
check('CSS nowrap 防 390 溢出换行', /white-space:nowrap/.test(css), css);
check('色点 flex:none 不被挤压', /\.alert-level__dot\{[^}]*flex:none/.test(html));
check('严重色点用 var(--bad)', /\.alert-level--critical \.alert-level__dot\{background:var\(--bad\)\}/.test(html));
check('注意色点用 var(--warn)', /\.alert-level--warning \.alert-level__dot\{background:var\(--warn\)\}/.test(html));
check('alert-level CSS 无散写十六进制色值', !/\.alert-level[^{]*\{[^}]*#[0-9a-fA-F]{3,8}/.test(html));
// 覆盖位置：横幅汇总/展开、总览摘要、告警表、用量突增
check('覆盖:顶部横幅汇总', /notice--summary[\s\S]{0,200}alertLevelHtml\(crit \? 'critical' : 'warning'\)/.test(html));
check('覆盖:横幅展开+总览摘要行', (html.match(/alertLevelHtml\(x\.level\)/g) || []).length >= 2);
check('覆盖:告警当前/历史表级别列', /alertLevelHtml\(h\.level\)/.test(html));
check('覆盖:用量突增行', /alertLevelHtml\('warning'\)\} <strong>用量突增/.test(html));
check('无旧纯文字级别单元格残留', !html.includes(`\${h.level === 'critical' ? '严重' : '注意'}`));
check('无旧 notice-level 纯文字残留', !html.includes('class="notice-level"'));
// 补强（#1596 审计）：未知/畸形等级一律回落注意级双编码，
 // 只有精确 'critical' 才严重（大小写/空白不误升严重）。
for (const bad of ['', null, undefined, 'CRITICAL', ' critical ', 'crit', 0]) {
  const out = fn ? fn(bad) : '';
  check(`畸形等级 ${String(bad)} 回落注意`, out.includes('alert-level--warning') && out.includes('>注意<') && !out.includes('严重'), out);
}
check('色点在文字之前（双编码顺序）', crit.indexOf('alert-level__dot') < crit.indexOf('alert-level__text'));
console.log(`target=${target} pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
