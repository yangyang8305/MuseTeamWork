// #1290 重写 tests/test_410.mjs（B 类，src_asserts 28）。
// 规格（#410/#428/#775 现行口径）：顶部告警横幅为唯一汇总条——
// 总数/严重/注意计数由告警集推导、标题取最高级别首条、默认折叠
// 展开后全显、无告警不渲染、标题/detail 转义；告警行时间列可
// 换行且次数/任务号如实；文件行按钮不折行不被 flex 压窄、项目
// 文件名单行省略。原测试钉死 console-v42-fix.html/console.html
// 基线文件、diff 行号区间、CSS 声明逐字正则与浏览器高度数值，
// 对现行 v191 直接 ENOENT 跑不起来，属钉版本变更探测器。
// 本重写抽现行函数 + 桩 DOM 实跑构造告警，CSS 语义解析断言关系。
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
function makeUi() {
  const html = loadHtml();
  const escLine = html.split("\n").find((l) => l.startsWith("const esc = "));
  const t0 = html.indexOf("const fmtTimeAbs = ");
  const t1 = html.indexOf("\n", html.indexOf("const fmtTs = "));
  assert.ok(escLine && t0 >= 0 && t1 > t0, "esc/时间链应存在");
  const els = {};
  const el = (id) => els[id] ||= { innerHTML: "", textContent: "",
    onclick: null, querySelectorAll: () => [] };
  const code = [escLine, html.slice(t0, t1),
    "let currentAlerts = []; let alertbarOpen = false;",
    "const ALERT_KIND_ZH = {};",
    "const alertSecretPath = () => '';",
    extractFn(html, "alertLevelHtml"),
    extractFn(html, "renderAlertbar"),
    extractFn(html, "alertKindLabel"),
    extractFn(html, "alertRowHtml"),
    "return { renderAlertbar, alertRowHtml,",
    "  setAlerts: (a) => { currentAlerts = a; },",
    "  setOpen: (v) => { alertbarOpen = v; } };",
  ].join("\n");
  const api = new Function("$", code)(el);
  return { els, el, html, ...api };
}
// 构造告警：2 严重 + 3 注意，最高级别首条标题为「严重甲」。
const ALERTS = [
  { level: "warning", kind: "k1", title: "注意甲", detail: "d1" },
  { level: "critical", kind: "k2", title: "严重甲", detail: "d2" },
  { level: "warning", kind: "k3", title: "注意乙", detail: "d3" },
  { level: "critical", kind: "k4", title: "严重乙", detail: "d4" },
  { level: "warning", kind: "k5", title: "注意丙", detail: "d5" },
];

test("横幅汇总：计数由构造推导、标题取最高级别、默认折叠", () => {
  const ui = makeUi();
  ui.setAlerts(ALERTS);
  ui.renderAlertbar();
  const bar = ui.el("alertbar").innerHTML;
  assert.ok(bar.includes("当前告警 5 条"), bar.slice(0, 200));
  assert.ok(bar.includes("严重 2") && bar.includes("注意 3"));
  assert.ok(bar.indexOf("严重甲") < bar.indexOf("注意甲"),
    "汇总标题应为最高级别首条");
  assert.ok(/alertbar-all" hidden/.test(bar), "默认应折叠明细");
  ui.setOpen(true);
  ui.renderAlertbar();
  const open = ui.el("alertbar").innerHTML;
  assert.ok(!/alertbar-all" hidden/.test(open), "展开后明细可见");
  for (const a of ALERTS) assert.ok(open.includes(a.title), a.title);
});

test("横幅边界：无告警不渲染、单条注意、转义", () => {
  const ui = makeUi();
  ui.setAlerts([]);
  ui.renderAlertbar();
  assert.equal(ui.el("alertbar").innerHTML, "");
  ui.setAlerts([{ level: "warning", kind: "k",
    title: "<script>x</script>", detail: "a&b" }]);
  ui.renderAlertbar();
  const bar = ui.el("alertbar").innerHTML;
  assert.ok(bar.includes("当前告警 1 条") && bar.includes("注意 1"));
  assert.ok(!bar.includes("<script>") && bar.includes("&lt;script&gt;"));
  assert.ok(bar.includes("a&amp;b"));
});

test("告警行：次数/任务号如实、时间列不 nowrap、缺省占位", () => {
  const ui = makeUi();
  const row = ui.alertRowHtml(
    { kind: "task-stuck", agent: "worker-01", level: "warning",
      taskId: 397, count: 7,
      firstSeen: "2026-01-01T00:00:00Z", lastSeen: "2026-01-01T01:00:00Z" },
    "清除格");
  assert.ok(row.includes("出现 7 次") && row.includes("任务 #397"));
  assert.ok(row.includes("首次") && row.includes("最后"));
  assert.ok(!/class="nowrap text-dim"/.test(row), "时间列不得 nowrap");
  assert.ok(row.includes("清除格"));
  const bare = ui.alertRowHtml(
    { kind: "k", agent: "", level: "critical", taskId: null }, "");
  assert.ok(bare.includes("出现 1 次"), "count 缺省按 1");
  assert.ok(bare.includes("—"), "无任务号占位");
});

test("CSS 语义：文件行按钮不折行不压窄、项目文件名单行省略", () => {
  const ui = makeUi();
  const css = [...ui.html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
    .map((m) => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = new Map();
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decls = {};
    for (const d of m[2].split(";")) {
      const i = d.indexOf(":");
      if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
    for (const raw of m[1].split(",")) {
      const sel = raw.trim().replace(/\s+/g, " ");
      if (sel) rules.set(sel, { ...(rules.get(sel) || {}), ...decls });
    }
  }
  const btn = rules.get(".file-row .btn") || {};
  assert.equal(btn["white-space"], "nowrap");
  assert.equal(btn["flex-shrink"], "0");
  const name = rules.get(".project-file-row .project-file-name") || {};
  assert.equal(name.overflow, "hidden");
  assert.equal(name["text-overflow"], "ellipsis");
  assert.equal(name["white-space"], "nowrap");
  assert.equal(name["min-width"], "0", "flex 子项须可收缩才省略");
});
