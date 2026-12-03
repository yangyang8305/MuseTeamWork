// 任务 #451：verify 全量跑法首跑输出保留与漂移清单的测试。
//
// 桩跑法：用临时目录里的桩测试文件（通过 / 真实失败 / 各类版本漂移失败）
// 跑 tests/test_385_integration_system.py 的 --full-run，不碰真中转、不碰现网。
// 桩夹具由本文件在运行时写进临时目录，与测试同批交付，无需另传夹具文件。
// 运行：node --test tests/test_flaky_first_run_log.mjs
// 要求：同一目录下有 test_385_integration_system.py，PATH 里有 python3 与 node。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PY = fileURLToPath(new URL('./test_385_integration_system.py', import.meta.url));

// 桩测试文件：输出固定、无时间戳，首跑输出行数可复现。
const STUBS = {
  'test_stub_pass.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
test('stub passes', () => assert.equal(1, 1));
`,
  'test_stub_real.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
test('real assertion diff', () => assert.equal('alpha', 'beta'));
`,
  'test_stub_drift_sha.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
test('sha drift', () => {
  console.log('live sha256 39d4e449 vs local a270d23f: sha256 mismatch');
  assert.fail('sha256 mismatch');
});
`,
  'test_stub_drift_noroute.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
test('no route drift', () => {
  console.log('server replied {"error":"no route"} for /api/usage/history');
  assert.fail('no route');
});
`,
  'test_stub_drift_missing.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
test('missing baseline drift', () => {
  assert.fail("Cannot find module './server-v30-baseline.mjs'");
});
`,
  'test_stub_drift_favicon.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
test('favicon drift', () => {
  console.log('GET /favicon.ico 404 recorded as log error');
  assert.fail('favicon.ico 404 logged as error');
});
`,
};

function makeSuite(names) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flaky-451-'));
  const suiteDir = path.join(dir, 'suite');
  const logsDir = path.join(dir, 'run-logs');
  fs.mkdirSync(suiteDir);
  for (const name of names) {
    fs.writeFileSync(path.join(suiteDir, name), STUBS[name]);
  }
  return { dir, suiteDir, logsDir };
}

function cleanEnv() {
  // node:test 运行时会给测试进程设 NODE_TEST_CONTEXT，子进程再跑 node --test
  // 会被当成递归调用而直接跳过（不跑文件、退出 0）；去掉后嵌套跑法才能真正执行。
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_TEST_WORKER_ID;
  return env;
}

function runFull(suiteDir, logsDir, extraArgs = []) {
  return spawnSync('python3',
    [PY, '--full-run', suiteDir, '--run-logs-dir', logsDir, ...extraArgs],
    { encoding: 'utf-8', env: cleanEnv() });
}

function readReport(logsDir) {
  return JSON.parse(fs.readFileSync(path.join(logsDir, 'drift-report.json'), 'utf-8'));
}

function listLogs(logsDir) {
  if (!fs.existsSync(logsDir)) return [];
  return fs.readdirSync(logsDir).filter((f) => f.endsWith('.log'));
}

function countNewlines(s) {
  return (s.match(/\n/g) || []).length;
}

function entryFor(report, file) {
  return report.files.find((e) => e.file === file);
}

test('全过套件退出 0，不产生首跑日志，报告里该文件为 pass', () => {
  const { suiteDir, logsDir } = makeSuite(['test_stub_pass.mjs']);
  const r = runFull(suiteDir, logsDir);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(listLogs(logsDir), []);
  const report = readReport(logsDir);
  assert.equal(entryFor(report, 'test_stub_pass.mjs').status, 'pass');
});

test('真实失败：首跑日志文件出现，文件名符合 <层名>-<UTC时间戳>.log', () => {
  const { suiteDir, logsDir } = makeSuite(['test_stub_real.mjs']);
  const r = runFull(suiteDir, logsDir);
  assert.equal(r.status, 1);
  const logs = listLogs(logsDir);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /^test_stub_real-\d{8}T\d{6}Z\.log$/);
});

test('真实失败：首跑日志行数与首跑输出行数一致', () => {
  const { suiteDir, logsDir } = makeSuite(['test_stub_real.mjs']);
  const r = runFull(suiteDir, logsDir);
  assert.equal(r.status, 1);
  const logPath = path.join(logsDir, listLogs(logsDir)[0]);
  // 独立再跑一次同一桩文件（即首跑），行数应与落盘日志一致。
  const first = spawnSync('node', ['--test', path.join(suiteDir, 'test_stub_real.mjs')],
    { encoding: 'utf-8', env: cleanEnv() });
  const expected = countNewlines(first.stdout) + countNewlines(first.stderr);
  const actual = countNewlines(fs.readFileSync(logPath, 'utf-8'));
  assert.equal(actual, expected, `日志 ${actual} 行，首跑 ${expected} 行`);
});

test('真实失败：首跑日志原样含断言 diff（不截断）', () => {
  const { suiteDir, logsDir } = makeSuite(['test_stub_real.mjs']);
  const r = runFull(suiteDir, logsDir);
  assert.equal(r.status, 1);
  const log = fs.readFileSync(path.join(logsDir, listLogs(logsDir)[0]), 'utf-8');
  assert.match(log, /Expected values to be strictly equal/);
  assert.match(log, /'alpha'/);
  assert.match(log, /'beta'/);
});

test('漂移 sha：报告标 drift，规则 sha-mismatch', () => {
  const { suiteDir, logsDir } = makeSuite(['test_stub_drift_sha.mjs']);
  const r = runFull(suiteDir, logsDir);
  assert.equal(r.status, 1);
  const entry = entryFor(readReport(logsDir), 'test_stub_drift_sha.mjs');
  assert.equal(entry.status, 'fail');
  assert.equal(entry.verdict, 'drift');
  assert.equal(entry.rule, 'sha-mismatch');
});

test('漂移 no-route：报告标 drift，规则 no-route', () => {
  const { suiteDir, logsDir } = makeSuite(['test_stub_drift_noroute.mjs']);
  const r = runFull(suiteDir, logsDir);
  assert.equal(r.status, 1);
  const entry = entryFor(readReport(logsDir), 'test_stub_drift_noroute.mjs');
  assert.equal(entry.verdict, 'drift');
  assert.equal(entry.rule, 'no-route');
});

test('漂移缺失基线：报告标 drift，规则 missing-baseline', () => {
  const { suiteDir, logsDir } = makeSuite(['test_stub_drift_missing.mjs']);
  const r = runFull(suiteDir, logsDir);
  assert.equal(r.status, 1);
  const entry = entryFor(readReport(logsDir), 'test_stub_drift_missing.mjs');
  assert.equal(entry.verdict, 'drift');
  assert.equal(entry.rule, 'missing-baseline');
});

test('漂移 favicon：报告标 drift，规则 favicon-404', () => {
  const { suiteDir, logsDir } = makeSuite(['test_stub_drift_favicon.mjs']);
  const r = runFull(suiteDir, logsDir);
  assert.equal(r.status, 1);
  const entry = entryFor(readReport(logsDir), 'test_stub_drift_favicon.mjs');
  assert.equal(entry.verdict, 'drift');
  assert.equal(entry.rule, 'favicon-404');
});

test('漂移清单写进判定规则（含 id/pattern/description，含 sha-mismatch）', () => {
  const { suiteDir, logsDir } = makeSuite(['test_stub_drift_sha.mjs', 'test_stub_real.mjs']);
  const r = runFull(suiteDir, logsDir);
  assert.equal(r.status, 1);
  const report = readReport(logsDir);
  assert.ok(Array.isArray(report.rules) && report.rules.length > 0);
  for (const rule of report.rules) {
    assert.ok(rule.id && rule.pattern && rule.description, JSON.stringify(rule));
  }
  assert.ok(report.rules.some((rule) => rule.id === 'sha-mismatch'));
});

test('--test-concurrency=1：混合套件串行跑，逐文件定性正确', () => {
  const { suiteDir, logsDir } = makeSuite(
    ['test_stub_pass.mjs', 'test_stub_real.mjs', 'test_stub_drift_sha.mjs']);
  const r = runFull(suiteDir, logsDir, ['--test-concurrency=1']);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  const report = readReport(logsDir);
  assert.equal(entryFor(report, 'test_stub_pass.mjs').verdict, 'n/a');
  assert.equal(entryFor(report, 'test_stub_real.mjs').verdict, 'real');
  assert.equal(entryFor(report, 'test_stub_real.mjs').rule, null);
  assert.equal(entryFor(report, 'test_stub_drift_sha.mjs').verdict, 'drift');
  assert.equal(entryFor(report, 'test_stub_drift_sha.mjs').rule, 'sha-mismatch');
  // 通过的文件不产生日志，失败的两个文件各产生一份。
  assert.equal(listLogs(logsDir).length, 2);
});
