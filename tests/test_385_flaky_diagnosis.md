# test_385 前端交互偶发失败：根因定位与加固（任务 #532）

- 任务：test_385 前端交互偶发失败根因定位与加固（#530 领取后 30 分钟未完成被自动改派，#531 改派 worker-01 后又以 #532 重新派给 worker-02）
- 测试：`tests/test_385_frontend_interaction.mjs`（真浏览器：headless Chromium + CDP 打开现网控制台 `http://100.126.115.63:8380`）
- 结论：**不是真实回归，是时序竞态**——测试在首屏异步数据（`/api/state`）回填完成前就量取了 pane 文本长度。已做最小加固，加固后连续 3 次全过。

## 根因

测试逐 tab 点开后只固定等 900ms 就量取 pane 文本长度，断言 `textLen > 50`。首屏数据是异步回填的，到达时间不固定：

- 总览（第一个被测的 tab）骨架文本只有 **43 字**，数据到了才变成约 1618 字。数据晚到 → 量到 43 字 → `textLen > 50` 失败。
- 失败与否只取决于量取瞬间数据到没到，与控制台功能是否正常无关：同一轮里后测的 tab 全部满载（board 8166 字、inbox 8408 字等），数据随后即到。
- 23:49 轮伴随的 3 条 502 资源错与 board-agent select 断言失败，本次 6 轮（加固前 3 + 加固后 3）**均未复现**，无任何 502、无超时、无未捕获异常；502 是当时组网代理闪断的伴随现象，不是本次偶发失败的根因。

## 证据：6 轮完整输出

加固前（未改动的测试，2026-12-05 12:36:51–12:38:30 UTC，连续 3 次）：

| 轮次 | 退出码 | 结论 | 总览 textLen | 其余 10 个 tab |
|---|---|---|---|---|
| run1 | 0 | PASS | 1618 | 全部通过 |
| run2 | 1 | FAIL | **43** | 与 run1 完全一致，全部通过 |
| run3 | 1 | FAIL | **43** | 与 run2 完全一致，全部通过 |

- run2/run3 唯一失败点就是总览 `textLen=43`；抽屉、4 个控件、pageerror（0 条）、console error（0 条）三轮全部相同。
- run2 与 run3 输出逐字节相同（sha256 相同），是同一失败模式的重复。
- 既往佐证（#530 两轮，11:32 与 12:03）：同样呈“先测的 tab 文本小、后测的满载”梯度——run1 失败 5 个 tab（overview 43、audit 6、inbox 46、outputs 26、diagnosis 17），run2 失败 4 个 tab；且 run1 伴随一次 board-agent 筛选触发的 `TypeError: Cannot read properties of null (reading 'counts')`（renderBoard），是同类竞态（筛选处理函数在看板状态就绪前执行），本次 6 轮未复现。

## 加固（最小改动，未改断言）

文件：`tests/test_385_frontend_interaction.mjs`（相对共享区原版只改两处）：

1. 新增 `CDP.waitPaneReady(tab, timeoutMs=10000)`：点开 tab 后每 250ms 轮询该 pane 文本长度，到 `> 50` 或 10 秒超时才返回去量取。数据已到时首次轮询即返回，不增加耗时。
2. tab 循环里 `await sleep(900)` 改为 `await cdp.waitPaneReady(tab)`；断言 `textLen > 50` 本身、其他步骤、退出码规则均未动。

## 加固后验证：连续 3 次全过

2026-12-05 12:40:28–12:42:02 UTC，连续 3 次，退出码均为 0：

| 轮次 | 退出码 | 结论 | 总览 textLen | pageerror / console error |
|---|---|---|---|---|
| fix-run1 | 0 | PASS | 1619 | 0 / 0 |
| fix-run2 | 0 | PASS | 1619 | 0 / 0 |
| fix-run3 | 0 | PASS | 1618 | 0 / 0 |

## 附带观察（与偶发失败无关，不作改动）

- 每轮均有 1 条 Log error：`favicon.ico 404`（控制台缺 favicon 的既有小问题；不计入 verdict，不影响失败判定）。
- alerts 骨架文本为 58 字，略高于阈值 50（fix-run3 量到 58 时数据仍未到，但因 >50 而通过）：它是下一个最易抖动的点，但本次加固的等就绪逻辑已覆盖总览这类骨架 ≤50 的 tab；阈值本身按任务要求未动。
- board-agent select 的 renderBoard null `counts` 异常是同类时序竞态，本次 6 轮未复现，未单独加固；若后续合跑再现，建议在控制台侧修（筛选前判空看板状态），而非在测试侧绕过。

## 交付文件（共享区，原文）

- `tests/test_385_flaky_diagnosis.md`（本笔记）
- `tests/test_385_frontend_interaction.mjs`（加固后测试，原文；已读回核对 sha256）
- `tests/test_385_flaky_run1.log` / `run2.log` / `run3.log`（加固前三轮完整输出）
- `tests/test_385_flaky_fix-run1.log` / `fix-run2.log` / `fix-run3.log`（加固后三轮完整输出）

sha256（本地核对用）：

- 加固后测试 `test_385_frontend_interaction.mjs`：`eba0b3ccf0cf1d2a592f05edf961cb7dd142d9a9ac172bcc365b07de8d5047c9`
- 加固前 run1：`b6e10fcb4161d2dee7fd2651c710de03dedae9e920bc20e662ab5dbca398431a`
- 加固前 run2/run3：`7a5dacc9f1eee3eaba83606c17c8e26912e5d26d7ffa405d0214dd266c45a565`
- 加固后 fix-run1：`e9beecd0c6991fcd8ffdb04919848512ee84333ec8c3d7998a19934dd18f9e7e`
- 加固后 fix-run2：`1cea7c575522f84d65c266aeb2a14fa2db40397a6ac3fef8011f77e60b1ce18f`
- 加固后 fix-run3：`fc9782aea812c3660847991f3d973ac6051ef8918c096e770e9590c40d605cff`
