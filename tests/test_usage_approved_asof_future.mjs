// tests/test_usage_approved_asof_future.mjs — 评审过审用量写回 asof 规格。
// 规格（主人 2026-12-15 用量口径 + #717 校验口径）：台账 asof 是成员
// 查用量的时刻，永不取重置时间；晚于当前 1 小时以上的时刻不可能是
// 查时（成员时钟偏差至多分钟级，1 小时为容差上限），须回落任务
// 更新时间。事故：#1469 回报含原始输出，重置时间 2026-12-20 15:46 UTC
// 被当 asof 写成 2026-12-21 00:46，台账 age 为负、后续写回全被
// stale-asof 挡住。
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const srv = await import(path.join(HERE, "..", "console", "server.mjs"));
const NOW = Date.parse("2026-12-15T13:54:00+09:00");

function run(result, updatedAt = "2026-12-15T04:48:00.000Z") {
  const usage = { members: [{ name: "worker-02", week_pct: 27,
    extra: "0% 已用，剩 1B", reset: "2026-12-13 15:46 UTC",
    asof: "2026-12-15 12:27 任务 1400 回报" }], history: [] };
  const task = { id: 1469, title: "用量自报", status: "done",
    assignee: "worker-02", result, updatedAt };
  const r = srv.applyApprovedUsageReport(usage, task, NOW);
  return { r, m: usage.members[0], usage };
}

test("原始输出在前、重置时间先出现：asof 仍取查时不取重置", () => {
  const { r, m } = run("原始输出：重置时间 2026-12-20 15:46 UTC\n"
    + "用量自报（2026-12-15 13:48 JST查）：本周已用 28%；"
    + "额外池已用 0%，剩余 1B；重置时间 2026-12-20 15:46 UTC");
  assert.equal(r.status, "updated");
  assert.equal(m.asof, "2026-12-15 13:48 任务 1469 回报");
  assert.equal(m.reset, "2026-12-20 15:46 UTC");
});

test("文中只有重置时间、无查时标记：asof 回落任务更新时间，不写未来", () => {
  const { m } = run("本周已用 28%；额外池已用 0%，剩余 1B；"
    + "重置时间 2026-12-20 15:46 UTC");
  assert.equal(m.asof, "2026-12-15 13:48 任务 1469 回报");
});

test("查时标记本身是未来时刻（超 1 小时容差）：回落任务更新时间", () => {
  const { m } = run("用量自报（2026-12-21 00:46 JST查）：本周已用 28%；"
    + "额外池已用 0%，剩余 1B；重置时间 2026-12-20 15:46 UTC");
  assert.equal(m.asof, "2026-12-15 13:48 任务 1469 回报");
});

test("正常查时在前：asof 取查时（回归）", () => {
  const { m } = run("用量自报（2026-12-15 13:48 JST查）：本周已用 28%；"
    + "额外池已用 0%，剩余 1B；重置时间 2026-12-20 15:46 UTC");
  assert.equal(m.asof, "2026-12-15 13:48 任务 1469 回报");
});
