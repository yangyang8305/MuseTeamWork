// 用量上报取消（主人 2026-12-15 19:46 令）：回报写回解析停用。
// 规格：即使有已完成的用量自报任务，runUsageNudgeWriteback 也不写台账。
import test from "node:test";
import assert from "node:assert/strict";
import { runUsageNudgeWriteback } from "../console/server-usage-nudge-writeback.mjs";

test("writeback disabled: no ledger update from self-report", () => {
  let wrote = false;
  const r = runUsageNudgeWriteback({
    data: { tasks: [{ id: 1, title: "用量自报", status: "done",
      assignee: "worker-01", result: "本周已用 99%" }], messages: [] },
    usage: { members: [{ name: "worker-01", week_pct: 16 }] },
    writeUsage: () => { wrote = true; },
  });
  assert.equal(r.skipped, "disabled");
  assert.equal(r.updated, 0);
  assert.equal(wrote, false);
});
