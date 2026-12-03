// 任务 #445：评审去重预检失败不再静默写重复留言。
// 基线 server-v48.mjs -> 改后 server-review-precheck-fix.mjs。
// 修法（只动服务端评审去重相关处）：写回前预检 fetchTaskForReview 传
// { precheck: true }；预检读回失败（返回 null 或抛错）时重试一次（短暂等
// 待 500 毫秒后）；仍失败时记一条 console.error 可见日志（任务号＋
// pre-check failed，dedup 未验证）再继续写回，不静默吞掉；写回抛错后的
// 读回确认调用不传 precheck，保持旧行为（失败即返回 null，不重试、不记日志）。
// 用法：node tests/test_445.mjs（在 work-445/ 下运行）。
// 抽取改后 hasReviewVerdict/fetchTaskForReview/applyReview 实跑（桩 busCall、
// 桩 console.error、桩本地读写与审计），不依赖浏览器、服务端与现网中转；
// 另做源码级 diff 检查。夹具说明见 tests/test_445-fixture.md。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const base = readFileSync(join(root, 'server-v48.mjs'), 'utf8');
const fixed = readFileSync(join(root, 'server-review-precheck-fix.mjs'), 'utf8');

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}

// 抽取评审去重三函数（hasReviewVerdict、fetchTaskForReview、applyReview，
// 各自按起止锚点切片后拼接），桩 busCall/console/readData/readReviews/
// writeReviews/appendAudit/CONSOLE_AGENT。
function makeReviewApi(fixedSrc) {
  const slice = (startMark, endMark, label) => {
    const start = fixedSrc.indexOf(startMark);
    const end = fixedSrc.indexOf(endMark, start);
    if (start < 0 || end < 0 || end <= start) throw new Error(`评审去重函数源码未找到：${label}`);
    return fixedSrc.slice(start, end);
  };
  const code = [
    slice('function hasReviewVerdict', 'async function fetchTaskForReview', 'hasReviewVerdict'),
    slice('// 任务 #445：预检读回失败不再静默', '// 任务模板：GET/POST/DELETE /api/templates', 'fetchTaskForReview'),
    slice('// 任务 #436：批量评审服务端', 'const server = http.createServer', 'applyReview'),
  ].join('\n');
  const fn = new Function('busCall', 'console', 'readData', 'readReviews', 'writeReviews', 'appendAudit', 'CONSOLE_AGENT',
    code + '\nreturn { hasReviewVerdict, fetchTaskForReview, applyReview };');
  return fn;
}

const TASK_ID = 442;
const VERDICT_TASK = { id: TASK_ID, status: 'done', comments: [{ by: 'console', body: '评审：过审\n总管 2026-12-03T06:56:10.924Z' }] };
const CLEAN_TASK = { id: TASK_ID, status: 'done', comments: [] };

// 夹具：bus_list_tasks 按脚本依次返回/抛错；bus_comment_task 记录调用、可设抛错。
function makeEnv({ listScript, commentThrows = false } = {}) {
  const env = {
    listCalls: 0, commentCalls: [], errors: [], audits: [],
    reviews: {},
    listQueue: [...(listScript || [{ tasks: [CLEAN_TASK] }])],
  };
  const busCall = async (tool, args) => {
    if (tool === 'bus_list_tasks') {
      env.listCalls++;
      const next = env.listQueue.shift();
      if (next instanceof Error) throw next;
      return next !== undefined ? next : { tasks: [CLEAN_TASK] };
    }
    if (tool === 'bus_comment_task') {
      env.commentCalls.push({ tool, args });
      if (commentThrows) throw new Error('fake bus write failed');
      return { ok: true };
    }
    throw new Error(`unexpected busCall: ${tool}`);
  };
  const fakeConsole = { error: (...a) => { env.errors.push(a.join(' ')); }, log: () => {} };
  const readData = () => ({ tasks: [{ id: TASK_ID, status: 'done' }] });
  const readReviews = () => env.reviews;
  const writeReviews = (r) => { env.reviews = r; };
  const appendAudit = (action, target, detail, actor) => { env.audits.push({ action, target, detail, actor }); };
  const api = makeReviewApi(fixed)(busCall, fakeConsole, readData, readReviews, writeReviews, appendAudit, 'console');
  return Object.assign(env, api);
}
const precheckErrors = (env) => env.errors.filter((e) => e.includes('pre-check failed'));

// 1. 预检失败一次（抛错）、第二次找到已有 verdict：去重命中，不写回。
{
  const env = makeEnv({ listScript: [new Error('fake bus down'), { tasks: [VERDICT_TASK] }] });
  const r = await env.applyReview(TASK_ID, 'approved', '总管', '');
  check('1 预检抛错一次、第二次找到 verdict：deduped=true、bus_comment_task 0 次、bus_list_tasks 2 次、无 pre-check 日志',
    r.ok === true && r.deduped === true && env.commentCalls.length === 0
    && env.listCalls === 2 && precheckErrors(env).length === 0,
    JSON.stringify({ r, commentCalls: env.commentCalls.length, listCalls: env.listCalls, errors: env.errors }));
}
// 2. 预检两次都抛错：仍写回一次，并记一条可见 error 日志。
{
  const env = makeEnv({ listScript: [new Error('fake bus down'), new Error('fake bus down')] });
  const r = await env.applyReview(TASK_ID, 'approved', '总管', '');
  const logs = precheckErrors(env);
  check('2 预检两次都抛错：写回 1 次、deduped=false、error 日志恰 1 条且含任务号/pre-check failed/dedup 未验证',
    r.ok === true && r.deduped === false && env.commentCalls.length === 1 && env.listCalls === 2
    && logs.length === 1 && logs[0].includes('442') && logs[0].includes('pre-check failed') && logs[0].includes('dedup 未验证'),
    JSON.stringify({ r, commentCalls: env.commentCalls.length, listCalls: env.listCalls, errors: env.errors }));
}
// 3. 预检直接找到 verdict：不写回，只查一次，无日志。
{
  const env = makeEnv({ listScript: [{ tasks: [VERDICT_TASK] }] });
  const r = await env.applyReview(TASK_ID, 'approved', '总管', '');
  check('3 预检直接找到 verdict：deduped=true、bus_comment_task 0 次、bus_list_tasks 1 次、无 pre-check 日志',
    r.ok === true && r.deduped === true && env.commentCalls.length === 0
    && env.listCalls === 1 && precheckErrors(env).length === 0,
    JSON.stringify({ r, listCalls: env.listCalls, errors: env.errors }));
}
// 4. 正常路径（预检无 verdict）：写回一次，deduped=false，无日志。
{
  const env = makeEnv({ listScript: [{ tasks: [CLEAN_TASK] }] });
  const r = await env.applyReview(TASK_ID, 'approved', '总管', '');
  check('4 正常路径：写回 1 次、deduped=false、bus_list_tasks 1 次、无 pre-check 日志',
    r.ok === true && r.deduped === false && env.commentCalls.length === 1
    && env.listCalls === 1 && precheckErrors(env).length === 0,
    JSON.stringify({ r, commentCalls: env.commentCalls.length, listCalls: env.listCalls, errors: env.errors }));
}
// 5. 预检两次都返回 null（任务不在中转列表）：写回一次，记一条日志。
{
  const env = makeEnv({ listScript: [{ tasks: [] }, { tasks: [] }] });
  const r = await env.applyReview(TASK_ID, 'approved', '总管', '');
  const logs = precheckErrors(env);
  check('5 预检两次都返回 null：写回 1 次、error 日志恰 1 条且含任务号/pre-check failed/dedup 未验证',
    r.ok === true && r.deduped === false && env.commentCalls.length === 1 && env.listCalls === 2
    && logs.length === 1 && logs[0].includes('442') && logs[0].includes('dedup 未验证'),
    JSON.stringify({ r, commentCalls: env.commentCalls.length, listCalls: env.listCalls, errors: env.errors }));
}
// 6. 写回抛错、确认读回找到 verdict：去重命中（确认逻辑不变）。
{
  const env = makeEnv({ listScript: [{ tasks: [CLEAN_TASK] }, { tasks: [VERDICT_TASK] }], commentThrows: true });
  const r = await env.applyReview(TASK_ID, 'approved', '总管', '');
  check('6 写回抛错、确认读回找到 verdict：deduped=true、ok=true、确认路径 bus_list_tasks 只多调 1 次',
    r.ok === true && r.deduped === true && env.commentCalls.length === 1 && env.listCalls === 2
    && precheckErrors(env).length === 0,
    JSON.stringify({ r, commentCalls: env.commentCalls.length, listCalls: env.listCalls, errors: env.errors }));
}
// 7. 写回抛错、确认读回也抛错：回 review write-back failed；确认路径不重试、不记 pre-check 日志。
{
  const env = makeEnv({ listScript: [{ tasks: [CLEAN_TASK] }, new Error('fake bus down')], commentThrows: true });
  const r = await env.applyReview(TASK_ID, 'approved', '总管', '');
  check('7 写回抛错、确认读回也抛错：error=review write-back failed、bus_list_tasks 共 2 次（确认不重试）、无 pre-check 日志',
    r.ok === false && r.error === 'review write-back failed' && env.commentCalls.length === 1
    && env.listCalls === 2 && precheckErrors(env).length === 0,
    JSON.stringify({ r, commentCalls: env.commentCalls.length, listCalls: env.listCalls, errors: env.errors }));
}
// 8. 预检重试有短暂等待：失败一次再成功，总耗时不低于 400 毫秒。
{
  const env = makeEnv({ listScript: [new Error('fake bus down'), { tasks: [VERDICT_TASK] }] });
  const t0 = Date.now();
  const r = await env.applyReview(TASK_ID, 'approved', '总管', '');
  const spent = Date.now() - t0;
  check('8 预检重试短暂等待：失败一次再成功耗时 >= 400ms、deduped=true',
    r.ok === true && r.deduped === true && spent >= 400,
    `spent=${spent}ms r=${JSON.stringify(r)}`);
}
// 9. 预检第一次返回空列表、第二次找到任务：返回任务本身（不判失败）。
{
  const env = makeEnv({ listScript: [{ tasks: [] }, { tasks: [VERDICT_TASK] }] });
  const r = await env.applyReview(TASK_ID, 'approved', '总管', '');
  check('9 预检第一次空列表、第二次找到 verdict：deduped=true、bus_comment_task 0 次、bus_list_tasks 2 次',
    r.ok === true && r.deduped === true && env.commentCalls.length === 0 && env.listCalls === 2,
    JSON.stringify({ r, commentCalls: env.commentCalls.length, listCalls: env.listCalls }));
}
// 10. diff 只动去重预检相关处：剥离 #445 新增/改动块后与基线逐字节相同。
{
  const OLD_FETCH = [
    'async function fetchTaskForReview(id) {',
    '  try {',
    '    const res = await busCall("bus_list_tasks", { agent: CONSOLE_AGENT });',
    '    const tasks = Array.isArray(res && res.tasks) ? res.tasks : [];',
    '    return tasks.find((x) => Number(x.id) === Number(id)) || null;',
    '  } catch {',
    '    return null; // 读回失败不阻塞评审：调用方按旧流程继续（写回/502）',
    '  }',
    '}',
  ].join('\n');
  const NEW_FETCH = [
    '// 任务 #445：预检读回失败不再静默——写回前预检（applyReview 调 fetchTaskForReview',
    '// 时传 { precheck: true }）读回失败（返回 null 或抛错）时重试一次（短暂等待',
    '// 500 毫秒后）；仍失败时记一条 console.error 可见日志（任务号＋pre-check',
    '// failed，dedup 未验证）再继续写回，不静默吞掉。写回抛错后的读回确认调用',
    '// 不传 precheck，保持旧行为（失败即返回 null，不重试、不记日志）。',
    'async function fetchTaskForReview(id, opts) {',
    '  const precheck = !!(opts && opts.precheck);',
    '  const attempts = precheck ? 2 : 1;',
    '  for (let attempt = 0; attempt < attempts; attempt++) {',
    '    if (attempt > 0) await new Promise((r) => setTimeout(r, 500));',
    '    let found = null;',
    '    try {',
    '      const res = await busCall("bus_list_tasks", { agent: CONSOLE_AGENT });',
    '      const tasks = Array.isArray(res && res.tasks) ? res.tasks : [];',
    '      found = tasks.find((x) => Number(x.id) === Number(id)) || null;',
    '    } catch {',
    '      found = null; // 读回抛错：预检路径重试一次；确认路径直接返回 null',
    '    }',
    '    if (found) return found;',
    '    if (!precheck) return null;',
    '  }',
    '  console.error(`review pre-check failed: task:${Number(id)} pre-check failed, dedup 未验证`);',
    '  return null;',
    '}',
  ].join('\n');
  const OLD_PRE = '  const pre = await fetchTaskForReview(numId);';
  const NEW_PRE = [
    '  // 任务 #445：预检读回失败重试一次、仍失败记可见日志再继续写回',
    '  // （见 fetchTaskForReview 的 precheck 分支）。',
    '  const pre = await fetchTaskForReview(numId, { precheck: true });',
  ].join('\n');
  function strip445(src) {
    const mustReplace = (s, from, to, label) => {
      if (!s.includes(from)) throw new Error(`剥离锚点缺失：${label}`);
      return s.replace(from, to);
    };
    let s = src;
    s = mustReplace(s, NEW_FETCH, OLD_FETCH, '新 fetchTaskForReview');
    s = mustReplace(s, NEW_PRE, OLD_PRE, '新预检调用点');
    return s;
  }
  let stripped = null, stripErr = null;
  try { stripped = strip445(fixed); } catch (e) { stripErr = e; }
  check('10 剥离 #445 新增/改动块后与基线逐字节相同（diff 只动去重预检相关处）',
    stripErr === null && stripped === base,
    stripErr ? String(stripErr) : `剥离后 ${stripped.length} 字节 vs 基线 ${base.length} 字节`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
