// #1367 重写 tests/test_435.mjs（B 类，14；#1267 队列
// 次件）。规格（#435）：用量突增卡片去重——detail 与派生
// 句「本周用量上涨 N 个百分点」完全相同时只留一行；
// detail 含该句另有补充时保留 detail、略派生行；该句
// 始终只出现一次。点数来源优先 points/rise/delta 字段，
// 无字段从 detail/title 文本解析；无突增显示空态；非
// warning/非用量突增不进卡片；成员与 detail 转义。
// 原测试绑 console-v45/v46 交付件（现行无此文件，
// ENOENT 失败）；本重写抽取 v191 同名函数测规格。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
// （缺省 ../console/console.html，tests/ 下直接可跑。）

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
const html = loadHtml();
function extractFn(name) {
  const re = new RegExp("(async\\s+)?function\\s+" + name + "\\s*\\(");
  const m = html.match(re);
  assert.ok(m, "函数 " + name + " 应存在");
  const start = m.index;
  let i = html.indexOf("{", start), depth = 0;
  for (; i < html.length; i++) {
    if (html[i] === "{") depth++;
    else if (html[i] === "}" && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error("函数 " + name + " 抽取失败");
}
const escLine = html.match(/const esc = [^\n]+/);
assert.ok(escLine, "esc 应存在");

const { spikePoints, usageSpikeHtml } = new Function(escLine[0] + "\n"
  + "const alertLevelHtml = () => '<span>warning</span>';\n"
  + extractFn("spikePoints") + "\n"
  + extractFn("usageSpikeHtml")
  + "\nreturn { spikePoints, usageSpikeHtml };")();
const count = (s, sub) => s.split(sub).length - 1;
const PHRASE = "本周用量上涨 12 个百分点";
const spike = (over = {}) => ({ level: "warning", kind: "用量突增",
  agent: "worker-02", points: 12, detail: PHRASE, ...over });

test("detail 与派生句相同时该句只出现一次", () => {
  const h = usageSpikeHtml([spike()]);
  assert.equal(count(h, PHRASE), 1);
  assert.match(h, /用量突增：worker-02/);
});

test("detail 含该句另有补充：保留 detail、略派生行，仍一次", () => {
  const detail = PHRASE + "（上一记录点 29%，最新 41%）";
  const h = usageSpikeHtml([spike({ detail })]);
  assert.equal(count(h, PHRASE), 1);
  assert.match(h, /上一记录点/);
});

test("detail 无该句时派生行与 detail 两行照旧", () => {
  const h = usageSpikeHtml([spike({ detail: "补充说明" })]);
  assert.equal(count(h, PHRASE), 1);
  assert.match(h, /补充说明/);
  const h2 = usageSpikeHtml([spike({ detail: "" })]);
  assert.equal(count(h2, PHRASE), 1);
});

test("点数来源：字段优先序与文本解析负面", () => {
  assert.equal(spikePoints({ points: 3, rise: 9, delta: 9 }), 3);
  assert.equal(spikePoints({ rise: 9, delta: 7 }), 9);
  assert.equal(spikePoints({ delta: 7 }), 7);
  assert.equal(spikePoints({ detail: "上涨 4.5 个百分点" }), 4.5);
  assert.equal(spikePoints({ title: "涨了 6 个百分点" }), 6);
  assert.equal(spikePoints({ detail: "无数字" }), null);
  assert.equal(spikePoints(null), null);
  const h = usageSpikeHtml([spike({ points: undefined,
    detail: PHRASE })]);
  assert.equal(count(h, PHRASE), 1, "文本解析点数后仍去重");
});

test("过滤与空态：非 warning/异类不进，无突增明说", () => {
  assert.match(usageSpikeHtml([]), /无突增/);
  assert.match(usageSpikeHtml(null), /无突增/);
  assert.match(usageSpikeHtml([spike({ level: "critical" })]), /无突增/);
  assert.match(usageSpikeHtml([spike({ kind: "用量增速" })]), /无突增/);
  assert.match(usageSpikeHtml([null, spike()]), /用量突增：worker-02/);
});

test("转义：成员与 detail 中的标记不原样进卡片", () => {
  const h = usageSpikeHtml([spike({ agent: "<b>x</b>",
    detail: "<script>1</script>" })]);
  assert.doesNotMatch(h, /<b>x<\/b>|<script>/);
  assert.match(h, /&lt;b&gt;x&lt;\/b&gt;/);
});
