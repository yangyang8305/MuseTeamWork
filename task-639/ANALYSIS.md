# #639 分析：评审、任务轨迹与告警读实时数据

## 结论

v68 只把 `/api/state` 的热字段改成 journal 新时读实时数据；
POST `/api/review` 的任务状态核对、GET `/api/task`、`/api/alerts`
仍读快照。本任务把这三处改走与 `/api/state` 同一 `readDataLive`
实时分支（#635 的分支，原样复用，不重写）：journal 新时读实时数据，
任一实时调用失败回落快照；`bus_inbox` 的令牌规则不变。

## 规格发现（任务书给出的生产事实，本任务未另行实测现网）

- 快照 `ghostbus-data.json` mtime 停在 03:57:04Z，journal 已到 04:53Z；
  任务 #638 完成于 03:58:30Z——只比快照晚 86 秒，评审两次回 400
  `task not done`。
- `/api/alerts` 误报 3 条 member-silent critical（三号实际 04:52Z 都活着）
  与 #636/#637/#638 的过期 warning：成员在岗与任务完成都只在 journal
  里，快照里没有。
- #635 的 `readDataLive` 分支可用（见 v68 server.mjs 与
  task-635/ANALYSIS.md）：journal 新时 `bus_agents` / `bus_list_tasks` /
  `bus_sync` 覆盖 agents / tasks / seq；`bus_inbox`（agent chovy）单独
  失败时只 messages 回落快照。复用它，三处不需要各自再写一套实时拉取。

## 三处旧路径为什么错（v68 代码核对）

1. POST `/api/review`：`applyReview` 用 `readData()`（同步快照）核对
   任务状态，`status !== "done"` 即回 `task not done`。它之后的预检与
   写回确认走 `fetchTaskForReview` 的实时 `bus_list_tasks`，所以写回
   本身是实时的——只有第一道状态核对是旧的，评审在快照窗口里必被挡。
   批量评审（`/api/review/bulk`）共用 `applyReview`，同路修好。
2. GET `/api/task`：`taskTimeline` 用 `readData()`，返回快照里的
   claimed 状态与旧 `updatedAt`。
3. `/api/alerts`：`computeAlerts` 用 `readData()`，成员 lastSeen 与
   任务 claimed/queued 状态全是快照值：成员在岗算静默、已完成任务算
   卡住/排队超时。告警指纹（`alertFingerprint`）与阈值（静默 40 分钟、
   卡住 30 分钟、排队 15 分钟）与本任务无关，一律不动。

## 本任务的改法（v3 = v68 + 下列改动，diff 共 94 行增减）

- `applyReview`：状态核对 `readData()` → `await readDataLive()`。
  快照旧、任务已完成时放行；实时失败回落快照，仍按快照状态判；
  任务真未完成时仍拒绝；写回、去重、预检逻辑不动。
- `taskTimeline`：主体抽成纯函数 `taskTimelineFromData(d, id)`；
  同步 `taskTimeline(id)` 保持读快照（供旧测试用）；新增
  `taskTimelineLive(id)`（`await readDataLive()`）。`/api/task`
  路由改异步走实时分支，失败兜底同步 `taskTimeline`，形状不变。
- `computeAlerts`：主体抽成纯函数 `computeAlertsFromData(d, usage)`；
  同步 `computeAlerts()` 保持读快照；新增 `computeAlertsLive()` 与
  `buildAlertsLive()`（其余逻辑——`applyUsageAutoPause`、
  `visibleAlerts`、`updateAlertsHistory`、返回形状——与同步
  `buildAlerts` 逐项一致）。`/api/alerts` 路由改异步走实时分支，
  失败兜底同步 `buildAlerts`，指纹口径不变。
- 另加 `sampleAlertsHistoryLive()`，4 分钟定时器改调它：同一节拍的
  告警历史采样不再把过期快照告警记进历史；实时失败只记日志、不抛错，
  该节拍不采样（不回落快照采样，避免把过期告警重新记为进行中）。
- 导出新增：`applyReview`、`taskTimeline`、`taskTimelineLive`、
  `taskTimelineFromData`、`computeAlertsLive`、`computeAlertsFromData`、
  `buildAlertsLive`、`sampleAlertsHistoryLive`，供新测试断言。
- `readDataLive` 本身、`journalIsNewer`、实时缓存（按 headSeq /
  journal stat 键控）、`bus_inbox` 单独失败只回落 messages 的策略，
  全部沿用 #635，一字未改。

## 刻意没改的（残留，留给总管定夺）

- `applyOwnerDecision`（POST `/api/review/owner-decision`）仍是同步
  函数、仍读快照核对状态：它只写本地 reviews.json、不向中转写
  verdict，任务书的三处未点名它；改它要把整条 owner-decision 路由
  改异步，超出本任务范围。快照窗口里它仍可能把已完成任务判为未完成。
- GET `/api/review` 的待审列表（`buildReview`）仍读快照：它是待审
  队列视图，不是状态核对门；任务书未点名，不动。
- `clearAlert`（POST `/api/alerts/clear`）仍用同步 `computeAlerts`
  查指纹是否存在：手动清除是按当前告警集核对，任务书未点名，不动。
- `/api/state` 形状与现有测试不动；不重启现网服务，不动现网数据文件。

## 验收结果（本机桩 MCP 服务，不碰真实 A7A）

- 新测试 `tests/test_console_live_read_v3.mjs`：**12 项全过**。
  桩模拟快照旧（成员 lastSeen NOW-65 分钟、#636/#637/#638 未完成、
  快照 mtime NOW-65 分钟）+ journal 新（mtime NOW-5 分钟），断言
  新鲜度本身（#630 教训）：1 评审放行（快照 claimed、实时 done）；
  2 实时全失败回落快照（评审仍 `task not done`）；3 任务真未完成
  仍拒绝（且不写回 verdict）；4 成员在岗不报 member-silent；
  5 真实静默 50 分钟仍报 member-silent critical（指纹
  `critical:member-silent:worker-01`）；6 `/api/task` 返回 done
  与实时 completedAt；7 bus_inbox 抛错不拖垮三处（messages 回落
  快照）；8 过期 warning 消失（task-queued-long / task-stuck 归零）；
  9 `/api/state` 形状不变（seq 4411、done 4、成员 present）；
  10–12 HTTP 端到端（另起真服务端跑 `/api/task`、`/api/alerts`、
  POST `/api/review`，均过）。
  时间夹具全部相对测试启动时刻生成（快照 65 分钟前、实时 5 分钟前），
  不依赖固定钟点，总管任何时间复跑都应通过。
- 回归：#635 旧套件（13 项）跑 v3，**13 项全过**；`node --check`
  三文件通过。
- 杀伤力：同套新测试跑 v68 基线，**1 过 11 失败**（仅第 9 项
  `/api/state` 通过——v68 的 `/api/state` 本就已实时；其余 11 项
  失败，其中 1、4、6、8、10、11、12 是真新鲜度失败，2、3、5、7
  是 v68 根本没有这些实时函数/导出）。
- 与 v68 基线 diff 只动读数分支相关处（评审核对、任务轨迹、告警
  计算、两条路由、定时采样、导出）。

## 未做的事

- 未部署到 A7A；部署与现网验收由总管做。
- 未动中转任何代码与数据文件；未重启现网服务。
