// 任务 #352 桩测试：用量突增告警区（控制台用量页）。
// 运行：node tests/test_console_usage_spike.mjs（在 work-352 目录下）
// 不起服务端、不联网：读 console-usage-spike.html，抽出内联 <script>，
// 取其中的纯渲染函数 usageSpikeHtml / spikePoints（只依赖 esc）
// 在沙箱里跑桩数据断言；另做结构、接线、语法与 diff 范围检查。
// 覆盖（9 项）：
//   告警区存在于用量页内、不在总览页内；有突增告警时渲染成员名与上涨点数
//   （detail 文本解析与 points 数字字段两种来源）；无突增时显示“本周用量无突增”；
//   非用量突增 kind 与非 warning 级别被忽略；起止值 detail 原样显示；
//   取数接线（GET /api/alerts，switchTab 与 refresh 均调 loadUsageSpike）；
//   内联 JS node --check 通过；与基线 console.html 的 diff 只动用量页告警相关处；HTML 转义。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let rejections = 0;
process.on('unhandledRejection', () => { rejections++; });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, '..');
const UI_FILE = path.join(WORK, 'console-usage-spike.html');
const BASE_FILE = path.join(WORK, 'tests/fixtures/console-base.html'); // 中转共享区取回的 v25 基线原文（已核 sha256），勿用被改过的 console.html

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
  // esc 为单行 const，按整行抽取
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
const parts = ['esc'].map((n) => extractConst(script, n));
const fns = ['spikePoints', 'usageSpikeHtml'].map((n) => extractFn(script, n));
check('纯渲染函数可抽出（esc/spikePoints/usageSpikeHtml）',
  parts.every(Boolean) && fns.every(Boolean));
const sandbox = new Function([...parts, ...fns,
  'return { spikePoints, usageSpikeHtml };'].join('\n'))();
const { spikePoints, usageSpikeHtml } = sandbox;

// ---------- 桩数据 ----------
const spike1 = {
  level: 'warning', kind: '用量突增', agent: 'worker-01',
  title: '用量突增：worker-01',
  detail: 'worker-01 本周用量从 30% 涨到 42%，上涨 12 个百分点',
};
const spike2 = {
  level: 'warning', kind: '用量突增', agent: 'worker-02',
  title: '用量突增：worker-02', points: 15,
  detail: 'worker-02 本周用量从 20% 涨到 35%',
};
const otherKind = {
  level: 'warning', kind: '用量告警', agent: 'worker-01',
  title: '用量告警', detail: '上涨 9 个百分点',
};
const criticalSpike = {
  level: 'critical', kind: '用量突增', agent: 'worker-01',
  title: '用量突增：worker-01', detail: '上涨 20 个百分点',
};

// ---------- 1. 告警区在用量页内，不在总览页内 ----------
const usagePaneStart = html.indexOf('<div class="pane" data-pane="usage">');
const diagPaneStart = html.indexOf('<div class="pane" data-pane="diagnosis">');
const spikeIdx = html.indexOf('id="usage-spike"');
check('用量突增告警区存在于用量页内、不在总览页内',
  usagePaneStart > 0 && spikeIdx > usagePaneStart && spikeIdx < diagPaneStart
  && html.includes('<h2>用量突增告警</h2>'),
  'spikeIdx=' + spikeIdx + ' usagePaneStart=' + usagePaneStart);

// ---------- 2. 有突增告警时渲染成员名与上涨点数 ----------
const out1 = usageSpikeHtml([spike1]);
check('有突增告警时渲染成员名与上涨点数（detail 文本解析）',
  out1.includes('worker-01') && out1.includes('12 个百分点') && out1.includes('用量突增'),
  out1.slice(0, 200));
const out2 = usageSpikeHtml([spike2]);
check('有突增告警时渲染成员名与上涨点数（points 数字字段）',
  out2.includes('worker-02') && out2.includes('15 个百分点'), out2.slice(0, 200));
check('spikePoints 两种来源一致（detail 解析 12，points 字段 15）',
  spikePoints(spike1) === 12 && spikePoints(spike2) === 15);

// ---------- 3. 无突增时显示“本周用量无突增” ----------
check('无突增告警时显示“本周用量无突增”（空数组 / 只有其他 kind）',
  usageSpikeHtml([]).includes('本周用量无突增')
  && usageSpikeHtml([otherKind]).includes('本周用量无突增')
  && !usageSpikeHtml([otherKind]).includes('worker-01'));

// ---------- 4. 非用量突增 kind 与非 warning 级别被忽略 ----------
check('非用量突增 kind 与非 warning 级别被忽略',
  usageSpikeHtml([otherKind, criticalSpike]).includes('本周用量无突增')
  && !usageSpikeHtml([otherKind, criticalSpike]).includes('alert warning'));

// ---------- 5. 起止值 detail 原样显示 ----------
check('起止值 detail 原样显示',
  out1.includes('从 30% 涨到 42%') && out2.includes('从 20% 涨到 35%'));

// ---------- 6. 取数接线 ----------
check('取数接线：loadUsageSpike 调 GET /api/alerts，switchTab 与 refresh 均调 loadUsageSpike',
  script.includes('async function loadUsageSpike')
  && script.includes("fetch('/api/alerts')")
  && script.includes("if (name === 'usage') { loadUsageHistory(); loadWsUsage(); loadUsageSpike(); }")
  && script.includes('loadAlerts(); loadUsageSpike(); loadReview(false)'));

// ---------- 7. 内联 JS 语法 ----------
const tmpJs = path.join(HERE, '.inline-check.usage-spike.tmp.js');
fs.writeFileSync(tmpJs, script);
const chk = spawnSync('node', ['--check', tmpJs], { encoding: 'utf8' });
fs.unlinkSync(tmpJs);
check('内联 JS node --check 通过', chk.status === 0, chk.stderr || '');

// ---------- 8. 与基线 diff 只动用量页告警相关处 ----------
// 可逆检查：从新 HTML 里去掉 4 处用量突增告警插入（用量页 section、JS 块、
// switchTab 接线、refresh 接线），应与基线 console.html 逐字节一致。
let stripped = html;
stripped = stripped.replace('    <section><h2>用量突增告警</h2><div class="scrollbox" id="usage-spike" style="max-height:48px"><span class="muted">读取中…</span></div></section>\n', '');
const jsOpen = stripped.indexOf('/* ---------- usage spike alerts (#352) ---------- */');
const jsClose = stripped.indexOf('/* ---------- alert history & silence ---------- */', jsOpen);
stripped = jsOpen >= 0 && jsClose > jsOpen
  ? stripped.slice(0, jsOpen) + stripped.slice(jsClose) : 'JS-NOT-FOUND';
stripped = stripped.replace(
  "if (name === 'usage') { loadUsageHistory(); loadWsUsage(); loadUsageSpike(); } // 切到用量页时重画（画布在隐藏面板里量不到宽）并刷新工作区用量与突增告警",
  "if (name === 'usage') { loadUsageHistory(); loadWsUsage(); } // 切到用量页时重画（画布在隐藏面板里量不到宽）并刷新工作区用量");
stripped = stripped.replace(
  'loadAlerts(); loadUsageSpike(); loadReview(false)',
  'loadAlerts(); loadReview(false)');
check('与基线 diff 只动用量页告警相关处：去掉 4 处插入后与基线逐字节一致',
  stripped === base, stripped === base ? '' : '还原后长度 ' + stripped.length + '，基线长度 ' + base.length);

// ---------- 9. HTML 转义 ----------
const evil = usageSpikeHtml([{
  level: 'warning', kind: '用量突增',
  agent: '<img src=x onerror=alert(1)>', title: 'x',
  detail: '上涨 12 个百分点 <b>加粗</b>',
}]);
check('HTML 转义：成员名与 detail 里的标签原文输出，不执行',
  !evil.includes('<img src=x') && !evil.includes('<b>加粗</b>')
  && evil.includes('&lt;img src=x') && evil.includes('&lt;b&gt;加粗&lt;/b&gt;'));

console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + rejections + ' unhandled rejections');
process.exitCode = fail || rejections ? 1 : 0;
