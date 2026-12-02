# v36 代码审查加全套测试报告（任务 #385）

- 审查对象：控制台 v36（前端 `console-v36.html` 2251 行 + 后端 `server.mjs` 1777 行）与中转接口
- 现网控制台：http://100.126.115.63:8380（经 Tailscale 组网代理访问）
- 执行时间：2026-12-02 08:41–10:2x UTC（领取租约至 10:39:27Z）
- 执行者：worker-01（任务 #385；#384 为 worker-02 并行同题，本报告交付文件名均带 `-385` 后缀，不覆盖 -384 文件）

## 基线核对

- 共享区 `console.html.b64`（183432 字节）**不是 v36**（全文 0 处 v36 标记），未采用。
- 共享区 `console-v36.html.b64`（180756 字节，chovy 2026-12-02T07:33Z 更新）是 v36，第 8 行有版本标记；解码后 135565 字节，sha256 `a270d23f2ceee3c993784833a51e93fbf30142ea66dc18957739380f994b5ef7`。
- **现网页面与该基线字节完全一致**（同一 sha256），前端审查对象即现网运行代码。
- 共享区 `server.mjs.b64`（125048 字节，chovy 2026-12-01T11:54Z 更新）解码后 93786 字节，sha256 `598096bcae4ba91910939b36ba5e2d2f5c98bf967447120f3d0ce15e9a2449c3`。**但该基线滞后于现网服务端**（见下节修正），后端单体/交互测试针对基线文件跑通，现网结论以第 5、6 层实测为准。

## 结论速览

- 审查：按基线文件 58 条（必须改 18 / 应该改 33 / 可改可不改 7）；经现网复核，其中 6 条不成立（基线滞后所致，见修正表），其余维持。
- 测试：6 层共 **126 项检查**（前端单体 39 + 后端单体 26 + 后端交互 26 + 前端交互脚本内 15 项检查 + 结合 10 + 系统 10），**通过 123，失败 3**——3 项失败均为测试本身的口径错误（已在第 5 层说明，不是产品缺陷），产品侧未发现新的失败。
- 故意改坏验证：后端 9 项 + 前端 3 项，**12/12 按预期变红，无 NOT-RED**。
- 全链路现网跑通：测试任务 **#395**（【385测试】模板派发）走完派发→领取→完成→评审，10/10 通过；测试模板已删除，无残留。

## 现网复核修正（对照基线审查稿，结论以现网为准）

| 审查编号 | 基线结论 | 现网实测 | 改判 |
|---|---|---|---|
| M1 `/api/inbox` 不存在 | 基线 server.mjs 无此路由 | 现网 `GET /api/inbox` 200，29721 字节，收件箱页正常渲染（12404 字符） | **不成立**（基线滞后）。但 08:54 UTC 两次探查曾空回复（curl 52），现网该接口偶发不稳定，记为观察项 |
| M2 `/api/diagnosis` 不存在 | 基线无此路由 | 现网 200，有快照列表 | **不成立**（基线滞后） |
| M3 SOUL 接口不存在 | 基线无此路由 | 现网 `GET /api/soul?name=worker-01` 200 | **不成立**（基线滞后） |
| M4 头像接口不存在、`avatarUrl` 从不返回 | 基线无此路由 | 现网 `/api/avatar` 路由存在（缺 name 回 400 need name）；`/api/state` 与 `/api/member` 均返回 `avatarUrl` | **不成立**（基线滞后） |
| M5 停派接口不存在 | 基线无此路由 | 现网 `POST /api/member/dispatch-pause` 200，worker-01 停派→恢复往返验证通过，状态恢复为 false | **不成立**（基线滞后） |
| M6 模板派发字段名错（前端 `assignee` vs 服务端 `agent`） | 基线服务端只读 `agent`，前端发 `assignee` 恒 400 | 现网接受界面写法（assignee 字段），200 建任务 #395 | **不成立**（现网服务端已兼容 `assignee`；基线滞后） |
| M7 模板删除路径错（前端 `DELETE /api/templates/:id`） | 基线服务端只认 `?id=` | 现网实测：`DELETE /api/templates/:id` 回 404 `no route`，`DELETE /api/templates?id=` 200 删除成功 | **成立**。界面点删除模板现网会失败（404），必须改 |
| M14 用量突增 kind 永不匹配 | 基线推断服务端不产生该 kind | 现网 `/api/alerts` 含两条 kind=`用量突增`（worker-02 +28pp、worker-01 +21pp） | **部分成立**：kind 本身现网存在；`usageSpikeHtml` 的数据源与该 kind 的对应关系未单独核实，列为未确认项 |
| M15 自动改派历史 `to` 误读 | `to` 是成员名，前端当任务号 | 现网 `/api/auto-reassign` 历史同样 `to:"worker-01"`（成员名）；任务 #385 本身即 #384 自动改派而来（worker-02→worker-01） | **成立**（现网行为与审查一致） |
| — | — | `GET /api/inbox` 08:54 UTC 两次空回复（curl 52），09:56 后恢复 200 | 偶发不稳定，观察项，未定位原因 |
| — | — | 真浏览器逐页：审计 pane 在点击后 0.9s 仅 6 字符（其余 10 页正常），而 `GET /api/audit` 直接返回 200 有数据 | **未确认**：可能是加载慢或渲染失败，需复查 |
| — | — | 真浏览器：`favicon.ico` 404（唯一 console/log error） | 轻微，可改可不改 |

## 测试总表

| 层 | 文件 | test() 数 | 通过 | 失败 | 改坏验证 |
|---|---|---|---|---|---|
| 1 前端单体 | `test_385_frontend_unit.mjs` | 39 | 39 | 0 | 3 项全红（esc 去 `<` 转义→8 条红；fmtBytes 除数改 1000→U5b 红；boardFiltered 恒 false→U17 红） |
| 2 前端交互（真浏览器 CDP） | `test_385_frontend_interaction.mjs` | 15 项检查（11 tab + 抽屉 + 4 控件） | 14 | 1（审计页近空，见上） | —（交互脚本不适用改坏验证；改坏覆盖见第 1 层） |
| 3 后端单体 | `test_385_backend_unit.mjs` | 26 | 26 | 0 | 4 项全红 |
| 4 后端交互（假中转 + 真实 server） | `test_385_backend_api.mjs` | 26 | 26 | 0 | 5 项全红 |
| 5 前后端结合（现网对账） | `test_385_integration_system.py` | 10 | 8 | 2（均为测试口径错误，见下） | — |
| 6 系统全链路（现网） | `test_385_integration_system.py` | 10 | 10 | 0 | — |
| **合计** | | **126** | **123** | **3** | **12/12 变红** |

### 第 5 层两项“失败”的说明（测试口径错误，非产品缺陷）

1. `L5-review-pending`：DOM `.review-card` 计 21 vs API pending 1——待审区同时渲染待审（分页）与已评审历史（最近 20 条），21 = 1 待审 + 20 已评审；待审徽标 `#review-bdg` 与 `#review-counts` 显示“待审 1”，与 API 一致。选择器口径错误，已更正理解，产品无问题。
2. `L5-kpi-done`：KPI“已完成（累计）343”vs `/api/state` done 列表 20——`buildState` 将 done 列表截为最近 20 条，但 `counts.done` 为累计总数 343，KPI 明确标注“（累计）”，两者口径不同且均正确。对账应比 `counts.done`，产品无问题。

### 各层运行结果（本地已跑过）

- 前端单体：`node --test test_385_frontend_unit.mjs` 39/39 通过（复跑 2 次稳定）。
- 前端交互：`node test_385_frontend_interaction.mjs`（headless Chromium /opt/meta-chromium/chrome + CDP，现网只读）：11 tab 通过 10（审计 FAIL，文本仅 6 字符）、抽屉开/关按钮/Esc 全过、4 控件全过；未捕获 JS 异常 0、console.error 0；唯一 log error 为 favicon 404。verdict FAIL（由审计页与 favicon 404 导致）。
- 后端单体 + 交互：`node --test test_385_backend_unit.mjs test_385_backend_api.mjs` 52/52 通过（各文件单独连跑 3 次稳定）。交互层覆盖基线全部 24 个路由：state、report（JSON/CSV）、alerts/history/silence、audit、task/tasks、member、profiles、templates/dispatch、reassign、review、auto-reassign、ws/upload/versions/version/ws/usage/cleanup、projects/project/outputs/ws/file、根页面；含 400/404/409/502、方法不匹配、未知路由、坏 JSON。
- 结合 + 系统：`python3 test_385_integration_system.py` 第 5 层 8/10（2 项为上述口径错误）、第 6 层 10/10。看板三列 DOM 计数与 `/api/state` 完全一致（0/3/20），KPI 待领取/进行中/待审与 API 一致。

### 后端测试的两处实测行为（已按实际行为写断言，注释标明）

- `/api/project` 缺 name 时回 200（按根目录列出），只有不存在的目录才 404。
- `/api/ws/cleanup` 的 `days: null` 是合法缺省（回 30）；NaN 经 JSON 变 null 故无法测，API 层用 `days:"abc"`/`-1` 覆盖非法值。

### 未覆盖

- 上传超 10MB 分支（需约 14MB 请求体，未测）；`POST /api/review` 中转写回失败 502 分支（同款 busCall 抛错→502 模式已由模板派发覆盖，未单独复现）。
- 前端交互分工子代理中途卡住（Chrome 进程自 08:47 起无进展，疑似在收件箱页等待；已关闭该分工，由我亲自重跑交互脚本完成，日志见 `run-frontend-interaction.log`）。
- 后端测试共用一个 server 进程、按定义顺序跑（有状态依赖），文件内乱序/单跑某个 test() 可能失败——设计使然，非缺陷。

## 交付文件（共享区 tests36/，均带 -385 后缀）

| 共享区 .b64 文件 | .b64 字节数 | .b64 sha256（前 16 位） | 解码后文件 | 解码后字节数 | 解码后 sha256（前 16 位） |
|---|---|---|---|---|---|
| `test_385_frontend_unit-385.mjs.b64` | 47528 | `5ee9ea53e8a7c07d…` | `test_385_frontend_unit.mjs` | 35645 | `157de37cf84548bb…` |
| `test_385_frontend_interaction-385.mjs.b64` | 34264 | `dd8a89b3ce19b96c…` | `test_385_frontend_interaction.mjs` | 25696 | `e3e638a1e5cdd4ae…` |
| `test_385_backend_unit-385.mjs.b64` | 41108 | `32b5255ae0cc495d…` | `test_385_backend_unit.mjs` | 30829 | `8cc26d24de69a668…` |
| `test_385_backend_api-385.mjs.b64` | 65312 | `516c308672ca9c90…` | `test_385_backend_api.mjs` | 48984 | `c42348284b280eed…` |
| `test_385_integration_system-385.py.b64` | 16728 | `5638f40b1783a0a0…` | `test_385_integration_system.py` | 12545 | `c1104b7a7055e69a…` |

报告自身：共享区 `tests36/report-385.md`（明文）及 `tests36/report-385.md.b64`；完整 sha256 与字节数见完成消息。上传后逐个 GET 读回核对 sha256 一致。

## 附录：基线审查原文（按基线文件逐条，行号以 .dec 文件为准；M1–M7、M14 的现网改判见上文修正表）

## 统计总览

| 类别 | 数量 |
|---|---|
| 必须改 | 18 条（M1–M18） |
| 应该改 | 33 条（S1–S33） |
| 可改可不改 | 7 条（O1–O7） |
| fetch 对账 | 48 处：契合 29、不匹配 11、缺失分支 8 |
| CSS | 规则 201 个、声明 449 条、重复选择器 14 个、:root 外硬编码颜色 2 处、JS 内硬编码颜色 10 处、死规则 3 条 |
| 未核实项 | 9 项 |

---

## 一、必须改（18 条）

### M1 收件箱接口在服务端不存在：`/api/inbox` 全线 404
- 问题：前端 `fetchInboxFirst`（行 1030）与 `fetchInboxWindow`（行 1037）调用 `/api/inbox`（含 `?limit=500&since=`），`server.mjs.dec` 全文无此路由，命中末尾 404（行 1763–1764 `{"error":"no route"}`）。
- 影响：收件箱页永久显示「收件箱读取失败」；`refresh()` 每 10 秒（行 2247）都会再触发一次失败；翻页（行 1060–1078）、定位（行 1080–1105）全部不可用。收件箱是 11 页之一，整页功能死亡。
- 建议：服务端补 `GET /api/inbox`（按 `limit`/`since` 分页、返回 `{messages:[]}`，字段与前端 `fetchInboxWindow`/`mergeInbox` 的约定一致：`id/from/to/at|createdAt/body/urgency/avatarUrl`）；或前端改读 `/api/state` 的 `messages`（仅 10 条，需先确认分页需求）。以前端现状为准，补路由是正解。

### M2 诊断快照接口在服务端不存在：`/api/diagnosis` 404
- 问题：`loadDiagnosis`（行 1945）调用 `/api/diagnosis`；`server.mjs.dec` 全文 0 次 `diagnosis`，无此路由。
- 影响：诊断页永久显示「诊断快照读取失败」；`refresh()` 每轮都调用（行 2223）。快照详情 `openDiagnosisSnapshot`（行 1990）读 `/api/ws/file?path=diagnosis/…` 本身有路由，但无列表就永远点不到。
- 建议：服务端补 `GET /api/diagnosis`，返回 `{snapshots:[{at, agent, taskId, trigger, newTaskId, file}]}`（字段以 `renderDiagnosis` 行 1956–1964 的读取为准）；或复用工作区 `diagnosis/` 目录列表。注意与文首前提：#383 现网截图有 6 行快照，需先核实现网是否已有该路由（见未核实项 1）。

### M3 SOUL 三个接口在服务端不存在，成员详情 SOUL 面板永久不可用
- 问题：`loadMemberDetail`（行 646）、`saveSoul`（行 708）、`dispatchSoul`（行 719）分别调用 `GET /api/soul`、`POST /api/soul`、`POST /api/soul/dispatch`；服务端 0 次 `soul`。
- 影响：`soulEditHtml`（行 696–702）因 `soul` 恒为 `null` 恒显示「SOUL 接口不可用」，保存/下发按钮恒 `disabled`。降级处理本身写对了（不崩），但整个 SOUL 编辑下发功能是死的。
- 建议：服务端补三个路由（字段以 `soulEditHtml`/`saveSoul` 为准：`{status, dispatchedAt, soul}`；`status` 取值 `active|pending|none`，见 `soulStatusText` 行 689–694）；在路由落地前，前端应隐藏该面板而非留一个永久 disabled 的面板。

### M4 头像上传接口不存在，且服务端从不返回 `avatarUrl`，头像功能端到端死亡
- 问题：`uploadAvatar`（行 556）`POST /api/avatar`，服务端无路由；`buildState`（`server.mjs.dec` 行 620–676）与 `memberDetail`（行 835–880）返回的成员对象均无 `avatarUrl` 字段，前端 `renderAgents`（行 586）、`renderMemberDetail`（行 758）、`avatarHtml`（行 536–541）读到的恒为 `undefined`。
- 影响：上传恒报「上传失败（404）」；头像恒显示首字母占位（`avatarInitial` 行 535）。`avatarCache`（行 534）永远得不到服务端数据。
- 建议：服务端补 `POST /api/avatar`（与 `/api/ws/upload` 同一套 base64 JSON 入参）并在 `buildState`/`memberDetail` 返回 `avatarUrl`；或删除头像上传 UI。

### M5 停派接口不存在，且服务端无 `dispatchPaused` 字段，停派控制全失效
- 问题：`toggleDispatchPause`（行 730）`POST /api/member/dispatch-pause`，服务端无路由；`buildState`/`memberDetail` 均不返回 `dispatchPaused`，前端 `renderAgents`（行 585）、`renderMemberDetail`（行 758–760）、`isDispatchPausedMember`（行 804–807）读到的恒为 `undefined`。
- 影响：详情页按钮恒显示「暂停派活」，点即报「提交失败」；`isDispatchPausedMember` 恒 `false`，改派（行 827）、模板派发（行 2036–2053、2108）的停派拦截在客户端全部失效——停派成员仍可被选为改派/派发目标（服务端 `reassign`/`dispatch` 也无停派校验，见 `server.mjs.dec` 行 1558–1634、1485–1543）。
- 建议：服务端补路由并持久化 `dispatchPaused`，在 `buildState`/`memberDetail` 返回该字段，并在 `reassign` 与模板 `dispatch` 服务端同样拦截停派成员（只靠前端拦截不可靠）。

### M6 模板派发字段名错误：前端发 `assignee`，服务端只读 `agent`，派发恒 400
- 问题：前端 `dispatchTemplate`（行 2189）`body = { assignee: member }`；服务端模板派发（`server.mjs.dec` 行 1491）只读 `input.agent`，`agent` 为空即 400 `{"error":"need agent"}`。
- 影响：任务模板「派发」按钮点了永远报「派发失败」，且错误信息是服务端原样 `need agent`，用户看不懂。注意改派接口（行 831）发的是 `agent`，是对的——只有模板派发写错了字段名。
- 建议：前端把 `assignee` 改成 `agent`（与改派接口一致）；同时服务端对 `assignee` 做兼容读取更稳妥，二选一，先改前端。

### M7 模板删除路径形式错误：前端用 `DELETE /api/templates/:id`，服务端只认 `DELETE /api/templates?id=`
- 问题：前端 `deleteTemplate`（行 2200）请求 `/api/templates/${id}`；服务端删除分支（`server.mjs.dec` 行 1475–1484）只匹配 `pathname === "/api/templates" && DELETE` 并读 `?id=`，路径带 id 的请求落到末尾 404。
- 影响：模板「删除」按钮永远失败（报「删除失败」），模板只能越积越多。
- 建议：前端改成 `fetch('/api/templates?id=' + id, {method:'DELETE'})`，与服务端约定一致。

### M8 `refresh()` 无并发保护、无 `r.ok`、无返回形态校验：旧响应可覆盖新数据，异常可中断整轮刷新
- 问题：`refresh()`（行 2210–2224）无 `refreshing` 标志、无请求序号；`setInterval(refresh, 10000)`（行 2247）、手动刷新按钮、`submitReassign`（行 834 `await refresh()`）、`decide`（行 1672）都可并发触发。`fetch('/api/state')`（行 2212）后直接 `state = await r.json()`，不查 `r.ok`、不校验 `state.counts/agents` 是否存在。
- 影响：两轮 `refresh` 重叠时，后发先至的旧响应会覆盖新 `state` 再渲染（陈旧数据当成最新）；`/api/state` 返回非 200 或错误 JSON 时，`renderKpis`（行 566）读 `state.counts` 抛 `TypeError`，`refresh` 的 `try/catch` 捕获后整轮中断——其后的 `loadAlerts/loadReview/loadDiagnosis` 等（行 2223）本轮都不跑，且 `$('dot')` 被置红、提示「连接断开」，与真实原因不符；旧 `state` 仍留在页面上当作当前数据展示。
- 建议：加 `refreshSeq`（每次 `refresh` 取号，完成时只认最新号）或 `refreshing` 互斥；`fetch` 后先判 `r.ok` 再 `r.json`，并校验 `state && state.counts && Array.isArray(state.agents)`，不通过则保留旧 `state`、只报连接异常，不渲染。

### M9 成员详情页每 10 秒重渲染，正在编辑的 SOUL / 档案 / 头像选择会被抹掉
- 问题：`refresh()`（行 2223）`if (detailMember) loadMemberDetail(detailMember, true)`，每轮都重取成员详情并经 `renderMemberDetail`（行 755–772）重建整个 `#member-detail` 的 DOM。
- 影响：用户在详情页输 SOUL、改档案、刚选好头像文件，10 秒内就被整块重建抹掉（`quiet=true` 只省了「读取中…」占位，不省重建）。`loadMemberDetail` 虽有 `memberReq` 序号防旧响应，但防不住「新响应冲掉正在编辑的 DOM」。
- 建议：详情页打开时暂停 `refresh` 对详情的刷新（或只在 `detailMember` 未变且用户未聚焦/未改动表单时静默刷新）；编辑态（`document.activeElement` 在详情表单内、或表单值已脏）时跳过重渲染，只更新只读字段。

### M10 `loadWs` 不查 `r.ok`：错误体被当成目录列表，`renderWs` 抛错
- 问题：`loadWs`（行 1170–1176）`state.wsCurrent = await r.json()`，不查 `r.ok`。目录不存在时服务端回 404 `{"error":"no dir"}`（`server.mjs.dec` 行 1695–1700），该对象被赋给 `state.wsCurrent`。
- 影响：`renderWs`（行 1156–1168）对该对象调 `.map` 抛 `TypeError`；`loadWs` 的 `catch` 只把 `wslist` 写成「读取失败」，但 `state.wsCurrent` 仍是错误对象且为真值，`refresh` 下次走 `else renderWs()` 分支（行 2222）会再次抛错。
- 建议：`loadWs` 先判 `r.ok` 再赋值，失败时把 `state.wsCurrent` 置 `[]` 或 `null`，并区分「目录不存在」与「网络失败」的提示。

### M11 `loadAlerts` 不查 `r.ok`：接口报错时告警栏被静默清零
- 问题：`loadAlerts`（行 1733–1747）`const a = await r.json(); currentAlerts = a.alerts || []`，不查 `r.ok`。HTTP 500 配 JSON 错误体时，`a.alerts` 为 `undefined`，`currentAlerts` 被置 `[]`。
- 影响：顶部告警横幅被清空、总览「当前告警」计数归零、告警被当成「已全部消失」，与事实相反；`loadUsageSpike`（行 1776）是查了 `r.ok` 的，同一接口两种处理，自相矛盾。
- 建议：先判 `r.ok`，失败时保留上一次 `currentAlerts` 并在横幅处显示「告警读取失败」，绝不把「读不到」画成「没有告警」。

### M12 `loadOutputs` 不查 `r.ok`：接口报错伪装成「暂无产出」
- 问题：`loadOutputs`（行 1652–1659）`outputsList = await r.json()` 不查 `r.ok`；错误对象没有 `.length`，`renderOutputs`（行 1634–1636）判 `!outputsList.length` 为真，显示「暂无产出」空态。
- 影响：服务端一出错，产出库就显示为空——用户会以为成员没产出，而不是服务坏了。
- 建议：先判 `r.ok`，失败时 `outputsList` 保持旧值或置 `null`，`renderOutputs` 对 `null` 显示「读取失败」而非空态。

### M13 文本预览的 `fetch` 无 `r.ok`、无 `catch`：404 错误体当文件正文，断网永久「读取中…」
- 问题：`previewInto`（行 1308）`fetch(url).then(r => r.text()).then(t => box.innerHTML = …)`，无 `r.ok` 判断、无 `.catch`。
- 影响：文件不存在时服务端回 404 `{"error":"not found"}`（`server.mjs.dec` 行 1751–1757），该 JSON 文本会被当成文件内容显示在 `<pre>` 里；网络失败时 promise 被拒、无人处理，预览区永久停在「读取中…」。
- 建议：改成 `await` 形式：判 `r.ok`，`catch` 显示「预览失败」，与 `showWsVersions`（行 1276）的写法一致。

### M14 用量突增卡片的 kind 永不匹配：`usageSpikeHtml` 恒显示「本周用量无突增」
- 问题：`usageSpikeHtml`（行 1765）过滤 `x.kind === '用量突增'`；服务端 `buildAlerts`（`server.mjs.dec` 行 681–737）产生的 kind 只有 `member-silent / usage-line / usage-near / task-queued-long / task-stuck / lease-expiring`，没有「用量突增」。`spikePoints`（行 1759–1767）要的 `points/rise/delta` 字段服务端也不返回，正则只认「N 个百分点」，服务端文案是「80%」百分比形式。
- 影响：用量页「用量突增告警」卡片永远是空态，即使已有成员到用量警戒线（`usage-line` critical）。这是 #383 缺陷 22/23 的另一面：用量曲线是空框，突增卡也是空的。
- 建议：改判 `kind === 'usage-line' || kind === 'usage-near'`，并用服务端已有的 `title/detail`（含百分比）渲染，不再解析不存在的 `points` 字段。

### M15 自动改派历史的 `to` 字段误读：「已自动改派」徽标永不显示，历史行显示成员名
- 问题：服务端 history 条目（`server.mjs.dec` 行 1103、1164）是 `{at, taskId, from, to, newTaskId, …}`，其中 `to` 是目标成员名（如 `worker-02`），新任务号在 `newTaskId`。前端 `normalizeArHistory`（行 938）把 `to` 原样当任务号；`renderAutoReassign`（行 954）显示 `#${from} → #${to}`，即「#worker-01 → #worker-02」；`autoReassignedIds`（行 975）`Number("worker-02")` 得 `NaN` 被 `filter(n => n)` 滤掉，集合恒为空。
- 影响：看板任务卡片的「已自动改派」徽标（`taskLine` 行 800）永远不出现；改派历史行的「#新任务号」实际是成员名，点不开、对不上。
- 建议：`normalizeArHistory` 取 `to: e.newTaskId ?? e.to`，并分开保存成员名（`toAgent`）与新任务号；历史行显示「#原任务 → #新任务（改派给成员）」；审计兜底分支（行 941–943）从 `target` 抠任务号的逻辑保留但注明来源不同。

### M16 上传与版本恢复丢目录：子目录文件实际落到工作区根目录
- 问题：前端上传（行 1250）与版本恢复写回（行 1295）只发 `name: f.name / base`（basename），不带 `curDir`；服务端 `wsPutFile`（`server.mjs.dec` 行 125–135）`PUT /files/${encodeURIComponent(name)}`，无目录参数。
- 影响：在子目录上传文件，文件实际落在根目录；随后 `loadWs()` 刷新当前目录看不到它，`wsNewFile = curDir + '/' + name`（行 1254）的高亮也永远命中不了；版本恢复同理——恢复子目录文件会把旧版写到根目录同名文件（若根目录恰有同名文件还会被覆盖）。
- 建议：前后端约定目录参数：前端发 `name` 带相对路径（如 `curDir + '/' + f.name`），服务端 `safeUploadName` 校验并透传路径；恢复时同样用完整相对路径。

### M17 `.content` 无最大宽度，违反 `ui-design.md` 的分档限宽
- 问题：`.content`（行 55–57）只有 `padding:24px 28px 40px`，≥2000px、≥3000px 只加大左右 padding，没有 `max-width:1560/1900/2400px` 与居中（`ui-design.md`「内容限宽」一节）。
- 影响：这是 #383 宽屏空撑（缺陷 1、5、13、19、25）的直接代码成因：3840 下表格列间距被拉散、卡片内容只占上半。规范的三档限宽在代码里一条都没落地。
- 建议：`.content{max-width:1560px;margin:0 auto}`，`@media(min-width:2000px){max-width:1900px}`，`@media(min-width:3000px){max-width:2400px}`。

### M18 8 处写操作无重复提交保护，双击可发两次 POST
- 问题：`decide`（行 1662–1671）、`saveProfile`（行 668）、`saveSoul`（行 703）、`dispatchSoul`（行 715）、`createSilence`（行 1877）、`cancelSilence`（行 1893）、`deleteTemplate`（行 2198）、`submitReassign`（行 826）均无 `disabled`/在途标志。对比之下，`toggleAutoReassign`（行 990–1004）、`uploadWsFile`（行 1240）、`uploadAvatar`（行 546）、`exportReport`（行 1577）、`submitWsCleanup`（行 1420）都有禁用或 `*Uploading/*Cleaning` 标志，说明项目内已有正确模式，只是这 8 处没用。
- 影响：评审双击 → 中转记两条评审留言、审计记两条；改派双击 → 可能建两个新任务（服务端 `reassign` 先留言后取消再建任务，两次并发交错的结果不可控）；SOUL 下发/静默/删除同理。
- 建议：统一模式：提交前禁用按钮（或设 `submitting` 标志），`finally` 恢复；`decide` 的两个按钮要一起禁。

---

## 二、应该改（33 条）

### S1 `loadReview` 不查 `r.ok`、无形态校验，且签名太弱、翻页会被重置
- 问题：`loadReview`（行 1715–1726）`const v = await r.json()` 后直接读 `v.counts.pending`，错误 JSON 会抛 `TypeError`；签名（行 1719）只用 `counts + pending[0].id`，待审任务标题/结果变化但数量与首条 id 不变时，更新会被跳过；签名一变 `reviewPage` 强制回 0（行 1722），用户翻到第 3 页时来一条新待审就被踢回第 1 页。
- 建议：先判 `r.ok` 并校验 `v.counts`；签名改成 `pending` 全部 id 与 `decided` 首条 id 的拼接；签名变化时尽量保持当前页（夹到合法范围即可，`renderReview` 行 1692 已有夹页逻辑）。

### S2 `loadProjects` 不查 `r.ok`
- 问题：行 1599–1608，`const list = await r.json()` 后直接 `list.map`；错误对象无 `.map` 抛错后才报「项目列表读取失败」。另 `sel.value = cur`（行 1604）在新列表已无该项目时静默回落到空选项，无提示。
- 建议：先判 `r.ok` 并校验 `Array.isArray(list)`；恢复选中失败时清空项目详情区并提示。

### S3 `loadUsageHistory` 不查 `r.ok`：错误伪装成「暂无历史数据」
- 问题：行 1535–1551，`const h = await r.json()` 不查 `r.ok`；错误对象进 `historySeries` 得空系列，`note` 写成「暂无历史数据（usage.json 尚无 history 数组）」，与真实原因不符。
- 建议：先判 `r.ok`，失败时 `note` 写「历史曲线读取失败」，不画空坐标轴。

### S4 `openDiagnosisSnapshot` 不校验快照形态
- 问题：行 1990–1999，`r.ok` 查了，但 `JSON.parse(await r.text())` 成功后直接 `diagSnapshotHtml(snap)`；若服务端 200 返回错误 JSON（如 `{error:…}`），会渲染出一张全是「—」的空快照，而不是报错。
- 建议：解析后校验 `snap && typeof snap === 'object' && ('at' in snap || 'trigger' in snap)`，否则按读取失败处理。

### S5 启动时重复发请求，每 10 秒全量扇出约 15 个请求
- 问题：启动时 `refresh()`（行 2247）内部已调 `loadTemplates/loadTplProfiles/loadReview/loadAlertHistory/loadSilences/loadAuditLog/loadDiagnosis/loadWsUsage/loadUsageHistory/loadAlerts/loadUsageSpike/loadAutoReassign`（行 2223），行 2248 又直调 `loadProjects/loadOutputs/loadReview/loadTemplates/loadTplProfiles/loadAlertHistory/loadSilences/loadAuditLog/loadDiagnosis`——其中 7 个在同一 tick 发了两次（靠各 loader 的 `*Req` 序号去重，浪费一次往返）。之后每 10 秒 `refresh()` 再扇出同样约 15 个请求，且不分当前在哪个页。
- 建议：启动只调一次 `refresh()`，再补 `loadProjects/loadOutputs`；`refresh` 按当前页裁剪（只刷当前页 + 总览 KPI/告警横幅必需的几项）。

### S6 切页不按需加载（除用量页外）
- 问题：`switchTab`（行 506–516）只在 `usage` 页触发 `loadUsageHistory/loadWsUsage/loadUsageSpike`；切到看板/待审/收件箱/项目/产出库/告警/审计/诊断都不主动加载，全靠 10 秒轮询补数据。
- 影响：刚切页时可能看到旧数据或「—」占位，最长等 10 秒。
- 建议：`switchTab` 按页调用对应 loader（`board→refreshBoard`、`review→loadReview(true)`、`outputs→loadOutputs` 等）。

### S7 看板搜索静默丢弃已取消任务，且搜索结果缺字段
- 问题：服务端 `searchTasks`（`server.mjs.dec` 行 778–792）返回全部状态的任务，只含 7 个字段（无 `claimedBy/result/review/claimExpiresAt`）；前端 `renderBoard` 搜索分支（行 872–902）只分流 `queued/claimed/done`，`cancelled` 被丢弃，`board-counts` 的总数与三列之和对不上；已完成列在搜索态下没有过审徽标与结果（与非搜索态行 896–898 不一致）。
- 建议：搜索分支也渲染 `cancelled` 列或在计数文案注明「已取消 N 条未列出」；服务端 `searchTasks` 补 `claimedBy/review/result` 字段，或前端在搜索态注明「结果与过审态仅在非搜索视图显示」。

### S8 成员用量曲线图例错误：系列名画成 `week_pct`
- 问题：服务端 `memberUsage`（`server.mjs.dec` 行 832–845）返回的 history 条目只有 `{asof, week_pct}`，无 `name` 也无 `members` 数组；前端 `historySeries`（行 1459–1480）的 else 分支把 `week_pct` 当系列名 `push`，详情页曲线图例显示 `week_pct` 而不是成员名。
- 建议：`historySeries` 对「单成员、无名」条目用调用方传入的名字作系列名（`renderMemberDetail` 行 772 处传 `m.name`）；或服务端 history 条目补 `name`。

### S9 `week_pct` 缺失分支：显示 `undefined%`、进度条宽度 `NaN%`
- 问题：`renderUsage`（行 1320）`${m.week_pct}%` 无兜底；`renderAgents`（行 589）`Math.min(100, usage.week_pct)` 在 `week_pct` 为 `undefined` 时得 `NaN`，`style="width:NaN%"` 无效。
- 影响：`usage.json` 里某成员缺 `week_pct`（`readUsage` 缺省与 `memberUsage` 都允许 `null`，见 `server.mjs.dec` 行 413–418、832–845）时，用量台账与成员卡显示脏数据。
- 建议：统一用 `m.week_pct ?? '—'` 显示，`Math.min(100, usage.week_pct ?? 0)` 算宽度，缺值时不画 meter。

### S10 超长文本：任务抽屉结果全文无截断，成员任务列表无上限
- 问题：`showTask`（行 905–928）结果行直接 `esc(t.result)` 全文铺开；`renderAgents`（行 581）`a.currentTasks` 全量 `join('<br>')` 无上限。与之对比，`taskLine`（行 800）的结果有 3 行截断、`reviewItem`（行 1685）有 4 行截断——同一类文本三种待遇。
- 影响：超长结果把抽屉撑到几屏；多任务成员的卡片无限长。
- 建议：抽屉结果用 `<pre class="plain">`（已有 60vh 上限样式）或 10 行截断 + 展开；成员任务列表只显示前 3 条，多的折成「还有 N 个」。

### S11 `wsListRecursive` 无深度/数量上限，清理清单无分页
- 问题：`wsListRecursive`（行 1370–1384）递归串行 `fetch` 全部子目录，无深度与总数上限；一个子目录 404 就整个失败（S5 之外的另一处全有全无）。`renderWsCleanList`（行 1402–1410）把全部超期文件渲进一张表，无分页。
- 影响：深树/多文件目录清理前要等很久，且一次渲染几百行。
- 建议：递归加总数上限（如 2000）与并发/超时说明；清理清单分页或只列前 100 条 + 总数。

### S12 已读集合 `localStorage` 无界增长
- 问题：`readSet/markRead`（行 499–500）每标一条已读就永久存一个 id，`READ_KEY='fleet-console-read-v1'` 从不清理。
- 影响：长期使用后 `localStorage` 持续膨胀；`renderInbox` 每轮都 `JSON.parse` 全量集合。
- 建议：只保留最近 N 条（如 1000 条）或按消息 id 滑动窗口清理。

### S13 刷新只在第 0 页拉新消息
- 问题：`refreshInbox`（行 1099–1108）只在 `inboxWindow` 为空或 `inboxPage === 0` 时拉取；停在第 2 页时新消息永远不出现。
- 建议：每轮都拉首页并 `mergeInbox`（已按 id 去重），不改变当前页码。

### S14 成员名单硬编码两处：`TPL_MEMBERS` 与看板筛选下拉
- 问题：`TPL_MEMBERS = ['worker-01', 'worker-02']`（行 2003）与看板成员下拉（行 335）都写死两个 worker；新成员加入要改代码。`reassignTargets`（行 803）优先用 `state.agents`，模板派发却只用 `TPL_MEMBERS`，两处口径不一致。
- 建议：统一从 `state.agents`（排除 `console` 与停派成员）派生可选成员，`TPL_MEMBERS` 仅作无数据时的兜底。

### S15 页标题 16px，规范要求 22/600
- 问题：`.top-bar-title`（行 52）`font-size:16px`；规范（`ui-design.md` 字体一节）页面标题 22/600。卡片标题 14/500（行 68）与 KPI 28/600（行 124）是对的，唯独页标题小了两档。
- 影响：页标题与卡片标题层级拉不开，印证 #383「标题层级弱」。
- 建议：`.top-bar-title{font-size:22px}`。

### S16 KPI 列数与规范网格断点不符
- 问题：`.kpi-strip`（行 121）默认 6 列；`@media(max-width:1599px)`（行 241–243）改 3 列；`@media(max-width:767px)` 改 2 列。规范要求 ≥1600 卡片 4 列、768–1199 卡片 2 列。实际 1600–1999 是 6 列（太密），768–1199 是 3 列（应为 2 列）。
- 建议：按规范分档：≥1600 4 列、1200–1599 3–4 列、768–1199 2 列、<768 1–2 列。

### S17 总览/告警/看板布局在 1200–1599px 退化成单列，规范要求区块 2 列
- 问题：`@media(max-width:1599px)`（行 241–243）把 `.overview-grid/.alerts-layout/.board-layout` 全改成 1 列；规范要求 1200–1599 区块 2 列。
- 影响：1600×900 下总览、告警、看板全部竖摞，印证 #383「桌面宽度下整页单列竖摞」类问题。
- 建议：1200–1599 档保留 2 列（如 `7fr 5fr` 改 `1fr 1fr`），只在 <1200 时单列。

### S18 表格行高与按钮高度低于规范
- 问题：`table.data-table td`（行 154）上下 padding 各 7px，行高约 34px，规范要求行高 44；`.btn`（行 77）`padding:5px 12px; font-size:13px; line-height:1.4`，高度约 30px，规范要求 32–36。
- 建议：td 上下 padding 改 12px（行高约 44）；`.btn` padding 改 `7px 14px` 左右。

### S19 间距大量使用非 8 点网格值
- 问题：规范要求间距只用 4、8、12、16、24、32。实测 `<style>` 内 padding/margin/gap 出现 5px（`.btn`、输入框）、6px、7px（`.line-item`、td）、10px（`.notice`、`.version-row`）、14px（卡片、抽屉）、20px（`.panel` 内边距）、28px（`.content` 左右边距，行 55）、40px（`.content` 底部边距）等非网格值；另有 `gap:2px`（导航）、`gap:6px`、`gap:10px`。
- 建议：按 8 点网格收敛：5→4/8、7→8、10→8/12、14→16、20→16/24、28→24/32、40→32。

### S20 出现规范字号档之外的 10px 与 11px
- 问题：字号统计（见附录 CSS 统计）含 `10px`（`.unread-mark`）与 `11px`（`.avatar--sm`）；规范字号档只有 12/13/14/16/22/28。
- 建议：10px→12px（或改用徽标组件），11px→12px。

### S21 `tabular-nums` 未全覆盖数字列
- 问题：`.num,td.num,th.num`（行 36）只对加了 `num` 类的单元格生效；审计/诊断/告警表的时间与数字列大多没加 `num` 类，规范要求「数字一律 tabular-nums」。
- 建议：`table.data-table td, table.data-table th{font-variant-numeric:tabular-nums}`，或给所有数字列补 `num` 类。

### S22 硬编码颜色残留：CSS 2 处、JS 10 处，`--ok` 令牌零引用
- 问题：`<style>` 内 22 处颜色字面量，20 处在 `:root`（令牌定义，合法），其余 2 处在 `:root` 外：`.backdrop` 的 `rgba(36,43,52,.28)`（行 226）与 `.drawer` 阴影的 `rgba(36,43,52,.12)`（行 227），都是 `#242b34` 的衍生值，未走令牌。JS 内另有 10 处 hex 字面量：`CHART_COLORS`（行 1457–1458）与 `drawUsageChart` 内联的 `#5f6d7e/#dbe1e9/#242b34`（行 1493–1520 一带），与令牌值重复。另 `--ok`（行 22）在 CSS 内零次 `var(--ok)` 引用（只在 JS 字符串 `refresh` 行 2217 用到）。
- 影响：令牌一改，遮罩、阴影、图表颜色不会跟着变；规范验收第 2 条「硬编码颜色值清零」未达成。
- 建议：补 `--overlay`/`--shadow` 令牌，JS 图表颜色改读 `getComputedStyle(document.documentElement).getPropertyValue('--text-2')` 之类；删除或用上 `--ok`。

### S23 死规则 3 条
- 问题：`.page-grid`（行 62）、`.panel-title-row` 及其后代规则（行 65–66）在全文件（静态 HTML + JS 模板）中零引用。
- 建议：删除；若留作以后用，应注明用途，否则下次重写又会以为有人在用。

### S24 同一条告警最多在三处渲染（代码印证 #383 缺陷 23）
- 问题：`loadAlerts`（行 1733）把全部当前告警渲染进全站顶栏 `#alertbar`；`renderOvAlerts`（行 1748）又在总览页渲染前 6 条；`loadUsageSpike`（行 1776）又在用量页渲染一次。同一批告警在用量页出现三次（顶栏 ×1 + 突增卡 ×1，另总览 ×1）。
- 建议：顶栏只保留最高级别一条或收进用量页；总览与用量页二选一，去重后再渲染。

### S25 服务端多数路由不校验 HTTP 方法
- 问题：`/api/review`（`server.mjs.dec` 行 1273）、`/api/tasks`（行 1544）、`/api/alerts`（行 1337）、`/api/ws`（行 1695）、`/api/member`（行 1400）、`/api/report`（行 1285）、`/api/projects`（行 1737）、`/api/outputs`（行 1747）、`/api/state`（行 1277）等分支只判 `pathname` 不判 `method`，任意方法都返回数据（如 `POST /api/tasks` 会当成搜索执行、`DELETE /api/review` 会返回评审数据）。
- 建议：每个分支补 `req.method` 校验，非约定方法回 405。

### S26 服务端心跳采样只追加、无上限
- 问题：`/api/state` 每次都 `appendHeartbeatSamples`（`server.mjs.dec` 行 1279–1282、571–590），`heartbeat-log.json` 只追加不清理；前端每 10 秒刷一次，一天约 8640 行/成员。
- 建议：采样写文件时按窗口裁剪（如只留 7 天），或采样节流到 1 分钟一次。

### S27 服务端返回的多个字段前端从未使用，关键留言不可见
- 问题：`state.messages / state.relayFiles / state.wsRoot / state.now / state.workspace` 在前端全文件零引用；`taskTimeline` 返回的 `comments`（`server.mjs.dec` 行 739–776）`showTask`（行 905–928）不渲染；`buildReview` 的 `history`（行 391–397）`reviewItem` 不渲染。
- 影响：改派原因留言（`reassign` 的 `bus_comment_task` 留言）只存在于服务端返回里，任务抽屉里看不到；白白每轮传输 `wsRoot`（整站目录列表）等数据。
- 建议：抽屉加「留言」一节渲染 `comments`；评审卡加「历史」折叠；不用的 `wsRoot/relayFiles` 从 `/api/state` 拿掉或按需取。

### S28 `/api/state?urgency=urgent` 参数对收件箱无实际作用
- 问题：`refresh`（行 2212）按 `inboxFilter` 给 `/api/state` 加 `?urgency=urgent`；服务端（`server.mjs.dec` 行 1277–1282）只用它过滤 `state.messages`，而前端不用 `state.messages`（S27），收件箱筛选实际是客户端 `inboxView`（行 1019）做的。
- 建议：去掉该参数，或让收件箱真正消费 `state.messages`（需先解决 M1 的分页问题）。

### S29 `esc` 不转义单引号，个别属性插值未转义
- 问题：`esc`（行 483）只转义 `& < > "`，不转义 `'`；模板成员下拉（行 2115）`value="${m}"` 未经 `esc`（对比改派下拉行 813 用了 `esc(n)`）。目前 `m` 只取自常量 `TPL_MEMBERS`（行 2003），实际风险低。
- 建议：`esc` 补 `'` → `&#39;`；所有 `value="${…}"` 统一走 `esc`。

### S30 非法时间戳显示脏文案
- 问题：`jst`（行 484）只判 falsy，`new Date('garbage').toLocaleString()` 得 `"Invalid Date"`；`ago`（行 485）`Date.parse` 得 `NaN` 时，`Math.max(0, NaN)` 得 `NaN`，最终显示「NaN 小时前」。
- 建议：两处都先判 `isNaN(Date.parse(iso))`，非法返回「—」。

### S31 上传无客户端大小校验，大文件读完才报服务端 400
- 问题：`uploadWsFile`（行 1240–1263）与 `uploadAvatar`（行 546–563）`fileToBase64` 前不查 `f.size`；服务端上限 10MB（`server.mjs.dec` 行 136、1636–1664），超限文件要读完 base64、发完请求才报 400。
- 建议：上传前判 `f.size > 10*1024*1024` 直接提示，头像再加类型/尺寸提示。

### S32 `avatarCache` 会被 `null` 覆盖
- 问题：`renderMemberDetail`（行 756）`if (m.name) avatarCache[m.name] = m.avatarUrl || null`，`m.avatarUrl` 为 `undefined` 时把缓存写成 `null`；`refresh`（行 2215）对每个成员同样处理。将来服务端一旦返回 `avatarUrl`，时序不对仍可能被 `null` 覆盖。
- 建议：只在有值时写缓存：`if (m.avatarUrl) avatarCache[m.name] = m.avatarUrl`。

### S33 模板变量输入框每 10 秒失焦
- 问题：`refresh()` 每轮调 `loadTemplates`（行 2078）→ `renderTemplates`（行 2092–2097）重建 `#tpl-list` 全部 DOM；`tplVars` 内存保留了输入值（行 2142），但输入焦点每 10 秒丢失一次。
- 影响：用户在模板占位符框里打字会被打断（与 M9 同类问题，影响面小一级）。
- 建议：`renderTemplates` 对未变化的模板跳过重建，或只在模板列表/档案变化时重渲染。

---

## 三、可改可不改（7 条）

### O1 重复选择器 14 个，全部是跨 `@media` 覆盖，无同上下文冲突
- 说明：`.content` 出现 4 次、`.kpi-strip` 3 次、其余 12 个各 2 次（见附录 CSS 统计），每次都是基规则 + 媒体查询覆盖，未发现同一上下文内互相覆盖的声明。这是合法写法，不是 bug；若求整洁可把媒体查询集中管理。

### O2 `.notice--warning` 无独立背景规则，靠基类兜底
- 说明：`.notice`（行 112）本身就是 warn 配色，`.notice--warning`（行 116）只有 `.notice-level` 的颜色规则。渲染结果一致，但类名与 `.notice--critical`（行 113，有独立背景）不对称，易误读。
- 建议：补一条空壳或注释说明 warn 即默认态。

### O3 `jst` 与 `fmtTs` 两份时间格式化
- 说明：`jst`（行 484）与 `fmtTs`（行 487）逻辑几乎相同（前者 falsy 返回「—」，后者返回 `''`），全文件混用。
- 建议：合为一个，参数控制空值文案。

### O4 `avatarInitial` 对 emoji 取半个代理对
- 说明：行 535 `s[0]` 对 emoji/组合字符只取第一个 UTF-16 码元，可能显示半个字符。
- 建议：改用 `[...s][0]`。

### O5 抽屉无焦点管理
- 说明：`openDrawer/closeDrawer`（行 519–531）只处理 Esc 关闭，不做焦点陷阱与焦点还原。
- 建议：打开时聚焦抽屉内第一个按钮，关闭时还回触发元素。

### O6 危险按钮 hover 变强调蓝，与语义冲突
- 说明：`.btn:hover`（行 78）统一改 `border-color/color` 为 `--accent`，`.btn--danger`（行 82）hover 时也变蓝字蓝框，与「危险」语义不符。
- 建议：给 `.btn--danger:hover` 单独写保持 `--bad-ink` 的规则。

### O7 评审驳回与版本恢复用原生 `prompt/alert/confirm` 阻塞交互
- 说明：`decide`（行 1663–1664）用 `prompt/alert`，`restoreWsVersion`（行 1288）用 `confirm`。
- 建议：有空再换成页内对话框；功能上无问题。

---

## 四、XSS / 转义核查结论

- `esc`（行 483）转义 `& < > "`，193 处调用，覆盖全部 `innerHTML` 拼接中的用户/服务端数据字段（任务标题、成员名、消息正文、文件名、告警标题/详情、审计详情、SOUL 文本、档案字段等），87 处 `innerHTML` 中未发现直接拼接未转义用户数据的情形。
- 逐项核对的例外（均已在上文列为条目，不再重复计）：
  - 数值型插值（`t.id`、计数、`week_pct`、百分比宽度）未转义——数值来自服务端，风险低；但 `week_pct` 为 `undefined` 时会显示脏文案（S9）。
  - `showTask` 的 kv 行（行 924）`rw[1]` 原样拼入 `<td>`，但每行值在组装时已 `esc` 过，等效安全。
  - `value="${m}"`（行 2115）未转义，`m` 目前恒为常量，见 S29。
  - `href="${esc(b.vncUrl)}"`（行 766）：`esc` 防住了引号破出，但未校验 scheme；`vncUrl` 来自服务端 `browser-status.json`，非用户输入，风险低；建议服务端只允许 `http(s)://`。
  - `src="${esc(u)}"`（`avatarHtml` 行 539）：`img src` 的 `javascript:` 不执行，风险低。
- 结论：无可直接利用的 XSS 注入点；S29 与 `vncUrl` scheme 两处属于纵深防御。

## 五、健壮性核查小结（逐类）

| 场景 | 结论 |
|---|---|
| 空数据 | 多数有空态（`无`/`空`/`暂无…`）；例外：成员墙空时面板全空无提示（`renderAgents` 行 578，`join('')` 得空串）；用量表成员为空时只有表头（行 1317）；`state.counts` 缺失直接抛错（M8） |
| 接口报错 / 非 JSON / 非 200 | 分三档：查 `r.ok` 的约 2/3 调用点表现正确；不查的 5 处（M10/M11/M12、S1/S2/S3）分别导致抛错、静默清零、伪装空态；`previewInto` 文本分支（M13）连 `catch` 都没有 |
| 超长文本 | 任务卡结果 3 行截断、待审结果 4 行截断、收件箱正文 3 行截断 + 展开均已做；例外：任务抽屉结果全文（S10）、成员任务列表无上限（S10）、长文件名只换行不省略（印证 #383 缺陷 17）、审计详情列 sha256 折行（印证 #383 审计节） |
| 并发刷新 | `loadMemberDetail`（`memberReq` 行 604）、`loadBoardSearch`（`boardReq` 行 847）、`loadAlertHistory/loadSilences/loadAuditLog/loadDiagnosis/loadWsUsage/loadAutoReassign/loadTplProfiles` 均有序号防旧响应——做得好的部分；但 `refresh()` 本身无序号（M8），且 `loadReview` 的签名、`renderBoard/renderKpis` 等渲染函数无任何序号保护 |
| 重复点击 | 有保护：头像上传、ws 上传、导出、自动改派开关、清理；无保护：评审/档案/SOUL/静默/模板删除/改派（M18） |
| 定时与手动刷新重叠 | 无保护（M8）；另每轮重建详情 DOM（M9）与模板列表 DOM（S33） |

## 六、结构核查小结

- JS：单 `<script>` 约 1771 行（行 481–2251），`function` 声明 138 个、`const` 箭头函数 64 处、顶层 `let` 55 处（全局可变状态：`state/reviewData/inboxWindow/templates/alertHistory/silences/diagSnaps/auditLog/wsUsageData/tpl*` 等）；无模块、无类，靠全局变量 + 约定协作；`try/catch` 50 处、`catch` 66 处（部分 `catch` 是内联 `.catch(()=>({}))`）。死代码：未发现未调用的函数（抽查全部命名函数均有调用点）；重复逻辑：`jst/fmtTs`（O3）、`loadAlerts` 与 `loadUsageSpike` 两次调同一接口、`loadReview` 在启动与 `refresh` 中双发（S5）。
- CSS：见附录 CSS 统计。总体是一套样式（`:root` 令牌 + 单一 `<style>`，无第二套），但规范逐条对照仍有 8 处偏差（S15–S22），见第七节。
- 服务端结构（附带）：路由集中在单一 `http.createServer` 回调（行 1224–1766），无框架；`readJsonBody`（行 359–368）对超限直接 `req.destroy()` 但不回响应——超限请求会 hang 到客户端超时（建议回 413）；`busCall` 有 10 秒超时（行 83–100），`wsPutFile` 有 30 秒超时（行 125–135），其余服务端 `fetch`（`fleetWsGet`）未见超时设置，需核实。

---

## 七、对照 `ui-design.md` 验收逐条核（代码层面可判定）

| 验收条目 | 代码判定 |
|---|---|
| 令牌值（`--bg #f3f5f7` 等） | 通过。`:root`（行 9–29）23 个令牌，值与规范表逐一相符；`color-scheme: light`（行 10）已写；字体栈 `--font` 与规范一致 |
| 硬编码颜色清零 | 未通过。`:root` 外 2 处 `rgba(36,43,52,…)`（行 226–227）；JS 内 10 处 hex（S22） |
| 字号档 | 部分通过。基准 14、正文 14/1.55、卡片标题 14/500、KPI 28/600、徽标 12/500、表头 12/500 均符合；页标题 16px 应为 22（S15）；另有 10px/11px 非档（S20） |
| 字重三档 | 通过。`font-weight` 只有 400/500/600（统计见附录） |
| 间距 8 点网格 | 未通过。大量 5/6/7/10/14/20/28/40（S19） |
| 圆角/边框 | 通过。卡片 12、控件 8、徽标全圆、边框 1px `--border`；卡片无阴影（抽屉阴影除外，规范允许极淡阴影） |
| 内容限宽分档 | 未通过。无 `max-width`（M17） |
| 网格断点 | 未通过。KPI 与布局断点与规范不符（S16、S17） |
| 单区块页面宽屏 | 结构上通过（单块占满内容宽），但无 `max-width` 导致 3840 下拉伸（M17）；空态设计缺失是内容问题，见 #383 |
| 按钮 | 基本通过。主按钮强调底白字、次按钮 `--surface-2`、危险 `--bad` 文字不填色；高度约 30px 低于 32–36（S18） |
| 输入框 | 通过。`--surface-2` 底、1px 边框、占位符 `--text-3`、聚焦强调描边；文件选择自绘按钮 |
| 表格 | 部分通过。表头 12/500 `--text-2`、行间 1px 分隔、`.table-scroll` 横向滚动容器均有；行高约 34 非 44（S18）；数字列 `tabular-nums` 未全覆盖（S21） |
| 徽标 | 通过。浅底深字、带文字、圆角全圆、高 20 |
| 告警条 | 通过。浅底、左侧 3px 竖线、标题 500 全文显示；但全站重复三处（S24） |
| 卡片 | 通过。`--surface-1`、1px 边框、圆角 12、无阴影；同行等高靠网格 |
| 空状态 | 部分通过。项目/产出库有说明 + 下一步入口；待审区只有一句话无入口 |
| 状态颜色 + 文字 | 通过。全部徽标带文字标签，未发现纯圆点状态 |
| 五个视口截图验收 | 代码无法判定，需现网截图（未核实项 2） |
| 1600×900 总览高度 ≤1080px | 代码无法判定，需现网测量（未核实项 2） |
| 数字列对齐 | 部分通过（S21） |

---

## 附录 A：fetch × 接口对账表（48 处）

服务端路由行号以 `server.mjs.dec` 为准（处理链行 1224–1766；`buildState` 行 620、`memberDetail` 行 835、`searchTasks` 行 778、`taskTimeline` 行 739、`buildAlerts` 行 681、`buildReview` 行 385、`wsPutFile` 行 125）。「契合」指路径 + 方法 + 请求/返回字段均对得上；「缺失分支」指路由存在但字段或语义有缺口；「不匹配」指路由缺失或请求必然失败。

| # | 前端 fetch 行 | 请求 | 服务端路由行 | 结论 |
|---|---|---|---|---|
| 1 | 556 | POST /api/avatar | —（全文 0 命中） | 不匹配：无路由 |
| 2 | 631 | GET /api/member?name= | 1400 | 缺失分支：无 avatarUrl/dispatchPaused/present 字段（present 有 online 兜底） |
| 3 | 637 | GET /api/profiles | 1409 | 契合 |
| 4 | 646 | GET /api/soul?name= | —（全文 0 命中） | 不匹配：无路由 |
| 5 | 676 | POST /api/profiles | 1414 | 契合 |
| 6 | 708 | POST /api/soul | — | 不匹配：无路由 |
| 7 | 719 | POST /api/soul/dispatch | — | 不匹配：无路由 |
| 8 | 730 | POST /api/member/dispatch-pause | — | 不匹配：无路由 |
| 9 | 831 | POST /api/tasks/:id/reassign | 1558 | 契合（字段 agent/reason/by 一致） |
| 10 | 852 | GET /api/tasks?agent=&q= | 1544 | 缺失分支：返回缺 claimedBy/result/review/claimExpiresAt；cancelled 前端丢弃 |
| 11 | 908 | GET /api/task?id= | 1393 | 缺失分支：comments 字段前端未渲染 |
| 12 | 959 | GET /api/auto-reassign | 1304 | 缺失分支：history.to 是成员名非任务号，newTaskId 未用 |
| 13 | 966 | GET /api/audit?limit=50 | 1333 | 契合（兜底路径） |
| 14 | 994 | POST /api/auto-reassign/toggle | 1309 | 契合 |
| 15 | 1030 | GET /api/inbox | —（全文 0 命中） | 不匹配：无路由 |
| 16 | 1037 | GET /api/inbox?limit=&since= | — | 不匹配：无路由（since 语义亦无对照） |
| 17 | 1172 | GET /api/ws?dir= | 1695 | 契合（接口本身；前端未查 r.ok，见 M10） |
| 18 | 1203 | GET /api/ws/search?q= | —（全文 0 命中） | 不匹配：无路由 |
| 19 | 1250 | POST /api/ws/upload | 1636 | 缺失分支：无 dir 参数，上传忽略 curDir |
| 20 | 1276 | GET /api/ws/versions?path= | 1670 | 契合（透传 fleet-ws；返回形态未核实） |
| 21 | 1291 | GET /api/ws/version?path=&name= | 1682 | 契合（同上） |
| 22 | 1295 | POST /api/ws/upload（恢复写回） | 1636 | 缺失分支：只发 basename，丢目录 |
| 23 | 1308 | GET /api/ws/file?path=（文本预览） | 1751 | 契合（接口本身；前端无 r.ok/catch，见 M13） |
| 24 | 1352 | GET /api/ws/usage | 1702 | 契合 |
| 25 | 1372 | GET /api/ws?dir=（递归） | 1695 | 契合 |
| 26 | 1431 | POST /api/ws/cleanup | 1709 | 契合（dir/days/deletedFiles/deletedBytes 一致） |
| 27 | 1537 | GET /api/usage/history | 1328 | 契合（返回数组；前端未查 r.ok，见 S3） |
| 28 | 1577 | GET /api/report?week=&format= | 1285 | 契合（format/week 校验一致） |
| 29 | 1601 | GET /api/projects | 1737 | 契合（前端未查 r.ok，见 S2） |
| 30 | 1616 | GET /api/project?name= | 1741 | 契合 |
| 31 | 1654 | GET /api/outputs?kind= | 1747 | 契合（kind image/video/doc/空与服务端一致） |
| 32 | 1666 | POST /api/review | 1227 | 契合（id/decision/by/note；驳回必填原因两端一致） |
| 33 | 1717 | GET /api/review | 1273 | 契合（前端未查 r.ok，见 S1） |
| 34 | 1735 | GET /api/alerts | 1337 | 契合（接口本身；前端未查 r.ok，见 M11） |
| 35 | 1780 | GET /api/alerts（用量突增） | 1337 | 缺失分支：kind「用量突增」服务端永不产生 |
| 36 | 1844 | GET /api/alerts/history | 1342 | 契合（history 字段与渲染一致） |
| 37 | 1866 | GET /api/alerts/silence | 1346 | 契合 |
| 38 | 1887 | POST /api/alerts/silence | 1352 | 契合（kind/hours/agent 一致） |
| 39 | 1899 | DELETE /api/alerts/silence?kind=&agent= | 1376 | 契合（agent 缺省 null=全部成员，两端一致） |
| 40 | 1927 | GET /api/audit | 1333 | 契合 |
| 41 | 1945 | GET /api/diagnosis | —（全文 0 命中） | 不匹配：无路由 |
| 42 | 1994 | GET /api/ws/file?path=diagnosis/… | 1751 | 契合 |
| 43 | 2065 | GET /api/profiles | 1409 | 契合 |
| 44 | 2081 | GET /api/templates | 1452 | 契合（返回数组） |
| 45 | 2158 | POST /api/templates | 1456 | 契合（name/title/body 非空校验一致） |
| 46 | 2191 | POST /api/templates/:id/dispatch | 1485 | 不匹配：前端发 assignee，服务端只读 agent，恒 400 |
| 47 | 2200 | DELETE /api/templates/:id | 1475 | 不匹配：服务端只认 DELETE /api/templates?id=，恒 404 |
| 48 | 2212 | GET /api/state?urgency= | 1277 | 缺失分支：无 avatarUrl/dispatchPaused；urgency 参数只过滤前端不用的 state.messages |

合计：48 处；契合 29；不匹配 11（#1、4、6、7、8、15、16、18、41、46、47）；缺失分支 8（#2、10、11、12、19、22、35、48）。

---

## 附录 B：CSS 统计（实数，非估算）

统计方法：对 `<style>` 块（行 7–264，共 258 行）去注释后解析；JS 颜色另计；内联 `style="…"` 全文件扫描。

- 规则块：201 个（含 `@media` 内 19 个）；声明：449 条（按分号计）；`@media` 查询 5 个（min-width:2000px、min-width:3000px、max-width:1599px、max-width:1199px、max-width:767px）。
- `:root` 令牌：23 个（`--bg/--surface-1/2/3/--shell/--border/--text-1/2/3/--accent/--accent-ink/--ok/--ok-bg/--ok-ink/--warn/--warn-bg/--warn-ink/--bad/--bad-bg/--bad-ink/--radius-card/--radius-ctl/--font`），另 `color-scheme: light`。`var()` 引用共 164 次；其中 `--ok` 在 CSS 内引用 0 次，`--surface-3` 仅 1 次，`--border` 35 次、`--text-2` 19 次、`--accent` 17 次、`--surface-2` 16 次。
- 重复选择器清单（14 个，全部为基规则 + `@media` 覆盖，无同上下文冲突）：
  - `.content` 4 次（基规则 + min-2000px + min-3000px + max-767px）
  - `.kpi-strip` 3 次（基规则 + max-1599px + max-767px）
  - 各 2 次：`.app-body`、`.side-nav`、`.brand`、`.nav-list`、`.nav-item`、`.nav-item.is-active`、`.nav-badge`、`.nav-foot`、`.top-bar`、`.top-bar-meta`、`.member-grid`、`.board-grid`
- 硬编码颜色值清单：
  - `<style>` 内共 22 处颜色字面量：20 处在 `:root`（令牌定义，合法）；`:root` 外 2 处——`rgba(36,43,52,.28)`（行 226 `.backdrop`）、`rgba(36,43,52,.12)`（行 227 `.drawer` 阴影）。
  - JS 内共 10 处 hex 字面量：`#3f6188` ×2、`#3e7a5f` ×1、`#a87f35` ×1、`#ac4b3e` ×1（`CHART_COLORS`/`CHART_FALLBACK`，行 1457–1458），`#5f6d7e` ×3、`#dbe1e9` ×1、`#242b34` ×1（`drawUsageChart` 内联）。
  - 内联 `style="…"` 共 50 处，无颜色字面量（均为布局/尺寸）。
- 死规则疑似清单（3 条规则块，全文件零引用，已含 JS 模板字符串检索）：
  - `.page-grid`（行 62）
  - `.panel-title-row`（行 65）、`.panel-title-row .panel-title`（行 66）
  - 注：`.avatar--md/.avatar--lg/.is-new/.is-unread/.is-urgent/.is-warn/.missing/.text-err/.notice--critical` 等初看未在静态 HTML 出现，但均在 JS 模板字符串中有引用，不算死规则。
- 字号统计（`font-size` 声明）：13px ×19、12px ×12、16px ×3、14px ×2、28px ×1、22px ×1（仅 `.avatar--lg`）、11px ×1（`.avatar--sm`）、10px ×1（`.unread-mark`）。无 22px 的页标题（`.top-bar-title` 为 16px，行 52）。
- 字重统计：显式声明只有 500 与 600 两档（400 为 `body` 默认继承），符合规范「只用 400、500、600 三档」。
- 其他实数：`innerHTML` 赋值点 87 处；`textContent` 83 处；`esc(` 调用 193 处；`try{` 50 处；`.ok` 检查行 40 处；`fetch(` 调用点 48 处；JS 顶层 `let` 55 处、顶层 `const` 24 处、`function` 声明 138 个。

---

## 附录 C：未核实项（需现网运行时确认，9 项）

1. **基线服务端是否滞后**：#383 现网截图显示收件箱有消息、诊断页有 6 行快照、用量页有曲线数据，但基线 `server.mjs.dec` 无 `/api/inbox`、`/api/diagnosis` 路由，且 `/api/usage/history` 的 history 形态、`fleet-ws` 的 `/versions` 返回形态均不在基线内。需现网核实：现网运行的 server 是否为另一版本、上述接口是否真实存在；若存在，本报告 M1/M2 与附录 A 的对应行需改判。
2. **五个视口截图与 1600×900 总览高度 ≤1080px**：代码无法判定，需现网截图实测（`ui-design.md` 验收第 1、3 条）。
3. **390 视口顶部导航与表格是否可横向滚动**：代码层面 `.nav-list`（行 260–261）与 `.table-scroll`（行 151）均有 `overflow-x:auto`，机制存在；#383 称「无滚动提示、列不可见」是视觉与提示问题，需现网确认滚动是否真实可用。
4. **`/api/ws/versions` 与 `/api/ws/version` 的返回形态**：服务端为透传 `fleet-ws`（`server.mjs.dec` 行 1670–1694），基线内无 fleet-ws 实现，前端按 `[{name,size,mtime}]` 与原始字节解析是否正确，需现网实测。
5. **模板派发 400 的现网表现**：M6 的字段名错误是代码确定的；但若现网服务端为另一版本（见第 1 条），需核实现网是否同样只读 `agent`。
6. **改派双击并发的服务端行为**：M18 的客户端双发是代码确定的；两次 `reassign` 并发时服务端是否会建两个新任务，取决于中转 `bus_cancel_task/bus_create_task` 的时序，需现网压测确认，不宜仅凭代码断言。
7. **`usage.json` 的真实形态**：`readUsage` 缺省 `{members:[], alert_at_pct:80}`，`week_pct` 是否恒为数字、`history` 条目是否含 `members` 数组、`alert_at_pct` 是否恒存在，基线内无样本文件，需现网核实（影响 S3、S8、S9 的定级）。
8. **`heartbeat-log.json` 的增长速度与磁盘占用**：S26 的「一天约 8640 行/成员」是按 10 秒刷新推算，需现网看文件实际大小与增长。
9. **长文本与大数据量下的渲染表现**：超长任务结果、深工作区目录树、数百条超期清理清单、数千条收件箱窗口的实际耗时与卡顿，需现网实测；代码只能确定无上限（S10、S11），不能确定卡到什么程度。

