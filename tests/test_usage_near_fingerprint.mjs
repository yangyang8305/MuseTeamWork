/**
 * test_usage_near_fingerprint.mjs — 任务 #479：用量接近告警指纹带值修复的服务端测试。
 *
 * 缺陷：用量接近告警指纹不带数值（warning:usage-near:<成员>），总管手动清除
 * 一次后该成员用量再涨也不复现（2026-12-04 02:54 总管手动清掉 worker-02 71%
 * 那条后，/api/alerts 一直 0 条；同类问题 #425 只修了突增类）。修法参照 #425：
 * 用量接近告警指纹带上当前 week_pct（如 warning:usage-near:worker-02:71），
 * 清除记录只屏蔽同一指纹；用量变化后新指纹重新出现；旧清除记录不复活；
 * alert_push 去重不受影响。
 *
 * 做法：每项测试把改后服务端拷进一个全新临时目录，写桩 usage.json 与中转
 * 数据文件（GHOSTBUS_DATA 指向桩数据），再动态 import 该份服务端；
 * alerts-history.json / alerts-cleared.json 等控制台本地文件都落在临时目录，
 * 不碰真实控制台数据。用法：node --test test_usage_near_fingerprint.mjs。
 * 全过 exit 0。
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SERVER_SRC = fileURLToPath(new URL("./server-usage-near-fingerprint.mjs", import.meta.url));
const NOW = new Date().toISOString();
const LONG_AGO = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

let counter = 0;

function worker(name, lastSeenAt = NOW) {
  return { name, role: "worker", lastSeenAt };
}

async function loadServer({ members = [], history = [], agents = [worker("worker-02"), worker("worker-01")] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "usage-near-479-"));
  counter += 1;
  const serverFile = path.join(dir, `server-${counter}.mjs`);
  fs.copyFileSync(SERVER_SRC, serverFile);
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(
    { agents, tasks: [], messages: [], events: [], files: {}, seq: 0 }));
  setUsage(dir, members, history);
  process.env.GHOSTBUS_DATA = dataFile;
  const srv = await import(pathToFileURL(serverFile).href);
  return { srv, dir };
}

function setUsage(dir, members, history = []) {
  fs.writeFileSync(path.join(dir, "usage.json"), JSON.stringify({
    alert_at_pct: 80,
    members: members.map((m) => ({
      name: m.name, week_pct: m.week_pct,
      asof: "2026-12-04T05:00:00.000Z", reset: "2026-12-08T00:00:00.000Z",
    })),
    history,
  }));
}

function nearAlerts(srv) {
  return srv.computeAlerts().alerts.filter((a) => a.kind === "usage-near");
}

function fps(list) {
  return list.map((a) => a.fingerprint);
}

test("1. 用量接近告警指纹带当前 week_pct", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 71 }] });
  const alerts = nearAlerts(srv);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].fingerprint, "warning:usage-near:worker-02:71");
  assert.equal(alerts[0].weekPct, 71);
});

test("2. 清掉 71% 后同一数值 71% 不复现", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 71 }] });
  const cleared = srv.clearAlert("warning:usage-near:worker-02:71", "总管");
  assert.equal(cleared.ok, true);
  const visible = srv.buildAlerts().alerts;
  assert.deepEqual(fps(visible.filter((a) => a.kind === "usage-near")), []);
  // 重复清除同一指纹幂等，不重复记审计、不报错。
  assert.equal(srv.clearAlert("warning:usage-near:worker-02:71", "总管").alreadyCleared, true);
});

test("3. 清掉 71% 后同一成员涨到 75% 时告警重新出现", async () => {
  const { srv, dir } = await loadServer({ members: [{ name: "worker-02", week_pct: 71 }] });
  assert.equal(srv.clearAlert("warning:usage-near:worker-02:71", "总管").ok, true);
  assert.deepEqual(fps(srv.buildAlerts().alerts.filter((a) => a.kind === "usage-near")), []);
  setUsage(dir, [{ name: "worker-02", week_pct: 75 }]);
  const visible = srv.buildAlerts().alerts.filter((a) => a.kind === "usage-near");
  assert.equal(visible.length, 1);
  assert.equal(visible[0].fingerprint, "warning:usage-near:worker-02:75");
  assert.equal(visible[0].agent, "worker-02");
});

test("4. 旧清除记录不影响其他成员", async () => {
  const { srv } = await loadServer({ members: [
    { name: "worker-02", week_pct: 71 },
    { name: "worker-01", week_pct: 71 },
  ] });
  assert.equal(srv.clearAlert("warning:usage-near:worker-02:71", "总管").ok, true);
  const visible = srv.buildAlerts().alerts.filter((a) => a.kind === "usage-near");
  assert.deepEqual(fps(visible), ["warning:usage-near:worker-01:71"]);
});

test("5. 旧清除记录不复活：条件消失后记录失效，71% 再触发时重新出现", async () => {
  const { srv, dir } = await loadServer({ members: [{ name: "worker-02", week_pct: 71 }] });
  assert.equal(srv.clearAlert("warning:usage-near:worker-02:71", "总管").ok, true);
  // 用量回落到 50%：告警消失，过期清除记录被 visibleAlerts 清理。
  setUsage(dir, [{ name: "worker-02", week_pct: 50 }]);
  assert.deepEqual(fps(srv.buildAlerts().alerts.filter((a) => a.kind === "usage-near")), []);
  const clears = JSON.parse(fs.readFileSync(path.join(dir, "alerts-cleared.json"), "utf8"));
  assert.deepEqual(clears, []);
  // 再涨回 71%：旧清除记录已失效，告警重新出现。
  setUsage(dir, [{ name: "worker-02", week_pct: 71 }]);
  const visible = srv.buildAlerts().alerts.filter((a) => a.kind === "usage-near");
  assert.equal(visible.length, 1);
  assert.equal(visible[0].fingerprint, "warning:usage-near:worker-02:71");
});

test("6. alert_push 去重不受影响：同一数值指纹稳定、不同数值指纹不同", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 71 }] });
  const first = nearAlerts(srv);
  const second = nearAlerts(srv);
  assert.equal(first.length, 1);
  assert.equal(second.length, 1);
  // 同一数值两次算出同一指纹：去重键稳定，不会重复推。
  assert.equal(first[0].fingerprint, second[0].fingerprint);
  // 不同数值指纹不同：alert_push 按指纹去重时 75% 是新告警。
  const other = srv.alertFingerprint({ level: "warning", kind: "usage-near", agent: "worker-02", weekPct: 75 });
  assert.notEqual(first[0].fingerprint, other);
  assert.equal(other, "warning:usage-near:worker-02:75");
});

test("7. 用量到线（critical）指纹不变，不带数值后缀", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 85 }] });
  const alerts = srv.computeAlerts().alerts.filter((a) => a.kind === "usage-line");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].fingerprint, "critical:usage-line:worker-02");
});

test("8. 用量突增（#425）指纹不变，仍带起止值", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-01", week_pct: 51 }],
    history: [
      { member: "worker-01", week_pct: 31, recorded_at: "2026-12-04T01:00:00.000Z", asof: "01:00" },
      { member: "worker-01", week_pct: 51, recorded_at: "2026-12-04T02:00:00.000Z", asof: "02:00" },
    ],
  });
  const alerts = srv.computeAlerts().alerts.filter((a) => a.kind === "用量突增");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].fingerprint, "warning:用量突增:worker-01:31-51");
});

test("9. 其他 kind 指纹不变：成员无动静仍为 level:kind:agent", async () => {
  const { srv } = await loadServer({
    members: [],
    agents: [worker("worker-02", LONG_AGO), worker("worker-01")],
  });
  const alerts = srv.computeAlerts().alerts.filter((a) => a.kind === "member-silent");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].fingerprint, "critical:member-silent:worker-02");
});

test("10. 历史按新指纹分别记录：71% 与 75% 是两条记录，同一数值不重复建记录", async () => {
  const { srv, dir } = await loadServer({ members: [{ name: "worker-02", week_pct: 71 }] });
  srv.buildAlerts();
  srv.buildAlerts();
  let history = srv.listAlertsHistory();
  let rec71 = history.filter((h) => h.fingerprint === "warning:usage-near:worker-02:71");
  assert.equal(rec71.length, 1);
  assert.equal(rec71[0].count, 2);
  setUsage(dir, [{ name: "worker-02", week_pct: 75 }]);
  srv.buildAlerts();
  history = srv.listAlertsHistory();
  const rec75 = history.filter((h) => h.fingerprint === "warning:usage-near:worker-02:75");
  assert.equal(rec75.length, 1);
  assert.equal(rec75[0].count, 1);
  assert.equal(history.filter((h) => h.kind === "usage-near").length, 2);
});
