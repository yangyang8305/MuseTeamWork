// 任务 #342 桩测试：诊断快照查看界面（控制台新标签页）。
// 运行：node tests/test_console_diagnosis_ui.mjs（在 work-342 目录下）
// 不起服务端、不联网：读 console-diagnosis-ui.html，抽出内联 <script>，
// 取其中的纯渲染函数 diagListHtml / diagSnapshotHtml（只依赖 esc/jst/ago/secs）
// 在沙箱里跑桩数据断言；另做结构、接线、语法与 diff 范围检查。
// 覆盖（10 项）：
//   标签页与面板存在且不在总览页内；列表渲染两条快照（时间/成员/原任务号/
//   trigger/新任务号）；行带 data-file 文件名；抽屉九项字段齐全
//   （20 条最近事件与 10 条心跳采样全量渲染）；附加字段 to/newTaskId/reason；
//   空列表空态；取数接线（GET /api/diagnosis 与 /api/ws/file?path=diagnosis/）；
//   内联 JS node --check 通过；与 v23 的 diff 只动诊断快照相关处；HTML 转义。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let rejections = 0;
process.on('unhandledRejection', () => { rejections++; });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, '..');
const UI_FILE = path.join(WORK, 'console-diagnosis-ui.html');
const V23_FILE = path.join(WORK, 'console-v23.html');

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

// ---------- 读基线与新界面 ----------
const html = fs.readFileSync(UI_FILE, 'utf8');
const v23 = fs.readFileSync(V23_FILE, 'utf8');
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
check('内联 script 块可抽出', Boolean(scriptMatch));
const script = scriptMatch ? scriptMatch[1] : '';

// ---------- 抽纯函数进沙箱 ----------
function extractConst(src, name) {
  // esc/jst/ago/secs 均为单行 const（含分号的字符串字面量），按整行抽取
  const line = src.split('\n').find((l) => l.startsWith(`const ${name} = `));
  return line || null;
}
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) return null;
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const parts = ['esc', 'jst', 'ago', 'secs'].map((n) => extractConst(script, n));
const fns = ['diagListHtml', 'diagSnapshotHtml'].map((n) => extractFn(script, n));
check('纯渲染函数可抽出（esc/jst/ago/secs/diagListHtml/diagSnapshotHtml）',
  parts.every(Boolean) && fns.every(Boolean));
const sandbox = new Function([...parts, ...fns,
  'return { diagListHtml, diagSnapshotHtml };'].join('\n'))();
const { diagListHtml, diagSnapshotHtml } = sandbox;

// ---------- 桩数据：两条快照与空列表 ----------
const isoAgo = (ms) => new Date(Date.now() - ms).toISOString();
const snap1 = {
  at: isoAgo(5 * 60 * 1000), agent: 'worker-01', taskId: 261, trigger: 'member-silent',
  silentSeconds: 3720, lastSeen: isoAgo(3720 * 1000),
  recentEvents: Array.from({ length: 20 }, (_, i) => ({
    seq: 1000 + i, at: isoAgo((20 - i) * 60 * 1000), actor: 'worker-01',
    type: 'task.claimed', summary: '事件摘要' + (i + 1),
  })),
  heartbeatTail: Array.from({ length: 10 }, (_, i) => ({
    at: isoAgo((10 - i) * 240 * 1000), name: 'worker-01', lastSeenAt: isoAgo(3720 * 1000),
  })),
  openTasks: [
    { id: 261, title: '原任务标题', claimedAt: isoAgo(3600 * 1000) },
    { id: 259, title: '另一未完成任务', claimedAt: null },
  ],
  to: 'worker-02', newTaskId: 263, reason: '静默超 30 分钟，自动改派',
};
const snap2 = {
  at: isoAgo(2 * 60 * 60 * 1000), agent: 'worker-02', taskId: 250, trigger: 'task-stuck',
  silentSeconds: 180, lastSeen: isoAgo(180 * 1000),
  recentEvents: [
    { seq: 900, at: isoAgo(10 * 60 * 1000), actor: 'worker-02', type: 'task.claimed', summary: '领取任务' },
    { seq: 901, at: isoAgo(9 * 60 * 1000), actor: 'worker-02', type: 'task.progress', summary: '进度上报' },
    { seq: 902, at: isoAgo(8 * 60 * 1000), actor: 'worker-02', type: 'task.stuck', summary: '任务停滞' },
  ],
  heartbeatTail: [
    { at: isoAgo(4 * 60 * 1000), name: 'worker-02', lastSeenAt: isoAgo(180 * 1000) },
    { at: isoAgo(8 * 60 * 1000), name: 'worker-02', lastSeenAt: isoAgo(180 * 1000) },
  ],
  openTasks: [{ id: 250, title: '停滞任务', claimedAt: isoAgo(3 * 60 * 60 * 1000) }],
  to: 'worker-01', newTaskId: 251, reason: '含 <b>加粗</b> 与 <img src=x onerror=alert(1)> 的原因',
};
const list2 = [
  { file: 'diagnosis-20261201T120000Z-261.json', at: snap1.at, agent: 'worker-01', taskId: 261, trigger: 'member-silent', newTaskId: 263 },
  { file: 'diagnosis-20261201T100000Z-250.json', at: snap2.at, agent: 'worker-02', taskId: 250, trigger: 'task-stuck', newTaskId: 251 },
];

// ---------- 1. 标签页与面板存在，且不在总览页内 ----------
const tabOk = /<button class="tab" data-tab="diagnosis">诊断快照<\/button>/.test(html);
const paneStart = html.indexOf('<div class="pane" data-pane="diagnosis">');
const overviewStart = html.indexOf('<div class="pane on" data-pane="overview">');
const overviewEnd = html.indexOf('<div class="pane" data-pane="alerts">');
check('诊断快照标签页与面板存在，且面板不在总览页内',
  tabOk && paneStart > 0 && paneStart > overviewStart && paneStart > overviewEnd,
  tabOk ? '' : 'tab 按钮缺失');

// ---------- 2. 列表渲染两条快照 ----------
const listHtml = diagListHtml(list2);
check('列表渲染两条快照：时间/成员/原任务号/trigger/新任务号齐全',
  listHtml.includes('worker-01') && listHtml.includes('worker-02')
  && listHtml.includes('#261') && listHtml.includes('#250')
  && listHtml.includes('member-silent') && listHtml.includes('task-stuck')
  && listHtml.includes('#263') && listHtml.includes('#251')
  && listHtml.includes('2026'), listHtml.slice(0, 200));

// ---------- 3. 行带 data-file 文件名 ----------
check('列表行带 data-file 文件名（点行可开抽屉）',
  listHtml.includes('data-file="diagnosis-20261201T120000Z-261.json"')
  && listHtml.includes('data-file="diagnosis-20261201T100000Z-250.json"')
  && script.includes("querySelectorAll('.diag-row')")
  && script.includes('openDiagnosisSnapshot(el.dataset.file)'));

// ---------- 4. 抽屉九项字段 ----------
const drawer1 = diagSnapshotHtml(snap1);
const nineOk = drawer1.includes('worker-01') && drawer1.includes('#261')
  && drawer1.includes('member-silent') && drawer1.includes('62 分 0 秒')
  && drawer1.includes('最近事件（20 条）') && drawer1.includes('事件摘要1')
  && drawer1.includes('事件摘要20') && drawer1.includes('心跳采样（10 条）')
  && drawer1.includes('未完成任务（2 个）') && drawer1.includes('#259')
  && drawer1.includes('另一未完成任务');
check('抽屉九项字段齐全（at/agent/taskId/trigger/静默时长/最后出现/20条事件/10条心跳/未完成任务）',
  nineOk, drawer1.slice(0, 300));
const drawer2 = diagSnapshotHtml(snap2);
check('抽屉渲染第二条快照：3 条事件与 2 条心跳全量显示',
  drawer2.includes('最近事件（3 条）') && drawer2.includes('任务停滞')
  && drawer2.includes('心跳采样（2 条）') && drawer2.includes('#250'));

// ---------- 5. 附加字段 to/newTaskId/reason ----------
check('抽屉附加字段 to/newTaskId/reason 显示',
  drawer1.includes('worker-02') && drawer1.includes('#263')
  && drawer1.includes('静默超 30 分钟，自动改派'));

// ---------- 6. 空态 ----------
const emptyHtml = diagListHtml([]);
check('空列表显示空态，不渲染表格', emptyHtml.includes('暂无诊断快照') && !emptyHtml.includes('<table>'));

// ---------- 7. 取数接线 ----------
check('取数接线：GET /api/diagnosis 取列表，抽屉经 /api/ws/file?path=diagnosis/<文件> 取全文',
  script.includes("fetch('/api/diagnosis')")
  && script.includes("'/api/ws/file?path=' + encodeURIComponent('diagnosis/' + file)")
  && script.includes('JSON.parse(await r.text())')
  && script.includes('Array.isArray(d.snapshots)'));

// ---------- 8. 内联 JS 语法 ----------
const tmpJs = path.join(HERE, '.inline-check.diagnosis-ui.tmp.js');
fs.writeFileSync(tmpJs, script);
const chk = spawnSync('node', ['--check', tmpJs], { encoding: 'utf8' });
fs.unlinkSync(tmpJs);
check('内联 JS node --check 通过', chk.status === 0, chk.stderr || '');

// ---------- 9. 与 v23 diff 只动诊断快照相关处 ----------
// 可逆检查：从新 HTML 里去掉 5 处诊断插入（tab 按钮、面板、JS 块、
// 刷新调用、启动调用），应与 v23 逐字节一致。
let stripped = html;
stripped = stripped.replace('  <button class="tab" data-tab="diagnosis">诊断快照</button>\n', '');
const paneOpen = stripped.indexOf('  <div class="pane" data-pane="diagnosis">');
const paneClose = stripped.indexOf('  <div class="pane" data-pane="member">', paneOpen);
stripped = paneOpen >= 0 && paneClose > paneOpen
  ? stripped.slice(0, paneOpen) + stripped.slice(paneClose) : 'PANE-NOT-FOUND';
const jsOpen = stripped.indexOf('/* ---------- diagnosis snapshots (#342) ---------- */');
const jsClose = stripped.indexOf('/* ---------- templates ---------- */', jsOpen);
stripped = jsOpen >= 0 && jsClose > jsOpen
  ? stripped.slice(0, jsOpen) + stripped.slice(jsClose) : 'JS-NOT-FOUND';
stripped = stripped.replace(
  'loadAuditLog(); loadDiagnosis(); if (detailMember)',
  'loadAuditLog(); if (detailMember)');
stripped = stripped.replace(
  'loadSilences(); loadAuditLog(); loadDiagnosis();',
  'loadSilences(); loadAuditLog();');
check('与 v23 diff 只动诊断快照相关处：去掉 5 处诊断插入后与 v23 逐字节一致',
  stripped === v23, stripped === v23 ? '' : `还原后长度 ${stripped.length}，v23 长度 ${v23.length}`);

// ---------- 10. HTML 转义 ----------
check('HTML 转义：原因里的标签原文输出，不执行',
  !drawer2.includes('<b>加粗</b>') && !drawer2.includes('<img src=x')
  && drawer2.includes('&lt;b&gt;加粗&lt;/b&gt;'));

console.log(`\n${pass} passed, ${fail} failed, ${rejections} unhandled rejections`);
process.exitCode = fail || rejections ? 1 : 0;
