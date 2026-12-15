// #1457 重写 topic_check：规格——派发前主题查重：标题提词（中文同义词展开、
// 停用词/版本号/通用英文词跳过），与近 30 天未取消任务标题、共享区文件名
// token 比对；只有通用词重合不算重复（allow），含核心词重合即 block；
// 命中列表封顶展示但总数如实。期望手算，不绑历史文件名/基线 sha/源码文本。
// 设定值依据：30 天窗口——任务标题重复风险随时间衰减，月内同题大概率
// 仍在推进，太短漏拦真重复、太长把已收尾旧题误报拦截；命中封顶 10——
// 提示行只需够判断是否同题，超量只报总数，定错代价仅提示长度。
// 运行：node test_console_topic_check_spec.mjs [server.mjs 路径]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || path.join(here, '..', 'console', 'server.mjs');
const src = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };
const m = src.match(/const TOPIC_SYNONYMS = \{[\s\S]*?(?=async function buildTopicCheckLive)/);
check('查重函数块存在', !!m);
if (!m) { console.log(`topic_check_spec pass=${pass} fail=${fail}`); process.exit(1); }
const api = new Function(m[0] + ';return {extractTopicWords,buildTopicCheck,checkTopicRepo,listRecentTasks};')();
const { extractTopicWords, buildTopicCheck, checkTopicRepo, listRecentTasks } = api;

// 提词：同义词展开 + 停用词/版本号/通用词跳过 + 空输入
const w = extractTopicWords('控制台告警折叠 v191 测试');
check('提词含中文词与英文同义词', w.has('控制台') && w.has('console') && w.has('告警') && w.has('alert') && w.has('折叠') && w.has('collapse'), [...w].join(','));
check('版本号与停用词跳过', !w.has('v191') && !w.has('测试') && !w.has('test'));
check('空/空值标题提词为空集不抛错', extractTopicWords('').size === 0 && extractTopicWords(null).size === 0 && extractTopicWords(undefined).size === 0);
check('纯通用英文词不入词集', extractTopicWords('test console html task').size === 1 && extractTopicWords('test console html task').has('console'));

// 通用词-only 放行，核心词重合拦截
const files = ['console-overview.html', 'test_console_alert_summary_collapse.mjs', 'usage-weekly.mjs'];
const tasks = [
  { id: 1, title: '告警摘要折叠', createdAt: '2026-12-14T00:00:00Z' },
  { id: 2, title: '控制台用量总览', createdAt: '2026-12-14T00:00:00Z' },
];
const allow = buildTopicCheck('控制台用量总览', files, tasks);
check('通用词-only 放行且只进 generic_only', allow.decision === 'allow' && allow.repo_total === 0 && allow.task_total === 0 && allow.generic_only.task_count >= 1, JSON.stringify(allow.generic_only));
const block = buildTopicCheck('告警折叠方式调整', files, tasks);
check('核心词重合拦截并报任务与文件命中', block.decision === 'block' && block.task_hits.some(h => h.id === 1) && block.repo_hits.some(h => h.path.includes('collapse')), JSON.stringify(block.task_hits));
check('空标题放行零命中', (() => { const r = buildTopicCheck('', files, tasks); return r.decision === 'allow' && r.repo_total === 0 && r.task_total === 0; })());

// 文件名 token：.b64 后缀不影响，通用词文件不命中
check('仓库命中只比文件名 token 且 .b64 可命中',
  checkTopicRepo(extractTopicWords('折叠'), ['a_collapse.mjs.b64', 'console-overview.html']).map(c => c.path).join() === 'a_collapse.mjs.b64');

// 近 30 天过滤边界（注入 now 手算）：恰 30 天含、超 1ms 排、取消/坏日期排
const NOW = Date.parse('2026-12-15T00:00:00Z');
const D = 24 * 3600e3;
const recent = listRecentTasks([
  { id: 1, title: 'x', createdAt: new Date(NOW - 30 * D).toISOString() },
  { id: 2, title: 'x', createdAt: new Date(NOW - 30 * D - 1).toISOString() },
  { id: 3, title: 'x', status: 'cancelled', createdAt: new Date(NOW).toISOString() },
  { id: 4, title: 'x', createdAt: 'not-a-date' },
  { id: 5, title: 'x', createdAt: new Date(NOW - 29 * D).toISOString() },
], 30, NOW);
check('30天边界恰含超排、取消与坏日期排除', recent.map(t => t.id).join() === '1,5', recent.map(t => t.id).join());

// 命中封顶：12 件同题，展示封顶而总数如实
const many = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, title: '告警折叠', createdAt: '2026-12-14T00:00:00Z' }));
const capped = buildTopicCheck('告警折叠', [], many);
check('命中展示封顶10而总数报12', capped.task_hits.length === 10 && capped.task_total === 12, `${capped.task_hits.length}/${capped.task_total}`);

console.log(`topic_check_spec target=${target} pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
