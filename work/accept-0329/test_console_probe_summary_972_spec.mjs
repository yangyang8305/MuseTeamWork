// #1305 重写 tests/test_console_probe_summary_972.mjs（B 类，src_asserts 22）。
// 规格（#972/#970）：总览探针行读 probe-summary.json，三服务
// （ghostbus/fleet-ws/fleet-console）24h count/p95/抖动；样本不足
// 只显示「样本不足」不编 p95/抖动假数字；文件缺失/坏 JSON/字段
// 缺失或非法显示「未知」不报错；generatedAt 超 2 小时标过期
// （恰 2 小时不算）；任一服务 p95>1000 或抖动>500 标红并进异常
// 计数（恰在阈值不算）；生成时间以 JST 显示。原测试行为断言在位
// 但夹带源码接线字面量与样式位置断言（现网样式已移入 CSS 规则，
// 原测试对 v191 1 红）。本重写抽现行模型/渲染/加载函数以构造
// 数据实跑，期望全部手算（新数值/新时刻），加载竞态与失败路径
// 以桩接口验行为，不再断言源码文本。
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
function extractConst(src, name) {
  const line = src.split("\n").find((l) => l.startsWith(`const ${name} =`));
  assert.ok(line, `常量 ${name} 应存在`);
  return line;
}
function extractArrow(src, name) { // const name = t => { ... };
  const start = src.indexOf(`const ${name} =`);
  assert.ok(start >= 0, `${name} 应存在`);
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1) + ";";
  }
  throw new Error(`${name} 抽取失败`);
}
function makeApi() {
  const html = loadHtml();
  const stub = { apiCalls: [], rendered: 0, excRendered: 0,
    apiImpl: async () => ({ ok: true, text: async () => "{}" }) };
  const els = {};
  const code = [
    extractArrow(html, "fmtTimeAbs"),
    extractConst(html, "PROBE_SUMMARY_PATH"),
    extractConst(html, "PROBE_SUMMARY_SERVICES"),
    extractConst(html, "PROBE_SUMMARY_STALE_MS"),
    extractConst(html, "PROBE_P95_LIMIT_MS"),
    extractConst(html, "PROBE_JITTER_LIMIT_MS"),
    extractFn(html, "probeSummaryFmtMs"),
    extractFn(html, "probeSummaryService"),
    extractFn(html, "probeSummaryModel"),
    extractFn(html, "probeSummaryParse"),
    extractFn(html, "probeSummaryServiceText"),
    extractFn(html, "probeSummaryLineText"),
    extractFn(html, "probeSummaryLineHtml"),
    "let probeSummaryRaw = null; let probeSummaryReq = 0;",
    "const $ = (id) => els[id] || (els[id] = { innerHTML: '' });",
    "const ovDiagValueHtml = (label, html) => html;",
    "const renderExceptionZone = () => { stub.excRendered++; };",
    "const apiFetch = (url) => { stub.apiCalls.push(url); return stub.apiImpl(url); };",
    extractFn(html, "renderProbeSummaryLine"),
    extractFn(html, "loadProbeSummary"),
    "return { probeSummaryModel, probeSummaryParse, probeSummaryLineText,",
    "  probeSummaryLineHtml, loadProbeSummary, PROBE_SUMMARY_PATH,",
    "  getRaw: () => probeSummaryRaw };",
  ].join("\n");
  const api = new Function("stub", "els", code)(stub, els);
  api.stub = stub; api.els = els;
  return api;
}
// 手算夹具：NOW=2026-12-14T03:00:00Z；生成 02:30Z = JST 11:30（UTC+9）
const NOW = Date.parse("2026-12-14T03:00:00Z");
const fresh = () => ({
  generatedAt: "2026-12-14T02:30:00Z", windowHours: 24,
  services: {
    ghostbus: { count: 7, p95Ms: 123.26, jitterMs: 45.04, insufficient: false },
    "fleet-ws": { count: 8, p95Ms: 200, jitterMs: 0, insufficient: false },
    "fleet-console": { count: 1, p95Ms: 999.9, jitterMs: 499.9, insufficient: false },
  },
});

test("正常：三服务数值一位小数手算、JST 时刻、不标过期不进异常", () => {
  const api = makeApi();
  const m = api.probeSummaryModel(fresh(), NOW);
  assert.equal(m.known, true); assert.equal(m.stale, false);
  assert.equal(m.exception, false); assert.equal(m.exceptionCount, 0);
  const line = api.probeSummaryLineText(m);
  // 手算：123.26→123.3，45.04→45，200→200，0→0；02:30Z+9h=11:30 JST
  assert.ok(line.includes("2026-12-14 11:30:00 JST"), line);
  assert.ok(line.includes("ghostbus count 7 · p95 123.3ms · 抖动 45ms"), line);
  assert.ok(line.includes("fleet-ws count 8 · p95 200ms · 抖动 0ms"), line);
  assert.ok(line.includes("fleet-console count 1 · p95 999.9ms · 抖动 499.9ms"), line);
  assert.ok(!line.includes("已过期"));
  assert.ok(!api.probeSummaryLineHtml(m).includes("text-err"));
});

test("过期边界：恰 2 小时不算、超 1ms 算、未来时刻不算", () => {
  const api = makeApi();
  const at = (iso) => { const d = fresh(); d.generatedAt = iso;
    return api.probeSummaryModel(d, NOW); };
  assert.equal(at("2026-12-14T01:00:00Z").stale, false, "恰 2 小时");
  const over = at("2026-12-14T00:59:59.999Z");
  assert.equal(over.stale, true, "超 2 小时 1ms");
  assert.ok(api.probeSummaryLineText(over).includes("已过期"));
  assert.match(api.probeSummaryLineHtml(over), /badge badge--bad">已过期/);
  assert.equal(at("2026-12-14T04:00:00Z").stale, false, "未来时刻不标过期");
});

test("阈值边界：恰 1000/500 不标红，任一超限标红且异常计数手算", () => {
  const api = makeApi();
  const d = fresh();
  d.services.ghostbus = { count: 9, p95Ms: 1000, jitterMs: 500, insufficient: false };
  assert.equal(api.probeSummaryModel(d, NOW).exception, false, "恰在阈值");
  d.services.ghostbus.p95Ms = 1000.1;                       // p95 超
  d.services["fleet-ws"].jitterMs = 500.1;                 // 抖动超
  d.services["fleet-console"] = { count: 9, p95Ms: 5000, jitterMs: 5000, insufficient: true };
  const m = api.probeSummaryModel(d, NOW);
  assert.equal(m.exception, true);
  assert.equal(m.exceptionCount, 2, "样本不足不进异常计数");
  const h = api.probeSummaryLineHtml(m);
  assert.ok(h.includes('<span class="text-err">ghostbus count 9'), h);
  assert.ok(h.includes('<span class="text-err">fleet-ws count 8'), h);
  assert.ok(!h.includes('<span class="text-err">fleet-console'), h);
});

test("负面：样本不足不编数字；缺失/坏数据/非法数值显示未知不报错", () => {
  const api = makeApi();
  const d = fresh();
  d.services.ghostbus = { count: 3, p95Ms: 8888, jitterMs: 8888, insufficient: true };
  d.services["fleet-ws"] = { p95Ms: null, jitterMs: null, insufficient: true };
  const line = api.probeSummaryLineText(api.probeSummaryModel(d, NOW));
  assert.ok(line.includes("ghostbus 样本不足（count 3）"), line);
  assert.ok(!/ghostbus[^；]*p95/.test(line), "样本不足不得显示假 p95");
  assert.ok(line.includes("fleet-ws 样本不足"), line);
  assert.ok(line.includes("fleet-console count 1"), "其余服务照常");
  const UNKNOWN = "探针 24h p95/抖动：未知";
  assert.equal(api.probeSummaryLineText(api.probeSummaryModel(null, NOW)), UNKNOWN);
  assert.equal(api.probeSummaryLineText(api.probeSummaryParse("{oops", NOW)), UNKNOWN);
  assert.equal(api.probeSummaryLineText(api.probeSummaryParse("[]", NOW)), UNKNOWN);
  for (const bad of [{ services: fresh().services },
                     { generatedAt: "not-a-date", services: fresh().services },
                     { generatedAt: fresh().generatedAt, services: [] }])
    assert.equal(api.probeSummaryModel(bad, NOW).known, false);
  const e = fresh();
  e.services.ghostbus = { count: -1, p95Ms: "123", jitterMs: 45, insufficient: false };
  e.services["fleet-ws"] = { count: 2.5, p95Ms: NaN, jitterMs: Infinity, insufficient: false };
  delete e.services["fleet-console"];
  const el = api.probeSummaryLineText(api.probeSummaryModel(e, NOW));
  assert.ok(el.includes("ghostbus 未知") && el.includes("fleet-ws 未知") &&
            el.includes("fleet-console 未知"), el);
  assert.equal(api.probeSummaryModel(e, NOW).exceptionCount, 0, "非法数值不进异常");
});

test("加载：读固定文件渲染并刷新异常区；失败/坏 JSON 显示未知；旧请求不覆盖新结果", async () => {
  const api = makeApi();
  assert.equal(api.PROBE_SUMMARY_PATH, "probe-summary.json");
  api.stub.apiImpl = async () => ({ ok: true,
    text: async () => JSON.stringify(fresh()) });
  await api.loadProbeSummary();
  assert.deepEqual(api.stub.apiCalls,
    ["/api/ws/file?path=probe-summary.json"], "复用现有文件接口读固定文件");
  assert.ok(api.els["ov-probe-summary"].innerHTML.includes("ghostbus count 7"));
  assert.equal(api.stub.excRendered, 1, "渲染后刷新异常区");
  api.stub.apiImpl = async () => ({ ok: false, text: async () => "" });
  await api.loadProbeSummary();
  assert.equal(api.getRaw(), null);
  assert.ok(api.els["ov-probe-summary"].innerHTML.includes("未知"));
  api.stub.apiImpl = async () => { throw new Error("net down"); };
  await api.loadProbeSummary();
  assert.equal(api.getRaw(), null, "网络失败显示未知不崩");
  // 竞态：先发的慢请求后回来，不得覆盖后发请求的结果
  let releaseSlow;
  const slow = new Promise((r) => { releaseSlow = r; });
  let call = 0;
  api.stub.apiImpl = () => (++call === 1)
    ? slow.then(() => ({ ok: true, text: async () => JSON.stringify(
        { ...fresh(), services: { ghostbus: { count: 111, p95Ms: 1, jitterMs: 1, insufficient: false } } }) }))
    : Promise.resolve({ ok: true, text: async () => JSON.stringify(fresh()) });
  const p1 = api.loadProbeSummary();
  await api.loadProbeSummary();
  releaseSlow(); await p1;
  assert.ok(api.els["ov-probe-summary"].innerHTML.includes("ghostbus count 7"),
    "旧请求结果不得覆盖新结果");
  assert.ok(!api.els["ov-probe-summary"].innerHTML.includes("count 111"));
});
