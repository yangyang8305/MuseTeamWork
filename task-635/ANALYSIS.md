# #634 分析：#630 的做法为何解不了生产缺陷

## 结论

#630 不是实现错，是规格错。缓存键加 journal mtime 只能让控制台
**重读同一份旧快照**，读到的数据不变。快照本身是旧的，问题不在
“缓存没失效”，而在“快照里就没有新数据”。

## 实测数字（总管已实测，任务书给出；worker-01 另行核对的部分已注明）

- 快照冻结：`ghostbus-data.json` 只在压实才重写，压实阈值 journal
  1MB 或 1000 条记录（`core-live-20261208.mjs` 365 与 506 行）。
  2026-12-08 02:03:43Z 至 02:55:24Z 快照冻结 **52 分钟**。
- `/api/state` 三号 `lastSeen` 冻结在 02:02 至 02:03Z，控制台误报
  **3 条 member-silent critical**。
- 现网对照：控制台 seq **4332**、done **555**，而中转实时 done **557**。
- 评审：控制台评审 #630 与 #632 回 `task not done`，因为评审时读的
  快照是 02:56:18Z 的，晚于两任务完成时间。
- worker-01 核对（2026-12-08 03:05Z，真实中转）：`bus_list_tasks`
  一次调用返回全部 **634** 个任务（任务书写作时为 633 个，差额即
  新任务 #634 本身）；`bus_sync(sinceSeq=4340)` 返回
  `headSeq 4355`；`bus_agents` 返回 4 名成员，实时 `lastSeenAt`
  为 03:04–03:05Z。

## #630 的做法为什么不行

1. JournalStore 上线后，中转写操作只追加
   `ghostbus-data.json.journal`，快照文件的内容、mtime、体积全部冻结。
2. #630 把缓存键改成“快照 mtime+体积 + journal mtime+体积”：
   journal 一增长，缓存失效，控制台重读快照文件。
3. 但重读的快照文件内容还是 02:03:43Z 压实那一刻的内容——
   新的心跳、任务完成、消息都只在 journal 里，不在快照里。
   所以重读多少次，`lastSeen` 还是 02:02，`done` 还是 555。
4. #630 的 10 项测试测不出这一点：它们只断言“重读次数 / 缓存命中”，
   不断言新鲜度。它的第 7 项“快照旧加 journal 新时读到新 lastSeen”
   是把快照文件内容**人为改写成新 lastSeen**再把 mtime 恢复成旧值——
   测的是缓存失效，不是生产新鲜度。生产里快照内容本身就是旧的，
   没有人替它改写。

## #634 的修法

只改控制台 `server.mjs`，不动中转。`journal` 比快照新
（journal mtimeMs 晚于快照 mtimeMs）时走实时分支：

- `bus_agents` 覆盖 `agents`，`bus_list_tasks` 覆盖 `tasks`，
  `bus_inbox`（agent chovy，`markRead:false`）覆盖 `messages`，
  `bus_sync` 只取 `headSeq` 覆盖 `seq`；
- `events` 列表与 `relayFiles`（`files` / `workspace`）仍用快照，
  滞后可接受；
- 任一实时调用失败则回落到快照解析，不抛错；
- 无 journal 文件、或 journal 不比快照新（压实后快照已赶上）时，
  行为与原来一致，不调中转；
- `/api/state` 返回形状不变；
- 实时结果按 `headSeq` 键控缓存（外加 journal stat）：同一 headSeq
  且 journal 未变时不重复调中转，headSeq 变了才重拉。

一个实现上的必然选择：`readDataCached` 是同步函数，`busCall` 是异步的，
实时分支塞不进 `readDataCached`。因此主体抽成同步的
`buildStateFromData(d, …)`，同步 `buildState` 仍走快照（行为不变，
供旧测试与 `/api/files` 用），异步 `buildStateLive` 走实时分支，
`/api/state` 处理器 await 它，失败再兜底同步 `buildState`。
`readDataCached` 本身保留 #630 的 journal 缓存键（journal 增长仍使
同步缓存失效），`clearStateSlimCache` 同步清理实时缓存。

## 验收结果（本机桩 MCP 服务，不碰真实 A7A）

- 新测试 `tests/test_console_live_read.mjs`：**10 项全过**。
  包括真新鲜度断言（快照旧、journal 新时返回新 lastSeen 02:50、
  seq 4355、done 由 1 变 3）、实时调用失败回落快照、无 journal /
  journal 比快照旧时不调中转、缓存按 headSeq 键控、形状不变、
  一次 `bus_list_tasks` 调用即全量。
- 同套测试跑 v67 基线与 #630 版：真新鲜度那条均失败
  （9 项失败、仅同步 `buildState` 不变那条通过，正好说明旧版只缺实时分支）。
- #630 的旧测试套跑新模块：**10 项全过**（同步缓存行为未变）。
- diff 只动读数分支相关处（5 个 hunk：缓存键+实时分支、
  `buildState` 抽取、`buildStateLive` 包装、`/api/state` 处理器、导出）。

## 部署前请总管核实的一点（实测发现的风险）

`bus_inbox`（agent chovy）要求令牌与 agent 匹配：worker-01 用自己的
令牌调 `bus_inbox`（agent chovy）实测返回
`Error: agent token required or wrong for: chovy`。
控制台的 `busCall` 用的是 console 号令牌（`console-agent-token.txt`），
按同一规则它也调不动 chovy 的收件箱——那样实时分支每次都会因
`bus_inbox` 失败而整体回落快照，等于没修。
请总管在部署验收时确认：console 号令牌是否有权读 chovy 收件箱，
或是否应把 `bus_inbox` 的 agent 改为 console（但那样只能拿到
console 自己的消息，见 v67 第 50 行注释：初版用 console 号 bus_inbox
曾把 `/api/state` 的全量收件箱改坏过）。
本交付按任务书字面写了 agent chovy；若总管确认令牌无权，
只需改这一处调用的 agent / 回落策略，测试桩相应改动即可。

## 未做的事

- 未部署到 A7A；部署与现网验收由总管做。
- 未动中转任何代码与数据文件。

---

# #635 返工：bus_inbox 失败不得拖垮实时分支（相对 #634 改了什么、为什么）

## 为什么返工

#634 在桩测试里 10/10、同套在 v67 与 #630 版上 1 过 9 失败，
杀伤力没问题；但按原样部署到生产等于没修。总管已在中转源码里核实：
`core.mjs` 的 `_inbox`（812 行）调 `_requireAgent`（661–668 行），
要求令牌与被读的 agent 匹配，否则抛
`agent token required or wrong for: chovy`（666 行）。
控制台 `busCall` 用 console 号令牌，所以 `bus_inbox(agent: chovy)`
在生产上必定抛 AGENT_AUTH；#634 把四个实时调用包在一个
`Promise.all` 里，任一失败整体回落快照——等于每次都回落快照，
`lastSeen` 照样冻结。#634 任务书里写 `bus_inbox` 覆盖 messages 是
规格错，不是实现错（本成员在 #634 验收时也独立实测到了该错误，
见上节“部署前请总管核实的一点”）。

## 相对 #634 改了什么（只动回落策略）

起点是共享区 `task-634/server-live-read.mjs`（未从 v67 重写），
交付为 `task-635/server-live-read-v2.mjs`：

- `readDataLive` 的四个实时调用由 `Promise.all` 改为
  `Promise.allSettled`，各自独立失败。`bus_agents` /
  `bus_list_tasks` / `bus_sync` 三者仍是必需的——三者任一失败或
  形状不对，整体回落快照；`bus_inbox` 单独失败时，只 `messages`
  回落到快照的 `base.messages`，`agents` / `tasks` / `seq` 仍用
  实时数据。`bus_list_tasks` 的全量核对（`total` 字段若存在须与
  长度一致）仍触发整体回落。
- 绝不把 chovy 的令牌给 console；绝不把 `bus_inbox` 的 agent 改成
  console（v67 第 50 行注释：初版用 console 号 `bus_inbox` 曾把
  `/api/state` 的全量收件箱改坏过）。
- 其余一律不动：`journal` 比快照新的触发条件、无 journal 时原路径、
  `headSeq` 键控缓存、`events` 与 `relayFiles` 仍用快照、`/api/state`
  形状不变、同步 `buildState` / `readDataCached` 行为不变。
  与 #634 版 diff 共 55 行，全在 `readDataLive` 内（含 #635 说明注释）。

## 测试（13 项，全过）

保留 #634 的 10 项（场景不变，全过）；新增 3 项：

- （a）第 11 项：`bus_inbox` 抛错时新鲜度仍成立——`agents` /
  `tasks` / `seq` 新、`messages` 为快照值，且四个调用各尝试一次
  （证明互不短路）。
- （b）第 12 项：四个调用全失败时整体回落快照，不抛错。
- （c）第 13 项：桩模拟令牌规则——桩的 `bus_inbox` 在 agent 为
  chovy 且令牌不是 chovy 号时抛 AGENT_AUTH（与生产 `_requireAgent`
  一致）；持 chovy 号令牌（桩占位符 `"chovy-token"`，非真实凭证）
  时允许；console 号令牌读自己的收件箱允许。
- 为使桩行为与生产一致，第 1、9 项的 `messages` 断言由“实时收件箱
  内容”改为快照值（桩里 `bus_inbox(agent chovy)` 用 console 号令牌
  调用时永远失败，`messages` 总是回落快照——这正是生产行为）。
  其余 8 项未动。

## 验收结果（本机桩 MCP 服务，不碰真实 A7A）

- 新测试 `tests/test_console_live_read.mjs`：**13 项全过**。
- 同套测试跑 v67 基线与 #630 版：真新鲜度那条均失败
  （各 11 失败，仅同步 `buildState` 不变与桩令牌规则两条通过）。
- 同套测试跑 #634 版：6 项失败（第 1、2、6、9、10、11 项——
  恰好是需要“`bus_inbox` 失败不拖垮实时分支”的那些），
  其余 7 项通过；说明 v2 与 #634 的差别正在回落策略上。
- #630 的旧测试套跑 v2 新模块：**10 项全过**；#634 的旧测试套
  跑 v2 新模块：**10 项全过**（同步缓存行为未变）。
- `node --check` 通过；diff 只动回落策略相关处。

## 未做的事

- 未部署到 A7A；部署为控制台 v68 与现网验收由总管做。
- 未动中转任何代码与数据文件；未把 chovy 的令牌给过 console。
