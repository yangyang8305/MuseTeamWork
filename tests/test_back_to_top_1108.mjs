import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v167.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1108 长页页内锚点与回到顶部');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';
const cssOnly = block.replace(/\/\*[\s\S]*?\*\//g, '');

test('button + anchors container exist once, initially hidden', () => {
  assert.equal((html.match(/id="back-to-top"/g) || []).length, 1);
  assert.equal((html.match(/id="back-to-top-btn"/g) || []).length, 1);
  assert.match(html, /<div class="back-to-top" id="back-to-top" aria-hidden="true">/);
  assert.match(html, /aria-label="回到顶部">↑ 顶部<\/button>/);
  assert.match(html, /id="back-to-top-anchors" aria-label="本页分节"/);
});

test('show threshold: long page >1.5 screens and scrolled past 240px, hides near top', () => {
  assert.match(html, /const BTT_LONG_PAGE_RATIO = 1\.5;/);
  assert.match(html, /const BTT_SHOW_AFTER_PX = 240;/);
  assert.match(html, /sc\.scrollHeight > sc\.clientHeight \* BTT_LONG_PAGE_RATIO/);
  assert.match(html, /const on = longPage && sc\.scrollTop > BTT_SHOW_AFTER_PX;/);
  assert.match(html, /sc\.addEventListener\('scroll', updateBackToTop, \{ passive: true \}\)/);
});

test('click back-to-top scrolls .content to 0, smooth unless reduced-motion', () => {
  assert.match(html, /s\.scrollTo\(\{ top: 0, behavior: bttScrollBehavior\(\) \}\)/);
  assert.match(html, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
  assert.match(html, /return bttReducedMotion\(\) \? 'auto' : 'smooth';/);
});

test('reduced-motion cancels transition and offset in CSS too', () => {
  assert.match(block, /@media \(prefers-reduced-motion:reduce\)\{\s*\.back-to-top,\.back-to-top\.is-on\{transition:none;transform:none\}\s*\}/);
});

test('fixed out-of-flow, pointer-events only when visible, layer below overlays, clear of refresh hint', () => {
  assert.match(block, /\.back-to-top\{position:fixed;right:16px;bottom:56px;z-index:30;/);
  assert.match(block, /\.back-to-top\{[^}]*opacity:0;visibility:hidden;[^}]*pointer-events:none;/);
  assert.match(block, /\.back-to-top\.is-on\{opacity:1;visibility:visible;transform:none;pointer-events:auto;/);
  // refresh hint stays at bottom:16px, so the two never overlap
  assert.match(html, /\.refresh-hint\{position:fixed;right:16px;bottom:16px;z-index:30;/);
});

test('only existing color tokens, motion token reused, no new color values', () => {
  assert.match(block, /background:var\(--surface-1\);color:var\(--text-2\);border:1px solid var\(--border\)/);
  assert.match(block, /transition:opacity var\(--motion-overlay\) var\(--motion-overlay-ease\)/);
  assert.doesNotMatch(cssOnly, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
});

test('390 width: container capped to viewport, chips single-line ellipsis', () => {
  assert.match(block, /max-width:calc\(100vw - 32px\)/);
  assert.match(block, /\.back-to-top__chip,\.back-to-top__btn\{[^}]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%\}/);
});

test('anchors built only from existing section titles, unique ids, >=2 sections', () => {
  assert.match(html, /page\.querySelectorAll\('\.panel-title'\)/);
  assert.match(html, /if \(titles\.length < 2\) return;/);
  assert.match(html, /if \(!t\.id\) t\.id = 'sec-' \+ pane \+ '-' \+ i;/);
  assert.match(html, /chip\.dataset\.target = t\.id;/);
  assert.match(html, /document\.getElementById\(chip\.dataset\.target\)/);
  // rebuilt per tab so ids/targets always belong to the active page
  assert.match(html, /buildSectionAnchors\(\); updateBackToTop\(\);/);
});

test('anchor click scrolls section into view inside .content with offset', () => {
  assert.match(html, /const top = sc\.scrollTop \+ el\.getBoundingClientRect\(\)\.top - sc\.getBoundingClientRect\(\)\.top - 12;/);
  assert.match(html, /sc\.scrollTo\(\{ top: Math\.max\(0, top\), behavior: bttScrollBehavior\(\) \}\)/);
});
