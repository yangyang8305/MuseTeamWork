// Task #1052: console write token remembered by the browser (localStorage).
// Spec-driven: store on entry, read back on load, manual clear via lock,
// wrong token (401 only, #1202 F-16) cleared + re-prompt once, no retry loop;
// business 403 keeps the token, no prompt, no retry (#1227 spec update).
// Run: node --test tests/test_console_token_localstorage_1052.mjs
// CONSOLE_HTML env can point at another build (e.g. the v152 baseline,
// which must FAIL these new-behaviour cases).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const _cands = [path.join(here, '..', 'console', 'console.html'), path.join(here, '..', 'console.html')];
const htmlPath = process.env.CONSOLE_HTML || _cands.find((p) => fs.existsSync(p)) || _cands[0];
const html = fs.readFileSync(htmlPath, 'utf8');

const KEY = 'fleet-console-write-token'; // key chosen for #1052, named in report

function authBlock() {
  const m = html.match(/\/\* __AUTH809_BEGIN__ \*\/([\s\S]*?)\/\* __AUTH809_END__ \*\//);
  assert.ok(m, 'auth block markers present');
  return m[1];
}

function makeEl() {
  return {
    style: {}, value: '', textContent: '', title: '', onclick: null,
    focus() {}, addEventListener() {},
  };
}

// Fresh page context. `stored` seeds localStorage before the auth script runs
// (simulating a reload with a remembered token). `fetchPlan` is a list of
// statuses the stubbed server returns in order.
function loadPage({ stored = null, fetchPlan = [200] } = {}) {
  const store = new Map();
  if (stored !== null) store.set(KEY, stored);
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
  };
  const els = {};
  for (const id of ['auth-lock-btn', 'auth-modal', 'auth-token-input',
                    'auth-modal-msg', 'auth-token-ok', 'auth-token-cancel']) {
    els[id] = makeEl();
  }
  els['auth-modal'].style.display = 'none';
  const calls = [];
  const alerts = [];
  let planIdx = 0;
  const fetchStub = async (url, options = {}) => {
    const headers = new Headers(options.headers || {});
    calls.push({ url: String(url), method: options.method || 'GET',
                 token: headers.get('X-Console-Token') });
    const status = fetchPlan[Math.min(planIdx++, fetchPlan.length - 1)];
    return new Response(JSON.stringify({ ok: status < 300 }), { status });
  };
  const sandbox = {
    console, setTimeout, clearTimeout, Headers, Response,
    localStorage, fetch: fetchStub,
    document: { getElementById: id => els[id] || null },
    alert: msg => alerts.push(String(msg)),
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(authBlock() + `
    ;globalThis.__api = { apiFetch, ensureToken, lockConsole, isAuthed,
                          getToken: () => __consoleToken };`, sandbox);
  const tick = () => new Promise(r => setTimeout(r, 10));
  return {
    api: sandbox.__api, store, els, calls, alerts, tick,
    modalShown: () => els['auth-modal'].style.display === 'flex',
    async enterToken(value) { // simulate typing into the modal + clicking OK
      await tick();
      assert.equal(this.modalShown(), true, 'token prompt is shown');
      els['auth-token-input'].value = value;
      els['auth-token-ok'].onclick();
      await tick();
    },
    settle: promise => Promise.race([promise,
      new Promise(res => setTimeout(() => res(null), 800))]),
    write: () => sandbox.__api.apiFetch('/api/templates',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  };
}

test('store: first entry is saved to localStorage and used for the write', async () => {
  const p = loadPage({ fetchPlan: [200] });
  assert.equal(p.api.isAuthed(), false);
  const pending = p.write();
  await p.enterToken('tok-first');
  const r = await p.settle(pending);
  assert.ok(r, 'write settles without a second prompt');
  assert.equal(r.status, 200);
  assert.equal(p.store.get(KEY), 'tok-first', 'token persisted under the chosen key');
  assert.equal(p.calls.length, 1);
  assert.equal(p.calls[0].token, 'tok-first');
  assert.equal(p.els['auth-lock-btn'].textContent, '已认证 · 锁定');
});

test('read back: remembered token is loaded on page load, no prompt on write', async () => {
  const p = loadPage({ stored: 'tok-remembered', fetchPlan: [200] });
  assert.equal(p.api.isAuthed(), true, 'authed immediately after load');
  assert.equal(p.els['auth-lock-btn'].textContent, '已认证 · 锁定');
  const r = await p.settle(p.write());
  assert.equal(r && r.status, 200, 'write completes without waiting for a prompt');
  assert.equal(p.modalShown(), false, 'no prompt when token remembered');
  assert.equal(p.calls[0].token, 'tok-remembered');
});

test('manual clear: lock button wipes localStorage, next write prompts again', async () => {
  const p = loadPage({ stored: 'tok-remembered', fetchPlan: [200] });
  p.api.lockConsole();
  assert.equal(p.store.has(KEY), false, 'stored token removed');
  assert.equal(p.api.isAuthed(), false);
  assert.equal(p.els['auth-lock-btn'].textContent, '未认证');
  const pending = p.write();
  await p.enterToken('tok-again');
  const r = await p.settle(pending);
  assert.ok(r, 'write settles without a second prompt');
  assert.equal(r.status, 200);
  assert.equal(p.store.get(KEY), 'tok-again');
});

for (const status of [401]) { // #1227: 403 不再按错令牌处理，见下方负面用例
  test(`wrong token ${status}: stored token cleared, re-prompt, new token retried once and kept`, async () => {
    const p = loadPage({ stored: 'tok-wrong', fetchPlan: [status, 200] });
    const pending = p.write();
    await p.tick();
    assert.equal(p.store.has(KEY), false, 'wrong stored token cleared before re-prompt');
    await p.enterToken('tok-good');
    const r = await p.settle(pending);
  assert.ok(r, 'write settles without a second prompt');
    assert.equal(r.status, 200);
    assert.deepEqual(p.calls.map(c => c.token), ['tok-wrong', 'tok-good']);
    assert.equal(p.store.get(KEY), 'tok-good', 'corrected token remembered');
  });

  test(`wrong token ${status} twice: second wrong token not kept, no retry loop`, async () => {
    const p = loadPage({ stored: 'tok-wrong', fetchPlan: [status, status, 200] });
    const pending = p.write();
    await p.enterToken('tok-still-wrong');
    const r = await p.settle(pending);
  assert.ok(r, 'write settles without a second prompt');
    assert.equal(r.status, status);
    assert.equal(p.calls.length, 2, 'exactly one retry, wrong token not retried');
    assert.equal(p.store.has(KEY), false, 'still-wrong token cleared from storage');
    assert.equal(p.api.isAuthed(), false);
    assert.equal(p.modalShown(), false, 'no prompt loop');
  });
}

// #1227 改断言理由：规格变了。#1202 F-16 起只有 401 是令牌错误（清令牌+弹框
// 重输一次）；业务 403（如 terminal disabled / purge disabled / 跨站拒绝）
// 不清令牌、不弹框、不重试。旧 403 两项按此新规格改写为负面用例，强度不降：
// 令牌必须保留、不得弹框、单次写只发一发请求，后续写仍用同一令牌。
test('business 403: stored token kept, no prompt, no retry, next write reuses token', async () => {
  const p = loadPage({ stored: 'tok-good', fetchPlan: [403, 200] });
  const r = await p.settle(p.write());
  assert.ok(r, 'write settles without a prompt');
  assert.equal(r.status, 403, 'original 403 response returned as-is');
  assert.equal(p.calls.length, 1, 'no retry on 403');
  assert.equal(p.store.get(KEY), 'tok-good', 'token kept in localStorage on 403');
  assert.equal(p.api.isAuthed(), true, 'still authed after 403');
  assert.equal(p.modalShown(), false, 'no prompt on 403');
  const r2 = await p.settle(p.write());
  assert.equal(r2 && r2.status, 200);
  assert.deepEqual(p.calls.map(c => c.token), ['tok-good', 'tok-good'],
    'next write reuses the same kept token');
});

test('business 403 twice: token still kept, one request per write, no prompt loop', async () => {
  const p = loadPage({ stored: 'tok-good', fetchPlan: [403, 403] });
  const r1 = await p.settle(p.write());
  const r2 = await p.settle(p.write());
  assert.equal(r1 && r1.status, 403);
  assert.equal(r2 && r2.status, 403);
  assert.equal(p.calls.length, 2, 'exactly one request per write, no retry loop');
  assert.equal(p.store.get(KEY), 'tok-good', 'token kept after repeated 403');
  assert.equal(p.api.isAuthed(), true);
  assert.equal(p.modalShown(), false, 'no prompt loop');
});

test('cancel on re-prompt after 401: old token stays cleared, original response returned', async () => {
  const p = loadPage({ stored: 'tok-wrong', fetchPlan: [401] });
  const pending = p.write();
  await p.tick();
  assert.equal(p.modalShown(), true);
  p.els['auth-token-cancel'].onclick();
  const r = await p.settle(pending);
  assert.ok(r, 'write settles without a second prompt');
  assert.equal(r.status, 401);
  assert.equal(p.calls.length, 1);
  assert.equal(p.store.has(KEY), false);
});

test('reads stay unauthenticated: GET sends no token header and never prompts', async () => {
  const p = loadPage({ stored: 'tok-remembered', fetchPlan: [200] });
  const r = await p.api.apiFetch('/api/state');
  assert.equal(r.status, 200);
  assert.equal(p.calls[0].token, null);
  assert.equal(p.modalShown(), false);
});

test('copy: hint says the browser remembers the token and lock clears it', () => {
  assert.ok(html.includes('令牌会保存在本浏览器中，刷新页面不用重输；点「已认证 · 锁定」可清除'));
  assert.ok(!html.includes('只保存在当前页面内存中'), 'no stale memory-only copy');
  assert.ok(html.includes('localStorage.getItem(__TOKEN_STORAGE_KEY)'));
  assert.ok(html.includes(`'${KEY}'`));
});
