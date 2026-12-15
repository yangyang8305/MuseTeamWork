// #1443 重写 test_console_theme_light_373.mjs（C 类 2）。
// 规格（#373 全站浅色主题，现行口径）：color-scheme 为
// light 且无 dark 声明；页面/卡片/外壳底色为浅色，
// 正文与次级文字在底色上可读；ok/warn/bad 状态一律
// 「同色浅底 + 深同色文字」，徽标/告警条/导航角标
// 成对使用；强调色底上的文字可读；图表线条在白底
// 可辨、在线点随 ok/bad 令牌。原测试绑
// console-v31.html 与 console-v30-baseline.html 历史
// 文件名、逐项精确色值、#fff 精确计数与逐行 diff
// 行数上限，且旧选择器/--*-text 别名现行已演进为
// .badge--*/--*-ink；本重写按级联取最终令牌，断言
// 亮度/对比度/色相不变量，不绑具体色值与选择器
// 历史。布局尺寸未搬运（见报告）。
// 设定值依据（主人 2026-12-15 令）：对比度门槛取
// WCAG 2.x AA——正文小字 4.5:1、非文本图形 3:1，
// 是可读性的行业下限而非拍脑子数；浅底 alpha 上限
// 与亮度下限的依据写在各用例旁。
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
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
  .map((m) => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
// 级联：同名令牌/同选择器同属性取最后一条（后覆写胜），
// 避免原测试取首条声明被后覆写蒙混。
const tokens = {};
for (const m of css.matchAll(/:root\s*\{([^}]*)\}/g))
  for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g))
    tokens[d[1]] = d[2].trim();
const rules = [];
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].trim().replace(/\s+/g, " ");
  if (sel) rules.push({ sel, body: m[2] });
}
function decl(sel, prop) {
  let val = null;
  for (const r of rules) {
    if (r.sel !== sel) continue;
    for (const d of r.body.matchAll(/([\w-]+)\s*:\s*([^;]+);?/g))
      if (d[1] === prop) val = d[2].trim();
  }
  return val;
}
function rgb(v) {
  const hex = /^#([0-9a-f]{6})$/i.exec(v || "");
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16));
  const rgba = /^rgba?\((\d+),(\d+),(\d+)(?:,([\d.]+))?\)$/.exec((v || "").replace(/\s/g, ""));
  if (rgba) return [+rgba[1], +rgba[2], +rgba[3], rgba[4] === undefined ? 1 : +rgba[4]];
  return null;
}
const tok = (name) => {
  assert.ok(tokens[name], `缺少令牌 ${name}`);
  const c = rgb(tokens[name]);
  assert.ok(c, `${name} 应为可解析色值，实际 ${tokens[name]}`);
  return c;
};
// WCAG 相对亮度与对比度（规格公式，非抄实现输出）。
function lum([r, g, b]) {
  const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
// 状态浅底叠在白色卡片上的实际底色（alpha 合成手算）。
const overWhite = ([r, g, b, a = 1]) => [r, g, b].map((x) => Math.round(a * x + (1 - a) * 255));

test("浅色方案：color-scheme light、无 dark、底色均为浅色", () => {
  assert.match(css, /color-scheme\s*:\s*light/);
  assert.doesNotMatch(css, /color-scheme\s*:\s*dark/);
  // 亮度下限 0.5 的依据：相对亮度 0.5 已是中灰偏亮，
  // 浅色主题底色须明显亮于中灰，深色底（如旧 #14141f，
  // 亮度约 0.008）会被此线挡住，又不绑具体色值。
  for (const name of ["--bg", "--surface-1", "--surface-2", "--shell"])
    assert.ok(lum(tok(name)) > 0.5, `${name} 应为浅色底`);
  // 外壳（顶栏/导航）不暗于页面底，层次靠更亮而非深色块。
  assert.ok(lum(tok("--shell")) >= lum(tok("--bg")));
});

test("文字可读：正文/次级文字对底色与卡片达 WCAG AA 4.5:1", () => {
  for (const fg of ["--text-1", "--text-2"])
    for (const bg of ["--bg", "--surface-1"])
      assert.ok(contrast(tok(fg), tok(bg)) >= 4.5,
        `${fg} 对 ${bg} 对比度应 ≥4.5（WCAG AA 正文）`);
  // 弱化层级只靠明暗次序：text-1 最深、text-3 最浅，
  // 且仍深于底色（不许弱化到与底色同色而消失）。
  assert.ok(lum(tok("--text-1")) < lum(tok("--text-2")));
  assert.ok(lum(tok("--text-2")) < lum(tok("--text-3")));
  assert.ok(lum(tok("--text-3")) < lum(tok("--bg")));
});

test("状态令牌：同色浅底加深同色文字，合成底上达 AA", () => {
  // 色相家族按主导通道判定（规格语义，非色值抄录）：
  // ok 绿通道最高、warn 红>绿>蓝（琥珀）、bad 红最高。
  const hue = { ok: ([r, g, b]) => g > r && g > b,
    warn: ([r, g, b]) => r > g && g > b,
    bad: ([r, g, b]) => r > g && r > b };
  for (const k of ["ok", "warn", "bad"]) {
    const base = tok(`--${k}`), bg = tok(`--${k}-bg`), ink = tok(`--${k}-ink`);
    assert.ok(hue[k](base) && hue[k](ink), `${k} 基色与文字应同色相`);
    // alpha 上限 0.2 的依据：状态底是白色卡片上的色调
    // 提示而非实心色块，alpha 超 0.2 合成底明显变深，
    // 深同色文字对比度随之跌破 AA（下条实测把关）。
    assert.ok((bg[3] ?? 1) <= 0.2, `--${k}-bg 应为浅色调底`);
    assert.ok(lum(ink) < lum(base), `--${k}-ink 应深于基色`);
    assert.ok(contrast(ink, overWhite(bg)) >= 4.5,
      `${k} 文字对合成浅底应 ≥4.5（WCAG AA）`);
  }
});

test("状态组件成对使用浅底与深同色文字，不配白字", () => {
  const pairs = [[".badge--ok", "ok"], [".badge--warn", "warn"],
    [".badge--bad", "bad"], [".alert-level--warning", "warn"],
    [".alert-level--critical", "bad"], [".nav-badge", "warn"]];
  for (const [sel, k] of pairs) {
    assert.equal(decl(sel, "background"), `var(--${k}-bg)`, `${sel} 底色`);
    assert.equal(decl(sel, "color"), `var(--${k}-ink)`, `${sel} 文字`);
  }
  // 负面：任何用状态浅底的规则不许配白字（浅底白字
  // 对比度必然不足，是深色主题残留的典型形态）。
  for (const r of rules)
    if (/background\s*:\s*var\(--(ok|warn|bad)-bg\)/.test(r.body))
      assert.doesNotMatch(r.body, /color\s*:\s*(#fff\b|#ffffff|white)/i,
        `${r.sel} 浅底不许白字`);
});

test("强调色与边框：强调底文字达 AA，边框可辨但从属", () => {
  assert.ok(contrast(tok("--accent-ink"), tok("--accent")) >= 4.5,
    "强调色底上文字应 ≥4.5（WCAG AA）");
  assert.ok(contrast(tok("--accent"), tok("--surface-1")) >= 4.5,
    "强调色作文字/链接在卡片上应 ≥4.5（WCAG AA）");
  // 边框对比度下限 1.2 的依据：分隔线是非文本图形，
  // 只需可辨（远低于正文 4.5），但与卡片同色即等于
  // 无边框；1.2 是「看得见又不抢眼」的下限。
  assert.ok(contrast(tok("--border"), tok("--surface-1")) >= 1.2);
  assert.ok(lum(tok("--border")) > lum(tok("--text-3")),
    "边框应浅于最弱文字，不与文字争层次");
});

test("旧深色清零且图表/在线点随浅色令牌走", () => {
  const noComment = html.replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  for (const old of ["#0c0c15", "#14141f", "#1c1c2a", "#262638",
    "#eceaf4", "#7c6cf0", "color-scheme:dark", "color-scheme: dark"])
    assert.ok(!noComment.includes(old), `旧深色值不应残留：${old}`);
  // 图表线条是非文本图形：对白底对比度 ≥3（WCAG
  // 非文本下限），浅到看不见的线条会被挡住。
  const chart = noComment.match(/CHART_COLORS = \{([^}]*)\}/);
  assert.ok(chart, "缺少 CHART_COLORS");
  const colors = [...chart[1].matchAll(/#[0-9a-f]{6}/gi)].map((m) => rgb(m[0]));
  assert.ok(colors.length >= 2, "图表至少两条可区分线色");
  for (const c of colors)
    assert.ok(contrast(c, [255, 255, 255]) >= 3, "图表线色对白底应 ≥3");
  assert.ok(noComment.includes("$('dot').style.background = 'var(--ok)'"));
  assert.ok(noComment.includes("$('dot').style.background = 'var(--bad)'"));
});
