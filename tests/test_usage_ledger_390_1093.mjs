import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console', 'console.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1093 台账 390');
const block = start >= 0 ? html.slice(start, html.indexOf('\n}', start) + 2) : '';

test('narrow-screen ledger block exists, scoped to usage table only', () => {
  assert.ok(start >= 0, '#1093 block present');
  assert.match(block, /@media \(max-width:500px\)/);
  for (const line of block.split('\n').filter(l => l.includes('{width') || l.includes('{padding') || l.includes('{font') || l.includes('{white-space')))
    assert.match(line, /data-table--usage/, line);
});

test('five columns reallocated and sum to 100% at 390', () => {
  const widths = [...block.matchAll(/col:nth-child\((\d)\)\{width:(\d+)%!important\}/g)]
    .map(m => [Number(m[1]), Number(m[2])]);
  assert.deepEqual(widths.map(w => w[0]), [1, 2, 3, 4, 5]);
  assert.equal(widths.reduce((a, w) => a + w[1], 0), 100);
  // time (4th) widest, nudge (5th) wide enough for one-line button
  assert.ok(widths[3][1] >= 30 && widths[4][1] >= 16);
});

test('five headers unchanged: member/usage/extra/reset-data/nudge', () => {
  assert.match(html, /<th>成员<\/th><th class="num">本周用量<\/th><th>额外池<\/th><th>重置 \/ 数据时间<\/th><th>催报<\/th>/);
});

test('narrow padding/font tightened, headers and nudge button do not wrap', () => {
  assert.match(block, /th,[^{]*td\{padding:8px 4px\}/);
  assert.match(block, /th\{font-size:11px;letter-spacing:0;[^}]*white-space:nowrap\}/);
  assert.match(block, /td:nth-child\(4\)\{font-size:11px\}/);
  assert.match(block, /\[data-nudge\]\{white-space:nowrap;padding:3px 7px/);
});

test('only existing design tokens, no new color values in new block', () => {
  assert.match(block, /color:var\(--text-2\)/);
  assert.match(block, /border-color:var\(--border\)/);
  assert.doesNotMatch(block.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  for (const m of block.matchAll(/(?:^|[;{])(?:color|background|border-color):([^;}]+)/g))
    assert.match(m[1].trim(), /^var\(--/, m[0]);
});

test('1600 layout not regressed: desktop colgroup and #936 rule intact, overrides narrow-only', () => {
  assert.match(html, /<colgroup><col style="width:20%"><col style="width:18%"><col style="width:22%"><col style="width:26%"><col style="width:14%"><\/colgroup>/);
  assert.match(html, /\.table-scroll table\.data-table\.data-table--usage\{width:100%;table-layout:fixed\}/);
  // every #1093 rule lives inside the max-width:500px media block
  const media = block.slice(block.indexOf('@media'));
  assert.equal((block.match(/col:nth-child/g) || []).length,
               (media.match(/col:nth-child/g) || []).length);
  assert.doesNotMatch(block, /min-width/);
});

test('data interface untouched: renderUsage/nudge flow unchanged', () => {
  assert.match(html, /function renderUsage\(\)/);
  assert.match(html, /data-nudge="\$\{esc\(m\.name\)\}"/);
  assert.match(html, /\/api\/usage\/nudge/);
  assert.doesNotMatch(block, /fetch|apiFetch/);
});
