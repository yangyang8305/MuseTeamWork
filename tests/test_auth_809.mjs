// 任务 #809 浏览器端鉴权测试（node 自带测试能力，不依赖外部包）。
// 入库改编（2026-12-10 10:49 轮，#722/#729 惯例）：原名 auth-809.test.mjs，
// 改名 test_auth_809.mjs 以便 tests-stubs 腿（node --test tests/test_*.mjs）
// 计入；默认测仓库根版本化文件 console-v99.html（现网 v99 界面）；
// 仓库根 console.html 是旧夹具，绝不覆盖、绝不作为默认被测文件。
// 运行：node --test tests/test_auth_809.mjs        （测 console-v99.html）
// 基线对照：CONSOLE_HTML=console-v95.html node --test tests/test_auth_809.mjs
// 测试令牌全部运行时随机生成（crypto.randomBytes），绝不写进任何文件；
// 最后一项断言交付文件里无运行期令牌明文残留。
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStubServer } from './stub-server.mjs';
import { createPage } from './harness.mjs';

const WORK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = process.env.CONSOLE_HTML
  ? path.resolve(WORK, process.env.CONSOLE_HTML)
  : path.resolve(WORK, 'console-v99.html');
const VALID_TOKEN = crypto.randomBytes(32).toString('base64url');
const WRONG_TOKEN = crypto.randomBytes(32).toString('base64url');
assert.notEqual(VALID_TOKEN, WRONG_TOKEN);

let stub;
before(async () => { stub = await startStubServer(VALID_TOKEN); });
after(async () => { await stub.close(); });

const WRITE = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' };
const writeOnce = (url) => `(async () => { const r = await apiFetch('${url}', ${JSON.stringify(WRITE)}); return r.status; })()`;

test('静态结构：写调用全部收敛到 apiFetch，密码框与锁定按钮就位', () => {
  const html = fs.readFileSync(HTML, 'utf8');
  assert.ok(!html.includes('fetch('), '仍有未收敛的 fetch( 调用');
  assert.equal((html.match(/apiFetch\(/g) || []).length, 65, 'apiFetch( 应为 65 处（64 调用 + 1 定义）');
  assert.ok(html.includes('type="password"'), '缺密码式输入框');
  assert.ok(html.includes('autocomplete="off"'), '输入框缺 autocomplete="off"');
  assert.ok(html.includes('id="auth-lock-btn"'), '缺顶栏锁定按钮');
  assert.ok(html.includes('id="auth-modal"'), '缺令牌输入框 modal');
  assert.ok(html.includes('X-Console-Token'), '缺 X-Console-Token 头');
  assert.ok(!html.includes('sessionStorage'), '不得引入 sessionStorage（默认只放内存）');
  assert.ok(!html.includes('token='), '不得把令牌放进 URL 查询串');
});

test('输入一次令牌后连续完成评审→放行→改派→上传，全流程无二次输入', async () => {
  const page = createPage(HTML, stub.base, { promptQueue: [VALID_TOKEN] });
  page.overrideRefreshers();
  page.setValue('reviewer', 'tester');
  const mark = stub.requests.length;

  await page.evalAsync(`(async () => { await decide(101, 'approved'); })()`);
  assert.ok(!page.alerts.some((a) => a.includes('评审提交失败')), '评审不应失败：' + page.alerts.join('|'));

  await page.evalAsync(`(async () => { await releaseGate(101); })()`);
  assert.ok(!page.alerts.some((a) => a.includes('放行失败')), '放行不应失败：' + page.alerts.join('|'));

  page.setState({ agents: [{ name: 'worker-01', dispatchPaused: false }] });
  page.setValue('reassign-target', 'worker-01');
  page.setValue('reassign-reason', '测试改派');
  await page.evalAsync(`(async () => { await submitReassign(101); })()`);
  assert.equal(page.el('drawer-title').textContent, '改派成功');

  page.setFiles('ws-file', [{ name: 'hello.txt', size: 5, __text: 'hello' }]);
  await page.evalAsync(`(async () => { await uploadWsFile(); })()`);
  assert.ok(page.el('ws-upload-msg').textContent.startsWith('已上传'), '上传提示异常：' + page.el('ws-upload-msg').textContent);

  assert.equal(page.promptCount, 1, '全流程只应弹一次输入框');
  const writes = stub.requests.slice(mark).filter((r) => r.method === 'POST');
  assert.deepEqual(writes.map((r) => r.path), ['/api/review', '/api/gate/101/release', '/api/tasks/101/reassign', '/api/ws/upload']);
  assert.ok(writes.every((r) => r.tokenOk), '四次写请求都应带正确令牌');
  assert.equal(page.el('auth-lock-btn').textContent, '已认证 · 锁定');
});

test('连续 3 次错误令牌后自动清除并回未认证态', async () => {
  const page = createPage(HTML, stub.base, { promptQueue: [WRONG_TOKEN, WRONG_TOKEN] });
  const mark = stub.requests.length;
  // 第 1 次写调用：错令牌 401（第 1 次）→ 重输错令牌重试又 401（第 2 次）
  assert.equal(await page.evalAsync(writeOnce('/api/review')), 401);
  // 第 2 次写调用：错令牌 401（第 3 次）→ 达阈值，自动清除并提示
  assert.equal(await page.evalAsync(writeOnce('/api/review')), 401);
  assert.equal(await page.evalAsync('__consoleToken'), null, '3 次失败后内存令牌应被清除');
  assert.equal(await page.evalAsync('isAuthed()'), false);
  assert.equal(page.el('auth-lock-btn').textContent, '未认证');
  assert.ok(page.alerts.some((a) => a.includes('连续失败 3 次')), '应提示连续失败 3 次');
  assert.equal(page.promptCount, 2, '应弹 2 次输入框（第 1 次写操作的首次输入与 401 后重输；第 2 次写操作直接用内存中的错令牌，不再弹框）');
  assert.equal(stub.requests.slice(mark).filter((r) => r.method === 'POST').length, 3, '三次错误令牌应各发一次写请求');
  // 清除后下一次写操作重新弹输入框
  page.pushPromptAnswer(VALID_TOKEN);
  assert.equal(await page.evalAsync(writeOnce('/api/review')), 200);
  assert.equal(page.promptCount, 3);
});

test('关闭标签页重开后须重新输入令牌（新页面上下文无令牌）', async () => {
  const pageA = createPage(HTML, stub.base, { promptQueue: [VALID_TOKEN] });
  assert.equal(await pageA.evalAsync(writeOnce('/api/review')), 200);
  assert.equal(pageA.promptCount, 1);
  assert.equal(await pageA.evalAsync('isAuthed()'), true);
  // 模拟关闭标签页重开：全新页面上下文
  const pageB = createPage(HTML, stub.base, { promptQueue: [VALID_TOKEN] });
  assert.equal(await pageB.evalAsync('isAuthed()'), false, '新页面上下文不应带有旧令牌');
  assert.equal(await pageB.evalAsync(writeOnce('/api/review')), 200);
  assert.equal(pageB.promptCount, 1, '重开后必须重新输入一次令牌');
});

test('未输入令牌时写按钮先弹输入框，不静默失败', async () => {
  const page = createPage(HTML, stub.base, { promptQueue: [VALID_TOKEN] });
  page.overrideRefreshers();
  page.setValue('reviewer', 'tester');
  const mark = stub.requests.length;
  await page.evalAsync(`(async () => { await decide(102, 'approved'); })()`);
  assert.equal(page.promptCount, 1, '写操作前应先弹输入框');
  const w = stub.requests.slice(mark).filter((r) => r.method === 'POST' && r.path === '/api/review');
  assert.equal(w.length, 1, '输入令牌后应发出一次写请求');
  assert.ok(w[0].tokenOk);
  assert.ok(page.promptTimes[0] <= w[0].at, '输入框应先于写请求出现');
  assert.ok(!page.alerts.some((a) => a.includes('评审提交失败')));
  // 取消输入：不发请求，且有可见提示（不静默失败）
  const page2 = createPage(HTML, stub.base, { promptQueue: [null] });
  page2.overrideRefreshers();
  page2.setValue('reviewer', 'tester');
  const mark2 = stub.requests.length;
  await page2.evalAsync(`(async () => { await decide(103, 'approved'); })()`);
  assert.equal(stub.requests.length, mark2, '取消输入后不得发出写请求');
  assert.ok(page2.alerts.some((a) => a.includes('未输入令牌')), '取消后应有可见提示：' + page2.alerts.join('|'));
});

test('401 时弹输入框重输、不报错中断', async () => {
  const page = createPage(HTML, stub.base, { promptQueue: [WRONG_TOKEN, VALID_TOKEN] });
  const mark = stub.requests.length;
  const st = await page.evalAsync(`(async () => { const r = await apiFetch('/api/review', ${JSON.stringify(WRITE)}); return { status: r.status, ok: r.ok }; })()`);
  assert.equal(st.status, 200, '重输正确令牌后重试应成功');
  assert.equal(st.ok, true);
  assert.equal(page.promptCount, 2, '应弹两次输入框（首次 + 401 后重输）');
  const pair = stub.requests.slice(mark).filter((r) => r.method === 'POST' && r.path === '/api/review');
  assert.equal(pair.length, 2, '应发两次请求（错令牌 401 + 新令牌重试）');
  assert.equal(pair[0].tokenOk, false);
  assert.equal(pair[1].tokenOk, true);
  assert.equal(await page.evalAsync('__consoleToken'), VALID_TOKEN, '重试成功后内存中应为新令牌');
  // 失败计数已清零：下一次写操作不再弹框
  const st2 = await page.evalAsync(writeOnce('/api/gate/5/release'));
  assert.equal(st2, 200);
  assert.equal(page.promptCount, 2);
});

test('锁定按钮一键清除并回未认证态', async () => {
  const page = createPage(HTML, stub.base, { promptQueue: [VALID_TOKEN, VALID_TOKEN] });
  assert.equal(await page.evalAsync(writeOnce('/api/review')), 200);
  assert.equal(page.el('auth-lock-btn').textContent, '已认证 · 锁定');
  page.el('auth-lock-btn').onclick();
  assert.equal(await page.evalAsync('isAuthed()'), false, '锁定后应回未认证态');
  assert.equal(await page.evalAsync('__consoleToken'), null);
  assert.equal(page.el('auth-lock-btn').textContent, '未认证');
  assert.ok(page.alerts.some((a) => a.includes('已锁定')));
  assert.equal(await page.evalAsync(writeOnce('/api/review')), 200);
  assert.equal(page.promptCount, 2, '锁定后下一次写操作应重新弹输入框');
});

test('读接口不加鉴权头、不走鉴权', async () => {
  const page = createPage(HTML, stub.base, { promptQueue: [] });
  const mark = stub.requests.length;
  const st = await page.evalAsync(`(async () => { const r = await apiFetch('/api/state'); return r.status; })()`);
  assert.equal(st, 200);
  assert.equal(page.promptCount, 0, '读接口不得弹输入框');
  assert.equal(stub.requests[mark].tokenPresent, false, '读接口不得带令牌头');
  // 已认证后读接口同样不加头
  page.pushPromptAnswer(VALID_TOKEN);
  assert.equal(await page.evalAsync(writeOnce('/api/review')), 200);
  const mark2 = stub.requests.length;
  await page.evalAsync(`(async () => { const r = await apiFetch('/api/tasks'); return r.status; })()`);
  assert.equal(stub.requests[mark2].tokenPresent, false, '已认证后读接口仍不得带令牌头');
  assert.equal(page.promptCount, 1, '读接口不得触发输入框');
});

test('交付文件无令牌明文残留（运行期随机令牌）', () => {
  const files = [path.resolve(WORK, 'console.html')];
  for (const f of fs.readdirSync(path.resolve(WORK, 'tests'))) {
    if (f.endsWith('.mjs')) files.push(path.resolve(WORK, 'tests', f));
  }
  for (const f of files) {
    const content = fs.readFileSync(f, 'utf8');
    assert.ok(!content.includes(VALID_TOKEN), f + ' 含有运行期正确令牌明文');
    assert.ok(!content.includes(WRONG_TOKEN), f + ' 含有运行期错误令牌明文');
  }
});
