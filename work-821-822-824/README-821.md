# 任务 #821：GhostBus 8377 改绑组网 IP 实施

## 1. 交付文件（中转共享区 task-821/）

| 文件 | 字节数 | sha256 |
| --- | --- | --- |
| `http-server.mjs`（改后服务端，可直接部署） | 4039 | `b9e0787450f5e5f2acb55a21c72e4dad2c76b840a2df962cf30be6edbdf3dda3` |
| `http-server.mjs.b64`（同上，base64） | 5388 | `48de46ee81f2945b8e98197aa35a0e68680a1a52dd8cbe6c5545cfae903e0137` |
| `http-server-orig.mjs.b64`（现行版基线副本，供测试对照与回滚） | 5052 | `774c18ce7aef097e33f7a4c1f5639ff1b358ebe2392ca42b37de1e0ac8a4a662` |
| `tests/test_ghostbus_host_821.mjs`（新测试，9 项） | 8798 | `7e2ee1e413827054507063472ec062ae9a0c16c51aa0407aef1cfc52a7201360` |
| `tests/fixtures/core.mjs`（A7A 原文件逐字节副本，仅供测试跑真服务端） | 88255 | `f54cd9281a9320f163def86092c6539802bae24a2bc291e2228f84b6057ce062` |
| `tests/fixtures/handler.mjs`（同上） | 29280 | `bf30729cf63c3d592f2dd5247c8c1ea9cd42b564412af4e62394abc588dd531b` |
| `tests/fixtures/tools.mjs`（同上） | 31005 | `04e3f6661d074dc9368d9e46dde468c9c096f1455f5de125c01db7f213812035` |
| `tests/fixtures/board.html`（同上） | 6559 | `38d0e125cae96d43d4d281d47b93a871873f33d737452ced2a5708c5404fa731` |
| `README-821.md`（本文件） | — | — |

源文件在 A7A 上的绝对路径：`/home/radxa/ghostbus/src/http-server.mjs`（3789 字节，sha256 `abcb4db6168729164b6aaecd0371864e1de0da1ce4345cd9ad18ba2d3572cf6c`，与 `http-server-orig.mjs.b64` 解码一致）。
`http-server.mjs` 与 `http-server.mjs.b64` 内容一致。

**不部署、不重启现网 ghostbus**（8377 是中转本身，部署由总管做）。

## 2. 定位结果（A7A 实测）

- **当前监听**：`ss -tlnp` 显示 `*:8377`，进程为 `node`（pid 512178），命令行 `/usr/bin/node src/http-server.mjs --port 8377 --store /home/radxa/ghostbus/ghostbus-data.json`，即 systemd 服务 `ghostbus`（`User=radxa`，`WorkingDirectory=/home/radxa/ghostbus`，`ExecStart` 同上；`GHOSTBUS_REQUIRE_TOKENS=1`）。
- **监听代码**：`/home/radxa/ghostbus/src/http-server.mjs` 第 43 行 `server.listen(port, () => {...})`——不带 host 参数，Node 默认绑所有网卡。文件内注释自己写明了这一点（“Node's listen() with no host binds ALL network interfaces”）。代码里没有任何 `0.0.0.0` 字面量，通配来自缺省 host，不是显式写死的。
- **回环调用方**：`grep 127.0.0.1:8377` 全 A7A `/home/radxa/ghostbus/`（含 sidecars）**零命中**。全部 8377 调用方都走组网 IP：sidecars 的 `BUS_URL` 缺省均为 `http://100.126.115.63:8377/mcp`，舰队成员同样经组网 IP 连接。改绑组网 IP 不影响现有调用方。
- **不在本次改动内**：`hosted-server.mjs`（分片/hosted 模式入口，非 8377 服务，也有无 host 的 listen 调用）与 stdio 的 `mcp-server.mjs`（无监听）均未动；只改 8377 中转本身。
- **SSH 说明**：任务书称“公钥已授权”，但本机 `~/.ssh/id_ed25519` 在 A7A 上实测 `Permission denied (publickey,password)`（与 #492 轮记录一致）；实际走通的是舰队已有脚本 `a7a-put.sh` 的口令路由（组网代理 CONNECT＋SSH_ASKPASS）。定位与取文件均经该路由完成；若总管侧有已授权密钥的环境，可直接用公钥复核。

## 3. 改动清单（只动监听相关处）

与基线 `diff -u` 共 3 处 hunk：

1. **Header Env 文档**：增加 `GHOSTBUS_HOST — bind address, default 100.126.115.63 (Tailscale IP).`
2. **新增 host 常量**（`port` 常量之后，仿 #786/#810 的环境变量口径）：
   `const HOST = process.env.GHOSTBUS_HOST || '100.126.115.63';`
3. **监听调用**：`server.listen(port, () => {` → `server.listen(port, HOST, () => {`；启动日志的 URL 由写死的 `http://127.0.0.1:${port}` 改为 `http://${HOST}:${port}`（原来印的是本地 URL，不是实际绑定地址）；监听注释与两处 WARNING 中“listens on all network interfaces”的表述改为与 HOST 一致（“listens on ${HOST}”），密钥/令牌告警本身未动。

未改动：端口（8377）、store、认证（GHOSTBUS_KEY / REQUIRE_TOKENS）、超时、业务处理、其它文件。

## 4. 新测试（tests/test_ghostbus_host_821.mjs，9 项）

复跑方法：在 task-821/ 目录下执行 `node tests/test_ghostbus_host_821.mjs`。
真服务端在临时运行目录启动（随机端口、`--store :memory:`、不设 GHOSTBUS_KEY），用 `/health` 与 `ss -tln` 核对实际绑定地址；不碰现网 ghostbus、不重启任何服务。

| 编号 | 场景 | 预期（修复版） |
| --- | --- | --- |
| T1 | `GHOSTBUS_HOST=127.0.0.1` | `/health` 通、启动日志印该 host |
| T2 | 同上 | `ss` 只见 `127.0.0.1:端口`，不见通配 |
| T3 | `GHOSTBUS_HOST=0.0.0.0` | 显式通配仍可用（opt-in），`/health` 通、`ss` 见通配 |
| T4 | 缺省 host | 本机无组网 IP 时以 `EADDRNOTAVAIL` 指明 `100.126.115.63` 退出；在组网 IP 本机则起在 `100.126.115.63`、不用通配 |
| T5 | 源码静态检查 | 读 `GHOSTBUS_HOST`、listen 带 host、旧无 host 调用已消失 |
| T6 | 源码静态检查 | `0.0.0.0` 字面量不再出现 |
| B1 | `GHOSTBUS_HOST=127.0.0.1` 在现行版上 | 缺陷复现：环境变量被忽略、仍绑通配 |
| B2 | 缺省在现行版上 | 缺陷复现：仍绑通配（即现网 `*:8377`） |
| B3 | 现行版源码 | 缺陷复现：仍是 `server.listen(port, () =>` |

## 5. 测试结果

- 本地复跑两次：**9 通过、0 失败**（两次运行结果一致）。
- `node --check http-server.mjs` 通过。
- 与基线 `diff` 只动监听相关处（见 §3，共 3 处 hunk）。
- 验收对照：① diff 范围符合；② 新测试独立复跑全过、现行版对照 3 项复现旧行为（B1–B3）；③ `node --check` 通过。

## 6. 部署与回滚（总管操作，本次未做）

- **部署**：把 `http-server.mjs` 放到 A7A `/home/radxa/ghostbus/src/http-server.mjs`（覆盖前先备份现行版），再 `systemctl restart ghostbus`。无需改 systemd 单元（`GHOSTBUS_HOST` 缺省即组网 IP；如需其它绑定地址，在单元或 EnvironmentFile 里加 `GHOSTBUS_HOST=<地址>` 后重启）。
- **部署后核对**：`ss -tlnp | grep 8377` 应显示 `100.126.115.63:8377`，不再是 `*:8377`；`curl http://100.126.115.63:8377/health` 应回 `{"ok":true,...}`。
- **回滚**：把交付的 `http-server-orig.mjs.b64` 解码后覆盖回 `/home/radxa/ghostbus/src/http-server.mjs`（或恢复部署前备份的文件），再 `systemctl restart ghostbus`；重启后 `ss` 应恢复 `*:8377`。回滚不涉及任何数据文件（store 与 journal 未动）。
- **已知边界**：`GHOSTBUS_HOST` 显式设为 `0.0.0.0` 时仍会绑所有网卡（T3 证实，属操作者主动选择）；缺省值不是 `0.0.0.0`，改绑只约束缺省行为。`hosted-server.mjs` 的监听未动，如未来要收分片模式需另立任务。
