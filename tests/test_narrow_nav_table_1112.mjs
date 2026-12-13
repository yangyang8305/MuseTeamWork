import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v168.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1112 390 窄屏导航折叠与表格列收敛');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';

test('narrow rules scoped to max-width:767px only (desktop untouched)', () => {
  assert.ok(start >= 0, '#1112 css block exists');
  assert.match(block, /@media \(max-width:767px\)\{/);
  assert.doesNotMatch(block, /min-width:(1000|1600|2560|3840)px/);
});

test('nav fade: right only at start, both edges mid-scroll, left only at end', () => {
  assert.match(block, /\.nav-list\.is-scrollable\.is-at-start:not\(\.is-at-end\)\{[^}]*mask-image:linear-gradient\(to right,#000 calc\(100% - 28px\),transparent\)/);
  assert.match(block, /\.nav-list\.is-scrollable:not\(\.is-at-start\):not\(\.is-at-end\)\{[^}]*linear-gradient\(to right,transparent,#000 28px,#000 calc\(100% - 28px\),transparent\)/);
  assert.match(block, /\.nav-list\.is-scrollable:not\(\.is-at-start\)\.is-at-end\{[^}]*linear-gradient\(to right,transparent,#000 28px\)/);
});

test('updateNavHint maintains is-at-start from scrollLeft', () => {
  assert.match(html, /nl\.classList\.toggle\('is-at-start', !over \|\| nl\.scrollLeft <= 1\);/);
  assert.match(html, /nl\.classList\.toggle\('is-at-end', over && nl\.scrollLeft \+ nl\.clientWidth >= nl\.scrollWidth - 1\);/);
});

test('active nav item auto-scrolled centered, narrow only, reduced-motion aware', () => {
  assert.match(html, /function scrollActiveNavIntoView\(\)\{/);
  assert.match(html, /if \(nl\.scrollWidth <= nl\.clientWidth \+ 1\) return;/);
  assert.match(html, /nl\.querySelector\('\.nav-item\.is-active'\)/);
  assert.match(html, /- \(nl\.clientWidth - item\.getBoundingClientRect\(\)\.width\) \/ 2;/);
  assert.match(html, /behavior: reduced \? 'auto' : 'smooth'/);
  // called on tab switch, init and resize
  assert.ok((html.match(/scrollActiveNavIntoView\(\)/g) || []).length >= 4);
});

test('main data tables converge: fixed layout width 100%, no horizontal scroll container', () => {
  assert.match(block, /\.table-scroll\{overflow-x:hidden;max-width:100%\}/);
  assert.match(block, /table\.data-table:not\(\.data-table--usage\)\{width:100%;max-width:100%;table-layout:fixed\}/);
});

test('secondary columns truncate with ellipsis, key columns never wrap', () => {
  assert.match(block, /td\{padding:8px 4px;font-size:11px;max-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap\}/);
  assert.match(block, /td\.num,[^}]*td\.ident,[^}]*td\.nowrap,[^}]*\{white-space:nowrap;text-overflow:clip\}/);
  assert.match(block, /td:first-child,[^{]*th:first-child\{font-weight:600;color:var\(--text-1\)\}/);
});

test('usage ledger existing convergence not overridden; no new color values', () => {
  assert.match(block, /:not\(\.data-table--usage\)/);
  const cssOnly = block.replace(/\/\*[\s\S]*?\*\//g, '').replace(/#000/g, '');
  assert.doesNotMatch(cssOnly, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  assert.match(block, /color:var\(--text-1\)/);
});

test('kv tables also capped to container width on narrow', () => {
  assert.match(block, /table\.kv-table\{width:100%;max-width:100%;table-layout:fixed\}/);
});
