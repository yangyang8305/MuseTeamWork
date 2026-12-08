# GhostBus 服务端耗时日志 — 部署说明（任务 #625）

基线：`core-live-20261208.mjs.b64` 解码后 `core.mjs`（71617 字节，
sha256 `2b6daad4…b32f77e`，与 A7A 现网 `~/ghostbus/src/core.mjs` 一致，
2026-12-04 18:52 版）。补丁只加耗时日志，不改任何现有行为、不改数据格式、不动 `_save` 逻辑。

## 一、改了哪几处（补丁 `core-timing.patch`，31 个 hunk）

| 位置 | 改动 |
|---|---|
| 文件顶部常量 | 新增 `MAX_CALL_TIMINGS`（默认 200，可用环境变量 `GHOSTBUS_TIMING_MAX_ENTRIES` 调整） |
| `GhostBus` 构造函数 | 新增 `this._callTimings = []`（进程内环形缓冲） |
| `_serialized(fn, tool = null)` | 可选第 2 参数为 MCP 工具名；用 `performance.now()` 计时，`finally` 里记一条（含抛错调用），不影响原有串行逻辑 |
| 新增 `_recordTiming(tool, ms)` | 追加 `{ tool, ms, at }`（`at` 为 ISO 时间戳），满 200 条丢最旧的 |
| 新增 `slowCalls({ limit = 10, minMs = 0 } = {})` | 只读查询：按耗时倒序返回最近慢调用，返回副本；不走 `_serialized`、自身不记时 |
| 29 个公开方法各加 1 个参数 | 每个 MCP 工具对应的方法调用 `_serialized(…, '<工具名>')`，如 `bus_send`、`workspace_put_file`；无 MCP 工具的 7 个方法（`init`、`snapshot`、`restore`、`headSeq`、`listCapsules`、`archiveAgent`、`operatorResetAgentToken`）不动、不计时 |

## 二、设计选择：内存环形缓冲 + 只读查询入口（不写日志文件）

- **不产生磁盘 I/O**：疑似瓶颈正是 `_save()` 每次全量序列化 99.6MB 数据文件；热路径上再写日志文件等于每调用多一次写盘，会污染要测量的耗时本身。
- **不改数据格式**：缓冲只活在进程内存，不进 state、不进快照、不落盘；重启即清空，无迁移、无兼容问题。
- **有界内存**：默认 200 条，每条约 100 字节，总量可忽略；满了丢最旧的。
- **查询只读**：`slowCalls()` 不走 `_serialized`、不记时、不碰 state，即使总线正忙于慢调用也能查，且查本身不产生新日志。

## 三、部署步骤（A7A 上机，总管执行）

1. 备份现网文件：`cp ~/ghostbus/src/core.mjs ~/ghostbus/src/core.mjs.bak-20261208`
2. 在 `~/ghostbus/src/` 下打补丁：`patch -p0 < core-timing.patch`（补丁头为 `core.mjs`）
3. 语法检查：`node --check ~/ghostbus/src/core.mjs`（必须通过）
4. 按现有方式重启 GhostBus 服务（补丁只改 `core.mjs`，无需改配置；如服务有构建步骤，照常走）
5. （可选，供 MCP 直接查询）如需把查询暴露为 MCP 工具，在服务端 `callTool` 的 switch 里加一行：
   `case 'bus_slow_calls': return { calls: bus.slowCalls(args) };`
   不加也不影响记时；也可直接在服务端进程里调 `bus.slowCalls()` 查询。

## 四、部署后验证（对上一次 mcp 回归）

1. 正常跑一次 mcp 回归（`bus_status`、`bus_inbox`、`bus_list_tasks`、`workspace_put_file` 等常用工具各调一次）。
2. 查最近慢调用：`bus.slowCalls({ limit: 10 })`（或第 5 步暴露后的 `bus_slow_calls`），应看到每条含 `tool`（如 `bus_send`）、`ms`（数字毫秒）、`at`（ISO 时间戳），且按 `ms` 倒序。
3. 对账：取其中一次 `workspace_put_file`（或任意写操作）的 `ms`，与同一调用的 mcp 段耗时对比——两者应接近（差值仅为 MCP 传输层开销）；若 `ms` 占 mcp 段耗时 89–96%，即证实服务端耗时（`_save()` 序列化）是主因。
4. 跑测试复核（见下）：把补丁后的 `core.mjs` 与 `test-timing.mjs` 放同一目录，执行 `node --test test-timing.mjs`，14 项应全过。
5. 回滚：如有异常，`cp ~/ghostbus/src/core.mjs.bak-20261208 ~/ghostbus/src/core.mjs` 并重启即可。

## 五、测试（`test-timing.mjs`，14 项，`node:test`，零外部依赖）

覆盖：空缓冲初始状态；日志字段齐全（工具名/毫秒/ISO 时间戳）；29 个工具按真实 MCP 工具名记录；抛错调用仍记时；最慢优先排序；`minMs` 过滤；`limit` 钳制；环形缓冲满 200（测试用环境变量缩至 5 条验证）丢最旧；返回副本防篡改；查询自身不记时；无 MCP 工具的方法不计时；嵌套调用（`updateCapsule → getCapsule`）只记一次；慢 store（`save` 延迟 40ms）下计时含 `_save` 耗时；原有行为（消息收发、任务流转、文件读写、`status` 形状）不受影响。
