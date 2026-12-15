// #963 空状态统一模板测试（#1614 补强候选：原件真实逻辑保留，+4 负面/边界；缺省已指 ../console/console.html）。缺省 ../console/console.html，可传参指定基线（预期至少 4 项失败）。
// 跑法: node tests/test_console_empty_state_963.mjs [path-to-console.html]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };
const count = (re) => (html.match(re) || []).length;

const mEsc = html.match(/const esc = s =>[^\n]*/);
const mFn = html.match(/function emptyStateHtml\(opts\)\{[\s\S]*?\n\}/);
check('共用函数 emptyStateHtml 存在', !!mFn);
const emptyStateHtml = (mEsc && mFn)
  ? new Function(mEsc[0] + '\n' + mFn[0] + '; return emptyStateHtml;')() : null;

const large = emptyStateHtml ? emptyStateHtml({ icon: '◎', title: '暂无产出', text: '说明一句',
  actions: [{ label: '去共享工作区', goto: 'workspace', primary: true }] }) : '';
check('大模板结构：图标+标题+说明+动作按钮',
  large.includes('class="empty-state"') && large.includes('empty-state__icon')
  && large.includes('<p class="empty-state__title">暂无产出</p>')
  && large.includes('<p class="empty-state__text">说明一句</p>')
  && large.includes('<button class="btn btn--primary" data-goto="workspace">去共享工作区</button>'), large);
const compact = emptyStateHtml ? emptyStateHtml({ compact: true, icon: '◷', title: '暂无排队任务', text: '新任务派发后会出现在这里。' }) : '';
check('compact 模板加 empty-state--compact 且无按钮时不渲染 actions',
  compact.includes('class="empty-state empty-state--compact"') && !compact.includes('empty-state__actions'), compact);
const evil = emptyStateHtml ? emptyStateHtml({ icon: '<x>', title: '<script>1</script>', text: 'a & "b"',
  actions: [{ label: '<点我>', goto: 'x" onmouseover="y' }] }) : '';
check('所有插值走 esc() 防注入（图标/标题/说明/按钮文案与 goto）',
  !!evil && !evil.includes('<script>') && evil.includes('&lt;script&gt;')
  && evil.includes('a &amp; &quot;b&quot;') && !evil.includes('onmouseover="y"')
  && evil.includes('&lt;点我&gt;'), evil);
check('actions 可空、text 可空不报错',
  !!emptyStateHtml && emptyStateHtml({ title: '只有标题' }).includes('只有标题')
  && !emptyStateHtml({ title: '只有标题' }).includes('empty-state__text'));

check('看板三列空走 compact（筛选+未筛选两分支共 6 处）',
  count(/emptyStateHtml\(\{ compact: true, icon: '[◷◎✓]', title: '暂无(排队|进行中|已完成)任务'/g) === 6,
  String(count(/emptyStateHtml\(\{ compact: true/g)));
check('筛选无匹配走 compact 模板',
  html.includes("emptyStateHtml({ compact: true, icon: '⌕', title: '没有匹配的任务'"));
check('旧 .board-column__empty 一行灰字不再用于三列（类名全文件消失）',
  !html.includes('board-column__empty'));
check('共享工作区空目录走统一模板且说明上传入口',
  html.includes("title: '这个目录是空的', text: '用上方上传按钮往当前目录放文件，或点子目录进入。'"));
check('产出库空走统一模板且带去共享工作区按钮',
  html.includes("title: '暂无产出'") && html.includes("actions: [{ label: '去共享工作区', goto: 'workspace', primary: true }]"));
check('空目录/产出库不再用 .empty-note 一段话',
  !/empty-note"><p/.test(html));
check('项目页空态调用同一函数、文案不变',
  html.includes("emptyStateHtml({ icon: '◎', title: '还没有选择项目', text: '从上方下拉里选一个项目"));
check('待审空态调用同一函数、文案不变',
  html.includes("emptyStateHtml({ icon: '✓', title: '暂无待审任务', text: '没有符合条件的待审任务"));
check('compact 样式存在且克制（小图标 36px、收紧 padding）',
  /\.empty-state--compact\{max-width:none;margin:0;padding:18px 12px\}/.test(html)
  && /\.empty-state--compact \.empty-state__icon\{width:36px;height:36px/.test(html));
check('compact 样式无新散写色值（只用现有令牌/继承）',
  !/\.empty-state--compact[^{]*\{[^}]*#[0-9a-fA-F]{3,8}/.test(html)
  && !/\.empty-state--compact[^{]*\{[^}]*rgba?\(/.test(html));
check('按钮 goto 目标真实存在（workspace/outputs/board 均为现有页签）',
  ['workspace', 'outputs', 'board'].every(t => html.includes(`data-tab="${t}"`)));


// #1614 补强负面/边界（规格：空态模板对缺省/空输入不崩、不打印 undefined/null、动作区只在有动作时出现）
check('补强-opts 缺失/空对象不抛且不打印 undefined/null',
  !!emptyStateHtml && (() => { const a = emptyStateHtml(); const b = emptyStateHtml({});
    return a.includes('◎') && !a.includes('undefined') && !a.includes('null')
      && !b.includes('empty-state__text') && !b.includes('empty-state__actions'); })());
check('补强-actions 空数组不渲染动作区、非 primary 不带 btn--primary',
  !!emptyStateHtml && !emptyStateHtml({ title: 't', actions: [] }).includes('empty-state__actions')
  && emptyStateHtml({ title: 't', actions: [{ label: '去看板', goto: 'board' }] })
       .includes('<button class="btn" data-goto="board">去看板</button>'));
check('补强-多动作保序且只有 primary 带强调类',
  !!emptyStateHtml && (() => { const h = emptyStateHtml({ title: 't', actions: [
      { label: '甲', goto: 'board' }, { label: '乙', goto: 'workspace', primary: true }] });
    return h.indexOf('甲') < h.indexOf('乙') && (h.match(/btn--primary/g) || []).length === 1; })());
check("补强-单引号插值转义、compact=false 不加 compact 类、空 icon 回退默认",
  !!emptyStateHtml && (() => { const h = emptyStateHtml({ compact: false, icon: '',
      title: "a'b", actions: [{ label: "x'y", goto: "g'h" }] });
    return h.includes('a&#39;b') && h.includes('x&#39;y') && !h.includes("data-goto=\"g'h\"")
      && !h.includes('empty-state--compact') && h.includes('◎'); })());

console.log(`target=${target} pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
