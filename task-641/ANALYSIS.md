# 任务 #641 分析：GhostBus 服务端支持迁出引用读取

## 目标与范围

只做服务端读取支持：让现网 core.mjs 认识 #637 迁出工具写下的 ref 记录
`{ref, sha256, bytes, migratedAt}`（无 `text`）。不做现网迁出、不重启现网
ghostbus、不动现网数据文件。`tools.mjs` 无需改动：MCP 层只调用 core 的
`getFile/fileHistory/listFiles/putFile/restore` 等方法，签名未变；`getFile`
仍返回 `{path, text, ...}`，只对 ref 记录多带 `migrated/sha256/bytes` 字段。

基线：`core-live-20261208-633.mjs`，解码 79384 字节，
sha256 `7bb862374ff786efaec4092026a3e8b385a8f0baea989c2046378366e8b3c238`，
取回后已核对一致才动手。补丁 `core-ref-read.patch` 对该基线干净应用，
应用后文件与随附的完整 `core.mjs` 字节一致，`node --check` 通过。

## 改动面（补丁，约 150 行）

- `validateSnapshot`：接受 ref 记录；`text` 与 `ref` 共存时按 text 校验。
- 新增 `_resolveFileText(f, path)`：text 直接返回；ref 记录从 sidecar 目录
  读回原文并核对 sha256 与字节数。
- `_getFile`：ref 记录返回解析后的 text，另带 `migrated:true/sha256/bytes`；
  不暴露原始 sidecar 文件名。
- `_listFiles`：ref 记录返回存储的 sha256/bytes，带 `migrated:true`，不读原文。
- `_fileHistory`：ref 记录的 current 为 `{migrated:true, sha256, bytes, ...}`，
  无 `text` 键，不伪造；history 条目按原样返回。
- `_putFile`：覆盖 ref 记录时新记录为纯 text（去掉 ref/sha256/bytes/migratedAt）；
  history 快照保留原 ref 条目；#498 同名检查沿用存储的 sha256 作既有值。
- `JournalStore`/快照读写：无改动——文件条目是不透明 JSON，透传即可，压实已验证。
- 附带：`_search` 与 `_updateCapsule` 原先对无 text 条目会抛 `TypeError`
  （`f.text.slice` / `.text` 为 undefined），现已做 ref 兼容；对 text 文件
  行为不变。

## 设计取舍

### 1. sidecar 目录约定

数据文件同目录下的 `sidecars/`，从 store 的数据文件路径派生
（`path.join(path.dirname(store.file), 'sidecars')`），不得写死绝对路径。
实现仿照既有的 `resolveSlowCallsFile`（慢调用 JSONL 日志同款约定），并留
`opts.sidecarsDir` 覆盖项作测试缝与运维旋钮。

**部署注意**：#637 工具的 `--sidecar-dir` 必须指向该 `sidecars/` 目录，
服务端才能找到文件；指向别处时读回会报 `SIDECAR_MISSING`，属配置问题
而非数据损坏。`MemoryStore` 没有数据文件，故无 sidecar 目录：ref 记录
仍可列出与校验，但读原文报 `SIDECAR_UNAVAILABLE`（code 映射为 HTTP 500
类，见下）。

### 2. text 与 ref 共存：text 为准

一条记录同时有 `text` 与 `ref` 时，一律按 text 处理：校验按 text 通过，
`_getFile` 直接返回 text 且不碰 sidecar，`_listFiles` 报 text 的 sha/bytes。
理由：text 是权威当前内容，ref 是迁出工具留下的旧指针；读 text 不需要
sidecar 在场，迁出工具中途失败留下的半截状态也不会挡住读取。
`putFile` 成功写入后，陈旧的 ref 字段随整条记录被替换掉（见 3）。

### 3. putFile 覆盖与 #498 同名检查：不绕过

#498 的同名检查仍对 ref 记录生效，既有值取存储的 `sha256`
（即 `listFiles` 报的那个值）。因此：

- 与迁出原文**字节相同**的重传可通过，记录转为纯 text，history 里留一条
  原样 ref 条目，sidecar 文件本身**不删除**；
- **不同内容**的覆盖被拒，报 `CONFLICT` 并写明既有 sha256，与 text 文件
  的行为完全一致。

没有为 ref 记录开绕过 #498 的口子：那条检查是防 stale worker 静默覆盖的
安全规则，本任务书未要求动它。如总管希望提供一条“用新内容替换已迁出
文件”的写路径，应另开任务（例如先 `migrate-back` 再写，或显式 force 参数）。

### 4. 孤儿 sidecar 的处理

`putFile` 把 ref 记录转为 text 后，sidecar 文件留在磁盘上，由迁出工具
管理（#637 的 `ghostbus-migrate-manifest.json` 是清理依据；`migrate-back`
只在恢复成功后删 sidecar）。服务端不删，理由：服务端不知道该 sidecar
是否还被别的快照、备份或 history 里的 ref 条目引用——删了就是不可逆
的数据丢失，而留着只是占磁盘。

注意同一原因：**history 里的 ref 条目是长期引用**。`putFile` 写 history
时 ref 条目按原样保留（不转 text、不丢弃），所以清理 sidecar 之前必须
确认没有 history 条目还在引用它；只看 current 记录是不够的。

### 5. 校验严格程度（状态是不受信输入）

`isFileRefRecord` 要求：`ref` 为裸文件名（只允许字母数字 `._-`，拒绝
`..` 与 `/`，拒绝绝对路径——快照可由外部导入，`../` 会让读路径走出
sidecar 目录）；`sha256` 为 64 位 hex；`bytes` 为非负整数；
`migratedAt` 若存在须为字符串（可省略，兼容旧写出）。校验失败的记录
在 `validateSnapshot` 被拒，在读路径上报 `BAD_FILE`（HTTP 400），
不静默按坏数据处理。

### 6. 读不到原文时不返回任何内容

sidecar 缺失 → `SIDECAR_MISSING`；sha 不符 → `SIDECAR_CHECKSUM`；
字节数不符 → `SIDECAR_CHECKSUM`；不可读 → `SIDECAR_UNREADABLE`。
一律抛错，不返回截断或错误内容；错误信息只含路径与摘要，不含原文。
sha 比对用 `crypto.timingSafeEqual`（沿用既有 `hashEqHex`）。
`SIDECAR_*` 在 `statusForError` 中映射为 500（存储故障类，与 `STORE_*` 同级）。
附带说明：sha 对上即字节与迁出时完全相同，而迁出原文必为合法 UTF-8
文本，因此无需再做严格 UTF-8 校验。

### 7. listFiles 不读原文

返回存储值即可，两个理由：性能（迁出的就是大文件，每次 list 都读原文
不可接受）；健壮性（sidecar 缺失/损坏时 list 仍可用，见测试 5）。

## 已知限制

- `_search` 不索引 sidecar 内容：ref 记录只按路径匹配，不返回 excerpt
  （读原文做全文索引会把大文件读回内存，且与“list 不读原文”的取舍相悖）。
  如需内容搜索，应由迁出工具维护索引或先 `migrate-back`。
- `validateSnapshot` 不校验 history 条目（与基线一致：history 条目从不校验）。
  history 里的 ref 条目由 `putFile`/`updateCapsule` 原样写回，不经校验。
- `board` 只用路径与更新信息，不受 ref 记录影响，无需改动。
- `deleteFile` 删除的是记录本身，不删 sidecar（同第 4 条，由迁出工具管理）。

## 复跑方法

```sh
# 1. 取基线并打补丁（或直接用随附的完整 core.mjs）
cp core-live-20261208-633.mjs core.mjs   # 基线文件需自行取回
patch -p1 < core-ref-read.patch
node --check core.mjs

# 2. 跑测试（默认测 ./core.mjs；GB_CORE 可指向另一份 core）
node --test tests/test_ref_read.mjs
# 同套跑基线（应为 14 失败 / 1 通过，见下）：
GB_CORE=./core-live-20261208-633.mjs node --test tests/test_ref_read.mjs
```

测试只用 Node.js 标准库与核心模块，每个测试用全新临时目录
（数据文件 + `sidecars/`），不写真实数据文件，不联网，不起 GhostBus 进程。

## 验收对照

| 验收项 | 结果 |
|---|---|
| 新测试不少于 10 项 | 15 项，见 `tests/test_ref_read.mjs` |
| ref 读取返原文 | 测试 2 通过（含 CJK/emoji 的 UTF-8 原文） |
| sha 不一致报错 | 测试 3 通过（`SIDECAR_CHECKSUM`，错误不含原文） |
| sidecar 缺失报错 | 测试 4 通过（`SIDECAR_MISSING`） |
| listFiles 不读原文且数值正确 | 测试 5 通过（先删 sidecar 再 list） |
| history 标注 | 测试 6、14 通过 |
| putFile 覆盖去引用 | 测试 7、9 通过（字节相同重传转 text；不同内容见下） |
| 校验接受 ref | 测试 1、13、15 通过 |
| text 与 ref 共存规则 | 测试 9 通过（text 为准，sidecar 可完全不存在） |
| 普通 text 文件行为不变 | 测试 10 通过（且在基线上也通过） |
| 同套跑基线对应项失败 | 基线：14 失败 / 1 通过（仅测试 10 通过）；补丁后：15/15 通过 |
| 补丁对基线干净应用 | `patch --dry-run` 通过，应用后文件与随附 `core.mjs` 字节一致 |
| node --check 通过 | 通过（补丁后文件与测试文件） |
| 夹具与测试同批交付 | `tests/fixtures/state-with-refs.json` + `tests/fixtures/sidecars/` |
