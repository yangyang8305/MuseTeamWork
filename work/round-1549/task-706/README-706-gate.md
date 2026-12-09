# 任务 #706 放行流程说明：高风险任务执行前审批门

版本：服务端 v80 → v81-gate，界面 console-v80.html → console-ui-706.html，
fleet_send v708 → v709。部署与现网端到端验证由总管下一轮做，本轮只交付
可部署的服务端＋界面＋测试与本说明，不部署。

## 交付文件（~/workspace/muse-fleet/task-706/out/）

| 文件 | 字节数 | 说明 |
|---|---|---|
| server-v81-gate.mjs | 278544 | 改后控制台服务端全文（v80 基线 268741 字节） |
| console-ui-706.html | 185348 | 改后控制台界面全文（v80 基线 182308 字节） |
| fleet_send-v709.py | 82649 | 改后 fleet_send 全文（v708 基线 80280 字节） |
| tests/test_console_gate_release.mjs | 22956 | 服务端测试 10 项（node:test） |
| tests/test_console_gate_release_ui.mjs | 14548 | 界面桩测试 8 项（node:test，不依赖浏览器） |
| README-706-gate.md | 本文件 | 放行流程说明 |

基线核对（交付前已验）：server-v80.mjs 268741 字节 sha256
64a3e88320c3fa74…、console-v80.html 182308 字节 sha256
95cc7f8495a2701a…、fleet_send-v708.py 80280 字节 sha256
997595e82411956d…，与任务描述一致。

## 1. 打标：fleet_send.py --high-risk

用法：`fleet_send.py task [--force] [--high-risk] … <成员> <标题> <正文>`
（选项必须写在成员名之前，与 --force 等同款规则；写在成员名之后
会被 #628 防串位逻辑拒绝）。

行为：建任务前，在正文头加「」标记，只放正文，
不放标题（避免 300 字截断丢标记）。打标在标题截断之后执行
（mark_high_risk_body）：截断可能把「完整标题：…」追加进正文开头，
打标放最后一步才能保证标记始终在正文最开头。已带标记的正文不重复加。
派发日志（dispatch-transcript.jsonl / dispatch-log.jsonl）的 args 里
多一个 `high_risk` 字段；成功输出里多一个 `high_risk: true`。
不给 --high-risk 时行为与 v708 逐字节一致。

## 2. 判定：正文以标记开头即为待放行任务

服务端 `isHighRiskTask(t)`：`typeof t.body === "string"` 且
`body.startsWith("")`。标记在正文中间、前面有空格、
正文缺失时一律不算待放行。

## 3. 服务端接口（server-v81-gate.mjs，只加两条路由）

### GET /api/gate

返回 `{ pending, released, counts: { pending, released}}`。
pending：正文带标记、状态 queued/claimed、且无放行记录的任务；
released：正文带标记且已有放行记录的任务（不限状态，供核对放行结果）。
单项：`{ id, title, assignee, claimedBy, status, createdAt, updatedAt,
body（截到 300 字）, released, releasedBy, releasedAt}`。
与 GET /api/review 同款实时分支：journal 比快照新时走
buildGateListLive（readDataLive），实时失败回落快照。只读，不记审计。

### POST /api/gate/:id/release

入参 `{ by}`（by 缺失时默认“总管”，与审计同款 auditActor）。
顺序（fail closed，任一步失败不记放行）：

1. 实时读回任务（fetchTaskForGate：bus_list_tasks，30 秒超时，
与 fetchTaskForReview 同法；读回失败按 502 处理，不误判为不存在）。
2. 校验：任务不存在 → 404；正文不带标记 → 400 `not-high-risk`；
已完成/已取消 → 400 `task already finished`。
3. 本地已有放行记录 → 200 `{ ok: true, already: true, …}`，
不重复留言、不重复发消息、不重复记审计（幂等）。
4. 任务 comments 里无首行「放行：」的留言时，先留言
（bus_comment_task，正文见下）；留言失败 → 502，不发消息、不记放行。
留言正文首行：`放行：任务 #N 已放行，可以执行`，后跟放行人与时间。
5. 经 console 号给该成员（claimedBy 优先，缺失时用 assignee）发一条
中转消息（bus_send），正文 exactly：`任务 #N 已放行，可以执行`。
发送失败 → 502，不记放行、不记审计。
6. 写 gate-releases.json 并记审计 `gate.released`（target `task:N`）。

认领路径：留言已落地但本地无记录时（例如上次放行走到第 5 步失败），
不重复留言，仍发一次放行消息再记本地记录与审计，响应带
`adoptedComment: true`。放行消息正文本身是幂等的，重复一次无害。

## 4. 放行存储：gate-releases.json（持久化，不只放内存）

控制台目录下的新文件 `gate-releases.json`，对象，键为任务号字符串，
值为 `{ by, at}`，读写方式与 reviews.json 相同（`readGateReleases` /
`writeGateReleases`；文件不存在或内容无效时视为空对象）。
测试可用环境变量 `FLEET_CONSOLE_GATE_RELEASES` 指向桩文件
（与 #554 的 `FLEET_CONSOLE_REVIEWS` 同款做法）。
文件初始不存在即可，首次放行时创建；部署时不需要预建。

## 5. 审计与任务 history 机制

- 审计：放行成功记一条 `gate.released`（audit.json，
`{ at, actor, action, target: "task:N", detail}`），沿用现有
`appendAudit`；拒绝/失败不记审计（失败操作不记是 #251 的既有规矩）。
- 任务 history：中转**没有**直接追加 history 的接口。查过服务端现有
实现：POST /api/tasks/:id/reassign 与评审写回（applyReview）都是用
`bus_comment_task` 在任务上留言，留言即任务 comments，由
`taskTimelineFromData` 原样放进轨迹页的 `comments`（history）里。
放行沿用同一机制：放行留言首行「放行：任务 #N 已放行，可以执行」，
轨迹页可见；去重判定与 #433 评审 verdict 首行判定同法
（`hasGateReleaseComment` 查 comments 首行）。

## 6. 界面（console-ui-706.html）

待审区新增「待放行」小节（`#rv-gate-section`，容器 `#review-gate`，
计数 `#rv-gate-count`），位于待审列表之后、待主人决定之前。
`loadGate()` 每 10 秒主刷新（`refresh()` 内）与页面初始化时取
GET /api/gate；每行一卡片：任务号、标题、「待放行」徽标、成员、
创建时间、正文（300 字内）与一个「放行」按钮（`data-gate-release`）。
点「放行」先 `confirm`，确认后 POST `/api/gate/:id/release`
`{ by: 审核人下拉框}`，成功后刷新待放行列、待审列与总览；
失败 alert「放行失败：…」，不刷新。待审行计数文案新增「待放行 N」
（`reviewCountsText()`，gate 未加载时计 0）。
其余界面行为不动。

## 7. 放行操作流程（总管/主人在控制台）

1. 派发：`fleet_send.py task --high-risk <成员> <标题> <正文>` 建任务。
2. 成员在待放行状态下不得执行；控制台待审区「待放行」列可见该任务。
3. 总管/主人在待审区点该任务的「放行」，确认。
4. 成员收到中转消息「任务 #N 已放行，可以执行」，方可执行；
任务轨迹页可见放行留言；审计页可见 gate.released；待放行列里
该任务消失（进 released 列，可核对放行人与时间）。
5. 误点/重复点放行无副作用：第二次返回 already，不重复发消息与留言。

## 8. 测试跑法与实测结果

服务端测试（10 项，node:test，假中转 MCP + 假 fleet-ws + 临时目录跑
真实服务端，真实 HTTP 请求；另有 4 项纯函数导入断言）：

cd ~/workspace/muse-fleet/task-706/out
node --test tests/test_console_gate_release.mjs
# 基线对照（同套测试跑 v80）：
SERVER_UNDER_TEST=../work/server-v80.mjs node --test tests/test_console_gate_release.mjs

界面桩测试（8 项，node:test；抽内联 script 的纯函数进沙箱，桩 fetch/DOM，
不依赖浏览器）：

cd ~/workspace/muse-fleet/task-706/out
node --test tests/test_console_gate_release_ui.mjs
# 基线对照（同套测试跑 console-v80.html）：
UI_UNDER_TEST=../work/console-v80.html node --test tests/test_console_gate_release_ui.mjs

实测结果（2026-12-09 本机实跑）：

| 测试 | 改后 | v80 基线 |
|---|---|---|
| 服务端 test_console_gate_release.mjs（10 项） | 10 通过 / 0 失败 | 9 失败 / 1 通过（仅第 10 项基线对照本身按预期通过） |
| 界面 test_console_gate_release_ui.mjs（8 项） | 8 通过 / 0 失败 | 8 失败 / 0 通过 |

另：`node --check server-v81-gate.mjs` 通过；界面内联 script
`node --check` 通过；fleet_send-v709.py `python3 -c ast.parse` 通过，
且 --high-risk 解析/打标单元断言通过（含：打标在标题截断后仍居正文首、
空正文、已带标记不重复、成员名之后写 --high-risk 被拒、未知选项被拒）。

注意：两份测试在临时目录跑服务端时，需在服务端副本旁放一个仅导出
`runUsageNudgeWriteback` / `writeUsageFile` 的桩模块
`server-usage-nudge-writeback.mjs`（任务 #690 的真实模块只在 A7A
控制台目录，不在共享区；审批门代码路径不调用它，测试把自动改派
定时器设为 3600000ms 使其在测试期间不触发）。测试文件内已自动写桩。

## 9. diff 改动点清单（对照 v80，逐项只动审批门相关处）

server-v81-gate.mjs（新增 171 行、删除 0 行，纯加法）：
- 文件头注释：#706 说明块。
- 常量：`GATE_RELEASES_FILE`（`FLEET_CONSOLE_GATE_RELEASES` 环境变量可覆盖）。
- 新增：`HIGH_RISK_MARK`、`isHighRiskTask`、`readGateReleases` /
`writeGateReleases` / `gateReleaseOf`、`GATE_RELEASE_COMMENT_FIRST_LINE` /
`hasGateReleaseComment`、`buildGateListFromData` / `buildGateList` /
`buildGateListLive`、`fetchTaskForGate`。
- 新增路由：GET /api/gate、POST /api/gate/:id/release（见第 3 节）。
- 导出：`HIGH_RISK_MARK, isHighRiskTask, hasGateReleaseComment,
buildGateListFromData, buildGateList, buildGateListLive, readGateReleases`。

console-ui-706.html（新增 52 行、删除 3 行；删除的 3 行均为同款替换）：
- 待审区新增 `#rv-gate-section` 小节（容器 `#review-gate`、计数 `#rv-gate-count`）。
- 新增函数：`gateItem` / `gateListHtml` / `reviewCountsText` /
`renderGate` / `loadGate` / `releaseGate`。
- `renderReview` 的计数行改走 `reviewCountsText()`（加「待放行 N」）；
`refresh()` 与页面初始化各加一次 `loadGate()` 调用。

fleet_send-v709.py（新增 48 行、删除 10 行；删除的均为同款替换）：
- USAGE / TASK_USAGE / 文件头 docstring 加 `--high-risk` 说明。
- 新增 `HIGH_RISK_MARK` 与 `mark_high_risk_body()`（正文头打标）。
- `parse_task_args` 加 `--high-risk` 解析；`TaskArgs` 加 `.high_risk` 属性
（5 元组解包兼容不变）。
- `main` 的 task 流程：标题截断后、建任务前打标；派发日志 args 加
`high_risk`，成功输出加 `high_risk: true`。

未动：用量守门与自动改派逻辑、其他接口行为、其他守门与查重、标题截断
语义（打标只在其后追加一步）。代码与测试里不含任何密钥/token 值。

## 10. 部署注意（总管下一轮）

- 服务端部署为 server-v81-gate.mjs 时与 v80 同目录部署；
`gate-releases.json` 首次放行时自动创建，无需预建；
`server-usage-nudge-writeback.mjs` 真实模块已在 A7A 控制台目录，
不要用测试桩覆盖它。
- 界面部署为 console-ui-706.html（部署时按控制台惯例改名 console.html）。
- fleet_send 部署为 fleet_send-v709.py（沿用 v708→v709 版本命名）。
- 现网端到端验证（下一轮）：用 --high-risk 建一个打标任务 → 控制台
待放行列表可见、未放行前无放行记录 → 点放行 → 成员收到放行消息、
审计有 gate.released、任务轨迹页可见放行留言。

## 11. 存疑与未达标

- 未达标：无。服务端 10 项、界面 8 项均全过，基线对照各超半数失败
（服务端 9/10、界面 8/8），node --check 通过，diff 只动审批门相关处。
- 存疑 1（已处理并写清）：中转无直接追加 history 的接口，放行记录进
history 沿用 bus_comment_task 留言机制，与改派/评审同法（见第 5 节）。
- 存疑 2：放行消息发送超时丢响应时，重试会补发一次内容相同的放行消息
（正文幂等，仅多一条相同消息）；留言本身有首行去重，不会重复。
- 存疑 3：放行不做用量/在岗守门——按任务要求未加；放行对象是已派任务
的原定成员，不是新派发，不适用派发前守门。
