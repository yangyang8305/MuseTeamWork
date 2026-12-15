// #898 文件版本指纹进预览弹层测试（#1650 补强候选，不直接合入）。
// 补强理由：previewInto 现行先调 recordRecent、指纹行用 fmtBytes/fmtNum，
// 原件桩缺失致崩溃（规格未变、依赖演进）；默认路径绑 console-v117 历史版，
// 改默认 console/console.html。新增负面边界见文末。
// 测真实交付代码：从 console.html 抽取指纹函数段（标记之间）与
// previewInto 本体，在桩 esc/jst/apiFetch/DOM 下运行；不连现网、不用令牌。
// 对基线跑：CONSOLE_HTML=<基线 console.html 路径> node 本文件
// （基线无指纹段，相关断言应失败）。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = process.env.CONSOLE_HTML || [path.join(here, '..', 'console', 'console.html'), path.join(here, '..', 'console.html')].find(p => fs.existsSync(p));
const html = fs.readFileSync(htmlPath, 'utf8');

const segMatch = html.match(/\/\* __PREVIEW_FP_898_START__ \*\/([\s\S]*?)\/\* __PREVIEW_FP_898_END__ \*\//);
const seg = segMatch ? segMatch[1] : '';
const fnMatch = html.match(/function previewInto\(box, relPath, name\)\{[\s\S]*?\n\}\nfunction preview\(/);
if (!fnMatch) { console.log('FAIL 抽取 previewInto'); process.exit(1); }
const previewSrc = fnMatch[0].replace(/\nfunction preview\($/, '');

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok - ' + name); }
  else { fail++; console.log('FAIL - ' + name); }
}
const tick = () => new Promise(r => setTimeout(r, 10));

// 每组场景新建上下文（指纹 Map 是页面内存，须隔离）
function makeCtx(apiFetch) {
  const ctx = {
    console,
    esc: s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
    jst: iso => { if (!iso) return '—'; return new Date(iso).toLocaleString('zh-CN', { timeZone: 'Asia/Tokyo', hour12: false }); },
    apiFetch,
    recordRecent: () => {},
    fmtBytes: n => String(n) + ' B',
    fmtNum: n => String(n),
  };
  vm.createContext(ctx);
  vm.runInContext(seg + '\n' + previewSrc + '\n;this.__api = { previewInto, parsePreviewEtag: typeof parsePreviewEtag === "function" ? parsePreviewEtag : null };', ctx);
  return ctx.__api;
}
function makeBox() {
  const box = { innerHTML: '' };
  box.querySelectorAll = () => {
    const els = [];
    const re = /<div class="text-dim" data-preview-fingerprint="([^"]*)">[\s\S]*?<\/div>/g;
    let m;
    while ((m = re.exec(box.innerHTML))) {
      const whole = m[0], p = m[1];
      els.push({
        dataset: { previewFingerprint: p },
        set outerHTML(v) { box.innerHTML = box.innerHTML.replace(whole, v); },
        get outerHTML() { return whole; },
      });
    }
    return els;
  };
  return box;
}
function resp({ ok = true, status = 200, etag = null, contentRange = null, text = '' } = {}) {
  return {
    ok, status,
    headers: { get: n => n.toLowerCase() === 'etag' ? etag : n.toLowerCase() === 'content-range' ? contentRange : null },
    body: { cancel: async () => {} },
    text: async () => text,
  };
}
const ETAG1 = '"1234-1765400000000"';
const ETAG2 = '"2345-1765403600000"';

// 1) ETag 解析 size/mtime + Content-Range 总长
{
  const api = makeCtx(async () => resp({}));
  const info = api.parsePreviewEtag ? api.parsePreviewEtag(ETAG1, 'bytes 0-0/1234') : null;
  check('ETag 解析 size/mtimeMs', !!info && info.size === 1234 && info.mtimeMs === 1765400000000 && info.etag === ETAG1);
  check('无 ETag 解析为 null', api.parsePreviewEtag ? api.parsePreviewEtag(null, null) === null : false);
}

// 2) 四类预览都含指纹行（图片/视频/下载走 Range 轻量请求，文本复用响应头）
for (const [kind, name, marker] of [
  ['图片', 'a.png', '<img'],
  ['视频', 'a.mp4', '<video'],
  ['下载链接', 'a.zip', '下载查看'],
]) {
  const calls = [];
  const api = makeCtx(async (url, opts) => { calls.push(opts); return resp({ status: 206, etag: ETAG1, contentRange: 'bytes 0-0/1234' }); });
  const box = makeBox();
  api.previewInto(box, 'dir/' + name, name);
  await tick();
  check(kind + '预览含指纹行(ETag/大小/修改时间)', box.innerHTML.includes('版本指纹') && box.innerHTML.includes('1234-1765400000000') && box.innerHTML.includes('1234 字节') && box.innerHTML.includes('修改时间'));
  check(kind + '预览原内容不阻断', box.innerHTML.includes(marker));
  check(kind + '取指纹用 Range bytes=0-0 轻量请求', calls.length === 1 && calls[0] && calls[0].headers && calls[0].headers.Range === 'bytes=0-0');
  check(kind + '首次预览不显示更新提示', !box.innerHTML.includes('文件已更新'));
}
{
  const calls = [];
  const api = makeCtx(async (url, opts) => { calls.push(opts); return resp({ etag: ETAG1, text: 'hello 文本' }); });
  const box = makeBox();
  api.previewInto(box, 'dir/a.txt', 'a.txt');
  await tick();
  check('文本预览含指纹行且正文显示', box.innerHTML.includes('版本指纹') && box.innerHTML.includes('1234-1765400000000') && box.innerHTML.includes('hello 文本'));
  check('文本取指纹不多发请求(仅一次 fetch 且无 Range)', calls.length === 1 && !(calls[0] && calls[0].headers && calls[0].headers.Range));
}

// 3) 指纹变化出提示、不变不出
{
  let etag = ETAG1;
  const api = makeCtx(async () => resp({ status: 206, etag, contentRange: 'bytes 0-0/1234' }));
  const box = makeBox();
  api.previewInto(box, 'dir/a.png', 'a.png'); await tick();
  check('变化场景首次无提示', !box.innerHTML.includes('文件已更新'));
  api.previewInto(box, 'dir/a.png', 'a.png'); await tick();
  check('指纹不变不显示提示', !box.innerHTML.includes('文件已更新'));
  etag = ETAG2;
  api.previewInto(box, 'dir/a.png', 'a.png'); await tick();
  check('指纹变化显示「文件已更新（指纹已变化）」', box.innerHTML.includes('文件已更新（指纹已变化）') && box.innerHTML.includes('2345-1765403600000'));
}

// 4) 取指纹失败显示未知且预览不阻断（图片 404 / 下载网络错 / 文本无 ETag）
{
  const api = makeCtx(async () => resp({ ok: false, status: 404 }));
  const box = makeBox();
  api.previewInto(box, 'dir/a.png', 'a.png'); await tick();
  check('图片取指纹 404 显示未知且 img 仍在', box.innerHTML.includes('版本指纹未知') && box.innerHTML.includes('<img'));
}
{
  const api = makeCtx(async () => { throw new Error('network'); });
  const box = makeBox();
  api.previewInto(box, 'dir/a.zip', 'a.zip'); await tick();
  check('下载取指纹网络错显示未知且链接仍在', box.innerHTML.includes('版本指纹未知') && box.innerHTML.includes('下载查看'));
}
{
  const api = makeCtx(async () => resp({ etag: null, text: '正文还在' }));
  const box = makeBox();
  api.previewInto(box, 'dir/a.md', 'a.md'); await tick();
  check('文本无 ETag 显示未知且正文仍在', box.innerHTML.includes('版本指纹未知') && box.innerHTML.includes('正文还在'));
}

// 5) 负面边界（#1650 新增，规格出题）
{
  const api = makeCtx(async () => resp({}));
  const p = api.parsePreviewEtag;
  check('弱 ETag W/ 前缀仍解析 size/mtime', !!p && p('W/"42-1000"', null).size === 42 && p('W/"42-1000"', null).mtimeMs === 1000);
  const bad = p ? p('"not-a-fingerprint"', null) : null;
  check('畸形 ETag 不伪造 size/mtime（均为 null、原文保留）', !!bad && bad.size === null && bad.mtimeMs === null && bad.etag === '"not-a-fingerprint"');
  check('空字符串 ETag 解析为 null', !!p && p('', null) === null);
  const cr = p ? p(ETAG1, 'bytes 0-0/9999') : null;
  check('Content-Range 总长覆盖 ETag size', !!cr && cr.size === 9999 && cr.mtimeMs === 1765400000000);
}
{
  const api = makeCtx(async () => resp({ status: 206, etag: ETAG1, contentRange: 'bytes 0-0/1234' }));
  const box = makeBox();
  api.previewInto(box, 'dir/<b>.PNG', '<b>.PNG'); await tick();
  check('大写扩展名按图片预览且文件名转义不注入', box.innerHTML.includes('<img') && !box.innerHTML.includes('<div class="text-dim"><b>') && box.innerHTML.includes('&lt;b&gt;.PNG'));
}
{
  const api = makeCtx(async () => resp({ status: 206, etag: ETAG1, contentRange: 'bytes 0-0/1234' }));
  const box = makeBox();
  api.previewInto(box, 'dir/noext', 'noext'); await tick();
  check('无扩展名走下载链接且含指纹行', box.innerHTML.includes('下载查看') && box.innerHTML.includes('版本指纹'));
}

console.log(`\n${pass} 通过 / ${fail} 失败（共 ${pass + fail} 项）console=${htmlPath}`);
process.exit(fail ? 1 : 0);
