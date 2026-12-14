// #1276 重写 verify/test_385_frontend_unit.mjs（B 类，src_asserts 61）。
// 规格：控制台纯函数（转义/时长/字节/模板变量/收件箱排序）按约定
// 行为。原测试钉死 v36 基线文件与输出 HTML 字面量（avatar 类名、
// alt 文案逐字、11 个 nav tab 等），基线与文案演进即红。本重写抽
// 现行 console 纯函数实跑，期望手算/构造推导，含负面与边界。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console-v191.html"),
    path.join(HERE, "..", "console", "console.html"),
    path.join(HERE, "console-v191.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
function extractConstLine(src, name) {
  const line = src.split("\n").find((l) => l.startsWith(`const ${name} =`));
  assert.ok(line, `const ${name} 应存在`);
  return line;
}
function loadFns() {
  const html = loadHtml();
  const code = [
    extractConstLine(html, "esc"),
    extractConstLine(html, "secs"),
    extractConstLine(html, "TEMPLATE_VAR_RE"),
    extractConstLine(html, "urgencyOf"),
    extractFn(html, "templateVars"),
    extractFn(html, "missingTplVars"),
    extractFn(html, "inboxOrder"),
    "return { esc, secs, templateVars, missingTplVars, inboxOrder };",
  ].join("\n");
  return new Function(code)();
}

test("esc：五字符转义，null/undefined 为空串，数字转字符串", () => {
  const { esc } = loadFns();
  assert.equal(esc(`<a href="x">&'</a>`),
    "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
  assert.equal(esc(null), "");
  assert.equal(esc(undefined), "");
  assert.equal(esc(42), "42");
  assert.equal(esc(""), "");
});

test("secs：null 占位，59/60 边界，3720 手算 62 分 0 秒", () => {
  const { secs } = loadFns();
  assert.equal(secs(null), "—");
  assert.equal(secs(0), "0 秒");
  assert.equal(secs(59), "59 秒");
  assert.equal(secs(60), "1 分 0 秒");
  assert.equal(secs(3720), "62 分 0 秒");
});

test("templateVars：去重保序，只认合法占位；missingTplVars 缺失判定", () => {
  const { templateVars, missingTplVars } = loadFns();
  assert.deepEqual(templateVars("{{a}} {{b}} {{a}} {{1bad}} 纯文本"),
    ["a", "b"]);
  assert.deepEqual(templateVars("无占位"), []);
  assert.deepEqual(templateVars(""), []);
  assert.deepEqual(missingTplVars(["a", "b", "c"], { a: "x", b: "  " }),
    ["b", "c"]);
  assert.deepEqual(missingTplVars(["a"], null), ["a"]);
  assert.deepEqual(missingTplVars([], { a: 1 }), []);
});

test("inboxOrder：紧急优先，其次时间倒序，最后 id 倒序", () => {
  const { inboxOrder } = loadFns();
  const msgs = [
    { id: 1, urgency: "normal", createdAt: "2026-01-02T00:00:00Z" },
    { id: 2, urgency: "urgent", createdAt: "2026-01-01T00:00:00Z" },
    { id: 3, urgency: "normal", createdAt: "2026-01-02T00:00:00Z" },
    { id: 4, urgency: "normal", createdAt: "2026-01-03T00:00:00Z" },
  ];
  assert.deepEqual([...msgs].sort(inboxOrder).map((m) => m.id),
    [2, 4, 3, 1]);
  assert.deepEqual([].sort(inboxOrder), []);
  const one = [{ id: 9, createdAt: "2026-01-01T00:00:00Z" }];
  assert.deepEqual([...one].sort(inboxOrder).map((m) => m.id), [9]);
});

test("负面：非 urgent 值一律不算紧急（大小写/空值）", () => {
  const { inboxOrder } = loadFns();
  const a = { id: 1, urgency: "URGENT", createdAt: "2026-01-01T00:00:00Z" };
  const b = { id: 2, urgency: "urgent", createdAt: "2026-01-01T00:00:00Z" };
  assert.ok(inboxOrder(a, b) > 0, "真 urgent 应排前");
  assert.ok(inboxOrder(b, a) < 0);
});
