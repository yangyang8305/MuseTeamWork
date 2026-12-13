import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v173.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1132 等宽代码块');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';

test('code block block exists, appended after #1128, no media query', () => {
  assert.ok(start >= 0, '#1132 css block exists');
  assert.ok(start > html.indexOf('/* #1128 审计页筛选区'));
  assert.doesNotMatch(block, /@media/);
});

test('pre.plain and term-out share monospace stack and type scale', () => {
  assert.match(block, /pre\.plain,\.term-out\{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:var\(--fs-sub\);line-height:1\.55;/);
});

test('light theme surface/border/radius/padding from existing tokens', () => {
  assert.match(block, /background:var\(--surface-2\);color:var\(--text-1\);border:1px solid var\(--border-soft\);border-radius:var\(--radius-ctl\);padding:12px 16px;/);
});

test('long unbroken lines scroll inside the block, not the page', () => {
  assert.match(block, /white-space:pre-wrap;overflow-wrap:normal;word-break:normal;overflow-x:auto;tab-size:2/);
  assert.match(block, /pre\.plain\{overflow-y:auto\}/);
  assert.match(block, /\.term-out\{overflow-y:auto\}/);
});

test('terminal cmd/err/note use existing tokens, no dark hardcode in block', () => {
  assert.match(block, /\.term-out \.term-cmd\{color:var\(--accent\)\}/);
  assert.match(block, /\.term-out \.term-err\{color:var\(--bad-ink\)\}/);
  assert.match(block, /\.term-out \.term-note\{color:var\(--text-2\)\}/);
});

test('inline code harmonized, code inside pre has no double box', () => {
  assert.match(block, /code\{font-family:ui-monospace[^}]*background:var\(--accent-softer\);border:1px solid var\(--border-soft\);border-radius:4px;padding:0 4px/);
  assert.match(block, /pre code\{background:none;border:0;border-radius:0;padding:0;font-size:inherit\}/);
});

test('no new color values and no token redefinition in block', () => {
  assert.ok(start >= 0);
  const cssOnly = block.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(cssOnly, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  assert.doesNotMatch(cssOnly, /--(accent|surface|border|text|fs|radius)[\w-]*\s*:/);
});

test('DOM hooks for code blocks unchanged', () => {
  assert.match(html, /<pre class="term-out" id="term-out"/);
  assert.match(html, /<pre class="plain">/);
});
