// tests/test_console_usage_history_932.mjs — 任务 #932 用量历史曲线修复。
// 运行（交付目录 task-932/ 下）：node --test tests/test_console_usage_history_932.mjs
// 基线对照：TEST_CONSOLE_HTML=<console-v119.html> TEST_SERVER_SRC=<server-v113.mjs>
//   node --test tests/test_console_usage_history_932.mjs   （应多项失败）
// 不启服务、不连现网：console 只抽曲线段在 vm 里跑桩 DOM；server 只调纯函数。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 缺省被测路径（#949）：优先仓库 ../console/ 下现行版（仓库根旧
// console.html/server.mjs 会遮蔽），无 console/ 时回落同级交付布局
// ../console.html、../server.mjs；环境变量覆盖保留。
const consoleHtmlPath = path.join(HERE, "..", "console", "console.html");
const siblingHtmlPath = path.join(HERE, "..", "console.html");
const consoleServerPath = path.join(HERE, "..", "console", "server.mjs");
const siblingServerPath = path.join(HERE, "..", "server.mjs");
const defaultHtmlPath = fs.existsSync(consoleHtmlPath) ? consoleHtmlPath : siblingHtmlPath;
const defaultServerPath = fs.existsSync(consoleServerPath) ? consoleServerPath : siblingServerPath;
const HTML = fs.readFileSync(process.env.TEST_CONSOLE_HTML || defaultHtmlPath, "utf8");
const SERVER_SRC = process.env.TEST_SERVER_SRC || defaultServerPath;

// ---- console 曲线段抽取 ----
function chartSandbox(fetchImpl) {
  const start = HTML.indexOf("const CHART_COLORS");
  const end = HTML.indexOf("/* ---------- 报表导出");
  assert.ok(start >= 0 && end > start, "找不到曲线代码段");
  // #958：#951 后曲线段轴刻度/采样说明改走 fmtTimeAbs，该 helper
  // 定义在曲线段之前；沙箱须带上页面真实的 fmtTimeAbs/fmtTimeRel/
  // timeHtml 一组（抽取而非桩）。断言口径不变。
  const ta = HTML.indexOf("const fmtTimeAbs = ");
  const tb = HTML.indexOf("const jst = ");
  assert.ok(ta >= 0 && tb > ta, "找不到 #951 时间 helper 组");
  const code = HTML.slice(ta, tb) + HTML.slice(start, end);
  const els = {};
  const mkCanvas = (w) => ({
    clientWidth: w, clientHeight: 220, width: 0, height: 0, style: {},
    closest: () => els.__panel,
    getContext: () => ({
      scale() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
      stroke() {}, fillText(t) { this.lastText = t; }, arc() {}, fill() {},
      fillRect() {}, measureText: (t) => ({ width: t.length * 7 }),
    }),
  });
  els.__panel = { style: {} };
  els["usage-chart"] = mkCanvas(800);
  els["usage-chart-note"] = { textContent: "" };
  els["member-usage-chart"] = mkCanvas(600);
  els["member-usage-chart-note"] = { textContent: "" };
  const sandbox = {
    console, Date, Math, JSON, Object, Array, Number, isFinite,
    window: { devicePixelRatio: 1, addEventListener() {} },
    document: {},
    $: (id) => els[id] || null,
    apiFetch: fetchImpl,
    detailMember: "worker-02",
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code + "\n;globalThis.__x = { CHART_COLORS, historySeries,"
    + " memberHistorySeries: typeof memberHistorySeries === 'function' ? memberHistorySeries : null,"
    + " memberUsageEmptyText: typeof memberUsageEmptyText === 'function' ? memberUsageEmptyText : null,"
    + " drawUsageChart, loadUsageHistory,"
    + " loadMemberUsageChart: typeof loadMemberUsageChart === 'function' ? loadMemberUsageChart : null,"
    + " redrawUsageCharts: typeof redrawUsageCharts === 'function' ? redrawUsageCharts : null,"
    + " colorFor };", sandbox);
  return { x: sandbox.__x, els, sandbox };
}
const HIST = [
  { member: "chovy", week_pct: 80, recorded_at: "2026-12-10T10:00:00+09:00", asof: "2026-12-10 10:00 任务 1 回报" },
  { member: "worker-01", week_pct: 70, recorded_at: "2026-12-10T10:00:00+09:00", asof: "2026-12-10 10:00 任务 2 回报" },
  { member: "worker-02", week_pct: 60, recorded_at: "2026-12-10T10:00:00+09:00", asof: "2026-12-10 10:00 任务 3 回报" },
  { member: "worker-02", week_pct: 68, recorded_at: "2026-12-11T18:45:00+09:00", asof: "2026-12-11 18:45 任务 4 回报" },
];

test("成员过滤：只留该成员系列，u.history 缺失不再必空（走接口数据）", () => {
  const { x } = chartSandbox(async () => { throw new Error("unused"); });
  assert.equal(typeof x.memberHistorySeries, "function", "无 memberHistorySeries（基线必空根因）");
  const s = x.memberHistorySeries(HIST, "worker-02");
  assert.equal(JSON.stringify(Object.keys(s)), JSON.stringify(["worker-02"]));
  assert.equal(JSON.stringify(s["worker-02"].map((p) => p.v)), "[60,68]");
  assert.equal(JSON.stringify(x.memberHistorySeries(HIST, "nobody")), "{}");
  assert.equal(JSON.stringify(x.memberHistorySeries(null, "worker-02")), "{}");
  assert.ok(!HTML.includes("historySeries(u.history"), "成员页仍读 u.history");
  assert.ok(HTML.includes("loadMemberUsageChart(m.name || detailMember)"));
});

test("接口三成员数据生成三条系列，chovy 有固定颜色且与两 worker 不同", () => {
  const { x } = chartSandbox(async () => { throw new Error("unused"); });
  const s = x.historySeries(HIST);
  assert.equal(JSON.stringify(Object.keys(s).sort()), JSON.stringify(["chovy", "worker-01", "worker-02"]));
  assert.ok(x.CHART_COLORS.chovy, "CHART_COLORS 无 chovy");
  assert.notEqual(x.CHART_COLORS.chovy, x.CHART_COLORS["worker-01"]);
  assert.notEqual(x.CHART_COLORS.chovy, x.CHART_COLORS["worker-02"]);
  assert.equal(x.colorFor("chovy", 0), x.CHART_COLORS.chovy);
});

test("空状态文案：无该成员数据时 note 与画布都有明确文案，不空白", async () => {
  const { x, els } = chartSandbox(async () => ({ ok: true, json: async () => HIST }));
  assert.equal(typeof x.loadMemberUsageChart, "function");
  await x.loadMemberUsageChart("ghost-member");
  // detailMember 桩为 worker-02，非当前成员的迟到结果应被丢弃；改桩再测
  const s2 = chartSandbox(async () => ({ ok: true, json: async () => [] }));
  s2.sandbox.detailMember = "worker-02";
  await s2.x.loadMemberUsageChart("worker-02");
  assert.match(s2.els["member-usage-chart-note"].textContent, /暂无 worker-02 的用量历史数据/);
  assert.match(s2.x.memberUsageEmptyText("worker-02"), /\/api\/usage\/history/);
});

test("接口失败：成员页显示读取失败文案而非空白画布", async () => {
  const { x, els } = chartSandbox(async () => { throw new Error("boom"); });
  await x.loadMemberUsageChart("worker-02");
  assert.match(els["member-usage-chart-note"].textContent, /用量历史读取失败：boom/);
});

test("成员页有数据：note 报采样点数", async () => {
  const { x, els } = chartSandbox(async () => ({ ok: true, json: async () => HIST }));
  await x.loadMemberUsageChart("worker-02");
  assert.match(els["member-usage-chart-note"].textContent, /共 2 个采样点/);
});

test("主曲线：有数据时面板不被隐藏；无数据时空状态文案可见（面板不藏）", async () => {
  const a = chartSandbox(async () => ({ ok: true, json: async () => HIST }));
  a.els.__panel.style.display = "none";
  await a.x.loadUsageHistory();
  assert.equal(a.els.__panel.style.display, "");
  assert.match(a.els["usage-chart-note"].textContent, /共 4 个采样点/);
  const b = chartSandbox(async () => ({ ok: true, json: async () => [] }));
  await b.x.loadUsageHistory();
  assert.notEqual(b.els.__panel.style.display, "none", "空状态连 note 一起被藏");
  assert.match(b.els["usage-chart-note"].textContent, /暂无历史数据/);
});

test("隐藏标签页绘制（clientWidth=0）不按假宽落笔，切回后按真实宽度重绘", () => {
  const { x, els } = chartSandbox(async () => { throw new Error("unused"); });
  els["usage-chart"].clientWidth = 0;
  const drawn = x.drawUsageChart(x.historySeries(HIST), "usage-chart");
  assert.equal(drawn, false, "隐藏时不应绘制");
  assert.equal(els["usage-chart"].width, 0, "隐藏时不应改画布位图宽");
  els["usage-chart"].clientWidth = 800;
  assert.equal(typeof x.redrawUsageCharts, "function");
  x.redrawUsageCharts();
  assert.equal(els["usage-chart"].width, 800, "切回后应按真实宽度重绘");
});

// ---- server 过审写回 ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task932-"));
fs.copyFileSync(path.resolve(SERVER_SRC), path.join(tmp, "server-under-test.mjs"));
fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { throw new Error('stub'); }\n"
  + "export function writeUsageFile() { throw new Error('stub'); }\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n");
const mod = await import(pathToFileURL(path.join(tmp, "server-under-test.mjs")).href);

function usageFixture() {
  return { alert_at_pct: 80, pause_at_pct: 95, members: [
    { name: "chovy", week_pct: 50, extra: "0% 已用，剩 1B", reset: "2026-12-14 00:46 JST", asof: "2026-12-10 10:00 任务 1 回报" },
    { name: "worker-02", week_pct: 60, extra: "0% 已用，剩 1B", reset: "2026-12-14 00:46 JST", asof: "2026-12-10 10:00 任务 3 回报" },
  ], history: [
    { member: "worker-02", week_pct: 60, asof: "2026-12-10 10:00 任务 3 回报", recorded_at: "2026-12-10T10:00:00+09:00" },
  ] };
}

test("过审写回：总管派发/带后缀标题的自报也更新 members 并追加 history", () => {
  assert.equal(typeof mod.applyApprovedUsageReport, "function", "无过审写回（基线）");
  const u = usageFixture();
  const r = mod.applyApprovedUsageReport(u, {
    id: 999, title: "用量自报（总管催报）", status: "done", assignee: "worker-02",
    result: "用量自报（2026-12-11 18:45 JST 查）：本周已用 68%；额外池 0% 已用，剩余 1B tokens；重置时间 2026-12-14 00:46 JST",
    updatedAt: "2026-12-11T09:50:00.000Z",
  }, Date.parse("2026-12-11T09:55:00.000Z"));
  assert.equal(r.status, "updated");
  const m = u.members.find((x) => x.name === "worker-02");
  assert.equal(m.week_pct, 68);
  assert.match(m.asof, /^2026-12-11 18:45 任务 999 回报$/);
  const pt = u.history[u.history.length - 1];
  assert.equal(pt.member, "worker-02");
  assert.equal(pt.week_pct, 68);
  assert.equal(pt.source_task, 999);
  assert.ok(pt.recorded_at.endsWith("+09:00"));
});

test("过审写回幂等：重复过审/stale 不重复追加 history", () => {
  const u = usageFixture();
  const task = { id: 999, title: "用量自报", status: "done", assignee: "worker-02",
    result: "本周已用 68%（2026-12-11 18:45 JST 查）", updatedAt: "2026-12-11T09:50:00.000Z" };
  assert.equal(mod.applyApprovedUsageReport(u, task).status, "updated");
  const n = u.history.length;
  const again = mod.applyApprovedUsageReport(u, task);
  assert.equal(again.status, "skipped");
  assert.equal(u.history.length, n);
  const stale = mod.applyApprovedUsageReport(u, { ...task, id: 1000,
    result: "本周已用 55%（2026-12-09 10:00 JST 查）" });
  assert.equal(stale.skipped, "stale-asof");
  assert.equal(u.history.length, n);
});

test("过审写回不误伤：非自报任务/未完成/解析不到百分比不改台账", () => {
  const u = usageFixture();
  const before = JSON.stringify(u);
  assert.equal(mod.applyApprovedUsageReport(u,
    { id: 1, title: "普通任务", status: "done", assignee: "worker-02", result: "本周已用 99%" }).skipped,
    "not-usage-report");
  assert.equal(mod.applyApprovedUsageReport(u,
    { id: 2, title: "用量自报", status: "claimed", assignee: "worker-02", result: "本周已用 99%" }).skipped,
    "not-usage-report");
  assert.equal(mod.applyApprovedUsageReport(u,
    { id: 3, title: "用量自报", status: "done", assignee: "worker-02", result: "查不到" }).status,
    "parse-failed");
  assert.equal(JSON.stringify(u), before);
});

test("告警/停派线未改：80/95 常量与判定仍在", () => {
  const src = fs.readFileSync(path.resolve(SERVER_SRC), "utf8");
  assert.match(src, /USAGE_FORECAST_WARN_PCT = 80/);
  assert.match(src, /USAGE_FORECAST_STOP_PCT = 95/);
});
