# 成员周报脚本用法（member_weekly_report.py）

用途：只读汇总每位成员近 N 天的任务完成/取消数、领取与执行中位数秒和当前用量，一行一成员。

脚本本体见 [`member_weekly_report.py`](../member_weekly_report.py)（任务 #1067 落地，本文档为任务 #1071 补的用法说明，不改脚本本体）；运维入口索引见 [ops-index.md](ops-index.md)。

## 命令与全部参数

```bash
python3 member_weekly_report.py [--tasks <json>] [--usage <json>] [--days 7] [--json] [--now <ISO时刻>]
```

| 参数 | 缺省 | 说明 |
| --- | --- | --- |
| `--tasks <json>` | 脚本同目录 `tasks.json` | 任务导出 JSON 路径 |
| `--usage <json>` | 脚本同目录 `usage.json` | usage 台账 JSON 路径 |
| `--days <正整数>` | `7` | 窗口天数，窗口为 `[now-days, now]`（含两端） |
| `--json` | 关（文本输出） | 结构化 JSON 输出，字段与文本同口径 |
| `--now <ISO时刻>` | 当前 UTC | 窗口右端；固定它即可复算同一结果，如 `--now 2026-12-13T00:00:00Z` |
| `-h` / `--help` | — | 打印参数帮助后退出 0 |

脚本只读、仅用标准库、不联网、不写任何文件。正常完成退出 0。

## 输入形状

### tasks（任务导出）

两种外层形状都认：任务列表，或 `{"tasks": [...]}`。每项是对象，字段：

- `id` / `title` / `status`：原样保留，不参与统计口径（完成/取消按 history 事件计，不按 status 计）。
- `assignee`：成员名，统计按它归属；成员集合 = usage 中的成员 ∪ 任务中出现过的 assignee。
- `history`：事件列表，每项 `{type|action, at, by}`。事件名键两种都认：规格样本用 `type`，真实中转导出用 `action`；事件名认 `created` / `claimed` / `completed` / `cancelled`（`done`、`canceled` 等别名亦认）。`at` 为 ISO 时刻（`Z` 或带时区偏移均可，无时区按 UTC）。

history 缺失按空列表处理；单条事件不是对象、或时刻解析不了的事件会被跳过，不报错（见下方退出码清单，形状级错误才退出 2）。

### usage（用量台账）

三种形状都认，成员值均为 `{"week_pct": 数字, "asof": 时刻字符串}`：

1. `{"members": {"worker-02": {"week_pct": 42, "asof": "2026-12-12T23:00:00Z"}}}`（推荐形状）
2. 裸对象 `{"worker-02": {"week_pct": 42, "asof": "2026-12-12T23:00:00Z"}}`
3. 列表 `[{"member": "worker-02", "week_pct": 42, "asof": "2026-12-12T23:00:00Z"}]`（成员名键也认 `name`）

`week_pct` 可缺（显示为无数据），但给了就必须是数字；`asof` 原样显示。

## 窗口与中位数口径

- 窗口 `[now-days, now]`，含两端；`now` 由 `--now` 固定或取当前 UTC。
- 完成数 / 取消数：该成员任务的 history 中 `completed` / `cancelled` 事件落在窗口内的个数。
- 领取中位数秒：窗口内每个 `claimed` 事件的 `claimed - created`（created 取该任务 history 中第一个 created 事件）秒数，取中位数；claimed 早于 created 的不计。
- 执行中位数秒：窗口内每个 `completed` 事件的 `completed - 其前最近 claimed`（同一任务、时刻不晚于该 completed 的最后一个 claimed）秒数，取中位数；没有前置 claimed 的完成只计完成数、不进执行样本。
- 中位数为偶数个样本时取中间两数均值；整数结果以整数显示（如 `120s`，JSON 里为 `120`）。
- 输出按成员名排序，一行一成员：近 N 天完成数、取消数、领取中位数、执行中位数、用量% 与 asof。

## 无数据成员标法

窗口内无任何任务活动（完成、取消、领取样本、执行样本全为零）的成员不崩、不省略：

- 文本行尾加 ` [无数据]`，领取/执行中位数显示 `无数据`；用量与 asof 有则照常显示。
- `--json` 中 `has_data` 为 `false`，`claim_median_seconds` / `exec_median_seconds` 为 `null`。
- 成员在 usage 里但不在任务里、或反之，都会出现；用量缺失时文本显示 `用量 无数据 (asof 无数据)`，JSON 中 `week_pct` / `usage_asof` 为 `null`。
- 完全没有任何成员时文本输出 `无成员数据`。

## 退出码 2 的坏输入清单

下列情况脚本向 stderr 打印 `错误: ...` 并退出 2，不输出报告：

- `--tasks` / `--usage` 指向的文件不存在（含缺省同目录 `tasks.json` / `usage.json` 不存在）、读不了或不是合法 UTF-8。
- tasks 或 usage 文件不是合法 JSON。
- tasks 形状不对：不是列表也不是 `{"tasks": [...]}`；或某项不是对象；或某项 `history` 不是列表。
- usage 形状不对：不是对象也不是列表；列表项不是对象或缺 `member`/`name`；某成员的值不是对象；`week_pct` 给了但不是数字。
- `--days` 不是正整数（0 或负数；非整数由参数解析直接退出 2）。
- `--now` 时刻解析不了。

## 可复算的构造样本

样本与任务 #1067 的构造样本同源：worker-02 两件完成（一件 history 用 `type`、一件用 `action`）加一件取消，worker-01 一件完成，另有一件窗口外完成（id 5）应被排除，worker-03 只在 usage 中、应标无数据。固定 `--now 2026-12-13T00:00:00Z --days 7`，窗口 `[2026-12-06T00:00:00Z, 2026-12-13T00:00:00Z]`。复算要点：worker-02 领取 60s/180s 中位数 120s，执行 3600s/7200s 中位数 5400s。

`tasks.json`：

```json
[
  {"id": 1, "title": "a", "status": "done", "assignee": "worker-02",
   "history": [{"type": "created", "at": "2026-12-10T00:00:00Z", "by": "chovy"},
               {"type": "claimed", "at": "2026-12-10T00:01:00Z", "by": "worker-02"},
               {"type": "completed", "at": "2026-12-10T01:01:00Z", "by": "worker-02"}]},
  {"id": 2, "title": "b", "status": "done", "assignee": "worker-02",
   "history": [{"action": "created", "at": "2026-12-11T00:00:00Z", "by": "chovy"},
               {"action": "claimed", "at": "2026-12-11T00:03:00Z", "by": "worker-02"},
               {"action": "completed", "at": "2026-12-11T02:03:00Z", "by": "worker-02"}]},
  {"id": 3, "title": "c", "status": "cancelled", "assignee": "worker-02",
   "history": [{"type": "created", "at": "2026-12-11T05:00:00Z", "by": "chovy"},
               {"type": "cancelled", "at": "2026-12-11T06:00:00Z", "by": "chovy"}]},
  {"id": 4, "title": "d", "status": "done", "assignee": "worker-01",
   "history": [{"type": "created", "at": "2026-12-12T00:00:00Z", "by": "chovy"},
               {"type": "claimed", "at": "2026-12-12T00:00:30Z", "by": "worker-01"},
               {"type": "completed", "at": "2026-12-12T00:30:30Z", "by": "worker-01"}]},
  {"id": 5, "title": "old", "status": "done", "assignee": "worker-02",
   "history": [{"type": "created", "at": "2026-11-20T00:00:00Z", "by": "chovy"},
               {"type": "claimed", "at": "2026-11-20T00:10:00Z", "by": "worker-02"},
               {"type": "completed", "at": "2026-11-20T03:10:00Z", "by": "worker-02"}]}
]
```

`usage.json`：

```json
{"members": {
  "worker-02": {"week_pct": 42, "asof": "2026-12-12T23:00:00Z"},
  "worker-01": {"week_pct": 17.5, "asof": "2026-12-12T22:00:00Z"},
  "worker-03": {"week_pct": 0, "asof": "2026-12-12T21:00:00Z"}
}}
```

实跑命令（本文档作者亲自跑过，输出与下面逐字一致）：

```bash
python3 member_weekly_report.py --tasks tasks.json --usage usage.json --days 7 --now 2026-12-13T00:00:00Z
python3 member_weekly_report.py --tasks tasks.json --usage usage.json --days 7 --now 2026-12-13T00:00:00Z --json
```

文本输出：

```text
worker-01: 近7天 完成1 取消0 领取中位数 30s 执行中位数 1800s 用量 17.5% (asof 2026-12-12T22:00:00Z)
worker-02: 近7天 完成2 取消1 领取中位数 120s 执行中位数 5400s 用量 42% (asof 2026-12-12T23:00:00Z)
worker-03: 近7天 完成0 取消0 领取中位数 无数据 执行中位数 无数据 用量 0% (asof 2026-12-12T21:00:00Z) [无数据]
```

`--json` 输出：

```json
{
  "days": 7,
  "window_start": "2026-12-06T00:00:00Z",
  "window_end": "2026-12-13T00:00:00Z",
  "members": [
    {
      "member": "worker-01",
      "completed": 1,
      "cancelled": 0,
      "claim_median_seconds": 30,
      "exec_median_seconds": 1800,
      "week_pct": 17.5,
      "usage_asof": "2026-12-12T22:00:00Z",
      "has_data": true
    },
    {
      "member": "worker-02",
      "completed": 2,
      "cancelled": 1,
      "claim_median_seconds": 120,
      "exec_median_seconds": 5400,
      "week_pct": 42,
      "usage_asof": "2026-12-12T23:00:00Z",
      "has_data": true
    },
    {
      "member": "worker-03",
      "completed": 0,
      "cancelled": 0,
      "claim_median_seconds": null,
      "exec_median_seconds": null,
      "week_pct": 0,
      "usage_asof": "2026-12-12T21:00:00Z",
      "has_data": false
    }
  ]
}
```

## 与控制台周报页的关系

本脚本是「成员周报自动汇总」功能项的第一步（任务 #1067）：先有命令行口径与可复算输出。控制台周报页是后续队列项，尚未做——目前没有页面直接展示这份周报，不要按已有页面理解；页面落地时应复用本文档的窗口与中位数口径，并同步更新本节与 [ops-index.md](ops-index.md) 的互链行。
