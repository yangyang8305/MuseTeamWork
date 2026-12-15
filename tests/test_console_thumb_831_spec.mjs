// #1454 重写 thumb_831：规格——产出库列表图片优先用服务端给的缩略图地址
// （省流量），没有缩略图时回退原图；点开预览永远看原图；非图片不渲染 img；
// 路径含特殊字符须编码、名称须转义。期望值由规格手算，不照实现输出抄。
// 运行：node test_console_thumb_831_spec.mjs [console.html 路径]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };
function grab(re, label) { const m = html.match(re); if (!m) throw new Error('抽取失败 ' + label); return m[0]; }
const els = {};
const el = id => els[id] ??= { id, innerHTML: '', onclick: null, dataset: {},
  querySelector: () => null, querySelectorAll: () => [] };
const src = [
  'const document = { getElementById: __EL__ };',
  grab(/const \$ = [^\n]+\n/, '$'),
  grab(/const esc = [^\n]+\n/, 'esc'),
  'const fmtBytes = n => n + "B"; const jst = () => "";',
  'const emptyStateHtml = () => "<empty>"; const outputVideoBadge = () => "";',
  'const recordRecent = () => {}; const previewFingerprintPlaceholder = () => "";',
  'const fetchPreviewFingerprint = () => Promise.resolve(null);',
  'const updatePreviewFingerprint = () => {}; const apiFetch = () => Promise.reject(new Error("x"));',
  grab(/const OUTPUT_SHOW_STEP = \d+;/, 'STEP'),
  'let outputsList = null; let outputsShown = OUTPUT_SHOW_STEP;',
  grab(/function renderOutputs\(\)\{[\s\S]*?\n\}\n(?=async function loadOutputs)/, 'renderOutputs'),
  grab(/function previewInto\(box, relPath, name\)\{[\s\S]*?\n\}\n(?=function preview\()/, 'previewInto'),
  'function preview() {}',
].join('\n');
const api = new Function('__EL__', src +
  ';return { set(list){outputsList=list;outputsShown=OUTPUT_SHOW_STEP;}, renderOutputs, previewInto };')(el);
const imgSrcs = () => [...el('outputs').innerHTML.matchAll(/<img src="([^"]+)"/g)].map(m => m[1]);
const A = { kind: 'image', path: 'task-1/a b.png', name: 'a b.png', size: 1, thumb: '/api/ws/thumb?path=task-1%2Fa%20b.png' };
const B = { kind: 'image', path: 'task-1/b.png', name: 'b.png', size: 2 };
api.set([A, B]); api.renderOutputs();
check('有thumb用thumb、无thumb回退原图且路径编码',
  JSON.stringify(imgSrcs()) === JSON.stringify([A.thumb, '/api/ws/file?path=task-1%2Fb.png']), imgSrcs().join(','));
api.set([{ ...B, thumb: '' }]); api.renderOutputs();
check('thumb为空串视为没有、回退原图', imgSrcs()[0] === '/api/ws/file?path=task-1%2Fb.png', imgSrcs()[0]);
api.set([{ kind: 'file', path: 'x/readme.md', name: 'readme.md', size: 3 }]); api.renderOutputs();
check('非图片不渲染img', imgSrcs().length === 0 && el('outputs').innerHTML.includes('readme.md'));
api.set([]); api.renderOutputs();
check('空列表走空态不渲染img', imgSrcs().length === 0);
api.set([{ kind: 'image', path: 'x/<script>.png', name: '"><b>.png', size: 1 }]); api.renderOutputs();
check('名称转义不注入标记', !el('outputs').innerHTML.includes('"><b>') &&
  el('outputs').innerHTML.includes('&quot;&gt;&lt;b&gt;'));
const box = { innerHTML: '' };
api.previewInto(box, 'task-1/a b.png', 'a b.png');
check('预览永远原图且编码、不含thumb',
  box.innerHTML.includes('/api/ws/file?path=task-1%2Fa%20b.png') && !box.innerHTML.includes('thumb'), box.innerHTML);
console.log(`thumb_831_spec target=${target} pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
