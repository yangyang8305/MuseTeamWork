# 任务 #714 — 共享工作区写入时密钥扫描告警

## 基线说明（重要）

任务正文说基线在共享工作区 `fleet-ws-v81.mjs.b64`（9570 字节，sha256 前缀
`51b4e806`）。实际取用时该文件在共享工作区根目录返回 404，逐个查了全部顶层
目录（task-*/、tests/、docs/、scripts/、.versions/ 等）均无此文件。
改用本机仓库副本 `work-607b/repo/fleet-ws-orphan-fix.mjs` 作基线：字节数 9570、
sha256 `51b4e806b0f9b5c7ab590ccfb055ede1b48d30327f1297eb16a455ca34043792`，
与任务给出的尺寸与 sha 前缀逐字一致（即仓库根 `fleet-ws.mjs` 现网版）。
本任务的 diff 均以该文件为准。

## 实现口径

服务端 `fleet-ws-v82-scan.mjs`（基线 + 扫描，diff 只动扫描相关处）：
- `PUT /files/` 写入时扫描请求体（UTF-8 解码后），四类特征：
  - `aws-access-key`：`AKIA` 开头 20 位（`AKIA` + 16 位大写字母/数字）
  - `github-token`：`ghp_` 开头，后接 36 位以上字母/数字
  - `private-key`：`-----BEGIN (RSA|OPENSSH|EC|PGP) PRIVATE KEY-----`
  - `slack-token`：`xox[baprs]-` 开头
- 命中只告警、不拦截：写入照常成功（200，内容逐字节一致）；扫描或记
  录失败只记日志，绝不影响写入。
- 命中记录持久化：工作区根目录 `.scan-secret-hits.json`（JSON 数组，每条
  `{at, path, features, size}`；只存特征名与路径，不存密钥值与文件内容；
  最多保留最新 500 条）。fleet-ws 与控制台同在一台设备、共用同一工作区
  根目录（`FLEET_WS_ROOT` == 控制台 `WS_ROOT`），控制台直接读该文件。

控制台补丁 `server-scan-alerts-714.patch`（对仓库副本 `server.mjs` 的
unified diff，4 个 hunk，部署前请先与现网控制台 `server.mjs` 核对行号）：
1. 新增 `SCAN_HITS_FILE`（`WS_ROOT/.scan-secret-hits.json`）与
   `MAX_SCAN_ALERTS = 50`（`/api/alerts` 最多展示最新 50 条命中）。
2. `alertFingerprint`：自带 `fingerprint` 的告警直接用它做去重键，使
   不同路径/时间的命中在告警历史里各成一条；其余告警沿用旧规则。
3. `readScanHits()` + `computeAlerts()`：每条命中在 `/api/alerts` 出一条
   warning（见下“告警形状”）；命中文件缺失/损坏时视为空，不报错。
4. `listAudit()`：`/api/audit` 除 `audit.json` 外并入命中记录
   （`action: "scan.secret-hit"`，见下“审计形状”），按时间倒序。

## 告警形状（控制台 GET /api/alerts）

```json
{
  "level": "warning",
  "kind": "scan.secret-hit",
  "agent": "fleet-ws",
  "fingerprint": "warning:scan.secret-hit:<path>:<at>",
  "title": "共享工作区文件 <path> 疑似含密钥（<特征名1>、<特征名2>）",
  "detail": "写入于 <at>，文件 <size> 字节，命中特征：<特征名1, 特征名2>；写入未拦截，仅告警，请检查并轮换相关密钥。",
  "at": "<at>"
}
```

## 审计形状（控制台 GET /api/audit）

```json
{ "at": "<at>", "actor": "fleet-ws", "action": "scan.secret-hit",
  "target": "<path>", "detail": "命中特征：<特征名1>、<特征名2>；文件 <size> 字节" }
```

## 交付文件（共享区 task-714/ 下）

| 文件 | 形式 |
| --- | --- |
| `fleet-ws-v82-scan.mjs.b64` | 服务端整文件 base64 编码后传 |
| `tests/test_fleet_ws_scan.mjs` | 原文（12 项） |
| `tests/test_console_scan_alerts.mjs` | 原文（5 项） |
| `server-scan-alerts-714.patch` | 原文（控制台补丁） |
| `README-714.md` | 原文本文件 |

## 测试复跑

```sh
base64 -d fleet-ws-v82-scan.mjs.b64 > fleet-ws-v82-scan.mjs
node --check fleet-ws-v82-scan.mjs
node --test tests/test_fleet_ws_scan.mjs tests/test_console_scan_alerts.mjs
```

- fleet-ws 测试 12 项：四类特征各命中、正常文件不命中、AKIA 短一位不
  命中、ghp_ 短 token 不命中、多特征同一文件只记一条、命中不拦截写入、
  命中记录不含密钥值、重启后命中记录仍在。
- 控制台测试 5 项：`/api/alerts` warning 形状与特征名、fingerprint
  区分不同命中、`/api/audit` 有 `scan.secret-hit` 记录、无命中文件时
  无告警、命中文件损坏时 `/api/alerts` 仍 200。
- 控制台测试需要一份 `server.mjs`：放补丁同目录，或设环境变量
  `FLEET_CONSOLE_SERVER_SRC` 指向它；补丁以仓库副本生成，部署前请核
  对现网版本行号。

## 部署（总管下一轮）

1. 把 `fleet-ws-v82-scan.mjs` 部署为现网 fleet-ws 服务并重启。
2. 把 `server-scan-alerts-714.patch` 打到现网控制台 `server.mjs` 并重启
   控制台（先 `patch --dry-run` 核对）。
3. 端到端验证：往共享工作区写一个含假 AKIA（如 `AKIAIOSFODNN7EXAMPLE`）
   的文件，确认写入成功、控制台 `/api/alerts` 出现对应 warning、
   `/api/audit` 出现 `scan.secret-hit`。
