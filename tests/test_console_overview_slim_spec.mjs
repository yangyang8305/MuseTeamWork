// #1319 重写 verify/test_console_overview_slim.mjs（B 类，src_asserts 21）。
// 规格（#320 总览瘦身）：总览只含摘要（KPI/成员状态/当前告警
// 摘要），告警历史/审计/模板等长列表移出总览、经标签页可达；
// 标签与 pane 一一对应；切页只激活目标页；长列表容器有界
// （max-height+滚动）；用量曲线高度受控。原测试绑死历史文件
// console-overview-slim.html 与基线 console-v20.html（仓库布局
// 不存在），对 v191 直接加载失败 exit 1；且断言绑死 14 个容器
// id 的 max-height、canvas 逐字标签、与 v20 的 id 差集。
// 口径演进明说：#755 后总览最近动态以折叠区回归（ov-events
// 默认 hidden），不再是 #320 的完全移出；长列表有界改由
// .board-column/.changelog-scroll 等类与分页实现，旧 14 id
// 逐个 max-height 已不成立。本重写按现行规格：结构语义解析
// pane 段落 + CSS 有效声明 + 实跑 switchTab（桩 DOM 出口），
// 期望手算构造，不抄实现输出，不绑历史文件名。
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
const html = loadHtml();
// 按 <div class="page ..." data-pane="X"> 切段（段尾为下一 page 或脚本区）
const pageStarts = [...html.matchAll(/<div class="page[^"]*" data-pane="([^"]+)"/g)]
  .map((m) => ({ name: m[1], start: m.index }));
assert.ok(pageStarts.length >= 10, "应有多个 page pane");
const panes = {};
pageStarts.forEach((p, i) => {
  const end = i + 1 < pageStarts.length ? pageStarts[i + 1].start : html.indexOf("<script>", p.start);
  panes[p.name] = html.slice(p.start, end > p.start ? end : undefined);
});
const tabs = [...html.matchAll(/<button class="nav-item[^"]*" data-tab="([^"]+)"/g)].map((m) => m[1]);

test("结构：每个标签有对应 pane，成员详情 pane 无标签（详情进入）", () => {
  assert.ok(tabs.includes("overview") && tabs.includes("alerts") && tabs.includes("audit"),
    "总览/告警/审计标签在位");
  for (const t of tabs) assert.ok(panes[t], `标签 ${t} 应有 pane`);
  assert.ok(panes.member, "成员详情 pane 在位");
  assert.ok(!tabs.includes("member"), "成员详情不占标签");
  assert.equal(new Set(tabs).size, tabs.length, "标签不重复");
});

test("总览只含摘要：KPI/成员/告警摘要在位，长列表不在总览", () => {
  const ov = panes.overview;
  for (const id of ["kpis", "agents", "alert-count"]) {
    assert.ok(ov.includes(`id="${id}"`), `总览应含 ${id}`);
  }
  for (const id of ["alert-history-list", "audit-list", "tpl-list", "sil-create"]) {
    assert.ok(!ov.includes(`id="${id}"`), `总览不应含长列表 ${id}`);
  }
  // #755 演进：最近动态折叠回归，默认收起（hidden），不占总览高度
  const m = ov.match(/<div id="ov-events"([^>]*)>/);
  assert.ok(m && /\bhidden\b/.test(m[1]), "ov-events 默认折叠 hidden");
});

test("移出项经标签可达：告警历史/静默在告警页，审计/模板各归其页", () => {
  assert.ok(panes.alerts.includes('id="alert-history-list"'), "告警历史在告警页");
  assert.ok(panes.alerts.includes('id="sil-create"'), "静默创建在告警页");
  assert.ok(panes.audit.includes('id="audit-list"'), "审计在审计页");
  assert.ok(panes.board.includes('id="tpl-list"'), "模板在看板页");
  assert.ok(panes.usage.includes('id="usage-chart"'), "用量曲线在用量页");
});

test("有界：看板列/更新日志滚动区 max-height+overflow，曲线高度受控", () => {
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
    .map((m) => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const decls = (sel) => {
    const d = {};
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!m[1].split(",").map((s) => s.trim()).includes(sel)) continue;
      for (const part of m[2].split(";")) {
        const i = part.indexOf(":");
        if (i > 0) d[part.slice(0, i).trim()] = part.slice(i + 1).trim();
      }
    }
    return d;
  };
  for (const sel of [".board-column", ".changelog-scroll"]) {
    const d = decls(sel);
    assert.ok(d["max-height"], `${sel} 应有 max-height 定高`);
    assert.match(d["overflow-y"] || d["overflow"] || "", /auto|scroll/, `${sel} 应可滚动`);
  }
  const canvas = html.match(/<canvas[^>]*id="usage-chart"[^>]*>/);
  assert.ok(canvas, "用量曲线 canvas 在位");
  const hAttr = Number((canvas[0].match(/height="(\d+)"/) || [])[1]);
  assert.ok(hAttr > 0 && hAttr <= 150, `曲线高度受控 ≤150，实际 ${hAttr}`);
});

test("行为：switchTab 只激活目标页与标签，未知页不崩", () => {
  const start = html.indexOf("function switchTab(");
  assert.ok(start >= 0, "switchTab 应存在");
  let i = html.indexOf("{", start), depth = 0, end = -1;
  for (; i < html.length; i++) {
    if (html[i] === "{") depth++;
    else if (html[i] === "}" && --depth === 0) { end = i + 1; break; }
  }
  const titlesLine = html.split("\n").find((l) => l.startsWith("const PAGE_TITLES"));
  assert.ok(titlesLine, "PAGE_TITLES 应存在");
  const mkEl = (dataset) => ({ dataset, textContent: "",
    classList: { _s: new Set(),
      toggle(c, f) { if (f) this._s.add(c); else this._s.delete(c); },
      contains(c) { return this._s.has(c); } } });
  const navEls = tabs.map((t) => mkEl({ tab: t }));
  const pageEls = Object.keys(panes).map((p) => mkEl({ pane: p }));
  const titleEl = { textContent: "" };
  const documentStub = {
    querySelectorAll: (sel) => sel === ".nav-item" ? navEls : sel === ".page" ? pageEls : [],
    querySelector: () => ({ scrollTo() {} }),
  };
  const noop = () => {};
  const switchTab = new Function("document", "$", "syncDeepLinkHash", "deepLinkHashForTab",
    "clearDeepLinkNotice", "history", "location", "redrawUsageCharts", "loadUsageHistory",
    "loadWsUsage", "loadUsageSpike", "loadUsageForecast", "loadWsTrash", "loadWsCleanupPlan",
    "loadFm", "loadAuditLog", "loadChangelog", "termSyncCwd", "renderAlertbar",
    "updateTableScrollHints",
    "let activeTab = 'overview'; let detailMember = null;\n" + titlesLine + "\n" +
    html.slice(start, end) + "\nreturn switchTab;")(
    documentStub, () => titleEl, noop, (n) => n, noop, {}, {}, noop, noop,
    noop, noop, noop, noop, noop, noop, noop, noop, noop, noop, noop);
  const activePages = () => pageEls.filter((p) => p.classList.contains("is-active"))
    .map((p) => p.dataset.pane);
  const activeTabs = () => navEls.filter((t) => t.classList.contains("is-active"))
    .map((t) => t.dataset.tab);
  switchTab("alerts");
  assert.deepEqual(activePages(), ["alerts"]); assert.deepEqual(activeTabs(), ["alerts"]);
  switchTab("board");
  assert.deepEqual(activePages(), ["board"]); assert.deepEqual(activeTabs(), ["board"]);
  switchTab("overview");
  assert.deepEqual(activePages(), ["overview"]); assert.deepEqual(activeTabs(), ["overview"]);
  assert.equal(titleEl.textContent, "总览", "标题随页切换");
  switchTab("no-such-page");
  assert.deepEqual(activePages(), [], "未知页无激活页");
  assert.equal(titleEl.textContent, "no-such-page", "未知页标题回退原名不崩");
});
