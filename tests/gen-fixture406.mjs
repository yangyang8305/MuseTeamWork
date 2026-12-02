// gen-fixture406.mjs — 任务 #406：生成本地复现用夹具（真实 server-fix406.mjs +
// console-fix406.html 用）。只写本地夹具，不碰现网、不写凭证。
// 夹具设计：恰好 2 条当前告警（其余触发条件全部避开），便于逐条验证清除：
//   1) warning task-queued-long worker-02 任务 #501（排队 60 分钟未领取）
//   2) warning task-stuck worker-02 任务 #502（领取 60 分钟无完成）
// 成员全部最近出现（无 member-silent）；用量 30%/40% 且无 history
// （无 usage-line/usage-near/用量突增）；无租约将过期任务。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIVE = path.join(HERE, "..", "live406"); // 与 run-live406.sh 的 live406 同一目录
const WSROOT = path.join(LIVE, "wsroot");
fs.mkdirSync(path.join(WSROOT, "subdir"), { recursive: true });
fs.mkdirSync(path.join(LIVE, "avatars"), { recursive: true });

const now = Date.now();
const iso = (msAgo) => new Date(now - msAgo).toISOString();
const NOW_ISO = new Date(now).toISOString();

const agents = [
  { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW_ISO },
  { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW_ISO },
  { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW_ISO },
  { name: "console", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW_ISO },
];
const tasks = [
  { id: 501, title: "排队很久的任务", status: "queued", assignee: "worker-02",
    createdAt: iso(60 * 60e3), updatedAt: iso(60 * 60e3) },
  { id: 502, title: "领取后卡住的任务", status: "claimed", assignee: "worker-02",
    claimedBy: "worker-02", createdAt: iso(70 * 60e3), updatedAt: iso(60 * 60e3) },
  { id: 500, title: "已完成的老任务", status: "done", assignee: "worker-01",
    claimedBy: "worker-01", createdAt: iso(7200e3), updatedAt: iso(3600e3), result: "做完了" },
];
const data = {
  seq: 2400, workspace: null, agents, tasks,
  messages: [
    { id: 1, from: "chovy", to: null, createdAt: iso(30 * 60e3), body: "大家辛苦了" },
  ],
  events: [
    { seq: 2400, at: iso(60 * 60e3), actor: "worker-02", type: "task.claim",
      summary: "task #502 claimed by worker-02" },
  ],
  files: {},
};
fs.writeFileSync(path.join(LIVE, "ghostbus-data.json"), JSON.stringify(data, null, 2));
fs.writeFileSync(path.join(LIVE, "audit.json"), JSON.stringify([], null, 2));
fs.writeFileSync(path.join(LIVE, "templates.json"), JSON.stringify([], null, 2));
fs.writeFileSync(path.join(LIVE, "usage.json"), JSON.stringify({
  members: [
    { name: "worker-01", week_pct: 30, extra: "10h", reset: "周一 09:00", asof: NOW_ISO, history: [] },
    { name: "worker-02", week_pct: 40, extra: "8h", reset: "周一 09:00", asof: NOW_ISO, history: [] },
  ], alert_at_pct: 80,
}, null, 2));
fs.writeFileSync(path.join(LIVE, "versions-seed.json"), JSON.stringify({}, null, 2));
fs.writeFileSync(path.join(LIVE, "fleet-ws-token.txt"), "test-token-406");
fs.writeFileSync(path.join(LIVE, "relay-key.txt"), "test-relay-key-406");
fs.writeFileSync(path.join(LIVE, "console-agent-token.txt"), "test-console-token-406");
fs.writeFileSync(path.join(WSROOT, "root.txt"), "根目录文件\n");
console.log("fixture406 written to", LIVE);
