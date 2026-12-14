// #1297 重写 tests/test_console_fix_batch1_936.mjs（B 类，src_asserts 27）。
// 规格（#936 修复批一，前端面）：用量预测行须区分无重置/格式无法解析/
// 重置已过/历史不足且不预测，正常预测报当前/增速/重置时约值与触
// 80/95 线判定；告警 kind 中文为主、英文小字，未知 kind 原样转义；
// 总览诊断行未知时明说暂无结果且不影响使用，已知时报手算计数。
// 原测试钉死 server.mjs/console 基线文件、CSS 声明与文案字面量、
// id 存在性，逻辑写反只要字面量还在就绿；对 v191 实跑 ENOENT。
// 本重写抽现行函数实跑构造数据，期望手算。服务端 parseUsageResetMs/
// computeUsageForecast 与结构 id 未搬运（见报告）。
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
function sliceBetween(src, a, b) {
  const i = src.indexOf(a), j = src.indexOf(b, i);
  assert.ok(i >= 0 && j > i, `片段 ${a} 应存在`);
  return src.slice(i, j);
}

function makeApi() {
  const html = loadHtml();
  const escLine = html.split("\n").find((l) => l.startsWith("const esc = "));
  assert.ok(escLine, "esc 应存在");
  const code = [escLine,
    sliceBetween(html, "const fmtTimeAbs = ", "const fmtTimeRel = "),
    sliceBetween(html, "const fmtNum = ", "const fmtBytes = "),
    sliceBetween(html, "const ALERT_KIND_ZH = ", "function alertKindLabel"),
    html.split("\n").find((l) => l.startsWith("const BOOT_TUNNEL_SUMMARY_MAX = ")),
    ...["usageForecastLine", "alertKindLabel", "depCooldownJst",
      "depCooldownModel", "depCooldownLineText", "bootTunnelJst",
      "bootTunnelRedact", "bootTunnelModel", "bootTunnelLineText",
    ].map((n) => extractFn(html, n)),
    "return { usageForecastLine, alertKindLabel, depCooldownModel,",
    "  depCooldownLineText, bootTunnelModel, bootTunnelLineText };",
  ].join("\n");
  return new Function(code)();
}
test("预测行：不可预测四态区分且明说不预测", () => {
  const a = makeApi();
  const base = { member: "m-x", current: 42 };
  assert.ok(a.usageForecastLine({ ...base, status: "no-reset" }).includes("台账无重置时间"));
  const unp = a.usageForecastLine({ ...base, status: "reset-unparseable", reset: "下周一" });
  assert.ok(unp.includes("重置时间格式无法解析") && unp.includes("下周一"));
  assert.ok(a.usageForecastLine({ ...base, status: "reset-passed" }).includes("重置时间已过"));
  assert.ok(a.usageForecastLine({ ...base, status: "insufficient-history" }).includes("历史不足"));
  for (const s of ["no-reset", "reset-unparseable", "reset-passed", "insufficient-history"])
    assert.ok(a.usageForecastLine({ ...base, status: s }).includes("不预测"), s);
  // 负面/边界：无当前用量、未知状态不冒充预测
  assert.ok(a.usageForecastLine({ member: "m-y", current: null, status: "ok" }).includes("无当前用量"));
  const unk = a.usageForecastLine({ ...base, status: "whatever" });
  assert.ok(unk.includes("m-x") && unk.includes("42.0%") && !unk.includes("重置时约"));
});
test("预测行：触线判定由构造标志推导（80/95/不触/无增长）", () => {
  const a = makeApi();
  const ok = (extra) => a.usageForecastLine({ member: "m", current: 60,
    status: "ok", ratePerHour: 1.5, forecast: 85, ...extra });
  assert.ok(ok({ willHit80: true }).includes("将触 80% 线"));
  assert.ok(ok({ willHit80: true, willHit95: true, forecast: 97 }).includes("将触 95% 线"));
  assert.ok(ok({}).includes("不触线") && ok({}).includes("85.0%"));
  const flat = a.usageForecastLine({ member: "m", current: 30, status: "no-growth",
    ratePerHour: 0, forecast: 30 });
  assert.ok(flat.includes("不触线") && flat.includes("30.0%"));
});
test("告警 kind：已知中文+英文小字，未知原样且转义", () => {
  const a = makeApi();
  const known = a.alertKindLabel("task-queued-long");
  assert.ok(known.includes("任务排队过久") && known.includes("task-queued-long"));
  const unk = a.alertKindLabel("weird-<b>kind</b>");
  assert.ok(!unk.includes("<b>kind</b>") && unk.includes("&lt;b&gt;"));
  assert.ok(!a.alertKindLabel("").includes("undefined"));
  assert.ok(!a.alertKindLabel(null).includes("null"));
});
test("总览诊断行：未知明说暂无结果，已知报手算计数与脱敏", () => {
  const a = makeApi();
  assert.ok(a.depCooldownLineText(null).includes("暂无判定结果"));
  assert.ok(a.depCooldownLineText({ pendingCooldown: -1, adoptable: 0,
    exceptionMissingBasis: 0, checkedAt: "2026-01-01T00:00:00Z" }).includes("暂无判定结果"),
    "负计数为坏数据，不得当已知");
  const dep = a.depCooldownModel({ pendingCooldown: 2, adoptable: 3,
    exceptionMissingBasis: 4, checkedAt: "2026-01-01T00:00:00Z" });
  assert.equal(dep.exceptionCount, 6, "手算 2+4");
  const depLine = a.depCooldownLineText(dep);
  assert.ok(depLine.includes("待观察 2") && depLine.includes("可清理 3") && depLine.includes("缺依据 4"));
  assert.ok(a.bootTunnelLineText(null).includes("暂无结果"));
  assert.ok(a.bootTunnelLineText({ at: "2026-01-01T00:00:00Z", result: "MAYBE",
    summary: "x" }).includes("暂无结果"), "非法 result 按未知");
  const boot = a.bootTunnelModel({ at: "2026-01-01T00:00:00Z", result: "fail",
    summary: "token=FAKESECRET123 down" });
  assert.equal(boot.exception, true);
  assert.ok(!boot.summary.includes("FAKESECRET123"), "摘要须脱敏");
  assert.ok(a.bootTunnelLineText(boot).includes("FAIL"));
});
