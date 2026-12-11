// #951 时间显示统一测试。缺省路径 console/console.html（相对任务目录），
// 可用 argv[2] 指定其他文件（如 v128 基线，预期失败）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(target, 'utf8');

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name, extra); }
};

// 抽取统一函数块求值
let fmtTimeAbs, fmtTimeRel, timeHtml;
const m = html.match(/const fmtTimeAbs[\s\S]*?const jst =/);
check('统一函数块存在', !!m);
if (m) {
  const src = m[0].replace(/const jst =$/, '');
  ({ fmtTimeAbs, fmtTimeRel, timeHtml } = new Function(src + '; return {fmtTimeAbs, fmtTimeRel, timeHtml};')());
}
const NOW = Date.parse('2026-12-12T03:00:00Z'); // 12:00 JST
const rel = (msAgo, now = NOW) => fmtTimeRel ? fmtTimeRel(now - msAgo, now) : '(missing)';

check('59秒=刚刚', rel(59e3) === '刚刚', rel(59e3));
check('60秒=1 分钟前', rel(60e3) === '1 分钟前', rel(60e3));
check('59分=59 分钟前', rel(59 * 60e3) === '59 分钟前', rel(59 * 60e3));
check('60分=1 小时前', rel(60 * 60e3) === '1 小时前', rel(60 * 60e3));
check('23小时=23 小时前', rel(23 * 3600e3) === '23 小时前', rel(23 * 3600e3));
// 昨天：now=12-13 01:30 JST，t=12-12 01:00 JST（24.5 小时前）
const NOW2 = Date.parse('2026-12-12T16:30:00Z');
check('昨天 HH:mm', rel(24.5 * 3600e3, NOW2) === '昨天 01:00', rel(24.5 * 3600e3, NOW2));
// 同年更早 MM-DD HH:mm
check('同年更早', fmtTimeRel && fmtTimeRel('2026-11-01T00:00:00Z', NOW) === '11-01 09:00',
  fmtTimeRel && fmtTimeRel('2026-11-01T00:00:00Z', NOW));
// 跨年 YYYY-MM-DD
check('跨年', fmtTimeRel && fmtTimeRel('2025-12-31T00:00:00Z', Date.parse('2026-01-02T03:00:00Z')) === '2025-12-31',
  fmtTimeRel && fmtTimeRel('2025-12-31T00:00:00Z', Date.parse('2026-01-02T03:00:00Z')));
// 未来时间=刚刚
check('未来=刚刚', rel(-5 * 60e3) === '刚刚', rel(-5 * 60e3));
// title 绝对时间格式 YYYY-MM-DD HH:mm:ss (Asia/Tokyo)
check('fmtTimeAbs 格式', fmtTimeAbs && fmtTimeAbs('2026-12-12T03:04:05Z') === '2026-12-12 12:04:05',
  fmtTimeAbs && fmtTimeAbs('2026-12-12T03:04:05Z'));
check('timeHtml title', !!timeHtml && timeHtml('2026-12-12T03:04:05Z').includes('title="2026-12-12 12:04:05"'),
  timeHtml && timeHtml('2026-12-12T03:04:05Z'));
check('timeHtml class', !!timeHtml && timeHtml('2026-12-12T03:04:05Z').includes('class="time-rel"'));
check('timeHtml absolute 常显', !!timeHtml &&
  timeHtml('2026-12-12T03:04:05Z', { absolute: true }).includes('>2026-12-12 12:04:05<'));
check('无效时间=—', !!timeHtml && timeHtml(null) === '—' && timeHtml('nope') === '—');

// 静态检查：无散写时间格式化残留（数字 toLocaleString 不算）
check('无散写 toLocale 时间格式化', !/toLocale(String|DateString|TimeString)\([^)]*timeZone/.test(html));
check('无 Intl.DateTimeFormat 散写', !/Intl\.DateTimeFormat/.test(html));
check('无旧 ago 秒前', !html.includes("' 秒前'"));

// 覆盖位置：统一函数被各处调用
const spots = {
  '成员心跳': /最近出现 \$\{jst\(a\.lastSeenAt\)\}/,
  '任务派发': /派发 \$\{jst\(t\.createdAt\)\}/,
  '任务领取': /领取 \$\{jst\(t\.claimedAt\)\}/,
  '任务完成': /完成 \$\{jst\(t\.completedAt\)\}/,
  '消息时间': /conv-row-time">\$\{c\.last \? jst\(/,
  '告警时间': /首次 \$\{fmtTs\(h\.firstSeen\)\}/,
  '审计绝对常显': /timeHtml\(e\.at, \{absolute:true\}\)/,
  '文件修改时间': /f\.mtime \? jst\(f\.mtime\)/,
};
for (const [name, re] of Object.entries(spots)) check('覆盖:' + name, re.test(html));

console.log(`target=${target} pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
