import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// 缺省被测路径（#958）：优先仓库 ../console/console.html 现行版，无
// console/ 时回落同级交付布局 ../console.html；argv 覆盖保留。
// 依据：#949 缺省路径守卫——仓库根裸名 console.html 是旧副本会遮蔽
// 现行版（tests-stubs 本件 8 红与守卫 1 红同源），仿 #949 既有写法。
const consoleHtmlPath = path.join(here, '..', 'console', 'console.html');
const siblingHtmlPath = path.join(here, '..', 'console.html');
const target = process.argv[2] ? path.resolve(process.argv[2])
  : (fs.existsSync(consoleHtmlPath) ? consoleHtmlPath : siblingHtmlPath);
const html = fs.readFileSync(target, 'utf8');

function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(`${escaped}\\{([^}]*)\\}`));
  return match ? match[1] : '';
}

test('file-size column is right aligned', () => {
  assert.match(rule('.file-row .file-size'), /text-align:right/);
});

test('file-size uses tabular numbers and a fixed 196px column', () => {
  const css = rule('.file-row .file-size');
  assert.match(css, /font-variant-numeric:tabular-nums/);
  assert.match(css, /flex:0 0 196px/);
  assert.match(css, /min-width:196px/);
  assert.match(css, /white-space:nowrap/);
  assert.match(css, /flex-shrink:0/);
});

test('file name flexes, shrinks and truncates on one line', () => {
  const css = rule('.file-row .file-name');
  assert.match(css, /flex:1 1 auto/);
  assert.match(css, /min-width:0/);
  assert.match(css, /overflow:hidden/);
  assert.match(css, /text-overflow:ellipsis/);
  assert.match(css, /white-space:nowrap/);
});

test('renderWs file row carries file-name class and full-name title', () => {
  assert.ok(html.includes('<span class="file-name" title="${esc(f.name)}">📄 ${esc(f.name)}</span>'));
});

test('renderWsSearch file row carries file-name class and full-path title', () => {
  assert.ok(html.includes('<span class="file-name" title="${esc(rel)}">📄 ${hl(rel, wsSearchQ)}</span>'));
});

test('project filesHtml row carries file-name class and full-path title', () => {
  assert.ok(html.includes('<span class="file-name project-file-name" title="${esc(f.path)}">📄 ${esc(f.path)}</span>'));
});

test('720px media rule keeps narrow-screen meta from overflowing', () => {
  const media = html.match(/@media \(max-width:720px\)\{\s*\/\* #948[\s\S]*?\n\}/);
  assert.ok(media, 'missing #948 narrow-screen media block');
  assert.match(media[0], /\.ws-layout>\*\{min-width:0\}/);
  assert.match(media[0], /\.file-row\{flex-wrap:wrap;row-gap:2px;min-width:0;max-width:100%;clear:both\}/);
  assert.match(media[0], /\.file-row \.file-name\{order:1;flex-basis:calc\(100% - 64px\)\}/);
  assert.match(media[0], /\.file-row \.file-size\{order:4;flex:1 1 100%;min-width:0\}/);
});

test('version button and new-upload tag are retained without shrinking', () => {
  assert.ok(html.includes('data-versions="${esc(rel)}"'));
  assert.ok(html.includes('>版本</button>'));
  assert.match(rule('.file-row .btn'), /white-space:nowrap/);
  assert.match(rule('.file-row .btn'), /flex-shrink:0/);
  assert.match(rule('.file-row .new-tag'), /flex-shrink:0/);
});

// 补强（#1596 审计）：容器与窄屏顺序的负面边界。
test('file-row container is a centered flex row with gap', () => {
  const css = rule('.file-row');
  assert.match(css, /display:flex/);
  assert.match(css, /align-items:center/);
  assert.match(css, /gap:8px/);
});

test('file-size pushes right with auto margin and themed color, no hex', () => {
  const css = rule('.file-row .file-size');
  assert.match(css, /margin-left:auto/);
  assert.match(css, /color:var\(--text-3\)/);
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}/);
});

test('720px media keeps name/tag/button/size order 1-2-3-4', () => {
  const media = html.match(/@media \(max-width:720px\)\{\s*\/\* #948[\s\S]*?\n\}/);
  assert.ok(media, 'missing #948 narrow-screen media block');
  assert.match(media[0], /\.file-row \.new-tag\{order:2\}/);
  assert.match(media[0], /\.file-row \.btn\{order:3\}/);
});
