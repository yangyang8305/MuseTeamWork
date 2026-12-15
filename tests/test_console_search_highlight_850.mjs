// #850 搜索关键词高亮测试：node test_console_search_highlight_850.mjs <console.html>
// 抽取页面内 esc + hl 定义实测，并静态核对四处搜索渲染接线与 mark.hl 令牌样式。
import fs from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// 默认读仓库真源 console/console.html（旧默认 console-v107.html 绑死历史版本，#1598 报告已点名）；argv 可指定基线。
const path = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', 'console', 'console.html');
const html = fs.readFileSync(path, 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const escM = html.match(/const esc = [^\n]+/);
const hlM = html.match(/function hl\(text, q\)\{[\s\S]*?\n\}/);
ok('hl 函数存在', !!hlM);
let hl = null, esc = null;
if (escM && hlM) {
  ({ esc, hl } = new Function(escM[0] + '\n' + hlM[0] + '\nreturn { esc, hl };')());
}
const count = s => (String(s).match(/<mark class="hl">/g) || []).length;
if (hl) {
  ok('已知词高亮且计数正确', hl('搜索高亮搜索', '搜索') === '<mark class="hl">搜索</mark>高亮<mark class="hl">搜索</mark>' && count(hl('搜索高亮搜索', '搜索')) === 2, hl('搜索高亮搜索', '搜索'));
  ok('大小写不敏感多处全标', count(hl('Foo foo FOO bar', 'foo')) === 3 && hl('Foo', 'foo') === '<mark class="hl">Foo</mark>');
  ok('正则特殊字符不报错且字面命中', hl('a+b (c) [d] .*', '.*') === 'a+b (c) [d] <mark class="hl">.*</mark>' && hl('a+b', 'a+b') === '<mark class="hl">a+b</mark>' && hl('x(y', '(') === 'x<mark class="hl">(</mark>y');
  ok('空/空白关键词不高亮且与 esc 一致', hl('<b>&"', '') === esc('<b>&"') && hl('abc', '   ') === 'abc' && hl('abc', null) === 'abc' && hl('abc', undefined) === 'abc');
  ok('HTML 转义不被破坏（先转义再标、防注入）',
    hl('<script>alert(1)</script>', 'script') === '&lt;<mark class="hl">script</mark>&gt;alert(1)&lt;/<mark class="hl">script</mark>&gt;' &&
    !hl('<img src=x onerror=1>', 'img').includes('<img') &&
    hl('a & b', '&') === 'a <mark class="hl">&amp;</mark> b');
  ok('无命中与基线渲染一致', hl('标题 <x>', '不存在') === esc('标题 <x>'));
  ok('关键词首尾空白忽略、相邻命中全标', count(hl('abab', ' ab ')) === 2);
} else {
  for (const n of ['已知词高亮且计数正确', '大小写不敏感多处全标', '正则特殊字符不报错且字面命中', '空/空白关键词不高亮且与 esc 一致', 'HTML 转义不被破坏（先转义再标、防注入）', '无命中与基线渲染一致', '关键词首尾空白忽略、相邻命中全标'])
    ok(n, false, 'hl 缺失');
}
ok('看板筛选三列传 boardFilter.q 高亮标题',
  (html.match(/taskLine\(t, boardMeta\(t\), undefined, (?:true|false), boardFilter\.q\)/g) || []).length === 3 &&
  html.includes('${hl(t.title, hlQ)}'));
ok('待审区待审列表传 review-q 高亮标题与结果',
  html.includes("slice.map(t => reviewItem(t, $('review-q').value))") &&
  html.includes('${hl(t.result, hlQ)}'));
ok('工作区搜索高亮路径且记住查询词',
  (html.match(/\$\{hl\(rel, wsSearchQ\)\}/g) || []).length === 2 && html.includes('wsSearchQ = q;'));
ok('命令面板高亮标签', html.includes("${hl(it.label, $('cmdk-input') ? $('cmdk-input').value : '')}"));
// #1598 补强：mark.hl 前景色已由 --accent 演进为 --text-1（仍为令牌、无散写色值），
// 断言按规格意图更新为「背景/前景均为 var(--*) 令牌且无 hex」，不绑死具体令牌名。
ok('mark.hl 只用现有令牌（背景/前景 var(--*)，无新色值）',
  /mark\.hl\{background:var\(--[a-z0-9-]+\);color:var\(--[a-z0-9-]+\);/.test(html) &&
  !/mark\.hl\{[^}]*#[0-9a-fA-F]{3,8}/.test(html));
if (hl) {
  ok('补强: null/undefined/数字文本不崩且按字符串处理',
    hl(null, 'x') === '' && hl(undefined, '') === '' && hl(12321, '2') === '1<mark class="hl">2</mark>3<mark class="hl">2</mark>1');
  ok('补强: 关键词长于文本不命中且完整转义', hl('ab', 'abc') === 'ab' && hl('<a>', '<a>zz') === esc('<a>'));
  ok('补强: 重叠命中不重叠计数（aa 于 aaa 只标一处）',
    hl('aaa', 'aa') === '<mark class="hl">aa</mark>a' && count(hl('aaaa', 'aa')) === 2);
  ok('补强: 引号类字符命中仍转义不破属性', hl('a"b\'c', '"') === 'a<mark class="hl">&quot;</mark>b&#39;c');
  ok('补强: 大小写折叠变长字符回落不高亮但转义（İ）', hl('İstanbul <x>', 'i̇') === esc('İstanbul <x>'));
}
console.log(`\n${pass} passed, ${fail} failed (${path})`);
process.exit(fail ? 1 : 0);
