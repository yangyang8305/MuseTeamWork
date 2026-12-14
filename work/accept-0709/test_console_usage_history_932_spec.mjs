// #1367 重写 tests/test_console_usage_history_932.mjs
// （B 类，15；#1267 队列下件）。
// 规格（#932/#423/#427）：用量历史曲线数据整理——多种记录
// 形状（members 数组/name/member/键扫描）归一为按成员
// 分组、按时间升序的采样点；时刻按 at/recorded_at/asof/
// time 依次试解析，解析不到或数值非数字的点丢弃不崩；
// 单成员视图只留该成员、无数据给空态文案；已知成员
// 颜色稳定互异、未知成员走确定性回退色。
// 原测试绑交付布局与 server 纯函数（现行缺省路径无此
// 文件，ENOENT 失败）；本重写抽取 v191 曲线整理函数测
// 规格，canvas 绘制与服务端函数未搬运（明说）。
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

const consts = ["CHART_COLORS", "CHART_FALLBACK", "CHART_ROSTER"].map(n => {
  const m = html.match(new RegExp("const " + n + " = [^;]+;"));
  assert.ok(m, n + " 应存在"); return m[0];
}).join("\n");
const { historySeries, memberHistorySeries, memberUsageEmptyText,
  chartColorsFor, colorFor } = new Function(consts + "\n"
  + extractFn("historySeries") + "\n"
  + extractFn("memberHistorySeries") + "\n"
  + extractFn("memberUsageEmptyText") + "\n"
  + extractFn("chartColorsFor") + "\n"
  + extractFn("colorFor")
  + "\nreturn { historySeries, memberHistorySeries, memberUsageEmptyText, chartColorsFor, colorFor };")();
const T1 = "2026-12-14T00:00:00Z", T2 = "2026-12-14T06:00:00Z";

test("记录形状归一：members/name/member 三形同组", () => {
  const s = historySeries([
    { at: T1, members: [{ name: "worker-02", week_pct: 10 },
        { name: "worker-01", week_pct: 5 }] },
    { at: T2, name: "worker-02", week_pct: 12 },
    { at: T2, member: "worker-01", week_pct: 8 }]);
  assert.deepEqual(s["worker-02"].map(p => p.v), [10, 12]);
  assert.deepEqual(s["worker-01"].map(p => p.v), [5, 8]);
  assert.equal(s["worker-02"][0].t, Date.parse(T1));
});

test("按时间升序（乱序输入），时刻字段依次回退", () => {
  const s = historySeries([
    { recorded_at: T2, member: "a", week_pct: 2 },
    { asof: "解析不到", time: T1, member: "a", week_pct: 1 },
    { at: "坏时间", recorded_at: T2, member: "b", week_pct: 3 }]);
  assert.deepEqual(s.a.map(p => p.v), [1, 2]);
  assert.equal(s.b[0].t, Date.parse(T2), "at 坏时用 recorded_at");
});

test("负面：坏记录/坏时刻/非数字值丢弃不崩，非数组给空", () => {
  assert.deepEqual(historySeries(null), {});
  assert.deepEqual(historySeries("x"), {});
  const s = historySeries([null, 42, "x", {},
    { at: "都解析不到", member: "a", week_pct: 1 },
    { at: T1, member: "a", week_pct: "10" },
    { at: T1, member: "a", week_pct: 7 }]);
  assert.deepEqual(Object.keys(s), ["a"]);
  assert.deepEqual(s.a.map(p => p.v), [7]);
});

test("键扫描形：无 member/name 时数字键作系列名", () => {
  const s = historySeries([{ at: T1, "worker-02": 10, note: "x" }]);
  assert.deepEqual(s["worker-02"].map(p => p.v), [10]);
  assert.equal(s.note, undefined);
});

test("单成员视图隔离与空态文案", () => {
  const h = [{ at: T1, member: "worker-02", week_pct: 10 },
    { at: T1, member: "worker-01", week_pct: 5 }];
  assert.deepEqual(Object.keys(memberHistorySeries(h, "worker-02")),
    ["worker-02"]);
  assert.deepEqual(memberHistorySeries(h, "nobody"), {});
  assert.deepEqual(memberHistorySeries(h, ""), {});
  assert.match(memberUsageEmptyText("worker-02"), /暂无 worker-02/);
});

test("颜色：已知成员稳定互异，未知确定性回退且同批不撞色", () => {
  const known = ["chovy", "worker-01", "worker-02"];
  const colors = known.map(colorFor);
  assert.equal(new Set(colors).size, 3);
  assert.equal(colorFor("worker-02"), colorFor("worker-02"));
  const batch = chartColorsFor(["new-a", "new-b", "new-c", "worker-02"]);
  assert.equal(new Set(Object.values(batch)).size, 4);
  assert.equal(batch["worker-02"], colorFor("worker-02"));
  assert.equal(colorFor("new-a"), chartColorsFor(["new-a"])["new-a"]);
});
