// #1431 重写 test_console_template_manual_usage_gate.mjs
// （B+C 类 12）。规格（#536+#558 现行口径）：模板派发与
// 手动改派共用用量守门，目标本周用量 ≥ pause_at_pct
// （缺省 95，不是旧 alert_at_pct 80）即拒；恰等于线
// 拒绝、线下放行；usage.json 缺失/坏/形状不对时
// fail-open 放行并记日志；无记录/非数字/过期行不拦。
// 原测试绑 server-template-manual-usage-gate.mjs 与
// server-v58 基线 diff、stub_ports 布局，且期望停在
// 81%/80% 旧线；本重写抽 readUsageGate/
// dispatchUsageOverLimit，usage 用 FAKE 桩文件，
// 期望按规格手算。409/400 handler 与停派/静默/桩号
// 回归未搬运（见报告）。
// 运行：SERVER_MJS=<server.mjs> node --test 本文件
// （缺省 ../console/server.mjs。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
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
const fn = (name) =>
  grab(new RegExp("^(?:async )?function " + name + "\\([\\s\\S]*?\\n\\}", "m"), name);
const src = [fn("readUsageGate"), fn("dispatchUsageOverLimit")].join("\n");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "usage-gate-spec-"));
const USAGE_FILE = path.join(tmp, "usage.json");
// 过期口径桩：asof 距今超 24 小时视为过期（规格见报告）。
const isUsageStale = (m, now) =>
  typeof m.asof === "string" && now - Date.parse(m.asof) > 24 * 3600 * 1000;
const api = new Function("fs", "USAGE_FILE", "isUsageStale",
  src + "\nreturn { readUsageGate, dispatchUsageOverLimit };")(
  fs, USAGE_FILE, isUsageStale);
function setUsage(members, extra = {}) {
  fs.writeFileSync(USAGE_FILE, JSON.stringify({ members, ...extra }));
}
const M = (name, week_pct, extra = {}) => ({ name, week_pct, ...extra });

test("缺省停派线 95：恰等于拒绝、94 放行、100 拒绝", () => {
  setUsage([M("a", 95), M("b", 94), M("c", 100)]);
  const gate = api.readUsageGate("spec");
  assert.equal(gate.pauseAt, 95);
  assert.deepEqual([...gate.excluded].sort(), ["a", "c"]);
  assert.deepEqual(api.dispatchUsageOverLimit("a", "spec"),
    { agent: "a", week_pct: 95, pause_at_pct: 95 });
  assert.equal(api.dispatchUsageOverLimit("b", "spec"), null);
});

test("自定义 pause_at_pct 生效，旧 alert_at_pct 不再拦", () => {
  setUsage([M("a", 50), M("b", 49)], { pause_at_pct: 50 });
  assert.deepEqual([...api.readUsageGate("spec").excluded], ["a"]);
  // #558 回归：81% 超旧 80 警戒线但未到 95 停派线，放行。
  setUsage([M("a", 81)], { alert_at_pct: 80 });
  assert.equal(api.dispatchUsageOverLimit("a", "spec"), null);
});

test("usage 缺失/坏 JSON/形状不对：fail-open 且记日志", () => {
  const logs = [];
  const origErr = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try {
    fs.rmSync(USAGE_FILE, { force: true });
    assert.equal(api.readUsageGate("spec"), null);
    assert.equal(api.dispatchUsageOverLimit("a", "spec"), null);
    fs.writeFileSync(USAGE_FILE, "{bad");
    assert.equal(api.readUsageGate("spec"), null);
    fs.writeFileSync(USAGE_FILE, JSON.stringify({ members: "nope" }));
    assert.equal(api.readUsageGate("spec"), null);
    fs.writeFileSync(USAGE_FILE, JSON.stringify(null));
    assert.equal(api.readUsageGate("spec"), null);
  } finally { console.error = origErr; }
  assert.ok(logs.length >= 4, "每次读失败应记可见日志");
});

test("无记录/非数字/坏成员行不拦，正常行照常判定", () => {
  setUsage([M("a", "99"), { name: "b" }, { week_pct: 99 },
    null, "junk", M("c", 96)]);
  const gate = api.readUsageGate("spec");
  assert.deepEqual([...gate.excluded], ["c"]);
  assert.equal(api.dispatchUsageOverLimit("ghost", "spec"), null);
  assert.equal(api.dispatchUsageOverLimit("a", "spec"), null);
});

test("过期用量行不拦派活，新鲜超线行仍拦", () => {
  const old = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  const fresh = new Date(Date.now() - 3600 * 1000).toISOString();
  setUsage([M("a", 99, { asof: old }), M("b", 99, { asof: fresh })]);
  assert.deepEqual([...api.readUsageGate("spec").excluded], ["b"]);
});

test("pause_at_pct 非法值回缺省 95", () => {
  for (const bad of [0, -5, "50", null]) {
    setUsage([M("a", 60), M("b", 95)], { pause_at_pct: bad });
    const gate = api.readUsageGate("spec");
    assert.equal(gate.pauseAt, 95, JSON.stringify(bad));
    assert.deepEqual([...gate.excluded], ["b"]);
  }
});
