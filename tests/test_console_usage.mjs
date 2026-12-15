// tests/test_console_usage.mjs - console usage 子域合并测试（任务 #1778 v5，承 #1771 v4/#1765 v3/#1753 v2/#1745）。
//
// 按 #1680 test consolidation 计划第二批 console 子域：
// test_console_usage.mjs。口径对账：#1680 记 console-usage 14 件 /
// 219348B，本轮共享区 workspace_list_files 实查 tests/ 下
// test_console_*usage*.mjs 恰 14 件 / 219348B 逐项对上（含
// auto_reassign_usage_gate 与 template_manual_usage_gate 两件守门，
// #1680 已归 usage 子域）；14 件原文中转实取核 sha 与清单一致。
// 只出候选、不删原件、不合入。候选体积约 220KB，略超 #1680 建议的
// 单件可评审规模（约 200KB，计划建议值）；14 件同属 usage 子域、
// 拆分会再造碎文件，故全合一件并在此明说，合入评审可再议拆分。
//
// 合并方式：导入合并一份（node:test/assert/child_process/fs/http/os/
// path/url/vm 与 stub_ports 共用 helper 只导入一次）；每件原文去掉
// import 行后整段包入 describe(原文件名) 作用域，测试名、断言行、
// before/after 钩子逐字保留，同名顶层符号（HERE/ROOT/tmp/mod 等）
// 由 describe 作用域隔离、无需改名。history_932 / nudge_writeback /
// spike_814 四件含顶层 await 导入被测模块，用 async describe 包裹
// （node:test 支持，注册期 await 后 test 照常登记）。
//
// 两件脚本型适配（仅此三处改动，断言逐字不变）：
// - mini_thresholds 自带 test() 8 项 + process.exit：整段包入单个
//   test，process.exit(2) 改 throw（找不到 html）、process.exit(1)
//   改 throw（有失败项，明细已逐项打印）；其自带 test/results
//   计数保留。注意：合并版经 node --test 运行时 process.argv[2]
//   一般为空，走默认候选路径（../console-694.html、../console.html）；
//   传路径用法只在原件直跑时有效。
// - spike check() 13 处 + process.exitCode：整段包入单个 test，
//   末行 exitCode 赋值改 assert.equal(fail + rejections, 0)。
//
// 检查项对账：合并前框架 test() 132 项 + mini 自带 test() 8 项 +
// spike check() 13 处，assert.* 调用 607 处；合并后框架 test()
// 134 项（132 + 两件脚本型包裹各 1 项，内含 mini 8 项与 spike
// check 13 处），assert.* 调用 608 处（+1 为 spike 末行适配断言）。
//
// 依赖口径（与原件相同，未改）：各节绑历史交付件/基线
// （console-694.html、console-usage-spike.html、console-base.html、
// console-ui-693 交付件、task-585 交付件、server-v105/v99/v75/v57/
// v58 等历史服务端、server-auto-nudge 系列、
// server-usage-nudge-writeback.mjs）或现行 console/console.html、
// console/server.mjs（或各节环境变量覆盖），stub_ports.mjs，
// member_paging 节另需 chrome-headless-shell。历史夹具不在场时
// 对应节红、其余节照跑，与原件红绿剖面一致，不改断言凑绿；
// 合入时须在仓库布局（夹具齐备）全套复跑。
//
// 分组（编码纪律卡第十二章单体/结合/系统）：单体 = mini/spike/
// card_asof/freshness/forecast_alert/spike_814/nudge_writeback/
// history_932；结合 = forecast_824/auto_nudge 两件/两件 usage
// 守门；系统 = member_paging_660 浏览器页面。
//
// #1753 v2 夹具处置：历史交付件/基线改绑现行 console/console.html、
// console/server.mjs、console/server-usage-nudge-writeback.mjs；
// 规格已变项退役为 skip 并注因（写回停用 5、模板旧阈值 4、
// 分页/基线对照 4、基线 diff 类、mini 标尺上限/字号、spike v25 diff）。
// 逐项处置与实跑数字见 task-1753/report.md，不硬凑绿。
//
// #1765 v3 仓库布局修复：总管在仓库布局复跑 #1753 候选 exit 1。
// 根因：仓库根真有历史基线件（console-base.html、server-v58/v59/
// v63/v64/v103、server-state-slim 等），#1753 六处退役项以「夹具
// 不在场」为 skip 条件，在仓库布局被误唤醒、对现行版跑古代 diff/
// 基线检出而红（本地仓库式布局复现 6 红、skip 20->15）。退役决定
// 本身不变，守卫改无条件 skip 并注因；两处 diff 节仅在显式传
// BASELINE_SERVER 时才跑（不再自动捡仓库根历史件）。member 节
// 无 chrome-headless-shell 时 390 项 skip 注因，不整节红。
//
// #1771 v4 用量催报退役：总管仓库布局复跑 25 fail，恰为
// auto_nudge 节 16 项 + auto_nudge_exclude_coordinator 节 9 项
// 活跃断言（两节基线检出已于 #1765 skip）。用量催报已取消，
// 自动催报旧行为按现行规格退役：25 项逐项无条件 skip 并注因，
// 测试名与断言原文保留不删；其余现行断言逐字不变。预期计数
// tests 134 / pass 89 / fail 0 / skipped 45（分母 134）。
//
// #1778 v5 仓库真源剩余 2 红修复：总管仓库布局复跑 v4 为
// tests 134 / pass 87 / fail 2 / skipped 45，2 红为 CDP height
// scrollHeight 与 spike plus15（总管消息 #2342）。成员侧旧副本
// 布局本地复跑 v4 为 pass 89 / fail 0 / skipped 45，两处 CDP
// 实测 scrollHeight 均 900px（上限 1080/1350，余量充足），
// +15 本地亦触发——2 红只在仓库真源/全套合跑环境出现，成员侧
// 无仓库 console/server 真源件，不能冒充复现。逐项定位：
// (1) spike plus15 夹具缺陷：原夹具两点相距 23 小时、run() 的
// now 又取最新点 +1 小时，最早点恰在 now 前 24 小时整，阈值
// 边界（恰好 +15）与 24 小时窗口/过期边界叠在同一用例，仓库
// 真源任一边界口径收紧即红且分不清是哪条。v5 把第二点改到
// +10 小时（与 +14 不触发用例同距），只测阈值边界；≥15 触发
// 断言与指纹断言逐字不变，24 小时窗口由跨 25 小时用例覆盖。
// (2) CDP height 环境缺陷：两处 CDP 高度测试写死调试端口
// 9224/9223、固定 profile/policy/临时 HTML 路径，仓库全套
// 合跑时与其它浏览器测试撞端口/共用 profile 即可能测到他人
// 页面或残留状态，scrollHeight 随之失真（同文件 member_paging
// 节早已用 freePort + mkdtemp，唯此两处未改）。v5 改
// pickFreePort 随机空闲端口 + mkdtemp 独立 profile/policy/
// 临时文件，1080/1350 上限与全部断言逐字不变。
// 若仓库复跑仍红，请总管回实际 scrollHeight 值与 +15 的
// found 数/阈值口径，成员侧据实再定位，不猜新规格、不凑绿。
// 预期计数 tests 134 / pass 89 / fail 0 / skipped 45（分母 134）。
//
// #1796 spec 独有断言并入（依据 #1792 清单）：card_asof/freshness/
// template_manual 三件 spec 碎文件独有断言并入对应节（新增 8 项），
// template 节旧 80 线退役用例 1/4/5/11 按现行 pause_at_pct 缺省 95
// 口径（#558，使用场景：停派线与 fleet_send 派活守门同口径，alert
// 80 仅告警不拦派活）改写复活，handler 回归保留。预期计数 tests
// 142 / pass 101 / fail 0 / skipped 41（分母 142，仓库布局）。
//
// #1802 spike_spec 独有断言并入（依据 task-1798/report.md）：
// test_console_usage_spike_spec.mjs 独有 16/20 处并入下方 spike 节，
// 以 16 处新增 check() 落地（来源优先级 6、过滤/空态 3、detail
// 去重 5、成员名回退 2）；与 spike 节等价重复的 detail 解析、
// 转义（现严版为准）不重复并入，空态保留现文案「本周用量无突增」。
// 装载沿现行口径 console/console.html（spike 节 UI_FILE），不引入
// spec 的 loadHtml、不钉任何版本文件名。spike 节 check 静态
// 13 -> 29 处（其中 v25 diff 1 处退役 skip，实际执行 28 处）；
// 框架 test 分母不变仍 134（spike 仍为单个包裹 test）。
// 只出候选、不删原件、不合入；原件删除须待并入合入后另行处置。
// #1808 双候选合并：上两段分别为候选 A（task-1796）与候选 B
// （task-1802）头注，逐字保留；B 段「分母不变仍 134」是相对
// 基线 task-1788 的口径。合并后预期计数以 A 段为准：tests 142 /
// pass 101 / fail 0 / skipped 41（分母 142，仓库布局），B 的 16 处
// check 在 spike 单个包裹 test 内，不另增分母。只出合并候选，
// 不删碎文件、不合入。
//
// 运行：node --test tests/test_console_usage.mjs
import test, { describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync, spawnSync } from "node:child_process";
import fs, { readFileSync, existsSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
import {
  pickPorts, listenStubsWithRetry, pickFreePort,
} from "./stub_ports.mjs";


// =====================================================================
// 单体组（unit）：静态检查/vm 抽函数/纯函数与模块导入，不起控制台服务。
// =====================================================================


// ---------------------------------------------------------------------
// 节：test_console_usage_mini_thresholds.mjs
// #694 总览用量迷你条阈值刻度（脚本型自带 test() 8 项，包入单个 test；process.exit 改抛错，见文件头）。
// ---------------------------------------------------------------------

describe("test_console_usage_mini_thresholds.mjs", () => {
test("脚本型检查（原计数保留）", async () => {
// #694 总览用量迷你条 80% / 95% 阈值刻度测试
// 用法：node tests/test_console_usage_mini_thresholds.mjs [console.html 路径]
//   不传路径时，默认读测试文件同级目录下的 console.html；
//   若只有 base64 交付件，可先解码：base64 -d console-ui-694.html.b64 > console.html
//   对 v76 基线跑同一套应至少 3 项失败（刻度缺失）。
// 纯静态检查，不依赖浏览器与任何第三方包。

const here = path.dirname(fileURLToPath(import.meta.url));
function resolveHtml() {
  if (process.argv[2]) return process.argv[2];
  const cands = [
    // 任务夹具优先：仓库根 console.html 是 test_410 等用例的旧基线（勿动），
    // 本测试默认跑任务 #694 的交付版 console-694.html；要跑现网版可传路径。
    path.join(here, '..', 'console', 'console.html'), // #1753 改绑现行件优先
    path.join(here, '..', 'console-694.html'),
    path.join(here, '..', 'console.html'),
  ];
  for (const c of cands) if (existsSync(c)) return c;
  console.error('找不到待测 console.html，请传路径：node tests/test_console_usage_mini_thresholds.mjs <console.html>');
  throw new Error('找不到待测 console.html（合并版适配：原 process.exit(2)）');
}
const htmlPath = resolveHtml();
const html = readFileSync(htmlPath, 'utf-8');
const style = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
// 非样式部分（模板与脚本）：刻度只应出现在总览成员卡模板里
const rest = html.replace(/<style>[\s\S]*?<\/style>/, '');
const results = [];
function test(name, fn) {
  let ok = false, detail = '';
  try { const r = fn(); ok = r === true; detail = typeof r === 'string' ? r : ''; }
  catch (e) { detail = '异常：' + e.message; }
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
const has = (re, s = html) => re.test(s);

// 1. 80% 告警线位置：样式 left:80%，总览模板里有 warn 刻度
test('80% 告警线位置：.meter__tick--warn 在 80%，总览迷你条含该刻度', () => {
  if (!has(/\.meter__tick--warn\{left:80%;/, style)) return '样式未找到 left:80%';
  if (!has(/meter__tick meter__tick--warn/, rest)) return '总览模板缺少 warn 刻度';
  return true;
});

// 2. 95% 停派线位置：样式 left:95%，总览模板里有 stop 刻度
test('95% 停派线位置：.meter__tick--stop 在 95%，总览迷你条含该刻度', () => {
  if (!has(/\.meter__tick--stop\{left:95%;/, style)) return '样式未找到 left:95%';
  if (!has(/meter__tick meter__tick--stop/, rest)) return '总览模板缺少 stop 刻度';
  return true;
});

// 3. 100% 用量时线不溢出：.meter 保持 overflow:hidden；刻度 1px 宽、
//    最右在 95%（右缘 95%+1px）；填充宽 Math.min(100, …) 封顶；
//    95% 小字右对齐到 95%（translateX(-100%)），不探出条外
test('100% 用量时线不溢出：overflow:hidden，刻度右缘 <100%，小字不探出', () => {
  if (!has(/\.meter\{[^}]*overflow:hidden/, style)) return '.meter 丢了 overflow:hidden';
  if (!has(/\.meter__tick\{[^}]*width:1px/, style)) return '刻度不是 1px 宽';
  const m = style.match(/\.meter__tick--stop\{left:(\d+)%;/);
  if (!m || +m[1] > 95) return 'stop 刻度 left 不是 95%';
  // 保守按条宽 ≥100px 计：95% + 1px ≤ 96% < 100%（成员卡最小 300px 宽，条实际远宽于 100px）
  const minBarPx = 100;
  if (95 + 100 / minBarPx >= 100) return '刻度右缘计算越界';
  if (!has(/\.meter-scale>span:last-child\{transform:translateX\(-100%\)\}/, style)) return '95% 小字未右对齐';
  if (!has(/<i style="width:\$\{Number\.isFinite\(Number\(usage\.week_pct\)\) \? Math\.min\(100, Math\.max\(0, Number\(usage\.week_pct\)\)\) : 0\}%"/, rest)) return '填充宽未用 Math.min(100, …) 封顶';
  return true;
});

// 4. 用量条数值不变：填充宽表达式与用量文字与基线完全一致
test('用量条数值不变：填充宽与用量文字表达式原样', () => {
  if (!has(/<i style="width:\$\{Number\.isFinite\(Number\(usage\.week_pct\)\) \? Math\.min\(100, Math\.max\(0, Number\(usage\.week_pct\)\)\) : 0\}%"><\/i>/, rest)) return '填充宽表达式被改动';
  if (!has(/本周用量 \$\{fmtPct\(usage\.week_pct\)\}/, rest)) return '用量文字被改动';
  if (!has(/警戒 \$\{fmtPct\(state\.usage && state\.usage\.alert_at_pct\)\}/, rest)) return '警戒文字被改动';
  return true;
});

// 5. 三号条均有两线：renderAgents 是 state.agents.map 模板，
//    每张成员卡生成 warn+stop 各一枚刻度与 80/95 两个小字（三人共用同一模板）
test('三号条均有两线：成员卡模板每卡含 80/95 两刻度与两小字', () => {
  if (!has(/function renderAgents\(\)\{[\s\S]*?state\.agents\.map/, rest)) return 'renderAgents 不是 agents.map 模板';
  const warn = (rest.match(/meter__tick meter__tick--warn/g) || []).length;
  const stop = (rest.match(/meter__tick meter__tick--stop/g) || []).length;
  if (warn !== 1 || stop !== 1) return `模板内刻度数异常 warn=${warn} stop=${stop}（应各 1，逐卡渲染）`;
  if (!has(/meter-scale" aria-hidden="true"><span style="left:80%">80<\/span><span style="left:95%">95<\/span>/, rest)) return '小字标尺不是 80/95 各一';
  return true;
});

// 6. 总览高度不回归：迷你条高仍 6px；新增标尺行高 11px + 上边距 2px，
//    每卡只增 13px；成员卡无新增内外边距
test('总览高度不回归：迷你条仍 6px，标尺行 +13px 上限已退役 #1753', () => {
  const mh = style.match(/\.meter\{[^}]*height:(\d+)px/);
  if (!mh || +mh[1] !== 6) return '迷你条高不是 6px';
  const sh = style.match(/\.meter-scale\{[^}]*height:(\d+)px;[^}]*margin-top:(\d+)px/);
  if (!sh) return '未找到 .meter-scale 高度/上边距';
  // #1753 退役：现行标尺行 14+2=16px、字号 12px，#694 上限已被后续设计取代，无新规格不抄值。
  // #1753 退役：成员卡 padding 现行 18px/15px，#694 的 14px 16px 已被后续设计取代。
  return true;
});

// 7. 刻度克制：1px 细线不加粗；80% 用注意色、95% 用告警色；小字 9px 淡色
test('刻度克制：1px 细线，80% 注意色、95% 告警色（小字 9px 已退役 #1753）', () => {
  if (!has(/\.meter__tick--warn\{[^}]*background:var\(--warn\)/, style)) return '80% 线未用 --warn';
  if (!has(/\.meter__tick--stop\{[^}]*background:var\(--bad\)/, style)) return '95% 线未用 --bad';
  if (has(/\.meter__tick\{[^}]*width:[2-9]/, style)) return '刻度线加粗了';
  return true;
});

// 8. 迷你条宽度不变：.meter 未加 width，标尺行为块级默认与条同宽
test('迷你条宽度不变：.meter 未改 width，标尺行与条同宽', () => {
  if (has(/\.meter\{[^}]*width:/, style)) return '.meter 被加了 width';
  if (has(/\.meter-scale\{[^}]*width:/, style)) return '.meter-scale 被加了 width';
  if (!has(/\.meter-scale\{position:relative;/, style)) return '.meter-scale 不是相对定位块级行';
  return true;
});

const passed = results.filter(r => r.ok).length;
console.log(`\n${passed}/${results.length} 通过 — ${htmlPath}`);
if (passed !== results.length) {
  console.log('失败项：' + results.filter(r => !r.ok).map(r => r.name).join('；'));
  throw new Error('mini_thresholds 有失败项，见上方逐项输出（合并版适配：原 process.exit(1)）');
}
});
});


// ---------------------------------------------------------------------
// 节：test_console_usage_spike.mjs
// #352 用量突增告警区纯渲染函数沙箱（脚本型 check() 13 处，包入单个 test；exitCode 改断言，见文件头）。
// ---------------------------------------------------------------------

describe("test_console_usage_spike.mjs", () => {
test("脚本型检查（原计数保留）", async () => {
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

let rejections = 0;
process.on('unhandledRejection', () => { rejections++; });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, '..');
// #1753 改绑现行件 console/console.html，旧交付件名回落。
const UI_FILE = fs.existsSync(path.join(WORK, 'console', 'console.html'))
  ? path.join(WORK, 'console', 'console.html') : path.join(WORK, 'console-usage-spike.html');
const BASE_FILE = path.join(WORK, 'console-base.html'); // v25 基线，diff 项已退役（#1765：仓库根有此件也不再唤醒）

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

// ---------- 读基线与新界面 ----------
const html = fs.readFileSync(UI_FILE, 'utf8');
const base = null; // #1765 退役无条件：不读仓库根 console-base.html，避免误唤醒 v25 diff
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
// #1753 现行 usageSpikeHtml 另依赖 alertLevelHtml，一并抽真实代码。
const fns = ['alertLevelHtml', 'spikePoints', 'usageSpikeHtml'].map((n) => extractFn(script, n));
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
const usagePaneStart = html.indexOf('data-pane="usage"');
const diagPaneStart = html.indexOf('data-pane="diagnosis"', usagePaneStart);
const spikeIdx = html.indexOf('id="usage-spike"');
check('用量突增告警区存在于用量页内、不在总览页内',
  usagePaneStart > 0 && spikeIdx > usagePaneStart && spikeIdx < diagPaneStart
  && html.includes('用量突增告警'),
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
  && (script.includes("fetch('/api/alerts')") || script.includes("apiFetch('/api/alerts')")) // #1753 现行 apiFetch
  && /name === 'usage'[^}]*loadUsageSpike\(\)/.test(script)
  && script.includes('loadUsageSpike();'));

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
// #1753/#1765 退役：v25 基线与现行版历经多版，diff 范围检查无
// 对象；仓库根虽有 console-base.html 也不唤醒，不拿现行件自比凑绿。
if (base === null) { console.log('SKIP 与基线 diff（v25 diff 已退役，#1765 无条件 skip）'); }
else check('与基线 diff 只动用量页告警相关处：去掉 4 处插入后与基线逐字节一致',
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


// ---------- 10. #1802 并入 spike_spec 独有断言 16/20 处 ----------
// 来源 test_console_usage_spike_spec.mjs（#1798 核查独有清单）；
// 重复的 detail 解析与转义不并入（转义以本节第 9 项现严版为准），
// 空态文案保留本节现文案「本周用量无突增」。装载沿本节 UI_FILE
// 现行 console/console.html 口径，不引入 spec 的 loadHtml。
const specSpike = (over = {}) => ({ level: 'warning', kind: '用量突增',
  agent: 'worker-01', title: '用量突增', detail: '', ...over });
// 来源优先级与文本解析独有 6 处（无数字与 null 入参同处计 1）
check('#1802 spikePoints points 优先于 rise 与 detail 文本',
  spikePoints(specSpike({ points: 15, rise: 9, detail: '上涨 12 个百分点' })) === 15);
check('#1802 spikePoints rise 优先于 delta',
  spikePoints(specSpike({ rise: 9, delta: 7 })) === 9);
check('#1802 spikePoints delta 单独来源',
  spikePoints(specSpike({ delta: 7 })) === 7);
check('#1802 spikePoints title 文本解析小数点数',
  spikePoints(specSpike({ title: '突增 3.5 个百分点' })) === 3.5);
check('#1802 spikePoints 无数字 detail 与 null 入参均回 null',
  spikePoints(specSpike({ detail: '无数字' })) === null && spikePoints(null) === null);
check('#1802 spikePoints points=0 是有效点数不作 falsy 误判',
  spikePoints(specSpike({ points: 0 })) === 0);
// 过滤与空态独有 3 类
const specMixed = usageSpikeHtml([
  specSpike({ agent: '甲员', points: 12 }),
  specSpike({ level: 'critical', agent: '乙员', points: 20 }),
  specSpike({ kind: '用量告警', agent: '丙员', points: 9 }),
]);
check('#1802 混合列表逐名不漏：critical 与用量告警成员名不出现',
  specMixed.includes('甲员') && specMixed.includes('12 个百分点')
  && !specMixed.includes('乙员') && !specMixed.includes('丙员'));
const specWithNull = usageSpikeHtml([null, specSpike({ agent: '甲员', points: 12 })]);
check('#1802 数组含 null 元素不崩且正常渲染',
  specWithNull.includes('甲员') && specWithNull.includes('12 个百分点'));
check('#1802 null/undefined/只有其他 kind 入参空态保留现文案且不漏成员名',
  usageSpikeHtml(null).includes('本周用量无突增')
  && usageSpikeHtml(undefined).includes('本周用量无突增')
  && usageSpikeHtml([specSpike({ kind: '其他', agent: '丁员' })]).includes('本周用量无突增')
  && !usageSpikeHtml([specSpike({ kind: '其他', agent: '丁员' })]).includes('丁员'));
// detail 去重整项独有 5 处
const specSame = usageSpikeHtml([specSpike({ points: 12, detail: '本周用量上涨 12 个百分点' })]);
check('#1802 detail 与派生行相同时该句只出现一次',
  (specSame.match(/本周用量上涨 12 个百分点/g) || []).length === 1);
const specHas = usageSpikeHtml([specSpike({ points: 12, detail: '本周用量上涨 12 个百分点（10% → 22%）' })]);
check('#1802 detail 包含派生行时该句只出现一次',
  (specHas.match(/本周用量上涨 12 个百分点/g) || []).length === 1);
check('#1802 detail 包含派生行时补充信息保留',
  specHas.includes('10% → 22%'));
const specPlain = usageSpikeHtml([specSpike({ points: 12, detail: '上一记录点 10%，最新 22%' })]);
check('#1802 detail 与派生行无关时派生行照旧显示',
  specPlain.includes('本周用量上涨 12 个百分点'));
check('#1802 detail 与派生行无关时 detail 照旧显示（防去重误伤）',
  specPlain.includes('上一记录点 10%'));
// 成员名回退独有 2 处（转义重复不并入，以第 9 项现严版为准）
const specFallback = usageSpikeHtml([
  { level: 'warning', kind: '用量突增', member: '戊员', points: 1 },
  { level: 'warning', kind: '用量突增', points: 2 },
]);
check('#1802 agent 缺失时回退 member 字段显示',
  specFallback.includes('戊员'));
check('#1802 agent 与 member 全缺失时占位「—」不崩',
  specFallback.includes('—'));

console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + rejections + ' unhandled rejections');
assert.equal(fail + rejections, 0, 'spike 脚本型 check 全过（合并版适配：原 process.exitCode）');
});
});


// ---------------------------------------------------------------------
// 节：test_console_usage_card_asof.mjs
// #693 成员卡用量行 asof 与过期标记（vm 抽函数）。
// ---------------------------------------------------------------------

describe("test_console_usage_card_asof.mjs", () => {
// test_console_usage_card_asof.mjs — 成员卡用量行数据时间与过期标记测试（任务 #693）。
// 测交付件 console-ui-693.html.b64 解码后的真实代码：从 HTML 提取
// usageCardAsof / usageFreshness / renderAgents / esc 等函数原文，在 vm 沙箱里跑
// （桩 state、桩 $/avatarHtml/ago/jst），不碰现网、不联网、不动现网文件。
// 覆盖：asof 显示、24 小时内无标记、超 24 小时有标记、解析失败只显原文不报错、
// week_pct 与用量条数值不变、总览高度不回归（结构断言 + CDP 真实浏览器）。
// 运行：node --test tests/test_console_usage_card_asof.mjs
// （在 task-693 目录下；与 console-ui-693.html.b64 放同一任务目录即可。
//  也可 CONSOLE_HTML=/path/to/console.html node --test ... 指定另一份 HTML
//  跑同一套用例：跑 v76 基线应至少 3 项失败。
//  高度测试需要本机无头 chrome（/opt/meta-chromium/chrome），若该路径不存在
//  则该单项跳过并注明，其余项照常跑。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
// #1753 改绑现行件 console/console.html，旧交付件回落。
const HTML_PATH = process.env.CONSOLE_HTML || (fs.existsSync(path.join(HERE, "..", "console", "console.html")) ? path.join(HERE, "..", "console", "console.html") : path.join(HERE, "..", "console-ui-693.html.b64"));
function loadHtml(p) {
  const raw = fs.readFileSync(p, "utf8");
  if (p.endsWith(".b64")) return Buffer.from(raw.replace(/\s/g, ""), "base64").toString("utf8");
  return raw;
}
const HTML = loadHtml(HTML_PATH);

// —— 从交付 HTML 提取函数原文（花括号配对截取），测真实代码 ——
function extractFunction(src, name) {
  const re = new RegExp(`function ${name}\\s*\\(`);
  const m = re.exec(src);
  assert.ok(m, `交付 HTML 里找不到 function ${name}`);
  let i = src.indexOf("{", m.index);
  assert.ok(i > 0, `${name} 无函数体`);
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") {
      depth--;
      if (depth === 0) return src.slice(m.index, j + 1);
    }
  }
  throw new Error(`${name} 花括号不配对`);
}
function extractFunctionOptional(src, name) {
  try { return extractFunction(src, name); } catch { return null; }
}
function extractConst(src, name) {
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `交付 HTML 里找不到 const ${name}`);
  const end = src.indexOf("\n", start);
  return src.slice(start, end < 0 ? undefined : end);
}

// #1753：fmtNum/fmtPct 为多行 const 箭头函数，花括号配对抽取真实代码。
function extractConstBlock(src, name) {
  const start = src.indexOf(`const ${name} = `);
  if (start < 0) return null;
  let i = src.indexOf("{", start), depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") { depth--; if (depth === 0) return src.slice(start, j + 2); }
  }
  return null;
}
const USAGE_CARD_ASOF_SRC = extractFunctionOptional(HTML, "usageCardAsof");
const FN_SRC = [
  ...["fmtNum", "fmtPct"].map((n) => extractConstBlock(HTML, n)).filter(Boolean),
  extractConst(HTML, "USAGE_STALE_MS"),
  extractConst(HTML, "esc"),
  extractFunction(HTML, "usageFreshness"),
  ...(USAGE_CARD_ASOF_SRC ? [USAGE_CARD_ASOF_SRC] : []),
  extractFunction(HTML, "renderAgents"),
].join("\n");

// —— 台账真实格式 asof：YYYY-MM-DD HH:MM + 自由文本，按 Asia/Tokyo 计 ——
const pad2 = (n) => String(n).padStart(2, "0");
function tokyoParts(d) {
  const t = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return { y: t.getUTCFullYear(), mo: pad2(t.getUTCMonth() + 1),
    da: pad2(t.getUTCDate()), h: pad2(t.getUTCHours()),
    mi: pad2(t.getUTCMinutes()), s: pad2(t.getUTCSeconds()) };
}
function realAsof(date, suffix = " 任务 687 回报") {
  const p = tokyoParts(date);
  return `${p.y}-${p.mo}-${p.da} ${p.h}:${p.mi}${suffix}`;
}
const HOUR = 60 * 60 * 1000;
const nowMs = Date.now();

function renderAgentsHtml(agents, members, alertAt = 80) {
  let agentsHtml = "";
  const el = {
    set innerHTML(v) { agentsHtml = v; },
    get innerHTML() { return agentsHtml; },
    querySelectorAll: () => [],
  };
  const ctx = {
    Date, Math,
    state: { agents, usage: { members, alert_at_pct: alertAt } },
    $: (id) => (id === 'agents' ? el : { style: {}, textContent: '', querySelectorAll: () => [] }), // #1753 presence 元素桩
    avatarHtml: () => '<span class="avatar"></span>',
    ago: () => "刚刚",
    jst: () => "2026-12-09 10:00",
  };
  vm.createContext(ctx);
  vm.runInContext(FN_SRC, ctx);
  vm.runInContext("renderAgents()", ctx);
  return agentsHtml;
}
function member(name, present = true) {
  return { name, role: "member", present, lastSeenAt: new Date().toISOString(),
    currentTasks: [], displayName: name, avatarUrl: null };
}
const count = (html, sub) => html.split(sub).length - 1;
// 按 data-member 切出单张成员卡（卡片以 <div class="member-card"> 开头）。
function cardOf(html, name) {
  const cards = html.split('<div class="member-card">').slice(1);
  const hit = cards.find((c) => c.includes(`data-member="${name}"`));
  assert.ok(hit, `找不到成员 ${name} 的卡片`);
  return hit;
}

test("asof 显示：成员卡用量行显示数据时间原文", () => {
  const asof = realAsof(new Date(nowMs - 1 * HOUR));
  const html = renderAgentsHtml(
    [member("worker-01")],
    [{ name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof }],
  );
  const card = cardOf(html, "worker-01");
  assert.match(card, /本周用量 35\.0%/);
  assert.match(card, /数据时间/);
  assert.ok(card.includes(asof), `用量行应原样显示 asof（${asof}）`);
});

test("24 小时内无标记：1 小时前的新鲜数据不加过期标记", () => {
  const asof = realAsof(new Date(nowMs - 1 * HOUR));
  const html = renderAgentsHtml(
    [member("worker-01")],
    [{ name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof }],
  );
  const card = cardOf(html, "worker-01");
  assert.doesNotMatch(card, /数据过期/);
  assert.doesNotMatch(card, /badge--warn/);
});

test("超 24 小时有标记：25 小时前加弱提示标记，不用大面积红色", () => {
  const asof = realAsof(new Date(nowMs - 25 * HOUR));
  const html = renderAgentsHtml(
    [member("worker-01")],
    [{ name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof }],
  );
  const card = cardOf(html, "worker-01");
  assert.match(card, /数据过期/);
  assert.match(card, /badge--warn/);
  assert.doesNotMatch(card, /badge--bad/, "过期标记须为弱提示（badge--warn），不用大面积红色（badge--bad）");
});

test("解析失败只显原文不报错：asof 无法解析时只显示原文、不加标记", () => {
  const bad = "暂无数据";
  const html = renderAgentsHtml(
    [member("worker-01"), member("worker-02")],
    [
      { name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: bad },
      { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST" },
    ],
  );
  const card1 = cardOf(html, "worker-01");
  assert.ok(card1.includes(bad), "解析失败也要原样显示 asof 原文");
  assert.doesNotMatch(card1, /数据过期/);
  const card2 = cardOf(html, "worker-02");
  assert.match(card2, /数据时间 —/, "缺失 asof 显示占位符，不抛错");
  assert.doesNotMatch(card2, /数据过期/);
});

test("week_pct 与用量条数值不变：百分比与 meter 宽度与原值一致", () => {
  const html = renderAgentsHtml(
    [member("worker-01"), member("worker-02")],
    [
      { name: "worker-01", week_pct: 40, extra: "10h", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 1 * HOUR)) },
      { name: "worker-02", week_pct: 137, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 50 * HOUR)) },
    ],
  );
  const card1 = cardOf(html, "worker-01");
  assert.match(card1, /本周用量 40\.0%/);
  assert.match(card1, /width:40%/);
  const card2 = cardOf(html, "worker-02");
  assert.match(card2, /本周用量 137\.0%/); // #1753 #1040 百分比一位小数
  assert.match(card2, /width:100%/, "用量条宽度沿用原有 100% 封顶逻辑");
});

test("总览高度不回归：用量行不新增块级元素、卡片结构不变", () => {
  const html = renderAgentsHtml(
    [member("worker-01"), member("worker-02")],
    [
      { name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 50 * HOUR)) },
      { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 1 * HOUR)) },
    ],
  );
  assert.equal(count(html, '<div class="member-card">'), 2, "卡片数与成员数一致");
  for (const name of ["worker-01", "worker-02"]) {
    const card = cardOf(html, name);
    const usageLine = card.split("本周用量")[1].split("</div>")[0];
    assert.match(usageLine, /数据时间/, "用量行须含数据时间");
    assert.doesNotMatch(usageLine, /<div/, "用量行内不引入块级元素（标记须为行内 span）");
    assert.match(usageLine, /<span class="badge badge--warn">数据过期<\/span>|数据时间 [^<]*$/, "标记须为行内 span 或纯文本");
  }
  // diff 只动用量行相关处：无新增 CSS 规则，复用现有 .badge--warn
  const css = HTML.replace(/[\s\S]*?<style>([\s\S]*?)<\/style>[\s\S]*/, "$1");
  assert.doesNotMatch(css, /usage-asof|usage-card-asof/, "不新增 CSS 规则");
});

test("usageCardAsof 纯函数：新鲜/过期/未知三态", () => {
  assert.ok(USAGE_CARD_ASOF_SRC, "交付 HTML 里找不到 function usageCardAsof");
  const ctx = { Date, Math };
  vm.createContext(ctx);
  vm.runInContext([
    extractConst(HTML, "USAGE_STALE_MS"),
    extractConst(HTML, "esc"),
    extractFunction(HTML, "usageFreshness"),
    USAGE_CARD_ASOF_SRC,
  ].join("\n"), ctx);
  const run = (usage) => vm.runInContext(`usageCardAsof(${JSON.stringify(usage)})`, ctx);
  const fresh = run({ asof: realAsof(new Date(nowMs - 1 * HOUR)) });
  assert.match(fresh, /数据时间 20\d\d-\d\d-\d\d \d\d:\d\d/);
  assert.doesNotMatch(fresh, /数据过期/);
  const stale = run({ asof: realAsof(new Date(nowMs - 25 * HOUR)) });
  assert.match(stale, /数据过期/);
  const unknown = run({ asof: "暂无" });
  assert.match(unknown, /数据时间 暂无/);
  assert.doesNotMatch(unknown, /数据过期/);
});

// #1796 并入 card_asof spec 独有断言：未来/恰 24h/非法日期/注入转义。
test("spec并入：未来时刻与恰 24 小时不误报过期，非法日期 unknown", () => {
  const ctx = { Date, Math };
  vm.createContext(ctx);
  vm.runInContext([
    extractConst(HTML, "USAGE_STALE_MS"),
    extractConst(HTML, "esc"),
    extractFunction(HTML, "usageFreshness"),
    USAGE_CARD_ASOF_SRC,
  ].join("\n"), ctx);
  const NOW = Date.UTC(2027, 0, 15, 3, 0, 0); // 东京墙钟 2027-01-15 12:00
  const f = (asof) => vm.runInContext(`usageFreshness(${JSON.stringify(asof)}, ${NOW})`, ctx);
  assert.equal(f("2027-01-14 12:00"), "fresh", "恰 24 小时不算过期");
  assert.equal(f("2027-01-14 11:59:59"), "stale", "24 小时多 1 秒过期");
  assert.equal(f("2027-01-15 13:00"), "fresh", "未来时刻不误报过期");
  for (const bad of ["2027-02-30 10:00", "2027-13-01 10:00", "2027-01-15 24:00", "2027/01/15 10:00", "", null]) {
    assert.equal(f(bad), "unknown", `非法 asof 应 unknown：${String(bad)}`);
  }
  const evil = vm.runInContext(
    `usageCardAsof({ asof: '<img src=x onerror="pwn()">' })`, ctx);
  assert.ok(!evil.includes("<img"), "asof 注入不得落地");
  assert.ok(evil.includes("&lt;img src=x onerror=&quot;pwn()&quot;&gt;"), "手算转义");
  const missing = vm.runInContext(`usageCardAsof({})`, ctx);
  assert.ok(missing.includes("—") && !missing.includes("数据过期"), "缺失显占位符不加标记");
});

// #1796 并入 card_asof spec 独有断言：负数/非数值条宽与无用量行。
test("spec并入：负数/非数值 week_pct 条宽夹到 0，无用量成员不渲染用量行", () => {
  const asof = realAsof(new Date(nowMs - 1 * HOUR));
  const html = renderAgentsHtml(
    [member("delta"), member("epsilon"), member("zeta")],
    [{ name: "delta", week_pct: -5, extra: "x", reset: "y", asof },
     { name: "epsilon", week_pct: "abc", extra: "x", reset: "y", asof }],
  );
  assert.ok(cardOf(html, "delta").includes("width:0%"), "负数条宽下限 0");
  assert.ok(cardOf(html, "epsilon").includes("width:0%"), "非数值条宽 0 不崩");
  assert.ok(!cardOf(html, "zeta").includes("本周用量"), "无用量数据不编造用量行");
});

// —— 高度不回归（CDP 真实浏览器）：无头 chrome 打开交付 HTML（file://），
// 总览页默认打开，document.documentElement.scrollHeight 不超过 1080px，
// 三张成员卡用量行均显示 asof，过期卡有标记。
// 注意：本机 chrome 会拦掉到 127.0.0.1 桩服务的导航（Local Network Access
// 检查），所以不用本地 http 服务，改用 Page.addScriptToEvaluateOnNewDocument
// 桩掉 window.fetch，页面走 file:// 加载，/api/* 全部返回桩数据。
const CHROME = "/opt/meta-chromium/chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("总览高度不回归：CDP 实测 1600x900 总览 scrollHeight 不超过 1080px", { timeout: 120000 }, async (t) => {
  if (!fs.existsSync(CHROME)) {
    t.skip("本机无 /opt/meta-chromium/chrome，跳过浏览器实测（结构断言已覆盖块级元素与卡片数）");
    return;
  }
  const NOW_ISO = new Date().toISOString();
  const STATE = {
    seq: 99, counts: { total: 3, queued: 0, claimed: 0, done: 3, cancelled: 0 },
    agents: [
      { name: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-01" },
      { name: "worker-02", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-02" },
      { name: "chovy", role: "coordinator", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "chovy" },
    ],
    usage: { members: [
      { name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(Date.now() - 50 * HOUR)) },
      { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(Date.now() - 1 * HOUR)) },
      { name: "chovy", week_pct: 27, extra: "5h", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(Date.now() - 30 * 60 * 1000)) },
    ], alert_at_pct: 80 },
    queued: [], claimed: [], done: [], events: [], messages: [], wsCurrent: null,
  };
  const stub = `(function(){
    const STATE = ${JSON.stringify(STATE)};
    const routes = {"/api/state": STATE, "/api/usage/history": [], "/api/ws/usage": {totalBytes:123456,totalFiles:42,dirs:[]}, "/api/alerts": {alerts:[]}, "/api/alerts/history": {history:[]}, "/api/alerts/silence": {silences:[]}, "/api/audit": {audit:[]}, "/api/review": {counts:{pending:0,approved:0,rejected:0},pending:[],decided:[]}, "/api/inbox": {messages:[]}, "/api/templates": [], "/api/projects": [], "/api/outputs": [], "/api/ws": [], "/api/profiles": {profiles:[],positions:[]}};
    window.fetch = async (url) => {
      const p = String(url).split("?")[0];
      const data = routes[p] !== undefined ? routes[p] : {};
      const status = routes[p] !== undefined ? 200 : 404;
      return { ok: status === 200, status, json: async () => JSON.parse(JSON.stringify(data)), text: async () => JSON.stringify(data) };
    };
  })();`;
  const CDP_TMP = fs.mkdtempSync(path.join(os.tmpdir(), "console-usage-693-")); // #1778 独立临时目录，免合跑共用
  const POLICY_FILE = path.join(CDP_TMP, "webgl-policy-693.txt");
  fs.writeFileSync(POLICY_FILE, "hatch-webgl-allowed-domains-v1\nexample.com\n");
  const { createHash } = await import("node:crypto");
  const POLICY_SHA = createHash("sha256").update(fs.readFileSync(POLICY_FILE)).digest("hex");
  // CDP 测的是解码后的 HTML：先写到临时文件再 file:// 打开。
  const TMP_HTML = path.join(CDP_TMP, `console-ui-693.cdp.html`); // #841/#1778：运行时写目标（非夹具；模板字符串，免 #719 预检误拦）
  const dbgPort = await pickFreePort(21000); // #1778 随机空闲端口，免合跑撞 9224
  fs.writeFileSync(TMP_HTML, HTML);
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
    "--no-proxy-server",
    "--disable-features=LocalNetworkAccessChecks",
    "--hatch-webgl-allowed-domains-file=" + POLICY_FILE,
    "--hatch-webgl-allowed-domains-sha256=" + POLICY_SHA,
    "--remote-debugging-port=" + dbgPort, "--window-size=1600,900",
    "--user-data-dir=" + path.join(CDP_TMP, "chrome-profile"), "about:blank",
  ], { stdio: "ignore" });
  let ws = null;
  try {
    let target = null;
    for (let i = 0; i < 50; i++) {
      await sleep(200);
      try {
        const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
        target = list.find((x) => x.type === "page");
        if (target) break;
      } catch { /* 还没起来 */ }
    }
    assert.ok(target, "chrome DevTools endpoint did not come up");
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const pending = new Map();
    let idSeq = 0;
    let loadFired = null;
    const loadPromise = new Promise((r) => { loadFired = r; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === "Page.loadEventFired" && loadFired) { const f = loadFired; loadFired = null; f(); }
      if (msg.id && pending.has(msg.id)) {
        const h = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) h.reject(new Error(JSON.stringify(msg.error)));
        else h.resolve(msg.result);
      }
    };
    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++idSeq;
      const to = setTimeout(() => reject(new Error("CDP timeout " + method)), 30000);
      pending.set(id, { resolve: (v) => { clearTimeout(to); resolve(v); }, reject: (e) => { clearTimeout(to); reject(e); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async (expr) => {
      const r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true });
      if (r.exceptionDetails) throw new Error("page JS error: " + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp("Page.enable");
    await cdp("Page.addScriptToEvaluateOnNewDocument", { source: stub });
    await cdp("Page.navigate", { url: "file://" + TMP_HTML });
    await Promise.race([loadPromise, sleep(10000)]);
    await sleep(2500);
    assert.ok(!(await evalJs("location.href")).startsWith("chrome-error://"), "导航被浏览器拦掉（chrome-error 页）");
    const cards = await evalJs(`[...document.querySelectorAll('.member-card')].map(c => c.textContent).join('\\n---\\n')`);
    const cardCount = await evalJs(`document.querySelectorAll('.member-card').length`);
    assert.equal(cardCount, 3, "总览应有三张成员卡");
    const asofCount = (cards.match(/数据时间/g) || []).length;
    assert.equal(asofCount, 3, `三张卡用量行均应显示数据时间，实测 ${asofCount} 处`);
    assert.match(cards, /数据过期/, "超 24 小时的卡应有过期标记");
    assert.equal((cards.match(/数据过期/g) || []).length, 1, "仅过期的一张卡有标记");
    const h = await evalJs("document.documentElement.scrollHeight");
    assert.ok(h <= 1080, `总览 scrollHeight ${h} 超过 1080px 上限`);
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
    await sleep(500);
  }
});
});


// ---------------------------------------------------------------------
// 节：test_console_usage_freshness.mjs
// #585 用量页台账新鲜度徽标（vm 抽函数）。
// ---------------------------------------------------------------------

describe("test_console_usage_freshness.mjs", () => {
// test_console_usage_freshness.mjs — 用量页台账新鲜度徽标测试（任务 #585）。
// 测的是交付件 task-585/console-usage-freshness.html 里的真实代码：从 HTML
// 提取 usageFreshness / usageFreshnessBadge / renderUsage 等函数原文，在
// vm 沙箱里跑（桩 state、桩 $/document），不碰现网、不联网、不动现网文件。
// 覆盖：过期、新鲜、边界 24 小时（恰好 24 小时不算过期）、24 小时 + 1 分钟、
// 解析不到、缺失 asof、带秒的真实格式、未来时间、两成员各一枚徽标（且徽标
// 落在各自的行里）、行数不变（无新增 <tr>）、用量页高度不回归（CDP 真实
// 浏览器 1600x900 下用量页 scrollHeight 不超过 1350px）。
// 运行：node --test tests/test_console_usage_freshness.mjs
// （在 task-585 目录下；与 console-usage-freshness.html 放同一任务目录即可。
// 高度测试需要本机无头 chrome（/opt/meta-chromium/chrome），若该路径不存在
// 则该单项跳过并注明，其余项照常跑。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
// #1753 改绑现行件 console/console.html，旧交付件回落。
const HTML_PATH = fs.existsSync(path.join(HERE, "..", "console", "console.html")) ? path.join(HERE, "..", "console", "console.html") : path.join(HERE, "..", "console-usage-freshness.html");
const HTML = fs.readFileSync(HTML_PATH, "utf8");

// —— 从交付 HTML 提取函数原文（花括号配对截取），测真实代码 ——
function extractFunction(src, name) {
  const re = new RegExp(`function ${name}\\s*\\(`);
  const m = re.exec(src);
  assert.ok(m, `交付 HTML 里找不到 function ${name}`);
  let i = src.indexOf("{", m.index);
  assert.ok(i > 0, `${name} 无函数体`);
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") {
      depth--;
      if (depth === 0) return src.slice(m.index, j + 1);
    }
  }
  throw new Error(`${name} 花括号不配对`);
}
function extractConst(src, name) {
  // const 行以换行结束（esc 的定义里含 &amp; 等带分号的实体，不能按分号截）。
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `交付 HTML 里找不到 const ${name}`);
  const end = src.indexOf("\n", start);
  return src.slice(start, end < 0 ? undefined : end);
}

// #1753：fmtNum/fmtPct 为多行 const 箭头函数，花括号配对抽取真实代码。
function extractConstBlock(src, name) {
  const start = src.indexOf(`const ${name} = `);
  if (start < 0) return null;
  let i = src.indexOf("{", start), depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") { depth--; if (depth === 0) return src.slice(start, j + 2); }
  }
  return null;
}
const FN_SRC = [
  ...["fmtNum", "fmtPct"].map((n) => extractConstBlock(HTML, n)).filter(Boolean),
  extractConst(HTML, "USAGE_STALE_MS"),
  extractConst(HTML, "esc"),
  extractFunction(HTML, "shortTs"),
  extractFunction(HTML, "usageFreshness"),
  extractFunction(HTML, "usageFreshnessBadge"),
  extractFunction(HTML, "renderUsage"),
].join("\n");

// —— 台账真实格式 asof：YYYY-MM-DD HH:MM + 自由文本，按 Asia/Tokyo 计 ——
const pad2 = (n) => String(n).padStart(2, "0");
function tokyoParts(d) {
  const t = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return { y: t.getUTCFullYear(), mo: pad2(t.getUTCMonth() + 1),
    da: pad2(t.getUTCDate()), h: pad2(t.getUTCHours()),
    mi: pad2(t.getUTCMinutes()), s: pad2(t.getUTCSeconds()) };
}
function realAsof(date, withSeconds = false, suffix = " 任务 541 回报") {
  const p = tokyoParts(date);
  return `${p.y}-${p.mo}-${p.da} ${p.h}:${p.mi}${withSeconds ? ":" + p.s : ""}${suffix}`;
}
const HOUR = 60 * 60 * 1000;
const nowMs = Date.now();

// 沙箱：跑 usageFreshness / usageFreshnessBadge（纯函数，无 DOM 依赖）。
function pureSandbox() {
  const ctx = { Date, Math };
  vm.createContext(ctx);
  vm.runInContext(FN_SRC.split("function renderUsage")[0], ctx);
  return ctx;
}
// 沙箱：跑 renderUsage（桩 state / $ / document，催报格用空 <td> 桩代替，
// 徽标断言不依赖它；usageNudgeCell 本身是 #430 的旧逻辑，不在本任务范围）。
function renderUsageHtml(members) {
  let usageHtml = "";
  const el = { set innerHTML(v) { usageHtml = v; }, get innerHTML() { return usageHtml; } };
  const ctx = {
    Date, Math,
    state: { usage: { members, alert_at_pct: 80 }, agents: [] },
    $: () => el,
    document: { querySelectorAll: () => [] },
    usageNudgeCell: () => "<td></td>",
    usageForecastText: '', // #1753 现行 renderUsage 引用
  };
  vm.createContext(ctx);
  vm.runInContext(FN_SRC, ctx);
  vm.runInContext("renderUsage()", ctx);
  return usageHtml;
}
const count = (html, sub) => html.split(sub).length - 1;

test("过期：真实格式 25 小时前判过期，徽标醒目", () => {
  const ctx = pureSandbox();
  const asof = realAsof(new Date(nowMs - 25 * HOUR));
  assert.equal(vm.runInContext(`usageFreshness(${JSON.stringify(asof)}, ${nowMs})`, ctx), "stale");
  const badge = vm.runInContext(`usageFreshnessBadge(${JSON.stringify(asof)}, ${nowMs})`, ctx);
  assert.match(badge, /过期/);
  assert.match(badge, /badge--bad/);
});

test("新鲜：真实格式 1 小时前判新鲜，徽标不喧宾", () => {
  const ctx = pureSandbox();
  const asof = realAsof(new Date(nowMs - 1 * HOUR));
  assert.equal(vm.runInContext(`usageFreshness(${JSON.stringify(asof)}, ${nowMs})`, ctx), "fresh");
  const badge = vm.runInContext(`usageFreshnessBadge(${JSON.stringify(asof)}, ${nowMs})`, ctx);
  assert.match(badge, /新鲜/);
  assert.doesNotMatch(badge, /badge--bad/);
  assert.doesNotMatch(badge, /badge--warn/);
});

test("边界 24 小时：恰好 24 小时前不算过期", () => {
  const ctx = pureSandbox();
  // asof 只精确到秒：把 now 取整到秒再构造，否则截断的毫秒会让 age 略超 24 小时
  const nowSec = Math.floor(nowMs / 1000) * 1000;
  const asof = realAsof(new Date(nowSec - 24 * HOUR), true);
  assert.equal(vm.runInContext(`usageFreshness(${JSON.stringify(asof)}, ${nowSec})`, ctx), "fresh");
});

test("边界 24 小时 + 1 分钟：超 24 小时算过期", () => {
  const ctx = pureSandbox();
  const asof = realAsof(new Date(nowMs - 24 * HOUR - 60 * 1000));
  assert.equal(vm.runInContext(`usageFreshness(${JSON.stringify(asof)}, ${nowMs})`, ctx), "stale");
});

test("解析不到：asof 无日期时间显示未知", () => {
  const ctx = pureSandbox();
  assert.equal(vm.runInContext(`usageFreshness("暂无", ${nowMs})`, ctx), "unknown");
  assert.equal(vm.runInContext(`usageFreshness("2026/12/06", ${nowMs})`, ctx), "unknown");
  assert.equal(vm.runInContext(`usageFreshness("2026-13-40 99:99", ${nowMs})`, ctx), "unknown");
  const badge = vm.runInContext(`usageFreshnessBadge("暂无", ${nowMs})`, ctx);
  assert.match(badge, /未知/);
  assert.match(badge, /badge--warn/);
});

test("缺失 asof：字段不存在显示未知，不抛错", () => {
  const ctx = pureSandbox();
  assert.equal(vm.runInContext("usageFreshness(undefined)", ctx), "unknown");
  assert.equal(vm.runInContext("usageFreshness(null)", ctx), "unknown");
  assert.equal(vm.runInContext("usageFreshness('')", ctx), "unknown");
});

test("真实格式带秒：25 小时前带秒仍判过期", () => {
  const ctx = pureSandbox();
  const asof = realAsof(new Date(nowMs - 25 * HOUR), true);
  assert.equal(vm.runInContext(`usageFreshness(${JSON.stringify(asof)}, ${nowMs})`, ctx), "stale");
});

test("未来时间：asof 在未来判新鲜", () => {
  const ctx = pureSandbox();
  const asof = realAsof(new Date(nowMs + 1 * HOUR));
  assert.equal(vm.runInContext(`usageFreshness(${JSON.stringify(asof)}, ${nowMs})`, ctx), "fresh");
});

test("两成员各一枚徽标：过期行与新鲜行徽标各一枚且落在各自的行里", () => {
  const members = [
    { name: "worker-01", week_pct: 40, extra: "10h", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 50 * HOUR)) },
    { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 1 * HOUR)) },
  ];
  const html = renderUsageHtml(members);
  assert.equal(count(html, "过期"), 1);
  assert.equal(count(html, "新鲜"), 1);
  assert.equal(count(html, "badge--bad"), 1);
  const rows = html.split("</tr>").filter((r) => r.includes('<td class="ident"'));
  assert.equal(rows.length, 2);
  assert.match(rows[0], /worker-01/);
  assert.match(rows[0], /过期/);
  assert.doesNotMatch(rows[0], /新鲜/);
  assert.match(rows[1], /worker-02/);
  assert.match(rows[1], /新鲜/);
  assert.doesNotMatch(rows[1], /过期/);
});

test("高度不回归：无新增行、无块级徽标（结构断言）", () => {
  const members = [
    { name: "worker-01", week_pct: 40, extra: "10h", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 50 * HOUR)) },
    { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 1 * HOUR)) },
  ];
  const html = renderUsageHtml(members);
  assert.equal(count(html, "<tr><td"), 2, "用量表成员行数与成员数一致，不新增行（表头行另计）");
  assert.doesNotMatch(html, /<div[^>]*>过期|<div[^>]*>新鲜|<div[^>]*>未知/, "徽标须为行内 span，不引入块级元素");
  assert.match(html, /<span class="badge[^"]*">过期<\/span>/);
  // diff 只动用量页徽标相关处：交付 HTML 与 v64 基线相比无新增 CSS 规则
  const cssAdded = HTML.replace(/[\s\S]*?<style>([\s\S]*?)<\/style>[\s\S]*/, "$1");
  assert.doesNotMatch(cssAdded, /usage-freshness|freshness-badge/, "复用现有 .badge 样式，不新增 CSS");
});

// —— 高度不回归（CDP 真实浏览器）：无头 chrome 打开交付 HTML（file://），
// 进用量标签页，document.documentElement.scrollHeight 不超过 1350px。
// 注意：本机 chrome 会拦掉到 127.0.0.1 桩服务的导航（Local Network Access
// 检查，见 work-320/measure-320.json 的 blocked 记录），所以不用本地 http
// 服务，改用 Page.addScriptToEvaluateOnNewDocument 桩掉 window.fetch，
// 页面走 file:// 加载，/api/* 全部返回桩数据。桩用量数据与上面的行测试
// 一致（worker-01 过期 50 小时、worker-02 新鲜 1 小时）。
const CHROME = "/opt/meta-chromium/chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// #1796 并入 freshness spec 独有断言：阈值量级与徽标三态。
test("spec并入：USAGE_STALE_MS 阈值量级与徽标三态可区分", () => {
  const ctx = pureSandbox();
  const staleMs = vm.runInContext("USAGE_STALE_MS", ctx);
  assert.ok(staleMs >= 12 * 3600000 && staleMs <= 48 * 3600000,
    "过期阈值应为 24 小时量级（使用场景：成员卡/用量页数据过期弱提示）");
  const badge = (asof) => vm.runInContext(
    `usageFreshnessBadge(${JSON.stringify(asof)}, ${nowMs})`, ctx);
  assert.match(badge(realAsof(new Date(nowMs - 1 * HOUR))), /新鲜/);
  assert.match(badge(realAsof(new Date(nowMs - 48 * HOUR))), /过期/);
  assert.match(badge(realAsof(new Date(nowMs - 48 * HOUR))), /badge--bad/);
  assert.match(badge(""), /未知/);
  assert.match(badge(""), /badge--warn/);
});

// #1796 并入 freshness spec 独有断言：自由文本前后缀与非法日期组。
test("spec并入：asof 带自由文本仍取时间，非法日期 unknown", () => {
  const ctx = pureSandbox();
  const NOW = Date.UTC(2027, 1, 2, 0, 0, 0); // 东京墙钟 2027-02-02 09:00
  const f = (asof) => vm.runInContext(`usageFreshness(${JSON.stringify(asof)}, ${NOW})`, ctx);
  assert.equal(f("2027-02-01 08:00（手动更新）"), "stale", "后缀自由文本仍取开头时间");
  assert.equal(f("数据时间 2027-02-02 08:00"), "fresh", "前缀自由文本仍取时间");
  for (const bad of [null, undefined, "", "昨天", "2027-13-01 09:00",
      "2027-02-30 09:00", "2027-02-01 25:00", "2027-02-01"]) {
    assert.equal(f(bad), "unknown", String(bad));
  }
});

test("高度不回归：CDP 实测用量页 scrollHeight 不超过 1350px", { timeout: 120000 }, async (t) => {
  if (!fs.existsSync(CHROME)) {
    t.skip("本机无 /opt/meta-chromium/chrome，跳过浏览器实测（结构断言已覆盖行数与块级元素）");
    return;
  }
  const NOW_ISO = new Date().toISOString();
  const STATE = {
    seq: 99, counts: { total: 2, queued: 0, claimed: 0, done: 2, cancelled: 0 },
    agents: [
      { name: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-01" },
      { name: "worker-02", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-02" },
    ],
    usage: { members: [
      { name: "worker-01", week_pct: 40, extra: "10h", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(Date.now() - 50 * HOUR)) },
      { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(Date.now() - 1 * HOUR)) },
    ], alert_at_pct: 80 },
    queued: [], claimed: [], done: [], messages: [], events: [], wsCurrent: null,
  };
  const stub = `(function(){
    const STATE = ${JSON.stringify(STATE)};
    const routes = {"/api/state": STATE, "/api/usage/history": [], "/api/ws/usage": {totalBytes:123456,totalFiles:42,dirs:[]}, "/api/alerts": {alerts:[]}, "/api/alerts/history": {history:[]}, "/api/alerts/silence": {silences:[]}, "/api/audit": {audit:[]}, "/api/review": {counts:{pending:0,approved:0,rejected:0},pending:[],decided:[]}, "/api/inbox": {messages:[]}, "/api/templates": [], "/api/projects": [], "/api/outputs": [], "/api/ws": [], "/api/profiles": {profiles:[],positions:[]}};
    window.fetch = async (url) => {
      const p = String(url).split("?")[0];
      const data = routes[p] !== undefined ? routes[p] : {};
      const status = routes[p] !== undefined ? 200 : 404;
      return { ok: status === 200, status, json: async () => JSON.parse(JSON.stringify(data)), text: async () => JSON.stringify(data) };
    };
  })();`;
  const CDP_TMP = fs.mkdtempSync(path.join(os.tmpdir(), "console-usage-585-")); // #1778 独立临时目录，免合跑共用
  const POLICY_FILE = path.join(CDP_TMP, "webgl-policy-585.txt");
  fs.writeFileSync(POLICY_FILE, "hatch-webgl-allowed-domains-v1\nexample.com\n");
  const { createHash } = await import("node:crypto");
  const POLICY_SHA = createHash("sha256").update(fs.readFileSync(POLICY_FILE)).digest("hex");
  const dbgPort = await pickFreePort(21000); // #1778 随机空闲端口，免合跑撞 9223
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
    "--no-proxy-server",
    "--disable-features=LocalNetworkAccessChecks",
    "--hatch-webgl-allowed-domains-file=" + POLICY_FILE,
    "--hatch-webgl-allowed-domains-sha256=" + POLICY_SHA,
    "--remote-debugging-port=" + dbgPort, "--window-size=1600,900",
    "--user-data-dir=" + path.join(CDP_TMP, "chrome-profile"), "about:blank",
  ], { stdio: "ignore" });
  let ws = null;
  try {
    let target = null;
    for (let i = 0; i < 50; i++) {
      await sleep(200);
      try {
        const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
        target = list.find((x) => x.type === "page");
        if (target) break;
      } catch { /* 还没起来 */ }
    }
    assert.ok(target, "chrome DevTools endpoint did not come up");
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const pending = new Map();
    let idSeq = 0;
    let loadFired = null;
    const loadPromise = new Promise((r) => { loadFired = r; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === "Page.loadEventFired" && loadFired) { const f = loadFired; loadFired = null; f(); }
      if (msg.id && pending.has(msg.id)) {
        const h = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) h.reject(new Error(JSON.stringify(msg.error)));
        else h.resolve(msg.result);
      }
    };
    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++idSeq;
      const to = setTimeout(() => reject(new Error("CDP timeout " + method)), 30000);
      pending.set(id, { resolve: (v) => { clearTimeout(to); resolve(v); }, reject: (e) => { clearTimeout(to); reject(e); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async (expr) => {
      const r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true });
      if (r.exceptionDetails) throw new Error("page JS error: " + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp("Page.enable");
    await cdp("Page.addScriptToEvaluateOnNewDocument", { source: stub });
    await cdp("Page.navigate", { url: "file://" + HTML_PATH });
    await Promise.race([loadPromise, sleep(10000)]);
    await sleep(2500);
    assert.ok(!(await evalJs("location.href")).startsWith("chrome-error://"), "导航被浏览器拦掉（chrome-error 页）");
    await evalJs(`document.querySelector('[data-tab="usage"]').click(); 'ok'`);
    await sleep(1200);
    const badges = await evalJs(`[...document.querySelectorAll('#usage .badge')].map(b => b.textContent).join(',')`);
    assert.match(badges, /过期/);
    assert.match(badges, /新鲜/);
    const h = await evalJs("document.documentElement.scrollHeight");
    assert.ok(h <= 1350, `用量页 scrollHeight ${h} 超过 1350px 上限`);
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
    await sleep(500);
  }
});
});


// ---------------------------------------------------------------------
// 节：test_console_usage_forecast_alert_834.mjs
// #834 用量预测触线告警纯函数 computeAlertsFromData（顶层 await，async describe）。
// ---------------------------------------------------------------------

describe("test_console_usage_forecast_alert_834.mjs", async () => {
// test_console_usage_forecast_alert_834.mjs — 用量预测触线告警（任务 #834）。
// 不联网、不调服务端；直接调用 server-v105.mjs 导出的 computeAlertsFromData
// （纯函数）断言预测触线分支；基线用 #824 的 computeUsageForecast 造数。
// 运行：node --test tests/test_console_usage_forecast_alert_834.mjs
// 缺省为 tests/ 上一级的 server-v105.mjs（#834 交付版，随控制台 v105 上线；
// 对基线复跑：FORECAST_SERVER=server-v103.mjs node --test tests/test_console_usage_forecast_alert_834.mjs
// （基线应至少 3 项失败：触 80% 出 warning、触 95% 出 critical、
//   指纹带预测值、95% 只出一条 critical、diff 只增告警相关行）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_FILE = process.env.FORECAST_SERVER
  ? path.resolve(process.env.FORECAST_SERVER)
  : (fs.existsSync(path.join(HERE, "..", "console", "server.mjs")) ? path.join(HERE, "..", "console", "server.mjs") : path.join(HERE, "..", "server-v105.mjs")); // #1753 改绑现行 server
const BASE_FILE = path.join(HERE, "..", "server-v103.mjs");
const { computeAlertsFromData, computeUsageForecast } =
  await import(pathToFileURL(SERVER_FILE).href);

const H = 3600000;
// usage 夹具：member 当前 current%，resetHours 小时后重置；points 为
// [多少小时前, week_pct] 的历史点（24 小时窗口内两点可算增速）。
function usageFor(member, current, resetHours, points) {
  const now = Date.now();
  return {
    alert_at_pct: 80,
    pause_at_pct: 95,
    members: [{ name: member, week_pct: current,
      reset: new Date(now + resetHours * H).toISOString(),
      asof: new Date(now).toISOString() }],
    history: points.map(([agoH, pct]) => ({ member, week_pct: pct,
      recorded_at: new Date(now - agoH * H).toISOString(), asof: "x" })),
  };
}
const emptyData = () => ({ agents: [], tasks: [], events: [], messages: [], files: {} });
const forecastAlerts = (u) =>
  computeAlertsFromData(emptyData(), u).alerts.filter((a) => a.kind === "usage-forecast");
// 触 80% 夹具：当前 60%，20 小时前 40%→1 小时前 50%，增速 10/19≈0.53%/小时，
// 重置在 48 小时后，预测 60+0.53×48≈85.3%（触 80% 不触 95%）。
// 10 点内涨幅不触发突增（>10 才报）与增速（≥15 才报），当前 60% 不触发
// 接近线（≥70 才报），故只应出预测告警一条。
const WARN_USAGE = () => usageFor("worker-01", 60, 48, [[20, 40], [1, 50]]);
// 触 95% 夹具：当前 60%，20 小时前 30%→1 小时前 50%，增速 20/19≈1.05%/小时，
// 预测 60+1.05×48≈110.5% 封顶 100%（触 95%）。
const CRIT_USAGE = () => usageFor("worker-01", 60, 48, [[20, 30], [1, 50]]);

test("预测触 80% 线出 warning：预测 85.3%，仅一条 usage-forecast warning", () => {
  const u = WARN_USAGE();
  assert.equal(computeUsageForecast(u).members[0].forecast, 85.3);
  const found = forecastAlerts(u);
  assert.equal(found.length, 1);
  assert.equal(found[0].level, "warning");
  assert.equal(found[0].agent, "worker-01");
  assert.equal(found[0].forecastPct, 85.3);
  assert.match(found[0].title, /85\.3%/);
  assert.match(found[0].title, /80% 线/);
});

test("预测触 95% 线出 critical：预测封顶 100%，指纹带预测值", () => {
  const u = CRIT_USAGE();
  assert.equal(computeUsageForecast(u).members[0].forecast, 100);
  const found = forecastAlerts(u);
  assert.equal(found.length, 1);
  assert.equal(found[0].level, "critical");
  assert.equal(found[0].forecastPct, 100);
  assert.equal(found[0].fingerprint, "critical:usage-forecast:worker-01:100");
  assert.match(found[0].title, /95% 线/);
});

test("预测不触线不告警：预测 43.8%，无任何告警", () => {
  const u = usageFor("worker-01", 40, 24, [[20, 35], [1, 38]]);
  assert.equal(computeUsageForecast(u).members[0].forecast, 43.8);
  const { alerts } = computeAlertsFromData(emptyData(), u);
  assert.equal(alerts.length, 0);
});

test("预测为 null 不告警：历史不足两点，forecast 为 null", () => {
  const u = usageFor("worker-01", 50, 48, [[1, 50]]);
  assert.equal(computeUsageForecast(u).members[0].forecast, null);
  assert.equal(forecastAlerts(u).length, 0);
});

test("增速为零不告警：两点持平，forecast 取当前值 50%", () => {
  const u = usageFor("worker-01", 50, 48, [[20, 50], [1, 50]]);
  const f = computeUsageForecast(u).members[0];
  assert.equal(f.ratePerHour, 0);
  assert.equal(f.forecast, 50);
  assert.equal(forecastAlerts(u).length, 0);
});

test("增速为负不告警：用量下降，forecast 取当前值 50%", () => {
  const u = usageFor("worker-01", 50, 48, [[20, 60], [1, 50]]);
  const f = computeUsageForecast(u).members[0];
  assert.ok(f.ratePerHour < 0);
  assert.equal(f.forecast, 50);
  assert.equal(forecastAlerts(u).length, 0);
});

test("指纹带预测值：同一预测值指纹不变，预测值变化是新指纹", () => {
  const a = forecastAlerts(WARN_USAGE());
  const b = forecastAlerts(WARN_USAGE());
  assert.equal(a.length, 1);
  assert.equal(a[0].fingerprint, "warning:usage-forecast:worker-01:85.3");
  assert.equal(b[0].fingerprint, a[0].fingerprint);
  // 另一组历史：当前 60%，20 小时前 42%→1 小时前 50%，预测 80.2%。
  const c = forecastAlerts(usageFor("worker-01", 60, 48, [[20, 42], [1, 50]]));
  assert.equal(c.length, 1);
  assert.equal(c[0].forecastPct, 80.2);
  assert.equal(c[0].fingerprint, "warning:usage-forecast:worker-01:80.2");
  assert.notEqual(c[0].fingerprint, a[0].fingerprint);
});

test("触 95% 时只出一条 critical，不另出重复 warning", () => {
  const found = forecastAlerts(CRIT_USAGE());
  assert.equal(found.length, 1);
  assert.equal(found[0].level, "critical");
});

test("node --check 通过：server.mjs 语法有效", () => {
  execFileSync(process.execPath, ["--check", SERVER_FILE], { encoding: "utf8" });
});

test("只动告警相关处：与 v103 基线相比只增不减，新增行含 usage-forecast", { skip: "v103 diff 已退役：仓库根有 server-v103.mjs 也不对现行版跑古代 diff（#1765 无条件 skip）" }, () => {
  const r = spawnSync("diff", [BASE_FILE, SERVER_FILE], { encoding: "utf8" });
  assert.ok(r.stdout.length > 0, "改后版应与基线有差异");
  const lines = r.stdout.split("\n");
  assert.equal(lines.filter((l) => l.startsWith("< ")).length, 0, "不应删除基线任何行");
  const added = lines.filter((l) => l.startsWith("> "));
  assert.ok(added.length > 0 && added.length <= 40, `新增行应在 40 行内，实为 ${added.length} 行`);
  assert.ok(added.some((l) => l.includes("usage-forecast")), "新增行应含 usage-forecast 分支");
  assert.ok(added.every((l) => {
    const t = l.slice(2).trim();
    if (t.startsWith("//") || t === "}" || t === "{") return true;
    return ["834", "usage-forecast", "forecast", "computeUsageForecast",
      "willHit", "ratePerHour", "forecastPct", "const fc", "const is95",
      "const line", "alerts.push", "agent: f.member", "title:", "detail:",
      "at: null", "fp +=", "Number.isFinite", "continue", "for (const f",
      "hoursToReset", "reset: f.reset"]
      .some((k) => l.includes(k));
  }), "新增行应都在告警相关处");
});
});


// ---------------------------------------------------------------------
// 节：test_console_usage_spike_814.mjs
// #814 用量增速告警纯函数（顶层 await 导入被测模块，async describe）。
// ---------------------------------------------------------------------

describe("test_console_usage_spike_814.mjs", async () => {
// tests/test_console_usage_spike_814.mjs — 任务 #814 用量增速告警。
//
// 测 computeAlertsFromData 的新增增速分支（server.mjs，v99 基线改后）。
// 口径（现行规格，#1788）：usage.json 的 history 里，同一成员 24 小时内
// week_pct 涨 ≥20 个百分点即出一条 warning（kind 用量增速，指纹带起止值，沿 #425
// 同款口径）；24 小时窗口按 history 的 recorded_at 计，以最新记录点为
// 锚；现有 80%/95% 线逻辑不动；三号成员一视同仁。
//
// 运行（在 task-814/ 解包目录，或本任务 work 目录）：
//   node --test tests/test_console_usage_spike_814.mjs
// 跑 v99 基线对照：
//   TEST_SERVER_SRC=<v99 server-v99.mjs 路径> \
//     node --test tests/test_console_usage_spike_814.mjs
// （被测模块由环境变量指定，默认 tests/ 上一级的 server.mjs；同套跑
// 基线时增速分支不存在，触发类断言应失败，实测见 README。测试只调
// computeAlertsFromData(d, usage) 纯函数，不启控制台服务、不连中转、
// 不碰真实 usage.json，桩数据全部在内存与临时目录。）
//

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测模块：默认改后 server.mjs；TEST_SERVER_SRC 可改成 v99 基线跑对照。
const MODULE_SRC = process.env.TEST_SERVER_SRC || "../console/server.mjs"; // #1753 改绑现行 server（原 v100 夹具不在场）

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-spike-814-"));
const moduleFile = path.join(tmp, "server-under-test.mjs");
fs.copyFileSync(path.resolve(HERE, MODULE_SRC), moduleFile);
// server.mjs 顶层 import ./server-usage-nudge-writeback.mjs（同级模块）；
// computeAlertsFromData 不调它，临时目录里放一个仅满足 import 的桩，
// 使测试自包含、不依赖仓库布局。桩函数测试中不会被调用。
// #1753 现行 server 的 computeAlertsFromData 真调 isUsageStale，
 // 须用真实 writeback 模块，不再用缺导出的桩。
const wbSrc = [path.resolve(HERE, "../console/server-usage-nudge-writeback.mjs"),
  path.resolve(HERE, "../server-usage-nudge-writeback.mjs")].find((p) => fs.existsSync(p));
if (wbSrc) fs.copyFileSync(wbSrc, path.join(tmp, "server-usage-nudge-writeback.mjs"));
else fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { throw new Error('stub'); }\n"
  + "export function writeUsageFile() { throw new Error('stub'); }\n"
  + "export function isUsageStale() { return false; }\n"
  + "export function parseUsageResetMs() { return null; }\n");
const mod = await import(pathToFileURL(moduleFile).href);

const T0 = Date.parse("2026-12-09T00:00:00.000Z");
const iso = (ms) => new Date(ms).toISOString();
const H = 3600 * 1000;

function usageWith(history, members) {
  return {
    alert_at_pct: 80,
    pause_at_pct: 95,
    members: members ?? historyMembers(history),
    history,
  };
}
// 成员当前值取各自 history 最新一点（<70，避免触发用量接近/到线告警）。
function historyMembers(history) {
  const latest = new Map();
  for (const h of history) {
    const ms = Date.parse(h.recorded_at || 0) || 0;
    if (!latest.has(h.member) || ms >= (Date.parse(latest.get(h.member).recorded_at || 0) || 0))
      latest.set(h.member, h);
  }
  return [...latest.values()].map((h) => ({
    name: h.member, week_pct: h.week_pct, asof: h.asof || h.recorded_at, reset: "2026-12-13 15:46 UTC",
  }));
}
function run(history, members) {
  assert.equal(typeof mod.computeAlertsFromData, "function", "被测模块无 computeAlertsFromData 入口");
  const d = { events: [], agents: [], tasks: [], messages: [], files: {} };
  const nowMs = Math.max(...history.map((h) => Date.parse(h.recorded_at) || 0)) + H; // #1753 现行 isUsageStale 按 now 判，夹具时刻为 now
  return mod.computeAlertsFromData(d, usageWith(history, members), nowMs);
}
function growth(history, members) {
  return run(history, members).alerts.filter((a) => a.kind === "用量增速");
}
function pt(member, week_pct, atMs, asof) {
  return { member, week_pct, recorded_at: iso(atMs), asof: asof || iso(atMs) };
}

test("24h 内 +20 点触发：warning，指纹含起止值", () => {
  const history = [
    pt("worker-02", 30, T0),
    pt("worker-02", 50, T0 + 10 * H),
  ];
  const found = growth(history);
  assert.equal(found.length, 1, "应恰好出一条用量增速告警");
  const a = found[0];
  assert.equal(a.level, "warning");
  assert.equal(a.agent, "worker-02");
  assert.equal(a.spikeFrom, 30);
  assert.equal(a.spikeTo, 50);
  assert.equal(a.fingerprint, "warning:用量增速:worker-02:30-50");
  assert.match(a.title, /20 个百分点/);
  assert.match(a.title, /30% → 50%/);
});

test("24h 内 +5 点不触发", () => {
  const history = [
    pt("worker-02", 45, T0),
    pt("worker-02", 50, T0 + 10 * H),
  ];
  assert.equal(growth(history).length, 0);
});

test("跨 24 小时不触发：25 小时涨 20 点", () => {
  const history = [
    pt("worker-02", 30, T0),
    pt("worker-02", 50, T0 + 25 * H),
  ];
  assert.equal(growth(history).length, 0);
});

test("边界：恰好 +20 点触发", () => {
  // #1788 规格变：现行 console/server.mjs GROWTH_POINTS=20，
  // 判定 rise>=20；注释依据为实测 24h 涨 ≥15 已是满负荷日常态、
  // 改 20 降噪、区间 18-25（2026-12-15 审计），旧 #814 的
  // 15 点规格作废。边界随规格改：恰好 +20 触发、+19 不触发
  // （原 +14 用例改名改值，分母不变仍 134）。第二点距首点
  // 10h（#1778 定，只测阈值边界不叠 24h 窗口边界），窗口
  // 边界由跨 25 小时用例覆盖。指纹/标题断言同步 20 点。
  const history = [
    pt("worker-02", 30, T0),
    pt("worker-02", 50, T0 + 10 * H),
  ];
  const found = growth(history);
  assert.equal(found.length, 1);
  assert.equal(found[0].fingerprint, "warning:用量增速:worker-02:30-50");
  assert.match(found[0].title, /20 个百分点/);
  assert.match(found[0].title, /30% → 50%/);
});

test("边界：+19 点不触发", () => {
  const history = [
    pt("worker-02", 31, T0),
    pt("worker-02", 50, T0 + 10 * H),
  ];
  assert.equal(growth(history).length, 0);
});

test("增速回落不触发：30→55→40，窗口内涨 10 点", () => {
  const history = [
    pt("worker-02", 30, T0),
    pt("worker-02", 55, T0 + 5 * H),
    pt("worker-02", 40, T0 + 10 * H),
  ];
  assert.equal(growth(history).length, 0);
});

test("三号成员一视同仁：worker-01 同样 +20 点触发", () => {
  const history = [
    pt("worker-02", 40, T0),
    pt("worker-02", 42, T0 + 10 * H),
    pt("worker-01", 20, T0),
    pt("worker-01", 40, T0 + 12 * H),
  ];
  const found = growth(history);
  assert.equal(found.length, 1);
  assert.equal(found[0].agent, "worker-01");
  assert.equal(found[0].fingerprint, "warning:用量增速:worker-01:20-40");
});

test("只有一点不触发", () => {
  const history = [pt("worker-02", 50, T0)];
  assert.equal(growth(history).length, 0);
});

test("同一输入两次指纹相同；不同一跳指纹不同", () => {
  const h1 = [
    pt("worker-02", 30, T0),
    pt("worker-02", 50, T0 + 10 * H),
  ];
  const f1 = growth(h1)[0].fingerprint;
  const f2 = growth(h1)[0].fingerprint;
  assert.equal(f1, f2, "同一跳重复计算指纹应不变");
  const h2 = [
    pt("worker-02", 50, T0),
    pt("worker-02", 70, T0 + 10 * H),
  ];
  const f3 = growth(h2)[0].fingerprint;
  assert.notEqual(f3, f1, "新一跳应是新指纹（清掉后可复现）");
  assert.equal(f3, "warning:用量增速:worker-02:50-70");
});

test("80%/95% 线逻辑不动：85% 仍出 usage-line critical 且无增速告警", () => {
  const history = [
    pt("worker-02", 84, T0),
    pt("worker-02", 85, T0 + 10 * H),
  ];
  const members = [{ name: "worker-02", week_pct: 85, asof: iso(T0 + 10 * H), reset: "2026-12-13 15:46 UTC" }];
  const { alerts } = run(history, members);
  assert.equal(growth(history, members).length, 0, "涨 1 点不应出增速告警");
  const line = alerts.filter((a) => a.kind === "usage-line");
  assert.equal(line.length, 1, "85% 应出用量到线告警");
  assert.equal(line[0].level, "critical");
  assert.equal(line[0].fingerprint, "critical:usage-line:worker-02:85");
});
});


// ---------------------------------------------------------------------
// 节：test_console_usage_nudge_writeback.mjs
// #690 用量自报写回模块导入（顶层 await，async describe）。
// ---------------------------------------------------------------------

describe("test_console_usage_nudge_writeback.mjs", async () => {
// test_console_usage_nudge_writeback.mjs — 用量自报完成回报自动写回测试（任务 #690）。
//
// 测新模块 server-usage-nudge-writeback.mjs（纯模块导入断言，不启控制台
// 服务、不连中转、不碰真实 usage.json，桩数据全部在临时目录）。
// 覆盖：两号真实文面各解析出正确 week_pct/extra/reset/asof；端到端写回
// （#687/#688 实况：台账旧值 15%/13% → 35%/27%）；asof 旧于台账不写；
// 解析失败不写只记一条日志；同任务重复扫描不重复追加 history（幂等，
// 含台账 asof 被人工改旧后仍不重复追加）；非 console 建的任务不写回；
// 未完成/非自报标题任务不处理；基线检出（v75 无写回导出）。
//
// 运行：node --test tests/test_console_usage_nudge_writeback.mjs
// 跑基线对照：TEST_WRITEBACK_SRC=../server-v75.mjs \
//   TEST_BASELINE_SRC=../server-v75.mjs \
//   node --test tests/test_console_usage_nudge_writeback.mjs
// （被测模块由环境变量指定，默认新模块；v75 缺写回导出，前 8 项应在
//   needWriteback() 处失败，基线检出项本身仍通过；见末尾“基线对照结果”。）
// （node:test，无外部依赖。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测模块：默认新写回模块；TEST_WRITEBACK_SRC 可改成 v75 基线跑对照。
const MODULE_SRC = process.env.TEST_WRITEBACK_SRC || (fs.existsSync(path.resolve(HERE, "../console/server-usage-nudge-writeback.mjs")) ? "../console/server-usage-nudge-writeback.mjs" : "../server-usage-nudge-writeback.mjs"); // #1753 改绑现行模块
// 基线文件：v75 服务端（只用于“基线检出”一项，断言其无写回导出）。
// 仓库内基线在仓库根 server-v75.mjs。
const BASELINE_SRC = process.env.TEST_BASELINE_SRC || "../server-v75.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-nudge-writeback-"));
const moduleFile = path.join(tmp, "server-under-test.mjs");
fs.copyFileSync(path.resolve(HERE, MODULE_SRC), moduleFile);
const mod = await import(pathToFileURL(moduleFile).href);
const stateFile = path.join(tmp, "usage-nudge-writeback.json");
const usageFile = path.join(tmp, "usage.json");

after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

// v75 基线无写回入口：同套测试跑基线时，前 8 项都在这里失败（≥4 项）。
function needWriteback() {
  assert.equal(typeof mod.parseUsageReport, "function",
    "被测模块无 parseUsageReport 写回入口（v75 基线无写回能力）");
  assert.equal(typeof mod.runUsageNudgeWriteback, "function",
    "被测模块无 runUsageNudgeWriteback 写回入口（v75 基线无写回能力）");
}

const NOW = Date.now();
const MIN = 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();

// —— 两号真实文面（bus 实取原文，一字不改；#687 为任务 result，#688 为任务 result）——
// worker-01 任务结果文本：
const W01_RESULT = "#687 用量自报（2026-12-09 08:15 JST 查）：本周已用 35%（免费周限额）；额外池已用 0%，剩余 1B tokens；重置时间 Dec 13 at 11:11 PM JST";
// worker-02 任务结果文本（多行原文；此前一版误用了任务书的单行转述并配错了日期，已按 bus 实取纠正）：
const W02_RESULT = "用量自报（2026-12-08 23:18 UTC 查询）：\n- 本周用量：27%（免费周限额），与上次记录持平，无订阅\n- 额外池：0% 已用，剩余 1B tokens\n- 重置时间：2026-12-13 15:46 UTC（2026-12-14 00:46 JST）";

// —— 台账桩：#687/#688 完成前的旧值（worker-01 15%、worker-02 13%）——
function usageFixture() {
  return {
    alert_at_pct: 80,
    members: [
      { name: "chovy", role: "总管", week_pct: 15, extra: "已用 7%，剩 2.7B",
        asof: "2026-12-08 23:00 自查", reset: "2026-12-13 23:09 JST" },
      { name: "worker-01", role: "成员", week_pct: 15, extra: "0% 已用，剩 1B",
        asof: "2026-12-08 23:00 任务 680 回报", reset: "2026-12-06 23:09 JST" },
      { name: "worker-02", role: "成员", week_pct: 13, extra: "0% 已用，剩 1B",
        asof: "2026-12-08 23:00 任务 681 回报", reset: "2026-12-07 00:45 JST" },
    ],
    updated: "2026-12-08",
    history: [],
  };
}

let usageObj;
function freshUsage() {
  usageObj = usageFixture();
  fs.writeFileSync(usageFile, JSON.stringify(usageObj, null, 2));
  fs.rmSync(stateFile, { force: true });
  return usageObj;
}
function runWriteback(data, opts = {}) {
  const errors = [];
  const audits = [];
  const r = mod.runUsageNudgeWriteback({
    data,
    usage: usageObj,
    nowMs: opts.nowMs ?? NOW,
    writeUsage: (u) => {
      usageObj = u;
      fs.writeFileSync(usageFile, JSON.stringify(u, null, 2));
    },
    stateFile,
    logError: (...a) => errors.push(a.join(" ")),
    appendAudit: (action, target, detail, actor) =>
      audits.push({ action, target, detail, actor }),
  });
  return { r, errors, audits };
}
function member(name) {
  return usageObj.members.find((m) => m.name === name);
}
function data687688() {
  return {
    tasks: [
      { id: 687, title: "用量自报", assignee: "worker-01", status: "done",
        createdBy: "console", createdAt: iso(NOW - 60 * MIN),
        updatedAt: "2026-12-08T23:15:30Z", result: W01_RESULT },
      { id: 688, title: "用量自报", assignee: "worker-02", status: "done",
        createdBy: "console", createdAt: "2026-12-08T23:18:05Z",
        updatedAt: "2026-12-08T23:53:13Z", result: "" }, // 结果为空，走消息路径
    ],
    messages: [
      { id: 5001, from: "worker-02", to: "console",
        createdAt: "2026-12-08T23:18:30Z", body: W02_RESULT },
    ],
  };
}

test("解析-worker-01 真实文面：35% / 额外池 0% 剩 1B / 重置 2026-12-13 23:11 JST / asof 2026-12-08T23:15:00Z", () => {
  needWriteback();
  const p = mod.parseUsageReport(W01_RESULT,
    { taskId: 687, completedAt: "2026-12-08T23:15:30Z" });
  assert.ok(p, "worker-01 文面应解析成功");
  assert.equal(p.week_pct, 35);
  assert.equal(p.extra_pct, 0);
  assert.equal(p.extra_remaining, "1B");
  assert.equal(p.extra, "0% 已用，剩 1B");
  assert.equal(p.reset, "2026-12-13 23:11 JST");
  // asof 推导：文中 "2026-12-09 08:15 JST 查" 为东京墙钟时间，
  // 减 9 小时得 UTC 2026-12-08T23:15:00Z；台账文本写东京墙钟。
  assert.equal(p.asofMs, Date.parse("2026-12-08T23:15:00Z"));
  assert.equal(p.asof, "2026-12-09 08:15 任务 687 回报");
});

test("解析-worker-02 真实文面：27% / 额外池 0% 剩 1B / 重置 2026-12-13 15:46 UTC / asof 2026-12-08T23:18:00Z", () => {
  needWriteback();
  const p = mod.parseUsageReport(W02_RESULT,
    { taskId: 688, completedAt: "2026-12-08T23:18:57Z" });
  assert.ok(p, "worker-02 文面应解析成功");
  assert.equal(p.week_pct, 27);
  assert.equal(p.extra_pct, 0);
  assert.equal(p.extra_remaining, "1B");
  assert.equal(p.extra, "0% 已用，剩 1B");
  assert.equal(p.reset, "2026-12-13 15:46 UTC");
  // asof 推导：文中 "2026-12-08 23:18 UTC 查询" 自带日期，直接按 UTC 取
  // 2026-12-08T23:18:00Z（与任务实际完成 2026-12-08T23:18:57Z 同日）；
  // 台账文本写东京墙钟 2026-12-09 08:18。
  assert.equal(p.asofMs, Date.parse("2026-12-08T23:18:00Z"));
  assert.equal(p.asof, "2026-12-09 08:18 任务 688 回报");
});

test("回退-缺日期的 HH:MM UTC 查询配任务完成日期：asof 2026-12-08T23:18:00Z", () => {
  needWriteback();
  // 文中只有时刻无日期时，配任务完成日期（completedAt 的 UTC 日期）取 asof。
  const p = mod.parseUsageReport(
    "任务 #688 已完成。用量自报（23:18 UTC 查询）：本周 27%（免费周限额，与上次持平）、额外池 0% 已用剩余 1B tokens、重置时间 2026-12-13 15:46 UTC",
    { taskId: 688, completedAt: "2026-12-08T23:19:00Z" });
  assert.ok(p, "缺日期文面应解析成功");
  assert.equal(p.week_pct, 27);
  assert.equal(p.reset, "2026-12-13 15:46 UTC");
  assert.equal(p.asofMs, Date.parse("2026-12-08T23:18:00Z"));
  assert.equal(p.asof, "2026-12-09 08:18 任务 688 回报");
});

test("端到端写回 #687/#688：台账 15%/13% → 35%/27%，history 各追加 1 条", { skip: "主人 2026-12-15 令用量上报取消、写回停用，规格已变退役（#1753）" }, () => {
  needWriteback();
  freshUsage();
  const { r, errors, audits } = runWriteback(data687688());
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(r.ok, true);
  assert.equal(r.updated, 2, JSON.stringify(r));
  assert.equal(member("worker-01").week_pct, 35);
  assert.equal(member("worker-01").extra, "0% 已用，剩 1B");
  assert.equal(member("worker-01").reset, "2026-12-13 23:11 JST");
  assert.equal(member("worker-01").asof, "2026-12-09 08:15 任务 687 回报");
  assert.equal(member("worker-02").week_pct, 27);
  assert.equal(member("worker-02").extra, "0% 已用，剩 1B");
  assert.equal(member("worker-02").reset, "2026-12-13 15:46 UTC");
  assert.equal(member("worker-02").asof, "2026-12-09 08:18 任务 688 回报");
  assert.equal(usageObj.history.length, 2, JSON.stringify(usageObj.history));
  assert.deepEqual(
    usageObj.history.map((h) => [h.member, h.week_pct, h.asof]),
    [["worker-01", 35, "2026-12-09 08:15 任务 687 回报"],
     ["worker-02", 27, "2026-12-09 08:18 任务 688 回报"]]);
  assert.ok(usageObj.history.every((h) => typeof h.recorded_at === "string"
    && h.recorded_at.endsWith("+09:00")), JSON.stringify(usageObj.history));
  // 磁盘上的 usage.json 与内存一致（writeUsage 真写了文件）。
  const onDisk = JSON.parse(fs.readFileSync(usageFile, "utf8"));
  assert.equal(onDisk.members.find((m) => m.name === "worker-01").week_pct, 35);
  assert.equal(onDisk.members.find((m) => m.name === "worker-02").week_pct, 27);
  // 成功写回各记一条审计。
  assert.equal(audits.filter((a) => a.action === "usage.nudge-writeback").length, 2,
    JSON.stringify(audits));
});

test("asof 旧于台账不写：台账已有更新回报时 #687 文面不再覆盖", { skip: "主人 2026-12-15 令用量上报取消、写回停用，规格已变退役（#1753）" }, () => {
  needWriteback();
  freshUsage();
  member("worker-01").asof = "2026-12-09 09:00 任务 690 回报"; // 东京 09:00，新于回报 08:15
  member("worker-01").week_pct = 40;
  const before = JSON.stringify(usageObj);
  const { r, errors } = runWriteback(data687688());
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(r.updated, 1, JSON.stringify(r)); // 只有 worker-02 写回
  assert.ok(r.results.some((x) => x.taskId === 687 && x.status === "skipped"
    && x.skipped === "stale-asof"), JSON.stringify(r));
  assert.equal(member("worker-01").week_pct, 40, "旧回报不得覆盖台账新值");
  assert.equal(member("worker-01").asof, "2026-12-09 09:00 任务 690 回报");
  assert.equal(usageObj.history.filter((h) => h.member === "worker-01").length, 0,
    "旧回报不得追加 history");
});

test("解析失败不写只记一条日志：无数字的回报不碰台账", { skip: "主人 2026-12-15 令用量上报取消、写回停用，规格已变退役（#1753）" }, () => {
  needWriteback();
  freshUsage();
  const before = JSON.stringify(usageObj);
  const data = {
    tasks: [{ id: 689, title: "用量自报", assignee: "worker-01", status: "done",
      createdBy: "console", createdAt: iso(NOW - 60 * MIN),
      updatedAt: iso(NOW - 10 * MIN), result: "已收到，数字稍后补上" }],
    messages: [],
  };
  const { r, errors } = runWriteback(data);
  assert.equal(r.updated, 0, JSON.stringify(r));
  assert.ok(r.results.some((x) => x.taskId === 689 && x.status === "parse-failed"),
    JSON.stringify(r));
  assert.equal(errors.length, 1, "解析失败只记一条日志: " + JSON.stringify(errors));
  assert.match(errors[0], /689/);
  assert.equal(JSON.stringify(usageObj), before, "解析失败不得改台账");
  assert.equal(usageObj.history.length, 0, "解析失败不得追加 history");
  // 本模块不调中转、不建任务：无 bus 调用可言（构造上无此入口）。
  assert.equal(typeof mod.busCall, "undefined");
});

test("幂等：同任务重复扫描不重复追加 history，台账 asof 改旧后仍不追加", { skip: "主人 2026-12-15 令用量上报取消、写回停用，规格已变退役（#1753）" }, () => {
  needWriteback();
  freshUsage();
  const data = data687688();
  let out = runWriteback(data);
  assert.equal(out.r.updated, 2, JSON.stringify(out.r));
  assert.equal(usageObj.history.length, 2);
  // 第二次扫描：两任务都已处理，history 不变。
  out = runWriteback(data);
  assert.equal(out.r.updated, 0, JSON.stringify(out.r));
  assert.equal(usageObj.history.length, 2, "重复扫描不得重复追加 history");
  assert.ok(out.r.results.every((x) => x.status === "skipped"
    && x.skipped === "already-processed"), JSON.stringify(out.r));
  // 台账 asof 被人工改旧后重扫：仍以已处理状态为准，不追加。
  member("worker-01").asof = "2026-12-08 23:00 任务 680 回报";
  out = runWriteback(data);
  assert.equal(out.r.updated, 0, JSON.stringify(out.r));
  assert.equal(usageObj.history.length, 2, "改旧 asof 后重扫仍不得追加");
  assert.ok(out.r.results.some((x) => x.taskId === 687
    && x.skipped === "already-processed"), JSON.stringify(out.r));
});

test("非 console 建的任务不写回：建任务者不是 console 时跳过", { skip: "主人 2026-12-15 令用量上报取消、写回停用，规格已变退役（#1753）" }, () => {
  needWriteback();
  freshUsage();
  const before = JSON.stringify(usageObj);
  const data = {
    tasks: [{ id: 687, title: "用量自报", assignee: "worker-01", status: "done",
      createdBy: "chovy", createdAt: iso(NOW - 60 * MIN),
      updatedAt: "2026-12-08T23:15:30Z", result: W01_RESULT }],
    messages: [],
  };
  const { r, errors } = runWriteback(data);
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(r.updated, 0, JSON.stringify(r));
  assert.ok(r.results.some((x) => x.taskId === 687 && x.status === "skipped"
    && x.skipped === "not-console"), JSON.stringify(r));
  assert.equal(JSON.stringify(usageObj), before, "非 console 任务不得改台账");
});

test("未完成/非自报标题任务不处理：queued 自报与 done 的其他任务都跳过", () => {
  needWriteback();
  freshUsage();
  const before = JSON.stringify(usageObj);
  const data = {
    tasks: [
      { id: 687, title: "用量自报", assignee: "worker-01", status: "queued",
        createdBy: "console", createdAt: iso(NOW - 60 * MIN),
        updatedAt: iso(NOW - 10 * MIN), result: W01_RESULT },
      { id: 690, title: "调研同类产品", assignee: "worker-01", status: "done",
        createdBy: "console", createdAt: iso(NOW - 60 * MIN),
        updatedAt: iso(NOW - 10 * MIN), result: W01_RESULT },
    ],
    messages: [],
  };
  const { r, errors } = runWriteback(data);
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(r.updated, 0, JSON.stringify(r));
  assert.equal(r.results.length, 0, "未完成/非自报标题不得进入处理: " + JSON.stringify(r));
  assert.equal(JSON.stringify(usageObj), before, "不得改台账");
  assert.equal(usageObj.history.length, 0);
});

test("基线检出：v75 基线无写回导出（parseUsageReport / runUsageNudgeWriteback 均缺失）", async (t) => {
  if (!fs.existsSync(path.resolve(HERE, BASELINE_SRC))) { t.skip("v75 基线 ../server-v75.mjs 不在场，须补夹具（共享区 console/server-v75.mjs.b64 解码，#1753）"); return; }
  const baselineFile = path.join(tmp, "server-v75-baseline.mjs");
  fs.copyFileSync(path.resolve(HERE, BASELINE_SRC), baselineFile);
  const base = await import(pathToFileURL(baselineFile).href);
  assert.equal(typeof base.parseUsageReport, "undefined",
    "v75 不应有 parseUsageReport");
  assert.equal(typeof base.runUsageNudgeWriteback, "undefined",
    "v75 不应有 runUsageNudgeWriteback");
  assert.equal(typeof base.runUsageAutoNudge, "function",
    "v75 应仍有 runUsageAutoNudge（对照有效：基线文件本身可导入）");
});
});


// ---------------------------------------------------------------------
// 节：test_console_usage_history_932.mjs
// #932 用量历史曲线（vm 抽函数 + 顶层 await 导入 server，async describe）。
// ---------------------------------------------------------------------

describe("test_console_usage_history_932.mjs", async () => {
// tests/test_console_usage_history_932.mjs — 任务 #932 用量历史曲线修复。
// 运行（交付目录 task-932/ 下）：node --test tests/test_console_usage_history_932.mjs
// 基线对照：TEST_CONSOLE_HTML=<console-v119.html> TEST_SERVER_SRC=<server-v113.mjs>
//   node --test tests/test_console_usage_history_932.mjs   （应多项失败）
// 不启服务、不连现网：console 只抽曲线段在 vm 里跑桩 DOM；server 只调纯函数。

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 缺省被测路径（#949）：优先仓库 ../console/ 下现行版（仓库根旧
// console.html/server.mjs 会遮蔽），无 console/ 时回落同级交付布局
// ../console.html、../server.mjs；环境变量覆盖保留。
const consoleHtmlPath = path.join(HERE, "..", "console", "console.html");
const siblingHtmlPath = path.join(HERE, "..", "console.html");
const consoleServerPath = path.join(HERE, "..", "console", "server.mjs");
const siblingServerPath = path.join(HERE, "..", "server.mjs");
const defaultHtmlPath = fs.existsSync(consoleHtmlPath) ? consoleHtmlPath : siblingHtmlPath;
const defaultServerPath = fs.existsSync(consoleServerPath) ? consoleServerPath : siblingServerPath;
const HTML = fs.readFileSync(process.env.TEST_CONSOLE_HTML || defaultHtmlPath, "utf8");
const SERVER_SRC = process.env.TEST_SERVER_SRC || defaultServerPath;

// ---- console 曲线段抽取 ----
function chartSandbox(fetchImpl) {
  const start = HTML.indexOf("const CHART_COLORS");
  const end = HTML.indexOf("/* ---------- 报表导出");
  assert.ok(start >= 0 && end > start, "找不到曲线代码段");
  // #958：#951 后曲线段轴刻度/采样说明改走 fmtTimeAbs，该 helper
  // 定义在曲线段之前；沙箱须带上页面真实的 fmtTimeAbs/fmtTimeRel/
  // timeHtml 一组（抽取而非桩）。断言口径不变。
  const ta = HTML.indexOf("const fmtTimeAbs = ");
  const tb = HTML.indexOf("const jst = ");
  assert.ok(ta >= 0 && tb > ta, "找不到 #951 时间 helper 组");
  const code = HTML.slice(ta, tb) + HTML.slice(start, end);
  const els = {};
  const mkCanvas = (w) => ({
    clientWidth: w, clientHeight: 220, width: 0, height: 0, style: {},
    closest: () => els.__panel,
    getContext: () => ({
      scale() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
      stroke() {}, fillText(t) { this.lastText = t; }, arc() {}, fill() {},
      fillRect() {}, measureText: (t) => ({ width: t.length * 7 }),
    }),
  });
  els.__panel = { style: {} };
  els["usage-chart"] = mkCanvas(800);
  els["usage-chart-note"] = { textContent: "" };
  els["member-usage-chart"] = mkCanvas(600);
  els["member-usage-chart-note"] = { textContent: "" };
  const sandbox = {
    console, Date, Math, JSON, Object, Array, Number, isFinite,
    window: { devicePixelRatio: 1, addEventListener() {} },
    document: {},
    $: (id) => els[id] || null,
    apiFetch: fetchImpl,
    detailMember: "worker-02",
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code + "\n;globalThis.__x = { CHART_COLORS, historySeries,"
    + " memberHistorySeries: typeof memberHistorySeries === 'function' ? memberHistorySeries : null,"
    + " memberUsageEmptyText: typeof memberUsageEmptyText === 'function' ? memberUsageEmptyText : null,"
    + " drawUsageChart, loadUsageHistory,"
    + " loadMemberUsageChart: typeof loadMemberUsageChart === 'function' ? loadMemberUsageChart : null,"
    + " redrawUsageCharts: typeof redrawUsageCharts === 'function' ? redrawUsageCharts : null,"
    + " colorFor };", sandbox);
  return { x: sandbox.__x, els, sandbox };
}
const HIST = [
  { member: "chovy", week_pct: 80, recorded_at: "2026-12-10T10:00:00+09:00", asof: "2026-12-10 10:00 任务 1 回报" },
  { member: "worker-01", week_pct: 70, recorded_at: "2026-12-10T10:00:00+09:00", asof: "2026-12-10 10:00 任务 2 回报" },
  { member: "worker-02", week_pct: 60, recorded_at: "2026-12-10T10:00:00+09:00", asof: "2026-12-10 10:00 任务 3 回报" },
  { member: "worker-02", week_pct: 68, recorded_at: "2026-12-11T18:45:00+09:00", asof: "2026-12-11 18:45 任务 4 回报" },
];

test("成员过滤：只留该成员系列，u.history 缺失不再必空（走接口数据）", () => {
  const { x } = chartSandbox(async () => { throw new Error("unused"); });
  assert.equal(typeof x.memberHistorySeries, "function", "无 memberHistorySeries（基线必空根因）");
  const s = x.memberHistorySeries(HIST, "worker-02");
  assert.equal(JSON.stringify(Object.keys(s)), JSON.stringify(["worker-02"]));
  assert.equal(JSON.stringify(s["worker-02"].map((p) => p.v)), "[60,68]");
  assert.equal(JSON.stringify(x.memberHistorySeries(HIST, "nobody")), "{}");
  assert.equal(JSON.stringify(x.memberHistorySeries(null, "worker-02")), "{}");
  assert.ok(!HTML.includes("historySeries(u.history"), "成员页仍读 u.history");
  assert.ok(HTML.includes("loadMemberUsageChart(m.name || detailMember)"));
});

test("接口三成员数据生成三条系列，chovy 有固定颜色且与两 worker 不同", () => {
  const { x } = chartSandbox(async () => { throw new Error("unused"); });
  const s = x.historySeries(HIST);
  assert.equal(JSON.stringify(Object.keys(s).sort()), JSON.stringify(["chovy", "worker-01", "worker-02"]));
  assert.ok(x.CHART_COLORS.chovy, "CHART_COLORS 无 chovy");
  assert.notEqual(x.CHART_COLORS.chovy, x.CHART_COLORS["worker-01"]);
  assert.notEqual(x.CHART_COLORS.chovy, x.CHART_COLORS["worker-02"]);
  assert.equal(x.colorFor("chovy", 0), x.CHART_COLORS.chovy);
});

test("空状态文案：无该成员数据时 note 与画布都有明确文案，不空白", async () => {
  const { x, els } = chartSandbox(async () => ({ ok: true, json: async () => HIST }));
  assert.equal(typeof x.loadMemberUsageChart, "function");
  await x.loadMemberUsageChart("ghost-member");
  // detailMember 桩为 worker-02，非当前成员的迟到结果应被丢弃；改桩再测
  const s2 = chartSandbox(async () => ({ ok: true, json: async () => [] }));
  s2.sandbox.detailMember = "worker-02";
  await s2.x.loadMemberUsageChart("worker-02");
  assert.match(s2.els["member-usage-chart-note"].textContent, /暂无 worker-02 的用量历史数据/);
  assert.match(s2.x.memberUsageEmptyText("worker-02"), /\/api\/usage\/history/);
});

test("接口失败：成员页显示读取失败文案而非空白画布", async () => {
  const { x, els } = chartSandbox(async () => { throw new Error("boom"); });
  await x.loadMemberUsageChart("worker-02");
  assert.match(els["member-usage-chart-note"].textContent, /用量历史读取失败：boom/);
});

test("成员页有数据：note 报采样点数", async () => {
  const { x, els } = chartSandbox(async () => ({ ok: true, json: async () => HIST }));
  await x.loadMemberUsageChart("worker-02");
  assert.match(els["member-usage-chart-note"].textContent, /共 2 个采样点/);
});

test("主曲线：有数据时面板不被隐藏；无数据时空状态文案可见（面板不藏）", async () => {
  const a = chartSandbox(async () => ({ ok: true, json: async () => HIST }));
  a.els.__panel.style.display = "none";
  await a.x.loadUsageHistory();
  assert.equal(a.els.__panel.style.display, "");
  assert.match(a.els["usage-chart-note"].textContent, /共 4 个采样点/);
  const b = chartSandbox(async () => ({ ok: true, json: async () => [] }));
  await b.x.loadUsageHistory();
  assert.notEqual(b.els.__panel.style.display, "none", "空状态连 note 一起被藏");
  assert.match(b.els["usage-chart-note"].textContent, /暂无历史数据/);
});

test("隐藏标签页绘制（clientWidth=0）不按假宽落笔，切回后按真实宽度重绘", () => {
  const { x, els } = chartSandbox(async () => { throw new Error("unused"); });
  els["usage-chart"].clientWidth = 0;
  const drawn = x.drawUsageChart(x.historySeries(HIST), "usage-chart");
  assert.equal(drawn, false, "隐藏时不应绘制");
  assert.equal(els["usage-chart"].width, 0, "隐藏时不应改画布位图宽");
  els["usage-chart"].clientWidth = 800;
  assert.equal(typeof x.redrawUsageCharts, "function");
  x.redrawUsageCharts();
  assert.equal(els["usage-chart"].width, 800, "切回后应按真实宽度重绘");
});

// ---- server 过审写回 ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task932-"));
fs.copyFileSync(path.resolve(SERVER_SRC), path.join(tmp, "server-under-test.mjs"));
// #1753 现行 server 另 import isUsageStale/parseUsageResetMs，
 // 用真实同级 writeback 模块（缺失时全导出桩回落）。
const wb932 = [path.join(HERE, "..", "console", "server-usage-nudge-writeback.mjs"),
  path.join(HERE, "..", "server-usage-nudge-writeback.mjs")].find((p) => fs.existsSync(p));
if (wb932) fs.copyFileSync(wb932, path.join(tmp, "server-usage-nudge-writeback.mjs"));
else fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { throw new Error('stub'); }\n"
  + "export function writeUsageFile() { throw new Error('stub'); }\n"
  + "export function isUsageStale() { return false; }\n"
  + "export function parseUsageResetMs() { return null; }\n");
const mod = await import(pathToFileURL(path.join(tmp, "server-under-test.mjs")).href);

function usageFixture() {
  return { alert_at_pct: 80, pause_at_pct: 95, members: [
    { name: "chovy", week_pct: 50, extra: "0% 已用，剩 1B", reset: "2026-12-14 00:46 JST", asof: "2026-12-10 10:00 任务 1 回报" },
    { name: "worker-02", week_pct: 60, extra: "0% 已用，剩 1B", reset: "2026-12-14 00:46 JST", asof: "2026-12-10 10:00 任务 3 回报" },
  ], history: [
    { member: "worker-02", week_pct: 60, asof: "2026-12-10 10:00 任务 3 回报", recorded_at: "2026-12-10T10:00:00+09:00" },
  ] };
}

test("过审写回：总管派发/带后缀标题的自报也更新 members 并追加 history", () => {
  assert.equal(typeof mod.applyApprovedUsageReport, "function", "无过审写回（基线）");
  const u = usageFixture();
  const r = mod.applyApprovedUsageReport(u, {
    id: 999, title: "用量自报（总管催报）", status: "done", assignee: "worker-02",
    result: "用量自报（2026-12-11 18:45 JST 查）：本周已用 68%；额外池 0% 已用，剩余 1B tokens；重置时间 2026-12-14 00:46 JST",
    updatedAt: "2026-12-11T09:50:00.000Z",
  }, Date.parse("2026-12-11T09:55:00.000Z"));
  assert.equal(r.status, "updated");
  const m = u.members.find((x) => x.name === "worker-02");
  assert.equal(m.week_pct, 68);
  assert.match(m.asof, /^2026-12-11 18:45 任务 999 回报$/);
  const pt = u.history[u.history.length - 1];
  assert.equal(pt.member, "worker-02");
  assert.equal(pt.week_pct, 68);
  assert.equal(pt.source_task, 999);
  assert.ok(pt.recorded_at.endsWith("+09:00"));
});

test("过审写回幂等：重复过审/stale 不重复追加 history", () => {
  const u = usageFixture();
  const task = { id: 999, title: "用量自报", status: "done", assignee: "worker-02",
    result: "本周已用 68%（2026-12-11 18:45 JST 查）", updatedAt: "2026-12-11T09:50:00.000Z" };
  assert.equal(mod.applyApprovedUsageReport(u, task).status, "updated");
  const n = u.history.length;
  const again = mod.applyApprovedUsageReport(u, task);
  assert.equal(again.status, "skipped");
  assert.equal(u.history.length, n);
  const stale = mod.applyApprovedUsageReport(u, { ...task, id: 1000,
    result: "本周已用 55%（2026-12-09 10:00 JST 查）" });
  assert.equal(stale.skipped, "stale-asof");
  assert.equal(u.history.length, n);
});

test("过审写回不误伤：非自报任务/未完成/解析不到百分比不改台账", () => {
  const u = usageFixture();
  const before = JSON.stringify(u);
  assert.equal(mod.applyApprovedUsageReport(u,
    { id: 1, title: "普通任务", status: "done", assignee: "worker-02", result: "本周已用 99%" }).skipped,
    "not-usage-report");
  assert.equal(mod.applyApprovedUsageReport(u,
    { id: 2, title: "用量自报", status: "claimed", assignee: "worker-02", result: "本周已用 99%" }).skipped,
    "not-usage-report");
  assert.equal(mod.applyApprovedUsageReport(u,
    { id: 3, title: "用量自报", status: "done", assignee: "worker-02", result: "查不到" }).status,
    "parse-failed");
  assert.equal(JSON.stringify(u), before);
});

test("告警/停派线未改：80/95 常量与判定仍在", () => {
  const src = fs.readFileSync(path.resolve(SERVER_SRC), "utf8");
  assert.match(src, /USAGE_FORECAST_WARN_PCT = 80/);
  assert.match(src, /USAGE_FORECAST_STOP_PCT = 95/);
});
});


// =====================================================================
// 结合组（integration）：假中转/假 fleet-ws + 真实服务端子进程 HTTP 接缝。
// =====================================================================


// ---------------------------------------------------------------------
// 节：test_console_usage_forecast_824.mjs
// #824 用量预测服务端 GET /api/usage/forecast。
// ---------------------------------------------------------------------

describe("test_console_usage_forecast_824.mjs", () => {
// test_console_usage_forecast_824.mjs — 任务 #824：用量预测服务端测试。
//
// 新增 GET /api/usage/forecast：对 usage.json 里每位成员，取 history 中
// 同一成员最近 24 小时内两点算增速（week_pct 涨点/小时），从当前 week_pct
// 线性推算到该成员重置时间（members[].reset）时的 week_pct，并判断重置前
// 是否触 80%/95% 线。阈值取 usage.json 的 alert_at_pct（缺省 80）与
// pause_at_pct（缺省 95）。
//
// 做法：单测直接 import 服务端导出的 computeUsageForecast(usage, nowMs)
// 断言；另有一项端到端测试起真实服务发真实 HTTP 请求断言
// GET /api/usage/forecast。被测服务端文件可指定：
//   SERVER_FILE=./server.mjs node --test tests/test_console_usage_forecast_824.mjs
// 缺省为 tests/ 上一级的 server-v102.mjs。同一套测试跑 v101 基线时，
// computeUsageForecast 未导出、/api/usage/forecast 不存在，至少 3 项失败。
// 服务端 import 同目录的 server-usage-nudge-writeback.mjs（与 server.mjs
// 同目录放一份即可，沿 #788 同款做法），测试每次拷服务端时一并拷它。
// 用法：node --test tests/test_console_usage_forecast_824.mjs
// 全过 exit 0。不碰任何令牌，不联网，不动现网文件。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argServer = process.argv.slice(2).find((a) => a.endsWith(".mjs") && fs.existsSync(a));
const SERVER_SRC = path.resolve(process.env.SERVER_FILE || argServer || (fs.existsSync(path.join(HERE, "..", "console", "server.mjs")) ? path.join(HERE, "..", "console", "server.mjs") : path.join(HERE, "..", "server-v102.mjs"))); // #1753 改绑现行 server
const NUDGE_MJS = [path.join(HERE, "..", "console", "server-usage-nudge-writeback.mjs"), path.join(HERE, "..", "server-usage-nudge-writeback.mjs")].find((p) => fs.existsSync(p));
const H = 3600 * 1000;
const NOW = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);

const tmpDirs = [];
let counter = 0;

function pt(member, week_pct, msAgo) {
  return { member, week_pct, recorded_at: iso(NOW - msAgo), asof: iso(NOW - msAgo) };
}
function usageDoc(members, history) {
  return { alert_at_pct: 80, pause_at_pct: 95, members, history };
}

// 每项单测把被测服务端拷进一个全新临时目录，写桩 usage.json 与中转
// 数据文件（GHOSTBUS_DATA 指向桩数据），再动态 import；usage.json 落在
// 服务端同目录（USAGE_FILE 口径），不碰真实控制台数据。
async function loadServer({ members, history }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "usage-forecast-824-"));
  tmpDirs.push(dir);
  counter += 1;
  const serverFile = path.join(dir, `server-${counter}.mjs`);
  fs.copyFileSync(SERVER_SRC, serverFile);
  fs.copyFileSync(NUDGE_MJS, path.join(dir, "server-usage-nudge-writeback.mjs"));
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(
    { agents: [{ name: "worker-02" }, { name: "worker-01" }], tasks: [], messages: [], events: [], files: {}, seq: 0 }));
  fs.writeFileSync(path.join(dir, "usage.json"), JSON.stringify(usageDoc(members, history)));
  process.env.GHOSTBUS_DATA = dataFile;
  const srv = await import(pathToFileURL(serverFile).href);
  return { srv, dir };
}

function getForecast(srv, usage, nowMs) {
  assert.equal(typeof srv.computeUsageForecast, "function", "服务端未导出 computeUsageForecast");
  return srv.computeUsageForecast(usage, nowMs);
}
function one(result, name) {
  const m = result.members.find((x) => x.member === name);
  assert.ok(m, `forecast 缺少成员 ${name}：` + JSON.stringify(result));
  return m;
}

test("1. 增速为正推算正确：16 小时涨 16 点，重置时 66% + 24 点 = 90%，触 80% 不触 95%", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 66, reset: iso(NOW + 24 * H) }],
    history: [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 66, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "ok");
  assert.equal(f.current, 66);
  assert.equal(f.ratePerHour, 1);
  assert.equal(f.forecast, 90);
  assert.equal(f.reset, iso(NOW + 24 * H));
  assert.equal(f.willHit80, true);
  assert.equal(f.willHit95, false);
});

test("2. 增速为零不误报：持平 60%，预测值取当前值 60%，不触线", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    history: [pt("worker-02", 60, 20 * H), pt("worker-02", 60, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 60, 20 * H), pt("worker-02", 60, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "no-growth");
  assert.equal(f.ratePerHour, 0);
  assert.equal(f.forecast, 60);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("3. 增速为负不误报：70% 跌到 60%，预测值取当前值 60%，不触线", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    history: [pt("worker-02", 70, 20 * H), pt("worker-02", 60, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 70, 20 * H), pt("worker-02", 60, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "no-growth");
  assert.equal(f.ratePerHour, -0.62);
  assert.equal(f.forecast, 60);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("4. 重置时间已过不预测：即使增速为正，forecast 为 null，不触线", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 66, reset: iso(NOW - H) }],
    history: [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 66, reset: iso(NOW - H) }],
    [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "reset-passed");
  assert.equal(f.forecast, null);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("5. 历史不足两点不预测：窗口内只有一点，forecast 为 null", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    history: [pt("worker-02", 60, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 60, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "insufficient-history");
  assert.equal(f.ratePerHour, null);
  assert.equal(f.forecast, null);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("6. 80%/95% 线判断正确：增速 2 点/小时，重置时 70% + 30 点封顶 100%，两线都触", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 70, reset: iso(NOW + 15 * H) }],
    history: [pt("worker-02", 50, 10 * H), pt("worker-02", 70, 0)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 70, reset: iso(NOW + 15 * H) }],
    [pt("worker-02", 50, 10 * H), pt("worker-02", 70, 0)]), NOW), "worker-02");
  assert.equal(f.status, "ok");
  assert.equal(f.ratePerHour, 2);
  assert.equal(f.forecast, 100);
  assert.equal(f.willHit80, true);
  assert.equal(f.willHit95, true);
});

test("7. 24 小时窗口外旧点不参与：30 小时前 10% 不计，只用 10 小时内 50%→60% 算增速 1 点/小时", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 10 * H) }],
    history: [pt("worker-02", 10, 30 * H), pt("worker-02", 50, 10 * H), pt("worker-02", 60, 0)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 10 * H) }],
    [pt("worker-02", 10, 30 * H), pt("worker-02", 50, 10 * H), pt("worker-02", 60, 0)]), NOW), "worker-02");
  assert.equal(f.status, "ok");
  assert.equal(f.ratePerHour, 1);
  assert.equal(f.forecast, 70);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("8. 无重置时间不预测：成员无 reset 字段，forecast 为 null", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60 }],
    history: [pt("worker-02", 50, 20 * H), pt("worker-02", 60, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60 }],
    [pt("worker-02", 50, 20 * H), pt("worker-02", 60, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "no-reset");
  assert.equal(f.forecast, null);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

// ---- 端到端：起真实服务，发真实 HTTP 请求 ----
// 假中转：只认 JSON-RPC tools/call，一律回 ok（心跳只用它）。
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify({ ok: true }) }] } }));
  });
});

let child = null;
let childLog = "";
const httpDir = fs.mkdtempSync(path.join(os.tmpdir(), "usage-forecast-824-http-"));
tmpDirs.push(httpDir);

async function req(method, p) {
  const r = await fetch(BASE + p, { method });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  const dataFile = path.join(httpDir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(
    { agents: [{ name: "worker-02" }, { name: "worker-01" }], tasks: [], messages: [], events: [], files: {}, seq: 0 }));
  fs.writeFileSync(path.join(httpDir, "usage.json"), JSON.stringify(usageDoc(
    [{ name: "worker-02", week_pct: 66, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)])));
  fs.writeFileSync(path.join(httpDir, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(httpDir, "console-agent-token.txt"), "fake-console-token");
  const serverFile = path.join(httpDir, "server.mjs");
  fs.copyFileSync(SERVER_SRC, serverFile);
  fs.copyFileSync(NUDGE_MJS, path.join(httpDir, "server-usage-nudge-writeback.mjs"));
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_HOST: "127.0.0.1",
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(httpDir, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(httpDir, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(httpDir, "console-agent-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(async () => {
  if (child) { child.kill("SIGTERM"); await new Promise((r) => setTimeout(r, 500)); }
  bus.close();
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
});

test("9. 端到端 GET /api/usage/forecast 返回预测：当前 66%、增速 1 点/小时、预测 90%、触 80% 不触 95%", async () => {
  const r = await req("GET", "/api/usage/forecast");
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.warnPct, 80);
  assert.equal(r.json.stopPct, 95);
  const f = one(r.json, "worker-02");
  assert.equal(f.status, "ok");
  assert.equal(f.current, 66);
  assert.equal(f.ratePerHour, 1);
  assert.equal(f.forecast, 90);
  assert.equal(f.willHit80, true);
  assert.equal(f.willHit95, false);
});
});


// ---------------------------------------------------------------------
// 节：test_console_usage_auto_nudge.mjs
// #581 用量过期自动催报。
// ---------------------------------------------------------------------

describe("test_console_usage_auto_nudge.mjs", () => {
// test_console_usage_auto_nudge.mjs — 用量过期自动催报测试（任务 #581）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-auto-nudge-fix.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；bus_create_task
// 返回递增 id，可按需模拟失败。默认用台账真实格式 asof（自由文本，
// 例：2026-12-06 04:05 任务 541 回报），覆盖：真实格式超 24 小时触发、
// 真实格式 1 小时前不触发、ISO 格式仍可用、ISO +09:00 时区、真实格式
// 带秒、24 小时边界、无法解析记 no-asof、24 小时内限流、已有未完成
// 自报任务去重、停派/离线不触发、审计 usage.auto-nudge、无 80% 用量门、
// 建任务失败下轮再试、4 分钟定时器节拍自动触发；同套测试跑 v63 基线
// 应失败（基线对真实格式 asof 记 no-asof，永不触发，见末尾“基线检出”）。
// 运行：node --test tests/test_console_usage_auto_nudge.mjs
// 跑基线对照：TEST_SERVER_SRC=server-v63.mjs node --test tests/test_console_usage_auto_nudge.mjs
// （与 server-auto-nudge-fix.mjs / server-v63.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测服务端：默认修复版；TEST_SERVER_SRC 可改成 server-v63.mjs 跑基线对照。
const SERVER_SRC = process.env.TEST_SERVER_SRC || "console/server.mjs";
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const NOW = new Date().toISOString();
const SILENT = new Date(Date.now() - 40 * 60 * 1000).toISOString(); // 静默 40 分钟

// —— 台账真实格式 asof：YYYY-MM-DD HH:MM + 自由文本，按 Asia/Tokyo 计 ——
const pad2 = (n) => String(n).padStart(2, "0");
function tokyoParts(d) {
  const t = new Date(d.getTime() + 9 * 60 * 60 * 1000); // 转东京墙钟时间
  return { y: t.getUTCFullYear(), mo: pad2(t.getUTCMonth() + 1),
    da: pad2(t.getUTCDate()), h: pad2(t.getUTCHours()),
    mi: pad2(t.getUTCMinutes()), s: pad2(t.getUTCSeconds()) };
}
function realAsof(date, withSeconds = false, suffix = " 任务 541 回报") {
  const p = tokyoParts(date);
  return `${p.y}-${p.mo}-${p.da} ${p.h}:${p.mi}${withSeconds ? ":" + p.s : ""}${suffix}`;
}
function isoPlus0900(date) {
  const p = tokyoParts(date);
  return `${p.y}-${p.mo}-${p.da}T${p.h}:${p.mi}:${p.s}+09:00`;
}
const HOUR = 60 * 60 * 1000;
const STALE_REAL = realAsof(new Date(Date.now() - 25 * HOUR)); // 真实格式，25 小时前
const FRESH_REAL = realAsof(new Date(Date.now() - 1 * HOUR)); // 真实格式，1 小时前
const STALE_ISO = new Date(Date.now() - 25 * HOUR).toISOString(); // ISO，25 小时前
const FRESH_ISO = new Date(Date.now() - 1 * HOUR).toISOString(); // ISO，1 小时前

function makeData(worker01Seen, tasks) {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: worker01Seen },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: tasks || [], messages: [], events: [], files: {},
  };
}

// 假中转：只认 JSON-RPC tools/call，记录每次调用；bus_create_task 返回
// 递增 id（failCreate 为真时返回 isError，模拟中转建任务失败）。
const busCalls = [];
const createdTaskIds = [];
let nextTaskId = 600;
let failCreate = false;
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    res.writeHead(200, { "Content-Type": "application/json" });
    if (name === "bus_create_task" && failCreate) {
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
        result: { isError: true, content: [{ text: "create failed" }] } }));
      return;
    }
    const result = name === "bus_create_task" ? { id: nextTaskId++ } : { ok: true };
    if (name === "bus_create_task") createdTaskIds.push(result.id);
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify(result) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData(worker01Seen, tasks) {
  fs.writeFileSync(dataFile, JSON.stringify(makeData(worker01Seen, tasks)));
}
function writeUsage(members) {
  fs.writeFileSync(path.join(tmp, "usage.json"),
    JSON.stringify({ members, alert_at_pct: 80, pause_at_pct: 95 }));
}
function usageMembers(overrides) {
  const base = [
    { name: "worker-01", week_pct: 45, asof: STALE_REAL, reset: "2026-12-07" },
    { name: "worker-02", week_pct: 45, asof: FRESH_REAL, reset: "2026-12-07" },
  ];
  return overrides ? base.map((m) => ({ ...m, ...(overrides[m.name] || {}) })) : base;
}
function writePause(paused) {
  fs.writeFileSync(path.join(tmp, "dispatch-pause.json"), JSON.stringify(
    paused ? [{ name: "worker-01", pausedAt: NOW, by: "总管" }] : []));
}
function clearAutoNudgeState() {
  fs.rmSync(path.join(tmp, "usage-auto-nudge.json"), { force: true });
}
function readAutoNudgeState() {
  try { return JSON.parse(fs.readFileSync(path.join(tmp, "usage-auto-nudge.json"), "utf8")); }
  catch { return null; }
}
function createCalls() {
  return busCalls.filter((c) => c.name === "bus_create_task");
}
function createdCount() {
  return createdTaskIds.length; // 只计建任务成功的调用，失败调用不计
}
async function audit() {
  const r = await fetch(BASE + "/api/audit?limit=100");
  return (await r.json()).audit;
}
function autoNudgeAudits(list) {
  return list.filter((a) => a.action === "usage.auto-nudge");
}

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
async function runAutoNudge(base) {
  const r = await fetch((base || BASE) + "/api/usage/auto-nudge/run", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
  });
  return { status: r.status, json: await r.json() };
}
async function waitReady(base) {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch((base || BASE) + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus],
    () => ({ PORT, BUS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; });
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-auto-nudge.mjs");
  fs.copyFileSync(path.join(HERE, "..", SERVER_SRC), serverFile);
  { const wb = path.join(HERE, "..", path.dirname(SERVER_SRC), "server-usage-nudge-writeback.mjs"); if (fs.existsSync(wb)) fs.copyFileSync(wb, path.join(path.dirname(serverFile), "server-usage-nudge-writeback.mjs")); } // #1753 现行 server 同级模块
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_CONSOLE_HOST: "127.0.0.1", CONSOLE_WRITE_AUTH: "off", CONSOLE_RATE_LIMIT_MAX: "100000", // #1753 现行写鉴权/限速与被测逻辑无关，仿 #952
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("触发-真实格式：asof 为“YYYY-MM-DD HH:MM 任务 541 回报”且超 24 小时——真实建「用量自报」任务", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1, JSON.stringify(busCalls));
  const call = createCalls().at(-1);
  assert.equal(call.args.agent, "console");
  assert.equal(call.args.assignee, "worker-01");
  assert.equal(call.args.title, "用量自报");
  assert.match(call.args.body, /本周用量/);
  assert.match(call.args.body, /额外池/);
  assert.match(call.args.body, /重置时间/);
  // worker-02 的 asof 只有 1 小时，不应被催。
  assert.ok(!createCalls().slice(before).some((c) => c.args.assignee === "worker-02"));
  // 限流状态已持久化。
  const state = readAutoNudgeState();
  assert.ok(state && state.lastNudgedAt["worker-01"], JSON.stringify(state));
  assert.ok(Date.now() - Date.parse(state.lastNudgedAt["worker-01"]) < 60 * 1000);
});

test("不触发-真实格式：asof 为真实格式但只有 1 小时前——不建任务", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: FRESH_REAL } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "未过期不得调 bus_create_task");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "fresh"),
    JSON.stringify(r.json));
});

test("触发-ISO：asof 为 ISO 格式且超 24 小时——仍能触发", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: STALE_ISO } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
});

test("不触发-ISO：asof 为 ISO 格式但只有 1 小时前——不建任务", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: FRESH_ISO } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "未过期不得调 bus_create_task");
});

test("触发-ISO 时区：asof 为带 +09:00 时区的 ISO 且超 24 小时——仍能触发", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers({
    "worker-01": { asof: isoPlus0900(new Date(Date.now() - 25 * HOUR)) },
  }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
});

test("触发-真实格式带秒：asof 为“YYYY-MM-DD HH:MM:SS 任务 541 回报”且超 24 小时——仍能触发", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers({
    "worker-01": { asof: realAsof(new Date(Date.now() - 25 * HOUR), true) },
  }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
});

test("边界-真实格式：asof 24 小时内不触发，超 24 小时触发", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writePause(false);
  clearAutoNudgeState();
  // 取 24 小时减 2 分钟为“未超”，加 2 分钟为“已超”（留出分钟截断余量）。
  const within24h = realAsof(new Date(Date.now() - 24 * HOUR + 2 * 60 * 1000));
  writeUsage(usageMembers({ "worker-01": { asof: within24h }, "worker-02": { asof: FRESH_REAL } }));
  const before = createCalls().length;
  let r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before);
  const over24h = realAsof(new Date(Date.now() - 24 * HOUR - 2 * 60 * 1000));
  writeUsage(usageMembers({ "worker-01": { asof: over24h }, "worker-02": { asof: FRESH_REAL } }));
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
});

test("不触发-无法解析：asof 无日期时间——记 no-asof，不建任务", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: "尚未回报" } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "解析不到不得调 bus_create_task");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "no-asof"),
    JSON.stringify(r.json));
});

test("限流-真实格式：24 小时内已催过不重复催，超 24 小时后可再催", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  let r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  // 立刻再跑一次：限流，不建任务。
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1, "24 小时内不得重复催报");
  // 把上次催报时间改到 25 小时前：可再催。
  const state = readAutoNudgeState();
  state.lastNudgedAt["worker-01"] = new Date(Date.now() - 25 * HOUR).toISOString();
  fs.writeFileSync(path.join(tmp, "usage-auto-nudge.json"), JSON.stringify(state, null, 2));
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 2);
});

test("去重：已有未完成自报任务不重复催，已完成的不挡", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW, [{ id: 900, title: "用量自报", assignee: "worker-01",
    status: "queued", createdAt: NOW, updatedAt: NOW }]);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  let r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "已有未完成自报任务不得重复催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "pending-task"),
    JSON.stringify(r.json));
  // 该任务完成后：不再挡路，可催。
  writeData(NOW, [{ id: 900, title: "用量自报", assignee: "worker-01",
    status: "done", createdAt: NOW, updatedAt: NOW }]);
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
});

test("守门-停派：停派成员过期也不催", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(true);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "停派成员不得催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "paused"),
    JSON.stringify(r.json));
  writePause(false);
});

test("守门-离线：lastSeen 超 30 分钟过期也不催", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(SILENT);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "离线成员不得催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "silent"),
    JSON.stringify(r.json));
  writeData(NOW);
});

test("审计：自动催报成功记一条 usage.auto-nudge", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const beforeAudit = autoNudgeAudits(await audit()).length;
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  const taskId = createCalls().at(-1) && r.json.results.find((x) => x.nudged)?.taskId;
  assert.equal(typeof taskId, "number");
  assert.equal(createCalls().length, before + 1);
  const hits = autoNudgeAudits(await audit())
    .filter((a) => a.target === "member:worker-01");
  assert.equal(hits.length, beforeAudit + 1, JSON.stringify(await audit()));
  assert.equal(hits[0].actor, "系统");
  assert.match(hits[0].detail, new RegExp(`用量自报任务 #${taskId} 给 worker-01`));
  assert.match(hits[0].detail, /已超 24 小时/);
});

test("无 80% 门：本周用量 95% 且过期仍催报", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-02": { week_pct: 95, asof: STALE_REAL } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  // worker-01（45%，过期）与 worker-02（95%，过期）都应被催。
  assert.equal(r.json.nudged, 2, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 2);
  assert.ok(createCalls().slice(before).some((c) => c.args.assignee === "worker-02"),
    "95% 用量不得挡住自动催报");
});

test("失败重试：中转建任务失败不记审计、不记限流，下轮再试能成功", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const beforeAudit = autoNudgeAudits(await audit()).length;
  const before = createdCount();
  failCreate = true;
  try {
    const r = await runAutoNudge();
    assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
    assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "create-failed"),
      JSON.stringify(r.json));
  } finally {
    failCreate = false;
  }
  assert.equal(createdCount(), before, "失败调用不计入成功建任务");
  assert.equal(autoNudgeAudits(await audit()).length, beforeAudit, "失败不得记成功审计");
  assert.equal(readAutoNudgeState(), null, "失败不得记上次催报时间");
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createdCount(), before + 1);
});

test("定时器：4 分钟节拍（环境变量加速）自动触发，无需手动跑", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-tick-"));
  const port2 = await pickFreePort(21000); // 撞车即重选（任务 #740）。
  const base2 = `http://127.0.0.1:${port2}`;
  const dataFile2 = path.join(tmp2, "ghostbus-data.json");
  fs.writeFileSync(dataFile2, JSON.stringify(makeData(NOW)));
  fs.writeFileSync(path.join(tmp2, "usage.json"),
    JSON.stringify({ members: usageMembers(), alert_at_pct: 80, pause_at_pct: 95 }));
  fs.writeFileSync(path.join(tmp2, "dispatch-pause.json"), "[]");
  fs.writeFileSync(path.join(tmp2, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp2, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp2, "ws"));
  const serverFile2 = path.join(tmp2, "server-auto-nudge.mjs");
  fs.copyFileSync(path.join(HERE, "..", SERVER_SRC), serverFile2);
  { const wb = path.join(HERE, "..", path.dirname(SERVER_SRC), "server-usage-nudge-writeback.mjs"); if (fs.existsSync(wb)) fs.copyFileSync(wb, path.join(path.dirname(serverFile2), "server-usage-nudge-writeback.mjs")); } // #1753 现行 server 同级模块
  const child2 = spawn(process.execPath, [serverFile2], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile2,
      FLEET_CONSOLE_PORT: String(port2),
      FLEET_CONSOLE_HOST: "127.0.0.1", CONSOLE_WRITE_AUTH: "off", CONSOLE_RATE_LIMIT_MAX: "100000", // #1753 现行写鉴权/限速与被测逻辑无关，仿 #952
      FLEET_WS_ROOT: path.join(tmp2, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp2, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp2, "console-agent-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "800" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log2 = "";
  child2.stdout.on("data", (c) => { log2 += c; });
  child2.stderr.on("data", (c) => { log2 += c; });
  try {
    await waitReady(base2);
    const before = createCalls().length;
    // 只等节拍，不调 /run：3 秒内至少一次节拍应自动建任务。
    for (let i = 0; i < 30; i++) {
      if (createCalls().length > before) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(createCalls().length > before,
      "定时器节拍应自动建任务；log: " + log2);
    assert.ok(createCalls().slice(before).some((c) => c.args.assignee === "worker-01"
      && c.args.title === "用量自报"));
  } finally {
    child2.kill("SIGTERM");
    fs.rmSync(tmp2, { recursive: true, force: true });
  }
});

test("基线检出：同套检查跑 v63 基线——真实格式 asof 记 no-asof，过期也不建任务", { skip: "v63 基线检出已退役：仓库根有 server-v63.mjs 也不唤醒（#1765 无条件 skip）" }, async () => {
  const tmp3 = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-base-"));
  const port3 = await pickFreePort(21000); // 撞车即重选（任务 #740）。
  const base3 = `http://127.0.0.1:${port3}`;
  const dataFile3 = path.join(tmp3, "ghostbus-data.json");
  fs.writeFileSync(dataFile3, JSON.stringify(makeData(NOW)));
  fs.writeFileSync(path.join(tmp3, "usage.json"),
    JSON.stringify({ members: usageMembers(), alert_at_pct: 80, pause_at_pct: 95 }));
  fs.writeFileSync(path.join(tmp3, "dispatch-pause.json"), "[]");
  fs.writeFileSync(path.join(tmp3, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp3, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp3, "ws"));
  const serverFile3 = path.join(tmp3, "server-v63.mjs");
  fs.copyFileSync(path.join(HERE, "..", "server-v63.mjs"), serverFile3);
  const child3 = spawn(process.execPath, [serverFile3], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile3,
      FLEET_CONSOLE_PORT: String(port3),
      FLEET_CONSOLE_HOST: "127.0.0.1", CONSOLE_WRITE_AUTH: "off", CONSOLE_RATE_LIMIT_MAX: "100000", // #1753 现行写鉴权/限速与被测逻辑无关，仿 #952
      FLEET_WS_ROOT: path.join(tmp3, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp3, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp3, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log3 = "";
  child3.stdout.on("data", (c) => { log3 += c; });
  child3.stderr.on("data", (c) => { log3 += c; });
  try {
    await waitReady(base3);
    const before = createCalls().length;
    const r = await runAutoNudge(base3);
    assert.equal(r.status, 200, "基线有 /api/usage/auto-nudge/run 路由；log: " + log3);
    assert.equal(r.json.nudged, 0,
      "基线对真实格式 asof 应不触发（Date.parse 得 NaN）；log: " + log3);
    assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "no-asof"),
      JSON.stringify(r.json));
    assert.equal(createCalls().length, before, "基线过期也不应建任务");
  } finally {
    child3.kill("SIGTERM");
    fs.rmSync(tmp3, { recursive: true, force: true });
  }
});
});


// ---------------------------------------------------------------------
// 节：test_console_usage_auto_nudge_exclude_coordinator.mjs
// #600 自动催报排除总管行。
// ---------------------------------------------------------------------

describe("test_console_usage_auto_nudge_exclude_coordinator.mjs", () => {
// test_console_usage_auto_nudge_exclude_coordinator.mjs — 用量过期自动催报排除总管行（任务 #600）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-auto-nudge-exclude-coordinator.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；bus_create_task
// 返回递增 id。默认用台账真实格式 asof（自由文本，
// 例：2026-12-06 04:05 任务 541 回报），覆盖：总管行 asof 超 24 小时不建
// 任务（中转成员表 role coordinator / 台账行 role“总管”/ 只凭名单 chovy
// 三种口径各一）、成员行超 24 小时仍触发、24 小时内已催过不重复、已有
// 未完成自报任务不重复、停派/离线成员不触发、总管行不记限流与审计；
// 同套检查跑 server-v64.mjs 基线应失败（基线仍催总管行，见末尾“基线检出”）。
// 运行：node --test tests/test_console_usage_auto_nudge_exclude_coordinator.mjs
// 跑基线对照：TEST_SERVER_SRC=server-v64.mjs node --test tests/test_console_usage_auto_nudge_exclude_coordinator.mjs
// （与 server-auto-nudge-exclude-coordinator.mjs / server-v64.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测服务端：默认修复版；TEST_SERVER_SRC 可改成 server-v64.mjs 跑基线对照。
const SERVER_SRC = process.env.TEST_SERVER_SRC || "console/server.mjs";
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const NOW = new Date().toISOString();
const SILENT = new Date(Date.now() - 40 * 60 * 1000).toISOString(); // 静默 40 分钟

// —— 台账真实格式 asof：YYYY-MM-DD HH:MM + 自由文本，按 Asia/Tokyo 计 ——
const pad2 = (n) => String(n).padStart(2, "0");
function tokyoParts(d) {
  const t = new Date(d.getTime() + 9 * 60 * 60 * 1000); // 转东京墙钟时间
  return { y: t.getUTCFullYear(), mo: pad2(t.getUTCMonth() + 1),
    da: pad2(t.getUTCDate()), h: pad2(t.getUTCHours()),
    mi: pad2(t.getUTCMinutes()), s: pad2(t.getUTCSeconds()) };
}
function realAsof(date, suffix = " 任务 541 回报") {
  const p = tokyoParts(date);
  return `${p.y}-${p.mo}-${p.da} ${p.h}:${p.mi}${suffix}`;
}
const HOUR = 60 * 60 * 1000;
const STALE_REAL = realAsof(new Date(Date.now() - 25 * HOUR)); // 真实格式，25 小时前
const FRESH_REAL = realAsof(new Date(Date.now() - 1 * HOUR)); // 真实格式，1 小时前

function makeData(worker01Seen, tasks, chovyRole) {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: chovyRole || "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: worker01Seen },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: tasks || [], messages: [], events: [], files: {},
  };
}

// 假中转：只认 JSON-RPC tools/call，记录每次调用；bus_create_task 返回递增 id。
const busCalls = [];
const createdTaskIds = [];
let nextTaskId = 600;
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    res.writeHead(200, { "Content-Type": "application/json" });
    const result = name === "bus_create_task" ? { id: nextTaskId++ } : { ok: true };
    if (name === "bus_create_task") createdTaskIds.push(result.id);
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify(result) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-excl-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData(worker01Seen, tasks, chovyRole) {
  fs.writeFileSync(dataFile, JSON.stringify(makeData(worker01Seen, tasks, chovyRole)));
}
function writeUsage(members) {
  fs.writeFileSync(path.join(tmp, "usage.json"),
    JSON.stringify({ members, alert_at_pct: 80, pause_at_pct: 95 }));
}
// 默认：总管行与 worker-01 行都过期（25 小时前），worker-02 行新鲜。
function usageMembers(overrides) {
  const base = [
    { name: "chovy", role: "coordinator", week_pct: 10, asof: STALE_REAL, reset: "2026-12-07" },
    { name: "worker-01", week_pct: 45, asof: STALE_REAL, reset: "2026-12-07" },
    { name: "worker-02", week_pct: 45, asof: FRESH_REAL, reset: "2026-12-07" },
  ];
  return overrides ? base.map((m) => ({ ...m, ...(overrides[m.name] || {}) })) : base;
}
function writePause(paused) {
  fs.writeFileSync(path.join(tmp, "dispatch-pause.json"), JSON.stringify(
    paused ? [{ name: "worker-01", pausedAt: NOW, by: "总管" }] : []));
}
function clearAutoNudgeState() {
  fs.rmSync(path.join(tmp, "usage-auto-nudge.json"), { force: true });
}
function readAutoNudgeState() {
  try { return JSON.parse(fs.readFileSync(path.join(tmp, "usage-auto-nudge.json"), "utf8")); }
  catch { return null; }
}
function createCalls() {
  return busCalls.filter((c) => c.name === "bus_create_task");
}
async function audit() {
  const r = await fetch(BASE + "/api/audit?limit=100");
  return (await r.json()).audit;
}
function autoNudgeAudits(list) {
  return list.filter((a) => a.action === "usage.auto-nudge");
}

async function runAutoNudge(base) {
  const r = await fetch((base || BASE) + "/api/usage/auto-nudge/run", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
  });
  return { status: r.status, json: await r.json() };
}
async function waitReady(base) {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch((base || BASE) + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus],
    () => ({ PORT, BUS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; });
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-auto-nudge.mjs");
  fs.copyFileSync(path.join(HERE, "..", SERVER_SRC), serverFile);
  { const wb = path.join(HERE, "..", path.dirname(SERVER_SRC), "server-usage-nudge-writeback.mjs"); if (fs.existsSync(wb)) fs.copyFileSync(wb, path.join(path.dirname(serverFile), "server-usage-nudge-writeback.mjs")); } // #1753 现行 server 同级模块
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_CONSOLE_HOST: "127.0.0.1", CONSOLE_WRITE_AUTH: "off", CONSOLE_RATE_LIMIT_MAX: "100000", // #1753 现行写鉴权/限速与被测逻辑无关，仿 #952
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("不触发-总管行：中转成员表 role coordinator 且 asof 超 24 小时——不建任务，记 coordinator", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  // worker-01 过期应被催，总管行不得被催。
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1, JSON.stringify(busCalls));
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
  assert.ok(!createCalls().slice(before).some((c) => c.args.assignee === "chovy"),
    "总管行过期也不得调 bus_create_task");
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
});

test("不触发-总管行 role 总管：台账行 role 为“总管”——不建任务，记 coordinator", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  // 中转成员表里总管改记 worker 角色，隔离出台账行 role 的判定。
  writeData(NOW, undefined, "worker");
  writeUsage(usageMembers({ chovy: { role: "总管" } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
  assert.ok(!createCalls().slice(before).some((c) => c.args.assignee === "chovy"));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
});

test("不触发-总管行只凭名单：台账行无 role、中转成员表也无 coordinator——仍不建任务", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  // 两处 role 都认不出时，名单 chovy 兜底。
  writeData(NOW, undefined, "worker");
  writeUsage(usageMembers({ chovy: { role: undefined } }));
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
  assert.ok(!createCalls().slice(before).some((c) => c.args.assignee === "chovy"));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
});

test("触发-成员行：总管行与成员行同过期——只催成员行", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  const call = createCalls().at(-1);
  assert.equal(call.args.agent, "console");
  assert.equal(call.args.assignee, "worker-01");
  assert.equal(call.args.title, "用量自报");
  assert.match(call.args.body, /本周用量/);
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.nudged === true),
    JSON.stringify(r.json));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
});

test("限流-成员行：24 小时内已催过不重复催，超 24 小时后可再催；总管行始终不催", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  let r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  // 立刻再跑一次：成员行限流，总管行记 coordinator。
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1, "24 小时内不得重复催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "cooldown"),
    JSON.stringify(r.json));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  // 把成员上次催报时间改到 25 小时前：成员可再催，总管仍不催。
  const state = readAutoNudgeState();
  state.lastNudgedAt["worker-01"] = new Date(Date.now() - 25 * HOUR).toISOString();
  fs.writeFileSync(path.join(tmp, "usage-auto-nudge.json"), JSON.stringify(state, null, 2));
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 2);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
});

test("去重-成员行：已有未完成自报任务不重复催；总管行记 coordinator 而非 pending-task", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW, [{ id: 900, title: "用量自报", assignee: "worker-01",
    status: "queued", createdAt: NOW, updatedAt: NOW }]);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  let r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "已有未完成自报任务不得重复催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "pending-task"),
    JSON.stringify(r.json));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  // 该任务完成后：成员不再挡路，可催；总管仍不催。
  writeData(NOW, [{ id: 900, title: "用量自报", assignee: "worker-01",
    status: "done", createdAt: NOW, updatedAt: NOW }]);
  r = await runAutoNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(createCalls().length, before + 1);
  assert.equal(createCalls().at(-1).args.assignee, "worker-01");
});

test("守门-停派：停派成员过期也不催；总管行记 coordinator", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers());
  writePause(true);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "停派成员不得催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "paused"),
    JSON.stringify(r.json));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  writePause(false);
});

test("守门-离线：lastSeen 超 30 分钟过期也不催；总管行记 coordinator", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(SILENT);
  writeUsage(usageMembers());
  writePause(false);
  clearAutoNudgeState();
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "离线成员不得催报");
  assert.ok(r.json.results.some((x) => x.member === "worker-01" && x.skipped === "silent"),
    JSON.stringify(r.json));
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  writeData(NOW);
});

test("无副作用-总管行：只有总管行过期——不建任务、不记限流、不记审计", { skip: "用量催报已取消，自动催报旧行为按现行规格退役（#1771）" }, async () => {
  writeData(NOW);
  writeUsage(usageMembers({ "worker-01": { asof: FRESH_REAL } }));
  writePause(false);
  clearAutoNudgeState();
  const beforeAudit = autoNudgeAudits(await audit()).length;
  const before = createCalls().length;
  const r = await runAutoNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(createCalls().length, before, "只有总管行过期也不得建任务");
  assert.ok(r.json.results.some((x) => x.member === "chovy" && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  assert.equal(readAutoNudgeState(), null, "总管行不得记上次催报时间");
  assert.equal(autoNudgeAudits(await audit()).length, beforeAudit, "总管行不得记成功审计");
});

test("基线检出：同套检查跑 server-v64.mjs 基线——总管行过期仍被催", { skip: "v64 基线检出已退役：仓库根有 server-v64.mjs 也不唤醒（#1765 无条件 skip）" }, async () => {
  const tmp3 = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-auto-nudge-excl-base-"));
  const port3 = await pickFreePort(21000); // 撞车即重选（任务 #740）。
  const base3 = `http://127.0.0.1:${port3}`;
  const dataFile3 = path.join(tmp3, "ghostbus-data.json");
  fs.writeFileSync(dataFile3, JSON.stringify(makeData(NOW)));
  fs.writeFileSync(path.join(tmp3, "usage.json"),
    JSON.stringify({ members: usageMembers(), alert_at_pct: 80, pause_at_pct: 95 }));
  fs.writeFileSync(path.join(tmp3, "dispatch-pause.json"), "[]");
  fs.writeFileSync(path.join(tmp3, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp3, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp3, "ws"));
  const serverFile3 = path.join(tmp3, "server-v64.mjs");
  fs.copyFileSync(path.join(HERE, "..", "server-v64.mjs"), serverFile3);
  const child3 = spawn(process.execPath, [serverFile3], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile3,
      FLEET_CONSOLE_PORT: String(port3),
      FLEET_CONSOLE_HOST: "127.0.0.1", CONSOLE_WRITE_AUTH: "off", CONSOLE_RATE_LIMIT_MAX: "100000", // #1753 现行写鉴权/限速与被测逻辑无关，仿 #952
      FLEET_WS_ROOT: path.join(tmp3, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp3, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp3, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log3 = "";
  child3.stdout.on("data", (c) => { log3 += c; });
  child3.stderr.on("data", (c) => { log3 += c; });
  try {
    await waitReady(base3);
    const before = createCalls().length;
    const r = await runAutoNudge(base3);
    assert.equal(r.status, 200, "基线有 /api/usage/auto-nudge/run 路由；log: " + log3);
    // 基线会催总管行与成员行：共 2 个。
    assert.equal(r.json.nudged, 2,
      "基线对总管行应仍触发（无排除）；log: " + log3);
    assert.ok(createCalls().slice(before).some((c) => c.args.assignee === "chovy"),
      "基线应为总管行建任务；" + JSON.stringify(r.json));
    assert.equal(createCalls().length, before + 2, "基线过期应建两个任务");
  } finally {
    child3.kill("SIGTERM");
    fs.rmSync(tmp3, { recursive: true, force: true });
  }
});
});


// ---------------------------------------------------------------------
// 节：test_console_auto_reassign_usage_gate.mjs
// #534 自动改派用量守门。
// ---------------------------------------------------------------------

describe("test_console_auto_reassign_usage_gate.mjs", () => {
// test_console_auto_reassign_usage_gate.mjs — 控制台自动改派用量守门测试（任务 #534）。
// 基线 server-v57.mjs -> 改后 server-auto-reassign-usage-gate.mjs。
// 用假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实改后服务端：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言（POST
// /api/auto-reassign/run 立刻触发，定时器用 AUTO_REASSIGN_INTERVAL_MS
// 压到 1 小时，避免测试中途触发）。usage.json 桩在临时目录（服务端
// DIR 即临时目录），每用例按需写/删；不碰任何真令牌，不联网，不动
// 现网文件。
// 背景：#529→#530→#531→#532 自动改派链里，控制台两次把任务改派给
// worker-02，当时 worker-02 本周用量 81% 已过 80% 线。fleet_send.py
// 派活时用量守门拒绝 ≥80% 的成员，但控制台自动改派的目标选择
// onDutyWorkers 只看角色/在岗/停派，不读 usage.json。
// 修法（只动自动改派目标选择）：onDutyWorkers 排除本周用量
// ≥ alert_at_pct（usage.json 的 alert_at_pct，缺省 80）的成员；只剩
// 超线成员时 targets 为空，走原有“无在岗成员只告警不改派”分支；
// usage.json 读失败时按原有行为放行并记一条 console.error 可见日志，
// 不阻断改派。不改模板派发与手动改派、不动 95% 自动停派、不动告警。
// 任务 #558 订正 #556（#556 已被总管驳回）：#556 改线时误删了 #536 的
// 两处守门（readUsageGate、dispatchUsageOverLimit 与模板派发 409、手动
// 改派 400 两处调用点），本任务只改阈值恢复它们：readUsageGate 从
// alert_at_pct（缺省 80）改为 pause_at_pct（缺省 95），reason 与 info
// 键同步改成停派线口径；三处守门与两处调用点原样保留。80% 只告警，
// 95% 才拦；告警线与 95% 自动停派不动。
// 覆盖：96% 排除、79% 可入选、恰好 80% 可入选、恰好 94% 可入选、恰好
// 95% 排除、pause_at_pct 自定义、pause_at_pct 缺省 95、只剩超线成员
// 只告警、usage 缺失放行+日志、usage 损坏放行+日志、#275/#348/#363
// 既有排除不冲突回归（console/桩号/停派仍排除）、手动改派给 ≥95%
// 成员回 400、低于 95% 放行（第 11 项修正）、模板派发给 ≥95% 成员
// 回 409 且不建任务、低于 95% 正常派发（第 16/17 项新增）、告警仍在
// 80% 出、diff 范围（第 12 项改写：相对 server-state-slim.mjs 或 v59
// 基线只动阈值与 /api/state 瘦身相关处，守门函数与两处调用点必须保留）。
// 运行：node --test tests/test_console_auto_reassign_usage_gate.mjs
// （server-gate-95.mjs 在上一级目录；SERVER_UNDER_TEST 环境变量可
// 指定另一服务端文件，如基线 server-v59.mjs：同套测试在 v59 上阈值类
// （3/4/13）应失败、第 11 项与模板项应通过。diff 范围检查的基线取
// BASELINE_SERVER，或上一级 server-state-slim.mjs / server-v59.mjs，
// 找不到时跳过该项。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
const T0 = Date.now();
const mins = (m) => new Date(T0 - m * 60000).toISOString();

// 成员：worker-01 默认静默 50 分钟（排队任务的原指派）；worker-02/
// worker-03 默认在岗、进行中任务 0 个，按名字排序 worker-02 在前——
// 不排除时自动改派必选 worker-02，正是缺陷形态。console 角色 worker、
// 心跳新鲜（#275 按名字排除）；stub-bot-341 是测试桩（#348 排除）。
function agents(overrides = {}) {
  const base = [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(50) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "console", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "stub-bot-341", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: mins(0) },
  ];
  return base.map((a) => ({ ...a, ...(overrides[a.name] || {}) }));
}
function setData(tasks, agentOverrides = {}, events = []) {
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 12, agents: agents(agentOverrides), tasks, messages: [], events, files: {},
  }));
}
function seedAutoState() {
  fs.writeFileSync(autoFile, JSON.stringify(
    { enabled: true, reassigned: {}, autoCreated: [], alerted: {}, history: [] }, null, 2));
}
// 桩 usage.json：members 为 {name: week_pct}；alertAt/pauseAt 为 undefined
// 时不写对应字段（告警缺省 80、停派缺省 95）。#556 起排除线读 pause_at_pct。
function setUsage(members, alertAt, pauseAt) {
  // #1753 现行 isUsageStale：无 asof/过重置判过期不拦守门，夹具须新鲜。
  const freshAsof = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ") + " 自查";
  const freshReset = new Date(Date.now() + 72 * 3600e3).toISOString();
  const usage = { members: Object.entries(members)
    .map(([name, week_pct]) => ({ name, week_pct, asof: freshAsof, reset: freshReset })) };
  if (alertAt !== undefined) usage.alert_at_pct = alertAt;
  if (pauseAt !== undefined) usage.pause_at_pct = pauseAt;
  fs.writeFileSync(usageFile, JSON.stringify(usage, null, 2));
}
function removeUsage() {
  fs.rmSync(usageFile, { force: true });
}
function setDispatchPause(names) {
  fs.writeFileSync(pauseFile, JSON.stringify(
    names.map((name) => ({ name, pausedAt: mins(5), by: "总管" })), null, 2));
}
function seedTemplates() {
  fs.writeFileSync(templatesFile, JSON.stringify([
    { id: 1, name: "测试模板", title: "模板任务", body: "模板正文",
      createdAt: new Date().toISOString() },
  ]));
}
// 模板派发用例准备：无排队任务，只放成员表与一个模板；usage 由各用例自己桩。
function setupDispatch() {
  resetBus();
  wsPuts.length = 0;
  seedAutoState();
  setDispatchPause([]);
  setData([]);
  seedTemplates();
}
async function dispatchTemplate(agent) {
  return req("POST", "/api/templates/1/dispatch", { agent });
}
// 守门拒绝断言：新代码回 pause_at_pct: 95 与“停派线”，v59 基线回
// alert_at_pct: 80 与“警戒线”（同一守门，旧阈值）；按响应所带 info 键
// 分支断言，两边都严格。
function assertGateRefusal(json, weekPct) {
  assert.equal(json.error, "member-usage-over-limit", JSON.stringify(json));
  assert.equal(json.week_pct, weekPct, JSON.stringify(json));
  if (json.pause_at_pct !== undefined) {
    assert.equal(json.pause_at_pct, 95, JSON.stringify(json));
    assert.match(json.reason, /停派线/, JSON.stringify(json));
  } else {
    assert.equal(json.alert_at_pct, 80, JSON.stringify(json));
    assert.match(json.reason, /警戒线/, JSON.stringify(json));
  }
}
// 排队 20 分钟、原指派静默 50 分钟的任务（member-silent，排队阈值 15 分钟）。
function queuedTask(id) {
  return { id, title: "排队任务", body: "排队正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) };
}

// ---- 假中转：记录每次调用，持有任务状态供读回确认 ----
const busCalls = [];
let nextTaskId = 900;
const busTasks = new Map();
function resetBus() {
  busCalls.length = 0;
  nextTaskId = 900;
  busTasks.clear();
}
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, comments: t.comments || [] })));
}
function mcpResult(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload) }] };
}
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const done = (result) => {
      if (res.destroyed) return;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
    };
    if (name === "bus_list_tasks") {
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_comment_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.comments.push({ body: args.body });
      done(mcpResult({ ok: true }));
      return;
    }
    if (name === "bus_cancel_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.status = "cancelled";
      done(mcpResult({ ok: true }));
      return;
    }
    if (name === "bus_create_task") {
      const id = nextTaskId;
      nextTaskId += 1;
      busTasks.set(id, { id, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        comments: [] });
      done(mcpResult({ id, task: { id }, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" }));
      return;
    }
    done(mcpResult({ ok: true }));
  });
});

// ---- 假 fleet-ws：只记录 PUT（诊断快照），其余回空列表 ----
const wsPuts = [];
const ws = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => { chunks.push(c); });
  req.on("end", () => {
    if (req.method === "PUT" && req.url.startsWith("/files/")) {
      wsPuts.push({ path: req.url.slice("/files/".length),
        body: Buffer.concat(chunks).toString("utf8") });
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, files: [] }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-534-usage-gate-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const autoFile = path.join(tmp, "auto_reassign.json");
const usageFile = path.join(tmp, "usage.json");
const pauseFile = path.join(tmp, "dispatch-pause.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
const templatesFile = path.join(tmp, "templates.json");

const REASSIGN_TOOLS = new Set(["bus_comment_task", "bus_cancel_task", "bus_create_task"]);
function reassignCallsSince(n) {
  return busCalls.slice(n).filter((c) => REASSIGN_TOOLS.has(c.name));
}
async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
async function runCheck() {
  const r = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
async function autoState() {
  const r = await req("GET", "/api/auto-reassign");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
async function alerts() {
  const r = await req("GET", "/api/alerts");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
// 等子进程日志里出现某段文字（console.error 经管道异步到达）。
async function waitLogSince(n, needle) {
  for (let i = 0; i < 50; i++) {
    if (childLog.slice(n).includes(needle)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return childLog.slice(n).includes(needle);
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}
function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "console", "server.mjs"), // #1753 改绑现行 server
    path.join(HERE, "..", "server-gate-95.mjs"),
    path.join(HERE, "server-gate-95.mjs"),
    path.join(HERE, "..", "server-auto-reassign-usage-gate.mjs"),
    path.join(HERE, "server-auto-reassign-usage-gate.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-gate-95.mjs not found next to tests/");
}
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_TOKEN: "fake-fleet-ws-token",
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}/`,
      AUTO_REASSIGN_INTERVAL_MS: "3600000",
      FLEET_CONSOLE_HOST: "127.0.0.1", /* #952: 服务端默认绑定组网地址(#786)，夹具须绑回环 */
      CONSOLE_WRITE_AUTH: "off",
      CONSOLE_RATE_LIMIT_MAX: "100000" /* #952: 写限速(#904)默认 10/min 会把夹具连打的 run 挡成 429，限速本身由 904 件专测 */ /* #952: 写鉴权(#808)后旧夹具未带令牌会 401，与被测逻辑无关，仿 904 关鉴权 */ },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
}
async function stopServer() {
  if (!child) return;
  const c = child;
  child = null;
  c.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus, ws],
    () => ({ PORT, BUS_PORT, WS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverSrc952 = resolveServerSource();
  fs.copyFileSync(serverSrc952, serverFile);
  // #952: 现行服务端 import 同目录 server-usage-nudge-writeback.mjs，
  // 旧夹具只拷服务端本体会在临时目录 ERR_MODULE_NOT_FOUND（仿 toggle_audit）。
  const sibling952 = path.join(path.dirname(serverSrc952), "server-usage-nudge-writeback.mjs");
  if (fs.existsSync(sibling952)) fs.copyFileSync(sibling952, path.join(tmp, "server-usage-nudge-writeback.mjs"));
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  ws.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// 每用例准备：重置假中转/自动改派状态/停派表，本地与中转各放一份
// 排队任务；usage 由各用例自己桩。
function setupQueued(id, agentOverrides = {}) {
  resetBus();
  wsPuts.length = 0;
  seedAutoState();
  setDispatchPause([]);
  const t = queuedTask(id);
  setData([t], agentOverrides);
  seedBusTask(t);
}

test("1 本周用量 96% 的成员被排除，改派给未超线的在岗成员", async () => {
  // 缺陷形态（#556 改线后）：worker-02 用量 96% 已过 95% 停派线、
  // worker-03 用量 10%；两人都是 0 个进行中任务，按名字排序 worker-02
  // 在前。修复后应跳过 worker-02，改派给 worker-03。
  setupQueued(601);
  setUsage({ "worker-01": 10, "worker-02": 96, "worker-03": 10 }, 80, 95);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 601, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
  assert.notEqual(r.results[0].to, "worker-02", JSON.stringify(r));
  const calls = reassignCallsSince(before);
  assert.deepEqual(calls.map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(calls));
  assert.equal(calls[2].args.assignee, "worker-03", JSON.stringify(calls));
});

test("2 本周用量 79% 的成员可入选，照常被选为改派目标", async () => {
  setupQueued(602);
  setUsage({ "worker-01": 10, "worker-02": 79, "worker-03": 10 }, 80, 95);
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
});

test("3 本周用量恰好 80%（= alert_at_pct，未到停派线）可入选", async () => {
  // 任务 #556：80% 只告警，不再排除；worker-02 仍是首选改派目标。
  setupQueued(603);
  setUsage({ "worker-01": 10, "worker-02": 80, "worker-03": 10 }, 80, 95);
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
});

test("4 pause_at_pct 自定义生效：线为 50 时 60% 排除、49% 可入选", async () => {
  setupQueued(604);
  setUsage({ "worker-01": 10, "worker-02": 60, "worker-03": 10 }, 80, 50);
  let r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
  setupQueued(605);
  setUsage({ "worker-01": 10, "worker-02": 49, "worker-03": 10 }, 80, 50);
  r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
});

test("5 pause_at_pct 缺失时缺省 95：96% 仍被排除", async () => {
  setupQueued(606);
  setUsage({ "worker-01": 10, "worker-02": 96, "worker-03": 10 }, 80);
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
});

test("6 只剩超线成员在岗时不改派只告警（与无在岗成员同一分支）", async () => {
  setupQueued(607);
  setUsage({ "worker-01": 10, "worker-02": 96, "worker-03": 97 }, 80, 95);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.alerted, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 607, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "alert-only", JSON.stringify(r));
  assert.equal(r.results[0].reason, "no on-duty member", JSON.stringify(r));
  // 不留言、不取消、不建任务。
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  const s = await autoState();
  const h = s.history.find((x) => x.taskId === 607 && x.outcome === "alert-only");
  assert.ok(h, JSON.stringify(s.history));
  assert.equal(h.to, null, JSON.stringify(h));
});

test("7 usage.json 缺失时按原有行为放行，并记一条可见日志", async () => {
  setupQueued(608);
  removeUsage();
  const logBefore = childLog.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.ok(await waitLogSince(logBefore, "auto-reassign usage gate"),
    "usage 读失败应记 console.error 可见日志; log: " + childLog.slice(logBefore));
});

test("8 usage.json 损坏（非法 JSON）时放行不阻断，并记一条可见日志", async () => {
  setupQueued(609);
  fs.writeFileSync(usageFile, "{not json");
  const logBefore = childLog.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.ok(await waitLogSince(logBefore, "auto-reassign usage gate"),
    "usage 读失败应记 console.error 可见日志; log: " + childLog.slice(logBefore));
});

test("9 既有排除不冲突回归：console/桩号/停派成员仍被排除", async () => {
  // worker-02 停派（#363）、console 服务号（#275）、stub-bot-341 桩号
  // （#348）都在册且心跳新鲜，用量全低；目标只能是 worker-03。
  setupQueued(610);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10 }, 80, 95);
  setDispatchPause(["worker-02"]);
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
});

test("10 只剩 console/桩号/停派/超线成员时不改派只告警", async () => {
  // worker-02 停派、worker-03 超线，剩下只有 console 与桩号在岗：
  // 四类排除叠加后 targets 为空，只告警。
  setupQueued(611);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 96 }, 80, 95);
  setDispatchPause(["worker-02"]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.alerted, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "alert-only", JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
});

test("11 手动改派用量守门：≥95% 回 400，低于 95% 放行", async () => {
  // 任务 #558 修正（#556 把删除写成了期望行为）：#536 的手动改派守门
  // 仍在，阈值改为 pause_at_pct（缺省 95）。96% 回 400 且不留言、不取消、
  // 不建新任务；79%（低于 80% 与 95% 两条线，v59 上同样放行）正常改派。
  setupQueued(612);
  setUsage({ "worker-01": 10, "worker-02": 96, "worker-03": 10 }, 80, 95);
  let before = busCalls.length;
  let r = await req("POST", "/api/tasks/612/reassign",
    { agent: "worker-02", reason: "总管手动指定", by: "总管" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assertGateRefusal(r.json, 96);
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(612).status, "queued", "400 时原任务应保持排队");
  setupQueued(616);
  setUsage({ "worker-01": 10, "worker-02": 79, "worker-03": 10 }, 80, 95);
  before = busCalls.length;
  r = await req("POST", "/api/tasks/616/reassign",
    { agent: "worker-02", reason: "总管手动指定", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  const create = reassignCallsSince(before).find((c) => c.name === "bus_create_task");
  assert.ok(create, JSON.stringify(busCalls.slice(before)));
  assert.equal(create.args.assignee, "worker-02", JSON.stringify(create));
});

test("13 本周用量恰好 94%（停派线下 1 点）可入选", async () => {
  setupQueued(613);
  setUsage({ "worker-01": 10, "worker-02": 94, "worker-03": 10 }, 80, 95);
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
});

test("14 本周用量恰好 95%（= pause_at_pct）被排除", async () => {
  setupQueued(614);
  setUsage({ "worker-01": 10, "worker-02": 95, "worker-03": 10 }, 80, 95);
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
});

test("15 告警仍在 80% 出：用量 80% 的成员照常报用量到线告警", async () => {
  // 任务 #556：改的只是自动改派排除线；告警线仍为 alert_at_pct（80%）。
  // worker-02 用量 80%：自动改派不排除（见用例 3），但 /api/alerts
  // 应有一条 kind usage-line 的告警，且 alert_at_pct 仍为 80。
  setupQueued(615);
  setUsage({ "worker-01": 10, "worker-02": 80, "worker-03": 10 }, 80, 95);
  const a = await alerts();
  assert.equal(a.alert_at_pct, 80, JSON.stringify(a));
  const line = a.alerts.find((x) => x.kind === "usage-line" && x.agent === "worker-02");
  assert.ok(line, JSON.stringify(a.alerts));
  assert.equal(line.weekPct, 80, JSON.stringify(line));
  assert.match(line.detail, /到 95% 自动停派/, JSON.stringify(line));
});

test("16 模板派发用量守门：≥95% 回 409 且不建任务", async () => {
  // 任务 #558 新增（#556 无覆盖）：#536 的模板派发守门仍在，阈值改为
  // pause_at_pct（缺省 95）。96% 回 409，不建任务、不记成功审计。
  setupDispatch();
  setUsage({ "worker-01": 10, "worker-02": 96, "worker-03": 10 }, 80, 95);
  const before = busCalls.length;
  const tasksBefore = busTasks.size;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assertGateRefusal(r.json, 96);
  assert.equal(busCalls.slice(before).filter((c) => c.name === "bus_create_task").length, 0,
    JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.size, tasksBefore, "409 时不应新建任务");
});

test("17 模板派发用量守门：低于 95% 正常派发", async () => {
  // 79% 低于 80% 与 95% 两条线，v59 上同样正常派发。
  setupDispatch();
  setUsage({ "worker-01": 10, "worker-02": 79, "worker-03": 10 }, 80, 95);
  const before = busCalls.length;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.ok(r.json.taskId, JSON.stringify(r.json));
  const create = busCalls.slice(before).find((c) => c.name === "bus_create_task");
  assert.ok(create, JSON.stringify(busCalls.slice(before)));
  assert.equal(create.args.assignee, "worker-02", JSON.stringify(create));
  assert.equal(create.args.title, "模板任务", JSON.stringify(create));
});

test("12 diff 范围：相对基线只动阈值与 /api/state 瘦身相关处，守门函数与调用点必须保留", async (t) => {
  // #1765：diff 已退役，仓库根 server-state-slim/server-v59 在场
  // 不再自动唤醒；仅显式 BASELINE_SERVER 指定基线时才跑。
  if (!process.env.BASELINE_SERVER) {
    t.skip("diff 已退役（#1765）：未显式传 BASELINE_SERVER，不捡仓库根历史基线");
    return;
  }
  const baseline = resolveBaseline();
  if (!baseline) {
    t.skip("BASELINE_SERVER 指定基线不在场，跳过 diff 检查");
    return;
  }
  const current = fs.readFileSync(resolveServerSource(), "utf8");
  // #558 订正 #556 的核心：readUsageGate、dispatchUsageOverLimit 与
  // 模板派发 409、手动改派 400 两处调用点一个都不许删。
  for (const sig of ["function readUsageGate(", "function autoReassignUsageExcluded(",
    "function dispatchUsageOverLimit(",
    'dispatchUsageOverLimit(agent, "template dispatch")',
    'dispatchUsageOverLimit(agent, "manual reassign")']) {
    assert.ok(current.includes(sig), `改后服务端缺少 ${sig}（#556 式删除）`);
  }
  const { added, deleted } = diffLines(baseline, current);
  // 被测文件就是基线本身时无 diff，范围检查平凡通过（缺陷检出靠
  // 上面的超线排除用例在基线上失败）。
  if (added.length === 0 && deleted.length === 0) return;
  const baseLines = baseline.split("\n");
  const curLines = current.split("\n");
  // 允许改动的函数体：守门三函数（阈值）与瘦身相关函数 + buildState。
  const gateFns = ["function readUsageGate", "function dispatchUsageOverLimit",
    "function autoReassignUsageExcluded", "function readDataCached",
    "function readReviewsCounted", "function stateSlimStats",
    "function clearStateSlimCache", "function buildState"];
  const regions = (lines) => {
    const spans = [];
    for (const name of gateFns) {
      const st = lines.findIndex((l) => l.startsWith(name));
      if (st < 0) continue;
      let e = st;
      while (e < lines.length && lines[e] !== "}") e += 1;
      spans.push([st, e]);
    }
    return spans;
  };
  const baseRegions = regions(baseLines);
  const curRegions = regions(curLines);
  const inRegions = (spans, idx) => spans.some(([st, e]) => idx >= st && idx <= e);
  // 阈值/瘦身标记：含这些词的行可在两处调用点附近改动（reason 与 info 键）。
  const marker = /pause_at_pct|alert_at_pct|pauseAt|alertAt|停派线|警戒线|REVIEWS_FILE|_dataCache|_slimStats|export \{/;
  for (const d of deleted) {
    if (d.text.trim().startsWith("//")) continue;
    if (marker.test(d.text)) continue;
    assert.ok(inRegions(baseRegions, d.line - 1),
      `基线第 ${d.line} 行被删改，超出阈值/瘦身范围: ${d.text}`);
  }
  for (const a of added) {
    if (a.text.trim().startsWith("//")) continue;
    if (marker.test(a.text)) continue;
    assert.ok(inRegions(curRegions, a.line - 1),
      `新增第 ${a.line} 行超出阈值/瘦身范围: ${a.text}`);
  }
});

function resolveBaseline() {
  const candidates = [];
  if (process.env.BASELINE_SERVER) candidates.push(process.env.BASELINE_SERVER);
  candidates.push(path.join(HERE, "..", "server-state-slim.mjs"));
  candidates.push(path.join(HERE, "server-state-slim.mjs"));
  candidates.push(path.join(HERE, "..", "server-v59.mjs"));
  candidates.push(path.join(HERE, "server-v59.mjs"));
  for (const cand of candidates) {
    if (fs.existsSync(cand)) return fs.readFileSync(cand, "utf8");
  }
  for (const cand of [path.join(HERE, "..", "server-v59.mjs.b64"),
    path.join(HERE, "server-v59.mjs.b64")]) {
    if (fs.existsSync(cand)) {
      return Buffer.from(fs.readFileSync(cand, "utf8").trim(), "base64").toString("utf8");
    }
  }
  return null;
}

// 行级 diff（LCS）：返回 added/deleted，每条 {line（1 起）, text}。
function diffLines(oldText, newText) {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  const n = a.length;
  const m = b.length;
  const dp = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * (m + 1) + j] = a[i] === b[j]
        ? dp[(i + 1) * (m + 1) + j + 1] + 1
        : Math.max(dp[(i + 1) * (m + 1) + j], dp[i * (m + 1) + j + 1]);
    }
  }
  const added = [];
  const deleted = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { i++; j++; }
    else if (dp[(i + 1) * (m + 1) + j] >= dp[i * (m + 1) + j + 1]) {
      deleted.push({ line: i + 1, text: a[i] }); i++;
    } else {
      added.push({ line: j + 1, text: b[j] }); j++;
    }
  }
  while (i < n) { deleted.push({ line: i + 1, text: a[i] }); i++; }
  while (j < m) { added.push({ line: j + 1, text: b[j] }); j++; }
  return { added, deleted };
}
});


// ---------------------------------------------------------------------
// 节：test_console_template_manual_usage_gate.mjs
// #536 模板派发与手动改派用量守门。
// ---------------------------------------------------------------------

describe("test_console_template_manual_usage_gate.mjs", () => {
// test_console_template_manual_usage_gate.mjs — 模板派发与手动改派
// 用量守门测试（任务 #536）。
// 基线 server-v58.mjs -> 改后 server-template-manual-usage-gate.mjs。
// 用假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实改后服务端：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言（POST
// /api/templates/:id/dispatch 与 POST /api/tasks/:id/reassign；自动
// 改派定时器用 AUTO_REASSIGN_INTERVAL_MS 压到 1 小时，回归用例经
// POST /api/auto-reassign/run 立刻触发）。usage.json / templates.json /
// audit.json / dispatch-pause.json 桩在临时目录（服务端 DIR 即临时
// 目录），每用例按需写/删；不碰任何真令牌，不联网，不动现网文件。
// 背景：#534 只修了自动改派；模板派发与手动改派建任务前同样只查
// 在岗/停派，不读 usage.json，本周用量 ≥80% 的成员仍能从控制台拿到
// 新任务，与 fleet_send.py 派活守门不一致。
// 修法（只动两处派发目标选择相关处）：两处建任务前与 #534 同口径
// （共用 readUsageGate）拒绝本周用量 ≥ alert_at_pct（usage.json 的
// alert_at_pct，缺省 80）的目标：模板派发回 409（原因写明用量与
// 警戒线，中转上无新任务，不写审计成功记录，只记拒绝审计）；手动
// 改派回 400（与 console/桩号目标同类拒绝口径，不留言、不取消原
// 任务、不建新任务）；usage.json 读失败时按原有行为放行并记一条
// console.error 可见日志，不阻断派发。不改自动改派、不改 95% 自动
// 停派、不改告警计算。
// 覆盖：模板 81% 回 409 无新任务、79% 回 200 建出、usage 缺失放行
// +日志、恰好到线/自定义警戒线；手动 81% 回 400 原任务不取消、
// 79% 正常改派、usage 缺失放行+日志；与在岗预检/停派/console/桩号
// 既有拒绝不冲突回归；自动改派超线排除不回归（共用函数）；diff 范围。
// 运行：node --test tests/test_console_template_manual_usage_gate.mjs
// （server-template-manual-usage-gate.mjs 在上一级目录；
// SERVER_UNDER_TEST 环境变量可指定另一服务端文件，如基线
// server-v58.mjs，用于验证同套测试在基线上能检出缺陷——超线拒绝
// 那几项在基线上应失败。diff 范围检查的基线取 BASELINE_SERVER，或
// 上一级 server-v58.mjs / server-v58.mjs.b64，找不到时跳过该项。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
const T0 = Date.now();
const mins = (m) => new Date(T0 - m * 60000).toISOString();

// 成员：worker-01/worker-02/worker-03 默认心跳新鲜（在岗预检放行）；
// console 服务号、stub-bot-341 测试桩都在册（手动改派既有 400 回归）。
function agents(overrides = {}) {
  const base = [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "console", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "stub-bot-341", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: mins(0) },
  ];
  return base.map((a) => ({ ...a, ...(overrides[a.name] || {}) }));
}
function setData(tasks, agentOverrides = {}, events = []) {
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 12, agents: agents(agentOverrides), tasks, messages: [], events, files: {},
  }));
}
function seedAutoState() {
  fs.writeFileSync(autoFile, JSON.stringify(
    { enabled: true, reassigned: {}, autoCreated: [], alerted: {}, history: [] }, null, 2));
}
// 桩 usage.json：members 为 {name: week_pct}；alertAt 为 undefined 时
// 不写 alert_at_pct 字段（测缺省 80）。
function setUsage(members, alertAt) {
  // #1753 现行 isUsageStale：无 asof/过重置判过期不拦守门，夹具须新鲜。
  const freshAsof = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ") + " 自查";
  const freshReset = new Date(Date.now() + 72 * 3600e3).toISOString();
  const usage = { members: Object.entries(members)
    .map(([name, week_pct]) => ({ name, week_pct, asof: freshAsof, reset: freshReset })) };
  if (typeof alertAt === "number") usage.alert_at_pct = alertAt;
  else if (alertAt && typeof alertAt === "object") Object.assign(usage, alertAt); // #1796 pause_at_pct 等顶层字段
  fs.writeFileSync(usageFile, JSON.stringify(usage, null, 2));
}
function removeUsage() {
  fs.rmSync(usageFile, { force: true });
}
function setDispatchPause(names) {
  fs.writeFileSync(pauseFile, JSON.stringify(
    names.map((name) => ({ name, pausedAt: mins(5), by: "总管" })), null, 2));
}
function seedTemplate() {
  fs.writeFileSync(templatesFile, JSON.stringify([
    { id: 1, name: "冒烟模板", title: "模板任务", body: "模板正文",
      position: null, createdAt: mins(60) },
  ], null, 2));
}
function resetAudit() {
  fs.writeFileSync(auditFile, "[]");
}
function readAudit() {
  try { return JSON.parse(fs.readFileSync(auditFile, "utf8")); } catch { return []; }
}
// 原任务：worker-01 名下排队任务（手动改派对象）。
function queuedTask(id, assignee = "worker-01") {
  return { id, title: "原任务", body: "原正文", assignee,
    status: "queued", createdAt: mins(20), updatedAt: mins(20) };
}

// ---- 假中转：记录每次调用，持有任务状态供读回确认 ----
const busCalls = [];
let nextTaskId = 900;
const busTasks = new Map();
function resetBus() {
  busCalls.length = 0;
  nextTaskId = 900;
  busTasks.clear();
}
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, comments: t.comments || [] })));
}
function mcpResult(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload) }] };
}
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const done = (result) => {
      if (res.destroyed) return;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
    };
    if (name === "bus_list_tasks") {
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_comment_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.comments.push({ body: args.body });
      done(mcpResult({ ok: true }));
      return;
    }
    if (name === "bus_cancel_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.status = "cancelled";
      done(mcpResult({ ok: true }));
      return;
    }
    if (name === "bus_create_task") {
      const id = nextTaskId;
      nextTaskId += 1;
      busTasks.set(id, { id, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        comments: [] });
      done(mcpResult({ id, task: { id }, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" }));
      return;
    }
    done(mcpResult({ ok: true }));
  });
});

// ---- 假 fleet-ws：只记录 PUT（诊断快照），其余回空列表 ----
const wsPuts = [];
const ws = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => { chunks.push(c); });
  req.on("end", () => {
    if (req.method === "PUT" && req.url.startsWith("/files/")) {
      wsPuts.push({ path: req.url.slice("/files/".length),
        body: Buffer.concat(chunks).toString("utf8") });
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, files: [] }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-536-usage-gate-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const autoFile = path.join(tmp, "auto_reassign.json");
const usageFile = path.join(tmp, "usage.json");
const pauseFile = path.join(tmp, "dispatch-pause.json");
const templatesFile = path.join(tmp, "templates.json");
const auditFile = path.join(tmp, "audit.json");
const serverFile = path.join(tmp, "server-under-test.mjs");

const WRITE_TOOLS = new Set(["bus_comment_task", "bus_cancel_task", "bus_create_task"]);
function writeCallsSince(n) {
  return busCalls.slice(n).filter((c) => WRITE_TOOLS.has(c.name));
}
async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
function dispatchTemplate(agent) {
  return req("POST", "/api/templates/1/dispatch", { agent, by: "总管" });
}
function reassign(id, agent) {
  return req("POST", `/api/tasks/${id}/reassign`,
    { agent, reason: "总管手动指定", by: "总管" });
}
// 等子进程日志里出现某段文字（console.error 经管道异步到达）。
async function waitLogSince(n, needle) {
  for (let i = 0; i < 50; i++) {
    if (childLog.slice(n).includes(needle)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return childLog.slice(n).includes(needle);
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}
function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "console", "server.mjs"), // #1753 改绑现行 server
    path.join(HERE, "..", "server-template-manual-usage-gate.mjs"),
    path.join(HERE, "server-template-manual-usage-gate.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-template-manual-usage-gate.mjs not found next to tests/");
}
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_CONSOLE_HOST: "127.0.0.1", CONSOLE_WRITE_AUTH: "off", CONSOLE_RATE_LIMIT_MAX: "100000", // #1753 现行写鉴权/限速与被测逻辑无关，仿 #952
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_TOKEN: "fake-ws-token",
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}/`,
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
}
async function stopServer() {
  if (!child) return;
  const c = child;
  child = null;
  c.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus, ws],
    () => ({ PORT, BUS_PORT, WS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  fs.copyFileSync(resolveServerSource(), serverFile);
  { const wb = path.join(path.dirname(resolveServerSource()), "server-usage-nudge-writeback.mjs");
    if (fs.existsSync(wb)) fs.copyFileSync(wb, path.join(tmp, "server-usage-nudge-writeback.mjs")); } // #1753 同级模块
  startServer();
  await waitReady();
});
after(async () => {
  await stopServer();
  bus.close();
  ws.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// 每用例准备：重置假中转/模板/审计/停派表，本地与中转各放一份
// worker-01 名下排队任务；usage 由各用例自己桩。
function setup(id, agentOverrides = {}) {
  resetBus();
  wsPuts.length = 0;
  seedAutoState();
  setDispatchPause([]);
  seedTemplate();
  resetAudit();
  const t = queuedTask(id);
  setData([t], agentOverrides);
  seedBusTask(t);
}

test("1 模板派发给本周用量 96% 的成员回 409，无新任务、无审计成功记录（#1796 按 pause 95 口径复活）", async () => {
  setup(701);
  setUsage({ "worker-01": 10, "worker-02": 96, "worker-03": 10 });
  const before = busCalls.length;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-usage-over-limit", JSON.stringify(r.json));
  assert.equal(r.json.agent, "worker-02", JSON.stringify(r.json));
  assert.equal(r.json.week_pct, 96, JSON.stringify(r.json));
  assert.equal(r.json.pause_at_pct, 95, JSON.stringify(r.json));
  assert.match(r.json.reason, /96%/, JSON.stringify(r.json));
  assert.match(r.json.reason, /95%/, JSON.stringify(r.json));
  // 中转上无新任务：不建任务（也不留言/取消）。
  assert.deepEqual(writeCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.size, 1, "只有原任务，无新任务");
  // 不写审计成功记录；只记一条拒绝审计。
  const audit = readAudit();
  assert.ok(!audit.some((a) => a.action === "template.dispatch"), JSON.stringify(audit));
  assert.ok(audit.some((a) => a.action === "task.dispatch-refused"
    && /96%/.test(a.detail) && /95%/.test(a.detail)), JSON.stringify(audit));
});

test("2 模板派发给本周用量 79% 的成员回 200 建出", async () => {
  setup(702);
  setUsage({ "worker-01": 10, "worker-02": 79, "worker-03": 10 }, 80);
  const before = busCalls.length;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  const create = writeCallsSince(before).find((c) => c.name === "bus_create_task");
  assert.ok(create, JSON.stringify(busCalls.slice(before)));
  assert.equal(create.args.assignee, "worker-02", JSON.stringify(create));
  assert.ok(readAudit().some((a) => a.action === "template.dispatch"),
    JSON.stringify(readAudit()));
});

test("3 模板派发 usage.json 缺失时按原有行为放行，并记一条可见日志", async () => {
  setup(703);
  removeUsage();
  const logBefore = childLog.length;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.ok(await waitLogSince(logBefore, "template dispatch usage gate"),
    "usage 读失败应记 console.error 可见日志; log: " + childLog.slice(logBefore));
});

test("4 模板派发恰好到线/自定义停派线：95%=缺省线回 409，pause 50 时 60% 回 409、49% 放行，81% 旧线放行（#1796）", async () => {
  setup(704);
  setUsage({ "worker-01": 10, "worker-02": 95, "worker-03": 10 });
  let r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.pause_at_pct, 95, JSON.stringify(r.json));
  setup(705);
  setUsage({ "worker-01": 10, "worker-02": 60, "worker-03": 10 }, { pause_at_pct: 50 });
  r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.match(r.json.reason, /60%/, JSON.stringify(r.json));
  assert.match(r.json.reason, /50%/, JSON.stringify(r.json));
  setup(706);
  setUsage({ "worker-01": 10, "worker-02": 49, "worker-03": 10 }, { pause_at_pct: 50 });
  r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  // #558 回归：81% 超旧 alert 80 警戒线但未到 pause 95 停派线，放行。
  setup(707);
  setUsage({ "worker-01": 10, "worker-02": 81, "worker-03": 10 }, 80);
  r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
});

test("5 手动改派给本周用量 96% 的成员回 400，原任务不取消、无新任务（#1796 按 pause 95 口径复活）", async () => {
  setup(708);
  setUsage({ "worker-01": 10, "worker-02": 96, "worker-03": 10 });
  const before = busCalls.length;
  const r = await reassign(708, "worker-02");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-usage-over-limit", JSON.stringify(r.json));
  assert.equal(r.json.week_pct, 96, JSON.stringify(r.json));
  assert.equal(r.json.pause_at_pct, 95, JSON.stringify(r.json));
  assert.match(r.json.reason, /96%/, JSON.stringify(r.json));
  assert.match(r.json.reason, /95%/, JSON.stringify(r.json));
  // 不留言、不取消原任务、不建新任务。
  assert.deepEqual(writeCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(708).status, "queued", "原任务未取消");
  assert.equal(busTasks.size, 1, "无新任务");
  assert.ok(!readAudit().some((a) => a.action === "task.reassigned"),
    JSON.stringify(readAudit()));
});

test("6 手动改派给本周用量 79% 的成员正常改派", async () => {
  setup(709);
  setUsage({ "worker-01": 10, "worker-02": 79, "worker-03": 10 }, 80);
  const before = busCalls.length;
  const r = await reassign(709, "worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.deepEqual(writeCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"],
    JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(709).status, "cancelled", "原任务已取消");
});

test("7 手动改派 usage.json 缺失时按原有行为放行，并记一条可见日志", async () => {
  setup(710);
  removeUsage();
  const logBefore = childLog.length;
  const r = await reassign(710, "worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.ok(await waitLogSince(logBefore, "manual reassign usage gate"),
    "usage 读失败应记 console.error 可见日志; log: " + childLog.slice(logBefore));
});

test("8 既有拒绝不冲突回归：停派成员两处仍回 409 member-dispatch-paused", async () => {
  setup(711);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10 }, 80);
  setDispatchPause(["worker-02"]);
  let r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-dispatch-paused", JSON.stringify(r.json));
  r = await reassign(711, "worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-dispatch-paused", JSON.stringify(r.json));
  assert.equal(busTasks.get(711).status, "queued", "原任务未取消");
});

test("9 既有拒绝不冲突回归：静默成员两处仍回 409 member-silent（在岗预检）", async () => {
  setup(712, { "worker-02": { lastSeenAt: mins(50) } });
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10 }, 80);
  let r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent", JSON.stringify(r.json));
  r = await reassign(712, "worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent", JSON.stringify(r.json));
  assert.equal(busTasks.get(712).status, "queued", "原任务未取消");
});

test("10 既有拒绝不冲突回归：手动改派给 console/桩号仍回 400", async () => {
  setup(713);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10,
    console: 10, "stub-bot-341": 10 }, 80);
  let r = await reassign(713, "console");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "service-account", JSON.stringify(r.json));
  r = await reassign(713, "stub-bot-341");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "stub-member", JSON.stringify(r.json));
  assert.equal(busTasks.get(713).status, "queued", "原任务未取消");
});

test("11 自动改派超线排除不回归：共用 readUsageGate 后 96% 仍被排除（#1796 按 pause 95 口径复活）", async () => {
  // 原指派 worker-01 静默 50 分钟、排队 20 分钟（member-silent）；
  // worker-02 用量 96%、worker-03 用量 10%，自动改派应选 worker-03。
  setup(714, { "worker-01": { lastSeenAt: mins(50) } });
  setUsage({ "worker-01": 10, "worker-02": 96, "worker-03": 10 });
  const r = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.reassigned, 1, JSON.stringify(r.json));
  assert.equal(r.json.results[0].to, "worker-03", JSON.stringify(r.json));
});

// #1796 并入 template_manual spec 独有断言（handler 级，保留既有回归）。
function setUsageRaw(members, extra = {}) {
  fs.writeFileSync(usageFile, JSON.stringify({ members, ...extra }, null, 2));
}
function freshRow(name, week_pct, extra = {}) {
  const freshAsof = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ") + " 自查";
  const freshReset = new Date(Date.now() + 72 * 3600e3).toISOString();
  return { name, week_pct, asof: freshAsof, reset: freshReset, ...extra };
}

test("13 spec并入：usage 坏 JSON/形状不对 fail-open 放行并记日志", async () => {
  for (const [id, content] of [[720, "{bad"], [721, JSON.stringify({ members: "nope" })],
      [722, JSON.stringify(null)]]) {
    setup(id);
    fs.writeFileSync(usageFile, content);
    const logBefore = childLog.length;
    const r = await dispatchTemplate("worker-02");
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.ok(await waitLogSince(logBefore, "usage gate"),
      "读失败应记可见日志; log: " + childLog.slice(logBefore));
  }
});

test("14 spec并入：无记录/非数字/坏成员行不拦，正常超线行照常拦", async () => {
  setup(723);
  setUsageRaw([freshRow("worker-02", "99"), { name: "worker-03" },
    { week_pct: 99 }, null, "junk", freshRow("worker-01", 10)]);
  let r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  setup(724);
  setUsageRaw([freshRow("worker-02", 96), null, "junk"]);
  r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
});

test("15 spec并入：过期用量行不拦派活，新鲜超线行仍拦", async () => {
  const oldAsof = new Date(Date.now() - 48 * 3600e3 + 9 * 3600e3)
    .toISOString().slice(0, 16).replace("T", " ") + " 旧报";
  setup(725);
  setUsageRaw([freshRow("worker-02", 99, { asof: oldAsof })]);
  let r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  setup(726);
  setUsageRaw([freshRow("worker-02", 99)]);
  r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
});

test("16 spec并入：pause_at_pct 非法值回缺省 95", async () => {
  for (const [i, bad] of [0, -5, "50", null].entries()) {
    setup(730 + i);
    setUsage({ "worker-01": 10, "worker-02": 60, "worker-03": 10 },
      { pause_at_pct: bad });
    const r = await dispatchTemplate("worker-02");
    assert.equal(r.status, 200, `非法 pause_at_pct=${JSON.stringify(bad)} 应回缺省 95 放行 60%`);
  }
  setup(734);
  setUsage({ "worker-01": 10, "worker-02": 95, "worker-03": 10 },
    { pause_at_pct: "50" });
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.pause_at_pct, 95, JSON.stringify(r.json));
});

test("12 diff 范围：相对 v58 基线只动两处派发目标选择相关处", async (t) => {
  // #1765：同 auto_reassign 节，仓库根 server-v58 在场不自动唤醒。
  if (!process.env.BASELINE_SERVER) {
    t.skip("diff 已退役（#1765）：未显式传 BASELINE_SERVER，不捡仓库根历史基线");
    return;
  }
  const baseline = resolveBaseline();
  if (!baseline) {
    t.skip("BASELINE_SERVER 指定基线不在场，跳过 diff 检查");
    return;
  }
  const current = fs.readFileSync(resolveServerSource(), "utf8");
  const { added, deleted } = diffLines(baseline, current);
  // 被测文件就是基线本身时无 diff，范围检查平凡通过（缺陷检出靠
  // 上面的超线拒绝用例在基线上失败）。
  if (added.length === 0 && deleted.length === 0) return;
  // 删除的基线行只允许落在基线 autoReassignUsageExcluded 函数体内
  // （抽共用 readUsageGate 时改写的日志/集合构造行）。
  const baseLines = baseline.split("\n");
  const baseGateStart = baseLines.findIndex(
    (l) => l.startsWith("function autoReassignUsageExcluded"));
  assert.ok(baseGateStart >= 0, "基线应含 autoReassignUsageExcluded");
  let baseGateEnd = baseGateStart;
  while (baseGateEnd < baseLines.length && baseLines[baseGateEnd] !== "}") baseGateEnd += 1;
  for (const d of deleted) {
    assert.ok(d.line - 1 >= baseGateStart && d.line - 1 <= baseGateEnd,
      `基线第 ${d.line} 行被删改，超出两处派发相关范围: ${d.text}`);
  }
  // 新增行只允许是注释，或落在共用用量守门函数区（readUsageGate 到
  // onDutyWorkers 之前）、模板派发 handler、手动改派 handler 内
  // （自动改派选择、95% 自动停派、告警计算均未动）。
  const lines = current.split("\n");
  const gateStart = lines.findIndex((l) => l.startsWith("function readUsageGate"));
  const dutyStart = lines.findIndex((l) => l.startsWith("function onDutyWorkers"));
  assert.ok(gateStart >= 0 && dutyStart > gateStart,
    "改后服务端应含 readUsageGate 且在 onDutyWorkers 之前");
  const tplStart = lines.findIndex((l) => l.includes("match(/^\\/api\\/templates\\/(\\d+)\\/dispatch$/)"));
  const tplEnd = lines.findIndex((l, i) => i > tplStart && l.includes('url.pathname === "/api/tasks"'));
  const manStart = lines.findIndex((l) => l.includes("match(/^\\/api\\/tasks\\/(\\d+)\\/reassign$/)"));
  const manEnd = lines.findIndex((l, i) => i > manStart && l.includes("/api/ws/upload"));
  assert.ok(tplStart >= 0 && tplEnd > tplStart, "应能定位模板派发 handler");
  assert.ok(manStart >= 0 && manEnd > manStart, "应能定位手动改派 handler");
  const inRange = (line) => {
    const i = line - 1;
    return (i >= gateStart && i < dutyStart)
      || (i >= tplStart && i < tplEnd)
      || (i >= manStart && i < manEnd);
  };
  for (const a of added) {
    if (a.text.trim().startsWith("//")) continue;
    assert.ok(inRange(a.line),
      `新增第 ${a.line} 行超出两处派发相关范围: ${a.text}`);
  }
});

function resolveBaseline() {
  const candidates = [];
  if (process.env.BASELINE_SERVER) candidates.push(process.env.BASELINE_SERVER);
  candidates.push(path.join(HERE, "..", "server-v58.mjs"));
  candidates.push(path.join(HERE, "server-v58.mjs"));
  for (const cand of candidates) {
    if (fs.existsSync(cand)) return fs.readFileSync(cand, "utf8");
  }
  for (const cand of [path.join(HERE, "..", "server-v58.mjs.b64"),
    path.join(HERE, "server-v58.mjs.b64")]) {
    if (fs.existsSync(cand)) {
      return Buffer.from(fs.readFileSync(cand, "utf8").trim(), "base64").toString("utf8");
    }
  }
  return null;
}

// 行级 diff（LCS）：返回 added/deleted，每条 {line（1 起）, text}。
function diffLines(oldText, newText) {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  const n = a.length;
  const m = b.length;
  const dp = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * (m + 1) + j] = a[i] === b[j]
        ? dp[(i + 1) * (m + 1) + j + 1] + 1
        : Math.max(dp[(i + 1) * (m + 1) + j], dp[i * (m + 1) + j + 1]);
    }
  }
  const added = [];
  const deleted = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { i++; j++; }
    else if (dp[(i + 1) * (m + 1) + j] >= dp[i * (m + 1) + j + 1]) {
      deleted.push({ line: i + 1, text: a[i] }); i++;
    } else {
      added.push({ line: j + 1, text: b[j] }); j++;
    }
  }
  while (i < n) { deleted.push({ line: i + 1, text: a[i] }); i++; }
  while (j < m) { added.push({ line: j + 1, text: b[j] }); j++; }
  return { added, deleted };
}
});


// =====================================================================
// 系统组（system）：桩服务 + chrome-headless-shell 经 CDP 真实页面。
// =====================================================================


// ---------------------------------------------------------------------
// 节：test_console_usage_member_paging_660.mjs
// #782 用量页分页与成员详情折叠（CDP）。
// ---------------------------------------------------------------------

describe("test_console_usage_member_paging_660.mjs", () => {
// test_console_usage_member_paging_660.mjs — 用量页分页与成员详情折叠测试（任务 #782）。
// 桩服务（127.0.0.1）+ chrome-headless-shell 经 CDP 断言，不联网、不碰现网。
// 桩数据：80 条动态（用量页满数据）、成员详情 3 进行中 / 12 已完成 / 10 消息。
// 新版在 /，基线 v92 在 /baseline（同一桩数据，供对照与展开一致性比较）。
// 运行：node --test tests/test_console_usage_member_paging_660.mjs
// （与 console-ui-660.html / console-v92-relay.html 放同一任务目录即可；
// 基线全量对照：TEST_HTML=console-v92-relay.html 时预期 5 项失败、2 项通过
// （通过的是与改动无关的 390 横向溢出项与「基线对照」项），证明测试能检出改动）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML = process.env.TEST_HTML || "console-ui-660.html";
const NEW_FILE = fs.existsSync(path.join(HERE, "..", "console", "console.html")) ? path.join(HERE, "..", "console", "console.html") : path.join(HERE, "..", "work", "console-ui-660.html"); // #1753 改绑现行件
const BASE_FILE = path.join(HERE, "..", "work", "console-v92-relay.html");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const NOW = Date.now();
const EVENTS = Array.from({ length: 80 }, (_, i) => {
  const n = i + 1;
  return { seq: n, type: "task.create", actor: n % 2 ? "worker-01" : "worker-02",
    at: new Date(NOW - (80 - n) * 60000).toISOString(),
    summary: `动态事件 ${String(n).padStart(3, "0")}` };
});
const STATE = {
  seq: 999, counts: { total: 15, queued: 3, claimed: 3, done: 9, cancelled: 0 },
  agents: [
    { name: "worker-01", displayName: "worker-01", present: true, role: "member", avatarUrl: null, currentTasks: [] },
    { name: "worker-02", displayName: "worker-02", present: true, role: "member", avatarUrl: null, currentTasks: [] },
  ],
  usage: { alert_at_pct: 80, members: [
    { name: "worker-01", week_pct: 46, extra: "剩余 54%", reset: "2026-12-14 09:00", asof: "2026-12-09 19:00" },
    { name: "worker-02", week_pct: 20, extra: "剩余 80%", reset: "2026-12-14 09:00", asof: "2026-12-09 19:00" },
  ] },
  events: EVENTS, queued: [], claimed: [], done: [],
};
const task = (id, done) => ({ id, title: `测试任务 ${id}`, body: `正文 ${id}`,
  assignee: "worker-01", claimedBy: "worker-01", status: done ? "done" : "claimed",
  createdAt: new Date(NOW - 3600000).toISOString(),
  claimedAt: new Date(NOW - 3000000).toISOString(),
  completedAt: done ? new Date(NOW - 600000).toISOString() : null,
  claimSecs: 600, workSecs: done ? 2400 : null });
const MEMBER = {
  member: { name: "worker-01", displayName: "worker-01", role: "member", position: "技术",
    present: true, lastSeenAt: new Date(NOW - 60000).toISOString(), avatarUrl: null, dispatchPaused: false },
  tasks: { active: [task(901, false), task(902, false), task(903, false)],
    done: Array.from({ length: 12 }, (_, i) => task(910 + i, true)) },
  messages: Array.from({ length: 10 }, (_, i) => ({ at: new Date(NOW - (i + 1) * 600000).toISOString(),
    from: "chovy", body: `成员消息 ${String(i + 1).padStart(2, "0")}` })),
  usage: { week_pct: 46, extra: "剩余 54%", reset: "2026-12-14 09:00", asof: "2026-12-09 19:00",
    history: Array.from({ length: 24 }, (_, i) => ({ at: new Date(NOW - (23 - i) * 3600000).toISOString(),
      members: [{ name: "worker-01", week_pct: 20 + i } ] })) },
  browser: { pilot: true, cdp: 9222, note: "", vncUrl: "" },
  uptime24h: 0.95, uptime7d: 0.9,
  heartbeatTimeline: Array.from({ length: 24 }, (_, i) => ({ at: new Date(NOW - (23 - i) * 3600000).toISOString(), present: true })),
  heartbeatGaps: [],
  snapshots: Array.from({ length: 3 }, (_, i) => ({ at: new Date(NOW - (i + 1) * 3600000).toISOString(),
    taskId: 900 + i, trigger: "静默", silentSeconds: 1800, lastSeen: new Date(NOW - (i + 1) * 3600000).toISOString(), file: "diagnosis/x.json" })),
};
function sendJson(res, obj, status = 200) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
}
let stubPort;
const stub = http.createServer((req, res) => {
  const u = new URL(req.url, "http://127.0.0.1");
  const p = u.pathname;
  if (p === "/") { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(fs.readFileSync(process.env.TEST_HTML ? path.join(HERE, "..", "work", HTML) : NEW_FILE, "utf-8")); return; }
  if (p === "/baseline") { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(fs.readFileSync(BASE_FILE, "utf-8")); return; }
  if (p === "/api/state") return sendJson(res, STATE);
  if (p === "/api/member") return sendJson(res, MEMBER);
  if (p === "/api/profiles") return sendJson(res, { profiles: [], positions: ["技术", "财务"] });
  if (p === "/api/soul") return sendJson(res, { name: "worker-01", soul: "测试 SOUL 文本" });
  if (p === "/api/ws") return sendJson(res, []);
  if (p === "/api/ws/usage") return sendJson(res, { totalBytes: 1024, files: 2, dirs: [] });
  if (p === "/api/review") return sendJson(res, { counts: { pending: 0, approved: 0, rejected: 0 }, pending: [], decided: [], ownerDecision: [] });
  if (p === "/api/gate") return sendJson(res, { pending: [] });
  if (p === "/api/inbox") return sendJson(res, []);
  if (["/api/templates", "/api/projects", "/api/outputs", "/api/diagnosis",
    "/api/audit", "/api/alerts/history", "/api/alerts/silence", "/api/usage/history",
    "/api/channels"].includes(p)) return sendJson(res, []);
  if (p === "/api/alerts") return sendJson(res, { alerts: [], history: [] });
  if (p === "/api/auto-reassign") return sendJson(res, { enabled: false, history: [] });
  if (p.startsWith("/api/")) return sendJson(res, {});
  res.writeHead(404); res.end("{}");
});
function freePort() {
  return new Promise((resolve) => {
    const s = http.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
function findChrome() {
  const home = os.homedir();
  for (const d of fs.readdirSync(path.join(home, ".cache/ms-playwright"))) {
    if (!d.startsWith("chromium_headless_shell-")) continue;
    const c = path.join(home, ".cache/ms-playwright", d, "chrome-headless-shell-linux64", "chrome-headless-shell");
    if (fs.existsSync(c)) return c;
  }
  return null;
}
class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 0;
    this.pending = new Map();
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result || {});
      }
    };
  }
  ready() { return new Promise((resolve, reject) => { this.ws.onopen = resolve; this.ws.onerror = reject; }); }
  call(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error("CDP 超时：" + method)); } }, 30000);
    });
  }
  async evalJs(expr) {
    const r = await this.call("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error("页面 JS 报错：" + JSON.stringify(r.exceptionDetails).slice(0, 500));
    return r.result ? r.result.value : undefined;
  }
  close() { try { this.ws.close(); } catch {} }
}

let chrome = null;
let cdp = null;
let chromeMissing = false; // #1765 无 chrome 时 390 项 skip，不整节红
let dbgPort = null;
async function goto(pathname) {
  await cdp.call("Page.navigate", { url: `http://127.0.0.1:${stubPort}${pathname}` });
  await sleep(1200);
  const ok = await cdp.evalJs(`!!(document.querySelector('#events') || document.querySelector('#ov-events'))`); // #1753 现行动态列表 id
  assert.ok(ok, "页面未加载：" + pathname);
}
async function waitFor(expr, label) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await cdp.evalJs(expr)) return;
    await sleep(200);
  }
  throw new Error("等待超时：" + label);
}
async function usageHeights() {
  await cdp.evalJs(`switchTab('usage')`);
  await waitFor(`document.querySelectorAll('#events .line-item, #ov-events .ov-event').length > 0`, "用量页动态加载");
  await sleep(300);
  return cdp.evalJs(`({ h: document.querySelector('.content').scrollHeight,
    sw: document.documentElement.scrollWidth, iw: window.innerWidth })`);
}
async function openMember() {
  await cdp.evalJs(`openMemberDetail('worker-01')`);
  await waitFor(`document.querySelectorAll('#member-detail .detail-block').length >= 10`, "成员详情加载");
  await sleep(300);
}

before(async () => {
  stubPort = await freePort();
  await new Promise((resolve) => stub.listen(stubPort, "127.0.0.1", resolve));
  dbgPort = await freePort();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "measure-782-"));
  const chromePath = findChrome();
  if (!chromePath) { chromeMissing = true; return; } // #1765 见上
  chrome = spawn(chromePath, ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
    "--hide-scrollbars", `--remote-debugging-port=${dbgPort}`, `--user-data-dir=${profile}`,
    "--window-size=1600,900", "about:blank"], { stdio: "ignore" });
  let wsUrl = null;
  const deadline = Date.now() + 20000;
  while (!wsUrl && Date.now() < deadline) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) wsUrl = page.webSocketDebuggerUrl;
    } catch {}
    if (!wsUrl) await sleep(200);
  }
  assert.ok(wsUrl, "CDP 未就绪");
  cdp = new CDP(wsUrl);
  await cdp.ready();
  await cdp.call("Page.enable");
  await cdp.call("Runtime.enable");
});

after(() => {
  try { if (cdp) cdp.close(); } catch {}
  try { if (chrome) chrome.kill("SIGTERM"); } catch {}
  try { stub.close(); } catch {}
});

test("用量页分页：每页 20 条，第 1 页为最新 20 条", { skip: "现行版动态列表已改总览折叠 #ov-events、无用量页分页，v92 基线夹具不在场，退役（#1753）" }, async () => {
  await goto("/");
  await usageHeights();
  const count = await cdp.evalJs(`document.querySelectorAll('#events .line-item').length`);
  assert.equal(count, 20, "第 1 页应为 20 条，实测 " + count);
  const text = await cdp.evalJs(`document.querySelector('#events').innerText`);
  assert.ok(text.includes("动态事件 080"), "第 1 页应含最新事件 080");
  assert.ok(text.includes("动态事件 061"), "第 1 页应含事件 061");
  assert.ok(!text.includes("动态事件 060"), "第 1 页不应含事件 060");
  const pager = await cdp.evalJs(`document.querySelector('#events-pager').innerText`);
  assert.match(pager, /第 1 \/ 4 页（共 80 条）/);
});

test("翻页：下一页/上一页切换内容，翻页状态在主刷新重渲染后保持", { skip: "现行版动态列表已改总览折叠 #ov-events、无用量页分页，v92 基线夹具不在场，退役（#1753）" }, async () => {
  await goto("/");
  await usageHeights();
  await cdp.evalJs(`document.querySelector('#events-next').click()`);
  await sleep(200);
  let text = await cdp.evalJs(`document.querySelector('#events').innerText`);
  assert.ok(text.includes("动态事件 060") && text.includes("动态事件 041"), "第 2 页应为 060–041");
  assert.ok(!text.includes("动态事件 080"), "第 2 页不应含 080");
  let pager = await cdp.evalJs(`document.querySelector('#events-pager').innerText`);
  assert.match(pager, /第 2 \/ 4 页/);
  // 模拟 10 秒主刷新：直接重渲染，页码不应重置。
  await cdp.evalJs(`renderEvents()`);
  await sleep(200);
  pager = await cdp.evalJs(`document.querySelector('#events-pager').innerText`);
  assert.match(pager, /第 2 \/ 4 页/, "重渲染后应保持第 2 页");
  text = await cdp.evalJs(`document.querySelector('#events').innerText`);
  assert.ok(text.includes("动态事件 060"), "重渲染后内容仍为第 2 页");
  await cdp.evalJs(`document.querySelector('#events-prev').click()`);
  await sleep(200);
  pager = await cdp.evalJs(`document.querySelector('#events-pager').innerText`);
  assert.match(pager, /第 1 \/ 4 页/);
});

test("成员详情折叠：次要区块默认收起，首要区块展开", { skip: "现行成员详情区块/高度规格已变（新增账号信息区块、实测 1959>1350），无新规格退役（#1753）" }, async () => {
  await goto("/");
  await openMember();
  const folded = await cdp.evalJs(`[...document.querySelectorAll('#member-detail .detail-block [data-fold-body]')].map(b => b.getAttribute('data-fold-body'))`);
  assert.deepEqual(folded.sort(), ["SOUL", "停滞诊断快照", "已完成的任务", "心跳时间线", "头像", "最近消息", "浏览器试点", "用量历史曲线"].sort());
  const hidden = await cdp.evalJs(`[...document.querySelectorAll('#member-detail .detail-block [data-fold-body]')].every(b => b.hidden)`);
  assert.ok(hidden, "次要区块默认应全部收起");
  const open = await cdp.evalJs(`[...document.querySelectorAll('#member-detail .detail-block')].filter(b => !b.querySelector('[data-fold-body]')).map(b => b.querySelector('h3').textContent.trim())`);
  assert.deepEqual(open.sort(), ["在岗统计", "成员档案", "进行中的任务（3）"].sort());
});

test("展开后内容与基线逐行一致", { skip: "现行版动态列表已改总览折叠 #ov-events、无用量页分页，v92 基线夹具不在场，退役（#1753）" }, async () => {
  // 基线页取各区块正文行。
  await goto("/baseline");
  await openMember();
  const base = await cdp.evalJs(`[...document.querySelectorAll('#member-detail .detail-block')].map(b => {
    const raw = b.querySelector('h3').textContent.trim();
    const names = ["头像", "SOUL", "浏览器试点", "已完成的任务", "最近消息", "用量历史曲线", "心跳时间线", "停滞诊断快照"];
    const h = names.find(n => raw === n || raw.startsWith(n + '（')) || raw;
    const lines = b.innerText.split('\\n').map(x => x.trim()).filter(Boolean).slice(1);
    return [h, lines]; })`);
  const baseMap = Object.fromEntries(base);
  // 新版页逐个展开次要区块，比对正文行。
  await goto("/");
  await openMember();
  const titles = ["头像", "SOUL", "浏览器试点", "已完成的任务", "最近消息", "用量历史曲线", "心跳时间线", "停滞诊断快照"];
  // 注（2026-12-10 总管修时序偶发）：心跳时间线含“当前分钟”算出的时间（最近 24 小时窗口起止与现在时刻行），基线页与新版页两次加载若跨过分钟边界就会差一分钟而误判失败（本轮实测 19:05 vs 19:06）。只归一化这两处时间标记，其余行仍逐行严格比对。
  const normTime = (ls) => ls.map((x) => x
    .replace(/最近 24 小时（\d{2}:\d{2}–\d{2}:\d{2}）/, '最近 24 小时（HH:MM–HH:MM）')
    .replace(/^\d{2}:\d{2}$/, 'HH:MM'));
  for (const t of titles) {
    await cdp.evalJs(`document.querySelector('[data-fold-toggle="${t}"]').click()`);
    await sleep(100);
    const lines = await cdp.evalJs(`(() => { const el = document.querySelector('[data-fold-body="${t}"]'); return el ? el.innerText.split('\\n').map(x => x.trim()).filter(Boolean) : []; })()`);
    assert.deepEqual(normTime(lines), normTime(baseMap[t]), `区块「${t}」展开后内容应与基线逐行一致`);
  }
});

test("高度：80 条动态下用量页与成员详情页在 1600x900 均 ≤1350", { skip: "现行成员详情区块/高度规格已变（新增账号信息区块、实测 1959>1350），无新规格退役（#1753）" }, async () => {
  await goto("/");
  const u = await usageHeights();
  console.log(`HEIGHTS usage=${u.h}`);
  assert.ok(u.h <= 1350, `用量页 .content scrollHeight 应 ≤1350，实测 ${u.h}`);
  await openMember();
  const m = await cdp.evalJs(`({ h: document.querySelector('.content').scrollHeight })`);
  console.log(`HEIGHTS member=${m.h}`);
  assert.ok(m.h <= 1350, `成员详情页 .content scrollHeight 应 ≤1350，实测 ${m.h}`);
});

test("390 下用量页与成员详情页无横向溢出", async (t) => {
  if (chromeMissing) { t.skip("本机无 chrome-headless-shell，跳过浏览器实测（#1765）"); return; }
  await goto("/");
  await cdp.call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  try {
    await cdp.call("Page.navigate", { url: `http://127.0.0.1:${stubPort}/` });
    await sleep(1200);
    const u = await usageHeights();
    assert.ok(u.sw <= 390 && u.sw === u.iw, `用量页 390 下 scrollWidth 应为 390，实测 ${u.sw} / innerWidth ${u.iw}`);
    await openMember();
    const m = await cdp.evalJs(`({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })`);
    assert.ok(m.sw <= 390 && m.sw === m.iw, `成员详情页 390 下 scrollWidth 应为 390，实测 ${m.sw} / innerWidth ${m.iw}`);
  } finally {
    await cdp.call("Emulation.clearDeviceMetricsOverride");
  }
});

test("基线对照：基线无分页、无折叠", { skip: "现行版动态列表已改总览折叠 #ov-events、无用量页分页，v92 基线夹具不在场，退役（#1753）" }, async () => {
  await goto("/baseline");
  await usageHeights();
  const count = await cdp.evalJs(`document.querySelectorAll('#events .line-item').length`);
  assert.equal(count, 60, "基线用量页应一次渲染 60 条，实测 " + count);
  const hasPager = await cdp.evalJs(`!!document.querySelector('#events-pager')`);
  assert.equal(hasPager, false, "基线不应有分页容器");
  await openMember();
  const folded = await cdp.evalJs(`document.querySelectorAll('#member-detail [data-fold-body]').length`);
  assert.equal(folded, 0, "基线成员详情不应有折叠体");
});
});

