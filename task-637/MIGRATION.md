# 冷数据归档与大文件迁出：实施与操作手册（任务 #637）

执行：worker-02，2026-12-08。基于 #631 的 `archive-cold-data.py`（dry-run /
export）扩展示全本，新增两步：**archive-apply**（只删 manifest 里已导出且核对过的
记录）与**大文件迁出**（files 里超阈值条目迁出主文件、改存引用）。两者都先 dry-run、
再 `--apply`；都在本地夹具/合成数据文件上开发与测试，**绝不对现网数据文件动手**；
总管随后在 A7A 真实备份副本上跑脚本验证。

交付（共享区 `task-637/`）：

| 文件 | 内容 |
| --- | --- |
| `archive-cold-data.py` | 归档脚本（#631 全功能 + 本轮新增的 `--apply` / `--rollback` / `--migrate` / `--migrate-back`） |
| `tests/test_archive_apply.py` | 新增测试 19 项（见第 6 节） |
| `tests/test_archive_cold_data.py` | #631 回归套件 16 项（原样复制，保障扩展示未破坏旧功能） |
| `MIGRATION.md` | 本文档 |

## 1. 新增功能一览

### 1.1 archive-apply：只删 manifest 里的记录

```
python3 archive-cold-data.py --input ghostbus-data.json \
    --apply --manifest-dir <导出目录> [--backup-dir DIR] [--dry-run]
```

- 先读 `--manifest-dir` 里的 `ghostbus-archive-manifest.json`，并对该目录跑一次
  `--verify`：归档文件 sha256 或 id 清单对不上就**拒绝执行**，一个字都不删。
  manifest 缺失、不是 manifest 格式、或列出本版不归档的段（events/files 等）
  也拒绝。
- 只删 manifest 里列出的任务/消息 id，且只删主文件里**确实存在**的那些；
  其他记录（包括导出后新产生的）一律不动。重复跑是幂等的：第二次删 0 条，
  退出 0。
- 真删之前先对源文件做**逐字节备份**（`--backup-dir`，默认源文件所在目录），
  文件名 `<源文件名>.bak-<YYYYMMDDTHHMMSSZ>`（同秒重复时加 `-2`、`-3` 后缀，
  永不覆盖已有备份），并核对备份 sha256 与删前源文件一致。
- 写回时读入整个源文件对象、只替换 `tasks` / `messages` 两个数组，其他顶层键
  原样保留；写临时文件再原子改名（#560 教训）。
- 删后立即在重读的文件上核对 8 项，任一失败即报错退出（此时源文件已被重写，
  报错信息里给出备份路径，按第 4 节回滚）：
  任务数 / 消息数恰好减少 manifest 总数；事件数不变；files 段逐项指纹不变；
  manifest id 全部消失；顶层键集合不变；其余顶层段原值不变；manifest 仍可
  `--verify` 通过。
- 报告写进导出目录的 `ghostbus-archive-apply-report.json`（删前/删后计数、
  删除与已消失的 id 清单、备份路径与 sha256、8 项核对结果）。源文件 sha256
  与导出时记录的不一致时只记一条警告（说明导出后文件有变化或已跑过一次
  apply），不作为失败——删除仍只按 manifest id 进行。
- `--apply --dry-run` 只打印计划（将删哪些 id、删后计数），不写任何文件、
  不备份、不删记录。

### 1.2 大文件迁出：files 超阈值条目改存引用

```
python3 archive-cold-data.py --input ghostbus-data.json \
    --migrate --sidecar-dir <目录> [--threshold 字节] [--apply] [--dry-run]
```

- 迁出对象：`files[path].text` 的 UTF-8 字节数 **> `--threshold`**（默认 102400，
  即 100 KiB）的条目；恰好等于阈值的不迁。已是引用记录、无 text、非对象等条目
  跳过并记入报告。
- 迁出方式：原文按字节原样写进 sidecar 目录的单个文件，文件名
  `<sha256(路径)前16位>_<原basename>`；主文件里该条目去掉 `text`，改为引用记录：

  ```json
  {"ref": "<sidecar 文件名>", "sha256": "<原文 sha256>", "bytes": <原文 UTF-8 字节数>,
   "migratedAt": "<ISO-8601>", "updatedBy": "...", "updatedAt": "...", "history": [...]}
  ```

  `updatedBy` / `updatedAt` / `history` 等元数据留在主文件里不动。
- 逐项核对：写 sidecar 后立即重算 sha256，必须与迁出前原文 sha256 一致才继续；
  全部写完、重写主文件后，再重读主文件逐项核对引用能解析且 sidecar sha256
  匹配、非迁出条目原值不变、顶层键与非 files 段不变。
- sidecar 目录里另写 `ghostbus-migrate-manifest.json`（路径 → sidecar 文件名 /
  sha256 / 字节数 / 迁出时间），供迁回与审计用。
- **默认是 dry-run**：只 `--migrate` 不加 `--apply` 时只打印候选清单与可迁出字节
  数，不写任何文件；`--migrate --apply` 才真迁。迁前同样先逐字节备份源文件。
- sidecar 文件名已被不同内容占用时拒绝执行（同内容则复用，支持断点续跑）；
  重复跑是幂等的（已迁条目跳过，迁 0 项）。

### 1.3 迁回：引用记录恢复为原文

```
python3 archive-cold-data.py --input ghostbus-data.json \
    --migrate-back --sidecar-dir <目录> [--apply] [--dry-run]
```

- 逐项读 sidecar、核对 sha256 与字节数与引用记录里存的一致，恢复 `text`、
  去掉 `ref` / `sha256` / `bytes` / `migratedAt`；核对通过才写回主文件。
- 任一引用无法安全恢复（sidecar 缺失、sha256 不符、字节数不符、非 UTF-8）
  时**整批拒绝**，主文件不动；`--dry-run` 时报告问题并以退出码 1 提示。
- 恢复成功后删除已迁回的 sidecar 文件，并在 `ghostbus-migrate-manifest.json`
  里把对应条目记入 `restored`（含恢复时间），`entries` 清空；manifest 文件
  本身保留作审计。
- 同样默认 dry-run，`--apply` 才真恢复；恢复前先逐字节备份源文件。
  迁回是迁出的回滚；另有第 4 节的整文件回滚作为第二道防线。

### 1.4 回滚：整文件逐字节恢复

```
python3 archive-cold-data.py --input ghostbus-data.json \
    --rollback --backup <备份文件> [--dry-run]
```

- 把 `--apply` / `--migrate` / `--migrate-back` 前做的备份原样写回源文件
  （临时文件 + 原子改名），写完核对 sha256 与备份一致（逐字节相同）。
- 先校验备份本身是合法的 GhostBus 状态对象（JSON 对象），不是就不恢复；
  `--dry-run` 只打印将恢复的计数，不写文件。

## 2. 使用方法（A7A 真实备份副本上的标准流程）

以下每一步都在**副本**上做；确认无误后，总管再决定是否对真文件执行。
`bus_status` 的数字以操作当时为准（随总线运转漂移）。

```bash
# 0) 准备副本与目录（A7A 上）
cp ~/ghostbus/ghostbus-data.json /tmp/gb-copy.json
mkdir -p /tmp/gb-archive-20261208 /tmp/gb-sidecar /tmp/gb-backups

# 1) 先量后动：dry-run 清单，与当时 bus_status 的四数核对
python3 archive-cold-data.py --input /tmp/gb-copy.json --dry-run
#    任务/消息/事件/文件总数应与 bus_status 一致；可归档集按 --days 30 计

# 2) 导出（不改源文件），并校验
python3 archive-cold-data.py --input /tmp/gb-copy.json --export --out-dir /tmp/gb-archive-20261208
python3 archive-cold-data.py --verify --out-dir /tmp/gb-archive-20261208
#    核对 manifest 总数与第 1 步的可归档集一致；源文件导出前后 sha256 不变

# 3) apply 干跑，再真删
python3 archive-cold-data.py --input /tmp/gb-copy.json --apply --manifest-dir /tmp/gb-archive-20261208 --backup-dir /tmp/gb-backups --dry-run
python3 archive-cold-data.py --input /tmp/gb-copy.json --apply --manifest-dir /tmp/gb-archive-20261208 --backup-dir /tmp/gb-backups
#    真删后核对：bus_status 的任务数、消息数恰好减少 manifest 总数，
#    事件数、文件数不变；再取回几个文件确认内容可读（脚本内部已核对
#    files 段逐项指纹不变，见 apply 报告的 checks.filesUnchanged）

# 4) 大文件迁出干跑，再真迁
python3 archive-cold-data.py --input /tmp/gb-copy.json --migrate --sidecar-dir /tmp/gb-sidecar
python3 archive-cold-data.py --input /tmp/gb-copy.json --migrate --sidecar-dir /tmp/gb-sidecar --apply --backup-dir /tmp/gb-backups
#    真迁后核对：主文件体积应大幅缩小（现网 files 约 97MB，大头是截图 base64）；
#    bus_status 的任务/消息/事件/文件四数全部不变；抽查几个迁出条目：
#    sidecar 文件 sha256 与引用记录一致

# 5) （如需）迁回
python3 archive-cold-data.py --input /tmp/gb-copy.json --migrate-back --sidecar-dir /tmp/gb-sidecar --dry-run
python3 archive-cold-data.py --input /tmp/gb-copy.json --migrate-back --sidecar-dir /tmp/gb-sidecar --apply --backup-dir /tmp/gb-backups

# 6) （如需）整文件回滚到任意一步之前的备份
python3 archive-cold-data.py --input /tmp/gb-copy.json --rollback --backup /tmp/gb-backups/ghostbus-data.json.bak-<时间戳> [--dry-run]
```

**对真文件操作的补充要求（沿用 #631 设计第 6 节）：** 停 ghostbus 服务再动手；
备份除脚本自动做的那份外，另在 A7A 磁盘另一位置留一份独立备份；操作完按
第 3 步的 bus_status 核对通过后再重启服务；核对失败用备份恢复，归档文件与
sidecar 文件本身不动、可反复重试。

## 3. 验收步骤（总管）

1. 测试独立复跑：取回 `task-637/archive-cold-data.py` 与 `task-637/tests/` 放
   同一目录，`python3 -m unittest discover -s tests`，应 35 项全过
   （16 项 #631 回归 + 19 项新增，只需 Python 3 标准库；`-W error::ResourceWarning`
   复跑也干净）。
2. 真实文件备份副本上跑 `--dry-run`：段总数应与当时 `bus_status` 一致；
   以当前“全部记录只有 7 天历史”为准，可归档应为 0 条（先量后动；数据未到
   归档年龄时什么都不动）。若可归档非 0 或总数对不上，先不要导出，把 dry-run
   输出贴回任务里复核。
3. 真实备份副本上跑 `--export` → `--verify` → `--apply --dry-run` →
   `--apply`：计数与报告一致（任务/消息恰好减少 manifest 总数，事件/文件
   不变），`ghostbus-archive-apply-report.json` 里 8 项 checks 全为 true。
4. 真实备份副本上跑 `--migrate`（干跑）→ `--migrate --apply`：主文件体积
   大幅缩小，四数不变；再跑 `--migrate-back --apply`：恢复后与迁前状态
   解析相等（`--rollback` 到迁前备份则逐字节相等）。
5. 回滚抽查：任取一步的备份跑 `--rollback`，恢复后 sha256 与备份一致。

## 4. 回滚方法总表

| 场景 | 回滚方法 | 恢复粒度 |
| --- | --- | --- |
| apply 删错 / 删后核对失败 | `--rollback --backup <apply 前备份>` | 整文件逐字节恢复到删前 |
| migrate 迁错 / 迁后核对失败 | `--migrate-back --sidecar-dir <目录> --apply`（首选，恢复文本）；或 `--rollback --backup <迁前备份>` | 逐条恢复 / 整文件逐字节恢复 |
| migrate-back 恢复失败 | sidecar 未删（恢复成功才删），用 `--rollback --backup <迁回前备份>`；或重新 `--migrate-back` | 整文件逐字节恢复 |
| 归档文件本身损坏 | 归档文件与 manifest 是回滚的唯一事实来源之外的另一份：导出目录另有独立备份时以备份为准；否则重新 `--export --force` | 重新导出 |

注意：`--apply` 与 `--migrate` 的备份默认放在源文件所在目录（`--backup-dir`
可改）；备份文件名带 UTC 时间戳，同秒重复加 `-2`、`-3` 后缀，永不覆盖。
备份文件本身不进 `state.files`，只是磁盘上的普通文件。

## 5. 本轮验证（合成数据，种子 631）

用 #631 的合成文件 `ghostbus-synth.json`（20,656,244 字节；1000 文件含 30 个
0.35–0.9MB base64 截图、603 任务、4002 事件、600 消息，年龄 0–60 天；
`--now` 固定为 2026-12-08T03:00:00Z），在副本上全流程实测：

| 步骤 | 结果 |
| --- | --- |
| `--dry-run` | 任务 603（可归档 145）、消息 600（189）、事件 4002（不归档）、文件 1000 |
| `--export` | 334 条（145 任务 + 189 消息），分片 2026-10（110+142）与 2026-11（35+47）；`--verify` 通过；源文件 sha256 导出前后均为 `21474a60…`（与 #631 实测一致） |
| `--apply --dry-run` | 计划删任务 145、消息 189，删后计数 458 / 411，不写文件 |
| `--apply` | ok，8 项 checks 全 true；任务 603→458、消息 600→411、事件 4002、文件 1000 不变；文件 20,656,244 → 20,442,160 字节；备份 sha256 = 删前源文件 sha256 |
| `--rollback` | 恢复后 sha256 与删前完全一致（`21474a60…`，逐字节相同） |
| `--migrate`（干跑） | 候选 30 项、可迁 17,831,916 字节；其余 970 项跳过 |
| `--migrate --apply` | ok，5 项 checks 全 true；主文件 20,656,244 → 2,740,230 字节；30 个 sidecar 文件逐项 sha256 与原文一致；四数不变 |
| `--migrate-back --apply` | ok；30 项全部恢复且逐项 sha256 匹配；恢复后状态与迁前解析相等；30 个 sidecar 文件已删除，migrate manifest 记入 restored |
| 全流程 | export → apply → migrate → migrate-back → rollback 串联通过；最终 `--rollback` 回到最初字节 |

## 6. 测试说明

`python3 -m unittest discover -s tests`：35 项全过（约 5 秒），含
`-W error::ResourceWarning` 复跑干净。新增 19 项覆盖：

- apply 干跑不写盘；apply 只删 manifest id；apply 保留其余段与全部顶层键；
  apply 备份 sha 与报告文件；apply 拒绝 manifest 缺失；apply 拒绝被篡改的
  归档（先校验 manifest）；apply 幂等（二次删 0 条）；
- rollback 逐字节恢复；rollback 干跑不写盘；rollback 拒绝非法备份；
- migrate 干跑不写盘；migrate 真迁只动大条目、sidecar sha256 逐项一致、
  元数据保留；阈值边界（恰好 100KB 不迁、多 1 字节迁）；migrate 幂等；
- migrate-back 逐字节恢复、sidecar 删除、manifest 记 restored；
  migrate-back 拒绝被篡改的 sidecar；migrate 拒绝 sidecar 文件名冲突；
  migrate-back 干跑不写盘；
- 全流程串联：export → apply → migrate → migrate-back 后状态解析相等，
  再 rollback 回到最初字节。

## 7. 未解决的问题

- 真实文件备份副本上的 `--dry-run` / `--export` / `--apply` / `--migrate`
  尚未跑（需总管在 A7A 上执行，本机无权访问真实文件）；第 3 节是本轮唯一
  的待总管闭环项。
- 归档的 console 只读查看入口（#626 原文“或先只留文件、查看后补”）未做；
  本轮先只留文件。
- events 与 files 本轮仍不进归档（manifest 只有任务与消息）；如将来要归档
  事件，manifest 格式与 `--apply` 需同步升级——当前 `--apply` 遇到 manifest
  里出现其他段的 id 会直接拒绝，不会静默跳过。
