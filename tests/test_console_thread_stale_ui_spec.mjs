// #1326 重写 tests/test_console_thread_stale_ui.mjs（B 类，src_asserts 19）。
// 规格（#747）：频道串停滞标记只以服务端 stale===true 为准，前端
// 不自判；显示静默整小时数（向下取整），时间非法只显「停滞」，
// 无 lastActivityAt 用 lastAt 回退，未来时间记 0 小时；列表渲染
// stale 串挂标记、非 stale 不挂、标题转义、空列表有空态文案。
// 原测试绑 v86 基线做 style 块逐字对照、源码级断言调用点，且抽取
// 漏 alertSecretPath 依赖，对 v191 1 红 10 过 1 跳。本重写只测
// 停滞规格本身（告警行属另一功能，不在此件搬运）。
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
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
const esc = (s) => String(s ?? "").replace(/[&<>"]/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function makeApi() {
  let boxHtml = "";
  const box = { set innerHTML(v) { boxHtml = v; },
    get innerHTML() { return boxHtml; }, querySelectorAll: () => [] };
  const factory = new Function("$", "esc", "jst", [
    extractFn(html, "staleHoursSince"),
    extractFn(html, "staleThreadMark"),
    extractFn(html, "renderChannelThreads"),
    "let chThreads = []; let chThreadId = null;",
    "return { staleHoursSince, staleThreadMark, renderChannelThreads,",
    "  setThreads(t) { chThreads = t; } };",
  ].join("\n"));
  const api = factory(() => box, esc, (iso) => "T:" + iso);
  api.boxHtml = () => boxHtml;
  return api;
}
// 固定 now 手算：26.9 小时前 → 整小时 26（向下取整）
const NOW = Date.parse("2027-02-01T00:00:00.000Z");
const agoH = (h) => new Date(NOW - h * 3600000).toISOString();

test("静默时长：向下取整、恰整小时、未来记 0、非法为 null", () => {
  const api = makeApi();
  assert.equal(api.staleHoursSince(agoH(26.9), NOW), 26);
  assert.equal(api.staleHoursSince(agoH(1), NOW), 1);
  assert.equal(api.staleHoursSince(agoH(0.5), NOW), 0);
  assert.equal(api.staleHoursSince(agoH(-3), NOW), 0);
  assert.equal(api.staleHoursSince("not-a-date", NOW), null);
  assert.equal(api.staleHoursSince(null, NOW), null);
  assert.equal(api.staleHoursSince("", NOW), null);
});

test("标记只认 stale===true，前端不按时间自判", () => {
  const api = makeApi();
  assert.match(api.staleThreadMark(
    { stale: true, lastActivityAt: agoH(26) }, NOW), /停滞 26 小时/);
  assert.equal(api.staleThreadMark(
    { stale: false, lastActivityAt: agoH(100) }, NOW), "");
  assert.equal(api.staleThreadMark({ lastActivityAt: agoH(100) }, NOW), "");
  assert.equal(api.staleThreadMark({ stale: "true", lastActivityAt: agoH(9) }, NOW), "");
  assert.equal(api.staleThreadMark(null, NOW), "");
  assert.equal(api.staleThreadMark(undefined, NOW), "");
});

test("时间非法只显停滞；lastAt 回退；lastActivityAt 优先", () => {
  const api = makeApi();
  const bad = api.staleThreadMark({ stale: true, lastActivityAt: "x" }, NOW);
  assert.match(bad, /停滞/); assert.doesNotMatch(bad, /小时/);
  assert.match(api.staleThreadMark({ stale: true, lastAt: agoH(30) }, NOW),
    /停滞 30 小时/);
  assert.match(api.staleThreadMark(
    { stale: true, lastActivityAt: agoH(5), lastAt: agoH(30) }, NOW),
    /停滞 5 小时/);
  // 标记为行内元素，不引入块级标签撑高列表（规格：不回归高度）
  assert.doesNotMatch(bad, /<div|<p|<br/);
});

test("列表渲染：stale 挂标记、非 stale 不挂、标题转义、空态", () => {
  const api = makeApi();
  const realAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
  api.setThreads([
    { thread: 11, title: "旧串<script>", stale: true,
      lastActivityAt: realAgo(26), firstAt: realAgo(50),
      lastAt: realAgo(26), count: 3 },
    { thread: 12, title: "新串", stale: false,
      lastActivityAt: realAgo(1), firstAt: realAgo(2),
      lastAt: realAgo(1), count: 2 },
  ]);
  api.renderChannelThreads();
  const out = api.boxHtml();
  assert.match(out, /#11[\s\S]*停滞 2[56] 小时/);
  assert.ok(out.includes("旧串&lt;script&gt;"), "标题转义");
  assert.doesNotMatch(out.split("#12")[1] || "", /停滞/);
  api.setThreads([]);
  api.renderChannelThreads();
  assert.ok(api.boxHtml().length > 0, "空列表有空态文案");
  assert.doesNotMatch(api.boxHtml(), /停滞/);
});
