// 用量自动停派测试（主人 2026-12-03 定：除总管外，成员本周用量到 95%
// 自动触发停派开关）。把 console/server.mjs 复制到临时目录配夹具后
// import，只测 applyUsageAutoPause 的行为，不碰真实数据文件。
// 覆盖：到线自动停派、总管豁免、线下不触发、幂等、自动停派可自动恢复、
// 手动停派永不自动恢复、审计落笔。
// 改坏验证（2026-12-03 已实测）：把函数内 rec.by === AUTO_PAUSE_BY 反转
// 为 !== → 3 项 FAIL；把 m.week_pct >= pauseAt 改为 > 且成员恰好 95 →
// 2 项 FAIL。两种变异均变红，本测试有杀伤力。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "autopause-"));
fs.copyFileSync(path.join(here, "..", "console", "server.mjs"), path.join(dir, "server.mjs"));
// 任务 #690：server.mjs  import ./server-usage-nudge-writeback.mjs，
// 临时目录里须与部署布局一致、把同目录模块一起拷过去，否则 import 失败。
fs.copyFileSync(path.join(here, "..", "console", "server-usage-nudge-writeback.mjs"), path.join(dir, "server-usage-nudge-writeback.mjs"));
const write = (f, v) => fs.writeFileSync(path.join(dir, f), JSON.stringify(v, null, 2));
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
const FRESH_ASOF = new Date().toISOString(); // #1176 过期守卫：无 asof 视为过期，夹具给新鲜 asof
write("usage.json", { alert_at_pct: 80, pause_at_pct: 95, members: [
  { name: "chovy", asof: FRESH_ASOF, role: "总管", week_pct: 99 },
  { name: "worker-a", asof: FRESH_ASOF, role: "成员", week_pct: 96 },
  { name: "worker-b", asof: FRESH_ASOF, role: "成员", week_pct: 94 },
  { name: "worker-c", asof: FRESH_ASOF, role: "成员", week_pct: 96 },
  { name: "worker-d", asof: FRESH_ASOF, role: "成员", week_pct: 30 } ], history: [] });
write("dispatch-pause.json", [
  { name: "worker-c", asof: FRESH_ASOF, pausedAt: "2026-12-01T00:00:00.000Z", by: "总管" },
  { name: "worker-d", asof: FRESH_ASOF, pausedAt: "2026-12-01T00:00:00.000Z", by: "auto-usage" } ]);

const srv = await import(path.join(dir, "server.mjs"));
let fails = 0;
const eq = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? "PASS" : "FAIL"), label, ok ? "" : `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
};
const ch = srv.applyUsageAutoPause();
eq("changes-1", ch.map(c => c.name + ":" + c.paused).sort(), ["worker-a:true", "worker-d:false"]);
eq("paused-set-1", read("dispatch-pause.json").map(r => r.name).sort(), ["worker-a", "worker-c"]);
eq("a-by-auto", read("dispatch-pause.json").find(r => r.name === "worker-a").by, "auto-usage");
eq("idempotent", srv.applyUsageAutoPause(), []);
let u = read("usage.json"); u.members.find(m => m.name === "worker-c").week_pct = 10; write("usage.json", u);
srv.applyUsageAutoPause();
eq("manual-survives", read("dispatch-pause.json").map(r => r.name).sort(), ["worker-a", "worker-c"]);
u = read("usage.json"); u.members.find(m => m.name === "worker-a").week_pct = 50; write("usage.json", u);
eq("auto-resume", srv.applyUsageAutoPause().map(c => ({ name: c.name, paused: c.paused, week_pct: c.week_pct })), [{ name: "worker-a", paused: false, week_pct: 50 }]);
eq("paused-set-final", read("dispatch-pause.json").map(r => r.name), ["worker-c"]);
const audit = read("audit.json");
eq("audit-has-pause", audit.some(x => x.action === "member.dispatch-paused" && x.target === "member:worker-a" && x.actor === "auto-usage"), true);
eq("audit-has-resume", audit.some(x => x.action === "member.dispatch-resumed" && x.target === "member:worker-a"), true);
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails === 0 ? "ALL-PASS" : `FAILURES=${fails}`);
process.exit(fails === 0 ? 0 : 1);
