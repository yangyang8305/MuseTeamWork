# 故障诊断包一键导出（diag_bundle.py）

一条命令导出可带走的离线诊断包：round_check2 输出、三服务状态、最近告警与
审计摘要、任务计数、版本号，以及异常共现、历史分层保留、审计敏感值扫描、
冒烟双向核对、归档触发判定五节可选摘要，脱敏后打包，附清单与 sha256。

## 命令

```bash
# 导出到目录
python3 diag_bundle.py --out ./diag-20261211

# 导出为 zip
python3 diag_bundle.py --out ./diag-20261211.zip

# 输出已存在时默认拒绝覆盖；确认要覆盖包内同名件才加 --force
python3 diag_bundle.py --out ./diag-20261211 --force

# 查看全部参数（与下表一致）
python3 diag_bundle.py --help
```

参数表（与 `diag_bundle.py --help` 一致）：

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `--help` | — | 显示帮助并退出（argparse 自动提供） |
| `--out` | 必填 | 输出目录或 `.zip` 路径 |
| `--force` | 关 | 输出已存在时覆盖包内同名件（默认拒绝覆盖） |
| `--console-url` | `http://100.126.115.63:8380` | 控制台地址（state/alerts/audit 只读接口） |
| `--bus-url` | `http://100.126.115.63:8377` | 中转 ghostbus 地址 |
| `--fleet-ws-url` | `http://100.126.115.63:8378` | fleet-ws 地址 |
| `--host` | `100.126.115.63` | 三服务端口探测主机 |
| `--timeout` | `15` | 单次请求超时（秒，须为正） |
| `--alert-limit` | `20` | 告警摘要条数上限（不能为负） |
| `--audit-limit` | `20` | 审计摘要条数上限（不能为负） |
| `--round-check` | 脚本同目录 `round_check2.py` | round_check2.py 路径 |
| `--cooccur` | 自动探测 `anomaly-cooccur-latest.json` | `anomaly_cooccur_scan.py --json` 输出文件路径；先当前目录、再脚本同目录；缺失/坏数据时该节标 unknown，不影响退出码 |
| `--retention-result` | 自动探测 `history-retention-latest.json` | `history_retention_check.py --json` 输出文件路径；先当前目录、再脚本同目录；缺失/坏数据时该节标 unknown，不影响退出码 |
| `--audit-scan` | 自动探测 `audit-sensitive-latest.json` | `audit_sensitive_scan.py --json` 输出文件路径；先当前目录、再脚本同目录；缺失/坏数据时该节标 unknown，不影响退出码；包内只带计数，findings 明细不进包 |
| `--smoke-file` | 自动探测 `smoke-latest.json` | 冒烟双向核对约定文件路径；先当前目录、再脚本同目录；缺失/坏数据/sha 格式坏时该节标 unknown，不影响退出码；包内只带字节数与 sha，冒烟正文不进包 |
| `--archive-trigger-file` / `--archive-trigger` | 自动探测 `archive-trigger-latest.json` | 归档触发判定约定文件路径（两名同义）；先当前目录、再脚本同目录；缺失/坏数据/字段畸形时该节 decision 标 unknown，不影响退出码；包内只带 decision、连续次数 x/y、最近 level 与判定时间 |
| `--bus-key-file` | 见下 | 中转 key 凭证文件路径 |
| `--bus-token-file` | 见下 | 成员 token 凭证文件路径 |
| `--fleet-ws-token-file` | 见下 | fleet-ws 令牌凭证文件路径 |

可选节文件参数（`--cooccur` / `--retention-result` / `--audit-scan` /
`--smoke-file` / `--archive-trigger-file`）显式给了就只认该路径，不回退
自动探测；未给时按上表约定文件名先当前工作目录、再脚本同目录探测，
存在才读。脚本只读这些文件，不调用产生它们的扫描/核查/判定脚本。

凭证只在运行时从文件读、只用于探针鉴权头。默认按 round_check2 口径找：
环境变量 `BUS_KEY_FILE` / `BUS_TOKEN_FILE` / `FLEET_WS_TOKEN_FILE` 优先，
否则脚本旁的 `relay-key.txt`（或 `bus-key.txt`）、
`chovy-agent-token.txt`（或 `worker-token.txt`）、
`fleet-ws-token.txt`（或 `~/fleet-ws-token.txt`）。
找不到凭证不报错：探针不带鉴权头，HTTP 状态照实记录（如 401）。
代理推导与 round_check2 一致：从 `HTTPS_PROXY` 取 host、走 3130 端口。

## 包内结构总览

包内共 11 件：`manifest.json`、`round_check2.txt`、`services.json`、
`alerts.json`、`audit.json`、`state-summary.json`、`cooccur.json`、
`retention.json`、`audit-scan.json`、`smoke.json`、`archive-trigger.json`。
前六件为核心节，取不到时包仍生成但标 partial、退出码 1；后五件为可选节，
取不到/坏数据时标 unknown，不置 partial、不影响退出码。下面逐节说明
每节的文件名、数据来源、对应的 manifest 字段与 unknown 口径。

### `manifest.json`（清单）

- 数据来源：脚本自身生成，汇总其余各节结果。
- manifest 字段（全量）：`generated_at_jst`、`generated_at_utc`（生成时间
  JST 与 UTC）、`tool`（固定 `diag_bundle.py`）、`versions`（控制台
  html/server 版本号，能取到时，取不到为 `null` 不编造）、`task_counts`
  （任务计数，取不到为 `null`）、`round_check_exit`（round_check2 退出码，
  跑不起来为 `null`）、`cooccur_status`、`cooccur_window_count`、
  `cooccur_max_kind_count`、`retention_status`、`retention_over_count`、
  `audit_scan_status`、`audit_scan_finding_count`、`audit_scan_file_count`、
  `smoke_status`、`smoke_verdict`、`smoke_member`、
  `archive_trigger_status`、`archive_trigger_decision`、
  `archive_trigger_consecutive_warn_or_above`、
  `archive_trigger_required_consecutive`、`archive_trigger_latest_level`、
  `archive_trigger_at`、`credentials_available`（三类凭证是否取到，只记
  布尔、不记值）、`availability`（逐件 `ok`/`note`）、`partial`
  （核心节是否有取不到）、`files`（包内每件文件名/字节数/sha256；清单
  自身自引用不自哈希，条目 `bytes`/`sha256` 为 `null` 并注明）。
- unknown 口径：manifest 本身不标 unknown；各可选节未知时其
  `*_status` 为 `unknown`、计数类字段为 `null`（归档触发的
  `archive_trigger_decision` 同样为 `unknown`），详见各节。

### `state-summary.json`（控制台状态摘要）

- 数据来源：控制台 `/api/state` 只读接口。内容：seq、任务计数、版本号
  及来源、共享区文件计数、成员在线状态。版本号取共享区根目录清单中
  `server-v<N>.mjs.b64` / `console-v<N>.html.b64` 的最大 N。
- manifest 字段：`versions`、`task_counts`，及
  `availability["state-summary.json"]`。
- unknown 口径：核心节，不用 unknown；接口不可达/非 200 时本件写
  `available: false` 与 error，`versions` 各为 `null`、`task_counts`
  为 `null`，`partial` 为 `true`、退出码 1。

### `services.json`（三服务状态）

- 数据来源：对三服务（8377 ghostbus / 8378 fleet-ws / 8380
  fleet-console）做端口监听、TCP 耗时、HTTP 状态、HTTP 耗时探测；
  探针口径同 round_check2 ③（ghostbus `/api/events?limit=1` 期望 200，
  fleet-ws 探针文件期望 404，控制台 `/api/state` 期望 200）。
- manifest 字段：无专属计数字段，只进 `availability["services.json"]`
  与 `partial`。
- unknown 口径：核心节，不用 unknown；任一服务端口/HTTP 状态与预期不符
  时该服务 `ok: false`（连不上时 `http_status`/`http_ms` 为 `null` 并记
  error），`partial` 为 `true`、退出码 1。

### `alerts.json`（最近告警摘要）

- 数据来源：控制台 `/api/alerts`。内容：总数、critical/warning 数、
  `--alert-limit` 条数上限内每条的 level/kind/agent/title/detail
  （截断）/at/fingerprint；只摘要，不整表倾倒。
- manifest 字段：无专属计数字段，只进 `availability["alerts.json"]`
  与 `partial`。
- unknown 口径：核心节，不用 unknown；接口不可达/非 200 时本件写
  `available: false` 与 error，`partial` 为 `true`、退出码 1。

### `audit.json`（最近审计摘要）

- 数据来源：控制台 `/api/audit`。内容：`--audit-limit` 条数上限内每条的
  at/actor/action/target/detail（截断）；只摘要，不整表倾倒。
- manifest 字段：无专属计数字段，只进 `availability["audit.json"]`
  与 `partial`。
- unknown 口径：核心节，不用 unknown；接口不可达/非 200 时本件写
  `available: false` 与 error，`partial` 为 `true`、退出码 1。

### `round_check2.txt`（round_check2 输出）

- 数据来源：调用 `round_check2.py --json`（路径由 `--round-check` 指定，
  默认脚本同目录；只调用、不改它本身），输出原文（脱敏后）加一行
  exit 头。
- manifest 字段：`round_check_exit`，及
  `availability["round_check2.txt"]`。
- unknown 口径：核心节，不用 unknown；脚本不存在或跑不起来时本件写明
  取不到的原因，`round_check_exit` 为 `null`，`partial` 为 `true`、
  退出码 1。round_check2 本身有 FAIL 项不算取不到，其退出码照记。

### `cooccur.json`（异常共现扫描摘要，可选节）

- 数据来源：`anomaly_cooccur_scan.py --json` 的输出文件（`--cooccur`
  指定，或自动探测 `anomaly-cooccur-latest.json`），只读不调用扫描脚本。
  内容：共现窗数、最高种类数、每窗起止（JST）与种类清单。空数组是
  有效结果（扫过、无共现）：`status: ok`、窗数 0，与 unknown 区分。
- manifest 字段：`cooccur_status`、`cooccur_window_count`、
  `cooccur_max_kind_count`，及 `availability["cooccur.json"]`。
- unknown 口径：文件缺失/不存在/JSON 坏/形状不对/读不了/文件名命中
  禁止模式时 `status: unknown` 并写 `reason_category`（`missing` /
  `invalid_json` / `invalid_shape` / `unreadable` /
  `forbidden_filename`），manifest 的 `cooccur_window_count` 与
  `cooccur_max_kind_count` 为 `null`；不置 partial、不影响退出码。

### `retention.json`（历史分层保留核查摘要，可选节）

- 数据来源：`history_retention_check.py --json` 的输出文件
  （`--retention-result` 指定，或自动探测
  `history-retention-latest.json`），只读不调用核查脚本。内容：五类
  （events/alerts/audit/usage/probe）各自体积、记录数、最老时间、是否
  超保留（源 status 为 ok / over / missing / unknown，over 即超保留），
  及超保留类数；包内只留摘要字段，不带源文件 path。
- manifest 字段：`retention_status`、`retention_over_count`，及
  `availability["retention.json"]`。
- unknown 口径：文件缺失/不存在/JSON 坏/字段缺失或形状不对/读不了/
  文件名命中禁止模式时 `status: unknown` 并写 `reason_category`
  （`missing` / `invalid_json` / `invalid_shape` / `unreadable` /
  `forbidden_filename`），manifest 的 `retention_over_count` 为 `null`；
  不置 partial、不影响退出码。注意源数据里单类 status 为 `unknown`
  是核查结果本身，与整节 unknown 不是一回事。

### `audit-scan.json`（审计敏感值扫描汇总，可选节）

- 数据来源：`audit_sensitive_scan.py --json` 的输出文件（`--audit-scan`
  指定，或自动探测 `audit-sensitive-latest.json`），只读不调用扫描脚本。
  内容：扫描文件数、命中总数、按类别计数、判定/生成时间（源文件有则带、
  无则标未知）；只带计数，findings 明细（文件/行号/sha 前缀/命中值）
  一律不进包。零命中是有效结果：`status: ok`、命中数 0，与 unknown 区分。
- manifest 字段：`audit_scan_status`、`audit_scan_finding_count`、
  `audit_scan_file_count`，及 `availability["audit-scan.json"]`。
- unknown 口径：文件缺失/不存在/JSON 坏/形状不对/读不了/文件名命中
  禁止模式时 `status: unknown` 并写 `reason_category`（`missing` /
  `invalid_json` / `invalid_shape` / `unreadable` /
  `forbidden_filename`），manifest 的 `audit_scan_finding_count` 与
  `audit_scan_file_count` 为 `null`；不置 partial、不影响退出码。

### `smoke.json`（冒烟双向核对摘要，可选节）

- 数据来源：冒烟结果约定文件（`--smoke-file` 指定，或自动探测
  `smoke-latest.json`；字段 member / at / sourceBytes / sourceSha256 /
  replyBytes / replySha256 / verdict），只读文件，不跑冒烟、不改源/
  回写文件。包内只带成员、判定时间、源/回写字节数与 sha256、verdict
  （pass/fail），冒烟正文不进包；已校验的 64 位 sha 原样保留，其余
  字段照常脱敏。fail 判定原样带出：`status: ok`、`verdict: fail`，
  与 unknown 区分。
- manifest 字段：`smoke_status`、`smoke_verdict`、`smoke_member`，及
  `availability["smoke.json"]`。
- unknown 口径：文件缺失/不存在/JSON 坏/字段缺失或形状不对/读不了/
  文件名命中禁止模式时 `status: unknown` 并写 `reason_category`
  （`missing` / `invalid_json` / `invalid_shape` / `unreadable` /
  `forbidden_filename`），manifest 的 `smoke_verdict` 与 `smoke_member`
  为 `null`；不置 partial、不影响退出码。sourceSha256 / replySha256
  非 64 位十六进制、或 verdict 非 pass/fail 时同样标 unknown
  （`invalid_shape`），不当 pass。

### `archive-trigger.json`（归档触发判定摘要，可选节）

- 数据来源：`archive_trigger_check.py` 的最近判定文件
  （`--archive-trigger-file` / `--archive-trigger` 指定，或自动探测
  `archive-trigger-latest.json`；字段 at / decision /
  consecutive_warn_or_above / required_consecutive / latest_level），
  只读文件，不调用判定脚本。包内只带白名单字段：decision
  （trigger / no-trigger / insufficient-history / unreadable-history）、
  连续 warn-or-above 次数 x/y、最近 level（ok/warn/critical/null）、
  判定时间；源文件其余字段（如 reason）不进包。
- manifest 字段：`archive_trigger_status`、`archive_trigger_decision`、
  `archive_trigger_consecutive_warn_or_above`、
  `archive_trigger_required_consecutive`、`archive_trigger_latest_level`、
  `archive_trigger_at`，及 `availability["archive-trigger.json"]`。
- unknown 口径：文件缺失/不存在/JSON 坏/字段缺失或畸形（decision 非
  四值、latest_level 非 ok/warn/critical/null、次数非非负整数、at 不可
  解析）/读不了/文件名命中禁止模式时 `status: unknown`、
  `decision: unknown` 并写 `reason_category`（`missing` /
  `invalid_json` / `invalid_shape` / `unreadable` /
  `forbidden_filename`），manifest 的 `archive_trigger_decision` 同样
  为 `unknown`、次数/level/时间字段为 `null`；不置 partial、不影响
  退出码。

连不上现网时包仍生成：取不到的核心件在包内写明不可达原因，
`manifest.json` 的 `availability` 逐件标注，`partial` 为 `true`；
可选节未知只标 unknown，不改变 partial 与退出码口径。

## 脱敏口径

包内不得含任何令牌值、密钥文件内容、成员 token：

- 脚本不收集任何文件（不遍历目录），默认不收集 `*token*` / `*secret*` /
  `*.key` 文件；唯一执行的外部文件是 round_check2.py 本身，路径若命中
  上述模式会被拒绝执行。可选节源文件路径命中上述模式同样不读，标
  unknown（`forbidden_filename`）。
- 凭证值只用于鉴权头，不写进包；且作为已知秘密串从所有包内文本中
  精确抹除。
- 所有包内文本（manifest 除外，它只含哈希与计数）写入前过脱敏过滤：
  `token` / `secret` / `password` / `api-key` / `authorization` /
  `cookie` 等键值对、`Bearer` 串、以及 40 字符以上的疑似令牌长串
  一律打码为 `***REDACTED***`。代价是 round_check2 输出里的长哈希串
  也会被打码——诊断包里不需要原文哈希，包内各件完整性由 manifest 的
  sha256 保证。例外：`smoke.json` 里已校验的 64 位 sha 原样保留。
- JSON 里键名含 token/secret/password/api-key 的字段整值打码。
- `audit-scan.json` 只带计数、findings 明细不进包；`smoke.json` 只带
  字节数与 sha、冒烟正文不进包；`archive-trigger.json` 只带白名单字段。

## 退出码

三者可区分：

| 退出码 | 含义 |
| --- | --- |
| `0` | 全部核心节取到，包已生成（round_check2 本身有 FAIL 项不算取不到，其退出码记在 manifest 的 `round_check_exit`；可选节 unknown 也不影响） |
| `1` | 部分核心节取不到（某件不可达/缺失/服务状态与预期不符），包已生成，`partial` 为 `true` |
| `2` | 参数错误（缺 `--out`、输出已存在且未加 `--force`、条数上限为负、超时非正等），未生成包 |

重复导出默认不覆盖旧包（退出码 2）；加 `--force` 才覆写包内同名件，
不删除目录里的其他文件。

## 什么时候用

- 出故障要把现场发给不在同一网络的人排查时：导出一个包发过去，
  对方不用连现网就能看三服务状态、告警、审计和 round_check2 全项结果。
- 部署/改版前后各导一个包，事后用 manifest 的版本号、任务计数和
  各件 sha256 比对差异。
- 值班交接、事故复盘留档：包内每件有 sha256，可验证未被改动。

## 与诊断快照页的区别

诊断快照页在控制台里在线看，数据是实时的、看完就过；本包是离线文件，
可带走、可附工单、可长期留档与事后比对。快照页回答「现在怎么样」，
诊断包回答「出事那一刻是什么样」。

## 文档核对

`check_diag_bundle_docs.py` 只读核对本文是否跟上脚本：静态解析
`diag_bundle.py`（不执行它）的节文件名、manifest 字段与参数名，逐项
检查本文是否提及，输出缺失清单。

```bash
python3 check_diag_bundle_docs.py --script diag_bundle.py --doc docs/diag-bundle.md
python3 check_diag_bundle_docs.py --json   # 机器可读输出
```

退出码：全齐 `0`、有缺失 `10`、文件不存在 `1`、参数错 `2`。
`--script` / `--doc` 可覆盖默认路径。给 diag_bundle.py 加新节、新
manifest 字段或新参数时，先补本文再跑核对，全齐才算文档跟上。

## 测试

```bash
python3 tests/test_diag_bundle_901.py
python3 tests/test_diag_bundle_cooccur_907.py
python3 tests/test_diag_bundle_retention_917.py
python3 tests/test_diag_bundle_audit_scan_925.py
python3 tests/test_diag_bundle_smoke_926.py
python3 tests/test_diag_bundle_archive_trigger_1049.py
python3 tests/test_check_diag_bundle_docs_982.py
```

桩网络/桩文件，不连现网、不读真令牌，临时目录走 `tempfile`。
覆盖：清单逐项存在且 sha256 对得上、包内 grep 不到构造的假令牌串、
服务不可达时包仍生成且退出码可区分、manifest 版本号与任务计数、
脱敏打码、参数错误退出码、重复导出不覆盖、摘要条数上限与截断、
round_check2 缺失/有 FAIL 两种情形、zip 输出、禁止收集文件名判定、
三服务探针形状，以及五节可选节（cooccur / retention / audit-scan /
smoke / archive-trigger）各自的正常摘要、unknown 口径与不影响退出码，
和文档核对脚本的全齐/缺失/文件缺失/参数错退出码。


## 越权尝试节（#981）

- 节文件：`forbidden-attempts.json`，数据来源为控制台 `/api/state` 的
  `state.events` 中 `type=forbidden.attempt` 条目，或 `--forbidden-file`
  指定的本地事件 JSON（事件数组、`{events: [...]}`、
  `{state: {events: [...]}}` 三形）。
- 内容：累计计数、近 24 小时计数、最近 10 条（时间倒序，每条只带
  `actor`/`tool`/`target`/`at` 四字段）。
- manifest 字段：`forbidden_status`、`forbidden_total`、
  `forbidden_last24h`（unknown 时计数为 null）。
- unknown 口径：事件源不可达、文件缺失、坏 JSON、形状不对时标
  `status: unknown` 并写 `reason_category`，不置 partial、不改退出码。
- 参数：`--forbidden-file <路径>`，显式给出时只认该路径，不回退控制台。
