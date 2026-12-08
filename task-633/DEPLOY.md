# 慢调用历史持久化（任务 #633）— 部署说明

## 基线与重要前提

- 基线：中转共享区 `core-live-20261208.mjs.b64`，解码后 `core.mjs` 为 71617 字节，
  sha256 `2b6daad4f4687931557f0155a84d9943ede677fedef42c33629767e28b32f77e`。
- **注意：该快照实际不含 #625 计时补丁**（文件内无 `slow` 相关代码；#625 补丁
  `task-624/core-timing.patch` 可对其干净应用即证明）。任务书称基线“含 #625 计时补丁”
  与快照内容不符。因此本补丁是**组合补丁**：先逐字包含已验收的 #625 计时记录逻辑
  （取自 `task-624/core-timing.patch`），再叠加 #633 的持久化增量。对基线打本补丁
  一次到位，得到的 `core.mjs` 同时具备计时记录与持久化，且已通过全部验证（见下）。
- **不要直接往现网已含 #625 的 `core.mjs` 上打本补丁**：#625 部分的 hunk 与现网
  内容重叠，会全部失败。按下面“部署步骤”走（先在基线副本上打好、验证、整体替换），
  或用“备选路径”先撤掉 #625 再打。

## 改了什么（补丁 `core-slowcalls-persist.patch`，31 个 hunk）

| 位置 | 改动 |
|---|---|
| 文件顶部常量 | `#625`：新增 `MAX_CALL_TIMINGS`（环形缓冲上限）；`#633`：默认上限改为 **1000**（环境变量 `GHOSTBUS_TIMING_MAX_ENTRIES` 仍可调），新增 `SLOW_CALLS_FILE_NAME = 'ghostbus-slow-calls.jsonl'` 与日志路径解析函数 `resolveSlowCallsFile` |
| `GhostBus` 构造函数 | `#625`：新增 `this._callTimings = []`；`#633`：新增 `_maxCallTimings`（`opts.maxCallTimings` 为测试缝，默认取环境变量值）、`_slowCallsFile`、`_slowCallsLoaded`、`_slowCallsFileLines` |
| `_serialized(fn, tool = null)` | `#625`：可选第 2 参数为 MCP 工具名，`performance.now()` 计时，`finally` 里记一条（含抛错调用），不影响原有串行逻辑 |
| `_recordTiming(tool, ms)` | `#625`：追加 `{ tool, ms, at }`，满上限丢最旧；`#633`：每条同时追加写 JSONL（见 `_persistTiming`） |
| 新增 `_persistTiming(entry)` | `#633`：`fs.appendFileSync` 追加一行 JSON；**任何写失败都吞掉**，绝不阻塞主调用；文件行数超过上限 2 倍时从内存缓冲重写轮转 |
| 新增 `_loadSlowCalls()` | `#633`：启动（`_init`，每进程一次）时读回 JSONL 恢复历史；损坏行跳过不致命；只保留最近上限条，多了就地压缩文件；文件缺失/不可读即纯内存模式 |
| 新增 `_rewriteSlowCallsFile()` | `#633`：按当前缓冲重写 JSONL（压缩/轮转用），失败吞掉；假设单进程独占该文件（与 JournalStore 对其数据文件的前提相同） |
| `slowCalls({ limit = 10, minMs = 0 })` | `#625` 行为不变：按耗时倒序返回最近慢调用，返回副本，不走 `_serialized`、自身不记时；`#633`：它读到的缓冲在启动时已从 JSONL 恢复，重启前的记录也包含在内 |
| 29 个公开方法各加 1 个参数 | `#625`：每个 MCP 工具对应的方法调用 `_serialized(…, '<工具名>')`；无 MCP 工具的 7 个方法不动、不计时 |

说明：`slowCalls` 保持 #625 的“最慢优先”排序与 `limit`/`minMs` 语义不变；
#633 保证的是底层历史（最近 1000 条）在重启后仍在。JSONL 文件位置默认在
**数据文件同目录**（`FileStore`/`JournalStore` 的 `store.file` 所在目录），
`MemoryStore`（无数据文件）时自动为纯内存模式。

## 部署步骤（A7A 上机，总管执行）

1. 备份现网文件：`cp ~/ghostbus/src/core.mjs ~/ghostbus/src/core.mjs.bak-20261208-633`
2. 取基线解码到临时目录，并打补丁（补丁头为 `core.mjs`，用 `-p0`）：
   `patch -p0 < core-slowcalls-persist.patch`
3. 语法检查：`node --check core.mjs`（必须通过）
4. 跑测试：把打好补丁的 `core.mjs` 与 `tests/test_slowcalls_persist.mjs` 放同一目录，
   执行 `node --test test_slowcalls_persist.mjs`，**12 项应全过**；
   另可把 `task-624/test-timing.mjs` 放同一目录跑 `node --test test-timing.mjs`，
   **14 项应全过**（#625 无回归）。
5. 把验证过的 `core.mjs` 拷到现网位置（整体替换，不要再对现网文件打补丁），
   按现有方式重启 GhostBus 服务。补丁只改 `core.mjs`，无需改配置。
6. （可选，供 MCP 直接查询）如需把查询暴露为 MCP 工具，在服务端 `callTool` 的
   switch 里加一行：`case 'bus_slow_calls': return { calls: bus.slowCalls(args) };`
  （#625 已说明；不加也不影响记时与持久化。）
7. 部署后验证：正常调几次工具（`bus_status`、`workspace_put_file` 等），
   查 `bus_slow_calls` 应看到记录；**重启 GhostBus 后再查，记录仍在**（此前重启即清空）；
   确认数据文件同目录出现 `ghostbus-slow-calls.jsonl`，一行一条 JSON。

备选路径（现网文件已含 #625、又想就地打补丁时）：先撤掉 #625 再打本补丁，
`patch -R -p0 < task-624/core-timing.patch`，然后按步骤 2–4 验证。
已实测：撤掉后文件与基线逐字节一致，打本补丁后与直接打补丁的结果逐字节一致。

## 回滚

- 代码回滚：`cp ~/ghostbus/src/core.mjs.bak-20261208-633 ~/ghostbus/src/core.mjs` 并重启。
- 历史回滚（不动代码）：删 `ghostbus-slow-calls.jsonl` 即回到纯内存模式——
  下次启动历史为空，之后的新调用仍正常记录在内存里，其他功能不受影响。
- 本补丁不改 state/快照格式、不改 `_save` 逻辑，回滚无迁移成本。

## 测试（`tests/test_slowcalls_persist.mjs`，12 项，`node:test`，零外部依赖）

覆盖：每调用追加一行 JSONL（文件在数据文件同目录）；重启后新进程读回历史；
上限轮转（上限 5 时 8 条只留最近 5 条，文件启动时压缩到 5 行）；文件超上限
2 倍时运行中轮转；`minMs` 过滤快调用；`slowCalls` 自身与非 MCP 方法不计时；
损坏行容忍（非 JSON、截断行、字段非法行跳过，合法行保留）；日志写失败不抛错
（日志路径指向目录时调用仍成功、内存历史仍在）；无日志路径时纯内存模式；
删 JSONL 即回到内存模式；抛错调用仍记录并持久化。
同套测试在原基线上跑 **12 项全失败**（基线无 `slowCalls`，`slowCalls is not a function`），
证明测试确实覆盖新功能。
