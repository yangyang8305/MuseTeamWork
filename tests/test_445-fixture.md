# 任务 #445 测试夹具说明（tests/test_445.mjs）

## 运行方式

在 `work-445/` 下运行：`node tests/test_445.mjs`。不依赖浏览器、
服务端与现网中转；只读基线 `server-v48.mjs` 与改后
`server-review-precheck-fix.mjs` 做抽取实跑与源码级 diff 检查。

## 夹具构成

测试从改后服务端源码中按锚点抽取三个函数（`hasReviewVerdict`、
`fetchTaskForReview`、`applyReview`）拼成一个可调用模块，注入以下桩：

- `busCall`：按脚本队列依次响应 `bus_list_tasks`（返回任务列表、
  返回空列表、或抛错），记录 `bus_comment_task` 调用次数、可设抛错。
  脚本耗尽后默认返回不含 verdict 的干净任务。
- `console`：只桩 `error`，捕获全部 error 日志行；`log` 为空操作。
- `readData`：固定返回本地任务 `[{ id: 442, status: 'done' }]`。
- `readReviews` / `writeReviews`：内存对象，代替 `reviews.json` 读写。
- `appendAudit`：记录审计条目（本任务不assert审计内容）。
- `CONSOLE_AGENT`：固定为 `'console'`。

## 场景脚本（按测试编号）

| # | bus_list_tasks 脚本 | bus_comment_task | 断言要点 |
|---|---|---|---|
| 1 | 抛错一次 → 返回含 verdict 的任务 | 正常 | deduped=true，写回 0 次，查 2 次，无 pre-check 日志 |
| 2 | 抛错两次 | 正常 | 写回 1 次，error 日志恰 1 条，含 442 / pre-check failed / dedup 未验证 |
| 3 | 直接返回含 verdict 的任务 | 正常 | deduped=true，写回 0 次，查 1 次，无日志 |
| 4 | 返回干净任务 | 正常 | 写回 1 次，deduped=false，查 1 次，无日志 |
| 5 | 空列表两次 | 正常 | 写回 1 次，error 日志恰 1 条 |
| 6 | 干净任务 → 含 verdict 的任务 | 抛错 | 写回抛错后确认读回命中，deduped=true（确认逻辑不变） |
| 7 | 干净任务 → 抛错 | 抛错 | error=review write-back failed，bus_list_tasks 共 2 次（确认不重试），无 pre-check 日志 |
| 8 | 抛错一次 → 含 verdict 的任务 | 正常 | 重试等待耗时 ≥400ms，deduped=true |
| 9 | 空列表 → 含 verdict 的任务 | 正常 | deduped=true，写回 0 次，查 2 次 |
| 10 | — | — | 剥离 #445 新增/改动块后与基线逐字节相同 |

## 关键常量

- 任务号固定为 `442`（复现事故任务）；verdict 留言首行为 `评审：过审`。
- 重试等待为 500 毫秒；第 8 项按下限 400 毫秒断言，留出计时抖动。
