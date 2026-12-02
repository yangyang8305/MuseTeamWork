// 任务 #423：修用量历史曲线不显示——historySeries() 时间解析。
// 基线 console-v43.html（= v42-fix420）-> 改后 console-v43-fix423.html。
// 改动只限 historySeries()：按 at、recorded_at、asof、time 依次试 Date.parse，
// 第一个能解析出的为准；都不行则 t 为 NaN、沿用原有丢弃行为；
// else 分支键扫描跳过列表加 'recorded_at'。
// 用法：node tests/test_423.mjs（在 work-423/ 下运行）。全部为静态 + 函数实跑断言，不依赖浏览器与服务端。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const base = readFileSync(join(root, 'console-v43.html'), 'utf8');
const fixed = readFileSync(join(root, 'console-v43-fix423.html'), 'utf8');
const live = JSON.parse(readFileSync(join(root, 'usage-history-live.json'), 'utf8'));

// 从 html 里抽取 historySeries 函数源码并实跑（与 test_420.mjs 同法：直接读文件、断言源码）。
function extractHistorySeries(src) {
  const start = src.indexOf('function historySeries(h){');
  if (start < 0) throw new Error('historySeries not found');
  const end = src.indexOf('\n}\n', start);
  if (end < 0) throw new Error('historySeries end not found');
  const fnSrc = src.slice(start, end + 3);
  return new Function(fnSrc + '; return historySeries;')();
}
const historySeriesOld = extractHistorySeries(base);
const historySeries = extractHistorySeries(fixed);

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}
const totalPoints = s => Object.values(s).reduce((n, a) => n + a.length, 0);
const allSorted = s => Object.values(s).every(a => a.every((p, i) => i === 0 || a[i - 1].t <= p.t));

// 1. 含中文后缀 asof＋recorded_at 的现网记录能解析出点，且 t 等于 recorded_at。
const rec1 = live[0];
const s1 = historySeries([rec1]);
check('1 中文后缀 asof＋recorded_at 的记录能解析，t 等于 recorded_at',
  totalPoints(s1) === 1 &&
  s1['week_pct'][0].t === Date.parse(rec1.recorded_at) &&
  s1['week_pct'][0].v === rec1.week_pct,
  JSON.stringify(s1));

// 2. at 存在时优先用 at（不取 recorded_at / asof）。
const s2 = historySeries([{ name: 'worker-02', at: '2026-12-02T10:00:00+09:00', recorded_at: '2026-12-02T11:00:00+09:00', asof: '2026-12-02 09:00', week_pct: 50 }]);
check('2 at 存在时优先用 at',
  totalPoints(s2) === 1 && s2['worker-02'][0].t === Date.parse('2026-12-02T10:00:00+09:00'),
  JSON.stringify(s2));

// 3. 只有中文后缀 asof、无 recorded_at 的记录仍被丢弃（旧行为不变；新旧函数一致）。
const onlyBadAsof = [{ name: 'worker-02', asof: '2026-11-30 11:07 任务 15 回报', week_pct: 4 }];
check('3 只有中文后缀 asof、无 recorded_at 的记录仍被丢弃（新旧一致）',
  totalPoints(historySeries(onlyBadAsof)) === 0 && totalPoints(historySeriesOld(onlyBadAsof)) === 0);

// 4. 纯 asof 旧记录（如 '2026-11-30 11:07'）解析行为不变（新旧函数输出一致）。
const oldStyle = [{ name: 'worker-02', asof: '2026-11-30 11:07', week_pct: 4 }];
check('4 纯 asof 旧记录解析行为不变（新旧输出一致）',
  JSON.stringify(historySeries(oldStyle)) === JSON.stringify(historySeriesOld(oldStyle)) &&
  totalPoints(historySeries(oldStyle)) === 1);

// 5. 现网真实记录全部解析出点。
const s5 = historySeries(live);
check('5 现网真实记录全部解析出点',
  totalPoints(s5) === live.length && Object.values(s5).flat().every(p => isFinite(p.t)),
  `共 ${totalPoints(s5)} 个点`);

// 6. 解析出的点按 t 排序（乱序输入仍升序）。
const shuffled = live.map((_, i) => live[(i * 5 + 3) % live.length]);
const s6 = historySeries(shuffled);
check('6 解析出的点按 t 排序',
  totalPoints(s6) === live.length && allSorted(s6) &&
  JSON.stringify(s6) === JSON.stringify(s5),
  '乱序输入结果与顺序输入一致');

// 7. 只有 recorded_at、无 asof 的记录能解析。
const s7 = historySeries([{ name: 'worker-02', recorded_at: '2026-12-02T06:53:33+09:00', week_pct: 40 }]);
check('7 只有 recorded_at、无 asof 的记录能解析',
  totalPoints(s7) === 1 && s7['worker-02'][0].t === Date.parse('2026-12-02T06:53:33+09:00'));

// 8. historySeries（真实记录）非空——曲线面板不再走无数据分支（drawUsageChart 的 !names.length 分支）。
const names8 = Object.keys(s5).filter(n => s5[n].length);
check('8 真实记录的 series 非空（曲线面板不再走无数据分支）',
  names8.length > 0 && totalPoints(s5) === live.length,
  `names=${JSON.stringify(names8)}`);

// 9. recorded_at 优先于可解析的 asof（优先级 at > recorded_at > asof）。
const s9 = historySeries([{ name: 'worker-02', asof: '2026-12-01 04:56', recorded_at: '2026-12-01T04:59:21+09:00', week_pct: 12 }]);
check('9 recorded_at 优先于可解析的 asof',
  totalPoints(s9) === 1 && s9['worker-02'][0].t === Date.parse('2026-12-01T04:59:21+09:00'));

// 10. 无任何时间字段的记录仍被丢弃（#423 语义：四个字段都解析不出即丢弃）。
// 注：旧代码此处有个 Date.parse(0) 的怪癖（缺失字段时 || 0 落到 Date.parse(0)=2000-01-01，
// 有限值、点会被保留）；新逻辑按任务要求“都不行则丢弃”，与中文后缀 asof 的丢弃行为一致。
const noTime = [{ name: 'worker-02', week_pct: 10 }];
check('10 无任何时间字段的记录被丢弃',
  totalPoints(historySeries(noTime)) === 0);

// 11. 只有 time 字段的记录仍能解析（兜底顺序最后一位）。
const s11 = historySeries([{ name: 'worker-02', time: '2026-12-02T00:00:00Z', week_pct: 5 }]);
check('11 只有 time 字段的记录仍能解析',
  totalPoints(s11) === 1 && s11['worker-02'][0].t === Date.parse('2026-12-02T00:00:00Z'));

// 12. diff 只动 historySeries() 一处：把改动还原后，改后文件须与基线逐字节一致。
const commentAdd = "    // #423：asof 常带中文后缀（解析失败），按 at、recorded_at、asof、time 依次试解析，第一个能解析出的为准；都不行则 t 为 NaN、沿用原有丢弃行为。\n";
const parseOld = '    const t = Date.parse(e.at || e.asof || e.time || 0);\n';
const parseNew = "    let t = NaN;\n    for (const k of ['at', 'recorded_at', 'asof', 'time']) { if (e[k] == null) continue; const v = Date.parse(e[k]); if (isFinite(v)) { t = v; break; } }\n";
const skipOld = "        if (k === 'at' || k === 'asof' || k === 'time') continue;\n";
const skipNew = "        if (k === 'at' || k === 'recorded_at' || k === 'asof' || k === 'time') continue;\n";
let reverted = fixed, ok12 = true;
for (const [needle, replacement, label] of [
  [commentAdd + parseNew, parseOld, '时间解析逻辑'],
  [skipNew, skipOld, '键扫描跳过列表'],
]) {
  const n = reverted.split(needle).length - 1;
  if (n !== 1) { ok12 = false; console.log(`  （还原失败：${label} 出现 ${n} 次）`); }
  else reverted = reverted.replace(needle, replacement);
}
check('12 diff 只动 historySeries() 一处（还原后与基线逐字节一致）',
  ok12 && reverted === base,
  ok12 ? (reverted === base ? '' : '还原后仍与基线不一致') : '');

console.log(`\n${pass} 通过，${fail} 失败，共 ${pass + fail} 项`);
process.exit(fail ? 1 : 0);
