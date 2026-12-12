// Task #1057 (list item 0649): history curve per-member colours + legend.
// Spec: every member gets one fixed muted colour (worker-01 = accent ink
// blue #3f6188, no saturated rainbow), the legend shows member name +
// colour swatch for ALL members (a member with no samples stays in the
// legend, marked 无数据), colours are stable regardless of who has data
// or ordering, and at 390px the legend wraps instead of overflowing.
// Run: node --test tests/test_history_curve_legend_0649.mjs
// CONSOLE_HTML env can point at the v154 baseline, which must FAIL the
// new-behaviour cases (canvas-drawn legend of data-holders only,
// index-based fallback colours duplicating the accent).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = process.env.CONSOLE_HTML || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(htmlPath, 'utf8');

// Evaluate the chart-colour/legend section with DOM stubs.
function loadChart(state) {
  const start = html.indexOf('const CHART_COLORS');
  const end = html.indexOf('function drawUsageChart');
  assert.ok(start >= 0 && end > start, 'chart colour section present');
  const box = { innerHTML: '' };
  const $ = id => (id === 'usage-chart-legend' ? box : null);
  const esc = s => String(s).replace(/[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const factory = new Function('$', 'esc', 'state', 'window',
    html.slice(start, end) +
    '\nreturn { CHART_COLORS, CHART_FALLBACK,' +
    ' chartColorsFor: typeof chartColorsFor !== "undefined" ? chartColorsFor : null,' +
    ' chartLegendNames: typeof chartLegendNames !== "undefined" ? chartLegendNames : null,' +
    ' renderUsageChartLegend: typeof renderUsageChartLegend !== "undefined" ? renderUsageChartLegend : null };');
  return { ...factory($, esc, state, { addEventListener() {} }), box };
}
const STATE = {
  agents: [{ name: 'chovy' }, { name: 'worker-01' }, { name: 'worker-02' }, { name: 'console' }],
  usage: { members: [{ name: 'chovy' }, { name: 'worker-01' }, { name: 'worker-02' }] },
};
function cssRule(selector) {
  const escRe = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = html.match(new RegExp(escRe + '\\{([^}]*)\\}'));
  assert.ok(m, `CSS rule ${selector} present`);
  return m[1];
}

test('each known member has one fixed colour, all distinct, worker-01 is the accent ink blue', () => {
  const { CHART_COLORS } = loadChart(STATE);
  assert.equal(CHART_COLORS['worker-01'], '#3f6188');
  const known = ['chovy', 'worker-01', 'worker-02'].map(n => CHART_COLORS[n]);
  assert.ok(known.every(Boolean), 'all three known members coloured');
  assert.equal(new Set(known).size, 3, 'known colours mutually distinct');
  for (const c of known) { // muted: no channel is near-saturated primary
    const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 110, `${c} is muted, not rainbow`);
  }
});

test('fallback palette never duplicates a known member colour', () => {
  const { CHART_COLORS, CHART_FALLBACK } = loadChart(STATE);
  for (const c of CHART_FALLBACK)
    assert.ok(!Object.values(CHART_COLORS).includes(c), `fallback ${c} distinct from known colours`);
});

test('colour mapping is stable regardless of missing members or order', () => {
  const { chartColorsFor } = loadChart(STATE);
  assert.ok(chartColorsFor, 'chartColorsFor present');
  const full = chartColorsFor(['chovy', 'worker-01', 'worker-02', 'worker-09']);
  const subset = chartColorsFor(['worker-09', 'worker-01']);
  const reordered = chartColorsFor(['worker-02', 'worker-09', 'chovy', 'worker-01']);
  for (const n of Object.keys(full)) {
    assert.equal(reordered[n], full[n], `${n} colour stable under reorder`);
    if (subset[n]) assert.equal(subset[n], full[n], `${n} colour stable when others have no data`);
  }
  assert.equal(new Set(Object.values(full)).size, 4, 'roster colours all distinct');
});

test('legend roster is complete when one member has no data', () => {
  const { chartLegendNames } = loadChart(STATE);
  assert.ok(chartLegendNames, 'chartLegendNames present');
  const series = { chovy: [{ t: 1, v: 5 }], 'worker-01': [{ t: 1, v: 9 }] }; // worker-02: no samples
  assert.deepEqual(chartLegendNames(series), ['chovy', 'worker-01', 'worker-02']);
  assert.ok(!chartLegendNames(series).includes('console'), 'console service account excluded');
  assert.ok(chartLegendNames({ 'worker-07': [{ t: 1, v: 1 }] }).includes('worker-07'),
    'series-only member joins the legend');
});

test('rendered legend shows name + swatch for every member, no-data member marked', () => {
  const { renderUsageChartLegend, chartColorsFor, box } = loadChart(STATE);
  assert.ok(renderUsageChartLegend, 'renderUsageChartLegend present');
  renderUsageChartLegend({ chovy: [{ t: 1, v: 5 }], 'worker-01': [{ t: 1, v: 9 }] });
  const colors = chartColorsFor(['chovy', 'worker-01', 'worker-02']);
  for (const n of ['chovy', 'worker-01', 'worker-02']) {
    assert.ok(box.innerHTML.includes(n), `legend contains ${n}`);
    assert.ok(box.innerHTML.includes(`background:${colors[n]}`), `legend swatch colour for ${n}`);
  }
  assert.equal((box.innerHTML.match(/usage-chart-legend__item/g) || []).length >= 3, true);
  assert.match(box.innerHTML, /worker-02 · 无数据/, 'no-data member explicitly marked');
  assert.ok(!/chovy · 无数据/.test(box.innerHTML), 'member with data not marked no-data');
});

test('empty data does not throw and legend still lists the roster', () => {
  const { renderUsageChartLegend, box } = loadChart(STATE);
  assert.ok(renderUsageChartLegend, 'renderUsageChartLegend present');
  assert.doesNotThrow(() => renderUsageChartLegend({}));
  assert.doesNotThrow(() => renderUsageChartLegend(null));
  for (const n of ['chovy', 'worker-01', 'worker-02'])
    assert.ok(box.innerHTML.includes(n), `empty-state legend contains ${n}`);
  const bare = loadChart(null); // no state yet (first paint)
  assert.doesNotThrow(() => bare.renderUsageChartLegend({}));
  assert.ok(bare.box.innerHTML.includes('worker-02'), 'roster falls back to known members');
});

test('390px legend wraps instead of overflowing (DOM legend, not canvas)', () => {
  assert.match(html, /id="usage-chart-legend"/, 'legend container in the usage panel');
  assert.match(cssRule('.usage-chart-legend'), /display:flex/);
  assert.match(cssRule('.usage-chart-legend'), /flex-wrap:wrap/, 'legend wraps at narrow width');
  assert.match(cssRule('.usage-chart-legend__item'), /max-width:100%/, 'item cannot exceed container');
  assert.match(cssRule('.usage-chart-legend__name'), /overflow-wrap:anywhere/, 'long names wrap');
  assert.match(cssRule('.usage-chart-legend__swatch'), /flex:none/, 'swatch never squeezed');
  assert.ok(!/fillText\(n, lx/.test(html), 'old canvas-drawn legend (no wrap, overflow) removed');
});
