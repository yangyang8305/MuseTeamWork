// #701 总览「当前告警」只留最高等级一条＋计数、其余折叠测试
// 用法：node tests/test_console_alert_summary_collapse.mjs [console.html 路径] [v79 基线路径]
//   不传路径时，默认读测试文件同级目录下的 console-701.html 与 console-v79.html；
//   若只有 base64 交付件，可先解码：base64 -d console-ui-701.html.b64 > console-701.html
//   对 v79 基线跑同一套，测试 1–4 应至少 4 项失败（基线直接列出最多 6 条、无折叠）。
// 静态检查 + vm 行为检查（抽取 renderOvAlerts，在桩 document 上实跑：
// 渲染、点「展开全部／收起」、重渲染模拟 10 秒刷新），不依赖浏览器与任何第三方包。
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Script, createContext } from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));
function resolveHtml(defName, arg) {
  if (arg) return arg;
  const cands = [path.join(here, '..', defName)];
  for (const c of cands) if (existsSync(c)) return c;
  console.error(`找不到 ${defName}，请传路径：node tests/test_console_alert_summary_collapse.mjs <console.html> [v79 基线]`);
  process.exit(2);
}
const htmlPath = resolveHtml('console-701.html', process.argv[2]);
const basePath = resolveHtml('console-v79.html', process.argv[3]);
const html = readFileSync(htmlPath, 'utf-8');
const baseline = readFileSync(basePath, 'utf-8');
const scriptOf = (h) => (h.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';
const results = [];
function test(name, fn) {
  let ok = false, detail = '';
  try { const r = fn(); ok = r === true; detail = typeof r === 'string' ? r : ''; }
  catch (e) { detail = '异常：' + e.message; }
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

/* ---------- 抽取 renderOvAlerts，用桩 DOM 在 vm 里实跑 ---------- */
function extractFn(script, name) {
  const start = script.indexOf(`function ${name}(){`);
  if (start < 0) return null;
  let i = script.indexOf('{', start);
  let depth = 0;
  for (; i < script.length; i++) {
    if (script[i] === '{') depth++;
    else if (script[i] === '}') { depth--; if (depth === 0) return script.slice(start, i + 1); }
  }
  return null;
}
// 桩 document：只实现 renderOvAlerts 用到的 $ / innerHTML / onclick。
const DRIVER_PRELUDE = `
var __registry = {};
var __box = {};
Object.defineProperty(__box, 'innerHTML', {
  set: function (v) {
    this._html = String(v);
    if (this._html.indexOf('id="ov-alerts-toggle"') !== -1) {
      __registry['ov-alerts-toggle'] = { onclick: null };
    } else {
      delete __registry['ov-alerts-toggle'];
    }
  },
  get: function () { return this._html || ''; }
});
__registry['ov-alert-list'] = __box;
function $(id) { return __registry[id] || null; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
var ovAlertsOpen = false;
var currentAlerts = [];
`;
const DRIVER_POSTLUDE = `
var __driver = {
  setAlerts: function (a) { currentAlerts = a; },
  reset: function () { ovAlertsOpen = false; },
  render: function () { renderOvAlerts(); },
  html: function () { return __box.innerHTML; },
  rows: function () { return (__box.innerHTML.match(/class="line-item"/g) || []).length; },
  hasToggle: function () { return !!__registry['ov-alerts-toggle']; },
  toggleLabel: function () { var m = __box.innerHTML.match(/id="ov-alerts-toggle">([^<]*)</); return m ? m[1] : null; },
  clickToggle: function () { var t = __registry['ov-alerts-toggle']; if (!t || !t.onclick) return false; t.onclick(); return true; },
  firstBadge: function () { var m = __box.innerHTML.match(/<span class="badge[^"]*">([^<]*)<\\/span>/); return m ? m[1] : null; },
  hasTitle: function (t) { return __box.innerHTML.indexOf(t) !== -1; }
};
`;
function buildDriver(script) {
  const fnSrc = extractFn(script, 'renderOvAlerts');
  if (!fnSrc) throw new Error('未找到 renderOvAlerts');
  const ctx = createContext({});
  new Script(DRIVER_PRELUDE + fnSrc + DRIVER_POSTLUDE).runInContext(ctx);
  return new Script('__driver').runInContext(ctx);
}
const driver = buildDriver(scriptOf(html));

/* ---------- 桩告警数据 ---------- */
const MIXED = [
  { level: 'warning', title: '注意告警A', detail: '详情A' },
  { level: 'critical', title: '严重告警B', detail: '详情B' },
  { level: 'warning', title: '注意告警C', detail: '详情C' },
];
const ALL_WARN = [
  { level: 'warning', title: '注意告警W1', detail: '' },
  { level: 'warning', title: '注意告警W2', detail: '' },
];
const EMPTY = '当前没有未清除的告警。';

/* 行为断言抽出，供测试 10 在 v79 基线上复用。 */
function checkDefaultOnly(d) {
  d.reset(); d.setAlerts(MIXED); d.render();
  if (d.rows() !== 1) return `折叠态应只留 1 行，实为 ${d.rows()} 行`;
  if (d.firstBadge() !== '严重') return `首行等级应为「严重」，实为 ${d.firstBadge()}`;
  if (!d.hasTitle('严重告警B')) return '折叠态首行不是最高等级的严重告警B';
  if (d.html().indexOf('共3条：严重1·注意2') === -1) return '未找到计数「共3条：严重1·注意2」';
  if (!d.hasToggle() || d.toggleLabel() !== '展开全部') return '缺少「展开全部」控制';
  return true;
}
function checkRestFolded(d) {
  d.reset(); d.setAlerts(MIXED); d.render();
  if (d.hasTitle('注意告警A') || d.hasTitle('注意告警C')) return '折叠态仍含其余告警标题';
  return true;
}
function checkExpandAll(d) {
  d.reset(); d.setAlerts(MIXED); d.render();
  if (!d.clickToggle()) return '点不到「展开全部」';
  if (d.rows() !== 3) return `展开后应列出 3 条，实为 ${d.rows()} 条`;
  for (const t of ['注意告警A', '严重告警B', '注意告警C']) if (!d.hasTitle(t)) return `展开后缺少 ${t}`;
  const h = d.html();
  if (!(h.indexOf('注意告警A') < h.indexOf('严重告警B') && h.indexOf('严重告警B') < h.indexOf('注意告警C'))) return '展开后顺序不是原顺序';
  if (d.toggleLabel() !== '收起') return '展开后按钮未变「收起」';
  return true;
}
function checkCollapseBack(d) {
  d.reset(); d.setAlerts(MIXED); d.render();
  d.clickToggle();
  if (!d.clickToggle()) return '点不到「收起」';
  if (d.rows() !== 1) return `收起后应回到 1 行，实为 ${d.rows()} 行`;
  if (!d.hasTitle('严重告警B')) return '收起后首行不是严重告警B';
  if (d.toggleLabel() !== '展开全部') return '收起后按钮未变回「展开全部」';
  return true;
}

// 1. 默认只留最高等级一条＋计数
test('默认只留最高等级一条＋计数：严重优先，计数「共3条：严重1·注意2」，有「展开全部」', () => checkDefaultOnly(driver));

// 2. 其余折叠
test('其余折叠：折叠态不含其余告警标题', () => checkRestFolded(driver));

// 3. 展开列出全部
test('展开列出全部：点展开后 3 条全列出、顺序不变，按钮变「收起」', () => checkExpandAll(driver));

// 4. 收起恢复
test('收起恢复：再点收起回到只留最高等级一条', () => checkCollapseBack(driver));

// 5. 空态不变
test('空态不变：无告警时空态文案与基线逐字相同', () => {
  driver.reset(); driver.setAlerts([]); driver.render();
  const want = '<div class="text-dim" style="margin-top:8px">' + EMPTY + '</div>';
  if (driver.html() !== want) return `空态不符：${driver.html()}`;
  const inNew = (html.match(/当前没有未清除的告警。/g) || []).length;
  const inBase = (baseline.match(/当前没有未清除的告警。/g) || []).length;
  if (inNew !== inBase) return `空态文案出现次数改后 ${inNew}、基线 ${inBase}`;
  return true;
});

// 6. 刷新不丢折叠态
test('刷新不丢折叠态：展开/收起后重渲染状态不变，折叠态存于模块级 let 变量', () => {
  if (!/let ovAlertsOpen = false;/.test(scriptOf(html))) return '未找到模块级 let ovAlertsOpen = false';
  driver.reset(); driver.setAlerts(MIXED); driver.render();
  driver.clickToggle();
  driver.render(); // 模拟 10 秒主刷新重渲染
  if (driver.rows() !== 3) return `展开后刷新应仍 3 行，实为 ${driver.rows()} 行`;
  driver.clickToggle();
  driver.render();
  if (driver.rows() !== 1) return `收起后刷新应仍 1 行，实为 ${driver.rows()} 行`;
  return true;
});

// 7. 无严重时取第一条注意
test('无严重时取第一条注意：全注意时首条＋计数「共2条：注意2」', () => {
  driver.reset(); driver.setAlerts(ALL_WARN); driver.render();
  if (driver.rows() !== 1) return `应只留 1 行，实为 ${driver.rows()} 行`;
  if (!driver.hasTitle('注意告警W1')) return '首行不是第一条注意告警W1';
  if (driver.firstBadge() !== '注意') return `首行等级应为「注意」，实为 ${driver.firstBadge()}`;
  if (driver.html().indexOf('共2条：注意2') === -1) return '未找到计数「共2条：注意2」';
  return true;
});

// 8. 内联 JS 语法通过
test('内联 JS 语法通过（vm.Script 解析）', () => {
  const code = scriptOf(html);
  if (!code) return '未找到 <script>';
  new Script(code);
  return true;
});

// 9. 改动只动总览告警区
test('改动只动总览告警区：与 v79 diff 增删行只含告警区标记，顶部横幅与告警页源码未动', () => {
  const countLines = (h) => {
    const m = new Map();
    for (const l of h.split('\n')) m.set(l, (m.get(l) || 0) + 1);
    return m;
  };
  const base = countLines(baseline), next = countLines(html);
  const allowed = /ovAlertsOpen|renderOvAlerts|ov-alerts-toggle|currentAlerts|line-item|badge--bad|badge--warn|text-dim|link-button|共|严重|注意|展开全部|收起|当前没有未清除的告警|#701|折叠|总览|shown\.map\(row\)|crit|warn/;
  const structural = /^\s*[{}]\s*$/;
  const changed = [];
  for (const [l, n] of base) { const d = n - (next.get(l) || 0); for (let i = 0; i < d; i++) changed.push(l); }
  for (const [l, n] of next) { const d = n - (base.get(l) || 0); for (let i = 0; i < d; i++) changed.push(l); }
  if (!changed.length) return '与基线无任何差异，未改动';
  const bad = changed.filter((l) => !allowed.test(l) && !structural.test(l));
  if (bad.length) return `改动行超出总览告警区：${bad.slice(0, 3).join(' / ')}`;
  if (changed.length > 30) return `改动行数 ${changed.length}，超过 30 行上限`;
  const barNew = extractFn(scriptOf(html), 'renderAlertbar');
  const barBase = extractFn(scriptOf(baseline), 'renderAlertbar');
  if (barNew !== barBase) return '顶部横幅 renderAlertbar 被改动';
  if (!/id="alert-active"/.test(html)) return '告警页 #alert-active 丢失';
  return true;
});

// 10. v79 基线对照：同一套断言在基线上至少 4 项失败
test('v79 基线对照：测试 1–4 在基线上至少 4 项失败', () => {
  const baseDriver = buildDriver(scriptOf(baseline));
  const checks = [checkDefaultOnly, checkRestFolded, checkExpandAll, checkCollapseBack];
  const fails = checks.filter((fn) => fn(baseDriver) !== true).length;
  if (fails < 4) return `基线只失败 ${fails} 项，不足 4 项（断言可能未覆盖 v79 的无折叠现状）`;
  return true;
});

const passed = results.filter(r => r.ok).length;
console.log(`\n${passed}/${results.length} 通过 — ${htmlPath}（基线 ${basePath}）`);
if (passed !== results.length) {
  console.log('失败项：' + results.filter(r => !r.ok).map(r => r.name).join('；'));
  process.exit(1);
}
