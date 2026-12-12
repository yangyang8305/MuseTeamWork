// #1000 任务看板长列表增量渲染测试（交付目录 task-1000）。
// 跑法: node tests/test_console_board_incremental_1000.mjs [path-to-console.html]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const candidates = [
  process.argv[2],
  process.env.CONSOLE_HTML_PATH,
  path.join(here, '..', 'console', 'console.html'),
  path.join(here, '..', 'console.html'),
].filter(Boolean);
const target = candidates.find(p => fs.existsSync(p)) || candidates[0];
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };


// #1049：现行 console 的纯函数块依赖 #951 fmtTimeAbs / #1040 fmtNum/fmtBytes，
// 从被测 html 抽取其真实定义注入（基线无定义时用等价桩，基线块不依赖它们）。
const extractDef = (name) => {
  const mm = html.match(new RegExp("const " + name + " = [\\s\\S]*?\\n\\};"));
  return mm ? mm[0] : "";
};
const FMT_DEFS = ["fmtTimeAbs", "fmtNum", "fmtBytes"].map(extractDef).filter(Boolean).join("\n")
  || "const fmtTimeAbs=t=>{const ms=typeof t==='number'?t:Date.parse(t);if(!Number.isFinite(ms))return '';const d=new Date(ms+9*3600*1000);const p=n=>String(n).padStart(2,'0');return d.getUTCFullYear()+'-'+p(d.getUTCMonth()+1)+'-'+p(d.getUTCDate())+' '+p(d.getUTCHours())+':'+p(d.getUTCMinutes())+':'+p(d.getUTCSeconds());};"
   + "const fmtNum=n=>n==null||n===''||!Number.isFinite(Number(n))?'—':Number(n).toLocaleString('zh-CN',{maximumFractionDigits:3});"
   + "const fmtBytes=n=>{if(n==null||!Number.isFinite(Number(n))||Number(n)<0)return '—';const v=Number(n);return v<1024?fmtNum(Math.round(v))+' B':(v/1024).toFixed(1)+' KB';};";

const mBlock = html.match(/\/\* board-incremental-1000:start \*\/([\s\S]*?)\/\* board-incremental-1000:end \*\//);
check('增量渲染逻辑块存在', !!mBlock);
const api = mBlock
  ? new Function(FMT_DEFS + mBlock[1] + '; return { BOARD_INCREMENTAL_STEP, boardCaps, boardIncrementalModel, boardShownText };')()
  : null;
const M = (lens, limit) => api.boardIncrementalModel(lens, limit);

// 首屏预算：987+ 件任意分布都不超过 100 行
check('步长为 100', !!api && api.BOARD_INCREMENTAL_STEP === 100);
check('1000 件三列均布首屏恰 100 行', !!api && M([350, 300, 350], 100).shown === 100,
  api ? JSON.stringify(M([350, 300, 350], 100)) : '');
check('987 件全在一列首屏 100 行且该列占满预算',
  !!api && JSON.stringify(M([987, 0, 0], 100).caps) === '[100,0,0]');
check('短列占满、余量让给长列', !!api && JSON.stringify(M([10, 500, 500], 100).caps) === '[10,45,45]',
  api ? JSON.stringify(M([10, 500, 500], 100).caps) : '');
check('计数文案与全量口径一致', !!api && api.boardShownText(M([350, 300, 350], 100)) === '已显示 100 / 共 1,000' /* #1040 fmtNum 千分位 */);

// 续加到全部；到全部后 hasMore 为假（按钮隐藏/禁用据此）
check('续加逐档增加且不回退', !!api && (() => {
  let prev = -1;
  for (let limit = 100; limit <= 1000; limit += 100) {
    const m = M([350, 300, 350], limit);
    if (m.shown < prev || m.shown > Math.min(limit, 1000)) return false;
    prev = m.shown;
  }
  return prev === 1000;
})());
check('续加到全部后 hasMore=false', !!api && M([350, 300, 350], 1000).hasMore === false && M([350, 300, 350], 900).hasMore === true);
check('nextLimit 每档 +100', !!api && M([500, 0, 0], 100).nextLimit === 200);

// 负面用例
check('空列表 0/0 且无更多', !!api && (() => { const m = M([0, 0, 0], 100); return m.shown === 0 && m.total === 0 && !m.hasMore && api.boardShownText(m) === '已显示 0 / 共 0'; })());
check('筛选后少于 100 全显且无更多', !!api && (() => { const m = M([3, 2, 40], 100); return m.shown === 45 && m.total === 45 && !m.hasMore; })());
check('畸形长度不报错按 0 处理', !!api && (() => { const m = M([null, 'x', -5], 100); return m.total === 0 && m.shown === 0; })());
check('畸形 limit 不报错', !!api && M([500, 0, 0], NaN).shown === 0 && M([500, 0, 0], -1).shown === 0);

// 接线：筛选重置、自动刷新保留、按钮续加、计数元素、切片渲染
check('页脚计数与显示更多按钮存在',
  html.includes('id="board-shown"') && html.includes('id="board-more"') && html.includes('>显示更多</button>'));
check('按钮沿用现有 btn 组件类', /class="btn btn--small" id="board-more"/.test(html));
const mApply = html.match(/function applyBoardFilter\(\)\{([\s\S]*?)\n\}/);
check('筛选/搜索变化重置增量状态', !!mApply && mApply[1].includes('boardVisibleLimit = BOARD_INCREMENTAL_STEP'));
const mRefresh = html.match(/async function refreshBoard\(\)\{([\s\S]*?)\n\}/);
check('自动刷新不重置已续加行数', !!mRefresh && !mRefresh[1].includes('boardVisibleLimit'));
check('显示更多按钮续加一档并重渲染',
  html.includes("$('board-more').onclick = () => { boardVisibleLimit += BOARD_INCREMENTAL_STEP; renderBoard(); };"));
check('三列均按 caps 切片渲染（筛选与未筛选两分支）',
  (html.match(/\.slice\(0, inc\.caps\[\d\]\)/g) || []).length === 6);
check('续加到全部后按钮隐藏且禁用',
  html.includes('btn.hidden = !model.hasMore; btn.disabled = !model.hasMore;'));
const mCss = html.match(/\.board-more\{[^}]*\}[\s\S]*?\.board-more \.btn\[hidden\]\{[^}]*\}/);
check('新增样式只用设计令牌、无新色值', !!mCss && mCss[0].includes('var(--text-2)') && !/#[0-9a-fA-F]{3,8}\b/.test(mCss[0]) && !/rgba?\(/.test(mCss[0]));

// 深链仍可达：parseDeepLink 不受增量影响
const mDeep = html.match(/\/\* deeplink-988:start \*\/([\s\S]*?)\/\* deeplink-988:end \*\//);
check('深链逻辑块存在', !!mDeep);
if (mDeep) {
  const deep = new Function(mDeep[1] + '; return { parseDeepLink, deepLinkHashForTask };')();
  const r = deep.parseDeepLink('#board/task/987', ['overview', 'board']);
  check('深链 #board/task/<号> 直达详情仍可达',
    r.kind === 'task' && r.tab === 'board' && r.taskId === 987 && deep.deepLinkHashForTask(987) === '#board/task/987');
}

// 构造 1000 件验证首屏行数与渲染耗时基线（字符串拼接口径，方法见报告）
if (api) {
  const tasks = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, title: '任务 ' + (i + 1) }));
  const cols = [tasks.slice(0, 350), tasks.slice(350, 650), tasks.slice(650)];
  const render = caps => cols.map((c, i) => c.slice(0, caps[i])
    .map(t => `<div class="task-card" data-task="${t.id}">#${t.id} ${t.title}</div>`).join('')).join('');
  const t0 = performance.now(); const firstHtml = render(M([350, 300, 350], 100).caps); const t1 = performance.now();
  const t2 = performance.now(); const allHtml = render([350, 300, 350]); const t3 = performance.now();
  const rows = (firstHtml.match(/task-card/g) || []).length;
  check('构造 1000 件首屏 DOM 行数不超过 120', rows <= 120, 'rows=' + rows);
  check('可续加到全部 1000 行', (allHtml.match(/task-card/g) || []).length === 1000);
  console.log(`INFO render-string first100=${(t1 - t0).toFixed(2)}ms all1000=${(t3 - t2).toFixed(2)}ms rows=${rows}`);
}

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
