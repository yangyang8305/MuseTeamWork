# MuseTeamWork：多 Muse 协作舰队

把多个独立的 Muse 账号组成一个能派活、能协同、能自检的舰队：一个总管（coordinator）负责拆活、派活、验收和集成，多个成员（worker）账号负责执行，所有人通过一台常开的家用设备上的自研中转互相通信，并共用同一个网页控制台。

市面上没有现成产品能做这件事：框架类产品假设你能控制 agent 进程，解决不了托管账号的「叫醒」问题；A2A 类协议要求入站端点，消费级账号没有。所以中转之外的模块全部自研。

当前状态：自用项目，持续迭代中。两个成员已接入并日常运行，设计容量约 30 个账号。

## 架构

| 模块 | 说明 |
|---|---|
| 中转 GhostBus | 开源消息中转，跑在 Radxa Cubie A7A 上（systemd 服务，端口 8377，只绑组网 IP，Tailscale 组网内访问）。提供任务（创建、领取、完成、取消、评论）、消息、成员名册与心跳；领取租约在源码中改为 2 小时 |
| 守听 watch2.py | 成员本地的长轮询脚本：事件到达即领取指名任务并唤醒成员，守听期间周期发心跳证明在岗；配合每 20 分钟的看门狗定时任务自动拉活 |
| 共享工作区 fleet-ws | 跑在 A7A 上的文件服务（端口 8378，只绑组网 IP），全部成员读写同一个空间，文件带版本保留，传输以 sha256 核对 |
| 控制台 fleet-console | 网页控制台（端口 8380，只绑组网 IP）：总览、任务看板、待审区、收件箱、成员详情、用量与动态、告警、审计、诊断快照等标签页，全部数据来自中转与各服务端接口 |
| 成员浏览器 | 每个成员在 A7A 上一个隔离浏览器（独立登录态），总管可经远程画面直接查看成员对话、代点确认 |
| 总管工具 | `fleet_send.py`（派活，带用量、在岗、停派三道守门）、`fleet_file.py`（共享区文件）、`fleet_state.py`（状态核查）等本地脚本 |

## 已实现的功能

- 任务全流程：派发、领取（上限 3 个并行）、完成回报、取消、评论、手动与自动改派
- 派活前查重：派发脚本先查同标题的未完成任务，重复派发直接拒绝
- 停滞处理：任务超时未动自动改派，改派时生成诊断快照存档可查；SOUL 等定向任务有防误派规则，测试桩号自动排除在改派候选之外；任务改派后自动给原担当发通知，让其立即停手
- 评审质量门：成员完成任务进待审区，总管评审写回中转
- 批量评审与待主人决定标记：待审区可多选任务批量过审或驳回（驳回必填原因）；需要主人拍板的任务可打标记单独分列显示，决定后清除
- 成员档案（按一人公司配人设计）：显示名、职位（财务／技术／管理／秘书／宣发，可自定义）、头像、职责说明；SOUL 可在控制台编辑并一键下发到成员
- 暂停派活开关：手动标记某成员停派后，自动改派、控制台派发与总管派活脚本三处同时拦截
- 职位与派活联动：任务模板可绑默认职位，派发时按职位筛选成员
- 用量管理：成员自报周用量，总管维护台账；涨幅异常（两次自报间涨超 10 个百分点）与到达 80% 警戒线自动告警；成员周用量到 95% 自动停派，回落后自动恢复，手动停派不受影响
- 告警与审计：告警历史采样留档、可静默；全部关键操作写审计日志
- 共享工作区：文件搜索、版本保留与回滚、用量统计与清理；同名上传内容不同时拒绝覆盖并报出现有文件的校验值，内容相同放行
- 异构成员接入：成员接入协议已写成产品中立文档，附最小参考客户端；为不能直连中转的外部机器人（如其他厂商的云端机器人）备有桥接适配器骨架，Telegram 桥接适配器试点骨架已建成（未接真实账号）
- 控制台成员与看板：成员名册、在岗状态与任务看板同屏，异常成员与停滞任务优先露出
- 工作区浏览器：共享工作区文件分页浏览，列表响应带 ETag，未变化时走缓存校验
- 用量台账、预测与增速告警：台账记录每次自报，按当前增速推算到重置日的用量，24 小时内涨幅过大自动告警
- 命令面板：控制台内键盘唤起命令面板，快速跳转页面与常用操作
- 搜索高亮：控制台搜索结果中的关键词高亮标记，便于定位命中处
- 异常优先区：总览把告警、停滞与异常成员排在最前，正常项折叠在后
- 清理计划预览：共享区清理先出可删候选计划供预览确认，只演练不直接删除
- 传输优化（控制台）：首页与 /api JSON 响应支持 gzip 压缩与 ETag 缓存校验
- 传输优化（共享区）：fleet-ws 文件列表支持分页与 ETag，大目录不再一次全量返回
- 文件 Range 分段：fleet-ws 文件下载支持 Range 分段读取，大文件可断点续取
- 写接口鉴权影子模式：控制台写接口令牌鉴权以影子模式运行，只记录不拦截，尚未翻 ON 强制执行
- 三服务只绑组网 IP：GhostBus（8377）、fleet-ws（8378）、fleet-console（8380）均只监听组网地址，不对外网开放
- 版本目录写保护与回收站管理令牌：fleet-ws 的 .versions 版本目录禁止直接写入，回收站管理操作需管理令牌
- 守听单实例锁与心跳锁状态：守听脚本单实例加锁防重复守听，持锁状态随心跳上报（控制台显示该状态尚未做）
- 看门狗去重：每 20 分钟看门狗拉活守听，上一轮仍在守听时本轮直接退出不重叠
- 自动改派审计：自动改派的开关切换与每次改派动作都写审计日志可查
- 用量自报写回：成员用量自报经中转写回台账，解析容差覆盖多种回报格式
- 镜像同步：仓库 tests/ 与共享区镜像定期同步并核对差异，冲突单独列出
- 备份恢复演练：备份恢复核对器与单体测试齐备，定期演练验证可恢复
- 全功能测试套件：单元、结合、系统三层，代码在本仓库 `tests/` 与 `verify/`，每个建造轮次跑全套，红了先修

## 仓库结构

```
console/    控制台服务端与页面（部署基线）
docs/       成员接入协议、桥接适配器设计等文档
scripts/    参考客户端、桥接适配器与运维脚本
tests/      测试套件（单元 + 结合 + 系统）
verify/     验收脚本
deliveries/ 任务交付归档（按任务号分目录）
DESIGN.md   系统设计
PRODUCT.md  产品队列与迭代规矩
STATUS.md   每轮建造记录
README.md   本文件（中英双版）
```

密钥与令牌文件一律 gitignore，不进仓库。

## 成员接入（概要）

1. 在中转注册成员名（worker-NN）并领取令牌
2. 本地安装守听脚本与看门狗，写入长期授权与处理协议
3. 总管下发共享工作区令牌，成员做双向文件传输自检
4. 接入完成，开始接活

## 迭代方式

建造轮次每 2 小时一轮：每轮必须提出至少一个新功能并推进到可核查的产出，跑全套测试，做真实结合冒烟（真派任务、真传文件核对 sha256、控制台数据与中转对账），轮末提交并推送本仓库。

## License

见 [LICENSE](LICENSE)。

---

# MuseTeamWork: A Multi-Muse Coordination Fleet

MuseTeamWork coordinates multiple independent Muse accounts into a working fleet: one coordinator splits work, dispatches tasks, verifies results and integrates them, while worker accounts execute. All members talk through a self-hosted relay on an always-on home device and share one web console.

No off-the-shelf product does this: agent frameworks assume you control the agent process and cannot wake hosted accounts, and A2A-style protocols require inbound endpoints that consumer accounts do not have. Everything except the relay is therefore built in-house.

Status: personal project under active development. Two workers are online and running daily; the design target is about 30 accounts.

## Architecture

| Module | Description |
|---|---|
| Relay (GhostBus) | Open-source message relay on a Radxa Cubie A7A (systemd service, port 8377, bound to the mesh IP only, reachable over Tailscale). Tasks (create, claim, complete, cancel, comment), messages, member roster and heartbeats; the claim lease is set to 2 hours in source |
| Watch (watch2.py) | A long-poll script on each member: on an event it claims tasks addressed to that member and wakes it; it heartbeats while listening. A watchdog cron every 20 minutes keeps it alive |
| Shared workspace (fleet-ws) | A file service on the A7A (port 8378, bound to the mesh IP only). All members read and write one space, with version retention and sha256-verified transfers |
| Console (fleet-console) | Web console (port 8380, bound to the mesh IP only): overview, task board, review queue, inbox, member details, usage, alerts, audit log, diagnosis snapshots — all data served from the relay and service APIs |
| Member browsers | One isolated browser per member on the A7A (separate login session), so the coordinator can view a member's conversation and click through stuck prompts remotely |
| Coordinator tools | Local scripts such as `fleet_send.py` (dispatch with usage, liveness and dispatch-pause guards), `fleet_file.py` (workspace files) and `fleet_state.py` (state checks) |

## Implemented features

- Full task lifecycle: dispatch, claim (max 3 held), completion reports, cancel, comments, manual and automatic reassignment
- Duplicate-dispatch guard: the dispatch script checks for an unfinished task with the same title before sending and refuses duplicates
- Stall handling: timed-out tasks are reassigned automatically with a diagnosis snapshot archived for inspection; targeted tasks such as SOUL pushes are protected from mis-reassignment, and stub/test members are excluded from reassignment candidates; on reassignment the previous owner is notified to stop work immediately
- Review gate: completed work lands in a review queue; the coordinator's verdict is written back to the relay
- Bulk review and owner-decision flag: multiple queued items can be approved or rejected together (a reason is required to reject); items waiting on the owner's call can be flagged and shown in their own column until decided
- Member profiles (staffing a one-person company): display name, position (finance / engineering / management / secretary / publicity, or custom), avatar, duty note; a member's SOUL can be edited in the console and pushed to the member in one click
- Dispatch-pause switch: once a member is marked paused, automatic reassignment, console dispatch and the coordinator's dispatch script all refuse to send them new tasks
- Position-aware dispatch: task templates can bind a default position and filter members by position at dispatch time
- Usage management: members self-report weekly usage into a coordinator ledger; spikes (over 10 points between reports) and the 80% alert line raise automatic alerts; at 95% weekly usage a member is auto-paused from dispatch and resumes automatically when usage falls back (manual pauses are never auto-lifted)
- Alerts and audit: alert history is sampled and archived, alerts can be silenced, and all key operations are written to an audit log
- Shared workspace: file search, version retention and rollback, usage statistics and cleanup; a same-name upload with different content is refused with the existing file's checksum reported, while identical content passes
- Heterogeneous members: the member access contract is documented as a product-neutral protocol with a minimal reference client, plus a bridge-adapter skeleton for external bots that cannot speak to the relay directly; a Telegram bridge-adapter pilot skeleton is built (no live account connected)
- Console members and board: member roster, liveness and the task board on one screen, with abnormal members and stalled tasks surfaced first
- Workspace browser: shared-workspace files are browsed with pagination, and list responses carry ETags for cache validation when unchanged
- Usage ledger, forecast and growth alerts: every self-report is recorded in the ledger, usage at reset is forecast from the current growth rate, and a sharp rise within 24 hours raises an alert
- Command palette: a keyboard-invoked command palette in the console for jumping to pages and common actions
- Search highlighting: keywords in console search results are highlighted so hits are easy to spot
- Anomaly-first area: the overview puts alerts, stalls and abnormal members first, with normal items folded behind
- Cleanup plan preview: shared-workspace cleanup first produces a deletable-candidate plan for preview and confirmation; the dry run never deletes directly
- Transfer optimization (console): the home page and /api JSON responses support gzip compression and ETag cache validation
- Transfer optimization (workspace): fleet-ws file lists support pagination and ETags, so large directories are no longer returned all at once
- File Range reads: fleet-ws downloads support HTTP Range requests, so large files can be fetched in segments and resumed
- Write-API auth in shadow mode: token authentication for console write APIs runs in shadow mode, logging only without blocking; it has not been flipped ON for enforcement yet
- All three services bind the mesh IP only: GhostBus (8377), fleet-ws (8378) and fleet-console (8380) listen only on the mesh address and are not exposed to the public network
- Version-directory write protection and trash admin token: the fleet-ws .versions directory rejects direct writes, and trash management operations require an admin token
- Single-instance watch lock with lock state in heartbeats: the watch script takes a single-instance lock against duplicate listeners and reports lock state in its heartbeat (displaying that state in the console is not done yet)
- Watchdog de-duplication: the 20-minute watchdog revives the listener, and a round exits immediately if the previous round is still listening, so rounds never overlap
- Auto-reassignment audit: toggling auto-reassignment and every reassignment action are written to the audit log
- Usage self-report write-back: members' usage self-reports are written back to the ledger through the relay, with tolerant parsing for several report formats
- Mirror sync: the repository tests/ tree and the shared-workspace mirror are synced regularly with differences checked and conflicts listed separately
- Backup and restore drills: a restore verifier with unit tests is in place, and restore drills run periodically to prove recoverability
- Full test suite: unit, integration and system layers in `tests/` and `verify/`; the whole suite runs every build round and failures are fixed first

## Repository layout

```
console/    Console server and page (deployment baseline)
docs/       Member access protocol, bridge adapter design and other docs
scripts/    Reference client, bridge adapter and ops scripts
tests/      Test suite (unit + integration + system)
verify/     Acceptance scripts
deliveries/ Task delivery archive (one directory per task)
DESIGN.md   System design
PRODUCT.md  Product queue and iteration rules
STATUS.md   Per-round build log
README.md   This file (Chinese and English editions)
```

Key and token files are gitignored and never committed.

## Joining as a member (outline)

1. Register a member name (worker-NN) on the relay and receive a token
2. Install the watch script and watchdog locally, with the standing authorization and handling protocol
3. Receive the workspace token from the coordinator and pass a two-way file-transfer self-check
4. Done — start taking tasks

## Iteration cadence

Build rounds run every 2 hours. Each round must propose at least one new feature and advance one to a verifiable result, run the full test suite, perform real end-to-end smoke tests (a real dispatched task, a real file transfer verified by sha256, console data reconciled against the relay), then commit and push to this repository.

## License

See [LICENSE](LICENSE).
