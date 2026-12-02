// test_408.mjs — 任务 #408 桩测试（14 项，本地可跑，无需现网）。
//
// 跑法：node tests/test_408.mjs
//   （从 ~/workspace/muse-fleet/work-408/ 下运行；第 13 项自动起本地
//   桩服务 + 无头 Chromium 测页面高度，第 14 项自动起本地桩服务 +
//   无头 Chromium 真实触发上传校验、等主刷新验提示存留；跑完杀掉，
//   不写现网、不写凭证。）
// 基线路径（本目录）：
//   console-v39-fix401.html（基线界面，解码 143974 字节，
//     sha256 b8aee0ee2507776921f88e20ef8a11e257dc33ff039bc90df44b34aa0df9840d，
//     与共享区 console-v39-fix401.html.b64 解码后一致，另与
//     work-401、work-406 的同名/现网拉取副本逐字节相同）
// 待测文件（本目录）：console-v40-fix408.html。
// 夹具（tests/fixtures/）：
//   member-worker-02.json — 桩 /api/member?name=worker-02 的成员详情
//     （成员/任务/用量/浏览器字段按 renderMemberDetail 取用形状拼，
//     数值取自 tests/fixtures/live/state.json 快照）
//   live/*.json — 2026-12-02 13:13 从现网控制台只读抓取的接口快照
//     （供 tests/stub_server.mjs 做本地桩数据；#401 同款复用）
// 根因：uploadAvatar 把超限/类型错误提示只写进详情面板里的 #avatar-msg
//   （avatarUploadHtml 生成）；10 秒主刷新 refresh() →
//   loadMemberDetail(detailMember, true) → renderMemberDetail() 重建整个
//   #member-detail，空的 #avatar-msg 覆盖掉提示。工作区上传提示
//   #ws-upload-msg 是静态 HTML、renderWs 只重写 #crumb/#wslist，
//   不受主刷新影响，不在本次改动范围。
// 覆盖：1 内联 JS 语法、2-5 avatarUploadHtml 渲染（空态/恢复/不串台/
//   转义）、6-7 两条提示文案一字不差、8 新点击先清保存态、
//   9 关闭按钮接线、10 成功等其他提示不进保存态、11 diff 范围、
//   12 文案语义未变、13 页面高度实测、14 行为实测（真实上传校验 +
//   跨主刷新 + 手动关闭 + 成功不受影响 + 基线阴性对照）。
import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const FIXED = path.join(ROOT, 'console-v40-fix408.html');
const BASE = path.join(ROOT, 'console-v39-fix401.html');

let pass = 0, fail = 0;
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail).slice(0, 300) });
  if (ok) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${detail}`); }
}
function fnBody(src, fnName) {
  const i = src.indexOf(fnName);
  if (i < 0) return '';
  let depth = 0; const start = src.indexOf('{', i);
  for (let j = start; j < src.length; j++) {
    if (src[j] === '{') depth++;
    if (src[j] === '}') { depth--; if (!depth) return src.slice(i, j + 1); }
  }
  return '';
}

const fixedHtml = fs.readFileSync(FIXED, 'utf8');
const baseHtml = fs.readFileSync(BASE, 'utf8');
const inlineJs = fixedHtml.match(/<script>([\s\S]*)<\/script>/)[1];
const baseInlineJs = baseHtml.match(/<script>([\s\S]*)<\/script>/)[1];

// ---------- 1. 内联 JS 语法 ----------
fs.writeFileSync(path.join(ROOT, 'console-v40-fix408.html.inline.js'), inlineJs);
let syntaxOk = false, syntaxErr = '';
try {
  execSync('node --check console-v40-fix408.html.inline.js', { cwd: ROOT, stdio: 'pipe' });
  syntaxOk = true;
} catch (e) { syntaxErr = String(e.stderr || e.message).slice(0, 200); }
check('1 内联 JS node --check 通过', syntaxOk, syntaxErr);

// ---------- 抽出 avatarUploadHtml 跑在 vm 里 ----------
// esc 是单行 const 箭头函数，按行抽出；avatarUploadHtml 用 brace 计数抽出；
// 保存态变量与 detailMember 在同一 vm 上下文里先声明。
const ctx = { console };
vm.createContext(ctx);
const escLine = inlineJs.match(/^const esc = .*;$/m);
if (!escLine) throw new Error('未找到 const esc');
vm.runInContext(escLine[0], ctx);
vm.runInContext('let detailMember = "worker-02";', ctx);
vm.runInContext('let avatarMsgText = ""; let avatarMsgName = "";', ctx);
const fnSrc = fnBody(inlineJs, 'function avatarUploadHtml');
if (!fnSrc) throw new Error('未找到 function avatarUploadHtml');
vm.runInContext(fnSrc, ctx);
const avatarUploadHtml = ctx.avatarUploadHtml;

const OVER = '图片超过 10MB（已选 11.0MB），请换一张更小的图片';
const TYPEE = '请选择图片文件（png/jpg/webp/gif），当前文件不是图片';

// ---------- 2-5. avatarUploadHtml 渲染 ----------
const empty = avatarUploadHtml({ name: 'worker-02' });
check('2 无保存提示时 avatar-msg 为空、无关闭按钮',
  empty.includes('<span id="avatar-msg" class="text-dim"></span>')
  && !empty.includes('avatar-msg-x'),
  empty.slice(0, 200));
vm.runInContext('avatarMsgText = "图片超过 10MB（已选 11.0MB），请换一张更小的图片"; avatarMsgName = "worker-02";', ctx);
const withMsg = avatarUploadHtml({ name: 'worker-02' });
check('3 有保存提示时渲染提示文字 + 关闭按钮（同成员）',
  withMsg.includes('id="avatar-msg"') && withMsg.includes(OVER)
  && withMsg.includes('id="avatar-msg-x"'),
  withMsg.slice(0, 300));
const other = avatarUploadHtml({ name: 'worker-01' });
check('4 换成员不串台（提示只属于 worker-02）',
  other.includes('<span id="avatar-msg" class="text-dim"></span>')
  && !other.includes(OVER) && !other.includes('avatar-msg-x'),
  other.slice(0, 200));
vm.runInContext('avatarMsgText = "<script>alert(1)</script>"; avatarMsgName = "worker-02";', ctx);
const evil = avatarUploadHtml({ name: 'worker-02' });
check('5 保存的提示文案做 HTML 转义',
  !evil.includes('<script>alert') && evil.includes('&lt;script&gt;'),
  evil.slice(0, 200));
vm.runInContext('avatarMsgText = ""; avatarMsgName = "";', ctx);

// ---------- 6-9. uploadAvatar / renderMemberDetail 源码 ----------
const upSrc = fnBody(inlineJs, 'async function uploadAvatar');
const baseUpSrc = fnBody(baseInlineJs, 'async function uploadAvatar');
check('6 超限分支：保存提示 + 写 DOM，文案与基线一字不差',
  upSrc.includes("avatarMsgText = '图片超过 10MB（已选 ' + (f.size / 1048576).toFixed(1) + 'MB），请换一张更小的图片'")
  && upSrc.includes('avatarMsgName = name')
  && upSrc.includes('if (msg) msg.textContent = avatarMsgText'),
  upSrc.slice(0, 300));
check('7 类型错误分支：保存提示 + 写 DOM，文案与基线一字不差',
  upSrc.includes("avatarMsgText = '请选择图片文件（png/jpg/webp/gif），当前文件不是图片'")
  && upSrc.includes('avatarMsgName = name'),
  upSrc.slice(0, 300));
check('8 新一次点击先清保存态（避免过时提示被下次刷新恢复）',
  upSrc.indexOf("avatarMsgText = ''; avatarMsgName = '';")
  < upSrc.indexOf('if (!f)')
  && upSrc.indexOf("avatarMsgText = ''; avatarMsgName = '';")
  < upSrc.indexOf('MAX_UPLOAD_BYTES'),
  upSrc.slice(0, 300));
const renderSrc = fnBody(inlineJs, 'function renderMemberDetail');
check('9 renderMemberDetail 接线关闭按钮：清变量 + 清 DOM + 移除按钮',
  renderSrc.includes("const avMsgX = $('avatar-msg-x')")
  && renderSrc.includes("avatarMsgText = ''; avatarMsgName = '';")
  && renderSrc.includes('avMsgX.remove()'),
  renderSrc.slice(-300));

// ---------- 10. 其他提示不进保存态 ----------
const saves = [...upSrc.matchAll(/avatarMsgText = /g)].length;
check('10 成功/上传中/失败提示不进保存态（avatarMsgText 只在三处赋值：清一次 + 两条校验提示）',
  saves === 3
  && !/头像已上传.{0,80}avatarMsgText/s.test(upSrc)
  && !/上传中….{0,80}avatarMsgText/s.test(upSrc)
  && !/上传失败.{0,80}avatarMsgText/s.test(upSrc),
  `赋值处共 ${saves} 处`);

// ---------- 11. diff 范围 ----------
let diff = '';
try { diff = execSync(`diff -U0 ${BASE} ${FIXED}`, { encoding: 'utf8' }); }
catch (e) { diff = e.stdout || ''; } // diff 有差异时退出码为 1，输出在 stdout
const added = diff.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++'));
const removed = diff.split('\n').filter(l => l.startsWith('-') && !l.startsWith('---'));
const hunkRanges = [...diff.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)]
  .map(m => [Number(m[1]), Number(m[1]) + Number(m[2] || 1) - 1]);
const inRange = ([a, b]) => (a >= 594 && b <= 621) || (a >= 849 && b <= 852);
check('11 diff 只动头像上传提示相关处（新文件侧改动全在 594–621 与 849–852 行内）',
  added.length <= 22 && removed.length <= 5
  && hunkRanges.length > 0 && hunkRanges.every(inRange),
  `新增 ${added.length} 行、删除 ${removed.length} 行、hunks ${JSON.stringify(hunkRanges)}`);

// ---------- 12. 文案语义未变 ----------
const pick = (src, re) => (src.match(re) || [])[0] || '';
check('12 两条提示文案与基线一字不差（只改保存，不改文案语义）',
  pick(upSrc, /图片超过 10MB[^']*/) === pick(baseUpSrc, /图片超过 10MB[^']*/)
  && pick(upSrc, /请选择图片文件[^']*/) === pick(baseUpSrc, /请选择图片文件[^']*/),
  `超限=${pick(upSrc, /图片超过 10MB[^']*/)} 类型=${pick(upSrc, /请选择图片文件[^']*/)}`);

// ---------- 13. 页面高度实测 ----------
const heightRun = spawnSync('python3', [path.join(HERE, 'height_408.py')],
  { cwd: ROOT, encoding: 'utf8', timeout: 600000 });
console.log((heightRun.stdout || '').trim().split('\n').slice(-12).join('\n'));
if (heightRun.stderr) console.log('height stderr: ' + String(heightRun.stderr).slice(0, 500));
check('13 页面高度实测：限值内、与基线一致、成员详情带提示仍在限值内',
  heightRun.status === 0, `退出码 ${heightRun.status}`);

// ---------- 14. 行为实测 ----------
const behaviorRun = spawnSync('python3', [path.join(HERE, 'behavior_408.py')],
  { cwd: ROOT, encoding: 'utf8', timeout: 600000 });
console.log((behaviorRun.stdout || '').trim().split('\n').slice(-10).join('\n'));
if (behaviorRun.stderr) console.log('behavior stderr: ' + String(behaviorRun.stderr).slice(0, 500));
check('14 行为实测：超限/类型错误提示跨主刷新仍在、可手动关闭、成功提示不受影响、基线阴性对照',
  behaviorRun.status === 0, `退出码 ${behaviorRun.status}`);

// ---------- 写结果 ----------
const summary = { pass, fail, total: pass + fail, results,
  baseline: 'console-v39-fix401.html (143974 bytes, sha256 b8aee0ee…40d)',
  fixed: 'console-v40-fix408.html' };
fs.writeFileSync(path.join(HERE, 'test_408_results.json'),
  JSON.stringify(summary, null, 2), 'utf8');
console.log(`\n${pass}/${pass + fail} 通过`);
process.exit(fail ? 1 : 0);
