// #1417 重写 test_console_state_delta.mjs（C 类 0）。
// 规格（/api/state 差量）：sinceSeq 只接受非负整数
// （"42"/"42.0" 可，空/非数字/负数/小数视为未带）；
// 未带或 sinceSeq 小于当前 seq 回全量（无 changed，
// urgency 过滤透传）；sinceSeq 等于/大于当前 seq 只回
// {seq, changed:false} 且不构建全量；当前 seq 缺失时
// 不能误判无变化，回全量。
// 原测试绑已不存在的 server-v81.mjs 布局与桩数据精确
// 计数（seq 3598、11 任务、逐字节全量对比）；本重写
// 抽现行服务端 parseSinceSeq/buildStateDelta，用手算
// 小数据测判定，全量字段构成/缓存/HTTP 层未搬运。
// 运行：SERVER_MJS=<server.mjs> node --test 本文件
// （缺省 ../console/server.mjs。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadServer() {
  const cands = [process.env.SERVER_MJS,
    path.join(HERE, "..", "console", "server.mjs")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("server.mjs not found; set SERVER_MJS");
}
const srcText = loadServer();
function grab(re, name) {
  const m = srcText.match(re);
  assert.ok(m, name + " 应存在");
  return m[0];
}
const src = [
  grab(/function parseSinceSeq\(v\) \{[\s\S]*?\n\}/, "parseSinceSeq"),
  grab(/function buildStateDelta\(sinceSeq, urgencyFilter\) \{[\s\S]*?\n\}/, "buildStateDelta"),
].join("\n");
// 桩：当前数据与全量构建由用例注入，期望值手算。
let data = { seq: 42 }, builds = [];
const readDataCached = () => data;
const buildStateFromData = (d, f) => {
  builds.push([d, f]);
  return { seq: d.seq, queued: [{ id: 1 }], filter: f };
};
const api = new Function("readDataCached", "buildStateFromData",
  src + "\nreturn { parseSinceSeq, buildStateDelta };")(
  readDataCached, buildStateFromData);
function reset(seq = 42) { data = { seq }; builds = []; }

test("parseSinceSeq 接受非负整数（含 .0 与数字型）", () => {
  assert.equal(api.parseSinceSeq("0"), 0);
  assert.equal(api.parseSinceSeq("42"), 42);
  assert.equal(api.parseSinceSeq("42.0"), 42);
  assert.equal(api.parseSinceSeq(7), 7);
});

test("parseSinceSeq 拒绝空/非数字/负数/小数/非有限", () => {
  for (const bad of ["", null, undefined, "abc", "-1", "1.5",
    NaN, Infinity, -3, 2.5])
    assert.equal(api.parseSinceSeq(bad), null, String(bad));
});

test("sinceSeq 等于当前 seq：只回小响应且不构建全量", () => {
  reset(42);
  assert.deepEqual(api.buildStateDelta(42, null),
    { seq: 42, changed: false });
  assert.equal(builds.length, 0);
});

test("sinceSeq 大于当前 seq 回小响应；小于回全量并透传过滤", () => {
  reset(42);
  assert.deepEqual(api.buildStateDelta(99, "urgent"),
    { seq: 42, changed: false });
  assert.equal(builds.length, 0);
  const full = api.buildStateDelta(41, "urgent");
  assert.equal(full.seq, 42);
  assert.equal("changed" in full, false);
  assert.deepEqual(builds, [[data, "urgent"]]);
});

test("未带/非法 sinceSeq 回全量（无 changed）", () => {
  reset(42);
  for (const v of [null, undefined, api.parseSinceSeq("abc"),
    api.parseSinceSeq("-5")]) {
    const full = api.buildStateDelta(v, null);
    assert.equal(full.seq, 42);
    assert.equal("changed" in full, false);
  }
  assert.equal(builds.length, 4);
});

test("边界：当前 seq 为 0 时 sinceSeq=0 小响应；seq 缺失回全量", () => {
  reset(0);
  assert.deepEqual(api.buildStateDelta(0, null),
    { seq: 0, changed: false });
  assert.equal(builds.length, 0);
  data = {}; builds = [];
  const full = api.buildStateDelta(0, null);
  assert.equal("changed" in full, false);
  assert.equal(builds.length, 1);
});
