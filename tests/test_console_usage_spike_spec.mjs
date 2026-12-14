// #1290 重写 tests/test_console_usage_spike.mjs（B 类，src_asserts 28）。
// 规格（#352/#435/#775 用量突增卡片）：只渲染 level=warning 且
// kind=用量突增 的告警；上涨点数来源优先级 points>rise>delta>
// detail/title 文本解析；无突增显示空态且不漏其他告警；detail
// 与派生行去重（相同只留一行、包含时不重复）；成员名/detail
// 转义。原测试钉死 console-usage-spike.html/console-base.html
// 基线文件、逐字节 diff 还原、接线源码字面量与固定文案，对现行
// v191 直接 ENOENT，属钉版本变更探测器。本重写抽现行
// spikePoints/usageSpikeHtml 实跑构造告警，期望手算推导。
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
  assert.ok(escLine, "esc 应存在");
  const code = [escLine,
    extractFn(html, "alertLevelHtml"),
    extractFn(html, "spikePoints"),
    extractFn(html, "usageSpikeHtml"),
    "return { spikePoints, usageSpikeHtml };"].join("\n");
  return new Function(code)();
}
const spike = (over = {}) => ({ level: "warning", kind: "用量突增",
  agent: "worker-01", title: "用量突增", detail: "", ...over });

test("spikePoints 来源优先级与文本解析（手算）", () => {
  const { spikePoints } = makeUi();
  assert.equal(spikePoints(spike({ points: 15, rise: 9,
    detail: "上涨 12 个百分点" })), 15, "points 优先");
  assert.equal(spikePoints(spike({ rise: 9, delta: 7 })), 9);
  assert.equal(spikePoints(spike({ delta: 7 })), 7);
  assert.equal(spikePoints(spike({
    detail: "从 30% 涨到 42%，上涨 12 个百分点" })), 12);
  assert.equal(spikePoints(spike({
    title: "突增 3.5 个百分点" })), 3.5, "小数点数");
  assert.equal(spikePoints(spike({ detail: "无数字" })), null);
  assert.equal(spikePoints(null), null);
  assert.equal(spikePoints(spike({ points: 0 })), 0, "0 是有效点数");
});

test("卡片过滤：只 warning+用量突增，空态不漏其他告警", () => {
  const { usageSpikeHtml } = makeUi();
  const html = usageSpikeHtml([
    spike({ agent: "甲员", points: 12 }),
    spike({ level: "critical", agent: "乙员", points: 20 }),
    spike({ kind: "用量告警", agent: "丙员", points: 9 }),
    null,
  ]);
  assert.ok(html.includes("甲员") && html.includes("12 个百分点"));
  assert.ok(!html.includes("乙员") && !html.includes("丙员"));
  for (const empty of [[], null, undefined,
    [spike({ kind: "其他", agent: "丁员" })]]) {
    const out = usageSpikeHtml(empty);
    assert.ok(out.length > 0 && !out.includes("丁员"),
      "无突增应空态且不渲染其他告警");
  }
});

test("detail 去重：与派生行相同/包含时该句只出现一次", () => {
  const { usageSpikeHtml } = makeUi();
  const same = usageSpikeHtml([spike({ points: 12,
    detail: "本周用量上涨 12 个百分点" })]);
  assert.equal((same.match(/本周用量上涨 12 个百分点/g) || []).length, 1);
  const has = usageSpikeHtml([spike({ points: 12,
    detail: "本周用量上涨 12 个百分点（10% → 22%）" })]);
  assert.equal((has.match(/本周用量上涨 12 个百分点/g) || []).length, 1);
  assert.ok(has.includes("10% → 22%"), "补充信息保留");
  const plain = usageSpikeHtml([spike({ points: 12,
    detail: "上一记录点 10%，最新 22%" })]);
  assert.ok(plain.includes("本周用量上涨 12 个百分点"));
  assert.ok(plain.includes("上一记录点 10%"), "无关 detail 两行照旧");
});

test("转义与成员名回退边界", () => {
  const { usageSpikeHtml } = makeUi();
  const evil = usageSpikeHtml([spike({
    agent: "<img src=x onerror=alert(1)>", points: 12,
    detail: "上涨 <b>加粗</b>" })]);
  assert.ok(!evil.includes("<img src=x") && evil.includes("&lt;img"));
  assert.ok(!evil.includes("<b>加粗</b>"));
  const fallback = usageSpikeHtml([
    { level: "warning", kind: "用量突增", member: "戊员", points: 1 },
    { level: "warning", kind: "用量突增", points: 2 },
  ]);
  assert.ok(fallback.includes("戊员"), "agent 缺失回退 member");
  assert.ok(fallback.includes("—"), "全缺失占位不崩");
});
