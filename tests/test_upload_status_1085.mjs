// Task #1085: upload progress + success/failure marking (console v162).
// Default path ../console/console.html; CONSOLE_HTML can point at the
// v161 baseline, which must FAIL (plain text states only, no pill/bar).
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
  const ms = [...html.matchAll(new RegExp('(?:^|\\n)' + esc + '\\{([^}]*)\\}', 'g'))];
  assert.ok(ms.length, sel + ' present');
  return ms[ms.length - 1][1];
}
// Evaluate the real esc + setUploadStatus from the page source.
function statusFn() {
  const escSrc = html.slice(html.indexOf('const esc ='),
                            html.indexOf('\n', html.indexOf('const esc =')));
  const start = html.indexOf('function setUploadStatus(el, state, text, pct){');
  assert.ok(start >= 0, 'setUploadStatus present');
  const fn = html.slice(start, html.indexOf('\n}\n', start) + 3);
  return new Function(escSrc + '\n' + fn + '; return setUploadStatus;')();
}
const fakeEl = () => ({ className: '', dataset: {}, innerHTML: '' });

test('pill colours use existing tokens only, no new hex value', () => {
  assert.match(rule('.upload-status--ok'), /background:var\(--ok-bg\)/);
  assert.match(rule('.upload-status--ok'), /color:var\(--ok-ink\)/);
  assert.match(rule('.upload-status--err'), /background:var\(--bad-bg\)/);
  assert.match(rule('.upload-status--err'), /color:var\(--bad-ink\)/);
  assert.match(rule('.upload-progress__bar'), /background:var\(--accent\)/);
  for (const sel of ['.upload-status', '.upload-status--ok',
                     '.upload-status--err', '.upload-progress',
                     '.upload-progress__bar'])
    assert.doesNotMatch(rule(sel), /#[0-9a-fA-F]{3,8}\b/, sel);
});

test('390px: pill capped, long filename ellipsises, empty pill hidden', () => {
  assert.match(rule('.upload-status'), /max-width:100%/);
  assert.match(rule('.upload-status'), /box-sizing:border-box/);
  const t = rule('.upload-status__text');
  assert.match(t, /white-space:nowrap/);
  assert.match(t, /overflow:hidden/);
  assert.match(t, /text-overflow:ellipsis/);
  assert.match(rule('.upload-status:empty'), /display:none/);
});

test('busy with pct renders a real progressbar at that width', () => {
  const el = fakeEl();
  statusFn()(el, 'busy', '读取中 report-final-v2.pdf 42%', 42);
  assert.equal(el.className, 'upload-status');
  assert.equal(el.dataset.uploadState, 'busy');
  assert.match(el.innerHTML, /role="progressbar"[^>]*aria-valuenow="42"/);
  assert.match(el.innerHTML, /width:42%/);
  assert.match(el.innerHTML, /report-final-v2\.pdf 42%/);
});

test('busy without pct is indeterminate, invents no percentage', () => {
  const el = fakeEl();
  statusFn()(el, 'busy', '上传中 report-final-v2.pdf…', null);
  assert.match(el.innerHTML, /upload-progress--indeterminate/);
  assert.doesNotMatch(el.innerHTML, /aria-valuenow|width:\d+%/);
});

test('ok marking: green pill, check mark and filename, no bar', () => {
  const el = fakeEl();
  statusFn()(el, 'ok', '✓ 已上传 docs/report-final-v2.pdf（1.2 MB）');
  assert.equal(el.className, 'upload-status upload-status--ok');
  assert.equal(el.dataset.uploadState, 'ok');
  assert.match(el.innerHTML, /✓ 已上传 docs\/report-final-v2\.pdf/);
  assert.doesNotMatch(el.innerHTML, /upload-progress/);
});

test('err marking clears a previous ok pill (never fake success)', () => {
  const el = fakeEl();
  const set = statusFn();
  set(el, 'ok', '✓ 已上传 a.txt');
  set(el, 'err', '✕ 上传失败 b.txt：网络错误');
  assert.equal(el.className, 'upload-status upload-status--err');
  assert.doesNotMatch(el.className, /--ok/);
  assert.match(el.innerHTML, /✕ 上传失败 b\.txt/);
  assert.doesNotMatch(el.innerHTML, /✓/);
});

test('filename text is escaped, not injected as HTML', () => {
  const el = fakeEl();
  statusFn()(el, 'ok', '✓ 已上传 <img src=x>.txt');
  assert.doesNotMatch(el.innerHTML, /<img/);
  assert.match(el.innerHTML, /&lt;img/);
});

test('all three upload points wire busy/ok/err; endpoints unchanged', () => {
  for (const frag of [
    "setUploadStatus(msg, 'busy', '上传中 ' + f.name",
    "setUploadStatus(msg, 'ok', '✓ 已上传 ' + name",
    "setUploadStatus(msg, 'err', '✕ 上传失败 ' + f.name",
    "fmMsg('✓ 已上传到 ' + (d.name || rel)",
    "fmMsg('✕ 上传失败 ' + f.name",
    "setUploadStatus(msg, 'ok', '✓ 头像已上传 ' + f.name)",
    "apiFetch('/api/ws/upload'",
    "apiFetch('/api/avatar'",
    'rd.onprogress',
  ]) assert.ok(html.includes(frag), frag);
  // success only after the server confirms (r.ok check precedes ok pill)
  const ws = html.slice(html.indexOf('async function uploadWsFile()'));
  assert.ok(ws.indexOf('if (!r.ok) throw') <
            ws.indexOf("setUploadStatus(msg, 'ok'"));
});
