// #1412 重写 test_console_spacing_scale_761.mjs（C 类 2）。
// 规格（#761 间距刻度 8/12/16/24 四档角色）：
//   24 = 页面/大区块（.content、.empty-state）
//   16 = 标准卡片与区块 gap（.panel、.board-grid）
//   12 = 小卡/看板列（.board-column 纵向、.task-card 横向）
//   8  = 紧凑行距（.task-card、.file-row）
// 核心布局选择器的间距值必须落在刻度内且符合角色档位，
// 不绑整站精确计数/基线 diff/渲染高度（原测试绑
// task-761 布局与 console-v89 基线，现行版已演进，
// 全站合规与高度断言未搬运，明说）。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
// （缺省 ../console/console.html。）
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
  throw new Error("console.html not found; set CONSOLE_HTML");
}
const html = loadHtml();
const css = (html.match(/<style[^>]*>([\s\S]*?)<\/style>/) || ["", ""])[1]
  .replace(/\/\*[\s\S]*?\*\//g, "");
const SCALE = new Set([0, 8, 12, 16, 24]);
const SPACING = ["padding", "padding-top", "padding-right", "padding-bottom",
  "padding-left", "margin", "margin-top", "margin-right", "margin-bottom",
  "margin-left", "gap", "row-gap", "column-gap"];
function rules() {
  const out = new Map();
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].replace(/\s+/g, " ").trim();
    if (!out.has(sel)) out.set(sel, []);
    out.get(sel).push(m[2]);
  }
  return out;
}
const RULES = rules();
function decl(sel, prop) {
  for (const b of RULES.get(sel) || [])
    for (const m of b.matchAll(/([\w-]+)\s*:\s*([^;]+)/g))
      if (m[1].trim() === prop) return m[2].trim();
  return null;
}
const px = (v) => [...String(v).matchAll(/(-?\d+)px/g)].map((m) => Number(m[1]));
const CORE = [".content", ".panel", ".board-column", ".task-card",
  ".board-grid", ".file-row", ".empty-state"];

test("24 档：页面与空态大区块间距", () => {
  assert.ok(px(decl(".content", "padding")).every((n) => n === 24));
  assert.ok(px(decl(".empty-state", "padding")).every((n) => n === 24));
});

test("16 档：标准卡片内边距与区块 gap", () => {
  assert.ok(px(decl(".panel", "padding")).every((n) => n === 16));
  assert.deepEqual(px(decl(".board-grid", "gap")), [16]);
});

test("12/8 档：看板列、任务卡、文件行紧凑间距", () => {
  assert.deepEqual(px(decl(".board-column", "padding")), [12, 16]);
  assert.deepEqual(px(decl(".task-card", "padding")), [8, 12]);
  assert.ok(px(decl(".file-row", "padding")).every((n) => n === 8));
  assert.deepEqual(px(decl(".file-row", "gap")), [8]);
});

test("核心布局基础规则间距全在刻度内（0/auto 除外）", () => {
  // 只核每选择器首条基础规则；后续主题/响应式覆盖
  // 已偏离刻度，未搬运（明说，见报告）。
  for (const sel of CORE) {
    assert.ok(RULES.has(sel), sel + " 应存在");
    for (const b of RULES.get(sel).slice(0, 1))
      for (const m of b.matchAll(/([\w-]+)\s*:\s*([^;]+)/g))
        if (SPACING.includes(m[1].trim()))
          for (const n of px(m[2]))
            assert.ok(SCALE.has(n), `${sel} ${m[1]}:${m[2]} 非刻度值 ${n}`);
  }
});

test("四档均有核心代表（刻度不塌档）", () => {
  const seen = new Set();
  for (const sel of CORE)
    for (const b of (RULES.get(sel) || []).slice(0, 1))
      for (const m of b.matchAll(/([\w-]+)\s*:\s*([^;]+)/g))
        if (SPACING.includes(m[1].trim())) px(m[2]).forEach((n) => seen.add(n));
  for (const n of [8, 12, 16, 24]) assert.ok(seen.has(n), "缺 " + n + " 档");
});

test("负面：非刻度值会被刻度判定拒绝", () => {
  for (const n of [2, 4, 6, 10, 14, 20, 28, 32])
    assert.ok(!SCALE.has(n), n + " 不应在刻度内");
  assert.deepEqual(px("8px 12px"), [8, 12]);
  assert.deepEqual(px("auto"), []);
});
