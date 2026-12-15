// 任务 #1215：usage-forecast 校正跳变误报修复候选 server v132
//   （未部署，总管部署）。基线 #1210 双监听候选 v131（457869 字节，
//   sha256 9c1a4fb4...）叠加，不回退双监听。#1214 判定：chovy 台账
//   29%→55% 校正跳变被两点增速外推报 critical 100。修法（最小修正案
//   A+B）：相邻段涨 >10 点（与用量突增同一阈值）且段增速 >2%/h 视为
//   疑似校正跳变，该段不参与增速，落点作新基线，基线后同口径点不足
//   两点报 insufficient-history 不出预测；增速时间改优先 asof 数据
//   时刻，缺失/不可解析才回落 recorded_at。突增/增速 warning 与真实
//   高速 critical 不动，不关闭告警。
// 任务 #1210：控制台双监听候选 server v131（未部署，总管部署）。
//   基线现网 server v130（454226 字节，sha256
//   f5083636288cfed591bc9aa8b5c2825ebbe8e9fdb2ad127d62401a2537cf8640）。
//   根因：v130 只 listen 组网 IP，review_task.py 走 127.0.0.1 被拒
//   连接；走组网 IP 来源非 loopback，中转头鉴权按设计回 401。
//   修法：同一请求处理函数起两个 server 实例，分别绑组网 IP
//   （HOST，环境可覆盖）与 127.0.0.1，不绑 0.0.0.0/:: 通配；
//   HOST 被设成通配时回落组网 IP 并记日志。鉴权逻辑零改动：
//   本机中转头仍须 loopback 来源 + 密钥恒定时间比对命中，
//   组网侧带中转头仍 401。一侧绑失败只记日志、另一侧照常服务，
//   两侧全失败进程以非零码退出（供 systemd 重启，不假活）。
// 任务 #1204：审计整改 Phase3 集成候选 server v130（未部署）。
//   基线现网 server v128（共享区 server-v128.mjs.b64，451523 字节）
//   + #1202 F-15（/api/inbox 缓存与 limit 封顶、wsWalkCached 15 秒
//   TTL）+ #1203 F-19（组网地址环境变量化）。F-19 默认值保留现网
//   组网 IP：A7A 未设 EnvironmentFile 时绑定/连接行为与 v128 一致，
//   设 FLEET_HOST/GHOSTBUS_URL/FLEET_WS_URL/FLEET_VNC_MAP_JSON 才覆盖。
// 任务 #1195：审计整改 Phase1 F-05+F-06（候选，未部署，基于
//   现网 console v188/server v126 叠加，不回退 Phase0）。
// F-05 回收站双轨统一收口 fleet-ws（方案 A）：POST /api/ws/delete
//   在能读到 fleet-ws 令牌时透传 DELETE /files/<path> 进 .trash/
//   （控制台回收站可见、可恢复、7 天清理）；无令牌的离线单测才
//   回落 wsDeleteFile 纯函数。DELETE /api/ws/trash 按 #855 直接
//   403 purge disabled，不再死代理到 fleet-ws 管理接口。
// F-06 用量过期守卫补齐四处派活/催报门：readUsageGate 跳过过期行
//   （自动改派/模板派发/手动改派共用）、memberWeekPct 支持
//   ignoreStale 且手动催报启用、fleet_send.py usage_guard 同口径。
// 另加本机中转头写鉴权：来源为 loopback 且 x-bus-key 与
//   relay-key.txt 或 x-agent-token 与 console-agent-token.txt
//   恒定时间比对命中时放行写接口（总管 review_task.py 用）；
//   外部来源仍强制 x-console-token 写令牌。
// 任务 #1197：审计整改 Phase1 F-08+F-09 防崩与原子写（候选，未部署，
//   基于 #1194 的 server v126 叠加，不回退 F-01~F-04）。
// F-08：readJsonBody 按字节限流（超限 413）并捕获处理函数同步/异步
//   异常回 500；terminal/review/review-bulk/owner-decision 四处手写
//   body 路由改走 readJsonBody；new URL 包 try 畸形回 400；4 分钟
//   定时器抽 runPeriodicTick 防重入、每步 catch、写回先于改派/催报。
// F-09：全部 13 处状态 JSON 写改 writeJsonAtomic（临时文件+rename），
//   写回模块 server-usage-nudge-writeback.mjs 两处同改（另文件交付）。
// 任务 #1194：审计整改 Phase0 F-03+F-04 安全止血（候选，未部署，
//   基于 #1193 的 server v125 叠加，不回退 F-01/F-02）。
// F-03：WRITE_ROUTES 补 POST /api/ws/trash/restore 与
//   DELETE /api/ws/trash 共 34 条（W33/W34，终端改 W32），
//   RATE_LIMIT_WRITE_ROUTES 同步为 [...WRITE_ROUTES]；移除读接口
//   无条件 Access-Control-Allow-Origin: *，改 CONSOLE_CORS_ORIGIN
//   白名单精确命中 Origin 才回该值并带 Vary: Origin。
// F-04：wsFileTarget 拦任意层级 .versions；POST /api/ws/cleanup
//   拒 .trash/trash/.versions；wsCleanupTopDir 跳过受保护目录段。
// 任务 #1193：审计整改 Phase0 F-01+F-02 安全止血（候选，未部署）。
// F-01：终端须 TERMINAL_ENABLED 显式开启且写鉴权为 on 才可用，
//   shadow/off/未开启时 POST /api/terminal/run 一律 403 不执行；
//   子进程环境走 sanitizedTerminalEnv 白名单，不继承服务密钥类变量；
//   写接口加 Origin/Sec-Fetch-Site 同源校验，跨站 403。
// F-02：/api/ws/file 的 .html/.htm 改 text/plain + nosniff + CSP
//   sandbox + attachment，防共享区 HTML 在控制台源下执行脚本。
// 任务 #1192：workspace-quota 告警文件数停更修复（见 readDataLive）。
//   实时分支新增一路 workspace_list_files（console 号 busCall，与
//   agents/tasks/sync 同批并行），成功且形状正确时把 files 数组转成
//   d.files 同形状对象覆盖 live.files，使 quota 计数与 relayFiles
//   摘要都用实时文件表；该路失败或形状不对时只回落快照 files 并记
//   一条可见日志，不整体回落、不抛错。journal 未比快照新时行为
//   不变（不新增中转往返）；沿用 _liveCache journal mtime/size
//   键控缓存，journal 未变不重复调。同步版与告警指纹/文案/阈值不变。
// 任务 #930：控制台更新日志只读接口（见 GET /api/changelog 与
//   readChangelog）。读同目录 changelog.json（gen_changelog.py 从
//   git log 生成：最近 7 天、最多 150 条，JST），原样返回条目并附
//   count；文件缺失或坏 JSON 时返回空列表加 error 字段，不回 500。
//   只读接口，不进写接口鉴权与限速清单；不部署。
// 任务 #904：控制台写接口尝试限速（见 RATE_LIMIT_MAX、checkWriteRateLimit、
//   enforceWriteRateLimit）。全部写接口按来源地址滑动窗口限速：
//   60 秒内超过 10 次写尝试，第 11 次起回 429 并记审计
//   write.rate-limit；限速在令牌鉴权之前判定（尝试频率与有没有令牌是
//   两件事；#1194 起限速清单与 WRITE_ROUTES 34 条同步）。读接口
//   不计数、不受限；正常频率下写接口行为与响应形状不变。不部署。
// 任务 #895：控制台 /api/ws/file 文件读取 If-Range 条件分段（见
//   serveWsFile）。200 与 206 响应带强 ETag "<size>-<mtimeMs>"（与
//   #892 fleet-ws 同格式）；带 Range 且 If-Range 缺失或与当前 ETag
//   逐字相等时按 #889 回 206；If-Range 不相等（含日期形式）时忽略
//   Range 回 200 全文并带 ETag（不回 416）；不带 Range 除新增 ETag
//   外行为不变。只改 serveWsFile 与本注释，不部署。
// 任务 #889：控制台 /api/ws/file 文件读取 Range 分段（见
//   parseWsFileRange、serveWsFile）。无 Range 回 200 全文并新增
//   Accept-Ranges: bytes 与 Content-Length；单段 bytes=start-end /
//   start- / -N 命中回 206（end 截断到文件尾）；start 越界或空文件
//   带 Range 回 416；非法/多段/start>end 忽略 Range 回 200 全文
//   （与 #884 fleet-ws 口径一致）；文件不存在仍 404 形状不变。
//   只改 /api/ws/file 路由段与必要纯函数导出，不部署。
// 任务 #879：控制台 /api JSON 响应 gzip 传输（见 installApiJsonGzip、
//   sendApiJson、encodeApiJsonBody、shouldGzipApiJson）。/api/* 的 JSON
//   响应在客户端接受 gzip 且正文超过 1024 字节时 gzip 传输，带
//   Content-Encoding: gzip 与 Vary: Accept-Encoding；不超过阈值（含
//   /api/state 差量小响应）、不接受 gzip、非 JSON、304/204 与已带
//   Content-Encoding 的响应原文不变。只动 JSON 响应发送路径，不改
//   业务逻辑、字段、状态码与首页 gzip/ETag 行为；不部署。
// 任务 #874：控制台首页 HTML gzip 传输与 ETag 缓存（见 serveHomeHtml、
//   acceptsGzip、homeHtmlEtag、getHomeHtml）。仅 GET / 与 /console.html：
//   Accept-Encoding 含 gzip（q>0）回 gzip + Vary，强 ETag 为原文 sha256，
//   If-None-Match 命中回 304 空体，Cache-Control: no-cache 必须再验证；
//   原文/gzip/ETag 按文件 mtime+大小缓存复用，文件变化即失效重算。
//   只改首页响应相关处，不动 console.html 与其他接口；不部署。
// 任务 #852：控制台工作区浏览器分页与 ETag 缓存（见 GET /api/ws 与
//   parseWsPageParams、wsListEtag、ifNoneMatchMatches）。带 limit/offset
//   时返回 {items,total,limit,offset}（limit 缺省 200、offset 缺省 0，
//   非法参数回 400）；不带分页参数保持现行全量数组形态兼容旧调用。
//   两种形态都带强 ETag（基于目录全量条目哈希，目录变化即变），
//   If-None-Match 命中回 304 空正文。只改工作区列表链路；不部署。
// 任务 #762：控制台任务批量操作（见 POST /api/tasks/bulk 与 reassignTaskOne、
//   cancelTaskOne）。入参 {ids, action, assignee?, reason?, by}：action=cancel
//   逐个取消并记审计 task.bulk-cancelled，action=reassign 逐个改派并记审计
//   task.bulk-reassigned；改派复用单任务改派逻辑（reassignTaskOne，原
//   POST /api/tasks/:id/reassign 内联流程抽出，单任务接口行为不变，
//   只改审计 action 参数）；reason 缺省时默认“批量改派”。非法 id 或已终态
//   任务逐条跳过记进 results，不整体失败；中转失败的项记 failed 继续下一项。
//   ids 为空、超 50 个、action 非法或改派缺 assignee 回 400；另记一条汇总
//   审计 task.bulk。鉴权与单任务改派接口一致（控制台经 Tailscale 访问，
//   中转写操作走 console 号凭证，不另设请求级鉴权）。只改批量相关处；不部署。
// fleet-console: 舰队控制台服务端，跑在 A7A 上（端口 8380）。
// 任务 #729：控制台模板派发前主题查重预检接口（见 GET /api/topic-check、
//   buildTopicCheckLive 与 runTopicCheck）。服务端读中转任务表（bus_list_tasks，
//   近 30 天未取消）与共享工作区文件清单（wsWalk，与 /api/ws 同源），按
//   fleet_send.py --check-topic 同款口径（extract_topic_words 提词、
//   TOPIC_GENERIC_TERMS 通用词不单独构成命中、核心词命中才算）判定，不建任务；
//   返回放行／拦截与命中摘要（仓库命中与任务命中各列前 10 条，另附通用词-only
//   计数与例子）。标题缺失/空白/超 500 字回 400，中转读失败回 502。只动
//   topic-check 相关处，不动其他接口与守门；不部署。
// 任务 #711：控制台频道讨论服务端（见 CHANNEL_SPEAKER_AGENT、
//   parseChannelsResponse、buildChannelThreadView、buildChannelSendParams、
//   buildChannelReplyParams 与 GET /api/channels、GET /api/channel、
//   POST /api/channel/send、POST /api/channel/:name/thread/:id/reply）。
//   中转已有 bus_channels（列频道与消息数）、bus_thread（按根消息 id 读整串）、
//   bus_send（发消息，threadId 指根消息 id、在串内追发；to 指名直发），
//   本任务直接用这三个工具，不造新接口。发言身份为 console：发串、
//   串内回复与邀请直消息都以 agent "chovy" 经 bus_send 发出；传输凭证仍
//   走 console 号（busCall 读 console 的 relay-key.txt /
//   console-agent-token.txt），不另存 chovy 令牌。中转把 from 记为 agent
//   参数值；现网归属以总管下一轮部署端到端验证为准。只改频道相关处，
//   不动其他接口；不部署。
// 任务 #741：频道讨论串停滞提醒服务端（见 STALE_THREAD_HOURS、
//   isThreadStale、channelThreadActivity、summarizeChannelThread 与
//   computeAlertsFromData 内 thread-stale 一段）：串摘要与整串视图加
//   stale 与 lastActivityAt；/api/alerts 对停滞串出一条 warning
//   （kind thread-stale，指纹 warning:thread-stale:<频道>:<串号>）。
//   只动停滞提醒相关处，不动其他告警逻辑；不部署。
// 任务 #706：高风险任务执行前审批门（见 buildGateListFromData 与
//   GET /api/gate、POST /api/gate/:id/release）。fleet_send.py --high-risk
//   建任务时在正文头加「【高风险·待放行】」标记（只放正文，不放标题，
//   避免 300 字截断丢标记）；正文以该标记开头的任务为待放行任务，
//   未放行前成员不得执行。放行状态持久化在控制台目录 gate-releases.json
//   （对象，键为任务号字符串，值为 {by, at}），读写方式与 reviews.json
//   相同；放行后经 console 号给该成员发一条中转消息「任务 #N 已放行，
//   可以执行」，并记审计 gate.released；放行记录同时进任务 history——
//   中转没有直接追加 history 的接口，history 即任务 comments（见
//   taskTimelineFromData），放行沿用改派/评审的 bus_comment_task 留言
//   机制（首行「放行：」），留言去重判定与 #433 评审 verdict 首行同法。
//   不动用量守门与自动改派逻辑，不改其他接口行为；不部署。
// 任务 #240：新增任务模板接口（见 /api/templates，模板存 templates.json）。
// 任务 #245：告警历史与静默（见 /api/alerts/history 与 /api/alerts/silence，
//   历史存 alerts-history.json，静默存 alerts-silence.json）。
// 任务 #248：成员详情页服务端（见 /api/member，详情含任务、消息、用量、浏览器试点）。
// 任务 #251：操作审计日志（见 /api/audit，日志存控制台目录 audit.json）。
// 任务 #256：控制台手动改派（见 POST /api/tasks/:id/reassign，先留言再取消
//   原任务、建同标题同正文的新任务，成功后记审计 task.reassigned）。
// 任务 #261：控制台上传文件到共享工作区（见 POST /api/ws/upload，base64 JSON
//   {name, data}，限 10MB、防路径穿越，成功后记审计 ws.upload）。
//   返工（#261-rework）：v1 经中转 workspace_put_file 文本通道写，只能存 UTF-8
//   文本且落不到 fleet-ws 的 WS_ROOT；现直接向 fleet-ws（8378）PUT 原始字节，
//   二进制（图片/视频）可上传，工作区浏览器可列出、可预览（见 wsPutFile）。
// 任务 #263：导出报表（见 GET /api/report，按周任务统计与用量，JSON/CSV）。
// 任务 #266：控制台自动改派（见 GET/POST /api/auto-reassign，定时检查每 4 分钟
//   与心跳同节拍，状态存 auto_reassign.json，同一任务只自动改派一次）。
// 任务 #271：派发前在岗预检（见 checkMemberLiveness，模板派发与手动改派
//   建新任务前先查目标成员 lastSeen，静默超 30 分钟拒绝并只记一条拒绝审计）。
// 任务 #794：上述全部 5 处调用点（模板派发、用量催报、审批门/SOUL 下发、
//   用量自动催报、单任务/批量改派共用核心）改走 readDataLive；阈值与文案不变。
// 任务 #275：自动改派修缺陷（见 onDutyWorkers 与 POST /api/tasks/:id/reassign）：
//   console 服务号按名字排除在改派目标之外（它只发心跳、不会领任务）；手动改派
//   以 console 为目标回 400；候选只剩服务号时视为无在岗成员，只告警不改派。
// 任务 #348：自动改派候选排除测试桩成员（见 isStubMember、onDutyWorkers 与
//   POST /api/tasks/:id/reassign）：#340/#341 被误派给 stub-bot-341（只答算术题、
//   不领真实任务）后卡死。候选只限真实成员：role=worker、未归档、非 stub/test
//   桩号（名字含 stub/test 段，或带 stub/isStub/test 标记）；手动改派以桩号为
//   目标回 400；候选只剩桩号时视为无在岗成员，只告警不改派。
// 任务 #277：共享工作区用量与清理（见 wsUsage、wsCleanupTopDir 与
//   GET /api/ws/usage、POST /api/ws/cleanup）：用量对 WS_ROOT 递归汇总，
//   与 fleet-ws listing 同源；清理删指定顶层目录下超期文件并记审计 ws.cleanup。
// 任务 #284：成员在岗统计（见 appendHeartbeatSamples、memberUptime 与
//   GET /api/member 的 uptime24h/uptime7d）：每次 /api/state 刷新时把各成员
//   lastSeen 记一笔采样进 heartbeat-log.json（只追加）；uptime 为采样窗口内
//   lastSeen 距采样时刻 ≤10 分钟的采样占比，窗口内无采样返回 null。
//   局限：采样由服务端定时器驱动，无人打开控制台也采样（任务 #318）。
// 任务 #288：成员档案（见 readProfiles、profileView 与 GET/POST /api/profiles）：
//   档案存控制台目录 profiles.json（显示名、职位、职责一句话）；改名与改职位
//   记审计 profile.updated；成员墙与 /api/member 返回显示名与职位，未设档案
//   时显示系统名；职位预设财务/技术/管理/秘书/宣发，可自定义。
// 任务 #291：任务模板变量占位符（见 templateVars、renderTemplateBody 与
//   POST /api/templates/:id/dispatch 的 vars 入参）：模板正文支持 {{a}}、
//   {{b}} 等数字占位符，派发时入参 vars 给出取值，替换后再建任务；缺值或
//   非数字回 400 不建任务；审计 template.dispatch 的 detail 记替换后的值；
//   无占位符的模板行为不变（不读 vars、不改审计与响应）。
// 任务 #296：工作区文件版本保留——控制台代理（见 GET /api/ws/versions 与
//   GET /api/ws/version，见 fleetWsGet）：原样透传到 fleet-ws 的同名
//   接口（令牌走 fleetWsToken，沿用 /api/ws/upload 的读法）；fleet-ws 的
//   版本接口由另一任务实现，本任务用假 fleet-ws 测透传，400/404 原样回；
//   非法路径/版本名在控制台侧先拦 400，不透传；fleet-ws 不可达回 502。
// 任务 #303：收件箱分页——控制台侧（见 GET /api/inbox）。
//   2026-12-01 修复（总管热修复）：初版经 busCall 调 console 号 bus_inbox，
//   只返回发给 console 的消息，现网实测收件箱为空——控制台此前一直显示
//   /api/state 的全量收件箱，默认行为被改坏。改读本地中转数据文件
//   （与 /api/state 同一来源，sortMessages 同一套排序），since/limit
//   语义与中转 #299 一致：since 只返回 id 大于 since 的消息，limit
//   从最新端截取，缺省 50；非法 since 按缺省、非法 limit 回落 50。
//   控制台翻页只是浏览，不改动中转侧已读状态（已读仍由控制台本地
//   localStorage 记）。读文件失败回 502；其余路由不受影响。
// 任务 #309：告警历史主动采样（见 sampleAlertsHistory）：每 4 分钟与自动改派
//   同节拍，对当前告警集做一次历史采样——与 /api/alerts 同一套 computeAlerts
//   与 updateAlertsHistory、同一指纹规则；无人调 /api/alerts 时历史也不留空。
// 任务 #351：用量突增告警（见 computeAlerts 内用量突增一段）：读 usage.json
//   的 history，任一成员最新记录点较上一记录点上涨超 10 个百分点时，
//   /api/alerts 出一条 warning（kind 用量突增，含成员名、上涨点数、起止值）；
//   不上涨不报警；不改 critical 逻辑与 alert_push 去重（指纹 level:kind:agent
//   已区分新 kind，历史采样沿用同一规则）。
//   不新增进程与触发器；采样失败只记日志。
// 任务 #358：自动改派跳过成员专属任务（见 isSoulTask、runAutoReassign 内
//   SOUL 跳过一段、POST /api/tasks/:id/reassign 的 SOUL 拒绝与 soulDispatchBody）：
//   标题以「SOUL 更新：」开头的任务是成员专属任务，绝不能自动改派给别人——
//   自动改派候选判断里跳过这类任务，只告警、不改派，记审计 auto-reassign-skipped；
//   手动改派把这类任务改派给原 assignee 以外的人回 400，记审计
//   manual-reassign-refused；soulDispatchBody 生成的任务正文首行加防线
//   「此任务只由 <name> 执行；如果你不是 <name>，不要执行，立即回报。」。
// 任务 #318：在岗统计服务端定时采样（见 sampleUptime）：复用自动改派的
//   4 分钟定时器节拍（与告警历史主动采样 #309 同一节拍），每次把各成员
//   lastSeen 记一笔采样进 heartbeat-log.json——与 /api/state 刷新时同一文件
//   同一格式（appendHeartbeatSamples）；无人打开控制台也采样。
// 任务 #322：职位与派活联动（服务端）：任务模板加可选 position 字段
//   （见 templatePositionNorm、templateView 与 PATCH /api/templates/:id）：
//   POST 建模板时可带 position（字符串，空或缺失为不绑定，超 20 字符回 400）；
//   GET 返回时带上（未绑定为 null）；PATCH 改模板不带 position 时保持原值；
//   dispatch 接口不变。
// 任务 #328：控制台成员浏览器一键打开（服务端）：/api/member 返回的 browser
//   字段加 vncUrl（见 BROWSER_VNC_URLS 与 memberBrowser）：worker-01 为
//   http://100.126.115.63:6081/vnc.html，worker-02 为
//   http://100.126.115.63:6080/vnc.html，无浏览器的成员为 null；端口映射写在
//   server.mjs 顶部常量，来源为 A7A 浏览器分配表。
//   /api/member 的 uptime24h/uptime7d 字段形状不变；不新增进程与触发器；
//   采样失败只记日志。
// 任务 #337：停滞自动取证快照（见 buildDiagnosisSnapshot、writeDiagnosisSnapshot
//   与 GET /api/diagnosis）：自动改派成功后立刻写一份诊断快照 JSON 到 fleet-ws
//   的 diagnosis/ 目录（文件名 diagnosis-<UTC时间戳>-<原任务号>.json，走已有的
//   wsPutFile 与 fleet-ws 令牌）；快照含 at、agent、taskId、trigger、
//   silentSeconds、lastSeen、recentEvents（该成员最近 20 条中转事件）、
//   heartbeatTail（heartbeat-log.json 里该成员最近 10 条采样）、openTasks
//   （该成员当时未完成的任务 id/标题/领取时间）；成功记一条审计
//   diagnosis.snapshot。快照写入失败不得阻断改派本身（见 writeDiagnosisSnapshot
//   的约定：只记审计 diagnosis.snapshot-failed 与日志，改派照常完成）。
//   GET /api/diagnosis 返回快照列表（文件名、时间、成员、原任务号），
//   与 /api/ws 同源：读本地 WS_ROOT 的 diagnosis/ 目录并解析各快照内容。
// 任务 #477：成员详情页停滞诊断快照（见 memberDiagnosisSnapshots 与
//   GET /api/member 的 snapshots 字段）：读 fleet-ws diagnosis/ 下该成员
//   最近 5 份快照，每份 {at, taskId, trigger, silentSeconds, lastSeen,
//   file}（file 为 fleet-ws 相对路径，如 diagnosis/diagnosis-…-438.json），
//   按时间倒序；无快照时为空数组；fleet-ws 不可达时同样返回空数组并记一条
//   console.error，不抛 500。快照原文下载走现有 /api/ws/file，不新增下载接口。
// 任务 #443：改派后通知原成员（见 buildReassignNotice 与 notifyReassign）：
//   自动改派与手动改派在取消原任务、建出新任务后，经中转 bus_send 给原
//   assignee 发一条通知消息（不是任务），正文含任务号、改派原因、新成员
//   三要素，并写明“请立即停手，不要再做这件；不用回复”；通知失败只记
//   审计 auto-reassign.notify-failed，不影响改派本身。只改服务端。
// 任务 #449：租约到期自动改派（见 LEASE_EXPIRY_WINDOW_MS、
//   autoReassignLineageCount 与 runAutoReassign 内租约到期一段）：
//   alert-only 后的卡住任务（如 #447）在租约到期后被中转 10 秒内返回排队、
//   成员守听 10 秒内又重新领取（新租约 2 小时），反复重新锁定。本任务选
//   “租约到期前取消重建”，不选“回队列后按排队规则改派”：回队列窗口只有
//   约 10 秒，控制台每 4 分钟检查一次几乎撞不上，等排队超 15 分钟更不可
//   能（任务早已被重新领取）；而 claimExpiresAt 事先已知，租约到期前
//   15 分钟窗口内取消重建，可在中转回队列、守听重领之前把任务交给在岗
//   成员，确定性打破重领循环。边界：claimExpiresAt 缺失/非法不走本路径；
//   窗口外（租约还长）不走本路径，仍按 v49 只告警一次；窗口内且领取超
//   30 分钟、成员静默超 40 分钟时才改派；SOUL 专属任务永不改派；无在岗
//   成员只告警。防循环：同一 lineage 内自动改派总次数上限 3 次（含首次
//   正常改派），到上限后只告警、不再改派；计数由 reassigned 链反推，
//   不新增持久字段，重启后仍有效。改派成功后与正常改派同一流程：留言→
//   取消→建任务→审计 task.auto-reassigned→诊断快照→通知原成员停手。
// 任务 #484：批量评审写回超时后读回确认再重试（见 fetchTaskForReview 的
//   confirm 分支与 applyReview 的写回失败分支）：写回抛错后读回确认 verdict
//   时读回失败则重试一次（与 #445 预检重试同法，间隔 500 毫秒）；重试后找
//   到 verdict 则 deduped=true、只写本地一次、不重复留言；两次读回都失败
//   则该项为“写回未确认”（不是失败），批量结果带出该状态并记一条可见日
//   志。读回走 bus_list_tasks，超时由 10 秒放宽到 30 秒——实测中转
//   bus_list_tasks（485 项、约 1.2MB）三次耗时 3.25/8.71/10.44 秒，一次
//   超过 10 秒，10 秒对读回偏紧；写回本身仍走 10 秒 busCall 不变。
// 任务 #493：自动改派取消步读回确认加固（见 fetchTaskForReassign 的
//   confirm 分支、confirmTaskCancelled 与 runAutoReassign 内取消步）：
//   修 #488 现网事故——取消步 busCall 10 秒超时后，读回确认（单次、无延迟、
//   10 秒）赶在取消落地前返回 claimed，误判失败、任务被取消且无替代。
//   取消步超时后读回确认重试一次、间隔 2 秒、读回超时放宽到 30 秒（与 #484
//   同法）；两次读回仍未确认取消落地时，再等 5 秒读一次，确认已取消则继续
//   建新任务；三次读回均未确认时 history 记 failed（step=cancel），并写一
//   份诊断快照进 fleet-ws diagnosis/（字段与成功快照相同，newTaskId 为 null）。
//   只动取消步与读回确认，不动评审写回路径与留言、建任务步。
// 任务 #534：控制台自动改派走用量守门（见 autoReassignUsageExcluded 与
//   onDutyWorkers）：自动改派挑目标时排除本周用量 ≥ pause_at_pct
//   （usage.json 的 pause_at_pct，缺省 95）的成员，与 fleet_send.py 派活
//   守门同一口径（#529→#532 改派链里 worker-02 用量 81% 仍被两次选为
//   改派目标）；只剩超线成员时 targets 为空，走原有“无在岗成员只告警
//   不改派”分支；usage.json 读失败时按原有行为放行并记一条 console.error
//   可见日志，不阻断改派。只动自动改派目标选择：不改模板派发与手动改派、
//   不动 95% 自动停派逻辑、不动告警计算。
// 任务 #536：模板派发与手动改派走用量守门（见 dispatchUsageOverLimit、
//   POST /api/templates/:id/dispatch 与 POST /api/tasks/:id/reassign）：
//   两处建任务前与 #534 同口径（共用 readUsageGate）拒绝本周用量
//   ≥ pause_at_pct（usage.json 的 pause_at_pct，缺省 95）的目标成员；
//   模板派发回 409（原因写明用量与停派线，不建任务、不写审计成功
//   记录，只记一条拒绝审计），手动改派回 400（与 console/桩号目标
//   同类拒绝口径，不留言、不取消原任务、不建新任务）；usage.json
//   读失败时按原有行为放行并记一条 console.error 可见日志，不阻断
//   派发。不改自动改派（#534 已修）、不改 95% 自动停派、不改告警计算。
// 任务 #558：订正 #556——守门阈值改线：readUsageGate 从 alert_at_pct
//   （缺省 80）改为 pause_at_pct（缺省 95），reason 与 info 键同步改成
//   停派线口径；三处守门与模板派发 409、手动改派 400 两处调用点原样保留。
// 任务 #599：自动改派前先发进度问询（见 AUTO_REASSIGN_INQUIRY_WAIT_MS、
//   buildInquiryMessage、findAutoReassignProgress 与 autoReassignInquiryGate）：
//   claimed 任务到 stuck 阈值（领取后 30 分钟无完成）时，控制台先经 bus_send
//   给被指派成员发一条进度问询消息（不是任务），再等 10 分钟；问询后成员回了
//   进度（问询发出后、成员名下的 message.send 或 file.put 中转事件）就不改派、
//   只把 stuck 阈值顺延（从最近一次进度起再算 30 分钟）；10 分钟内仍无任何
//   动静才改派；问询发出、等到回复、等满无回应、问询发送失败都记进审计
//   auto-reassign.inquiry；问询失败不阻塞改派（直接走原改派流程）。只动
//   task-stuck 候选：member-silent 排队任务、SOUL 专属任务、租约到期路径与
//   用量守门、停派/桩号排除、同一 lineage 只改派一次等现有行为一律不动。
// 任务 #661：自动改派前核对原成员近期进度（见 AUTO_REASSIGN_RECENT_PROGRESS_MS、
//   AUTO_REASSIGN_RECENT_PROGRESS_EVENT_TYPES、findRecentProgress 与
//   autoReassignProgressDeferral）：背景是 #656——worker-01 已在改派前把实现传上
//   共享区、只是完成回报晚了约 3 分钟，却仍被自动改派，造成一轮重复劳动。修法是在
//   runAutoReassign 的候选处理循环里、留言→取消→建任务三步之前，对 task-stuck 与
//   lease-expiry（均为已领取任务的改派）再查一次原成员最近 10 分钟内的事件
//   （file.put、message.send、task.claim、task.complete 任一；#599 问询关卡只认前两类，
//   本核查另认 task.claim/task.complete，且不依赖问询是否发出、是否过期）；有近期进度
//   时不取消、不建新任务，只给原成员发一条问询消息并记一次改派暂缓（审计
//   auto-reassign.deferred，含任务号与最近事件时间），本轮结果 outcome 为 deferred，
//   下一次定时器再判（暂缓不写 state.inquiries、不写 state.progress：不延长 30 分钟
//   stuck 阈值、也不让 #599 关卡直接进入等待，下一轮用新的 10 分钟窗口重新核对；
//   进度事件老出窗口后照常改派）。无近期进度时照常走原改派流程。member-silent 排队
//   任务不在此核查内：持有人尚未领取，单条 file.put 不能证明是在做这件任务。
//   事件源：readDataLive 本就调 bus_sync 取 headSeq，返回的 events 是快照 seq 之后的
//   缺口事件，此前被丢弃（#656 很可能因此漏看刚发生的 file.put）；#661 把这批事件
//   按 seq 去重合并进 live.events，供 #599 关卡与本次核查共用同一份 d。
//   任务 #819：25 条窗口仍不够——快照滞后超 25 条时问询后 10 分钟内的成员回复仍进
//   不了 live.events（#808 实测误改派）；事件窗口现改以 headSeq 锚定、向前分页取满。
//   另：问询判定改为单次原子判定——关卡判 "proceed" 后预取消核查同 tick 不再重复裁决，
//   同 tick 只记一条结论（#810 同 tick 80ms 内两条相反审计）。问询发送失败
//   时仍暂缓（不因通知失败就取消一个刚有进度的任务），审计里写明发送失败；进度事件
//   老出 10 分钟窗口后照常改派，暂缓不会无限续。
// 只读 GhostBus 数据文件和共享工作区目录，不持有任何密钥；
// 本机只经 Tailscale 组网可达，不再额外做鉴权。
// 任务 #310：成员头像服务端（见 POST/GET /api/avatar，头像存控制台目录
//   avatars/，每成员一份，覆盖即换；/api/member 返回加 avatarUrl，未设为空；
//   操作记审计 avatar.updated；超 512KB 回 413 avatar too big，与 #307 界面约定一致）。
// 任务 #312：成员 SOUL 编辑与下发服务端（见 readSouls、soulView 与
//   GET/POST /api/soul、POST /api/soul/dispatch、POST /api/soul/receipt）：
//   SOUL 全文存控制台目录 souls.json（每成员一份）；GET 返回 SOUL 与下发状态
//   （未下发／待确认／已生效、最近下发时间）；POST 保存后下发状态回到未下发；
//   dispatch 经 console 号 bus_create_task 建任务，正文含新 SOUL 全文，成员把
//   SOUL 写入自己的设定文件后回执；回执（显式接口，或 GET 自动核对已完成的
//   下发任务）把状态置已生效并记时间；保存记审计 soul.updated，下发记审计
//   soul.dispatched，回标记审计 soul.receipt，静默成员拒绝下发记审计
//   soul.dispatch-refused（在岗预检沿用 #271 的 checkMemberLiveness）。
// 任务 #315：工作区文件搜索服务端（见 wsSearch 与 GET /api/ws/search?q=）：
//   按文件名全局搜（跨目录、大小写不敏感），文本文件再按内容搜；返回匹配文件
//   （路径、大小、时间）；.versions/ 下的旧版文件不混进结果；空结果返回空列表
//   不报错。搜索与 /api/ws/usage 同源：对本地 WS_ROOT 用 wsWalk 递归列出，
//   内容搜只读 1MB 内文本文件，二进制文件只按名匹配。
// 任务 #363：成员暂停派活开关（见 readDispatchPause、isDispatchPaused 与
//   POST /api/member/dispatch-pause）：停派状态存控制台目录 dispatch-pause.json
//   （数组，每条 {name, pausedAt, by}，与 profiles.json/usage.json 同级管理）；
//   /api/state 与 /api/member 的成员数据带 dispatchPaused 字段；开关切换记审计
//   member.dispatch-paused / member.dispatch-resumed；自动改派候选
//   （onDutyWorkers）排除停派成员；模板派发与手动改派以停派成员为目标时回 409
//   （error member-dispatch-paused，不建任务，只记一条拒绝审计）；SOUL 下发
//   不动——那是设定推送不是派活，原文第 5 点截断未确认，见任务 #363 回报。
// 任务 #429：用量催报（见 USAGE_NUDGE_LIMIT_PCT、memberWeekPct 与
//   POST /api/usage/nudge）：控制台用量页「催报」按钮的服务端——经 console 号
//   bus_create_task 建「用量自报」任务，正文要求成员回当前本周用量、额外池、
//   重置时间。建任务前走与模板派发同一守门：停派成员、在岗预检
//   （checkMemberLiveness，静默超 30 分钟拒绝）、本周用量 ≥80% 各回 409，
//   不建任务；拒绝只记一条拒绝审计 usage.nudge-refused，不记成功审计；
//   成功返回任务 id 并记审计 usage.nudge。
// 任务 #580：用量过期自动催报（见 runUsageAutoNudge 与
//   POST /api/usage/auto-nudge/run）：复用控制台已有的 4 分钟定时器节拍
//   （与心跳/自动改派同一次 setInterval 回调），每次检查 usage.json：成员
//   asof 超 24 小时未更新时，自动经 console 号建一个用量自报任务（与手动
//   催报同一标题 USAGE_NUDGE_TITLE 与正文 usageNudgeBody）。守门（与手动
//   催报同一顺序、同一口径，但不设 80% 用量门——自报是 1 分钟轻任务，台账
//   正是守门要读的数据，过期不刷新守门本身就失真）：停派成员不催、在岗预检
//   （checkMemberLiveness，静默超 30 分钟不催）。限流：每成员 24 小时内
//   最多自动催报一次（上次催报时间持久化在控制台目录 usage-auto-nudge.json）；
//   该成员已有未完成的用量自报任务时不重复催。每次自动催报成功记一条审计
//   usage.auto-nudge（actor“系统”）；建任务失败只记日志，不记审计、不记
//   上次催报时间，下轮再试。POST /api/usage/auto-nudge/run 立刻跑一次检查
//   （供控制台手动触发与测试）。
// 注意：控制台没有任何写路径。GhostBus 是 journal 存储，启动时读一次数据文件、
// 之后只认内存状态，直接改数据文件正在跑的中转看不到，消息进不了收件箱，
// 下次压缩快照还会抹掉并造成 seq 与消息 id 撞号——故 POST /api/dispatch 已删除。
// 任务 #554 控制台 /api/state 瘦身：以中转共享区 server-v59.mjs.b64
// （解码 211876 字节，sha256 f6f443c6b48d905fe464b1b835f8b9344c4f9aab4f8fa299ad5c997b15991b38）
// 为基线，仅改 /api/state 路径（buildState）：
//  1）readDataCached：ghostbus-data.json 解析结果缓存，按文件 mtimeMs+体积校验失效，
//     无 TTL——每次调用先 stat，文件不变才命中，永不返回旧数据；
//  2）reviews.json 每请求只读一次（v59 是每条 done 各读一次，最多 20 次）；
//  3）relayFiles 不动：响应 131KB 里占 102KB，但任务要求返回数据内容不变
//     （字段不删、数值不错），瘦身须改接口，留待后续接口变更，本轮不做；
//  4）不用整态 TTL 缓存：state 含 now/online/present，每请求都须新鲜，
//     只缓存昂贵的解析结果，组装（约 50ms）每请求重做。
// 其余代码与 v59 逐字节相同；不改 latency_baseline.py；不部署。
// 任务 #564 控制台 /api/state 再瘦身（relayFiles）：以中转共享区
// server-v61.mjs.b64（解码 215067 字节，sha256 1b51149b03fd80ac1dda03d413a0b35aad0a11a1c00d15879933ca8a4bd99f38，
// 与 #558 交付的 server-gate-95.mjs 逐字节相同）为基线，仅改 relayFiles 一路：
//  1）buildState 不再返回全量 relayFiles 数组（现网 823 项约 102KB，占响应 77%），
//     只返回摘要 {total, totalBytes}；其余字段与 v61 同构；
//  2）新增 GET /api/files?limit=&offset= 分页返回完整列表，单项形状与旧数组一致，
//     按名字排序保证分页稳定；limit 缺省 50、上限 200，offset 缺省 0，非法回落缺省；
//  3）totalBytes 只汇总带数字 bytes 的项；现网登记项均不带 bytes（实测 823 项全为 null），
//     此时 totalBytes 为 null（未知），不编造 0；
//  4）工作区浏览器（控制台共享工作区页）走 /api/ws 磁盘列表，本就不读 relayFiles，
//     本轮不改前端，/api/state 瘦身对其无影响（测试第 12 项断言）；
// 其余代码与 v61 逐字节相同；不部署到 A7A。
// 任务 #795：自动改派开关切换记审计＋轮检开关状态。
//   1）POST /api/auto-reassign/toggle 成功后记一条审计（见 toggle 处理函数）：
//      action auto-reassign.toggle，target auto-reassign，detail 写开关新值
//      （enabled=true/false），actor 取 body.by（缺省“总管”，与 auditActor 同款）；
//      只在成功切换后记，非法 JSON（400）不记。条目进 audit.json，
//      /api/audit（listAudit）原样可见，不改审计读取口径。
//   2）GET /api/auto-reassign 多返回一个只读字段 mtime：auto_reassign.json
//      的最后修改时间（ISO，文件缺失时 null），供轮检开关状态项在开关关闭
//      时写明 mtime；不改开关本身语义（enabled 翻转/指定逻辑不动）。
// 其余代码与 v96 逐字节相同；不部署到 A7A。
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
// 任务 #690：用量自报完成回报自动写回台账（独立模块，部署在控制台目录）。
import { runUsageNudgeWriteback, writeUsageFile, isUsageStale,
  parseUsageResetMs as parseUsageResetMsStale } from "./server-usage-nudge-writeback.mjs";
// 任务 #1176（v121 候选，基线现网 server.mjs=v120，427985 字节）：
// 把 #1172 server-v114 的用量过期守卫移植到现行基线——过期用量
// 不告警（usage-line/usage-near/预测/突增/增速）、不自动停派、
// 已过重置时自动催报不再被 asof 新鲜度与 24 小时冷却挡住
// （isUsageStale：asof 超 24 小时、解析不了、或已过重置且 asof
// 在重置前）。现网基线已自带 parseUsageResetMs（#936，预测用，
// 只到日的 reset 按 UTC 午夜），与写回模块同名函数（只到日按
// 东京零时，宁早不晚）语义不同，故写回模块的以别名
// parseUsageResetMsStale 导入，催报判定与 isUsageStale 同口径；
// 本地 parseUsageResetMs 与其导出保持不变。

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.FLEET_CONSOLE_PORT || 8380);
const HOST = process.env.FLEET_CONSOLE_HOST || process.env.FLEET_HOST || "100.126.115.63"; // #786/#1204 F-19：只绑组网 IP，默认现网 IP，环境可覆盖
// 任务 #1210：双监听。HOST 为组网侧绑定地址（默认现网组网 IP，
// FLEET_CONSOLE_HOST/FLEET_HOST 覆盖口径不变）；另恒绑 127.0.0.1
// 供本机 review_task.py 走 loopback 中转头鉴权。通配地址
// （0.0.0.0/::/*）一律不绑：回落组网 IP，避免把控制台暴露到
// 组网之外的网卡。resolveListenHosts 为纯函数，供测试断言。
const LOOPBACK_HOST = "127.0.0.1";
const DEFAULT_CONSOLE_HOST = "100.126.115.63";
const WILDCARD_HOSTS = new Set(["0.0.0.0", "::", "[::]", "*"]);
function resolveListenHosts(host, fallback) {
  const fbRaw = typeof fallback === "string" ? fallback.trim() : "";
  const fb = fbRaw && !WILDCARD_HOSTS.has(fbRaw) ? fbRaw : DEFAULT_CONSOLE_HOST;
  const h = typeof host === "string" ? host.trim() : "";
  const primary = !h || WILDCARD_HOSTS.has(h) ? fb : h;
  return primary === LOOPBACK_HOST ? [LOOPBACK_HOST] : [primary, LOOPBACK_HOST];
}
const LISTEN_HOSTS = resolveListenHosts(HOST, process.env.FLEET_HOST);
const DATA_FILE = process.env.GHOSTBUS_DATA || "/home/radxa/ghostbus/ghostbus-data.json";
const WS_ROOT = process.env.FLEET_WS_ROOT || "/home/radxa/fleet-workspace";
const USAGE_FILE = path.join(DIR, "usage.json");
const REVIEWS_FILE = process.env.FLEET_CONSOLE_REVIEWS || path.join(DIR, "reviews.json"); // #554：测试可用环境变量指向桩 reviews.json，缺省与 v59 相同
const TEMPLATES_FILE = path.join(DIR, "templates.json");
const ALERTS_HISTORY_FILE = path.join(DIR, "alerts-history.json");
const ALERTS_SILENCE_FILE = path.join(DIR, "alerts-silence.json");
// 任务 #716：共享工作区密钥扫描命中记录（fleet-ws 在 PUT /files/ 时写，
// 见 fleet-ws-v82-scan.mjs）。文件在 WS_ROOT 根目录（与 FLEET_WS_ROOT 同目录），
// JSON 数组，每条 {at, path, features, size}；只含特征名与路径，不含密钥值。
const SCAN_HITS_FILE = path.join(WS_ROOT, ".scan-secret-hits.json");
// 任务 #785：回收站 7 天清理记录（fleet-ws 在 POST /trash/cleanup 时写，
// 见任务 #774 的 fleet-ws-trash-774.mjs）。文件在 WS_ROOT 下的
// .trash/cleanup.log，每行一条：
//   "<清理时间ISO> removed path=… trash=… deletedAt=… size=… sha256=…"
// 只含路径、时间与 sha256，不含文件内容。
const TRASH_CLEANUP_LOG = path.join(WS_ROOT, ".trash", "cleanup.log");
// /api/alerts 最多同时展示的扫描命中条数（取最新）；完整记录仍在上述文件里。
const MAX_SCAN_ALERTS = 50;
// 任务 #406：手动清除记录（alerts-cleared.json，数组，每条
// {fingerprint, level, kind, agent, taskId, title, clearedAt, clearedBy,
// clearedHow: "manual"}）；只存控制台目录，不写中转数据文件。
const ALERTS_CLEARED_FILE = path.join(DIR, "alerts-cleared.json");
const AUDIT_FILE = path.join(DIR, "audit.json");
const GATE_RELEASES_FILE = process.env.FLEET_CONSOLE_GATE_RELEASES || path.join(DIR, "gate-releases.json"); // #706：测试可用环境变量指向桩 gate-releases.json，缺省与 v80 的 reviews.json 同款做法
const AVATARS_DIR = path.join(DIR, "avatars");
const AVATAR_MAX_BYTES = 512 * 1024; // 解码后头像上限 512KB（任务 #310）
const AVATAR_MAX_BODY = 2 * 1024 * 1024; // 请求体上限：512KB 图片的 base64 约 700KB，留余量
const AVATAR_EXT = { png: "png", jpeg: "jpg", webp: "webp", gif: "gif" };
const HEARTBEAT_LOG_FILE = path.join(DIR, "heartbeat-log.json");
const PROFILES_FILE = path.join(DIR, "profiles.json");
const DISPATCH_PAUSE_FILE = path.join(DIR, "dispatch-pause.json"); // 停派状态（任务 #363）
const SOULS_FILE = path.join(DIR, "souls.json"); // 成员 SOUL 全文（任务 #312）
const SOUL_MAX_BODY = 200000; // POST /api/soul 请求体上限：SOUL 全文约几 KB，留足余量
const PROFILE_POSITIONS = ["财务", "技术", "管理", "秘书", "宣发"];
const BROWSER_STATUS_FILE = path.join(DIR, "browser-status.json");
// 任务 #328：A7A 浏览器分配表——各成员 noVNC 画面地址（来源：A7A 浏览器分配表）。
// worker-01 用 6081 端口，worker-02 用 6080 端口；未列出的成员无浏览器，
// memberBrowser 返回的 vncUrl 为 null。映射与 browser-status.json 的试点
// 状态无关：即使状态文件缺失，有浏览器的成员仍返回 vncUrl。
// #1204 F-19：FLEET_VNC_MAP_JSON 设了才覆盖；未设保留现网默认映射
// （worker-01 6081 / worker-02 6080），坏 JSON/非对象按空映射不崩。
const BROWSER_VNC_URLS = (() => {
  const raw = process.env.FLEET_VNC_MAP_JSON;
  if (raw === undefined) return {
    "worker-01": "http://100.126.115.63:6081/vnc.html",
    "worker-02": "http://100.126.115.63:6080/vnc.html",
  };
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed : {};
  } catch { return {}; }
})();
function memberVncUrl(name) {
  return Object.prototype.hasOwnProperty.call(BROWSER_VNC_URLS, name)
    ? BROWSER_VNC_URLS[name]
    : null;
}
const HTML_FILE = path.join(DIR, "console.html");
// 任务 #930：更新日志数据文件（gen_changelog.py 生成，与 server 同目录；
// 测试可用环境变量指向桩文件，缺省与部署口径一致）。
const CHANGELOG_FILE = process.env.FLEET_CONSOLE_CHANGELOG || path.join(DIR, "changelog.json");
// 任务 #1197 F-09：状态 JSON 原子写。先写同目录临时文件（名带
// pid+时间+随机后缀，并发写不互踩）再 rename 覆盖，断电/重启中断
// 不会留下截断半成品；落盘形状与旧裸写一致（2 空格缩进）。
function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, filePath);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* 临时文件清理失败不掩盖原错 */ }
    throw e;
  }
}
// readChangelog：读 changelog.json 并归一为
// {generatedAt, timezone, days, limit, count, entries}；文件缺失、坏 JSON
// 或形状不对时返回空 entries 加 error 字段，绝不抛错（路由不回 500）。
function readChangelog(file = CHANGELOG_FILE) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); }
  catch { return { generatedAt: null, timezone: "Asia/Tokyo", days: 7,
    limit: 150, count: 0, entries: [], error: "changelog.json missing" }; }
  let data;
  try { data = JSON.parse(text); }
  catch { return { generatedAt: null, timezone: "Asia/Tokyo", days: 7,
    limit: 150, count: 0, entries: [], error: "changelog.json invalid json" }; }
  const raw = Array.isArray(data) ? data
    : (data && Array.isArray(data.entries) ? data.entries : null);
  if (!raw) return { generatedAt: null, timezone: "Asia/Tokyo", days: 7,
    limit: 150, count: 0, entries: [], error: "changelog.json invalid shape" };
  const entries = raw.filter((e) => e && typeof e === "object" && (e.hash || e.shortHash))
    .map((e) => ({
      hash: String(e.hash || ""),
      shortHash: String(e.shortHash || String(e.hash || "").slice(0, 7)),
      timeJst: String(e.timeJst || e.time || ""),
      dateJst: String(e.dateJst || String(e.timeJst || e.time || "").slice(0, 10)),
      title: String(e.title || ""),
    }));
  return {
    generatedAt: !Array.isArray(data) && data.generatedAt ? String(data.generatedAt) : null,
    timezone: !Array.isArray(data) && data.timezone ? String(data.timezone) : "Asia/Tokyo",
    days: !Array.isArray(data) && Number(data.days) > 0 ? Number(data.days) : 7,
    limit: !Array.isArray(data) && Number(data.limit) > 0 ? Number(data.limit) : 150,
    count: entries.length,
    entries,
  };
}
// 中转写回：评审 verdict 与心跳走 GhostBus MCP。密钥与令牌在控制台目录下，
// relay-key.txt（中转密钥）与 console-agent-token.txt（console 号令牌），
// 都是 600 权限；读文件时 trim，只用于请求头/参数，绝不回传、不写进任何回报。
const BUS_URL = (() => { // #1204 F-19：GHOSTBUS_URL/GHOSTBUS_MCP_URL/FLEET_HOST 覆盖，默认现网
  const base = (process.env.GHOSTBUS_URL || process.env.GHOSTBUS_MCP_URL
    || `http://${process.env.FLEET_HOST || "100.126.115.63"}:8377`)
    .replace(/\/+$/, "");
  return base.endsWith("/mcp") ? base : base + "/mcp";
})();
const BUS_KEY_FILE = process.env.RELAY_KEY_FILE || path.join(DIR, "relay-key.txt");
const BUS_TOKEN_FILE = process.env.CONSOLE_AGENT_TOKEN_FILE || path.join(DIR, "console-agent-token.txt");
const CONSOLE_AGENT = "console";
const HEARTBEAT_MS = 4 * 60 * 1000;
function readSecret(file) {
  try { return fs.readFileSync(file, "utf8").trim() || null; }
  catch { return null; }
}
async function busCall(tool, args, timeoutMs) {
  const key = readSecret(BUS_KEY_FILE);
  const token = readSecret(BUS_TOKEN_FILE);
  if (!key || !token) throw new Error("missing console bus credentials");
  const res = await fetch(BUS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-bus-key": key, "x-agent-token": token },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
      params: { name: tool, arguments: { ...args, token } } }),
    signal: AbortSignal.timeout(timeoutMs || 10000),
  });
  if (!res.ok) throw new Error(`bus ${tool} HTTP ${res.status}`);
  const d = await res.json();
  const text = d?.result?.content?.[0]?.text;
  if (d?.result?.isError) throw new Error(`bus ${tool}: ${String(text || "").slice(0, 300)}`);
  if (typeof text !== "string") throw new Error(`bus ${tool}: empty result`);
  try { return JSON.parse(text); } catch { return text; }
}
async function sendHeartbeat() {
  try { await busCall("bus_heartbeat", { agent: CONSOLE_AGENT }); }
  catch (e) { console.error("console heartbeat failed:", e.message); }
}
// 上传到共享工作区（任务 #261 返工）：直接向 fleet-ws（8378）PUT 原始字节。
// 为什么不再走中转 workspace_put_file 文本通道：该工具只接受 text（纯文本），
// 上传内容必须先是合法 UTF-8 文本才能存放，二进制（图片/视频）要么被拒收、
// 要么经“字节→UTF-8 字符串→JSON 文本”往返后失真；而且它写进的是中转的
// journal 文件区，不是 fleet-ws 的 WS_ROOT，工作区浏览器列不出、图片视频也
// 无法预览。直接 PUT fleet-ws /files/<basename>，body 即文件原始字节，落进
// WS_ROOT，浏览器可列出、可预览，二进制无损。
// 密钥约定与基线一致（relay-key.txt / console-agent-token.txt 的同款做法）：
// fleet-ws token 取环境变量 FLEET_WS_TOKEN（有值时优先），否则读密钥文件
// FLEET_WS_TOKEN_FILE（默认与本文件同目录的 fleet-ws-token.txt，600 权限）；
// 地址取环境变量 FLEET_WS_URL（或 FLEET_HOST 拼），默认 http://100.126.115.63:8378（#1204 F-19，未设环境与现网一致）。
// 测试时把 FLEET_WS_URL 指向假 fleet-ws 即可替换写入目标，无需改代码。
// path 为工作区相对路径（调用方已清洗，任务 #398 起可带子目录），写同名文件会覆盖旧内容。
// 任务 #337：name 可带一层相对子目录（如 diagnosis/<快照文件名>），按段编码
// 后 PUT，fleet-ws 按相对路径落盘；只传 basename 时行为与原来完全一致。
const FLEET_WS_URL = (process.env.FLEET_WS_URL || `http://${process.env.FLEET_HOST || "100.126.115.63"}:8378`).replace(/\/+$/, "");
const FLEET_WS_TOKEN_FILE = process.env.FLEET_WS_TOKEN_FILE || path.join(DIR, "fleet-ws-token.txt");
function fleetWsToken() {
  const envToken = (process.env.FLEET_WS_TOKEN || "").trim();
  if (envToken) return envToken;
  return readSecret(FLEET_WS_TOKEN_FILE);
}
async function wsPutFile(name, buf) {
  const token = fleetWsToken();
  if (!token) throw new Error("missing fleet-ws token");
  const encoded = String(name).split("/").map((seg) => encodeURIComponent(seg)).join("/");
  const res = await fetch(`${FLEET_WS_URL}/files/${encoded}`, {
    method: "PUT",
    headers: { "x-fleet-token": token, "Content-Type": "application/octet-stream" },
    body: buf,
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`fleet-ws PUT ${res.status}`);
}
const WS_UPLOAD_MAX_BYTES = 10 * 1024 * 1024; // 解码后文件上限 10MB
const WS_UPLOAD_MAX_BODY = 24 * 1024 * 1024; // 请求体上限：10MB 文件的 base64 约 14MB，
//   留余量，让略超限的文件也能走到路由回 400 而不是直接断连接。
// 上传文件名清洗（任务 #398）：校验并透传工作区相对路径——子目录文件
// 不再只取 basename 落到根目录。拒绝绝对路径、盘符、NUL 与含 .. 段的
// 名字；斜杠与反斜杠都当分隔符看（Windows 风格名字也不得穿越）；
// 去掉空段与 . 段后按 / 拼回。单个文件名时行为与原来完全一致。
function safeUploadName(name) {
  if (typeof name !== "string") return null;
  const raw = name.trim();
  if (!raw || raw.includes("\0")) return null;
  if (raw.startsWith("/") || raw.startsWith("\\") || /^[A-Za-z]:/.test(raw)) return null;
  const parts = raw.split(/[/\\]/);
  if (parts.some((p) => p === "..")) return null;
  const clean = parts.filter((p) => p !== "" && p !== ".");
  if (!clean.length) return null;
  return clean.join("/");
}

// 工作区文件版本保留（任务 #296）：版本接口只做透传，不读本地 WS_ROOT。
// safeWsRelPath：工作区相对路径校验——非空、无 NUL、不以 / 或 \ 开头、
//   不含 .. 段、不含反斜杠；合法返回清洗后的路径（去掉空段与 . 段），
//   否则返回 null。safeVersionName：版本文件名必须是单个文件名——
//   非空、无 NUL、无 / 与 \、不是 . 或 ..。
function safeWsRelPath(rel) {
  if (typeof rel !== "string") return null;
  const raw = rel.trim();
  if (!raw || raw.includes("\0")) return null;
  if (raw.startsWith("/") || raw.startsWith("\\")) return null;
  const parts = raw.split("/");
  if (parts.some((p) => p === ".." || p.includes("\\"))) return null;
  const clean = parts.filter((p) => p !== "" && p !== ".");
  if (!clean.length) return null;
  return clean.join("/");
}
function safeVersionName(name) {
  if (typeof name !== "string") return null;
  const raw = name.trim();
  if (!raw || raw.includes("\0")) return null;
  if (raw.includes("/") || raw.includes("\\")) return null;
  if (raw === "." || raw === "..") return null;
  return raw;
}
// 向 fleet-ws 发一个 GET，返回 { status, contentType, buf }；
// fleet-ws 不可达时抛错（调用方回 502）。状态码与正文原样透传，
// 不做任何改写——fleet-ws 的 400/404 也原样回给界面。
async function fleetWsGet(pathQuery) {
  const token = fleetWsToken();
  if (!token) throw new Error("missing fleet-ws token");
  const res = await fetch(`${FLEET_WS_URL}${pathQuery}`, {
    headers: { "x-fleet-token": token },
    signal: AbortSignal.timeout(30000),
  });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status,
    contentType: res.headers.get("content-type") || "application/octet-stream", buf };
}

// 向 fleet-ws 发一个指定方法的请求（任务 #779：回收站透传 POST/DELETE 用），
// 与 fleetWsGet 同形，只是方法不同；返回 { status, contentType, buf }；
// fleet-ws 不可达时抛错（调用方回 502）。状态码与正文原样透传。
async function fleetWsCall(method, pathQuery) {
  const token = fleetWsToken();
  if (!token) throw new Error("missing fleet-ws token");
  const res = await fetch(`${FLEET_WS_URL}${pathQuery}`, {
    method,
    headers: { "x-fleet-token": token },
    signal: AbortSignal.timeout(30000),
  });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status,
    contentType: res.headers.get("content-type") || "application/octet-stream", buf };
}

// 审批与质量门：已完成任务先进待审区，主人或总管过审才算完成。
// 评审记录只存在控制台自己的 reviews.json 里，不写中转数据文件；
// 中转任务状态仍为 done，门是控制台层的过审视图。
function readReviews() {
  try { return JSON.parse(fs.readFileSync(REVIEWS_FILE, "utf8")); }
  catch { return {}; }
}
function writeReviews(r) {
  writeJsonAtomic(REVIEWS_FILE, r);
}

// 任务 #706：高风险任务执行前审批门——标记判定与放行状态读写。
// isHighRiskTask：任务正文以「【高风险·待放行】」开头即为待放行任务
// （fleet_send.py --high-risk 只在正文头加标记，标题不动）；正文
// 缺失、非字符串或标记不在开头时一律不算待放行（标记在正文中间
// 出现也不算，避免旧任务正文偶然提到标记被误拦）。
// gate-releases.json：对象，键为任务号字符串，值为 {by, at}；
// 文件不存在或内容无效时视为空对象（与 readReviews 同款容错）。
// hasGateReleaseComment：任务 comments 里已有首行「放行：」的留言
// 时视为已放行留言落地（与 #433 评审 verdict 首行判定同法），
// 供放行写留言前去重与认领（留言已落地但本地记录丢失时补记）。
const HIGH_RISK_MARK = "【高风险·待放行】";
function isHighRiskTask(t) {
  return !!(t && typeof t.body === "string" && t.body.startsWith(HIGH_RISK_MARK));
}
function readGateReleases() {
  try {
    const v = JSON.parse(fs.readFileSync(GATE_RELEASES_FILE, "utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}
function writeGateReleases(r) {
  writeJsonAtomic(GATE_RELEASES_FILE, r);
}
function gateReleaseOf(releases, id) {
  return releases[String(id)] || null;
}
const GATE_RELEASE_COMMENT_FIRST_LINE = "放行：";
function hasGateReleaseComment(task) {
  const comments = (task && task.comments) || [];
  return comments.some((c) => {
    const body = typeof c.body === "string" ? c.body : "";
    return body.split("\n")[0].trim().startsWith(GATE_RELEASE_COMMENT_FIRST_LINE);
  });
}
// buildGateListFromData(d)：纯函数，待放行列表（与 buildReviewFromData
// 同款形状）。pending：正文带标记、状态 queued/claimed 且无放行记录
// 的任务；released：正文带标记且已有放行记录的任务（不限状态，
// 供界面核对放行结果）；counts 只计两列长度。单项 body 截到 300 字
// （与评审列表 item 同款），releasedBy/releasedAt 取自本地记录。
function buildGateListFromData(d) {
  const releases = readGateReleases();
  const item = (t) => {
    const rel = gateReleaseOf(releases, t.id);
    return { id: t.id, title: t.title, assignee: t.assignee, claimedBy: t.claimedBy || null,
      status: t.status, createdAt: t.createdAt, updatedAt: t.updatedAt,
      body: (t.body || "").slice(0, 300),
      released: !!rel, releasedBy: rel ? rel.by : null, releasedAt: rel ? rel.at : null };
  };
  const pending = (d.tasks || []).filter((t) =>
    (t.status === "queued" || t.status === "claimed")
    && isHighRiskTask(t) && !gateReleaseOf(releases, t.id)).map(item);
  const released = (d.tasks || []).filter((t) =>
    isHighRiskTask(t) && gateReleaseOf(releases, t.id)).map(item);
  return { pending, released,
    counts: { pending: pending.length, released: released.length } };
}
function buildGateList() {
  return buildGateListFromData(readData());
}
async function buildGateListLive() {
  return buildGateListFromData(await readDataLive());
}
// fetchTaskForGate(id)：放行前实时读回任务（与 fetchTaskForReview 同法，
// 走 bus_list_tasks、30 秒超时；读回失败返回 null，调用方按 502 处理，
// 不按“任务不存在”误判）。返回任务记录或 null。
async function fetchTaskForGate(id) {
  try {
    const res = await busCall("bus_list_tasks", { agent: CONSOLE_AGENT }, 30000);
    const tasks = Array.isArray(res && res.tasks) ? res.tasks : [];
    return tasks.find((x) => Number(x.id) === Number(id)) || null;
  } catch {
    return null;
  }
}

// 任务 #433：评审写回去重（2026-12-03 #423 事故）。
// 根因：busCall 用 AbortSignal.timeout(10000)，中转 bus_comment_task 先把
// 留言写进任务记录、响应随后才回（慢响应/代理丢包）时，控制台 10 秒到时
// 断开、判写回失败回 502；界面重试又成功写回，同一任务留下两条相同
// 「评审：过审」留言。旧代码写回失败后没有任何读回确认，直接按 502
// 处理，所以重试必然重复。修法（只改服务端，写回本身仍走 busCall）：
// 写回前先实时查中转任务留言，已有相同 verdict 首行就跳过写回只写本地；
// 写回抛错时先读回确认，留言已落地也只写本地回 200，确认没有才回 502。
// 读回走 bus_list_tasks（中转实时记录），不用本地 ghostbus-data.json
// 快照——超时恰发生在写回已提交、本地快照未必已更新的窗口里。
// 相同 verdict 按留言首行判定（"评审：过审"/"评审：驳回"开头），兼容
// #233 式一行旧格式；驳回与过审是不同 verdict，各记各的。
function hasReviewVerdict(task, verdictLine) {
  const comments = (task && task.comments) || [];
  return comments.some((c) => {
    const body = typeof c.body === "string" ? c.body : "";
    const first = body.split("\n")[0].trim();
    return first.startsWith(verdictLine);
  });
}
// 任务 #445：预检读回失败不再静默——写回前预检（applyReview 调 fetchTaskForReview
// 时传 { precheck: true }）读回失败（返回 null 或抛错）时重试一次（短暂等待
// 500 毫秒后）；仍失败时记一条 console.error 可见日志（任务号＋pre-check
// failed，dedup 未验证）再继续写回，不静默吞掉。写回抛错后的读回确认调用
// 不传 precheck，保持旧行为（失败即返回 null，不重试、不记日志）。
// 任务 #484：写回后读回确认也重试一次（applyReview 调 fetchTaskForReview
// 时传 { confirm: true }），与 #445 预检重试同法：两次读回之间等 500 毫秒；
// 两次都失败返回 null，调用方按“写回未确认”处理。读回的 bus_list_tasks
// 用 30 秒超时（见文件头 #484）：实测该调用常近 10 秒、一次 10.44 秒，
// 10 秒对读回偏紧；写回本身仍走默认 10 秒 busCall。
async function fetchTaskForReview(id, opts) {
  const precheck = !!(opts && opts.precheck);
  const confirm = !!(opts && opts.confirm);
  const attempts = (precheck || confirm) ? 2 : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 500));
    let found = null;
    try {
      const res = await busCall("bus_list_tasks", { agent: CONSOLE_AGENT }, 30000);
      const tasks = Array.isArray(res && res.tasks) ? res.tasks : [];
      found = tasks.find((x) => Number(x.id) === Number(id)) || null;
    } catch {
      found = null; // 读回抛错：预检/确认路径重试一次；旧确认路径直接返回 null
    }
    if (found) return found;
    if (!precheck && !confirm) return null;
  }
  if (precheck) console.error(`review pre-check failed: task:${Number(id)} pre-check failed, dedup 未验证`);
  else console.error(`review write-back unconfirmed: task:${Number(id)} 写回未确认，读回确认两次均失败`);
  return null;
}
// 任务 #455：自动改派写操作超时读回确认（2026-12-03 #452 事故）。
// 根因：busCall 用 AbortSignal.timeout(10000)，中转 bus_comment_task /
// bus_cancel_task / bus_create_task 先把写操作落地、响应随后才回（慢响应/
// 代理丢包）时，控制台 10 秒到时断开、判写回失败直接 continue；留言重复、
// 取消已落地却没建新任务，原任务被取消且无替代，auto_reassign.json 里
// 也没有任何 #452 的历史记录，任务就这么丢了。同根因已在评审写回路径
// 修过（#433/#445：写回前预检、写回抛错后读回确认），自动改派路径没修。
// 修法（只改 runAutoReassign 内留言→取消→建任务三步，10 秒超时值不动，
// 不动评审写回路径）：每步 busCall 超时或抛错后先读回中转确认该步是否
// 已落地再定成败，不一抛错就 continue；读回走 bus_list_tasks（中转实时
// 记录），不用本地 ghostbus-data.json 快照；留言前先查任务上是否已有
// 相同改派留言，有则跳过留言直接往下走；取消已落地时仍要建新任务；建
// 任务超时后读回找是否已有同标题同正文的新任务，有则复用其 id，不重复建；
// 三步都真正失败时不取消原任务（取消步之前失败时原任务本来就没动；建
// 任务步失败时原任务已被取消，history 里写明 step=create 供事后追查），
// history 记一条 failed，不重复留言；成功后原有审计、快照、通知流程不变。
// 读回本身失败时按真失败处理（无法确认已落地，不可按成功继续）。
// 任务 #493：取消确认读回（{ confirm: true }）——取消步超时后的读回确认
// 重试一次、间隔 2 秒、读回超时放宽到 30 秒（与 #484 同法）；与 #445
// 预检重试的区别：确认要等取消落地，找到任务但仍是 claimed 时也重试，
// 而不是找到即返回。{ longTimeout: true } 为单次读回、30 秒超时，供
// 两次确认未果后、等 5 秒再读一次时用（见 confirmTaskCancelled）。
async function fetchTaskForReassign(id, opts) {
  const precheck = !!(opts && opts.precheck);
  const confirm = !!(opts && opts.confirm);
  const longTimeout = confirm || !!(opts && opts.longTimeout);
  const attempts = (precheck || confirm) ? 2 : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, confirm ? 2000 : 500));
    let found = null;
    try {
      const res = await busCall("bus_list_tasks", { agent: CONSOLE_AGENT },
        longTimeout ? 30000 : undefined);
      const tasks = Array.isArray(res && res.tasks) ? res.tasks : [];
      found = tasks.find((x) => Number(x.id) === Number(id)) || null;
    } catch {
      found = null; // 读回抛错：预检/确认路径重试一次；旧确认路径直接返回 null
    }
    if (found) {
      // 确认路径：找到但仍未取消时继续重试（取消落地慢于首次读回是 #488
      // 事故的直接原因）；最后一轮仍未取消时把找到的任务原样返回，调用方
      // 按“未确认”处理。
      if (confirm && found.status !== "cancelled" && attempt + 1 < attempts) continue;
      return found;
    }
    if (!precheck && !confirm) return null;
  }
  if (precheck) console.error(`auto-reassign pre-check failed: task:${Number(id)} pre-check failed, dedup 未验证`);
  return null;
}
// 任务 #493：取消落地三读回确认（#488 现网事故）：取消步超时后先读回确认
// 两次（间隔 2 秒、30 秒超时）；两次仍未确认取消落地时，再等 5 秒读一次；
// 三次读回均未确认才按真失败处理。返回 true 表示已确认取消落地。
async function confirmTaskCancelled(id) {
  const first = await fetchTaskForReassign(id, { confirm: true });
  if (first && first.status === "cancelled") return true;
  await new Promise((r) => setTimeout(r, 5000));
  const third = await fetchTaskForReassign(id, { longTimeout: true });
  return !!(third && third.status === "cancelled");
}
async function fetchBusTaskList() {
  try {
    const res = await busCall("bus_list_tasks", { agent: CONSOLE_AGENT });
    return Array.isArray(res && res.tasks) ? res.tasks : null;
  } catch {
    return null;
  }
}

// 任务 #729：控制台模板派发前主题查重预检（见 GET /api/topic-check 与
//   buildTopicCheckLive）。口径与 fleet_send.py --check-topic / run_topic_check
//   完全一致（任务 #724 版）：extract_topic_words 提词（中文按同义词表最长匹配
//   切词、停用词分隔；ASCII 词剔扩展名与通用词、版本号 token 跳过）、
//   TOPIC_GENERIC_TERMS 通用词不单独构成命中（topicMatchIsHit：matched 里至少
//   含一个非通用主题词）、仓库命中只比共享区文件名 token（不读 .b64 内容）、
//   任务命中只比近 30 天未取消任务的标题。只读不建任务；中转 bus_list_tasks
//   读失败调用方回 502；非法标题调用方回 400。表内容由 task-724/fleet_send.py
//   经 ast 抽出，与 Python 版逐字一致（见 task-729/topic-tables.json）。
const TOPIC_SYNONYMS = {
  "用量": ["usage"],
  "周报": ["report", "weekly"],
  "邮件": ["email", "mail"],
  "冒烟": ["smoke"],
  "控制台": ["console"],
  "成员": ["agent", "member"],
  "头像": ["avatar"],
  "告警": ["alert"],
  "派发": ["dispatch"],
  "查重": ["check", "dupcheck", "duplicate"],
  "验收": ["acceptance"],
  "模板": ["template"],
  "评审": ["review"],
  "报告": ["report"],
  "修复": ["fix"],
  "界面": ["frontend", "ui"],
  "服务端": ["backend", "server"],
  "归档": ["archive"],
  "看门狗": ["watchdog"],
  "守听": ["watch"],
  "在岗": ["liveness"],
  "停派": ["pause"],
  "回写": ["writeback"],
  "诊断": ["diagnostic"],
  "快照": ["snapshot"],
  "心跳": ["heartbeat"],
  "时间线": ["timeline"],
  "详情页": ["detail"],
  "总览": ["overview"],
  "轮次": ["round"],
  "计数": ["count"],
  "摘要": ["summary"],
  "折叠": ["collapse"],
  "自查": ["selfcheck"],
  "定位": ["locate"],
  "根因": ["rootcause"],
  "去重": ["dedupe"],
  "预检": ["precheck"],
  "静默": ["silent"],
  "历史": ["history"],
  "曲线": ["curve"],
  "导出": ["export"],
  "报表": ["report"],
  "上传": ["upload"],
  "冲突": ["conflict"],
  "防护": ["guard"],
  "版本": ["version"],
  "保留": ["retain"],
  "搜索": ["search"],
  "文件": ["file"],
  "备份": ["backup"],
  "恢复": ["restore"],
  "演练": ["drill"],
  "核对": ["verify"],
  "瘦身": ["slim"],
  "压力": ["stress"],
  "协同": ["collab"],
  "演示": ["demo"],
  "偶发": ["flaky"],
  "失败": ["failure"],
};
const TOPIC_GENERIC_EN = new Set(["a", "an", "automatic", "bus", "bus_list_tasks", "file", "html", "js", "json", "md", "mjs", "py", "script", "sh", "task", "test", "the", "txt", "yaml", "yml"]);
const TOPIC_GENERIC_TERMS = new Set(["agent", "alert", "asof", "check", "console", "count", "dupcheck", "duplicate", "fleet", "frontend", "member", "overview", "precheck", "send", "summary", "topic", "ui", "usage", "台账", "告警", "夹具", "总览", "成员", "控制台", "摘要", "查重", "用量", "界面", "覆盖", "计数", "返工", "预检"]);
const TOPIC_STOPWORDS = new Set(["一", "上", "下", "与", "个", "了", "任务", "传", "修", "做", "其余", "写", "加", "去", "发", "号", "和", "在", "地", "帮", "得", "或", "把", "改", "新", "是", "有", "来", "查", "次", "测试", "版", "的", "着", "第", "算", "给", "脚本", "自动", "补", "被", "要", "请", "读", "跑", "过"]);
const TOPIC_CJK_RE = /[\u4e00-\u9fff]+/g;
const TOPIC_ASCII_RE = /[A-Za-z0-9]+/g;
const TOPIC_VERSION_RE = /^v\d+$/;
const TOPIC_RECENT_DAYS = 30;
const TOPIC_CHECK_MAX_HITS = 10;
const TOPIC_CHECK_TITLE_MAX_LEN = 500;
function topicSegmentCjk(run) {
  const vocab = new Set(Object.keys(TOPIC_SYNONYMS));
  const words = [];
  let i = 0;
  while (i < run.length) {
    let matched = null;
    for (const n of [4, 3, 2]) {
      if (i + n <= run.length && vocab.has(run.slice(i, i + n))) { matched = run.slice(i, i + n); break; }
    }
    if (matched) { words.push(matched); i += matched.length; continue; }
    if (TOPIC_STOPWORDS.has(run.slice(i, i + 2))) { i += 2; continue; }
    if (TOPIC_STOPWORDS.has(run[i])) { i += 1; continue; }
    let j = i;
    while (j < run.length) {
      if ([4, 3, 2].some((n) => j + n <= run.length && vocab.has(run.slice(j, j + n)))) break;
      if (TOPIC_STOPWORDS.has(run.slice(j, j + 2)) || TOPIC_STOPWORDS.has(run[j])) break;
      j += 1;
    }
    if (j - i >= 2) words.push(run.slice(i, j));
    i = j;
  }
  return words;
}
function extractTopicWords(title) {
  const terms = new Set();
  const text = String(title || "").toLowerCase();
  for (const run of text.match(TOPIC_CJK_RE) || []) {
    for (const word of topicSegmentCjk(run)) {
      if (TOPIC_STOPWORDS.has(word)) continue;
      terms.add(word);
      for (const s of TOPIC_SYNONYMS[word] || []) terms.add(s);
    }
  }
  for (const token of text.match(TOPIC_ASCII_RE) || []) {
    if (token.length < 2 || /^\d+$/.test(token)) continue;
    if (TOPIC_GENERIC_EN.has(token)) continue;
    if (TOPIC_VERSION_RE.test(token)) continue;
    terms.add(token);
  }
  return terms;
}
function filenameTokens(p) {
  let name = String(p || "").split("/").pop();
  if (name.endsWith(".b64")) name = name.slice(0, -4);
  const tokens = new Set();
  for (const token of name.toLowerCase().split(/[^A-Za-z0-9]+/)) {
    if (token.length < 2 || TOPIC_GENERIC_EN.has(token)) continue;
    tokens.add(token);
  }
  return tokens;
}
function topicMatchIsHit(matched) {
  return matched.some((t) => !TOPIC_GENERIC_TERMS.has(t));
}
function topicRepoCandidates(topicTerms, sharedNames) {
  const candidates = [];
  if (!topicTerms.size) return candidates;
  for (const p of [...sharedNames].sort()) {
    const ft = filenameTokens(p);
    const matched = [...topicTerms].filter((t) => ft.has(t)).sort();
    if (matched.length) candidates.push({ path: p, where: "\u5171\u4eab\u533a", matched });
  }
  return candidates;
}
function checkTopicRepo(topicTerms, sharedNames) {
  return topicRepoCandidates(topicTerms, sharedNames).filter((c) => topicMatchIsHit(c.matched));
}
function checkTopicRepoGenericOnly(topicTerms, sharedNames) {
  return topicRepoCandidates(topicTerms, sharedNames).filter((c) => !topicMatchIsHit(c.matched));
}
function topicTaskCandidates(topicTerms, tasks) {
  const candidates = [];
  if (!topicTerms.size) return candidates;
  for (const t of tasks || []) {
    const other = extractTopicWords((t && t.title) || "");
    const matched = [...topicTerms].filter((w) => other.has(w)).sort();
    if (matched.length) candidates.push({ id: t.id, title: (t && t.title) || "", matched });
  }
  return candidates;
}
function checkTopicTasks(topicTerms, tasks) {
  return topicTaskCandidates(topicTerms, tasks).filter((c) => topicMatchIsHit(c.matched));
}
function checkTopicTasksGenericOnly(topicTerms, tasks) {
  return topicTaskCandidates(topicTerms, tasks).filter((c) => !topicMatchIsHit(c.matched));
}
function listRecentTasks(allTasks, days, now) {
  const cutoff = (now ? new Date(now) : new Date()).getTime()
    - (days || TOPIC_RECENT_DAYS) * 24 * 60 * 60 * 1000;
  const recent = [];
  for (const t of allTasks || []) {
    if (t && t.status === "cancelled") continue;
    const created = Date.parse(String((t && t.createdAt) || ""));
    if (Number.isNaN(created)) continue;
    if (created >= cutoff) recent.push({ id: t.id, title: (t && t.title) || "", createdAt: t.createdAt });
  }
  return recent;
}
function summarizeTopicHits(repoHits, taskHits, repoGeneric, taskGeneric) {
  const examples = [
    ...repoGeneric.slice(0, 3).map((c) => ({ type: "repo", path: c.path, where: c.where, matched: c.matched })),
    ...taskGeneric.slice(0, 2).map((c) => ({ type: "task", id: c.id, title: c.title, matched: c.matched })),
  ];
  return {
    topic_hits: [
      ...repoHits.map((c) => ({ type: "repo", path: c.path, where: c.where, matched: c.matched })),
      ...taskHits.map((c) => ({ type: "task", id: c.id, title: c.title, matched: c.matched })),
    ],
    generic_only: { repo_count: repoGeneric.length, task_count: taskGeneric.length, examples },
  };
}
function runTopicCheck(title, sharedNames, recentTasks) {
  const topicTerms = extractTopicWords(title);
  const repoCands = topicRepoCandidates(topicTerms, sharedNames || []);
  const taskCands = topicTaskCandidates(topicTerms, recentTasks || []);
  return {
    title,
    topic_terms: [...topicTerms].sort(),
    repo_hits: repoCands.filter((c) => topicMatchIsHit(c.matched)),
    repo_generic: repoCands.filter((c) => !topicMatchIsHit(c.matched)),
    task_hits: taskCands.filter((c) => topicMatchIsHit(c.matched)),
    task_generic: taskCands.filter((c) => !topicMatchIsHit(c.matched)),
  };
}
function buildTopicCheck(title, sharedNames, recentTasks) {
  const r = runTopicCheck(title, sharedNames, recentTasks);
  const blocked = r.repo_hits.length > 0 || r.task_hits.length > 0;
  const summary = summarizeTopicHits(r.repo_hits, r.task_hits, r.repo_generic, r.task_generic);
  return {
    decision: blocked ? "block" : "allow",
    title: r.title,
    topic_terms: r.topic_terms,
    repo_hits: summary.topic_hits.filter((h) => h.type === "repo").slice(0, TOPIC_CHECK_MAX_HITS),
    repo_total: r.repo_hits.length,
    task_hits: summary.topic_hits.filter((h) => h.type === "task").slice(0, TOPIC_CHECK_MAX_HITS),
    task_total: r.task_hits.length,
    generic_only: summary.generic_only,
  };
}
async function buildTopicCheckLive(title) {
  let tasks = null;
  try {
    // bus_list_tasks 实测常近 10 秒（见文件头 #484），用 30 秒超时；失败返回 null，调用方回 502。
    const res = await busCall("bus_list_tasks", { agent: CONSOLE_AGENT }, 30000);
    tasks = Array.isArray(res && res.tasks) ? res.tasks : null;
  } catch {
    return null;
  }
  if (!tasks) return null;
  const files = wsWalk("") || [];
  return buildTopicCheck(title, files.map((f) => f.path), listRecentTasks(tasks));
}
// 任务上是否已有相同改派留言：按留言首行判定（与 hasReviewVerdict 同口径）。
// 改派留言首行是「改派：<原因>，自动改派给 <目标>」，原因与目标在同一任务
// 同一条件多轮触发时稳定不变；第二行是系统时间戳，每轮不同，不参与判定。
function hasReassignComment(task, comment) {
  const first = String(comment || "").split("\n")[0].trim();
  if (!first) return false;
  const comments = (task && task.comments) || [];
  return comments.some((c) => {
    const body = typeof c.body === "string" ? c.body : "";
    return body.split("\n")[0].trim() === first;
  });
}
// 建任务读回：找同标题同正文、不是原任务、未取消/未完成的新任务；多个命中
// 时取 id 最大的（最近一次建的）。原任务本身同标题同正文，必须用 id 排除。
function findReassignCreatedTask(tasks, origId, title, body) {
  const matches = (tasks || []).filter((x) =>
    x && Number(x.id) !== Number(origId)
    && x.title === title && (x.body || "") === (body || "")
    && x.status !== "cancelled" && x.status !== "done");
  if (!matches.length) return null;
  matches.sort((a, b) => Number(b.id) - Number(a.id));
  return matches[0];
}
// 自动改派真失败记 history：每步真失败记一条 outcome=failed（带 step 与
// error），调用方同时把 changed 置 true 才会持久化。失败不取消原任务
// （取消步之前失败时原任务本来就没动；建任务步失败时原任务已被取消，
// 记 step=create 供事后追查）。
function pushAutoReassignFailed(state, entry) {
  state.history.push({ at: entry.at, taskId: entry.taskId, from: entry.from || null,
    to: entry.to || null, newTaskId: null, reason: entry.reason,
    condition: entry.condition, outcome: "failed", step: entry.step,
    error: entry.error || "", count: 1 });
}
// 任务模板：GET/POST/DELETE /api/templates 与 POST /api/templates/:id/dispatch（任务 #240）。
// 模板只存控制台目录 templates.json（数组：id、name、title、body、createdAt）；
// name 唯一；派发经现有 busCall 调 bus_create_task 建任务，title/body 取模板原文，
// 派发失败（中转返回错误）不写本地、不改模板。
// 任务 #322：模板加可选 position 字段（职位绑定）：建模板时可带，空或缺失为
// 不绑定（存 null），超 20 字符回 400；GET 返回时带上，未绑定为 null；
// PATCH /api/templates/:id 改模板，不带 position 时保持原值，带空串则清除。
// 任务 #291：正文可含 {{a}}、{{b}} 等数字占位符，见 templateVars/renderTemplateBody。
function readTemplates() {
  try {
    const v = JSON.parse(fs.readFileSync(TEMPLATES_FILE, "utf8"));
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
function writeTemplates(list) {
  writeJsonAtomic(TEMPLATES_FILE, list);
}
function templateById(list, id) {
  return list.find((t) => t.id === id) || null;
}
// 任务 #322：模板职位绑定——position 为可选字符串；空串/空白/ null 为不绑定
// （归一为 null）；超 20 字符或非字符串无效。undefined 表示“未提供”，由
// 调用方决定保持原值，本函数不处理该情况。
const TEMPLATE_POSITION_MAX = 20;
function templatePositionNorm(v) {
  if (v === null) return { ok: true, position: null };
  if (typeof v !== "string") return { ok: false, error: "position must be a string" };
  const t = v.trim();
  if (t.length > TEMPLATE_POSITION_MAX) return { ok: false, error: "position too long" };
  return { ok: true, position: t === "" ? null : t };
}
// GET 与写回时的统一视图：老模板无 position 字段时返回 null，其余原样。
function templateView(t) {
  return { ...t, position: typeof t.position === "string" ? t.position : null };
}
// 任务模板变量占位符（任务 #291）：占位符形如 {{a}}、{{b}}，名字为
// [A-Za-z_][A-Za-z0-9_]*，花括号内可有空白。取值只接受数字（number，或
// 纯数字字符串如 "5"、"-3"、"2.5"，前后空白允许）；其余一律视为无效。
// renderTemplateBody 返回 { ok: true, body, values }（values 为名字到替换
// 后文本的有序记录）或 { ok: false, missing, invalid }，调用方据此回 400。
const TEMPLATE_VAR_RE = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;
function templateVars(body) {
  const names = [];
  for (const m of String(body).matchAll(TEMPLATE_VAR_RE)) {
    if (!names.includes(m[1])) names.push(m[1]);
  }
  return names;
}
function isTemplateNumber(v) {
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "string" && v.trim() !== "") {
    return /^-?\d+(\.\d+)?$/.test(v.trim());
  }
  return false;
}
function renderTemplateBody(body, vars) {
  const names = templateVars(body);
  if (names.length === 0) return { ok: true, body, values: [] };
  const obj = vars !== null && typeof vars === "object" && !Array.isArray(vars) ? vars : {};
  const missing = names.filter((n) =>
    obj[n] === undefined || obj[n] === null
    || (typeof obj[n] === "string" && obj[n].trim() === ""));
  const invalid = names.filter((n) =>
    !missing.includes(n) && !isTemplateNumber(obj[n]));
  if (missing.length || invalid.length) return { ok: false, missing, invalid };
  const values = names.map((n) => ({
    name: n, text: typeof obj[n] === "number" ? String(obj[n]) : obj[n].trim(),
  }));
  const byName = new Map(values.map((v) => [v.name, v.text]));
  const rendered = String(body).replace(TEMPLATE_VAR_RE, (_m, name) => byName.get(name));
  return { ok: true, body: rendered, values };
}
// 告警历史与静默（任务 #245）：历史与静默只存控制台目录的两个 json 文件，
// 不写中转数据文件。指纹与 alert_push.py 一致：level:kind:agent[:taskId]，
// taskId 从标题里的 #数字取；例外见 alertFingerprint（任务 #425：用量突增
// 指纹另带起止值 level:kind:agent:from-to；任务 #814：用量增速指纹亦带起止值；
// 任务 #479：用量接近告警指纹另带当前 week_pct level:kind:agent:pct；
// 任务 #482：用量到线告警指纹亦然；任务 #640：共享区文件数配额告警指纹
// 另带当前文件数 level:kind:agent:count）。
function alertTaskId(a) {
  const m = String(a.title || "").match(/#(\d+)/);
  return m ? Number(m[1]) : null;
}
function alertFingerprint(a) {
  // 任务 #716：自带 fingerprint 的告警（如扫描命中）直接用它做去重键，
  // 使同一路径不同时间、不同路径的命中各成一条历史记录；其余沿用旧规则。
  if (typeof a.fingerprint === "string" && a.fingerprint) return a.fingerprint;
  const taskId = alertTaskId(a);
  let fp = `${a.level}:${a.kind}:${a.agent ?? ""}${taskId !== null ? ":" + taskId : ""}`;
  // 任务 #425：用量突增指纹带起止值（如 warning:用量突增:worker-01:31-51）。
  // 旧指纹与数值无关，清掉上一跳（10%→31%）后新一跳（31%→51%）指纹相同
  // 也被 visibleAlerts 隐藏、永不复现；带上起止值后新一跳是新指纹，可
  // 重新出现，同一跳指纹不变、不重复推、不重复记历史。其他 kind 不变。
  if (a.kind === "用量突增" && Number.isFinite(a.spikeFrom) && Number.isFinite(a.spikeTo))
    fp += `:${a.spikeFrom}-${a.spikeTo}`;
  // 任务 #814：用量增速指纹带起止值（如 warning:用量增速:worker-02:30-50）。
  // 与 #425 用量突增同款口径：清掉上一跳后新一跳是新指纹、可重新出现，
  // 同一跳指纹不变、不重复推、不重复记历史。其他 kind 不变。
  if (a.kind === "用量增速" && Number.isFinite(a.spikeFrom) && Number.isFinite(a.spikeTo))
    fp += `:${a.spikeFrom}-${a.spikeTo}`;
  // 任务 #479：用量接近告警指纹带当前 week_pct（如 warning:usage-near:worker-02:71）。
  // 旧指纹不带数值，总管手动清掉 71% 那条后成员用量再涨（如 75%）指纹相同，
  // 也被 visibleAlerts 隐藏、永不复现；带上数值后用量变化是新指纹，可
  // 重新出现，同一数值指纹不变、不重复推、不重复记历史。其他 kind 不变。
  if (a.kind === "usage-near" && Number.isFinite(a.weekPct))
    fp += `:${a.weekPct}`;
  // 任务 #482：用量到线告警指纹带当前 week_pct（如 critical:usage-line:worker-02:80）。
  // 旧指纹不带数值，总管手动清掉 80% 那条后成员用量再涨（如 85%）指纹相同，
  // 也被 visibleAlerts 隐藏、永不复现；带上数值后用量变化是新指纹，可
  // 重新出现，同一数值指纹不变、不重复推、不重复记历史。其他 kind 不变。
  if (a.kind === "usage-line" && Number.isFinite(a.weekPct))
    fp += `:${a.weekPct}`;
  // 任务 #834：用量预测触线告警指纹带预测值（如 critical:usage-forecast:worker-02:96.2）。
  // 沿 #425/#479/#482 用量突增/接近/到线带值口径：清掉后预测值变化是新指纹、
  // 可重新出现；同一预测值指纹不变，不重复推、不重复记历史。
  if (a.kind === "usage-forecast" && Number.isFinite(a.forecastPct))
    fp += `:${a.forecastPct}`;
  // 任务 #640：共享区文件数配额告警指纹带当前文件数
  // （如 critical:workspace-quota:console:1900）。旧做法（不带数值）下，
  // 总管手动清掉 1900 个文件那条后文件数再涨（如 1950）指纹相同，也被
  // visibleAlerts 隐藏、永不复现；带上计数后文件数变化是新指纹，可重新
  // 出现，同一计数指纹不变、不重复推、不重复记历史。其他 kind 不变。
  if (a.kind === "workspace-quota" && Number.isFinite(a.fileCount))
    fp += `:${a.fileCount}`;
  return fp;
}
function readAlertsHistory() {
  try {
    const v = JSON.parse(fs.readFileSync(ALERTS_HISTORY_FILE, "utf8"));
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
function writeAlertsHistory(list) {
  writeJsonAtomic(ALERTS_HISTORY_FILE, list);
}
function readSilences() {
  try {
    const v = JSON.parse(fs.readFileSync(ALERTS_SILENCE_FILE, "utf8"));
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
function writeSilences(list) {
  writeJsonAtomic(ALERTS_SILENCE_FILE, list);
}
// 任务 #406：手动清除记录的读写（文件不存在或内容无效时视为空数组）。
function readClears() {
  try {
    const v = JSON.parse(fs.readFileSync(ALERTS_CLEARED_FILE, "utf8"));
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
function writeClears(list) {
  writeJsonAtomic(ALERTS_CLEARED_FILE, list);
}
// 任务 #406：手动清除一台当前告警。标识沿用现有指纹
// level:kind:agent[:taskId]（与历史、alert_push 去重同一规则；
// /api/alerts 返回的每条告警自带 fingerprint 字段，界面直接用它）。
// 返回 {ok:true, cleared}；不存在回 {ok:false, status:404}；
// 已清除过回 {ok:true, alreadyCleared:true}（幂等，不重复记审计）。
// 清除后：历史记录记 clearedAt + clearedHow "manual" + clearedBy；
// 审计记一条 alert.clear（actor 取 by、缺失时默认“总管”）。
// 重新出现语义：清除记录只在触发条件持续存在期间抑制该告警；
// 条件消失后清除记录失效，若之后再次触发则作为新告警重新出现
// （见 visibleAlerts 的过期清理）。任务 #425：用量突增指纹带起止值，
// 新一跳（31%→51%）与已清除的上一跳（10%→31%）指纹不同，即使触发
// 条件持续存在，新一跳也不被旧清除记录抑制。任务 #479：用量接近告警
// 指纹带当前 week_pct，清掉 71% 后涨到 75% 是新指纹，不被旧清除记录抑制；
// 同一数值指纹不变，仍被清除记录抑制、不复现。任务 #482：用量到线告警
// 指纹带当前 week_pct，清掉 80% 后涨到 85% 是新指纹，不被旧清除记录抑制；
// 同一数值指纹不变，仍被清除记录抑制、不复现。
function clearAlert(fingerprint, by) {
  const fp = typeof fingerprint === "string" ? fingerprint.trim() : "";
  if (!fp) return { ok: false, status: 400, error: "need fingerprint" };
  const actor = typeof by === "string" && by.trim() ? by.trim().slice(0, 20) : "总管";
  const now = new Date().toISOString();
  const found = computeAlerts().alerts.find((a) => alertFingerprint(a) === fp);
  if (!found) return { ok: false, status: 404, error: "no alert" };
  const clears = readClears();
  const prev = clears.find((c) => c.fingerprint === fp);
  if (prev) return { ok: true, alreadyCleared: true, cleared: prev };
  const record = { fingerprint: fp, level: found.level, kind: found.kind,
    agent: found.agent ?? null, taskId: alertTaskId(found),
    title: found.title || "", clearedAt: now, clearedBy: actor, clearedHow: "manual" };
  clears.push(record);
  writeClears(clears);
  const history = readAlertsHistory();
  const rec = history.find((h) => h.fingerprint === fp);
  if (rec) {
    rec.clearedAt = now;
    rec.clearedHow = "manual";
    rec.clearedBy = actor;
  } else {
    history.push({ fingerprint: fp, level: found.level, kind: found.kind,
      agent: found.agent ?? null, taskId: alertTaskId(found),
      firstSeen: found.at || now, lastSeen: now, clearedAt: now,
      clearedHow: "manual", clearedBy: actor, count: 1 });
  }
  writeAlertsHistory(history);
  appendAudit("alert.clear", `alert:${fp}`,
    `手动清除：${found.title || fp}（${found.level} ${found.kind} ${found.agent ?? ""}）`, actor);
  return { ok: true, cleared: record };
}
// 任务 #406：从当前告警集里去掉已手动清除的条目。清除记录的过期清理：
// 指纹已不在当前告警集里（触发条件已消失）时删掉该条清除记录——
// 条件消失后记录失效，若之后再次触发则作为新告警重新出现；
// 条件持续存在时记录保留，告警不重新出现。只在有过期记录时写文件。
function visibleAlerts(alerts) {
  const list = Array.isArray(alerts) ? alerts : [];
  const clears = readClears();
  if (!clears.length) return list;
  const current = new Set(list.map((a) => alertFingerprint(a)));
  const live = clears.filter((c) => current.has(c.fingerprint));
  if (live.length !== clears.length) writeClears(live);
  const hidden = new Set(live.map((c) => c.fingerprint));
  return list.filter((a) => !hidden.has(alertFingerprint(a)));
}
// 操作审计日志（任务 #251）：只存控制台目录 audit.json（数组，
// 每条 {at, actor, action, target, detail}）；文件不存在或内容无效时视为空数组。
// 模板派发、评审过审/驳回、静默建/删、任务改派成功后各记一条；失败操作不记。
// 改派的审计 action 为 task.reassigned（template.dispatch 之外的第四类）。
// actor 取调用方 by，缺失或空白时默认“总管”。
function readAudit() {
  try {
    const v = JSON.parse(fs.readFileSync(AUDIT_FILE, "utf8"));
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
function writeAudit(list) {
  writeJsonAtomic(AUDIT_FILE, list);
}
function auditActor(input) {
  return input && typeof input.by === "string" && input.by.trim()
    ? input.by.trim().slice(0, 20) : "总管";
}
function appendAudit(action, target, detail, actor) {
  try {
    const list = readAudit();
    list.push({ at: new Date().toISOString(), actor: actor || "总管",
      action, target, detail: detail || "" });
    writeAudit(list);
  } catch (e) {
    // 审计写失败只记日志，不影响本次已成功的操作本身。
    console.error("audit write failed:", e.message);
  }
}
// 任务 #716：读 fleet-ws 的密钥扫描命中记录；文件缺失/损坏时视为空，不报错。
function readScanHits() {
  try {
    const v = JSON.parse(fs.readFileSync(SCAN_HITS_FILE, "utf8"));
    return Array.isArray(v)
      ? v.filter((h) => h && typeof h.path === "string" && Array.isArray(h.features))
      : [];
  } catch { return []; }
}
// 任务 #785：读 fleet-ws 的回收站清理记录；文件缺失、为空或某行格式不对
// 时跳过该行，不报错、不影响审计其余部分。只认 fleet-ws #774 写的那种行。
function readTrashCleanup() {
  try {
    const text = fs.readFileSync(TRASH_CLEANUP_LOG, "utf8");
    const out = [];
    const re = /^(\S+) removed path=(\S+) trash=(\S+) deletedAt=(\S+) size=(\d+) sha256=([0-9a-f]+)\s*$/;
    for (const line of text.split("\n")) {
      if (!line) continue;
      const m = re.exec(line);
      if (!m) continue;
      out.push({ at: m[1], path: m[2], trash: m[3], deletedAt: m[4],
        size: Number(m[5]), sha256: m[6] });
    }
    return out;
  } catch { return []; }
}
function listAudit(limit) {
  // 任务 #1184：审计默认每页口径 50 条（原缺省 100 全量渲染撑高页面）；
  // 显式 limit 仍认，上限 500 防一次拉爆；非法/非正回落 50。
  const n = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 500) : 50;
  // 任务 #716：审计除 audit.json 外，并入扫描命中（action scan.secret-hit，
  // actor fleet-ws）；按时间倒序，取前 n 条。
  const merged = readAudit().map((e) => ({ ...e }));
  for (const h of readScanHits()) {
    merged.push({ at: h.at, actor: "fleet-ws", action: "scan.secret-hit",
      target: h.path,
      detail: `命中特征：${h.features.join("、")}；文件 ${typeof h.size === "number" ? h.size : "未知"} 字节` });
  }
  // 任务 #785：审计并入回收站清理记录（action ws.trash-cleanup，
  // actor fleet-ws）；每清理一条记一条，按时间倒序，取前 n 条。
  for (const c of readTrashCleanup()) {
    merged.push({ at: c.at, actor: "fleet-ws", action: "ws.trash-cleanup",
      target: c.path,
      detail: `清理超 7 天回收站条目；删除于 ${c.deletedAt}，${c.size} 字节，sha256 ${c.sha256}` });
  }
  merged.sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
  return merged.slice(0, n);
}
// 每次算 /api/alerts 时更新历史：仍在报的只更新 lastSeen/count（clearedAt
// 清回 null，复发也按此处理）；本轮已消失的写 clearedAt 并保留记录。
// 任务 #406：自动消失的记 clearedHow "auto"（手动清除的由 clearAlert 记 "manual"）。
function updateAlertsHistory(alerts, now) {
  const history = readAlertsHistory();
  const byFp = new Map(history.map((h) => [h.fingerprint, h]));
  const current = new Set();
  for (const a of alerts) {
    const fp = alertFingerprint(a);
    current.add(fp);
    const taskId = alertTaskId(a);
    const prev = byFp.get(fp);
    if (prev) {
      prev.lastSeen = now;
      prev.count = (prev.count || 0) + 1;
      prev.clearedAt = null;
      // #1180：历史记录补 title/path——旧记录只有 kind/agent/count，
      // scan.secret-hit 多条同貌无法区分文件；title 只含路径与特征名，
      // 不含密钥值。旧记录下一轮采样即补齐。
      if (a.title) prev.title = a.title;
      if (a.path) prev.path = a.path;
    } else {
      const rec = { fingerprint: fp, level: a.level, kind: a.kind,
        agent: a.agent ?? null, taskId, firstSeen: now, lastSeen: now,
        clearedAt: null, count: 1, title: a.title || null,
        ...(a.path ? { path: a.path } : {}) };
      history.push(rec);
      byFp.set(fp, rec);
    }
  }
  for (const h of history) {
    if (!current.has(h.fingerprint) && !h.clearedAt) {
      h.clearedAt = now;
      // 任务 #406：自动清除也记方式 "auto"（只加元数据，清除逻辑不变），
      // 避免手动清除后重现、再自动消失的记录仍残留上次的 "manual"；
      // 手动清除过的记录若条件消失时仍在抑制中（clearedAt 已有值），
      // 本分支不触发，clearedHow 保持 "manual" 不变。
      h.clearedHow = "auto";
      delete h.clearedBy;
    }
  }
  writeAlertsHistory(history);
  return history;
}
// 成员头像（任务 #310）：只收 png/jpeg/webp/gif（按文件头嗅探，不信扩展名），
// 存控制台目录 avatars/，每成员一份（文件名 = encodeURIComponent(name).<ext>，
// 覆盖时先删该成员旧头像再写新文件）；/api/member 的 avatarUrl 未设为空串。
function avatarType(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "webp";
  if (buf.length >= 6 && (buf.subarray(0, 6).toString("ascii") === "GIF87a" || buf.subarray(0, 6).toString("ascii") === "GIF89a")) return "gif";
  return null;
}
function avatarFileBase(name) {
  return encodeURIComponent(name);
}
function findAvatar(name) {
  try {
    const base = avatarFileBase(name);
    for (const f of fs.readdirSync(AVATARS_DIR)) {
      if (f === base || f.startsWith(base + ".")) {
        const ext = f.slice(base.length + 1);
        const type = Object.keys(AVATAR_EXT).find((t) => AVATAR_EXT[t] === ext);
        if (type) return { file: path.join(AVATARS_DIR, f), name: f, type };
      }
    }
  } catch { /* 目录不存在即无头像 */ }
  return null;
}
function avatarUrlFor(name) {
  return findAvatar(name) ? `/api/avatar?name=${encodeURIComponent(name)}` : "";
}
function saveAvatar(name, buf, type) {
  fs.mkdirSync(AVATARS_DIR, { recursive: true });
  const old = findAvatar(name);
  if (old) { try { fs.unlinkSync(old.file); } catch { /* 旧文件删不掉也不阻塞新写 */ } }
  const file = path.join(AVATARS_DIR, `${avatarFileBase(name)}.${AVATAR_EXT[type]}`);
  fs.writeFileSync(file, buf);
  return file;
}
function listAlertsHistory() {
  return readAlertsHistory().slice()
    .sort((a, b) => String(b.lastSeen).localeCompare(String(a.lastSeen))
      || String(b.firstSeen).localeCompare(String(a.firstSeen)));
}
// 任务 #309：告警历史主动采样：对当前告警集做一次历史采样，沿用
// updateAlertsHistory 与指纹规则（level:kind:agent[:taskId]）：新告警记
// firstSeen、消失的记 clearedAt。无参时算当前告警集（定时器用）；传
// alerts/nowISO 时直接采样给定集合与时刻（单体测试用可控采样）。
// 静默只抑制通知、不影响历史：采样不读静默，静默期内行为不变。
// 失败只记日志、不抛错，不影响本轮自动改派与控制台本身。
function sampleAlertsHistory(alerts, nowISO) {
  try {
    // 任务 #406：采样先去掉已手动清除的条目，否则定时采样会把
    // clearedAt 清回 null、把手动清除又记回“进行中”。
    const list = visibleAlerts(alerts ?? computeAlerts().alerts);
    const now = nowISO ?? new Date(Date.now()).toISOString();
    updateAlertsHistory(list, now);
    return { ok: true, sampled: list.length };
  } catch (e) {
    console.error("alert history sample failed:", e.message);
    return { ok: false, error: e.message };
  }
}
// 任务 #639：告警历史采样的实时版——与 /api/alerts 同一套实时告警集，
// 定时采样不再把过期快照告警记进历史；失败只记日志、不抛错。
async function sampleAlertsHistoryLive(nowISO) {
  try {
    const { alerts } = await computeAlertsLive();
    return sampleAlertsHistory(alerts, nowISO);
  } catch (e) {
    console.error("alert history live sample failed:", e.message);
    return { ok: false, error: e.message };
  }
}
// 任务 #318：在岗统计服务端定时采样：对当前各成员 lastSeen 做一次采样，
// 沿用 appendHeartbeatSamples（与 /api/state 刷新时同一文件同一格式）。
// 无参时读当前中转数据文件（定时器用，归档成员不采样）；传 agents/nowMs
// 时直接采样给定成员与时刻（单体测试用可控采样）。失败只记日志、不抛错，
// 不影响本轮自动改派与控制台本身。
function sampleUptime(agents, nowMs) {
  try {
    const list = agents ?? (readData().agents || []).filter((a) => !isArchived(a));
    const now = nowMs ?? Date.now();
    appendHeartbeatSamples(list, now);
    return { ok: true, sampled: list.length };
  } catch (e) {
    console.error("uptime sample failed:", e.message);
    return { ok: false, error: e.message };
  }
}
function listSilences(nowMs) {
  const live = readSilences().filter((s) => Date.parse(s.until) > nowMs);
  return live;
}
function nonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}
// 任务 #1197 F-08：请求体统一入口。按字节计数限流，超限回 413 并
// 停止接收（响应发完再毁连接，不边毁边处理）；坏 JSON 回 400；
// 处理函数同步抛错或异步拒绝一律捕获记日志回 500，绝不崩进程。
function readJsonBody(req, res, limit, onData) {
  const chunks = [];
  let size = 0;
  let tooLarge = false;
  req.on("data", (c) => {
    if (tooLarge) return;
    size += c.length;
    if (size > limit) {
      tooLarge = true;
      if (!res.headersSent && !res.writableEnded) {
        res.writeHead(413, { "Content-Type": "application/json" });
        res.end('{"error":"body too large"}');
        res.once("finish", () => { try { req.destroy(); } catch { /* 连接已断 */ } });
      } else {
        try { req.destroy(); } catch { /* 连接已断 */ }
      }
      return;
    }
    chunks.push(c);
  });
  req.on("error", (e) => {
    if (!tooLarge) console.error("request body error:", e && e.message ? e.message : e);
  });
  req.on("end", () => {
    if (tooLarge || res.writableEnded) return;
    let input = {};
    try {
      input = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    } catch {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end('{"error":"bad json"}');
    }
    try {
      Promise.resolve(onData(input)).catch((e) => {
        console.error("route async handler error:", e && e.stack ? e.stack : e);
        if (!res.headersSent && !res.writableEnded) {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end('{"error":"internal error"}');
        } else if (!res.writableEnded) {
          res.end();
        }
      });
    } catch (e) {
      console.error("route sync handler error:", e && e.stack ? e.stack : e);
      if (!res.headersSent && !res.writableEnded) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end('{"error":"internal error"}');
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });
}
function reviewOf(reviews, id) {
  const r = reviews[String(id)];
  return r ? r.status : "pending";
}
// 任务关联的产出文件：文件名出现在标题/结果里，或顶层目录名出现在标题/结果里
function taskOutputs(t, allFiles) {
  const hay = ((t.title || "") + " " + (t.result || "")).toLowerCase();
  const out = [];
  for (const f of allFiles) {
    const top = f.path.split("/")[0].toLowerCase();
    if (hay.includes(f.name.toLowerCase()) || (top && hay.includes(top)))
      out.push(f);
    if (out.length >= 10) break;
  }
  return out;
}
// 任务 #664：评审列表读实时数据（buildReview 快照滞后）。#662/#663 完成于
// 13:01/13:05Z、评审记录已进 reviews.json，但 GET /api/review 的 buildReview
// 用 readData() 直接读快照（快照只在压实时重写），counts.approved 仍为旧数，
// 刚完成的任务在下次压实前不进待审列、计数也滞后。修法（只改评审列表
// 相关处）：buildReview 抽成 buildReviewFromData(d)（纯函数，pending/
// decided/counts 形状不变）；同步 buildReview() 保持原行为（读快照）；
// 新增 buildReviewLive()（await readDataLive()，与 /api/state 同一实时
// 分支；实时失败 readDataLive 已回落快照并记可见日志），供 GET /api/review
// 走实时分支。applyReview、自动改派、告警、用量代码不动。
function buildReviewFromData(d) {
  const reviews = readReviews();
  const allFiles = wsWalkCached("") || []; // #1202 F-15
  const done = (d.tasks || []).filter((t) => t.status === "done")
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const item = (t) => {
    const r = reviews[String(t.id)];
    return { id: t.id, title: t.title, assignee: t.assignee, claimedBy: t.claimedBy || null,
      completedAt: t.updatedAt, result: (t.result || "").slice(0, 300),
      status: r ? r.status : "pending", by: r ? r.by : null, at: r ? r.at : null,
      note: r ? r.note : null, verifiedBy: r ? (r.verifiedBy || null) : null,
      evidence: r ? (r.evidence || null) : null, history: r ? (r.history || []) : [],
      outputs: taskOutputs(t, allFiles) };
  };
  const pending = done.filter((t) => reviewOf(reviews, t.id) === "pending").map(item);
  // 任务 #467：待主人决定列与待审列分开——status 为 owner-decision 的任务
  // 只进 ownerDecision，不进 pending 也不进 decided（decided 只留已过审/已驳回）。
  const ownerDecision = done.filter((t) => reviewOf(reviews, t.id) === "owner-decision").map(item);
  // 任务 #663 订正：已取消过审任务也进 decided（outcome approved-cancelled，
  // 与 approved 区分开），按完成时间与 done 的已决任务合排；counts 新增
  // approvedCancelled，approved 计数仍只算 done 任务。
  const cancelledApproved = (d.tasks || []).filter((t) => t.status === "cancelled"
    && reviewOf(reviews, t.id) === "approved-cancelled")
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).map(item);
  const decided = [...done.filter((t) => reviewOf(reviews, t.id) === "approved"
    || reviewOf(reviews, t.id) === "rejected").map(item), ...cancelledApproved]
    .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt)).slice(0, 20);
  return { pending, ownerDecision, decided,
    counts: { pending: pending.length, approved: done.filter((t) => reviewOf(reviews, t.id) === "approved").length,
      rejected: done.filter((t) => reviewOf(reviews, t.id) === "rejected").length,
      approvedCancelled: cancelledApproved.length,
      ownerDecision: ownerDecision.length } };
}
function buildReview() {
  return buildReviewFromData(readData());
}
async function buildReviewLive() {
  return buildReviewFromData(await readDataLive());
}

const PRESENT_MS = 10 * 60 * 1000; // 10 分钟内有心跳/活动算在岗
const ONLINE_MS = 120 * 1000; // 中转 online 字段的 120 秒阈值

function readData() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); }
  catch { return { agents: [], tasks: [], messages: [], events: [], files: {}, seq: 0 }; }
}
// 任务 #554：ghostbus-data.json 解析结果缓存（只供 buildState 经 readDataCached
// 调用；其余路径仍走原 readData，行为不变）。#552 实测：91MB 文件每次请求
// 现读现解析约 1047.7ms（占服务端 1.05 秒的约 95%），stat 校验一次约几十微秒。
// 失效：DATA_FILE 的 mtimeMs 或体积任一变化即重读重解析；读失败回落 readData
// 的缺省空数据，与 v59 一致。统计计数供 tests/test_console_state_slim.mjs 断言。
// 任务 #630：JournalStore 上线后（#627），中转写操作只追加同目录的
// ghostbus-data.json.journal，快照 ghostbus-data.json 的 mtime 与体积冻结，
// 只按快照校验的缓存永不失效，/api/state 的 lastSeen 冻结并误报 member-silent。
// 故缓存键同时计入 journal 文件的 mtimeMs 与体积：journal 增长/出现/消失都
// 使缓存失效；无 journal 文件时 journal 键为 (-1, -1)，行为与原来一致。
// 只动缓存失效判断，不改其它逻辑（仍只读快照文件本身，不读 journal 内容）。
const _dataCache = { mtimeMs: -1, size: -1, journalMtimeMs: -1, journalSize: -1, data: null };
// 任务 #630：journal 文件（DATA_FILE + ".journal"）的 stat；不存在时返回 (-1, -1)，
// 使无 journal 的部署与原来逐字节等价。
function journalStat() {
  try { const j = fs.statSync(DATA_FILE + ".journal"); return { mtimeMs: j.mtimeMs, size: j.size }; }
  catch { return { mtimeMs: -1, size: -1 }; }
}
const _slimStats = { dataReads: 0, dataCacheHits: 0, reviewsReads: 0 };
function readDataCached() {
  let st = null;
  try { st = fs.statSync(DATA_FILE); } catch { return readData(); }
  const jst = journalStat(); // 任务 #630：journal 增长也要使缓存失效
  if (_dataCache.data !== null && st.mtimeMs === _dataCache.mtimeMs && st.size === _dataCache.size
      && jst.mtimeMs === _dataCache.journalMtimeMs && jst.size === _dataCache.journalSize) {
    _slimStats.dataCacheHits += 1;
    return _dataCache.data;
  }
  const d = readData();
  _slimStats.dataReads += 1;
  _dataCache.mtimeMs = st.mtimeMs; _dataCache.size = st.size;
  _dataCache.journalMtimeMs = jst.mtimeMs; _dataCache.journalSize = jst.size; _dataCache.data = d;
  return d;
}
// 任务 #634：但 #630 只会让控制台重读同一份旧快照，读到的数据不变，
// 解不了生产缺陷——见 task-634/ANALYSIS.md。真正的实时数据要走下面的
// readDataLive / buildStateLive（异步，busCall 调本地中转），readDataCached
// 本身仍保持同步，只供 /api/files 与旧测试使用。
// readDataCached 是同步函数，而 busCall 是异步的，所以实时分支不能塞进
// readDataCached；改为下面这组异步函数，/api/state 经 buildStateLive 走实时分支，
// 其余路径仍走同步快照。
// 任务 #639：POST /api/review 的任务状态核对、GET /api/task、/api/alerts
// 的任务/成员状态核对三处也改走同一 readDataLive 实时分支（见 applyReview、
// taskTimelineLive、computeAlertsLive/buildAlertsLive）；其余路径仍走同步快照。
// 任务 #647：自动改派定时器 runAutoReassign 也改走同一 readDataLive
// 实时分支（见 readDataForAutoReassign）；问询关卡与 onDutyWorkers
// 用同一份实时数据 d，不再各自读快照。
// journalIsNewer：journal 文件存在且 mtimeMs 晚于快照文件 mtimeMs。
// 无 journal 文件、或 journal 不比快照新（压实后快照已赶上）时，行为与原来一致，不调中转。
function journalIsNewer() {
  try {
    const snap = fs.statSync(DATA_FILE);
    const j = fs.statSync(DATA_FILE + ".journal");
    return j.mtimeMs > snap.mtimeMs;
  } catch { return false; }
}
// 任务 #634：实时覆盖结果的缓存，按 headSeq 键控（外加 journal stat）。
// 同一 headSeq 且 journal 未变时，连续 /api/state 不重复调中转；
// headSeq 变了（中转有新事件）或 journal 变了才重新拉取。
const _liveCache = { headSeq: -1, journalMtimeMs: -1, journalSize: -1, data: null };
function clearLiveCache() {
  _liveCache.headSeq = -1; _liveCache.journalMtimeMs = -1; _liveCache.journalSize = -1; _liveCache.data = null;
}
// 任务 #675：实时收件箱改读 journal 合并，不再调 bus_inbox。
// 背景：readDataLive 每 4 分钟调 bus_inbox（agent chovy），因 console 号
// 令牌调不动 chovy 的收件箱必定抛 AGENT_AUTH，messages 只能回落快照
// base.messages；快照只在压实才重写，安静期可滞后数小时。journal 文件
// （DATA_FILE + ".journal"，与 journalIsNewer 同一文件、控制台同机可读）
// 里有 messages.add 全文记录。修法：直接读 journal，把 messages.add 按
// id 去重合并进 base.messages。journal 缺失/读失败/任一行解析失败时
// 返回 null，调用方回落快照 messages 并记一条可见日志；其余三路
// （agents/tasks/sync）与回落口径不变。绝不把 chovy 的令牌给 console，
// 也不改 bus_inbox 的 agent——bus_inbox 不再被 readDataLive 调用。
// journal 是 NDJSON 增量记录（见 #627 core.mjs JournalStore）：首行可能
// 是 {v:1, base} 头；每条记录 {v:1, gen, a:{messages:{add:[...]}}}。
// 只取 messages.add；patch/del/set 不参与合并（新增消息只走 add）。
function readJournalMessages() {
  let text;
  try { text = fs.readFileSync(DATA_FILE + ".journal", "utf8"); }
  catch { return null; }
  const adds = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let rec;
    try { rec = JSON.parse(line); } catch { return null; }
    if (!rec || typeof rec !== "object") return null;
    if (rec.gen === undefined && rec.base !== undefined) continue; // journal 头
    const add = rec.a && rec.a.messages && rec.a.messages.add;
    if (add === undefined) continue;
    if (!Array.isArray(add)) return null;
    for (const m of add) if (m && typeof m === "object") adds.push(m);
  }
  return adds;
}
function msgTime(m) {
  const t = Date.parse(m && m.createdAt ? m.createdAt : 0);
  return Number.isFinite(t) ? t : 0;
}
function mergeJournalMessages(baseMessages, journalAdds) {
  const byId = new Map();
  const noId = [];
  const put = (m) => {
    if (!m || typeof m !== "object") return;
    const id = m.id;
    if (id === undefined || id === null) { noId.push(m); return; }
    byId.set(String(id), m); // journal 版后到，覆盖快照版同 id
  };
  for (const m of Array.isArray(baseMessages) ? baseMessages : []) put(m);
  for (const m of journalAdds) put(m);
  const merged = [...byId.values(), ...noId];
  merged.sort((a, b) => {
    const t = msgTime(a) - msgTime(b);
    if (t !== 0) return t;
    const ia = typeof a.id === "number" ? a.id : String(a.id ?? "");
    const ib = typeof b.id === "number" ? b.id : String(b.id ?? "");
    return ia < ib ? -1 : ia > ib ? 1 : 0;
  });
  return merged.slice(-50); // 与 bus_inbox 缺省 limit 50 一致，取最新 50 条
}
// 任务 #635（#634 返工）：四个实时调用改为各自独立失败。#634 把四个调用包在
// 一个 Promise.all 里，任一失败整体回落快照；但生产上 bus_inbox（agent chovy）
// 用 console 号令牌必定抛 AGENT_AUTH（core _inbox 812 行调 _requireAgent，
// 令牌须与被读 agent 匹配），等于每次都回落快照、lastSeen 照样冻结。
// 新策略：agents / tasks / sync 三者仍是必需的——三者任一失败或形状不对，
// 整体回落快照。任务 #675 起 bus_inbox 不再调用（其单独失败回落 messages
// 的旧口径随之作废），messages 改读 journal 合并，见下。
// 绝不把 chovy 的令牌给 console，也绝不把 bus_inbox 的 agent 改成 console
//（v67 第 50 行注释：初版用 console 号 bus_inbox 曾把 /api/state 的全量收件箱改坏过）。
// 任务 #675：bus_inbox 一路彻底拿掉，messages 改读 journal 合并（见上
// readJournalMessages / mergeJournalMessages）；其余三路与回落口径不变。
async function readDataLive() {
  const base = readDataCached();
  if (!journalIsNewer()) return base;
  const jst = journalStat();
  if (_liveCache.data !== null && _liveCache.journalMtimeMs === jst.mtimeMs
      && _liveCache.journalSize === jst.size) {
    return _liveCache.data; // headSeq 键控：journal 未变即 headSeq 未变，不重复调中转
  }
  // 任务 #635：实时调用改为各自独立失败（Promise.allSettled）。
  // agents / tasks / sync 三者仍是必需的——三者任一失败或形状不对，
  // 整体回落快照。任务 #675：bus_inbox 不再调用（生产上它用 console 号
  // 令牌必定抛 AGENT_AUTH，见上），messages 改读 journal 合并。
  try {
    const [agentsR, tasksR, syncR, filesR] = await Promise.allSettled([
      busCall("bus_agents", { agent: CONSOLE_AGENT }),
      busCall("bus_list_tasks", { agent: CONSOLE_AGENT }),
      // 首页只取 headSeq（seq 字段）与自 base.seq 起的 25 条缺口事件；
      // 任务 #819：随后按 headSeq 锚定向前分页取满问询窗口（见下）。
      busCall("bus_sync", { agent: CONSOLE_AGENT,
        sinceSeq: typeof base.seq === "number" ? base.seq : 0, limit: 25 }),
      // 任务 #1192：实时文件表一路（非必需，失败只回落快照 files，
      // 见下 liveFiles 转换）；与 agents/tasks/sync 同批并行，不串行等待。
      busCall("workspace_list_files", { agent: CONSOLE_AGENT }),
    ]);
    const agentsOk = agentsR.status === "fulfilled" && agentsR.value && Array.isArray(agentsR.value.agents);
    const tasksOk = tasksR.status === "fulfilled" && tasksR.value && Array.isArray(tasksR.value.tasks);
    const syncOk = syncR.status === "fulfilled" && syncR.value && typeof syncR.value.headSeq === "number";
    if (!agentsOk || !tasksOk || !syncOk) {
      const bad = [];
      if (!agentsOk) bad.push("bus_agents");
      if (!tasksOk) bad.push("bus_list_tasks");
      if (!syncOk) bad.push("bus_sync");
      console.error("console live read failed (" + bad.join(", ") + "), falling back to snapshot");
      return base;
    }
    const tasksRes = tasksR.value;
    // 任务数核对：bus_list_tasks 无分页参数，一次调用即返回全量任务；
    // 2026-12-08 03:05Z 实测一次调用返回全部 634 个任务（任务书写作时为 633 个，
    // 差额即新任务 #634 本身）。若工具将来返回 total 字段，再与长度核对。
    if (typeof tasksRes.total === "number" && tasksRes.total !== tasksRes.tasks.length) {
      console.error("console live read failed (live tasks incomplete), falling back to snapshot");
      return base;
    }
    // 任务 #675：messages 改读 journal 合并（不再调 bus_inbox）。
    // journal 缺失/解析失败时只 messages 回落快照并记一条可见日志，
    // agents / tasks / seq 仍用实时数据；合并走现有 _liveCache，journal
    // mtime/size 未变时本函数开头即命中缓存，不重复解析。
    const journalAdds = readJournalMessages();
    const messages = journalAdds === null
      ? base.messages : mergeJournalMessages(base.messages, journalAdds);
    if (journalAdds === null) {
      console.error("console live inbox journal failed, messages fall back to snapshot");
    }
    // 任务 #1192：实时文件表覆盖快照 files。workspace_list_files 返回
    // {files:[{path,bytes,sha256,updatedBy,updatedAt}]}；成功且形状正确
    // （files 为数组、每项为带字符串 path 的对象）时转成 d.files 同形状
    // 对象（键为 path，值含 bytes/updatedBy/updatedAt）覆盖 live.files，
    // 使 computeAlerts 的 quota 计数与 relayFiles 摘要都用实时数。
    // 该路失败或形状不对时只回落快照 files 并记一条可见日志，不整体
    // 回落、不抛错（与 messages journal 回落同口径）；agents/tasks/sync
    // 三路必需口径不变。结果随 live 进 _liveCache，journal 未变不重复调。
    let liveFiles = base.files;
    const filesOk = filesR.status === "fulfilled" && filesR.value
      && Array.isArray(filesR.value.files)
      && filesR.value.files.every((f) => f && typeof f === "object"
        && typeof f.path === "string" && f.path.length > 0);
    if (filesOk) {
      liveFiles = {};
      for (const f of filesR.value.files) {
        liveFiles[f.path] = { bytes: f.bytes ?? null,
          updatedBy: f.updatedBy ?? null, updatedAt: f.updatedAt ?? null };
      }
    } else {
      console.error("console live workspace_list_files failed, files fall back to snapshot");
    }
    // 任务 #661：bus_sync 返回的 events 是快照 seq 之后的缺口事件（自 base.seq 起，
    // 限 25 条），此前被丢弃，只取 headSeq。快照事件滞后时，#599 问询关卡与本次预取消
    // 核查都会漏看刚发生的 file.put/message.send——#656 很可能就是这么漏的。#661 把
    // 缺口事件按 seq 去重合并进 live.events（快照事件在前、按 seq 排序）。
    // 任务 #819：25 条窗口不够——快照滞后超 25 条时问询后 10 分钟内的成员回复仍进
    // 不了 live.events（#808 实测）。现把事件窗口改以 headSeq 锚定：缺口在上限内时
    // 自 base.seq 向前分页取满到 headSeq；缺口超上限时直接取 headSeq 前最近
    // INQUIRY_EVENT_MAX 条。分页失败只记日志、用已取到的事件继续（仍比旧 25 条
    // 窗口新），不整体回落快照。relayFiles 的 files 自 #1192 起用实时
    // 文件表（见上 liveFiles），workspace 字段仍用快照。
    let syncEvents = (syncR.value && Array.isArray(syncR.value.events))
      ? syncR.value.events : [];
    const headSeq = syncR.value.headSeq;
    const snapSeq = typeof base.seq === "number" ? base.seq : 0;
    if (headSeq - snapSeq > INQUIRY_EVENT_MAX) {
      // 缺口超上限：直接锚定 headSeq 取最近 N 条（旧行为只取头 25 条，会丢尾部）。
      try {
        const tail = await busCall("bus_sync", { agent: CONSOLE_AGENT,
          sinceSeq: headSeq - INQUIRY_EVENT_MAX, limit: INQUIRY_EVENT_MAX });
        if (tail && Array.isArray(tail.events)) syncEvents = tail.events;
      } catch (e) {
        console.error("console live read event window tail fetch failed, keeping first page:", e.message);
      }
    } else {
      // 缺口在上限内：向前分页取满到 headSeq。
      let lastSeq = syncEvents.length ? syncEvents[syncEvents.length - 1].seq : snapSeq;
      let truncated = syncR.value.truncated === true;
      let pages = 0;
      while (truncated && lastSeq < headSeq && syncEvents.length < INQUIRY_EVENT_MAX
          && pages < INQUIRY_EVENT_PAGES) {
        pages += 1;
        try {
          const page = await busCall("bus_sync", { agent: CONSOLE_AGENT,
            sinceSeq: lastSeq, limit: INQUIRY_EVENT_PAGE });
          const evs = (page && Array.isArray(page.events)) ? page.events : [];
          if (evs.length === 0) break;
          syncEvents = syncEvents.concat(evs);
          lastSeq = evs[evs.length - 1].seq;
          truncated = page.truncated === true;
        } catch (e) {
          console.error("console live read event window page fetch failed, keeping fetched events:", e.message);
          break;
        }
      }
    }
    const seenSeq = new Set();
    const mergedEvents = [];
    for (const e of [...(base.events || []), ...syncEvents]) {
      if (!e || typeof e !== "object") continue;
      const seq = typeof e.seq === "number" ? e.seq : null;
      if (seq !== null) {
        if (seenSeq.has(seq)) continue;
        seenSeq.add(seq);
      }
      mergedEvents.push(e);
    }
    mergedEvents.sort((a, b) => (typeof a.seq === "number" && typeof b.seq === "number")
      ? a.seq - b.seq : Date.parse(a.at || 0) - Date.parse(b.at || 0));
    const live = { ...base, agents: agentsR.value.agents, tasks: tasksR.value.tasks,
      messages, seq: syncR.value.headSeq, events: mergedEvents, files: liveFiles };
    _liveCache.headSeq = syncR.value.headSeq;
    _liveCache.journalMtimeMs = jst.mtimeMs; _liveCache.journalSize = jst.size;
    _liveCache.data = live;
    return live;
  } catch (e) {
    // 兜底：上述分支之外的意外失败仍回落快照解析，不抛错、不影响 /api/state 返回。
    console.error("console live read failed, falling back to snapshot:", e.message);
    return base;
  }
}
function readReviewsCounted() { _slimStats.reviewsReads += 1; return readReviews(); }
function stateSlimStats() { return { ..._slimStats }; }
function clearStateSlimCache() {
  _dataCache.mtimeMs = -1; _dataCache.size = -1;
  _dataCache.journalMtimeMs = -1; _dataCache.journalSize = -1; _dataCache.data = null;
  clearLiveCache(); // 任务 #634：同步清理实时缓存
  _slimStats.dataReads = 0; _slimStats.dataCacheHits = 0; _slimStats.reviewsReads = 0;
}
function readUsage() {
  try { return JSON.parse(fs.readFileSync(USAGE_FILE, "utf8")); }
  catch { return { members: [], alert_at_pct: 80 }; }
}
// 任务 #824：用量预测——按当前增速推算到重置日。
// 口径与 #814 用量增速一致：同一成员 usage.json 的 history 里，以最新
// 记录点为锚，取 24 小时窗口内最早可用一点与最新点算增速（week_pct
// 涨点/小时，时间取 asof 数据时刻，缺失/不可解析时回落 recorded_at，
// #1215 方案 B）；再从成员当前 week_pct 出发，
// 线性推算到该成员重置时间（members[].reset）时的 week_pct。
// 阈值取 usage.json 的 alert_at_pct（缺省 80）与 pause_at_pct（缺省 95），
// 与用量告警/停派线同一口径；返回字段名按缺省线 80%/95% 命名。
// 边界：增速 ≤0 不预测触线（预测值取当前值平推）、重置时间已过不预测、
// 窗口内不足两点不预测、无 reset 或无法解析不预测、当前 week_pct 缺失
// 不预测；预测值封顶 100、保留 1 位小数，增速保留 2 位小数。
// 只读 usage.json，不改其他接口与告警逻辑；不部署。
const USAGE_FORECAST_WINDOW_MS = 24 * 3600 * 1000;
const USAGE_FORECAST_WARN_PCT = 80;
const USAGE_FORECAST_STOP_PCT = 95;
// 任务 #1215 方案 A：疑似台账校正跳变段判定。涨幅阈值与用量突增告警
// 同口径（#351 SPIKE_POINTS=10，涨 >10 点）；另加段增速门 >2%/h
// （约 48 点/天，约为实测全天节奏 25 点/天的两倍）——慢涨 11 点历时
// 11 小时是真实增速不当校正，29→55（26 点/8.5h，3.07%/h）才算跳变。
// 跳变段不参与增速计算，落点作新基线；基线后同口径点不足两点报
// insufficient-history，不出预测（突增/增速 warning 仍如实报台账变化）。
const USAGE_FORECAST_JUMP_POINTS = 10;
const USAGE_FORECAST_JUMP_RATE_PER_HOUR = 2;
// 任务 #936 问题1：台账 reset 常见格式「2026-12-14 00:46 JST」Date.parse
// 解析不了（预测永远 no-reset）；与 parseUsageAsof 同口径解析 JST/裸墙钟，
// UTC 后缀按 UTC，带时区 ISO 走 Date.parse。解析不了回 NaN。
function parseUsageResetMs(value) {
  if (typeof value !== "string" || !value.trim()) return NaN;
  const v = value.trim();
  const um = v.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)\s*UTC$/);
  if (um) return Date.parse(`${um[1]}T${um[2]}Z`);
  const jm = v.match(/^(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?)\s*(?:JST)?$/);
  if (jm) return parseUsageAsof(jm[1]);
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : NaN;
}
function usageForecastPointMs(h) {
  // #1215 方案 B：优先 asof 数据时刻（parseUsageAsof 认自由文本
  // 「2026-12-14 19:38 自查」与带时区 ISO），缺失/不可解析回落
  // recorded_at 入账时刻；入账延迟不再压缩 span 放大增速。
  const asofMs = parseUsageAsof(h.asof);
  if (Number.isFinite(asofMs) && asofMs > 0) return asofMs;
  return Date.parse(h.recorded_at || 0) || 0;
}
function computeUsageForecast(usage, nowMs) {
  const now = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
  const warnAt = typeof usage?.alert_at_pct === "number" && usage.alert_at_pct > 0
    ? usage.alert_at_pct : USAGE_FORECAST_WARN_PCT;
  const stopAt = typeof usage?.pause_at_pct === "number" && usage.pause_at_pct > 0
    ? usage.pause_at_pct : USAGE_FORECAST_STOP_PCT;
  const history = Array.isArray(usage?.history) ? usage.history : [];
  const members = Array.isArray(usage?.members) ? usage.members : [];
  const out = [];
  for (const m of members) {
    if (!m || typeof m.name !== "string") continue;
    const base = { member: m.name,
      current: typeof m.week_pct === "number" ? m.week_pct : null,
      ratePerHour: null, reset: typeof m.reset === "string" ? m.reset : null,
      forecast: null, hoursToReset: null,
      willHit80: false, willHit95: false,
      status: "no-data", note: "无当前用量" };
    if (base.current === null) { out.push(base); continue; }
    if (!base.reset) { base.status = "no-reset"; base.note = "无重置时间"; out.push(base); continue; }
    const resetMs = parseUsageResetMs(base.reset);
    if (!Number.isFinite(resetMs)) { base.status = "reset-unparseable"; base.note = "重置时间无法解析"; out.push(base); continue; }
    base.hoursToReset = Math.round(((resetMs - now) / 3600000) * 10) / 10;
    if (resetMs <= now) { base.status = "reset-passed"; base.note = "重置时间已过"; out.push(base); continue; }
    const points = history
      .filter((h) => h && h.member === m.name && typeof h.week_pct === "number")
      .map((h) => ({ t: usageForecastPointMs(h), week_pct: h.week_pct }))
      .filter((p) => p.t > 0)
      .sort((a, b) => a.t - b.t);
    if (points.length < 2) { base.status = "insufficient-history"; base.note = "24 小时内历史不足两点"; out.push(base); continue; }
    const latest = points[points.length - 1];
    const inWindow = points.filter((p) => latest.t - p.t <= USAGE_FORECAST_WINDOW_MS);
    if (inWindow.length < 2) { base.status = "insufficient-history"; base.note = "24 小时内历史不足两点"; out.push(base); continue; }
    // #1215 方案 A：找窗口内最后一个疑似校正跳变段，基线移到其落点；
    // 跳变前的点（含校正量）不参与增速。基线后不足两点即同口径历史
    // 不足，报 insufficient-history 待下一点确认，不外推、不出告警。
    let baseIdx = 0;
    let jump = null;
    for (let i = 1; i < inWindow.length; i++) {
      const segHours = (inWindow[i].t - inWindow[i - 1].t) / 3600000;
      const rise = inWindow[i].week_pct - inWindow[i - 1].week_pct;
      if (segHours > 0 && rise > USAGE_FORECAST_JUMP_POINTS
        && rise / segHours > USAGE_FORECAST_JUMP_RATE_PER_HOUR) {
        baseIdx = i;
        jump = { from: inWindow[i - 1].week_pct, to: inWindow[i].week_pct };
      }
    }
    if (jump) base.correctionJump = jump;
    const usable = inWindow.slice(baseIdx);
    if (usable.length < 2) {
      base.status = "insufficient-history";
      base.note = `疑似台账校正跳变（${jump.from}% → ${jump.to}%），待同口径下一点确认增速`;
      out.push(base); continue;
    }
    const earliest = usable[0];
    const spanHours = (latest.t - earliest.t) / 3600000;
    if (!(spanHours > 0)) { base.status = "insufficient-history"; base.note = "历史两点时间相同，无法算增速"; out.push(base); continue; }
    const rate = (latest.week_pct - earliest.week_pct) / spanHours;
    base.ratePerHour = Math.round(rate * 100) / 100;
    if (!(rate > 0)) {
      base.status = "no-growth";
      base.note = rate === 0 ? "用量持平，不预测触线" : "用量下降，不预测触线";
      base.forecast = Math.round(base.current * 10) / 10;
      out.push(base);
      continue;
    }
    base.status = "ok";
    base.forecast = Math.min(100, Math.round((base.current + rate * ((resetMs - now) / 3600000)) * 10) / 10);
    base.willHit80 = base.forecast >= warnAt;
    base.willHit95 = base.forecast >= stopAt;
    // 设定依据（主人2026-12-15令）：critical须48小时内触线才成立。
    // 场景：预测告警用途是给总管留调整派活的提前量；触线在48小时外，
    // 增速外推误差大且有足够时间靠日常调度消化，报critical是误报
    // （#1444实测外推79小时仍报critical）。48小时外降warning。
    base.hoursTo95 = base.willHit95
      ? Math.round(((stopAt - base.current) / rate) * 10) / 10 : null;
    base.note = base.willHit95 ? `按当前增速，重置前将触 ${stopAt}% 线`
      : base.willHit80 ? `按当前增速，重置前将触 ${warnAt}% 线` : "按当前增速，重置前不触线";
    out.push(base);
  }
  return { generatedAt: new Date(now).toISOString(), warnPct: warnAt, stopPct: stopAt, members: out };
}
// 成员归档：成员记录 archived 为 true 即已归档。归档只隐藏不删除：
// 1）/api/state 成员墙不再列出；2）/api/alerts 不再为它触发 member-silent；
// 任务与消息历史仍可查（/api/task 不受影响）。老记录无 archived 字段按未归档处理。
function isArchived(a) {
  return !!(a && a.archived);
}
// 任务 #348：测试桩成员识别——名字含 stub/test 段（如 stub-bot-341、test-bot-1），
// 或带 stub/isStub/test 标记的成员都是测试桩，只做算术自检、不会领真实任务，
// 不得当自动改派目标（#340/#341 实测误派后卡死）。名字段匹配不分大小写，
// 段以 - 或 _ 分隔；真实成员名（worker-01、chovy、console）不受影响。
const STUB_NAME_RE = /(^|[-_])(stub|test)([-_]|$)/i;
function isStubMember(a) {
  if (!a) return false;
  if (a.stub === true || a.isStub === true || a.test === true) return true;
  return typeof a.name === "string" && STUB_NAME_RE.test(a.name);
}
// 紧急度：老消息无 urgency 字段一律按 normal 处理（设计稿第 5 节）。
function urgencyOf(m) {
  return m && m.urgency === "urgent" ? "urgent" : "normal";
}
// 收件箱排序：urgent 在前，组内按时间倒序（设计稿第 3/4 节）。
function sortMessages(list) {
  return list.slice().sort((a, b) => {
    const ua = urgencyOf(a), ub = urgencyOf(b);
    if (ua !== ub) return ua === "urgent" ? -1 : 1;
    return Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0);
  });
}
function resolveSafe(rel) {
  const p = path.resolve(WS_ROOT, "." + path.sep + (rel || ""));
  if (p !== WS_ROOT && !p.startsWith(WS_ROOT + path.sep)) return null;
  return p;
}
function wsList(rel) {
  const dir = resolveSafe(rel);
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return null;
  return fs.readdirSync(dir, { withFileTypes: true }).map((e) => {
    const full = path.join(dir, e.name);
    let st = null;
    try { st = fs.statSync(full); } catch {}
    return { name: e.name, type: e.isDirectory() ? "dir" : "file",
             size: e.isFile() && st ? st.size : null,
             mtime: st ? st.mtime.toISOString() : null };
  }).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1));
}
// 任务 #852：/api/ws 分页参数解析。limit/offset 都不带返回 null（全量
// 数组兼容形态）；带任一则分页，limit 缺省 200、offset 缺省 0。只接受
// 十进制非负整数字面量（limit 还须 >=1），小数/负数/非数字/空串一律
// {error:true} 由路由回 400，不静默忽略。
function parseWsPageParams(searchParams) {
  const hasLimit = searchParams.has("limit");
  const hasOffset = searchParams.has("offset");
  if (!hasLimit && !hasOffset) return null;
  const parse = (raw) => (/^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null);
  const limit = hasLimit ? parse(searchParams.get("limit")) : 200;
  const offset = hasOffset ? parse(searchParams.get("offset")) : 0;
  if (limit === null || limit < 1 || offset === null) return { error: true };
  return { limit, offset };
}
// 任务 #852：/api/ws 强 ETag。哈希输入含目录、全量条目（name/type/size/
// mtime）与分页形态：目录里任何条目增删改（哪怕不在当前页）ETag 都变，
// 不同页/不同形态互不冒充。返回带引号的强 ETag 字面量。
function wsListEtag(dir, items, page) {
  const key = JSON.stringify([dir || "", page ? [page.limit, page.offset] : null, items]);
  return '"' + crypto.createHash("sha256").update(key, "utf8").digest("hex") + '"';
}
// 任务 #852：If-None-Match 匹配（支持 *、逗号列表与 W/ 弱前缀）。
function ifNoneMatchMatches(header, etag) {
  if (!header) return false;
  return String(header).split(",").some((part) => {
    const v = part.trim().replace(/^W\//, "");
    return v === "*" || v === etag;
  });
}
// 任务 #874：Accept-Encoding 是否接受 gzip。逐 token 解析 q 值：
// gzip;q=0 明确拒绝（哪怕同时有 *），只有 deflate 不算，* 且 q>0 算接受。
function acceptsGzip(header) {
  if (!header) return false;
  let star = false;
  for (const part of String(header).split(",")) {
    const [nameRaw, ...params] = part.trim().split(";");
    const name = nameRaw.trim().toLowerCase();
    let q = 1;
    for (const param of params) {
      const m = param.trim().match(/^q\s*=\s*([0-9]*\.?[0-9]+)$/i);
      if (m) q = Number(m[1]);
    }
    if (name === "gzip") return q > 0;
    if (name === "*") star = q > 0;
  }
  return star;
}
// 任务 #874：首页强 ETag——原文 sha256，内容不变 ETag 不变、内容变即变。
function homeHtmlEtag(buf) {
  return '"' + crypto.createHash("sha256").update(buf).digest("hex") + '"';
}
// 任务 #874：首页原文/gzip/ETag 缓存。失效口径：每次请求先 stat，
// 路径、mtimeMs、size 任一与缓存不一致就重读文件并重算 ETag 与 gzip；
// 三者都一致直接复用，避免每请求重压大文件。
let homeHtmlCache = null;
function clearHomeHtmlCache() { homeHtmlCache = null; }
function getHomeHtml(file = HTML_FILE) {
  const st = fs.statSync(file);
  if (homeHtmlCache && homeHtmlCache.file === file &&
      homeHtmlCache.mtimeMs === st.mtimeMs && homeHtmlCache.size === st.size) {
    return homeHtmlCache;
  }
  const body = fs.readFileSync(file);
  homeHtmlCache = { file, mtimeMs: st.mtimeMs, size: st.size, body,
    etag: homeHtmlEtag(body), gzip: zlib.gzipSync(body, { level: 6 }) };
  return homeHtmlCache;
}
// 任务 #874：首页 HTML 响应（GET / 与 /console.html 共用）。
// Cache-Control: no-cache——可缓存但每次必须再验证（带 If-None-Match
// 命中回 304 空体），不用长 max-age，控制台始终看得到最新版页面。
function serveHomeHtml(req, res, file = HTML_FILE) {
  let home;
  try { home = getHomeHtml(file); }
  catch { res.writeHead(404, { "Content-Type": "application/json" });
    return res.end('{"error":"no console.html"}'); }
  const headers = { "Content-Type": "text/html; charset=utf-8",
    ETag: home.etag, "Cache-Control": "no-cache", Vary: "Accept-Encoding" };
  if ((req.method === "GET" || req.method === "HEAD") &&
      ifNoneMatchMatches(req.headers["if-none-match"], home.etag)) {
    res.writeHead(304, headers);
    return res.end();
  }
  const gz = acceptsGzip(req.headers["accept-encoding"]);
  const body = gz ? home.gzip : home.body;
  if (gz) headers["Content-Encoding"] = "gzip";
  headers["Content-Length"] = body.length;
  res.writeHead(200, headers);
  return res.end(req.method === "HEAD" ? undefined : body);
}
// 任务 #879：/api JSON gzip 阈值口径——正文（UTF-8 字节数）超过
// 1024 才压缩，恰好 1024 不压缩；差量响应 {"seq":N,"changed":false}
// 远小于阈值，恒不压缩。
const API_JSON_GZIP_MIN_BYTES = 1024;
// 任务 #879：是否 JSON 内容类型。无 Content-Type 的 /api 响应在本
// 服务端均为 JSON 错误体（writeHead(400) 后 end('{"error":...}')），
// 按 JSON 对待，压缩与否仍走同一阈值/Accept-Encoding 规则；显式
// 非 JSON（text/csv、image/*、文件透传等）一律不碰。
function isApiJsonContentType(contentType) {
  if (!contentType) return true;
  const mime = String(contentType).split(";")[0].trim().toLowerCase();
  return mime === "application/json" || mime.endsWith("+json");
}
// 任务 #879：纯判定——接受 gzip（沿 #874 acceptsGzip 的 q 值口径）
// 且正文超过阈值且为 JSON 才压缩。
function shouldGzipApiJson(acceptEncoding, byteLength, contentType) {
  return byteLength > API_JSON_GZIP_MIN_BYTES &&
    isApiJsonContentType(contentType) && acceptsGzip(acceptEncoding);
}
// 任务 #879：纯编码——返回 { body: Buffer, gzipped }；不压缩时 body
// 为原文逐字节，压缩时为 zlib gzip（level 6，与首页一致）。
function encodeApiJsonBody(body, acceptEncoding, contentType) {
  const raw = Buffer.isBuffer(body) ? body : Buffer.from(String(body), "utf8");
  if (!shouldGzipApiJson(acceptEncoding, raw.length, contentType))
    return { body: raw, gzipped: false };
  try { return { body: zlib.gzipSync(raw, { level: 6 }), gzipped: true }; }
  catch { return { body: raw, gzipped: false }; }
}
function apiJsonHeaderKey(headers, name) {
  return Object.keys(headers).find((k) => k.toLowerCase() === name);
}
function apiJsonSetHeader(headers, name, value) {
  const key = apiJsonHeaderKey(headers, name.toLowerCase());
  headers[key || name] = value;
}
// 任务 #879：JSON 响应恒带 Vary: Accept-Encoding（压缩与否随该头
// 变化，缓存须按它区分）；已有 Vary 时合并、不重复添加。
function apiJsonAddVary(headers) {
  const key = apiJsonHeaderKey(headers, "vary");
  if (!key) { headers.Vary = "Accept-Encoding"; return headers; }
  const cur = Array.isArray(headers[key]) ? headers[key].join(", ") : String(headers[key]);
  if (!/(^|,)\s*(\*|accept-encoding)\s*(,|$)/i.test(cur))
    headers[key] = cur ? cur + ", Accept-Encoding" : "Accept-Encoding";
  return headers;
}
// 任务 #879：JSON 发送函数——body 可为字符串/Buffer/待序列化对象；
// 状态码与 JSON 结构不变，压缩时补 Content-Encoding 与压缩后
// Content-Length，不压缩时除 Vary 外头部原样。
function sendApiJson(req, res, status, body, headers = {}) {
  const raw = (typeof body === "string" || Buffer.isBuffer(body))
    ? body : JSON.stringify(body);
  const out = { ...headers };
  if (!apiJsonHeaderKey(out, "content-type"))
    out["Content-Type"] = "application/json";
  apiJsonAddVary(out);
  const alreadyEncoded = !!apiJsonHeaderKey(out, "content-encoding");
  const enc = alreadyEncoded
    ? { body: Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw), "utf8"), gzipped: false }
    : encodeApiJsonBody(raw, req && req.headers && req.headers["accept-encoding"],
        out[apiJsonHeaderKey(out, "content-type")]);
  if (enc.gzipped) {
    apiJsonSetHeader(out, "Content-Encoding", "gzip");
    apiJsonSetHeader(out, "Content-Length", enc.body.length);
  }
  res.writeHead(status, out);
  return res.end(enc.body);
}
// 任务 #879：/api 入口包装——只拦截 JSON 响应的 writeHead/write/end
// 并缓冲正文，end 时按阈值决定 gzip 或原文，覆盖全部既有路由（含
// 无 Content-Type 的 JSON 错误体）而无需逐路由改调用点。非 JSON、
// 304/204、已带 Content-Encoding/Content-Range 的响应在 writeHead
// 时即判定直通：头部与正文（含流式 pipe）完全原样。非 /api 路径
// 不安装，首页 gzip/ETag 行为不受影响。
function installApiJsonGzip(req, res, pathname) {
  if (pathname !== "/api" && !String(pathname).startsWith("/api/")) return false;
  if (res.__apiJsonGzipInstalled) return false;
  res.__apiJsonGzipInstalled = true;
  const origWriteHead = res.writeHead.bind(res);
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  let status = null, statusMessage = null, headers = null;
  let decided = null; // true=缓冲 JSON，false=直通
  let chunks = [], ended = false;
  const normalizeHeaders = (h) => {
    if (!h) return {};
    if (Array.isArray(h)) {
      const out = {};
      for (let i = 0; i + 1 < h.length; i += 2) out[h[i]] = h[i + 1];
      return out;
    }
    return { ...h };
  };
  const decide = () => {
    const ctKey = headers && apiJsonHeaderKey(headers, "content-type");
    const ct = ctKey ? headers[ctKey]
      : (typeof res.getHeader === "function" ? res.getHeader("content-type") : undefined);
    decided = status !== 204 && status !== 304 &&
      !(headers && apiJsonHeaderKey(headers, "content-encoding")) &&
      !(headers && apiJsonHeaderKey(headers, "content-range")) &&
      isApiJsonContentType(ct);
    return decided;
  };
  const toBuffer = (chunk, encoding) => Buffer.isBuffer(chunk) ? chunk
    : chunk instanceof Uint8Array ? Buffer.from(chunk)
    : Buffer.from(String(chunk), typeof encoding === "string" ? encoding : "utf8");
  res.writeHead = (code, reasonOrHeaders, maybeHeaders) => {
    status = code;
    if (typeof reasonOrHeaders === "string") {
      statusMessage = reasonOrHeaders;
      headers = normalizeHeaders(maybeHeaders);
    } else {
      statusMessage = null;
      headers = normalizeHeaders(reasonOrHeaders);
    }
    if (!decide()) {
      return statusMessage ? origWriteHead(code, statusMessage, headers)
        : origWriteHead(code, headers);
    }
    return res;
  };
  res.write = (chunk, encoding, callback) => {
    const cb = typeof encoding === "function" ? encoding : callback;
    if (decided === null) {
      status = res.statusCode || 200; headers = {}; decide();
    }
    if (!decided) return origWrite(chunk, encoding, callback);
    if (chunk !== undefined && chunk !== null) chunks.push(toBuffer(chunk, encoding));
    if (typeof cb === "function") cb();
    return true;
  };
  res.end = (chunk, encoding, callback) => {
    const cb = typeof chunk === "function" ? chunk
      : typeof encoding === "function" ? encoding : callback;
    if (ended) { if (typeof cb === "function") cb(); return res; }
    if (decided === null) {
      status = res.statusCode || 200; headers = {}; decide();
      if (!decided) { ended = true; return origEnd(chunk, encoding, callback); }
    } else if (!decided) {
      ended = true; return origEnd(chunk, encoding, callback);
    }
    ended = true;
    if (chunk !== undefined && chunk !== null && typeof chunk !== "function")
      chunks.push(toBuffer(chunk, encoding));
    const raw = Buffer.concat(chunks);
    const out = apiJsonAddVary({ ...headers });
    const ctKey = apiJsonHeaderKey(out, "content-type");
    const enc = encodeApiJsonBody(raw,
      req && req.headers && req.headers["accept-encoding"],
      ctKey ? out[ctKey] : undefined);
    if (enc.gzipped) {
      apiJsonSetHeader(out, "Content-Encoding", "gzip");
      apiJsonSetHeader(out, "Content-Length", enc.body.length);
    }
    if (statusMessage) origWriteHead(status, statusMessage, out);
    else origWriteHead(status, out);
    return typeof cb === "function" ? origEnd(enc.body, cb) : origEnd(enc.body);
  };
  return true;
}
const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif",
  ".webp": "image/webp", ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
  ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8",
  ".py": "text/plain; charset=utf-8", ".js": "text/plain; charset=utf-8",
  ".mjs": "text/plain; charset=utf-8", ".json": "application/json",
  ".html": "text/plain; charset=utf-8", ".htm": "text/plain; charset=utf-8" };

// 任务 #889：/api/ws/file Range 解析。返回 null 表示无 Range 或非法
// Range（忽略、回 200 全文）；{start,end} 为可满足单段（end 已截断
// 到 size-1）；{unsatisfiable:true} 表示 start>=size 或空文件带 Range
// （回 416）。多段（逗号）、格式不对、start>end、后缀长为 0 均非法。
function parseWsFileRange(rangeHeader, size) {
  if (typeof rangeHeader !== "string") return null;
  const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!m || (m[1] === "" && m[2] === "")) return null;
  if (m[1] === "") {
    const suffix = Number(m[2]);
    if (!suffix) return null;
    if (!size) return { unsatisfiable: true };
    return { start: Math.max(size - suffix, 0), end: size - 1 };
  }
  const start = Number(m[1]);
  if (m[2] !== "" && Number(m[2]) < start) return null;
  if (!size || start >= size) return { unsatisfiable: true };
  const end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  return { start, end };
}
// 任务 #1193 F-02：共享区 HTML 不得以 text/html 在控制台源下打开
// （存储型 XSS 可借写令牌/同源接口放大）。html/htm 一律 text/plain
// + nosniff + CSP sandbox + attachment；其余类型响应头不变。
function wsFileSecurityHeaders(filePath) {
  const ext = path.extname(String(filePath || "")).toLowerCase();
  if (ext !== ".html" && ext !== ".htm") return {};
  const base = path.basename(String(filePath || "download.html"))
    .replace(/[\r\n"\\]/g, "_") || "download.html";
  return {
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Content-Disposition":
      `attachment; filename="${base}"; filename*=UTF-8''${encodeURIComponent(base)}`,
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
  };
}
// 任务 #889：/api/ws/file 发送（本地 fs 读取，resolveSafe 防穿越）。
// 404 形状与改前一致；200/206/416 口径见 parseWsFileRange 与文件头。
function serveWsFile(req, res, relPath) {
  const p = resolveSafe(relPath || "");
  let st = null;
  try { st = p ? fs.statSync(p) : null; } catch {}
  if (!p || !st || !st.isFile()) {
    res.writeHead(404); return res.end('{"error":"not found"}');
  }
  const size = st.size;
  const contentType = MIME[path.extname(p).toLowerCase()] || "application/octet-stream";
  const securityHeaders = wsFileSecurityHeaders(p);
  // 任务 #895：强 ETag 与 fleet-ws 同格式 "<size>-<mtimeMs>"。
  const etag = `"${size}-${Math.floor(st.mtimeMs)}"`;
  const reqHeaders = req && req.headers ? req.headers : {};
  let range = parseWsFileRange(reqHeaders.range, size);
  // If-Range 与当前 ETag 不逐字相等（含日期形式）时忽略 Range 回
  // 200 全文（不回 416）；缺失或相等时 Range 口径与 #889 一致。
  if (typeof reqHeaders["if-range"] === "string" && reqHeaders["if-range"] !== etag) {
    range = null;
  }
  if (range && range.unsatisfiable) {
    res.writeHead(416, { "Content-Range": `bytes */${size}`,
      "Accept-Ranges": "bytes", "Content-Length": 0, ...securityHeaders });
    return res.end();
  }
  if (range) {
    res.writeHead(206, { "Content-Type": contentType, ETag: etag,
      ...securityHeaders, "Accept-Ranges": "bytes",
      "Content-Range": `bytes ${range.start}-${range.end}/${size}`,
      "Content-Length": range.end - range.start + 1 });
    return fs.createReadStream(p, { start: range.start, end: range.end }).pipe(res);
  }
  res.writeHead(200, { "Content-Type": contentType, ETag: etag,
    ...securityHeaders, "Accept-Ranges": "bytes", "Content-Length": size });
  return fs.createReadStream(p).pipe(res);
}
const IMG_EXT = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp"]);
const VID_EXT = new Set([".mp4", ".webm", ".mov"]);
const DOC_EXT = new Set([".txt", ".md", ".py", ".js", ".mjs", ".json", ".html"]);
function fileKind(name) {
  const e = path.extname(name).toLowerCase();
  if (IMG_EXT.has(e)) return "image";
  if (VID_EXT.has(e)) return "video";
  if (DOC_EXT.has(e)) return "doc";
  return "other";
}
// 递归列出工作区某个目录下的全部文件（相对路径）
function wsWalk(rel) {
  const dir = resolveSafe(rel);
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return null;
  const out = [];
  (function walk(d, prefix) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      const rp = prefix ? prefix + "/" + e.name : e.name;
      if (e.isDirectory()) walk(full, rp);
      else if (e.isFile()) {
        let st = null;
        try { st = fs.statSync(full); } catch {}
        out.push({ path: rp, name: e.name, size: st ? st.size : null,
          mtime: st ? st.mtime.toISOString() : null, kind: fileKind(e.name) });
      }
    }
  })(dir, rel || "");
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
// 任务 #1202 F-15：wsWalk 15 秒 TTL 内存缓存。buildReviewFromData
// 与 wsUsage 每 10 秒被前端轮询触发，全盘递归同步遍历阻塞事件
// 循环；缓存后同一窗口内只遍历一次。控制台内文件变更成功时调
// clearWsWalkCache() 立即失效；外部（fleet-ws 直写）变更最迟
// 15 秒后可见。返回同一数组引用，调用方不得原地修改。
const _wsWalkCache = new Map(); // rel -> { at, data }
const WS_WALK_TTL_MS = 15000;
function wsWalkCached(rel) {
  const key = rel || "";
  const hit = _wsWalkCache.get(key);
  if (hit && Date.now() - hit.at < WS_WALK_TTL_MS) return hit.data;
  const data = wsWalk(key);
  _wsWalkCache.set(key, { at: Date.now(), data });
  return data;
}
function clearWsWalkCache() { _wsWalkCache.clear(); }
const wsWalkCacheClear = clearWsWalkCache; // 别名（测试/调用方两种命名）
// 共享工作区用量与清理（任务 #277）：
// GET /api/ws/usage：对 WS_ROOT 递归汇总（wsWalk，与 fleet-ws listing 同源），
//   返回 {totalBytes, totalFiles, dirs:[{name, bytes, files}]}；dirs 只含顶层目录，
//   根文件只计入总量不进任何目录。
// POST /api/ws/cleanup {dir, days}：删 dir（顶层目录名）下 mtime 超 days 天的
//   文件（本地删 WS_ROOT 下文件，fleet-ws 同目录可见），返回删除清单
//   {ok, dir, days, deleted:[{path, bytes}], deletedFiles, deletedBytes}，
//   并记一条审计 ws.cleanup；days 缺省 30；dir 非法或不存在回 400/404。
function wsUsage() {
  const files = wsWalkCached("") || []; // #1202 F-15
  const dirs = new Map();
  let totalBytes = 0;
  for (const f of files) {
    const size = typeof f.size === "number" ? f.size : 0;
    totalBytes += size;
    if (f.path.includes("/")) {
      const top = f.path.split("/")[0];
      const cur = dirs.get(top) || { name: top, bytes: 0, files: 0 };
      cur.bytes += size; cur.files += 1; dirs.set(top, cur);
    }
  }
  return { totalBytes, totalFiles: files.length,
    dirs: [...dirs.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}

// 任务 #999：文件管理删除/重命名服务端接口。
// POST /api/ws/delete {path}、POST /api/ws/rename {path, newName}。
// 两条都进 WRITE_ROUTES（W30/W31），写令牌鉴权（X-Console-Token，无/错
// 401 不执行）与写尝试限速由既有中间件统一处理，顺序与形状不变。
// 路径校验：safeWsRelPath 拒空/绝对/.. 段/反斜杠，resolveSafe 再查
// 落在 WS_ROOT 内；另查父目录真实路径不经符号链接越出 WS_ROOT。
// 删除只删单文件（目录拒绝），删前移入 WS_ROOT/trash/<时间戳>/<原相对
// 路径> 可恢复（同名碰撞加序号后缀，不覆盖）；trash/ 与 .trash/ 内
// 文件不许经本接口再删/改名，保护回收站；任意层级 .versions/ 内
// 文件同样写保护（#1194 F-04）。重命名目标已存在拒绝，
// 新名含路径分隔符拒绝（safeVersionName）。审计 appendAudit 记
// 时间（条目 at）/动作/路径，不记令牌。
function wsFileTarget(rel) {
  const clean = safeWsRelPath(rel);
  if (!clean) return { error: 400, message: "bad path" };
  const segs = clean.split("/");
  const top = segs[0];
  if (top === "trash" || top === ".trash")
    return { error: 400, message: "trash files cannot be deleted or renamed here" };
  if (segs.includes(".versions"))
    return { error: 400, message: "versions are write-protected" };
  const full = resolveSafe(clean);
  if (!full || full === WS_ROOT) return { error: 400, message: "bad path" };
  let lst;
  try { lst = fs.lstatSync(full); }
  catch { return { error: 404, message: "not found" }; }
  // 父目录真实路径须在 WS_ROOT 真实路径内，防符号链接目录穿越；
  // 目标本身是符号链接时只移动链接本身，不跟随。
  try {
    const realRoot = fs.realpathSync(WS_ROOT);
    const realParent = fs.realpathSync(path.dirname(full));
    if (realParent !== realRoot && !realParent.startsWith(realRoot + path.sep))
      return { error: 400, message: "bad path" };
    if (!lst.isSymbolicLink()) {
      const real = fs.realpathSync(full);
      if (real !== realRoot && !real.startsWith(realRoot + path.sep))
        return { error: 400, message: "bad path" };
    }
  } catch { return { error: 400, message: "bad path" }; }
  return { rel: clean, full, lst };
}
function wsDeleteFile(rel, actor) {
  const t = wsFileTarget(rel);
  if (t.error) return t;
  if (t.lst.isDirectory())
    return { error: 400, message: "cannot delete a directory" };
  if (!t.lst.isFile() && !t.lst.isSymbolicLink())
    return { error: 400, message: "only a single file can be deleted" };
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  let trashRel = `trash/${stamp}/${t.rel}`;
  let dest = resolveSafe(trashRel);
  for (let i = 2; dest && fs.existsSync(dest); i++) {
    trashRel = `trash/${stamp}-${i}/${t.rel}`;
    dest = resolveSafe(trashRel);
  }
  if (!dest) return { error: 400, message: "bad path" };
  try {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.renameSync(t.full, dest);
  } catch (e) {
    console.error("ws delete failed:", e.message);
    return { error: 500, message: "delete failed" };
  }
  wsWalkCacheClear(); // #1202 F-15
  appendAudit("ws.delete", `ws:${t.rel}`,
    `删除 ${t.rel}，移入回收站 ${trashRel}`, actor);
  return { ok: true, path: t.rel, trashPath: trashRel };
}
// 任务 #1195 F-05 方案 A：删除统一收口 fleet-ws 回收站。能读到
// fleet-ws 令牌时透传 DELETE /files/<encoded>，文件进 .trash/ 并
// 写 .trash/index.json（控制台回收站可见、可 sha256 校验恢复、
// 7 天自动清理），不再进本地 trash/ 双轨。路径先过 wsFileTarget
// 同款校验（受保护目录/穿越/目录拒绝）；上游非 2xx 原样回状态与
// 错误、不回落本地删除（防双轨复活）；上游不可达回 502。
// 返回 null 表示无 fleet-ws 令牌（离线单测），调用方回落
// wsDeleteFile 纯函数兼容 test_console_ws_delete_rename_999。
async function wsDeleteViaFleetWs(rel, actor) {
  if (!fleetWsToken()) return null;
  const t = wsFileTarget(rel);
  if (t.error) return t;
  if (t.lst.isDirectory())
    return { error: 400, message: "cannot delete a directory" };
  if (!t.lst.isFile() && !t.lst.isSymbolicLink())
    return { error: 400, message: "only a single file can be deleted" };
  const encoded = t.rel.split("/").map((seg) => encodeURIComponent(seg)).join("/");
  let up;
  try {
    up = await fleetWsCall("DELETE", `/files/${encoded}`);
  } catch (e) {
    console.error("ws delete via fleet-ws failed:", e.message);
    return { error: 502, message: "workspace unavailable" };
  }
  let data = null;
  try { data = JSON.parse(up.buf.toString("utf8")); } catch {}
  if (up.status < 200 || up.status >= 300) {
    return { error: up.status,
      message: (data && typeof data.error === "string" && data.error)
        || "delete failed" };
  }
  const trashPath = (data && (data.trashPath || data.trash)) || ".trash/";
  wsWalkCacheClear(); // #1202 F-15
  appendAudit("ws.delete", `ws:${t.rel}`,
    `删除 ${t.rel}，经 fleet-ws 移入回收站 ${trashPath}`, actor);
  return { ok: true, path: t.rel, trashPath, via: "fleet-ws" };
}
function wsRenameFile(rel, newName, actor) {
  const name = safeVersionName(newName);
  if (!name) return { error: 400, message: "bad new name" };
  const t = wsFileTarget(rel);
  if (t.error) return t;
  if (t.lst.isDirectory())
    return { error: 400, message: "cannot rename a directory" };
  if (!t.lst.isFile() && !t.lst.isSymbolicLink())
    return { error: 400, message: "only a single file can be renamed" };
  const dir = t.rel.includes("/") ? t.rel.slice(0, t.rel.lastIndexOf("/")) : "";
  const nextRel = dir ? `${dir}/${name}` : name;
  if (nextRel === t.rel) return { error: 400, message: "name unchanged" };
  const dest = resolveSafe(nextRel);
  if (!dest) return { error: 400, message: "bad path" };
  if (fs.existsSync(dest))
    return { error: 409, message: "target already exists" };
  try { fs.renameSync(t.full, dest); }
  catch (e) {
    console.error("ws rename failed:", e.message);
    return { error: 500, message: "rename failed" };
  }
  wsWalkCacheClear(); // #1202 F-15
  appendAudit("ws.rename", `ws:${t.rel}`,
    `重命名 ${t.rel} → ${nextRel}`, actor);
  return { ok: true, path: t.rel, newPath: nextRel };
}

function wsCleanupTopDir(dir, days) {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const files = wsWalk(dir) || [];
  const deleted = [];
  for (const f of files) {
    // #1194 F-04：受保护目录段（任意层级）永不经清理删除，防普通
    // 目录清理顺带清空版本快照/回收站（顶层 dir 本身另在路由拒）。
    const segs = f.path.split("/");
    if (segs.includes(".versions") || segs.includes(".trash")
        || segs.includes("trash")) continue;
    const m = Date.parse(f.mtime || "");
    if (!Number.isFinite(m) || m >= cutoff) continue;
    const full = resolveSafe(f.path);
    if (!full) continue;
    try { fs.unlinkSync(full); } catch { continue; }
    deleted.push({ path: f.path, bytes: typeof f.size === "number" ? f.size : 0 });
  }
  deleted.sort((a, b) => a.path.localeCompare(b.path));
  if (deleted.length) wsWalkCacheClear(); // #1202 F-15
  return deleted;
}
// 工作区文件搜索（任务 #315）：
// GET /api/ws/search?q=：按文件名全局搜（跨目录、大小写不敏感），文本文件
//   再按内容搜；返回匹配文件（路径、大小、时间）；.versions/ 下的旧版文件
//   不混进结果；空结果返回空列表不报错。
// 实现与 /api/ws/usage 同源：对本地 WS_ROOT 用 wsWalk 递归列出全部文件
//   （fleet-ws listing 与之同源）；文件名匹配看文件 basename 的小写子串；
//   内容匹配只对文本文件（kind 为 doc，即 .txt/.md/.py/.js/.mjs/.json/.html），
//   读 UTF-8 文本做小写子串匹配，超 1MB 的文本文件不读内容（只按名匹配），
//   读失败跳过内容匹配；二进制文件只按名匹配。
// .versions/ 排除：相对路径任一段为 .versions 即排除（旧版文件与
//   版本保留目录本身都不出现）。
// 返回 {q, count, results:[{path, size, mtime, match}]}，match 为 name 或
//   content（文件名与内容都命中时记 name）；按 path 排序；q 缺失或空白时
//   返回空列表，不报错。只读，不记审计。
const WS_SEARCH_MAX_CONTENT_BYTES = 1024 * 1024; // 内容搜只读 1MB 内文本
function wsSearch(q) {
  const needle = typeof q === "string" ? q.trim().toLowerCase() : "";
  if (!needle) return { q: typeof q === "string" ? q : "", count: 0, results: [] };
  const files = wsWalk("") || [];
  const results = [];
  for (const f of files) {
    if (f.path.split("/").includes(".versions")) continue;
    const nameHit = f.name.toLowerCase().includes(needle);
    let contentHit = false;
    if (!nameHit && f.kind === "doc" && typeof f.size === "number"
        && f.size <= WS_SEARCH_MAX_CONTENT_BYTES) {
      const full = resolveSafe(f.path);
      if (full) {
        try {
          const text = fs.readFileSync(full, "utf8");
          contentHit = text.toLowerCase().includes(needle);
        } catch { /* 读失败跳过内容匹配 */ }
      }
    }
    if (nameHit || contentHit)
      results.push({ path: f.path, size: f.size, mtime: f.mtime,
        match: nameHit ? "name" : "content" });
  }
  results.sort((a, b) => a.path.localeCompare(b.path));
  return { q, count: results.length, results };
}
// 项目 = 工作区顶层目录
function listProjects() {
  const items = wsList("") || [];
  return items.filter((i) => i.type === "dir").map((d) => {
    const files = wsWalk(d.name) || [];
    return { name: d.name, files: files.length,
      images: files.filter((f) => f.kind === "image").length,
      videos: files.filter((f) => f.kind === "video").length,
      docs: files.filter((f) => f.kind === "doc").length };
  });
}
// 项目详情：该目录下全部文件 + 标题/结果提到项目名、子目录名或文件名的任务和消息
function projectDetail(name) {
  const files = wsWalk(name);
  if (!files) return null;
  const d = readData();
  const keys = new Set([name, ...name.split("/")]);
  for (const f of files) {
    keys.add(f.name);
    const parts = f.path.split("/");
    for (let i = 1; i < parts.length; i++) keys.add(parts.slice(0, i).join("/"));
  }
  const hit = (s) => { s = s || ""; for (const k of keys) if (k && s.includes(k)) return true; return false; };
  const tasks = (d.tasks || []).filter((t) => hit(t.title) || hit(t.result)).map((t) => ({
    id: t.id, title: t.title, assignee: t.assignee, claimedBy: t.claimedBy || null,
    status: t.status, createdAt: t.createdAt, updatedAt: t.updatedAt,
    result: (t.result || "").slice(0, 200) }));
  const messages = (d.messages || []).filter((m) => hit(m.body || m.text || "")).slice(-10)
    .map((m) => ({ id: m.id, from: m.from, at: m.createdAt, body: (m.body || m.text || "").slice(0, 300), urgency: urgencyOf(m) }));
  return { name, files, tasks, messages };
}
// 产出库：全工作区按类型汇总（默认图片+视频+文档）
// 任务 #826：图片项多返回 thumb（/api/ws/thumb?path=…），列表页用它
// 取图，原图只在点开放大（/api/ws/file）时取；视频/文档项形状不变。
// 任务 #1184：产出库过滤点文件/点目录——路径任一段以 . 开头
// （.trash 回收站、.versions 副本、.scan-secret-hits.json 扫描件）
// 不进产出库；空路径同样排除。普通文件名含点（a.b/c.txt）不受影响。
function isHiddenOutputPath(p) {
  const s = String(p || "");
  if (!s) return true;
  return s.split("/").some((seg) => seg.startsWith("."));
}
function listOutputs(kind) {
  const files = (wsWalk("") || []).filter((f) => f && !isHiddenOutputPath(f.path));
  const withThumb = (f) => (f.kind === "image"
    ? { ...f, thumb: "/api/ws/thumb?path=" + encodeURIComponent(f.path) } : f);
  if (kind === "image" || kind === "video" || kind === "doc")
    return files.filter((f) => f.kind === kind).map(withThumb);
  return files.filter((f) => f.kind === "image" || f.kind === "video" || f.kind === "doc").map(withThumb);
}


// 任务 #826：产出库缩略图服务端生成并缓存。
//   /api/outputs 图片项返回 thumb（GET /api/ws/thumb?path=…）；该接口按需
//   生成宽≤320 的缩略图并缓存（内存＋磁盘，键 = 原图相对路径＋mtimeMs＋
//   大小 的 sha256，见 thumbKeyFor）；同一图片二次打开命中缓存（响应头
//   X-Thumb-Cache: HIT）；小图（宽≤320）与解不出的图不重复生成，直接回
//   原图（X-Thumb-Resized: false）；点开放大仍走 /api/ws/file 取原图。
//   PNG 用纯 Node 编解码（zlib，无外部依赖）；JPEG/GIF/WebP 先试 ffmpeg
//   再试 Python PIL，都没有时回原图（不断列表）；磁盘缓存落在控制台目录
//   .thumb-cache（不在 WS_ROOT 内，不会混进产出库/工作区列表），整目录删
//   了即回滚；内存缓存上限 200 条 FIFO。失败只回原图/404，不影响列表。
const THUMB_MAX_WIDTH = 320;
const THUMB_CACHE_DIR = process.env.FLEET_THUMB_CACHE_DIR || path.join(DIR, ".thumb-cache");
const THUMB_MEM_MAX = 200;
const THUMB_FORMATS = { ".jpg": "JPEG", ".jpeg": "JPEG", ".png": "PNG", ".gif": "GIF", ".webp": "WEBP" };
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})();
function pngCrc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = PNG_CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(pngCrc32(td));
  return Buffer.concat([len, td, crc]);
}
// 解 PNG 为 RGBA8：只支持非隔行（interlace=0），位深 1/2/4/8/16，色型
// 0（灰）/2（RGB）/3（调色板）/4（灰+透明）/6（RGBA）；解不出返回 null。
function decodePng(buf) {
  try {
    if (!Buffer.isBuffer(buf) || buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;
    let off = 8, width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
    let palette = null, trns = null;
    const idat = [];
    while (off + 8 <= buf.length) {
      const len = buf.readUInt32BE(off);
      const type = buf.toString("ascii", off + 4, off + 8);
      const data = buf.subarray(off + 8, off + 8 + len);
      if (type === "IHDR") {
        width = data.readUInt32BE(0); height = data.readUInt32BE(4);
        bitDepth = data[8]; colorType = data[9];
        if (data[10] !== 0 || data[11] !== 0) return null; // 压缩/滤波方式非 0 不支持
        interlace = data[12];
      } else if (type === "PLTE") palette = data;
      else if (type === "tRNS") trns = data;
      else if (type === "IDAT") idat.push(data);
      else if (type === "IEND") break;
      off += 12 + len;
    }
    if (!width || !height || interlace !== 0 || !idat.length) return null;
    if (![1, 2, 4, 8, 16].includes(bitDepth)) return null;
    if (![0, 2, 3, 4, 6].includes(colorType)) return null;
    if (colorType === 3 && !palette) return null;
    const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const bpp = Math.max(1, Math.ceil((channels * bitDepth) / 8)); // 滤波字节数
    const rowBits = width * channels * bitDepth;
    const rowBytes = Math.ceil(rowBits / 8);
    if (raw.length < (rowBytes + 1) * height) return null;
    const rgba = Buffer.alloc(width * height * 4);
    let prev = Buffer.alloc(rowBytes);
    const sampleAt = (row, x, c) => {
      const bitPos = (x * channels + c) * bitDepth;
      if (bitDepth === 8) return row[bitPos >> 3];
      if (bitDepth === 16) return row[(bitPos >> 3) * 2]; // 取高字节
      const byte = row[bitPos >> 3];
      const shift = 8 - bitDepth - (bitPos & 7);
      return (byte >> shift) & ((1 << bitDepth) - 1);
    };
    const scale = bitDepth === 16 ? 1 : bitDepth === 8 ? 1 : 255 / ((1 << bitDepth) - 1);
    for (let y = 0; y < height; y++) {
      const f = raw[y * (rowBytes + 1)];
      const row = Buffer.from(raw.subarray(y * (rowBytes + 1) + 1, (y + 1) * (rowBytes + 1)));
      if (f === 1) { for (let i = 0; i < rowBytes; i++) row[i] = (row[i] + (i >= bpp ? row[i - bpp] : 0)) & 0xff; }
      else if (f === 2) { for (let i = 0; i < rowBytes; i++) row[i] = (row[i] + prev[i]) & 0xff; }
      else if (f === 3) { for (let i = 0; i < rowBytes; i++) row[i] = (row[i] + (((i >= bpp ? row[i - bpp] : 0) + prev[i]) >> 1)) & 0xff; }
      else if (f === 4) {
        for (let i = 0; i < rowBytes; i++) {
          const a = i >= bpp ? row[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
          const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
          const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          row[i] = (row[i] + pr) & 0xff;
        }
      } else if (f !== 0) return null;
      prev = row;
      for (let x = 0; x < width; x++) {
        const o = (y * width + x) * 4;
        if (colorType === 0) {
          const g = Math.round(sampleAt(row, x, 0) * scale);
          rgba[o] = g; rgba[o + 1] = g; rgba[o + 2] = g; rgba[o + 3] = 255;
        } else if (colorType === 2) {
          rgba[o] = sampleAt(row, x, 0); rgba[o + 1] = sampleAt(row, x, 1);
          rgba[o + 2] = sampleAt(row, x, 2); rgba[o + 3] = 255;
        } else if (colorType === 3) {
          const idx = sampleAt(row, x, 0) * 3;
          rgba[o] = palette[idx] || 0; rgba[o + 1] = palette[idx + 1] || 0;
          rgba[o + 2] = palette[idx + 2] || 0;
          rgba[o + 3] = trns && sampleAt(row, x, 0) < trns.length ? trns[sampleAt(row, x, 0)] : 255;
        } else if (colorType === 4) {
          const g = sampleAt(row, x, 0);
          rgba[o] = g; rgba[o + 1] = g; rgba[o + 2] = g; rgba[o + 3] = sampleAt(row, x, 1);
        } else {
          rgba[o] = sampleAt(row, x, 0); rgba[o + 1] = sampleAt(row, x, 1);
          rgba[o + 2] = sampleAt(row, x, 2); rgba[o + 3] = sampleAt(row, x, 3);
        }
      }
    }
    return { width, height, data: rgba };
  } catch { return null; }
}
// RGBA8 编 PNG（色型 6、位深 8、每行滤波 0）。
function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([PNG_SIG, pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 6 })), pngChunk("IEND", Buffer.alloc(0))]);
}
// PNG 缩略图：宽≤320 直接回原图（resized=false，不重复生成）；
// 更宽则箱式平均缩到宽 320。解不出返回 null（调用方回原图）。
function pngThumbnail(buf) {
  const img = decodePng(buf);
  if (!img) return null;
  if (img.width <= THUMB_MAX_WIDTH) return { buf, resized: false };
  const tw = THUMB_MAX_WIDTH;
  const th = Math.max(1, Math.round((img.height * tw) / img.width));
  const out = Buffer.alloc(tw * th * 4);
  for (let y = 0; y < th; y++) {
    const y0 = Math.floor((y * img.height) / th);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.height) / th));
    for (let x = 0; x < tw; x++) {
      const x0 = Math.floor((x * img.width) / tw);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.width) / tw));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let sy = y0; sy < y1; sy++) for (let sx = x0; sx < x1; sx++) {
        const o = (sy * img.width + sx) * 4;
        r += img.data[o]; g += img.data[o + 1]; b += img.data[o + 2]; a += img.data[o + 3]; n++;
      }
      const o = (y * tw + x) * 4;
      out[o] = Math.round(r / n); out[o + 1] = Math.round(g / n);
      out[o + 2] = Math.round(b / n); out[o + 3] = Math.round(a / n);
    }
  }
  return { buf: encodePng(tw, th, out), resized: true };
}
// 非 PNG（JPEG/GIF/WebP）缩略图：先探宽度（ffprobe，失败再试 PIL），
// 宽≤320 不生成；否则 ffmpeg 缩放，失败再试 PIL；都不可用返回 null。
function externalThumbnail(buf, ext) {
  const fmt = THUMB_FORMATS[ext];
  if (!fmt) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "thumb-826-"));
  const src = path.join(dir, "src" + ext);
  const dst = path.join(dir, "dst" + ext);
  try {
    fs.writeFileSync(src, buf);
    let width = null;
    try {
      const w = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width", "-of", "csv=p=0", src],
        { timeout: 15000, encoding: "utf8" }).trim();
      width = Number(w);
      if (!Number.isFinite(width)) width = null;
    } catch { /* 无 ffprobe：继续用 PIL 探 */ }
    if (width === null) {
      try {
        const w = execFileSync("python3", ["-c",
          "from PIL import Image; print(Image.open(r'" + src.replace(/'/g, "\\'") + "').size[0])"],
          { timeout: 15000, encoding: "utf8" }).trim();
        width = Number(w);
        if (!Number.isFinite(width)) width = null;
      } catch { /* 无 PIL：继续尝试直接缩放 */ }
    }
    if (width !== null && width <= THUMB_MAX_WIDTH) return { buf, resized: false };
    let ok = false;
    try {
      execFileSync("ffmpeg", ["-v", "error", "-y", "-i", src, "-vf",
        "scale=" + THUMB_MAX_WIDTH + ":-2", dst], { timeout: 15000, stdio: "ignore" });
      ok = fs.existsSync(dst);
    } catch { ok = false; }
    if (!ok) {
      try {
        execFileSync("python3", ["-c",
          "from PIL import Image; im=Image.open(r'" + src.replace(/'/g, "\\'") + "');"
          + "im.thumbnail((" + THUMB_MAX_WIDTH + ",100000));"
          + "im.save(r'" + dst.replace(/'/g, "\\'") + "', '" + fmt + "', quality=82)"],
          { timeout: 15000, stdio: "ignore" });
        ok = fs.existsSync(dst);
      } catch { ok = false; }
    }
    if (!ok) return null;
    return { buf: fs.readFileSync(dst), resized: true };
  } catch { return null; }
  finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
}
// 缩略图缓存键：原图相对路径＋mtimeMs＋大小 的 sha256；原图一改键就变，
// 旧缓存自然失效（旧文件留在磁盘缓存目录，可随目录整体清理）。
function thumbKeyFor(relPath, mtimeMs, size) {
  return crypto.createHash("sha256").update(relPath + "\0" + mtimeMs + "\0" + size, "utf8").digest("hex");
}
function thumbDiskPath(key, ext) { return path.join(THUMB_CACHE_DIR, key + ext.toLowerCase()); }
const thumbMem = new Map(); // key -> {buf, contentType, resized}，FIFO 上限
function thumbCacheStore(key, ext, entry) {
  try { fs.mkdirSync(THUMB_CACHE_DIR, { recursive: true }); } catch {}
  try { fs.writeFileSync(thumbDiskPath(key, ext), entry.buf); } catch {}
  try {
    fs.writeFileSync(thumbDiskPath(key, ext) + ".json",
      JSON.stringify({ resized: entry.resized, contentType: entry.contentType }));
  } catch {}
  thumbMem.set(key, entry);
  while (thumbMem.size > THUMB_MEM_MAX) thumbMem.delete(thumbMem.keys().next().value);
}
// 取缩略图：内存命中 → 磁盘命中 → 按需生成并双写缓存；
// 找不到文件、越权路径、非图片返回 null（路由回 404）。
function getThumbnail(relPath) {
  const full = resolveSafe(relPath);
  if (!full) return null;
  let st;
  try { st = fs.statSync(full); } catch { return null; }
  if (!st.isFile()) return null;
  const ext = path.extname(relPath).toLowerCase();
  if (!IMG_EXT.has(ext)) return null;
  const key = thumbKeyFor(relPath, st.mtimeMs, st.size);
  const mem = thumbMem.get(key);
  if (mem) return { buf: mem.buf, contentType: mem.contentType, resized: mem.resized, cache: "hit-mem" };
  const diskFile = thumbDiskPath(key, ext);
  try {
    const raw = fs.readFileSync(diskFile);
    const meta = JSON.parse(fs.readFileSync(diskFile + ".json", "utf8"));
    const entry = { buf: raw, contentType: meta.contentType || MIME[ext] || "application/octet-stream",
      resized: !!meta.resized };
    thumbMem.set(key, entry);
    while (thumbMem.size > THUMB_MEM_MAX) thumbMem.delete(thumbMem.keys().next().value);
    return { buf: entry.buf, contentType: entry.contentType, resized: entry.resized, cache: "hit-disk" };
  } catch { /* 磁盘未命中：继续生成 */ }
  let raw;
  try { raw = fs.readFileSync(full); } catch { return null; }
  const made = ext === ".png" ? pngThumbnail(raw) : externalThumbnail(raw, ext);
  const entry = made
    ? { buf: made.buf, contentType: MIME[ext] || "application/octet-stream", resized: made.resized }
    : { buf: raw, contentType: MIME[ext] || "application/octet-stream", resized: false };
  thumbCacheStore(key, ext, entry);
  return { buf: entry.buf, contentType: entry.contentType, resized: entry.resized, cache: "miss" };
}
function clearThumbCache() { thumbMem.clear(); return { ok: true, memEntries: 0 }; }
function thumbCacheStats() {
  return { memEntries: thumbMem.size, memMax: THUMB_MEM_MAX,
    dir: THUMB_CACHE_DIR, maxWidth: THUMB_MAX_WIDTH };
}

// 成员在岗统计（任务 #284，定时采样见任务 #318）：
// 每次 /api/state 刷新时，以及服务端 4 分钟定时器每节拍（sampleUptime，
// 与告警历史主动采样同一节拍），把各成员 lastSeen 记一笔采样进
// heartbeat-log.json（只追加，一行一个 JSON：{at, name, lastSeenAt}；
// at 为采样时刻，lastSeenAt 为该成员当时的 lastSeen，缺失记 null）。
// 局限：采样由服务端定时器驱动，无人打开控制台也采样。
// GET /api/member 返回该成员 uptime24h 与 uptime7d：采样窗口内，采样时刻与
// lastSeen 相距 ≤10 分钟（PRESENT_MS）的采样占该窗口内该成员全部采样的比例；
// 窗口内无采样返回 null。损坏的行（解析失败）读日志时直接跳过。
const UPTIME_DAY_MS = 24 * 60 * 60 * 1000;
function readHeartbeatLog() {
  try {
    return fs.readFileSync(HEARTBEAT_LOG_FILE, "utf8").split("\n")
      .filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return null; } })
      .filter((s) => s && typeof s === "object");
  } catch { return []; }
}
function appendHeartbeatSamples(agents, now) {
  if (!agents || !agents.length) return;
  // 只追加；写失败（磁盘满、权限）时静默跳过，不影响 /api/state 返回。
  const lines = agents.map((a) =>
    JSON.stringify({ at: new Date(now).toISOString(), name: a.name, lastSeenAt: a.lastSeenAt || null })).join("\n") + "\n";
  try { fs.appendFileSync(HEARTBEAT_LOG_FILE, lines); } catch {}
}
function memberUptime(name, windowMs, now) {
  const samples = readHeartbeatLog().filter((s) => s.name === name && Date.parse(s.at || 0) >= now - windowMs);
  if (!samples.length) return null;
  let present = 0;
  for (const s of samples) {
    const at = Date.parse(s.at || 0);
    const last = s.lastSeenAt ? Date.parse(s.lastSeenAt) : NaN;
    if (Number.isFinite(at) && Number.isFinite(last) && at - last <= PRESENT_MS) present++;
  }
  return present / samples.length;
}
// 成员心跳时间线（任务 #472）：GET /api/member 新增 heartbeatTimeline 与 gaps。
// 时间线取 heartbeat-log.json 里该成员最近 24 小时采样（与 uptime24h 同一窗口），
// 按采样时刻升序，每点 {at, present}；present 与 memberUptime 同一口径：
// 采样时刻 lastSeenAt 距采样时刻 ≤10 分钟（PRESENT_MS），lastSeenAt 缺失/无效记 false。
// gaps = 连续 present=false 的段，每段 {start, end, minutes}：start/end 为段首末
// 采样时刻，minutes 为两者之差（分钟，保留一位小数；单点段为 0）。
// 文件不存在、无该成员采样、或采样时刻无效时返回空数组，不报错；损坏的行读日志时已跳过。
function memberHeartbeatTimeline(name, now) {
  const samples = readHeartbeatLog()
    .filter((s) => s.name === name)
    .map((s) => ({ at: s.at ?? null, atMs: Date.parse(s.at || ""),
      lastMs: s.lastSeenAt ? Date.parse(s.lastSeenAt) : NaN }))
    .filter((s) => Number.isFinite(s.atMs) && s.atMs >= now - UPTIME_DAY_MS)
    .sort((a, b) => a.atMs - b.atMs);
  const heartbeatTimeline = samples.map((s) => ({ at: s.at,
    present: Number.isFinite(s.lastMs) && s.atMs - s.lastMs <= PRESENT_MS }));
  const gaps = [];
  let cur = null;
  for (const p of heartbeatTimeline) {
    if (!p.present) {
      if (!cur) cur = { start: p.at, end: p.at };
      else cur.end = p.at;
    } else if (cur) { gaps.push(cur); cur = null; }
  }
  if (cur) gaps.push(cur);
  return { heartbeatTimeline,
    gaps: gaps.map((g) => ({ start: g.start, end: g.end,
      minutes: Math.round((Date.parse(g.end) - Date.parse(g.start)) / 6000) / 10 })) };
}
// 成员档案（任务 #288）：档案只存控制台目录 profiles.json（数组，每条
// {name, displayName, position, duty, updatedAt}；name 为系统名，唯一）。
// 职位预设见 PROFILE_POSITIONS，可自定义（任意非空字符串都接受）。
// profileView 返回成员墙与详情共用的显示名与职位：未设档案时显示系统名，职位为 null。
function readProfiles() {
  try {
    const v = JSON.parse(fs.readFileSync(PROFILES_FILE, "utf8"));
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
function writeProfiles(list) {
  writeJsonAtomic(PROFILES_FILE, list);
}
function profileByName(list, name) {
  return list.find((p) => p.name === name) || null;
}
// 任务 #937：成员账号信息字段（账号名/助手名/Muse Mail 及开通状态/
// 浏览器 profile·端口/加入日期）。已知值作种子默认值，profiles.json 里
// 存过的值（含显式 null=未记录）优先；未确认的一律 null 显示未记录，不编造。
// 禁止存登录密码/令牌：POST 见下方校验，字段表里没有这两项。
const PROFILE_ACCOUNT_FIELDS = ["accountName", "assistantName", "museMail",
  "museMailStatus", "browserProfile", "joinedDate"];
const KNOWN_MEMBER_ACCOUNTS = {
  "chovy": { accountName: null, assistantName: "Chovy",
    museMail: "chovy@muse.ai", museMailStatus: null,
    browserProfile: null, joinedDate: null },
  "worker-01": { accountName: null, assistantName: "Muse",
    museMail: "chovy-worker-01@muse.ai", museMailStatus: "已开通",
    browserProfile: "9222/6081", joinedDate: null },
  "worker-02": { accountName: null, assistantName: "Muse",
    museMail: null, museMailStatus: "未开通",
    browserProfile: "9223/6080", joinedDate: null },
};
function profileAccount(name, p) {
  const seed = KNOWN_MEMBER_ACCOUNTS[name] || {};
  const out = {};
  for (const k of PROFILE_ACCOUNT_FIELDS)
    out[k] = p && Object.prototype.hasOwnProperty.call(p, k) ? (p[k] ?? null)
      : (seed[k] ?? null);
  return out;
}
function profileView(name, list) {
  const p = profileByName(list || readProfiles(), name);
  return { displayName: (p && p.displayName) || name,
    position: (p && p.position) || null, account: profileAccount(name, p) };
}
// 成员暂停派活（任务 #363）：停派状态只存控制台目录 dispatch-pause.json
// （数组，每条 {name, pausedAt, by}；name 为系统名，唯一）。文件不存在或
// 内容无效时视为空数组；未在表里的成员视为未停派（dispatchPaused 为 false）。
function readDispatchPause() {
  try {
    const v = JSON.parse(fs.readFileSync(DISPATCH_PAUSE_FILE, "utf8"));
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
function writeDispatchPause(list) {
  writeJsonAtomic(DISPATCH_PAUSE_FILE, list);
}
function dispatchPauseByName(list, name) {
  return list.find((r) => r.name === name) || null;
}
function isDispatchPaused(name, list) {
  return !!dispatchPauseByName(list || readDispatchPause(), name);
}
// 设/取消停派：返回 {changed, paused, record}；record 为停派记录，取消时为 null。
// 已是目标状态时不写文件（changed 为 false），调用方不记审计。
function setDispatchPaused(name, paused, by) {
  const list = readDispatchPause();
  const old = dispatchPauseByName(list, name);
  if (paused && old) return { changed: false, paused: true, record: old };
  if (!paused && !old) return { changed: false, paused: false, record: null };
  let record = null;
  if (paused) {
    record = { name, pausedAt: new Date().toISOString(), by: by || "总管" };
    list.push(record);
  } else {
    list.splice(list.indexOf(old), 1);
  }
  writeDispatchPause(list);
  return { changed: true, paused, record };
}
// 用量自动停派（主人 2026-12-03 定）：除总管外，任一成员本周用量到
// usage.json 的 pause_at_pct（缺省 95）即自动触发 #363 的停派开关，效果
// 与手动停派一致（自动改派排除、手动/模板派发回 409、派活守门拦截）。
// 自动停派的记录 by 记 AUTO_PAUSE_BY；用量回落到线下（周重置后自报新值）
// 时只自动恢复 by 为 AUTO_PAUSE_BY 的记录，手动停派永不自动恢复。
// buildAlerts 每次计算时执行一次；返回本次发生的变更列表（供测试断言）。
const AUTO_PAUSE_BY = "auto-usage";
function applyUsageAutoPause(nowMs) {
  const usage = readUsage();
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const pauseAt = typeof usage.pause_at_pct === "number" ? usage.pause_at_pct : 95;
  const changes = [];
  for (const m of usage.members || []) {
    if (!m || typeof m.name !== "string") continue;
    if (m.name === "chovy" || m.role === "总管") continue;
    if (typeof m.week_pct !== "number") continue;
    const rec = dispatchPauseByName(readDispatchPause(), m.name);
    // 任务 #1176（#1172 移植）：过期旧值不自动停派；已自动停派且
    // 数据过期/已过重置的，视为回落自动恢复（手动停派永不自动
    // 恢复，不变）。
    if (!isUsageStale(m, now) && m.week_pct >= pauseAt) {
      if (!rec) {
        const r = setDispatchPaused(m.name, true, AUTO_PAUSE_BY);
        if (r.changed) {
          appendAudit("member.dispatch-paused", `member:${m.name}`,
            `本周用量 ${m.week_pct}% 到自动停派线 ${pauseAt}%`, AUTO_PAUSE_BY);
          changes.push({ name: m.name, paused: true, week_pct: m.week_pct });
        }
      }
    } else if (rec && rec.by === AUTO_PAUSE_BY) {
      const r = setDispatchPaused(m.name, false, AUTO_PAUSE_BY);
      if (r.changed) {
        appendAudit("member.dispatch-resumed", `member:${m.name}`,
          `本周用量 ${m.week_pct}% 回落到自动停派线 ${pauseAt}% 以下`, AUTO_PAUSE_BY);
        changes.push({ name: m.name, paused: false, week_pct: m.week_pct });
      }
    }
  }
  return changes;
}
// 成员 SOUL（任务 #312）：souls.json 存数组，每成员一条
// {name, soul, status, taskId, dispatchedAt, effectiveAt, updatedAt}，
// status 为“未下发”/“待确认”/“已生效”；文件不存在或内容无效时视为空数组。
// 保存新 SOUL 后状态回到“未下发”（旧下发任务不再对应新文本），最近下发时间
// dispatchedAt 保留为历史；文本不变的重复保存不改状态、不记审计。
function readSouls() {
  try {
    const v = JSON.parse(fs.readFileSync(SOULS_FILE, "utf8"));
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
function writeSouls(list) {
  writeJsonAtomic(SOULS_FILE, list);
}
function soulByName(list, name) {
  return list.find((r) => r.name === name) || null;
}
function soulView(rec, name) {
  if (!rec) return { name: name || "", soul: "", status: "未下发", taskId: null,
    dispatchedAt: null, lastDispatchedAt: null, effectiveAt: null, updatedAt: null };
  return { name: rec.name, soul: rec.soul || "", status: rec.status || "未下发",
    taskId: rec.taskId ?? null, dispatchedAt: rec.dispatchedAt ?? null,
    lastDispatchedAt: rec.dispatchedAt ?? null, effectiveAt: rec.effectiveAt ?? null,
    updatedAt: rec.updatedAt ?? null };
}
// 任务 #358：成员专属任务识别——标题以「SOUL 更新：」开头的任务只由原
// 指派成员执行，绝不能自动改派或手动改派给别人（#355/#356 实测：SOUL 下发
// 任务被自动改派给另一成员，差点把别人的 SOUL 写进自己文件）。
function isSoulTask(t) {
  return typeof (t && t.title) === "string" && t.title.startsWith("SOUL 更新：");
}
// 下发任务正文：含新 SOUL 全文，成员把 SOUL 写入自己的设定文件后回执。
function soulDispatchBody(name, soul) {
  return `此任务只由 ${name} 执行；如果你不是 ${name}，不要执行，立即回报。\n\nSOUL 下发：请把以下 SOUL 全文写入你自己的设定文件（SOUL.md），完成后回执。\n\n新 SOUL 全文：\n---\n${soul}\n---\n\n回执：写入并确认生效后，把本任务标为完成（或回复“SOUL 已生效”），控制台会把 ${name} 的 SOUL 状态置为已生效。`;
}
// 回执处理：下发任务已完成时把状态置已生效并记时间、记一条 soul.receipt 审计。
// 只处理 status 为“待确认”且 taskId 相符的记录；其余情况返回 null（不改动）。
function markSoulEffective(name, task, via) {
  const list = readSouls();
  const rec = soulByName(list, name);
  if (!rec || rec.status !== "待确认" || rec.taskId !== task.id) return null;
  const now = new Date().toISOString();
  rec.status = "已生效";
  rec.effectiveAt = (task.updatedAt && Date.parse(task.updatedAt))
    ? task.updatedAt : now;
  rec.updatedAt = now;
  writeSouls(list);
  appendAudit("soul.receipt", `member:${name}`,
    `成员回执${via ? `（${via}）` : ""}：SOUL 下发任务 #${task.id} 已完成，SOUL 已生效`, "系统");
  return rec;
}
// GET /api/soul 时自动核对：待确认的下发任务已在中转完成，即按回执处理。
function refreshSoulStatus(name) {
  const rec = soulByName(readSouls(), name);
  if (!rec || rec.status !== "待确认" || !rec.taskId) return rec;
  const d = readData();
  const task = (d.tasks || []).find((t) => t.id === rec.taskId);
  if (task && task.status === "done") return markSoulEffective(name, task, "自动核对");
  return rec;
}
// 任务 #564：relayFiles 列表/摘要/分页（只供 buildState 与 GET /api/files 用）。
// 列表按名字排序，保证分页稳定；单项形状与 v61 的 /api/state 数组项一致。
function relayFilesList(d) {
  return Object.entries((d && d.files) || {}).map(([name, v]) => ({
    name, bytes: typeof v === "number" ? v : (v && v.bytes) || null,
    updatedBy: (v && v.updatedBy) || null, updatedAt: (v && v.updatedAt) || null }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
function relayFilesSummary(d) {
  const list = relayFilesList(d);
  let totalBytes = null;
  for (const f of list) {
    if (typeof f.bytes === "number") totalBytes = (totalBytes || 0) + f.bytes;
  }
  return { total: list.length, totalBytes };
}
function relayFilesPage(d, limitRaw, offsetRaw) {
  let limit = Number(limitRaw);
  if (limitRaw === null || limitRaw === undefined || !Number.isFinite(limit) || limit < 1) limit = 50;
  limit = Math.min(Math.floor(limit), 200);
  let offset = Number(offsetRaw);
  if (offsetRaw === null || offsetRaw === undefined || !Number.isFinite(offset) || offset < 0) offset = 0;
  offset = Math.floor(offset);
  const list = relayFilesList(d);
  const summary = relayFilesSummary(d);
  return { total: summary.total, totalBytes: summary.totalBytes,
    limit, offset, files: list.slice(offset, offset + limit) };
}
// 任务 #634：把 buildState 的主体抽成 buildStateFromData(d, …)，
// 同步 buildState 仍走 readDataCached（快照，行为不变，供旧测试与其它路径用），
// 异步 buildStateLive 走 readDataLive（journal 新时实时覆盖热字段）。
function buildStateFromData(d, urgencyFilter) {
  const now = Date.now();
  const profiles = readProfiles();
  const pauseList = readDispatchPause(); // #363：成员墙带停派标记
  const claimAt = {};
  for (const e of d.events || []) {
    if (e.type === "task.claim" && typeof e.summary === "string") {
      const m = e.summary.match(/^task #(\d+) claimed by (.+)$/);
      if (m) claimAt[Number(m[1])] = e.at;
    }
  }
  const tasks = d.tasks || [];
  // console 是控制台程序自己的中转身份（评审留言、自动改派、心跳都以它
  // 的名义执行），不是成员，不进成员墙与在岗计数（主人 2026-12-03 问起后定）。
  const agents = (d.agents || []).filter((a) => !isArchived(a) && a.name !== CONSOLE_AGENT).map((a) => {
    const last = Date.parse(a.lastSeenAt || 0);
    const current = tasks.filter((t) => t.status === "claimed" && t.claimedBy === a.name)
      .map((t) => ({ id: t.id, title: t.title, claimedAt: claimAt[t.id] || t.updatedAt }));
    const pv = profileView(a.name, profiles);
    // #362：成员墙也要头像——/api/state 的成员带上 avatarUrl（与 /api/member 同一约定，
    // 未设为空串），总览卡片才能渲染真实头像，不再只显示字母占位。
    return { name: a.name, role: a.role, displayName: pv.displayName, position: pv.position,
             account: pv.account,
             avatarUrl: avatarUrlFor(a.name),
             dispatchPaused: isDispatchPaused(a.name, pauseList), // #363：停派中的成员照常显示，只加标记
             joinedAt: a.joinedAt, lastSeenAt: a.lastSeenAt,
             online: now - last <= ONLINE_MS, present: now - last <= PRESENT_MS,
             currentTasks: current };
  });
  const reviews = readReviewsCounted(); // #554：reviews.json 每请求只读一次
  const done = tasks.filter((t) => t.status === "done")
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 20)
    .map((t) => ({ id: t.id, title: t.title, assignee: t.assignee, claimedBy: t.claimedBy,
      createdAt: t.createdAt, claimedAt: claimAt[t.id] || null, completedAt: t.updatedAt,
      claimSecs: claimAt[t.id] ? Math.round((Date.parse(claimAt[t.id]) - Date.parse(t.createdAt)) / 1000) : null,
      workSecs: claimAt[t.id] ? Math.round((Date.parse(t.updatedAt) - Date.parse(claimAt[t.id])) / 1000) : null,
      result: (t.result || "").slice(0, 120),
      review: reviewOf(reviews, t.id) }));
  const relayFiles = relayFilesSummary(d); // #564：只返摘要，全量列表走 GET /api/files
  return { now: new Date(now).toISOString(), seq: d.seq, workspace: d.workspace || null,
    agents,
    counts: { queued: tasks.filter((t) => t.status === "queued").length,
      claimed: tasks.filter((t) => t.status === "claimed").length,
      done: tasks.filter((t) => t.status === "done").length,
      cancelled: tasks.filter((t) => t.status === "cancelled").length, total: tasks.length },
    queued: tasks.filter((t) => t.status === "queued")
      .map((t) => ({ id: t.id, title: t.title, assignee: t.assignee, createdAt: t.createdAt })),
    claimed: tasks.filter((t) => t.status === "claimed")
      .map((t) => ({ id: t.id, title: t.title, assignee: t.assignee, claimedBy: t.claimedBy,
        createdAt: t.createdAt, claimedAt: claimAt[t.id] || t.updatedAt, claimExpiresAt: t.claimExpiresAt || null })),
    done, relayFiles,
    messages: sortMessages((d.messages || [])
      .filter((m) => !urgencyFilter || urgencyOf(m) === urgencyFilter))
      .slice(0, 10).map((m) => ({ id: m.id, from: m.from, to: m.to || null, at: m.createdAt,
        body: (m.body || m.text || "").slice(0, 200), urgency: urgencyOf(m) })),
    events: (d.events || []).slice(-25).map((e) => ({ seq: e.seq, at: e.at, actor: e.actor, type: e.type, summary: e.summary })),
    usage: readUsage(),
    wsRoot: wsList("") || [] };
}
function buildState(urgencyFilter) {
  return buildStateFromData(readDataCached(), urgencyFilter); // #554：解析结果缓存，文件不变不再重读 91MB
}
async function buildStateLive(urgencyFilter) {
  return buildStateFromData(await readDataLive(), urgencyFilter);
}

// 任务 #705：控制台 /api/state 差量模式（客户端带上次 seq，无新事件只回小响应）。
// parseSinceSeq：只接受非负整数（字符串 "3598" 与 "3598.0" 均可）；
// 非数字、负数、非整数、空串均视为未带（null），调用方回全量。
// buildStateDelta(sinceSeq, urgencyFilter)：
//   sinceSeq 为 null → 与 buildState 逐字节一致的全量（不带 changed 字段）；
//   sinceSeq >= 当前 seq → { seq, changed: false } 小响应（无新事件，或未来 seq）；
//   sinceSeq < 当前 seq → 全量（含新增内容，一次刷新即见新任务）。
// 小响应不含任何全量字段；差量命中时不构建全量。
function parseSinceSeq(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) return null;
  return n;
}
function buildStateDelta(sinceSeq, urgencyFilter) {
  const d = readDataCached();
  if (sinceSeq !== null && sinceSeq !== undefined && typeof d.seq === "number" && sinceSeq >= d.seq) {
    return { seq: d.seq, changed: false };
  }
  return buildStateFromData(d, urgencyFilter);
}
async function buildStateDeltaLive(sinceSeq, urgencyFilter) {
  const d = await readDataLive();
  if (sinceSeq !== null && sinceSeq !== undefined && typeof d.seq === "number" && sinceSeq >= d.seq) {
    return { seq: d.seq, changed: false };
  }
  return buildStateFromData(d, urgencyFilter);
}

// 告警：成员无动静、任务卡住/排队超时、用量到线、用量突增（#351）、
// 用量增速（#814）、租约将过期、共享区文件数配额（#640）。
// 阈值与 DESIGN.md 总管监督一致：成员 40 分钟没动静、领取后 30 分钟没更新、排队超 15 分钟；
// 用量警戒线取 usage.json 的 alert_at_pct（80%）。
// 任务 #640：共享区文件数配额——文件数取自中转数据 files 段的条目数
// （与 bus_status 的 files 字段同一口径：state.files 的键数；computeAlerts
// 已读入该数据，不另调 workspace_list_files、不新增网络调用）。
// 上限与阈值取自服务端配置（与 GhostBus 服务端的 GHOSTBUS_MAX_FILES 保持
// 一致；上限可能再调，不得写死）：
//   GHOSTBUS_MAX_FILES（默认 2000）：文件数上限；
//   GHOSTBUS_QUOTA_WARN_PCT（默认 80）：达上限 80% 时 warning；
//   GHOSTBUS_QUOTA_CRIT_PCT（默认 95）：达上限 95% 时 critical。
// 非法值（非数字、<= 0）回落到默认值。
function quotaEnv(name, fallback) {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}
// 设定依据（主人2026-12-15令）：共享区日增约300文件，保留约60天任务产出
// 需约18000，现网GHOSTBUS_MAX_FILES=20000，磁盘余100G、数据文件71MB，
// 文件数上限只防失控堆积不做日常清理闸门。旧默认2000无场景依据且与
// 服务端3000不一致，天天误报critical，已废。
const QUOTA_MAX_FILES = quotaEnv("GHOSTBUS_MAX_FILES", 20000);
const QUOTA_WARN_PCT = quotaEnv("GHOSTBUS_QUOTA_WARN_PCT", 80);
const QUOTA_CRIT_PCT = quotaEnv("GHOSTBUS_QUOTA_CRIT_PCT", 95);
const SILENT_MS = 40 * 60 * 1000;
const STUCK_MS = 30 * 60 * 1000;
const QUEUED_MS = 15 * 60 * 1000;
const LEASE_WARN_MS = 30 * 60 * 1000;
// 任务 #741：频道讨论串停滞阈值（小时）：串内最后一条消息距今超此时
// 判停滞；频道串摘要（summarizeChannelThread / buildChannelThreadView）
// 与 /api/alerts 的 thread-stale 告警共用此一处常量，不在别处另写 24。
const STALE_THREAD_HOURS = 24;
// 任务 #309：只算当前告警集，不写历史（供 buildAlerts 与主动采样共用）。
// 任务 #639：computeAlerts 抽成 computeAlertsFromData(d, usage)（纯函数，
// 只算不读），同步 computeAlerts() 保持原行为（读快照）；新增
// computeAlertsLive()（await readDataLive()）供 /api/alerts 走实时分支。
// 告警阈值、排序与指纹口径（见 alertFingerprint）一律不变。
function computeAlertsFromData(d, usage, nowMs) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const alertAt = usage.alert_at_pct || 80;
  const alerts = [];
  const claimAt = {};
  for (const e of d.events || []) {
    if (e.type === "task.claim" && typeof e.summary === "string") {
      const m = e.summary.match(/^task #(\d+) claimed by (.+)$/);
      if (m) claimAt[Number(m[1])] = e.at;
    }
  }
  for (const a of d.agents || []) {
    if (a.role !== "worker" || isArchived(a)) continue;
    const last = Date.parse(a.lastSeenAt || 0);
    if (!last || now - last > SILENT_MS)
      alerts.push({ level: "critical", kind: "member-silent", agent: a.name,
        title: `成员 ${a.name} 超 ${Math.round(SILENT_MS / 60000)} 分钟没动静`,
        detail: `最近出现 ${a.lastSeenAt || "无记录"}，心跳与任务活动均已停`, at: a.lastSeenAt || null });
  }
  for (const m of usage.members || []) {
    if (typeof m.week_pct !== "number") continue;
    // 任务 #1176（#1172 移植）：过期数据（超 24 小时/已过重置/asof
    // 解析不了）不触发用量到线与接近告警——旧周值不再报严重。
    if (isUsageStale(m, now)) continue;
    // 任务 #482：到线告警带 weekPct 进指纹（见 alertFingerprint），用量
    // 变化后是新指纹、可重新出现；同一数值指纹不变。
    if (m.week_pct >= alertAt) {
      const pauseAt = typeof usage.pause_at_pct === "number" ? usage.pause_at_pct : 95;
      alerts.push({ level: "critical", kind: "usage-line", agent: m.name,
        weekPct: m.week_pct,
        title: `成员 ${m.name} 本周用量 ${m.week_pct}% 已到警戒线 ${alertAt}%`,
        detail: `数据时间 ${m.asof || "未知"}，重置 ${m.reset || "未知"}；` +
          (m.week_pct >= pauseAt ? `已自动停派（自动停派线 ${pauseAt}%）` : `到 ${pauseAt}% 自动停派`), at: m.asof || null });
    }
    // 任务 #479：接近告警带 weekPct 进指纹（见 alertFingerprint），用量
    // 变化后是新指纹、可重新出现；同一数值指纹不变。
    else if (m.week_pct >= alertAt - 10)
      alerts.push({ level: "warning", kind: "usage-near", agent: m.name,
        weekPct: m.week_pct,
        title: `成员 ${m.name} 本周用量 ${m.week_pct}%，接近警戒线 ${alertAt}%`,
        detail: `数据时间 ${m.asof || "未知"}，重置 ${m.reset || "未知"}`, at: m.asof || null });
  }
  // 任务 #834：用量预测触线——复用 #824 的 computeUsageForecast：forecast
  // 有值且增速为正、预测值在重置前触 warn 线（缺省 80%）出 warning、触
  // stop 线（缺省 95%）出 critical（kind usage-forecast，同一成员只出
  // 一条，触 95% 时不出重复的 warning）；forecast 为 null 或增速 ≤0
  // 不告警。阈值取预测结果的 warnPct/stopPct，与 #824 同一口径。
  // 指纹带预测值（见 alertFingerprint 的 #834 口径，沿 #425/#814 用量
  // 突增/增速带值口径）：清掉后预测值变化是新指纹、可重新出现，同一
  // 预测值指纹不变、不重复推。
  {
    const fc = computeUsageForecast(usage, now);
    const staleNames = new Set((usage.members || [])
      .filter((m) => m && isUsageStale(m, now)).map((m) => m.name));
    for (const f of fc.members) {
      if (!f || typeof f.forecast !== "number") continue;
      if (staleNames.has(f.member)) continue; // #1176 过期不预测告警
      if (!(f.ratePerHour > 0)) continue;
      if (!f.willHit80 && !f.willHit95) continue;
      const is95 = f.willHit95;
      const line = is95 ? fc.stopPct : fc.warnPct;
      alerts.push({ level: is95 && ((f.hoursTo95 !== null && f.hoursTo95 <= 48) || f.current >= 80) ? "critical" : "warning", kind: "usage-forecast",
        agent: f.member, forecastPct: f.forecast, ratePerHour: f.ratePerHour,
        hoursToReset: f.hoursToReset, reset: f.reset,
        title: `成员 ${f.member} 按当前增速，重置前用量预计到 ${f.forecast}%，将触 ${line}% 线`,
        detail: `当前 ${f.current}%，增速 ${f.ratePerHour}%/小时，重置 ${f.reset || "未知"}（约 ${f.hoursToReset} 小时后）；预测值 ${f.forecast}% 已触 ${line}% 线`,
        at: null });
    }
  }
  // 任务 #351：用量突增——usage.json 的 history 里，任一成员最新记录点较上
  // 一记录点上涨超 10 个百分点时报一条 warning（kind 用量突增，含成员名、
  // 上涨点数、起止值）；上涨 ≤10 点、持平或下降、记录点不足两个时不报警。
  // 只读 history，不改 critical 逻辑与 alert_push 去重（指纹 level:kind:agent
  // 已区分新 kind；history 缺失或脏记录时跳过，不报错）。
  // 任务 #425：突增指纹另带起止值（见 alertFingerprint），清掉上一跳后
  // 新一跳是新指纹、可重新出现；同一跳指纹不变，不重复推。
  // 最新点按 recorded_at（ISO，可解析）排序取最后两点；无 recorded_at 时
  // 按台账追加顺序（asof 是自由文本，不可解析，不用它排序）。
  const SPIKE_POINTS = 10; // 实测点距≤2h涨幅最大11点，>10多为隔夜补报（2026-12-15审计）；判定带点距条件，长间隔豁免。
  const SPIKE_MAX_GAP_MS = 2 * 3600 * 1000; // 点距上限2h：忙时涨速1-2点/h，2h内涨>10才是真突增。
  const spikeByMember = new Map();
  for (const h of usage.history || []) {
    if (!h || typeof h.member !== "string" || typeof h.week_pct !== "number") continue;
    if (!spikeByMember.has(h.member)) spikeByMember.set(h.member, []);
    spikeByMember.get(h.member).push(h);
  }
  for (const [name, points] of spikeByMember) {
    if (points.length < 2) continue;
    // 任务 #1176（#1172 移植）：成员行已过期时突增不告警（旧周跳变
    // 不再报）。
    const spikeRow = (usage.members || []).find((m) => m && m.name === name);
    if (spikeRow && isUsageStale(spikeRow, now)) continue;
    const ordered = [...points].sort((a, b) =>
      (Date.parse(a.recorded_at || 0) || 0) - (Date.parse(b.recorded_at || 0) || 0));
    const prev = ordered[ordered.length - 2];
    const latest = ordered[ordered.length - 1];
    const rise = latest.week_pct - prev.week_pct;
    const gapMs = (Date.parse(latest.recorded_at || 0) || 0) - (Date.parse(prev.recorded_at || 0) || 0);
    if (rise > SPIKE_POINTS && gapMs > 0 && gapMs <= SPIKE_MAX_GAP_MS)
      alerts.push({ level: "warning", kind: "用量突增", agent: name,
        spikeFrom: prev.week_pct, spikeTo: latest.week_pct,
        title: `成员 ${name} 本周用量突增 ${rise} 个百分点（${prev.week_pct}% → ${latest.week_pct}%）`,
        detail: `上一记录点 ${prev.week_pct}%（${prev.asof || prev.recorded_at || "未知"}），最新 ${latest.week_pct}%（${latest.asof || latest.recorded_at || "未知"}）`,
        at: latest.recorded_at || latest.asof || null });
  }
  // 任务 #814：用量增速——usage.json 的 history 里，同一成员 24 小时内
  // week_pct 涨 ≥15 个百分点时报一条 warning（kind 用量增速，含成员名、
  // 上涨点数、起止值）；24 小时窗口按 recorded_at 计，以最新记录点为
  // 锚，取窗口内最早一点与最新点比较；涨 <15 点、持平或下降、窗口内
  // 只有一点、最新点无 recorded_at 时不报警。三号成员一视同仁。
  // 只读 history，不改 80%/95% 线逻辑与 alert_push 去重（指纹
  // level:kind:agent 带起止值，沿 #425 同款口径：清掉上一跳后新一跳
  // 是新指纹、可重新出现；同一跳指纹不变，不重复推）。
  const GROWTH_POINTS = 20; // 实测24h涨≥15为满负荷日常态（worker-02 27/50点触发），改20降噪；区间18-25（2026-12-15审计）。
  const GROWTH_WINDOW_MS = 24 * 3600 * 1000;
  for (const [name, points] of spikeByMember) {
    if (points.length < 2) continue;
    // 任务 #1176：成员行已过期时增速不告警（与突增同口径；#1172
    // v114 未守增速段，本次移植补齐，免旧周增速告警常驻）。
    const growthRow = (usage.members || []).find((m) => m && m.name === name);
    if (growthRow && isUsageStale(growthRow, now)) continue;
    const ordered = [...points].sort((a, b) =>
      (Date.parse(a.recorded_at || 0) || 0) - (Date.parse(b.recorded_at || 0) || 0));
    const latest = ordered[ordered.length - 1];
    const latestMs = Date.parse(latest.recorded_at || 0) || 0;
    if (!latestMs) continue;
    const inWindow = ordered.filter((p) => {
      const ms = Date.parse(p.recorded_at || 0) || 0;
      return ms && latestMs - ms <= GROWTH_WINDOW_MS;
    });
    if (inWindow.length < 2) continue;
    const earliest = inWindow[0];
    const rise = latest.week_pct - earliest.week_pct;
    if (rise >= GROWTH_POINTS)
      alerts.push({ level: "warning", kind: "用量增速", agent: name,
        spikeFrom: earliest.week_pct, spikeTo: latest.week_pct,
        title: `成员 ${name} 本周用量 24 小时内上涨 ${rise} 个百分点（${earliest.week_pct}% → ${latest.week_pct}%）`,
        detail: `24 小时内从 ${earliest.week_pct}%（${earliest.asof || earliest.recorded_at || "未知"}）涨到 ${latest.week_pct}%（${latest.asof || latest.recorded_at || "未知"}）`,
        at: latest.recorded_at || latest.asof || null });
  }
  for (const t of d.tasks || []) {
    if (t.status === "queued" && now - Date.parse(t.createdAt) > QUEUED_MS)
      alerts.push({ level: "warning", kind: "task-queued-long", agent: t.assignee,
        title: `任务 #${t.id} 排队超 ${Math.round(QUEUED_MS / 60000)} 分钟未被领取`,
        detail: `${t.title}，指派 ${t.assignee}，派发于 ${t.createdAt}`, at: t.createdAt });
    if (t.status === "claimed") {
      const cAt = claimAt[t.id] || t.updatedAt;
      if (now - Date.parse(cAt) > STUCK_MS)
        alerts.push({ level: "warning", kind: "task-stuck", agent: t.claimedBy || t.assignee,
          title: `任务 #${t.id} 领取后超 ${Math.round(STUCK_MS / 60000)} 分钟无完成`,
          detail: `${t.title}，领取者 ${t.claimedBy || t.assignee}，领取于 ${cAt}`, at: cAt });
      if (t.claimExpiresAt && Date.parse(t.claimExpiresAt) - now < LEASE_WARN_MS && Date.parse(t.claimExpiresAt) > now)
        alerts.push({ level: "warning", kind: "lease-expiring", agent: t.claimedBy || t.assignee,
          title: `任务 #${t.id} 租约 ${Math.max(0, Math.round((Date.parse(t.claimExpiresAt) - now) / 60000))} 分钟后过期`,
          detail: `${t.title}，领取者 ${t.claimedBy || t.assignee}`, at: t.claimExpiresAt });
    }
  }
  // 任务 #741：频道讨论串停滞——d.messages 里每串最后活动时间距今超
  // STALE_THREAD_HOURS 小时，出一条 warning（kind thread-stale，含频道、
  // 串号、最后活动时间、静默小时数）。指纹带频道名与串号（如
  // warning:thread-stale:algorithms:806，见 alertFingerprint 的 #716
  // 口径：自带 fingerprint 直接用）；每次计算都从消息重算，串里有新回复
  // 后下一次计算即不再停滞，不依赖清除记录。只读 d.messages，不改其他
  // 告警逻辑。
  for (const t of channelThreadActivity(d.messages || [])) {
    const lastMs = Date.parse(t.lastActivityAt);
    const silentMs = now - lastMs;
    if (silentMs > STALE_THREAD_HOURS * 3600 * 1000) {
      const silentHours = Math.floor(silentMs / 3600000);
      alerts.push({ level: "warning", kind: "thread-stale", agent: "console",
        channel: t.channel, thread: t.thread, lastActivityAt: t.lastActivityAt, silentHours,
        fingerprint: `warning:thread-stale:${t.channel}:${t.thread}`,
        title: `频道「${t.channel}」讨论串 #${t.thread} 已静默 ${silentHours} 小时`,
        detail: `最后活动 ${t.lastActivityAt}，超 ${STALE_THREAD_HOURS} 小时无新回复`,
        at: t.lastActivityAt });
    }
  }
  // 任务 #640：共享区文件数配额告警——files 段条目数达上限 80% 时 warning、
  // 95% 时 critical；低于阈值不报警。计数取 d.files 的键数（与 bus_status
  // 的 files 字段同一口径：同一份 state.files；computeAlerts 已读入该数据，
  // 本函数不另调 workspace_list_files。实时路径的 d.files 自 #1192 起由
  // readDataLive 以 workspace_list_files 覆盖，同步路径仍为快照 files）。
  // agent 用 console（系统级告警，无归属成员）；计数进指纹（见
  // alertFingerprint），清掉后计数再涨是新指纹、可重新出现，同一计数
  // 指纹不变、不重复推（见 #425/#479 教训）。
  const fileCount = Object.keys(d.files || {}).length;
  const filePct = QUOTA_MAX_FILES > 0 ? (fileCount / QUOTA_MAX_FILES) * 100 : 0;
  const filePct1 = Math.round(filePct * 10) / 10;
  if (filePct >= QUOTA_CRIT_PCT) {
    // #1180：超上限（>100%）时旧文案自相矛盾——「139.8% 已达上限
    // 95%」「再涨 -795 个即触顶」（#1173 高严重度）。超限改报
    // 已超上限 X 个；恰达上限报已触顶；95%~100% 之间保留原口径，
    // 再涨数恒为正。指纹口径不变（仍带 fileCount）。
    const over = fileCount - QUOTA_MAX_FILES;
    const quotaTitle = over > 0
      ? `共享区文件数 ${fileCount}/${QUOTA_MAX_FILES}（${filePct1}%）已超上限 ${over} 个`
      : over === 0
        ? `共享区文件数 ${fileCount}/${QUOTA_MAX_FILES}（${filePct1}%）已达上限`
        : `共享区文件数 ${fileCount}/${QUOTA_MAX_FILES}（${filePct1}%）已达上限 ${QUOTA_CRIT_PCT}%`;
    const quotaDetail = over > 0
      ? `文件数达上限的 ${filePct1}%，已超上限 ${over} 个文件（上限 ${QUOTA_MAX_FILES}）；请归档或迁出冷文件，见任务 #637`
      : over === 0
        ? `文件数达上限的 ${filePct1}%，已触顶（上限 ${QUOTA_MAX_FILES}）；请归档或迁出冷文件，见任务 #637`
        : `文件数达上限的 ${filePct1}%，再涨 ${QUOTA_MAX_FILES - fileCount} 个文件即触顶（上限 ${QUOTA_MAX_FILES}）；请归档或迁出冷文件，见任务 #637`;
    alerts.push({ level: "critical", kind: "workspace-quota", agent: "console",
      fileCount, fileMax: QUOTA_MAX_FILES, filePct: filePct1,
      title: quotaTitle, detail: quotaDetail, at: null });
  }
  else if (filePct >= QUOTA_WARN_PCT)
    alerts.push({ level: "warning", kind: "workspace-quota", agent: "console",
      fileCount, fileMax: QUOTA_MAX_FILES, filePct: filePct1,
      title: `共享区文件数 ${fileCount}/${QUOTA_MAX_FILES}（${filePct1}%）接近上限`,
      detail: `文件数达上限的 ${filePct1}%，上限 ${QUOTA_MAX_FILES}；达 ${QUOTA_CRIT_PCT}% 时报 critical`,
      at: null });
  // 任务 #716：共享工作区密钥扫描命中——fleet-ws 写的 .scan-secret-hits.json
  // 里每条命中在 /api/alerts 出一条 warning（含路径与命中特征名）；写入本身
  // 未被拦截，告警只提示检查并轮换相关密钥。fingerprint 带路径与命中时间，
  // 使不同命中在告警历史里各成一条。
  for (const h of readScanHits().slice(-MAX_SCAN_ALERTS)) {
    const features = h.features.join("、");
    alerts.push({ level: "warning", kind: "scan.secret-hit", agent: "fleet-ws",
      // #1180：path 单独成字段供历史记录与界面显示文件名（不含密钥值）
      path: h.path,
      fingerprint: `warning:scan.secret-hit:${h.path}:${h.at}`,
      title: `共享工作区文件 ${h.path} 疑似含密钥（${features}）`,
      detail: `写入于 ${h.at}，文件 ${typeof h.size === "number" ? h.size : "未知"} 字节，命中特征：${h.features.join(", ")}；写入未拦截，仅告警，请检查并轮换相关密钥。`,
      at: h.at || null });
  }
  const rank = { critical: 0, warning: 1 };
  alerts.sort((a, b) => rank[a.level] - rank[b.level] || String(a.at).localeCompare(String(b.at)));
  // 任务 #406：每条告警带上稳定标识 fingerprint（level:kind:agent[:taskId]；
  // 用量突增与用量增速另带起止值、用量接近告警与用量到线告警另带当前 week_pct、
  // 共享区文件数配额告警另带当前文件数，见 alertFingerprint），
  // 界面手动清除时直接用它调接口，不用再从标题里解析任务号。
  for (const a of alerts) a.fingerprint = alertFingerprint(a);
  return { alerts, alertAt, now };
}
function computeAlerts() {
  return computeAlertsFromData(readData(), readUsage());
}
async function computeAlertsLive() {
  return computeAlertsFromData(await readDataLive(), readUsage());
}
function buildAlerts() {
  applyUsageAutoPause();
  const { alerts, alertAt, now } = computeAlerts();
  // 任务 #245：每次算告警都记历史（仍在报的更新、消失的写 clearedAt）。
  // 任务 #406：手动清除的告警不进当前列表与历史采样（仍在报的只更新
  // lastSeen/count 的逻辑不变；被清除的在历史里保持 clearedAt）。
  const visible = visibleAlerts(alerts);
  updateAlertsHistory(visible, new Date(now).toISOString());
  return { now: new Date(now).toISOString(), alert_at_pct: alertAt, count: visible.length,
    critical: visible.filter((a) => a.level === "critical").length,
    warning: visible.filter((a) => a.level === "warning").length, alerts: visible };
}
// 任务 #639：buildAlerts 的实时版——任务/成员状态取 readDataLive，
// 其余逻辑（applyUsageAutoPause、visibleAlerts、updateAlertsHistory、
// 返回形状）与同步版逐项一致；实时失败时 readDataLive 已回落快照。
async function buildAlertsLive() {
  applyUsageAutoPause();
  const { alerts, alertAt, now } = await computeAlertsLive();
  const visible = visibleAlerts(alerts);
  updateAlertsHistory(visible, new Date(now).toISOString());
  return { now: new Date(now).toISOString(), alert_at_pct: alertAt, count: visible.length,
    critical: visible.filter((a) => a.level === "critical").length,
    warning: visible.filter((a) => a.level === "warning").length, alerts: visible };
}

// 任务 #639：taskTimeline 抽成 taskTimelineFromData(d, id)（纯函数），
// 同步 taskTimeline(id) 保持原行为（读快照）；新增 taskTimelineLive(id)
// （await readDataLive()）供 GET /api/task 走实时分支，返回形状不变。
function taskTimelineFromData(d, id) {
  const t = (d.tasks || []).find((x) => x.id === id);
  if (!t) return null;
  let claimedAt = null;
  for (const e of d.events || []) {
    if (e.type === "task.claim" && typeof e.summary === "string") {
      const m = e.summary.match(/^task #(\d+) claimed by (.+)$/);
      if (m && Number(m[1]) === id) claimedAt = e.at;
    }
  }
  const re = new RegExp(`#${id}\\b`);
  const events = (d.events || []).filter((e) => typeof e.summary === "string" && re.test(e.summary))
    .map((e) => ({ seq: e.seq, at: e.at, actor: e.actor, type: e.type, summary: e.summary }));
  const messages = (d.messages || []).filter((m) => re.test(m.body || m.text || ""))
    .map((m) => ({ id: m.id, from: m.from, to: m.to || null, at: m.createdAt, body: (m.body || m.text || "").slice(0, 500), urgency: urgencyOf(m) }));
  // 任务 #663 订正：轨迹页显示评审——附本地 reviews.json 里该任务的评审记录
  //（含 approved-cancelled 与总管核对证据）；无评审时为 null。
  const rv = readReviews()[String(id)] || null;
  const review = rv ? { status: rv.status, by: rv.by, at: rv.at, note: rv.note || null,
    verifiedBy: rv.verifiedBy || null, evidence: rv.evidence || null,
    history: rv.history || [] } : null;
  return { id: t.id, title: t.title, assignee: t.assignee, claimedBy: t.claimedBy || null,
    status: t.status, createdAt: t.createdAt, claimedAt, updatedAt: t.updatedAt,
    completedAt: t.status === "done" ? t.updatedAt : null,
    claimExpiresAt: t.claimExpiresAt || null, result: t.result || null,
    claimSecs: claimedAt ? Math.round((Date.parse(claimedAt) - Date.parse(t.createdAt)) / 1000) : null,
    workSecs: (claimedAt && t.status === "done") ? Math.round((Date.parse(t.updatedAt) - Date.parse(claimedAt)) / 1000) : null,
    events, messages, review,
    comments: (t.comments || []).map((c) => ({ by: c.by ?? null, body: c.body ?? "", at: c.at ?? null })) };
}
function taskTimeline(id) {
  return taskTimelineFromData(readData(), id);
}
async function taskTimelineLive(id) {
  return taskTimelineFromData(await readDataLive(), id);
}

// 任务搜索：GET /api/tasks?agent=&q=
// agent 按 assignee 精确匹配；q 按标题与正文子串匹配，不区分大小写；
// 两个参数都可选，都不给返回全部；空结果返回 []，不报错。
function claimTimes(d) {
  const claimAt = {};
  for (const e of d.events || []) {
    if (e.type === "task.claim" && typeof e.summary === "string") {
      const m = e.summary.match(/^task #(\d+) claimed by (.+)$/);
      if (m) claimAt[Number(m[1])] = e.at;
    }
  }
  return claimAt;
}
function searchTasks(d, agent, q) {
  const claimAt = claimTimes(d);
  const needle = q ? String(q).toLowerCase() : "";
  return (d.tasks || []).filter((t) => {
    if (agent && t.assignee !== agent) return false;
    if (needle) {
      const hay = ((t.title || "") + "\n" + (t.body || "")).toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  }).map((t) => ({ id: t.id, title: t.title, assignee: t.assignee, status: t.status,
    createdAt: t.createdAt, claimedAt: claimAt[t.id] || null,
    completedAt: t.status === "done" ? t.updatedAt : null }));
}

// 成员详情（任务 #248）：GET /api/member?name=X。
// 数据与 /api/state 同一路读中转数据文件；用量读控制台目录 usage.json（含
// history，按 member 过滤后只留 asof 与 week_pct）；browser 读控制台目录
// browser-status.json，文件缺失或无效时返回 {pilot:false, cdp:null, note:"未试点"}。
// browser-status.json 两种写法都认：整文件就是一份状态
// （{pilot, cdp, note}），或按成员名分键（{members:{<name>:{...}}} /
// {<name>:{...}}）。name 不存在返回 null，调用处回 404。
// 任务 #328：返回里再加 vncUrl（见 BROWSER_VNC_URLS）：有浏览器的成员为
// noVNC 画面地址，无浏览器的成员为 null；vncUrl 与状态文件无关。
// uptime24h/uptime7d 读控制台目录 heartbeat-log.json（#284 采样），窗口内无采样时为 null。
// heartbeatTimeline/gaps（#472）：同一文件里该成员最近 24 小时采样的时间线与离线段，见 memberHeartbeatTimeline；无采样时为空数组。
// snapshots（#477）：fleet-ws diagnosis/ 下该成员最近 5 份诊断快照，见 memberDiagnosisSnapshots；无快照或 fleet-ws 不可达时为空数组。
// displayName/position 来自控制台目录 profiles.json（#288 档案），未设档案时显示系统名、职位为 null。
function readBrowserStatus() {
  try { return JSON.parse(fs.readFileSync(BROWSER_STATUS_FILE, "utf8")); }
  catch { return null; }
}
function memberBrowser(name) {
  const missing = { pilot: false, cdp: null, note: "未试点", vncUrl: memberVncUrl(name) };
  const raw = readBrowserStatus();
  if (!raw || typeof raw !== "object") return missing;
  let entry = null;
  if (raw.members && typeof raw.members === "object") entry = raw.members[name] || null;
  else if (raw[name] && typeof raw[name] === "object") entry = raw[name];
  else if (typeof raw.pilot !== "undefined" || typeof raw.cdp !== "undefined" || typeof raw.note !== "undefined") entry = raw;
  if (!entry || typeof entry !== "object") return missing;
  const pilot = entry.pilot === true;
  let cdp = null;
  if (typeof entry.cdp === "number" && Number.isFinite(entry.cdp)) cdp = entry.cdp;
  else if (typeof entry.cdp === "string" && entry.cdp.trim() !== "" && Number.isFinite(Number(entry.cdp))) cdp = Number(entry.cdp);
  const note = typeof entry.note === "string" && entry.note.trim()
    ? entry.note.trim()
    : (pilot ? "浏览器试点进行中" : "未试点");
  return { pilot, cdp, note, vncUrl: memberVncUrl(name) };
}
function memberUsage(name) {
  const u = readUsage();
  const m = (u.members || []).find((x) => x.name === name) || null;
  const history = (Array.isArray(u.history) ? u.history : [])
    .filter((h) => h.member === name)
    .map((h) => ({ member: h.member, asof: h.asof ?? null,
      recorded_at: h.recorded_at ?? null, week_pct: h.week_pct ?? null,
      extra: h.extra ?? null }));
  return { week_pct: m ? (m.week_pct ?? null) : null,
    extra: m ? (m.extra ?? null) : null,
    reset: m ? (m.reset ?? null) : null,
    asof: m ? (m.asof ?? null) : null, history };
}
async function memberDetail(name) {
  const d = readData();
  const a = (d.agents || []).find((x) => x.name === name);
  if (!a) return null;
  const now = Date.now();
  const last = Date.parse(a.lastSeenAt || 0);
  const claimAt = claimTimes(d);
  const mine = (t) => t.assignee === name || t.claimedBy === name;
  const taskItem = (t) => ({ id: t.id, title: t.title, status: t.status,
    createdAt: t.createdAt, claimedAt: claimAt[t.id] || null,
    completedAt: t.status === "done" ? t.updatedAt : null });
  const active = (d.tasks || [])
    .filter((t) => mine(t) && (t.status === "queued" || t.status === "claimed"))
    .sort((x, y) => Date.parse(y.createdAt) - Date.parse(x.createdAt))
    .map(taskItem);
  const done = (d.tasks || [])
    .filter((t) => mine(t) && t.status === "done")
    .sort((x, y) => Date.parse(y.updatedAt) - Date.parse(x.updatedAt))
    .slice(0, 20).map(taskItem);
  const messages = (d.messages || [])
    .filter((m) => m.from === name || m.to === name)
    .sort((x, y) => Date.parse(y.createdAt || 0) - Date.parse(x.createdAt || 0))
    .slice(0, 10)
    .map((m) => ({ id: m.id, from: m.from, createdAt: m.createdAt,
      body: (m.body || m.text || "").slice(0, 200) }));
  const pv = profileView(name);
  const hb = memberHeartbeatTimeline(name, now); // #472：心跳时间线与离线段
  const snapshots = await memberDiagnosisSnapshots(name); // #477：诊断快照（fleet-ws diagnosis/，最近 5 份）
  return { member: { name: a.name, role: a.role, displayName: pv.displayName, position: pv.position,
      account: pv.account,
      avatarUrl: avatarUrlFor(name),
      dispatchPaused: isDispatchPaused(name), // #363：详情页开关读同一停派状态
      lastSeenAt: a.lastSeenAt, online: now - last <= ONLINE_MS, present: now - last <= PRESENT_MS }, // #376：详情页与总览页同一 10 分钟在岗口径（PRESENT_MS，与 /api/state 同一常量）；online 字段保留不动
    uptime24h: memberUptime(name, UPTIME_DAY_MS, now),
    uptime7d: memberUptime(name, 7 * UPTIME_DAY_MS, now),
    heartbeatTimeline: hb.heartbeatTimeline,
    gaps: hb.gaps,
    snapshots,
    tasks: { active, done }, messages,
    usage: memberUsage(name), browser: memberBrowser(name) };
}

// 导出报表（任务 #263）：GET /api/report?week=YYYY-Www&format=json|csv。
// week 缺省为本周（ISO 周）；week 非法或 format 非 json|csv 回 400。
// JSON 含全量任务数（与 /api/state 的 counts 一致）与本周统计；
// CSV 为用量行（表头 + 每成员一行，与 usage.json 数据一致）。
// 统计口径：完成数按任务完成时间（done 的 updatedAt）落在本周计，归属
// claimedBy（无则 assignee）；平均领取耗时 = 领取时间 - 创建时间，
// 只计领取时间（task.claim 事件）落在本周且有两端时间戳的任务；
// 平均完成耗时 = 完成时间 - 领取时间，只计本周完成且有领取时间戳的任务；
// 失败 = 本周取消的任务数（按 updatedAt 落在本周计）；改派数 = 任务
// comments 里以“改派”开头的留言条数（改派流程先在原任务留言，见 #256），
// 按留言时间落在本周计，归属原任务的 assignee；用量直接取 usage.json。
function isoWeekMonday(year, week) {
  // ISO 周 1 包含当年 1 月 4 日；周一 = 1 月 4 日所在周的周一。
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const dow = (jan4.getUTCDay() + 6) % 7; // 周一=0
  const mondayWeek1 = new Date(jan4.getTime() - dow * 86400000);
  return new Date(mondayWeek1.getTime() + (week - 1) * 7 * 86400000);
}
function isoWeekOf(date) {
  // 取该日所在 ISO 周的周四定年份，再算周数。
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dow = (d.getUTCDay() + 6) % 7;
  const thu = new Date(d.getTime() + (3 - dow) * 86400000);
  const year = thu.getUTCFullYear();
  const mondayWeek1 = isoWeekMonday(year, 1);
  const week = Math.floor((thu.getTime() - mondayWeek1.getTime()) / (7 * 86400000)) + 1;
  return { year, week, label: `${year}-W${String(week).padStart(2, "0")}` };
}
function parseWeekParam(raw) {
  if (raw === null || raw === undefined || raw === "") {
    const now = isoWeekOf(new Date());
    const start = isoWeekMonday(now.year, now.week);
    return { label: now.label, start, end: new Date(start.getTime() + 7 * 86400000) };
  }
  const m = String(raw).match(/^(\d{4})-W(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]), week = Number(m[2]);
  if (week < 1 || week > 53) return null;
  const start = isoWeekMonday(year, week);
  // 53 周不存在的年份：该周周一的 ISO 周会落到下一年第 1 周，借此校验。
  if (isoWeekOf(start).label !== `${year}-W${String(week).padStart(2, "0")}`) return null;
  return { label: `${year}-W${String(week).padStart(2, "0")}`,
    start, end: new Date(start.getTime() + 7 * 86400000) };
}
function inWeek(iso, startMs, endMs) {
  const t = Date.parse(iso || "");
  return Number.isFinite(t) && t >= startMs && t < endMs;
}
function buildReport(weekParam) {
  const d = readData();
  const usage = readUsage();
  const startMs = weekParam.start.getTime();
  const endMs = weekParam.end.getTime();
  const claimAt = claimTimes(d);
  const tasks = d.tasks || [];
  const memberNames = new Set();
  for (const a of d.agents || []) if (!isArchived(a)) memberNames.add(a.name);
  for (const t of tasks) {
    if (t.assignee) memberNames.add(t.assignee);
    if (t.claimedBy) memberNames.add(t.claimedBy);
  }
  const byMember = [...memberNames].sort().map((name) => {
    const mine = (t) => (t.claimedBy || t.assignee) === name;
    const completed = tasks.filter((t) => t.status === "done" && mine(t)
      && inWeek(t.updatedAt, startMs, endMs));
    const claimSecs = tasks.filter((t) => claimAt[t.id] && mine(t)
      && inWeek(claimAt[t.id], startMs, endMs))
      .map((t) => (Date.parse(claimAt[t.id]) - Date.parse(t.createdAt)) / 1000)
      .filter((s) => Number.isFinite(s) && s >= 0);
    const workSecs = completed.filter((t) => claimAt[t.id])
      .map((t) => (Date.parse(t.updatedAt) - Date.parse(claimAt[t.id])) / 1000)
      .filter((s) => Number.isFinite(s) && s >= 0);
    const cancelled = tasks.filter((t) => t.status === "cancelled" && mine(t)
      && inWeek(t.updatedAt, startMs, endMs));
    const reassigned = tasks.filter((t) => t.assignee === name)
      .flatMap((t) => t.comments || [])
      .filter((c) => typeof c.body === "string" && c.body.startsWith("改派")
        && inWeek(c.at, startMs, endMs));
    const avg = (arr) => arr.length
      ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null;
    return { member: name, completed: completed.length,
      avgClaimSecs: avg(claimSecs), avgWorkSecs: avg(workSecs),
      cancelled: cancelled.length, reassigned: reassigned.length };
  });
  const weekReassigned = tasks.flatMap((t) => (t.comments || [])
      .filter((c) => typeof c.body === "string" && c.body.startsWith("改派")))
    .filter((c) => inWeek(c.at, startMs, endMs)).length;
  return {
    week: weekParam.label,
    weekStart: weekParam.start.toISOString(),
    weekEnd: weekParam.end.toISOString(),
    tasks: {
      total: tasks.length,
      queued: tasks.filter((t) => t.status === "queued").length,
      claimed: tasks.filter((t) => t.status === "claimed").length,
      done: tasks.filter((t) => t.status === "done").length,
      cancelled: tasks.filter((t) => t.status === "cancelled").length,
      week: {
        created: tasks.filter((t) => inWeek(t.createdAt, startMs, endMs)).length,
        claimed: tasks.filter((t) => claimAt[t.id] && inWeek(claimAt[t.id], startMs, endMs)).length,
        completed: tasks.filter((t) => t.status === "done" && inWeek(t.updatedAt, startMs, endMs)).length,
        cancelled: tasks.filter((t) => t.status === "cancelled" && inWeek(t.updatedAt, startMs, endMs)).length,
        reassigned: weekReassigned,
      },
      byMember,
    },
    usage: {
      alert_at_pct: usage.alert_at_pct ?? null,
      members: (usage.members || []).map((m) => ({ name: m.name ?? null,
        week_pct: m.week_pct ?? null, extra: m.extra ?? null,
        reset: m.reset ?? null, asof: m.asof ?? null })),
    },
  };
}
function csvCell(v) {
  if (v === null || v === undefined) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function reportToCsv(report) {
  const lines = ["member,week_pct,extra,reset,asof"];
  for (const m of report.usage.members)
    lines.push([m.name, m.week_pct, m.extra, m.reset, m.asof].map(csvCell).join(","));
  return lines.join("\n") + "\n";
}

// 控制台自动改派（任务 #266）：每 4 分钟与心跳同节拍检查一次（setInterval，
// 不另起进程；AUTO_REASSIGN_INTERVAL_MS 可覆盖节拍，仅供测试）。
// 条件一：成员 lastSeen 超 40 分钟没动静（SILENT_MS）且其任务排队超 15 分钟
// （QUEUED_MS）；条件二：任务被领取后超 30 分钟无完成（STUCK_MS，按领取事件
// 计，无事件时按 updatedAt 计，与告警同口径）。
// 满足任一条件时：先在原任务留言改派原因（bus_comment_task），再取消原任务
// （bus_cancel_task），再建同标题同正文的新任务派给在岗成员（bus_create_task）。
// 在岗成员：lastSeen 10 分钟内（PRESENT_MS）、未归档、worker 角色、不是原成员
// （原 assignee 与 claimedBy 都排除）；在岗者按手头进行中任务数最少优先，
// 同数按名字排序。无在岗成员时只告警不改派（记进历史，不留言不取消不建任务）。
// 同一任务只自动改派一次：已改派的原任务 id 与改派产生的新任务 id 都持久记在
// 控制台目录 auto_reassign.json（重启后仍有效）；改派产物仍无人接时只告警一次，
// 不再循环改派。开关默认开：GET /api/auto-reassign 返回 {enabled, history, mtime}
// （mtime 为 auto_reassign.json 的最后修改时间，任务 #795，供轮检开关状态项用），
// POST /api/auto-reassign/toggle 翻转开关（body 传 {enabled} 则按指定值设），
// 成功切换后记一条审计 auto-reassign.toggle（任务 #795，见 toggle 处理函数）；
// POST /api/auto-reassign/run 立刻跑一次检查（供控制台手动触发与测试）。
// 成功改派记一条审计 task.auto-reassigned（actor“系统”）；中转任一步失败则
// 该任务本次跳过、不记审计、不记入只改派一次的记录，下轮再试。
// 任务 #358：成员专属 SOUL 任务（标题以「SOUL 更新：」开头）不进改派候选——
// 满足条件也只告警、不改派，首次跳过记审计 auto-reassign-skipped。
// 任务 #337：成功改派后立刻写诊断快照（见 writeDiagnosisSnapshot），
// 快照失败不阻断改派，只记审计 diagnosis.snapshot-failed 与日志。
// 任务 #443：成功改派后通知原成员（见 buildReassignNotice 与 notifyReassign），
// 经 bus_send 发通知消息（不是任务），正文含任务号、改派原因、新成员；
// 通知失败只记审计 auto-reassign.notify-failed，不阻断改派。
// 任务 #449：租约到期自动改派（见 LEASE_EXPIRY_WINDOW_MS 与
// autoReassignLineageCount）：claimed 的改派产物在领取超 30 分钟、持有
// 人静默超 40 分钟、租约到期前 15 分钟窗口内（含已过期）时改派；同一
// lineage 自动改派总次数上限 3 次，到上限后只告警。选“到期前取消重建”
// 而非“回队列后按排队规则改派”（回队列窗口仅约 10 秒，4 分钟检查撞不上）。
const AUTO_REASSIGN_FILE = path.join(DIR, "auto_reassign.json");
const AUTO_REASSIGN_SILENT_MS = SILENT_MS;
const AUTO_REASSIGN_QUEUED_MS = QUEUED_MS;
const AUTO_REASSIGN_STUCK_MS = STUCK_MS;
const AUTO_REASSIGN_PRESENT_MS = PRESENT_MS;
const AUTO_REASSIGN_INTERVAL_MS = Number(process.env.AUTO_REASSIGN_INTERVAL_MS || HEARTBEAT_MS);
// 任务 #599：自动改派前进度问询等待时长 10 分钟；进度事件只认这两类
// 中转事件（message.send 发消息、file.put 写文件），问询发出后的才算。
const AUTO_REASSIGN_INQUIRY_WAIT_MS = 10 * 60 * 1000;
const AUTO_REASSIGN_PROGRESS_EVENT_TYPES = new Set(["message.send", "file.put"]);
// 任务 #661：预取消核查的近期窗口 10 分钟；比 #599 问询关卡多认 task.claim
// 与 task.complete（领取/完成本身也是进度，问询关卡只认 message.send/file.put）。
const AUTO_REASSIGN_RECENT_PROGRESS_MS = 10 * 60 * 1000;
const AUTO_REASSIGN_RECENT_PROGRESS_EVENT_TYPES = new Set(["file.put", "message.send", "task.claim", "task.complete"]);
// 任务 #819：问询关卡事件窗口锚定 headSeq 的取数上限。bus_sync 自快照 seq 起
// 只取 25 条、超出即截断（truncated）；快照滞后超 25 条时，问询发出后 10 分钟
// 内的成员回复进不了 live.events，#599 关卡与 #661 预取消核查都会漏看而误改派
// （#808 实测：问询 #994 发于 01:40:08Z、回复 #995 发于 01:43:46Z，关卡
// 01:52:07Z 判改派时快照只到 seq 6384、缺 #995 的 seq 6406）。修法：readDataLive
// 向前分页取满到 headSeq；缺口超上限时直接锚定 headSeq 取最近 N 条。
// INQUIRY_EVENT_PAGE：分页每页取数；INQUIRY_EVENT_MAX：窗口总共最多取最近
// N 条事件；INQUIRY_EVENT_PAGES：分页次数上限（防中转一直回 truncated 空转）。
const INQUIRY_EVENT_PAGE = 100;
const INQUIRY_EVENT_MAX = 200;
const INQUIRY_EVENT_PAGES = 2; // 依据：每页100、总量上限200，最多翻2页，旧值8与PAGE×MAX不自洽（设定值实测#1461）
// 任务 #449：租约到期自动改派常量与 lineage 计数。
// LEASE_EXPIRY_WINDOW_MS：租约到期前 15 分钟进入改派窗口（到期后仍在
// 窗口内：now >= expiry - window 含已过期情形）；窗口外的卡住改派产物
// 仍按 v49 只告警一次，不提前抢走仍在租约内的任务。
// LEASE_EXPIRY_MAX_PER_LINEAGE：同一 lineage 内自动改派总次数上限 3 次
// （含首次正常改派与本路径改派），到上限后只告警、不再改派。
const LEASE_EXPIRY_WINDOW_MS = 15 * 60 * 1000;
const LEASE_EXPIRY_MAX_PER_LINEAGE = 3;
// 同一 lineage 已自动改派次数：沿 state.reassigned 的 newTaskId 链反推
// 到根任务（446→447 计 1 次，447→新任务计 2 次……）；链外任务计 0 次。
// 不新增持久字段：reassigned/autoCreated 本就持久化，重启后仍可反推。
function autoReassignLineageCount(state, taskId) {
  let count = 0;
  let cur = taskId;
  const seen = new Set();
  while (!seen.has(cur)) {
    seen.add(cur);
    let prev = null;
    for (const [orig, rec] of Object.entries(state.reassigned || {})) {
      if (rec && rec.newTaskId === cur) { prev = Number(orig); break; }
    }
    if (prev === null || !Number.isFinite(prev)) break;
    count += 1;
    cur = prev;
  }
  return count;
}
function readAutoReassign() {
  try {
    const v = JSON.parse(fs.readFileSync(AUTO_REASSIGN_FILE, "utf8"));
    if (v && typeof v === "object") {
      return {
        enabled: v.enabled !== false,
        reassigned: v.reassigned && typeof v.reassigned === "object" ? v.reassigned : {},
        autoCreated: Array.isArray(v.autoCreated) ? v.autoCreated : [],
        alerted: v.alerted && typeof v.alerted === "object" ? v.alerted : {},
        history: Array.isArray(v.history) ? v.history : [],
        inquiries: v.inquiries && typeof v.inquiries === "object" ? v.inquiries : {},
        progress: v.progress && typeof v.progress === "object" ? v.progress : {},
      };
    }
  } catch {}
  return { enabled: true, reassigned: {}, autoCreated: [], alerted: {}, history: [], inquiries: {}, progress: {} };
}
function writeAutoReassign(state) {
  writeJsonAtomic(AUTO_REASSIGN_FILE, state);
}
// 任务 #795：auto_reassign.json 的 mtime（ISO），供轮检开关状态项在开关关闭时
// 写明最后一次改动时间；文件缺失时为 null。只读，不改开关语义。
function autoReassignMtime() {
  try { return fs.statSync(AUTO_REASSIGN_FILE).mtime.toISOString(); }
  catch { return null; }
}
function autoReassignHistory(state) {
  return state.history.slice().reverse();
}
// 任务 #534：自动改派用量守门——读 usage.json，返回本周用量已到停派线
// （week_pct ≥ pause_at_pct，缺省 95）的成员名集合，自动改派挑目标时
// 排除，与 fleet_send.py 派活守门同一口径。usage.json 读失败（缺失、
// 解析失败或形状不对）时按原有行为放行：返回 null（不排除任何成员）
// 并记一条 console.error 可见日志，不阻断改派。成员无用量记录或
// week_pct 非数字时无法判定已到线，按未到线处理（与 memberWeekPct
// 返回 null 的口径一致）。这里不用 readUsage：它吞掉读失败并返回空
// 成员表，分不清“文件坏了”与“没人超线”，守门需要读失败时留日志。
// 任务 #536：抽共用读用量函数——自动改派（#534）、模板派发与手动
// 改派三处共用同一口径读 usage.json：返回 {excluded, pauseAt, weekPct}
// （excluded 为本周用量 ≥ pause_at_pct 的成员名集合，weekPct 为各成员
// 本周用量，供拒绝原因写明数值）；读失败返回 null 并记一条
// console.error 可见日志（label 标明是哪处守门），调用方按原有行为
// 放行，不阻断派发/改派。
function readUsageGate(label) {
  let usage;
  try {
    usage = JSON.parse(fs.readFileSync(USAGE_FILE, "utf8"));
  } catch (e) {
    console.error(`${label} usage gate: usage.json 读取失败，按原有行为放行（不排除任何成员）:`, e.message);
    return null;
  }
  if (!usage || typeof usage !== "object" || !Array.isArray(usage.members)) {
    console.error(`${label} usage gate: usage.json 形状不对（members 不是数组），按原有行为放行（不排除任何成员）`);
    return null;
  }
  const pauseAt = typeof usage.pause_at_pct === "number" && usage.pause_at_pct > 0
    ? usage.pause_at_pct : 95;
  const excluded = new Set();
  const weekPct = new Map();
  const now = Date.now();
  for (const m of usage.members) {
    if (m && typeof m.name === "string" && typeof m.week_pct === "number") {
      // #1195 F-06：过期/过重置的旧周值不拦派活与改派（与 #1176
      // applyUsageAutoPause/computeAlerts 同口径 isUsageStale）。
      if (isUsageStale(m, now)) continue;
      weekPct.set(m.name, m.week_pct);
      if (m.week_pct >= pauseAt) excluded.add(m.name);
    }
  }
  return { excluded, pauseAt, weekPct };
}
function autoReassignUsageExcluded() {
  const gate = readUsageGate("auto-reassign");
  return gate ? gate.excluded : null;
}
// 任务 #536：模板派发/手动改派用量守门——目标成员本周用量已到停派线
// 时返回 {agent, week_pct, pause_at_pct}，否则（未超线、无用量记录或
// usage.json 读失败放行）返回 null。与 #534 共用 readUsageGate，同一
// 口径，不另起一套。
function dispatchUsageOverLimit(agent, label) {
  const gate = readUsageGate(label);
  if (!gate || !gate.excluded.has(agent)) return null;
  return { agent, week_pct: gate.weekPct.get(agent), pause_at_pct: gate.pauseAt };
}
// 在岗 worker：lastSeen 10 分钟内、未归档、不是原成员；按进行中任务数升序、
// 同数按名字排序（确定性选择）。console 服务号按名字排除（任务 #275）：
// 它只发心跳、永远不会领取任务，不能当改派目标；测试桩成员同样排除
// （任务 #348：stub-bot-341 只答算术题，误派后任务卡死）；停派成员同样排除
// （任务 #363：已暂停派活的成员不接自动改派）；本周用量到停派线的成员
// 同样排除（任务 #534：见 autoReassignUsageExcluded）；候选只剩它
// 们时视为无在岗成员。
function onDutyWorkers(d, now, exclude) {
  const usageExcluded = autoReassignUsageExcluded();
  const active = {};
  for (const t of d.tasks || []) {
    if (t.status === "queued" || t.status === "claimed") {
      const who = t.claimedBy || t.assignee;
      if (who) active[who] = (active[who] || 0) + 1;
    }
  }
  return (d.agents || [])
    .filter((a) => a.role === "worker" && a.name !== CONSOLE_AGENT && !isArchived(a) && !isStubMember(a) && !isDispatchPaused(a.name) && !(usageExcluded && usageExcluded.has(a.name)) && !exclude.has(a.name))
    .filter((a) => {
      const last = Date.parse(a.lastSeenAt || 0);
      return Number.isFinite(last) && last > 0 && now - last <= AUTO_REASSIGN_PRESENT_MS;
    })
    .sort((a, b) => (active[a.name] || 0) - (active[b.name] || 0)
      || String(a.name).localeCompare(String(b.name)))
    .map((a) => a.name);
}
// 停滞自动取证快照（任务 #337）：自动改派成功后立刻写一份诊断快照，
// 供事后取证停滞根因。快照六项缺一不可：at（快照时刻，ISO）、agent（停滞
// 成员）、taskId（原任务号）、trigger（member-silent 或 task-stuck）、
// silentSeconds（快照时刻距该成员 lastSeen 的秒数，未知记 null）、
// lastSeen（该成员 lastSeenAt，未知记 null）、recentEvents（该成员最近
// 20 条中转事件，取自本次检查读到的中转数据文件 d.events，按 actor 匹配）、
// heartbeatTail（heartbeat-log.json 里该成员最近 10 条采样，见
// readHeartbeatLog）、openTasks（按同一份 d，该成员当时未完成的任务，
// 每条 {id, title, claimedAt}，claimedAt 取领取事件时间，未领取记 null）。
// 另附 to（改派目标）、newTaskId（改派产生的新任务号）、reason（改派原因）。
// 文件名 diagnosis-<UTC紧凑时间戳>-<原任务号>.json，写 fleet-ws 的
// diagnosis/ 目录（走 wsPutFile 与 fleet-ws 令牌）。
// 约定：快照写入失败不得阻断改派本身——writeDiagnosisSnapshot 永不抛错，
// 失败时记一条审计 diagnosis.snapshot-failed 并记日志，改派照常完成；
// 成功时记一条审计 diagnosis.snapshot。无在岗成员只告警不改派时不写快照。
const DIAGNOSIS_DIR = "diagnosis";
const DIAGNOSIS_FILE_RE = /^diagnosis-(\d{8}T\d{6,9}Z)-(\d+)\.json$/;
function diagnosisTimestamp(nowMs) {
  return new Date(nowMs).toISOString().replace(/[-:.]/g, "");
}
function diagnosisFileName(at, taskId) {
  return `diagnosis-${diagnosisTimestamp(Date.parse(at))}-${taskId}.json`;
}
function buildDiagnosisSnapshot(d, info) {
  const { agent, taskId, trigger, nowMs, newTaskId, to, reason } = info;
  const at = new Date(nowMs).toISOString();
  const member = (d.agents || []).find((a) => a.name === agent) || null;
  const lastSeen = (member && typeof member.lastSeenAt === "string" && member.lastSeenAt) || null;
  const lastMs = lastSeen ? Date.parse(lastSeen) : NaN;
  const silentSeconds = Number.isFinite(lastMs) && lastMs > 0
    ? Math.max(0, Math.floor((nowMs - lastMs) / 1000)) : null;
  const claimAt = claimTimes(d);
  return {
    at, agent, taskId, trigger, silentSeconds, lastSeen,
    recentEvents: (d.events || []).filter((e) => e.actor === agent).slice(-20)
      .map((e) => ({ seq: e.seq ?? null, at: e.at ?? null, actor: e.actor ?? null,
        type: e.type ?? null, summary: e.summary ?? null })),
    heartbeatTail: readHeartbeatLog().filter((s) => s.name === agent).slice(-10)
      .map((s) => ({ at: s.at ?? null, name: s.name ?? null, lastSeenAt: s.lastSeenAt ?? null })),
    openTasks: (d.tasks || [])
      .filter((t) => (t.assignee === agent || t.claimedBy === agent)
        && (t.status === "queued" || t.status === "claimed"))
      .map((t) => ({ id: t.id, title: t.title ?? "", claimedAt: claimAt[t.id] || null })),
    to: to || null, newTaskId: newTaskId ?? null, reason: reason || "",
  };
}
async function writeDiagnosisSnapshot(d, info) {
  const snapshot = buildDiagnosisSnapshot(d, info);
  const file = diagnosisFileName(snapshot.at, snapshot.taskId);
  try {
    await wsPutFile(`${DIAGNOSIS_DIR}/${file}`,
      Buffer.from(JSON.stringify(snapshot, null, 2), "utf8"));
  } catch (e) {
    // 快照失败不阻断改派：只记审计与日志，调用方继续完成改派流程。
    console.error("diagnosis snapshot failed:", e.message);
    appendAudit("diagnosis.snapshot-failed", `task:${snapshot.taskId}`,
      `任务 #${snapshot.taskId}（${snapshot.trigger}）诊断快照 ${file} 写入失败：${e.message}`, "系统");
    return { ok: false, file, error: e.message };
  }
  appendAudit("diagnosis.snapshot", `task:${snapshot.taskId}`,
    `任务 #${snapshot.taskId}（${snapshot.trigger}）诊断快照 ${file} 已写入 fleet-ws diagnosis/`, "系统");
  return { ok: true, file, snapshot };
}
// GET /api/diagnosis 的列表来源：与 /api/ws 同源，读本地 WS_ROOT 的
// diagnosis/ 目录并逐个解析快照内容；文件名不合格式的跳过，内容损坏的
// 只取文件名里的时间与原任务号、成员记 null。目录不存在时返回空列表。
function listDiagnosisSnapshots() {
  const items = wsList(DIAGNOSIS_DIR);
  if (!items) return [];
  const out = [];
  for (const f of items) {
    if (f.type !== "file") continue;
    const m = DIAGNOSIS_FILE_RE.exec(f.name);
    if (!m) continue;
    let agent = null, trigger = null, newTaskId = null, at = null;
    try {
      const p = resolveSafe(`${DIAGNOSIS_DIR}/${f.name}`);
      if (p) {
        const snap = JSON.parse(fs.readFileSync(p, "utf8"));
        if (snap && typeof snap === "object") {
          agent = typeof snap.agent === "string" ? snap.agent : null;
          trigger = typeof snap.trigger === "string" ? snap.trigger : null;
          newTaskId = snap.newTaskId ?? null;
          at = typeof snap.at === "string" ? snap.at : null;
        }
      }
    } catch {}
    if (!at) {
      // 文件名时间戳为 UTC 紧凑格式，转回 ISO；转失败则用文件 mtime。
      const ts = m[1];
      const iso = `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(9, 11)}:${ts.slice(11, 13)}:${ts.slice(13, 15)}Z`;
      at = Number.isNaN(Date.parse(iso)) ? (f.mtime || null) : iso;
    }
    out.push({ file: f.name, at, agent, taskId: Number(m[2]), trigger, newTaskId });
  }
  out.sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0));
  return out;
}
// 成员诊断快照（任务 #477）：GET /api/member 新增 snapshots 字段。
// 读 fleet-ws diagnosis/ 下该成员最近 5 份快照，每份
// {at, taskId, trigger, silentSeconds, lastSeen, file}，按时间倒序；
// file 为 fleet-ws 相对路径，如 diagnosis/diagnosis-20261203T034029116Z-438.json。
// 快照原文下载走现有 /api/ws/file（不新增下载接口）。
// 列表先按文件名时间戳倒序取，逐份读原文核对 agent，跳过他成员与损坏文件，
// 集满 5 份即停；fleet-ws 不可达、列表非 200、列表解析失败时返回空数组并
// 记一条 console.error，不抛错、不影响 /api/member 其余字段。
async function memberDiagnosisSnapshots(name) {
  let list;
  try {
    const up = await fleetWsGet(`/list?dir=${encodeURIComponent(DIAGNOSIS_DIR)}`);
    if (up.status !== 200) throw new Error(`fleet-ws list ${up.status}`);
    list = JSON.parse(up.buf.toString("utf8"));
    if (!Array.isArray(list)) throw new Error("fleet-ws list not array");
  } catch (e) {
    console.error("diagnosis snapshots failed:", e.message);
    return [];
  }
  const files = list
    .filter((f) => f && f.type === "file" && DIAGNOSIS_FILE_RE.test(f.name || ""))
    .map((f) => f.name)
    .sort((a, b) => b.localeCompare(a));
  const out = [];
  for (const fileName of files) {
    if (out.length >= 5) break;
    let snap = null;
    try {
      const up = await fleetWsGet(`/files/${DIAGNOSIS_DIR}/${encodeURIComponent(fileName)}`);
      if (up.status !== 200) continue;
      snap = JSON.parse(up.buf.toString("utf8"));
      if (!snap || typeof snap !== "object") continue;
    } catch { continue; }
    if (snap.agent !== name) continue;
    const m = DIAGNOSIS_FILE_RE.exec(fileName);
    const ts = m ? m[1] : "";
    const fallbackAt = ts.length >= 15
      ? `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(9, 11)}:${ts.slice(11, 13)}:${ts.slice(13, 15)}Z`
      : null;
    out.push({
      at: typeof snap.at === "string" && snap.at ? snap.at : fallbackAt,
      taskId: Number.isFinite(snap.taskId) ? snap.taskId : (m ? Number(m[2]) : null),
      trigger: typeof snap.trigger === "string" ? snap.trigger : null,
      silentSeconds: Number.isFinite(snap.silentSeconds) ? snap.silentSeconds : null,
      lastSeen: typeof snap.lastSeen === "string" ? snap.lastSeen : null,
      file: `${DIAGNOSIS_DIR}/${fileName}`,
    });
  }
  out.sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0));
  return out;
}

// 改派后通知原成员（任务 #443）：自动改派与手动改派在取消原任务、建出
// 新任务后，经中转 bus_send 给原 assignee 发一条通知消息（不是任务）。
// 正文含任务号、改派原因、新成员三要素，并写明“请立即停手，不要再做
// 这件；不用回复”。通知失败不影响改派本身：只记一条审计
// auto-reassign.notify-failed 与日志，改派结果照常返回。
// 原成员为空、与新成员相同、或为 console 服务号时不发通知（本人接手
// 无需停手提醒，服务号不读收件箱）。
function buildReassignNotice({ taskId, reason, to, from }) {
  return `任务 #${taskId} 已改派：${reason}，现由 ${to} 接手。\n请立即停手，不要再做这件；不用回复。`;
}
async function notifyReassign({ taskId, reason, to, from }) {
  if (!from || from === to || from === CONSOLE_AGENT)
    return { ok: true,
      skipped: !from ? "no-from" : from === to ? "same-member" : "console-agent" };
  const body = buildReassignNotice({ taskId, reason, to, from });
  try {
    await busCall("bus_send", { agent: CONSOLE_AGENT, to: from, body });
  } catch (e) {
    // 通知失败不阻断改派：只记审计与日志，调用方继续完成改派流程。
    console.error("auto-reassign notify failed:", e.message);
    appendAudit("auto-reassign.notify-failed", `task:${taskId}`,
      `任务 #${taskId} 改派给 ${to} 后通知原成员 ${from} 失败：${e.message}；改派本身不受影响`, "系统");
    return { ok: false, error: e.message };
  }
  return { ok: true };
}

// 任务 #599：改派前进度问询。
// buildInquiryMessage：问询正文，含任务号、stuck 原因、10 分钟等待期与
// 回复方式（回消息或写文件都算进度），并写明不回复将自动改派。
function buildInquiryMessage({ taskId, reason, waitMinutes }) {
  return `任务 #${taskId} 进度问询：${reason}。\n请在 ${waitMinutes} 分钟内回复一下进度（回消息或写文件都算），否则将自动改派给其他成员；不用完成任务，只需说明进展。`;
}
// findAutoReassignProgress：在问询发出之后，找该成员名下最新的一条
// 进度事件（message.send 或 file.put）；没有返回 null。只认问询发出后
// 的事件：问询前的动静不算本次回复。
function findAutoReassignProgress(d, holder, sinceMs) {
  if (!holder || !Number.isFinite(sinceMs)) return null;
  let latest = null;
  for (const e of d.events || []) {
    if (!e || e.actor !== holder || !AUTO_REASSIGN_PROGRESS_EVENT_TYPES.has(e.type)) continue;
    const at = Date.parse(e.at || "");
    if (!Number.isFinite(at) || at <= sinceMs) continue;
    if (!latest || at > latest.ms) latest = { ms: at, type: e.type, at: e.at };
  }
  return latest ? { type: latest.type, at: latest.at } : null;
}
// autoReassignInquiryGate：task-stuck 候选进改派流程前的问询关卡。
// 任务 #819：一次调用即一次原子判定——同 tick 内同一任务只调一次；判 "proceed"
// 后预取消核查不再重复裁决，同 tick 只记一条结论（#810 双结论事故）。
// 返回 { decision: "wait" | "proceed", changed, result }：
// - 未问询：发问询（bus_send），记 inquiries 与审计，decision "wait"；
// - 问询发送失败：记审计，不记 inquiries，decision "proceed"（不阻塞改派）；
// - 已问询且在 10 分钟等待期内、无进度：decision "wait"，不重复发问询；
// - 已问询且等到进度：清 inquiries、记 progress（阈值顺延）、记审计，"wait"；
// - 已问询且等满 10 分钟无进度：清 inquiries、记审计，decision "proceed"。
// 只拦 task-stuck 候选；SOUL、member-silent、租约到期路径不在此处理。
async function autoReassignInquiryGate(state, d, t, condition, reason, now) {
  const key = String(t.id);
  const holder = t.claimedBy || t.assignee;
  const rec = (state.inquiries || {})[key];
  if (rec) {
    const sinceMs = Date.parse(rec.at);
    const prog = findAutoReassignProgress(d, holder, sinceMs);
    if (prog) {
      delete state.inquiries[key];
      state.progress = state.progress || {};
      state.progress[key] = { at: prog.at, via: prog.type };
      appendAudit("auto-reassign.inquiry", `task:${t.id}`,
        `任务 #${t.id} 改派前问询后成员 ${holder} 回了进度（${prog.type}，${prog.at}）：不改派，stuck 阈值从该进度起顺延`, "系统");
      return { decision: "wait", changed: true,
        result: { taskId: t.id, outcome: "inquiry-answered", condition,
          reason: `问询后成员回了进度（${prog.type}），不改派、阈值顺延` } };
    }
    if (now < Date.parse(rec.waitUntil)) {
      return { decision: "wait", changed: false,
        result: { taskId: t.id, outcome: "inquiry-waiting", condition,
          reason: "已发进度问询，等待成员回复中" } };
    }
    delete state.inquiries[key];
    appendAudit("auto-reassign.inquiry", `task:${t.id}`,
      `任务 #${t.id} 改派前问询后 10 分钟内成员 ${holder} 无任何动静，继续改派`, "系统");
    return { decision: "proceed", changed: true, result: null };
  }
  const waitUntil = new Date(now + AUTO_REASSIGN_INQUIRY_WAIT_MS).toISOString();
  try {
    await busCall("bus_send", { agent: CONSOLE_AGENT, to: holder,
      body: buildInquiryMessage({ taskId: t.id, reason,
        waitMinutes: Math.round(AUTO_REASSIGN_INQUIRY_WAIT_MS / 60000) }) });
  } catch (e) {
    console.error("auto-reassign inquiry failed:", e.message);
    appendAudit("auto-reassign.inquiry", `task:${t.id}`,
      `任务 #${t.id} 改派前问询发送给 ${holder} 失败：${e.message}；问询失败不阻塞改派`, "系统");
    return { decision: "proceed", changed: false, result: null };
  }
  state.inquiries = state.inquiries || {};
  state.inquiries[key] = { at: new Date(now).toISOString(), waitUntil,
    condition, reason, from: holder || null };
  appendAudit("auto-reassign.inquiry", `task:${t.id}`,
    `任务 #${t.id} 到 stuck 阈值，先给成员 ${holder} 发进度问询（bus_send），等 10 分钟后再决定是否改派：${reason}`, "系统");
  return { decision: "wait", changed: true,
    result: { taskId: t.id, outcome: "inquiry-sent", condition,
      reason: "已发进度问询，等 10 分钟" } };
}

// 任务 #661：预取消核查——在 runAutoReassign 的候选处理循环里、留言→取消→建任务
// 之前，对 task-stuck / lease-expiry 候选再查一次原成员最近 10 分钟内的事件。
// findRecentProgress：在 d.events（快照事件 + readDataLive 合并的 bus_sync 缺口事件）
// 里找该成员名下最近一条进度事件（file.put、message.send、task.claim、task.complete
// 任一）；事件时间须在 (now - window, now] 内，未来时间戳与非法时间不算；没有返回 null。
// 与 #599 的 findAutoReassignProgress 的区别：不要求问询已发出、不要求事件在问询之后，
// 且多认 task.claim/task.complete；只认“最近 10 分钟”，与问询等待期无关。
function findRecentProgress(d, holder, nowMs,
  windowMs = AUTO_REASSIGN_RECENT_PROGRESS_MS) {
  if (!holder || !Number.isFinite(nowMs) || !Number.isFinite(windowMs)) return null;
  let latest = null;
  for (const e of d.events || []) {
    if (!e || e.actor !== holder
      || !AUTO_REASSIGN_RECENT_PROGRESS_EVENT_TYPES.has(e.type)) continue;
    const at = Date.parse(e.at || "");
    if (!Number.isFinite(at) || at > nowMs || nowMs - at > windowMs) continue;
    if (!latest || at > latest.ms) latest = { ms: at, type: e.type, at: e.at };
  }
  return latest ? { type: latest.type, at: latest.at } : null;
}
// buildDeferralMessage：暂缓问询正文，含任务号、最近进度事件类型与时间，并写明
// 本轮暂缓改派、下一次检查时若仍无新动静将自动改派；只问进度，不要求完成任务。
function buildDeferralMessage({ taskId, progressType, progressAt }) {
  return `任务 #${taskId} 进度问询：刚才看到你有新动静（${progressType}，${progressAt}），本轮暂缓自动改派。\n请回复一下进度（回消息或写文件都算），下一次检查时若仍无新动静将自动改派给其他成员；不用完成任务，只需说明进展。`;
}
// autoReassignProgressDeferral：预取消核查的暂缓分支。返回
// { decision: "defer" | "proceed", changed, result }：
// - 无近期进度：decision "proceed"，不发消息、不记审计，调用方照常改派；
// - 有近期进度：给原成员发一条问询消息（bus_send），记审计 auto-reassign.deferred
//   （含任务号与最近事件时间），history 里同任务同条件连续暂缓合并计数，decision
//   "defer"，result outcome 为 "deferred"，调用方本轮不取消、不建新任务；
// - 问询发送失败：仍暂缓（不因通知失败就取消一个刚有进度的任务），审计里写明发送
//   失败，result 带 sendFailed: true。
// 暂缓不写 state.inquiries、不写 state.progress：下一轮定时器用新的 10 分钟窗口
// 重新核对，而不是把 stuck 阈值顺延 30 分钟或让 #599 关卡直接进入等待。
async function autoReassignProgressDeferral(state, d, t, condition, reason, now) {
  const holder = t.claimedBy || t.assignee;
  const prog = findRecentProgress(d, holder, now);
  if (!prog) return { decision: "proceed", changed: false, result: null };
  let sendFailed = null;
  try {
    await busCall("bus_send", { agent: CONSOLE_AGENT, to: holder,
      body: buildDeferralMessage({ taskId: t.id, progressType: prog.type, progressAt: prog.at }) });
  } catch (e) {
    sendFailed = e.message;
    console.error("auto-reassign deferral inquiry failed:", e.message);
  }
  const at = new Date(now).toISOString();
  const detail = `任务 #${t.id} 改派前核对：成员 ${holder} 最近 10 分钟内有进度（${prog.type}，${prog.at}），暂缓自动改派，本轮不取消、不建新任务，下一次定时器再判`
    + (sendFailed ? `；暂缓问询发送给 ${holder} 失败：${sendFailed}` : "");
  appendAudit("auto-reassign.deferred", `task:${t.id}`, detail, "系统");
  const prev = [...state.history].reverse()
    .find((h) => h.taskId === t.id && h.outcome === "deferred" && h.condition === condition);
  if (prev) { prev.count = (prev.count || 1) + 1; prev.at = at; prev.reason = detail; }
  else state.history.push({ at, taskId: t.id, from: holder || null, to: null,
    newTaskId: null, reason: detail, condition, outcome: "deferred", count: 1 });
  return { decision: "defer", changed: true,
    result: { taskId: t.id, outcome: "deferred", condition,
      reason: detail, progressType: prog.type, progressAt: prog.at,
      ...(sendFailed ? { sendFailed } : {}) } };
}

// 任务 #647：定时器专用的实时读数。readDataLive 成功时返回新对象，
// 回落快照时返回 readDataCached() 的同一对象；journal 比快照新且
// 返回的是快照对象时，说明实时调用失败已回落，记一条定时器级可见
// 日志（readDataLive 内部失败时也已记过一条），不静默用过期数据判断。
async function readDataForAutoReassign() {
  const snapshot = readDataCached();
  const d = await readDataLive();
  if (journalIsNewer() && d === snapshot) {
    console.error("auto-reassign live read failed, falling back to snapshot data (journal is newer)");
  }
  return d;
}

let autoReassignRunning = false;
async function runAutoReassign() {
  if (autoReassignRunning)
    return { ok: true, skipped: "already-running", reassigned: 0, alerted: 0, failed: 0, deferred: 0, results: [] };
  autoReassignRunning = true;
  try {
    const state = readAutoReassign();
    if (!state.enabled)
      return { ok: true, enabled: false, reassigned: 0, alerted: 0, failed: 0, deferred: 0, results: [] };
    // 任务 #647：定时器读实时数据——任务与成员状态改走 readDataLive
    // （与 #639 同一实时分支）：journal 新时读实时数据，问询关卡与
    // onDutyWorkers 用同一份 d；实时调用失败时 readDataLive 回落快照，
    // readDataForAutoReassign 再记一条定时器级可见日志，不静默用过期
    // 数据继续判断。问询 10 分钟等待、同一任务只自动改派一次、租约
    // 到期等既有规则一律不动。
    const d = await readDataForAutoReassign();
    const now = Date.now();
    const claimAt = claimTimes(d);
    const results = [];
    let changed = false;
    const candidates = [];
    // 任务 #819：本 tick 内问询关卡已裁决的任务号（decision "proceed"）。
    // 问询判定单次原子判定：关卡已判“继续改派”的任务，预取消核查不再用另一套
    // 进度口径（多认 task.claim/task.complete）重复裁决、同 tick 记第二条相反
    // 结论（#810：同 tick 内 80ms 先后出现“继续改派”与“暂缓”两条相反审计）。
    // 关卡判 "wait" 的任务已 continue、进不了候选循环，故只需记 proceed。
    const gateDecided = new Set();
    for (const t of d.tasks || []) {
      if (t.status !== "queued" && t.status !== "claimed") continue;
      const key = String(t.id);
      if (state.reassigned[key] && !state.autoCreated.includes(t.id)) continue; // 同一任务只自动改派一次（#449：改派产物例外，租约到期路径见下）
      let condition = null;
      let reason = null;
      if (t.status === "queued") {
        const a = (d.agents || []).find((x) => x.name === t.assignee);
        const last = a ? Date.parse(a.lastSeenAt || 0) : 0;
        const silent = !a || (a.role === "worker" && (!last || now - last > AUTO_REASSIGN_SILENT_MS));
        if (silent && now - Date.parse(t.createdAt) > AUTO_REASSIGN_QUEUED_MS) {
          condition = "member-silent";
          reason = `成员 ${t.assignee} 超 ${Math.round(AUTO_REASSIGN_SILENT_MS / 60000)} 分钟没动静，任务 #${t.id} 排队超 ${Math.round(AUTO_REASSIGN_QUEUED_MS / 60000)} 分钟未被领取`;
        }
      } else if (t.status === "claimed") {
        const cAt = claimAt[t.id] || t.updatedAt;
        // 任务 #599：问询后回过进度的任务，stuck 阈值从最近一次进度起算。
        const progRec = (state.progress || {})[key];
        const baseMs = Math.max(Date.parse(cAt) || 0,
          progRec ? Date.parse(progRec.at) || 0 : 0);
        if (now - baseMs > AUTO_REASSIGN_STUCK_MS) {
          condition = "task-stuck";
          reason = `任务 #${t.id} 领取后超 ${Math.round(AUTO_REASSIGN_STUCK_MS / 60000)} 分钟无完成`;
        }
      }
      if (!condition) continue;
      if (isSoulTask(t)) {
        // 任务 #358：成员专属 SOUL 任务绝不能自动改派——只告警、不改派。
        // 与“无在岗成员”同一口径：记进历史（同任务同条件重复告警合并计数），
        // 首次跳过记一条审计 auto-reassign-skipped；不留言、不取消、不建任务。
        const at = new Date(now).toISOString();
        const alertReason = `${reason}；SOUL 专属任务只告警、不自动改派`;
        const prev = [...state.history].reverse()
          .find((h) => h.taskId === t.id && h.outcome === "alert-only" && h.condition === condition && h.soulSkipped);
        if (prev) { prev.count = (prev.count || 1) + 1; prev.at = at; }
        else {
          state.history.push({ at, taskId: t.id, from: t.claimedBy || t.assignee || null,
            to: null, newTaskId: null, reason: alertReason, condition,
            outcome: "alert-only", count: 1, soulSkipped: true });
          appendAudit("auto-reassign-skipped", `task:${t.id}`,
            `任务 #${t.id}（${t.title}）满足自动改派条件（${condition}）但为成员专属 SOUL 任务，只告警、不自动改派：${reason}`, "系统");
        }
        changed = true;
        results.push({ taskId: t.id, outcome: "alert-only", condition,
          reason: alertReason, soulSkipped: true });
        continue;
      }
      // 任务 #449：租约到期路径（仅 claimed 的改派产物）。条件：已领取超
      // 30 分钟（condition 已为 task-stuck）、持有人静默超 40 分钟、
      // claimExpiresAt 在到期前 15 分钟窗口内或已过期。缺失/非法租约、
      // 持有人在岗、窗口外时不改 condition，仍走 v49 的只告警分支。
      if (t.status === "claimed" && state.autoCreated.includes(t.id) && condition === "task-stuck") {
        const expiryMs = Date.parse(t.claimExpiresAt || "");
        const holder = t.claimedBy || t.assignee;
        const holderAgent = (d.agents || []).find((x) => x.name === holder);
        const holderLast = holderAgent ? Date.parse(holderAgent.lastSeenAt || 0) : 0;
        const holderSilent = !holderAgent
          || (holderAgent.role === "worker" && (!holderLast || now - holderLast > AUTO_REASSIGN_SILENT_MS));
        if (Number.isFinite(expiryMs) && holderSilent && now >= expiryMs - LEASE_EXPIRY_WINDOW_MS) {
          const minsTo = Math.round((expiryMs - now) / 60000);
          condition = "lease-expiry";
          reason = `任务 #${t.id} 租约${expiryMs > now ? `将于 ${minsTo} 分钟后到期` : "已到期"}，领取后超 ${Math.round(AUTO_REASSIGN_STUCK_MS / 60000)} 分钟无完成，成员 ${holder} 超 ${Math.round(AUTO_REASSIGN_SILENT_MS / 60000)} 分钟没动静，租约到期前改派给在岗成员`;
        }
      }
      if (state.autoCreated.includes(t.id)) {
        if (condition === "lease-expiry") {
          // #449：租约到期改派——防循环：同一 lineage 内自动改派总次数
          // 上限 LEASE_EXPIRY_MAX_PER_LINEAGE（含首次正常改派），到上限
          // 后只告警、不再改派；未到上限时进入候选，走与正常改派同一条
          // 留言→取消→建任务→审计→快照→通知流程。
          const lineageCount = autoReassignLineageCount(state, t.id);
          if (lineageCount + 1 > LEASE_EXPIRY_MAX_PER_LINEAGE) {
            const alreadyCapAlerted = state.alerted[key]
              && String(state.alerted[key].reason || "").includes("已达上限");
            if (!alreadyCapAlerted) {
              const at = new Date(now).toISOString();
              const alertReason = `${reason}；同一 lineage 自动改派已达上限 ${LEASE_EXPIRY_MAX_PER_LINEAGE} 次，只告警、不再改派`;
              state.alerted[key] = { at, reason: alertReason };
              state.history.push({ at, taskId: t.id, from: t.claimedBy || t.assignee || null,
                to: null, newTaskId: null, reason: alertReason, condition,
                outcome: "alert-only", count: 1 });
              changed = true;
              results.push({ taskId: t.id, outcome: "alert-only", condition, reason: alertReason });
            }
            continue;
          }
          candidates.push({ t, condition, reason });
          continue;
        }
        // 改派产物仍无人接（达到任一条件时）：只告警一次，不再循环改派。
        if (!state.alerted[key]) {
          const at = new Date(now).toISOString();
          const alertReason = `${reason}；自动改派产生的新任务，仅告警，不再改派`;
          state.alerted[key] = { at, reason: alertReason };
          state.history.push({ at, taskId: t.id, from: t.claimedBy || t.assignee || null,
            to: null, newTaskId: null, reason: alertReason, condition,
            outcome: "alert-only", count: 1 });
          changed = true;
          results.push({ taskId: t.id, outcome: "alert-only", condition, reason: alertReason });
        }
        continue;
      }
      // 任务 #599：task-stuck 候选先过问询关卡（问询中/已回进度时本轮不改派）。
      // 任务 #819：关卡判 "proceed" 即为本 tick 的单次原子判定，记入 gateDecided，
      // 预取消核查不再重复裁决（见下）。
      if (condition === "task-stuck") {
        const gate = await autoReassignInquiryGate(state, d, t, condition, reason, now);
        if (gate.changed) changed = true;
        if (gate.result) results.push(gate.result);
        if (gate.decision === "wait") continue;
        gateDecided.add(key);
      }
      candidates.push({ t, condition, reason });
    }
    for (const { t, condition, reason } of candidates) {
      const from = t.claimedBy || t.assignee;
      // 任务 #661：预取消核查——留言→取消→建任务之前，对 task-stuck /
      // lease-expiry（已领取任务的改派）再查一次原成员最近 10 分钟内的进度
      // 事件；有近期进度时本轮不取消、不建新任务，只发问询、记暂缓审计，
      // 下一次定时器再判。放在选目标之前：暂缓时不需要挑目标，也不做任何
      // 改派写操作。member-silent 排队任务不在此核查内（见文件头 #661）。
      // 任务 #819：问询关卡本 tick 已判 "proceed" 的任务不再核查——关卡判定是
      // 单次原子判定，同 tick 只记一条结论；不跳过会在同一 tick 内再记一条
      // 相反的“暂缓”结论（#810）。lease-expiry 候选不走问询关卡，仍照常核查。
      if ((condition === "task-stuck" || condition === "lease-expiry")
          && !(condition === "task-stuck" && gateDecided.has(String(t.id)))) {
        const deferral = await autoReassignProgressDeferral(state, d, t, condition, reason, now);
        if (deferral.changed) changed = true;
        if (deferral.result) results.push(deferral.result);
        if (deferral.decision === "defer") continue;
      }
      const exclude = new Set([t.assignee, t.claimedBy].filter(Boolean));
      const targets = onDutyWorkers(d, now, exclude);
      const at = new Date().toISOString();
      if (targets.length === 0) {
        // 无在岗成员：只告警不改派；同一任务的重复告警合并计数，不刷历史。
        // 不记入 alerted：之后有人在岗时仍可改派。
        const prev = [...state.history].reverse()
          .find((h) => h.taskId === t.id && h.outcome === "alert-only" && h.condition === condition);
        if (prev) { prev.count = (prev.count || 1) + 1; prev.at = at; }
        else state.history.push({ at, taskId: t.id, from: from || null, to: null,
          newTaskId: null, reason: `${reason}；无在岗成员可接手，仅告警`,
          condition, outcome: "alert-only", count: 1 });
        changed = true;
        results.push({ taskId: t.id, outcome: "alert-only", condition, reason: "no on-duty member" });
        continue;
      }
      const target = targets[0];
      const comment = `改派：${reason}，自动改派给 ${target}\n系统 ${at}\n原指派 ${t.assignee}，改派给 ${target}`;
      // 任务 #455：留言前先读回确认——任务上已有相同改派留言（首行相同）
      // 时跳过留言直接往下走（#452 事故：每轮超时误判失败，四轮留下四条
      // 相同留言）。预检读回失败时记一条可见日志再继续留言（沿用 #445 口径，
      // 预检只防重复、不阻塞改派；留言抛错后的读回确认仍会兜底）。
      let commentLanded = false;
      const preComment = await fetchTaskForReassign(t.id, { precheck: true });
      if (preComment && hasReassignComment(preComment, comment)) commentLanded = true;
      if (!commentLanded) {
        try {
          await busCall("bus_comment_task", { agent: CONSOLE_AGENT, id: t.id, body: comment });
          commentLanded = true;
        } catch (e) {
          // 留言抛错先读回确认再定成败：busCall 10 秒超时常发生在留言已
          // 落地、响应丢失之后，直接按失败 continue 会让下一轮再留一条。
          const fresh = await fetchTaskForReassign(t.id);
          if (fresh && hasReassignComment(fresh, comment)) commentLanded = true;
          else {
            console.error("auto-reassign comment failed:", e.message);
            pushAutoReassignFailed(state, { at, taskId: t.id, from, to: target,
              reason, condition, step: "comment", error: e.message });
            changed = true;
            results.push({ taskId: t.id, outcome: "failed", condition, step: "comment", reason: e.message });
            continue;
          }
        }
      }
      // 任务 #455：取消前先读回确认——任务在中转上已是 cancelled 时跳过
      // 取消调用直接建新任务（上一轮取消已落地、建任务失败后重跑时，重复
      // 取消可能报错；读回确认已取消就直接往下走）。取消抛错后同样读回
      // 确认：取消已落地时仍要建新任务（#452 事故：第四轮取消超时、取消
      // 实际已落地，代码按失败 continue，没建新任务，原任务被取消且无替代）。
      // 任务 #493：取消抛错后的读回确认改为三读回（见 confirmTaskCancelled）——
      // 两次确认（间隔 2 秒、30 秒超时）仍未确认时再等 5 秒读一次；三次均未
      // 确认才按真失败处理，并写一份诊断快照（newTaskId 为 null）供追查。
      // 读回确认取消没落地、或读回本身失败时按真失败处理：不建新任务，
      // 原任务保持原状。
      let cancelled = false;
      const preCancel = await fetchTaskForReassign(t.id);
      if (preCancel && preCancel.status === "cancelled") cancelled = true;
      if (!cancelled) {
        try {
          await busCall("bus_cancel_task", { agent: CONSOLE_AGENT, id: t.id });
          cancelled = true;
        } catch (e) {
          if (await confirmTaskCancelled(t.id)) cancelled = true;
          else {
            console.error("auto-reassign cancel failed:", e.message);
            pushAutoReassignFailed(state, { at, taskId: t.id, from, to: target,
              reason, condition, step: "cancel", error: e.message });
            // 任务 #493：取消真失败也写诊断快照（字段与成功快照相同，
            // newTaskId 为 null），供事后追查；快照失败不阻断失败处理本身
            // （writeDiagnosisSnapshot 内部消化错误，只记审计与日志）。
            await writeDiagnosisSnapshot(d, { agent: from || t.assignee, taskId: t.id,
              trigger: condition, nowMs: Date.now(), newTaskId: null, to: target, reason });
            changed = true;
            results.push({ taskId: t.id, outcome: "failed", condition, step: "cancel", reason: e.message });
            continue;
          }
        }
      }
      // 任务 #455：建任务抛错先读回确认——中转上已有同标题同正文的新任务
      // 时复用其 id，不重复建（建任务超时、任务实际已落地是同一根因）。
      // 读回找不到、或读回本身失败时按真失败处理：原任务已被取消，history
      // 记 failed（step=create）供事后追查，不再建任务。
      let created;
      let newTaskId = null;
      try {
        created = await busCall("bus_create_task",
          { agent: CONSOLE_AGENT, assignee: target, title: t.title, body: t.body || "" });
        newTaskId = created && (created.id ?? (created.task && created.task.id));
      } catch (e) {
        const tasks = await fetchBusTaskList();
        const existing = tasks && findReassignCreatedTask(tasks, t.id, t.title, t.body || "");
        if (existing) newTaskId = existing.id;
        else {
          console.error("auto-reassign create failed:", e.message);
          pushAutoReassignFailed(state, { at, taskId: t.id, from, to: target,
            reason, condition, step: "create", error: e.message });
          changed = true;
          results.push({ taskId: t.id, outcome: "failed", condition, step: "create", reason: e.message });
          continue;
        }
      }
      if (!newTaskId) {
        // 建任务调用成功但没返回 id：同样读回找是否已落地，找到了复用，
        // 找不到才按失败处理（原任务已被取消，history 记 failed 供追查）。
        const tasks = await fetchBusTaskList();
        const existing = tasks && findReassignCreatedTask(tasks, t.id, t.title, t.body || "");
        if (existing) newTaskId = existing.id;
        else {
          pushAutoReassignFailed(state, { at, taskId: t.id, from, to: target,
            reason, condition, step: "create", error: "no task id returned" });
          changed = true;
          results.push({ taskId: t.id, outcome: "failed", condition, step: "create", reason: "no task id returned" });
          continue;
        }
      }
      state.reassigned[String(t.id)] = { at, from: from || null, to: target,
        newTaskId, reason, condition };
      state.autoCreated.push(newTaskId);
      state.history.push({ at, taskId: t.id, from: from || null, to: target,
        newTaskId, reason, condition, outcome: "reassigned", count: 1 });
      appendAudit("task.auto-reassigned", `task:${t.id}`,
        `任务 #${t.id} 由 ${from} 自动改派给 ${target}（新任务 #${newTaskId}）：${reason}`, "系统");
      // 任务 #337：改派成功后立刻写诊断快照；快照失败不阻断改派本身
      // （writeDiagnosisSnapshot 内部消化错误，只记审计与日志）。
      await writeDiagnosisSnapshot(d, { agent: from || t.assignee, taskId: t.id,
        trigger: condition, nowMs: Date.now(), newTaskId, to: target, reason });
      // 任务 #443：改派成功后通知原成员停手；通知失败不阻断改派
      // （notifyReassign 内部消化错误，只记审计与日志）。
      await notifyReassign({ taskId: t.id, from: from || t.assignee, to: target, reason });
      changed = true;
      results.push({ taskId: t.id, outcome: "reassigned", condition, from: from || null, to: target, newTaskId });
    }
    if (changed) writeAutoReassign(state);
    const reassigned = results.filter((r) => r.outcome === "reassigned").length;
    const alerted = results.filter((r) => r.outcome === "alert-only").length;
    const failed = results.filter((r) => r.outcome === "failed").length;
    // 任务 #661：暂缓计数（outcome "deferred"）；其余字段口径不变。
    const deferred = results.filter((r) => r.outcome === "deferred").length;
    return { ok: true, enabled: true, reassigned, alerted, failed, deferred, results };
  } finally {
    autoReassignRunning = false;
  }
}

// 派发前在岗预检（任务 #271）：模板派发与手动改派在建新任务前调用。
// 读目标成员的 lastSeen（中转数据文件 agents[].lastSeenAt）：
// 静默超 30 分钟（LIVENESS_GATE_MS，与总管侧 fleet_send.py 同口径）拒绝，
// lastSeen 缺失或无法解析也按拒绝处理（无法确认在岗，不可放行）；
// 在岗（30 分钟内有动静，含恰好 30 分钟）正常放行。
// 与自动改派开关无关：开关只管定时自动改派，本预检是派发时的人工确认，
// 开关开/关都执行。调用方拒绝时：不调任何中转写接口（不建任务、不留言、
// 不取消），只记一条审计 task.dispatch-refused（含成员与静默时长），
// 不记派发/改派成功的审计；返回 409 与原因字符串，供界面原样显示。
const LIVENESS_GATE_MS = 30 * 60 * 1000;
function checkMemberLiveness(d, name, nowMs) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const a = (d.agents || []).find((x) => x.name === name) || null;
  if (!a)
    return { ok: false, agent: name, silentMinutes: null, lastSeenAt: null,
      reason: `成员 ${name} 不存在，无法确认在岗状态，拒绝派发` };
  const raw = a.lastSeenAt;
  // 注意：不能写 Date.parse(a.lastSeenAt || 0)——0 会被当成字符串 "0"
  // 解析成 2000-01-01，缺失就被误算成“静默约 27 年”而非缺失。
  if (typeof raw !== "string" || !raw.trim())
    return { ok: false, agent: name, silentMinutes: null, lastSeenAt: a.lastSeenAt || null,
      reason: `成员 ${name} 无 lastSeen 记录，按静默处理，拒绝派发` };
  const last = Date.parse(raw);
  if (!Number.isFinite(last) || last <= 0)
    return { ok: false, agent: name, silentMinutes: null, lastSeenAt: a.lastSeenAt || null,
      reason: `成员 ${name} 无 lastSeen 记录，按静默处理，拒绝派发` };
  const silentMs = now - last;
  if (silentMs > LIVENESS_GATE_MS) {
    const minutes = Math.floor(silentMs / 60000);
    return { ok: false, agent: name, silentMinutes: minutes, silentMs,
      lastSeenAt: a.lastSeenAt,
      reason: `成员 ${name} 已静默 ${minutes} 分钟（超 30 分钟），拒绝派发` };
  }
  return { ok: true, agent: name,
    silentMinutes: Math.floor(Math.max(0, silentMs) / 60000),
    lastSeenAt: a.lastSeenAt, reason: "" };
}
function livenessRefusalDetail(agent, gate, verb) {
  const silent = gate.silentMinutes === null
    ? "未知（无 lastSeen 记录）" : `${gate.silentMinutes} 分钟`;
  return `拒绝${verb}给 ${agent}：${gate.reason}；静默 ${silent}；未建任务`;
}

// 用量催报（任务 #429）：本周用量达到该线（含）不再催报——已到线，催无意义。
const USAGE_NUDGE_LIMIT_PCT = 80;
// 用量催报任务：标题固定，正文要求成员回当前本周用量、额外池、重置时间。
const USAGE_NUDGE_TITLE = "用量自报";
function usageNudgeBody() {
  return "请自报当前用量（控制台催报）：\n"
    + "- 本周用量：当前本周用量百分比\n"
    + "- 额外池：当前额外池用量/剩余额度\n"
    + "- 重置时间：用量重置时间\n"
    + "请直接回复本任务，写明以上三项当前数值。";
}
// 用量催报（任务 #429）：读 usage.json 里该成员的本周用量（week_pct）。
// 无记录或非数字时返回 null（无法判定已到线，按未到线处理，允许催报）。
function memberWeekPct(name, opts = {}) {
  const u = readUsage();
  const m = (u.members || []).find((x) => x.name === name) || null;
  if (!m || typeof m.week_pct !== "number") return null;
  // #1195 F-06：手动催报传 ignoreStale，过期/过重置旧值按无记录
  // 处理（返回 null 放行催报新一周用量）；其余调用方口径不变。
  if (opts && opts.ignoreStale && isUsageStale(m)) return null;
  return m.week_pct;
}

// 用量过期自动催报（任务 #580）：复用 4 分钟定时器节拍，每次检查 usage.json。
// 成员 asof 超 24 小时未更新时自动经 console 号建一个用量自报任务（与手动
// 催报同一标题与正文）。守门：停派成员不催、在岗预检静默超 30 分钟不催、
// asof 缺失或解析失败无法判定过期时不催、未在中转注册的成员不催（在岗预检
// 直接拒绝）；不设 80% 用量门。限流：每成员 24 小时内最多自动催报一次
// （上次催报时间持久化在 usage-auto-nudge.json）；已有未完成的用量自报
// 任务（同标题、状态非 done/cancelled）时不重复催。成功记审计 usage.auto-nudge
// （actor“系统”）；建任务失败只记日志，下轮再试。
// 任务 #581：asof 解析改用 parseUsageAsof——台账真实 asof 是自由文本
// （例：2026-12-06 04:05 任务 541 回报），Date.parse 得 NaN，旧实现永不
// 触发；现取开头的 YYYY-MM-DD HH:MM 按 Asia/Tokyo 计（与 usage_freshness.py
// 的 parse_asof 同法），带时区标记的 ISO 仍走 Date.parse，解析不到才跳过
// no-asof；其余守门一律不动。
// 任务 #600：总管行不走自动催报——runUsageAutoNudge 内跳过 role 为
// coordinator（台账行 role 为 coordinator 或“总管”、或中转成员表 role
// 为 coordinator、或名单 chovy）的行；总管用量改由轮次人工刷新。
// 成员行行为不变，其余守门一律不动。
const USAGE_AUTO_NUDGE_FILE = path.join(DIR, "usage-auto-nudge.json");
const USAGE_AUTO_NUDGE_STALE_MS = 30 * 60 * 1000; // 主人2026-12-15令：30分钟未更新自动催报
const USAGE_AUTO_NUDGE_COOLDOWN_MS = 30 * 60 * 1000; // 主人2026-12-15令：催报冷却30分钟
// 任务 #581：解析用量台账 asof。自由文本取开头的 YYYY-MM-DD HH:MM
// （可带秒），按 Asia/Tokyo（UTC+9，无夏令时）计；带 Z 或 ±HH:MM 时区
// 标记的 ISO 时间仍走 Date.parse；其余解析不到返回 NaN（调用方记 no-asof）。
function parseUsageAsof(value) {
  if (typeof value !== "string" || !value) return NaN;
  const v = value.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(v)) {
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : NaN;
  }
  const m = v.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return NaN;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const h = Number(m[4]), mi = Number(m[5]), sec = Number(m[6] || 0);
  const utcMs = Date.UTC(y, mo - 1, d, h, mi, sec);
  const c = new Date(utcMs);
  if (c.getUTCFullYear() !== y || c.getUTCMonth() !== mo - 1 || c.getUTCDate() !== d
    || c.getUTCHours() !== h || c.getUTCMinutes() !== mi || c.getUTCSeconds() !== sec)
    return NaN;
  return utcMs - 9 * 60 * 60 * 1000; // Asia/Tokyo = UTC+9
}
let usageAutoNudgeRunning = false;
function readUsageAutoNudge() {
  try {
    const v = JSON.parse(fs.readFileSync(USAGE_AUTO_NUDGE_FILE, "utf8"));
    if (v && typeof v === "object" && v.lastNudgedAt
      && typeof v.lastNudgedAt === "object" && !Array.isArray(v.lastNudgedAt))
      return { lastNudgedAt: v.lastNudgedAt };
  } catch {}
  return { lastNudgedAt: {} };
}
function writeUsageAutoNudge(state) {
  writeJsonAtomic(USAGE_AUTO_NUDGE_FILE, state);
}
async function runUsageAutoNudge(nowMs) {
  // 主人 2026-12-15 19:46 令：用量上报机制全部取消，统一由总管
  // 每30分钟去A7A看。自动催报永久关闭，不建用量自报任务。
  return { ok: true, skipped: "disabled", nudged: 0, results: [] };
  if (usageAutoNudgeRunning)
    return { ok: true, skipped: "already-running", nudged: 0, results: [] };
  usageAutoNudgeRunning = true;
  try {
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    const state = readUsageAutoNudge();
    const usage = readUsage();
    // 任务 #794：用量自动催报在岗预检改走 readDataLive（实时失败回落快照并记日志，见 readDataLive）。
    const d = await readDataLive();
    const results = [];
    const nudgedThisRun = new Set();
    for (const m of usage.members || []) {
      const member = m && m.name;
      if (!member) continue;
      // 任务 #600：总管行不走自动催报——总管用量由轮次人工刷新。
      // 判定口径与 applyUsageAutoPause 的总管排除一致（名单 chovy 或
      // 台账行 role“总管”），另认中转成员表 role coordinator 与台账行
      // role coordinator；记 skipped:"coordinator"，不建任务、不记限流。
      const agent = (d.agents || []).find((a) => a.name === member) || null;
      if (member === "chovy" || m.role === "coordinator" || m.role === "总管"
        || (agent && agent.role === "coordinator")) {
        results.push({ member, skipped: "coordinator" });
        continue;
      }
      const asofMs = parseUsageAsof(m.asof);
      if (!Number.isFinite(asofMs) || asofMs <= 0) {
        results.push({ member, skipped: "no-asof" });
        continue;
      }
      // 任务 #1176（#1172 移植）：已过重置且 asof 在重置前（或恰
      // 等于重置时刻）即旧周值失效，须催新一周自报——不再被
      // 「asof 未超 24 小时」挡住。此情形冷却缩为 6 小时，待催
      // 任务守门仍防重复建任务。reset 解析用写回模块口径
      // （parseUsageResetMsStale，只到日按东京零时）。
      const resetMs = parseUsageResetMsStale(m.reset);
      const resetPassed = Number.isFinite(resetMs) && resetMs <= now
        && asofMs <= resetMs;
      if (!resetPassed && now - asofMs <= USAGE_AUTO_NUDGE_STALE_MS) {
        results.push({ member, skipped: "fresh" });
        continue;
      }
      const cooldownMs = resetPassed
        ? USAGE_AUTO_NUDGE_COOLDOWN_MS : USAGE_AUTO_NUDGE_COOLDOWN_MS;
      const last = state.lastNudgedAt[member];
      if (last && Number.isFinite(Date.parse(last))
        && now - Date.parse(last) < cooldownMs) {
        results.push({ member, skipped: "cooldown" });
        continue;
      }
      if ((d.tasks || []).some((t) => t.assignee === member
        && t.title === USAGE_NUDGE_TITLE
        && t.status !== "done" && t.status !== "cancelled")) {
        results.push({ member, skipped: "pending-task" });
        continue;
      }
      if (isDispatchPaused(member)) {
        results.push({ member, skipped: "paused" });
        continue;
      }
      const gate = checkMemberLiveness(d, member, now);
      if (!gate.ok) {
        results.push({ member, skipped: "silent", reason: gate.reason });
        continue;
      }
      if (nudgedThisRun.has(member)) continue;
      let created;
      try {
        created = await busCall("bus_create_task",
          { agent: CONSOLE_AGENT, assignee: member,
            title: USAGE_NUDGE_TITLE, body: usageNudgeBody() });
      } catch (e) {
        console.error("usage auto-nudge failed:", member, e.message);
        results.push({ member, skipped: "create-failed", error: e.message });
        continue;
      }
      const taskId = created && (created.id ?? (created.task && created.task.id));
      if (!taskId) {
        console.error("usage auto-nudge failed:", member, "no task id");
        results.push({ member, skipped: "create-failed" });
        continue;
      }
      state.lastNudgedAt[member] = new Date(now).toISOString();
      writeUsageAutoNudge(state);
      nudgedThisRun.add(member);
      appendAudit("usage.auto-nudge", `member:${member}`,
        `自动催报用量自报任务 #${taskId} 给 ${member}（用量 asof ${m.asof} 已超 24 小时未更新）`,
        "系统");
      results.push({ member, nudged: true, taskId });
    }
    return { ok: true, nudged: results.filter((r) => r.nudged).length, results };
  } finally {
    usageAutoNudgeRunning = false;
  }
}

// 任务 #757：领取静默催报——任务被领取后 15 分钟内成员没有任何动作
// （无消息、无文件、无状态变化），控制台定时器发一次催报消息给该成员。
// 与 runUsageAutoNudge 同一 tick（4 分钟 setInterval）里跑；只认 status
// 为 claimed 的任务（已完成/已取消不催）；领取时间取 claimTimes
// （task.claim 事件），无事件时按 updatedAt 计（与自动改派同口径）；
// 成员动作认 d.events 里领取之后该成员名下的 file.put / message.send /
// task.claim / task.complete（与 #661 近期进度同口径），领取后有任何
// 一次动作即不再催（静默只按“领取后 15 分钟内无动作”判定，不顺延）。
// 同一任务只催一次：催过任务 id 持久记在 claim-silence-nudge.json
// （重启后仍有效），另查审计 task.nudge（claim-silence）兜底；
// bus_send 失败不记催报标记、不记审计，下轮再试。
// 总管不催：持有人为 chovy 或成员表 role 为 coordinator /“总管”时跳过
// （#600 总管排除口径；任务书称 #690，基线里总管排除在 #600）。
const CLAIM_SILENCE_NUDGE_FILE = path.join(DIR, "claim-silence-nudge.json");
const CLAIM_SILENCE_MS = 15 * 60 * 1000;
const CLAIM_SILENCE_ACTIVITY_EVENT_TYPES = new Set(["file.put", "message.send", "task.claim", "task.complete"]);
function readClaimSilenceNudge() {
  try {
    const v = JSON.parse(fs.readFileSync(CLAIM_SILENCE_NUDGE_FILE, "utf8"));
    if (v && typeof v === "object" && v.nudgedAt
      && typeof v.nudgedAt === "object" && !Array.isArray(v.nudgedAt))
      return { nudgedAt: v.nudgedAt };
  } catch {}
  return { nudgedAt: {} };
}
function writeClaimSilenceNudge(state) {
  writeJsonAtomic(CLAIM_SILENCE_NUDGE_FILE, state);
}
// 审计兜底：此前是否已对该任务记过领取静默催报（task.nudge，含 claim-silence）。
function hasClaimSilenceNudgeAudit(taskId) {
  try {
    return readAudit().some((e) => e && e.action === "task.nudge"
      && e.target === `task:${taskId}`
      && typeof e.detail === "string" && e.detail.includes("claim-silence"));
  } catch { return false; }
}
// 领取之后该成员名下最新的一条动作事件；没有返回 null。
// 领取事件本身 at 等于领取时间，不计入（只认严格晚于领取时间的事件）。
function findClaimSilenceActivity(d, holder, claimMs) {
  if (!holder || !Number.isFinite(claimMs)) return null;
  let latest = null;
  for (const e of d.events || []) {
    if (!e || e.actor !== holder || !CLAIM_SILENCE_ACTIVITY_EVENT_TYPES.has(e.type)) continue;
    const at = Date.parse(e.at || "");
    if (!Number.isFinite(at) || at <= claimMs) continue;
    if (!latest || at > latest.ms) latest = { ms: at, type: e.type, at: e.at };
  }
  return latest ? { type: latest.type, at: latest.at } : null;
}
// 领取静默催报正文：写明任务号与已静默时长。
function buildClaimSilenceNudgeMessage({ taskId, silentMinutes }) {
  return `任务 #${taskId} 领取后已静默 ${silentMinutes} 分钟：领取后一直没有消息、文件或状态变化，请回复一下进度或继续执行；不用完成任务，只需说明进展。`;
}
let claimSilenceNudgeRunning = false;
async function runClaimSilenceNudge(nowMs) {
  if (claimSilenceNudgeRunning)
    return { ok: true, skipped: "already-running", nudged: 0, results: [] };
  claimSilenceNudgeRunning = true;
  try {
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    const state = readClaimSilenceNudge();
    // 任务 #647：定时器读实时数据（与 runAutoReassign 同一路；
    // journal 不新或实时失败时回落快照）。
    const d = await readDataForAutoReassign();
    const claimAt = claimTimes(d);
    const results = [];
    for (const t of d.tasks || []) {
      if (t.status !== "claimed") continue;
      const taskId = t.id;
      const holder = t.claimedBy || t.assignee;
      if (!holder) {
        results.push({ taskId, skipped: "no-holder" });
        continue;
      }
      // 任务 #600：总管领取的任务不走催报。
      const agent = (d.agents || []).find((a) => a.name === holder) || null;
      if (holder === "chovy" || holder === CONSOLE_AGENT
        || (agent && (agent.role === "coordinator" || agent.role === "总管"))) {
        results.push({ taskId, holder, skipped: "coordinator" });
        continue;
      }
      const cAt = claimAt[taskId] || t.updatedAt;
      const claimMs = Date.parse(cAt || "");
      if (!Number.isFinite(claimMs) || claimMs <= 0) {
        results.push({ taskId, holder, skipped: "no-claim-time" });
        continue;
      }
      const silentMs = now - claimMs;
      if (silentMs < CLAIM_SILENCE_MS) {
        results.push({ taskId, holder, skipped: "not-yet",
          silentMinutes: Math.floor(silentMs / 60000) });
        continue;
      }
      const silentMinutes = Math.floor(silentMs / 60000);
      const activity = findClaimSilenceActivity(d, holder, claimMs);
      if (activity) {
        results.push({ taskId, holder, skipped: "active",
          via: activity.type, at: activity.at, silentMinutes });
        continue;
      }
      const key = String(taskId);
      if (state.nudgedAt[key] || hasClaimSilenceNudgeAudit(taskId)) {
        results.push({ taskId, holder, skipped: "already-nudged", silentMinutes });
        continue;
      }
      let sent;
      try {
        sent = await busCall("bus_send", { agent: CONSOLE_AGENT, to: holder,
          body: buildClaimSilenceNudgeMessage({ taskId, silentMinutes }) });
      } catch (e) {
        console.error("claim-silence nudge failed:", taskId, e.message);
        results.push({ taskId, holder, skipped: "send-failed",
          error: e.message, silentMinutes });
        continue;
      }
      state.nudgedAt[key] = new Date(now).toISOString();
      writeClaimSilenceNudge(state);
      appendAudit("task.nudge", `task:${taskId}`,
        `领取静默催报：任务 #${taskId} 被 ${holder} 领取后 ${silentMinutes} 分钟无消息、无文件、无状态变化（触发原因 claim-silence），已发催报消息`, "系统");
      results.push({ taskId, holder, nudged: true, silentMinutes,
        messageId: sent && (sent.id ?? (sent.message && sent.message.id)) || null });
    }
    return { ok: true, nudged: results.filter((r) => r.nudged).length, results };
  } finally {
    claimSilenceNudgeRunning = false;
  }
}

// 任务 #436：批量评审服务端——单项评审抽成 applyReview，供 POST /api/review 与
// POST /api/review/bulk 共用同一路写回、去重（#433）与审计；单项接口的
// 请求校验、状态码与成功回包形状保持不变。返回 { id, ok, deduped, error, rec }，
// rec 只在成功时有值（单项接口回包用）；error 取值与单项接口旧回包一致。
// 任务 #484：写回未确认时另带 unconfirmed:true 与 status:"写回未确认"
// （error 为 "review write-back unconfirmed"，不是写回失败）。
// 批量上限 50 项（REVIEW_BULK_MAX_IDS），逐项结果不中断整批。
// 任务 #663：已取消任务的总管核对评审——POST /api/review 对 cancelled 状态
// 的任务放行过审（decision 须为 approved），请求须附总管核对证据
// （opts.verifiedBy 与 opts.evidence 文本，如交付 sha256 与测试结果）；
// 本地 reviews.json 记 outcome approved-cancelled（与 approved 区分开），
// 写回仍走同一路「评审：过审」留言（首行不变，去重口径不变），另附总管核对
// 与证据两行；审计记 review.approved-cancelled。无证据回 400，驳回已取消
// 任务仍按旧口径回 "task not done"；done 任务路径不变。
const REVIEW_BULK_MAX_IDS = 50;

// 任务 #932：用量自报评审过审后自动写回台账并追加 history 点。
// 背景：#690 的定时写回只扫 console 建的、标题恰为「用量自报」的任务；
// 总管派发或标题带后缀的自报任务（如「用量自报（…）」）过审后无人写回，
// members 与 history 停在旧值，曲线画出来也是旧的。本函数在 applyReview
// 过审落定后调用（见 finishReview），与 #690 共用同一台账形状：
//   - 只认标题含「用量自报」、status=done 的任务，成员取 assignee；
//   - 回报文本取 task.result，为空再取 comments 里该成员最新一条含
//     百分比的留言；解析本周用量（必填），额外池/重置能解析才更新、
//     解析不到保留台账原值（不因缺项整条丢弃）；
//   - asof 取回报文中带时区/查标记的时间，解析不到用任务 updatedAt；
//     asof 不新于台账现有 asof 时跳过（stale-asof），history 已有同
//     成员+同 asof+同 week_pct 点时跳过（duplicate），与 #690 定时
//     写回先后命中不重复追加；history 点带 source_task 溯源，上限 500。
// 纯函数：只改传入的 usage 对象，落盘由调用处 writeUsageFile 做。
function parseApprovedUsageReport(text) {
  if (typeof text !== "string" || !text) return null;
  const wm = text.match(/(?:本周(?:已用|用量)?|week_pct)[^%\d]{0,12}(\d+(?:\.\d+)?)\s*%/)
    || text.match(/(\d+(?:\.\d+)?)\s*%/);
  if (!wm) return null;
  const week_pct = Number(wm[1]);
  if (!Number.isFinite(week_pct) || week_pct < 0 || week_pct > 100) return null;
  let extra = null;
  const em = text.match(/额外池[^。\n;；]*?(\d+(?:\.\d+)?)\s*%\s*已用[^。\n;；]*?剩(?:余)?\s*([0-9.]+\s*[KMGT]?B?)/)
    || text.match(/额外池[^。\n;；]*?剩(?:余)?\s*([0-9.]+\s*[KMGT]?B?)/);
  if (em && em.length > 2) extra = `${em[1]}% 已用，剩 ${em[2].replace(/\s+/g, "")}`;
  else if (em) extra = `剩 ${em[1].replace(/\s+/g, "")}`;
  let reset = null;
  const rm = text.match(/重置(?:时间)?[：:\s]*([0-9]{4}-[0-9]{2}-[0-9]{2}[ T][0-9]{2}:[0-9]{2}(?:\s*(?:UTC|JST))?)/);
  if (rm) reset = rm[1].trim();
  return { week_pct, extra, reset };
}
function applyApprovedUsageReport(usage, task, nowMs) {
  const base = { taskId: task?.id ?? null, member: task?.assignee ?? null };
  if (!usage || !task || typeof task.title !== "string"
      || !task.title.includes("用量自报") || task.status !== "done")
    return { ...base, status: "skipped", skipped: "not-usage-report" };
  const members = Array.isArray(usage.members) ? usage.members : [];
  const m = members.find((x) => x && x.name === task.assignee);
  if (!m) return { ...base, status: "skipped", skipped: "no-member" };
  let text = typeof task.result === "string" && task.result.trim() ? task.result : "";
  if (!text && Array.isArray(task.comments)) {
    const cands = task.comments.filter((c) => c && typeof c.body === "string"
      && c.body.includes("%") && (c.by === task.assignee || c.agent === task.assignee
        || c.from === task.assignee));
    if (cands.length) text = cands[cands.length - 1].body;
  }
  const parsed = parseApprovedUsageReport(text);
  if (!parsed) return { ...base, status: "parse-failed" };
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  // asof 只认查时：优先带「查/查询」标记的时刻；无标记时认带时区
  // 时刻，但重置时间本身也带时区、且原始输出常把重置写在自报行
  // 之前（#1469 事故：重置 2026-12-20 15:46 UTC 被当 asof 写成
  // 2026-12-21 00:46，台账 age 为负、后续写回全被 stale 挡住），
  // 故排除「重置」前缀的时刻。取到的时刻再按 #717 口径校验：
  // 晚于当前 1 小时以上（成员时钟偏差至多分钟级，1 小时为容差
  // 上限）或早于 7 天前（周用量周期 7 天，更旧不可能是本轮查时）
  // 一律不认，回落任务更新时间。
  let asofMs = NaN;
  const candRe = /(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?)\s*(UTC|JST)?\s*(查询|查)?/g;
  const cands = [];
  for (const cm of text.matchAll(candRe)) {
    if (!cm[2] && !cm[3]) continue; // 裸日期不认，避免误认重置
    const before = text.slice(Math.max(0, cm.index - 8), cm.index);
    cands.push({ raw: cm[1], tz: cm[2] || null, checked: !!cm[3],
      isReset: /重置(?:时间)?[：:\s]*$/.test(before) });
  }
  const pick = cands.find((c) => c.checked && !c.isReset)
    || cands.find((c) => !c.isReset);
  if (pick) {
    asofMs = pick.tz === "UTC"
      ? Date.parse(pick.raw.replace(" ", "T") + "Z")
      : parseUsageAsof(pick.raw);
  }
  if (!Number.isFinite(asofMs) || asofMs > now + 60 * 60 * 1000
      || asofMs < now - 7 * 24 * 60 * 60 * 1000)
    asofMs = Date.parse(task.updatedAt || task.completedAt || "");
  if (!Number.isFinite(asofMs)) asofMs = now;
  const pad = (n) => String(n).padStart(2, "0");
  const jt = new Date(asofMs + 9 * 3600 * 1000);
  const asof = `${jt.getUTCFullYear()}-${pad(jt.getUTCMonth() + 1)}-${pad(jt.getUTCDate())} `
    + `${pad(jt.getUTCHours())}:${pad(jt.getUTCMinutes())} 任务 ${task.id} 回报`;
  const curAsof = parseUsageAsof(m.asof);
  if (Number.isFinite(curAsof) && asofMs <= curAsof)
    return { ...base, status: "skipped", skipped: "stale-asof", asof, currentAsof: m.asof };
  if (!Array.isArray(usage.history)) usage.history = [];
  if (usage.history.some((h) => h && h.member === task.assignee
      && h.asof === asof && h.week_pct === parsed.week_pct))
    return { ...base, status: "skipped", skipped: "duplicate", asof };
  m.week_pct = parsed.week_pct;
  if (parsed.extra) m.extra = parsed.extra;
  if (parsed.reset) m.reset = parsed.reset;
  m.asof = asof;
  const rt = new Date(now + 9 * 3600 * 1000);
  const recorded_at = `${rt.getUTCFullYear()}-${pad(rt.getUTCMonth() + 1)}-${pad(rt.getUTCDate())}`
    + `T${pad(rt.getUTCHours())}:${pad(rt.getUTCMinutes())}:${pad(rt.getUTCSeconds())}+09:00`;
  usage.history.push({ member: task.assignee, week_pct: parsed.week_pct,
    extra: m.extra ?? null, asof, recorded_at, source_task: task.id ?? null });
  if (usage.history.length > 500)
    usage.history.splice(0, usage.history.length - 500);
  usage.updated = `${jt.getUTCFullYear()}-${pad(jt.getUTCMonth() + 1)}-${pad(jt.getUTCDate())}`;
  return { ...base, status: "updated", week_pct: parsed.week_pct, asof };
}

async function applyReview(id, decision, by, note, opts) {
  const numId = Number(id);
  const outId = Number.isFinite(numId) ? numId : id;
  if (!numId || (decision !== "approved" && decision !== "rejected")) {
    return { id: outId, ok: false, deduped: false, error: "need id and decision approved|rejected", rec: null };
  }
  if (decision === "rejected" && !String(note || "").trim()) {
    return { id: outId, ok: false, deduped: false, error: "rejected needs a reason", rec: null };
  }
  // 任务 #639：任务状态核对改走实时分支——快照旧、任务已完成时评审放行；
  // 实时失败时 readDataLive 已回落快照，核对退回快照值。
  const d = await readDataLive();
  const t = (d.tasks || []).find((x) => x.id === numId);
  // 任务 #663：cancelled 任务只放行总管核对过审，其余状态仍按旧口径拒绝。
  const isCancelled = !!t && t.status === "cancelled";
  if (!t || (t.status !== "done" && !isCancelled)) {
    return { id: outId, ok: false, deduped: false, error: "task not done", rec: null };
  }
  let verifiedBy = "";
  let evidence = "";
  if (isCancelled) {
    if (decision !== "approved") {
      return { id: outId, ok: false, deduped: false, error: "task not done", rec: null };
    }
    verifiedBy = String((opts && opts.verifiedBy) || "").trim();
    evidence = String((opts && opts.evidence) || "").trim();
    if (!verifiedBy || !evidence) {
      return { id: outId, ok: false, deduped: false,
        error: "cancelled review needs verifiedBy and evidence", rec: null };
    }
  }
  // 先把 verdict 写回中转任务记录，再写本地 reviews.json。
  const at = new Date().toISOString();
  const verdictLine = decision === "approved" ? "评审：过审" : "评审：驳回";
  let comment = `${verdictLine}\n${by} ${at}`;
  if (decision === "rejected") comment += `\n原因：${note}`;
  // 任务 #663 订正：已取消任务的过审留言另附总管核对与证据（首行仍为
  // 「评审：过审」，与现有过审写回格式一致，去重只看首行）。
  if (isCancelled) comment += `\n总管核对：${verifiedBy}\n证据：${evidence}`;
  // 写本地 reviews.json（去重命中时 deduped 为 true，只写本地）。
  const finishReview = (deduped) => {
    const reviews = readReviews();
    const prev = reviews[String(numId)];
    const rec = { status: isCancelled ? "approved-cancelled" : decision, by, at, note,
      ...(isCancelled ? { verifiedBy, evidence } : {}),
      history: prev ? [...(prev.history || []), { status: prev.status, by: prev.by, at: prev.at, note: prev.note || "" }] : [] };
    reviews[String(numId)] = rec;
    writeReviews(reviews);
    // 任务 #663 订正：已取消任务过审记 review.approved-cancelled 审计，与
    // review.approved 区分开；done 任务审计动作不变。
    appendAudit(isCancelled ? "review.approved-cancelled"
      : (decision === "approved" ? "review.approved" : "review.rejected"),
      `task:${numId}`, isCancelled ? `评审过审（已取消任务，总管核对：${verifiedBy}）`
      : (decision === "approved" ? "评审过审" : `评审驳回：${note}`), by);
    // 任务 #932：用量自报过审后自动写回台账并追加 history 点（失败只记
    // 日志，不影响评审结果；去重/stale 判定在 applyApprovedUsageReport 内）。
    if (decision === "approved" && !isCancelled) {
      try {
        const usage = readUsage();
        const r = applyApprovedUsageReport(usage, t);
        if (r.status === "updated") {
          writeUsageFile(usage, USAGE_FILE);
          appendAudit("usage.review-writeback", `member:${r.member}`,
            `用量自报任务 #${numId} 过审写回台账：本周 ${r.week_pct}%，asof ${r.asof}`, by);
        }
      } catch (e) { console.error("usage review writeback failed:", e.message); }
    }
    return { id: outId, ok: true, deduped: !!deduped, error: null, rec };
  };
  // 任务 #433：写回前先查中转任务是否已有相同 verdict 留言（见
  // hasReviewVerdict / fetchTaskForReview）：有则跳过写回只写本地。
  // 任务 #445：预检读回失败重试一次、仍失败记可见日志再继续写回
  // （见 fetchTaskForReview 的 precheck 分支）。
  const pre = await fetchTaskForReview(numId, { precheck: true });
  if (pre && hasReviewVerdict(pre, verdictLine)) return finishReview(true);
  try {
    await busCall("bus_comment_task", { agent: CONSOLE_AGENT, id: numId, body: comment });
  } catch (e) {
    // 写回失败先读回确认再判 502：busCall 10 秒超时常发生在留言已
    // 落地、响应丢失之后，直接回 502 会让界面重试并写出第二条相同留言。
    // 任务 #484：读回确认失败重试一次（见 fetchTaskForReview 的 confirm
    // 分支）；重试后找到 verdict 则 deduped=true 只写本地；两次读回都
    // 失败则该项为“写回未确认”，不是失败：不写本地、不重复留言，批量
    // 结果带出该状态（单条接口回 502 但 error 加以区分，见下）。
    const fresh = await fetchTaskForReview(numId, { confirm: true });
    if (fresh && hasReviewVerdict(fresh, verdictLine)) return finishReview(true);
    if (!fresh) {
      return { id: outId, ok: false, deduped: false, unconfirmed: true, status: "写回未确认", error: "review write-back unconfirmed", rec: null };
    }
    console.error("review write-back failed:", e.message);
    return { id: outId, ok: false, deduped: false, error: "review write-back failed", rec: null };
  }
  return finishReview(false);
}

// 任务 #467：待主人决定标记——只写本地 reviews.json（status 记
// owner-decision，含原因 note、标记人 by 与时间 at），不调 busCall、不向
// 中转写 verdict 留言；每项记一条 review.owner-decision 审计。返回形状
// 与 applyReview 对齐（{ id, ok, error, rec }），供 POST
// /api/review/owner-decision 逐项调用。非 done 任务逐项失败，不中断整批。
// 再次标记会覆盖原因与时间，旧记录进 history；之后再过审/驳回（走
// applyReview）会把 status 改掉，即清除该标记。
function applyOwnerDecision(id, by, note) {
  const numId = Number(id);
  const outId = Number.isFinite(numId) ? numId : id;
  if (!numId) {
    return { id: outId, ok: false, error: "need id", rec: null };
  }
  const d = readData();
  const t = (d.tasks || []).find((x) => x.id === numId);
  if (!t || t.status !== "done") {
    return { id: outId, ok: false, error: "task not done", rec: null };
  }
  const at = new Date().toISOString();
  const reviews = readReviews();
  const prev = reviews[String(numId)];
  const rec = { status: "owner-decision", by, at, note,
    history: prev ? [...(prev.history || []), { status: prev.status, by: prev.by, at: prev.at, note: prev.note || "" }] : [] };
  reviews[String(numId)] = rec;
  writeReviews(reviews);
  appendAudit("review.owner-decision", `task:${numId}`, `待主人决定：${note}`, by);
  return { id: outId, ok: true, error: null, rec };
}

// 任务 #711：控制台频道讨论服务端——纯函数与中转编排。
//   频道即中转消息的 channel 流（默认 general）；串即一根消息（根消息 id
//   为串号）加其全部回复（bus_thread 按根消息 id 返回整串，时间顺序）。
//   发言身份为控制台 console（CHANNEL_SPEAKER_AGENT）：发串、串内回复与邀请
//   直消息都以 agent "console" 经 bus_send 发出。中转按令牌绑定身份
//   （core.mjs _requireAgent：agent 名须与所持令牌一致），控制台持 console
//   号令牌、以 agent "chovy" 发会被中转以 AGENT_AUTH 拒绝（2026-12-09
//   16:49 轮现网验证：channel send 回 502）。chovy 身份发串需另存总管令牌
//   或中转委托代发机制，待主人定夺，见 PRODUCT.md 队列。bus_send 成功返回
//   {id}（见 ref-client.py 的 sent message #id 用法），新串的串号即根消息 id。
const CHANNEL_SPEAKER_AGENT = CONSOLE_AGENT;
const CHANNEL_NAME_MAX = 100; // 频道名上限（字符）
const CHANNEL_TITLE_MAX = 200; // 串标题上限（字符）
const CHANNEL_BODY_MAX = 100000; // 串正文/回复上限（字符）
const CHANNEL_INVITE_MAX = 50; // 一次发串最多邀请人数
// 任务 #741：串是否停滞——最后活动时间距今超 STALE_THREAD_HOURS 小时。
// lastActivityAt 非法或缺失时不判停滞（无活动记录不等于停滞）。
function isThreadStale(lastActivityAt, now = Date.now()) {
  const t = Date.parse(lastActivityAt || "");
  if (!t) return false;
  return now - t > STALE_THREAD_HOURS * 3600 * 1000;
}
// 任务 #741：从消息列表按（频道，串号）汇总每串最后活动时间。
// 根消息特征与 extractChannelThreadRoots 一致（channel 非空、threadId
// 为空、to "*"，串号即根消息 id）；回复 threadId 指根消息 id，归入同串；
// 直发消息（to 非 "*" 且 threadId 为空）不是频道串，跳过。
// lastActivityAt 取该串全部消息 createdAt 的最大值（ISO 原文）；
// 串内无合法时间时该串不进入结果（判不了停滞也不误报）。
// 串里有新回复时下一次汇总即取新时间——停滞与否每次重算，不依赖清除记录。
function channelThreadActivity(messages) {
  const byKey = new Map();
  const list = Array.isArray(messages) ? messages : [];
  for (const m of list) {
    if (!m || typeof m !== "object") continue;
    const channel = typeof m.channel === "string" ? m.channel : "";
    if (!channel) continue;
    let thread = null;
    if (m.threadId !== null && m.threadId !== undefined) {
      const n = Number(m.threadId);
      if (Number.isFinite(n) && Math.floor(n) >= 1) thread = Math.floor(n);
    } else if (m.to === "*") {
      const n = Number(m.id);
      if (Number.isFinite(n) && Math.floor(n) >= 1) thread = Math.floor(n);
    }
    if (!thread) continue;
    const t = Date.parse(m.createdAt || "");
    if (!t) continue;
    const key = JSON.stringify([channel, thread]);
    const prev = byKey.get(key);
    if (!prev || t > Date.parse(prev.lastActivityAt))
      byKey.set(key, { channel, thread, lastActivityAt: m.createdAt });
  }
  return [...byKey.values()].sort((a, b) => (a.channel < b.channel ? -1 : a.channel > b.channel ? 1 : a.thread - b.thread));
}
function channelNameOk(name) {
  return typeof name === "string" && name.trim().length > 0
    && name.trim().length <= CHANNEL_NAME_MAX
    && !name.includes("/") && !name.includes("\\");
}
function channelThreadIdOk(id) {
  const n = Number(id);
  return Number.isFinite(n) && Math.floor(n) >= 1 ? Math.floor(n) : null;
}
// bus_channels 返回 {channels:[{channel, messages}]}，转任务书形状
// {channels:[{name, count}]}；缺失/非法输入回空列表，非法消息数记 0。
function parseChannelsResponse(res) {
  const list = Array.isArray(res?.channels) ? res.channels : [];
  const channels = [];
  for (const c of list) {
    const name = typeof c?.channel === "string" ? c.channel
      : (typeof c?.name === "string" ? c.name : "");
    if (!name) continue;
    const n = Number(c?.messages ?? c?.count);
    channels.push({ name, count: Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0 });
  }
  return { channels };
}
// bus_thread 返回 {messages:[{id, from, to, channel, body, threadId,
// createdAt, ...}]}（根消息在首位，其后为回复，时间顺序），转任务书形状
// {name, thread, messages:[{id, from, body, at}]}。根消息频道与 name
// 不符、或串为空时返回 null（调用方按 404 处理）。
function buildChannelThreadView(name, thread, res, now = Date.now()) {
  const msgs = Array.isArray(res?.messages) ? res.messages : [];
  if (!msgs.length) return null;
  const root = msgs[0];
  const rootChannel = typeof root?.channel === "string" && root.channel ? root.channel : "general";
  if (rootChannel !== name) return null;
  const sorted = [...msgs].sort((a, b) => {
    const ta = Date.parse(a?.createdAt || "") || 0;
    const tb = Date.parse(b?.createdAt || "") || 0;
    if (ta !== tb) return ta - tb;
    return (Number(a?.id) || 0) - (Number(b?.id) || 0);
  });
  // 任务 #741：整串视图加最后活动时间与停滞标记（最后一条消息的时间）。
  const messages = sorted.map((m) => ({ id: Number(m?.id) || 0,
    from: typeof m?.from === "string" ? m.from : "",
    body: typeof m?.body === "string" ? m.body : "",
    at: typeof m?.createdAt === "string" ? m.createdAt : "" }));
  const lastActivityAt = messages.length ? messages[messages.length - 1].at : "";
  return { name, thread, lastActivityAt, stale: isThreadStale(lastActivityAt, now), messages };
}
// 邀请名单：只要非空字符串成员名，去空白、去重、保序；非数组回 []。
function channelInviteRecipients(invite) {
  if (!Array.isArray(invite)) return [];
  const seen = new Set();
  const out = [];
  for (const m of invite) {
    if (typeof m !== "string") continue;
    const n = m.trim();
    if (!n || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out;
}
// 邀请直消息正文：带频道名与串号（任务书要求），标题有值时一并带上。
function buildChannelInviteBody(name, threadId, title) {
  const t = typeof title === "string" && title ? `「${title}」` : "";
  return `总管邀请你加入频道「${name}」的讨论串 #${threadId}${t}，欢迎参与讨论。`;
}
// 发串入参 {name, title, body, invite} 组装：非法回 {error}；合法回
// {name, title, body, rootBody, invite, root}，root 为发根消息的
// bus_send 参数（agent console、channel 即频道名；新名即新频道，中转
// 发到不存在的 channel 即建出该频道）。标题拼在正文首行。
function buildChannelSendParams(input) {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  if (!channelNameOk(name)) return { error: "need channel name" };
  const title = typeof input?.title === "string" ? input.title.trim() : "";
  if (title.length > CHANNEL_TITLE_MAX) return { error: "title too long" };
  const body = typeof input?.body === "string" ? input.body : "";
  if (!body.trim()) return { error: "need body" };
  if (body.length > CHANNEL_BODY_MAX) return { error: "body too long" };
  if (input?.invite !== undefined && !Array.isArray(input.invite))
    return { error: "invite must be an array" };
  const invite = channelInviteRecipients(input?.invite);
  if (invite.length > CHANNEL_INVITE_MAX) return { error: "too many invites" };
  const rootBody = title ? `${title}\n${body}` : body;
  return { name, title, body, rootBody, invite,
    root: { agent: CHANNEL_SPEAKER_AGENT, channel: name, body: rootBody } };
}
// 串内回复入参组装：非法回 {error}；合法回 {name, thread, body, send}，
// send 为 bus_send 参数（agent console、channel 即频道名、threadId 指串号）。
function buildChannelReplyParams(name, threadId, body) {
  if (!channelNameOk(name)) return { error: "need channel name" };
  const id = channelThreadIdOk(threadId);
  if (!id) return { error: "need thread id" };
  const text = typeof body === "string" ? body : "";
  if (!text.trim()) return { error: "need body" };
  if (text.length > CHANNEL_BODY_MAX) return { error: "body too long" };
  return { name, thread: id, body: text,
    send: { agent: CHANNEL_SPEAKER_AGENT, channel: name, threadId: id, body: text } };
}
// bus_send 成功返回值取新消息 id：{id} 为主，兼容 {message:{id}} 与
// {messageId}；取不到回 null（调用方按写回失败处理）。
function extractSentMessageId(res) {
  const id = res?.id ?? res?.message?.id ?? res?.messageId;
  const n = Number(id);
  return Number.isFinite(n) && Math.floor(n) >= 1 ? Math.floor(n) : null;
}
// GET /api/channels 编排：bus_channels 读回后转任务书形状；中转失败抛错
// （路由层回 502）。bus 参数默认 busCall，测试可传桩 bus。
async function listChannels(bus = busCall) {
  const res = await bus("bus_channels", { agent: CONSOLE_AGENT });
  return parseChannelsResponse(res);
}
// GET /api/channel 编排：非法入参回 {error, status:400}；串不存在
// （bus_thread 报 message not found、或串为空、或根消息不在该频道）
// 回 {error, status:404}；其他中转失败抛错（路由层回 502）。
async function readChannelThread(name, thread, bus = busCall) {
  const id = channelThreadIdOk(thread);
  if (!channelNameOk(name) || !id) return { error: "bad channel or thread", status: 400 };
  let res;
  try {
    res = await bus("bus_thread", { agent: CONSOLE_AGENT, id });
  } catch (e) {
    if (/message not found/i.test(e?.message || "")) return { error: "thread not found", status: 404 };
    throw e;
  }
  const view = buildChannelThreadView(name, id, res);
  if (!view) return { error: "thread not found", status: 404 };
  return view;
}
// POST /api/channel/send 编排：先发根消息取串号（bus_send 未返回 id
// 时抛错，路由层回 502，不发邀请）；再按 invite 名单每人直发一条邀请
// 消息（带频道名与串号）；单人邀请失败只记进 inviteFailed，不中断其余
// 人、不推翻已建的串。成功回 {ok, threadId, invited, inviteFailed}。
async function sendChannelThread(input, bus = busCall) {
  const p = buildChannelSendParams(input);
  if (p.error) return { error: p.error, status: 400 };
  const sent = await bus("bus_send", p.root);
  const threadId = extractSentMessageId(sent);
  if (!threadId) throw new Error("bus_send returned no message id");
  const inviteFailed = [];
  let invited = 0;
  for (const member of p.invite) {
    try {
      await bus("bus_send", { agent: CHANNEL_SPEAKER_AGENT, to: member,
        body: buildChannelInviteBody(p.name, threadId, p.title) });
      invited++;
    } catch { inviteFailed.push(member); }
  }
  return { ok: true, threadId, invited, inviteFailed };
}
// POST /api/channel/:name/thread/:id/reply 编排：先读串确认存在
// （不存在回 404，不发消息）；再以 chovy 身份在串内追发回复。
async function replyChannelThread(name, thread, body, bus = busCall) {
  const p = buildChannelReplyParams(name, thread, body);
  if (p.error) return { error: p.error, status: 400 };
  const view = await readChannelThread(name, p.thread, bus);
  if (view.error) return view;
  await bus("bus_send", p.send);
  return { ok: true };
}

// 任务 #945：主人经控制台直接给成员发直消息。身份为 console
// （CHANNEL_SPEAKER_AGENT 同口径，中转按令牌绑定身份，不能冒充 chovy）；
// 前端分组把 console 归入 chovy 对话串，成员回复到 console 后同串可见。
// 入参 {to, body}：to 为成员名（非空、非广播 "*")，body 非空。
function buildDirectMessageParams(input) {
  const to = typeof input?.to === "string" ? input.to.trim() : "";
  if (!to || to === "*") return { error: "need recipient" };
  if (to.length > CHANNEL_NAME_MAX) return { error: "recipient too long" };
  const body = typeof input?.body === "string" ? input.body : "";
  if (!body.trim()) return { error: "need body" };
  if (body.length > CHANNEL_BODY_MAX) return { error: "body too long" };
  return { to, body, send: { agent: CHANNEL_SPEAKER_AGENT, to, body } };
}
// POST /api/message/send 编排：bus_send 发出后回 {ok, id, to}；
// 中转未返回 id 时抛错（路由层回 502），不静默假成功。
async function sendDirectMessage(input, bus = busCall) {
  const p = buildDirectMessageParams(input);
  if (p.error) return { error: p.error, status: 400 };
  const sent = await bus("bus_send", p.send);
  const id = extractSentMessageId(sent);
  if (!id) throw new Error("bus_send returned no message id");
  return { ok: true, id, to: p.to };
}
// 任务 #722：频道串列表服务端——纯函数与编排。
//   中转没有“列频道消息”工具，串根只能从 bus_inbox 里找：频道根消息特征
//   为 channel===频道名、threadId==null、to==="*"（频道广播）；直发消息
//   to===人名（即使 channel 字段也是 general）不是频道帖，必须排除。
//   bus_inbox 返回 {messages:[...]}（与 bus_thread 同形）；取 limit 500、
//   markRead false，只读不标已读。根消息 id 即串号，逐根调 bus_thread
//   （经 buildChannelThreadView）取整串再摘要。
// 从 bus_inbox 消息数组里挑指定频道的根消息 id（去重、保序）；
// 非数组输入回 []。
function extractChannelThreadRoots(name, messages) {
  const list = Array.isArray(messages) ? messages : [];
  const seen = new Set();
  const roots = [];
  for (const m of list) {
    if (!m || typeof m !== "object") continue;
    if (m.channel !== name) continue;
    if (m.threadId !== null && m.threadId !== undefined) continue;
    if (m.to !== "*") continue;
    const id = Number(m.id);
    if (!Number.isFinite(id) || Math.floor(id) < 1 || seen.has(Math.floor(id))) continue;
    seen.add(Math.floor(id));
    roots.push(Math.floor(id));
  }
  return roots;
}
// 串摘要：view 为 buildChannelThreadView 返回值
// {name, thread, messages:[{id, from, body, at}...]}（已按时间排好）。
// title 取根消息 body 首行（去空白，空则 ""）；firstAt/lastAt 取排序后
// 首末条的 at；count 为消息数。view 非法回 null。
// 任务 #741：加 lastActivityAt（即 lastAt，串内最后一条消息时间）与
// stale（最后活动距今超 STALE_THREAD_HOURS 小时为真）。
function summarizeChannelThread(name, threadId, view, now = Date.now()) {
  if (!view || view.name !== name || view.thread !== threadId) return null;
  const msgs = Array.isArray(view.messages) ? view.messages : [];
  if (!msgs.length) return null;
  const root = msgs.find((m) => m.id === threadId) || msgs[0];
  const body = typeof root?.body === "string" ? root.body : "";
  const title = body.split("\n")[0].trim();
  const lastAt = typeof msgs[msgs.length - 1].at === "string" ? msgs[msgs.length - 1].at : "";
  return { thread: threadId, title,
    firstAt: typeof msgs[0].at === "string" ? msgs[0].at : "",
    lastAt, lastActivityAt: lastAt, stale: isThreadStale(lastAt, now),
    count: msgs.length };
}
// GET /api/channel（不带 thread）编排：非法频道名回 {error, status:400}；
// bus_channels 查不到该频道回 {error, status:404}；bus_inbox 取根，逐根
// 调 bus_thread 取整串摘要，bus_thread 报 message not found 的根跳过，
// 其他中转失败抛错（路由层回 502）。串按串号倒序（最新串在前）；
// 频道存在但无串回 {name, threads: []}。
async function listChannelThreads(name, bus = busCall) {
  if (!channelNameOk(name)) return { error: "bad channel", status: 400 };
  const channels = parseChannelsResponse(await bus("bus_channels", { agent: CONSOLE_AGENT }));
  if (!channels.channels.some((c) => c.name === name))
    return { error: "channel not found", status: 404 };
  const inbox = await bus("bus_inbox", { agent: CONSOLE_AGENT, limit: 500, markRead: false });
  const inboxMsgs = Array.isArray(inbox?.messages) ? inbox.messages
    : (Array.isArray(inbox) ? inbox : []);
  const roots = extractChannelThreadRoots(name, inboxMsgs);
  const threads = [];
  for (const rootId of roots) {
    const view = await readChannelThread(name, rootId, bus);
    if (view.error) {
      if (view.status === 404) continue;
      return view;
    }
    const summary = summarizeChannelThread(name, rootId, view);
    if (summary) threads.push(summary);
  }
  threads.sort((a, b) => b.thread - a.thread);
  return { name, threads };
}
// GET /api/channel 分发：thread 为空/缺失时列该频道全部串；有值时读整串
// （readChannelThread，行为不变）。bus 参数默认 busCall，测试可传桩 bus。
async function getChannel(name, thread, bus = busCall) {
  if (thread === undefined || thread === null || String(thread).trim() === "")
    return listChannelThreads(name, bus);
  return readChannelThread(name, thread, bus);
}
// 任务 #808：控制台写接口令牌鉴权（设计 task-804/console-write-auth-design-804.md §1）。
// 只对 34 个写接口（W1–W34，见 WRITE_ROUTES）做前置鉴权：先鉴权后业务，
// 鉴权失败直接 401 {"error":"unauthorized"}，不区分缺失与错误，不回显令牌信息。
// 令牌明文永不落盘：服务端只存 SHA-256 摘要（文件 console-write-token.sha256，
// 600 权限，与 relay-key.txt / console-agent-token.txt 同目录，沿用 readSecret
// 同款只读口径）；比对用 crypto.timingSafeEqual 做常数时间比较。
// 开关 CONSOLE_WRITE_AUTH：默认 on（强制鉴权）；off 关闭鉴权直接放行并记审计
// auth.disabled；shadow 为影子模式（设计 §4.1 第 1 步）：只记审计 auth.shadow，
// 不拒绝任何请求。鉴权失败记审计 auth.denied（时间、接口、来源 IP，不记令牌值）。
// 读接口与静态页不走本中间件。写接口响应不带 Access-Control-Allow-Origin
// （§2.4；#1194 F-03 起读接口亦无通配 ACAO，仅白名单精确命中才回）。
// 部署时总管在服务端生成令牌与摘要文件；轮换 = 更新摘要文件 + 重启（§4.3）。
// 不部署到 A7A。
const WRITE_TOKEN_DIGEST_FILE = process.env.CONSOLE_WRITE_TOKEN_FILE || path.join(DIR, "console-write-token.sha256");
const WRITE_AUTH_MODE = (process.env.CONSOLE_WRITE_AUTH || "on").trim().toLowerCase();
// 34 个写接口（W1–W34）：方法 + 路径（:id 为数字段，与各路由的正则一致）。
// #1194 F-03：补 W33/W34 两条回收站写路由（此前只在限速清单，绕过
// 写令牌鉴权且被送上通配 ACAO）；终端标号重复的 W30 改 W32。
const WRITE_ROUTES = [
  ["POST", /^\/api\/review$/], // W1
  ["POST", /^\/api\/review\/bulk$/], // W2
  ["POST", /^\/api\/review\/owner-decision$/], // W3
  ["POST", /^\/api\/gate\/\d+\/release$/], // W4
  ["POST", /^\/api\/channel\/send$/], // W5
  ["POST", /^\/api\/channel\/[^/]+\/thread\/[^/]+\/reply$/], // W6
  ["POST", /^\/api\/auto-reassign\/toggle$/], // W7
  ["POST", /^\/api\/auto-reassign\/run$/], // W8
  ["POST", /^\/api\/usage\/nudge$/], // W9
  ["POST", /^\/api\/usage\/auto-nudge\/run$/], // W10
  ["POST", /^\/api\/claim-silence-nudge\/run$/], // W11
  ["POST", /^\/api\/alerts\/silence$/], // W12
  ["DELETE", /^\/api\/alerts\/silence$/], // W13
  ["POST", /^\/api\/alerts\/clear$/], // W14
  ["POST", /^\/api\/member\/dispatch-pause$/], // W15
  ["POST", /^\/api\/profiles$/], // W16
  ["POST", /^\/api\/soul$/], // W17
  ["POST", /^\/api\/soul\/dispatch$/], // W18
  ["POST", /^\/api\/soul\/receipt$/], // W19
  ["POST", /^\/api\/avatar$/], // W20
  ["POST", /^\/api\/templates$/], // W21
  ["DELETE", /^\/api\/templates$/], // W22
  ["PATCH", /^\/api\/templates\/\d+$/], // W23
  ["POST", /^\/api\/templates\/\d+\/dispatch$/], // W24
  ["POST", /^\/api\/tasks\/bulk$/], // W25
  ["POST", /^\/api\/tasks\/\d+\/reassign$/], // W26
  ["POST", /^\/api\/ws\/upload$/], // W27
  ["POST", /^\/api\/ws\/cleanup$/], // W28
  ["POST", /^\/api\/message\/send$/], // W29（#945 主人直接发消息）
  ["POST", /^\/api\/ws\/delete$/], // W30（#999 文件管理删除，移入 trash/）
  ["POST", /^\/api\/ws\/rename$/], // W31（#999 文件管理重命名）
  ["POST", /^\/api\/terminal\/run$/], // W32（#998 终端页签：执行命令，写令牌鉴权）
  ["POST", /^\/api\/ws\/trash\/restore$/], // W33（回收站恢复）
  ["DELETE", /^\/api\/ws\/trash$/], // W34（回收站彻底清除）
];
function isConsoleWriteRoute(method, pathname) {
  return WRITE_ROUTES.some(([m, re]) => m === method && re.test(pathname));
}
// 写接口路径（不限方法）：OPTIONS 预检也不带 ACAO 头，否则浏览器预检放行。
function isConsoleWriteRoutePath(pathname) {
  return WRITE_ROUTES.some(([, re]) => re.test(pathname));
}
function readWriteTokenDigest() {
  const hex = readSecret(WRITE_TOKEN_DIGEST_FILE);
  return typeof hex === "string" && /^[0-9a-f]{64}$/i.test(hex) ? hex.toLowerCase() : null;
}
function writeTokenMatches(token, digestHex) {
  if (typeof token !== "string" || !token || !digestHex) return false;
  const actual = crypto.createHash("sha256").update(token, "utf8").digest();
  const expected = Buffer.from(digestHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}
function clientIp(req) {
  return (req.socket && req.socket.remoteAddress) || "";
}
// 任务 #1195：本机中转头写鉴权（总管脚本 review_task.py 用）。
// 来源必须是 loopback（127.0.0.1/::1/::ffff:127.0.0.1），且
// x-bus-key 与 relay-key.txt 或 x-agent-token 与
// console-agent-token.txt 任一恒定时间比对命中（密钥文件与
// busCall 同源同目录，服务端只读不回显）；外部来源带中转头
// 也不放行，仍强制 x-console-token 写令牌。secrets 可注入供测试。
function isLoopbackIp(ip) {
  const v = normalizeRateLimitIp(ip);
  return v === "127.0.0.1" || v === "::1";
}
function secretEquals(presented, expected) {
  if (typeof presented !== "string" || !presented
      || typeof expected !== "string" || !expected) return false;
  const a = crypto.createHash("sha256").update(presented, "utf8").digest();
  const b = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(a, b);
}
function isLocalRelayWriteRequest(req, secrets) {
  if (!isLoopbackIp(clientIp(req))) return false;
  const s = secrets || { busKey: readSecret(BUS_KEY_FILE),
    agentToken: readSecret(BUS_TOKEN_FILE) };
  const headers = (req && req.headers) || {};
  return secretEquals(headers["x-bus-key"], s.busKey)
    || secretEquals(headers["x-agent-token"], s.agentToken);
}
// requireWriteToken：写接口前置鉴权中间件。放行返回 true；
// 拒绝时已回 401 并记审计，返回 false，调用方直接 return。
function requireWriteToken(req, res, pathname) {
  const ip = clientIp(req);
  const token = req.headers["x-console-token"];
  if (WRITE_AUTH_MODE === "off") {
    appendAudit("auth.disabled", pathname,
      `写接口鉴权已关闭（CONSOLE_WRITE_AUTH=off），直接放行；来源 ${ip}`, "system");
    return true;
  }
  const digest = readWriteTokenDigest();
  const ok = writeTokenMatches(token, digest);
  if (WRITE_AUTH_MODE === "shadow") {
    const state = ok ? "收到有效令牌"
      : (typeof token === "string" && token ? "收到错误令牌" : "未收到令牌");
    appendAudit("auth.shadow", pathname, `影子模式：${state}，不拒绝；来源 ${ip}`, "system");
    return true;
  }
  if (ok) return true;
  // #1195：本机中转头（loopback + relay-key/console-agent-token）
  // 作为写令牌的等价凭证，外部来源不适用（见 isLocalRelayWriteRequest）。
  if (isLocalRelayWriteRequest(req)) {
    appendAudit("auth.local-relay", pathname,
      `本机中转头鉴权放行；来源 ${ip}`, "system");
    return true;
  }
  appendAudit("auth.denied", pathname,
    `写接口鉴权失败（未收到令牌或令牌错误），返回 401；来源 ${ip}`, "system");
  res.writeHead(401, { "Content-Type": "application/json" });
  res.end('{"error":"unauthorized"}');
  return false;
}
// 任务 #1193 F-01：写接口同源校验。shadow/off 时令牌不构成防线，
// 跨站表单/脚本不得借浏览器发写请求：Origin 存在时其 host 必须与
// Host 逐字同源（协议不比，兼容代理 https->http），Origin 为 null/
// 非法/无 Host 一律拒绝；Sec-Fetch-Site: cross-site 同样拒绝。
// 无 Origin 的非浏览器调用（curl/脚本）放行，仍受令牌鉴权与限速。
function isSameOriginWriteRequest(req) {
  const headers = (req && req.headers) || {};
  const fetchSite = String(headers["sec-fetch-site"] || "").trim().toLowerCase();
  if (fetchSite === "cross-site") return false;
  const origin = headers.origin;
  if (origin === undefined || origin === null || origin === "") return true;
  const host = String(headers.host || "").trim().toLowerCase();
  if (!host) return false;
  let parsed;
  try { parsed = new URL(String(origin).trim()); } catch { return false; }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  return parsed.host.toLowerCase() === host;
}
function requireSameOriginWrite(req, res, pathname) {
  if (isSameOriginWriteRequest(req)) return true;
  appendAudit("auth.origin-denied", pathname,
    `写接口跨站来源已拒绝（Origin/Sec-Fetch-Site 非同源），返回 403；来源 ${clientIp(req)}`,
    "system");
  res.writeHead(403, { "Content-Type": "application/json" });
  res.end('{"error":"cross-origin write forbidden"}');
  return false;
}
// 任务 #904：控制台写接口尝试限速。覆盖全部写接口。
// #1194 F-03：两条回收站写路由已并入 WRITE_ROUTES（W33/W34），
// 限速清单与鉴权清单同步为同一份 34 条，不再分开维护防漏。
// 30 次/60 秒/IP：合法成批交付实测峰值 14 件/分钟（2026-12-15 #1494），取峰值约 2 倍余量；限速在鉴权前防令牌猜测，30/min 对强令牌猜测面可忽略（#1495）。
const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 60000;
const RATE_LIMIT_WRITE_ROUTES = [...WRITE_ROUTES];
function isRateLimitedWriteRoute(method, pathname) {
  return RATE_LIMIT_WRITE_ROUTES.some(([m, re]) => m === method && re.test(pathname));
}
// 来源地址归一：去空白、转小写、剥 IPv4-mapped IPv6 的 ::ffff: 前缀，
// 使 ::ffff:1.2.3.4 与 1.2.3.4 同桶；空地址归 "unknown" 同桶。
function normalizeRateLimitIp(ip) {
  let v = typeof ip === "string" ? ip.trim().toLowerCase() : "";
  if (v.startsWith("::ffff:")) v = v.slice("::ffff:".length);
  return v || "unknown";
}
// 阈值与窗口：常量为默认，环境变量 CONSOLE_RATE_LIMIT_MAX /
// CONSOLE_RATE_LIMIT_WINDOW_MS 可覆盖；非正整数（非数字、小数、≤0、空）
// 一律回退默认。env 参数供测试注入，缺省读 process.env。
function resolveRateLimitConfig(env = process.env) {
  const pick = (raw, fallback) => {
    if (raw === undefined || raw === null || String(raw).trim() === "") return fallback;
    const n = Number(raw);
    return Number.isInteger(n) && n > 0 ? n : fallback;
  };
  return {
    max: pick(env && env.CONSOLE_RATE_LIMIT_MAX, RATE_LIMIT_MAX),
    windowMs: pick(env && env.CONSOLE_RATE_LIMIT_WINDOW_MS, RATE_LIMIT_WINDOW_MS),
  };
}
// 滑动窗口判定（可测纯函数，store 由调用方传入的 Map<ip, 时间戳[]>）：
// 先清理全部过期条目（每次写尝试都扫一遍，空桶删除，防内存无限涨）；
// 窗口内已有 max 次时拒绝（不把被拒尝试记进窗口，窗口到期自动恢复），
// 回 {allowed:false, count: 窗口内次数+1, retryAfterSec}；未超限则记下
// 本次并放行，回 {allowed:true, count: 记后窗口内次数, retryAfterSec:0}。
function checkWriteRateLimit(store, ip, now = Date.now(), config = resolveRateLimitConfig()) {
  const max = Number.isInteger(config && config.max) && config.max > 0 ? config.max : RATE_LIMIT_MAX;
  const windowMs = Number.isInteger(config && config.windowMs) && config.windowMs > 0
    ? config.windowMs : RATE_LIMIT_WINDOW_MS;
  const cutoff = now - windowMs;
  for (const [key, stamps] of store) {
    const kept = stamps.filter((t) => t > cutoff);
    if (kept.length) store.set(key, kept); else store.delete(key);
  }
  const bucket = normalizeRateLimitIp(ip);
  const stamps = store.get(bucket) || [];
  if (stamps.length >= max) {
    const retryAfterSec = Math.max(1, Math.ceil((stamps[0] + windowMs - now) / 1000));
    return { allowed: false, count: stamps.length + 1, retryAfterSec, ip: bucket, max, windowMs };
  }
  stamps.push(now);
  store.set(bucket, stamps);
  return { allowed: true, count: stamps.length, retryAfterSec: 0, ip: bucket, max, windowMs };
}
// 进程内计数表（重启清零；限速只管尝试频率，不落盘）。
const writeRateLimitStore = new Map();
// enforceWriteRateLimit：写接口入口限速中间件。放行返回 true；超限时记审计
// write.rate-limit（来源地址、路径、窗口内次数；不记请求体、不记令牌值），
// 回 429 JSON {error, retryAfterSec} 并带 Retry-After 头，返回 false。
// deps 供测试注入 {now, store, config, audit}，缺省走进程计数表与 appendAudit。
function enforceWriteRateLimit(req, res, pathname, deps = {}) {
  const now = typeof deps.now === "number" ? deps.now : Date.now();
  const store = deps.store || writeRateLimitStore;
  const config = deps.config || resolveRateLimitConfig();
  const audit = typeof deps.audit === "function" ? deps.audit : appendAudit;
  const r = checkWriteRateLimit(store, clientIp(req), now, config);
  if (r.allowed) return true;
  audit("write.rate-limit", pathname,
    `写接口尝试限速：来源 ${r.ip}，路径 ${req.method} ${pathname}，` +
    `${Math.round(r.windowMs / 1000)} 秒窗口内第 ${r.count} 次（上限 ${r.max}），返回 429`, "system");
  res.writeHead(429, { "Content-Type": "application/json",
    "Retry-After": String(r.retryAfterSec) });
  res.end(JSON.stringify({
    error: "too many write requests (rate limit exceeded), retry later",
    retryAfterSec: r.retryAfterSec }));
  return false;
}

// 任务 #998：控制台终端页签服务端（POST /api/terminal/run）。
// 鉴权复用写令牌机制：本路由已进 WRITE_ROUTES（W32，#1194 改号），入口先过
// requireWriteToken（X-Console-Token），无令牌/错令牌 401 且不执行；
// 限速清单由 WRITE_ROUTES 展开，自动覆盖。命令以服务用户在 A7A 上
// 经 /bin/sh -c 执行，超时 30 秒，单路输出上限 256KB 截断并标注；
// cwd 必须在 /home/radxa 内（含其本身），越界拒绝；纯 cd 命令只更新
// 并返回 cwd，不起子进程。危险命令直接拒绝并返回原因，不执行。
// 命令与结果记审计（terminal.run / terminal.rejected：时间由审计
// 条目自带，含命令、cwd、退出码/拒绝原因），绝不记令牌。
const TERMINAL_HOME = process.env.FLEET_TERMINAL_HOME || "/home/radxa";
// 任务 #1193 F-01：终端是 RCE 面，默认关闭。只有 TERMINAL_ENABLED
// 显式为 1/true/on/yes 且写鉴权模式为 on（shadow/off 下令牌不拒绝，
// 终端不得借影子模式裸奔）时才启用；其余一律拒绝执行。
function isTerminalEnabled(env = process.env, writeAuthMode = WRITE_AUTH_MODE) {
  if (String(writeAuthMode || "").trim().toLowerCase() !== "on") return false;
  const v = String((env && env.TERMINAL_ENABLED) || "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "on" || v === "yes";
}
// 任务 #1193 F-01：终端子进程环境白名单。服务进程环境含中转/共享区
// 等密钥类变量，绝不整包继承；只保留运行必需项，HOME/TERM 固定。
const TERMINAL_ENV_ALLOWLIST = ["PATH", "LANG", "LC_ALL", "LC_CTYPE",
  "TZ", "USER", "LOGNAME", "SHELL"];
function sanitizedTerminalEnv(env = process.env, home = TERMINAL_HOME) {
  const out = {};
  for (const key of TERMINAL_ENV_ALLOWLIST) {
    const v = env && env[key];
    if (typeof v === "string" && v) out[key] = v;
  }
  if (!out.PATH) out.PATH = "/usr/local/bin:/usr/bin:/bin";
  out.HOME = home;
  out.TERM = "dumb";
  return out;
}
const TERMINAL_TIMEOUT_MS = 30000;
const TERMINAL_OUTPUT_LIMIT = 256 * 1024;
// 危险命令清单：命中即拒绝。只拦毁灭性/停机类，不拦日常运维命令。
const TERMINAL_DANGEROUS = [
  [/\brm\s+(?:-[a-zA-Z]*[rf][a-zA-Z]*\s+)+(?:--\s+)?(?:\/\*?|\/\s*$|~(?:\/\*)?\s*$|\$HOME(?:\/\*)?\s*$)/, "rm 递归删除根目录/家目录"],
  [/\brm\s+--(?:recursive|force)(?:\s+--(?:recursive|force))*\s+(?:\/\*?|~|\$HOME)(?:\s|$)/, "rm 递归删除根目录/家目录"],
  [/\bmkfs(?:\.[a-z0-9]+)?\b/, "mkfs 格式化文件系统"],
  [/\b(?:shutdown|reboot|poweroff|halt)\b/, "关机/重启命令"],
  [/\binit\s+[06]\b/, "init 切换到关机/重启运行级"],
  [/\bdd\b[^;|&]*\bof=\/dev\//, "dd 写入块设备"],
  [/>\s*\/dev\/(?:sd|nvme|mmcblk|vd)/, "重定向写入块设备"],
  [/:\s*\(\s*\)\s*\{[^}]*:\s*\|\s*:/, "fork 炸弹"],
  [/\bchmod\s+(?:-R\s+)?0?777\s+\/(?:\s|$)/, "chmod 777 根目录"],
  [/\bchown\s+-R\s+\S+\s+\/(?:\s|$)/, "chown 递归改根目录属主"],
  [/\bwipefs\b/, "wipefs 擦除文件系统签名"],
  [/\bblkdiscard\b/, "blkdiscard 擦除块设备"],
];
function terminalDangerReason(cmd) {
  const text = String(cmd || "");
  for (const [re, reason] of TERMINAL_DANGEROUS)
    if (re.test(text)) return reason;
  return null;
}
// cwd 解析与越界判定：空 = 家目录；相对路径按家目录解析；解析后必须
// 等于家目录或在其之下。存在时再用 realpath 复核，防符号链接越界。
// 返回 {ok:true, cwd} 或 {ok:false, error}。
function resolveTerminalCwd(cwd, home = TERMINAL_HOME) {
  const base = path.resolve(home);
  const raw = typeof cwd === "string" && cwd.trim() ? cwd.trim() : base;
  const expanded = raw === "~" ? base
    : raw.startsWith("~/") ? path.join(base, raw.slice(2)) : raw;
  const resolved = path.resolve(base, expanded);
  if (resolved !== base && !resolved.startsWith(base + path.sep))
    return { ok: false, error: `cwd 越界：只能在 ${base} 内（收到 ${raw}）` };
  let real = resolved;
  try { real = fs.realpathSync(resolved); } catch {
    return { ok: false, error: `cwd 不存在：${resolved}` };
  }
  let realBase = base;
  try { realBase = fs.realpathSync(base); } catch { /* 家目录不存在时用解析值 */ }
  if (real !== realBase && !real.startsWith(realBase + path.sep))
    return { ok: false, error: `cwd 越界：只能在 ${base} 内（收到 ${raw}）` };
  try {
    if (!fs.statSync(real).isDirectory())
      return { ok: false, error: `cwd 不是目录：${resolved}` };
  } catch { return { ok: false, error: `cwd 不存在：${resolved}` }; }
  return { ok: true, cwd: real };
}
// 纯 cd 命令识别：cd / cd <dir>（可带引号）；带 ; && | 等复合命令不算，
// 交 shell 执行且不更新 cwd。返回目标字符串（无参为 ""）或 null。
function parseTerminalCd(cmd) {
  const m = /^\s*cd(?:\s+("[^"]*"|'[^']*'|\S+))?\s*$/.exec(String(cmd || ""));
  if (!m) return null;
  let arg = m[1] || "";
  if (arg.length >= 2 && ((arg[0] === '"' && arg.endsWith('"'))
      || (arg[0] === "'" && arg.endsWith("'")))) arg = arg.slice(1, -1);
  return arg;
}
function truncateTerminalOutput(buf, limit = TERMINAL_OUTPUT_LIMIT) {
  if (buf.length <= limit) return { text: buf.toString("utf8"), truncated: false };
  return { text: buf.subarray(0, limit).toString("utf8")
    + `\n[输出已截断：超过 ${Math.round(limit / 1024)}KB 上限]`, truncated: true };
}
// 执行一条终端命令。opts 供测试注入 {home, timeoutMs, outputLimit}。
// 返回 {ok, exitCode, stdout, stderr, cwd, truncated, timedOut?, error?}；
// 拒绝类（危险命令/cwd 越界/空命令）ok=false 且带 error，不执行。
function runTerminalCommand(cmd, cwd, opts = {}) {
  const home = opts.home || TERMINAL_HOME;
  const timeoutMs = opts.timeoutMs || TERMINAL_TIMEOUT_MS;
  const limit = opts.outputLimit || TERMINAL_OUTPUT_LIMIT;
  const text = typeof cmd === "string" ? cmd.trim() : "";
  const cur = resolveTerminalCwd(cwd, home);
  if (!text)
    return Promise.resolve({ ok: false, exitCode: null, stdout: "", stderr: "",
      cwd: cur.ok ? cur.cwd : path.resolve(home), truncated: false, rejected: true,
      error: "命令为空" });
  const danger = terminalDangerReason(text);
  if (danger)
    return Promise.resolve({ ok: false, exitCode: null, stdout: "", stderr: "",
      cwd: cur.ok ? cur.cwd : path.resolve(home), truncated: false, rejected: true,
      error: `危险命令已拒绝：${danger}` });
  if (!cur.ok)
    return Promise.resolve({ ok: false, exitCode: null, stdout: "", stderr: "",
      cwd: path.resolve(home), truncated: false, rejected: true, error: cur.error });
  const cdArg = parseTerminalCd(text);
  if (cdArg !== null) {
    const target = cdArg === "" ? home
      : cdArg === "~" ? home
      : cdArg.startsWith("~/") ? path.join(home, cdArg.slice(2))
      : path.resolve(cur.cwd, cdArg);
    const next = resolveTerminalCwd(target, home);
    if (!next.ok)
      return Promise.resolve({ ok: false, exitCode: 1, stdout: "",
        stderr: next.error, cwd: cur.cwd, truncated: false, error: next.error });
    return Promise.resolve({ ok: true, exitCode: 0, stdout: "", stderr: "",
      cwd: next.cwd, truncated: false });
  }
  return new Promise((resolve) => {
    const child = spawn("/bin/sh", ["-c", text], {
      cwd: cur.cwd,
      env: sanitizedTerminalEnv(opts.env || process.env, home),
    });
    const outChunks = [], errChunks = [];
    let outLen = 0, errLen = 0, timedOut = false, settled = false;
    const collect = (chunks, len, chunk) => {
      if (len < limit) chunks.push(chunk.subarray(0, limit - len));
      return len + chunk.length;
    };
    child.stdout.on("data", (c) => { outLen = collect(outChunks, outLen, c); });
    child.stderr.on("data", (c) => { errLen = collect(errChunks, errLen, c); });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => { try { child.kill("SIGKILL"); } catch { /* 已退出 */ } }, 2000).unref();
    }, timeoutMs);
    const done = (exitCode, spawnError) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const out = truncateTerminalOutput(Buffer.concat(outChunks), limit);
      const err = truncateTerminalOutput(Buffer.concat(errChunks), limit);
      const truncated = out.truncated || err.truncated
        || outLen > limit || errLen > limit;
      const mark = (t, over) => over && !t.truncated
        ? { text: t.text + `\n[输出已截断：超过 ${Math.round(limit / 1024)}KB 上限]`, truncated: true } : t;
      const o = mark(out, outLen > limit), e = mark(err, errLen > limit);
      resolve({ ok: !timedOut && !spawnError && exitCode === 0,
        exitCode: timedOut ? null : exitCode,
        stdout: o.text, stderr: e.text, cwd: cur.cwd, truncated,
        ...(timedOut ? { timedOut: true,
          error: `命令超时（${Math.round(timeoutMs / 1000)} 秒），已终止` } : {}),
        ...(spawnError ? { error: `命令启动失败：${spawnError.message}` } : {}) });
    };
    child.on("error", (e) => done(null, e));
    child.on("close", (code) => done(code, null));
  });
}
// 任务 #1210：请求处理函数抽出命名，组网/loopback 两侧 server
// 实例共用同一份处理逻辑与进程内状态，不双轨实现。
const handleConsoleRequest = (req, res) => {
  // 任务 #1197 F-08：畸形 req.url 回 400，不抛到进程层。
  let url;
  try { url = new URL(req.url, "http://x"); } catch {
    res.writeHead(400, { "Content-Type": "application/json" });
    return res.end('{"error":"bad url"}');
  }
  // 任务 #879：/api JSON 响应 gzip 包装须在写接口鉴权 401 之前安装，
  // 使全部 /api JSON（含错误体）走同一发送规则；非 /api 不安装。
  installApiJsonGzip(req, res, url.pathname);
  // 任务 #808：写接口不带 Access-Control-Allow-Origin（设计 §2.4）。
  // #1194 F-03：读接口亦移除无条件通配 ACAO（任意外站可跨域窃取
  // 全量读数据）；控制台同源部署不需跨域，个别工具经环境变量
  // CONSOLE_CORS_ORIGIN 白名单（单个精确 Origin）放行。写接口与
  // 写路径 OPTIONS 预检永不带该头。写接口先过令牌鉴权再进业务。
  const isWrite = isConsoleWriteRoute(req.method, url.pathname);
  const allowedCorsOrigin = (process.env.CONSOLE_CORS_ORIGIN || "").trim();
  if (allowedCorsOrigin && !isWrite && !(req.method === "OPTIONS" && isConsoleWriteRoutePath(url.pathname))
      && req.headers.origin === allowedCorsOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedCorsOrigin);
    res.setHeader("Vary", "Origin");
  }
  // 任务 #1193 F-01：写接口（含 #1194 并入的 W33/W34）与写路径
  // OPTIONS 预检先过同源校验，跨站 403，不进限速/鉴权/业务。
  if ((isRateLimitedWriteRoute(req.method, url.pathname)
      || (req.method === "OPTIONS" && isConsoleWriteRoutePath(url.pathname)))
    && !requireSameOriginWrite(req, res, url.pathname)) return;
  // 任务 #904：写尝试先过限速（34 条写接口全覆盖），超限 429；
  // 未超限再走原令牌鉴权，顺序与形状不变。
  if (isRateLimitedWriteRoute(req.method, url.pathname)
    && !enforceWriteRateLimit(req, res, url.pathname)) return;
  if (isWrite && !requireWriteToken(req, res, url.pathname)) return;
  // 任务 #998：终端执行（鉴权已在入口按 W32 完成，401 不进到这里）。
  if (url.pathname === "/api/terminal/run" && req.method === "POST") {
    // 任务 #1193 F-01：shadow/off 或 TERMINAL_ENABLED 未开启时终端
    // 一律 403 不执行（shadow 下 requireWriteToken 不拒绝，此处兜底）。
    if (!isTerminalEnabled()) {
      appendAudit("terminal.rejected", "/api/terminal/run",
        `终端未启用（TERMINAL_ENABLED 未开启或写鉴权非 on，当前模式 ${WRITE_AUTH_MODE}），返回 403 不执行`,
        "system");
      res.writeHead(403, { "Content-Type": "application/json" });
      return res.end('{"error":"terminal disabled"}');
    }
    readJsonBody(req, res, 20000, async (input) => {
      const cmd = typeof input.cmd === "string" ? input.cmd : "";
      const r = await runTerminalCommand(cmd, input.cwd);
      if (r.rejected) {
        appendAudit("terminal.rejected", "/api/terminal/run",
          `终端命令被拒绝：${cmd.slice(0, 500)}；cwd=${r.cwd}；原因：${r.error}`, "总管");
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(JSON.stringify(r));
      }
      appendAudit("terminal.run", "/api/terminal/run",
        `终端命令：${cmd.slice(0, 500)}；cwd=${r.cwd}；退出码=${r.exitCode}`
        + (r.timedOut ? "；超时已终止" : "") + (r.truncated ? "；输出已截断" : ""), "总管");
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(r));
    });
    return;
  }
  if (url.pathname === "/api/review" && req.method === "POST") {
    readJsonBody(req, res, 10000, async (input) => {
      const id = Number(input.id);
      const decision = input.decision;
      if (!id || (decision !== "approved" && decision !== "rejected")) {
        res.writeHead(400); return res.end('{"error":"need id and decision approved|rejected"}');
      }
      const by = String(input.by || "总管").slice(0, 20);
      const note = String(input.note || "").slice(0, 500);
      if (decision === "rejected" && !note.trim()) {
        res.writeHead(400); return res.end('{"error":"rejected needs a reason"}');
      }
      // 任务 #663 订正：已取消任务的总管核对评审附 verifiedBy 与 evidence
      //（applyReview 内校验缺失回 400；done 任务忽略这两字段）。
      const verifiedBy = String(input.verifiedBy || "").slice(0, 50);
      const evidence = String(input.evidence || "").slice(0, 1000);
      // 任务 #436：单条评审走共用流程 applyReview
      const r = await applyReview(id, decision, by, note, { verifiedBy, evidence });
      if (!r.ok) {
        // 任务 #484：写回未确认不是失败，仍回 502 提示调用方核查，但正文
        // 以 unconfirmed 与 status 加以区分，不与写回失败混同。
        if (r.unconfirmed) {
          res.writeHead(502);
          return res.end(JSON.stringify({ error: r.error, unconfirmed: true, status: "写回未确认" }));
        }
        const status = r.error === "review write-back failed" ? 502 : 400;
        res.writeHead(status); return res.end(JSON.stringify({ error: r.error }));
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id: r.id, ...r.rec, deduped: r.deduped }));
    });
    return;
  }
  // 任务 #436：批量评审。入参 { ids, decision, by, note }，逐项走 applyReview
  //（与单项同一路写回、#433 去重、每项记 review.approved/review.rejected
  // 审计）；逐项结果不中断整批，单项失败只记进 results；最后另记一条
  // review.bulk 汇总审计（target review:bulk）。ids 为空、超过 50 个、
  // decision 非法或驳回无原因回 400。
  if (url.pathname === "/api/review/bulk" && req.method === "POST") {
    readJsonBody(req, res, 10000, async (input) => {
      const ids = input.ids;
      const decision = input.decision;
      if (!Array.isArray(ids) || ids.length === 0 || ids.length > REVIEW_BULK_MAX_IDS
          || (decision !== "approved" && decision !== "rejected")) {
        res.writeHead(400); return res.end(JSON.stringify({ error: "need ids (1-50) and decision approved|rejected" }));
      }
      const by = String(input.by || "总管").slice(0, 20);
      const note = String(input.note || "").slice(0, 500);
      if (decision === "rejected" && !note.trim()) {
        res.writeHead(400); return res.end(JSON.stringify({ error: "rejected needs a reason" }));
      }
      const results = [];
      for (const rawId of ids) {
        const r = await applyReview(rawId, decision, by, note);
        // 任务 #484：写回未确认的项带出 unconfirmed 与 status，批量结果
        // 里与成功/失败区分开；不写本地、不重复留言已在 applyReview 内保证。
        results.push({ id: r.id, ok: r.ok, deduped: r.deduped, error: r.error,
          ...(r.unconfirmed ? { unconfirmed: true, status: "写回未确认" } : {}) });
      }
      const okCount = results.filter((r) => r.ok).length;
      const dedupCount = results.filter((r) => r.deduped).length;
      const unconfirmedCount = results.filter((r) => r.unconfirmed).length;
      const failCount = results.length - okCount - unconfirmedCount;
      appendAudit("review.bulk", "review:bulk",
        `批量评审${decision === "approved" ? "过审" : "驳回"}：共 ${results.length} 项，成功 ${okCount}，去重 ${dedupCount}，未确认 ${unconfirmedCount}，失败 ${failCount}（任务 ${ids.join("、")}）`, by);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ results, decision, by }));
    });
    return;
  }
  // 任务 #467：待主人决定标记。入参 { ids, by, note }，逐项走
  // applyOwnerDecision（只写本地 reviews.json，不向中转写 verdict，每项记
  // review.owner-decision 审计）；逐项结果不中断整批，单项失败只记进
  // results。ids 为空、超过 50 个或 note 为空回 400。
  if (url.pathname === "/api/review/owner-decision" && req.method === "POST") {
    readJsonBody(req, res, 10000, (input) => {
      const ids = input.ids;
      const note = String(input.note || "").slice(0, 500);
      if (!Array.isArray(ids) || ids.length === 0 || ids.length > REVIEW_BULK_MAX_IDS || !note.trim()) {
        res.writeHead(400); return res.end(JSON.stringify({ error: "need ids (1-50) and note" }));
      }
      const by = String(input.by || "总管").slice(0, 20);
      const results = [];
      for (const rawId of ids) {
        const r = applyOwnerDecision(rawId, by, note);
        results.push({ id: r.id, ok: r.ok, error: r.error });
      }
      const okCount = results.filter((r) => r.ok).length;
      appendAudit("review.owner-decision", "review:owner-decision",
        `待主人决定：共 ${results.length} 项，成功 ${okCount}，失败 ${results.length - okCount}，原因：${note}（任务 ${ids.join("、")}）`, by);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ results, by, note }));
    });
    return;
  }
  if (url.pathname === "/api/review") {
    // 任务 #664：journal 比快照新时 buildReviewLive 走实时分支覆盖任务表；
    // 实时失败时 readDataLive 已回落快照，此处再兜底一次同步 buildReview，
    // /api/review 返回形状不变。
    buildReviewLive().then((rv) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(rv));
    }).catch(() => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(buildReview()));
    });
    return;
  }
  // 任务 #706：高风险任务审批门——待放行列表。
  // GET /api/gate：返回 {pending, released, counts}（见 buildGateListFromData）。
  // 与 GET /api/review 同款实时分支：journal 比快照新时走 buildGateListLive，
  // 实时失败时 readDataLive 已回落快照，此处再兜底一次同步 buildGateList。
  // 只读，不记审计。
  if (url.pathname === "/api/gate" && req.method === "GET") {
    buildGateListLive().then((g) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(g));
    }).catch(() => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(buildGateList()));
    });
    return;
  }
  // 任务 #706：高风险任务审批门——放行。
  // POST /api/gate/:id/release，入参 {by}（by 缺失时默认“总管”，与审计同款）。
  // 顺序：实时读回任务 → 校验（不存在 404；正文不带标记 400 not-high-risk；
  // 已完成/已取消 400；已有本地放行记录时直接回 200 already，不重复动作）
  // → 任务 comments 里无放行留言时先留言（bus_comment_task，首行「放行：」，
  // 留言即任务 history，见文件头 #706；留言失败回 502，不记放行、不发消息）
  // → 经 console 号给该成员（claimedBy 或 assignee）发一条中转消息
  // 「任务 #N 已放行，可以执行」（bus_send；失败回 502，不记放行）
  // → 写 gate-releases.json 并记审计 gate.released。
  // 留言已落地但本地无记录时：认领该留言（不重复留言），仍发一次放行消息
  // 再记本地记录与审计——放行消息正文本身是幂等的，重复一次无害；只有
  // 本地记录已存在时才完全跳过（already）。不碰用量守门与自动改派。
  {
    const m = url.pathname.match(/^\/api\/gate\/(\d+)\/release$/);
    if (m && req.method === "POST") {
      const id = Number(m[1]);
      readJsonBody(req, res, 10000, async (input) => {
        const by = auditActor(input);
        const task = await fetchTaskForGate(id);
        if (!task) { res.writeHead(404); return res.end('{"error":"no task"}'); }
        if (!isHighRiskTask(task)) {
          res.writeHead(400);
          return res.end(JSON.stringify({ error: "not-high-risk",
            reason: "任务正文不以【高风险·待放行】开头，不是待放行任务" }));
        }
        if (task.status === "done" || task.status === "cancelled") {
          res.writeHead(400); return res.end('{"error":"task already finished"}');
        }
        const releases = readGateReleases();
        const existing = gateReleaseOf(releases, id);
        if (existing) {
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ ok: true, already: true, id,
            assignee: task.assignee, to: task.claimedBy || task.assignee,
            by: existing.by, at: existing.at }));
        }
        const at = new Date().toISOString();
        const to = task.claimedBy || task.assignee;
        const adoptedComment = hasGateReleaseComment(task);
        if (!adoptedComment) {
          const comment = `放行：任务 #${id} 已放行，可以执行\n${by} ${at}\n高风险审批门放行，成员可以执行`;
          try {
            await busCall("bus_comment_task", { agent: CONSOLE_AGENT, id, body: comment });
          } catch (e) {
            console.error("gate release comment failed:", e.message);
            res.writeHead(502); return res.end(JSON.stringify({ error: "gate release failed" }));
          }
        }
        try {
          await busCall("bus_send", { agent: CONSOLE_AGENT, to, body: `任务 #${id} 已放行，可以执行` });
        } catch (e) {
          console.error("gate release notify failed:", e.message);
          res.writeHead(502); return res.end(JSON.stringify({ error: "gate release notify failed" }));
        }
        releases[String(id)] = { by, at };
        writeGateReleases(releases);
        appendAudit("gate.released", `task:${id}`,
          `任务 #${id} 已放行${adoptedComment ? "（认领中转已有放行留言）" : ""}：${to} 可以执行`, by);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, id, assignee: task.assignee, to, by, at, adoptedComment }));
      });
      return;
    }
  }
  if (url.pathname === "/api/state") {
    const uf = url.searchParams.get("urgency");
    const sinceSeq = parseSinceSeq(url.searchParams.get("sinceSeq"));
    // 任务 #705：差量模式——客户端带上次 seq，无新事件只回 { seq, changed: false }；
    // 其余情况回全量（形状与原来一致）。实时失败时回落同步 buildStateDelta。
    // 在岗采样（#284）：只在全量刷新时记一笔；差量小响应无 agents，不采样。
    buildStateDeltaLive(sinceSeq, uf === "urgent" ? "urgent" : null).then((st) => {
      if (st.agents) appendHeartbeatSamples(st.agents, Date.now());
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(st));
    }).catch(() => {
      const st = buildStateDelta(sinceSeq, uf === "urgent" ? "urgent" : null);
      if (st.agents) appendHeartbeatSamples(st.agents, Date.now());
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(st));
    });
    return;
  }
  // 中转登记文件分页（任务 #564）：GET /api/files?limit=&offset=，
  // 与 /api/state 的 relayFiles 摘要同源（同一 readDataCached 快照）；
  // limit 缺省 50、上限 200，offset 缺省 0，非法回落缺省；只读，不记审计。
  if (url.pathname === "/api/files") {
    const page = relayFilesPage(readDataCached(),
      url.searchParams.get("limit"), url.searchParams.get("offset"));
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(page));
  }
  // 收件箱分页：控制台侧（任务 #303，2026-12-01 热修复）：GET /api/inbox?since=&limit=，
  // 读本地中转数据文件（与 /api/state 同一来源，全量消息），与中转 #299 同一套语义：
  // 紧急在前、同组时间倒序（sortMessages）；since 只返回 id 大于 since 的消息；
  // limit 从最新端截取，缺省 50；非法 since 按缺省、非法 limit 回落 50。
  if (url.pathname === "/api/inbox" && req.method === "GET") {
    const sinceRaw = url.searchParams.get("since");
    const sinceNum = sinceRaw === null ? null : Number(sinceRaw);
    const since = sinceNum !== null && Number.isFinite(sinceNum)
      && Math.floor(sinceNum) >= 1 ? Math.floor(sinceNum) : null;
    const limitRaw = url.searchParams.get("limit");
    const limitNum = limitRaw === null ? 50 : Number(limitRaw);
    const limit = Number.isFinite(limitNum) && limitNum > 0
      ? Math.min(500, Math.floor(limitNum)) : 50; // #1202 F-15 封顶
    let d;
    try { d = readDataCached(); } catch (e) { // #1202 F-15 不重读 91MB
      console.error("inbox failed:", e.message);
      res.writeHead(502); res.end(JSON.stringify({ error: "inbox unavailable" }));
      return;
    }
    let messages = sortMessages(d.messages || []);
    if (since !== null) messages = messages.filter((m) => Number(m.id) > since);
    messages = messages.slice(0, limit);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ messages }));
    return;
  }
  // 频道讨论（任务 #711）：GET /api/channels 列全部频道与消息数；
  // GET /api/channel?name=<频道名>&thread=<串号> 读整串（时间顺序完整呈现）；
  // POST /api/channel/send 发新串（新名即新频道，invite 成员各直发一条邀请）；
  // POST /api/channel/:name/thread/:id/reply 在已有串里追发回复。
  // 发言身份为 console（见 CHANNEL_SPEAKER_AGENT）；中转失败回 502，
  // 串不存在回 404，入参非法回 400。
  if (url.pathname === "/api/channels" && req.method === "GET") {
    listChannels().then((r) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(r));
    }).catch((e) => {
      console.error("channels failed:", e.message);
      res.writeHead(502); res.end(JSON.stringify({ error: "channels unavailable" }));
    });
    return;
  }
  // GET /api/channel：不带 thread 列该频道全部串（#722 getChannel），
  // 带 thread 读指定整串；频道不存在回 404，入参非法回 400，中转失败回 502。
  if (url.pathname === "/api/channel" && req.method === "GET") {
    const name = url.searchParams.get("name") || "";
    const thread = url.searchParams.get("thread") || "";
    getChannel(name, thread).then((r) => {
      if (r.error) { res.writeHead(r.status || 400); return res.end(JSON.stringify({ error: r.error })); }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(r));
    }).catch((e) => {
      console.error("channel read failed:", e.message);
      res.writeHead(502); res.end(JSON.stringify({ error: "channel unavailable" }));
    });
    return;
  }
  if (url.pathname === "/api/channel/send" && req.method === "POST") {
    readJsonBody(req, res, 100000, async (input) => {
      try {
        const r = await sendChannelThread(input);
        if (r.error) { res.writeHead(r.status || 400); return res.end(JSON.stringify({ error: r.error })); }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(r));
      } catch (e) {
        console.error("channel send failed:", e.message);
        res.writeHead(502); res.end(JSON.stringify({ error: "channel send failed" }));
      }
    });
    return;
  }
  // POST /api/message/send（#945）：主人直接给成员发直消息，console 身份
  // 经 bus_send 发出；写鉴权走 WRITE_ROUTES W29（x-console-token）。
  if (url.pathname === "/api/message/send" && req.method === "POST") {
    readJsonBody(req, res, 100000, async (input) => {
      try {
        const r = await sendDirectMessage(input);
        if (r.error) { res.writeHead(r.status || 400); return res.end(JSON.stringify({ error: r.error })); }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(r));
      } catch (e) {
        console.error("message send failed:", e.message);
        res.writeHead(502); res.end(JSON.stringify({ error: "message send failed" }));
      }
    });
    return;
  }
  const channelReplyMatch = url.pathname.match(/^\/api\/channel\/([^/]+)\/thread\/([^/]+)\/reply$/);
  if (channelReplyMatch && req.method === "POST") {
    let name = "";
    try { name = decodeURIComponent(channelReplyMatch[1]); } catch { name = ""; }
    const thread = channelReplyMatch[2];
    readJsonBody(req, res, 100000, async (input) => {
      try {
        const r = await replyChannelThread(name, thread, input?.body);
        if (r.error) { res.writeHead(r.status || 400); return res.end(JSON.stringify({ error: r.error })); }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(r));
      } catch (e) {
        console.error("channel reply failed:", e.message);
        res.writeHead(502); res.end(JSON.stringify({ error: "channel reply failed" }));
      }
    });
    return;
  }
  // 导出报表（任务 #263）：week 缺省本周，format 缺省 json；非法回 400。
  if (url.pathname === "/api/report") {
    const format = url.searchParams.get("format") || "json";
    if (format !== "json" && format !== "csv") {
      res.writeHead(400); return res.end('{"error":"format must be json|csv"}');
    }
    const weekParam = parseWeekParam(url.searchParams.get("week"));
    if (!weekParam) {
      res.writeHead(400); return res.end('{"error":"bad week, use YYYY-Www"}');
    }
    const report = buildReport(weekParam);
    if (format === "csv") {
      res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8" });
      return res.end(reportToCsv(report));
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(report));
  }
  // 控制台自动改派（任务 #266）：GET 查开关与历史；POST toggle 翻转开关
  // （body 传 {enabled} 则按指定值设）；POST run 立刻跑一次检查。
  // 任务 #795：toggle 成功后记一条审计 auto-reassign.toggle（actor 取 body.by，
  // 缺省“总管”；detail 写开关新值）；GET 多返回只读字段 mtime
  // （auto_reassign.json 的最后修改时间，供轮检开关状态项用）。
  if (url.pathname === "/api/auto-reassign" && req.method === "GET") {
    const s = readAutoReassign();
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ enabled: s.enabled, history: autoReassignHistory(s), mtime: autoReassignMtime() }));
  }
  if (url.pathname === "/api/auto-reassign/toggle" && req.method === "POST") {
    readJsonBody(req, res, 10000, (input) => {
      const s = readAutoReassign();
      if (typeof input.enabled === "boolean") s.enabled = input.enabled;
      else s.enabled = !s.enabled;
      writeAutoReassign(s);
      // 任务 #795：成功切换后记审计（失败操作不记：非法 JSON 时 readJsonBody
      // 已回 400，不进此处）。appendAudit 写失败只记日志，不影响本次切换。
      appendAudit("auto-reassign.toggle", "auto-reassign",
        `自动改派开关设为${s.enabled ? "开启" : "关闭"}（enabled=${s.enabled}）`,
        auditActor(input));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, enabled: s.enabled }));
    });
    return;
  }
  if (url.pathname === "/api/auto-reassign/run" && req.method === "POST") {
    readJsonBody(req, res, 10000, async () => {
      const r = await runAutoReassign();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(r));
    });
    return;
  }
  // 停滞自动取证快照（任务 #337）：GET /api/diagnosis 返回快照列表
  // （文件名、时间、成员、原任务号，另附 trigger 与新任务号），
  // 来源见 listDiagnosisSnapshots；目录不存在时返回空列表，不报错。
  if (url.pathname === "/api/diagnosis" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ snapshots: listDiagnosisSnapshots() }));
  }
  // 更新日志（任务 #930）：只读返回同目录 changelog.json 的条目；
  // 文件缺失/坏 JSON 时 readChangelog 回空列表加 error，仍 200，不 500。
  if (url.pathname === "/api/changelog" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(readChangelog()));
  }
  if (url.pathname === "/api/usage/history") {
    const u = readUsage();
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(Array.isArray(u.history) ? u.history : []));
  }
  // 用量预测（任务 #824）：GET /api/usage/forecast 返回每成员当前值、
  // 增速、预测值、重置时间与是否会在重置前触 80%/95% 线，见
  // computeUsageForecast；只读 usage.json，不写文件。无成员时 members 为空数组。
  if (url.pathname === "/api/usage/forecast" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(computeUsageForecast(readUsage())));
  }
  // 用量催报（任务 #429）：POST /api/usage/nudge {member}，经 console 号
  // bus_create_task 建「用量自报」任务。建任务前走与模板派发同一守门
  // （同一顺序：停派 → 在岗预检 → 用量线）：停派成员回 409
  // （error member-dispatch-paused），静默超 30 分钟回 409
  // （error member-silent，checkMemberLiveness），本周用量 ≥80% 回 409
  // （error usage-at-limit）；三类拒绝都不建任务，只记一条拒绝审计
  // usage.nudge-refused，不记成功审计。入参缺 member 回 400；
  // 非注册成员回 400；中转建任务失败或未返回任务 id 回 502。
  // 成功回 {ok, id, taskId, member, title, weekPct} 并记审计 usage.nudge
  // （weekPct 为建任务时读到的本周用量，无记录时为 null）。
  if (url.pathname === "/api/usage/nudge" && req.method === "POST") {
    // 主人 2026-12-15 19:46 令：用量催报取消，手动催报同样停用。
    res.writeHead(410, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "usage-nudge-disabled",
      reason: "用量上报机制已取消，统一由总管自查" }));
    readJsonBody(req, res, 10000, async (input) => {
      // 任务 #367 同款别名：member 为主，agent/assignee 为别名。
      const member = typeof input.member === "string" && input.member.trim()
        ? input.member.trim()
        : (typeof input.agent === "string" ? input.agent.trim()
          : (typeof input.assignee === "string" ? input.assignee.trim() : ""));
      if (!member) { res.writeHead(400); return res.end('{"error":"need member"}'); }
      // 任务 #794：用量催报在岗预检改走 readDataLive（沿 #639/#647 同款口径）。
      const d = await readDataLive();
      if (!(d.agents || []).some((a) => a.name === member)) {
        res.writeHead(400); return res.end('{"error":"no member"}');
      }
      // 任务 #363：停派成员拒绝催报——与模板派发同一顺序与同一拒绝审计口径。
      if (isDispatchPaused(member)) {
        appendAudit("usage.nudge-refused", `member:${member}`,
          `拒绝催报给 ${member}：成员已暂停派活；未建任务`, auditActor(input));
        res.writeHead(409);
        return res.end(JSON.stringify({ error: "member-dispatch-paused",
          reason: `成员 ${member} 已暂停派活，拒绝催报`, member }));
      }
      // 任务 #271：在岗预检——静默超 30 分钟拒绝催报，只记一条拒绝审计。
      const gate = checkMemberLiveness(d, member);
      if (!gate.ok) {
        appendAudit("usage.nudge-refused", `member:${member}`,
          livenessRefusalDetail(member, gate, "催报"), auditActor(input));
        res.writeHead(409);
        return res.end(JSON.stringify({ error: "member-silent",
          reason: gate.reason, member, silentMinutes: gate.silentMinutes,
          lastSeenAt: gate.lastSeenAt }));
      }
      // 任务 #429：本周用量 ≥80% 不催——已到线，催无意义。
      const weekPct = memberWeekPct(member, { ignoreStale: true });
      if (weekPct !== null && weekPct >= USAGE_NUDGE_LIMIT_PCT) {
        appendAudit("usage.nudge-refused", `member:${member}`,
          `拒绝催报给 ${member}：本周用量 ${weekPct}% 已到 ${USAGE_NUDGE_LIMIT_PCT}%（含）以上，催无意义；未建任务`,
          auditActor(input));
        res.writeHead(409);
        return res.end(JSON.stringify({ error: "usage-at-limit",
          reason: `成员 ${member} 本周用量 ${weekPct}% 已到 ${USAGE_NUDGE_LIMIT_PCT}%（含）以上，催无意义`,
          member, weekPct }));
      }
      let created;
      try {
        created = await busCall("bus_create_task",
          { agent: CONSOLE_AGENT, assignee: member,
            title: USAGE_NUDGE_TITLE, body: usageNudgeBody() });
      } catch (e) {
        console.error("usage nudge failed:", e.message);
        res.writeHead(502); return res.end(JSON.stringify({ error: "nudge failed" }));
      }
      const taskId = created && (created.id ?? (created.task && created.task.id));
      if (!taskId) {
        res.writeHead(502); return res.end(JSON.stringify({ error: "nudge failed" }));
      }
      appendAudit("usage.nudge", `member:${member}`,
        `催报用量自报任务 #${taskId} 给 ${member}（本周用量 ${weekPct === null ? "未知" : weekPct + "%"}）`,
        auditActor(input));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, id: taskId, taskId, member,
        title: USAGE_NUDGE_TITLE, weekPct }));
    });
    return;
  }
  // 用量过期自动催报（任务 #580）：POST /api/usage/auto-nudge/run 立刻跑一次
  // 检查（供控制台手动触发与测试），回 runUsageAutoNudge 的汇总。
  if (url.pathname === "/api/usage/auto-nudge/run" && req.method === "POST") {
    readJsonBody(req, res, 10000, async () => {
      const r = await runUsageAutoNudge();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(r));
    });
    return;
  }
  // 领取静默催报（任务 #757）：POST /api/claim-silence-nudge/run 立刻跑一次
  // 检查（供控制台手动触发与测试），回 runClaimSilenceNudge 的汇总。
  if (url.pathname === "/api/claim-silence-nudge/run" && req.method === "POST") {
    readJsonBody(req, res, 10000, async () => {
      const r = await runClaimSilenceNudge();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(r));
    });
    return;
  }
  if (url.pathname === "/api/audit" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ audit: listAudit(Number(url.searchParams.get("limit"))) }));
  }
  if (url.pathname === "/api/alerts") {
    // 任务 #639：journal 比快照新时 buildAlertsLive 走实时分支覆盖任务/
    // 成员状态；实时失败时 readDataLive 已回落快照，此处再兜底一次同步
    // buildAlerts，/api/alerts 返回形状不变。
    buildAlertsLive().then((al) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(al));
    }).catch((e) => {
      console.error("console live alerts failed, falling back to snapshot:", e.message);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(buildAlerts()));
    });
    return;
  }
  // 告警历史与静默（任务 #245）。
  if (url.pathname === "/api/alerts/history" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ history: listAlertsHistory() }));
  }
  if (url.pathname === "/api/alerts/silence" && req.method === "GET") {
    // 任务 #788：纯读，不写文件；过期条目清理移到 POST/DELETE 写路径。
    const live = listSilences(Date.now());
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ silences: live }));
  }
  if (url.pathname === "/api/alerts/silence" && req.method === "POST") {
    readJsonBody(req, res, 10000, (input) => {
      if (!nonEmptyString(input.kind)) {
        res.writeHead(400); return res.end('{"error":"need non-empty kind"}');
      }
      const hours = Number(input.hours);
      if (!Number.isFinite(hours) || hours <= 0) {
        res.writeHead(400); return res.end('{"error":"need hours > 0"}');
      }
      const agent = typeof input.agent === "string" && input.agent.trim()
        ? input.agent.trim() : null;
      const silence = { kind: input.kind.trim(), agent,
        until: new Date(Date.now() + hours * 3600 * 1000).toISOString() };
      const list = listSilences(Date.now())
        .filter((s) => !(s.kind === silence.kind && (s.agent ?? null) === agent));
      list.push(silence);
      writeSilences(list);
      appendAudit("silence.create", `silence:${silence.kind}`,
        `成员 ${agent ?? "全部"}，静默至 ${silence.until}`, auditActor(input));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, silence }));
    });
    return;
  }
  if (url.pathname === "/api/alerts/silence" && req.method === "DELETE") {
    const kind = url.searchParams.get("kind") || "";
    if (!kind.trim()) { res.writeHead(400); return res.end('{"error":"need kind"}'); }
    const agentParam = url.searchParams.get("agent");
    const agent = agentParam === null ? null : agentParam;
    const list = listSilences(Date.now()); // 任务 #788：写路径顺带清过期
    const idx = list.findIndex((s) => s.kind === kind
      && (s.agent ?? null) === agent && Date.parse(s.until) > Date.now());
    if (idx < 0) { res.writeHead(404); return res.end('{"error":"no silence"}'); }
    const [deleted] = list.splice(idx, 1);
    writeSilences(list);
    appendAudit("silence.delete", `silence:${kind}`,
      `成员 ${agent ?? "全部"}，原静默至 ${deleted.until}`,
      auditActor({ by: url.searchParams.get("by") }));
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, deleted }));
  }
  // 任务 #406：手动清除单条当前告警。POST /api/alerts/clear，
  // 入参 {fingerprint, by}（fingerprint 即 /api/alerts 每条自带的
  // level:kind:agent[:taskId]；by 缺失时审计 actor 默认“总管”）。
  // 成功回 {ok:true, cleared}；重复清除回 {ok:true, alreadyCleared:true}；
  // 指纹不在当前告警里回 404 {"error":"no alert"}；缺指纹回 400；
  // 写文件失败回 502。不动触发条件与静默功能。
  if (url.pathname === "/api/alerts/clear" && req.method === "POST") {
    readJsonBody(req, res, 10000, (input) => {
      if (!nonEmptyString(input.fingerprint)) {
        res.writeHead(400); return res.end('{"error":"need fingerprint"}');
      }
      let result;
      try {
        result = clearAlert(input.fingerprint.trim(), auditActor(input));
      } catch (e) {
        console.error("alert clear failed:", e.message);
        res.writeHead(502); return res.end(JSON.stringify({ error: "alert clear failed" }));
      }
      if (!result.ok) {
        res.writeHead(result.status || 400);
        return res.end(JSON.stringify({ error: result.error }));
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(result));
    });
    return;
  }
  if (url.pathname === "/api/task") {
    // 任务 #639：journal 比快照新时 taskTimelineLive 走实时分支；实时失败
    // 回落同步 taskTimeline，形状不变。
    taskTimelineLive(Number(url.searchParams.get("id"))).then((tl) => {
      if (!tl) { res.writeHead(404); return res.end('{"error":"no task"}'); }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(tl));
    }).catch((e) => {
      console.error("console live task failed, falling back to snapshot:", e.message);
      const tl = taskTimeline(Number(url.searchParams.get("id")));
      if (!tl) { res.writeHead(404); return res.end('{"error":"no task"}'); }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(tl));
    });
    return;
  }
  // 成员详情（任务 #248）：name 不存在回 404。
  // memberDetail 为异步（#477：snapshots 需读 fleet-ws），失败只影响
  // snapshots 字段（见 memberDiagnosisSnapshots），其余字段不受影响。
  if (url.pathname === "/api/member") {
    memberDetail(url.searchParams.get("name") || "").then((md) => {
      if (!md) { res.writeHead(404); return res.end('{"error":"no member"}'); }
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(md));
    }).catch((e) => {
      console.error("member detail failed:", e.message);
      res.writeHead(500); return res.end('{"error":"member detail failed"}');
    });
    return;
  }
  // 成员暂停派活开关（任务 #363）：POST /api/member/dispatch-pause，入参
  // {name, paused, by}。paused 必须为布尔值；name 须为已注册成员，否则回 400；
  // 状态已是目标值时直接返回当前状态、不写文件、不记审计；变化时写
  // dispatch-pause.json 并记一条审计 member.dispatch-paused（暂停）或
  // member.dispatch-resumed（恢复），actor 取 by、缺失时默认“总管”。
  // 写文件失败回 502。返回 {ok, name, dispatchPaused, pausedAt, by}，
  // pausedAt/by 为停派记录（未停派时为 null）。
  if (url.pathname === "/api/member/dispatch-pause" && req.method === "POST") {
    readJsonBody(req, res, 10000, (input) => {
      const name = typeof input.name === "string" ? input.name.trim() : "";
      if (!name) { res.writeHead(400); return res.end('{"error":"need name"}'); }
      if (typeof input.paused !== "boolean") {
        res.writeHead(400); return res.end('{"error":"paused must be a boolean"}');
      }
      const d = readData();
      if (!(d.agents || []).some((a) => a.name === name)) {
        res.writeHead(400); return res.end('{"error":"no member"}');
      }
      const by = auditActor(input);
      let result;
      try {
        result = setDispatchPaused(name, input.paused, by);
      } catch (e) {
        console.error("dispatch pause write failed:", e.message);
        res.writeHead(502); return res.end(JSON.stringify({ error: "dispatch pause write failed" }));
      }
      if (result.changed) {
        appendAudit(input.paused ? "member.dispatch-paused" : "member.dispatch-resumed",
          `member:${name}`, input.paused ? "暂停派活：不再自动改派与手动派发给该成员" : "恢复派活", by);
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, name, dispatchPaused: result.paused,
        pausedAt: result.record ? result.record.pausedAt : null,
        by: result.record ? result.record.by : null }));
    });
    return;
  }
  // 成员档案（任务 #288）：GET 列出全部档案与职位预设；POST 新建或更新一条档案。
  // name 须为已注册成员，否则回 400；displayName/position 变化时记一条审计
  // profile.updated（target 为 member:<name>）；只改职责或无变化时不记审计。
  if (url.pathname === "/api/profiles" && req.method === "GET") {
    const list = readProfiles().slice().sort((a, b) => a.name.localeCompare(b.name));
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ profiles: list, positions: PROFILE_POSITIONS }));
  }
  if (url.pathname === "/api/profiles" && req.method === "POST") {
    readJsonBody(req, res, 10000, (input) => {
      const name = typeof input.name === "string" ? input.name.trim() : "";
      if (!name) { res.writeHead(400); return res.end('{"error":"need name"}'); }
      const d = readData();
      if (!(d.agents || []).some((a) => a.name === name)) {
        res.writeHead(400); return res.end('{"error":"no member"}');
      }
      for (const k of ["password", "token", "secret", "credential"]) {
        if (input[k] !== undefined) {
          res.writeHead(400); return res.end(JSON.stringify({ error: "档案不存密码或令牌" }));
        }
      }
      for (const k of ["displayName", "position", "duty", ...PROFILE_ACCOUNT_FIELDS]) {
        if (input[k] !== undefined && input[k] !== null && typeof input[k] !== "string") {
          res.writeHead(400); return res.end(JSON.stringify({ error: k + " must be a string" }));
        }
      }
      if (input.museMailStatus !== undefined && input.museMailStatus !== null
          && !["已开通", "未开通"].includes(String(input.museMailStatus).trim())) {
        res.writeHead(400); return res.end(JSON.stringify({ error: "museMailStatus 须为已开通或未开通" }));
      }
      const norm = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
      const list = readProfiles();
      const old = profileByName(list, name);
      const next = { name,
        displayName: input.displayName !== undefined ? norm(input.displayName) : (old ? old.displayName : null),
        position: input.position !== undefined ? norm(input.position) : (old ? old.position : null),
        duty: input.duty !== undefined ? norm(input.duty) : (old ? old.duty : null),
        updatedAt: new Date().toISOString() };
      for (const k of PROFILE_ACCOUNT_FIELDS)
        next[k] = input[k] !== undefined ? norm(input[k])
          : (old && Object.prototype.hasOwnProperty.call(old, k) ? old[k] : undefined);
      for (const k of PROFILE_ACCOUNT_FIELDS) if (next[k] === undefined) delete next[k];
      const changes = [];
      if ((old ? old.displayName : null) !== next.displayName)
        changes.push(`显示名：${(old && old.displayName) || name} → ${next.displayName || name}`);
      if ((old ? old.position : null) !== next.position)
        changes.push(`职位：${(old && old.position) || "未设"} → ${next.position || "未设"}`);
      if (old) list.splice(list.indexOf(old), 1, next); else list.push(next);
      writeProfiles(list);
      if (changes.length) appendAudit("profile.updated", `member:${name}`, changes.join("；"), auditActor(input));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, profile: next }));
    });
    return;
  }
  // 成员 SOUL（任务 #312）：GET /api/soul?name= 返回 SOUL 与下发状态；
  // POST /api/soul {name, soul, by} 保存（新文本则状态回未下发）；POST
  // /api/soul/dispatch {name, by} 经 console 号建任务下发；POST
  // /api/soul/receipt {name, taskId, by} 成员回执后置已生效。
  // 校验顺序与 #310 头像口一致：缺字段 400 → 非注册成员 400 → 无 SOUL 400；
  // dispatch 另有：在岗预检不通过回 409（不建任务，只记拒绝审计）、已有
  // 未完成的下发任务回 409、中转建任务失败回 502（不改状态、不记审计）。
  if (url.pathname === "/api/soul" && req.method === "GET") {
    const name = (url.searchParams.get("name") || "").trim();
    if (!name) { res.writeHead(400); return res.end('{"error":"need name"}'); }
    const d = readData();
    if (!(d.agents || []).some((a) => a.name === name)) {
      res.writeHead(400); return res.end('{"error":"no member"}');
    }
    const rec = refreshSoulStatus(name);
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(soulView(rec, name)));
  }
  if (url.pathname === "/api/soul" && req.method === "POST") {
    readJsonBody(req, res, SOUL_MAX_BODY, (input) => {
      if (!nonEmptyString(input.name) || !nonEmptyString(input.soul)) {
        res.writeHead(400); return res.end('{"error":"need name and soul"}');
      }
      const name = input.name.trim();
      const soul = input.soul;
      const d = readData();
      if (!(d.agents || []).some((a) => a.name === name)) {
        res.writeHead(400); return res.end('{"error":"no member"}');
      }
      const now = new Date().toISOString();
      const bytes = Buffer.byteLength(soul, "utf8");
      const sha256 = crypto.createHash("sha256").update(soul, "utf8").digest("hex");
      const list = readSouls();
      const old = soulByName(list, name);
      const changed = !old || old.soul !== soul;
      const next = { name, soul,
        status: changed ? "未下发" : (old.status || "未下发"),
        taskId: changed ? null : (old.taskId ?? null),
        dispatchedAt: old ? (old.dispatchedAt ?? null) : null,
        effectiveAt: changed ? null : (old.effectiveAt ?? null),
        updatedAt: now };
      if (old) list.splice(list.indexOf(old), 1, next); else list.push(next);
      try {
        writeSouls(list);
      } catch (e) {
        console.error("soul save failed:", e.message);
        res.writeHead(502); return res.end(JSON.stringify({ error: "soul write failed" }));
      }
      if (changed) appendAudit("soul.updated", `member:${name}`,
        `更新 SOUL（${bytes} 字节，sha256 ${sha256}）`, auditActor(input));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, soul: soulView(next, name) }));
    });
    return;
  }
  if (url.pathname === "/api/soul/dispatch" && req.method === "POST") {
    readJsonBody(req, res, 10000, async (input) => {
      const name = typeof input.name === "string" ? input.name.trim() : "";
      if (!name) { res.writeHead(400); return res.end('{"error":"need name"}'); }
      // 任务 #794：审批门（SOUL 下发）在岗预检改走 readDataLive。
      const d = await readDataLive();
      if (!(d.agents || []).some((a) => a.name === name)) {
        res.writeHead(400); return res.end('{"error":"no member"}');
      }
      const rec = soulByName(readSouls(), name);
      if (!rec || !nonEmptyString(rec.soul)) {
        res.writeHead(400); return res.end('{"error":"no soul"}');
      }
      if (rec.status === "待确认" && rec.taskId) {
        const pending = (d.tasks || []).find((t) => t.id === rec.taskId);
        if (pending && (pending.status === "queued" || pending.status === "claimed")) {
          res.writeHead(409);
          return res.end(JSON.stringify({ error: "already dispatched",
            taskId: rec.taskId, status: pending.status }));
        }
      }
      // 任务 #271：在岗预检——静默超 30 分钟拒绝下发，只记一条拒绝审计。
      const gate = checkMemberLiveness(d, name);
      if (!gate.ok) {
        appendAudit("soul.dispatch-refused", `member:${name}`,
          livenessRefusalDetail(name, gate, "下发 SOUL"), auditActor(input));
        res.writeHead(409);
        return res.end(JSON.stringify({ error: "member-silent",
          reason: gate.reason, agent: name, silentMinutes: gate.silentMinutes,
          lastSeenAt: gate.lastSeenAt }));
      }
      const body = soulDispatchBody(name, rec.soul);
      let created;
      try {
        created = await busCall("bus_create_task",
          { agent: CONSOLE_AGENT, assignee: name,
            title: `SOUL 更新：${name}`, body });
      } catch (e) {
        console.error("soul dispatch failed:", e.message);
        res.writeHead(502); return res.end(JSON.stringify({ error: "dispatch failed" }));
      }
      const taskId = created && (created.id ?? (created.task && created.task.id));
      if (!taskId) {
        res.writeHead(502); return res.end(JSON.stringify({ error: "dispatch failed" }));
      }
      const now = new Date().toISOString();
      const bytes = Buffer.byteLength(rec.soul, "utf8");
      const sha256 = crypto.createHash("sha256").update(rec.soul, "utf8").digest("hex");
      const list = readSouls();
      const cur = soulByName(list, name);
      if (cur) {
        cur.status = "待确认"; cur.taskId = taskId;
        cur.dispatchedAt = now; cur.effectiveAt = null; cur.updatedAt = now;
        writeSouls(list);
      }
      appendAudit("soul.dispatched", `member:${name}`,
        `下发 SOUL 任务 #${taskId} 给 ${name}（${bytes} 字节，sha256 ${sha256}）`, auditActor(input));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, name, taskId, status: "待确认",
        dispatchedAt: now, title: `SOUL 更新：${name}` }));
    });
    return;
  }
  if (url.pathname === "/api/soul/receipt" && req.method === "POST") {
    readJsonBody(req, res, 10000, (input) => {
      const name = typeof input.name === "string" ? input.name.trim() : "";
      const taskId = Number(input.taskId);
      if (!name || !taskId) {
        res.writeHead(400); return res.end('{"error":"need name and taskId"}');
      }
      const rec = soulByName(readSouls(), name);
      if (!rec || rec.status !== "待确认" || rec.taskId !== taskId) {
        res.writeHead(404); return res.end(JSON.stringify({ error: "no pending dispatch" }));
      }
      const d = readData();
      const task = (d.tasks || []).find((t) => t.id === taskId);
      if (!task) { res.writeHead(404); return res.end('{"error":"no task"}'); }
      if (task.status !== "done") {
        res.writeHead(409);
        return res.end(JSON.stringify({ error: "task not done",
          taskId, status: task.status }));
      }
      const done = markSoulEffective(name, task, "成员回执");
      if (!done) { res.writeHead(404); return res.end('{"error":"no pending dispatch"}'); }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, name, taskId, status: "已生效",
        effectiveAt: done.effectiveAt }));
    });
    return;
  }
  // 成员头像（任务 #310）：POST /api/avatar，base64 JSON {name, data}（与上传口
  // 同一约定，见 #261）；GET /api/avatar?name= 返回图片原字节。
  // 校验顺序：缺字段 400 → 非注册成员 400 → base64 非法 400 → 空文件 400 →
  // 非图片 400 → 超 512KB 413 avatar too big（与 #307 界面约定一致）→ 写盘失败 502。
  // 成功返回 {ok, name, avatarUrl, size, sha256, contentType}，并记一条审计
  // avatar.updated；同成员覆盖旧头像，avatars/ 里每成员只留一份。
  if (url.pathname === "/api/avatar" && req.method === "POST") {
    readJsonBody(req, res, AVATAR_MAX_BODY, (input) => {
      if (!nonEmptyString(input.name) || !nonEmptyString(input.data)) {
        res.writeHead(400); return res.end('{"error":"need name and data"}');
      }
      const name = input.name.trim();
      const d = readData();
      if (!(d.agents || []).some((a) => a.name === name)) {
        res.writeHead(400); return res.end('{"error":"no member"}');
      }
      const b64 = String(input.data).trim();
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64) || b64.length % 4 !== 0) {
        res.writeHead(400); return res.end('{"error":"bad base64 data"}');
      }
      const buf = Buffer.from(b64, "base64");
      if (buf.length === 0) { res.writeHead(400); return res.end('{"error":"empty file"}'); }
      const type = avatarType(buf);
      if (!type) { res.writeHead(400); return res.end('{"error":"bad image type"}'); }
      if (buf.length > AVATAR_MAX_BYTES) {
        res.writeHead(413); return res.end(JSON.stringify({ error: "avatar too big" }));
      }
      const contentType = `image/${type === "jpeg" ? "jpeg" : type}`;
      const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
      try {
        saveAvatar(name, buf, type);
      } catch (e) {
        console.error("avatar save failed:", e.message);
        res.writeHead(502); return res.end(JSON.stringify({ error: "avatar write failed" }));
      }
      const avatarUrl = avatarUrlFor(name);
      appendAudit("avatar.updated", `member:${name}`,
        `上传头像 ${name}（${buf.length} 字节，${contentType}，sha256 ${sha256}）`, auditActor(input));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, name, avatarUrl, size: buf.length, sha256, contentType }));
    });
    return;
  }
  if (url.pathname === "/api/avatar" && req.method === "GET") {
    const name = (url.searchParams.get("name") || "").trim();
    if (!name) { res.writeHead(400); return res.end('{"error":"need name"}'); }
    const found = findAvatar(name);
    if (!found) { res.writeHead(404); return res.end('{"error":"no avatar"}'); }
    const buf = fs.readFileSync(found.file);
    res.writeHead(200, { "Content-Type": `image/${found.type === "jpeg" ? "jpeg" : found.type}`,
      "Content-Length": buf.length });
    return res.end(buf);
  }
  // 任务模板（任务 #240）：GET 列出全部；POST 新建；DELETE ?id= 删除；
  // POST /api/templates/:id/dispatch 按模板经 bus_create_task 派发新任务。
  // 任务 #291：dispatch 入参 vars 给占位符取值，正文按 renderTemplateBody
  // 替换后再建任务；缺值或非数字回 400 不建任务；审计记替换后的值。
  if (url.pathname === "/api/templates" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(readTemplates().map(templateView)));
  }
  if (url.pathname === "/api/templates" && req.method === "POST") {
    readJsonBody(req, res, 200000, (input) => {
      if (!nonEmptyString(input.name) || !nonEmptyString(input.title) || !nonEmptyString(input.body)) {
        res.writeHead(400); return res.end('{"error":"need non-empty name, title and body"}');
      }
      const list = readTemplates();
      if (list.some((t) => t.name === input.name)) {
        res.writeHead(400); return res.end('{"error":"template name already exists"}');
      }
      // 任务 #322：position 可选；空或缺失为不绑定，超 20 字符回 400。
      let position = null;
      if (input.position !== undefined) {
        const pr = templatePositionNorm(input.position);
        if (!pr.ok) {
          res.writeHead(400);
          return res.end(JSON.stringify({ error: pr.error }));
        }
        position = pr.position;
      }
      const tpl = { id: list.reduce((m, t) => Math.max(m, t.id || 0), 0) + 1,
        name: input.name, title: input.title, body: input.body, position,
        createdAt: new Date().toISOString() };
      list.push(tpl);
      writeTemplates(list);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(tpl));
    });
    return;
  }
  if (url.pathname === "/api/templates" && req.method === "DELETE") {
    const id = Number(url.searchParams.get("id"));
    if (!id) { res.writeHead(400); return res.end('{"error":"need id"}'); }
    const list = readTemplates();
    if (!templateById(list, id)) { res.writeHead(404); return res.end('{"error":"no template"}'); }
    writeTemplates(list.filter((t) => t.id !== id));
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ deleted: id }));
  }
  // 任务 #322：PATCH /api/templates/:id 改模板——name/title/body/position
  // 均为可选，只改提供的字段；不带 position 时保持原值，带空串/null 则清除
  // 绑定；position 超 20 字符或非字符串回 400；name 改名不得与他人重名。
  {
    const m = url.pathname.match(/^\/api\/templates\/(\d+)$/);
    if (m && req.method === "PATCH") {
      const id = Number(m[1]);
      readJsonBody(req, res, 200000, (input) => {
        const list = readTemplates();
        const tpl = templateById(list, id);
        if (!tpl) { res.writeHead(404); return res.end('{"error":"no template"}'); }
        for (const k of ["name", "title", "body"]) {
          if (input[k] !== undefined && !nonEmptyString(input[k])) {
            res.writeHead(400);
            return res.end(JSON.stringify({ error: k + " must be a non-empty string" }));
          }
        }
        if (input.name !== undefined
          && list.some((t) => t.id !== id && t.name === input.name)) {
          res.writeHead(400); return res.end('{"error":"template name already exists"}');
        }
        let position = typeof tpl.position === "string" ? tpl.position : null;
        if (input.position !== undefined) {
          const pr = templatePositionNorm(input.position);
          if (!pr.ok) {
            res.writeHead(400);
            return res.end(JSON.stringify({ error: pr.error }));
          }
          position = pr.position;
        }
        const next = templateView({ ...tpl,
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.body !== undefined ? { body: input.body } : {}),
          position });
        list.splice(list.indexOf(tpl), 1, next);
        writeTemplates(list);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(next));
      });
      return;
    }
  }
  {
    const m = url.pathname.match(/^\/api\/templates\/(\d+)\/dispatch$/);
    if (m && req.method === "POST") {
      const id = Number(m[1]);
      readJsonBody(req, res, 10000, async (input) => {
        const tpl = templateById(readTemplates(), id);
        if (!tpl) { res.writeHead(404); return res.end('{"error":"no template"}'); }
        // 任务 #367：assignee 是 agent 的别名（控制台发 {assignee: member}），
        // agent 优先；两者都空（或非字符串）仍回 400 need agent。
        const agent = typeof input.agent === "string" && input.agent.trim()
          ? input.agent.trim()
          : (typeof input.assignee === "string" ? input.assignee.trim() : "");
        if (!agent) { res.writeHead(400); return res.end('{"error":"need agent"}'); }
        // 任务 #794：模板派发在岗预检改走 readDataLive。
        const d = await readDataLive();
        if (!(d.agents || []).some((a) => a.name === agent)) {
          res.writeHead(400); return res.end('{"error":"unknown agent"}');
        }
        // 任务 #363：停派成员拒绝派发——不建任务，只记一条拒绝审计
        // （与 #271 在岗预检拒绝同一 action）。
        if (isDispatchPaused(agent)) {
          appendAudit("task.dispatch-refused", `template:${tpl.id}`,
            `拒绝派发给 ${agent}：成员已暂停派活；未建任务`, auditActor(input));
          res.writeHead(409);
          return res.end(JSON.stringify({ error: "member-dispatch-paused",
            reason: `成员 ${agent} 已暂停派活，拒绝派发`, agent }));
        }
        // 任务 #291：数字占位符替换——缺值或非数字回 400，不建任务。
        const rendered = renderTemplateBody(tpl.body, input.vars);
        if (!rendered.ok) {
          if (rendered.missing.length) {
            res.writeHead(400);
            return res.end(JSON.stringify({ error: "missing template vars",
              vars: rendered.missing }));
          }
          res.writeHead(400);
          return res.end(JSON.stringify({ error: "non-numeric template vars",
            vars: rendered.invalid }));
        }
        // 任务 #271：在岗预检——静默超 30 分钟拒绝建任务，只记一条拒绝审计。
        const gate = checkMemberLiveness(d, agent);
        if (!gate.ok) {
          appendAudit("task.dispatch-refused", `template:${tpl.id}`,
            livenessRefusalDetail(agent, gate, "派发"), auditActor(input));
          res.writeHead(409);
          return res.end(JSON.stringify({ error: "member-silent",
            reason: gate.reason, agent, silentMinutes: gate.silentMinutes,
            lastSeenAt: gate.lastSeenAt }));
        }
        // 任务 #536：用量守门——目标本周用量 ≥ pause_at_pct 时回 409
        // （原因写明用量与停派线），不建任务、不写审计成功记录，只记
        // 一条拒绝审计（与停派/在岗预检拒绝同一 action）；usage.json
        // 读失败时 dispatchUsageOverLimit 返回 null，按原有行为放行。
        const overLimit = dispatchUsageOverLimit(agent, "template dispatch");
        if (overLimit) {
          appendAudit("task.dispatch-refused", `template:${tpl.id}`,
            `拒绝派发给 ${agent}：本周用量 ${overLimit.week_pct}% 已达停派线 ${overLimit.pause_at_pct}%；未建任务`, auditActor(input));
          res.writeHead(409);
          return res.end(JSON.stringify({ error: "member-usage-over-limit",
            reason: `成员 ${agent} 本周用量 ${overLimit.week_pct}% 已达停派线 ${overLimit.pause_at_pct}%，拒绝派发`,
            agent, week_pct: overLimit.week_pct,
            pause_at_pct: overLimit.pause_at_pct }));
        }
        let created;
        try {
          created = await busCall("bus_create_task",
            { agent: CONSOLE_AGENT, assignee: agent, title: tpl.title, body: rendered.body });
        } catch (e) {
          console.error("template dispatch failed:", e.message);
          res.writeHead(502); return res.end(JSON.stringify({ error: "dispatch failed" }));
        }
        const taskId = created && (created.id ?? (created.task && created.task.id));
        if (!taskId) {
          res.writeHead(502); return res.end(JSON.stringify({ error: "dispatch failed" }));
        }
        // 任务 #291：审计记替换后的占位符值；无占位符时 detail 与原来完全一致。
        const auditDetail = `派发任务 #${taskId} 给 ${agent}（模板 ${tpl.name}）`
          + (rendered.values.length
            ? `，占位符 ${rendered.values.map((v) => `${v.name}=${v.text}`).join("，")}` : "");
        appendAudit("template.dispatch", `template:${tpl.id}`,
          auditDetail, auditActor(input));
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ id: taskId, taskId, assignee: agent,
          title: tpl.title, body: rendered.body }));
      });
      return;
    }
  }
  // 主题查重预检（任务 #729）：GET /api/topic-check?title=…，见 buildTopicCheckLive。
  // 只读不建任务；标题缺失/空白/超 500 字回 400；中转任务表读失败回 502。
  if (url.pathname === "/api/topic-check" && req.method === "GET") {
    const title = (url.searchParams.get("title") || "").trim();
    if (!title) { res.writeHead(400); return res.end(JSON.stringify({ error: "title required" })); }
    if (title.length > TOPIC_CHECK_TITLE_MAX_LEN) { res.writeHead(400); return res.end(JSON.stringify({ error: "title too long" })); }
    buildTopicCheckLive(title).then((result) => {
      if (!result) { res.writeHead(502); return res.end(JSON.stringify({ error: "relay_unavailable" })); }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(result));
    }).catch(() => { res.writeHead(502); res.end(JSON.stringify({ error: "relay_unavailable" })); });
    return;
  }
  if (url.pathname === "/api/tasks") {
    // 任务 #1268：与 /api/state、/api/review 同走 readDataLive 实时分支，
    // 原 readData() 只读压实快照导致看板计数滞后（#1265 实测差 2 不收敛）。
    const agent = url.searchParams.get("agent") || "";
    const q = url.searchParams.get("q") || "";
    readDataLive().then((d) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(searchTasks(d, agent, q)));
    }).catch(() => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(searchTasks(readData(), agent, q)));
    });
    return;
  }
// 任务 #762：单任务改派核心（原 POST /api/tasks/:id/reassign 内联流程抽出，
// 行为不变，供单任务接口与批量改派共用）。auditAction 区分单任务
// （task.reassigned）与批量（task.bulk-reassigned）的审计动作。
// 返回 {ok:true, oldTaskId, id, taskId, assignee, fromAssignee, title, reason}
// 或 {ok:false, status, body}（body 为原接口回的 JSON 对象）。
async function reassignTaskOne(id, agent, reason, by, auditAction) {
  const fail = (status, body) => ({ ok: false, status, body });
  if (!agent || !reason) {
    return fail(400, { error: "need non-empty agent and reason" });
  }
  // 任务 #794：单任务/批量改派共用核心在岗预检改走 readDataLive
  // （快照滞后 33 分钟曾误判 member-silent；实时失败回落快照并记日志，见 readDataLive）。
  const d = await readDataLive();
  const t = (d.tasks || []).find((x) => x.id === id);
  if (!t) return fail(404, { error: "no task" });
  if (t.status === "done" || t.status === "cancelled") {
    return fail(400, { error: "task already finished" });
  }
  if (!(d.agents || []).some((a) => a.name === agent)) {
    return fail(400, { error: "unknown agent" });
  }
  if (agent === CONSOLE_AGENT) {
    return fail(400, { error: "service-account",
      reason: "console 是服务号，只发心跳不领取任务，不得当改派目标" });
  }
  if (isStubMember((d.agents || []).find((a) => a.name === agent))) {
    return fail(400, { error: "stub-member",
      reason: `${agent} 是测试桩成员，只做算术自检、不领取真实任务，不得当改派目标` });
  }
  // 任务 #358：成员专属 SOUL 任务不得改派给原 assignee 以外的人——
  // 回 400 并记一条拒绝审计 manual-reassign-refused；改派给本人放行。
  // 不留言、不取消原任务、不建新任务。
  if (isSoulTask(t) && agent !== t.assignee) {
    appendAudit("manual-reassign-refused", `task:${id}`,
      `手动改派被拒：任务 #${id}（${t.title}）为成员专属 SOUL 任务，只能由 ${t.assignee} 执行，不得改派给 ${agent}`, by);
    return fail(400, { error: "soul-task",
      reason: `SOUL 专属任务只能由 ${t.assignee} 执行，不得改派给 ${agent}` });
  }
  // 任务 #363：停派成员拒绝改派——不留言、不取消原任务、不建新任务，
  // 只记一条拒绝审计（与 #271 在岗预检拒绝同一 action）。
  if (isDispatchPaused(agent)) {
    appendAudit("task.dispatch-refused", `task:${id}`,
      `拒绝改派给 ${agent}：成员已暂停派活；未建任务`, by);
    return fail(409, { error: "member-dispatch-paused",
      reason: `成员 ${agent} 已暂停派活，拒绝改派`, agent });
  }
  // 任务 #271：在岗预检——静默超 30 分钟拒绝建任务，只记一条拒绝审计；
  // 拒绝时不留言、不取消原任务、不建新任务。
  const gate = checkMemberLiveness(d, agent);
  if (!gate.ok) {
    appendAudit("task.dispatch-refused", `task:${id}`,
      livenessRefusalDetail(agent, gate, "改派"), by);
    return fail(409, { error: "member-silent",
      reason: gate.reason, agent, silentMinutes: gate.silentMinutes,
      lastSeenAt: gate.lastSeenAt });
  }
  // 任务 #536：用量守门——目标本周用量 ≥ pause_at_pct 时回 400
  // （与 console/桩号目标同类拒绝口径，原因写明用量与停派线），
  // 不留言、不取消原任务、不建新任务；usage.json 读失败时
  // dispatchUsageOverLimit 返回 null，按原有行为放行。
  const overLimit = dispatchUsageOverLimit(agent, "manual reassign");
  if (overLimit) {
    return fail(400, { error: "member-usage-over-limit",
      reason: `成员 ${agent} 本周用量 ${overLimit.week_pct}% 已达停派线 ${overLimit.pause_at_pct}%，不得当改派目标`,
      agent, week_pct: overLimit.week_pct,
      pause_at_pct: overLimit.pause_at_pct });
  }
  const at = new Date().toISOString();
  const comment = `改派：${reason}\n${by} ${at}\n原指派 ${t.assignee}，改派给 ${agent}`;
  try {
    await busCall("bus_comment_task", { agent: CONSOLE_AGENT, id, body: comment });
  } catch (e) {
    console.error("task reassign comment failed:", e.message);
    return fail(502, { error: "reassign failed" });
  }
  try {
    await busCall("bus_cancel_task", { agent: CONSOLE_AGENT, id });
  } catch (e) {
    console.error("task reassign cancel failed:", e.message);
    return fail(502, { error: "reassign failed" });
  }
  let created;
  try {
    created = await busCall("bus_create_task",
      { agent: CONSOLE_AGENT, assignee: agent, title: t.title, body: t.body || "" });
  } catch (e) {
    console.error("task reassign create failed:", e.message);
    return fail(502, { error: "reassign failed" });
  }
  const taskId = created && (created.id ?? (created.task && created.task.id));
  if (!taskId) return fail(502, { error: "reassign failed" });
  appendAudit(auditAction || "task.reassigned", `task:${id}`,
    `任务 #${id} 由 ${t.assignee} 改派给 ${agent}（新任务 #${taskId}）：${reason}`, by);
  // 任务 #443：改派成功后通知原成员停手；通知失败不影响本次改派结果
  // （notifyReassign 内部消化错误，只记审计与日志）。
  await notifyReassign({ taskId: id, from: t.claimedBy || t.assignee, to: agent, reason });
  return { ok: true, oldTaskId: id, id: taskId, taskId,
    assignee: agent, fromAssignee: t.assignee, title: t.title, reason };
}
// 任务 #762：单任务取消核心（批量取消逐项调用）。返回
// {ok:true, outcome:"cancelled", id, title, fromAssignee}，
// 或 {ok:false, outcome:"skipped"|"failed", error}（调用方记进 results）。
async function cancelTaskOne(id, by) {
  const d = readData();
  const t = (d.tasks || []).find((x) => x.id === id);
  if (!t) return { ok: false, outcome: "skipped", error: "no task" };
  if (t.status === "done" || t.status === "cancelled") {
    return { ok: false, outcome: "skipped", error: "task already finished" };
  }
  try {
    await busCall("bus_cancel_task", { agent: CONSOLE_AGENT, id });
  } catch (e) {
    console.error("task bulk cancel failed:", e.message);
    return { ok: false, outcome: "failed", error: "cancel failed" };
  }
  appendAudit("task.bulk-cancelled", `task:${id}`,
    `批量取消任务 #${id}（${t.title}，原指派 ${t.assignee}）`, by);
  return { ok: true, outcome: "cancelled", id, title: t.title, fromAssignee: t.assignee };
}
  // 任务批量操作（任务 #762）：POST /api/tasks/bulk，入参
  // {ids, action, assignee?, reason?, by}。action=cancel 逐个取消，
  // action=reassign 逐个改派（复用 reassignTaskOne，审计记
  // task.bulk-reassigned）；reason 缺省时默认“批量改派”。
  // 逐项结果不中断整批：非法 id（非数字或查无任务）与已终态任务
  // （done/cancelled）记 skipped，中转失败记 failed，其余记进 results；
  // 另记一条汇总审计 task.bulk。ids 为空、超 50 个、action 非法或
  // 改派缺 assignee 回 400。鉴权与单任务改派接口一致。
  if (url.pathname === "/api/tasks/bulk" && req.method === "POST") {
    readJsonBody(req, res, 10000, async (input) => {
      const ids = input.ids;
      const action = input.action;
      if (!Array.isArray(ids) || ids.length === 0 || ids.length > REVIEW_BULK_MAX_IDS
          || (action !== "cancel" && action !== "reassign")) {
        res.writeHead(400);
        return res.end(JSON.stringify({ error: "need ids (1-50) and action cancel|reassign" }));
      }
      const by = auditActor(input);
      let assignee = "";
      let reason = "";
      if (action === "reassign") {
        assignee = typeof input.assignee === "string" ? input.assignee.trim() : "";
        if (!assignee) {
          res.writeHead(400); return res.end('{"error":"need assignee for reassign"}');
        }
        reason = typeof input.reason === "string" && input.reason.trim()
          ? input.reason.trim() : "批量改派";
      }
      const results = [];
      for (const rawId of ids) {
        const numId = Number(rawId);
        if (!Number.isInteger(numId)) {
          results.push({ id: rawId ?? null, ok: false, outcome: "skipped", error: "invalid id" });
          continue;
        }
        if (action === "cancel") {
          const r = await cancelTaskOne(numId, by);
          results.push({ id: numId, ok: r.ok, outcome: r.outcome,
            ...(r.error ? { error: r.error } : {}),
            ...(r.ok ? { title: r.title, fromAssignee: r.fromAssignee } : {}) });
        } else {
          const r = await reassignTaskOne(numId, assignee, reason, by, "task.bulk-reassigned");
          if (r.ok) {
            results.push({ id: numId, ok: true, outcome: "reassigned",
              newTaskId: r.taskId, fromAssignee: r.fromAssignee, title: r.title });
          } else if (r.status === 404
              || (r.status === 400 && r.body.error === "task already finished")) {
            results.push({ id: numId, ok: false, outcome: "skipped", error: r.body.error });
          } else {
            results.push({ id: numId, ok: false, outcome: "failed", error: r.body.error,
              ...(r.body.reason ? { reason: r.body.reason } : {}) });
          }
        }
      }
      const okCount = results.filter((r) => r.ok).length;
      const skippedCount = results.filter((r) => r.outcome === "skipped").length;
      const failedCount = results.length - okCount - skippedCount;
      appendAudit("task.bulk", "task:bulk",
        `批量${action === "cancel" ? "取消" : "改派"}：共 ${results.length} 项，成功 ${okCount}，跳过 ${skippedCount}，失败 ${failedCount}（任务 ${ids.join("、")}）`
        + (action === "reassign" ? `，改派给 ${assignee}` : ""), by);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, action,
        ...(action === "reassign" ? { assignee } : {}), by, results,
        counts: { total: results.length, ok: okCount, skipped: skippedCount, failed: failedCount } }));
    });
    return;
  }
  // 任务改派（任务 #256）：POST /api/tasks/:id/reassign，入参 {agent, reason, by}。
  // 经 console 身份先在原任务上留言改派原因（bus_comment_task），再取消原任务
  // （bus_cancel_task），最后建同标题同正文的新任务给目标成员（bus_create_task）。
  // 原任务不存在回 404；原任务已完成/已取消、目标成员不存在、agent/reason 为空
  // 回 400；目标为 console 服务号同样回 400（它只发心跳、不会领任务，任务 #275）；
  // 目标为测试桩成员同样回 400（只做算术自检、不领真实任务，任务 #348）；
  // 目标为停派成员回 409（任务 #363：已暂停派活，不建任务，只记一条拒绝审计）；
  // SOUL 专属任务（标题以「SOUL 更新：」开头）改派给原 assignee 以外的人
  // 同样回 400（任务 #358，原因写明并记审计 manual-reassign-refused）；
  // 任一步中转失败回 502 且不建新任务（取消失败时尤其如此，不继续建任务）。
  // 成功后记一条审计 task.reassigned，actor 取 by，缺失时默认“总管”。
  // 任务 #443：成功后经 bus_send 通知原成员停手（见 notifyReassign），
  // 通知失败不影响本次改派结果。
  {
    const m = url.pathname.match(/^\/api\/tasks\/(\d+)\/reassign$/);
    if (m && req.method === "POST") {
      const id = Number(m[1]);
      readJsonBody(req, res, 10000, async (input) => {
        const agent = typeof input.agent === "string" ? input.agent.trim() : "";
        const reason = typeof input.reason === "string" ? input.reason.trim() : "";
        // 任务 #762：改调共用核心 reassignTaskOne（审计记 task.reassigned），
        // 校验顺序、错误正文与成功响应与原内联流程一致。
        const r = await reassignTaskOne(id, agent, reason, auditActor(input), "task.reassigned");
        if (!r.ok) {
          res.writeHead(r.status);
          return res.end(JSON.stringify(r.body));
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(r));
      });
      return;
    }
  }
  // 上传文件到共享工作区（任务 #261 返工）：POST /api/ws/upload，base64 JSON
  // {name, data}（选了 base64 JSON 而非 multipart：与基线 readJsonBody 的
  // JSON 路由同一套处理，无需另引 multipart 解析；data 为文件内容的 base64）。
  // 校验顺序：缺字段 400 → 名字非法/穿越 400 → base64 非法 400 → 空文件 400 →
  // 超 10MB 400 → 写 fleet-ws 失败 502（不写文件、不记审计）。
  // 二进制内容不再受限：解码后的原始字节直接 PUT 到 fleet-ws，不做 UTF-8 校验。
  // 成功返回 {ok, name, size, sha256}（size/sha256 按解码后原始字节算），
  // 并记一条审计 ws.upload；重名覆盖旧文件。

  // 文件管理删除/重命名（任务 #999）：POST /api/ws/delete {path} 移入
  // trash/ 回收站；POST /api/ws/rename {path, newName} 同目录改名。
  // 鉴权/限速已由 WRITE_ROUTES 中间件前置处理；校验与审计见
  // wsDeleteFile / wsRenameFile。成功刷新由前端负责。
  if (url.pathname === "/api/ws/delete" && req.method === "POST") {
    readJsonBody(req, res, 10000, async (input) => {
      // #1195 F-05：优先 fleet-ws 回收站收口；无令牌离线才回落本地。
      const r = (await wsDeleteViaFleetWs(input.path, auditActor(input)))
        || wsDeleteFile(input.path, auditActor(input));
      if (r.error) {
        res.writeHead(r.error, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: r.message }));
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(r));
    });
    return;
  }
  if (url.pathname === "/api/ws/rename" && req.method === "POST") {
    readJsonBody(req, res, 10000, (input) => {
      const r = wsRenameFile(input.path, input.newName, auditActor(input));
      if (r.error) {
        res.writeHead(r.error, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: r.message }));
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(r));
    });
    return;
  }
  if (url.pathname === "/api/ws/upload" && req.method === "POST") {
    readJsonBody(req, res, WS_UPLOAD_MAX_BODY, async (input) => {
      if (!nonEmptyString(input.name) || !nonEmptyString(input.data)) {
        res.writeHead(400); return res.end('{"error":"need name and data"}');
      }
      const name = safeUploadName(input.name);
      if (!name) { res.writeHead(400); return res.end('{"error":"bad name"}'); }
      const b64 = String(input.data).trim();
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64) || b64.length % 4 !== 0) {
        res.writeHead(400); return res.end('{"error":"bad base64 data"}');
      }
      const buf = Buffer.from(b64, "base64");
      if (buf.length === 0) { res.writeHead(400); return res.end('{"error":"empty file"}'); }
      if (buf.length > WS_UPLOAD_MAX_BYTES) {
        res.writeHead(400); return res.end(JSON.stringify({ error: "file too large" }));
      }
      const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
      try {
        await wsPutFile(name, buf);
      } catch (e) {
        console.error("ws upload failed:", e.message);
        res.writeHead(502); return res.end(JSON.stringify({ error: "workspace write failed" }));
      }
      wsWalkCacheClear(); // #1202 F-15
      appendAudit("ws.upload", `ws:${name}`,
        `上传 ${name}（${buf.length} 字节，sha256 ${sha256}）`, auditActor(input));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, name, size: buf.length, sha256 }));
    });
    return;
  }
  // 工作区文件版本保留（任务 #296）：GET /api/ws/versions?path= 与
  // GET /api/ws/version?path=&name=，原样透传到 fleet-ws 的同名接口。
  // 校验顺序：path/name 缺失或非法 400（不透传）→ fleet-ws 不可达 502 →
  // 其余状态码与正文（含 400/404）原样回。版本取回返回原始字节。
  if (url.pathname === "/api/ws/versions" && req.method === "GET") {
    const rel = safeWsRelPath(url.searchParams.get("path") || "");
    if (!rel) { res.writeHead(400); return res.end('{"error":"bad path"}'); }
    fleetWsGet(`/versions?path=${encodeURIComponent(rel)}`).then((up) => {
      res.writeHead(up.status, { "Content-Type": up.contentType });
      res.end(up.buf);
    }).catch((e) => {
      console.error("ws versions failed:", e.message);
      res.writeHead(502); res.end(JSON.stringify({ error: "workspace unavailable" }));
    });
    return;
  }
  if (url.pathname === "/api/ws/version" && req.method === "GET") {
    const rel = safeWsRelPath(url.searchParams.get("path") || "");
    const name = safeVersionName(url.searchParams.get("name") || "");
    if (!rel || !name) { res.writeHead(400); return res.end('{"error":"bad path or name"}'); }
    fleetWsGet(`/version?path=${encodeURIComponent(rel)}&name=${encodeURIComponent(name)}`).then((up) => {
      res.writeHead(up.status, { "Content-Type": up.contentType });
      res.end(up.buf);
    }).catch((e) => {
      console.error("ws version failed:", e.message);
      res.writeHead(502); res.end(JSON.stringify({ error: "workspace unavailable" }));
    });
    return;
  }

  // 共享工作区回收站（任务 #779）：GET /api/ws/trash、POST /api/ws/trash/restore?path=、
  // DELETE /api/ws/trash?path=，原样透传到 fleet-ws 的 /trash 系列（#776 界面调用）。
  // 校验顺序：path 非法 400（不透传）→ fleet-ws 不可达 502 →
  // 其余状态码与正文（含 400/404/409）原样回。只加透传路由，不动 console.html。
  if (url.pathname === "/api/ws/trash" && req.method === "GET") {
    fleetWsGet(`/trash`).then((up) => {
      res.writeHead(up.status, { "Content-Type": up.contentType });
      res.end(up.buf);
    }).catch((e) => {
      console.error("ws trash failed:", e.message);
      res.writeHead(502); res.end(JSON.stringify({ error: "workspace unavailable" }));
    });
    return;
  }
  if (url.pathname === "/api/ws/trash/restore" && req.method === "POST") {
    const rel = safeWsRelPath(url.searchParams.get("path") || "");
    if (!rel) { res.writeHead(400); return res.end('{"error":"bad path"}'); }
    fleetWsCall("POST", `/trash/restore?path=${encodeURIComponent(rel)}`).then((up) => {
      if (up.status >= 200 && up.status < 300) wsWalkCacheClear(); // #1202 F-15
      res.writeHead(up.status, { "Content-Type": up.contentType });
      res.end(up.buf);
    }).catch((e) => {
      console.error("ws trash restore failed:", e.message);
      res.writeHead(502); res.end(JSON.stringify({ error: "workspace unavailable" }));
    });
    return;
  }
  if (url.pathname === "/api/ws/trash" && req.method === "DELETE") {
    const rel = safeWsRelPath(url.searchParams.get("path") || "");
    if (!rel) { res.writeHead(400); return res.end('{"error":"bad path"}'); }
    // #1195 F-05 方案 A：彻底清除须 fleet-ws 管理令牌，浏览器按
    // #855 不保存管理令牌，控制台不再死代理（旧实现只带
    // x-fleet-token 永远 403）；直接明示改走总管侧管理工具。
    appendAudit("ws.trash-purge-disabled", `ws:${rel}`,
      "控制台彻底清除已禁用（purge disabled），请用总管侧管理工具",
      "system");
    res.writeHead(403, { "Content-Type": "application/json" });
    res.end(JSON.stringify(
      { error: "purge disabled in console; use coordinator admin tool" }));
    return;
  }
  if (url.pathname === "/api/ws") {
    // 任务 #852：分页 + ETag。不带 limit/offset 保持全量数组；带任一
    // 返回 {items,total,limit,offset} 切片（offset 越界回空 items、
    // total 照常）；非法分页参数 400。ETag 两种形态都带，
    // If-None-Match 未变回 304 空正文。
    const page = parseWsPageParams(url.searchParams);
    if (page && page.error) {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end('{"error":"bad limit/offset"}');
    }
    const dir = url.searchParams.get("dir") || "";
    const items = wsList(dir);
    if (!items) { res.writeHead(404); return res.end('{"error":"no dir"}'); }
    const etag = wsListEtag(dir, items, page);
    if ((req.method === "GET" || req.method === "HEAD") &&
        ifNoneMatchMatches(req.headers["if-none-match"], etag)) {
      res.writeHead(304, { ETag: etag });
      return res.end();
    }
    const body = page
      ? { items: items.slice(page.offset, page.offset + page.limit),
          total: items.length, limit: page.limit, offset: page.offset }
      : items;
    res.writeHead(200, { "Content-Type": "application/json", ETag: etag });
    return res.end(JSON.stringify(body));
  }
  // 共享工作区用量（任务 #277）：GET /api/ws/usage，见 wsUsage。
  if (url.pathname === "/api/ws/usage" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(wsUsage()));
  }
  // 工作区文件搜索（任务 #315）：GET /api/ws/search?q=，见 wsSearch。
  // q 缺失或空白、或无匹配时都返回空列表，不报错；只读，不记审计。
  if (url.pathname === "/api/ws/search" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(wsSearch(url.searchParams.get("q"))));
  }
  // 共享工作区清理（任务 #277）：POST /api/ws/cleanup {dir, days}，见 wsCleanupTopDir。
  // dir 必须为顶层目录名（不含 /、\，不是 . 或 ..），不存在回 404；
  // 受保护系统目录 .trash/trash/.versions 一律 400（#1194 F-04，
  // 防绕过管理员令牌清回收站/永久清空版本快照）；
  // days 缺省 30，须为不小于 0 的有限数；非法回 400。删完记一条审计 ws.cleanup。
  if (url.pathname === "/api/ws/cleanup" && req.method === "POST") {
    readJsonBody(req, res, 10000, (input) => {
      const dir = typeof input.dir === "string" ? input.dir.trim() : "";
      if (!dir || dir.includes("/") || dir.includes("\\") || dir === "." || dir === "..") {
        res.writeHead(400); return res.end('{"error":"dir must be a top-level directory name"}');
      }
      if (dir === ".trash" || dir === "trash" || dir === ".versions") {
        res.writeHead(400); return res.end('{"error":"protected system directory cannot be cleaned here"}');
      }
      let days = 30;
      if (input.days !== undefined && input.days !== null) {
        days = Number(input.days);
        if (!Number.isFinite(days) || days < 0) {
          res.writeHead(400); return res.end('{"error":"days must be a non-negative number"}');
        }
      }
      const target = resolveSafe(dir);
      if (!target || !fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
        res.writeHead(404); return res.end('{"error":"no dir"}');
      }
      const deleted = wsCleanupTopDir(dir, days);
      const deletedBytes = deleted.reduce((s, f) => s + f.bytes, 0);
      appendAudit("ws.cleanup", `ws:${dir}`,
        `清理 ${dir}：删除 ${deleted.length} 个文件，共 ${deletedBytes} 字节（超 ${days} 天）`,
        auditActor(input));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, dir, days, deleted,
        deletedFiles: deleted.length, deletedBytes }));
    });
    return;
  }
  if (url.pathname === "/api/projects") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(listProjects()));
  }
  if (url.pathname === "/api/project") {
    const p = projectDetail(url.searchParams.get("name") || "");
    if (!p) { res.writeHead(404); return res.end('{"error":"no project"}'); }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(p));
  }
  if (url.pathname === "/api/outputs") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(listOutputs(url.searchParams.get("kind") || "")));
  }
  if (url.pathname === "/api/ws/thumb") {
    const t = getThumbnail(url.searchParams.get("path") || "");
    if (!t) { res.writeHead(404); return res.end('{"error":"not found"}'); }
    res.writeHead(200, { "Content-Type": t.contentType,
      "Cache-Control": "public, max-age=3600",
      "X-Thumb-Cache": t.cache === "hit-mem" || t.cache === "hit-disk" ? "HIT" : "MISS",
      "X-Thumb-Resized": t.resized ? "true" : "false" });
    return res.end(t.buf);
  }
  if (url.pathname === "/api/ws/file") {
    // 任务 #889：Range 分段发送，见 serveWsFile / parseWsFileRange。
    return serveWsFile(req, res, url.searchParams.get("path") || "");
  }
  if (url.pathname === "/" || url.pathname === "/console.html") {
    // 任务 #874：首页 gzip + ETag + no-cache，见 serveHomeHtml。
    return serveHomeHtml(req, res);
  }
  res.writeHead(404);
  res.end('{"error":"no route"}');
};
const server = http.createServer(handleConsoleRequest);
// 任务 #309：被测试 import 时只导出函数，不起服务、不发心跳、不起定时器；
// 直接运行（node server.mjs）时行为不变。
// 任务 #639：导出实时分支供 tests/test_console_live_read_v3.mjs 断言，
// 以及评审与任务轨迹的单项函数；其余导出与 v68 相同。
export { applyReview, taskTimeline, taskTimelineLive, taskTimelineFromData,
  computeAlertsLive, computeAlertsFromData, buildAlertsLive, sampleAlertsHistoryLive };
export { computeAlerts, buildAlerts, applyUsageAutoPause, sampleAlertsHistory, updateAlertsHistory,
  alertFingerprint, alertTaskId, listAlertsHistory, clearAlert, visibleAlerts,
  soulDispatchBody, soulView, wsSearch,
  sampleUptime, appendHeartbeatSamples, memberUptime, memberHeartbeatTimeline,
  memberDiagnosisSnapshots };
// 任务 #554：导出 buildState 供 tests/test_console_state_slim.mjs 导入断言，
// 以及缓存统计/清理；其余导出与 v59 相同。
// 任务 #564：导出 relayFiles 列表/摘要/分页供 tests/test_console_state_relayfiles.mjs 断言。
export { buildState, buildStateFromData, buildStateLive, buildStateDelta, buildStateDeltaLive, parseSinceSeq, readDataLive, journalIsNewer, readData, readReviews, readDataCached, stateSlimStats, clearStateSlimCache,
  relayFilesList, relayFilesSummary, relayFilesPage };
// 任务 #580：导出 runUsageAutoNudge 供 tests/test_console_usage_auto_nudge.mjs 导入断言。
export { runUsageAutoNudge };
export { isUsageStale }; // #1176 供测试断言过期口径（parseUsageResetMs 本地版已在下方导出）
export { listOutputs, isHiddenOutputPath, listAudit }; // #1184 供测试断言产出过滤与审计默认 50
// 任务 #757：导出 runClaimSilenceNudge 与领取静默催报纯函数供
// tests/test_server_claim_silence_nudge.mjs 导入断言。
export { runClaimSilenceNudge, buildClaimSilenceNudgeMessage,
  findClaimSilenceActivity, CLAIM_SILENCE_MS };
// 任务 #647：导出 runAutoReassign 供 tests/test_console_auto_reassign_live.mjs 导入断言。
export { runAutoReassign };
// 任务 #819：导出问询关卡与预取消核查供 tests/test_console_inquiry_headseq_819.mjs 断言。
export { autoReassignInquiryGate, autoReassignProgressDeferral,
  findAutoReassignProgress, findRecentProgress,
  AUTO_REASSIGN_INQUIRY_WAIT_MS, AUTO_REASSIGN_RECENT_PROGRESS_MS,
  INQUIRY_EVENT_PAGE, INQUIRY_EVENT_MAX };
// 任务 #664：导出评审列表实时分支供 tests/test_console_review_live.mjs 断言。
export { buildReview, buildReviewFromData, buildReviewLive };
// 任务 #937：导出账号档案纯函数供 tests/test_console_member_account_937.mjs 断言。
export { profileAccount, profileView, PROFILE_ACCOUNT_FIELDS, KNOWN_MEMBER_ACCOUNTS };
// 任务 #932：导出用量自报过审写回纯函数供 tests/test_console_usage_history_932.mjs 断言。
export { applyApprovedUsageReport, parseApprovedUsageReport, memberUsage };
// 任务 #706：导出审批门标记判定、列表与放行留言判定供
// tests/test_console_gate_release.mjs 导入断言。
export { HIGH_RISK_MARK, isHighRiskTask, hasGateReleaseComment,
  buildGateListFromData, buildGateList, buildGateListLive, readGateReleases };
// 任务 #722：导出频道串列表纯函数与编排供 tests/test_console_channel_threads.mjs
// 导入断言；其余导出与 v83 相同。
export { extractChannelThreadRoots, summarizeChannelThread, listChannelThreads, getChannel };
// 任务 #741：导出停滞阈值常量、停滞判定与串活动汇总供
// tests/test_console_thread_stale.mjs 导入断言；其余导出与 v85 相同。
export { STALE_THREAD_HOURS, isThreadStale, channelThreadActivity };
export { CHANNEL_SPEAKER_AGENT, parseChannelsResponse, buildChannelThreadView,
  buildChannelSendParams, channelInviteRecipients, buildChannelInviteBody,
  buildChannelReplyParams, extractSentMessageId, listChannels,
  readChannelThread, sendChannelThread, replyChannelThread };
// 任务 #729：导出主题查重纯函数与主题预检供 tests/test_console_topic_check.mjs
// 导入断言；其余导出与 v84 相同。
export { extractTopicWords, filenameTokens, topicMatchIsHit,
  checkTopicRepo, checkTopicRepoGenericOnly, checkTopicTasks, checkTopicTasksGenericOnly,
  listRecentTasks, summarizeTopicHits, runTopicCheck, buildTopicCheck, buildTopicCheckLive };

// 任务 #808：导出写接口鉴权判定与令牌比对供 tests/test_console_write_auth_808.mjs 断言。
export { isConsoleWriteRoute, writeTokenMatches, WRITE_ROUTES,
  isSameOriginWriteRequest, requireSameOriginWrite,
  isLoopbackIp, isLocalRelayWriteRequest }; // #1193 F-01 / #1195 本机中转头
export { readUsageGate, memberWeekPct, wsDeleteViaFleetWs }; // #1195 F-05/F-06
export { wsWalkCached, clearWsWalkCache, wsWalkCacheClear, WS_WALK_TTL_MS, wsUsage }; // #1202 F-15
// 任务 #999：导出删除/重命名入口供 tests/test_console_ws_delete_rename_999.mjs 断言。
// #1194 F-04：另导出 wsCleanupTopDir 供受保护目录跳过断言。
export { wsDeleteFile, wsRenameFile, wsFileTarget, wsCleanupTopDir };
// 任务 #824：导出用量预测纯函数与阈值供 tests/test_console_usage_forecast_824.mjs 断言。
export { computeUsageForecast, USAGE_FORECAST_WINDOW_MS, USAGE_FORECAST_WARN_PCT, USAGE_FORECAST_STOP_PCT, parseUsageResetMs, USAGE_FORECAST_JUMP_POINTS, USAGE_FORECAST_JUMP_RATE_PER_HOUR }; // #1215 跳变阈值
// 任务 #826：导出缩略图纯函数与缓存入口供 tests/test_console_outputs_thumb_826.mjs 断言。
export { THUMB_MAX_WIDTH, THUMB_CACHE_DIR, thumbKeyFor, decodePng, encodePng,
  pngThumbnail, getThumbnail, clearThumbCache, thumbCacheStats };
// 任务 #852：导出工作区列表分页/ETag 纯函数供
// tests/test_console_ws_pagination_etag_852.mjs 断言。
export { parseWsPageParams, wsListEtag, ifNoneMatchMatches };
// 任务 #874：导出首页 gzip/ETag 纯函数与响应入口供
// tests/test_console_gzip_etag_874.mjs 断言。
export { acceptsGzip, homeHtmlEtag, getHomeHtml, clearHomeHtmlCache, serveHomeHtml };
// 任务 #879：导出 /api JSON gzip 阈值、纯判定/编码、发送函数与入口
// 包装供 tests/test_console_api_gzip_879.mjs 断言。
export { API_JSON_GZIP_MIN_BYTES, isApiJsonContentType, shouldGzipApiJson,
  encodeApiJsonBody, sendApiJson, installApiJsonGzip };
// 任务 #889：导出 /api/ws/file Range 纯解析与发送入口供
// tests/test_console_ws_file_range_889.mjs 断言。
export { parseWsFileRange, serveWsFile, wsFileSecurityHeaders }; // #1193 F-02 安全头
// 任务 #904：导出写接口限速常量、清单与纯判定/入口供
// tests/test_console_rate_limit_904.mjs 断言。
// 任务 #930：导出更新日志读取函数与数据文件路径供
// tests/test_console_changelog_930.mjs 断言（正常/缺失/坏 JSON 三态）。
export { readChangelog, CHANGELOG_FILE };
export { buildDirectMessageParams, sendDirectMessage };
// 任务 #998：导出终端纯函数与执行入口供 tests/test_console_terminal_998.mjs 断言。
export { TERMINAL_HOME, TERMINAL_TIMEOUT_MS, TERMINAL_OUTPUT_LIMIT,
  terminalDangerReason, resolveTerminalCwd, parseTerminalCd,
  truncateTerminalOutput, runTerminalCommand,
  isTerminalEnabled, sanitizedTerminalEnv }; // #1193 F-01
export { RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS, RATE_LIMIT_WRITE_ROUTES,
  isRateLimitedWriteRoute, normalizeRateLimitIp, resolveRateLimitConfig,
  checkWriteRateLimit, enforceWriteRateLimit };
// 任务 #1197 F-08/F-09：导出防崩与原子写入口供
// tests/test_audit_phase1_1197.mjs 断言。
export { readJsonBody, writeJsonAtomic, runPeriodicTick };
// 任务 #1210：导出双监听地址解析与启动入口供
// tests/test_console_dual_listen_1210.mjs 断言。
export { resolveListenHosts, LISTEN_HOSTS, LOOPBACK_HOST,
  handleConsoleRequest, startConsoleServers };
// 任务 #1197 F-08：4 分钟定时器一轮。防重入（上一轮未完本轮跳过
// 返回 false）；每步独立 catch 只记日志不阻断后续；顺序为告警采样
// （#639 实时集）→在岗采样（#318）→用量写回（#690）→自动改派→
// 用量催报→领取静默催报（#757）。写回先落 usage.json，改派/催报
// 再读新值，消灭并发读旧值/写覆盖竞态。deps 仅供测试注入桩。
let periodicTickRunning = false;
async function runPeriodicTick(deps = {}) {
  if (periodicTickRunning) return false;
  periodicTickRunning = true;
  const d = {
    sampleAlertsHistoryLive, sampleUptime, runUsageNudgeWriteback,
    readDataLive, readUsage,
    writeUsage: (u) => writeUsageFile(u, USAGE_FILE),
    appendAudit: (a, t, detail, actor) => appendAudit(a, t, detail, actor),
    runAutoReassign, runUsageAutoNudge, runClaimSilenceNudge,
    ...deps,
  };
  try {
    await Promise.resolve(d.sampleAlertsHistoryLive())
      .catch((e) => console.error("sampleAlertsHistoryLive failed:", e && e.message ? e.message : e));
    try { d.sampleUptime(); }
    catch (e) { console.error("sampleUptime failed:", e && e.message ? e.message : e); }
    try {
      const r = d.runUsageNudgeWriteback({ data: await d.readDataLive(),
        usage: d.readUsage(), writeUsage: d.writeUsage,
        appendAudit: d.appendAudit });
      if (!r.ok) console.error("usage nudge writeback failed:", JSON.stringify(r.results));
    } catch (e) { console.error("usage nudge writeback failed:", e && e.message ? e.message : e); }
    await Promise.resolve(d.runAutoReassign())
      .catch((e) => console.error("auto-reassign check failed:", e && e.message ? e.message : e));
    await Promise.resolve(d.runUsageAutoNudge())
      .catch((e) => console.error("usage auto-nudge check failed:", e && e.message ? e.message : e));
    await Promise.resolve(d.runClaimSilenceNudge())
      .catch((e) => console.error("claim-silence nudge check failed:", e && e.message ? e.message : e));
  } finally {
    periodicTickRunning = false;
  }
  return true;
}
// 任务 #1210：双监听启动。每个地址一个 server 实例共用同一
// handler；单侧绑失败（如组网 IP 未就绪/端口被占）只记日志，
// 另一侧照常服务；全部失败才回调 onAllFailed（主入口以非零码
// 退出供 systemd 重启，不留假活进程）。返回 server 实例数组。
function startConsoleServers(port, hosts, handler, onAllFailed) {
  const servers = [];
  let settled = 0;
  let listening = 0;
  for (const host of hosts) {
    const s = http.createServer(handler);
    servers.push(s);
    let done = false;
    const settle = (ok) => {
      if (done) return;
      done = true;
      if (ok) listening += 1;
      settled += 1;
      if (settled === hosts.length && listening === 0 && onAllFailed)
        onAllFailed();
    };
    s.once("error", (e) => {
      console.error("fleet-console listen failed", host + ":" + port,
        e && e.code ? e.code : String(e && e.message || e));
      settle(false);
    });
    s.listen(port, host, () => {
      console.log("fleet-console on", host + ":" + port);
      settle(true);
    });
  }
  return servers;
}
if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  if (WILDCARD_HOSTS.has(String(HOST).trim()))
    console.error("fleet-console: HOST=" + HOST
      + " 为通配地址，已回落组网 IP + 127.0.0.1 双监听（#1210 不绑通配）");
  startConsoleServers(PORT, LISTEN_HOSTS, handleConsoleRequest,
    () => process.exit(1));
  // 控制台以 console 号每 4 分钟向中转发一次心跳（启动时先发一次）；
  // 失败只记日志，不影响控制台本身。
  sendHeartbeat();
  const hbTimer = setInterval(sendHeartbeat, HEARTBEAT_MS);
  hbTimer.unref();
  // 自动改派定时检查（任务 #266）：与心跳同节拍，不另起进程；
  // 失败只记日志，不影响控制台本身。
  // 任务 #309：同一节拍里先做一次告警历史采样（sampleAlertsHistory），
  // 再跑自动改派；不新增进程与触发器。
  const autoReassignTimer = setInterval(() => { runPeriodicTick(); },
    AUTO_REASSIGN_INTERVAL_MS);
  autoReassignTimer.unref();
}
