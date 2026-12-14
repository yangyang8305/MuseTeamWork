// #1282 重写 tests/test_console_button_states_858.mjs（B 类，src_asserts 33）。
// 规格（#858 按钮三态）：默认可点、悬停可见但禁用不触发悬停、禁用
// 降不透明度且不可点光标、语义变体（primary/danger/ok）悬停保持
// 语义色不被通用强调色覆盖、键盘焦点环可见、过渡只动颜色/不透明度
// 不动尺寸、small 变体比默认更小。原测试逐字断言 padding/字号/
// opacity:.5/outline:2px 等声明文本与 v110 基线尺寸，级联演进
// （v191 后置 .btn 规则改 padding/底色）即红，是变更探测器。
// 本重写语义解析 CSS（同选择器级联合并、逗号选择器拆分），只断言
// 规格关系与数值区间，并用合成坏样本验检查器不假绿。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html"),
    path.join(HERE, "..", "console-v191.html"),
    path.join(HERE, "console-v191.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
// selector（逗号拆分后单个）-> {prop: value}，后声明覆盖先声明。
export function parseRules(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = new Map();
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decls = {};
    for (const d of m[2].split(";")) {
      const i = d.indexOf(":");
      if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
    for (const raw of m[1].split(",")) {
      const sel = raw.trim().replace(/\s+/g, " ");
      if (!sel || sel.startsWith("@")) continue;
      rules.set(sel, { ...(rules.get(sel) || {}), ...decls });
    }
  }
  return rules;
}
const GUARD = ":not(:disabled):not([disabled]):hover";
const px = (v) => { const m = /^(-?[\d.]+)px/.exec(v || ""); return m ? Number(m[1]) : null; };
const padBox = (v) => (v || "").split(/\s+/).map(px);

// 规格检查器：返回违规清单（空 = 合规）。
export function buttonViolations(rules) {
  const bad = [];
  const get = (s) => rules.get(s);
  const btn = get(".btn");
  if (!btn) return ["缺 .btn 默认态规则"];
  if (btn.cursor !== "pointer") bad.push("默认态应 cursor:pointer");
  if (!btn.background && !btn["background-color"]) bad.push("默认态应有底色");
  if (!btn.border && !btn["border-color"]) bad.push("默认态应有边框");
  // 过渡只动颜色/不透明度，不动尺寸（防布局抖动）。
  const tr = btn.transition || "";
  if (/\b(width|height|padding|margin|font-size)\b/.test(tr))
    bad.push("过渡不得含尺寸属性: " + tr);
  // 悬停：存在、带禁用守卫、且与默认态有可见差异。
  const hover = get(".btn" + GUARD);
  if (!hover) bad.push("缺带禁用守卫的 .btn 悬停规则");
  else if (!["background", "background-color", "color", "border-color",
    "opacity", "text-decoration"].some((p) => hover[p] && hover[p] !== btn[p]))
    bad.push("悬停态与默认态无可见差异");
  // 任何按钮类悬停规则都必须带守卫（禁用不高亮的结构保证）。
  for (const sel of rules.keys())
    if (/(^|[\s>+~])\.(btn|link-button)(--[a-z]+)?:hover/.test(sel) ||
        (/^\.(btn|link-button)/.test(sel) && sel.includes(":hover") &&
         !sel.includes(":not(:disabled)") && !sel.includes(":not([disabled])")))
      bad.push("未守卫悬停规则: " + sel);
  // 语义变体悬停保持语义令牌，不被通用 accent 覆盖。
  const variant = (name, token) => {
    const h = get(`.btn--${name}` + GUARD);
    if (!h) { bad.push(`缺 .btn--${name} 守卫悬停规则`); return; }
    const vals = Object.values(h).join(" ");
    if (!vals.includes(token)) bad.push(`.btn--${name} 悬停应含 ${token}`);
    if (name !== "primary" && vals.includes("var(--accent)"))
      bad.push(`.btn--${name} 悬停被通用 accent 覆盖`);
  };
  variant("primary", "var(--accent)");
  variant("danger", "var(--bad");
  variant("ok", "var(--ok");
  const primary = get(".btn--primary") || {};
  if (!(primary.background || "").includes("var(--accent)"))
    bad.push("primary 默认应 accent 底");
  // 禁用态：两种禁用写法同口径，半透明区间 (0,1)，光标不可点。
  for (const base of [".btn", ".link-button"])
    for (const dis of [":disabled", "[disabled]"]) {
      const d = get(base + dis);
      if (!d) { bad.push(`缺 ${base}${dis} 禁用规则`); continue; }
      const op = Number(d.opacity);
      if (!(op > 0 && op < 1)) bad.push(`${base}${dis} opacity 应在 (0,1): ${d.opacity}`);
      if (d.cursor !== "not-allowed") bad.push(`${base}${dis} 应 cursor:not-allowed`);
    }
  // 键盘焦点环：描边存在且宽度为正。
  const focus = get(".btn:focus-visible");
  if (!focus || !focus.outline || focus.outline === "none" ||
      !(px(focus.outline) > 0))
    bad.push(".btn:focus-visible 应有正宽度描边");
  // small 变体：内边距两轴都小于默认（关系断言，不钉像素值）。
  const small = get(".btn--small");
  if (!small) bad.push("缺 .btn--small 规则");
  else {
    const [sv, sh] = padBox(small.padding), [bv, bh] = padBox(btn.padding);
    if (!(sv < bv && sh < bh))
      bad.push(`small 内边距应小于默认: ${small.padding} vs ${btn.padding}`);
  }
  return bad;
}

function cssOf(html) {
  return [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
    .map((m) => m[1]).join("\n");
}

test("现行 console：按钮三态满足规格关系", () => {
  const rules = parseRules(cssOf(loadHtml()));
  assert.deepEqual(buttonViolations(rules), []);
});

test("负面合成：未守卫悬停/禁用不透明/悬停无差异逐项被检出", () => {
  const good = `
    .btn{background:var(--surface-2);border:1px solid var(--border);
      cursor:pointer;padding:6px 14px;transition:color .15s ease}
    .btn${GUARD}{background:var(--border);color:var(--accent)}
    .btn--primary{background:var(--accent);color:var(--accent-ink)}
    .btn--primary${GUARD}{background:var(--accent);color:var(--accent-ink)}
    .btn--danger${GUARD}{background:var(--bad-bg);color:var(--bad-ink)}
    .btn--ok${GUARD}{background:var(--ok-bg);color:var(--ok-ink)}
    .btn--small{padding:3px 10px}
    .btn:disabled,.btn[disabled]{opacity:.5;cursor:not-allowed}
    .link-button:disabled,.link-button[disabled]{opacity:.5;cursor:not-allowed}
    .btn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}`;
  assert.deepEqual(buttonViolations(parseRules(good)), [], "合成合规样本应绿");
  const unguarded = good + "\n.btn:hover{background:var(--border)}";
  assert.ok(buttonViolations(parseRules(unguarded))
    .some((v) => v.includes("未守卫")), "裸 :hover 应被检出");
  const opaque = good.replace("opacity:.5;cursor:not-allowed}\n    .link-button",
    "opacity:1;cursor:not-allowed}\n    .link-button");
  assert.ok(buttonViolations(parseRules(opaque))
    .some((v) => v.includes("opacity")), "禁用 opacity=1 应被检出");
  const flat = good.replace(`.btn${GUARD}{background:var(--border);color:var(--accent)}`,
    `.btn${GUARD}{background:var(--surface-2)}`);
  assert.ok(buttonViolations(parseRules(flat))
    .some((v) => v.includes("无可见差异")), "悬停与默认同底色应被检出");
  const dangerAccent = good.replace("background:var(--bad-bg)",
    "background:var(--accent)");
  assert.ok(buttonViolations(parseRules(dangerAccent)).length > 0,
    "danger 悬停改 accent 应被检出");
});

test("边界：空 CSS 与残缺规则不假绿", () => {
  assert.ok(buttonViolations(parseRules("")).length > 0, "空 CSS 应报违规");
  assert.ok(buttonViolations(parseRules(".btn{cursor:pointer}")).length > 0);
});
