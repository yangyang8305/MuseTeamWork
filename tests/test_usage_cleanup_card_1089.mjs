import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console', 'console.html');
const html = readFileSync(page, 'utf8');

test('cleanup card has top-dirs container', () => {
  assert.match(html, /id="ws-clean-top"/);
  assert.match(html, /占用最大的顶层目录（点一行选为清理目录）/);
});

test('renderWsCleanTop exists and is called from renderWsUsage', () => {
  assert.match(html, /function renderWsCleanTop\(\)/);
  const usage = html.slice(html.indexOf('function renderWsUsage()'),
    html.indexOf('async function loadWsUsage()'));
  assert.match(usage, /renderWsCleanTop\(\);/);
});

test('top dirs come from existing wsUsageData, sorted desc, capped at 5', () => {
  const fn = html.slice(html.indexOf('function renderWsCleanTop()'),
    html.indexOf('function renderWsCleanDir()'));
  assert.match(fn, /wsUsageData/);
  assert.match(fn, /sort\(\(a, b\) => \(Number\(b\.bytes\) \|\| 0\) - \(Number\(a\.bytes\) \|\| 0\)\)\.slice\(0, 5\)/);
  assert.doesNotMatch(fn, /apiFetch|fetch\(/);
});

test('rows show bytes, file count and share percent with bar', () => {
  const fn = html.slice(html.indexOf('function renderWsCleanTop()'),
    html.indexOf('function renderWsCleanDir()'));
  assert.match(fn, /fmtBytes\(bytes\)/);
  assert.match(fn, /fmtNum\(x\.files\)/);
  assert.match(fn, /pct\.toFixed\(1\)/);
  assert.match(fn, /ws-clean-top__bar/);
});

test('clicking a row reuses existing cleanup select flow', () => {
  const fn = html.slice(html.indexOf('function renderWsCleanTop()'),
    html.indexOf('function renderWsCleanDir()'));
  assert.match(fn, /data-clean-dir="\$\{esc\(x\.name\)\}"/);
  assert.match(fn, /sel\.value = b\.dataset\.cleanDir/);
  assert.match(fn, /dispatchEvent\(new Event\('change'\)\)/);
  assert.doesNotMatch(fn, /\/api\/ws\/cleanup/);
});

test('empty dirs show placeholder, names escaped', () => {
  const fn = html.slice(html.indexOf('function renderWsCleanTop()'),
    html.indexOf('function renderWsCleanDir()'));
  assert.match(fn, /暂无目录数据/);
  assert.match(fn, /esc\(x\.name\)/);
});

test('CSS uses existing tokens only, no new hex colors in new rules', () => {
  const css = html.slice(html.indexOf('.ws-clean-top{'),
    html.indexOf('.ws-clean-top__bar i') + 80);
  assert.match(css, /var\(--border\)/);
  assert.match(css, /var\(--accent\)/);
  assert.match(css, /var\(--surface-2\)/);
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/);
  assert.match(css, /minmax\(0,1fr\)/);
  assert.match(css, /text-overflow:ellipsis/);
});

test('cleanup confirm flow untouched', () => {
  assert.match(html, /id="ws-clean-confirm" disabled/);
  assert.match(html, /只删超 30 天未改的文件，先列清单再删/);
});
