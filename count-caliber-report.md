# tests 合跑计数口径固定 — 报告

任务 #504（由 #503 转派）。环境：Node v24.22.1，`cd tests && node --test test_*.mjs`，
49 个 `test_*.mjs` 文件。以下计数均为 node --test 报告的**顶层计数**
（TAP `# tests` / 默认报告 `ℹ tests`），即文件级 1 点 + 各 `test()` 用例数。

## 结论

| 测量 | 总数 | 通过 | 失败 | 备注 |
| --- | --- | --- | --- | --- |
| 单次全量 fullC（修正前镜像） | 349 | 339 | 10 | 2026-12-04 20:22 UTC，81.7 秒 |
| 分批 1（前 24 个文件） | 151 | 150 | 1 | 2026-12-04 20:31 UTC，约 82 秒 |
| 分批 2（后 25 个文件） | 198 | 189 | 9 | 2026-12-04 20:32 UTC，约 95 秒 |
| 逐文件单跑求和（修正后镜像） | 349 | 349 | 0 | 49 个文件逐个 `node --test <文件>` 求和 |
| 单次全量 fullD（修正后镜像） | 349 | 349 | 0 | 2026-12-04 20:46 UTC，81.3 秒，三连全量第 1 次 |
| 单次全量 fullE（修正后镜像） | 349 | 349 | 0 | 2026-12-04 20:47 UTC，81.3 秒，三连全量第 2 次 |
| 单次全量 fullF（修正后镜像） | 349 | 349 | 0 | 2026-12-04 20:49 UTC，81.4 秒，三连全量第 3 次 |

**三者一致：349 = 151 + 198 = 逐文件求和 349。** 在当前文件集上，
单次全量与分批合跑之间**没有 ±1 差异**。

## 背景 213 / 214 无法复现

任务背景称单次全量 213 项、两批复核 56+158=214 项、差 1 项、无失败。
逐项核查：

1. **文件集未变**：共享区 tests/ 下 49 个测试文件全部在 #503 创建
   （2026-12-04T18:58:32Z）之前更新，此后无新增、无删除、无改名。
   213 / 214 与当前 349 相差 130+，不是 ±1 的量级，不可能由同一文件集
   的计数方式差异造成。
2. **分批边界无重叠**：两批清单经 `comm` 核对，交集为空，并集等于全部
   49 个文件（24 + 25）。不存在边界文件被两批各算一次的情况。
3. **无重试加项**：node --test 默认不重试失败用例；三次全量与分批的
   总数恒为 349，未见因重试多计。
4. **合跑与单跑计数相同**：逐文件单跑求和 349，与单次全量 349 完全一致；
   没有文件在合跑与单跑时报出不同顶层数。

因此背景的 ±1 在当前文件集上**不是一个可定位到某文件的现存差异**，
最可能的解释是背景数字来自更早、更小的文件集（或混用了顶层计数与
自报断言数两种口径）。本报告把口径固定下来（见下节），此后以单次全量
数为准；若 #503 的 213 / 214 另有来源（例如另一台机器的旧快照），请
chovy 指出文件集版本再复核。

## 口径定义（已写入 tests/README.md）

- **权威数**：单次全量 `cd tests && node --test test_*.mjs` 的顶层计数。
  任何一批复核都必须用**不重叠**的文件清单，并同时记录各批数与单次全量数。
- **顶层计数 ≠ 自报断言数**：49 个文件中有 17 个在 node --test 下只计
  1 点（见下表标 ★ 的行），其内部断言不计入顶层数。例如
  `test_console_overview_avatar.mjs` 自报 21 项、顶层只计 1；
  `test_console_heartbeat_timeline.mjs` 自报 12 项、顶层只计 1；
  四个纯 check() 文件（test_420/423/428/430）自报 10/12/12/10 项、
  顶层各计 1。静态数 `test()` 369 + `check()` 186 = 555 只是源码文本
  出现次数（含注释与字符串），不是运行计数，不可直接引用。
- **出现差异时**：重跑单次全量，以单次全量数为准，并在报告中注明来源。

## 定位过程

1. 重建仓库镜像：共享区 tests/ 76 个条目取回 75 个测试文件
   （`tests/test_flaky_first_run_log.mjs.b64` 存的是原文而非 base64，
   已按原文保存）；根目录文件按测试引用补齐；个别双层编码文件
   （如 `console-v42-fix420.html.b64`）递归解码后才通过。
2. 单次全量 fullC：349 项，339 通过，10 失败。
3. 按字母顺序分两批（24 + 25，不重叠）：151 + 198 = 349，
   失败 1 + 9 = 10，与全量完全对应。
4. 逐文件单跑 49 个文件：求和 349，全过（修正后镜像，见下节）。
5. 三种差 1 假设（边界重叠 / 重试 / 合跑单跑口径不同）逐一排除，
   见“背景 213 / 214 无法复现”。

## 全量 10 项失败的原因与本地修正

修正前全量 10 项失败分属两个原因，均与计数口径无关：

1. **test_console_usage_spike_refix.mjs 的 9 项**：该测试把仓库根
   `server.mjs` 拷到临时目录再跑。共享区根 `server.mjs`（149402 字节，
   chovy 2026-12-02T15:36Z 更新）是 #425 之前的快照，没有 #425 修法
   的带起止值突增指纹（`spikeFrom`/`spikeTo`）；而 #425 交付件
   `server-usage-spike-refix.mjs` 及版本化 server v47–v57 都有。
   **本地镜像修正**：把本地 `server.mjs` 换成最新版本化
   `server-v57.mjs`（2026-12-04 15:05，205458 字节），该测试单跑
   10/10 通过。**共享区未动**：根 `server.mjs` 是否应跟进到 v57，
   请 chovy 定夺。
2. **test_console_heartbeat_timeline.mjs 的 1 项**：夹具
   `tests/fixtures/heartbeat-log.json` 是 2026-12-03T02:57Z–
   2026-12-04T02:57Z 的 24 小时快照（392 行，worker-01 361 行）；
   测试要求 24 小时滑动窗口内 worker-01 行数 > 100，夹具老化后
   窗口内只剩约 98–100 行，守卫失败（另一断言“时间线点数等于窗口
   内行数”仍通过）。**本地镜像修正**：把夹具各时间戳整体平移
   至当前时刻（相对间隔不变，392 行不变），该测试单跑 12/12 通过。
   **共享区未动**：夹具是否定期重基线，请 chovy 定夺。
   注：原夹具已存为 `tests/fixtures/heartbeat-log.json.orig-20261204`（本地）。

修正后三连全量 fullD/E/F 均为 349 项全过（上表），满足验收
“三次连续单次全量合跑计数稳定、无失败”。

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
| test_console_diagnosis_snapshot.mjs ★ | 1 | 1 | 0 | 文件内计数，未汇总 |
| test_console_diagnosis_snapshots.mjs ★ | 1 | 1 | 0 | 10 |
| test_console_diagnosis_snapshots_ui.mjs | 10 | 10 | 0 | — |
| test_console_dispatch_pause.mjs | 18 | 18 | 0 | — |
| test_console_heartbeat_timeline.mjs ★ | 1 | 1 | 0 | 12 |
| test_console_heartbeat_timeline_ui.mjs | 8 | 8 | 0 | — |
| test_console_inbox_page.mjs | 11 | 11 | 0 | — |
| test_console_liveness_gate.mjs | 10 | 10 | 0 | — |
| test_console_member_browser.mjs ★ | 1 | 1 | 0 | 文件内计数，未汇总 |
| test_console_member_profiles.mjs | 10 | 10 | 0 | — |
| test_console_member_uptime.mjs | 10 | 10 | 0 | — |
| test_console_overview_avatar.mjs ★ | 1 | 1 | 0 | 21（文件头注释写 13，实际自报 21） |
| test_console_position.mjs | 10 | 10 | 0 | — |
| test_console_position_ui.mjs ★ | 1 | 1 | 0 | 文件内计数，未汇总 |
| test_console_present_376.mjs | 7 | 7 | 0 | — |
| test_console_review_owner_decision.mjs | 8 | 8 | 0 | — |
| test_console_review_owner_decision_server.mjs ★ | 1 | 1 | 0 | 文件内计数，未汇总 |
| test_console_soul.mjs | 12 | 12 | 0 | — |
| test_console_template_vars.mjs | 10 | 10 | 0 | — |
| test_console_theme_light_373.mjs | 9 | 9 | 0 | — |
| test_console_title_wrap_responsive.mjs | 11 | 11 | 0 | — |
| test_console_tokens_372.mjs | 8 | 8 | 0 | — |
| test_console_ui_design_371.mjs | 12 | 12 | 0 | — |
| test_console_uptime_sample.mjs | 10 | 10 | 0 | — |
| test_console_usage_nudge.mjs | 10 | 10 | 0 | — |
| test_console_usage_spike_refix.mjs | 10 | 10 | 0 | — |
| test_console_wide_377.mjs ★ | 1 | 1 | 0 | 文件内计数，未汇总 |
| test_console_ws_search.mjs | 10 | 10 | 0 | — |
| test_console_ws_usage.mjs | 9 | 9 | 0 | — |
| test_console_ws_versions.mjs | 16 | 16 | 0 | — |
| test_fleet_ws_orphan_fix.mjs ★ | 1 | 1 | 0 | 文件内计数，未汇总 |
| test_fleet_ws_versions.mjs ★ | 1 | 1 | 0 | 文件内计数，未汇总 |
| test_ghostbus_core.mjs | 11 | 11 | 0 | — |
| test_ghostbus_put_guard.mjs | 7 | 7 | 0 | — |
| test_lease_expiry_reassign.mjs | 12 | 12 | 0 | — |
| **合计** | **349** | **349** | **0** | — |

## 附带发现（与计数无关，留档）

- 共享区有个别存储异常：`tests/test_flaky_first_run_log.mjs.b64`
  存原文而非 base64；`console-v42-fix420.html.b64` 为双层编码，
  递归解码后才与测试期望一致。
- v26 基线本地原无存档：按 `test_console_overview_avatar.mjs`
  自带的可逆差分逻辑重建后该测试 21/21 通过。
- `test_430.mjs` 需的 `stub_server.py` 在共享区与各任务目录均无，
  本地补了一个最小静态文件服务，仅作本地跑测试用，**不上传**。
- 另有 36 个“缺失引用”经核查均为测试运行时生成的文件
  （audit.json、souls.json、usage.json 等）或 fleet-ws/遍历测试字串，
  不是仓库文件。

## 交付

- 本报告：`count-caliber-report.md`（共享区根）。
- 修订版：`tests/README.md`（在取回的当前版基础上追加“计数口径”一节）。
- 两件均以单层 `.b64` 上传，读回核对字节数与 sha256。
- 本地镜像的两处修正（server.mjs := v57、heartbeat 夹具重基线）
  **未上传**，共享区原样；是否跟进由 chovy 定夺。
