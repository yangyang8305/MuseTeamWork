// #1356 重写 tests/test_console_usage_freshness.mjs
// （B 类，src_asserts 16）。
// 规格（#585）：用量台账新鲜度——asof 按东京时间解析，超
// 24 小时过期、恰好 24 小时不算过期、未来新鲜；解析不到/
// 缺失/非法日期为未知；徽标过期醒目、新鲜默认、未知警告。
// 原测试绑交付件 console-usage-freshness.html 与 CDP 高度
// 阈值（现行 v191 无此文件，失败）；本重写抽取 v191 同名
// 函数测判定规格。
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
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  let i = html.indexOf("{", start), depth = 0;
  for (; i < html.length; i++) {
    if (html[i] === "{") depth++;
    else if (html[i] === "}" && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
const staleMs = html.match(/const USAGE_STALE_MS = ([^;]+);/);
assert.ok(staleMs, "USAGE_STALE_MS 应存在");
const { usageFreshness, usageFreshnessBadge, USAGE_STALE_MS } =
  new Function(`const USAGE_STALE_MS = ${staleMs[1]};\n` +
    extractFn("usageFreshness") + "\n" +
    extractFn("usageFreshnessBadge") +
    "\nreturn { usageFreshness, usageFreshnessBadge, USAGE_STALE_MS };")();
// 东京墙钟 2027-02-02 09:00 = UTC 2027-02-02 00:00
const NOW = Date.UTC(2027, 1, 2, 0, 0, 0);

test("阈值规格：24 小时量级", () => {
  assert.ok(USAGE_STALE_MS >= 12 * 3600000);
  assert.ok(USAGE_STALE_MS <= 48 * 3600000);
});

test("新鲜/过期/恰好 24 小时边界（东京时间）", () => {
  assert.equal(usageFreshness("2027-02-02 08:00", NOW), "fresh");
  assert.equal(usageFreshness("2027-02-01 09:00", NOW), "fresh",
    "恰好 24 小时不算过期");
  assert.equal(usageFreshness("2027-02-01 08:59", NOW), "stale");
  assert.equal(usageFreshness("2027-01-30 09:00", NOW), "stale");
  assert.equal(usageFreshness("2027-02-02 09:00:30 JST", NOW), "fresh",
    "带秒与后缀可解析");
  assert.equal(usageFreshness("2027-02-03 09:00", NOW), "fresh",
    "未来时间新鲜");
});

test("未知负面：缺失/解析不到/非法日期", () => {
  for (const bad of [null, undefined, "", "昨天", "2027-13-01 09:00",
      "2027-02-30 09:00", "2027-02-01 25:00", "2027-02-01"]) {
    assert.equal(usageFreshness(bad, NOW), "unknown", String(bad));
  }
});

test("徽标三态可区分", () => {
  // 徽标按真实当前时间算，用相对现在构造 asof（东京墙钟）
  const jst = (msAgo) => new Date(Date.now() - msAgo + 9 * 3600000)
    .toISOString().slice(0, 16).replace("T", " ");
  assert.match(usageFreshnessBadge(jst(3600000)), /新鲜/);
  assert.match(usageFreshnessBadge(jst(48 * 3600000)), /过期/);
  assert.match(usageFreshnessBadge(""), /未知/);
  assert.match(usageFreshnessBadge(jst(48 * 3600000)), /badge--bad/);
  assert.match(usageFreshnessBadge(""), /badge--warn/);
});

test("边界：asof 带自由文本后缀仍取开头时间", () => {
  assert.equal(usageFreshness("2027-02-01 08:00（手动更新）", NOW),
    "stale");
  assert.equal(usageFreshness("数据时间 2027-02-02 08:00", NOW),
    "fresh");
});
