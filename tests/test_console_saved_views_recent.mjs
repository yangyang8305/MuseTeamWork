// #1008 保存筛选视图与最近看过：提取 console.html 中 saved-views-1008 纯逻辑块实测，
// 并核对三页控件/总览最近看过/记录钩子的静态接线。
// 用法: node test_console_saved_views_recent.mjs [console.html 路径]
import { readFileSync } from 'node:fs';
const path = process.argv[2] || new URL('../console/console.html', import.meta.url).pathname; // #1024 缺省指现行版 console/console.html
const html = readFileSync(path, 'utf8');
let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const m = html.match(/\/\* saved-views-1008:start \*\/([\s\S]*?)\/\* saved-views-1008:end \*\//);
ok(!!m, '纯逻辑块标记存在');
let api = null;
if (m) {
  api = new Function(m[1] + `; return { svCleanFilters, svNormalizeViews, svUpsert, svRemove,
    svDescribe, svMatchName, svAuditMatch, svAlertMatch, recentNormalize, recentPush,
    SAVED_VIEWS_KEY, RECENT_VIEWED_KEY };`)();
}
if (api) {
  ok(api.SAVED_VIEWS_KEY === 'console-saved-views-v1' && api.RECENT_VIEWED_KEY === 'console-recent-viewed-v1',
    'localStorage 键名固定（刷新后可读回）');
  // 保存 + 同名覆盖 + 读回形状
  let v = api.svUpsert(null, 'board', '我的活', { agent: 'worker-01', q: ' 冒烟 ' });
  ok(v.board.length === 1 && v.board[0].filters.agent === 'worker-01' && v.board[0].filters.q === '冒烟',
    '保存看板视图并清洗筛选值');
  v = api.svUpsert(v, 'board', '我的活', { agent: 'worker-02' });
  ok(v.board.length === 1 && v.board[0].filters.agent === 'worker-02' && !('q' in v.board[0].filters),
    '同名保存覆盖旧视图');
  v = api.svUpsert(v, 'audit', '派发', { kind: '模板派发' });
  v = api.svUpsert(v, 'alerts', '严重未清', { level: 'critical', state: 'open' });
  ok(v.audit.length === 1 && v.alerts.length === 1, '审计/告警视图分开保存');
  ok(api.svUpsert(v, 'board', '   ', {}).board.length === 1, '空视图名不保存（负面）');
  ok(api.svUpsert(v, 'nope', 'x', {}).board.length === 1, '未知页签不保存（负面）');
  // 删除
  const v2 = api.svRemove(v, 'board', '我的活');
  ok(v2.board.length === 0 && v2.audit.length === 1, '删除已保存视图只删目标页目标名');
  // 当前生效筛选描述与匹配
  ok(api.svDescribe('board', { agent: 'worker-01', q: '冒烟' }) === '成员=worker-01，关键词=冒烟',
    '当前筛选描述（看板）');
  ok(api.svDescribe('alerts', { level: 'critical', state: 'open' }) === '级别=严重，状态=未清除',
    '当前筛选描述（告警值译名）');
  ok(api.svDescribe('audit', {}) === '无筛选', '无筛选描述');
  ok(api.svMatchName(v, 'alerts', { state: 'open', level: 'critical' }) === '严重未清',
    '当前筛选与已保存视图匹配（键序无关）');
  ok(api.svMatchName(v, 'alerts', { level: 'warning' }) === null, '不匹配时无视图名（负面）');
  // 坏数据容错（localStorage 被写坏不崩）
  const bad = api.svNormalizeViews({ board: [{ name: '' }, { name: 'a' }, { name: 'a' }, 'x'], audit: 'no' });
  ok(bad.board.length === 1 && bad.audit.length === 0 && bad.alerts.length === 0,
    '坏形状/重名视图归一化容错');
  ok(api.svNormalizeViews(null).board.length === 0, 'null 归一化为空');
  // 审计筛选口径
  const e1 = { actor: 'chovy', action: 'template.dispatch', target: 'worker-01', detail: '冒烟' };
  ok(api.svAuditMatch(e1, { kind: '模板派发' }, '模板派发') === true, '审计类别命中');
  ok(api.svAuditMatch(e1, { kind: '评审决定' }, '模板派发') === false, '审计类别不命中（负面）');
  ok(api.svAuditMatch(e1, { q: 'WORKER' }, '模板派发') === true, '审计关键词大小写不敏感');
  ok(api.svAuditMatch(e1, { q: '不存在' }, '模板派发') === false, '审计关键词不命中（负面）');
  // 告警筛选口径
  const h1 = { kind: 'task-stuck', agent: 'worker-01', level: 'critical', taskId: 1008, clearedAt: null };
  const h2 = { kind: 'member-silent', agent: 'worker-02', level: 'warning', taskId: null, clearedAt: '2026-12-12T00:00:00Z' };
  ok(api.svAlertMatch(h1, { level: 'critical', state: 'open', q: '#1008' }) === true, '告警级别+状态+任务号命中');
  ok(api.svAlertMatch(h2, { state: 'open' }) === false, '已清除不进未清除筛选（负面）');
  ok(api.svAlertMatch(h2, { level: 'critical' }) === false, '注意级不进严重筛选（负面）');
  ok(api.svAlertMatch({ kind: 'x', agent: 'a', level: 'weird' }, { level: 'warning' }) === true,
    '未知级别按注意口径（与等级呈现一致）');
  // 最近看过：首位为最近、去重、上限 10
  let r = [];
  r = api.recentPush(r, { kind: 'task', id: 1008, label: '#1008 保存筛选视图' });
  r = api.recentPush(r, { kind: 'member', id: 'worker-01', label: 'worker-01' });
  ok(r[0].kind === 'member' && r[1].kind === 'task', '最近打开者在首位');
  r = api.recentPush(r, { kind: 'task', id: '1008', label: '#1008 保存筛选视图与最近看过' });
  ok(r.length === 2 && r[0].kind === 'task' && r[0].label.includes('最近看过'),
    '重开同一任务去重并置首位、标签更新');
  for (let i = 0; i < 15; i++) r = api.recentPush(r, { kind: 'file', id: 'f' + i + '.md', label: 'f' + i + '.md' });
  ok(r.length === 10 && r[0].id === 'f14.md', '最近看过上限 10 且保留最新');
  ok(api.recentPush(r, { kind: 'nope', id: 'x', label: 'x' }).length === 10, '未知类型不记录（负面）');
  ok(api.recentNormalize([{ kind: 'task', id: 1, label: 'a' }, { kind: 'task', id: '1', label: 'b' }, null]).length === 1,
    '最近看过读回归一化去重');
}
// 静态接线：三页保存区、筛选控件、总览最近看过、记录钩子
for (const page of ['board', 'audit', 'alerts'])
  ok(html.includes(`data-saved-views="${page}"`), `保存视图区存在: ${page}`);
for (const id of ['audit-kind-filter', 'audit-q', 'alert-level-filter', 'alert-state-filter', 'alert-q', 'ov-recent'])
  ok(html.includes(`id="${id}"`), `控件存在: ${id}`);
ok(html.includes("recordRecent('task'") && html.includes("recordRecent('member'") && html.includes("recordRecent('file'"),
  '任务/成员/文件打开均记录最近看过');
ok(html.includes('initSavedViewsRecent();'), '初始化接线存在');
ok(html.includes('当前筛选：'), '当前生效筛选常显文案存在');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
