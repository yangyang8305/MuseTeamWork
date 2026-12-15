// #1454 重写 time_unify_951：规格——相对时间分档（刚刚/分钟/小时/昨天/月日/年月日），
// 绝对时间固定 Asia/Tokyo(UTC+9) 显示，title 携带绝对时间，无效输入显示占位符，
// 未来时间不显示负数。期望值按规格手算（UTC+9 换算），不照实现输出抄，
// 不断言源码文本/调用点写法（原测试的静态正则部分即伪测试来源，弃之）。
// 运行：node test_console_time_unify_951_spec.mjs [console.html 路径]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };
const m = html.match(/const fmtTimeAbs[\s\S]*?const jst =/);
check('统一时间函数块存在', !!m);
let fmtTimeAbs, fmtTimeRel, timeHtml;
if (m) ({ fmtTimeAbs, fmtTimeRel, timeHtml } =
  new Function(m[0].replace(/const jst =$/, '') + ';return {fmtTimeAbs,fmtTimeRel,timeHtml};')());
const NOW = Date.parse('2026-12-12T03:00:00Z'); // 12:00 JST
const rel = (ago, now = NOW) => fmtTimeRel(now - ago, now);
check('分档边界 59s刚刚/60s一分钟/59m/60m一小时/23h',
  rel(59e3) === '刚刚' && rel(60e3) === '1 分钟前' && rel(59 * 60e3) === '59 分钟前' &&
  rel(60 * 60e3) === '1 小时前' && rel(23 * 3600e3) === '23 小时前');
check('昨天带时刻（JST日界）',
  fmtTimeRel(Date.parse('2026-12-11T16:00:00Z'), Date.parse('2026-12-12T16:30:00Z')) === '昨天 01:00');
check('同年更早 MM-DD HH:mm、跨年 YYYY-MM-DD',
  fmtTimeRel('2026-11-01T00:00:00Z', NOW) === '11-01 09:00' &&
  fmtTimeRel('2025-12-31T00:00:00Z', Date.parse('2026-01-02T03:00:00Z')) === '2025-12-31');
check('未来时间=刚刚（时钟偏差不显负数）', rel(-5 * 60e3) === '刚刚' && rel(-86400e3 * 365) === '刚刚');
check('绝对时间 UTC+9 换算与零填充',
  fmtTimeAbs('2026-12-12T03:04:05Z') === '2026-12-12 12:04:05' &&
  fmtTimeAbs('2026-01-01T15:00:00Z') === '2026-01-02 00:00:00');
check('timeHtml title携绝对时间、absolute常显',
  timeHtml('2026-12-12T03:04:05Z').includes('title="2026-12-12 12:04:05"') &&
  timeHtml('2026-12-12T03:04:05Z', { absolute: true }).includes('>2026-12-12 12:04:05<'));
check('无效输入占位符不抛错',
  timeHtml(null) === '—' && timeHtml('') === '—' && timeHtml('nope') === '—' &&
  fmtTimeRel('nope', NOW) === '—' && fmtTimeAbs('nope') === '');
console.log(`time_unify_951_spec target=${target} pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
