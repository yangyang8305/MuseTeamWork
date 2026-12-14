// #1326 重写 tests/test_console_preview_fingerprint_898.mjs（B 类，src_asserts 19）。
// 规格（#898）：预览弹层显示版本指纹（ETag "<size>-<mtimeMs>"、
// 修改时间、大小）；图片/视频/下载用 Range bytes=0-0 轻量取头，
// 文本复用正文响应头不多发请求；同路径指纹变化提示「文件已更新」，
// 不变/首次不提示，不同路径互不干扰；取指纹失败显示未知且不阻断
// 预览。原测试缺省绑 console-v117.html 历史文件，且抽取漏
// recordRecent/fmtBytes/fmtNum 依赖，对 v191 ReferenceError exit 1。
// 本重写按函数抽取+桩依赖实跑，期望手算，不抄实现输出。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
const html = loadHtml();
function extractFn(src, name) {
  let start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  if (src.slice(Math.max(0, start - 6), start) === "async ") start -= 6;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
const esc = (s) => String(s ?? "").replace(/[&<>"]/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function makeApi(apiFetch) {
  const factory = new Function("esc", "jst", "fmtBytes", "fmtNum",
    "recordRecent", "apiFetch", [
      "const previewFingerprints = new Map();",
      ...["parsePreviewEtag", "previewFingerprintHtml",
        "previewFingerprintPlaceholder", "updatePreviewFingerprint",
        "fetchPreviewFingerprint", "previewInto"]
        .map((n) => extractFn(html, n)),
      "return { parsePreviewEtag, previewInto };",
    ].join("\n"));
  return factory(esc, (iso) => "T:" + iso, (n) => n + "B",
    (n) => String(n), () => {}, apiFetch);
}
function makeBox() {
  const box = { innerHTML: "" };
  box.querySelectorAll = () => {
    const els = [], re = /<div[^>]*data-preview-fingerprint="([^"]*)">[\s\S]*?<\/div>/g;
    let m;
    while ((m = re.exec(box.innerHTML))) {
      const whole = m[0], p = m[1];
      els.push({ dataset: { previewFingerprint: p },
        set outerHTML(v) { box.innerHTML = box.innerHTML.replace(whole, v); },
        get outerHTML() { return whole; } });
    }
    return els;
  };
  return box;
}
const resp = ({ ok = true, status = 200, etag = null, cr = null, text = "" } = {}) => ({
  ok, status,
  headers: { get: (n) => n.toLowerCase() === "etag" ? etag
    : n.toLowerCase() === "content-range" ? cr : null },
  body: { cancel: async () => {} }, text: async () => text,
});
const tick = () => new Promise((r) => setTimeout(r, 10));
// 手算：size=4321 字节，mtimeMs=1700000000000
const E1 = '"4321-1700000000000"', E2 = '"4322-1700000060000"';

test("ETag 解析：size/mtime、弱 ETag、Content-Range 总长优先、坏值", () => {
  const api = makeApi(async () => resp({}));
  assert.deepEqual(api.parsePreviewEtag(E1, null),
    { etag: E1, size: 4321, mtimeMs: 1700000000000 });
  assert.equal(api.parsePreviewEtag("W/" + E1, null).size, 4321);
  // Content-Range 总长与 ETag size 不一致时以总长为准（规格）
  assert.equal(api.parsePreviewEtag(E1, "bytes 0-0/9999").size, 9999);
  assert.equal(api.parsePreviewEtag(null, "bytes 0-0/9"), null);
  assert.equal(api.parsePreviewEtag("", null), null);
  const bad = api.parsePreviewEtag('"not-a-fingerprint"', null);
  assert.equal(bad.size, null); assert.equal(bad.mtimeMs, null);
});

test("图片/视频/下载：Range 轻量取指纹且预览不阻断", async () => {
  for (const [name, marker] of [["a.png", "<img"], ["a.mp4", "<video"],
      ["a.zip", "下载查看"]]) {
    const calls = [];
    const api = makeApi(async (url, opts) => {
      calls.push(opts);
      return resp({ status: 206, etag: E1, cr: "bytes 0-0/4321" });
    });
    const box = makeBox();
    api.previewInto(box, "dir/" + name, name); await tick();
    assert.ok(box.innerHTML.includes(marker), name + " 预览本体在");
    assert.ok(box.innerHTML.includes("4321-1700000000000"), name + " 指纹在");
    assert.ok(box.innerHTML.includes("4321 字节"), name + " 大小在");
    assert.ok(!box.innerHTML.includes("文件已更新"), name + " 首次无更新提示");
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.headers?.Range, "bytes=0-0");
  }
});

test("文本：复用正文响应头，只发一次请求且无 Range", async () => {
  const calls = [];
  const api = makeApi(async (url, opts) => {
    calls.push(opts); return resp({ etag: E1, text: "正文<样本>" });
  });
  const box = makeBox();
  api.previewInto(box, "dir/a.txt", "a.txt"); await tick();
  assert.ok(box.innerHTML.includes("4321-1700000000000"));
  assert.ok(box.innerHTML.includes("正文&lt;样本&gt;"), "正文转义显示");
  assert.equal(calls.length, 1);
  assert.ok(!calls[0]?.headers?.Range);
});

test("指纹变化才提示；不变不提示；不同路径互不干扰", async () => {
  let etag = E1;
  const api = makeApi(async () =>
    resp({ status: 206, etag, cr: "bytes 0-0/4321" }));
  const box = makeBox();
  api.previewInto(box, "dir/a.png", "a.png"); await tick();
  assert.ok(!box.innerHTML.includes("文件已更新"));
  api.previewInto(box, "dir/a.png", "a.png"); await tick();
  assert.ok(!box.innerHTML.includes("文件已更新"), "不变不提示");
  etag = E2;
  api.previewInto(box, "dir/b.png", "b.png"); await tick();
  assert.ok(!box.innerHTML.includes("文件已更新"), "新路径首次不提示");
  api.previewInto(box, "dir/a.png", "a.png"); await tick();
  assert.ok(box.innerHTML.includes("文件已更新"), "同路径变化提示");
  assert.ok(box.innerHTML.includes("4322-1700000060000"));
});

test("取指纹失败显示未知且不阻断预览（404/网络错/无 ETag）", async () => {
  let api = makeApi(async () => resp({ ok: false, status: 404 }));
  let box = makeBox();
  api.previewInto(box, "dir/a.png", "a.png"); await tick();
  assert.ok(box.innerHTML.includes("版本指纹未知") && box.innerHTML.includes("<img"));
  api = makeApi(async () => { throw new Error("network"); });
  box = makeBox();
  api.previewInto(box, "dir/a.zip", "a.zip"); await tick();
  assert.ok(box.innerHTML.includes("版本指纹未知") && box.innerHTML.includes("下载查看"));
  api = makeApi(async () => resp({ etag: null, text: "正文还在" }));
  box = makeBox();
  api.previewInto(box, "dir/a.md", "a.md"); await tick();
  assert.ok(box.innerHTML.includes("版本指纹未知") && box.innerHTML.includes("正文还在"));
});
