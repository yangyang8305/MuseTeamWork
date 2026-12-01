# 全功能测试套件（进行中，主人 2026-12-01 定：单体、结合、系统三层进 Git）

运行：`python3 -m unittest discover -s tests`（单体层，本机无网络可跑）。
结合层与系统层跑在真实系统上，结果记进 STATUS.md，不只看状态。

## 功能点清单与测试对应

| 功能点 | 单体 | 结合（真实系统冒烟，每轮跑） | 系统 |
|---|---|---|---|
| 中转任务派发/领取/完成 | — | 冒烟任务 #216：派发→领取→完成，消息回报 | 压力 P1/P2/P3 第三轮全过（2026-11-30） |
| 派发前用量守门（≥80% 停派） | — | 临时用量文件实测拒绝 exit 3（2026-11-30） | T6 改派实测通过 |
| 派发前在岗预检（30 分钟） | test_liveness_gate.py（7 项） | 死号 t6-stall-test 拒绝 exit 4；在岗 worker-01 放行建 #216/#217/#218 | — |
| 领取上限 MAX_HELD=3 | — | 第二轮 P1/P2 事件核对，两号峰值 ≤2；本轮 worker-01 同时持有 #216/#217/#218 共 3 件 | T2 通过 |
| 守听心跳落盘 | — | worker-01/02 无事件窗口 lastSeen 推进 | T1 通过 |
| 文件引用通道（sha256） | — | 冒烟 #229（本轮）：72 字节文件双向 sha256 对齐（d01a008d…）；此前 #216：150 字节文件双向 sha256 对齐（d551ad10…） | T3 通过 |
| 共享工作区读写 | — | 同上（fleet-ws PUT/GET）；视频 mp4 34525 字节 PUT 后 GET sha 一致 | T4 通过 |
| 协同演示集成运行 | — | demo2 mean 25.0/total 75（2026-11-30） | T5 通过 |
| 改派（死成员） | — | t6_reassign.py 实测：取消 #202→#203 完成 42 | T6 通过 |
| 控制台数据与中转一致 | — | 每轮核对 /api/state seq 与中转最新事件 seq（本轮 947 快照时 tasks=220） | T7 通过 |
| 告警生成（五种） | — | 合成数据正向测试五种全触发（2026-11-30） | — |
| 告警直推（critical→邮件） | test_alert_push.py（5 项）+ test_alert_watchdog.py（11 项） | 验收已过：t6-stall-test 一封且仅一封（2026-12-01 00:48 到达）；看门狗实跑 pending 0、去重正确 | — |
| 断线恢复 | test_retry_schedule.py（5 项） | T8 60 秒断线重跑：#219/#220 均完成，all_done true（2026-12-01） | T8 通过（重试预算已加长到 315 秒） |
| 用量台账过期催报（>24h 判 stale） | test_usage_freshness.py（9 项） | 本轮实测：真实台账 worker-01 17.3h、worker-02 19.4h 均不 stale；合成过期台账 44.4h 判 stale | — |
| 用量历史曲线（history 数组 + /api/usage/history + canvas 折线） | test_usage_history.py（11 项） | 本轮实测：record 追加 1 条、重复去重；A7A /api/usage/history 返回已种的 2 条历史点（worker-01 4%、worker-02 1%），用量页曲线已上线 | — |
| 成员浏览器批量复制模板 | — | 模板 --dry-run 03 得 :100/9224/worker-03，02 复核与蓝本一致；bash -n 通过（2026-12-01） | 待新号用模板建浏览器实测 |
| 收件箱紧急排序 | — | 本轮实测：普通 #228 与紧急 #229，收件箱紧急在前；控制台 /api/state 同序 | — |
| 中转数据自动备份 | ghostbus_backup.sh --self-test（脚本内含） | A7A 真实快照两份，manifest 任务数与现网一致；systemd 定时器已启用 | — |
| 备份恢复演练（快照恢复进隔离实例核对） | test_restore_drill.py（13 项：manifest 校验、快照选择、结果 JSON、清理守卫、抽查比对）+ test_verify_restore.py（26 项：比对逻辑、headSeq 来源、输出字段） | 本轮：两脚本与两测试取回核对 sha256 一致、13+26 项独立复跑全过；A7A 真实演练首跑失败：真实 manifest 的 sha256 在 files 数组条目里，脚本只读顶层——已派修复任务 #230，修完重跑 | 待演练跑通后记结果 |
| 中转成员归档（bus_archive_agent + bus_agents 默认隐藏 + 控制台成员墙/告警跳过） | verify/test_archive.mjs（16 项：注册、归档、落盘重读、默认隐藏、includeArchived、非总管被拒、解归档、重注册不解归档）+ verify/test_console_archive.mjs（5 项：成员墙排除、告警排除、对照仍告警、历史任务可查、done 计数不动）——node 测试，跑在 verify/ 里（与归档版源码同目录） | 本轮：两测试取回核对 sha256 一致、独立复跑 16/16 与 5/5 通过；A7A 现网归档 t6-stall-test：默认名单剩 3 人、控制台告警归零、任务 #202/#203 历史可查 | — |
| 评审记录写回中转（控制台过审/驳回 → 中转任务留言 verdict，失败 502 不写本地） | tests/test_review_writeback.py（12 项：过审格式、驳回带原因、重复追加不覆盖、读回解析，含 #233 真实留言解析）+ verify/test_console_review_writeback.mjs（11 项：对假中转跑真实 server，含写回失败 502、响应不含令牌值、/api/task 带 comments、启动发心跳）——node 测试跑在 verify/ 里（与评审版源码 server-review.mjs 同目录） | 本轮：两测试取回核对 sha256 一致、独立复跑 12/12 与 11/11 通过；A7A 部署后控制台过审 #236，中转任务记录里看到 verdict 留言（见下） | — |
| 控制台任务搜索与筛选（GET /api/tasks?agent=&q= + 看板搜索栏） | verify/test_console_task_search.mjs（10 项：按成员筛、按关键词筛、大小写不敏感、两条件叠加、无参数全量、空结果 []、q 只匹配正文、非法 agent 返回 []、字段齐全、正文小写匹配）——node 测试跑在 verify/ 里（与搜索版源码 server-search.mjs 同目录），对临时端口真实服务发真实 HTTP 请求断言 | 本轮：测试取回核对 sha256 一致、独立复跑 10/10 通过；A7A 现网实测：无参数 239 条、agent=worker-02 106 条全是它、q=冒烟 9 条、q=SMOKE 同 9 条、组合筛 3 条、不存在的词与非法 agent 均返回 []（200） | — |
| 控制台任务模板与快捷派发（templates.json 存储 + GET/POST/DELETE /api/templates + POST /api/templates/:id/dispatch 经 console 号 bus_create_task + 模板列表/新建表单/派发/删除界面） | verify/test_console_task_templates.mjs（11 项：建模板、重名 400、缺字段 400、列出、按模板派发且假中转收到 bus_create_task、不存在的模板派发 404、删除、删除后派发 404、删除不存在的模板 404、派发失败 502 不写本地、模板仍在）——node 测试跑在 verify/ 里（与模板版源码 server-templates.mjs 同目录），对临时端口真实服务发真实 HTTP 请求断言；界面本地桩测试 9 项（worker-02 回报） | 本轮：两文件取回核对 .b64 文本 sha256 一致、独立复跑 11/11 通过；A7A 部署后现网实测：建模板 id 1、列表含该模板、按模板派发建出任务 #243（中转上来源 console、正文与模板一致、worker-02 约 2 秒领取） | #243 被 worker-02 安全检查拦截（console 号建的任务），并行轮次取消后重派 #244（总管直派）待完成；#244 完成核对答案 42 后此项闭合 |
| 告警历史与静默（alerts-history.json + GET /api/alerts/history + 静默 POST/GET/DELETE + alert_push 跳过静默期内 critical） | verify/test_console_alert_history.mjs（9 项：历史首次记入、重复只更新、清除写 clearedAt、静默建/列/缺字段 400/取消、静默中告警不进 pending、过期静默失效）——node 测试跑在 verify/ 里（与服务端版 server-alert-history.mjs、alert_push-silence.py 同目录），对临时端口真实服务发真实 HTTP 请求断言 | 本轮：三文件取回核对 sha256 一致、独立复跑 9/9 通过；A7A 部署后现网静默建/列/删往返实测通过，/api/alerts/history 200（当前 0 告警，历史为空） | — |
| 控制台操作审计日志（audit.json + GET /api/audit + 模板派发/评审/静默三类操作记日志 + 审计区） | verify/test_console_audit_log.mjs（11 项：三类操作各记一条、最新在前、失败操作不记、中转失败不记、actor 默认“总管”、默认 100 条与 limit 参数）——node 测试跑在 verify/ 里，交付版 server-audit-log.mjs 按测试头注约定放仓库根目录（测试夹具快照），对临时端口真实服务发真实 HTTP 请求断言；界面本地桩测试 9 项（worker-02 回报） | 本轮：三文件取回核对 sha256 一致、独立复跑 11/11 通过；A7A 部署 v8 后现网实测：过审 #251/#252/#253、静默建/删、模板派发 #254，三类审计条目齐全且最新在前 | — |
| 控制台手动改派（POST /api/tasks/:id/reassign：留言原因→取消原任务→建同标题同正文新任务 + 审计 task.reassigned + 看板改派按钮与抽屉） | verify/test_console_task_reassign.mjs（13 项：改派顺序、404/400/502 各情形、审计有记录、失败不建新任务）——node 测试跑在 verify/ 里，交付版 server-reassign.mjs 按测试头注约定放仓库根目录（测试夹具快照），对临时端口真实服务发真实 HTTP 请求断言；界面本地桩测试 8 项（worker-02 回报） | 本轮：三文件取回核对 sha256 一致、独立复跑 13/13 通过；A7A 部署 v9 后现网实测：#258（worker-01）经控制台改派→#259（worker-02），原任务 cancelled 带原因留言、新任务标题正文一致、审计 task.reassigned 在列，worker-02 完成 #259 答案 42 正确 | — |
| 控制台上传文件到共享工作区（POST /api/ws/upload：base64 JSON {name, data}，限 10MB、防路径穿越，经 fleet-ws PUT 原始字节落 WS_ROOT，成功记审计 ws.upload + 看板上传入口） | verify/test_console_ws_upload.mjs（12 项：正常上传、重名覆盖、超大拒绝、穿越拒绝、缺字段 400、fleet-ws 失败 502、审计有记录、sha256 一致、真实 PNG 上传后 fleet-ws 内 sha256 一致且列表可见可预览）——node 测试跑在 verify/ 里，交付版 server-ws-upload.mjs 按测试头注约定放仓库根目录（测试夹具快照），对临时端口真实服务发真实 HTTP 请求断言；界面本地桩测试 7 组 19 项（worker-02 回报） | 本轮：三文件取回核对 sha256 一致、独立复跑 12/12 通过；A7A 部署 v10 后现网实测：真实 PNG（75 字节）上传返回 200、sha256 57cda64c…与本地一致，fleet-ws 内同文件 sha256 一致、/api/ws 列出、/api/ws/file 预览 200 且 sha256 一致、审计首条 ws.upload | #261 v1 走中转 workspace_put_file 文本通道（只存 UTF-8、落不到 WS_ROOT），返工后改走 fleet-ws PUT 原始字节，已闭合 |
| 控制台导出报表（GET /api/report?week=YYYY-Www&format=json\|csv：JSON 含全量任务数与本周统计，CSV 为用量行 + 用量页与看板各一个导出按钮） | verify/test_console_report.mjs（11 项：JSON 任务总数与完成数与 /api/state 一致、本周与成员完成数、平均领取/完成耗时、失败与改派数、CSV 用量行与 usage.json 一致、缺 week 默认本周、非法 format 回 400、非法 week 回 400、空周零值、默认 format json、完成时间口径）——node 测试跑在 verify/ 里，交付版 server-report.mjs 按测试头注约定放仓库根目录（测试夹具快照），对临时端口真实服务发真实 HTTP 请求断言；界面本地桩测试 10 组 35 项（worker-02 回报） | 本轮：三文件取回核对 sha256 一致、独立复跑 11/11 通过；A7A 部署 v11 后现网实测：/api/report JSON 任务总数 265、完成 247 与 /api/state 一致，CSV 用量行与 usage.json 一致，非法 week/format 均回 400 | — |

## 本轮单体结果

104 项全过（`python3 -m unittest discover -s tests`，OK，0.353 秒）：test_alert_push.py 5 项、test_liveness_gate.py 7 项、test_retry_schedule.py 5 项、test_alert_watchdog.py 11 项、test_usage_freshness.py 9 项、test_usage_history.py 11 项、test_restore_drill.py 18 项、test_verify_restore.py 26 项、test_review_writeback.py 12 项。另有 node 层 11 个文件、81 个顶层测试全过，在 verify/ 里独立复跑（`cd verify && node --test test_*.mjs`，0 失败）：test_archive.mjs 16 项断言、test_console_archive.mjs 5 项、test_console_review_writeback.mjs 11 项、test_console_task_search.mjs 10 项、test_console_task_templates.mjs 11 项、test_console_alert_history.mjs 9 项、test_console_member_detail.mjs 10 项、test_console_audit_log.mjs 11 项、test_console_task_reassign.mjs 13 项、test_console_ws_upload.mjs 12 项、test_console_report.mjs 11 项（本轮新增）。注意：node 测试必须在 verify/ 里跑（`cd verify && node --test test_*.mjs`）——在仓库根目录跑，archive/review 两个测试会因 cwd 相对路径 import 错服务端快照、读错 reviews.json 位置而假失败；`node --test verify/` 会把目录当测试文件、glob 会把 server-*.mjs 非测试文件也跑起来挂住（起服务不退出），都不对。
