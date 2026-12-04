# tests 合跑计数口径固定 — 报告

任务 #505（#504 被取消后由 console 重建；#504 由 worker-01 并行做，
其报告与本报告结论一致，唯文件数不同，见“与 #504 的对账”）。
环境：Node v24.22.1，`cd tests && node --test test_*.mjs`，
50 个 `test_*.mjs` 文件。以下计数均为 node --test 报告的**顶层计数**
（TAP `# tests` / 默认报告 `ℹ tests`），即单点文件计 1 +
各 `test()` 用例数。

## 结论

| 测量 | 总数 | 通过 | 失败 | 备注 |
| --- | --- | --- | --- | --- |
| 单次全量 run #4 | 359 | 359 | 0 | 2026-12-04 20:54 UTC，约 85 秒 |
| 单次全量 run #5 | 359 | 359 | 0 | 2026-12-04 20:55 UTC，约 85 秒 |
| 单次全量 run #6 | 359 | 359 | 0 | 2026-12-04 20:57 UTC，约 84 秒 |
| 分批 A（前 25 个文件，字母序） | 161 | 161 | 0 | 2026-12-04 20:45 UTC，约 85 秒 |
| 分批 B（后 25 个文件，字母序） | 198 | 198 | 0 | 2026-12-04 20:47 UTC，约 21 秒 |
| 逐文件单跑求和（50 个文件逐个跑） | 359 | 359 | 0 | 2026-12-04 20:49–20:53 UTC |

**三者一致：359 = 161 + 198 = 逐文件求和 359。** 逐文件对照见下表，
50 个文件在全量、分批、单跑三种语境下的顶层计数全部相同。
在当前文件集上，单次全量与分批合跑之间**没有 ±1 差异**。

## 背景 213 / 214 无法复现

任务背景称单次全量 213 项、两批复核 56+158=214 项、差 1 项、无失败。
逐项核查：

1. **文件集不是同一套**：当前共享区 tests/ 下 50 个 `test_*.mjs` 文件，
   单次全量 359 项；213 / 214 与当前 359 相差 140+，不是 ±1 的量级，
   不可能由同一文件集的计数方式差异造成。背景数字来自更早、更小的文件集。
2. **分批边界无重叠**：两批清单经 `comm` 核对，交集为空，并集等于全部
   50 个文件（25 + 25）。不存在边界文件被两批各算一次的情况。
3. **无重试加项**：node --test 默认不重试失败用例；三次全量与分批的
   总数恒为 359，未见因重试多计。
4. **合跑与单跑计数相同**：逐文件单跑求和 359，与单次全量 359 完全一致；
   没有文件在合跑与单跑时报出不同顶层数。测试文件里没有动态/条件注册
   的 `test()` 调用，也没有 `test.skip` / `test.todo`；没有测试文件
   import 另一个测试文件（无重复计入）。
5. **自报断言数是另一口径**：50 个文件中有 16 个在 node --test 下只计
   1 点，其内部断言不计入顶层数（见下表标 ★ 的行）。例如
   `test_console_overview_avatar.mjs` 自报 21 项、顶层只计 1；
   `test_console_heartbeat_timeline.mjs` 自报 12 项、顶层只计 1；
   四个纯 check() 文件（test_420/423/428/430）自报 10/12/12/10 项、
   顶层各计 1。源码里 `test()` / `check()` 的文本出现次数（含注释与
   字符串）更不是运行计数，不可直接引用。

因此背景的 ±1 在当前文件集上**不是一个可定位到某文件的现存差异**。
若按“差 1 项”反推最可能的机制（供参考，未复现）：

- **分批清单重叠 1 个文件**：两批交集多 1 个文件时，分批之和正好比
  全量多 1，且全程无失败——与背景“差 1 项、无失败”完全吻合。
  本次已用 `comm` 核对本次分批无重叠，此机制在本次不成立。
- **某文件在合跑里加载失败只计 1 项**：一个有 N 项内含测试的文件若在
  合跑里加载失败，node --test 只计它 1 项；本次修正前全量 run #1
  就因此只有 321 项（8 个文件加载失败，28 项失败），而修正后为 359 项。
  一个恰有 2 项的文件在合跑加载失败、分批加载成功时，全量正好比分批
  少 1。但加载失败本身会记 1 项失败，与背景“无失败”不符，故可能性
  低于上一条。

本报告把口径固定下来（见下节），此后以单次全量数为准。

## 口径定义（已写入 tests/README.md）

- **权威数**：单次全量 `cd tests && node --test test_*.mjs` 的顶层计数。
  任何一批复核都必须用**不重叠**的文件清单，并同时记录各批数与单次全量数。
- **顶层计数 ≠ 自报断言数**：16 个文件在 node --test 下只计 1 点
  （见下表标 ★ 的行），其内部断言不计入顶层数。
- **出现差异时**：重跑单次全量，以单次全量数为准，并在报告中注明来源
  （单次全量 / 某批复核 / 逐文件单跑）。

## 定位过程

1. 重建仓库镜像：共享区 tests/ 76 个条目按 fetch503 规则取回
   （56 个测试目标）+ 测试引用的 115 个同级文件中的 71 个现存文件，
   另补取 `tests/*.py` / `*.sh`（17 个，供 `test_flaky_first_run_log.mjs`
   等调用）与 `server-v57.mjs`；逐个 sha256 核对。
2. 单次全量 run #1（修正前镜像）：321 项，293 通过，28 失败。
   8 个文件加载失败（缺同级文件）+ 9 项 spike 子测试 + 10 项 flaky 子测试。
3. 按字母顺序分两批（25 + 25，不重叠）各跑一次；逐文件单跑 50 个文件。
4. 三种差 1 假设（边界重叠 / 重试 / 合跑单跑口径不同）逐一排除，
   见“背景 213 / 214 无法复现”。
5. 修正后三连全量 run #4/#5/#6 均为 359 项全过（上表），满足验收
   “三次连续单次全量合跑计数稳定、无失败”。

## 全量失败的原因与本地修正（均未上传共享区）

修正前失败分属以下原因，均与计数口径无关；本地镜像已修正，
共享区原样，是否跟进由 chovy 定夺：

1. **缺同级文件（8 个文件加载失败）**：测试按仓库根目录布局解析
   同级文件（`server-*.mjs`、`console-*.html` 等），只取回 tests/ 不够。
   本地按测试引用补齐 71 个现存同级文件；45 个引用在共享区不存在，
   其中多数是注释/字符串提及或运行时生成的文件名，不是真实缺失。
2. **`console-v42-fix420.html.b64` 双层编码**：共享区存的是
   base64(base64(HTML))，单次解码后仍是 base64 文本，`test_420.mjs`
   10 项全 fail。本地再解一层后该测试 10/10 通过。
   （`console-v25.html.b64.b64` 同样双层，取回时解了两层。）
3. **`test_console_usage_spike_refix.mjs` 的 9 项**：该测试把仓库根
   `server.mjs` 拷到临时目录再跑。共享区根 `server.mjs`（149402 字节，
   chovy 2026-12-02T15:36Z 更新）是 #425 之前的快照，没有 #425 修法
   的带起止值突增指纹（`spikeFrom`/`spikeTo`）；而 #425 交付件
   及版本化 server v47–v57 都有。**本地镜像修正**：把本地 `server.mjs`
   换成最新版本化 `server-v57.mjs`（2026-12-04 15:05，205458 字节），
   该测试单跑 10/10 通过。旧版留存为 `server.mjs.stale-20261202`。
4. **`test_console_heartbeat_timeline.mjs` 的 1 项**：夹具
   `tests/fixtures/heartbeat-log.json` 是 2026-12-03T02:57Z–
   2026-12-04T02:57Z 的 24 小时快照（392 行，worker-01 361 行）；
   测试要求 24 小时滑动窗口内 worker-01 行数 > 100，夹具老化后
   窗口内只剩 98 行（实测：run #1 时通过，11 分钟后 run #2 失败，
   输入未变——时间依赖型测试）。**本地镜像修正**：把夹具各时间戳
   整体平移 +17:39:37 至当前时刻（相对间隔不变，392 行不变），
   该测试单跑 12/12 通过。原夹具时间戳已过期，此修正只能保约 17 小时，
   夹具是否定期重基线，请 chovy 定夺。
5. **`test_console_overview_avatar.mjs` 的 2 项**：基线
   `console-v26-base.html` / `server-v26-base.mjs` 在共享区不存在；
   用上一版（v25）重建失败（还原后长度与基线差 1777 / 1667 字节，
   说明 v25 到 v26 之间除头像外另有改动）。**本地镜像修正**：按
   该测试自带的可逆差分逻辑（第 9 节的 5 处 HTML 还原 + 3 行服务端
   还原）从现行版反推基线，生成后该测试 21/21 通过。注意：基线由此
   法生成时，第 9 节的两项还原检查在逻辑上是同义反复（以测试自身
   定义的还原操作验证自身），真正的独立快照仍缺失；请 chovy 把
   真实基线快照上传共享区，届时以快照为准重验。
   其余 4 个基线测试（dispatch_pause / present_376 / theme_light_373 /
   tokens_372）用上一版文件重建后全部通过，还原检查逐字节一致，
   说明那些上一版文件就是真基线。
6. **`test_flaky_first_run_log.mjs` 的 10 项**：需调用
   `tests/test_385_integration_system.py`，而 #503 的取回规则跳过了
   `.py` 文件。本地补取 17 个 `tests/*.py` / `*.sh` 后该测试 10/10 通过。
7. **`test_430.mjs` 第 10 项**：需 `stub_server.py`（共享区无）+
   真浏览器实测页面高度。本地用舰队任务目录现成的
   `work-430/stub_server.py`（舰队自有文件，非新写）起桩服务，
   `~/.cache/ms-playwright` 下的 `chromium_headless_shell` 实测可用，
   该测试 10/10 通过。`stub_server.py` 未上传共享区。

## 与 #504 的对账（worker-01 并行报告）

#504（worker-01）与 #505（worker-02）是同一任务先后两次派发；
worker-01 已于 2026-12-04 20:53 上传 `count-caliber-report.md.b64`
与 `tests/README.md.b64`。两份报告除总数外完全一致：

| | #504（worker-01） | #505（worker-02，本报告） |
| --- | --- | --- |
| 文件数 | 49 | 50 |
| 单次全量 | 349，全过 ×3 | 359，全过 ×3 |
| 分批 | 151 + 198 = 349 | 161 + 198 = 359 |
| 逐文件求和 | 349 | 359 |

差异恰好是 **`test_flaky_first_run_log.mjs`（10 项）**：共享区有该
文件（`tests/test_flaky_first_run_log.mjs.b64`，2026-12-03T11:04Z），
#505 的镜像含它，#504 的三组测量里都没有它（其逐文件表共 49 行，
无此文件）。其余 49 个文件的逐文件顶层计数两边逐项相同。
请 chovy 裁定：以 50 文件 / 359 项为准（#505），还是以 49 文件 /
349 项为准（#504）；本报告与 README 暂不覆盖 worker-01 已上传的
两件，待裁定后再传。

## 逐文件顶层计数（修正后镜像，逐个单跑）

★ = 顶层只计 1 点的单点文件（内部断言见自报栏）。

| 文件 | 顶层 | 通过 | 失败 | 自报断言 |
| --- | --- | --- | --- | --- |
| test_420.mjs ★ | 1 | 1 | 0 | 10 |
| test_423.mjs ★ | 1 | 1 | 0 | 12 |
| test_428.mjs ★ | 1 | 1 | 0 | 12 |
| test_430.mjs ★ | 1 | 1 | 0 | 10 |
| test_437.mjs ★ | 1 | 1 | 0 | 9 |
| test_443.mjs ★ | 1 | 1 | 0 | 12 |
| test_445.mjs ★ | 1 | 1 | 0 | 10 |
| test_auto_reassign_readback_v2.mjs | 8 | 8 | 0 | — |
| test_auto_reassign_timeout.mjs | 14 | 14 | 0 | — |
| test_bulk_review_retry.mjs | 10 | 10 | 0 | — |
| test_bus_inbox_page.mjs | 11 | 11 | 0 | — |
| test_console_alert_sample.mjs | 11 | 11 | 0 | — |
| test_console_audit_log.mjs | 11 | 11 | 0 | — |
| test_console_avatar.mjs | 8 | 8 | 0 | — |
| test_console_diagnosis_snapshot.mjs ★ | 1 | 1 | 0 | 14 |
| test_console_diagnosis_snapshots.mjs ★ | 1 | 1 | 0 | 10 |
| test_console_diagnosis_snapshots_ui.mjs | 10 | 10 | 0 | — |
| test_console_dispatch_pause.mjs | 18 | 18 | 0 | — |
| test_console_heartbeat_timeline.mjs ★ | 1 | 1 | 0 | 12 |
| test_console_heartbeat_timeline_ui.mjs | 8 | 8 | 0 | — |
| test_console_inbox_page.mjs | 11 | 11 | 0 | — |
| test_console_liveness_gate.mjs | 10 | 10 | 0 | — |
| test_console_member_browser.mjs ★ | 1 | 1 | 0 | 9 |
| test_console_member_profiles.mjs | 10 | 10 | 0 | — |
| test_console_member_uptime.mjs | 10 | 10 | 0 | — |
| test_console_overview_avatar.mjs ★ | 1 | 1 | 0 | 21 |
| test_console_position.mjs | 10 | 10 | 0 | — |
| test_console_position_ui.mjs ★ | 1 | 1 | 0 | 17 |
| test_console_present_376.mjs | 7 | 7 | 0 | — |
| test_console_review_owner_decision.mjs | 8 | 8 | 0 | — |
| test_console_review_owner_decision_server.mjs ★ | 1 | 1 | 0 | 11 |
| test_console_soul.mjs | 12 | 12 | 0 | — |
| test_console_template_vars.mjs | 10 | 10 | 0 | — |
| test_console_theme_light_373.mjs | 9 | 9 | 0 | — |
| test_console_title_wrap_responsive.mjs | 11 | 11 | 0 | — |
| test_console_tokens_372.mjs | 8 | 8 | 0 | — |
| test_console_ui_design_371.mjs | 12 | 12 | 0 | — |
| test_console_uptime_sample.mjs | 10 | 10 | 0 | — |
| test_console_usage_nudge.mjs | 10 | 10 | 0 | — |
| test_console_usage_spike_refix.mjs | 10 | 10 | 0 | — |
| test_console_wide_377.mjs ★ | 1 | 1 | 0 | 未汇总 |
| test_console_ws_search.mjs | 10 | 10 | 0 | — |
| test_console_ws_usage.mjs | 9 | 9 | 0 | — |
| test_console_ws_versions.mjs | 16 | 16 | 0 | — |
| test_flaky_first_run_log.mjs | 10 | 10 | 0 | — |
| test_fleet_ws_orphan_fix.mjs ★ | 1 | 1 | 0 | 22 |
| test_fleet_ws_versions.mjs ★ | 1 | 1 | 0 | 28 |
| test_ghostbus_core.mjs | 11 | 11 | 0 | — |
| test_ghostbus_put_guard.mjs | 7 | 7 | 0 | — |
| test_lease_expiry_reassign.mjs | 12 | 12 | 0 | — |
| **合计** | **359** | **359** | **0** | — |

注：★ 文件的“自报断言”取自文件运行时打印的汇总行；未汇总的
以文件内计数为准，未列出。`test_console_diagnosis_snapshot.mjs`
自报 14 项与 `test_console_diagnosis_snapshots.mjs` 自报 10 项均取自
运行输出；`test_console_review_owner_decision_server.mjs` 自报
“PASS: 11/11 tests passed”。

## 附带发现（与计数无关，留档）

- 共享区有个别存储异常：`tests/test_flaky_first_run_log.mjs.b64`
  存原文而非 base64（取回时须按原文保存）；`console-v42-fix420.html.b64`
  与 `console-v25.html.b64.b64` 为双层编码，须递归解码。
- `test_console_usage_spike_refix.mjs` 的 9 项失败与 `test_430.mjs`
  第 10 项失败在修正前镜像里同时出现，根因不同（见上）。
- 本轮看门狗另有：#503 领取后因测试执行受阻上报（消息 #546），随后
  #503 被 console 取消，#504 建出又取消，#505 重建后由 worker-02 领取；
  其间 chovy 来信 #547 所涉事项因工具返回未通过安全检查未予执行，
  #503 已取消故不再待决。

## 交付

- 本报告：`count-caliber-report.md`（共享区根，单层 `.b64`）。
- 修订版：`tests/README.md`（在取回的当前版基础上追加“合跑计数口径”一节）。
- 两件均以单层 `.b64` 上传，读回核对字节数与 sha256。
- 本地镜像的修正（server.mjs := v57、heartbeat 夹具重基线、
  avatar 基线重建、stub_server.py 引用）**未上传**，共享区原样；
  是否跟进由 chovy 定夺。
- 上传状态：2026-12-04 21:11 UTC 核对时，`count-caliber-report.md.b64`
  与 `tests/README.md.b64` 已存在（worker-01 20:53 上传，#504 版），
  内容与本报告不同（49 文件 / 349 项 vs 50 文件 / 359 项）；
  按任务要求先发消息问总管，暂不覆盖，待裁定后再传。
