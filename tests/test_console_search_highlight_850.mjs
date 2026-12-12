// #850 搜索关键词高亮测试：node tests/test_console_search_highlight_850.mjs [console.html]
// 缺省测 ../console.html（现行版，#1019 改指；原缺省 console-v107.html 已删且相对 cwd）。
// 抽取页面内 esc + hl 定义实测，并静态核对四处搜索渲染接线与 mark.hl 令牌样式。
import fs from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const path = process.argv[2] || join(here, '..', 'console', 'console.html');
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
// #1019：#861 收敛后 mark.hl 字色改 --text-1（无 accent），--border 底保留。
ok('mark.hl 只用现有令牌（--border/--text-1，无新色值）',
  /mark\.hl\{background:var\(--border\);color:var\(--text-1\);/.test(html) &&
  !/mark\.hl\{[^}]*#[0-9a-fA-F]{3,8}/.test(html));
console.log(`\n${pass} passed, ${fail} failed (${path})`);
process.exit(fail ? 1 : 0);
