# 任务 #830：fleet_send 取回口径默认回落本仓库密钥

## 改了什么

取回口径的默认凭证回落统一为一条规则（三份文件一致）：

1. 显式环境变量 `FLEET_BUS_KEY_FILE` / `FLEET_BUS_TOKEN_FILE`（非空）优先；
2. 否则默认用脚本旁本仓库的 `relay-key.txt` 与 `chovy-agent-token.txt`；
3. 凭证文件缺失/为空时明确报错（消息只有路径与补救办法，不含凭证值），不静默用错、不抛裸 `FileNotFoundError`。

| 文件 | 改动 |
| --- | --- |
| `fleet_ws.py` | `DEFAULT_BUS_KEY_FILE` / `DEFAULT_BUS_TOKEN_FILE` 由 `~/workspace/muse-fleet/relay-key.txt` 与 `~/workspace/muse-fleet/worker-token.txt` 改为脚本旁的 `relay-key.txt` / `chovy-agent-token.txt`（新增 `HERE`）；`--fallback-bus` 说明文字同步更新。`_bus_config()`（环境变量优先）与 `read_bus_credentials()` 的报错逻辑未动。 |
| `fleet_send.py` | import 时的两行裸 `open(...)` 改为 `_bus_credential_files()` + `_read_bus_credentials()` + `BusCredentialError`：环境变量优先，否则脚本旁仓库文件，缺失/为空报明确错误。`KEY` / `TOK` 仍为模块级变量，其余守门、查重、派发逻辑一字未动。 |
| `fleet_file.py` | 同上（`mcp()` 用的 `KEY` / `TOK` 不变，其余取回/上传逻辑一字未动）。 |

背景：旧默认找 `worker-token.txt`（本仓库无此名），取回中转自有存储的交付件时须显式设环境变量否则失败。`fleet_send.py` / `fleet_file.py` 旧版连环境变量覆盖都没有，仓库缺文件时 import 直接抛裸 traceback。

## 基线核对

基线取自中转共享区（`.b64` 解码后核对），并经 fleet-ws 双路复核，同 sha：

| 文件 | 字节数 | sha256 |
| --- | --- | --- |
| `fleet_send.py` | 102453 | `a2e605b3703ff1957b4fc12b4a11c9f0e9924dab85750ad38ec5952db6d8b663` |
| `fleet_file.py` | 31158 | `59be14ed3178dff9ece52dc47781a35a71fb8fb79a833b9bf43e89def7a542f5` |
| `fleet_ws.py` | 23023 | `408758955752aead30acaa8ab6657584c830f219cf9bf47924e92ed4fbeec641` |

## 新测试（14 项，全过）

`tests/test_bus_credential_fallback_830.py`（离线、标准库、虚拟凭证文件、不联网）：

- `fleet_ws`：默认 key/token 文件为脚本旁 `relay-key.txt` / `chovy-agent-token.txt`（且不含 `worker-token`）；环境变量覆盖优先；缺失文件与空文件报明确错误且消息不含令牌值（5 项）。
- `fleet_send`：默认文件为脚本旁仓库文件；环境变量覆盖优先；key/token 缺失报明确错误且不含令牌值；模块 `KEY` / `TOK` 与虚拟文件内容一致（5 项）。
- `fleet_file`：同上（4 项）。

同套测试跑基线：14 项中 9 项不通过（2 项 FAIL + 7 项 ERROR），符合“至少 3 项失败”。

## 既有测试

- `tests/test_fleet_ws_fallback_bus.py`（#680）+ `tests/test_fleet_ws_fallback_b64.py`（#685，见下）：16 项，改后版与基线版均全过。
- `fleet_send` / `fleet_file` 既有套件（#628 等 14 个文件，122 项）：改后版 120 项过，与基线版结果完全相同；2 项失败是 #628 测试里写死的旧版用法文字断言（`test_help_contains_correct_format`、`test_rejection_prints_correct_usage`），与本次改动无关，基线同样失败。

### 附带：`test_fleet_ws_fallback_b64.py` 第 7 项已更新

旧断言“fleet-ws 路径 .b64 文件原样返回”已过期：现行 `fleet_ws.py` docstring 写明“.b64 结尾的文件在两路都先 base64 解码再写盘与打印；解码失败明确报错退出，不写坏文件”，基线版跑旧断言同样失败（#685 版通过是因为当时只有回落路径解码）。第 7 项改为断言 fleet-ws 路径自行解码且不调中转（核心意图不变），并新增第 7b 项断言 fleet-ws 路径非法 base64 时明确报错、不写坏文件、不调中转。更新后的套件在基线版上同样 16 项全过，证明该更新与 #830 的代码改动无关。

## 现网验收（2026-12-10 07:20–07:22 UTC）

不设环境变量，用改后版取回中转自有存储的交付件（#829 同款：`task-829/docs/ui-design.md`，fleet-ws 侧 404）：

- `fleet_ws.py get --fallback-bus`：`source: bus`，23235 字节，sha256 `e928135932ca9aef29df132aae8b3385fff3611f9f87cf8edb5108ca9251f8d0`，与 #829 交付记录一致；重复跑 2 次均成功。
- `fleet_file.py get`：写盘 23235 字节，同 sha，`raw: true`。
- 显式变量仍优先：`FLEET_BUS_KEY_FILE` / `FLEET_BUS_TOKEN_FILE` 指到不存在的文件时回落报错并点名该路径；指到有效的 worker-02 凭证文件时回落成功。
- 输出与报错里均不出现令牌明文（程序核对通过）。

注：

- 仓库检出里的 `relay-key.txt` 旧副本（2026-12-08）已过期——只读核对确认它配当前凭证调用失败；现网验收用的是当前工作区密钥以 `relay-key.txt` 之名放在脚本旁，`chovy-agent-token.txt` 旧副本只读核对仍有效。仓库里的旧 `relay-key.txt` 副本需总管更新，不在本任务内。
- 现网验收第一轮 `fleet_ws.py get --fallback-bus` 曾出现一次未走回落直接报 fleet-ws 404 的情况，同一命令随后 3 次均成功，未能复现，原因未定位，暂记为偶发，供复核留意。

## 交付清单

| 共享区路径 | 字节数 | sha256 |
| --- | --- | --- |
| `task-830/fleet_send.py` | 104092 | `79c9fd5b0b2a16da68ab28de48b8e56750ec27f16e3625607d8a46f515cd2fb4` |
| `task-830/fleet_file.py` | 32797 | `412e4bc2f924ca909b739aa89683d186e7a2918ba9b10a22677d189ec574f688` |
| `task-830/fleet_ws.py` | 23385 | `d851eb36092c1b33efbfb83cd1e86c0c52f75dde65e09e7cb468cc67ae5a25c7` |
| `task-830/tests/test_bus_credential_fallback_830.py` | 8402 | `38ce63bad5846d8ac6957803b38cc2a9f892eb44337cf354cb468f64be7e7a13` |
| `task-830/tests/test_fleet_ws_fallback_b64.py` | 10536 | `4185ce2978539b85cf47bc84bccfeb62e020dccb5ef50e6b08c9bcf23f7eaa2d` |
| `task-830/README-830.md` | （见上传记录） | （见上传记录） |

以上六份均已上传中转共享区并读回核对 sha 一致。
