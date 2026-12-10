// test_console_thumb_831.mjs — 产出库缩略图前端接线（任务 #831）。
// 不联网、不调服务端；用桩 DOM 直接调用从 console.html 抽取的真实 renderOutputs / previewInto。
// 运行：node --test tests/test_console_thumb_831.mjs
// 对基线复跑：THUMB_HTML=console-v103.html node --test tests/test_console_thumb_831.mjs
// （基线应至少 2 项失败：列表图片不用 thumb、diff 不只动这一行）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_FILE = process.env.THUMB_HTML
  ? path.resolve(process.env.THUMB_HTML)
  : path.join(HERE, "..", "console-v104.html");
const BASE_HTML = path.join(HERE, "..", "console-v103.html");
const html = fs.readFileSync(HTML_FILE, "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function grab(re, label) {
  const m = script.match(re);
  assert.ok(m, `抽取 ${label} 失败`);
  return m[0];
}

// 桩 DOM：renderOutputs 只用 $(id)、innerHTML、querySelector(All)、onclick。
function makeOutputs() {
  const els = {};
  const el = (id) => {
    if (!els[id]) {
      els[id] = {
        id, innerHTML: "", textContent: "", value: "",
        style: {}, dataset: {}, onclick: null,
        querySelector: () => null,
        querySelectorAll: () => [],
      };
    }
    return els[id];
  };
  const document = { getElementById: (id) => el(id) };
  const drawerCalls = [];
  const src = [
    `const document = ${"__DOC__"};`, // 占位，下面替换为真实桩对象
    grab(/const \$ = [^\n]+\n/, "$"),
    grab(/const esc = [^\n]+\n/, "esc"),
    grab(/const jst = [^\n]+\n/, "jst"),
    grab(/const OUTPUT_SHOW_STEP = \d+;/, "OUTPUT_SHOW_STEP"),
    grab(/let outputsList = null;/, "outputsList"),
    grab(/let outputsShown = OUTPUT_SHOW_STEP;/, "outputsShown"),
    grab(/function renderOutputs\(\)\{[\s\S]*?\n\}\n(?=async function loadOutputs)/, "renderOutputs"),
    grab(/function previewInto\(box, relPath, name\)\{[\s\S]*?\n\}\n(?=function preview\()/,
      "previewInto"),
    grab(/function preview\(relPath, name\)\{[\s\S]*?\n\}/, "preview"),
  ].join("\n");
  // openDrawer 与 document 桩：preview() 会调用 openDrawer(name, html)。
  const prelude = [
    "const document = __DOC__;",
    "function openDrawer(title, h) { __DRAWER__.push({ title, html: h }); }",
  ].join("\n");
  const api = eval(
    `(function(__DOC__, __DRAWER__){\n${prelude}\n${src
      .split("\n")
      .slice(1)
      .join("\n")}\n;return {\n` +
      `  setOutputs(list) { outputsList = list; outputsShown = OUTPUT_SHOW_STEP; },\n` +
      `  renderOutputs,\n` +
      `  previewInto,\n` +
      `  preview,\n` +
      `  box: () => document.getElementById("outputs"),\n` +
      `  drawerBody: () => document.getElementById("drawer-body"),\n` +
      `};\n})`
  )(document, drawerCalls);
  // 渲染后把卡片 onclick 绑到桩卡片上，供点击放大测试使用。
  const bindCards = () => {
    const boxHtml = api.box().innerHTML;
    const cards = [...boxHtml.matchAll(/data-file="([^"]+)" data-name="([^"]+)"/g)]
      .map((m) => {
        const card = {
          dataset: { file: m[1], name: m[2] },
          onclick: null,
          querySelector: () => null,
        };
        return card;
      });
    api.box().querySelectorAll = (sel) =>
      sel === ".output-card" ? cards : [];
    return cards;
  };
  const imgSrcs = () =>
    [...api.box().innerHTML.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]);
  return { ...api, els, drawerCalls, bindCards, imgSrcs };
}

const IMG_A = {
  kind: "image", path: "task-1/a.png", name: "a.png",
  size: 1234, mtime: "2026-12-10T06:00:00Z",
  thumb: "/api/ws/thumb?path=task-1%2Fa.png",
};
const IMG_B = {
  kind: "image", path: "task-1/b.png", name: "b.png",
  size: 2345, mtime: "2026-12-10T06:00:00Z",
};

test("内联 JS 抽出：node --check 通过", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "thumb-831-"));
  try {
    const f = path.join(tmp, "console-inline.js");
    fs.writeFileSync(f, script);
    execFileSync(process.execPath, ["--check", f], { encoding: "utf8" });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("列表图片用 thumb：有 thumb 的图片项 img src 走 thumb", () => {
  const t = makeOutputs();
  t.setOutputs([IMG_A]);
  t.renderOutputs();
  assert.deepEqual(t.imgSrcs(), [IMG_A.thumb]);
});

test("无 thumb 时回退原图：无 thumb 字段的图片项 img src 走 /api/ws/file", () => {
  const t = makeOutputs();
  t.setOutputs([IMG_B]);
  t.renderOutputs();
  assert.deepEqual(t.imgSrcs(), [
    "/api/ws/file?path=" + encodeURIComponent(IMG_B.path),
  ]);
});

test("混合列表：有 thumb 用 thumb、无 thumb 回退原图", () => {
  const t = makeOutputs();
  t.setOutputs([IMG_A, IMG_B]);
  t.renderOutputs();
  assert.deepEqual(t.imgSrcs(), [
    IMG_A.thumb,
    "/api/ws/file?path=" + encodeURIComponent(IMG_B.path),
  ]);
});

test("放大仍走原图：点开卡片 preview() 后放大图走 /api/ws/file，不含 thumb", () => {
  const t = makeOutputs();
  t.setOutputs([IMG_A]);
  t.renderOutputs();
  const cards = t.bindCards();
  // 重新渲染一次以绑定 onclick（renderOutputs 内调用 querySelectorAll）。
  t.renderOutputs();
  assert.equal(cards.length, 1);
  assert.equal(typeof cards[0].onclick, "function");
  cards[0].onclick();
  const bodyHtml = t.drawerBody().innerHTML;
  assert.match(bodyHtml, /\/api\/ws\/file\?path=task-1%2Fa\.png/);
  assert.doesNotMatch(bodyHtml, /thumb/);
});

test("diff 只动这一行：与 v103 基线相比仅 1 行不同，且改动为 f.thumb || url", () => {
  const base = fs.readFileSync(BASE_HTML, "utf8");
  const baseLines = base.split("\n");
  const newLines = html.split("\n");
  assert.equal(newLines.length, baseLines.length, "行数应与基线一致");
  const changed = baseLines
    .map((l, i) => (l === newLines[i] ? -1 : i))
    .filter((i) => i >= 0);
  assert.deepEqual(changed, [2820], "应只改第 2821 行（0 起 2820）");
  assert.match(newLines[2820], /f\.thumb \|\| url/);
  assert.match(newLines[2820], /<img src="\$\{f\.thumb \|\| url\}"/);
  // preview() 不动：放大仍走 /api/ws/file。
  assert.match(script, /function previewInto\(box, relPath, name\)\{[\s\S]*?\/api\/ws\/file\?path=/);
});
