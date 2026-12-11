# 异常共现时刻扫描（anomaly_cooccur_scan.py）

扫告警历史与任务失败记录，找出同一时间窗内多类异常共现的时刻并排序
输出，供复盘定位共同原因（来源：均衡迭代清单可靠性与缺陷类，
Netdata Anomaly Advisor 思路）。只新增脚本＋测试＋本文档，不改
console.html/server.mjs、不部署、不改现有告警/任务数据。

## 用法

```sh
python3 anomaly_cooccur_scan.py --alerts <告警JSON/JSONL> --tasks <任务JSON/JSONL> \
    [--window-min 10] [--min-kinds 3] [--json]
```

- `--alerts`：告警导出。兼容控制台 `/api/alerts` 形状
  `{"alerts": [{level, kind, agent, title, detail, at, fingerprint}]}`、
  `/api/alerts/history` 形状
  `{"history": [{level, kind, agent, fingerprint, firstSeen, lastSeen,
  clearedAt, count, taskId}]}`（时间取 firstSeen）、裸数组、JSONL。
- `--tasks`：任务记录。兼容 GhostBus `bus_list_tasks` 形状
  `{"tasks": [{id, title, status, createdAt, updatedAt,
  history: [{at, by, action}]}]}`、裸数组、JSONL。
- 字段缺失兼容：无时间的记录跳过（无法定位共现窗）；无 kind 的告警
  按 fingerprint 第二段（`level:kind:...`）归类，再没有归
  `alert:other`，不丢弃。
- 退出码：0 扫描完成（含无共现，输出空结果）；2 输入文件不存在、
  格式坏或参数不合法（原因打印到 stderr）。

## 分类口径

告警按 `kind` 归类，命名空间 `alert:<kind>`。现网实测 kind 有
task-stuck、task-queued-long、lease-expiring、thread-stale、
member-silent、workspace-quota、usage-near、usage-line、
usage-forecast、用量突增、用量增速、scan.secret-hit 等；新 kind
自动成类，不需要改脚本。

任务失败按状态/history 归类，命名空间 `task:<...>`：

| 类 | 口径 |
| --- | --- |
| `task:cancelled` | history action=cancelled 且非人工（by 为 manual/human/owner/人工或原因含 manual/人工时排除）；无 history 时 status=cancelled 同口径 |
| `task:lease-expired` | history 中租约过期超时改派（action 含 lease expired / returned to queue / 超时） |
| `task:failed` | history action 含 failed/error，或 status 为 failed/error/failure（现网暂无此状态，预留） |
| `task:other` | status 不在 queued/claimed/done/completed/running/pending 已知集合的未知形态，不丢弃 |

正常状态（queued/claimed/done）不产生异常事件。分类函数
`classify_alert` / `classify_task_events` 为纯函数，可单测。

## 扫描与输出

- 滑动窗 `[t, t+window)`（左闭右开，恰在窗外边界的事件不算共现），
  找种类数 >= `--min-kinds` 的窗，重叠命中窗合并为一个。
- 排序：种类数降序，同数按事件总数降序，再按起始时间升序。
- 每窗输出：起止时间（窗内首/末事件时间，JST 显示）、种类清单、
  每类计数、代表事件各一条（每类最早一条：时间＋摘要）。
- 摘要脱敏：令牌/密钥/密码字样及其值、24 字符以上长串替换为
  `[redacted]`，长文本截断到 80 字。
- `--json` 输出结构化数组，每项含 `start`/`end`/`kind_count`/
  `event_count`/`kinds`/`counts`/`representatives`；无共现时 `[]`。
- 文本模式无共现时输出「无共现」一句，退出 0。

## 复盘用法

共现窗排在越前面，越值得先看：同一窗里同时出现 task-stuck、
lease-expired、cancelled，往往是同一成员/同一时段的共同原因
（掉线、用量耗尽、服务重启）；用量类告警（用量突增/用量增速/
usage-near/workspace-quota）同窗出现多为同一波用量爬升的不同
侧面。先看代表事件的时间顺序，再回控制台告警历史与任务详情核对。
