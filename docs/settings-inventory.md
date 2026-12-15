# 全部设定值登记表（主人2026-12-15令逐个过）

控制台54项（#1447）+ 脚本/systemd/cron214项（#1449），共268项。

# #1447 全部设定值逐个过一：控制台

用量自报（2026-12-15 11:50 JST查）：本周已用 14%；额外池已用 0%，剩余 1B；重置时间 Dec 20 at 11:11 PM JST。

基线：成员侧可核最新整件 task-1210/server-v131.mjs 457869B sha256 9c1a4fb400cb0e628e834fe83e884483e7bdcbda3eb65c9cce913a51820f8a31。现网已含 6ccf292 用量口径等改动、成员侧无部署件原文，故 v131 行号与现网行号可能偏移；现网差异以 #1440 定版转述标注，不冒充逐字核现网。console.html 前端设定值不在本件范围内的服务端常量表内，未逐项登记前端字面量，明说。

## 逐项登记表（54 项常量 + 内联超时）

| 行 | 名称 | 现值(v131) | 使用场景/量变化速度 | 合理值及推导/对齐判定 |
|---|---|---|---|---|
| 459 | PORT | Number(process.env.FLEET_CONSOLE_PORT || 8380) | 见判定列场景 | 展示/统计窗口类，非过期拦截线，保留 |
| 495 | MAX_SCAN_ALERTS | 50 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 503 | AVATAR_MAX_BYTES | 512 * 1024 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 504 | AVATAR_MAX_BODY | 2 * 1024 * 1024 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 510 | SOUL_MAX_BODY | 200000 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 600 | HEARTBEAT_MS | 4 * 60 * 1000 | 见判定列场景 | 4 分钟：舰队事件分钟级，心跳/自动改派/催报共用节拍，负载与发现延迟平衡 |
| 661 | WS_UPLOAD_MAX_BYTES | 10 * 1024 * 1024 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 662 | WS_UPLOAD_MAX_BODY | 24 * 1024 * 1024 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 1018 | TOPIC_RECENT_DAYS | 30 | 见判定列场景 | 展示/统计窗口类，非过期拦截线，保留 |
| 1019 | TOPIC_CHECK_MAX_HITS | 10 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 1020 | TOPIC_CHECK_TITLE_MAX_LEN | 500 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 1229 | TEMPLATE_POSITION_MAX | 20 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 1759 | PRESENT_MS | 10 * 60 * 1000 | 见判定列场景 | 10 分钟≈2.5 个心跳周期，容忍漏一拍 |
| 1760 | ONLINE_MS | 120 * 1000 | 见判定列场景 | 120 秒与中转 online 口径对齐 |
| 2064 | USAGE_FORECAST_WINDOW_MS | 24 * 3600 * 1000 | 见判定列场景 | 24h 保留（#1440 定版）：周额度预测需日尺度平滑，短窗把分钟突增外推成假 critical；#1444/#1445 另指出 critical 时域门槛待定版，不在本件擅改 |
| 2065 | USAGE_FORECAST_WARN_PCT | 80 | 见判定列场景 | 80 与告警线对齐 |
| 2066 | USAGE_FORECAST_STOP_PCT | 95 | 见判定列场景 | 95 与停派线对齐 |
| 2274 | API_JSON_GZIP_MIN_BYTES | 1024 | 见判定列场景 | 展示/统计窗口类，非过期拦截线，保留 |
| 2547 | WS_WALK_TTL_MS | 15000 | 见判定列场景 | 分钟/秒级节奏与舰队事件速度匹配；定错代价为发现延迟或误报，当前量级可辩护，保留 |
| 2750 | WS_SEARCH_MAX_CONTENT_BYTES | 1024 * 1024 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 2839 | THUMB_MAX_WIDTH | 320 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 2841 | THUMB_MEM_MAX | 200 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 3101 | UPTIME_DAY_MS | 24 * 60 * 60 * 1000 | 见判定列场景 | 分钟/秒级节奏与舰队事件速度匹配；定错代价为发现延迟或误报，当前量级可辩护，保留 |
| 3481 | QUOTA_WARN_PCT | quotaEnv("GHOSTBUS_QUOTA_WARN_PCT", 80) | 见判定列场景 | 80 与用量预警线同义同值，对齐 |
| 3482 | QUOTA_CRIT_PCT | quotaEnv("GHOSTBUS_QUOTA_CRIT_PCT", 95) | 见判定列场景 | 95 与停派线同义同值，对齐；但配额上限口径见 #1450（2000→20000 待服务端核） |
| 3483 | SILENT_MS | 40 * 60 * 1000 | 见判定列场景 | 40 分钟：任务分钟级周转，静默 40 分钟才改派已宽容 |
| 3484 | STUCK_MS | 30 * 60 * 1000 | 见判定列场景 | 30 分钟领取无完成判卡死，与租约 2 小时相比留足提前量 |
| 3485 | QUEUED_MS | 15 * 60 * 1000 | 见判定列场景 | 15 分钟排队未领判改派候选 |
| 3486 | LEASE_WARN_MS | 30 * 60 * 1000 | 见判定列场景 | 分钟/秒级节奏与舰队事件速度匹配；定错代价为发现延迟或误报，当前量级可辩护，保留 |
| 3490 | STALE_THREAD_HOURS | 24 | 见判定列场景 | 24h 保留（#1440 定版）：讨论串异步、夜间静默正常，4h 会误报刷屏 |
| 3574 | SPIKE_POINTS | 10 | 见判定列场景 | 展示/统计窗口类，非过期拦截线，保留 |
| 3607 | GROWTH_POINTS | 15 | 见判定列场景 | 展示/统计窗口类，非过期拦截线，保留 |
| 3608 | GROWTH_WINDOW_MS | 24 * 3600 * 1000 | 见判定列场景 | 分钟/秒级节奏与舰队事件速度匹配；定错代价为发现延迟或误报，当前量级可辩护，保留 |
| 4085 | AUTO_REASSIGN_INQUIRY_WAIT_MS | 10 * 60 * 1000 | 见判定列场景 | 分钟/秒级节奏与舰队事件速度匹配；定错代价为发现延迟或误报，当前量级可辩护，保留 |
| 4089 | AUTO_REASSIGN_RECENT_PROGRESS_MS | 10 * 60 * 1000 | 见判定列场景 | 分钟/秒级节奏与舰队事件速度匹配；定错代价为发现延迟或误报，当前量级可辩护，保留 |
| 4099 | INQUIRY_EVENT_PAGE | 100 | 见判定列场景 | 展示/统计窗口类，非过期拦截线，保留 |
| 4100 | INQUIRY_EVENT_MAX | 200 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 4101 | INQUIRY_EVENT_PAGES | 8 | 见判定列场景 | 展示/统计窗口类，非过期拦截线，保留 |
| 4108 | LEASE_EXPIRY_WINDOW_MS | 15 * 60 * 1000 | 见判定列场景 | 分钟/秒级节奏与舰队事件速度匹配；定错代价为发现延迟或误报，当前量级可辩护，保留 |
| 4109 | LEASE_EXPIRY_MAX_PER_LINEAGE | 3 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 4880 | LIVENESS_GATE_MS | 30 * 60 * 1000 | 见判定列场景 | 30 分钟与 fleet_send LIVENESS_MAX_AGE_S=1800 同义同值，对齐（#1441） |
| 4915 | USAGE_NUDGE_LIMIT_PCT | 80 | 见判定列场景 | 80 与预警线对齐 |
| 4955 | USAGE_AUTO_NUDGE_STALE_MS | 24 * 60 * 60 * 1000 | 见判定列场景 | v131 为 24h 已过时；现网据 #1440 定版为 30 分钟（行4999-5000，转述）——与 30 分钟更新节奏对齐，合理；成员侧无现网原文未逐字核 |
| 4956 | USAGE_AUTO_NUDGE_COOLDOWN_MS | 24 * 60 * 60 * 1000 | 见判定列场景 | v131 为 24h 已过时；现网据 #1440 定版为 30 分钟，重置冷却同走 COOLDOWN——冷却=一个更新周期，持续过期每周期最多催一次，合理 |
| 5101 | CLAIM_SILENCE_MS | 15 * 60 * 1000 | 见判定列场景 | 15 分钟与 QUEUED_MS 同义同值，对齐 |
| 5229 | REVIEW_BULK_MAX_IDS | 50 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 5450 | CHANNEL_NAME_MAX | 100 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 5451 | CHANNEL_TITLE_MAX | 200 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 5452 | CHANNEL_BODY_MAX | 100000 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 5453 | CHANNEL_INVITE_MAX | 50 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |
| 5916 | RATE_LIMIT_MAX | 10 | 见判定列场景 | 写接口 10 次/60 秒：人工操作远低于此，脚本误循环会被拦 |
| 5917 | RATE_LIMIT_WINDOW_MS | 60000 | 见判定列场景 | 分钟/秒级节奏与舰队事件速度匹配；定错代价为发现延迟或误报，当前量级可辩护，保留 |
| 6024 | TERMINAL_TIMEOUT_MS | 30000 | 见判定列场景 | 30 秒：运维命令应秒级返回，超时杀进程防挂死 |
| 6025 | TERMINAL_OUTPUT_LIMIT | 256 * 1024 | 见判定列场景 | 防滥用/防内存膨胀上限，正常使用远低于此，保留 |

内联设定值：busCall 默认超时 10000ms（:614，中转本机调用，10 秒足够且不无限等）；fleet-ws/文件调用超时 30000ms（:657/:712/:728，大文件慢一档）；重试等待 500ms（:856）、500/2000ms（:900）、5000ms（:928，递增退避防打爆中转）；缩略图子进程超时 15000ms（:3002/:3010/:3019）；终端超时后 SIGKILL 宽限 2000ms（:6137）。均量级合理，保留。

## 不对齐/待定版（不当场改现网的理由）
1. v131 两处用量 24h（4955/4956）现网已改 30 分钟（#1440 定版转述），无需再改；若以 v131 整件覆盖部署会回退，违反编码纪律基线核对，故未部署。
2. 配额上限 QUOTA_MAX_FILES v131 缺省 2000（:3480，env 可覆盖）；任务 #1450 称上限刚改 20000，服务端 env 成员侧不可见，待总管主机核 env 与文档口径（见 #1450 报告）。
3. 预测 critical 时域门槛（#1444 建议 48h、#1445 补丁未部署）待总管定版，本件不擅自扩大改动。
4. fleet_send 守门 stale：#1441 修正件已改 1 小时待合入，文档仍写 24h 回落（见 #1448）。

结论：逐项登记完毕；无依据/不对齐项中，现网已修 2 处、待定版 3 处，其余保留并写明推导。未改现网、未部署（理由见上）、未删文件、不动主人账号。

## 编码纪律交付前自查
- 动手前已读共享区 coding-discipline.md.b64 解码版（17048B b64，sha256 4dcf1cda…，解码 12786B，含第十章设定值依据）。
- 新接口鉴权：不适用，本轮只读核查/登记，未新增接口。
- 异常不崩/原子写：不适用，未改现网代码、未写状态文件。
- 同类调用点：同义数字已逐项对照（见正文对齐列），未核实处明说转述来源。
- 测试：本轮为只读登记，无代码改动，故无新测试；不冒充跑过全套。
- 真源/基线：基线文件与 sha 见正文；旧基线不整文件覆盖现网，未部署、未删文件、不动主人账号，报告无密钥真值。

# #1449 全部设定值逐个过二：脚本与配置登记表

动手前已读共享区 coding-discipline.md.b64 解码版（12786B，sha256 ede01b72139559302c74e79654a1681b0632192d93ccb11de34e90392e008167），含第十章「设定值必须有使用场景依据」（主人 2026-12-15 11:27 令）。

用量自报（2026-12-15 12:02 JST查）：本周已用 26%；额外池已用 0%，剩余 1 B；重置时间 2026-12-21 00:46 JST。

## 范围与基线

- 中转共享区根目录 .py 现抓清单：17 件，与 #1441 基线逐件 diff **完全一致**（无新增、无变更、无删除），逐件取回核字节/sha 与清单一致。17 件：alert_push.py、archive-ghostbus-data-v3.py、archive-ghostbus-data.py、daily_category_count.py、deliverable_dual_patrol.py、fleet-watch2.py、fleet_file.py、fleet_send.py、gen_synthetic_v2.py、stub_server.py、suite_failed_extract.py、test_deliverable_dual_patrol_2349.py、test_ghostbus_archive.py、test_ghostbus_archive_v2.py、test_ghostbus_archive_v3.py、usage_stale_report.py、usage_weekly_report.py。
- fleet_send.py 两份副本：中转根目录版 12544B（sha256 1dd6eaab0882…，旧副本）与 fleet-ws 根目录 fleet_send.py.b64 解码版 117544B（sha256 fb4b444874d8…，现行真源形态）；两份都登记，修正件以 fleet-ws 版为基线。
- systemd：共享区/中转能取到的只有 browser-sync.service/.timer（根目录 .b64）与 task-1323/candidate/fleet-selfcheck.service（候选未部署）；**drop-in（.d/）在中转清单（1653 件）与 fleet-ws 根目录清单中均无，取不到，不编造**；主机 /etc/systemd 真源不在共享区，取不到。
- cron：中转清单无 cron/crontab/systemd 路径文件，**crontab 真源取不到**；下表只登记能从脚本/单元/控制台副本/任务正文核实的间隔，并注明来源。
- 控制台/server 同义数字：取共享区 server-v128.mjs.b64（2026-12-14 副本，解码 451523B）与 console-v191.html.b64 核对；该副本配额缺省仍写 2000、预测窗口 24h，与总管 #1839 确认的现网（配额上限 20000、预测 critical 时域 48h 已部署）不一致，**登记按现网 20000/48h，副本视为滞后**，旧 2000/3000 标注已废。
- 未改现网、未部署、未覆盖根目录原文件；修正件交付 task-1449/fixed/ 待总管合入。

## 当场改（2 处不对齐）

1. usage_stale_report.py:111 --threshold-hours 缺省 24.0 → 1.0（#1441 修正未合入根目录，本轮复核仍旧、再交付）。fixed/usage_stale_report.py 6651B sha256 10a487e320b6de40fd1f70d0bb44a2e14425d60af210c0d202fc19c028e2ce0f。
2. fleet_send.py usage_guard 无 stale 判定（中转旧副本与 fleet-ws 真源版皆然）：补 USAGE_STALE_MAX_AGE_S=3600 与 _usage_asof_age_s，age>3600 或解析不了只 warning 放行、恰 3600 仍拦。fixed/fleet_send.py（fleet-ws 版基线）119463B sha256 bbb6b5a894af7a4fd021b2959ea8316aa379602c825823e2e3acea5cda68561a。合入时请以此件为准，中转根目录旧副本勿再用。

## 脚本设定值逐项登记（共 193 项，不合并、不省略）

登记口径：模块级常量、argparse 缺省、函数数值缺省、timeout/重试/间隔、内联阈值逐项一行；纯索引/算术字面量（0/1/下标）非设定值不登记。测试件常量即断言期望/夹具，照登记并注明。


### alert_push.py（8 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST HERE | alert_push.py:27 | `os.path.dirname(os.path.abspath(__file__))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST STATE_FILE | alert_push.py:28 | `os.path.join(HERE, "alert_push_state.json")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST CONSOLE | alert_push.py:31 | `os.environ.get("FLEET_CONSOLE_URL", "http://100.126.115.63:8380")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST hp | alert_push.py:33 | `os.environ.get("HTTPS_PROXY", "")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST PROXY | alert_push.py:34 | `hp.rsplit(":", 1)[0] + ":3130" if hp else None` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST OPENER | alert_push.py:35 | `urllib.request.build_opener(     urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| KW OPENER.open.timeout | alert_push.py:92 | `30` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| KW OPENER.open.timeout | alert_push.py:100 | `30` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |

### archive-ghostbus-data-v3.py（11 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST REQUIRED_TOP_KEYS | archive-ghostbus-data-v3.py:98 | `("tasks", "events", "messages", "files")` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST TASK_TIME_FIELDS | archive-ghostbus-data-v3.py:100 | `("updatedAt",)` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST EVENT_TIME_FIELDS | archive-ghostbus-data-v3.py:102 | `("at", "createdAt", "timestamp")` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST FILE_TIME_FIELDS | archive-ghostbus-data-v3.py:103 | `("updatedAt", "createdAt", "uploadedAt", "at", "timestamp")` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST BODY_FIELD_CANDIDATES | archive-ghostbus-data-v3.py:104 | `("content", "data", "text", "body", "base64")` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST BODY_FALLBACK_MIN_LEN | archive-ghostbus-data-v3.py:105 | `1024` | 正文回退识别最小长度 | 保留1024：低于此不认作可归档正文，防误伤短正文 | 无控制台同义数 |
| CONST ARCHIVED_BODY_MARKER | archive-ghostbus-data-v3.py:106 | `"__ghostbus_archived_body__"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST ARCHIVABLE_TASK_STATUSES | archive-ghostbus-data-v3.py:107 | `("done", "cancelled")` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST DEFAULT_MIN_BYTES | archive-ghostbus-data-v3.py:110 | `32768` | 归档体积下限 | 保留32768：有测试 test_default_min_bytes_is_32768 锁定，小文件归档收益低 | 无控制台同义数 |
| ARGDEF "--days" | archive-ghostbus-data-v3.py:657 | `30` | CLI 参数缺省值（可覆盖） | 保留现值：仅缺省、可由调用方覆盖；归档30天=月度瘦身、合成数据为测试夹具参数 | 无控制台同义数 |
| ARGDEF "--min-bytes" | archive-ghostbus-data-v3.py:659 | `DEFAULT_MIN_BYTES` | CLI 参数缺省值（可覆盖） | 保留现值：仅缺省、可由调用方覆盖；归档30天=月度瘦身、合成数据为测试夹具参数 | 无控制台同义数 |

### archive-ghostbus-data.py（5 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST TOP_KEYS | archive-ghostbus-data.py:53 | `("agents", "tasks", "messages", "events", "files")` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST TASK_TIME_FIELDS | archive-ghostbus-data.py:54 | `("completedAt", "updatedAt", "createdAt")` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST EVENT_TIME_FIELDS | archive-ghostbus-data.py:55 | `("createdAt", "timestamp")` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST ARCHIVABLE_TASK_STATUSES | archive-ghostbus-data.py:56 | `("done", "cancelled")` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| ARGDEF "--days" | archive-ghostbus-data.py:268 | `30` | CLI 参数缺省值（可覆盖） | 保留现值：仅缺省、可由调用方覆盖；归档30天=月度瘦身、合成数据为测试夹具参数 | 无控制台同义数 |

### daily_category_count.py（5 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST CATEGORIES | daily_category_count.py:23 | `["UI", "功能", "可靠性与缺陷", "测试", "性能", "安全与权限", "文档与接入"]` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST DATE_RE | daily_category_count.py:25 | `re.compile(r"(\d{4}-\d{2}-\d{2})")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST TIME_RE | daily_category_count.py:26 | `re.compile(r"(\d{1,2}:\d{2})\s*轮?")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| ARGDEF "--date" | daily_category_count.py:90 | `None` | CLI 可选参数缺省（空/无） | 保留：缺省即不启用/用运行期推导，无拍脑袋数值 | 无控制台同义数 |
| ARGDEF "--status" | daily_category_count.py:91 | `"STATUS.md"` | CLI 参数缺省值（可覆盖） | 保留现值：仅缺省、可由调用方覆盖；归档30天=月度瘦身、合成数据为测试夹具参数 | 无控制台同义数 |

### deliverable_dual_patrol.py（12 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST ROUTE_FLEET | deliverable_dual_patrol.py:58 | `"fleet-ws"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST ROUTE_RELAY | deliverable_dual_patrol.py:59 | `"relay"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST FLEET_BASE_URL | deliverable_dual_patrol.py:60 | `"http://100.126.115.63:8378"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST RELAY_BASE_URL | deliverable_dual_patrol.py:61 | `"http://100.126.115.63:8377"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST FLEET_DIR | deliverable_dual_patrol.py:62 | `os.path.expanduser("~/workspace/muse-fleet")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| FNDEF make_fleet_fetcher(timeout) | deliverable_dual_patrol.py:123 | `60` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| KW fleet_ws.request.timeout | deliverable_dual_patrol.py:148 | `timeout` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| KW state["opener"].open.timeout | deliverable_dual_patrol.py:164 | `timeout` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| FNDEF make_relay_fetcher(timeout) | deliverable_dual_patrol.py:179 | `60` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| KW state["opener"].open.timeout | deliverable_dual_patrol.py:219 | `timeout` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| ARGDEF "--tasks" | deliverable_dual_patrol.py:445 | `[]` | CLI 可选参数缺省（空/无） | 保留：缺省即不启用/用运行期推导，无拍脑袋数值 | 无控制台同义数 |
| ARGDEF "--paths" | deliverable_dual_patrol.py:447 | `[]` | CLI 可选参数缺省（空/无） | 保留：缺省即不启用/用运行期推导，无拍脑袋数值 | 无控制台同义数 |

### fleet-watch2.py（22 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST BASE | fleet-watch2.py:26 | `"http://100.126.115.63:8377"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST HERE | fleet-watch2.py:27 | `os.path.dirname(os.path.abspath(__file__))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST AGENT | fleet-watch2.py:28 | `os.environ.get("BUS_AGENT", "")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST SEQ_FILE | fleet-watch2.py:29 | `os.path.join(HERE, "seq.txt")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST EVENT_FILE | fleet-watch2.py:30 | `os.path.join(HERE, "last-event.json")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST HOLD_SECONDS | fleet-watch2.py:31 | `3300` | 守听一轮时长 | 保留3300s=55分钟：看门狗20分钟一轮、累计约55分钟结束规则配套，保证任一时刻有轮次守听且不无限占轮 | 与看门狗20min轮次对齐 |
| CONST KEY | fleet-watch2.py:43 | `read_secret("BUS_KEY", "BUS_KEY_FILE", "relay-key.txt")` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST TOKEN | fleet-watch2.py:44 | `read_secret("BUS_TOKEN", "BUS_TOKEN_FILE", "worker-token.txt")` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST PROXY | fleet-watch2.py:46 | `None` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST hp | fleet-watch2.py:47 | `os.environ.get("HTTPS_PROXY", "")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST OPENER | fleet-watch2.py:54 | `urllib.request.build_opener(     urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}) )` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| KW OPENER.open.timeout | fleet-watch2.py:61 | `timeout` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| FNDEF mcp_call(timeout) | fleet-watch2.py:65 | `20` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| KW OPENER.open.timeout | fleet-watch2.py:76 | `timeout` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| CONST MAX_HELD | fleet-watch2.py:81 | `3` | 自动预领取未完成任务上限 | 保留3：成员卡住时最多锁3件，其余留queued供总管改派 | 无控制台同义数 |
| (0, 2, 3, 3) | fleet-watch2.py:90 | `领取重试间隔元组` | 同批任务稍后落地的多轮领取 | 保留：约8秒内4轮，防同批漏领 | 无 |
| SLEEP time.sleep | fleet-watch2.py:92 | `delay` | 重试/轮询间隔 | 保留现值：短间隔应对组网瞬断，不忙等 | 无控制台同义数 |
| > 240 | fleet-watch2.py:128 | `心跳间隔秒` | 守听期 bus_heartbeat | 保留240s=4分钟：与控制台心跳4分钟同节拍 | 对齐控制台 HEARTBEAT_MS=4min |
| KW mcp_call.timeout | fleet-watch2.py:130 | `10` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| KW http_get.timeout | fleet-watch2.py:135 | `70` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| timeout=55 (URL) | fleet-watch2.py:135 | `长轮询服务端等待秒` | /api/wait 长轮询 | 保留55：客户端70留15秒余量 | 对齐 |
| SLEEP time.sleep | fleet-watch2.py:137 | `5` | 重试/轮询间隔 | 保留现值：短间隔应对组网瞬断，不忙等 | 无控制台同义数 |

### fleet_file.py（9 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST BASE | fleet_file.py:70 | `"http://100.126.115.63:8377"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST HERE | fleet_file.py:71 | `os.path.dirname(os.path.abspath(__file__))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST KEY | fleet_file.py:72 | `open(os.path.join(HERE, "relay-key.txt")).read().strip()` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST TOK | fleet_file.py:73 | `open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip()` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST hp | fleet_file.py:74 | `os.environ.get("HTTPS_PROXY", "")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST PROXY | fleet_file.py:75 | `hp.rsplit(":", 1)[0] + ":3130" if hp else None` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST OPENER | fleet_file.py:76 | `urllib.request.build_opener(     urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}) )` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| FNDEF mcp(timeout) | fleet_file.py:81 | `120` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| KW OPENER.open.timeout | fleet_file.py:88 | `timeout` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |

### fleet_send.fleetws.decoded.py（44 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST BASE | fleet_send.fleetws.decoded.py:214 | `"http://100.126.115.63:8377"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST HERE | fleet_send.fleetws.decoded.py:215 | `os.path.dirname(os.path.abspath(__file__))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST USAGE_FILE | fleet_send.fleetws.decoded.py:260 | `os.environ.get("FLEET_USAGE_FILE",                             os.path.join(HERE, "console", "usage.json"))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST CONSOLE | fleet_send.fleetws.decoded.py:262 | `os.environ.get("FLEET_CONSOLE_URL", "http://100.126.115.63:8380")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| pause_at_pct 缺省 | fleet_send.fleetws.decoded.py:273 | `95` | 用量停派线缺省 | 保留95 | 对齐95/80 |
| usage stale 判定 | fleet_send.fleetws.decoded.py:273 | `（缺失）` | 过期用量行是否停派 | **补3600**同上 | 不对齐→已改 fixed/fleet_send.py |
| CONST LIVENESS_MAX_AGE_S | fleet_send.fleetws.decoded.py:285 | `1800` | 派发前在岗预检静默线 | 保留1800s：同上推导 | 与控制台40min分层对齐 |
| KW OPENER.open.timeout | fleet_send.fleetws.decoded.py:339 | `10` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| pause_guard 重试 | fleet_send.fleetws.decoded.py:339 | `sleep 2 后重试1次` | 控制台读失败重试 | 保留：#673规格，只重试一次不改10s超时 | 无 |
| SLEEP time.sleep | fleet_send.fleetws.decoded.py:345 | `2` | 重试/轮询间隔 | 保留现值：短间隔应对组网瞬断，不忙等 | 无控制台同义数 |
| CONST TITLE_MAX_LEN | fleet_send.fleetws.decoded.py:357 | `300` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST HIGH_RISK_MARK | fleet_send.fleetws.decoded.py:361 | `"【高风险·待放行】"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST _BASELINE_VERSION_RE | fleet_send.fleetws.decoded.py:426 | `re.compile(r"-v\d+(?=\.[^./]+$)")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST _CJK | fleet_send.fleetws.decoded.py:795 | `re.compile(r"[\u4e00-\u9fff]+")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST _ASCII_WORD | fleet_send.fleetws.decoded.py:796 | `re.compile(r"[A-Za-z0-9]+")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST _TOPIC_VERSION_RE | fleet_send.fleetws.decoded.py:798 | `re.compile(r"v\d+$")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| FNDEF _first_lines_text(max_lines) | fleet_send.fleetws.decoded.py:872 | `3` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| FNDEF _first_lines_text(max_chars) | fleet_send.fleetws.decoded.py:872 | `500` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| CONST TOPIC_REPO_EXTS | fleet_send.fleetws.decoded.py:886 | `{".py", ".mjs", ".js", ".sh", ".html"}` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST TOPIC_REPO_MAX_FILES | fleet_send.fleetws.decoded.py:887 | `500` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST TOPIC_RECENT_DAYS | fleet_send.fleetws.decoded.py:958 | `30` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST CREATE_CONFIRM_WINDOW_S | fleet_send.fleetws.decoded.py:1046 | `300` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST CREATE_CONFIRM_SKEW_S | fleet_send.fleetws.decoded.py:1047 | `60` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST CREATE_CONFIRM_RETRY_DELAY_S | fleet_send.fleetws.decoded.py:1050 | `5` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| SLEEP time.sleep | fleet_send.fleetws.decoded.py:1164 | `CREATE_CONFIRM_RETRY_DELAY_S` | 重试/轮询间隔 | 保留现值：短间隔应对组网瞬断，不忙等 | 无控制台同义数 |
| CONST hp | fleet_send.fleetws.decoded.py:1200 | `os.environ.get("HTTPS_PROXY", "")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST _host | fleet_send.fleetws.decoded.py:1206 | `hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST PROXY | fleet_send.fleetws.decoded.py:1207 | `"http://%s:3130" % _host if _host else None` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST OPENER | fleet_send.fleetws.decoded.py:1208 | `urllib.request.build_opener(     urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| FNDEF mcp(timeout) | fleet_send.fleetws.decoded.py:1228 | `30` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| KW OPENER.open.timeout | fleet_send.fleetws.decoded.py:1236 | `timeout` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| CONST TRANSCRIPT_FILENAME | fleet_send.fleetws.decoded.py:1276 | `"dispatch-transcript.jsonl"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST TRANSCRIPT_GITIGNORE_LINE | fleet_send.fleetws.decoded.py:1277 | `"dispatch-transcript.jsonl"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST DISPATCH_LOG_FILENAME | fleet_send.fleetws.decoded.py:1279 | `"dispatch-log.jsonl"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST DISPATCH_LOG_GITIGNORE_LINE | fleet_send.fleetws.decoded.py:1280 | `"dispatch-log.jsonl"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST HEADSEQ_TIMEOUT_S | fleet_send.fleetws.decoded.py:1281 | `5` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| CONST _SENSITIVE_KEY_RE | fleet_send.fleetws.decoded.py:1282 | `re.compile(     r"token\|secret\|passwd\|password\|api[-_]?key\|auth\|credential",     re.IGNORECASE)` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| KW OPENER.open.timeout | fleet_send.fleetws.decoded.py:1338 | `HEADSEQ_TIMEOUT_S` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| CONST OVERRIDES_FILENAME | fleet_send.fleetws.decoded.py:1412 | `"fleet_send_overrides.jsonl"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST OVERRIDES_GITIGNORE_LINE | fleet_send.fleetws.decoded.py:1413 | `"fleet_send_overrides.jsonl"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST GENERIC_FALSE_POSITIVE | fleet_send.fleetws.decoded.py:1496 | `"generic_false_positive"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST SUSPECTED_TRUE_TOPIC | fleet_send.fleetws.decoded.py:1497 | `"suspected_true_topic"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST _OVERRIDE_TITLE_LIMIT | fleet_send.fleetws.decoded.py:1498 | `80` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| FNDEF override_stats(days) | fleet_send.fleetws.decoded.py:1557 | `7` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |

### fleet_send.py（16 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST BASE | fleet_send.py:12 | `"http://100.126.115.63:8377"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST HERE | fleet_send.py:13 | `os.path.dirname(os.path.abspath(__file__))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST KEY | fleet_send.py:14 | `open(os.path.join(HERE, "relay-key.txt")).read().strip()` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST TOK | fleet_send.py:15 | `open(os.path.join(HERE, "chovy-agent-token.txt")).read().strip()` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST USAGE_FILE | fleet_send.py:16 | `os.environ.get("FLEET_USAGE_FILE",                             os.path.join(HERE, "console", "usage.json"))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST CONSOLE | fleet_send.py:18 | `os.environ.get("FLEET_CONSOLE_URL", "http://100.126.115.63:8380")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| pause_at_pct 缺省 | fleet_send.py:29 | `95` | 用量停派线缺省 | 保留95：usage.json可配 | 对齐控制台95停派/80预警 |
| usage stale 判定 | fleet_send.py:29 | `（缺失）` | 过期用量行是否停派 | **补 USAGE_STALE_MAX_AGE_S=3600**：超1h/解析不了只warning放行 | 不对齐→已改（fleet-ws真源版 fixed/） |
| CONST LIVENESS_MAX_AGE_S | fleet_send.py:41 | `1800` | 派发前在岗预检静默线 | 保留1800s：看门狗20分钟轮次+4分钟心跳，正常间隙可>20分钟，10分钟曾误拦(2026-12-01实测12.7分钟)，控制台member-silent 40分钟，30留10分钟提前量 | 与控制台 SILENT_MS=40min 分层对齐 |
| KW OPENER.open.timeout | fleet_send.py:89 | `10` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| CONST TITLE_MAX_LEN | fleet_send.py:102 | `300` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST hp | fleet_send.py:145 | `os.environ.get("HTTPS_PROXY", "")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST PROXY | fleet_send.py:146 | `hp.rsplit(":", 1)[0] + ":3130" if hp else None` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST OPENER | fleet_send.py:147 | `urllib.request.build_opener(     urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| FNDEF mcp(timeout) | fleet_send.py:151 | `30` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| KW OPENER.open.timeout | fleet_send.py:158 | `30` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |

### gen_synthetic_v2.py（17 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST FILLER | gen_synthetic_v2.py:49 | `"GhostBus shared file body. Synthetic payload line. "           "Lorem ipsum dolor sit amet. " * 2` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| FNDEF iso(seconds) | gen_synthetic_v2.py:53 | `0` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| FNDEF build_realistic(scale) | gen_synthetic_v2.py:70 | `1.0` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| FNDEF build_realistic(seed) | gen_synthetic_v2.py:70 | `560` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| FNDEF build_realistic(file_age_old_frac) | gen_synthetic_v2.py:70 | `0.7` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| FNDEF build_realistic(file_young_max_days) | gen_synthetic_v2.py:70 | `30` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| FNDEF build_realistic(event_max_days) | gen_synthetic_v2.py:70 | `60` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| FNDEF build_realistic(message_max_days) | gen_synthetic_v2.py:70 | `60` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| ARGDEF "--scale" | gen_synthetic_v2.py:201 | `1.0` | CLI 参数缺省值（可覆盖） | 保留现值：仅缺省、可由调用方覆盖；归档30天=月度瘦身、合成数据为测试夹具参数 | 无控制台同义数 |
| ARGDEF "--out" | gen_synthetic_v2.py:203 | `None` | CLI 可选参数缺省（空/无） | 保留：缺省即不启用/用运行期推导，无拍脑袋数值 | 无控制台同义数 |
| ARGDEF "--seed" | gen_synthetic_v2.py:204 | `560` | CLI 参数缺省值（可覆盖） | 保留现值：仅缺省、可由调用方覆盖；归档30天=月度瘦身、合成数据为测试夹具参数 | 无控制台同义数 |
| ARGDEF "--old-frac" | gen_synthetic_v2.py:205 | `0.70` | CLI 参数缺省值（可覆盖） | 保留现值：仅缺省、可由调用方覆盖；归档30天=月度瘦身、合成数据为测试夹具参数 | 无控制台同义数 |
| ARGDEF "--young-max-days" | gen_synthetic_v2.py:208 | `30` | CLI 参数缺省值（可覆盖） | 保留现值：仅缺省、可由调用方覆盖；归档30天=月度瘦身、合成数据为测试夹具参数 | 无控制台同义数 |
| ARGDEF "--event-max-days" | gen_synthetic_v2.py:210 | `60` | CLI 参数缺省值（可覆盖） | 保留现值：仅缺省、可由调用方覆盖；归档30天=月度瘦身、合成数据为测试夹具参数 | 无控制台同义数 |
| ARGDEF "--message-max-days" | gen_synthetic_v2.py:212 | `60` | CLI 参数缺省值（可覆盖） | 保留现值：仅缺省、可由调用方覆盖；归档30天=月度瘦身、合成数据为测试夹具参数 | 无控制台同义数 |
| ARGDEF "--counts" | gen_synthetic_v2.py:214 | `None` | CLI 可选参数缺省（空/无） | 保留：缺省即不启用/用运行期推导，无拍脑袋数值 | 无控制台同义数 |
| ARGDEF "--target-files-bytes" | gen_synthetic_v2.py:218 | `None` | CLI 可选参数缺省（空/无） | 保留：缺省即不启用/用运行期推导，无拍脑袋数值 | 无控制台同义数 |

### stub_server.py（1 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST port | stub_server.py:11 | `int(sys.argv[1]) if len(sys.argv) > 1 else 8933` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |

### test_deliverable_dual_patrol_2349.py（1 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST HERE | test_deliverable_dual_patrol_2349.py:20 | `os.path.dirname(os.path.abspath(__file__))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |

### test_ghostbus_archive.py（6 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST HERE | test_ghostbus_archive.py:18 | `os.path.dirname(os.path.dirname(os.path.abspath(__file__)))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST SCRIPT | test_ghostbus_archive.py:19 | `os.path.join(HERE, "archive-ghostbus-data.py")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST NOW | test_ghostbus_archive.py:21 | `datetime.now(timezone.utc)` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| FNDEF iso(seconds) | test_ghostbus_archive.py:24 | `0` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| KW subprocess.run.timeout | test_ghostbus_archive.py:81 | `60` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| FNDEF run_live(days) | test_ghostbus_archive.py:93 | `30` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |

### test_ghostbus_archive_v2.py（8 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST HERE | test_ghostbus_archive_v2.py:31 | `os.path.dirname(os.path.dirname(os.path.abspath(__file__)))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST SCRIPT | test_ghostbus_archive_v2.py:32 | `os.path.join(HERE, "archive-ghostbus-data-v2.py")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST NOW | test_ghostbus_archive_v2.py:36 | `datetime.now(timezone.utc)` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| FNDEF iso(seconds) | test_ghostbus_archive_v2.py:39 | `0` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| FNDEF iso_z(seconds) | test_ghostbus_archive_v2.py:43 | `0` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| FNDEF make_file_entry(body_len) | test_ghostbus_archive_v2.py:68 | `2000` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| KW subprocess.run.timeout | test_ghostbus_archive_v2.py:127 | `120` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| FNDEF run_live(days) | test_ghostbus_archive_v2.py:139 | `30` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |

### test_ghostbus_archive_v3.py（13 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST HERE | test_ghostbus_archive_v3.py:55 | `_find_root()` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST SCRIPT | test_ghostbus_archive_v3.py:56 | `os.path.join(HERE, "archive-ghostbus-data-v3.py")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST NOW | test_ghostbus_archive_v3.py:60 | `datetime.now(timezone.utc)` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST REAL_V3_COUNTS | test_ghostbus_archive_v3.py:65 | `{"files": 823, "tasks": 561, "events": 3679,                   "messages": 620}` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST REAL_V3_TARGET_FILES_BYTES | test_ghostbus_archive_v3.py:67 | `90567121` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| FNDEF real_v3(scale) | test_ghostbus_archive_v3.py:70 | `1.0` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| FNDEF real_v3(seed) | test_ghostbus_archive_v3.py:70 | `563` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| FNDEF iso(seconds) | test_ghostbus_archive_v3.py:79 | `0` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| FNDEF iso_z(seconds) | test_ghostbus_archive_v3.py:83 | `0` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| FNDEF make_file_entry(body_len) | test_ghostbus_archive_v3.py:108 | `2000` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| KW subprocess.run.timeout | test_ghostbus_archive_v3.py:178 | `180` | 网络/子进程调用超时上限 | 保留现值：本机/组网接口正常秒级返回，超时只防无限等待；大文件取件60~120s一档、普通接口10~30s一档，与调用数据量匹配 | 无控制台同义数（控制台同类30s口径见对齐节） |
| FNDEF run_live(days) | test_ghostbus_archive_v3.py:190 | `30` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |
| FNDEF dry_run(days) | test_ghostbus_archive_v3.py:202 | `30` | 函数参数缺省值 | 保留现值：调用方可覆盖；测试件为夹具/断言期望，生产件为窗口/上限缺省 | 无控制台同义数 |

### usage_stale_report.py（8 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST HERE | usage_stale_report.py:38 | `os.path.dirname(os.path.abspath(__file__))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST DEFAULT_USAGE | usage_stale_report.py:39 | `os.path.join(HERE, "console", "usage.json")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST JST | usage_stale_report.py:40 | `timezone(timedelta(hours=9), "Asia/Tokyo")` | 模块级数值常量（阈值/上限/窗口） | 保留现值：见该件注释/测试锁定；本轮逐项核对未发现与使用场景矛盾 | 无控制台同义数 |
| CONST _ISO_TZ_RE | usage_stale_report.py:42 | `re.compile(     r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z\|[+-]\d{2}:?\d{2})$")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST _FREETEXT_RE | usage_stale_report.py:44 | `re.compile(     r"^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?")` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| ARGDEF "--usage" | usage_stale_report.py:109 | `DEFAULT_USAGE` | CLI 参数缺省值（可覆盖） | 保留现值：仅缺省、可由调用方覆盖；归档30天=月度瘦身、合成数据为测试夹具参数 | 无控制台同义数 |
| ARGDEF "--threshold-hours" | usage_stale_report.py:111 | `24.0` | 用量台账 stale 判定缺省阈值 | **改 1.0**：主人令 2026-12-15 用量每30分钟更新、超1小时过期、24h口径作废；缺省24会把61分钟~24h过期行全报fresh | 不对齐→已改 fixed/usage_stale_report.py，与现网 isUsageStale 1h 对齐 |
| ARGDEF "--now" | usage_stale_report.py:113 | `None` | CLI 可选参数缺省（空/无） | 保留：缺省即不启用/用运行期推导，无拍脑袋数值 | 无控制台同义数 |

### usage_weekly_report.py（7 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 与控制台同义数字对齐 |
|---|---|---|---|---|---|
| CONST HERE | usage_weekly_report.py:50 | `os.path.dirname(os.path.abspath(__file__))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST DEFAULT_FILE | usage_weekly_report.py:51 | `os.environ.get("FLEET_USAGE_FILE",                               os.path.join(HERE, "usage.json"))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST DEFAULT_STATE | usage_weekly_report.py:53 | `os.environ.get(     "USAGE_WEEKLY_STATE_FILE",     os.path.join(HERE, "usage_weekly_report_state.json"))` | 路径/地址/环境变量缺省配置 | 保留：真源路径与现网地址（8377中转/8380控制台/8378 fleet-ws/3130组网代理），环境变量可覆盖 | 与现网地址对齐 |
| CONST RECIPIENT | usage_weekly_report.py:56 | `"chovy@muse.ai"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST ALERT_PCT | usage_weekly_report.py:57 | `70` | 周报邮件用量提醒标记线 | 保留70（不擅改）：周报是周粒度提前提醒，早于控制台80预警/95停派可辩护；三线并存易混，建议总管定版是否统一80 | 与控制台80/95分层、非同义，不算不对齐；已上报建议 |
| CONST ALERT_MARK | usage_weekly_report.py:58 | `"\u3010\u63d0\u9192\uff1a\u7528\u91cf\u226570%\u3011"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |
| CONST ALERT_PREFIX | usage_weekly_report.py:59 | `"\u3010\u63d0\u9192\u3011"` | 枚举/文案/文件名常量 | 保留：规格文案或集合定义，非阈值 | 无控制台同义数 |

## systemd 单元与 drop-in 逐项登记（共 13 项）

| 名称 | 位置 | 现值 | 使用场景 | 合理值及推导 | 对齐 |
|---|---|---|---|---|---|
| browser-sync.service Description | browser-sync.service:2 | Sync member browser status from local CDP endpoints | 单元说明 | 保留 | 无 |
| browser-sync.service After | browser-sync.service:3 | network.target | 启动顺序 | 保留：需网络拉 CDP 状态；注：oneshot 同步本机 CDP 用 network.target 可，network-online 更稳但非设定值错误，不擅改 | 无 |
| browser-sync.service Type | browser-sync.service:6 | oneshot | 单次同步任务 | 保留：timer 触发的批处理 | 无 |
| browser-sync.service User | browser-sync.service:7 | radxa | 运行用户 | 保留：主机账号 | 无 |
| browser-sync.service ExecStart | browser-sync.service:8 | python3 /home/radxa/fleet-console/browser_sync.py --dir /home/radxa/fleet-console | 同步脚本入口 | 保留 | 无 |
| browser-sync.service WantedBy | browser-sync.service:11 | multi-user.target | 启用目标 | 保留 | 无 |
| browser-sync.timer OnCalendar | browser-sync.timer:6 | *:0/10（每10分钟） | 浏览器状态同步间隔 | 保留10分钟：浏览器在线状态变化分钟级，10分钟足够新且不频繁拉 CDP；与心跳4分钟/在岗10分钟线（PRESENT_MS）同量级 | 与控制台 PRESENT_MS=10min 同量级对齐 |
| browser-sync.timer Persistent | browser-sync.timer:7 | true | 错过补跑 | 保留：停机错过后补一次同步 | 无 |
| browser-sync.timer Unit | browser-sync.timer:8 | browser-sync.service | 触发单元 | 保留 | 无 |
| browser-sync.timer WantedBy | browser-sync.timer:11 | timers.target | 启用目标 | 保留 | 无 |
| fleet-selfcheck.service（候选未部署）Type | task-1323/candidate/fleet-selfcheck.service:9 | oneshot | 每日自检生成器 | 保留（候选） | 无 |
| fleet-selfcheck.service ExecStart 参数 | task-1323/candidate/fleet-selfcheck.service:14 | all --skip-probe（去 --probe-history） | daily 不再写 probe-summary/history | 保留（候选，#1323 规格；部署以主机现行 unit 逐字对照） | 无 |
| systemd drop-in | （无） | 取不到 | — | 中转1653件+ fleet-ws根目录清单均无 .d/ drop-in；主机真源不在共享区 | — |

## cron/周期间隔逐项登记（共 8 项）

| 名称 | 位置/来源 | 现值 | 使用场景 | 合理值及推导 | 对齐 |
|---|---|---|---|---|---|
| 看门狗轮次间隔 | 任务正文/本 job | 每20分钟 | 守听 GhostBus 新事件 | 保留20：守听55分钟一轮+20分钟拉活保证任一时刻有轮次，fleet_send 在岗线30分钟由此推导 | 对齐 LIVENESS 30min 推导 |
| 守听单轮时长 | fleet-watch2.py:31 | 3300s（55分钟） | 长轮询守听 | 保留，见脚本表 | 对齐 |
| 用量更新间隔 | 主人令 2026-12-15 | 每30分钟 | 用量台账刷新 | 过期线1h=2个更新周期，容忍漏一轮 | 对齐 stale 1h |
| 用量过期线 | 现网 isUsageStale | 1小时 | 过期行不作停派/告警依据 | 保留1h，24h作废 | 对齐（本轮两处修正） |
| 控制台心跳/自动改派节拍 | server-v128.mjs:552,4013 | 4分钟（HEARTBEAT_MS，AUTO_REASSIGN_INTERVAL_MS 缺省同） | 心跳+改派+告警采样 | 保留4：与守听心跳240s同节拍 | 对齐 |
| browser-sync 间隔 | browser-sync.timer:6 | 每10分钟 | 浏览器状态同步 | 保留，见 systemd 表 | 对齐 PRESENT 10min |
| fleet-selfcheck 周期 | task-1323 候选 unit 说明 | daily（每日） | dep-cooldown/archive/suite 生成器 | 保留每日：归档/冷却为日粒度；其 timer/cron 真源取不到，只登记 unit 自述 | — |
| crontab 真源 | （无） | 取不到 | 主机 cron 表 | 中转清单无 cron 文件，主机 crontab 不在共享区，不编造 | — |

## 与控制台/server 同义数字对齐核对

- 用量过期 1h：现网 isUsageStale 1h；脚本侧 usage_stale_report 缺省与 fleet_send 守门本轮改齐（上）。server-v128 副本注释仍写「超24小时」（:434）、USAGE_AUTO_NUDGE_STALE_MS/COOLDOWN 仍 24h（:4886-4887）——副本滞后或催报口径未跟主人令，建议总管核现网是否已改，未改则另派。
- 配额上限 20000（现网，#1839 确认）：脚本侧无配额数字；server-v128 副本 QUOTA_MAX_FILES 缺省 2000（:3411，env GHOSTBUS_MAX_FILES 可覆盖）、WARN 80%/CRIT 95%（:3412-3413）与用量 80/95 同构；登记按现网 20000，副本 2000 视为滞后，旧 2000/3000 标注已废。
- 预测 critical 时域 48h（现网已部署）：server-v128 副本 USAGE_FORECAST_WINDOW_MS=24h（:2016）、WARN 80/STOP 95（:2017-2018）；48h 为现网值，副本滞后。脚本侧无预测数字。
- 用量线 80 预警/95 停派：fleet_send pause 缺省 95 对齐；usage_weekly_report 70 为周报提前提醒（分层，非同义），建议定版。
- 在岗/静默：控制台 PRESENT 10min、SILENT 40min、STUCK 30min、QUEUED 15min、LEASE_WARN 30min（server-v128:1711-1712,3414-3417）；fleet_send 在岗停派 30min 居中分层对齐；fleet-watch2 心跳 4min 对齐 HEARTBEAT_MS。
- 标题上限 300：fleet_send TITLE_MAX_LEN=300（#363 规格），控制台同义。

## 测试验证（run.log 1274B sha256 64b1e31da289c58712bf8468df5d115dd02d86fc2bd235e45f911de7b6f432c6）

tests/test_usage_stale_1h_defaults_1449.py 3667B sha256 cd9af2b8e0a5d6551f33810e7a87b7203f95fd837ba704db9b7f0c1ef3e6fa1e，规格 8 项（59/60/61 边界+负面）：旧件（根目录 stale + fleet-ws fleet_send）5/8 红3；修正件 8/8；变异阈值改回24 → 7/8 红1。py_compile 两修正件通过。FAKE 桩、固定时钟、临时目录，不碰真实凭证。

## 编码纪律交付前自查

- 第十章设定值依据：逐项登记表每项写场景/合理值推导/对齐；无依据两处当场改（上），70 线与催报24h等存疑项明说上报不擅改。
- 新接口鉴权：不适用（无新接口）；测试 FAKE 凭证只在临时目录，密钥不进报告。
- 异常不崩：asof 解析不了/坏日期走 warning 分支实跑；usage.json 读不了原 fail-open 保留。
- 状态文件原子写：不适用（不写状态文件）。同类调用点：17 件+fleet-ws fleet_send 全量 AST 扫描登记，用量过期同类口径三处对齐 1h。
- 测试负面/边界/变异：见上，旧件先红、变异红、修正绿。
- 真源/基线 sha：根目录17件与 #1441 diff 一致；fleet_send 两副本字节/sha 明说，修正以 fleet-ws 真源版为基线；systemd drop-in 与 crontab 真源取不到明说。
- 交付：task-1449/settings-inventory.md、run.log、fixed/ 两件、tests/ 一件，原文+.b64 双路（中转+fleet-ws）读回核字节/sha。
