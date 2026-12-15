// #957 任务详情一键复制引用测试。缺省 ../console/console.html，可传参指定基线（预期至少 3 项失败）。
// 跑法: node tests/test_console_task_copy_ref_957.mjs [console.html 路径]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };

check('按钮存在且文案为「复制引用」', html.includes('id="task-copy-ref">复制引用</button>'));
check('按钮沿用 .btn（全站三态与焦点环）', /<button type="button" class="btn" id="task-copy-ref">/.test(html));
check('按钮绑定 copyTaskRef(t)', html.includes("$('task-copy-ref').onclick = () => copyTaskRef(t);"));
check('轻提示区 role=status aria-live', html.includes('id="task-copy-ref-msg" role="status" aria-live="polite"'));
check('回退文本框 readonly 且初始 hidden', /id="task-copy-ref-text" readonly hidden/.test(html));

const mText = html.match(/function taskCopyRefText\(t\)\{[\s\S]*?\n\}/);
const mCopy = html.match(/async function copyTaskRef\(t\)\{[\s\S]*?\n\}/);
check('taskCopyRefText 与 copyTaskRef 函数存在', !!mText && !!mCopy);
const taskCopyRefText = mText ? new Function(mText[0] + '; return taskCopyRefText;')() : null;
check('复制文本格式逐字', taskCopyRefText
  ? taskCopyRefText({ id: 957, title: 'UI：任务详情一键复制引用', status: 'claimed', assignee: 'worker-01' })
    === '#957 UI：任务详情一键复制引用（claimed，worker-01）' : false);
check('特殊字符标题原样保留', taskCopyRefText
  ? taskCopyRefText({ id: 12, title: 'a<b> & "c" （x，y） #tag', status: 'done', assignee: 'worker-02' })
    === '#12 a<b> & "c" （x，y） #tag（done，worker-02）' : false);
check('状态与成员取记录原值（不译中文）', taskCopyRefText
  ? taskCopyRefText({ id: 3, title: 't', status: 'queued', assignee: 'chovy' }) === '#3 t（queued，chovy）' : false);

function makeEnv(clipboard) {
  const els = {
    'task-copy-ref-msg': { textContent: '' },
    'task-copy-ref-text': { hidden: true, value: '', focused: false, selected: false,
      focus() { this.focused = true; }, select() { this.selected = true; } },
  };
  const $ = id => els[id] || null;
  const navigator = clipboard === undefined ? {} : { clipboard };
  const fn = mCopy && mText
    ? new Function('$', 'navigator', mText[0] + '\n' + mCopy[0] + '; return copyTaskRef;')($, navigator)
    : null;
  return { els, fn };
}
const task = { id: 957, title: '标题', status: 'claimed', assignee: 'worker-01' };
const expectText = '#957 标题（claimed，worker-01）';

let written = null;
let env = makeEnv({ writeText: async s => { written = s; } });
if (env.fn) await env.fn(task);
check('剪贴板成功写入逐字文本', written === expectText, String(written));
check('剪贴板成功轻提示出现且回退框隐藏',
  env.els['task-copy-ref-msg'].textContent === '引用已复制' && env.els['task-copy-ref-text'].hidden === true);

env = makeEnv({ writeText: async () => { throw new Error('denied'); } });
if (env.fn) await env.fn(task);
check('剪贴板被拒回退：文本框显示、值逐字、已选中',
  env.els['task-copy-ref-text'].hidden === false
  && env.els['task-copy-ref-text'].value === expectText
  && env.els['task-copy-ref-text'].selected === true);
check('剪贴板被拒提示手动复制', env.els['task-copy-ref-msg'].textContent.includes('手动复制'));

env = makeEnv(undefined);
if (env.fn) await env.fn(task);
check('剪贴板不可用回退不报错、内容不丢',
  env.els['task-copy-ref-text'].hidden === false && env.els['task-copy-ref-text'].value === expectText);

// CSS / 390 结构断言
const rowCss = (html.match(/\.copy-ref-row\{[^}]*\}/) || [''])[0];
check('复制行 flex 可换行（390 不溢出）', /display:flex/.test(rowCss) && /flex-wrap:wrap/.test(rowCss), rowCss);
check('回退文本框 min-width:0 可收缩', /\.copy-ref-text\{[^}]*min-width:0/.test(html));
check('copy-ref CSS 无散写十六进制色值', !/\.copy-ref[^{]*\{[^}]*#[0-9a-fA-F]{3,8}/.test(html));
check('提示色用现有语义令牌 --ok-ink', /\.copy-ref-msg\{[^}]*color:var\(--ok-ink\)/.test(html));


// #1609 负面边界补强
check('assignee 缺失不打印 undefined/null（回退 claimedBy 或空）', taskCopyRefText
  ? !/undefined|null/.test(taskCopyRefText({ id: 7, title: 'x', status: 'queued', claimedBy: 'worker-01' }))
    && taskCopyRefText({ id: 7, title: 'x', status: 'queued', claimedBy: 'worker-01' }) === '#7 x（queued，worker-01）'
    && !/undefined|null/.test(taskCopyRefText({ id: 8, title: 'y', status: 'queued' })) : false);
check('空标题与 id=0 不崩且格式稳定', taskCopyRefText
  ? taskCopyRefText({ id: 0, title: '', status: 'done', assignee: 'chovy' }) === '#0 （done，chovy）' : false);
{
  // writeText 同步抛错（非 rejected promise）也须回退
  const e2 = makeEnv({ writeText: () => { throw new Error('sync denied'); } });
  if (e2.fn) await e2.fn(task);
  check('剪贴板同步抛错回退：文本框显示且值逐字',
    e2.els['task-copy-ref-text'].hidden === false && e2.els['task-copy-ref-text'].value === expectText);
}
{
  // 提示/回退元素缺失时成功与失败路径都不抛
  const mk = clipboard => (mCopy && mText)
    ? new Function('$', 'navigator', mText[0] + '\n' + mCopy[0] + '; return copyTaskRef;')(() => null, { clipboard })
    : null;
  let threw = false;
  try { const f1 = mk({ writeText: async () => {} }); if (f1) await f1(task); } catch { threw = true; }
  try { const f2 = mk({ writeText: async () => { throw new Error('x'); } }); if (f2) await f2(task); } catch { threw = true; }
  check('提示/回退元素缺失时不抛错', !threw && !!(mCopy && mText));
}

console.log(`target=${target} pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
