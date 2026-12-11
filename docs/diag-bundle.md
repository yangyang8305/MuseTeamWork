# 故障诊断包一键导出（diag_bundle.py）

一条命令导出可带走的离线诊断包：round_check2 输出、三服务状态、最近告警与
审计摘要、任务计数、版本号，脱敏后打包，附清单与 sha256。

## 命令

```bash
# 导出到目录
python3 diag_bundle.py --out ./diag-20261211

# 导出为 zip
python3 diag_bundle.py --out ./diag-20261211.zip

# 输出已存在时默认拒绝覆盖；确认要覆盖包内同名件才加 --force
python3 diag_bundle.py --out ./diag-20261211 --force
```

常用可选参数：

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `--console-url` | `http://100.126.115.63:8380` | 控制台地址（state/alerts/audit 只读接口） |
| `--bus-url` | `http://100.126.115.63:8377` | 中转 ghostbus 地址 |
| `--fleet-ws-url` | `http://100.126.115.63:8378` | fleet-ws 地址 |
| `--host` | `100.126.115.63` | 三服务端口探测主机 |
| `--timeout` | `15` | 单次请求超时（秒） |
| `--alert-limit` | `20` | 告警摘要条数上限 |
| `--audit-limit` | `20` | 审计摘要条数上限 |
| `--round-check` | 脚本同目录 `round_check2.py` | round_check2.py 路径 |
| `--bus-key-file` / `--bus-token-file` / `--fleet-ws-token-file` | 见下 | 凭证文件路径 |

凭证只在运行时从文件读、只用于探针鉴权头。默认按 round_check2 口径找：
环境变量 `BUS_KEY_FILE` / `BUS_TOKEN_FILE` / `FLEET_WS_TOKEN_FILE` 优先，
否则脚本旁的 `relay-key.txt`（或 `bus-key.txt`）、
`chovy-agent-token.txt`（或 `worker-token.txt`）、
`fleet-ws-token.txt`（或 `~/fleet-ws-token.txt`）。
找不到凭证不报错：探针不带鉴权头，HTTP 状态照实记录（如 401）。
代理推导与 round_check2 一致：从 `HTTPS_PROXY` 取 host、走 3130 端口。

## 包内结构

| 文件 | 内容 |
| --- | --- |
| `manifest.json` | 生成时间（JST 与 UTC）、包内每件文件名/字节数/sha256（清单自身自引用不自哈希，条目注明）、控制台 html/server 版本号（能取到时，取不到为 `null` 不编造）、任务计数、round_check2 退出码、各件可用性、是否 partial |
| `round_check2.txt` | 调用 `round_check2.py --json` 的输出（只调用、不改它本身）；脚本不存在或跑不起来时写明取不到的原因 |
| `services.json` | 三服务（8377 ghostbus / 8378 fleet-ws / 8380 fleet-console）端口监听、TCP 耗时、HTTP 状态、HTTP 耗时、预期状态；探针口径同 round_check2 ③（ghostbus `/api/events?limit=1` 期望 200，fleet-ws 探针文件期望 404，控制台 `/api/state` 期望 200） |
| `alerts.json` | 最近告警摘要（控制台 `/api/alerts`）：总数、critical/warning 数、条数上限内每条的 level/kind/agent/title/detail（截断）/at/fingerprint；只摘要，不整表倾倒 |
| `audit.json` | 最近审计摘要（控制台 `/api/audit`）：条数上限内每条的 at/actor/action/target/detail（截断）；只摘要，不整表倾倒 |
| `state-summary.json` | 控制台 `/api/state` 摘要：seq、任务计数、版本号及来源、共享区文件计数、成员在线状态。版本号取共享区根目录清单中 `server-v<N>.mjs.b64` / `console-v<N>.html.b64` 的最大 N |

连不上现网时包仍生成：取不到的件在包内写明不可达原因，
`manifest.json` 的 `availability` 逐件标注，`partial` 为 `true`。

## 脱敏口径

包内不得含任何令牌值、密钥文件内容、成员 token：

- 脚本不收集任何文件（不遍历目录），默认不收集 `*token*` / `*secret*` /
  `*.key` 文件；唯一执行的外部文件是 round_check2.py 本身，路径若命中
  上述模式会被拒绝执行。
- 凭证值只用于鉴权头，不写进包；且作为已知秘密串从所有包内文本中
  精确抹除。
- 所有包内文本（manifest 除外，它只含哈希与计数）写入前过脱敏过滤：
  `token` / `secret` / `password` / `api-key` / `authorization` /
  `cookie` 等键值对、`Bearer` 串、以及 40 字符以上的疑似令牌长串
  一律打码为 `***REDACTED***`。代价是 round_check2 输出里的长哈希串
  也会被打码——诊断包里不需要原文哈希，包内各件完整性由 manifest 的
  sha256 保证。
- JSON 里键名含 token/secret/password/api-key 的字段整值打码。

## 退出码

三者可区分：

| 退出码 | 含义 |
| --- | --- |
| `0` | 全部取到，包已生成（round_check2 本身有 FAIL 项不算取不到，其退出码记在 manifest 的 `round_check_exit`） |
| `1` | 部分取不到（某件不可达/缺失/服务状态与预期不符），包已生成 |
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

## 测试

```bash
python3 tests/test_diag_bundle_901.py
```

桩网络/桩文件，不连现网、不读真令牌，临时目录走 `tempfile`。
覆盖：清单逐项存在且 sha256 对得上、包内 grep 不到构造的假令牌串、
服务不可达时包仍生成且退出码可区分、manifest 版本号与任务计数、
脱敏打码、参数错误退出码、重复导出不覆盖、摘要条数上限与截断、
round_check2 缺失/有 FAIL 两种情形、zip 输出、禁止收集文件名判定、
三服务探针形状。

## 分层保留核查节（#917）
包内含 `retention.json` 节：附带最近一次历史分层保留核查结果
（`history_retention_check.py --json` 输出）。显式传
`--retention-result <文件>` 只认该路径；未传时自动探测约定文件名
`history-retention-latest.json`（先当前工作目录，再脚本同目录）。
manifest 含 `retention_over_count`（超保留类数整数，未知时 null）；
结果缺失/坏 JSON/字段缺失时该节标 unknown 且导出照常成功、退出码不变。
