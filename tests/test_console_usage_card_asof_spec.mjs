// #1313 重写 tests/test_console_usage_card_asof.mjs（B 类，src_asserts 21）。
// 规格（#693）：成员卡用量行显示数据时间 asof 原文；asof 按东京墙钟
// 解析，距今超过 24 小时加弱提示「数据过期」标记（badge--warn，非
// 大面积红色），24 小时内不加；解析失败/缺失只显原文或占位、不报错
// 不加标记；week_pct 与用量条宽度照原值（条宽封顶 100、下限 0）；
// 用量行不新增块级元素。原测试对 v191 已跑不绿：renderAgents 新增
// 在岗率依赖 fmtNum/fmtPct，原沙箱未桩，6/8 项 ReferenceError；且
// 百分比口径已演进为一位小数（#1040 fmtPct），原断言「35%」与现行
// 规格不符；另含 CDP 高度实测与「不新增 CSS 规则」源码断言（变更
// 探测）。本重写实跑 usageFreshness/usageCardAsof/renderAgents，
// 期望手算构造（固定注入时刻、新成员名、新数值、注入样本），不抄
// 实现输出，不绑历史文件名。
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
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
function extractConst(src, name) {
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `常量 ${name} 应存在`);
  // 箭头函数常量可能跨行：花括号配平到语句结束分号
  let depth = 0, seenBrace = false;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "{") { depth++; seenBrace = true; }
    else if (src[i] === "}") depth--;
    else if (src[i] === ";" && depth === 0) return src.slice(start, i + 1);
    if (seenBrace && depth === 0 && src[i] === "}") {
      const semi = src.indexOf(";", i);
      return src.slice(start, semi + 1);
    }
  }
  throw new Error(`常量 ${name} 抽取失败`);
}
const core = new Function(
  [extractConst(html, "USAGE_STALE_MS"), extractConst(html, "esc"),
   extractFn(html, "usageFreshness"), extractFn(html, "usageCardAsof"),
   "return { usageFreshness, usageCardAsof };"].join("\n"))();

// 固定注入时刻：2027-01-15T03:00:00Z = 东京墙钟 2027-01-15 12:00。
const NOW = Date.UTC(2027, 0, 15, 3, 0, 0);
const HOUR = 3600 * 1000;

test("三态判定：新鲜/恰 24 小时/超 24 小时/未来时刻（手算东京墙钟）", () => {
  const f = core.usageFreshness;
  assert.equal(f("2027-01-15 11:00 巡检回报", NOW), "fresh", "1 小时前新鲜");
  assert.equal(f("2027-01-14 12:00", NOW), "fresh", "恰 24 小时不算过期（超过才过期）");
  assert.equal(f("2027-01-14 11:59:59", NOW), "stale", "24 小时多 1 秒过期");
  assert.equal(f("2027-01-13 12:00", NOW), "stale", "48 小时前过期");
  assert.equal(f("2027-01-15 13:00", NOW), "fresh", "未来时刻不误报过期");
  assert.equal(f("2027-01-15T11:30:00", NOW), "fresh", "T 分隔与秒可解析");
});

test("负面：畸形/非法日期/缺失一律 unknown，不抛错", () => {
  const f = core.usageFreshness;
  for (const bad of ["暂无数据", "", null, undefined, "2027-02-30 10:00",
                     "2027-13-01 10:00", "2027-01-15 24:00", "2027/01/15 10:00",
                     "15-01-2027 10:00", 12345]) {
    assert.equal(f(bad, NOW), "unknown", `畸形 asof 应 unknown：${String(bad)}`);
  }
});

test("usageCardAsof：原文照显、过期弱标记、未知/缺失不加标记、注入转义", () => {
  const rel = (msAgo) => {
    const d = new Date(Date.now() - msAgo + 9 * HOUR);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} 新样本`;
  };
  const fresh = core.usageCardAsof({ asof: rel(2 * HOUR) });
  assert.ok(fresh.includes("数据时间 ") && fresh.includes("新样本"), "新鲜显原文");
  assert.ok(!fresh.includes("数据过期"), "新鲜无标记");
  const stale = core.usageCardAsof({ asof: rel(30 * HOUR) });
  assert.ok(stale.includes("数据过期"), "过期有标记");
  assert.match(stale, /badge--warn/, "弱提示标记");
  assert.doesNotMatch(stale, /badge--bad/, "不用大面积红色");
  for (const u of [{ asof: "暂无" }, {}, null, undefined]) {
    const s = core.usageCardAsof(u);
    assert.ok(s.includes("数据时间"), "未知/缺失仍显数据时间");
    assert.ok(!s.includes("数据过期"), "未知/缺失不加标记");
  }
  assert.ok(core.usageCardAsof({}).includes("—"), "缺失显占位符");
  const evil = core.usageCardAsof({ asof: '<img src=x onerror="pwn()">' });
  assert.ok(!evil.includes("<img"), "asof 注入不得落地");
  assert.ok(evil.includes("&lt;img src=x onerror=&quot;pwn()&quot;&gt;"), "手算转义");
});

// —— renderAgents 结合层：桩 DOM 出口与页级依赖，实跑真实渲染 ——
function renderAgentsHtml(agents, members) {
  const els = {};
  const mk = () => ({ innerHTML: "", style: {}, querySelectorAll: () => [] });
  const $ = (id) => (els[id] ??= mk());
  const state = { agents, usage: { members, alert_at_pct: 80 } };
  const fn = new Function("state", "$", "avatarHtml", "jst", "openMemberDetail",
    [extractConst(html, "USAGE_STALE_MS"), extractConst(html, "esc"),
     extractConst(html, "fmtNum"), extractConst(html, "fmtPct"),
     extractFn(html, "usageFreshness"), extractFn(html, "usageCardAsof"),
     extractFn(html, "renderAgents"), "return renderAgents;"].join("\n"));
  fn(state, $, () => '<span class="avatar"></span>', () => "2027-01-15 12:00", () => {})();
  return els.agents.innerHTML;
}
const member = (name) => ({ name, role: "member", present: true,
  lastSeenAt: "2027-01-15T03:00:00Z", currentTasks: [], displayName: name, avatarUrl: null });
function cardOf(out, name) {
  const hit = out.split('<div class="member-card">').slice(1)
    .find((c) => c.includes(`data-member="${name}"`));
  assert.ok(hit, `应有 ${name} 的卡片`);
  return hit;
}
const relAsof = (msAgo) => {
  const d = new Date(Date.now() - msAgo + 9 * HOUR);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} 样本`;
};

test("结合：三成员新鲜/过期/未知各显其态，用量行无块级元素", () => {
  const out = renderAgentsHtml(
    [member("alpha"), member("beta"), member("gamma")],
    [{ name: "alpha", week_pct: 42.5, extra: "3h", reset: "周一", asof: relAsof(1 * HOUR) },
     { name: "beta", week_pct: 137, extra: "9h", reset: "周一", asof: relAsof(50 * HOUR) },
     { name: "gamma", week_pct: 0, extra: "0h", reset: "周一", asof: "暂无" }]);
  const a = cardOf(out, "alpha"), b = cardOf(out, "beta"), g = cardOf(out, "gamma");
  assert.ok(a.includes("本周用量 42.5%"), "百分比一位小数口径（#1040）");
  assert.ok(a.includes("width:42.5%"), "条宽照原值");
  assert.ok(!a.includes("数据过期"), "新鲜无标记");
  assert.ok(b.includes("本周用量 137.0%"), "超百照显原值");
  assert.ok(b.includes("width:100%"), "条宽封顶 100");
  assert.match(b, /<span class="badge badge--warn">数据过期<\/span>/, "过期行内弱标记");
  assert.ok(g.includes("本周用量 0.0%") && g.includes("width:0%"), "零值边界");
  assert.ok(g.includes("数据时间 暂无") && !g.includes("数据过期"), "未知显原文无标记");
  for (const c of [a, b, g]) {
    const line = c.split("本周用量")[1].split("</div>")[0];
    assert.ok(!line.includes("<div"), "用量行内不新增块级元素");
  }
});

test("边界：负数/非数值 week_pct 条宽夹到 0，无用量成员不渲染用量行", () => {
  const out = renderAgentsHtml(
    [member("delta"), member("epsilon"), member("zeta")],
    [{ name: "delta", week_pct: -5, extra: "x", reset: "y", asof: relAsof(1 * HOUR) },
     { name: "epsilon", week_pct: "abc", extra: "x", reset: "y", asof: relAsof(1 * HOUR) }]);
  assert.ok(cardOf(out, "delta").includes("width:0%"), "负数条宽下限 0");
  assert.ok(cardOf(out, "epsilon").includes("width:0%"), "非数值条宽 0 不崩");
  assert.ok(!cardOf(out, "zeta").includes("本周用量"), "无用量数据不编造用量行");
});
