# 任务 #728 README

## 任务

修 `fleet_ws.py` 的 `cmd_get`：fleet-ws 路上取 `.b64` 文件也要先
base64 解码再写盘与核对（与 `--fallback-bus` 路同一口径）。非法
base64 明确报错、不写坏文件；`--sha256` 失配时报错同时打印解码后
sha 与原文 sha。

## 基线

共享区 `fleet_ws-v728.py.b64`（即仓库现行版 `fleet_ws.py`），
解码后 19212 字节，
sha256 `c6088f024924d6d5949519b5ca7e3ab5feeb53d59e2e74f2d9a4b06fd177c126`，
取回解码核对一致后再改。

## 改动（只动 `cmd_get` 的 fleet-ws 路与相关注释）

- 新增共用 helper `_decode_b64(path, body, source)`：两路共用
  （任务 #703 定口径，#728 扩到 fleet-ws 路）。`--sha256` 统一
  核对解码后字节；失配报错里同时打印解码后 sha 与原文 sha；
  解码失败明确报错，不写坏文件。
- fleet-ws 路：取 `.b64` 文件时先经 `_decode_b64` 解码再写盘
  与核对（此前直接把 base64 文本当文件字节写盘）。
- fallback 路：改用同一 `_decode_b64`，行为不变（原内联解码
  逻辑逐行等价替换）。
- 模块 docstring：`.b64` 口径由“fallback 路”改为“两路”。

未动 fallback 路以外的 put/list 逻辑，未部署到 A7A，未改现网文件。

## 测试

只用标准库与本地桩，不连现网、不读真实凭证文件：

- 新测试 23 项，全过：
  - `tests/test_fleet_ws_get_b64.py` 8 项：fleet-ws 路 `.b64`
    取回为解码后原文（stdout／写盘）、非 `.b64` 不变、非法
    base64 明确报错且不写文件、失配不写文件、两路同 sha、
    `--sha256` 对解码后字节核对。
  - `tests/test_fleet_ws_fallback_b64.py` 7 项：fallback 路同
    口径回归（含 fleet-ws 路解码项）。
  - `tests/test_fleet_ws_sha256_b64.py` 8 项：两路失配报错
    同时打印解码后 sha 与原文 sha、大小写不敏感、两路同文件
    同 sha 通过。
- 既有测试 21 项，全过：`tests/test_fleet_ws.py`、
  `tests/test_fleet_ws_fallback_bus.py`。
- 合计 44 项全过：`python3 -m unittest
  tests.test_fleet_ws_get_b64 tests.test_fleet_ws_fallback_b64
  tests.test_fleet_ws_sha256_b64 tests.test_fleet_ws
  tests.test_fleet_ws_fallback_bus`。

### 测试夹具修补（四处 setUp）

新测试与既有 `test_fleet_ws_fallback_bus.py` 的 setUp 只备了
`FLEET_BUS_*` 凭证，未备 `FLEET_WS_TOKEN_FILE`；而 `main()` 进
get/list 前先读共享区令牌（默认
`~/workspace/muse-fleet/fleet-ws-token.txt`），本机该路径无文件，
导致 23 项新测试与既有 fallback 6 项全部报令牌缺失失败。
修法与既有 `test_fleet_ws.py` 同款：在 setUp 里用临时假值文件
置 `FLEET_WS_TOKEN_FILE`（tearDown 按原有 `_env` 表恢复）。
只改测试 setUp，不改被测代码；不读真实凭证。

## 真实共享区文件核对

用真实共享区文件 `server-v84.mjs.b64` 实测两路（不用自造夹具）：

- fleet-ws 路与 `--fallback-bus` 路取回均为解码后 300558 字节，
  sha256 均为
  `fefb06aa8f761b860479fee43837e094536541370005fb00cb618eb20905f72b`，
  与 #730 基线 `server-v84.mjs`（300558 字节）一致。

## 交付文件

| 文件 | 字节 | sha256 |
| --- | --- | --- |
| `task-728/fleet_ws.py` | 19578 | `fad341c7c1410316af4e01a48cb3acff8e6239dcc65fd48070a2e27cd11b7f00` |
| `task-728/tests/test_fleet_ws_get_b64.py` | 11128 | `b5a04e9904c08672246e2560aec1a70c5616193edf44642a00a12f245213591e` |
| `task-728/tests/test_fleet_ws_fallback_b64.py` | 9982 | `19e91af09fe736f4cd5b4c9b652a7d07762d9eab27214cedf6fc4079e2d58336` |
| `task-728/tests/test_fleet_ws_sha256_b64.py` | 11802 | `cfc77317cf85fe09f378c622b2d475309e8a268c83554ff7525160ab461ac451` |
| `task-728/tests/test_fleet_ws_fallback_bus.py` | 10141 | `3002a82b578ff6686ceaf96c17d70da661d34e1f40c10c7f977bf9628bac905c` |
| `task-728/README-728.md` | （见共享区） | （见共享区读回核对） |

上传用 `fleet_ws.py put`（fleet-ws 路），上传后用
`fleet_ws.py get --fallback-bus`（中转路）逐个读回核对 sha256
一致。仓库 `tests/` 对应测试文件即本目录 `tests/` 四份。
