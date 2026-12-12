// #995 危险写操作确认摘要统一测试
// 跑法：node tests/test_console_danger_confirm_995.mjs [console.html 路径]
// 缺省读 console/console.html，回落同级 console.html；传基线路径可做基线对照。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const candidates = [process.argv[2], path.join(here, '..', 'console', 'console.html'), path.join(here, '..', 'console.html')].filter(Boolean);
const file = candidates.find(p => fs.existsSync(p));
if (!file) { console.error('找不到 console.html'); process.exit(2); }
const html = fs.readFileSync(file, 'utf8');

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok - ' + name); }
  else { fail++; console.log('FAIL - ' + name); }
}

// 取出纯函数 dangerTitle / dangerConfirmText 直接验行为（规格出题，不抄实现文案细节）
function extractFn(name) {
  const i = html.indexOf('function ' + name + '(');
  if (i < 0) return null;
  let depth = 0;
  for (let j = html.indexOf('{', i); j < html.length; j++) {
    if (html[j] === '{') depth++;
    else if (html[j] === '}' && --depth === 0) return html.slice(i, j + 1);
  }
  return null;
}
const srcTitle = extractFn('dangerTitle');
const srcText = extractFn('dangerConfirmText');
check('存在 dangerTitle 与 dangerConfirmText 摘要拼装函数', !!srcTitle && !!srcText);
let dangerTitle = null, dangerConfirmText = null;
if (srcTitle && srcText) {
  ({ dangerTitle, dangerConfirmText } = new Function(srcTitle + '\n' + srcText + '\nreturn { dangerTitle, dangerConfirmText };')());
}

if (dangerConfirmText) {
  const t = dangerConfirmText({ action: '驳回', id: 995, title: '危险写操作确认摘要统一', consequence: '记为已驳回。', irreversible: '无撤销入口。' });
  check('确认摘要含对象号 #995', t.includes('#995'));
  check('确认摘要含对象标题', t.includes('危险写操作确认摘要统一'));
  check('确认摘要含后果一句', /后果：/.test(t) && t.includes('记为已驳回'));
  check('确认摘要含不可逆点一句', /不可逆点：/.test(t) && t.includes('无撤销入口'));
  check('确认摘要写明取消无请求/审计无新记录', t.includes('取消') && t.includes('不发请求') && t.includes('审计无新记录'));
  const noTitle = dangerConfirmText({ action: '过审', id: 7, title: '', consequence: 'x。', irreversible: 'y。' });
  check('负面：无标题对象用可识别占位且含对象号', noTitle.includes('#7') && noTitle.includes('无标题'));
  const long = '长'.repeat(200);
  const lt = dangerConfirmText({ action: '过审', id: 8, title: long, consequence: 'x。', irreversible: 'y。' });
  check('负面：超长标题截断不溢出（摘要总长受控）', lt.length < 220 && lt.includes('…'));
  const bulk = dangerConfirmText({ action: '批量驳回', items: [{ id: 1, title: '甲' }, { id: 2, title: '' }], consequence: 'x。', irreversible: 'y。' });
  check('批量确认逐项含对象号与标题（含无标题项）', bulk.includes('#1') && bulk.includes('甲') && bulk.includes('#2') && bulk.includes('无标题'));
  check('dangerTitle 空/空白归一为无标题', dangerTitle('  ') === '（无标题）' && dangerTitle(null) === '（无标题）');
} else {
  for (const n of ['确认摘要含对象号', '确认摘要含对象标题', '确认摘要含后果', '确认摘要含不可逆点', '取消无请求说明', '无标题占位', '超长截断', '批量逐项', 'dangerTitle 归一']) check(n, false);
}

// 各危险入口都走统一确认（静态断言取自规格清单）
const entries = [
  ['过审/驳回 decide', /dangerConfirm\(\{ action: '过审'/, /action: '驳回'/],
  ['批量过审/驳回', /action: decision === 'approved' \? '批量过审' : '批量驳回'/],
  ['批量取消/改派任务', /'批量取消任务'/, /'批量改派任务'/],
  ['单任务改派', /dangerConfirm\(\{ action: '改派'/],
  ['放行', /dangerConfirm\(\{ action: '放行'/],
  ['静默告警与取消静默', /action: '静默告警'/, /action: '取消静默'/],
  ['手动清除告警', /action: '手动清除告警'/],
  ['删除模板', /action: '删除模板'/],
  ['停派开关', /'暂停派活'/, /'恢复派活'/],
  ['自动改派开关', /'关闭自动改派'/, /'开启自动改派'/],
  ['清理超期文件', /action: '清理超期文件'/],
  ['取回旧版本覆盖', /action: '取回旧版本'/],
];
for (const [name, ...res] of entries) check('入口走统一确认：' + name, res.every(re => re.test(html)));

// 取消确认无请求：decide / bulkSubmit 中确认守卫在 apiFetch 之前且取消 return
function guardBefore(fnName, guardRe, fetchNeedle) {
  const i = html.indexOf('function ' + fnName + '(');
  if (i < 0) return false;
  const seg = html.slice(i, i + 2500);
  const g = seg.search(guardRe), f = seg.indexOf(fetchNeedle);
  return g >= 0 && f > g && /return/.test(seg.slice(g, f));
}
check('取消过审确认不发请求（守卫在 /api/review 前 return）', guardBefore('decide', /dangerConfirm/, "/api/review'"));
check('取消批量确认不发请求（守卫在 /api/review/bulk 前 return）', guardBefore('bulkSubmit', /dangerConfirm/, '/api/review/bulk'));
check('取消批量取消/改派确认不发请求（守卫在 /api/tasks/bulk 前 return）', guardBefore('bdBulkSubmit', /dangerConfirm/, '/api/tasks/bulk'));

// 驳回无原因提交禁用（既有口径）+ 其余必填项同理
check('批量驳回确认按钮初始禁用', /id="rv-bulk-note-ok" disabled/.test(html));
check('批量驳回原因输入同步禁用状态', /rv-bulk-note'\)\.addEventListener\('input'/.test(html) && /rv-bulk-note-ok'\)\.disabled = !/.test(html));
check('批量驳回无原因仍不提交（bulkRejectConfirm 守卫保留）', /function bulkRejectConfirm\(\)\{[^}]*驳回需要写原因/.test(html));
check('待主人决定原因必填时确认按钮禁用同步', /id="rv-od-note-ok" disabled/.test(html) && /rv-od-note-ok'\)\.disabled = !/.test(html));
check('改派原因必填时确认改派按钮禁用同步', /id="reassign-confirm" disabled/.test(html) && /reassign-confirm'\)\.disabled = !/.test(html));

// 不再有旧式裸 confirm（只允许 dangerConfirm 内部一处）
const bare = (html.match(/(?<![A-Za-z])confirm\(/g) || []).length;
check('旧式裸 confirm 已清零（仅统一入口一处）', bare === 1 && /function dangerConfirm\(o\)\{ return confirm\(dangerConfirmText\(o\)\); \}/.test(html));

console.log(`\n${pass}/${pass + fail} passed (${file})`);
process.exit(fail ? 1 : 0);
