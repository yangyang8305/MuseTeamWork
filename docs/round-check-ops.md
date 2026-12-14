# 单项耗时与冒烟新鲜度运维速查

一页速查：`round_check2.py` 每轮末尾的 timing 行怎么读、哪项慢先查什么，
以及 `smoke_latest_freshness_check.py` 对 `smoke-latest.json` 的新鲜度判定、
退出码与 stale/unknown 处置。口径以 #1160 的 timing 行与 #1161 的
`smoke_latest_freshness_check.py` 为准；本页与 `docs/ops-index.md` 互链
（见第 5 节）。

## 1. timing 行读法（total / 最慢三项）

`round_check2.py` 十项检查逐项计时（异常项同样计入），文本输出末尾加一行
（在 p95、jitter、probe-summary 行之后）：

```
round_check2 timing: total=<秒>s slowest=<项名>:<秒>s,<项名>:<秒>s,<项名>:<秒>s
```

实跑样本（#1160，`--no-probe-history --timeout 30`）：

```
round_check2 timing: total=34.786s slowest=待审与告警条数:14.018s,A7A 三服务与监听:5.338s,改派失败/alert-only丢任务:5.049s
```

读法：

- `total=` 是十项耗时之和（秒，三位小数），不是墙钟总时长之外的另一套
  口径；--json 报告的 `timing.total_seconds` 与之同值，可复算：把
  `timing.per_check` 十项的 `seconds` 相加即得 `total_seconds`。
- `slowest=` 是最慢三项，按 `seconds` 降序，每项写 `<项名>:<秒>s`
  （三位小数）；--json 的 `timing.slowest` 是同样的最慢三项
  （每项带 `num`/`name`/`seconds`）。
- `timing.per_check` 是十项全表，原序（①到⑩），每项带
  `num`/`name`/`seconds`；timing 行只摘最慢三项，要看某项的准确耗时
  查 `per_check`，不要用 total 减 slowest 三项去推其余项。
- 先看 total 是否异常放大，再看 slowest 第一项占 total 的比例：
  单项占大头就查那一项（第 2 节）；三项均匀变慢更像通道或服务端
  整体变慢，而不是某一项的逻辑问题。
- timing 只记耗时，不改变十项判定与退出码：某项慢但 PASS、或快但
  FAIL，都以该项判定行为准，timing 行不作通过/失败依据。

## 2. 哪项慢的常见成因与处置

按 slowest 里的项名对号入座；先复跑一轮确认是持续慢还是偶发抖动，
再动手。处置原则：先分清是等网络/服务端、等超时，还是本地文件问题；
不要靠调大超时掩盖持续变慢。

| 慢的项 | 常见成因 | 先查 / 处置 |
| --- | --- | --- |
| 中转 headSeq 与事件、中转任务计数 | 中转响应慢、事件/任务量大、组网通道抖动 | 复跑看是否持续；查中转服务与组网连通，任务计数异常增长时先看积压来源 |
| A7A 三服务与监听 | 某个服务未监听、连接等到超时、设备负载高 | 逐个服务查监听与响应，慢在等超时就先修服务本身，不要只调超时 |
| 用量新鲜度 | 用量数据拉取慢、成员自报停滞导致反复等待 | 先确认用量数据时间戳与成员自报是否停滞，再看拉取通道 |
| 待推 critical、待审与告警条数 | 待审/告警条数多、逐条拉取或分页慢 | 看条数是否异常积压；积压先处置积压本身，条数正常仍慢再查接口响应 |
| 控制台 seq 一致 | 控制台与中转 seq 对照拉取慢、控制台响应慢 | 对照两边 seq 是否一致；不一致先按数据问题处置，慢只是表象 |
| 改派失败/alert-only丢任务、自动改派开关状态 | 改派记录多、开关状态查询慢 | 看改派失败是否在累积；开关状态读不到时先查服务端状态接口 |
| 本地隧道文件在位 | 本地文件检查本身应很快，慢多为文件系统或路径异常 | 查路径与文件是否在位；此项显著变慢先查本机磁盘/挂载，不要当网络问题 |

通用处置顺序：

1. 复跑一轮，slowest 三项与量级是否重现；偶发一次不处置，记录即可。
2. 用 --json 的 `timing.per_check` 看十项分布：单项突增查该项，
   全项同比例变慢查通道与服务端。
3. 慢项同时 FAIL 时，先按 FAIL 的 detail 处置，耗时多半是等超时
   的结果；慢项 PASS 时才单独追性能。
4. 处置后复跑，确认 total 与 slowest 回到常态量级再关闭。

## 3. smoke freshness 判定与退出码 0/2/3

`smoke_latest_freshness_check.py` 读 `smoke-latest.json`（路径参数可给，
默认与脚本同目录的 `smoke-latest.json`），核字段 `name`/`at`/`verdict`，
判定冒烟最新记录是否新鲜。年龄 = 现在 − `at`（小时）；`at` 无时区按
UTC，年龄为负（`at` 在未来）视为新鲜、不判超龄。

判定与退出码：

| 情形 | status | 退出码 |
| --- | --- | --- |
| 年龄 <= `--max-age-hours`（默认 3）且 `verdict=pass` | `ok` | 0 |
| 年龄 > `--max-age-hours`（严格大于，超龄） | `stale` | 3 |
| 年龄未超阈值但 `verdict` 非 `pass` | `fail` | 3 |
| 字段缺失、`at` 不可解析、文件不存在、JSON 不可解析、`--now` 不可解析 | `error` | 2 |

注意 stale 与 fail 同为退出码 3，但 status 不同：先看 status 再决定
处置（第 4 节），不要只凭退出码 3 就重跑冒烟。超龄判定时输出指明
`name` 与年龄小时；恰好等于阈值不算超龄（严格大于才 stale）。

参数与输出：

- `--max-age-hours`：超龄阈值（小时，默认 3）；调阈值要在报告里
  写明用了多少，不要悄悄放宽掩盖 stale。
- `--now`：注入当前时刻供测试（ISO 8601，支持 `Z`，无时区按 UTC）；
  正常巡检不要传。
- `--json`：输出 `name`/`at`/`age_hours`/`verdict`/`status` 五字段
  （`age_hours` 三位小数）；错误时另带 `error`，未知字段为 null。
  脚本化处置读 --json 字段，不要解析人类行。

## 4. stale / unknown 处置

- `stale`（退出码 3）：最新冒烟记录太旧，说明冒烟久未跑或台账久未
  更新。先看输出的 `name`/`at`/`age_hours`：确认是冒烟没派、成员
  没回，还是台账没写；补跑一轮冒烟并确认 `smoke-latest.json` 更新
  后复跑本检查，status 回到 `ok`（退出码 0）才算处置完。不要靠
  调大 `--max-age-hours` 把 stale 改绿。
- `fail`（退出码 3，verdict 非 pass）：记录新鲜但冒烟没过。按冒烟
  双路核对处置（源/回写四格哪格不一致），修好后重跑冒烟，
  `verdict` 回到 `pass` 再复核本检查。
- unknown / `error`（退出码 2）：无法判定——字段缺失、`at` 不可
  解析、文件不存在、JSON 不可解析或 `--now` 不可解析。先读
  `error` 字段（--json）定位是哪一种：文件不存在先确认台账路径与
  是否从未写过；字段缺失/坏时刻修台账写入方，不要手改台账凑绿；
  JSON 不可解析查写入是否被截断。unknown 不是 stale，也不是通过：
  在判定恢复前按「冒烟状态未知」上报，不要当 ok 放行。
- 处置后一律复跑本检查并记录 status 与退出码；stale/fail/error
  三种情形的处置路径不同，报告里写清是哪一种。

## 5. 与 ops-index 互链

- 本页入口在运维索引 `docs/ops-index.md` 第 1 节「日常巡检
  round_check2」：索引中加一行
  `docs/round-check-ops.md` 指向本页（候选只加这一行，不整档覆盖
  ops-index）。
- 反向：本页相关入口回指 `docs/ops-index.md`——日常巡检场景先从
  索引找 `round_check2.py` 与冒烟相关文档，再到本页看 timing 与
  freshness 口径；冒烟双路核对的完整操作见索引所链的
  `docs/smoke-dual-check.md`。
- 新增或改名本页时同步改索引那一行，并运行索引完整性核对
  （`docs/check_ops_index.py`），引用路径缺失或说明未被引用都会
  退出 1 并打印清单。
