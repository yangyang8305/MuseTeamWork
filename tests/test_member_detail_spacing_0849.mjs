// Task #1065: member-detail four-card spacing unified with site cards.
// Default path console/console.html; CONSOLE_HTML can point at baseline
// v156, which must FAIL (no card tokens, detail gap/padding off-token).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = process.env.CONSOLE_HTML ||
  path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(htmlPath, 'utf8');
function lastRule(sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ms = [...html.matchAll(new RegExp('(?<![\\w>#.-])' + esc + '\\{([^}]*)\\}', 'g'))];
  assert.ok(ms.length, sel + ' present');
  return ms[ms.length - 1][1];
}
test('card spacing tokens defined once with site values', () => {
  assert.match(html, /--card-gap:20px; --card-pad:20px; --card-title-gap:16px;/);
});
test('site page grid and panel use the same tokens (values unchanged)', () => {
  assert.match(html, /\.page-grid\{gap:var\(--card-gap\)\}/);
  assert.match(html, /\.panel\{[^}]*padding:var\(--card-pad\)/);
  assert.match(html, /\.panel-title\{[^}]*margin:0 0 var\(--card-title-gap\)/);
});
test('detail grid gap equals site card gap, columns cannot overflow', () => {
  const r = [...html.matchAll(/(?<![\w>#.-])\.detail-grid\{([^}]*)\}/g)]
    .map(m => m[1]).filter(r => r.includes('gap:')).pop() || '';
  assert.match(r, /gap:var\(--card-gap\)/);
  assert.match(r, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
test('detail card padding and radius equal site panel', () => {
  const r = lastRule('.detail-block');
  assert.match(r, /padding:var\(--card-pad\)/);
  assert.match(r, /border-radius:var\(--radius-card\)/);
  assert.match(r, /min-width:0/);
});
test('detail card title bottom gap equals panel title gap', () => {
  assert.match(lastRule('.detail-block .sub-title'),
    /margin:0 0 var\(--card-title-gap\)/);
});
test('account card outside grid keeps same gap to the grid', () => {
  assert.match(lastRule('#member-detail>.detail-block'),
    /margin-bottom:var\(--card-gap\)/);
});
test('narrow screens collapse detail grid to one column', () => {
  assert.match(html,
    /@media \(max-width:1199px\)\{\.detail-grid\{grid-template-columns:minmax\(0,1fr\)\}\}/);
});
test('four named cards still rendered as detail blocks', () => {
  for (const t of ['浏览器试点', '进行中的任务', '最近消息', '用量历史曲线'])
    assert.ok(html.includes(t), t);
  assert.ok((html.match(/class="detail-block/g) || []).length >= 4);
});
