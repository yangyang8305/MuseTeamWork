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
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
// #1891 候选：历史快照 console-v42-fix.html 已退役，静态规格改测现行
// console/console.html（回落根 console.html）；CONSOLE_HTML 显式指定
// 指错响亮失败。浏览器实测节（11–15）默认门控关闭（原每节
// spawnSync timeout=600000，全套并行必超时），CONSOLE_BROWSER_TESTS=1
// 才跑且脚本缺失响亮失败，不假绿。
function resolveHtml(explicit) {
  if (explicit) {
    const p = path.resolve(explicit);
    if (!fs.existsSync(p)) throw new Error(`CONSOLE_HTML 不存在：${p}`);
    return p;
  }
  for (const cand of [path.join(ROOT, 'console', 'console.html'),
                      path.join(ROOT, 'console.html')]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error('现行 console.html 缺失：console/console.html 与 console.html 皆无');
}
const FIXED = resolveHtml(process.env.CONSOLE_HTML);
const BASE = process.env.BASE_HTML ? path.resolve(process.env.BASE_HTML) : null;
const BROWSER = process.env.CONSOLE_BROWSER_TESTS === '1';
let skip = 0;
function checkSkip(name, why) {
  skip++; results.push({ name, ok: null, detail: why });
  console.log(`SKIP ${name}（${why}）`);
}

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
const baseHtml = BASE && fs.existsSync(BASE) ? fs.readFileSync(BASE, 'utf8') : null;
const inlineJs = fixedHtml.match(/<script>([\s\S]*)<\/script>/)[1];
const baseInlineJs = baseHtml ? baseHtml.match(/<script>([\s\S]*)<\/script>/)[1] : '';

// ---------- 1. 内联 JS 语法 ----------
const inlineTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'test410-'));
fs.writeFileSync(path.join(inlineTmp, 'inline.js'), inlineJs);
let syntaxOk = false, syntaxErr = '';
try {
  execSync('node --check inline.js', { cwd: inlineTmp, stdio: 'pipe' });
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
// #1891：现行 fmtTs 经 timeHtml 显示相对时间、title 带绝对时间（#951），
// 依赖链逐件抽取，缺任一件响亮失败。
for (const name of ['const fmtTimeAbs', 'const fmtTimeRel', 'const timeHtml', 'const ALERT_KIND_ZH']) {
  const src = fnBody(inlineJs, name);
  if (!src) throw new Error('未找到 ' + name);
  vm.runInContext(src + ';', ctx);
}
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
  let alertbarOpen = false;
`, ctx);
for (const fn of ['function alertLevelHtml', 'function alertKindLabel', 'function alertSecretPath', 'function renderAlertbar',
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
check('2 用量页：合并横幅含全部告警（#775 现行规格，不再按页过滤）',
  barHtml().includes('当前告警 3 条（严重 1 · 注意 2）')
  && (barHtml().match(/用量突增/g) || []).length === 2
  && barHtml().includes('长时间无响应'),
  barHtml().slice(0, 200));
setPage('usage'); setActiveTab('overview'); render(); // 直接改类切页
check('3 直接改类切页、activeTab 脱节：横幅仍含全部告警（无过滤可脱节）',
  barHtml().includes('当前告警 3 条') && barHtml().includes('长时间无响应'),
  barHtml().slice(0, 200));
setPage('overview'); setActiveTab('overview'); render();
check('4 总览页：横幅显示全部告警（含两条用量突增）',
  (barHtml().match(/用量突增/g) || []).length === 2
  && barHtml().includes('长时间无响应'),
  barHtml().slice(0, 200));
setAlerts([]); render();
check('5 负面边界：无告警时横幅为空',
  barHtml() === '', barHtml().slice(0, 200));
setAlerts([...SPIKE]); render();
check('5b 只有用量突增：计数注意 2、无严重级',
  barHtml().includes('当前告警 2 条（注意 2）')
  && !barHtml().includes('notice--critical'),
  barHtml().slice(0, 200));
setAlerts([...SPIKE, OTHER]);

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
check('7 首次/最后/清除三列不再 nowrap，绝对时间在 title 完整保留（#951 现行）',
  !rowHtml.includes('nowrap text-dim')
  && rowHtml.includes('首次 <span class="time-rel" title="2026-12-02 20:37:16">')
  && rowHtml.includes('最后 <span class="time-rel" title="2026-12-02 20:41:16">')
  && rowHtml.includes('清除：<span class="time-rel" title="2026-12-02 20:41:16">'),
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
  && projLine.includes('project-file-name"')
  && projLine.includes('title="${esc(f.path)}"'),
  (projLine || '').slice(0, 300));
const wsRowLine = inlineJs.split('\n').find(l => l.includes('data-versions='));
check('8b 工作区文件行仍是普通 .file-row（无 project 类，title 只带文件名）',
  !!wsRowLine && !wsRowLine.includes('project-file-row')
  && wsRowLine.includes('title="${esc(f.name)}"'),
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
try { diff = baseHtml ? execSync(`diff -U0 ${BASE} ${FIXED}`, { encoding: 'utf8' }) : ''; }
catch (e) { diff = e.stdout || ''; } // diff 有差异时退出码为 1，输出在 stdout
const added = diff.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++'));
const removed = diff.split('\n').filter(l => l.startsWith('-') && !l.startsWith('---'));
const hunkRanges = [...diff.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)]
  .map(m => [Number(m[1]), Number(m[1]) + Number(m[2] || 1) - 1]);
const inRange = ([a, b]) =>
  (a >= 153 && b <= 158) || (a >= 209 && b <= 216) || (a >= 1734 && b <= 1734)
  || (a >= 1848 && b <= 1875) || (a >= 1928 && b <= 1938);
if (baseHtml) {
  check('10 diff 只动四项相关处（CSS 两处、项目文件行、横幅去重、历史表）',
    hunkRanges.length > 0 && hunkRanges.every(inRange)
    && removed.length <= 8,
    `新增 ${added.length} 行、删除 ${removed.length} 行、hunks ${JSON.stringify(hunkRanges)}`);
} else {
  checkSkip('10 diff 只动四项相关处', '#1891 退役：历史基线快照已退役，现行规格见 1–9f');
}

// ---------- 11–15. 实测（子进程） ----------
function runPy(script, args, label) {
  if (!fs.existsSync(path.join(HERE, script))) {
    console.log(label + ' 浏览器脚本缺失：' + script);
    return false;
  }
  const r = spawnSync('python3', [path.join(HERE, script), ...args],
    { cwd: ROOT, encoding: 'utf8', timeout: 600000 });
  const tail = (r.stdout || '').trim().split('\n').slice(-6).join('\n');
  console.log(tail);
  if (r.stderr) console.log(label + ' stderr: ' + String(r.stderr).slice(0, 300));
  return r.status === 0;
}
if (BROWSER) {
  check('11 行为实测：四项度量全过（按钮单行/文件名省略+title/横幅 0 条/历史表不滚动）',
    runPy('probe_410.py', ['--html', 'console-v42-fix.html', '--tag', 'after', '--port', '18761'], 'probe'));
} else {
  checkSkip('11 行为实测：四项度量全过（按钮单行/文件名省略+title/横幅 0 条/历史表不滚动）', '浏览器节门控关闭，CONSOLE_BROWSER_TESTS=1 单独预算跑');
}
if (BROWSER) {
  check('12 根因对照：直接改类切页后横幅立即清空、总览页横幅仍在',
    runPy('probe_rca.py', ['--html', 'console-v42-fix.html', '--out', 'probe_410_rca_after.json', '--port', '18762'], 'rca'));
} else {
  checkSkip('12 根因对照：直接改类切页后横幅立即清空、总览页横幅仍在', '浏览器节门控关闭，CONSOLE_BROWSER_TESTS=1 单独预算跑');
}
if (BROWSER) {
  check('13 临界点：1360–1600 全档版本按钮单行',
    runPy('probe_breakpoint.py', ['--html', 'console-v42-fix.html', '--out', 'probe_410_breakpoint_after.json', '--port', '18763'], 'breakpoint'));
} else {
  checkSkip('13 临界点：1360–1600 全档版本按钮单行', '浏览器节门控关闭，CONSOLE_BROWSER_TESTS=1 单独预算跑');
}
if (BROWSER) {
  check('14 三档视口回归：3840/2560/390 共 24 项全过',
    runPy('regression_410.py', [], 'regression'));
} else {
  checkSkip('14 三档视口回归：3840/2560/390 共 24 项全过', '浏览器节门控关闭，CONSOLE_BROWSER_TESTS=1 单独预算跑');
}
if (BROWSER) {
  check('15 页面高度实测：限值内且与基线一致',
    runPy('height_410.py', [], 'height'));
} else {
  checkSkip('15 页面高度实测：限值内且与基线一致', '浏览器节门控关闭，CONSOLE_BROWSER_TESTS=1 单独预算跑');
}

// ---------- 16. 门控负面边界 ----------
let gateThrew = false;
try { resolveHtml(path.join(ROOT, 'no-such-console-1891.html')); } catch { gateThrew = true; }
check('16 负面边界：显式 CONSOLE_HTML 指错响亮失败不回落', gateThrew);

// ---------- 写结果 ----------
const summary = { pass, fail, skip, total: pass + fail + skip, results,
  fixed: FIXED, browser: BROWSER };
if (process.env.WRITE_RESULTS === '1') {
  fs.writeFileSync(path.join(HERE, 'test_410_results.json'),
    JSON.stringify(summary, null, 2), 'utf8');
}
console.log(`\n${pass} 通过 / ${fail} 红 / ${skip} 跳（分母 ${pass + fail + skip}）`);
process.exit(fail ? 1 : 0);
