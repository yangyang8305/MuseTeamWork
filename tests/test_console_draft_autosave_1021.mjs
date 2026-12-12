// #1021 派活与回复草稿自动保存恢复测试。缺省 ../console.html，
// 可传参指定 v146 基线（预期多项失败）。
// 跑法: node tests/test_console_draft_autosave_1021.mjs [path-to-console.html]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || process.env.CONSOLE_HTML || [path.join(here,'..','console','console.html'), path.join(here,'..','console.html')].find(p=>fs.existsSync(p));
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };

const mBlock = html.match(/\/\* draft-autosave-1021:start \*\/([\s\S]*?)\/\* draft-autosave-1021:end \*\//);
check('草稿纯逻辑块存在', !!mBlock);
const api = mBlock ? new Function(mBlock[1] +
  '; return { draftKeyDispatch, draftKeyChannelReply, draftSave, draftLoad, draftClear, draftMarkText, draftRestoreValue };')() : null;

function fakeStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)),
           removeItem: k => m.delete(k), _map: m };
}
const NOW = Date.parse('2026-12-12T12:53:00Z'); // JST 21:53

// 1 存：键含对象标识，值含正文与保存时间
{
  const s = fakeStorage();
  const ok = api && api.draftSave(s, api.draftKeyDispatch(), '派活正文第一行\n第二行  ', NOW);
  const raw = api ? s.getItem(api.draftKeyDispatch()) : null;
  check('派活草稿存入 localStorage（键含 dispatch-form）', !!ok && !!raw && api.draftKeyDispatch().includes('dispatch-form'));
  const v = raw ? JSON.parse(raw) : {};
  check('草稿值含正文与保存时间', v.body === '派活正文第一行\n第二行  ' && v.savedAt === NOW);
}
// 2 恢复逐字
{
  const s = fakeStorage();
  if (api) api.draftSave(s, api.draftKeyChannelReply('general', 7), ' 回复草稿：逐字恢复 ✓ ', NOW);
  const d = api ? api.draftLoad(s, api.draftKeyChannelReply('general', 7)) : null;
  check('频道回复草稿恢复逐字（含首尾空格）', !!d && d.body === ' 回复草稿：逐字恢复 ✓ ' && d.savedAt === NOW);
  check('空输入时恢复值=草稿正文', !!api && api.draftRestoreValue('', d) === ' 回复草稿：逐字恢复 ✓ ');
}
// 3 恢复标记 HH:MM（JST）
check('恢复标记为「草稿恢复于 21:53」', !!api && api.draftMarkText(NOW) === '草稿恢复于 21:53',
  api ? api.draftMarkText(NOW) : 'no api');
// 4 发送后清除、再刷新不复活
{
  const s = fakeStorage();
  if (api) {
    const k = api.draftKeyChannelReply('general', 7);
    api.draftSave(s, k, '要发送的回复', NOW);
    api.draftClear(s, k); // 发送成功路径
    check('发送成功清除后草稿不再恢复', api.draftLoad(s, k) === null && s.getItem(k) === null);
  } else check('发送成功清除后草稿不再恢复', false);
}
// 5 空不存（空/纯空白不存，清空删旧草稿）
{
  const s = fakeStorage();
  let ok1 = true, ok2 = true, cleared = false;
  if (api) {
    const k = api.draftKeyDispatch();
    ok1 = api.draftSave(s, k, '', NOW);
    ok2 = api.draftSave(s, k, '   \n ', NOW);
    api.draftSave(s, k, '旧草稿', NOW);
    api.draftSave(s, k, '', NOW);
    cleared = api.draftLoad(s, k) === null;
  }
  check('空草稿不存', !!api && ok1 === false && ok2 === false);
  check('清空输入删除旧草稿不复活', !!api && cleared);
}
// 6 不同对象互不串
{
  const s = fakeStorage();
  let isolated = false;
  if (api) {
    api.draftSave(s, api.draftKeyDispatch(), '派活草稿', NOW);
    api.draftSave(s, api.draftKeyChannelReply('general', 7), 'general串7草稿', NOW);
    api.draftSave(s, api.draftKeyChannelReply('general', 8), 'general串8草稿', NOW);
    api.draftSave(s, api.draftKeyChannelReply('ops', 7), 'ops串7草稿', NOW);
    isolated =
      api.draftLoad(s, api.draftKeyDispatch()).body === '派活草稿' &&
      api.draftLoad(s, api.draftKeyChannelReply('general', 7)).body === 'general串7草稿' &&
      api.draftLoad(s, api.draftKeyChannelReply('general', 8)).body === 'general串8草稿' &&
      api.draftLoad(s, api.draftKeyChannelReply('ops', 7)).body === 'ops串7草稿' &&
      api.draftKeyChannelReply('general', 7) !== api.draftKeyChannelReply('general', 8);
  }
  check('派活/频道+串号不同对象草稿互不串', isolated);
}
// 7 自动刷新不覆盖正在输入
check('正在输入时恢复不覆盖当前内容',
  !!api && api.draftRestoreValue('正在打字…', { body: '旧草稿', savedAt: NOW }) === null);
// 8 坏数据不报错
{
  const s = fakeStorage();
  if (api) { s.setItem(api.draftKeyDispatch(), '{坏json'); }
  check('坏草稿 JSON 返回 null 不抛错', !!api && api.draftLoad(s, api.draftKeyDispatch()) === null);
}
// 9 接线：标记占位、输入即存、发送成功清除、打开串恢复
check('派活表单旁有草稿恢复标记位', html.includes('id="tpl-draft-mark"'));
check('频道回复旁有草稿恢复标记位', html.includes('id="ch-reply-draft-mark"'));
check('派活正文输入即存并初始化恢复', html.includes('draftBindDispatch();') && html.includes("draftSave(draftStorage(), key, el.value)"));
check('频道回复输入即存（键含频道+串号）', html.includes('draftSave(draftStorage(), key, $(\'ch-reply-body\').value)'));
check('打开串时恢复频道回复草稿', html.includes('draftRestoreChannelReply();'));
check('频道回复发送成功清除草稿', /服务端未确认[\s\S]{0,200}draftClearChannelReply\(\);/.test(html));
check('派活表单发送（新建模板）成功清除草稿', /已新建模板/.test(html) && html.includes('draftClearDispatch();'));

console.log(`draft-autosave-1021: ${pass} pass, ${fail} fail (${target})`);
process.exit(fail ? 1 : 0);
