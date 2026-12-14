// #1319 重写 tests/test_console_diagnosis_snapshots_ui.mjs（B 类，src_asserts 21）。
// 规格（#478）：成员详情“停滞诊断快照”区——有快照时逐行显示时间、
// 任务号、触发原因、静默秒数、最后心跳，file 存在时给下载链接
// /api/ws/file?path=<编码后 file>；无快照（缺失/空/null）显空态
// “暂无诊断快照”；超过 10 份只列 10 份并提示余数；字段缺失给
// 占位不崩；插值转义防注入。原测试绑死历史交付文件
// console-diagnosis-snapshots.html（仓库布局不存在），对 v191
// 直接加载失败 exit 1；且整页 vm 桩跑全脚本、断言绑夹具数值。
// 本重写只抽 diagnosisSnapshotsHtml 与时间/转义依赖实跑，期望
// 手算构造（新任务号、新时刻、注入样本），不抄实现输出。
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
  let depth = 0, seenBrace = false;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "{") { depth++; seenBrace = true; }
    else if (src[i] === "}") depth--;
    else if (src[i] === ";" && depth === 0) return src.slice(start, i + 1);
    if (seenBrace && depth === 0 && src[i] === "}") {
      return src.slice(start, src.indexOf(";", i) + 1);
    }
  }
  throw new Error(`常量 ${name} 抽取失败`);
}
const render = new Function(
  [extractConst(html, "esc"), extractConst(html, "fmtTimeAbs"),
   extractConst(html, "fmtTimeRel"), extractConst(html, "timeHtml"),
   extractConst(html, "jst"), extractFn(html, "diagnosisSnapshotsHtml"),
   "return diagnosisSnapshotsHtml;"].join("\n"))();
const rows = (s) => (s.match(/diag-snap-row"/g) || []).length;

test("正常：逐行显示时间/任务号/触发/静默/心跳与下载链接", () => {
  const out = render({ snapshots: [
    { at: "2027-01-15T03:00:00Z", taskId: 4242, trigger: "silent-10m",
      silentSeconds: 1234, lastSeen: "2027-01-15T02:40:00Z", file: "diagnosis/alpha-4242.json" },
    { at: "2027-01-14T03:00:00Z", taskId: 4243, trigger: "no-heartbeat",
      silentSeconds: 60, lastSeen: "2027-01-14T02:59:00Z", file: "diagnosis/beta-4243.json" },
  ]});
  assert.ok(out.includes("停滞诊断快照"), "区标题");
  assert.equal(rows(out), 2, "两行");
  assert.ok(!out.includes("暂无诊断快照"), "有快照不显空态");
  // 东京墙钟手算：03:00Z = 12:00 JST，title 悬停绝对时间
  assert.ok(out.includes('title="2027-01-15 12:00:00"'), "快照时刻东京时间");
  assert.ok(out.includes('title="2027-01-15 11:40:00"'), "最后心跳东京时间");
  assert.ok(out.includes("任务 #4242") && out.includes("任务 #4243"), "任务号");
  assert.ok(out.includes("silent-10m") && out.includes("no-heartbeat"), "触发原因");
  assert.ok(out.includes("静默 1234 秒") && out.includes("静默 60 秒"), "静默秒数原值");
  assert.equal((out.match(/最后心跳/g) || []).length, 2, "每行最后心跳");
  assert.ok(out.includes('href="/api/ws/file?path=diagnosis%2Falpha-4242.json"'), "下载链接编码");
  assert.ok(out.includes('href="/api/ws/file?path=diagnosis%2Fbeta-4243.json"'), "下载链接编码");
  assert.match(out, /rel="noopener"/, "外链 noopener");
});

test("边界：恰 10 份全列无余数提示，11 份只列 10 并提示余 1", () => {
  const mk = (n) => Array.from({ length: n }, (_, i) => ({
    at: "2027-01-15T03:00:00Z", taskId: 5000 + i, trigger: "t",
    silentSeconds: 1, lastSeen: "2027-01-15T03:00:00Z", file: `d/${i}.json` }));
  const ten = render({ snapshots: mk(10) });
  assert.equal(rows(ten), 10); assert.ok(!ten.includes("未列出"), "恰 10 无余数提示");
  const eleven = render({ snapshots: mk(11) });
  assert.equal(rows(eleven), 10, "超限只列 10");
  assert.ok(eleven.includes("另有 1 份快照未列出"), "余数手算 11-10=1");
  assert.ok(!eleven.includes("#5010"), "第 11 份不渲染");
});

test("空态与缺失字段：缺失/空/null/非数组显空态，行内缺字段占位不崩", () => {
  for (const d of [{}, { snapshots: [] }, { snapshots: null }, { snapshots: "x" }]) {
    const out = render(d);
    assert.ok(out.includes("停滞诊断快照") && out.includes("暂无诊断快照"), "空态");
    assert.equal(rows(out), 0);
  }
  const out = render({ snapshots: [{ at: "bad-time" }] });
  assert.equal(rows(out), 1, "缺字段行照常渲染");
  assert.ok(out.includes("任务 #—"), "缺任务号占位");
  assert.ok(!out.includes("/api/ws/file?path="), "无 file 无下载链接");
  assert.ok(!out.includes("undefined") && !out.includes("NaN"), "不漏 undefined/NaN");
});

test("负面：trigger/taskId/file 注入转义，file 特殊字符编码", () => {
  const out = render({ snapshots: [{
    at: "2027-01-15T03:00:00Z", taskId: '1"><script>x</script>',
    trigger: '<img onerror="pwn()">', silentSeconds: "5<b>",
    lastSeen: "2027-01-15T03:00:00Z", file: "diag/a b#c?.json" }]});
  assert.ok(!out.includes("<script>") && !out.includes("<img"), "原始标签不得落地");
  assert.ok(out.includes("&lt;img onerror=&quot;pwn()&quot;&gt;"), "trigger 手算转义");
  assert.ok(out.includes('href="/api/ws/file?path=diag%2Fa%20b%23c%3F.json"'),
    "file 空格/#/? 全编码，手算 encodeURIComponent");
});
