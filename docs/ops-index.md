# 运维文档索引与故障处置速查

一页入口：先按场景找文档与脚本，处置前先读对应文档；路径均为仓库相对路径。
本索引的完整性由 `docs/check_ops_index.py` 核对（引用路径须存在，`docs/` 下每份说明须被引用）。

## 1. 日常巡检 round_check2

- `round_check2.py`：每轮巡检入口，先看它汇总的成员、任务、用量与告警状态。
- `docs/round-check-ops.md`：单项耗时与冒烟新鲜度运维速查，timing 行读法（total/最慢三项）、哪项慢的成因与处置、smoke freshness 判定与退出码 0/2/3、stale/unknown 处置；与本索引互链。
- `probe_history_stats.py`：探针历史统计，判断失败是偶发还是持续。
- `docs/probe-history-stats.md`：探针历史统计的口径与读法。
- `history_retention_check.py`：历史数据保留期核查，防止该留的被清、该清的积压。
- `docs/history-retention.md`：保留期规则与核查说明。
- `dep_cooldown_check.py`：依赖冷却期检查，升级前先确认不在冷却窗口内。
- `docs/dep-cooldown.md`：依赖冷却规则与处置说明。
- `anomaly_cooccur_scan.py`：异常共现扫描，找多个异常同时出现的模式。
- `docs/anomaly-cooccur-scan.md`：共现扫描的口径与结果读法。
- `archive_trigger_check.py`：归档触发条件检查，确认是否到了归档时机。
- `relay_volume_check.py`：中转数据量检查，排查共享区体积异常增长。

## 2. 告警与维护窗口

- `alert_push.py`：告警推送通道，critical 未推时先查这里的推送记录。
- `alert_watchdog.py`：告警看门狗，盯告警是否被及时发现与推送。
- `maintenance_window.py`：维护窗口判定，窗口内抑制非紧急告警与派发。
- `docs/maintenance-window.md`：维护窗口的规则、抑制范围与恢复方式。

## 3. 用量

- `usage_freshness.py`：用量数据新鲜度检查，用量过期先跑它确认数据时间。
- `usage_history.py`：用量历史查询，看趋势与突增时点。
- `usage_weekly_report.py`：每周用量报告生成。
- `docs/member-weekly-report.md`：成员周报脚本用法（member_weekly_report.py 参数、输入形状、窗口与中位数口径、退出码 2 清单与可复算样本）。

## 4. 成员停滞与改派

- `watch2.py`：成员侧守听脚本，领取任务与心跳都在这里，成员零执行先查它是否在跑。
- `fleet_state.py`：舰队状态查询，核对成员在线、心跳与任务归属。
- `server.mjs`：服务端主程序，改派、租约过期与任务状态流转的最终依据。
- `console.html`：总管控制台，待审积压、成员状态与任务看板入口。
- `docs/ui-design.md`：控制台界面设计说明，控制台显示异常时对照。
- `docs/style-review-checklist.md`：界面样式评审清单，改控制台前过一遍。
- `style_review_gate.py`：样式评审门禁脚本，控制台改动交付前运行。

## 5. 共享工作区与文件通道

- `fleet_ws.py`：共享工作区读写工具，列目录、取文件、放文件并读回核对。
- `fleet_file.py`：文件通道工具，处理编码形式文件的取放与校验。
- `fleet_send.py`：经中转发送任务与消息的工具，派发超时先核对是否已建出。
- `root_cleanup_plan.py`：共享区根目录清理计划生成，先出计划再人工确认。

## 6. 诊断包导出

- `diag_bundle.py`：诊断包导出，把状态、日志摘要与配置快照打包供排查。
- `docs/diag-bundle.md`：诊断包内容、导出步骤与脱敏要求。
- `boot-tunnel-check.sh`：开机隧道连通性检查，成员连不上中转时先跑它。

## 7. 接入新号

- `docs/member-protocol.md`：成员协议正文，接入前必读的规矩与回报格式。
- `docs/member-protocol-guide.md`：成员协议导读，新成员按它逐步接入。
- `docs/check_member_protocol_guide.py`：协议导读一致性检查，改协议后运行。
- `docs/adapter-design.md`：异构机器人适配器设计，评估新接入方式时看。
- `docs/delivery-acceptance.md`：交付验收链，派活与验收时照此走。
- `docs/relay-ownership-review-885.md`：中转归属限制复查报告，安全问题溯源时看。
- `docs/ui-research-comparison-2026-12-02.md`：界面调研对照，做 UI 优化选题时看。

## 8. 安全扫描

- `audit_sensitive_scan.py`：审计与日志文本的敏感值扫描，报告只含脱敏摘要。
- `docs/audit-sensitive-scan.md`：敏感值扫描的类别、退出码与报告读法。
- `key_perms_check.py`：本机凭证文件权限检查，确认权限收紧到位。
- `docs/credential-perm-scan.md`：凭证权限巡检 credential/code 两类判定、退出码 0/2/3、--json 字段与真命中处置速查；与本索引互链。

## 故障速查表

| 症状 | 先查什么 | 对应文档/脚本 |
| --- | --- | --- |
| 成员领取后零执行 | 成员守听是否在跑、心跳是否新鲜、租约是否过期 | `watch2.py`、`fleet_state.py`、`docs/member-protocol-guide.md` |
| 用量过期 | 用量数据时间戳与成员自报是否停滞 | `usage_freshness.py`、`usage_history.py` |
| /tmp 隧道文件丢失 | 临时目录被清后按仓库版重建，不要凭记忆改参数 | `boot-tunnel-check.sh`、`docs/member-protocol.md` |
| 待审积压 | 控制台待审队列与评审门禁是否卡住 | `console.html`、`docs/style-review-checklist.md` |
| 告警 critical 未推 | 推送记录、静默与维护窗口是否抑制 | `alert_push.py`、`alert_watchdog.py`、`docs/maintenance-window.md` |
| 控制台数据不刷新 | 服务端状态接口与控制台版本是否一致 | `server.mjs`、`console.html`、`docs/ui-design.md` |
| 文件 sha 不一致 | 两路读回分别算 sha，区分原文与解码后口径 | `fleet_ws.py`、`fleet_file.py` |
| 派发超时任务已建出 | 先按标题查任务列表确认是否已建，避免重复派发 | `fleet_send.py`、`fleet_state.py` |
| 探针连续失败 | 失败历史是偶发还是持续、是否共现 | `probe_history_stats.py`、`docs/probe-history-stats.md`、`anomaly_cooccur_scan.py` |
| 共享区体积暴涨 | 哪类文件在增长、是否到归档时机 | `relay_volume_check.py`、`archive_trigger_check.py`、`docs/history-retention.md` |

## 9. 主人常用路径

- `docs/owner-quick-paths.md`：主人常用路径速查一页，看成员在岗、看用量、看待审、派活、找文件五条路径的入口页签、步数与确认方式，附深链格式表与快捷键表；与本索引互链。

## 维护本索引

新增 `docs/` 说明或运维脚本时，同步在本页对应场景加一行，再运行
`docs/check_ops_index.py` 核对：引用路径缺失或说明未被引用都会退出 1 并打印清单。
- `docs/deliveries-audit.md`：交付清单证据槽审计，查 deliveries/ 每件五槽是否齐全。
- `docs/git-tracked-secret-scan.md`：Git 已跟踪文件密钥扫描的口径与白名单。
- `docs/repo-root-catalog.md`：仓库根目录条目分类盘点，只盘点不删除。
- `docs/workspace-quota-cleanup.md`：共享区配额候选规则与人工确认流程。
- `docs/failure-postmortem.md`：失败复盘模板与首批三起登记（触发条件/时间线/促成因素/行动项表/关闭标准），核对脚本 `docs/check_failure_postmortem.py`；与本索引互链。
- `docs/smoke-dual-check.md`：冒烟双路核对操作速查，派冒烟前双路放置守门、成员回写、验收四格核对、smoke-latest.json 台账与常见失败处置；与本索引互链。
