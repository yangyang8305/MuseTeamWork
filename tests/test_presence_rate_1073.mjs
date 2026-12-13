// Task #1073: overview member-area presence rate (count + pct + bar).
// Default path console/console.html; CONSOLE_HTML can point at the v158
// baseline, which must FAIL (no presence-rate display at all).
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
test('member panel carries presence-rate text and bar elements', () => {
  assert.match(html, /class="presence-rate" id="presence-rate">在岗率 —</);
  assert.match(html, /class="presence-bar" aria-hidden="true"><i id="presence-bar-fill" style="width:0%">/);
  assert.match(html, /presence-head"><h2 class="panel-title">成员状态<\/h2>/);
});
test('rate counts present members with the existing a.present judgement', () => {
  assert.match(html, /const presenceTotal = state\.agents\.length;/);
  assert.match(html, /const presenceOnline = state\.agents\.filter\(a => a\.present\)\.length;/);
  // KPI judgement unchanged (same口径, not redefined)
  assert.match(html, /const online = state\.agents\.filter\(a => a\.present\)\.length;/);
});
test('percentage is online/total*100 shown via fmtPct (one decimal)', () => {
  assert.match(html, /const presencePct = presenceTotal \? presenceOnline \/ presenceTotal \* 100 : null;/);
  assert.match(html, /fmtPct\(presencePct\)/);
  assert.match(html, /const fmtPct = n => \{[\s\S]*?toFixed\(1\)/);
});
test('rate text shows online/total alongside the percentage', () => {
  assert.match(html, /在岗率 <strong>\$\{fmtNum\(presenceOnline\)\}\/\$\{fmtNum\(presenceTotal\)\} · \$\{fmtPct\(presencePct\)\}<\/strong>/);
});
test('empty member list shows dash and zero-width bar without error', () => {
  assert.match(html, /: '在岗率 —';/);
  assert.match(html, /\$\('presence-bar-fill'\)\.style\.width = \(presencePct == null \? 0 : presencePct\) \+ '%';/);
});
test('bar fill width follows the same percentage value', () => {
  assert.match(html, /presencePct == null \? 0 : presencePct/);
  assert.doesNotMatch(html, /presence-bar-fill'\)\.style\.width = '\d/);
});
test('bar colours use existing accent / border-soft tokens, no new hex', () => {
  assert.match(rule('.presence-bar'), /background:var\(--border-soft\)/);
  assert.match(rule('.presence-bar>i'), /background:var\(--accent\)/);
  for (const sel of ['.presence-bar', '.presence-bar>i', '.presence-rate', '.presence-rate strong']) {
    assert.doesNotMatch(rule(sel), /#[0-9a-fA-F]{3,8}\b/, sel + ' no new colour value');
  }
});
test('rate text tier is restrained: fs-sub, text-2, tabular numerals', () => {
  const r = rule('.presence-rate');
  assert.match(r, /font-size:var\(--fs-sub\)/);
  assert.match(r, /color:var\(--text-2\)/);
  assert.match(r, /font-variant-numeric:tabular-nums/);
  assert.match(r, /white-space:nowrap/);
});
