# 三服务探针响应时间历史与抖动统计（probe_history_stats.py）

任务 #908 新增。对象：ghostbus / fleet-ws / fleet-console 三个服务的
端口探针响应时间历史。区别于已有延迟基线（测 bus/mcp 段耗时），本脚本
测三服务端口探针本身的耗时分布与抖动。只新增统计脚本，不改
round_check2.py、不改 console/server、不部署；落历史的挂载由总管后续
决定，本脚本自带 `--append` 入口。标准库 only，不连网、不读密钥。

## 历史文件格式

JSONL，每行一笔：

```json
{"ts": "2026-12-11T07:51:00+00:00", "service": "ghostbus", "ms": 123.4, "ok": true}
```

- `ts`：ISO 时间戳，必须带时区。
- `service`：`ghostbus` / `fleet-ws` / `fleet-console` 三者之一。
- `ms`：探针耗时毫秒，数字且 >= 0。
- `ok`：布尔，探针是否成功。

## 用法

```sh
# 追加一笔（ts 自动 now UTC；ok 接受 true/false/1/0/yes/no）
python3 probe_history_stats.py --append ghostbus 123.4 true [--file 路径]

# 统计（默认窗口 24 小时、默认文件 probe_history.jsonl）
python3 probe_history_stats.py --stats [--hours 24] [--file 路径] [--json]
```

`--now <ISO 带时区>` 可注入参考时刻，供测试与复盘，缺省当前 UTC。

## 口径

- **分位数**：线性插值（type-7，同 numpy 默认 linear）。排序后
  `rank = p/100 * (n-1)`，在相邻两点间线性插值。中位即 p50。
  例：10,20,…,240 共 24 笔，中位 rank=11.5 → 125.0ms；
  p95 rank=21.85 → 228.5ms；抖动 = p95 − 中位 = 103.5ms。
  测试按此口径手工复算。
- **抖动**：`jitter = p95 − median`，毫秒，输出保留 1 位小数。
- **窗口**：按 `ts` 过滤，`now-hours <= ts <= now`；窗口外旧行不计。
- **坏行**：非 JSON、缺字段、`ts` 无法解析或无时区、`service` 不在
  三服务内、`ms` 非数字/为负/为布尔、`ok` 非布尔——跳过并计数，
  输出 `bad_lines`。空行忽略不计坏行。
- **ok=false**：计入笔数与成功率分母，不计入耗时分位数。
- **笔数不足**：成功笔数 < 5 标 `insufficient`，中位/p95/抖动给
  null（文本 `-` 语义），不参与阈值判定，不给假分位。
- **成功率**：`ok_count / count`，百分比 1 位小数；count=0 时 null。

## 阈值与退出码

- p95 > 2000ms 或抖动 > 1500ms（严格大于）：输出 `warning:` 行，
  退出码 **10**。
- 阈值常量可由环境变量覆盖：`PROBE_P95_WARN_MS`、
  `PROBE_JITTER_WARN_MS`；也可用 `--p95-warn-ms` / `--jitter-warn-ms`
  显式指定，优先级最高。
- 无 warning：退出码 **0**。
- 输入文件缺失、全部为坏行、窗口内无有效行、参数错误：退出码
  **2** 并打印原因（与 warning 的 10 区分）。`--append` 参数不合法
  同样退出 2。

## --json 结构

```json
{
  "file": "...", "hours": 24.0, "generated_at": "...",
  "bad_lines": 0, "rows_in_window": 27,
  "thresholds": {"p95_warn_ms": 2000.0, "jitter_warn_ms": 1500.0},
  "services": {
    "ghostbus": {"count": 9, "ok_count": 8, "success_rate_pct": 88.9,
                 "median_ms": 79.5, "p95_ms": 100.9, "jitter_ms": 21.4,
                 "status": "ok", "warnings": []}
  },
  "warnings": []
}
```

三服务恒出现于 `services`；无数据服务 count=0、status=insufficient。
