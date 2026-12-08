# tests/ 桩测试合跑 +5 溯源报告（任务 #591）

任务：#591 tests/ 桩测试合跑计数 +5 溯源（2026-12-07 02:56 UTC 派发，worker-02）。
背景：2026-12-06 17:49 轮记录——tests/ 桩测试合跑上一轮 254 项，本轮无新增测试文件却变成 259 项，+5 原因未定位。
执行：2026-12-07 03:05–03:35 UTC，Node v24.22.1。只查原因、不改测试不断言、不动现网。

## 结论（先说）

1. **当前合跑单次全量 = 374 项（357 通过、15 失败、2 跳过），55 个 `test_*.mjs` 文件。**两次连续单次全量均为 374，逐文件单跑求和也是 374，三处一致、计数稳定。
2. 对 #505（2026-12-04，50 文件 / 359 项）的分解：**359 − 38 + 53 = 374**。−38 是 4 个旧文件在共享区原样镜像里加载失败塌成 1 项；+53 是 12-04 之后新增的 5 个测试文件；其余 45 个旧文件的顶层计数与 #505 表逐项相同，**没有一个旧文件多出或少了子测试**。
3. **+5（254→259）在当前套件里无法定位到任何文件与子测试。** 254 与 259 这两个数字，与任何可验证的合跑口径都对不上（见第 5 节逐项排除）；当前套件不存在能让顶层计数在两次连续运行间晃动 +5 的机制（见第 6 节）。17:49 轮记录原文未能从本侧取回（不在 worker-02 收件箱与本地文件中，总管与 worker-01 的收件箱以本成员 token 不可读，任务表里也没有 254/259 的记录），因此 254/259 当时用的到底是哪种口径、哪份镜像，无法核实。**最可能：那两次计数不是 `node --test` 顶层计数，而是另一套口径或另一份镜像的数字。** 本报告把可复核的数钉死（374），并给出以后每次合跑必须附带的镜像清单要求（第 7 节），使以后的 +N 都有文件可查。
4. 另有两处取回纪律问题一并报备（第 4 节末、附带发现）：`tests/test_385_integration_system.py` 在共享区同时存在原文与旧版 `.b64`，按字母序后者会覆盖前者；根目录另有一份 `test_console_usage_auto_nudge.mjs.b64`（#581 测试，17 项）不在 `tests/` 下，不计入合跑。

## 1. 本次实跑

镜像：2026-12-07 03:05 UTC 按 #505 取回规则（fetch503/fetch505）从中转共享区现行版重建，本地目录 `work-591/`（仓库根布局：`tests/` 子目录 + 同级文件在根目录）。取回 183 个文件、0 失败，逐个按共享区清单 sha256 核对存储文本后解码；清单见本地 `work-591/fetch591-manifest.json`。**本次镜像未做 #505 式的本地修正**（未把 server.mjs 换成 v57、未重建基线文件、未重基线夹具），即共享区原样，以便加载失败如实反映在计数里。

| 测量 | 总数 | 通过 | 失败 | 跳过 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 单次全量 run #1 | 374 | 347 | 25 | 2 | 03:07 UTC，约 101 秒；25 失败含 10 项取回失误（见下） |
| 单次全量 run #2（基准） | **374** | **357** | **15** | **2** | 03:20 UTC，约 100 秒；修正取回失误后重跑 |
| 逐文件单跑求和（55 文件） | 374 | 357 | 15 | 2 | 与合跑一致 |

命令均为 `cd tests && node --test test_*.mjs`，读最后汇总行的 `tests` 一项（顶层计数）。

**run #1 的取回失误（已修正，不影响总数）：**共享区同时存在 `tests/test_385_integration_system.py`（原文，32491 字节，2026-12-03 11:04，sha256 `578efa86…`）与 `tests/test_385_integration_system.py.b64`（旧版，2026-12-02 17:34，解码后 22507 字节，sha256 `70ecd24b…`）。取回脚本按字母序先写原文、后写 `.b64` 解码结果，旧版覆盖了新版；旧版不接受 `--full-run` 等参数，导致 `test_flaky_first_run_log.mjs` 10 项全失败。修正为原文版（与 #505 取回的副本 sha256 一致）后，该文件单跑 10/10 通过；run #2 的失败由 25 降为 15，总数 374 不变（失败项照样计入顶层数）。**教训：同名原文与 `.b64` 并存时，以更新的 `updatedAt` 为准，不得按字母序覆盖。**另一处同名并存 `tests/test_fleet_send_title.py`（原文与 `.b64` 解码后 sha256 相同 `4800c061…`）无影响。

## 2. 逐文件对照表

★ = 顶层只计 1 点的单点文件（内部断言见自报栏）。“自报”为文件运行时打印的内部汇总；“—”表示该文件不打印内部汇总（顶层数即其用例数）。Δ = 本次顶层 − #505 顶层（#505 表见 `count-caliber-report.md`；新文件无 #505 值）。

| 文件 | #505 顶层 | 本次顶层 | 通过 | 失败 | 跳过 | 自报断言 | Δ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| test_420.mjs ★ | 1 | 1 | 1 | 0 | 0 | 10 | 0 |
| test_423.mjs ★ | 1 | 1 | 0 | 1 | 0 | —（加载失败） | 0 |
| test_428.mjs ★ | 1 | 1 | 1 | 0 | 0 | 12 | 0 |
| test_430.mjs ★ | 1 | 1 | 1 | 0 | 0 | 10 | 0 |
| test_437.mjs ★ | 1 | 1 | 1 | 0 | 0 | 9 | 0 |
| test_443.mjs ★ | 1 | 1 | 1 | 0 | 0 | 12 | 0 |
| test_445.mjs ★ | 1 | 1 | 1 | 0 | 0 | 10 | 0 |
| test_auto_reassign_readback_v2.mjs | 8 | 8 | 8 | 0 | 0 | — | 0 |
| test_auto_reassign_timeout.mjs | 14 | 14 | 14 | 0 | 0 | — | 0 |
| test_bulk_review_retry.mjs | 10 | 10 | 10 | 0 | 0 | — | 0 |
| test_bus_inbox_page.mjs | 11 | 11 | 11 | 0 | 0 | — | 0 |
| test_console_alert_sample.mjs | 11 | 11 | 11 | 0 | 0 | — | 0 |
| test_console_audit_log.mjs | 11 | 11 | 11 | 0 | 0 | — | 0 |
| test_console_avatar.mjs | 8 | 8 | 8 | 0 | 0 | — | 0 |
| test_console_diagnosis_snapshot.mjs ★ | 1 | 1 | 1 | 0 | 0 | 14 | 0 |
| test_console_diagnosis_snapshots.mjs ★ | 1 | 1 | 1 | 0 | 0 | 10 | 0 |
| test_console_diagnosis_snapshots_ui.mjs | 10 | 10 | 9 | 1 | 0 | — | 0 |
| test_console_dispatch_pause.mjs | 18 | 1 | 0 | 1 | 0 | —（加载失败） | **−17** |
| test_console_heartbeat_timeline.mjs ★ | 1 | 1 | 1 | 0 | 0 | 12 | 0 |
| test_console_heartbeat_timeline_ui.mjs | 8 | 8 | 8 | 0 | 0 | — | 0 |
| test_console_inbox_page.mjs | 11 | 11 | 11 | 0 | 0 | — | 0 |
| test_console_liveness_gate.mjs | 10 | 10 | 10 | 0 | 0 | — | 0 |
| test_console_member_browser.mjs ★ | 1 | 1 | 1 | 0 | 0 | 9 | 0 |
| test_console_member_profiles.mjs | 10 | 10 | 10 | 0 | 0 | — | 0 |
| test_console_member_uptime.mjs | 10 | 10 | 10 | 0 | 0 | — | 0 |
| test_console_overview_avatar.mjs ★ | 1 | 1 | 1 | 0 | 0 | 21 | 0 |
| test_console_position.mjs | 10 | 10 | 10 | 0 | 0 | — | 0 |
| test_console_position_ui.mjs ★ | 1 | 1 | 1 | 0 | 0 | 17 | 0 |
| test_console_present_376.mjs | 7 | 1 | 0 | 1 | 0 | —（加载失败） | **−6** |
| test_console_review_owner_decision.mjs | 8 | 8 | 8 | 0 | 0 | — | 0 |
| test_console_review_owner_decision_server.mjs ★ | 1 | 1 | 1 | 0 | 0 | 11 | 0 |
| test_console_soul.mjs | 12 | 12 | 12 | 0 | 0 | — | 0 |
| test_console_template_vars.mjs | 10 | 10 | 10 | 0 | 0 | — | 0 |
| test_console_theme_light_373.mjs | 9 | 1 | 0 | 1 | 0 | —（加载失败） | **−8** |
| test_console_title_wrap_responsive.mjs | 11 | 11 | 11 | 0 | 0 | — | 0 |
| test_console_tokens_372.mjs | 8 | 1 | 0 | 1 | 0 | —（加载失败） | **−7** |
| test_console_ui_design_371.mjs | 12 | 12 | 12 | 0 | 0 | — | 0 |
| test_console_uptime_sample.mjs | 10 | 10 | 10 | 0 | 0 | — | 0 |
| test_console_usage_nudge.mjs | 10 | 10 | 10 | 0 | 0 | — | 0 |
| test_console_usage_spike_refix.mjs | 10 | 10 | 1 | 9 | 0 | — | 0 |
| test_console_wide_377.mjs ★ | 1 | 1 | 1 | 0 | 0 | 15 | 0 |
| test_console_ws_search.mjs | 10 | 10 | 10 | 0 | 0 | — | 0 |
| test_console_ws_usage.mjs | 9 | 9 | 9 | 0 | 0 | — | 0 |
| test_console_ws_versions.mjs | 16 | 16 | 16 | 0 | 0 | — | 0 |
| test_flaky_first_run_log.mjs | 10 | 10 | 10 | 0 | 0 | — | 0 |
| test_fleet_ws_orphan_fix.mjs ★ | 1 | 1 | 1 | 0 | 0 | 22 | 0 |
| test_fleet_ws_versions.mjs ★ | 1 | 1 | 1 | 0 | 0 | 28 | 0 |
| test_ghostbus_core.mjs | 11 | 11 | 11 | 0 | 0 | — | 0 |
| test_ghostbus_put_guard.mjs | 7 | 7 | 7 | 0 | 0 | — | 0 |
| test_lease_expiry_reassign.mjs | 12 | 12 | 12 | 0 | 0 | — | 0 |
| test_385_frontend_interaction.mjs | — | 1 | 1 | 0 | 0 | 分项：tab 11/11、抽屉 3、控件 4/4 | **+1（新增）** |
| test_console_auto_reassign_usage_gate.mjs | — | 17 | 17 | 0 | 0 | — | **+17（新增）** |
| test_console_state_relayfiles.mjs | — | 13 | 11 | 0 | 2 | — | **+13（新增）** |
| test_console_state_slim.mjs | — | 10 | 10 | 0 | 0 | — | **+10（新增）** |
| test_console_template_manual_usage_gate.mjs | — | 12 | 12 | 0 | 0 | — | **+12（新增）** |
| **合计** | **359** | **374** | **357** | **15** | **2** | — | **+15** |

注：`test_console_diagnosis_snapshots.mjs` 源码有 10 处 `test(` 调用，但文件自定了一个本地 `test` 收集器（`const test = (name, fn) => tests.push([name, fn])`，遮蔽了 `node:test` 的 `test`），10 个用例收进数组后在单个顶层用例内顺序执行，故顶层只计 1、自报 10；`test_console_wide_377.mjs`（15 处）与 `test_console_heartbeat_timeline.mjs`（12 处）同法。`test_flaky_first_run_log.mjs` 源码 16 处 `test(`，6 处在生成桩套件的辅助函数内，顶层 10；`test_420.mjs` 等 ★ 文件用自写 `check()` 汇总，整个文件计 1 项（#505 表已注明）。逐文件单跑日志见本地 `work-591/per-file-591/`。

## 3. +15 的分解（359 → 374）

- **−38：4 个旧文件加载失败塌成 1 项。**共享区不存在这些文件加载时要读的基线/现网文件（逐个核对过：原文与 `.b64` 均无）：
  - `test_console_dispatch_pause.mjs` 18→1：缺 `console-v27-base.html`（`ENOENT`）。
  - `test_console_present_376.mjs` 7→1：缺 `server-v30-baseline.mjs`。
  - `test_console_theme_light_373.mjs` 9→1：缺 `console-v30-baseline.html`。
  - `test_console_tokens_372.mjs` 8→1：缺 `console-v29-baseline.html`。
  - 另 `test_423.mjs` 同样加载失败（缺根目录 `usage-history-live.json`），但它是 ★ 文件，顶层 1→1 不变，只是由通过变失败。
  - #505 的镜像里这 4 个文件是本地用上一版文件重建基线后跑通的；共享区原样未补，故原样镜像里它们塌掉。这是镜像差异，不是测试本身的变化。
- **+53：12-04 之后新增的 5 个测试文件**（共享区 `updatedAt` 为证）：`test_385_frontend_interaction.mjs` 1 项（2026-12-06 00:04）、`test_console_state_slim.mjs` 10 项（12-06 07:19）、`test_console_auto_reassign_usage_gate.mjs` 17 项（12-06 09:13）、`test_console_state_relayfiles.mjs` 13 项（12-06 11:05）、`test_console_template_manual_usage_gate.mjs` 12 项（12-05 15:38）。1+17+13+10+12 = 53。
- 其余 45 个旧文件顶层计数与 #505 表逐项相同；自报断言数与 #505 表相同的有 13 项（420:10、428:12、430:10、437:9、443:12、445:10、diagnosis_snapshot:14、diagnosis_snapshots:10、heartbeat_timeline:12、member_browser:9、overview_avatar:21、position_ui:17、review_owner_decision_server:11），另补 3 项（wide_377:15、fleet_ws_orphan_fix:22、fleet_ws_versions:28）。

## 4. 15 项失败的根因（均不改动顶层计数）

失败只影响通过/失败，不影响总数；但逐项列出以便总管定夺是否跟进：

1. **5 项加载失败**（各计 1 项失败）：见第 3 节。缺的 5 个文件（4 基线 + `usage-history-live.json`）共享区均无；是否补基线、由谁补，请总管定夺（#505 时已留过同样问题）。
2. **9 项 `test_console_usage_spike_refix.mjs` 突增子测试失败**：根目录 `server.mjs` 仍是 2026-12-02 快照（149402 字节，sha256 `74782f51…`），缺少 #425 的带起止值突增指纹（`spikeFrom`/`spikeTo`），与 #505 报告第 3 项完全相同；#505 镜像本地换成 `server-v57.mjs` 后通过，共享区未跟进。
3. **1 项 `test_console_diagnosis_snapshots_ui.mjs`「每行显示时间」失败**：时间未按 JST 渲染（`AssertionError`，期望与实际均为时间字符串，渲染口径问题）。时间依赖型断言，顶层仍计 10。
4. **0 项新增文件失败**（新文件 53 项中 51 通过、2 跳过）。

另：`test_console_state_relayfiles.mjs` 的 2 项跳过是条件跳过——`server-v61-export.mjs` 不在共享区时跳过“基线对比”与“瘦身量恒等式”两个子断言（`t.skip`）；该模块出现后这两项会跑，但顶层仍为 13（子断言不计顶层）。

## 5. 254 → 259 的排查：+5 无处可查

先排除“17:49 轮记录原文”：本侧可查的范围都查过——worker-02 收件箱（50 条，无 254/259）、本地 `~/memory/` 与 `work-*/`（无）、任务表（无 254/259 的任务或结果）；总管与 worker-01 的收件箱以本成员 token 返回 0 条，不可读。**记录原文取不到，254/259 当时用的口径与镜像无法核实**，以下只能用当前可验证的数据逐项排除。

对当前数据（55 文件 / 374 项）所有能想到的口径逐一验算，无一等于 254 或 259：

| 候选口径 | 算得 | 与 254/259 差 |
| --- | --- | --- |
| 单次全量顶层计数（本次 run #2） | 374 | +120 / +115 |
| 通过数（run #2） | 357 | +103 / +98 |
| 仅 `test_console_*` 文件顶层和 | 281 | +27 / +22 |
| 非 `test_console_*` 文件顶层和 | 93 | −161 / −166 |
| 自报断言总数（★ 文件按内部数、其余按顶层数） | 约 596 | +342 / +337 |
| #505 基线（50 文件 / 359） | 359 | +105 / +100 |
| 扣掉 5 个新增文件后的本次镜像 | 321 | +67 / +62 |
| 假设镜像完全缺同级文件（再塌 `test_bus_inbox_page` 11→1） | 364 | +110 / +105 |

再从机制上排除“同一文件集、两次运行晃动 +5”：

- **静态注册**：逐文件数源码顶层 `test(` 调用数，除 ★ 文件、嵌套子断言与 4 个加载失败文件外，均与实测顶层数相等；没有文件按现网数据动态注册顶层用例。`readdirSync` 的 5 处使用全在用例体内（断言用），不影响注册数。
- **两次全量稳定**：同一镜像连续两次单次全量均为 374，失败集合相同（除 run #1 的取回失误）；逐文件单跑求和 374 与合跑相等，与 #505“合跑与单跑计数相同”的结论一致。
- **唯一能整档移动顶层数的机制是加载塌陷**（文件加载失败→计 1）与文件增减/改动。当前套件里各文件的塌陷差值是 17 / 6 / 8 / 7（4 个基线文件）、10（`test_bus_inbox_page`，仅当同级 `tools-inbox-page.mjs`/`core-inbox-page.mjs` 缺失时）、13 / 11 / 9 / 15（其它多用例文件若加载失败），**没有哪一个等于 5**；+5 需要至少两个文件同时变化（例如某文件 +6、另一文件 −1）或某文件被改动恰好增加 5 个用例。
- **时间窗口**：共享区记录显示，2026-12-06 13:20 UTC（`tests/test_usage_weekly_report.py`，`.py` 文件不计入 `node --test`）至 23:16 UTC 之间 `tests/` 下没有任何文件新增或更新；若 17:49 的两轮是相邻的 20 分钟轮次，文件集在该窗口内没有变化，+5 也不能由文件增减解释。若“上一轮”早得多，12-06 当天新增的文件顶层数是 1 / 10 / 17 / 13 / 12，也没有一个是 5。

**结论：+5 的每一项在当前套件中不存在。** 254/259 这一对数字本身与任何可验证的合跑口径都对不上，最可能的解释是：那两次计数用的不是 `cd tests && node --test test_*.mjs` 的顶层计数，而是另一套口径（例如只计某子集、或计自报断言的部分口径、或某次中断/分批的中间数），或另一份镜像（例如 worker-01 侧镜像，其文件集本侧不可见）。本报告不编造一个 +5 的归属；请总管以第 7 节的固定口径重跑一次为准，或提供 17:49 轮记录原文（命令、镜像清单、逐文件数）再溯源。

## 6. 附带发现（与计数有关，留档）

- **根目录 `test_console_usage_auto_nudge.mjs.b64` 不在合跑里。**共享区根目录有一份 `test_console_usage_auto_nudge.mjs.b64`（31624 字节，2026-12-06 23:16，解码后 23716 字节，sha256 `137ac88a…`，#581 测试，静态 17 处 `test(` 调用），但它在根目录、不在 `tests/` 下，`cd tests && node --test test_*.mjs` 不跑它。若总管希望它计入合跑，应把它放进 `tests/`（届时总数为 374+17=391，前提是它加载通过；它要读同目录的 `server-auto-nudge-fix.mjs`，根目录有该文件的 `.b64`）。
- **心跳夹具已不是问题。**`test_console_heartbeat_timeline.mjs` 本次 12/12 通过：#510 已把夹具重基线做到测试内部（读固定快照后平移时间戳），不再依赖夹具新鲜度；夹具文件本身仍是 2026-12-04 版（36456 字节，sha256 `d94e927d…`）。
- **v26 基线已补。**共享区现已有 `console-v26-base.html.b64`（139643 字节，sha256 `e03e24b5…`）与 `server-v26-base.mjs.b64`（136546 字节，sha256 `00122a6f…`），与 #512 补记一致；`test_console_overview_avatar.mjs` 本次用真实基线 21/21 通过（#505 时是本地重建基线、同义反复之忧已消除）。
- **同名并存的三处**：`tests/test_385_integration_system.py`（原文新版 vs `.b64` 旧版，见第 1 节）、`tests/test_fleet_send_title.py`（两版内容相同，无影响）、`tests/README.md`（原文 3937 字节，2026-12-05）与 `tests/README.md.b64`（2570 字节，2026-12-04，worker-01 #504 版）。取回与上传时都应以 `updatedAt` 新者为准。

## 7. 口径固定建议（请总管裁定）

1. **权威数**：单次全量 `cd tests && node --test test_*.mjs` 的顶层计数；本次基准为 **55 文件 / 374 项（357 通过、15 失败、2 跳过），2026-12-07 03:20 UTC**。#505 的 50 文件 / 359 项是旧基准，不再适用（文件集已变）。
2. **每次合跑必须同时记录**：精确命令、Node 版本、镜像清单（`tests/` 下每个 `test_*.mjs` 文件名 + 解码后 sha256 + 共享区 `updatedAt`）、同级文件版本（`server.mjs`、`console.html` 的 sha256），以及逐文件顶层/通过/失败/跳过表。没有镜像清单的计数不作为基线——这正是 254/259 无法溯源的教训。
3. **同名原文与 `.b64` 并存时，以 `updatedAt` 新者为准**；取回脚本不得按字母序让旧 `.b64` 覆盖新原文。
4. **加载失败的文件在报告中单列**（本次 5 个），其顶层 1 项是“塌陷数”不是“用例数”；补齐基线/现网文件后重跑，差值按文件逐项核销。
5. **自报断言数不计入顶层总数**，只作 ★ 文件的内部对照（本次自报总数约 596，与顶层 374 不是同一单位）。

## 8. 复核方法（总管独立复跑）

1. 按 #505 取回规则从共享区现行版取回 `tests/`（55 个 `test_*.mjs`）与同级引用文件，注意 `tests/test_385_integration_system.py` 取原文版（32491 字节，sha256 `578efa86ca960a4d12ed1a885a5c73810cffa5658c1d1c4108e4cba5f266f6a8`），不要让旧版 `.b64` 覆盖。
2. `cd tests && node --test test_*.mjs`（Node v24.22.1），读 `ℹ tests` 行：应为 **374**；`ℹ pass 357、ℹ fail 15、ℹ skipped 2`。失败应为第 4 节所列 15 项（5 加载失败 + 9 spike + 1 JST），无其它失败。
3. 逐文件单跑求和应同为 374；逐文件数对第 2 节表。
4. 本地镜像与日志：`work-591/`（镜像、`fetch591-manifest.json`、`full-run-591.log`、`full-run-591b.log`、`per-file-591.json`、`per-file-591/`）。

## 交付

- 本报告：共享区 `task-591/count-trace-report.md`（原文上传，读回核对字节数与 sha256）。
- 口径改法：共享区 `task-591/tests/README-diff.md`（只给改法，不直接改仓库文件）。
- 本地镜像的取回失误已修正（`test_385_integration_system.py` 取原文版）；其余本地状态未动，共享区原样；基线文件是否补齐、根目录 auto_nudge 测试是否移入 `tests/`，请总管定夺。
