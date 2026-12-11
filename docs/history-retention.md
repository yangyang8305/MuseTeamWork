# 历史数据分层保留策略核查

`history_retention_check.py`（仓库根，标准库 only）盘点五类历史数据的
保留时长与体积，给出分层建议：热数据全量保留，冷数据只留汇总。
脚本只报告，不删除、不改写任何文件，不连现网、不读密钥；对本地给定
路径工作，现网文件路径由总管后续接。区别于中转数据体积监控（只盯
tasks/seq 总量），本脚本盯各历史文件各自的保留分层。

## 五类清单与建议保留

| 类别 | 含义 | 缺省文件名 | 建议保留 | 理由 |
|---|---|---|---|---|
| `events` | 中转事件 | `events.jsonl` | 90 天 | 事件流体积涨得最快，90 天足够回溯排障，之后只留按日汇总 |
| `alerts` | 告警历史 | `alerts.jsonl` | 180 天 | 告警量小、复盘价值高，留半年看季节性与重复告警 |
| `audit` | 审计 | `audit.jsonl` | 365 天 | 审计是追责依据，留满一年；体积通常可控 |
| `usage` | 用量历史 | `usage.jsonl` | 180 天 | 用量趋势看半年足够做容量与配额判断，之后留月汇总 |
| `probe` | 探针日志 | `probe.jsonl` | 30 天 | 探针频率高、单条价值低，30 天后只留可用率汇总 |

保留天数是脚本内常量 `DEFAULT_RETENTION_DAYS`，可用环境变量覆盖：
`HISTORY_RETENTION_<类别大写>_DAYS`（如 `HISTORY_RETENTION_PROBE_DAYS=14`），
也可在配置文件 `retention_days` 里给。优先级：环境变量 > 配置文件 > 常量。

## 用法

```sh
# 缺省约定名（--base-dir 下找 events.jsonl 等五件）
python3 history_retention_check.py --base-dir /path/to/history

# 逐类指定路径
python3 history_retention_check.py \
  --events relay-events.jsonl --alerts alerts.jsonl \
  --audit audit.jsonl --usage usage-history.json --probe probe.log.jsonl

# 配置文件：{"paths": {"events": "...", ...}, "retention_days": {"probe": 14}}
# 也接受扁平写法 {"events": "...", ...}
python3 history_retention_check.py --config retention.json

# 结构化输出 / 指定参考时间（演示与测试可复现）
python3 history_retention_check.py --base-dir /path/to/history --json
python3 history_retention_check.py --base-dir /path/to/history --now 2026-12-11T00:00:00Z
```

逐类输出：状态、文件体积（字节）、记录数、最老记录时间、年龄（天）、
建议保留天数、路径、备注。`--json` 输出
`{generated_at, exit_code, summary{ok,over,missing,unknown}, categories[]}`，
每类含 `category/path/status/size_bytes/record_count/oldest_time/
oldest_epoch/age_days/retention_days/unknown_records/note`。

## 最老记录时间解析

- 支持 JSONL（逐行 JSON）、JSON 数组、单个 JSON 对象。
- 时间戳字段认 `ts` / `at` / `createdAt`；值认 ISO-8601 字符串
  （含 `Z` 与偏移，无时区按 UTC）与 epoch 秒/毫秒数字。
- 最老时间取全部可解析记录的最小值（不只看首行，乱序也对）。
- 坏行、坏 JSON、无时间戳字段的记录计入 `unknown_records` 并在备注
  说明，不崩；整文件无可解析时间戳（且非空）标 `unknown`。
  部分记录坏但仍有可解析最老时间时，状态按可解析部分判定，备注提示
  未知条数——真实最老时间可能更早，处置时需留意。
- 空文件记 0 条、状态 `ok`（无数据可保留）。

## 状态与退出码

| 状态 | 含义 |
|---|---|
| `ok` | 最老记录在建议保留期内（或空文件） |
| `over` | 最老记录早于保留期（年龄 > 保留天数），该考虑冷数据汇总/归档 |
| `missing` | 文件不存在 |
| `unknown` | 文件在但最老时间解析不了 |

退出码：

- `0`：全部在保留期内。
- `10`：至少一类 `over`（优先于 1）。
- `1`：无 `over`，但至少一类 `missing` 或 `unknown`——与 `over`
  区分：1 是「盘点不完整」，10 是「确有超保留」。
- `2`：参数/配置错误（未知类别、保留天数非整数或为负、`--now`
  解析不了、配置文件读不了或不是合法 JSON 等）。

## 测试

`tests/test_history_retention_check_911.py`，13 项，临时文件走
`tempfile`：五类体积与最老时间、超保留退出 10、在内退出 0、缺失标
missing 退出 1、坏行/坏 JSON 标 unknown 不崩、`--json` 结构、保留
天数环境变量覆盖、记录数计数（JSONL 与 JSON 数组）、epoch 秒/毫秒、
配置文件、参数错误退出 2、空文件与缺省文件名。
