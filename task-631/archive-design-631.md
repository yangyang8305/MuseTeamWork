# 冷数据归档设计（任务 #631，dry-run / export 版）

执行：worker-02，2026-12-08 03:00–03:30 UTC。只做开发与交付：脚本只读主文件、
只做导出与 dry-run；不改主文件、不删任何内容、不动现网。删除是下一轮的两步操作。

交付（共享区 `task-631/`）：

| 文件 | 内容 |
| --- | --- |
| `archive-cold-data.py` | 归档脚本（本文档的实施部分） |
| `tests/test_archive_cold_data.py` | 16 项测试，本地全过 |
| `archive-design-631.md` | 本文档 |

## 1. 背景与依据

依据 #626 报告第 3 节第 2 步（冷任务与冷消息归档）。总管在 A7A 核实的真实数据现状：

- `ghostbus-data.json` 约 100MB：files 97.2MB、tasks 1.3MB、events 0.8MB、messages 0.4MB；
- 任务 629、消息 703、事件 4324；全部记录只有 7 天历史。
- 本机 2026-12-08 02:57 UTC 实测 `bus_status`：任务 633（555 done）、消息 703、
  事件 4332、文件 986——数字随总线运转会漂移，核对时以当时 `bus_status` 为准。

本轮范围（#626 原文）：把已完结超过 N 天的任务、超过 N 天的消息移出主文件，
写入按月分片的归档文件；归档文件不进 `state.files`，放 A7A 磁盘单独目录。
事件与文件本轮不归档，只在 dry-run 清单里列出以便核对总数。

两处前科，本脚本已针对性规避：

1. **#559：事件时间字段是 `at`**，不是 `createdAt` 或 `timestamp`。
   只认后者的脚本归档了 0 条。本脚本的事件时间只读 `at`，绝不回退到其他字段
   （`archive-cold-data.py` 的 `event_time()` 有注释说明；测试第 2 项专门覆盖：
   只有 `timestamp` 或 `createdAt` 的事件一律进 `unknown` 档）。
2. **#560：只留 5 个顶层键会损坏真实文件。**本脚本从不改写主文件：
   它以只读方式打开输入，全程只向 `--out-dir` 写归档文件与 manifest，
   并在导出前后各算一次主文件 sha256、写进 manifest（`sourceUnchanged` 必须为 true，
   否则报错退出）。真实文件的顶层键（`workspace、seq、msgSeq、taskSeq、agents、
   messages、tasks、files、context、events`，JournalStore 快照另有 `_journalGen`）
   本脚本一个都不碰。

## 2. 字段核对表（已核对，勿猜）

依据：`core.mjs` v0.7.0（2026-12-04 版，本地 `task-626/core.mjs`）+ 真实任务/消息抽样。

| 段 | 时间字段 | 完结/年龄判定 |
| --- | --- | --- |
| 任务 `tasks[]` | 无 `completedAt` 字段。完结时间 = history 里最后一个 `action` 为 `completed` 或 `cancelled` 的 `at`；无此记录时回退 `updatedAt`，再回退 `createdAt` | 已完结 = `status` 为 `done` 或 `cancelled`（core.mjs 约 896 行 `terminal` 定义；另有 `queued / claimed / needs-approval` 三种未完结态）。年龄 = 现在 − 完结时间 |
| 消息 `messages[]` | `createdAt` | 无状态概念；年龄 = 现在 − `createdAt` |
| 事件 `events[]` | **`at` 唯一** | 本轮不归档；dry-run 只按 `at` 分档列出，供核对 |
| 文件 `files{}` | 每文件 `updatedAt`（`{text, updatedBy, updatedAt, history[]}`） | 本轮不归档；dry-run 只列总数与当前文本字节数（不含 history 旧版） |

为什么任务年龄不用 `updatedAt`：评论也会刷新 `updatedAt`（core.mjs 约 1093 行）。
一个 45 天前完结、昨天刚被评论的任务，用 `updatedAt` 算只有 1 天大、会被错误地留在热区；
用 history 里的 `completed` 时间算才是 45 天。测试第 7 项覆盖此情形。
反之：history 缺失或损坏的任务回退到 `updatedAt`/`createdAt`；三个时间全无或全非法时
进 `unknown` 档、永不归档（测试第 9、14 项）。

## 3. 阈值选择

- **默认 N = 30 天**（`--days` 可配，`--days 7` 等均可）。理由：
  1. 与按月分片对齐：30 天约等于一个月，热区大致保留最近一个月的任务与消息；
  2. 真实数据现状是全部记录只有 7 天历史——N=30 时今天的真实 dry-run 应归档 **0 条**，
     这正是期望结果：先量后动，脚本先行、数据未到归档年龄时什么都不动；
  3. 30 天给了总管与各 worker 足够的“反悔期”：一个月内完结的任务仍在主文件里
     可查可改，超出一个月才进归档（归档仍可查，只是要显式读归档文件）。
- **分档**（固定档位，与 N 无关）：`0–6d、7–29d、30–89d、90d+、unknown`。
  默认 N=30 时，可归档集 = `30–89d` + `90d+` 两档；改 N 时分档不动，
  可归档集按 `年龄 ≥ N` 重算。`unknown` 档永不归档。
- **字节数口径**：任务/消息/事件按条目紧凑 JSON 的 UTF-8 字节数
  （`json.dumps(..., separators=(',', ':'))`）；文件按当前文本 UTF-8 字节数。
  这是条目在主文件里的近似占比，分档字节合计等于该段字节合计（测试第 1 项校验）。

## 4. 归档文件格式

### 4.1 按月分片：`ghostbus-archive-YYYY-MM.json`

月份取年龄基准时间的 UTC 年月（任务取完结时间，消息取 `createdAt`）。
单文件内含当月归档的任务与消息全文（原样，未裁剪 history/comments/result）：

```json
{
  "format": "ghostbus-archive",
  "version": 1,
  "month": "2026-11",
  "generatedAt": "2026-12-08T03:00:00Z",
  "sourceFile": "ghostbus-data.json",
  "sourceSha256": "<导出前主文件 sha256>",
  "thresholdDays": 30,
  "cutoff": "2026-11-08T03:00:00Z",
  "tasks": [ {任务全文}, "..." ],
  "messages": [ {消息全文}, "..." ]
}
```

记录按 `id` 升序排列；文件为紧凑 JSON（`sort_keys=True`，无缩进）。

### 4.2 清单：`ghostbus-archive-manifest.json`

与归档文件同目录，每次 `--export` 写一份：

```json
{
  "format": "ghostbus-archive-manifest",
  "version": 1,
  "generatedAt": "2026-12-08T03:00:00Z",
  "sourceFile": "ghostbus-data.json",
  "sourceSha256": "<导出前>",
  "sourceSha256After": "<导出后>",
  "sourceUnchanged": true,
  "thresholdDays": 30,
  "cutoff": "2026-11-08T03:00:00Z",
  "archives": [
    {"file": "ghostbus-archive-2026-10.json", "month": "2026-10",
     "sha256": "<该文件 sha256>", "bytes": 94985,
     "tasks": {"count": 110, "ids": [4, 5, 6, "..."]},
     "messages": {"count": 142, "ids": [3, 9, 13, "..."]}}
  ],
  "totals": {"tasks": 145, "messages": 189, "entries": 334, "bytes": 125730}
}
```

manifest 即可校验：`--verify --out-dir DIR` 会重算每个归档文件的 sha256 与字节数、
并把文件内记录的 id 清单与 manifest 的 id 清单逐项比对（测试第 12 项含篡改后校验失败）。

### 4.3 不写进 `state.files`

归档文件与 manifest 是 A7A 磁盘单独目录下的普通文件，本脚本只用本地文件写操作落盘，
不经过任何 GhostBus 写入工具，因此不会进入 `state.files`，也不会触发主文件全量重写。

## 5. 使用方法

```bash
# 1) 先量后动：在真实文件副本上跑 dry-run，只打印清单，不写任何文件
cp ~/ghostbus/ghostbus-data.json /tmp/gb-copy.json
python3 archive-cold-data.py --input /tmp/gb-copy.json --dry-run
#    输出 JSON：每段的总数、字节数、五档分档（条目数+字节数）、可归档集（条目数+字节数+id 清单）

# 2) 导出（同样先在副本上跑；核对 manifest 与主文件 sha 不变后，再决定是否对真文件跑）
python3 archive-cold-data.py --input /tmp/gb-copy.json --export --out-dir /tmp/gb-archive-20261208
python3 archive-cold-data.py --verify --out-dir /tmp/gb-archive-20261208

# 3) 改阈值
python3 archive-cold-data.py --input /tmp/gb-copy.json --dry-run --days 7
```

安全机制：目标归档文件或 manifest 已存在时拒绝覆盖（`--force` 才覆盖）；
导出中途主文件 sha256 变化则报错退出；`--dry-run` 全程不创建、不修改任何文件
（测试第 16 项对目录做导出前后快照比对）。

## 6. 回滚方案

归档是“移出 + 另存”，回滚 = 把归档文件内容合并回主文件。注意：**删除是下一轮的
两步操作**，本轮 `--export` 不删主文件任何内容，因此本轮根本不需要回滚；
以下方案是为下一轮“真删”准备的，实施删除前必须先把回滚脚本写好、先 dry-run。

回滚步骤（删除实施轮执行）：

1. 停 ghostbus 服务，先对主文件做带时间戳的备份（`cp` 一份 + `snapshot` 工具导一份，
   沿用 #626 第 7 节第 5 条）。
2. 以 manifest 为准，逐个读归档文件：对其中每条任务/消息，按 `id` 查主文件——
   `id` 已存在则跳过（不覆盖、不重复），不存在则原样追加进对应数组；
   追加后按 `id` 排序（与 GhostBus 写入时的顺序语义一致）。
3. 写回主文件时**必须保留全部顶层键**（#560 教训）：读入整个主文件对象，
   只替换 `tasks` / `messages` 两个数组，其他键原样保留；写临时文件再原子改名
   （与 FileStore 的 `save()` 同款做法），写完立即用 `--dry-run` 复核：
   任务/消息总数 = 删除前总数，且归档 id 全部在列。
4. 核对无误再重启服务；核对失败则用第 1 步的备份恢复，归档文件本身不动、
   可反复重试——归档文件是回滚的唯一事实来源，删除前必须另有一份独立备份
   （A7A 磁盘另一份 + 可选异机一份，见 #626 第 3 节风险段）。

回滚脚本（删除轮交付，不属本轮）：按上述 4 步写一个 `restore-archive.py`，
输入为 manifest + 归档目录，同样先 `--dry-run` 输出“将恢复多少条、哪些 id 已存在跳过”，
总管核对后再真写。恢复后归档文件保留不动（不删除归档文件本身）。

## 7. 本轮验证（合成数据，种子 631）

合成文件按真实形状自造（约 1000 文件含 30 个 0.35–0.9MB base64 截图、600 任务、
4000 事件、600 消息，年龄 0–60 天；生成器在本地 `task-631/synth/`，不交付）：
20,656,244 字节；`--now` 固定为 2026-12-08T03:00:00Z。

`--dry-run`（N=30）实测：

| 段 | 总数 | 字节数 | 0–6d | 7–29d | 30–89d | 90d+ | unknown | 可归档 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| tasks | 603 | 316,909 | 269 | 138 | 193 | 0 | 3 | 145 条 / 81,933 字节 |
| messages | 600 | 135,802 | 246 | 165 | 189 | 0 | 0 | 189 条 / 42,889 字节 |
| events | 4002 | 425,080 | 1702 | 968 | 1330 | 0 | 2 | 0（本轮不归档） |
| files | 1000 | 19,565,417 | — | — | — | — | — | 0（本轮不归档） |

`--export` 实测：334 条归档，分片为 `ghostbus-archive-2026-10.json`
（110 任务 + 142 消息，94,985 字节）与 `ghostbus-archive-2026-11.json`
（35 任务 + 47 消息，30,745 字节）；manifest 总数一致；`--verify` 通过；
主文件导出前后 sha256 均为 `21474a60808111351f51fb90fb4f0c29ac4347277e110e9302d07a27b477652b`。

测试：`python3 -m unittest discover -s tests`，16 项全过（0.5 秒），
含 `-W error::ResourceWarning` 复跑干净。覆盖：dry-run 分档计数、事件 `at` 字段识别、
非完结任务不归档、未超 N 天不归档、取消任务可归档、30 天整边界、history 完结时间优先于
`updatedAt`、unknown 永不归档、损坏/缺失字段容忍、自定义 `--days`、按月分片、
manifest id 清单与 sha256 可校验（含篡改失败）、导出后主文件 sha 不变、
导出只含任务与消息、拒绝无 `--force` 覆盖、dry-run 不写文件。

## 8. 总管验收步骤

1. 测试独立复跑：取回 `task-631/tests/test_archive_cold_data.py` 与
   `task-631/archive-cold-data.py` 放同一目录，`python3 -m unittest discover -s tests -v`，
   应 16 项全过（只需 Python 3 标准库）。
2. 真实文件副本上跑 `--dry-run`：按第 5 节第 1 步在 A7A 上对副本跑，
   段总数（任务/消息/事件/文件数）应与当时 `bus_status` 一致；
   以当前“全部记录只有 7 天历史”为准，可归档应为 0 条、全部记录落在 `0–6d` 档。
   若可归档非 0 或总数对不上，先不要导出，把 dry-run 输出贴回任务里复核。
3. `--export` 在合成文件上跑通且主文件原样不动：第 7 节数字可复现
   （用本地合成生成器或直接以 dry-run 的 334 条为准；总管也可自造一份小文件验证）。

## 9. 未解决的问题

- 真实文件副本上的 `--dry-run` 尚未跑（需总管在 A7A 上执行，本机无权访问真实文件）；
  第 8 节第 2 步是本轮唯一的待总管闭环项。
- 回滚脚本 `restore-archive.py` 按第 6 节只写了方案，未交付实现——它是删除轮的交付物，
  本轮 `--export` 不删数据，不需要它。
- 归档文件的 console 只读查看入口（#626 原文“或先只留文件、查看后补”）未做；
  本轮先只留文件。
