// test_console_ui.mjs — console UI 子模块合并候选（任务 #1805 纠正版，只出候选未合入）。
// 总管消息 #2385 点名：console_theme / console_spacing / console_scrollbar 三模块合并。
// 来源（原文件名作节名，断言/check/test 名原文保留，describe 闭包隔离）：
//   tests/test_console_theme_light_373.mjs（10850B sha256 78095bb0db58d1da90e5b097d1f621e068f7bcc1f5c10ca26560593e048f8337）
//   tests/test_console_spacing_scale_761.mjs（18817B sha256 9b916ee8730d23a2f451a7c8c578a11e6ca4a4269a4b4e83de4d1a9a7ce345cf）
//   tests/test_console_scrollbar_870.mjs（5470B sha256 7857e33a960e6616c26739fb302e2a3fceab5d7fca01cd6a1acfac4bebc288cd）
// 单体组：theme 框架节、spacing/scrollbar 脚本节（包裹单 test，process.exit 改 assert 明注）；
// scrollbar 节原 argv 路径在 node --test 下不可用，改 CONSOLE_HTML env/缺省 ../console-v114.html。
// 运行：node --test tests/test_console_ui.mjs
import test, { describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs, { readFileSync } from "node:fs";
import http from "node:http";
import path, { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

describe("单体组", () => {

describe("test_console_theme_light_373.mjs", () => {
// test_console_theme_light_373.mjs — 桩测试（任务 #373，全站改浅色主题）。
// 对 console-v31.html 做纯字符串样式断言，不联网、不起服务、不碰现网文件。
// 规范：docs/ui-design.md 第二节令牌表（中转共享区，5959 字节，
// sha256 98c8fdb7c0fec0bf776ca5be5395df21183c7cc9398702cc32a70988bff63575）。
// 1）:root 令牌逐项等于新规范值（浅色「雾蓝灰」B）；旧变量名保留为同值别名。
// 2）状态色一律浅色调底加深同色文字：告警条、徽标、pill、评审按钮、KPI 数字；
//    用量页突增警告条（.alert.warning）为 warn 浅底 rgba(168,127,53,.13)。
// 3）外壳（顶栏、左侧导航）底 #fcfdfe；硬编码深色值清零，全走令牌。
// 4）图表线条与进度条颜色随令牌走。
// 5）只换颜色：行数与布局结构不变（与 v30 基线逐行 diff 只有颜色行）。
// 运行：node --test tests/test_console_theme_light_373.mjs

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML = fs.readFileSync(path.join(HERE, "..", "console-v31.html"), "utf8");
const BASE = fs.readFileSync(path.join(HERE, "..", "console-v30-baseline.html"), "utf8");

const style = HTML.match(/<style>([\s\S]*?)<\/style>/)[1];
const root = style.match(/:root\s*\{([^}]*)\}/)[1];
const noComment = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "");
const rule = (sel) => {
  const m = style.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}", "s"));
  assert.ok(m, `缺少样式规则 ${sel}`);
  return m[1];
};
const token = (name) => {
  const m = root.match(new RegExp("--" + name + "\\s*:\\s*([^;]+);"));
  assert.ok(m, `:root 缺少 --${name}`);
  return m[1].trim();
};

// ---- 1) :root 令牌值与新规范第二节一致 ----
test("#373 :root 令牌逐项等于新规范值（浅色雾蓝灰）", () => {
  const expected = {
    "bg": "#f3f5f7", "surface-1": "#ffffff", "surface-2": "#eef1f5",
    "surface-3": "#ffffff", "border": "#dbe1e9",
    "text-1": "#242b34", "text-2": "#5f6d7e", "text-3": "#8b96a5",
    "accent": "#3f6188", "ok": "#3e7a5f", "ok-bg": "rgba(62,122,95,.12)",
    "ok-text": "#2f6b4f", "warn": "#a87f35", "warn-bg": "rgba(168,127,53,.13)",
    "warn-text": "#8a6420", "bad": "#ac4b3e", "bad-bg": "rgba(172,75,62,.11)",
    "bad-text": "#9c4234", "shell": "#fcfdfe",
  };
  for (const [k, v] of Object.entries(expected)) assert.equal(token(k), v, `--${k} 应为 ${v}`);
  assert.ok(/color-scheme\s*:\s*light/.test(root), ":root 应写 color-scheme:light");
  assert.ok(/--maxw\s*:\s*1560px/.test(root), "--maxw 仍为 1560px（规范第三节，不动）");
  assert.ok(!/color-scheme\s*:\s*dark/.test(noComment(HTML)), "全站不应再有 color-scheme:dark");
});

test("#373 旧变量名保留为同值别名", () => {
  const alias = {
    "panel": "#ffffff", "panel2": "#eef1f5", "line": "#dbe1e9",
    "text": "#242b34", "muted": "#5f6d7e", "violet": "#3f6188",
    "green": "#3e7a5f", "amber": "#a87f35", "red": "#ac4b3e",
  };
  for (const [k, v] of Object.entries(alias)) assert.equal(token(k), v, `--${k} 别名应为 ${v}`);
});

// ---- 2) 状态色：浅色调底 + 深同色文字 ----
test("#373 用量突增警告条为 warn 浅底加深同色文字", () => {
  const w = rule(".alert.warning");
  assert.ok(/background\s*:\s*var\(--warn-bg\)/.test(w), ".alert.warning 背景应为 var(--warn-bg)");
  assert.ok(/border\s*:\s*1px solid rgba\(168,127,53,.35\)/.test(w), ".alert.warning 边框应为 warn 色弱化");
  assert.ok(/\.alert\.warning \.lvl\s*\{\s*color\s*:\s*var\(--warn-text\)/.test(style), "警告标题应为 warn 深同色文字");
  assert.ok(/\.alert\.critical \.lvl\s*\{\s*color\s*:\s*var\(--bad-text\)/.test(style), "严重标题应为 bad 深同色文字");
  const c = rule(".alert.critical");
  assert.ok(/background\s*:\s*var\(--bad-bg\)/.test(c), ".alert.critical 背景应为 var(--bad-bg)");
  assert.ok(/border\s*:\s*1px solid rgba\(172,75,62,.35\)/.test(c), ".alert.critical 边框应为 bad 色弱化");
  const spikeFn = HTML.match(/function usageSpikeHtml\([\s\S]*?\n\}/);
  assert.ok(spikeFn, "缺少 usageSpikeHtml 函数");
  assert.ok(spikeFn[0].includes("alert warning"), "用量突增渲染应走 .alert.warning（即 warn 浅底条）");
});

test("#373 徽标与 pill 一律浅底加深同色文字", () => {
  const bdg = rule(".tab .bdg");
  assert.ok(/background\s*:\s*var\(--warn-bg\)/.test(bdg), "导航角标背景应为 warn 浅底");
  assert.ok(/color\s*:\s*var\(--warn-text\)/.test(bdg), "导航角标文字应为 warn 深同色");
  const pill = style.match(/\.pill\.green\s*\{([^}]*)\} \.pill\.amber\s*\{([^}]*)\} \.pill\.red\s*\{([^}]*)\}/);
  assert.ok(pill, "缺少三色 pill 规则");
  assert.ok(/background\s*:\s*var\(--ok-bg\)/.test(pill[1]) && /color\s*:\s*var\(--ok-text\)/.test(pill[1]), "pill.green 应为 ok 浅底加深同色");
  assert.ok(/background\s*:\s*var\(--warn-bg\)/.test(pill[2]) && /color\s*:\s*var\(--warn-text\)/.test(pill[2]), "pill.amber 应为 warn 浅底加深同色");
  assert.ok(/background\s*:\s*var\(--bad-bg\)/.test(pill[3]) && /color\s*:\s*var\(--bad-text\)/.test(pill[3]), "pill.red 应为 bad 浅底加深同色");
  const urg = rule(".badge-urgent");
  assert.ok(/background\s*:\s*var\(--bad-bg\)/.test(urg) && /color\s*:\s*var\(--bad-text\)/.test(urg), "紧急徽标应为 bad 浅底加深同色");
  assert.ok(/background\s*:\s*var\(--ok-bg\)/.test(rule(".rbtn.ok")) && /color\s*:\s*var\(--ok-text\)/.test(rule(".rbtn.ok")), "过审按钮应为 ok 浅底加深同色");
  assert.ok(/background\s*:\s*var\(--bad-bg\)/.test(rule(".rbtn.no")) && /color\s*:\s*var\(--bad-text\)/.test(rule(".rbtn.no")), "驳回按钮应为 bad 浅底加深同色");
  assert.ok(/\.ev\.urgent\s*\{[^}]*background\s*:\s*var\(--bad-bg\)/.test(style), "紧急消息行应为 bad 浅底");
});

test("#373 KPI 数字与报错文字用深同色", () => {
  assert.ok(/\.kpi\.warn \.num\s*\{\s*color\s*:\s*var\(--warn-text\)/.test(style), "KPI warn 数字应走 warn-text");
  assert.ok(/\.kpi\.bad \.num\s*\{\s*color\s*:\s*var\(--bad-text\)/.test(style), "KPI bad 数字应走 bad-text");
  assert.ok(/\.kpi\.good \.num\s*\{\s*color\s*:\s*var\(--ok-text\)/.test(style), "KPI good 数字应走 ok-text");
  for (const sel of ["#ws-upload-msg.err", ".report-msg.err", ".ar-msg.err"]) {
    assert.ok(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{[^}]*color\\s*:\\s*var\\(--bad-text\\)").test(style),
      `${sel} 应为 bad-text 色文字`);
  }
});

// ---- 3) 外壳与硬编码深色清零 ----
test("#373 外壳顶栏与导航底为 #fcfdfe", () => {
  const header = rule("header");
  assert.ok(/background\s*:\s*var\(--shell\)/.test(header), "顶栏背景应为 var(--shell)");
  const nav = rule("nav.tabs");
  assert.ok(/background\s*:\s*var\(--shell\)/.test(nav), "导航栏背景应为 var(--shell)");
  assert.ok(/--shell\s*:\s*#fcfdfe/.test(root), "--shell 应为 #fcfdfe（规范第二节）");
});

test("#373 旧深色值全站清零（去注释后）", () => {
  const old = ["#0c0c15", "#14141f", "#1c1c2a", "#262638", "#eceaf4", "#a5a1bd",
    "#6d6a86", "#7c6cf0", "#43b581", "#d9a441", "#e05d6f",
    "rgba(255,255,255,.08)", "rgba(12,12,21", "rgba(224,93,111", "rgba(217,164,65",
    "rgba(67,181,129", "color-scheme:dark"];
  for (const h of old) assert.ok(!noComment(HTML).includes(h), `旧深色值不应残留：${h}`);
  // 唯一允许的 #fff 是主按钮强调色底上的白字（规范第四节）；其余白字不得出现。
  const whites = [...noComment(HTML).matchAll(/#fff\b/g)].length;
  assert.equal(whites, 1, "只允许一处 #fff（.fbtn.on 主按钮白字）");
  assert.ok(/\.fbtn\.on\s*\{[^}]*color\s*:\s*#fff/.test(style), "唯一的 #fff 应在 .fbtn.on（主按钮强调色底白字）");
});

// ---- 4) 图表与进度条随令牌走 ----
test("#373 图表线条与进度条颜色随令牌走", () => {
  assert.ok(/CHART_COLORS = \{ 'worker-01': '#3f6188', 'worker-02': '#3e7a5f' \}/.test(HTML),
    "图表主线色应为 accent/ok");
  assert.ok(/CHART_FALLBACK = \['#a87f35', '#ac4b3e', '#3f6188'\]/.test(HTML),
    "图表备用线色只许用令牌色（warn/bad/accent）");
  assert.ok(/ctx\.fillStyle = '#5f6d7e'/.test(HTML), "图表文字应随 --text-2");
  assert.ok(/ctx\.strokeStyle = '#dbe1e9'/.test(HTML), "图表网格线应随 --border");
  assert.ok(/ctx\.fillStyle = '#242b34'/.test(HTML), "图例文字应随 --text-1");
  assert.ok(/\.bar i\s*\{[^}]*background\s*:\s*var\(--accent\)/.test(style), "进度条填充应随强调色");
  assert.ok(/\.bar\s*\{[^}]*background\s*:\s*var\(--surface-2\)/.test(style), "进度条轨道应为 surface-2");
  assert.ok(/\$\('dot'\)\.style\.background = '#3e7a5f'/.test(HTML), "在线指示点应随 --ok");
  assert.ok(/\$\('dot'\)\.style\.background = '#ac4b3e'/.test(HTML), "断开指示点应随 --bad");
});

// ---- 5) 只换颜色：结构不变 ----
test("#373 不动布局结构：与 v30 基线同行数、关键结构规则仍在", () => {
  assert.equal(HTML.split("\n").length, BASE.split("\n").length, "行数应与 v30 基线相同");
  assert.ok(/--maxw\s*:\s*1560px/.test(style), "限宽 1560px 不变");
  assert.ok(/header\s*\{[^}]*height\s*:\s*56px/.test(style), "顶部栏 56px 不变");
  assert.ok(/flex\s*:\s*0 0 232px/.test(style), "左侧导航 232px 不变");
  assert.ok(/\.tab\.on\s*\{[^}]*border-left-color\s*:\s*var\(--accent\)/.test(style),
    "桌面选中标签左侧强调色仍走 --accent");
  assert.ok(/id="usage-spike"[^>]*>/.test(HTML) && !/id="usage-spike"[^>]*max-height/.test(HTML),
    "#usage-spike 仍无定高（#371 成果保留）");
  assert.ok(/\.task \.ttl \.t\s*\{[^}]*-webkit-line-clamp\s*:\s*2/.test(style), "任务标题两行截断仍在（#368）");
  assert.ok(/@media \(min-width:1200px\)\{\s*\.kpis\s*\{\s*grid-template-columns:repeat\(4,1fr\)/.test(style),
    "KPI 宽屏 4 列仍在（#369）");
  // 逐行 diff：变化的行只含颜色相关改动（令牌值、色值、color-scheme、注释里的 #373 标记）。
  const a = HTML.split("\n"), b = BASE.split("\n");
  const changed = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) changed.push(i + 1);
  assert.ok(changed.length > 0 && changed.length <= 40, `变化行数应在合理范围，实际 ${changed.length} 行：${changed.join(",")}`);
  for (const ln of changed) {
    const line = a[ln - 1];
    assert.ok(/color|background|border|fillStyle|strokeStyle|CHART|#373|rgba?\(|#[0-9a-f]{6}/i.test(line),
      `第 ${ln} 行变化应只涉及颜色：${line.slice(0, 120)}`);
  }
});
});

describe("test_console_spacing_scale_761.mjs", () => {
test("test_console_spacing_scale_761.mjs 脚本节", async () => {
/**
 * test_console_spacing_scale_761.mjs — #761 全站间距刻度统一。
 *
 * 刻度表（8/12/16/24 四档，0 与 auto 不动）：
 *   8  = 紧凑：小卡片内边距、行距、微间距（任务卡片、文件行、表元）
 *   12 = 默认：小卡片内边距、区块标题间距、中等 gap（看板列、通知、抽屉行）
 *   16 = 标准：标准卡片内边距、区块 gap（面板、看板网格、成员卡片）
 *   24 = 大：页面内边距、大区块间距（.content、空态）
 * 值映射（就近刻度）：2,3,4,5,6,7->8；10->12；14->16；18->16；20->16
 * （.empty-state__text margin-bottom 20px 特例 ->24）；28,32,40,48->24。
 * 例外（不在刻度范围内，见 README-761.md）：
 *   控件内部：.btn/.btn--small/.chip/输入框/.badge/.new-tag/.task-dur/.nav-badge
 *   像素定位：.hb-dot/.hb-dot--key/.hb-track/.hb-gaps/.meter/.meter-scale/
 *             .ch-field>label
 *
 * 静态断言（纯 node，不联网）：刻度合规、刻度表抽查、例外未动、
 * 字号与配色未动、diff 只动间距。
 * 渲染断言（有 headless 浏览器时跑 CDP + 本地桩服务，无浏览器时 SKIP）：
 * 1600x900 各页高度在限值内（总览≤1080、其余≤1350），且每页不比同种子
 * 数据的基线高出超过一档（24px）；390 总览与看板均无横向溢出。
 * 高度取两项：documentElement.scrollHeight（验收口径）与 .content
 * scrollHeight（真正滚动的列；文档高被 100dvh 外壳锁死在视口高）。
 * SCREENSHOT_DIR 设置时存截图。
 *
 * 页面定位：CONSOLE_UI_HTML 环境变量优先；否则按仓库布局找
 *   ../task-761/console-ui-761.html.b64 或 ../task-761/console-ui-761.html；
 * 基线：CONSOLE_V89_HTML 环境变量优先，否则 ../console-v89.html.b64。
 *
 * 用法：node tests/test_console_spacing_scale_761.mjs（仓库根目录下跑）
 * 退出码：0 = 全部通过（渲染项无浏览器时记 SKIP）；1 = 有检查失败；
 *   2 = 找不到页面文件或基线文件。
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCALE = new Set([0, 8, 12, 16, 24]);
const EXCEPT_SELECTORS = new Set([
  ".btn", ".btn--small", ".chip",
  'input[type="text"],input[type="search"],input[type="number"],select,textarea',
  ".badge", ".new-tag", ".task-dur", ".nav-badge",
  ".hb-dot", ".hb-dot--key", ".hb-track", ".hb-gaps",
  ".meter", ".meter-scale", ".ch-field>label",
]);
const SPACING_PROPS = ["padding", "padding-top", "padding-right",
  "padding-bottom", "padding-left", "margin", "margin-top", "margin-right",
  "margin-bottom", "margin-left", "gap", "row-gap", "column-gap"];

function readMaybeB64(p) {
  const raw = fs.readFileSync(p);
  return p.endsWith(".b64")
    ? Buffer.from(raw.toString("utf8").replace(/\s+/g, ""), "base64").toString("utf8")
    : raw.toString("utf8");
}
function firstExisting(cands) {
  for (const p of cands) if (fs.existsSync(p)) return p;
  return null;
}
const uiPath = firstExisting([
  process.env.CONSOLE_UI_HTML,
  path.resolve(HERE, "..", "task-761", "console-ui-761.html.b64"),
  path.resolve(HERE, "..", "task-761", "console-ui-761.html"),
  path.resolve(HERE, "console-ui-761.html.b64"),
  path.resolve(HERE, "console-ui-761.html"),
].filter(Boolean));
const basePath = firstExisting([
  process.env.CONSOLE_V89_HTML,
  path.resolve(HERE, "..", "console-v89.html.b64"),
  path.resolve(HERE, "..", "console-v89.html"),
  path.resolve(HERE, "console-v89.html.b64"),
].filter(Boolean));
if (!uiPath || !basePath) {
  console.error("找不到页面文件或基线文件：ui=" + uiPath + " base=" + basePath);
  assert.fail('page or baseline file not found'); // #1805 harness: was process.exit(2)
}
const html = readMaybeB64(uiPath);
const baseline = readMaybeB64(basePath);
console.log("页面文件：" + uiPath);
console.log("基线文件：" + basePath);

function styleBlock(h) {
  const m = h.match(/<style[^>]*>([\s\S]*?)<\/style>/);
  return m ? m[1] : "";
}
function stripComments(css) { return css.replace(/\/\*[\s\S]*?\*\//g, ""); }
// {selector: [body, ...]}（去掉注释、空白归一）
function rulesOf(h) {
  const out = new Map();
  for (const m of stripComments(styleBlock(h)).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].replace(/\s+/g, " ").trim();
    if (!out.has(sel)) out.set(sel, []);
    out.get(sel).push(m[2]);
  }
  return out;
}
function spacingDecls(body) {
  const out = [];
  for (const m of body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) {
    if (SPACING_PROPS.includes(m[1].trim())) out.push([m[1].trim(), m[2].trim()]);
  }
  return out;
}
function pxNums(v) { return [...v.matchAll(/(-?\d+)px/g)].map((m) => Number(m[1])); }
// 把间距声明里的 px 数值归一为 Npx（其余不动），用于“diff 只动间距”判定
function normalizeSpacing(h) {
  const re = new RegExp(
    `((?:${SPACING_PROPS.join("|")})\\s*:\\s*)([^;}{]+)`, "g");
  return h.replace(re, (m, head, vals) =>
    head + vals.replace(/-?\d+px/g, "Npx"));
}

const tests = [];
function test(name, fn) { tests.push([name, fn]); }

// 1. 刻度合规：除例外选择器外，所有间距 px 值都在 8/12/16/24（或 0/auto）
test("刻度合规：布局间距 px 值全在 8/12/16/24（0/auto 除外，例外选择器除外）", () => {
  const bad = [];
  for (const [sel, bodies] of rulesOf(html)) {
    if (EXCEPT_SELECTORS.has(sel)) continue;
    for (const b of bodies) for (const [, v] of spacingDecls(b)) {
      for (const n of pxNums(v)) if (!SCALE.has(n)) bad.push(`${sel} ${v}`);
    }
  }
  for (const m of html.matchAll(/style="([^"]*)"/g)) {
    for (const [, v] of spacingDecls(m[1])) {
      for (const n of pxNums(v)) if (!SCALE.has(n)) bad.push(`inline ${v}`);
    }
  }
  assert.equal(bad.length, 0, "仍有非刻度值：\n" + bad.slice(0, 10).join("\n"));
});

// 2. 刻度表抽查：四档各有代表、且值符合角色
test("刻度表抽查：页面/标准卡/小卡/行距四档齐全且值符合角色", () => {
  const rules = rulesOf(html);
  const get = (sel, prop) => {
    for (const b of (rules.get(sel) || [])) {
      for (const [p, v] of spacingDecls(b)) if (p === prop) return v;
    }
    return null;
  };
  assert.equal(get(".content", "padding"), "24px 24px 24px");
  assert.equal(get(".panel", "padding"), "16px 16px");
  assert.equal(get(".board-column", "padding"), "12px 16px");
  assert.equal(get(".task-card", "padding"), "8px 12px");
  assert.equal(get(".board-grid", "gap"), "16px");
  assert.equal(get(".review-card__head", "gap"), "12px");
  assert.equal(get(".file-row", "padding"), "8px 8px");
  assert.equal(get(".empty-state", "padding"), "24px 24px");
});

// 3. 例外未动：控件内部与像素定位选择器与基线完全一致
test("例外未动：控件内部与像素定位选择器与基线完全一致", () => {
  const a = rulesOf(baseline), b = rulesOf(html);
  for (const sel of EXCEPT_SELECTORS) {
    assert.deepEqual(b.get(sel) || null, a.get(sel) || null,
      "例外选择器被改动：" + sel);
  }
});

// 4. 字号与配色未动
test("字号与配色未动：font-size 与颜色声明分布与基线一致", () => {
  const dist = (h, re) => {
    const c = new Map();
    for (const m of h.matchAll(re)) c.set(m[1].trim(), (c.get(m[1].trim()) || 0) + 1);
    return c;
  };
  assert.deepEqual(dist(html, /font-size\s*:\s*([^;}{]+)/g),
    dist(baseline, /font-size\s*:\s*([^;}{]+)/g), "font-size 分布变了");
  assert.deepEqual(
    dist(html, /(?:color|background|border-color)\s*:\s*([^;}{]+)/g),
    dist(baseline, /(?:color|background|border-color)\s*:\s*([^;}{]+)/g),
    "颜色分布变了");
});

// 5. diff 只动间距：把间距数值归一后两文件应完全相同
test("diff 只动间距：间距数值归一后改后文件与基线完全相同", () => {
  assert.equal(normalizeSpacing(html), normalizeSpacing(baseline),
    "归一后仍有差异：改动超出间距范围");
});

// 6. 渲染断言（CDP + 桩服务；无浏览器时 SKIP）
test("渲染：1600x900 各页高度在限值内（总览≤1080、其余≤1350），390 无横向溢出", async () => {
  const shell = findShell();
  if (!shell) {
    console.log("  (SKIP：无 headless 浏览器)");
    return "skip";
  }
  const res = await runRenderChecks(shell);
  assert.ok(res.overview <= 1080, "总览高度超限：" + res.overview);
  for (const [tab, h] of Object.entries(res.tabs)) {
    assert.ok(h <= 1350, `${tab} 页高度超限：${h}`);
  }
  for (const [tab, h] of Object.entries(res.tabs)) {
    assert.ok(h <= res.baseTabs[tab] + 24,
      `${tab} 页比基线高出超过一档（24px）：改后 ${h}，基线 ${res.baseTabs[tab]}`);
  }
  // .content 是真正滚动的列：文档高被 100dvh 外壳锁死在视口高，
  // 内容列高度才是各页实际高度；同样断言限值与相对基线增量
  assert.ok(res.overviewContent <= 1080, "总览内容列高度超限：" + res.overviewContent);
  for (const [tab, h] of Object.entries(res.contentTabs)) {
    assert.ok(h <= 1350, `${tab} 页内容列高度超限：${h}`);
    assert.ok(h <= res.baseContentTabs[tab] + 24,
      `${tab} 页内容列比基线高出超过一档（24px）：改后 ${h}，基线 ${res.baseContentTabs[tab]}`);
  }
  assert.ok(res.overflow390 === false, "390 宽有横向溢出");
});

function findShell() {
  const cands = [
    process.env.CHROME_PATH,
    "/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell",
    "/opt/meta-chromium/chrome",
  ].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return c;
  return null;
}

async function runRenderChecks(chrome) {
  const LONG_TITLE = "这是一个超过六十字的很长很长的任务标题用来验证看板截断行为是否正常工作不会溢出换行在三列与单列下都应单行省略悬停可见全文的";
  const NOW = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const tasks = [
    { id: 901, title: LONG_TITLE, assignee: "worker-02", status: "queued", createdAt: iso(NOW - 3600e3) },
    { id: 902, title: "短标题冒烟", assignee: "worker-01", status: "queued", createdAt: iso(NOW - 7200e3) },
    { id: 903, title: "进行中任务", assignee: "worker-02", status: "claimed", createdAt: iso(NOW - 5400e3), claimedAt: iso(NOW - 3000e3), claimExpiresAt: iso(NOW + 3600e3) },
    { id: 904, title: "已完成任务", assignee: "worker-02", status: "done", createdAt: iso(NOW - 9000e3), completedAt: iso(NOW - 1800e3), result: "完成结果文本", review: "approved", claimSecs: 120, workSecs: 300 },
  ];
  const state = {
    seq: 5900,
    counts: { total: 4, queued: 2, claimed: 1, done: 1, cancelled: 0 },
    agents: [
      { name: "worker-02", role: "worker", present: true, avatarUrl: null, currentTasks: [], displayName: "worker-02" },
      { name: "worker-01", role: "worker", present: true, avatarUrl: null, currentTasks: [], displayName: "worker-01" },
      { name: "chovy", role: "coordinator", present: true, avatarUrl: null, currentTasks: [], displayName: "chovy" },
    ],
    usage: { week_pct: 43, extra: "0% used, 1B tokens left", reset: "2026-12-13 15:46 UTC", alert_at_pct: 80, pause_at_pct: 95, members: [] },
    queued: tasks.filter((t) => t.status === "queued"),
    claimed: tasks.filter((t) => t.status === "claimed"),
    done: tasks.filter((t) => t.status === "done"),
    events: [], messages: [],
  };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://127.0.0.1");
    const json = (o) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
    if (u.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html); return;
    }
    if (u.pathname === "/base") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(baseline); return;
    }
    if (u.pathname === "/api/state") return json(state);
    if (u.pathname === "/api/tasks") {
      let list = tasks.slice();
      const q = u.searchParams.get("q");
      const agent = u.searchParams.get("agent");
      if (q) list = list.filter((t) => (t.title + (t.result || "")).includes(q));
      if (agent) list = list.filter((t) => (t.claimedBy || t.assignee) === agent);
      return json(list);
    }
    if (u.pathname === "/api/task") {
      const t = tasks.find((x) => String(x.id) === u.searchParams.get("id"));
      if (!t) { res.writeHead(404); res.end("not found"); return; }
      return json({ ...t, events: [], messages: [], comments: [] });
    }
    if (u.pathname.startsWith("/api/")) return json({});
    res.writeHead(404); res.end("not found");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const dbgPort = 19431 + Math.floor(Math.random() * 500);
  const child = spawn(chrome,
    ["--remote-debugging-port=" + dbgPort, "--no-sandbox", "--disable-gpu",
     "--disable-dev-shm-usage", "--no-proxy-server", "about:blank"],
    { stdio: "ignore" });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    let target = null;
    for (let i = 0; i < 50 && !target; i++) {
      await sleep(300);
      try {
        const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
        target = list.find((t) => t.type === "page");
      } catch { /* 未就绪 */ }
    }
    if (!target) throw new Error("浏览器 DevTools 端点未就绪");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let msgId = 0;
    const pending = new Map();
    const errors = [];
    ws.onmessage = (ev) => {
      const d = JSON.parse(ev.data);
      if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
      if (d.method === "Runtime.exceptionThrown") errors.push("pageerror");
      if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push("console.error");
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++msgId;
      pending.set(id, (d) => (d.error ? reject(new Error(d.error.message)) : resolve(d.result)));
      ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error("CDP 超时：" + method)); } }, 30000);
    });
    const evalJs = async (expr) => {
      const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error("页面 JS 异常");
      return r.result.value;
    };
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
    for (let i = 0; i < 50; i++) {
      await sleep(300);
      if (await evalJs(`document.querySelectorAll('.task-card').length`)) break;
    }
    const tabs = ["overview", "alerts", "audit", "board", "review", "inbox",
      "project", "outputs", "workspace", "usage", "diagnosis"];
    const heights = {};
    const contentHeights = {};
    const measureAll = async (store, contentStore) => {
      for (const tab of tabs) {
        await evalJs(`switchTab('${tab}')`);
        await sleep(400);
        const h = await evalJs(`({doc: document.documentElement.scrollHeight, content: document.querySelector('.content').scrollHeight})`);
        store[tab] = h.doc;
        contentStore[tab] = h.content;
      }
    };
    await measureAll(heights, contentHeights);
    console.log("  各页文档高度 1600x900（改后）：" + JSON.stringify(heights));
    console.log("  各页内容列高度 1600x900（改后）：" + JSON.stringify(contentHeights));
    // 同种子数据量基线各页高度：改后每页不得比基线高出超过一档（24px）
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/base` });
    for (let i = 0; i < 50; i++) {
      await sleep(300);
      if (await evalJs(`document.querySelectorAll('.task-card').length`)) break;
    }
    const baseHeights = {};
    const baseContentHeights = {};
    await measureAll(baseHeights, baseContentHeights);
    console.log("  各页文档高度 1600x900（基线）：" + JSON.stringify(baseHeights));
    console.log("  各页内容列高度 1600x900（基线）：" + JSON.stringify(baseContentHeights));
    // 回到改后页：总览截图（1600）与看板截图（390）
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
    for (let i = 0; i < 50; i++) {
      await sleep(300);
      if (await evalJs(`document.querySelectorAll('.task-card').length`)) break;
    }
    await evalJs(`switchTab('overview')`);
    await sleep(400);
    const shotDir = process.env.SCREENSHOT_DIR;
    if (shotDir) {
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(shotDir, "shot-1600.png"), Buffer.from(r.data, "base64"));
    }
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await sleep(600);
    const overflow390 = await evalJs(`document.documentElement.scrollWidth > window.innerWidth`);
    await evalJs(`switchTab('board')`);
    await sleep(400);
    const overflow390Board = await evalJs(`document.documentElement.scrollWidth > window.innerWidth`);
    if (shotDir) {
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(shotDir, "shot-390.png"), Buffer.from(r.data, "base64"));
    }
    assert.equal(errors.length, 0, "页面有 JS 异常/console.error：" + errors.join(","));
    ws.close();
    return { overview: heights.overview, tabs: heights, baseTabs: baseHeights,
      overviewContent: contentHeights.overview, contentTabs: contentHeights,
      baseContentTabs: baseContentHeights,
      overflow390: overflow390 || overflow390Board };
  } finally {
    child.kill();
    server.close();
  }
}

let failed = 0, skipped = 0;
for (const [name, fn] of tests) {
  try {
    const r = await fn();
    if (r === "skip") { skipped++; console.log("SKIP " + name); }
    else console.log("PASS " + name);
  } catch (e) {
    failed++;
    console.log("FAIL " + name + "\n  " + String(e.message).split("\n").join("\n  "));
  }
}
console.log(`\n${tests.length - failed - skipped}/${tests.length} 通过，${skipped} 项跳过`);
assert.equal(failed, 0, 'script section failures'); // #1805 harness: was process.exit(1)
});
});

describe("test_console_scrollbar_870.mjs", () => {
test("test_console_scrollbar_870.mjs 脚本节", async () => {
// 任务 #870：滚动条样式与主色调一致。
// 用法：node tests/test_console_scrollbar_870.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v113 基线路径可做对照（应至少 3 项失败）。

const here = dirname(fileURLToPath(import.meta.url));
const target = process.env.CONSOLE_HTML || join(here, "..", "console-v114.html"); // #1805 harness: was process.argv[2]
const html = readFileSync(target, "utf8");
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n");
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, "");

const rules = new Map();
for (const m of cssNoComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].trim().replace(/\s+/g, " ");
  if (!sel) continue;
  rules.set(sel, ((rules.get(sel) || "") + ";" + m[2].trim()));
}
const rule = sel => rules.get(sel) || "";
const decl = (sel, prop) => {
  const m = rule(sel).match(new RegExp("(?:^|;)\\s*" + prop + "\\s*:\\s*([^;]+)"));
  return m ? m[1].trim() : null;
};

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// Firefox 等价规则：全站细滚动条 + 滑块/轨道同色口径
check("Firefox：* scrollbar-width 为 thin", decl("*", "scrollbar-width") === "thin");
check("Firefox：* scrollbar-color 为 var(--text-3) transparent",
  decl("*", "scrollbar-color") === "var(--text-3) transparent");

// WebKit 伪元素齐全：尺寸/轨道/滑块/悬停/拐角
check("WebKit：*::-webkit-scrollbar 宽高均为 8px（细滚动条）",
  decl("*::-webkit-scrollbar", "width") === "8px" &&
  decl("*::-webkit-scrollbar", "height") === "8px");
check("WebKit：轨道透明", decl("*::-webkit-scrollbar-track", "background") === "transparent");
check("WebKit：滑块用已有雾蓝灰令牌 var(--text-3)",
  decl("*::-webkit-scrollbar-thumb", "background") === "var(--text-3)");
check("WebKit：滑块圆角 + 透明边框收细（padding-box 裁剪）",
  decl("*::-webkit-scrollbar-thumb", "border-radius") === "999px" &&
  decl("*::-webkit-scrollbar-thumb", "border") === "2px solid transparent" &&
  decl("*::-webkit-scrollbar-thumb", "background-clip") === "padding-box");
check("WebKit：滑块悬停加深一档 var(--text-2)",
  decl("*::-webkit-scrollbar-thumb:hover", "background") === "var(--text-2)" &&
  decl("*::-webkit-scrollbar-thumb:hover", "background-clip") === "padding-box");
check("WebKit：拐角透明", decl("*::-webkit-scrollbar-corner", "background") === "transparent");

// 全站覆盖：实际存在的 overflow:auto 容器都在，靠 * 统一规则覆盖，无专属滚动条规则
const CONTAINERS = [".nav-list", ".content", ".table-scroll", "pre.plain",
  ".ws-trash-list", ".drawer-body", ".board-column", ".cmdk-list"];
check("盘点容器均存在且为 overflow auto（纵/横）",
  CONTAINERS.every(s => /overflow(-[xy])?\s*:\s*auto/.test(rule(s))));
check("无容器专属 ::-webkit-scrollbar 规则（统一走 *）",
  [...rules.keys()].filter(s => s.includes("::-webkit-scrollbar"))
    .every(s => s.startsWith("*::")));
check("scrollbar 声明只出现在统一集合与既有 thin 声明内",
  [...rules.entries()].every(([sel, body]) => {
    if (!/scrollbar/.test(body)) return true;
    if (sel === "*" || sel.startsWith("*::")) return true;
    // 基线既有：.table-scroll / 移动端 .nav-list / .board-column 的 scrollbar-width:thin
    return /(?:^|;)\s*scrollbar-width\s*:\s*thin\s*(;|$)/.test(body) &&
      !/scrollbar-color|::-webkit-scrollbar/.test(sel + body);
  }));

// 颜色只用已有令牌、无新色值、令牌未改
check("滚动条颜色只用已有令牌（--text-3/--text-2/transparent，无十六进制）",
  ["*", "*::-webkit-scrollbar-track", "*::-webkit-scrollbar-thumb",
   "*::-webkit-scrollbar-thumb:hover", "*::-webkit-scrollbar-corner"]
    .every(s => !/#[0-9a-fA-F]{3,8}\b/.test(rule(s))));
const BASE_HEX = new Set(["#f3f5f7", "#ffffff", "#eef1f5", "#fcfdfe", "#dbe1e9", "#242b34",
  "#5f6d7e", "#8b96a5", "#3f6188", "#3e7a5f", "#2f6b4f", "#a87f35", "#8a6420", "#ac4b3e",
  "#9c4234", "#000", "#fff", "#222", "#ccc"]);
const hexes = new Set([...cssNoComments.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0].toLowerCase()));
check("无新配色：CSS 十六进制色值均为基线已有", [...hexes].every(h => BASE_HEX.has(h)));
check("令牌本身未改（--text-2/--text-3/--surface-2）",
  css.includes("--text-2:#5f6d7e") && css.includes("--text-3:#8b96a5") &&
  css.includes("--surface-2:#eef1f5"));

// 布局口径不变：不预留 gutter、页面高度口径不变
check("不加 scrollbar-gutter（不常驻预留槽宽，保布局尺寸）",
  !/scrollbar-gutter/.test(cssNoComments));
check("页面高度口径不变（html,body 100% / .app-shell 100dvh）",
  decl("html,body", "height") === "100%" &&
  (rule(".app-shell").includes("height:100vh") && rule(".app-shell").includes("height:100dvh")));

// 内联 JS 可编译
let jsOk = true, jsCount = 0;
for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
  if (!m[1].trim()) continue;
  jsCount++;
  try { new vm.Script(m[1]); } catch { jsOk = false; }
}
check(`内联 JS 可编译（${jsCount} 段）`, jsOk && jsCount > 0);

console.log(`\n${pass} 通过 / ${fail} 失败`);
assert.equal(fail, 0, 'script section failures'); // #1805 harness: was process.exit(fail ? 1 : 0)
});
});
});
