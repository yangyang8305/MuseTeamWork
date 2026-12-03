// 任务 #443：改派后通知原成员。
// 基线 server-v47.mjs -> 改后 server-auto-reassign-notify.mjs。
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
const base = readFileSync(join(root, 'server-v47.mjs'), 'utf8');
const fixed = readFileSync(join(root, 'server-auto-reassign-notify.mjs'), 'utf8');

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}

// 抽取通知函数：从“// 改派后通知原成员（任务 #443）”起到
// “let autoReassignRunning”之前，桩 busCall/appendAudit/CONSOLE_AGENT。
function makeNotifier(fixedSrc) {
  const start = fixedSrc.indexOf('// 改派后通知原成员（任务 #443）：');
  const end = fixedSrc.indexOf('let autoReassignRunning = false;');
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
  const sendSites = fixed.split('busCall("bus_send"').length - 1;
  check('11 自动与手动改派各调一次 notifyReassign；bus_send 只在 notifyReassign 内调一次',
    autoSite && manualSite && sendSites === 1, `auto=${autoSite} manual=${manualSite} busCall("bus_send")出现=${sendSites}`);
}
// 12. diff 只动改派通知相关处：剥离 #443 新增块后与基线逐字节相同。
{
  function strip443(src) {
    const must = (s, sub, label) => {
      if (!s.includes(sub)) throw new Error(`剥离锚点缺失：${label}`);
      return s.replace(sub, '');
    };
    let s = src;
    s = must(s, `// 任务 #443：改派后通知原成员（见 buildReassignNotice 与 notifyReassign）：\n//   自动改派与手动改派在取消原任务、建出新任务后，经中转 bus_send 给原\n//   assignee 发一条通知消息（不是任务），正文含任务号、改派原因、新成员\n//   三要素，并写明“请立即停手，不要再做这件；不用回复”；通知失败只记\n//   审计 auto-reassign.notify-failed，不影响改派本身。只改服务端。\n`, '顶栏注释');
    s = must(s, `// 任务 #443：成功改派后通知原成员（见 buildReassignNotice 与 notifyReassign），\n// 经 bus_send 发通知消息（不是任务），正文含任务号、改派原因、新成员；\n// 通知失败只记审计 auto-reassign.notify-failed，不阻断改派。\n`, '自动改派注释');
    const bStart = s.indexOf('// 改派后通知原成员（任务 #443）：');
    const bEnd = s.indexOf('let autoReassignRunning = false;');
    if (bStart < 0 || bEnd < 0 || bEnd <= bStart) throw new Error('剥离锚点缺失：通知函数块');
    s = s.slice(0, bStart) + s.slice(bEnd);
    s = must(s, `      // 任务 #443：改派成功后通知原成员停手；通知失败不阻断改派\n      // （notifyReassign 内部消化错误，只记审计与日志）。\n      await notifyReassign({ taskId: t.id, from: from || t.assignee, to: target, reason });\n`, '自动调用点');
    s = must(s, `  // 任务 #443：成功后经 bus_send 通知原成员停手（见 notifyReassign），\n  // 通知失败不影响本次改派结果。\n`, '手动注释');
    s = must(s, `        // 任务 #443：改派成功后通知原成员停手；通知失败不影响本次改派结果\n        // （notifyReassign 内部消化错误，只记审计与日志）。\n        await notifyReassign({ taskId: id, from: t.claimedBy || t.assignee, to: agent, reason });\n`, '手动调用点');
    return s;
  }
  let stripped = null, stripErr = null;
  try { stripped = strip443(fixed); } catch (e) { stripErr = e; }
  check('12 剥离 #443 新增块后与基线逐字节相同（diff 只动改派通知相关处）',
    stripErr === null && stripped === base, stripErr ? String(stripErr) : `剥离后 ${stripped.length} 字节 vs 基线 ${base.length} 字节`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
