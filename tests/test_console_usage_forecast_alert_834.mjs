// test_console_usage_forecast_alert_834.mjs — 用量预测触线告警（任务 #834）。
// 不联网、不调服务端；直接调用 server-v105.mjs 导出的 computeAlertsFromData
// （纯函数）断言预测触线分支；基线用 #824 的 computeUsageForecast 造数。
// 运行：node --test tests/test_console_usage_forecast_alert_834.mjs
// 缺省为 tests/ 上一级的 server-v105.mjs（#834 交付版，随控制台 v105 上线；
// 对基线复跑：FORECAST_SERVER=server-v103.mjs node --test tests/test_console_usage_forecast_alert_834.mjs
// （基线应至少 3 项失败：触 80% 出 warning、触 95% 出 critical、
//   指纹带预测值、95% 只出一条 critical、diff 只增告警相关行）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import os from "node:os"; // #1024

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_FILE = process.env.FORECAST_SERVER
  ? path.resolve(process.env.FORECAST_SERVER)
  : path.join(HERE, "..", "console", "server.mjs"); // #1024 缺省指现行版 server.mjs（原 server-v105.mjs 已删）
// #1024：现行 server.mjs import 同目录 server-usage-nudge-writeback.mjs；
// 复制到临时目录并放同名空桩再 import（沿 #1015/#819 口径），不产生写操作。
const importDir = fs.mkdtempSync(path.join(os.tmpdir(), "forecast-834-"));
fs.copyFileSync(SERVER_FILE, path.join(importDir, "server.mjs"));
fs.writeFileSync(path.join(importDir, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
  "export function writeUsageFile() {}\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n");
const { computeAlertsFromData, computeUsageForecast } =
  await import(pathToFileURL(path.join(importDir, "server.mjs")).href);

const H = 3600000;
// usage 夹具：member 当前 current%，resetHours 小时后重置；points 为
// [多少小时前, week_pct] 的历史点（24 小时窗口内两点可算增速）。
function usageFor(member, current, resetHours, points) {
  const now = Date.now();
  return {
    alert_at_pct: 80,
    pause_at_pct: 95,
    members: [{ name: member, week_pct: current,
      reset: new Date(now + resetHours * H).toISOString(),
      asof: new Date(now).toISOString() }],
    history: points.map(([agoH, pct]) => ({ member, week_pct: pct,
      recorded_at: new Date(now - agoH * H).toISOString(), asof: "x" })),
  };
}
const emptyData = () => ({ agents: [], tasks: [], events: [], messages: [], files: {} });
const forecastAlerts = (u) =>
  computeAlertsFromData(emptyData(), u).alerts.filter((a) => a.kind === "usage-forecast");
// 触 80% 夹具：当前 60%，20 小时前 40%→1 小时前 50%，增速 10/19≈0.53%/小时，
// 重置在 48 小时后，预测 60+0.53×48≈85.3%（触 80% 不触 95%）。
// 10 点内涨幅不触发突增（>10 才报）与增速（≥15 才报），当前 60% 不触发
// 接近线（≥70 才报），故只应出预测告警一条。
const WARN_USAGE = () => usageFor("worker-01", 60, 48, [[20, 40], [1, 50]]);
// 触 95% 夹具：当前 60%，20 小时前 30%→1 小时前 50%，增速 20/19≈1.05%/小时，
// 预测 60+1.05×48≈110.5% 封顶 100%（触 95%）。
const CRIT_USAGE = () => usageFor("worker-01", 60, 48, [[20, 30], [1, 50]]);

test("预测触 80% 线出 warning：预测 85.3%，仅一条 usage-forecast warning", () => {
  const u = WARN_USAGE();
  assert.equal(computeUsageForecast(u).members[0].forecast, 85.3);
  const found = forecastAlerts(u);
  assert.equal(found.length, 1);
  assert.equal(found[0].level, "warning");
  assert.equal(found[0].agent, "worker-01");
  assert.equal(found[0].forecastPct, 85.3);
  assert.match(found[0].title, /85\.3%/);
  assert.match(found[0].title, /80% 线/);
});

test("预测触 95% 线出 critical：预测封顶 100%，指纹带预测值", () => {
  const u = CRIT_USAGE();
  assert.equal(computeUsageForecast(u).members[0].forecast, 100);
  const found = forecastAlerts(u);
  assert.equal(found.length, 1);
  assert.equal(found[0].level, "critical");
  assert.equal(found[0].forecastPct, 100);
  assert.equal(found[0].fingerprint, "critical:usage-forecast:worker-01:100");
  assert.match(found[0].title, /95% 线/);
});

test("预测不触线不告警：预测 43.8%，无任何告警", () => {
  const u = usageFor("worker-01", 40, 24, [[20, 35], [1, 38]]);
  assert.equal(computeUsageForecast(u).members[0].forecast, 43.8);
  const { alerts } = computeAlertsFromData(emptyData(), u);
  assert.equal(alerts.length, 0);
});

test("预测为 null 不告警：历史不足两点，forecast 为 null", () => {
  const u = usageFor("worker-01", 50, 48, [[1, 50]]);
  assert.equal(computeUsageForecast(u).members[0].forecast, null);
  assert.equal(forecastAlerts(u).length, 0);
});

test("增速为零不告警：两点持平，forecast 取当前值 50%", () => {
  const u = usageFor("worker-01", 50, 48, [[20, 50], [1, 50]]);
  const f = computeUsageForecast(u).members[0];
  assert.equal(f.ratePerHour, 0);
  assert.equal(f.forecast, 50);
  assert.equal(forecastAlerts(u).length, 0);
});

test("增速为负不告警：用量下降，forecast 取当前值 50%", () => {
  const u = usageFor("worker-01", 50, 48, [[20, 60], [1, 50]]);
  const f = computeUsageForecast(u).members[0];
  assert.ok(f.ratePerHour < 0);
  assert.equal(f.forecast, 50);
  assert.equal(forecastAlerts(u).length, 0);
});

test("指纹带预测值：同一预测值指纹不变，预测值变化是新指纹", () => {
  const a = forecastAlerts(WARN_USAGE());
  const b = forecastAlerts(WARN_USAGE());
  assert.equal(a.length, 1);
  assert.equal(a[0].fingerprint, "warning:usage-forecast:worker-01:85.3");
  assert.equal(b[0].fingerprint, a[0].fingerprint);
  // 另一组历史：当前 60%，20 小时前 42%→1 小时前 50%，预测 80.2%。
  const c = forecastAlerts(usageFor("worker-01", 60, 48, [[20, 42], [1, 50]]));
  assert.equal(c.length, 1);
  assert.equal(c[0].forecastPct, 80.2);
  assert.equal(c[0].fingerprint, "warning:usage-forecast:worker-01:80.2");
  assert.notEqual(c[0].fingerprint, a[0].fingerprint);
});

test("触 95% 时只出一条 critical，不另出重复 warning", () => {
  const found = forecastAlerts(CRIT_USAGE());
  assert.equal(found.length, 1);
  assert.equal(found[0].level, "critical");
});

test("node --check 通过：server.mjs 语法有效", () => {
  execFileSync(process.execPath, ["--check", SERVER_FILE], { encoding: "utf8" });
});

test("现行版接线：computeAlertsFromData 含 usage-forecast 预测触线分支", () => {
  // #1024：原与 server-v103.mjs 基线逐行 diff，基线已删，改查现行 server.mjs 接线。
  const src = fs.readFileSync(SERVER_FILE, "utf8");
  assert.ok(src.includes("任务 #834：用量预测触线"), "应含 #834 预测触线段");
  assert.ok(src.includes('kind: "usage-forecast"'), "应推送 usage-forecast 告警");
  assert.ok(/const fc = computeUsageForecast\(usage[,)]/.test(src), "应复用 computeUsageForecast");
  assert.ok(src.includes('a.kind === "usage-forecast" && Number.isFinite(a.forecastPct)'),
    "指纹应带预测值");
});
