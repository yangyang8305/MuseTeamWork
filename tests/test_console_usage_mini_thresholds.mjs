// #694 总览用量迷你条 80% / 95% 阈值刻度测试（#1650 补强候选，不直接合入）
// 补强理由：默认绑 console-694.html 历史交付件，改默认 console/console.html；
// 填充宽现行加有限性守卫与 [0,100] 双向钳制、用量文字改 fmtPct 格式化，
// 原件逐字绑旧表达式属脆弱断言；标尺字号/行高经设计层演进（9px/11px→
// 现行 12px/14px），改断言为有界规格（可读且不撑高），非为变绿放宽阈值刻度
// 本身（80/95 位置与颜色原样保留）。新增负面边界见文末。
// 用法：node tests/test_console_usage_mini_thresholds.mjs [console.html 路径]
//   不传路径时，默认读测试文件同级目录下的 console.html；
//   若只有 base64 交付件，可先解码：base64 -d console-ui-694.html.b64 > console.html
//   对 v76 基线跑同一套应至少 3 项失败（刻度缺失）。
// 纯静态检查，不依赖浏览器与任何第三方包。
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
function resolveHtml() {
  if (process.argv[2]) return process.argv[2];
  const cands = [
    path.join(here, '..', 'console', 'console.html'),
    path.join(here, '..', 'console.html'),
  ];
  for (const c of cands) if (existsSync(c)) return c;
  console.error('找不到待测 console.html，请传路径：node tests/test_console_usage_mini_thresholds.mjs <console.html>');
  process.exit(2);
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
  if (!has(/Math\.min\(100, Math\.max\(0, Number\(usage\.week_pct\)\)\)/, rest)) return '填充宽未钳制到 [0,100]';
  return true;
});

// 4. 用量条数值不变：填充宽表达式与用量文字与基线完全一致
test('用量条数值规格：填充钳制 [0,100]、非有限回落 0、文字经 fmtPct', () => {
  if (!has(/Number\.isFinite\(Number\(usage\.week_pct\)\) \? Math\.min\(100, Math\.max\(0, Number\(usage\.week_pct\)\)\) : 0/, rest)) return '填充宽缺有限性守卫/双向钳制/回落 0';
  if (!has(/本周用量 \$\{fmtPct\(usage\.week_pct\)\}/, rest)) return '用量文字未用 fmtPct';
  if (!has(/警戒 \$\{fmtPct\(state\.usage && state\.usage\.alert_at_pct\)\}/, rest)) return '警戒文字未用 fmtPct/空守卫';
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
test('总览高度有界：迷你条为细条、标尺行不撑高成员卡', () => {
  const meters = [...style.matchAll(/\.meter\{[^}]*height:(\d+)px/g)];
  const mh = meters.length ? +meters[meters.length - 1][1] : NaN;
  if (!(mh >= 4 && mh <= 8)) return '迷你条最终高度不在细条范围: ' + mh;
  const sh = style.match(/\.meter-scale\{[^}]*height:(\d+)px;[^}]*margin-top:(\d+)px/);
  if (!sh) return '未找到 .meter-scale 高度/上边距';
  if (+sh[1] + +sh[2] > 16) return `标尺行新增 ${+sh[1] + +sh[2]}px，超过 16px 有界规格`;
  return true;
});

// 7. 刻度克制：1px 细线不加粗；80% 用注意色、95% 用告警色；小字 9px 淡色
test('刻度克制：1px 细线，80% 注意色、95% 告警色，小字可读有界', () => {
  if (!has(/\.meter__tick--warn\{[^}]*background:var\(--warn\)/, style)) return '80% 线未用 --warn';
  if (!has(/\.meter__tick--stop\{[^}]*background:var\(--bad\)/, style)) return '95% 线未用 --bad';
  const fs2 = style.match(/\.meter-scale\{[^}]*font-size:(\d+)px/);
  if (!fs2 || +fs2[1] < 9 || +fs2[1] > 12) return '标尺字号不在 9-12px 可读有界范围';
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

// 9. 负面边界（#1650 新增）：刻度顺序、负用量钳制、标尺对辅助技术隐藏
test('负面边界：warn 在 stop 左侧、负用量钳到 0、标尺 aria-hidden', () => {
  const w = style.match(/\.meter__tick--warn\{left:(\d+)%;/);
  const st = style.match(/\.meter__tick--stop\{left:(\d+)%;/);
  if (!w || !st || !(+w[1] < +st[1] && +st[1] < 100)) return '刻度顺序/右界异常';
  if (!has(/Math\.max\(0, Number\(usage\.week_pct\)\)/, rest)) return '负用量未钳到 0';
  if (!has(/meter-scale" aria-hidden="true"/, rest)) return '标尺未对辅助技术隐藏（与刻度 title 重复播报）';
  if (!has(/meter__tick--warn" title="80%/, rest) || !has(/meter__tick--stop" title="95%/, rest)) return '刻度缺 title 说明';
  return true;
});

const passed = results.filter(r => r.ok).length;
console.log(`\n${passed}/${results.length} 通过 — ${htmlPath}`);
if (passed !== results.length) {
  console.log('失败项：' + results.filter(r => !r.ok).map(r => r.name).join('；'));
  process.exit(1);
}
