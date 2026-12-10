# 任务 #824：用量预测（按当前增速推算到重置日）

## 改了什么

- **服务端 `server.mjs`**（基线 v101，`server-v101.mjs.b64` 核对：350963 字节，sha256 `e9605d19…`）：
  新增纯函数 `computeUsageForecast(usage, nowMs)`（导出供测试）与
  `GET /api/usage/forecast` 端点。口径与 #814 用量增速一致：同一成员
  `usage.json` 的 `history` 里，以最新记录点为锚，取 24 小时窗口内最早
  一点与最新点算增速（`week_pct` 涨点/小时，时间取 `recorded_at`，缺失
  时回落到 `asof`）；再从成员当前 `week_pct` 出发，线性推算到该成员
  重置时间（`members[].reset`）时的 `week_pct`。
  阈值取 `usage.json` 的 `alert_at_pct`（缺省 80）与 `pause_at_pct`
  （缺省 95），与用量告警/停派线同一口径；返回字段名按缺省线 80%/95%
  命名。预测值封顶 100、保留 1 位小数，增速保留 2 位小数。只读
  `usage.json`，不改其他接口与告警逻辑；不部署。
- **界面 `console.html`**（基线 v99，`console-v99.html.b64` 核对：231711 字节，sha256 `1fef72a6…`）：
  用量页台账下方加一行预测显示（`#usage-forecast`），不另开标签页，
  复用现有用量页布局；每成员一段「当前 · 增速 · 重置时预测 · 是否触
  80%/95% 线」，不可预测时显示原因；接口未就绪（404）时行内显示未就绪，
  不抛错。`loadUsageForecast()` 在切到用量页与每轮 `refresh()` 时调用，
  与 `loadUsageSpike()` 并列。

## 接口：GET /api/usage/forecast

```json
{
  "generatedAt": "2026-12-10T04:00:00.000Z",
  "warnPct": 80, "stopPct": 95,
  "members": [
    {
      "member": "worker-02", "current": 66, "ratePerHour": 1,
      "reset": "2026-12-11T04:00:00.000Z", "forecast": 90,
      "hoursToReset": 24, "willHit80": true, "willHit95": false,
      "status": "ok", "note": "按当前增速，重置前将触 80% 线"
    }
  ]
}
```

每成员 `status` 与含义：

| status | 含义 | forecast | willHit80/95 |
| --- | --- | --- | --- |
| `ok` | 增速为正，已推算 | 预测值 | 按预测值判定 |
| `no-growth` | 增速为零或负，不预测触线 | 当前值平推 | 均为 false |
| `insufficient-history` | 24 小时内历史不足两点（含两点时间相同） | null | 均为 false |
| `reset-passed` | 重置时间已过 | null | 均为 false |
| `no-reset` | 无 reset 或无法解析 | null | 均为 false |
| `no-data` | 当前 `week_pct` 缺失 | null | 均为 false |

## 测试

`tests/test_console_usage_forecast_824.mjs`，共 9 项（8 项单测直接
import 导出的 `computeUsageForecast` 断言，1 项端到端起真实服务发
真实 HTTP 请求断言 `GET /api/usage/forecast`）：

1. 增速为正推算正确（16 小时涨 16 点，66% + 24 点 = 90%，触 80% 不触 95%）
2. 增速为零不误报（持平 60%，预测值取当前值，不触线）
3. 增速为负不误报（70% 跌到 60%，预测值取当前值，不触线）
4. 重置时间已过不预测（即使增速为正，forecast 为 null）
5. 历史不足两点不预测（窗口内只有一点，forecast 为 null）
6. 80%/95% 线判断正确（增速 2 点/小时，重置时封顶 100%，两线都触）
7. 24 小时窗口外旧点不参与（30 小时前 10% 不计，只用 10 小时内两点算增速 1 点/小时）
8. 无重置时间不预测（成员无 reset 字段，forecast 为 null）
9. 端到端 `GET /api/usage/forecast` 返回预测（与第 1 项同一组数）

### 总管复跑命令（在 task-824/ 目录下）

```sh
# 改后版：9 项全过
node --test tests/test_console_usage_forecast_824.mjs
# v101 基线：9 项全失败（缺 computeUsageForecast 导出、缺 /api/usage/forecast 接口）
SERVER_FILE=./server-v101.mjs node --test tests/test_console_usage_forecast_824.mjs
```

`SERVER_FILE` 也可指向任意被测服务端文件路径；缺省为
`tests/` 上一级的 `server.mjs`。注意：服务端 import 同目录的
`server-usage-nudge-writeback.mjs`（v101 同目录配套模块，本次未改动，
一并附在 task-824/，沿 #788 同款做法），测试每次拷服务端时一并拷它；
复跑时该文件须与被测 `server.mjs` 在同一目录。

### 实测结果（2026-12-10）

- 改后版：**9 项全过**（pass 9，fail 0）。
- v101 基线：**9 项全失败**（pass 0，fail 9；满足“至少 3 项失败”）。
- `node --check server.mjs` 通过；`console.html` 内联脚本抽出后
  `node --check` 通过；`node --check server-usage-nudge-writeback.mjs` 通过。

## diff 摘要（与基线比，只动预测相关处）

- `server.mjs`：**+80 行 / −0 行**，纯新增：`computeUsageForecast` 与
  相关常量（`readUsage()` 后）、`GET /api/usage/forecast` 路由
  （`/api/usage/history` 后）、导出 1 行。无任何既有行改动。
- `console.html`：**+33 行 / −3 行**：`renderUsage()` 台账下方加
  `#usage-forecast` 容器 1 行；新增 `usageForecastText` /
  `usageForecastLine()` / `loadUsageForecast()` 共 30 行；
  切用量页与 `refresh()` 各加一次 `loadUsageForecast()` 调用。
  无样式改动，无新标签页。

## 用量页高度自测（1600×900）

- 办法：本地桩服务（改后 server.mjs + console.html，桩 usage.json
  含 2 成员及 4 个历史点）+ 无头 Chromium（`console_height_check.py`
  同款 CDP 探针，见 `work/` 下 `check_height_824.py` /
  `probe_usage_824.py`——自测脚本不交付，只留本地备查）。
- 注意：控制台布局是 `.app-shell{height:100vh}` +
  `.content{overflow-y:auto}`，`documentElement.scrollHeight` 恒为 900
  量不到内容高；故按 #712 同款口径量 `.content` 的 `scrollHeight`。
  标准检查脚本（量 documentElement）改后与基线均为 PASS（全页 900），
  仅作参考。
- 结果：改后用量页 `.content scrollHeight` **1077**（限 1350），
  基线 **1025**，预测行仅增加 **52px**；`[data-pane=usage]` 高 974。
  预测行真实渲染文本：`worker-02：当前 66% · 增速 +1 点/小时 · 重置时
  约 90% · 将触 80% 线；worker-01：当前 30% · 增速 +0.13 点/小时 ·
  重置时约 33% · 不触线`。**结论：PASS。**

## 交付文件

| 文件 | 字节数 | sha256 |
| --- | --- | --- |
| `task-824/server.mjs` | 356182 | `0aab2ad1a2e22443211650337fb65e65050adc05a3844d69f552a7ef3784e08b` |
| `task-824/console.html` | 233843 | `b3e8b81d887c7d8fdc5a667116fe969f0905f8b9ded043a48ab63a739852d07e` |
| `task-824/tests/test_console_usage_forecast_824.mjs` | 12804 | `41bf6bff23086997309ab74523be7fe40cb63a5f15cb9937b3786a439c57bdd4` |
| `task-824/README-824.md` | 见共享区读回 | 见共享区读回 |
| `task-824/server-usage-nudge-writeback.mjs`（未改动的 v101 配套模块，测试运行需要） | 24506 | `e01c1acd34153c674e2fabe4ad4d0e702d3aef059b071ae6eb80786c3f7d0329` |

部署由总管做。本次不改现网文件。
