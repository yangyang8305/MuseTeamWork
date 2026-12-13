// Task #1081: output-library video cards get a bottom-right badge
// (human-readable size, plus m:ss duration only when the data has one).
// Default path console/console.html; CONSOLE_HTML can point at the v160
// baseline, which must FAIL (no badge CSS/helper/wrapper at all).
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
// Evaluate the real fmtBytes + outputVideoBadge from the page source.
function badgeFn() {
  const fmt = html.slice(html.indexOf('const fmtNum'),
                         html.indexOf('let curDir'));
  const start = html.indexOf('function outputVideoBadge(f){');
  assert.ok(start >= 0, 'outputVideoBadge present');
  const fn = html.slice(start, html.indexOf('\n}\n', start) + 3);
  return new Function(fmt + fn + '; return outputVideoBadge;')();
}
const badgeText = f => badgeFn()(f).replace(/<[^>]+>/g, '');

test('badge sits at the bottom-right of a relative media wrapper', () => {
  assert.match(rule('.output-card__media'), /position:relative/);
  const b = rule('.output-card__badge');
  assert.match(b, /position:absolute/);
  assert.match(b, /right:8px/);
  assert.match(b, /bottom:56px/);
});

test('badge colours use existing tokens only, no new hex value', () => {
  const b = rule('.output-card__badge');
  assert.match(b, /background:var\(--surface-1\)/);
  assert.match(b, /color:var\(--text-1\)/);
  assert.match(b, /border:1px solid var\(--border\)/);
  assert.doesNotMatch(b, /#[0-9a-fA-F]{3,8}\b/);
  assert.doesNotMatch(rule('.output-card__media'), /#[0-9a-fA-F]{3,8}\b/);
});

test('390px: badge cannot overflow and does not block video controls', () => {
  const b = rule('.output-card__badge');
  assert.match(b, /max-width:calc\(100% - 16px\)/);
  assert.match(b, /white-space:nowrap/);
  assert.match(b, /overflow:hidden/);
  assert.match(b, /text-overflow:ellipsis/);
  assert.match(b, /pointer-events:none/);
  assert.match(rule('.output-grid'),
    /grid-template-columns:repeat\(auto-fill,minmax\(min\(220px,100%\),1fr\)\)/);
  assert.match(rule('.output-card'), /overflow:hidden/);
});

test('only the video branch wraps media + badge; image branch untouched', () => {
  assert.match(html,
    /f\.kind === 'video'\) return `<div class="output-card"[^`]*<div class="output-card__media"><video src="\$\{url\}" controls preload="metadata"><\/video>\$\{outputVideoBadge\(f\)\}<\/div>\$\{cap\}<\/div>`/);
  const imgLine = html.split('\n').find(l => l.includes("f.kind === 'image'"));
  assert.ok(imgLine && !imgLine.includes('output-card__badge') &&
            !imgLine.includes('output-card__media'));
});

test('size only: human-readable via fmtBytes, no invented duration', () => {
  assert.equal(badgeText({ size: 1258291 }), '1.2 MB');
  assert.equal(badgeText({ size: 512 }), '512 B');
  assert.equal(badgeText({ size: 2048 }), '2.0 KB');
  assert.doesNotMatch(badgeText({ size: 1258291 }), /\d+:\d{2}/);
});

test('duration field adds m:ss (duration / durationSec / durationSeconds)', () => {
  assert.equal(badgeText({ size: 1258291, duration: 83 }), '1.2 MB · 1:23');
  assert.equal(badgeText({ size: 2048, durationSec: 5 }), '2.0 KB · 0:05');
  assert.equal(badgeText({ size: 2048, durationSeconds: 600 }), '2.0 KB · 10:00');
  assert.equal(badgeText({ duration: 61.6 }), '1:02');
});

test('invalid or missing fields fabricate nothing; empty means no badge', () => {
  assert.equal(badgeText({ size: 2048, duration: 'x' }), '2.0 KB');
  assert.equal(badgeText({ size: 2048, duration: -3 }), '2.0 KB');
  assert.equal(badgeText({ size: -1, duration: 83 }), '1:23');
  assert.equal(badgeFn()({}), '');
  assert.equal(badgeFn()({ size: null, duration: null }), '');
});

test('filename caption stays below the media area, controls retained', () => {
  const line = html.split('\n').find(l => l.includes("f.kind === 'video'"));
  assert.ok(line.indexOf('output-card__media') < line.indexOf('${cap}'));
  assert.match(line, /<video[^>]*controls preload="metadata"/);
  assert.match(rule('.output-card__cap'), /overflow-wrap:anywhere/);
  // video cards still skip click-to-preview (controls stay usable)
  assert.match(html, /if \(el\.querySelector\('video'\)\) return;/);
});
