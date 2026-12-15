// #1409 重写 search_highlight_850 原测试（B 类 6）。
// 规格：搜索高亮大小写不敏感、多处全标；空/空白
// 关键词不高亮且与 esc 一致；关键词按字面匹配
// （正则特殊字符不报错）；先转义再标、防注入；
// 无命中与基线渲染一致；关键词首尾空白忽略。
// 原测试绑 v107 基线与四处接线精确文本计数；
// 本重写抽现行 hl 测行为，接线计数未搬运（明说）。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
// （缺省 ../console/console.html。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console.html not found; set CONSOLE_HTML");
}
const html = loadHtml();
const escM = html.match(/const esc = [^\n]+/);
const hlM = html.match(/function hl\(text, q\)\{[\s\S]*?\n\}/);
assert.ok(escM && hlM, "esc/hl 应存在");
const { esc, hl } = new Function(escM[0] + "\n" + hlM[0]
  + "\nreturn { esc, hl };")();
const count = (s) => (String(s).match(/<mark class="hl">/g) || []).length;

test("多处命中全标、相邻命中不漏", () => {
  assert.equal(hl("搜索高亮搜索", "搜索"),
    '<mark class="hl">搜索</mark>高亮<mark class="hl">搜索</mark>');
  assert.equal(count(hl("abab", "ab")), 2);
  assert.equal(count(hl("aaa", "aa")), 1);
});

test("大小写不敏感且保留原文大小写", () => {
  assert.equal(count(hl("Foo foo FOO bar", "foo")), 3);
  assert.equal(hl("Foo", "foo"), '<mark class="hl">Foo</mark>');
});

test("正则特殊字符按字面命中不报错", () => {
  assert.equal(hl("a+b (c) [d] .*", ".*"),
    'a+b (c) [d] <mark class="hl">.*</mark>');
  assert.equal(hl("a+b", "a+b"), '<mark class="hl">a+b</mark>');
  assert.equal(hl("x(y", "("), 'x<mark class="hl">(</mark>y');
});

test("空/空白/缺失关键词不高亮且与 esc 一致", () => {
  assert.equal(hl('<b>&"', ""), esc('<b>&"'));
  assert.equal(hl("abc", "   "), "abc");
  assert.equal(hl("abc", null), "abc");
  assert.equal(hl("abc", undefined), "abc");
  assert.equal(hl(null, "a"), "");
});

test("先转义再标、防注入", () => {
  assert.equal(hl("<script>alert(1)</script>", "script"),
    '&lt;<mark class="hl">script</mark>&gt;alert(1)'
    + '&lt;/<mark class="hl">script</mark>&gt;');
  assert.ok(!hl("<img src=x onerror=1>", "img").includes("<img"));
  assert.equal(hl("a & b", "&"), 'a <mark class="hl">&amp;</mark> b');
});

test("无命中与基线一致、关键词首尾空白忽略", () => {
  assert.equal(hl("标题 <x>", "不存在"), esc("标题 <x>"));
  assert.equal(count(hl("abab", " ab ")), 2);
});
