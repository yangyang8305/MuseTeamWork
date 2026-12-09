// #697 任务看板三列列头计数与颜色统一测试
// 用法：node tests/test_console_board_column_headers.mjs [console.html 路径] [v77 基线路径]
//   不传路径时，默认读测试文件同级目录下的 console-697.html 与 console-v77.html；
//   若只有 base64 交付件，可先解码：base64 -d console-ui-697.html.b64 > console-697.html
//   对 v77 基线跑同一套应至少 4 项失败（列头格式不统一）。
// 纯静态检查，不依赖浏览器与任何第三方包。
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Script } from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));
function resolveHtml(defName, arg) {
  if (arg) return arg;
  const cands = [path.join(here, '..', defName)];
  for (const c of cands) if (existsSync(c)) return c;
  console.error(`找不到 ${defName}，请传路径：node tests/test_console_board_column_headers.mjs <console.html> [v77 基线]`);
  process.exit(2);
}
const htmlPath = resolveHtml('console-697.html', process.argv[2]);
const basePath = resolveHtml('console-v77.html', process.argv[3]);
const html = readFileSync(htmlPath, 'utf-8');
const baseline = readFileSync(basePath, 'utf-8');
const styleOf = (h) => (h.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
const scriptOf = (h) => (h.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';
const results = [];
function test(name, fn) {
  let ok = false, detail = '';
  try { const r = fn(); ok = r === true; detail = typeof r === 'string' ? r : ''; }
  catch (e) { detail = '异常：' + e.message; }
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
const has = (re, s = html) => re.test(s);

// 断言函数抽出，供测试 8 在 v77 基线上复用。
function checkStaticHeaders(h) {
  const heads = [...h.matchAll(/<h3 class="board-column__title" id="h-[qcd]">([\s\S]*?)<\/h3>/g)];
  if (heads.length !== 3) return `列头 h3 不是 3 个，实为 ${heads.length}`;
  for (const [, inner] of heads) {
    if ((inner.match(/board-column__count/g) || []).length !== 1) return `列头计数 span 不是各 1 个：${inner}`;
  }
  const doneInner = (h.match(/id="h-d">([\s\S]*?)<\/h3>/) || [])[1] || '';
  if (!/board-column__note">最近 20<\/span>/.test(doneInner)) return '已完成列缺少独立的 note span（最近 20）';
  if (/已完成（最近 20）/.test(h)) return '静态 h-d 仍是“已完成（最近 20）”，备注未移出计数括号';
  if ((h.match(/board-column__note/g) || []).length < 2) return 'note 样式/结构出现次数不足（应 ≥2：静态 span + 样式规则）';
  return true;
}
function checkCountStyle(h) {
  const style = styleOf(h);
  const countRules = style.match(/\.board-column__count\{[^}]*\}/g) || [];
  if (countRules.length !== 1) return `.board-column__count 规则不是唯一，实为 ${countRules.length}`;
  if (!/\.board-column__count\{[^}]*color:var\(--accent\)/.test(style)) return '计数未用强调色 var(--accent)';
  if (!/\.board-column__count\{[^}]*font-weight:600/.test(style)) return '计数未加粗（font-weight:600）';
  if (/\.board-column__count\{[^}]*font-size:/.test(style)) return '计数另设了 font-size，应继承列头同一字号';
  if (!/\.board-column__title\{[^}]*font-size:13px/.test(style)) return '列头字号不是 13px';
  if ((h.match(/class="board-column__title"/g) || []).length !== 3) return '三列未共用 board-column__title';
  return true;
}
function checkBranches(h) {
  for (const id of ['h-q', 'h-c', 'h-d']) {
    if (new RegExp(`\\$\\('${id}'\\)\\.textContent`).test(h)) return `仍有直接赋值 ${id}.textContent，未走统一 helper`;
  }
  for (const id of ['h-q', 'h-c', 'h-d']) {
    const n = (h.match(new RegExp(`setBoardHeader\\('${id}',`, 'g')) || []).length;
    if (n !== 2) return `setBoardHeader('${id}') 应出现 2 次（两分支），实为 ${n}`;
  }
  return true;
}
function checkDoneCount(h) {
  const tpl = h.match(/function setBoardHeader[\s\S]*?\n\}/);
  if (!tpl) return '未找到 setBoardHeader';
  if (!/board-column__count">（' \+ count \+ '）/.test(tpl[0])) return '计数模板不是“（count）”纯数字格式';
  if (/最近 20/.test(tpl[0].replace(/esc\(note\)/, '')) && !/note \?/.test(tpl[0])) return '计数模板里混入了“最近 20”';
  const calls = [...h.matchAll(/setBoardHeader\('h-d', '已完成', ([^)]+)\)/g)];
  if (calls.length !== 2) return `h-d 调用不是 2 次，实为 ${calls.length}`;
  const withNote = calls.filter(([, args]) => /'最近 20'/.test(args));
  if (withNote.length !== 1) return `“最近 20”备注应只在 1 处调用（未筛选分支），实为 ${withNote.length}`;
  if (/已完成（\$\{[^}]*\}，最近 20）/.test(h)) return '仍有“已完成（N，最近 20）”旧格式';
  return true;
}

// 1. 三列静态列头结构一致
test('三列静态列头结构一致：各含 1 个计数 span，仅已完成列有独立 note', () => checkStaticHeaders(html));

// 2. 计数样式统一：同一规则、强调色、继承同一字号
test('计数样式统一：.board-column__count 唯一，强调色 + 加粗，不另设字号', () => checkCountStyle(html));

// 3. 两分支列头格式一致：均走同一 helper，各列头赋值 2 次
test('两分支列头格式一致：无直接 textContent 赋值，三列各走 helper 2 次', () => checkBranches(html));

// 4. 已完成计数括号内只有数字，“最近 20”只作备注
test('已完成计数括号内只有数字：“最近 20”只在未筛选分支作备注', () => checkDoneCount(html));

// 5. 其他页未动：与 v77 基线逐行 diff，改动行只含列头相关标记
test('其他页未动：与 v77 diff 的增删行只涉及看板列头', () => {
  const countLines = (h) => {
    const m = new Map();
    for (const l of h.split('\n')) m.set(l, (m.get(l) || 0) + 1);
    return m;
  };
  const base = countLines(baseline), next = countLines(html);
  const allowed = /board-column__|setBoardHeader|h-q|h-c|h-d|最近 ?20|列头/;
  const structural = /^\s*[{}]\s*$/; // helper 函数体独占的 { / } 行
  const changed = [];
  for (const [l, n] of base) { const d = n - (next.get(l) || 0); for (let i = 0; i < d; i++) changed.push(l); }
  for (const [l, n] of next) { const d = n - (base.get(l) || 0); for (let i = 0; i < d; i++) changed.push(l); }
  if (!changed.length) return '与基线无任何差异，未改动';
  const bad = changed.filter((l) => !allowed.test(l) && !structural.test(l));
  if (bad.length) return `改动行超出列头范围：${bad.slice(0, 3).join(' / ')}`;
  if (changed.length > 40) return `改动行数 ${changed.length}，超过 40 行上限`;
  return true;
});

// 6. 列头不增高、不溢出：标题无新增内外边距/行高，计数与备注均为行内元素
test('列头不增高不溢出：标题盒模型未动，计数/备注无块级与定宽', () => {
  const style = styleOf(html);
  const title = (style.match(/\.board-column__title\{[^}]*\}/) || [''])[0];
  if (!/font-size:13px;font-weight:500;color:var\(--text-2\);margin:0 0 10px/.test(title)) return '列头基础规则被改动';
  if (/\.board-column__count\{[^}]*(display:block|width:|font-size:)/.test(style)) return '计数 span 被改成块级/定宽/另设字号';
  if (/\.board-column__note\{[^}]*(display:block|width:|font-size:)/.test(style)) return '备注 span 被改成块级/定宽/另设字号';
  if (!/\.board-grid\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/.test(style)) return '三列网格规则被改动';
  return true;
});

// 7. 内联 JS 语法通过
test('内联 JS 语法通过（vm.Script 解析）', () => {
  const code = scriptOf(html);
  if (!code) return '未找到 <script>';
  new Script(code);
  return true;
});

// 8. v77 基线对照：同一套断言在基线上至少 4 项失败
test('v77 基线对照：测试 1–4 在基线上至少 4 项失败', () => {
  const checks = [checkStaticHeaders, checkCountStyle, checkBranches, checkDoneCount];
  const fails = checks.filter((fn) => fn(baseline) !== true).length;
  if (fails < 4) return `基线只失败 ${fails} 项，不足 4 项（断言可能未覆盖 v77 的不统一处）`;
  return true;
});

const passed = results.filter(r => r.ok).length;
console.log(`\n${passed}/${results.length} 通过 — ${htmlPath}（基线 ${basePath}）`);
if (passed !== results.length) {
  console.log('失败项：' + results.filter(r => !r.ok).map(r => r.name).join('；'));
  process.exit(1);
}
