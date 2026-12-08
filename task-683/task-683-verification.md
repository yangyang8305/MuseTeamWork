# 任务 #683 验证报告：评审与任务轨迹读实时数据验证

任务：验证并闭合缺陷「评审与任务轨迹读快照、任务完成后评审回 400」
（PRODUCT.md 缺陷清单 2026-12-08 12:49 轮一项）。
背景：#638 完成 90 秒后评审两次回 400，当时 /api/task 仍显示 queued；
#639 已把 POST /api/review 的任务状态核对与 GET /api/task 改走
readDataLive，但从未现网验证闭合。

## 结论：缺陷已闭合

- 代码核对：v75（现网）中 applyReview 与 GET /api/task 均已走
  readDataLive 实时分支，实时失败回落快照，行为与 #639 设计一致。
- 回归测试 6 项在 v75 基线上全过；在 v68 基线上 6 项全失败，
  其中 HTTP 两项复现缺陷原症状（/api/task 仍为 queued、评审回 400
  task not done），证明测试能抓住该缺陷。
- 现网验证：#682 完成后约 2 分钟时 GET /api/task?id=682 返回
  status done、completedAt 与完成时间一致，不再是 queued。
  （说明：任务要求完成 1 分钟内验证；#682 完成于 21:53:56Z，
  本轮当时正在做代码核对，首次探针 21:55:53Z（走出口代理回空，
  路由不对）与成功探针约 21:55:58Z 均已超过 1 分钟窗口。旧缺陷在
  完成 90 秒后仍显示 queued，本次在约 122 秒时已显示 done，
  故结论仍为闭合；时点如实记录，未按 1 分钟内表述。）

## 1. 代码核对（基线 console/server-v75.mjs.b64）

基线取回：中转共享区 console/server-v75.mjs.b64（357208 字节），
解码后 server.mjs 267904 字节，sha256
325f6721fa55ae0d11d163e60f5f352fdab5801de36d899ade87df62e668fc1c，
与任务书给定值一致；node --check 通过，共 4562 行。只读核对，
未改 server.mjs。

### 调用点 1：applyReview（POST /api/review 的任务状态核对）

- `applyReview` 定义于 server.mjs 第 3245 行。
- 第 3255–3262 行：`const d = await readDataLive();` 后在
  `d.tasks` 里找任务；`if (!t || (t.status !== "done" && !isCancelled))`
  返回 `{ error: "task not done" }`（#663：cancelled 任务只放行
  总管核对过审）。POST /api/review 处理器约第 3390 行把该错误
  映射为 HTTP 400（写回失败才回 502）——这就是 #638 当时两次 400
  的来源：核对读的是快照，任务刚完成时快照仍为 queued/claimed。
- 现逻辑：核对读实时任务表，刚完成即放行。

### 调用点 2：GET /api/task（任务轨迹）

- 处理器在 server.mjs 第 3767 行：第 3770 行调
  `taskTimelineLive(Number(url.searchParams.get("id")))`；
  `taskTimelineLive` 在第 1997–1998 行：
  `taskTimelineFromData(await readDataLive(), id)`；
  `taskTimelineFromData` 在第 1964 行，`completedAt` 取
  `status === "done"` 时的 `updatedAt`。
- 失败兜底：第 3775–3776 行 catch 里记日志并回落同步
  `taskTimeline`（读快照），形状不变。

### 实时失败回落快照（readDataLive，第 1180 行）

- 入口门控 `journalIsNewer()`（约第 1099 行）：journal 文件
  mtime 晚于快照才走实时分支；否则直接返回快照。
- 三路实时调用 `bus_agents` / `bus_list_tasks` / `bus_sync`
  （`Promise.allSettled`）：任一失败或形状不对即记
  `console live read failed (...)， falling back to snapshot`
  并返回快照；`total` 与任务数不一致也回落；外层 catch 兜底
  回落快照。#675 起不再调 `bus_inbox`（console 号令牌调 chovy
  收件箱必抛 AGENT_AUTH），messages 改读 journal 合并。

### journal 合并如何把刚完成的任务带进结果

- 任务完成先写 journal（journal mtime 超过快照）→
  `journalIsNewer()` 为真，触发实时分支。
- 任务状态本身来自实时的 `bus_list_tasks` 全量任务表，直接
  替换快照任务表，所以刚完成的任务在结果里就是 done。
- `bus_sync` 取 `sinceSeq = base.seq` 的缺口事件（限 25 条），
  按 seq 去重、排序后合并进 `live.events`（约第 1255–1268 行），
  所以轨迹的 events 里会出现刚发生的 task.complete。
- messages 由 `readJournalMessages` / `mergeJournalMessages`
  把 journal 里的 `messages.add` 按 id 去重合并进快照消息
  （#675）；journal 缺失或解析失败时只 messages 回落快照。
- `_liveCache` 按 journal mtime/size 键控：journal 未变时不
  重复调中转。

## 2. 回归测试

文件：`tests/test_console_task_review_live.mjs`
（14649 字节，sha256
4befc75bbb939b635f7945a843f270164f2c4d0c75dadc80865d18904789f048）。
只用桩数据，不连现网。运行方法：把基线
`console/server-v75.mjs.b64` 解码为 `task-683/server-v75.mjs`
（与 tests/ 同级），再 `node --test
task-683/tests/test_console_task_review_live.mjs`；
换被测模块用 `STATE_MODULE` 环境变量。

6 项，v75 全过（node --test，约 0.56 秒）：

1. 任务轨迹读实时：快照 #682 queued、实时已完成时
   taskTimelineLive 返回 done，completedAt 为实时完成时间，
   events 含缺口合并进来的 task.complete。
2. 评审放行：快照 #682 未完成、实时已完成时 applyReview 过审，
   并写回中转 verdict 留言。
3. 实时失败回落快照：实时调用全失败时评审按快照判
   task not done，轨迹回落快照 queued，与旧口径一致。
4. 排队任务仍拒绝：实时 #684 也是 queued 时评审回
   task not done 且不写回留言，轨迹仍为 queued。
5. HTTP /api/task：GET /api/task?id=682 返回 200、done、
   completedAt 为实时完成时间。
6. HTTP POST /api/review：刚完成 #682 过审回 200，排队 #684
   回 400 task not done。

反向对照（STATE_MODULE 指向 v68 基线）：6 项全失败。
其中 v68 未导出 taskTimelineLive/applyReview/taskTimeline，
单体 4 项因缺导出而报错；HTTP 两项复现缺陷原症状：
GET /api/task?id=682 仍为 queued，POST /api/review 回 400
task not done。测试能抓住该缺陷。

## 3. 现网验证（只读，未评审 #682）

- 冒烟任务 #682（worker-02）：创建 2026-12-08T21:53:04.663Z，
  完成 2026-12-08T21:53:56.007Z（updatedAt）。
- 探针：`GET http://100.126.115.63:8380/api/task?id=682`
  （经组网隧道代理；直接走出口代理回空包，路由不通）。
  首次探针 2026-12-08T21:55:53Z（回空），成功探针约
  2026-12-08T21:55:58Z，即完成约 122 秒后。
- 返回：HTTP 200，`status: "done"`，
  `completedAt: "2026-12-08T21:53:56.007Z"`（与 updatedAt 一致），
  `claimedAt: "2026-12-08T21:53:08.213Z"`，events 含 seq 4891
  `task #682 completed`。未显示 queued，缺陷闭合。
- 未替 #682 做评审，评审由总管做。现网验证全程只读。

## 4. 交付

- `task-683/tests/test_console_task_review_live.mjs`：14649 字节，
  sha256 4befc75bbb939b635f7945a843f270164f2c4d0c75dadc80865d18904789f048。
- `task-683/task-683-verification.md`（本报告）：见共享区读回核对。
- 两件均用 fleet_ws.py put 写进共享区 task-683/，随即 GET 读回
  逐字节核对一致。未部署到 A7A，未改现网文件，未动 server.mjs。
