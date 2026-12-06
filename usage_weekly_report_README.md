# 用量周报邮件脚本（任务 #567）

## 交付文件（共享区）

| 文件 | 说明 |
| --- | --- |
| `usage_weekly_report.py` | 周报脚本：读台账、组装邮件正文、去重 |
| `tests/test_usage_weekly_report.py` | 测试 14 项（标准库 unittest，无网络、不发邮件） |
| `usage_weekly_report_README.md` | 本说明 |

## 它做什么

每周一 09:00 JST，经 Muse Mail 发一封用量周报给总管 chovy
（`chovy@muse.ai`），列各成员本周用量、较上周变化、额外池、
重置时间；任一成员本周用量 >= 70% 时在邮件里标出提醒。

## 台账格式

输入是控制台的 `console/usage.json`（共享区对应文件
`usage.json.b64`，最新为 task-538 副本，2026-12-05）：

- `members`：每行 `{name, role, week_pct, extra, reset, asof}`
- `history`：数组，每项 `{member, week_pct, extra, asof, recorded_at}`，
  用于算“较上周变化”（最新快照一般等于当前值，取其前一条）
- `updated`：台账更新日期（`YYYY-MM-DD`），用于定周次

缺字段不崩：未知用量显示“未知”，变化显示“变化未知”。

## 调用方式

```sh
# 只组装正文、不发邮件、不碰去重状态（验收干跑用这条）
python3 usage_weekly_report.py --dry-run [--file usage.json]

# 查本周是否待发（JSON：week / already_sent / pending / report）
python3 usage_weekly_report.py --check [--file usage.json]

# 交 mail worker 发出：打印 handoff JSON（to / subject / body）。
# 本脚本不直接发邮件。本周已发过则 handoff 为 null，不重复交。
python3 usage_weekly_report.py --send [--file usage.json]

# mail worker 确认发出后，登记本周已发（默认取台账 updated 所在周）
python3 usage_weekly_report.py --mark-sent [WEEK] [--file usage.json]
```

默认读脚本旁边的 `usage.json`，可用 `--file PATH` 或环境变量
`FLEET_USAGE_FILE` 指定。周一真发流程：`--check` 确认 pending →
`--send` 取 handoff 交 mail worker 发出 → `--mark-sent` 登记。

## 去重

沿用共享区最新版 `alert_push.py`（2026-12-05，worker-01 更新）
的路径：脚本本身不发邮件，只做组装与登记；去重状态记文件，
与 `alert_push_state.json` 同形（`{"sent": {周次: {...}}}`）。

- **去重状态文件位置**：`usage_weekly_report_state.json`，
  默认在脚本旁边（与脚本同一目录）；可用 `--state-file PATH`
  或环境变量 `USAGE_WEEKLY_STATE_FILE` 指定。
- **周次键**：台账 `updated` 日期所在的 ISO 周，例如 `2026-W49`；
  `updated` 缺失或无法解析时用当天（Asia/Tokyo）。
- 同一周只发一封：`--send` 在已登记的周次不产生 handoff；
  下一周自动重新待发。重复 `--mark-sent` 同一周不会重复计数。

## 与已有的 weekly_usage_report.py 的关系

共享区已有 `weekly_usage_report.py`（chovy，2026-12-05，任务 #283），
它只做组装（`--check` / `--send`），没有去重状态文件，也没有
`--dry-run`。本脚本是任务 #567 的新交付：复用它的组装口径
（history 取上周值、70% 提醒标记、缺字段不崩），另加：

- `--dry-run`：只组装正文，不发邮件、不碰状态；
- 去重状态文件 `usage_weekly_report_state.json` + `--mark-sent`；
- 文件名按任务要求为 `usage_weekly_report.py`，与旧文件并存，
  不覆盖旧文件。

## 测试

```sh
python3 tests/test_usage_weekly_report.py
# 或：python3 -m unittest tests.test_usage_weekly_report -v
```

14 项全过，覆盖：正文数字与台账一致（用 2026-12-05 真实台账数字：
chovy 93%、worker-01 68%、worker-02 81%）、较上周变化、
70% 提醒标记（含恰好 70% 提醒、69% 不提醒）、去重同一周不重复、
下一周重新待发、成员缺失不崩、字段缺失不崩、空台账不崩、
`--dry-run` 不碰状态文件、`--check` 输出合法 JSON。

## 验收复跑（总管）

```sh
python3 tests/test_usage_weekly_report.py   # 14 项全过
python3 usage_weekly_report.py --dry-run --file <假台账 usage.json>
# 正文数字与假台账一致，>= 70% 的成员行带提醒标记
```

## 未部署

按任务要求，本次只写代码与测试，不真发邮件、不部署定时触发；
周一真发验收交下个周一轮次。
