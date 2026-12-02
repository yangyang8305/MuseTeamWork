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
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
