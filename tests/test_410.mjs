// test_410.mjs — 任务 #410 桩测试（14 项，本地可跑，无需现网）。
//
// 跑法：node tests/test_410.mjs
//   （从 ~/workspace/muse-fleet/work-410/ 下运行；第 10–14 项自动起本地
//   桩服务 + 无头 Chromium 做行为/回归/高度实测，跑完杀掉，不写现网、
//   不写凭证。）
// 基线（本目录）：console.html（146367 字节，
//   sha256 43212d54155c059b7a2241e011f7a1a9418f5dcf4808097a33578429a99edd6c，
//   与共享区 console.html.b64 解码后一致）。
// 待测文件（本目录）：console-v42-fix.html。
// 夹具（tests/fixtures/）：live/*.json — 2026-12-02 13:13 从现网控制台
//   只读抓取的接口快照（#401 同款复用）；project-demo.json — demo 项目
//   详情夹具（长路径文件名 demo/.versions/orphan-live.txt.20261201-135617
//   与 demo/fleetcalc/calc.py，复审报告 #17 同款）。
// 根因：
//   #21 工作区版本按钮折行：.file-row 是 flex 行，文件名 span + 不换行的
//     file-size + 版本按钮总宽超出左栏约 2px（1600 下余量仅约 2px，
//     1560 起按钮即被 flex 压窄到 41px、折成“版/本”两行）；按钮可被压窄
//     是因为它没有 white-space:nowrap / flex-shrink:0，且中文可在任意
//     字间断行。
//   #17 项目 390 文件名碰撞：项目文件行与工作区行共用 .file-row，
//     overflow-wrap:anywhere 让长路径折 3–4 行，nowrap 的元信息贴在首行
//     右侧，视觉上挤在一起。
//   #23 用量页告警重复：数据不重复（/api/alerts 只返回 2 条，kind 均
//     为“用量突增”）；是渲染重复——#393 的去重只按 activeTab 变量过滤，
//     activeTab 只在 switchTab 里更新；不经过 switchTab 的切页（如直接
//     改 .page 的 is-active 类）会让它与 DOM 实际可见页脱节，横幅不过滤，
//     10 秒主刷新又按脱节的值重渲染，重复自我维持。
//   #7 告警历史表清除列不可见：历史表 width:max-content，8 列全 nowrap，
//     自然宽 933px 超出 822px 容器 111px，末列时间戳须横向滚动才可见。
// 覆盖：1 内联 JS 语法、2–5 renderAlertbar/visiblePane 去重（vm 实测，
//   含直接改类切页的根因回归）、6 usageSpikeHtml 卡片行为不变、
//   7 alertRowHtml 时间戳列可换行、8 项目文件行省略 + title、9 CSS
//   与 MutationObserver 接线、10 diff 范围、11 行为实测、12 根因对照、
//   13 临界点、14 三档视口回归、15 高度实测。
import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const FIXED = path.join(ROOT, 'console-v42-fix.html');
const BASE = path.join(ROOT, 'console.html');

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
fs.writeFileSync(path.join(ROOT, 'console-v42-fix.html.inline.js'), inlineJs);
let syntaxOk = false, syntaxErr = '';
try {
  execSync('node --check console-v42-fix.html.inline.js', { cwd: ROOT, stdio: 'pipe' });
  syntaxOk = true;
} catch (e) { syntaxErr = String(e.stderr || e.message).slice(0, 200); }
check('1 内联 JS node --check 通过', syntaxOk, syntaxErr);

// ---------- 抽出函数跑在 vm 里 ----------
// 假 DOM：alertbar 元素 + 可切换的 .page.is-active；$ 按 id 取元素。
const ctx = { console };
vm.createContext(ctx);
const escLine = inlineJs.match(/^const esc = .*;$/m);
const fmtTsLine = inlineJs.match(/^const fmtTs = .*;$/m);
if (!escLine || !fmtTsLine) throw new Error('未找到 const esc / fmtTs');
vm.runInContext(escLine[0], ctx);
vm.runInContext(fmtTsLine[0], ctx);
vm.runInContext(`
  const __bar = { innerHTML: '' };
  const __pages = {
    overview: { dataset: { pane: 'overview' } },
    usage: { dataset: { pane: 'usage' } },
    alerts: { dataset: { pane: 'alerts' } },
  };
  let __activePage = __pages.overview;
  const document = {
    querySelector: (sel) => sel === '.page.is-active' ? __activePage : null,
    getElementById: (id) => id === 'alertbar' ? __bar : null,
  };
  const $ = (id) => document.getElementById(id);
  let activeTab = 'overview';
  let currentAlerts = [];
`, ctx);
for (const fn of ['function visiblePane', 'function renderAlertbar',
  'function spikePoints', 'function usageSpikeHtml', 'function alertRowHtml']) {
  const src = fnBody(inlineJs, fn);
  if (!src) throw new Error('未找到 ' + fn);
  vm.runInContext(src, ctx);
}
const SPIKE = [
  { level: 'warning', kind: '用量突增', agent: 'worker-01',
    title: '成员 worker-01 本周用量突增 21 个百分点（10% → 31%）', detail: '上一记录点 10%，最新 31%' },
  { level: 'warning', kind: '用量突增', agent: 'worker-02',
    title: '成员 worker-02 本周用量突增 11 个百分点（40% → 51%）', detail: '上一记录点 40%，最新 51%' },
];
const OTHER = { level: 'critical', kind: 'member-silent', agent: 'worker-02',
  title: '成员 worker-02 长时间无响应', detail: '已静默 2 小时' };
const setAlerts = (arr) => vm.runInContext(
  `currentAlerts = ${JSON.stringify(arr)};`, ctx);
const setPage = (name) => vm.runInContext(
  name === null ? `__activePage = null;` : `__activePage = __pages['${name}'];`, ctx);
const setActiveTab = (name) => vm.runInContext(`activeTab = '${name}';`, ctx);
const barHtml = () => vm.runInContext(`__bar.innerHTML;`, ctx);
const render = () => vm.runInContext(`renderAlertbar();`, ctx);

// ---------- 2–5. renderAlertbar / visiblePane 去重 ----------
setAlerts([...SPIKE, OTHER]);
setPage('usage'); setActiveTab('usage'); render();
check('2 用量页（正常切页）：横幅过滤用量突增、只留其他告警',
  barHtml().includes('长时间无响应') && !barHtml().includes('用量突增'),
  barHtml().slice(0, 200));
setPage('usage'); setActiveTab('overview'); render(); // 根因回归：activeTab 脱节
check('3 用量页（直接改类切页、activeTab 仍为 overview）：横幅仍过滤用量突增',
  barHtml().includes('长时间无响应') && !barHtml().includes('用量突增'),
  barHtml().slice(0, 200));
setPage('overview'); setActiveTab('overview'); render();
check('4 总览页：横幅显示全部告警（含两条用量突增）',
  (barHtml().match(/用量突增/g) || []).length === 2
  && barHtml().includes('长时间无响应'),
  barHtml().slice(0, 200));
setPage(null); setActiveTab('usage'); render();
check('5 无可见页时兜底用 activeTab（usage 则过滤）',
  !barHtml().includes('用量突增') && barHtml().includes('长时间无响应'),
  barHtml().slice(0, 200));
setPage(null); setActiveTab('overview'); render();
check('5b 无可见页时兜底用 activeTab（overview 则全显）',
  (barHtml().match(/用量突增/g) || []).length === 2,
  barHtml().slice(0, 200));

// ---------- 6. usageSpikeHtml 卡片行为不变 ----------
const spikeHtml = vm.runInContext(
  `usageSpikeHtml(${JSON.stringify([...SPIKE, OTHER])});`, ctx);
check('6 用量突增卡片仍只渲染用量突增告警（2 条），其他 kind 不进卡片',
  (spikeHtml.match(/用量突增：/g) || []).length === 2
  && !spikeHtml.includes('长时间无响应'),
  spikeHtml.slice(0, 300));

// ---------- 7. alertRowHtml 时间戳列可换行 ----------
const rowHtml = vm.runInContext(`alertRowHtml(
  { kind: 'task-stuck', agent: 'worker-01', level: 'warning', taskId: 397,
    count: 1, firstSeen: '2026-12-02T11:37:16.008Z',
    lastSeen: '2026-12-02T11:41:16.008Z', clearedAt: '2026-12-02T11:41:16.047Z',
    clearedHow: 'manual' },
  '清除：' + fmtTs('2026-12-02T11:41:16.047Z') + '（手动）');`, ctx);
check('7 首次/最后/清除三列不再 nowrap（可换行），清除时间戳完整保留',
  !rowHtml.includes('nowrap text-dim')
  && rowHtml.includes('首次 2026/12/2') && rowHtml.includes('最后 2026/12/2')
  && rowHtml.includes('清除：2026/12/2') && rowHtml.includes('20:41:16'),
  rowHtml.slice(0, 300));
const activeRow = vm.runInContext(`alertRowHtml(
  { kind: '用量突增', agent: 'worker-02', level: 'warning', taskId: null,
    count: 1278, firstSeen: '2026-12-02T00:57:17.529Z',
    lastSeen: '2026-12-02T13:13:10.365Z' },
  '已持续 15 小时 31 分',
  '<td class="nowrap"><button>清除</button></td>');`, ctx);
check('7b 进行中告警行：操作按钮列仍 nowrap，次数列仍 num 单行',
  activeRow.includes('<td class="nowrap"><button>清除</button></td>')
  && activeRow.includes('出现 1278 次') && activeRow.includes('已持续 15 小时 31 分'),
  activeRow.slice(0, 300));

// ---------- 8. 项目文件行省略 + title ----------
const projLine = inlineJs.split('\n').find(l => l.includes('const filesHtml'));
check('8 项目文件行：project-file-row + project-file-name + title=完整路径',
  !!projLine && projLine.includes('class="file-row project-file-row"')
  && projLine.includes('class="project-file-name"')
  && projLine.includes('title="${esc(f.path)}"'),
  (projLine || '').slice(0, 300));
const wsRowLine = inlineJs.split('\n').find(l => l.includes('data-versions='));
check('8b 工作区文件行未动（仍是普通 .file-row，无 project 类、无 title）',
  !!wsRowLine && !wsRowLine.includes('project-file-row') && !wsRowLine.includes('title='),
  (wsRowLine || '').slice(0, 200));

// ---------- 9. CSS 与 MutationObserver 接线 ----------
const css = fixedHtml.match(/<style>([\s\S]*)<\/style>/)[1];
check('9a .file-row .btn 不折行、不被 flex 压窄',
  /\.file-row \.btn\{[^}]*white-space:nowrap;flex-shrink:0\}/.test(css), '');
check('9b .new-tag 不折行',
  /\.new-tag\{[^}]*white-space:nowrap\}/.test(css), '');
check('9c .project-file-name 单行省略',
  /\.project-file-row \.project-file-name\{[^}]*overflow:hidden;text-overflow:ellipsis;white-space:nowrap\}/.test(css), '');
check('9d 告警历史表桌面端按容器宽排布',
  /@media \(min-width:1000px\)\{\s*\.table-scroll table\.data-table\.data-table--alerts\{width:100%\}\s*\}/.test(css), '');
check('9e 历史表用上 data-table--alerts 类',
  inlineJs.includes('<table class="data-table data-table--alerts">'), '');
check('9f MutationObserver 监听 .page 类变化重渲染横幅',
  inlineJs.includes("new MutationObserver(() => renderAlertbar())")
  && inlineJs.includes("paneObserver.observe(p, { attributes: true, attributeFilter: ['class'] })"),
  '');

// ---------- 10. diff 范围 ----------
let diff = '';
try { diff = execSync(`diff -U0 ${BASE} ${FIXED}`, { encoding: 'utf8' }); }
catch (e) { diff = e.stdout || ''; } // diff 有差异时退出码为 1，输出在 stdout
const added = diff.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++'));
const removed = diff.split('\n').filter(l => l.startsWith('-') && !l.startsWith('---'));
const hunkRanges = [...diff.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)]
  .map(m => [Number(m[1]), Number(m[1]) + Number(m[2] || 1) - 1]);
const inRange = ([a, b]) =>
  (a >= 153 && b <= 158) || (a >= 209 && b <= 216) || (a >= 1734 && b <= 1734)
  || (a >= 1848 && b <= 1875) || (a >= 1928 && b <= 1938);
check('10 diff 只动四项相关处（CSS 两处、项目文件行、横幅去重、历史表）',
  hunkRanges.length > 0 && hunkRanges.every(inRange)
  && removed.length <= 8,
  `新增 ${added.length} 行、删除 ${removed.length} 行、hunks ${JSON.stringify(hunkRanges)}`);

// ---------- 11–15. 实测（子进程） ----------
function runPy(script, args, label) {
  const r = spawnSync('python3', [path.join(HERE, script), ...args],
    { cwd: ROOT, encoding: 'utf8', timeout: 600000 });
  const tail = (r.stdout || '').trim().split('\n').slice(-6).join('\n');
  console.log(tail);
  if (r.stderr) console.log(label + ' stderr: ' + String(r.stderr).slice(0, 300));
  return r.status === 0;
}
check('11 行为实测：四项度量全过（按钮单行/文件名省略+title/横幅 0 条/历史表不滚动）',
  runPy('probe_410.py', ['--html', 'console-v42-fix.html', '--tag', 'after', '--port', '18761'], 'probe'));
check('12 根因对照：直接改类切页后横幅立即清空、总览页横幅仍在',
  runPy('probe_rca.py', ['--html', 'console-v42-fix.html', '--out', 'probe_410_rca_after.json', '--port', '18762'], 'rca'));
check('13 临界点：1360–1600 全档版本按钮单行',
  runPy('probe_breakpoint.py', ['--html', 'console-v42-fix.html', '--out', 'probe_410_breakpoint_after.json', '--port', '18763'], 'breakpoint'));
check('14 三档视口回归：3840/2560/390 共 24 项全过',
  runPy('regression_410.py', [], 'regression'));
check('15 页面高度实测：限值内且与基线一致',
  runPy('height_410.py', [], 'height'));

// ---------- 写结果 ----------
const summary = { pass, fail, total: pass + fail, results,
  baseline: 'console.html (146367 bytes, sha256 43212d54…edd6c)',
  fixed: 'console-v42-fix.html' };
fs.writeFileSync(path.join(HERE, 'test_410_results.json'),
  JSON.stringify(summary, null, 2), 'utf8');
console.log(`\n${pass}/${pass + fail} 通过`);
process.exit(fail ? 1 : 0);
