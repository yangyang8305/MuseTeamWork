/**
 * test_console_archive.mjs — #232 成员归档（控制台侧）验收测试。
 *
 * 用一份合成的 ghostbus-data.json（含一个已归档成员 worker-old 与一个
 * 正常成员 worker-01，两人都已静默 2 小时）跑真实 server-archive.mjs，
 * 对它起的 HTTP 服务断言：
 *   1）/api/state 成员墙排除已归档成员，正常成员仍在；
 *   2）/api/alerts 无已归档成员的 member-silent，但正常静默成员仍有告警（对照）；
 *   3）/api/task?id=901 仍能查到已归档成员的历史任务；
 *   4）/api/state 的 done 列表仍含已归档成员的任务（其他一律不动）。
 *
 * 用法：与 server-archive.mjs 放在同一目录，node test_console_archive.mjs
 * 全部断言通过 exit 0，否则 exit 1。
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const PORT = 8397;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ghostbus-console-archive-test-"));
const wsRoot = path.join(tmp, "ws");
fs.mkdirSync(wsRoot, { recursive: true });

const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
const now = new Date().toISOString();
const data = {
  seq: 100,
  workspace: null,
  agents: [
    { name: "worker-01", role: "worker", joinedAt: "2026-11-30T00:00:00.000Z", lastSeenAt: twoHoursAgo },
    { name: "worker-old", role: "worker", joinedAt: "2026-11-30T00:00:00.000Z", lastSeenAt: twoHoursAgo, archived: true, archivedAt: now },
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-30T00:00:00.000Z", lastSeenAt: now },
  ],
  tasks: [
    { id: 901, title: "归档成员的历史任务", assignee: "worker-old", claimedBy: "worker-old",
      status: "done", createdAt: "2026-11-30T01:00:00.000Z", updatedAt: "2026-11-30T02:00:00.000Z", result: "done ok" },
    { id: 902, title: "正常成员的排队任务", assignee: "worker-01", claimedBy: null,
      status: "queued", createdAt: now, updatedAt: now, result: "" },
  ],
  messages: [],
  events: [],
  files: {},
};
const dataFile = path.join(tmp, "ghostbus-data.json");
fs.writeFileSync(dataFile, JSON.stringify(data, null, 2));

process.env.GHOSTBUS_DATA = dataFile;
process.env.FLEET_WS_ROOT = wsRoot;
process.env.FLEET_CONSOLE_PORT = String(PORT);

// 起真实 server：import 即 listen（与 A7A 部署一致）。
await import(pathToFileURL(path.resolve("server-archive.mjs")).href);

async function get(p) {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}${p}`);
      if (r.ok) return r.json();
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`server did not answer ${p}`);
}

let passed = 0;
let failed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL: ${name} — ${e.message}`);
  }
}

const state = await get("/api/state");
const alerts = await get("/api/alerts");
const task901 = await get("/api/task?id=901");

check("1) /api/state 成员墙排除已归档成员 worker-old，保留 worker-01 与 chovy", () => {
  const names = state.agents.map((a) => a.name);
  assert.deepEqual(names, ["worker-01", "chovy"]);
});
check("2a) /api/alerts 无 worker-old 的 member-silent 告警", () => {
  const bad = alerts.alerts.filter((a) => a.kind === "member-silent" && a.agent === "worker-old");
  assert.equal(bad.length, 0);
});
check("2b) /api/alerts 仍有正常静默成员 worker-01 的 member-silent 告警（对照）", () => {
  const good = alerts.alerts.filter((a) => a.kind === "member-silent" && a.agent === "worker-01");
  assert.equal(good.length, 1);
});
check("3) /api/task?id=901 仍能查到已归档成员的历史任务", () => {
  assert.equal(task901.id, 901);
  assert.equal(task901.assignee, "worker-old");
  assert.equal(task901.status, "done");
});
check("4) /api/state 的 done 列表仍含已归档成员的任务 #901，计数不动", () => {
  assert.ok(state.done.some((t) => t.id === 901));
  assert.equal(state.counts.done, 1);
  assert.equal(state.counts.queued, 1);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
