// 任务 #443：改派后通知原成员。
// #1019：原基线 server-v47.mjs 与改后 server-auto-reassign-notify.mjs 均已删，
// 被测改现行版 ../server.mjs（#443 通知代码已合并入现行版）；基线逐字节
// diff 检查（原第 12 项）改现行接线检查，行为断言 1-11 不变。
// 新增：buildReassignNotice（通知正文：任务号、改派原因、新成员三要素 +
// “请立即停手，不要再做这件；不用回复”）与 notifyReassign（经 bus_send
// 发通知给原成员；失败只记审计 auto-reassign.notify-failed，不阻断改派）；
// 自动改派（runAutoReassign）与手动改派（POST /api/tasks/:id/reassign）
// 成功后各调一次。只改服务端，不动界面。
// 用法：node tests/test_443.mjs（在 work-443/ 下运行）。
// 抽取改后 buildReassignNotice/notifyReassign 实跑（桩 busCall 与桩审计），
// 不依赖浏览器、服务端与现网中转；另做源码级 diff 检查。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const fixed = readFileSync(join(root, 'console', 'server.mjs'), 'utf8');

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}

// 抽取通知函数：从“// 改派后通知原成员（任务 #443）”起到
// “// 任务 #599”之前（#1019 收窄锚点，现行版其间已插入问询等代码），
// 桩 busCall/appendAudit/CONSOLE_AGENT。
function makeNotifier(fixedSrc) {
  const start = fixedSrc.indexOf('// 改派后通知原成员（任务 #443）：');
  const end = fixedSrc.indexOf('// 任务 #599', start); // #1019：文件头亦有 #599 字样，从起点后找
  if (start < 0 || end < 0 || end <= start) throw new Error('通知函数源码未找到');
  const code = fixedSrc.slice(start, end);
  const fn = new Function('busCall', 'appendAudit', 'CONSOLE_AGENT', 'console',
    code + '\nreturn { buildReassignNotice, notifyReassign };');
  return fn;
}

function makeEnv({ failSend = false } = {}) {
  const env = { calls: [], audits: [], failSend };
  const busCall = async (tool, args) => {
    env.calls.push({ tool, args });
    if (failSend && tool === 'bus_send') throw new Error('fake bus down');
    return { ok: true };
  };
  const appendAudit = (action, target, detail, actor) => {
    env.audits.push({ action, target, detail, actor });
  };
  const api = makeNotifier(fixed)(busCall, appendAudit, 'console', console);
  return { ...env, ...api };
}

const REASON = '任务 #501 领取后超 30 分钟无完成';

// 1. 正文含任务号。
{
  const env = makeEnv();
  const body = env.buildReassignNotice({ taskId: 501, reason: REASON, to: 'worker-02', from: 'worker-01' });
  check('1 正文含任务号 #501', body.includes('#501'), body);
}
// 2. 正文含改派原因原文。
{
  const env = makeEnv();
  const body = env.buildReassignNotice({ taskId: 501, reason: REASON, to: 'worker-02', from: 'worker-01' });
  check('2 正文含改派原因原文', body.includes(REASON), body);
}
// 3. 正文含新成员。
{
  const env = makeEnv();
  const body = env.buildReassignNotice({ taskId: 501, reason: REASON, to: 'worker-02', from: 'worker-01' });
  check('3 正文含新成员 worker-02', body.includes('worker-02'), body);
}
// 4. 正文含停手句。
{
  const env = makeEnv();
  const body = env.buildReassignNotice({ taskId: 501, reason: REASON, to: 'worker-02', from: 'worker-01' });
  check('4 正文含“请立即停手，不要再做这件；不用回复”',
    body.includes('请立即停手，不要再做这件；不用回复'), body);
}
// 5. 通知成功：调 bus_send，agent=console、to=原成员、body=正文；返回 ok，不记审计。
{
  const env = makeEnv();
  const r = await env.notifyReassign({ taskId: 501, reason: REASON, to: 'worker-02', from: 'worker-01' });
  const c = env.calls.find((x) => x.tool === 'bus_send');
  check('5 通知成功：bus_send 一次、agent=console、to=原成员、body=正文、返回 ok、无审计',
    r.ok === true && env.calls.length === 1 && c && c.args.agent === 'console'
    && c.args.to === 'worker-01' && c.args.body === env.buildReassignNotice({ taskId: 501, reason: REASON, to: 'worker-02', from: 'worker-01' })
    && env.audits.length === 0, JSON.stringify({ r, calls: env.calls, audits: env.audits }));
}
// 6. 通知失败：返回 ok:false、记一条 auto-reassign.notify-failed 审计、不抛错。
{
  const env = makeEnv({ failSend: true });
  let threw = null, r = null;
  try { r = await env.notifyReassign({ taskId: 501, reason: REASON, to: 'worker-02', from: 'worker-01' }); }
  catch (e) { threw = e; }
  const a = env.audits.find((x) => x.action === 'auto-reassign.notify-failed');
  check('6 通知失败：不抛错、返回 ok:false、记一条 notify-failed 审计（target 任务号、detail 含原成员）',
    threw === null && r && r.ok === false && !!a && a.target === 'task:501'
    && a.detail.includes('worker-01') && env.audits.length === 1,
    JSON.stringify({ threw: String(threw), r, audits: env.audits }));
}
// 7. 通知失败的审计写明改派本身不受影响。
{
  const env = makeEnv({ failSend: true });
  await env.notifyReassign({ taskId: 501, reason: REASON, to: 'worker-02', from: 'worker-01' });
  const a = env.audits.find((x) => x.action === 'auto-reassign.notify-failed');
  check('7 失败审计写明“改派本身不受影响”', !!a && a.detail.includes('改派本身不受影响'), a ? a.detail : '');
}
// 8. 原成员与新成员相同时不发通知。
{
  const env = makeEnv();
  const r = await env.notifyReassign({ taskId: 501, reason: REASON, to: 'worker-01', from: 'worker-01' });
  check('8 原成员=新成员：不调 bus_send、返回 skipped same-member',
    r.ok === true && r.skipped === 'same-member' && env.calls.length === 0 && env.audits.length === 0,
    JSON.stringify({ r, calls: env.calls }));
}
// 9. 原成员为空时不发通知。
{
  const env = makeEnv();
  const r = await env.notifyReassign({ taskId: 501, reason: REASON, to: 'worker-02', from: '' });
  check('9 原成员为空：不调 bus_send、返回 skipped no-from',
    r.ok === true && r.skipped === 'no-from' && env.calls.length === 0, JSON.stringify(r));
}
// 10. 原成员为 console 服务号时不发通知。
{
  const env = makeEnv();
  const r = await env.notifyReassign({ taskId: 501, reason: REASON, to: 'worker-02', from: 'console' });
  check('10 原成员为 console：不调 bus_send、返回 skipped console-agent',
    r.ok === true && r.skipped === 'console-agent' && env.calls.length === 0, JSON.stringify(r));
}
// 11. 两处调用点：自动改派与手动改派成功后都调 notifyReassign。
{
  const autoSite = fixed.includes('await notifyReassign({ taskId: t.id, from: from || t.assignee, to: target, reason });');
  const manualSite = fixed.includes('await notifyReassign({ taskId: id, from: t.claimedBy || t.assignee, to: agent, reason });');
  // #1019：现行版 bus_send 另有问询/放行等合法调用点，只数通知块内。
  const blockStart = fixed.indexOf('// 改派后通知原成员（任务 #443）：');
  const blockEnd = fixed.indexOf('// 任务 #599', blockStart);
  const sendSites = fixed.slice(blockStart, blockEnd).split('busCall("bus_send"').length - 1;
  check('11 自动与手动改派各调一次 notifyReassign；通知块内 bus_send 只调一次',
    autoSite && manualSite && sendSites === 1, `auto=${autoSite} manual=${manualSite} busCall("bus_send")出现=${sendSites}`);
}
// 12. 现行接线检查（#1019：基线已删，原剥离逐字节 diff 改此）：顶栏/自动/
// 手动三处 #443 注释与失败审计口径在现行 server.mjs 中齐全。
{
  const checks12 = [
    fixed.includes('// 任务 #443：改派后通知原成员（见 buildReassignNotice 与 notifyReassign）'),
    fixed.includes('// 任务 #443：成功改派后通知原成员（见 buildReassignNotice 与 notifyReassign）'),
    fixed.includes('appendAudit("auto-reassign.notify-failed"'),
    fixed.includes('改派本身不受影响'),
    (fixed.match(/await notifyReassign\(/g) || []).length === 2,
  ];
  check('12 现行接线：#443 注释/notify-failed 审计齐全，notifyReassign 调用点恰 2 处',
    checks12.every(Boolean), JSON.stringify(checks12));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
