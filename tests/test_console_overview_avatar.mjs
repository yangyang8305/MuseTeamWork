// 任务 #362 桩测试：总览成员卡片显示真实头像。
// 运行：node tests/test_console_overview_avatar.mjs（仓库根目录布局：
//   UI_FILE=console-v27.html、BASE_FILE=console-v26.html、
//   SERVER_FILE=server-v27.mjs、SERVER_BASE_FILE=server-v26.mjs；
//   总管 2026-12-02 按仓库布局改了四处路径，断言未动）
// 不起服务端、不联网：读 console-v26.html，抽出内联 <script>，
// 取其中的纯函数 esc / avatarInitial / avatarHtml（只依赖 avatarCache）
// 在沙箱里跑桩数据断言；另做结构、接线、语法与 diff 范围检查。
// 覆盖（13 项）：
//   有头像时总览卡片渲染 40px 圆图（md 尺寸）；无头像时字母占位；
//   缓存命中/缓存为 null（头像被移除）两分支；详情页 lg 与默认尺寸不受影响；
//   CSS 40px 与圆形；取数接线（服务端 /api/state 带 avatarUrl、refresh 记缓存、
//   renderAgents 用 md）；总览高度护栏；内联 JS 语法；与基线 diff 只动头像相关处；HTML 转义。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let rejections = 0;
process.on('unhandledRejection', () => { rejections++; });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, '..');
const UI_FILE = path.join(WORK, 'console-v27.html');
const BASE_FILE = path.join(WORK, 'console-v26.html'); // v26 基线原文（仓库根，勿用被改过的文件）
const SERVER_FILE = path.join(WORK, 'server-v27.mjs');
const SERVER_BASE_FILE = path.join(WORK, 'server-v26.mjs'); // v26 基线服务端

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

// ---------- 读基线与新界面 ----------
const html = fs.readFileSync(UI_FILE, 'utf8');
const base = fs.readFileSync(BASE_FILE, 'utf8');
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
check('内联 script 块可抽出', Boolean(scriptMatch));
const script = scriptMatch ? scriptMatch[1] : '';

// ---------- 抽纯函数进沙箱 ----------
function extractConst(src, name) {
  const line = src.split('\n').find((l) => l.startsWith('const ' + name + ' = '));
  return line || null;
}
function extractFn(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return null;
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const parts = ['esc', 'avatarCache'].map((n) => extractConst(script, n));
const fns = ['avatarInitial', 'avatarHtml'].map((n) => extractFn(script, n));
check('纯函数可抽出（esc/avatarCache/avatarInitial/avatarHtml）',
  parts.every(Boolean) && fns.every(Boolean));
const sandbox = new Function([...parts, ...fns,
  'return { avatarHtml, avatarCache };'].join('\n'))();
const { avatarHtml, avatarCache } = sandbox;

// ---------- 桩数据 ----------
const URL1 = '/api/avatar?name=worker-01';
const URL2 = '/api/avatar?name=worker-02';

// ---------- 1. 有头像时总览卡片渲染 40px 圆图（md 尺寸） ----------
const outMd = avatarHtml('worker-01', URL1, 'md');
check('有头像 + md：渲染 img，class 含 avatar avatar-md，src 为 avatarUrl',
  outMd.startsWith('<img') && outMd.includes('class="avatar avatar-md"')
  && outMd.includes(`src="${URL1}"`) && outMd.includes('worker-01'),
  outMd);
check('有头像 + md：alt 含成员名', outMd.includes('alt="worker-01的头像"'), outMd);

// ---------- 2. 默认尺寸与 lg 不受影响 ----------
const outDefault = avatarHtml('worker-02', URL2);
check('有头像 + 默认尺寸：渲染 img，class 只有 avatar（28px）',
  outDefault.startsWith('<img') && outDefault.includes('class="avatar"')
  && outDefault.includes(`src="${URL2}"`), outDefault);
const outLg = avatarHtml('worker-01', URL1, 'lg');
check('有头像 + lg：渲染 img，class 含 avatar-lg（详情页不受影响）',
  outLg.startsWith('<img') && outLg.includes('class="avatar avatar-lg"'), outLg);

// ---------- 3. 无头像时字母占位 ----------
const outPh = avatarHtml('worker-02', '');
check('无头像 + 空缓存：渲染占位 span，class 含 avatar-ph，内容为首字',
  outPh.startsWith('<span') && outPh.includes('avatar-ph')
  && outPh.includes('>w<') && outPh.includes('title="worker-02"'), outPh);

// ---------- 4. 缓存命中与缓存为 null ----------
avatarCache['worker-01'] = URL1;
const outCached = avatarHtml('worker-01');
check('无 url 但缓存命中：渲染 img（看板/收件箱路径）',
  outCached.startsWith('<img') && outCached.includes(`src="${URL1}"`), outCached);
avatarCache['worker-02'] = null; // 头像被移除后 refresh() 记 null，不残留旧图
const outNullCache = avatarHtml('worker-02');
check('缓存为 null：回落到字母占位，不残留旧图',
  outNullCache.startsWith('<span') && outNullCache.includes('avatar-ph'), outNullCache);

// ---------- 5. CSS：40px 与圆形 ----------
check('CSS：.avatar-md 为 40px',
  html.includes('.avatar-md { width:40px; height:40px; }'));
check('CSS：.avatar 圆形（border-radius:50%，md 复用）',
  html.includes('.avatar { width:28px; height:28px; border-radius:50%;'));

// ---------- 6. 取数与渲染接线 ----------
check('接线：renderAgents 用 md 尺寸渲染总览卡片',
  script.includes("avatarHtml(a.name, a.avatarUrl, 'md')"));
check('接线：refresh() 取回 /api/state 后把成员 avatarUrl 记进缓存',
  script.includes('(state.agents || []).forEach(a => { avatarCache[a.name] = a.avatarUrl || null; });'));
check('接线：服务端 buildState 的成员带 avatarUrl（与 /api/member 同一约定）',
  fs.readFileSync(SERVER_FILE, 'utf8').includes('avatarUrl: avatarUrlFor(a.name),')
  && fs.readFileSync(SERVER_FILE, 'utf8').includes('function avatarUrlFor(name)'));

// ---------- 7. 总览高度护栏 ----------
check('总览高度护栏：成员墙容器仍 max-height:360px（卡片长高不撑爆总览）',
  html.includes('#agents { max-height:360px; overflow-y:auto;'));

// ---------- 8. 内联 JS 与服务端 JS 语法 ----------
const tmpJs = path.join(HERE, '.inline-check.overview-avatar.tmp.js');
fs.writeFileSync(tmpJs, script);
const chk = spawnSync('node', ['--check', tmpJs], { encoding: 'utf8' });
fs.unlinkSync(tmpJs);
check('内联 JS node --check 通过', chk.status === 0, chk.stderr || '');
const chkSrv = spawnSync('node', ['--check', SERVER_FILE], { encoding: 'utf8' });
check('服务端 server-v26.mjs node --check 通过', chkSrv.status === 0, chkSrv.stderr || '');

// ---------- 9. 与基线 diff 只动头像相关处 ----------
// 可逆检查：从新 HTML 里去掉本次 5 处头像改动，应与基线 console-v26.html 逐字节一致。
let stripped = html;
stripped = stripped.replace('  .avatar-md { width:40px; height:40px; } /* #362：总览成员卡片头像约 40px */\n', '');
stripped = stripped.replace(
  '// #362 起 /api/state 的成员也带 avatarUrl，总览卡片直接用它渲染约 40px 圆图（md 尺寸），\n// 无头像才用系统名首字占位。成员墙、详情页页头、任务看板、收件箱共用 avatarHtml；\n// /api/member 取回后把 avatarUrl 记进 avatarCache，供墙/看板/收件箱复用；\n// refresh() 取回 /api/state 后也会把各成员 avatarUrl 记进缓存，看板与收件箱不再依赖先点开详情页。',
  '// 有则显示图片，无则用系统名首字占位。成员墙、详情页页头、任务看板、收件箱共用 avatarHtml；\n// /api/member 取回后把 avatarUrl 记进 avatarCache，供墙/看板/收件箱复用。');
stripped = stripped.replace(
  "const cls = 'avatar' + (size === 'lg' ? ' avatar-lg' : size === 'md' ? ' avatar-md' : size === 'sm' ? ' avatar-sm' : '');",
  "const cls = 'avatar' + (size === 'lg' ? ' avatar-lg' : size === 'sm' ? ' avatar-sm' : '');");
stripped = stripped.replace("avatarHtml(a.name, a.avatarUrl, 'md')", 'avatarHtml(a.name, a.avatarUrl)');
stripped = stripped.replace(
  "    // #362：总览取回的成员头像记进缓存（与详情页同一约定），供任务看板、收件箱复用——\n    // 它们只调 avatarHtml(name)，靠缓存才能显示图片；未设头像的记 null，避免残留旧图。\n    (state.agents || []).forEach(a => { avatarCache[a.name] = a.avatarUrl || null; });\n", '');
check('与基线 diff 只动头像相关处：去掉 5 处改动后与基线逐字节一致',
  stripped === base, stripped === base ? '' : '还原后长度 ' + stripped.length + '，基线长度 ' + base.length);
// 服务端同理：去掉 buildState 的 3 行新增，应与基线逐字节一致。
const server = fs.readFileSync(SERVER_FILE, 'utf8');
const serverBase = fs.readFileSync(SERVER_BASE_FILE, 'utf8');
let strippedSrv = server;
strippedSrv = strippedSrv.replace(
  '    // #362：成员墙也要头像——/api/state 的成员带上 avatarUrl（与 /api/member 同一约定，\n    // 未设为空串），总览卡片才能渲染真实头像，不再只显示字母占位。\n', '');
strippedSrv = strippedSrv.replace('             avatarUrl: avatarUrlFor(a.name),\n', '');
check('服务端与基线 diff 只动头像相关处：去掉 3 行新增后与基线逐字节一致',
  strippedSrv === serverBase,
  strippedSrv === serverBase ? '' : '还原后长度 ' + strippedSrv.length + '，基线长度 ' + serverBase.length);

// ---------- 10. HTML 转义 ----------
const evil = avatarHtml('<img src=x onerror=alert(1)>', '/api/avatar?name=x', 'md');
check('HTML 转义：名字里的标签在 img alt 中原文输出，不执行',
  !evil.includes('<img src=x onerror') && evil.includes('&lt;img src=x'),
  evil.slice(0, 200));
const evilPh = avatarHtml('<b>加粗</b>', '');
check('HTML 转义：占位 span 里名字与首字均转义',
  !evilPh.includes('<b>加粗</b>') && evilPh.includes('&lt;b&gt;'),
  evilPh.slice(0, 200));

console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + rejections + ' unhandled rejections');
process.exitCode = fail || rejections ? 1 : 0;
