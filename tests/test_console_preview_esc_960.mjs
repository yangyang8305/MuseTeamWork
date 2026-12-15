// #960 预览弹层 Esc 关闭测试。缺省 ../console/console.html，可传参指定基线（预期至少 3 项失败）。
// 跑法: node tests/test_console_preview_esc_960.mjs [控制台HTML路径]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };

// 静态：上层 Esc 不穿透到预览层；预览经 preview()->openDrawer 打开
check('命令面板 Esc stopImmediatePropagation（只关最上层）',
  html.includes("if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cmdkHide(); }"));
check('令牌框 Esc stopPropagation（不跟关预览层）',
  html.includes("else if (e.key === 'Escape') { e.stopPropagation(); __closeTokenPrompt(null); }"));
check('preview() 经 openDrawer 打开预览弹层',
  /function preview\(relPath, name\)\{\s*\n\s*openDrawer\(name,/.test(html));
check('抽屉布局 CSS 未改（宽度/层级原样）',
  html.includes('.drawer{position:fixed;top:0;right:0;bottom:0;width:min(560px,94vw)'));

const m = html.match(/let drawerReturnFocus[\s\S]*?document\.addEventListener\('keydown', e => \{[\s\S]*?\n\}\);/);
check('预览 Esc 守卫块存在（drawerReturnFocus + keydown）', !!m && m[0].includes('drawerEscShouldClose'));

function makeEl(id) {
  const classes = new Set();
  return { id, style: {}, hidden: false, textContent: '', innerHTML: '', isConnected: true,
    attrs: {}, focusable: true,
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
    hasAttribute(k) { return k in this.attrs; },
    setAttribute(k, v) { this.attrs[k] = v; },
    focus() { if (this.focusable || 'tabindex' in this.attrs) env.document.activeElement = this; } };
}
let env = null;
function makeEnv(hashKind = 'other') {
  const els = {};
  for (const id of ['drawer', 'drawer-title', 'drawer-body', 'backdrop', 'drawer-x', 'cmdk-overlay', 'auth-modal'])
    els[id] = makeEl(id);
  els['cmdk-overlay'].hidden = true;
  els['auth-modal'].style.display = 'none';
  const handlers = [];
  const document = { body: makeEl('body'), activeElement: null,
    addEventListener: (t, fn) => { if (t === 'keydown') handlers.push(fn); } };
  document.activeElement = document.body;
  const $ = id => els[id] || null;
  const deepLinkSyncs = [];
  const api = m ? new Function('$', 'document', 'parseDeepLink', 'deepLinkTabs',
    'syncDeepLinkHash', 'deepLinkHashForTab', 'activeTab', 'history', 'location',
    m[0] + '; return { openDrawer, closeDrawer, drawerEscShouldClose };')(
    $, document,
    () => ({ kind: hashKind }), () => [],
    (hash) => deepLinkSyncs.push(hash), (tab) => '#' + tab, 'board', {}, { hash: '' }) : null;
  const esc = () => handlers.forEach(fn => fn({ key: 'Escape', preventDefault() {} }));
  const key = k => handlers.forEach(fn => fn({ key: k, preventDefault() {} }));
  return { els, document, api, esc, key, handlers, deepLinkSyncs };
}

// 1 Esc 关闭打开中的预览弹层
env = makeEnv();
if (env.api) { env.api.openDrawer('a.png', '<img>'); env.esc(); }
check('Esc 关闭打开中的预览弹层', !!env.api
  && !env.els.drawer.classList.contains('is-open') && env.els.backdrop.style.display === 'none');

// 2 未打开时 Esc 不误关（backdrop 不被动、焦点不被抢）
env = makeEnv();
const sentinel = makeEl('other'); env.document.activeElement = sentinel;
env.els.backdrop.style.display = 'block';
if (env.api) env.esc();
check('弹层未打开时 Esc 不误关其他层', !!env.api
  && env.els.backdrop.style.display === 'block' && env.document.activeElement === sentinel);

// 3 命令面板在上：预览层不跟关
env = makeEnv();
if (env.api) { env.api.openDrawer('a.png', 'x'); env.els['cmdk-overlay'].hidden = false; env.esc(); }
check('多层打开时 Esc 只关最上层（命令面板在上，预览保留）', !!env.api
  && env.els.drawer.classList.contains('is-open'));

// 4 令牌框在上：预览层不跟关
env = makeEnv();
if (env.api) { env.api.openDrawer('v.mp4', 'x'); env.els['auth-modal'].style.display = 'flex'; env.esc(); }
check('多层打开时 Esc 只关最上层（令牌框在上，预览保留）', !!env.api
  && env.els.drawer.classList.contains('is-open'));

// 5 上层关闭后再 Esc 才关预览
env = makeEnv();
if (env.api) { env.api.openDrawer('a.png', 'x'); env.els['cmdk-overlay'].hidden = false; env.esc();
  env.els['cmdk-overlay'].hidden = true; env.esc(); }
check('上层关闭后第二次 Esc 关闭预览', !!env.api
  && !env.els.drawer.classList.contains('is-open'));

// 6 焦点归还打开预览的元素
env = makeEnv();
const opener = makeEl('file-btn'); env.document.activeElement = opener;
if (env.api) { env.api.openDrawer('a.png', 'x'); env.document.activeElement = env.els['drawer-x']; env.esc(); }
check('Esc 关闭后焦点归还打开预览的元素', !!env.api && env.document.activeElement === opener);

// 7 打开元素原本不可聚焦时补 tabindex=-1 后归还
env = makeEnv();
const row = makeEl('file-row'); row.focusable = false; env.document.activeElement = row;
if (env.api) { env.api.openDrawer('a.txt', 'x'); env.document.activeElement = env.document.body; env.esc(); }
check('不可聚焦的打开元素补 tabindex 并归还焦点', !!env.api
  && row.attrs.tabindex === '-1' && env.document.activeElement === row);

// 8 非 Esc 键不关闭
env = makeEnv();
if (env.api) { env.api.openDrawer('a.png', 'x'); env.key('Enter'); env.key('a'); }
check('非 Esc 键不关闭预览弹层', !!env.api && env.els.drawer.classList.contains('is-open'));

// 9 关闭按钮仍绑定 closeDrawer，且经它关闭也归还焦点
env = makeEnv();
const opener2 = makeEl('file-btn-2'); env.document.activeElement = opener2;
let btnOk = false;
if (env.api) { env.api.openDrawer('a.png', 'x'); btnOk = typeof env.els['drawer-x'].onclick === 'function';
  if (btnOk) env.els['drawer-x'].onclick(); }
check('关闭按钮仍可用且归还焦点', btnOk && !env.els.drawer.classList.contains('is-open')
  && env.document.activeElement === opener2);

// 10 重复 Esc / 已关闭后再 Esc 无副作用
env = makeEnv();
if (env.api) { env.api.openDrawer('a.png', 'x'); env.esc(); env.els.backdrop.style.display = 'block'; env.esc(); }
check('已关闭后再次 Esc 无副作用', !!env.api && env.els.backdrop.style.display === 'block');

// 11 深链 task 时关闭同步 hash；非 task 不动 hash（closeDrawer 新增依赖的规格边界）
env = makeEnv('task');
if (env.api) { env.api.openDrawer('a.png', 'x'); env.esc(); }
check('task 深链下 Esc 关闭同步 hash 一次', !!env.api && env.deepLinkSyncs.length === 1);
env = makeEnv('other');
if (env.api) { env.api.openDrawer('a.png', 'x'); env.esc(); }
check('非 task 深链下 Esc 关闭不动 hash', !!env.api && env.deepLinkSyncs.length === 0);

// 12 上层元素缺失（null）时守卫不崩、Esc 仍关预览
env = makeEnv();
if (env.api) { env.api.openDrawer('a.png', 'x'); env.els['cmdk-overlay'] = null; env.els['auth-modal'] = null; env.esc(); }
check('命令面板/令牌框元素缺失时 Esc 仍关预览不崩', !!env.api && !env.els.drawer.classList.contains('is-open'));

// 13 关闭后换打开者重开，焦点归还新的打开者（不串旧焦点）
env = makeEnv();
const openerA = makeEl('a-btn'); const openerB = makeEl('b-btn');
if (env.api) { env.document.activeElement = openerA; env.api.openDrawer('a.png', 'x'); env.esc();
  env.document.activeElement = openerB; env.api.openDrawer('b.png', 'y'); env.esc(); }
check('重开后焦点归还新打开者', !!env.api && env.document.activeElement === openerB);

// 14 backdrop 点击关闭与 Esc 同口径（归还焦点）
env = makeEnv();
const opener3 = makeEl('file-btn-3'); env.document.activeElement = opener3;
let bdOk = false;
if (env.api) { env.api.openDrawer('a.png', 'x'); bdOk = typeof env.els.backdrop.onclick === 'function';
  if (bdOk) env.els.backdrop.onclick(); }
check('backdrop 点击关闭且归还焦点', bdOk && !env.els.drawer.classList.contains('is-open')
  && env.document.activeElement === opener3);

console.log(`target=${target} pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
