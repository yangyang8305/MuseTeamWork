# 任务 #729：控制台加 GET /api/topic-check?title=…

服务端主题查重预检接口：读中转任务表（近 30 天）与共享工作区文件清单，
按 fleet_send.py 的主题查重同款口径判定，不建任务；返回放行／拦截与命中摘要。

## 接口

`GET /api/topic-check?title=<标题>`（只读，不建任务、不发消息、不记审计）

响应（200）：

```json
{
  "decision": "block",
  "title": "UI：总览页告警摘要区只留最高等级＋计数，其余折叠",
  "topic_terms": ["alert", "collapse", "count", "overview", "summary", "ui",
    "区只留最高等级", "告警", "总览", "折叠", "摘要", "计数"],
  "repo_hits": [{ "type": "repo", "path": "test_console_alert_summary_collapse.mjs",
    "where": "共享区", "matched": ["alert", "collapse", "summary"] }],
  "repo_total": 1,
  "task_hits": [{ "type": "task", "id": 701,
    "title": "UI：总览页告警摘要区只留最高等级＋计数，其余折叠",
    "matched": ["alert", "collapse", "count", "overview", "summary", "ui",
      "区只留最高等级", "告警", "总览", "折叠", "摘要", "计数"] },
    { "type": "task", "id": 703, "title": "告警摘要折叠方式调整",
      "matched": ["alert", "collapse", "summary", "告警", "折叠", "摘要"] }],
  "task_total": 2,
  "generic_only": { "repo_count": 1, "task_count": 2, "examples": [/* 前 3 仓库 + 前 2 任务 */] }
}
```

- `decision`：`block`（有仓库命中或任务命中）／`allow`（无命中）。
- `repo_hits`／`task_hits`：各列前 10 条；`repo_total`／`task_total` 为全量命中数。
- `generic_only`：只含通用词的候选计数与例子（旧口径下会命中、新口径下放行），
  不计入拦截。
- 错误：标题缺失／空白／超 500 字回 400（`{"error":"title required"}` 或
  `"title too long"`）；中转任务表读失败回 502（`{"error":"relay_unavailable"}`，
  不按“无命中”误放行）。

## 改动点（只动 topic-check 相关处）

基线 `server-v84.mjs`（即现网 v84 server.mjs）→ `server.mjs`，共 4 处纯新增，
无一行业务代码被改动或删除（`diff` 只有 4 个新增 hunk）：

1. 文件头：任务 #729 注释（9 行）。
2. `fetchBusTaskList` 之后：主题查重纯函数（任务 #724 版 fleet_send.py 口径的
   JS 移植，见下）。
3. `/api/tasks` 路由之前：`GET /api/topic-check` 路由（标题校验 → `buildTopicCheckLive`
   → 200／502）。
4. 文件末尾：导出主题查重纯函数供测试导入。

### 口径（与 fleet_send.py --check-topic / run_topic_check 一致）

- 提词 `extractTopicWords`：中文按同义词表最长匹配切词（4／3／2 字）、停用词分隔；
  ASCII 词剔扩展名与通用词（`TOPIC_GENERIC_EN`）、版本号 token（`v84` 之类）跳过。
- 命中判定 `topicMatchIsHit`：一次匹配里至少含一个非通用主题词；
  `TOPIC_GENERIC_TERMS` 通用词（ui／用量／成员／告警／总览／计数／摘要／控制台／
  fleet／send／check／topic／查重／预检／台账／夹具／覆盖／返工等）不单独构成命中。
- 仓库命中：只比共享区文件名 token（`wsWalk`，与 `/api/ws` 同源；不读 `.b64` 内容）。
- 任务命中：中转 `bus_list_tasks`（console 号，30 秒超时）取近 30 天未取消任务，
  比标题主题词；`createdAt` 非法或超 30 天的排除。
- 四张表（同义词 60、通用英文 20、通用主题词 32、停用词 46）由
  task-724/fleet_send.py 经 ast 抽出，与 Python 版逐字一致；JS 与 Python 差分核对：
  15 个标题的提词与一次完整 `run_topic_check`（仓库＋任务两路）结果完全一致
  （唯一差别是 Python 的工作树腿，服务端按设计不含——控制台没有 fleet_send 的
  本地工作树）。

## 基线对照

| 文件 | 字节数 | sha256 |
| --- | --- | --- |
| 基线 `server-v84.mjs.b64` 解码后 | 300558 | `fefb06aa8f761b860479fee43837e094536541370005fb00cb618eb20905f72b` |
| 交付 `server.mjs` | 312551 | `7fe134c5f458fea410a596400db08e78c0b4ac136f96cc3636f99b3d4837de8c` |
| 交付 `tests/test_console_topic_check.mjs` | 17155 | `28378079fbe1a04d7eff36811d74904ff672838083f0bab61ad7bac3baf34ac8` |

基线核对：共享区 `server-v84.mjs.b64` 取 `text` 字段 base64 解码，
sha256 前缀 `fefb06aa` 一致后再动手。`diff server-v84.mjs server.mjs` 只有
4 个新增 hunk（文件头、主题函数块、路由、导出），无删除、无改动行；
测试第 13 项另以路由集合断言：除 `/api/topic-check` 外无其他路由增减。

## 测试结果

运行：`node --test tests/test_console_topic_check.mjs`（Node 自带测试器，无第三方包；
桩中转只认本地回环，不碰真实中转、不联网）

**13/13 通过**（纯函数 5 项＋真实服务 8 项，假中转 MCP＋临时共享区目录跑真实服务端）。

| # | 测试 | 结果 |
| --- | --- | --- |
| 1 | 提词：#701 标题提词与 Python 版一致，版本号与停用词跳过 | 通过 |
| 2 | 通用词-only 不构成命中：全通用词标题放行，只进 generic_only | 通过 |
| 3 | 真重复仍拦截：改述标题共享核心词“折叠”即拦截 | 通过 |
| 4 | 仓库命中只比文件名 token：含 collapse 的文件命中，通用词-only 文件不命中 | 通过 |
| 5 | 近 30 天过滤：30 天外、已取消、非法 createdAt 排除 | 通过 |
| 6 | #701 同款标题报拦截，任务命中含 #701 自身，30 天外与已取消不进命中 | 通过 |
| 7 | 新标题报放行：无仓库命中、无任务命中、无通用词候选 | 通过 |
| 8 | 改述重复仍拦截：共享核心词“折叠”即拦截 | 通过 |
| 9 | 通用词-only 不构成命中：放行且 generic_only 计数正确 | 通过 |
| 10 | 非法标题 400：缺参、空串、空白、超 500 字 | 通过 |
| 11 | 中转读失败 502：bus_list_tasks 报错时不按“无命中”误放行 | 通过 |
| 12 | 不建任务：全部 topic-check 调用均未调 bus_create_task | 通过 |
| 13 | 基线对照：除 topic-check 外无其他路由增减 | 通过 |

基线负对照：同一套件对 `server-v84.mjs` 跑 0/13 通过（纯函数因导出缺失失败，
真实服务因接口不存在、就绪探针等不到 200 而失败），证明测试能检出接口缺失。
无基线文件时（共享区交付布局）第 13 项只做自查，套件仍 13/13 通过。

## 验收对照

| 验收项 | 情况 |
| --- | --- |
| 服务端测试不少于 8 项 | 13 项，全部通过 |
| #701 同款标题报拦截且命中含 #701 自身 | 第 6 项：`decision=block`，`task_hits` 首项即 id 701（`matched` 含 `折叠`／`collapse`） |
| 新标题报放行 | 第 7 项：`decision=allow`，两路命中与通用词候选均为 0 |
| 真重复仍拦截 | 第 3 项（纯函数）与第 8 项（真实服务）：改述标题共享核心词 `折叠` 即拦截 |
| 通用词-only 不构成命中 | 第 2 项（纯函数）与第 9 项（真实服务）：`decision=allow`，`generic_only` 计数正确 |
| 非法标题 400 | 第 10 项：缺参／空串／空白／501 字均 400，500 字整正常处理 |
| 中转读失败 502 | 第 11 项：`bus_list_tasks` 报错回 502 `relay_unavailable`，恢复后接口恢复 |
| 测试用桩 bus 不碰真实中转 | 桩中转只监听 127.0.0.1 临时端口，全程无真实中转调用 |
| 交付：共享区 task-729/（server.mjs、tests/、README-729.md，fleet-ws 与中转双路同 sha） | 见下“交付核对” |
| 只动 topic-check 相关处，不动其他接口与守门 | diff 仅 4 处新增，第 13 项路由集合断言；不部署 |

## 交付核对

- fleet-ws（A7A 共享工作区）`task-729/server.mjs`、
  `task-729/tests/test_console_topic_check.mjs`、`task-729/README-729.md`：
  `fleet_ws.py put` 自带读回核对通过。
- 中转共享区同路径三文件：`put716.py` 上传＋读回 sha256 核对通过，
  与 fleet-ws 一路 sha256 一致（见上表）。
- 本地构建输入（未交付，留本机备查）：`make_server.py`（由基线生成 server.mjs
  的脚本，4 处锚点各恰好命中一次才写出）、`topic-tables.json`（四张表的抽出结果）。
