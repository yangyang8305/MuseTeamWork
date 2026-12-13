// Task #1069: usage-curve legend / axis type unified with site tokens.
// Default path console/console.html; CONSOLE_HTML can point at the v157
// baseline, which must FAIL (hardcoded 12px legend, 11px canvas axis).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = process.env.CONSOLE_HTML ||
  path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(htmlPath, 'utf8');
function rule(sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ms = [...html.matchAll(new RegExp('(?<![\\w>#.-])' + esc + '\\{([^}]*)\\}', 'g'))];
  assert.ok(ms.length, sel + ' present');
  return ms[ms.length - 1][1];
}
test('site type tokens exist for legend and note tiers', () => {
  assert.match(html, /--fs-sub:13px; --fs-note:12px;/);
});
test('legend uses fs-note token and secondary text colour', () => {
  const r = rule('.usage-chart-legend');
  assert.match(r, /font-size:var\(--fs-note\)/);
  assert.match(r, /color:var\(--text-2\)/);
  assert.doesNotMatch(r, /font-size:12px/);
});
test('legend wraps without overflow and keeps tabular numerals', () => {
  const r = rule('.usage-chart-legend');
  assert.match(r, /flex-wrap:wrap/);
  assert.match(r, /font-variant-numeric:tabular-nums/);
  assert.match(rule('.usage-chart-legend__item'), /max-width:100%/);
  assert.match(rule('.usage-chart-legend__name'), /overflow-wrap:anywhere/);
});
test('no-data legend members stay dimmed, swatch keeps line colour slot', () => {
  assert.match(rule('.usage-chart-legend__item--nodata'), /opacity:\.55/);
  assert.match(html, /usage-chart-legend__swatch" style="background:\$\{colors\[n\]\}"/);
  assert.match(html, /lineColors\[n\]/);
});
test('chart note / axis-title tier uses fs-sub and secondary colour', () => {
  const r = rule('.usage-chart-note');
  assert.match(r, /font-size:var\(--fs-sub\)/);
  assert.match(r, /color:var\(--text-2\)/);
});
test('both usage page and member detail notes carry the note class', () => {
  assert.match(html, /class="text-dim usage-chart-note" id="usage-chart-note"/);
  assert.match(html, /class="text-dim usage-chart-note" id="member-usage-chart-note"/);
  assert.match(html, /class="text-dim usage-chart-note" style="margin-bottom:8px">本周用量/);
});
test('canvas axis ticks read fs-note, font and text-3 tokens', () => {
  assert.match(html, /getPropertyValue\('--fs-note'\)/);
  assert.match(html, /getPropertyValue\('--font'\)/);
  assert.match(html, /getPropertyValue\('--text-3'\)/);
  assert.match(html, /ctx\.font = axisFontSize \+ ' ' \+ axisFontFamily/);
  assert.doesNotMatch(html, /ctx\.font = '11px/);
});
test('canvas grid and tick colours come from tokens, x labels not clipped', () => {
  assert.match(html, /getPropertyValue\('--border-soft'\)/);
  assert.doesNotMatch(html, /ctx\.fillStyle = '#5f6d7e'/);
  assert.doesNotMatch(html, /ctx\.strokeStyle = '#dbe1e9'/);
  assert.match(html, /W - padR - 76/);
  assert.match(html, /const ticks = W < 520 \? 3 : 5;/);
});
