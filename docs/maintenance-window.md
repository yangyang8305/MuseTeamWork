# 维护窗口预登记判定模块（任务 #918）

纯判定模块，不接控制台、不部署、不碰现网服务与告警数据。
区别于已有告警静默（事后按种类压 N 小时）：本项事前按对象与时段登记，
窗口内对应告警只记录不推（由接入方实现），窗口结束自动恢复，
并可汇总窗口内被压告警数。

## 文件

- `maintenance_window.py` — 零第三方依赖，Python 标准库。
- `tests/test_maintenance_window_918.py` — 14 项测试全过
  （纯函数 12 + CLI 2，构造数据：固定窗口
  2026-12-11T10:00–12:00+09:00、构造告警与被压记录；
  运行：`python3 -m unittest discover -s tests -v`）。

## 登记文件格式

JSON：`{"windows": [窗口, ...]}`（也接受裸数组）。窗口字段：

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 窗口唯一标识，重复报错 |
| `target` | 是 | 对象标识；`*` 表示全部对象 |
| `startsAt` / `endsAt` | 是 | ISO8601 带时区，endsAt 须晚于 startsAt |
| `reason` | 是 | 登记原因 |
| `createdBy` / `createdAt` | 是 | 登记人与登记时刻（带时区） |
| `kinds` | 否 | 字符串数组；写了只压这些 kind，未写压该对象全部 kind |

坏 JSON、字段缺失、类型不对、无时区时间一律抛 `RegistryError`
（CLI 退出码 2 并在 stderr 说明），不静默吞。登记文件不存在时
`load_registry` 返回空列表（便于首次 add）。

## 告警与被压记录的最小形状

本模块定义，控制台接入时再与现网告警字段对齐，不臆造现网字段：

- 告警：`{"target": 对象标识, "kind": 告警种类, "at": ISO8601 带时区}`
  （`at` 也可传带时区 `datetime`；`kind` 在窗口未写 kinds 时可缺省）。
- 被压记录：`{"windowId": 压住它的窗口 id, ...}`（summary 只用 windowId）。

## 匹配规则

`is_suppressed(alert, windows)` 返回压住的窗口 id 或 `None`：

1. 对象：窗口 target 精确等于告警 target，或窗口 target 为 `*` 全压。
2. kind：窗口写了 `kinds` 时告警 kind 须在其中；未写压全部 kind。
3. 时间：区间 `[startsAt, endsAt)`——startsAt 起压，endsAt 起恢复；
   窗口过期后同一告警判不压。所有比较用带时区时间，无时区输入拒绝。
4. 多窗口同时命中返回登记顺序中第一个。

`window_status(window, now)` 返回 `upcoming` / `active` / `expired`。
`summarize(records, windows)` 返回每窗口被压条数 dict；
给了登记表时未被压过的窗口以 0 出现。

## CLI

```
maintenance_window.py [--file 登记文件] add --id ID --target T \
    --starts-at ISO --ends-at ISO --reason R --created-by WHO \
    [--created-at ISO] [--kinds a,b]
maintenance_window.py [--file 登记文件] list [--now ISO]
maintenance_window.py [--file 登记文件] check --target T [--kind K] --at ISO
maintenance_window.py [--file 登记文件] summary --records 记录JSON
```

退出码口径：`check` 压住 0 / 不压 1 / 参数或登记文件错误 2；
其余子命令成功 0、错误 2。`list` 每行
`id<TAB>状态<TAB>target<TAB>startsAt<TAB>endsAt<TAB>reason`；
`summary` 每行 `窗口id<TAB>被压条数`（按 id 排序）。

## 验收对照

1. 覆盖当前时刻的窗口 check 同 target 判压住、过期后判不压 ✓（测试覆盖）
2. 对象不匹配不压、kinds 过滤生效、`*` 全压 ✓
3. 汇总条数与构造记录一致 ✓
4. 坏登记文件与无时区时间明确报错 ✓
5. 测试 14 项全过，纯函数与 CLI 各覆盖，构造数据如实说明 ✓

## 控制台接入待办（下一轮）

- 控制台登记/列表 UI 与本登记文件的读写接线。
- 告警推送路径调用 `is_suppressed`：压住只记录（写被压记录含 windowId），
  不推；窗口结束汇总被压数推送。
- 现网告警字段与本模块最小形状（target/kind/at）的映射对齐。
