# v36 代码审查（任务 #384 第一部分：只审不改）

- 审查对象：`console-v36.html`（2251 行，sha256 `a270d23f…b5ef7`，已核对与现网一致）、`server.mjs`（1777 行，sha256 `93296501…9909a5`）
- 审查方式：静态通读全文 + `grep` 核对行号与接口对照；未做运行时测试、未改任何文件、未碰凭证文件
- 分级：**高危**（功能不可用 / 数据丢失或错位 / 误导性静默失败）、**中危**（特定条件下出错、显示错误或性能劣化）、**低危**（防御性不足、冗余、文案/语义问题）
- 约定：“疑似，需复核”表示两文件内无足够证据定论，需对照现网数据或实际运行确认

## 一、健壮性

### 高危

- **改派“先取消、后创建”非原子，创建失败即丢任务。** 位置：`server.mjs:1596-1615`（手动改派路由）、`server.mjs:1134-1155`（自动改派 `runAutoReassign`）。影响：三步 `bus_comment_task → bus_cancel_task → bus_create_task` 顺序执行，任一步失败即停；若取消成功、创建失败（如中转 502、超时、返回无 id），原任务已被取消且无新任务，任务内容只剩留言里的标题，无审计、无恢复路径。另：留言成功、取消失败时下轮重试会重复留言。建议改法：创建新任务成功后再取消原任务；或取消前把原任务全文（含 body）写入本地待恢复记录，创建失败时可重建；失败分支记审计。
- **10 秒定时刷新无并发守卫，新旧响应互相覆盖。** 位置：`console-v36.html:2210-2227`（`refresh()`）、`console-v36.html:2247`（`setInterval(refresh, 10000)`）。影响：上轮 `/api/state` 或各 loader 尚未返回时下一轮已启动；`state = await r.json()` 以“先返回者为准”而非“最后发起者为准”，慢响应会把界面写回旧数据；手动点“刷新”与定时轮重叠时同样。建议改法：加 `refreshSeq` 自增序号，只接受最新一轮的 `state` 赋值；或 `refreshing` 标志跳过重叠轮次。
- **`/api/alerts` 每轮被调两次，告警历史“出现次数”虚增。** 位置：`console-v36.html:1733`（`loadAlerts`）、`console-v36.html:1776`（`loadUsageSpike`，又调一次 `/api/alerts`）；`server.mjs:681`（`buildAlerts`）、`server.mjs:320-345`（`updateAlertsHistory` 每次调用都 `count+1` 并全量写文件）。影响：每 10 秒一轮产生 2 次计数增长，历史次数在数小时内虚增数百；两次调用并发时读-改-写还会互相覆盖。建议改法：前端只调一次并把结果复用于用量突增区；服务端对同一指纹按时间窗口节流（如 10 分钟内只计一次）。
- **上传文件无客户端大小校验，大文件整读进内存。** 位置：`console-v36.html:1240-1266`（`uploadWsFile`）、`console-v36.html:~1230`（`fileToBase64` 整文件读成 data URL）。影响：服务端上限 10MB（`server.mjs:1636-1668`）要到传完才报 400；用户选几百 MB 视频时浏览器先吃满内存再失败，页面可能卡死。建议改法：上传前判 `f.size > 10*1024*1024` 直接提示，拒绝读取。

### 中危

- **文本预览 fetch 无 catch、无 `r.ok` 检查，404 内容会被当成文件正文。** 位置：`console-v36.html:1303-1311`（`previewInto` 文本分支）。影响：文件被删后点预览，`{"error":"not found"}` 直接显示为文件内容；断网时永久停在“读取中…”且产生未处理的 Promise rejection。建议改法：加 `.catch` 与 `r.ok` 检查，失败时显示“预览失败：…”。
- **`ago()` 非法时间显示 “NaN 小时前”，`jst()` 显示 “Invalid Date”。** 位置：`console-v36.html:484-486`。影响：`Date.parse` 得 NaN 时 `Math.max(0, NaN)` 仍为 NaN，比较全为 false，落到 `Math.floor(NaN/3600) + ' 小时前'`；`jst()` 只判了空值，未判非法日期。建议改法：两者先判 `isNaN(Date.parse(iso))` 返回 `'—'`。
- **用量百分比未判空，缺字段时显示 “undefined%” 且仪表条失效。** 位置：`console-v36.html:589`（成员墙 `usage.week_pct`）、`console-v36.html:1320`（用量表 `m.week_pct`）。影响：`usage.json` 成员缺 `week_pct` 时显示 `undefined%`/`null%`，`Math.min(100, undefined)` 为 NaN，`width:NaN%` 仪表条不渲染；同文件 `console-v36.html:770` 成员详情已用 `?? '—'`，口径不一。建议改法：三处统一用 `?? '—'`，仪表条宽度在非数字时取 0。
- **告警加载失败时静默清空告警条，用户误以为无告警。** 位置：`console-v36.html:1733-1750`（`loadAlerts` 的 `catch` 只做 `$('alertbar').innerHTML = ''`）。影响：接口一失败，顶部告警条与计数同时消失，与“零告警”不可区分。建议改法：失败时保留旧内容并显示“告警读取失败”，计数不动。
- **成员数为 0 时 KPI 显示 “0/0” 且不告警。** 位置：`console-v36.html:566-571`（`online === state.agents.length` 在空数组时为真）。影响：中转数据为空/成员全被归档时界面显示“成员在岗 0/0”且无 warn 样式。建议改法：`agents.length === 0` 时显示 `'—'` 并加 `is-warn`。
- **评审提交的错误分支里 `await r.json()` 未包 catch，非 JSON 错误体提示失真。** 位置：`console-v36.html:1662-1668`（`decide`）。影响：网关返回 HTML 502 时抛 TypeError，`alert` 显示的不是服务端错误。建议改法：`await r.json().catch(() => ({}))`，与其他提交函数保持一致。
- **清理清单递归串行拉取，无深度/数量上限、无超时。** 位置：`console-v36.html:~1370-1385`（`wsListRecursive` 逐目录 `await walk`）。影响：深目录树时清单加载极慢；任一目录 404 即整个清单失败。建议改法：并发拉取、设目录数上限、单次超时后提示重试。
- **心跳采样文件无限增长，在岗统计越跑越慢。** 位置：`server.mjs:582`（`appendHeartbeatSamples` 只追加）、`server.mjs:1277-1283`（每次 `/api/state` 都采样）、`server.mjs:575-595`（`memberUptime` 每次全量读并逐行解析，且 `/api/member` 一次调两次）。影响：每 10 秒每成员一行，数周后文件数 MB，每次成员详情页都要全量解析两次。建议改法：采样文件按大小/天数轮转或只保留最近 7 天；`memberUptime` 一次读入复用。
- **`buildReview` 每次请求全量递归工作区。** 位置：`server.mjs:385-400`（`buildReview` 内 `wsWalk("")`）。影响：`loadReview` 每 10 秒刷新调一次 `/api/review`，工作区文件多时每轮全树遍历，只为给已完成任务匹配产出文件名。建议改法：缓存工作区文件列表，或只在文件变化时重算。
- **多个 JSON 文件读-改-写无锁，并发写会丢更新。** 位置：`server.mjs` 各处（`reviews.json`、`templates.json`、`audit.json`、`alerts-silence.json`、`auto_reassign.json` 的 read→改→write）。影响：两请求同时写同一文件，后写者覆盖前写者（如两管理员同时评审、同时建静默）。建议改法：写操作串行化（简易内存写队列/互斥）。
- **自动改派同一轮多个任务会选同一最闲成员。** 位置：`server.mjs:1061-1177`（`runAutoReassign`，候选循环内 `onDutyWorkers(d, now, exclude)` 用的始终是开轮时的快照 `d`）。影响：一轮内多个任务满足改派条件时全部派给同一人。建议改法：每成功改派一个，更新内存中的进行中任务计数再选下一个目标。
- **领取/执行耗时可能为负，显示 “-5 秒”。** 位置：`server.mjs:646-647`（`buildState`）、`server.mjs:759-760`（`taskTimeline`）的 `claimSecs`/`workSecs` 未过滤；疑似，需复核。影响：事件时间戳早于 `createdAt`（时钟回拨/导入数据）时 `secs()` 对负数返回 `'-5 秒'`；同文件 `buildReport`（`server.mjs:934-940`）已过滤 `s >= 0`，口径不一。建议改法：三处统一 `Math.max(0, …)` 或负值时返回 `null`。

### 低危

- **`renderEvents` 假设 `state.events` 必为数组。** 位置：`console-v36.html:596-597`。影响：字段缺失时 `.slice` 抛错，整轮 `refresh()` 中断、页面停在旧数据。建议改法：`(state.events || [])`。
- **`showTask` 假设 `t.events`/`t.messages` 必为数组。** 位置：`console-v36.html:905-935`；疑似，需复核。影响：服务端目前总返回数组，属防御性问题；一旦缺失抽屉渲染抛错。建议改法：`Array.isArray` 兜底为空数组。
- **`loadReview` 的签名计算假设 `v.counts` 存在。** 位置：`console-v36.html:1715-1725`。影响：服务端返回错误 JSON（如 `{error}`）时 `v.counts.pending` 抛 TypeError，虽被 catch 显示“读取失败”，但丢失了真实错误信息。建议改法：先判 `v.counts` 不存在时按失败处理并透传 `v.error`。
- **用量历史曲线在隐藏页签时量不到宽度。** 位置：`console-v36.html:~1500-1535`（`drawUsageChart` 用 `cv.clientWidth || 600`）。影响：用量页隐藏时 `refresh` 仍每 10 秒画一次 600 宽的图，切页时 `switchTab('usage')` 会重画一次，实际影响小。建议改法：`loadUsageHistory` 在用量页不可见时跳过绘图，只更新数据。
- **请求体超限时服务端直接断连接、不回响应。** 位置：`server.mjs:359-368`（`readJsonBody`）、`server.mjs:1227-1232`（`/api/review` POST 自有读体逻辑）。影响：超大请求体客户端挂起至超时，无明确 413。建议改法：超限时回 `413 {"error":"body too large"}` 再销毁。

## 二、结构

### 中危

- **三套白色 token 实际是一套。** 位置：`console-v36.html:12-15`（`--surface-1:#ffffff`、`--surface-3:#ffffff`、`--shell:#fcfdfe`）。影响：面板、抽屉、侧栏/顶栏三处白色几乎无视觉区分，改一处易漏改，违背“从零重写的一套样式”的初衷。建议改法：合并为 `surface` 与 `shell` 两档，或在注释写明三分工。
- **`.badge--accent` 与默认 `.badge` 背景相同，区分只剩文字色。** 位置：`console-v36.html:~99`（`.badge`）、`console-v36.html:107`（`.badge--accent{background:var(--surface-2)}`）。影响：职位徽标与普通徽标视觉上几乎一样，疑似 token 用错（应为 accent 浅底）。建议改法：确认设计稿，accent 徽标改用独立浅底色。
- **两套时长格式化函数口径不一。** 位置：`console-v36.html:605`（`fmtDur(ms)`，秒级）、`console-v36.html:1805`（`fmtDurMs(ms)`，分钟级）。影响：成员详情用 `fmtDur`、告警历史用 `fmtDurMs`、看板用 `secs`，同一时长在不同页显示粒度不同。建议改法：统一为一个 `fmtDur(ms, {unit})`。
- **领取时间正则解析在服务端出现四次，未复用已有函数。** 位置：`server.mjs` 内 `buildState`、`buildAlerts`、`taskTimeline` 各自内联 `/^task #(\d+) claimed by (.+)$/` 解析，另有 `claimTimes()`（约 `server.mjs:770`）做同一件事却只被 `searchTasks`/`memberDetail`/`buildReport` 用。影响：事件摘要格式一改要改四处，极易漂移；且摘要非该格式时 `claimedAt` 静默丢失，`claimSecs`/`workSecs` 变 null。建议改法：四处统一调 `claimTimes(d)`；长远看领取时间应由中转以结构化字段返回，而非解析摘要文本。
- **服务端返回、前端从不使用的死字段。** 位置：`server.mjs` 的 `buildState` 返回 `relayFiles` 与 `wsRoot`，`console-v36.html` 全文无引用；`state.messages` 同样无人消费（收件箱走 `/api/inbox`，见第三部分）。影响：每次 `/api/state` 都多算 `relayFiles` 并传输，字段含义无人维护。建议改法：确认无其他调用方后删除，或前端接线使用。

### 低危

- **`.btn--danger` 背景写法与按钮基类不一致。** 位置：`console-v36.html:~95`（`.btn--danger{background:none}`，基类 `.btn` 为 `surface-2` 底）。影响：危险按钮透出页面底色，与其他按钮视觉层级不一。建议改法：明确用透明底或统一底色，二选一写进注释。
- **2000px / 3000px 两档内容边距几乎无用户命中。** 位置：`console-v36.html:76-77`。影响：死规则嫌疑，增加维护面。建议改法：确认无超宽屏需求后删除。
- **`openMemberDetail` 重复赋值。** 位置：`console-v36.html:618-621`（赋值 `detailMember` → `switchTab('member')` → 再赋值一次）。影响：`switchTab` 对 `member` 不清零，所以无害，但属冗余。建议改法：删第二行赋值。
- **模板变量正则与解析函数前后端各实现一份。** 位置：`console-v36.html:2012-2015` 与 `server.mjs:224-232` 的 `TEMPLATE_VAR_RE`/`templateVars`。影响：前端只校验“是否缺值”，不校验数字格式，真正校验在服务端；两端正则一改需同步改。建议改法：以后端为准，前端只做缺值提示，并在注释注明。
- **紧急度与收件箱排序前后端各实现一份。** 位置：`console-v36.html:~510` 与 `server.mjs:424` 的 `urgencyOf`；`console-v36.html:~1020` 的 `inboxOrder` 与 `server.mjs:~430` 的 `sortMessages`。影响：目前口径一致，但双份实现易漂移。建议改法：以后端排序为准，前端只做本地分页排序。
- **`refresh()` 内 15+ 个 loader 各自独立请求序号，`loadUsageHistory` 没有序号守卫。** 位置：`console-v36.html:2210-2227`、`console-v36.html:1535`。影响：旧的历史曲线响应可能覆盖新响应；切到用量页时 `switchTab` 又重复触发其中三者。建议改法：统一用 `refreshSeq`，或用量页切页时不再重复拉取。
- **服务端顶部注释已过时。** 位置：`server.mjs:~40-45`（“控制台没有任何写路径。POST /api/dispatch 已删除”）。影响：文件内实际存在评审写回、改派、自动改派、模板派发等多处经 `busCall` 的写操作，注释会误导后来者以为只读。建议改法：注释改为“无直接写中转数据文件；写操作一律经 GhostBus MCP”。
- **结论：未发现完全无用的 CSS 类。** 抽查 `text-faint`、`text-dim`、`text-err`、`text-ok`、`.num`、`.pager`、`.chip`、`.spacer`、`.file-picker`、`.empty-note`、`.sub-title` 均有实际使用；`.text-ok` 仅在版本“已恢复”一处使用（`console-v36.html:1282`），但不算死规则。

## 三、与服务端接口的契合

### 高危

- **模板派发字段名错配，功能整体不可用。** 位置：`console-v36.html:2189`（发送 `{assignee: member, vars}`）vs `server.mjs:1491`（只读 `input.agent`，空则 400 `"need agent"`）。影响：每次派发都 400，界面只显示 `need agent`，模板派发功能完全不可用。建议改法：任一端统一字段名（建议前端改发 `agent`，与改派路由 `server.mjs:1562` 的入参一致）。
- **`/api/inbox` 路由缺失，收件箱页永久失败。** 位置：`console-v36.html:1029-1037`（`fetchInboxFirst`、`fetchInboxWindow`，带 `limit`/`since` 参数）vs `server.mjs` 全文无 `/api/inbox`。影响：收件箱页恒显示“收件箱读取失败”，且 `refresh()` 每 10 秒重试报错；翻页、定位、未读计数全部不可用。建议改法：补 `/api/inbox`（支持 `limit`/`since`，返回 `{messages}`，按紧急度与时间倒序）。
- **`/api/avatar` 路由缺失，头像上传恒 404，且头像字段从未返回。** 位置：`console-v36.html:556`（POST `/api/avatar`）vs `server.mjs` 全文无此路由、无 `avatarUrl` 字段。影响：成员墙与成员详情永远显示首字母头像，上传入口点一次报错一次。建议改法：补路由并在 `buildState`/`memberDetail` 返回 `avatarUrl`，或下线上传入口与 `avatarUploadHtml`。
- **`/api/soul` 三路缺失，SOUL 编辑区恒禁用。** 位置：`console-v36.html:646`（GET）、`console-v36.html:708`（POST）、`console-v36.html:719`（POST `/dispatch`）vs `server.mjs` 全文无此路由。影响：`loadMemberDetail` 中 `sr.ok` 为 false 时 `soul` 保持 null，`soulEditHtml` 将编辑与下发按钮全部 disabled——降级是优雅的，但功能不存在。建议改法：补路由，或下线 SOUL 编辑区。
- **`/api/member/dispatch-pause` 路由缺失，且 `dispatchPaused` 字段从未返回。** 位置：`console-v36.html:730`（POST）vs `server.mjs` 全文无此路由；`server.mjs` 的 `memberDetail` 返回的 `member` 只有 `name/role/displayName/position/lastSeenAt/online`，无 `dispatchPaused`。影响：“暂停派活”按钮恒报错；`renderMemberDetail` 读 `m.dispatchPaused` 恒为 undefined，按钮恒显示“暂停派活”、停派徽标永不出现。建议改法：补路由并在 `memberDetail` 与 `buildState` 返回 `dispatchPaused`，或下线该按钮。
- **`/api/diagnosis` 路由缺失，诊断快照页恒失败。** 位置：`console-v36.html:1942-1945`（`loadDiagnosis` 读 `d.snapshots`）vs `server.mjs` 全文无此路由。影响：诊断页恒显示“诊断快照读取失败”；`openDiagnosisSnapshot` 依赖的快照列表无来源。建议改法：补 `/api/diagnosis`（返回 `{snapshots}`）。
- **`/api/ws/search` 路由缺失，工作区搜索恒失败。** 位置：`console-v36.html:1203`（GET `/api/ws/search?q=`）vs `server.mjs` 全文无此路由。影响：工作区搜索框恒显示“搜索失败”。建议改法：补路由（返回数组或 `{results}`，前端两者都兼容）。
- **版本取回写回路径丢失：子目录文件恢复后落到根目录。** 位置：`console-v36.html:1287-1303`（`restoreWsVersion` 取 `rel.split('/').pop()` 得 basename 再调 `/api/ws/upload`）vs `server.mjs:1636-1668`（`safeUploadName` 只取 basename，上传恒写根目录）。影响：恢复子目录文件时原文件不动，根目录却多出/覆盖一个同名文件，属数据错位。建议改法：上传接口支持相对路径（复用 `safeWsRelPath` 校验），或恢复时明确提示“将恢复到根目录”并二次确认。

### 中危

- **改派/模板派发的 409 只显示错误码原文，用户看不懂。** 位置：`console-v36.html:831-840`（`submitReassign` 只取 `data.error`）、`console-v36.html:2191-2196`（`dispatchTemplate` 同样）；`server.mjs:1510` 与 `server.mjs:1615` 附近返回 `{error:"member-silent", reason, agent, silentMinutes, lastSeenAt}`。影响：成员静默被拒时界面只显示 `member-silent`，不显示“已静默 N 分钟”原因。建议改法：前端优先显示 `data.reason`，回退 `data.error`。
- **任务搜索的 `q` 是否搜得到正文存疑。** 位置：`console-v36.html:852`（发 `agent`/`q`）vs `server.mjs:1544` 与 `searchTasks`（`q` 匹配 `title + body`）；疑似，需复核。影响：两文件内未证实中转任务对象含 `body` 字段（`buildState` 只用 `title`/`result`），若无 `body`，搜正文恒无结果。建议改法：对照现网 `ghostbus-data.json` 的任务字段确认，必要时改搜 `title + result`。
- **`/api/ws/cleanup` 允许 `days=0`，可删光整个顶层目录。** 位置：`console-v36.html:1431`（前端固定发 `days:30`）vs `server.mjs:1709-1735`（`days` 缺省 30，`days < 0` 才 400，`days=0` 截止时间为现在，即删除全部文件）。影响：直接调 API 传 `days=0` 即清空目录，无二次确认、无删除前清单核对。建议改法：服务端拒绝 `days=0`（或要求 `confirm` 字段），前端不变。

### 低危

- **评审写回失败时前端直接显示英文原文。** 位置：`console-v36.html:1662-1668` vs `server.mjs:1227-1271`（先 `busCall` 写回中转再写本地，失败回 502 `{"error":"review write-back failed"}`）。影响：语义一致（失败不写本地防两处不一致），但 `alert` 显示英文原文。建议改法：前端映射为“评审写回中转失败，未记入本地”。
- **`/api/state` 字段大体一致，但有三处读写错位。** 位置：`console-v36.html:2210-2227` vs `server.mjs:1277-1283` 与 `buildState`。前端读 `state.seq/counts/agents/usage/events/wsCurrent` 均有返回；但前端还读 `a.avatarUrl`（服务端不返回，见上）、`state.wsRoot`/`relayFiles`/`messages`（服务端返回但前端不用）。建议改法：按第二部分死字段处理，`avatarUrl` 见上。
- **`/api/member` 字段大体一致，但 `present`/`avatarUrl`/`dispatchPaused` 三处错位。** 位置：`console-v36.html:626-660`、`console-v36.html:~745` vs `server.mjs:1400` 与 `memberDetail`。前端用 `m.present !== undefined ? m.present : m.online`，服务端 `member` 只有 `online`，实际恒取 `online`，双字段写法冗余；`avatarUrl`、`dispatchPaused` 缺失见上。`tasks/messages/usage/browser/uptime24h/uptime7d` 均一致。建议改法：前端只读 `online`，补齐缺失字段。
- **静默删除的 agent 空值匹配有存量风险。** 位置：`console-v36.html:1899-1912`（仅 `s.agent` 有值才带 `agent` 参数）vs `server.mjs:1376-1391`（`agentParam===null → null`，与 POST 的空归一为 null 一致）；疑似，需复核。影响：现行 POST 已归一为 null，风险低；若历史文件中有 `agent:""` 存量，`findIndex` 的 `(s.agent ?? null) === null` 不匹配 `""`，删除报 404。建议改法：服务端匹配时把 `""` 也归一为 null。
- **用量历史条目形态无服务端定义，属约定外字段。** 位置：`console-v36.html:1460-1480`（`historySeries` 兼容 members 数组/单成员/平铺三种形态）vs `server.mjs:1328-1331`（`/api/usage/history` 只透传 `usage.json` 的 history 数组）。影响：前端做了三重兼容，说明形态曾变过；`server.mjs` 内无任何写入 history 的代码，真实形态取决于 `usage.json` 写入方。建议改法：与 `usage.json` 写入方确认一种形态，前端只保留一种解析。
- **HTML 文件预览走了“下载查看”分支。** 位置：`console-v36.html:1303-1311`（文本预览列表不含 `html`）vs `server.mjs:1751-1757`（MIME 表含 `.html → text/html`）。影响：点 HTML 文件只给下载链接而非内联预览，与 txt/md 行为不一致。建议改法：二选一统一（预览列表加 `html` 或 MIME 表去掉 `html`）。
- **`/api/alerts/silence` 的 GET 有写副作用。** 位置：`console-v36.html:1866` vs `server.mjs:1346-1351`（GET 时 `writeSilences(live)` 清掉过期静默）。影响：读操作改文件，语义上应为 POST/定时清理。建议改法：过期清理移到定时任务或 POST 时处理。
- **其余已核对一致（无问题）：** `/api/review` GET/POST（字段与驳回须填原因一致）、`/api/report`（ISO 周口径与 CSV/JSON 内容类型一致）、`/api/templates` GET/POST/DELETE（字段一致）、`/api/tasks`（除 `q` 正文疑似外一致）、`/api/task`（`events/messages/comments` 结构与抽屉渲染一致）、`/api/profiles` GET/POST（字段与返回值一致）、`/api/audit`（`{audit}` 与 `limit` 参数一致）、`/api/auto-reassign` GET/toggle（`{enabled, history}` 一致，toggle 空体翻转一致）、`/api/alerts` 与 `/api/alerts/history`（结构一致）、`/api/ws`、`/api/ws/usage`、`/api/ws/versions`、`/api/ws/version`（透传状态码原样回，前端已兼容）、`/api/ws/upload`（`{name, data}` 入参与 `{ok, name, size, sha256}` 返回一致）、`/api/ws/file`（MIME 表与前端分流基本一致，见 HTML 一条）、`/api/projects` 与 `/api/project`（字段与渲染一致）。

## 计数汇总

| 档 | 健壮性 | 结构 | 接口契合 | 合计 |
|---|---|---|---|---|
| 高危 | 4 | 0 | 8 | **12** |
| 中危 | 12 | 5 | 3 | **20** |
| 低危 | 5 | 7 | 7 | **19** |
| **合计** | **21** | **12** | **18** | **51** |

其中标“疑似，需复核”共 5 条：健壮性 2 条（`claimSecs` 负值、`showTask` 数组假设）、接口契合 3 条（任务搜索 `body` 字段、静默删除空值存量、用量历史条目形态）。

最高危的三条：

1. **模板派发字段名错配**（`console-v36.html:2189` vs `server.mjs:1491`）：前端发 `assignee`、服务端只认 `agent`，每次派发必 400，模板派发功能整体不可用。
2. **改派先取消后创建非原子**（`server.mjs:1596-1615`、`server.mjs:1134-1155`）：取消成功、创建失败时原任务丢失且无恢复路径，是唯一的数据丢失风险。
3. **六路前端接口在服务端无路由**（`/api/inbox`、`avatar`、`soul`×3、`member/dispatch-pause`、`diagnosis`、`ws/search`）：收件箱、头像、SOUL、停派、诊断、搜索六个功能区全部不可用，其中收件箱每 10 秒重复报错；另 `avatarUrl`/`dispatchPaused` 字段也从未返回。
