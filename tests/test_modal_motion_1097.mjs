import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v165.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1097 弹窗/抽屉');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';
const cssOnly = block.replace(/\/\*[\s\S]*?\*\//g, '');

test('single overlay motion token pair in :root, reusing drawer .18s ease', () => {
  assert.equal((html.match(/--motion-overlay:/g) || []).length, 1);
  assert.match(html, /--motion-overlay:\.18s; --motion-overlay-ease:ease;/);
});
test('drawer open/close transition uses token, no literal duration', () => {
  assert.match(html, /\.drawer\{[^}]*transition:transform var\(--motion-overlay\) var\(--motion-overlay-ease\)/);
  assert.doesNotMatch(html, /transition:transform \.18s/);
});
test('backdrop and both modal overlays fade in with same token', () => {
  assert.match(block, /\.backdrop,\.auth-modal,\.cmdk-overlay\{animation:overlay-fade var\(--motion-overlay\) var\(--motion-overlay-ease\)\}/);
});
test('modal boxes/panel enter with same token and keyframes', () => {
  assert.match(block, /\.auth-modal__box,\.cmdk-panel\{animation:overlay-in var\(--motion-overlay\) var\(--motion-overlay-ease\)\}/);
  assert.match(block, /@keyframes overlay-fade\{from\{opacity:0\}to\{opacity:1\}\}/);
  assert.match(block, /@keyframes overlay-in\{from\{opacity:0;transform:translateY\(4px\)\}to\{opacity:1;transform:none\}\}/);
});
test('no scattered duration/easing literals in overlay block', () => {
  assert.doesNotMatch(cssOnly, /\d+(?:\.\d+)?m?s\b|cubic-bezier|ease-in-out|ease-in|ease-out|linear/);
  // every animation/transition in block references the token pair or none
  for (const m of cssOnly.matchAll(/(?:transition|animation):([^;}]+)/g))
    assert.ok(m[1].includes('var(--motion-overlay)') || m[1].trim() === 'none', m[0]);
});
test('prefers-reduced-motion cancels overlay motion, skeleton rule kept', () => {
  assert.match(block, /@media \(prefers-reduced-motion:reduce\)\{\s*\.drawer\{transition:none\}\s*\.backdrop,\.auth-modal,\.cmdk-overlay,\.auth-modal__box,\.cmdk-panel\{animation:none\}\s*\}/);
  assert.match(html, /@media \(prefers-reduced-motion:reduce\)\{\.skel-bar\{animation:none;opacity:\.6\}\}/);
});
test('1600 guard: drawer geometry/z-index and modal sizes unchanged', () => {
  assert.match(html, /\.drawer\{position:fixed;top:0;right:0;bottom:0;width:min\(560px,94vw\)/);
  assert.match(html, /\.auth-modal__box\{[^}]*width:min\(420px,92vw\)\}/);
  assert.match(html, /\.cmdk-panel\{width:min\(560px,92vw\)/);
  assert.doesNotMatch(cssOnly, /width:|height:|padding:|margin:|font-size:|#[0-9a-fA-F]{3,8}\b|rgba?\(/);
});
test('data interface and overlay JS untouched', () => {
  assert.match(html, /function openDrawer\(title, html\)/);
  assert.match(html, /function closeDrawer\(\)/);
  assert.doesNotMatch(block, /fetch|apiFetch/);
});
