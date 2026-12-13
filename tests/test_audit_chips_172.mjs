import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v172.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1128 审计页筛选区');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';

test('audit chips block exists and every selector is scoped to the audit pane', () => {
  assert.ok(start >= 0, '#1128 css block exists');
  assert.ok(start > html.indexOf('/* #1124 390'), 'appended after #1124 block');
  const selectors = block.split('\n').filter(l => l.includes('{') && !l.trim().startsWith('/*'));
  assert.ok(selectors.length >= 10);
  for (const s of selectors) assert.match(s, /\[data-pane="audit"\]/, s);
  assert.doesNotMatch(block, /@media/);
});

test('filter-row and saved-view rect controls share one height/padding/radius/type', () => {
  assert.match(block, /\.toolbar\.filter-bar select,\[data-pane="audit"\] \.toolbar\.filter-bar input\[type="search"\],\[data-pane="audit"\] \[data-saved-views="audit"\] input\.sv-name,\[data-pane="audit"\] \[data-saved-views="audit"\] button\.sv-save\{height:34px;padding:6px 12px;border-radius:var\(--radius-ctl\);font-size:13\.5px;line-height:1\.45\}/);
});

test('saved-view chips match the same 34px height and keep the pill radius', () => {
  assert.match(block, /\.sv-chip\{height:34px;border-radius:999px;overflow:visible/);
  assert.match(block, /\.sv-chip button\{display:inline-flex;align-items:center;min-height:32px;font-size:13\.5px;line-height:1\.45\}/);
  assert.match(block, /\.sv-chip \.sv-apply\{padding:6px 4px 6px 12px;border-radius:999px 0 0 999px\}/);
  assert.match(block, /\.sv-chip \.sv-del\{padding:6px 10px 6px 4px;border-radius:0 999px 999px 0\}/);
});

test('selected chip uses the same filled accent state as .chip.is-on', () => {
  assert.match(html, /\.chip\.is-on\s*\{[^}]*background:var\(--accent\)[^}]*color:var\(--accent-ink\)/);
  assert.match(block, /\.sv-chip\.is-on\{background:var\(--accent\);border-color:var\(--accent\)\}/);
  assert.match(block, /\.sv-chip\.is-on \.sv-apply,\[data-pane="audit"\] \[data-saved-views="audit"\] \.sv-chip\.is-on \.sv-del\{color:var\(--accent-ink\)\}/);
});

test('unselected chip hover matches .chip hover tokens', () => {
  assert.match(block, /\.sv-chip:not\(\.is-on\):hover\{border-color:var\(--accent\);background:var\(--accent-softer\)\}/);
  assert.match(block, /\.sv-chip:not\(\.is-on\):hover \.sv-apply\{color:var\(--accent\)\}/);
});

test('one focus ring for every audit filter control, chip buttons included', () => {
  for (const sel of ['.toolbar.filter-bar select:focus-visible',
    '.toolbar.filter-bar input[type="search"]:focus-visible',
    'input.sv-name:focus-visible', 'button.sv-save:focus-visible',
    '.sv-chip button:focus-visible']) {
    assert.ok(block.includes(sel), sel);
  }
  assert.match(block, /\{outline:2px solid var\(--accent\);outline-offset:2px;box-shadow:none\}/);
});

test('row rhythm unified: same 8px gap and label type in both rows', () => {
  assert.match(block, /\.toolbar\.filter-bar\{gap:8px\}/);
  assert.match(block, /\[data-saved-views="audit"\]\{gap:8px;margin:0 0 12px\}/);
  assert.match(block, /\.toolbar\.filter-bar>\.text-dim,\[data-pane="audit"\] \[data-saved-views="audit"\]>\.text-dim\{font-size:13\.5px;line-height:1\.45\}/);
});

test('no new color values and no logic/interface changes in the block', () => {
  assert.ok(start >= 0);
  const cssOnly = block.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(cssOnly, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  assert.doesNotMatch(cssOnly, /--(accent|surface|border|text|fs|radius)[\w-]*\s*:/);
  assert.match(html, /id="audit-kind-filter"/);
  assert.match(html, /id="audit-q"/);
  assert.match(html, /data-saved-views="audit"/);
});
