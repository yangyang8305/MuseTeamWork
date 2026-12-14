// #1346 重写 tests/test_console_liveness_live.mjs
// （B 类，src_asserts 17）。
// 规格（#271/#794）：派发前在岗预检——成员 30 分钟内有动静
// （含恰好 30 分钟）放行；静默超 30 分钟拒绝并报静默分钟；
// 成员不存在/无 lastSeen/时间不可解析一律拒绝（无法确认在岗
// 不放行）；未来时间按在岗（静默记 0）。原测试起真实服务端
// 跑全链路并含相对 v96 基线 diff/源码标记断言（对 v132
// 写鉴权 401 多项红）；本重写抽取预检判定函数只测规格，
// 实时读数口径（readDataLive）不在此件搬运。
// 运行：SERVER_UNDER_TEST=<server.mjs> node --test 本文件
// （缺省 ../console/server.mjs，tests/ 下直接可跑。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadServer() {
  const cands = [process.env.SERVER_UNDER_TEST,
    path.join(HERE, "..", "console", "server.mjs")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("server not found; set SERVER_UNDER_TEST");
}
const src = loadServer();
function extractFn(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
const gateMs = src.match(/const LIVENESS_GATE_MS = ([^;]+);/);
assert.ok(gateMs, "LIVENESS_GATE_MS 应存在");
const { checkMemberLiveness, LIVENESS_GATE_MS } = new Function(
  `const LIVENESS_GATE_MS = ${gateMs[1]};\n` +
  extractFn("checkMemberLiveness") +
  "\nreturn { checkMemberLiveness, LIVENESS_GATE_MS };")();
const NOW = Date.parse("2027-02-01T00:00:00.000Z");
const agoMin = (m) => new Date(NOW - m * 60000).toISOString();
const data = (lastSeenAt, name = "worker-01") =>
  ({ agents: [{ name, role: "worker", lastSeenAt }] });

test("阈值规格：30 分钟量级", () => {
  assert.ok(LIVENESS_GATE_MS >= 10 * 60000);
  assert.ok(LIVENESS_GATE_MS <= 60 * 60000);
});

test("在岗放行：刚活跃/29 分钟/恰好 30 分钟均 ok", () => {
  for (const m of [0, 5, 29, 30]) {
    const r = checkMemberLiveness(data(agoMin(m)), "worker-01", NOW);
    assert.equal(r.ok, true, `${m} 分钟应放行`);
    assert.equal(r.silentMinutes, m);
  }
});

test("静默拒绝：超 30 分钟拒绝并报静默分钟", () => {
  const r = checkMemberLiveness(data(agoMin(50)), "worker-01", NOW);
  assert.equal(r.ok, false);
  assert.equal(r.silentMinutes, 50);
  assert.match(r.reason, /50/);
  assert.equal(checkMemberLiveness(data(agoMin(31)), "worker-01", NOW).ok,
    false);
});

test("负面：成员不存在/无 lastSeen/坏时间一律拒绝不放行", () => {
  assert.equal(checkMemberLiveness(data(agoMin(1)), "nobody", NOW).ok, false);
  for (const bad of [null, undefined, "", "  ", "not-a-date", 0]) {
    const r = checkMemberLiveness(data(bad), "worker-01", NOW);
    assert.equal(r.ok, false, String(bad));
    assert.equal(r.silentMinutes, null);
  }
  assert.equal(checkMemberLiveness({}, "worker-01", NOW).ok, false);
  assert.equal(checkMemberLiveness({ agents: null }, "worker-01", NOW).ok,
    false);
});

test("边界：未来 lastSeen 按在岗、静默记 0；同名多条取首条", () => {
  const future = checkMemberLiveness(data(agoMin(-10)), "worker-01", NOW);
  assert.equal(future.ok, true);
  assert.equal(future.silentMinutes, 0);
  const dup = { agents: [
    { name: "worker-01", lastSeenAt: agoMin(90) },
    { name: "worker-01", lastSeenAt: agoMin(1) } ] };
  assert.equal(checkMemberLiveness(dup, "worker-01", NOW).ok, false);
});
