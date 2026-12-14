// tests/test_console_fix_batch1_936.mjs — 任务 #936 修复批一。
// 运行：node --test tests/test_console_fix_batch1_936.mjs
// 基线对照：TEST_CONSOLE_HTML=<console-v120.html> TEST_SERVER_SRC=<server-v114.mjs> 同命令（应多项失败）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task936-"));
fs.copyFileSync(path.resolve(SERVER_SRC), path.join(tmp, "server-under-test.mjs"));
fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback(){throw new Error('stub')}\n"
  + "export function writeUsageFile(){throw new Error('stub')}\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n"
  + "export function parseUsageReport(){return null}\n"
  + "export function findReportText(){return null}\n");
const mod = await import(pathToFileURL(path.join(tmp, "server-under-test.mjs")).href);

test("问题1 reset 三格式都能解析（JST/UTC/ISO），垃圾回 NaN", () => {
  assert.equal(typeof mod.parseUsageResetMs, "function", "基线无 parseUsageResetMs");
  const jst = mod.parseUsageResetMs("2026-12-14 00:46 JST");
  assert.equal(new Date(jst).toISOString(), "2026-12-13T15:46:00.000Z");
  assert.equal(mod.parseUsageResetMs("2026-12-13 15:46 UTC"), jst);
  assert.equal(mod.parseUsageResetMs("2026-12-13T15:46:00.000Z"), jst);
  assert.equal(mod.parseUsageResetMs("2026-12-14 00:46"), jst);
  assert.ok(Number.isNaN(mod.parseUsageResetMs("下周一")));
  assert.ok(Number.isNaN(mod.parseUsageResetMs("")));
});

test("问题1 forecast：台账三成员 JST reset 不再全是 no-reset", () => {
  const now = Date.parse("2026-12-11T09:00:00.000Z");
  const usage = { alert_at_pct: 80, pause_at_pct: 95,
    members: ["chovy", "worker-01", "worker-02"].map((name, i) => ({
      name, week_pct: 60 + i * 5, reset: "2026-12-14 00:46 JST",
      asof: "2026-12-11 18:00 任务 1 回报" })),
    history: ["chovy", "worker-01", "worker-02"].flatMap((name, i) => [
      { member: name, week_pct: 50 + i * 5, recorded_at: "2026-12-11T10:00:00+09:00" },
      { member: name, week_pct: 60 + i * 5, recorded_at: "2026-12-11T18:00:00+09:00" }]) };
  const out = mod.computeUsageForecast(usage, now);
  for (const m of out.members) {
    assert.notEqual(m.status, "no-reset", m.member);
    assert.notEqual(m.status, "reset-unparseable", m.member);
    assert.equal(typeof m.forecast, "number", m.member);
  }
  const bad = mod.computeUsageForecast({ members: [{ name: "x", week_pct: 10, reset: "下周一" }],
    history: [{ member: "x", week_pct: 5, recorded_at: "2026-12-11T10:00:00+09:00" },
              { member: "x", week_pct: 10, recorded_at: "2026-12-11T18:00:00+09:00" }] }, now);
  assert.equal(bad.members[0].status, "reset-unparseable");
});

test("问题1 前端文案区分无重置/无法解析/已过", () => {
  assert.match(HTML, /reset-unparseable/);
  assert.match(HTML, /重置时间格式无法解析/);
  assert.match(HTML, /台账无重置时间/);
  assert.match(HTML, /重置时间已过/);
});

test("问题5/D2 总览告警面板改一句话摘要，列表已删", () => {
  assert.ok(!HTML.includes('id="ov-alert-list"'), "总览告警列表仍在");
  assert.match(HTML, /详情只在告警页/);
});

test("问题19/D3 左下只留连接状态，seq 只留顶栏一处且换主人语言", () => {
  assert.ok(!HTML.includes("中转 seq"), "中转 seq 术语仍在");
  assert.match(HTML, /数据序号/);
  assert.match(HTML, /\$\('ws'\)\.textContent = '已连接'/);
});

test("D4 最近动态只留总览，用量页该面板已删", () => {
  assert.ok(!HTML.includes('id="events"'), "用量页最近动态仍在");
  assert.ok(HTML.includes('id="ov-events"'));
});

test("问题8/D6 导出报表只留用量页，看板改链接注明内容", () => {
  assert.ok(!HTML.includes('id="report-btn-board"'));
  assert.ok(HTML.includes('id="report-btn-usage"'));
  assert.match(HTML, /周报表（任务与用量汇总）在用量页导出/);
});

test("问题13 用量表合并时间列+固定布局，催报列在", () => {
  assert.match(HTML, /重置 \/ 数据时间/);
  assert.match(HTML, /data-table--usage\{width:100%;table-layout:fixed\}/);
  assert.ok(!HTML.includes("<th>重置时间</th><th>数据时间</th>"));
});

test("问题18 告警 kind 中文映射，英文作小字", () => {
  assert.match(HTML, /ALERT_KIND_ZH/);
  assert.match(HTML, /'usage-near': '用量接近警戒线'/);
  assert.match(HTML, /'task-queued-long': '任务排队过久'/);
  assert.match(HTML, /alertKindLabel\(h\.kind\)/);
});

test("问题4 总览裸术语换主人语言并解释未知影响", () => {
  assert.ok(!HTML.includes("依赖冷却判定未知"));
  assert.ok(!HTML.includes("开机自检未知"));
  assert.match(HTML, /旧文件清理核查：暂无判定结果（不影响派活/);
  assert.match(HTML, /开机自检：暂无结果/);
});

test("告警线 80/95 未改", () => {
  const src = fs.readFileSync(path.resolve(SERVER_SRC), "utf8");
  assert.match(src, /USAGE_FORECAST_WARN_PCT = 80/);
  assert.match(src, /USAGE_FORECAST_STOP_PCT = 95/);
});
