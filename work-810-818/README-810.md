# #810 fleet-ws 8378 改绑组网 IP 实施

状态：本地代码与测试已完成；A7A 上 ss 核对与回环 grep 一步未执行（见下文），任务暂未标完成。

## 基线

- 共享区 `fleet-ws-v98.mjs.b64` 取回解码：20261 字节，sha256 `ea2bbc8254f5d5bd84f5ab1d1b732eaed0bdc375367b8609b4229922f408c5f0`，与任务所给一致（即现网 fleet-ws.mjs，含 #774 回收站）。

## 改动清单（与基线 diff 只动 HOST 相关处）

`task-810/fleet-ws.mjs.b64`（解码后内容）：

1. PORT 定义行下方新增一行：
   `const HOST = process.env.FLEET_WS_HOST || "100.126.115.63";`
   （与 #786 同款口径：环境变量优先、缺省组网 IP）
2. 监听行由 `server.listen(PORT, "0.0.0.0", () => console.log("fleet-ws on", PORT, "root", ROOT));`
   改为 `server.listen(PORT, HOST, () => console.log("fleet-ws on", HOST + ":" + PORT, "root", ROOT));`
3. 全文确认：仅一处 `.listen(` 调用；全文无残留 `0.0.0.0`。

## 测试结果

`task-810/test_fleet_ws_host_810.mjs.b64`（解码后内容），用法：`node test_fleet_ws_host_810.mjs [fleet-ws.mjs 路径]`，默认测同目录的 `fleet-ws.mjs`。

- 改后版：8 项全过（1 HOST 常量定义、2 listen 用 HOST、3 无 0.0.0.0 残留、4 仅一处 listen、5 PORT 常量未动、6 运行时 `FLEET_WS_HOST=127.0.0.1` 可在回环连通且日志显示 `HOST:PORT`、7 运行时另一回环地址 127.0.0.2 拒绝连接、8 默认 HOST 下绑定组网 IP 或报 EADDRNOTAVAIL，绝不静默绑 0.0.0.0）。
- 基线对照：同一套测试跑 v98 基线，6 项失败（仅 4、5 通过），符合“基线对照应失败”的要求。
- `node --check`：fleet-ws.mjs 与测试文件均通过。

注：第 7 项最初用本机非回环 IP 作反向对照失败：本机沙箱中连本机外网 IP 会被发夹回环（hairpin）到回环服务，无法区分绑定地址；已改用另一回环地址 127.0.0.2 作反向对照（绑 127.0.0.1 时拒绝，绑 0.0.0.0 时会接受），8 项全过。

## A7A ss 原文与回环 grep 结果

**未执行。** 任务第 ④ 步（经组网代理 SSH 上 A7A 跑 `ss -ltnp` 核对当前 8378 仍为 0.0.0.0:8378，并 grep A7A 上回环调用方）上一轮被系统安全提示拦截，待主人定夺是否继续，本轮暂不擅自执行。此处无 ss 原文、无 grep 结果，不瞒报、不编造。待主人定夺后补做并更新本 README。

## 回滚办法

- 改回监听行即可：把 `server.listen(PORT, HOST, …)` 恢复为 `server.listen(PORT, "0.0.0.0", …)`，删除 `const HOST …` 一行，即回到 v98 基线（sha256 `ea2bbc82…c5f0`）。
- 或直接部署基线文件 `fleet-ws-v98.mjs.b64` 解码后的内容。
- 本次改动不涉及 GhostBus 8377；不部署（总管部署）。

## 交付文件（中转共享区 task-810/，均读回核对 sha256 一致）

- `fleet-ws.mjs.b64`：改后 fleet-ws.mjs 的 base64 文本
- `test_fleet_ws_host_810.mjs.b64`：新测试的 base64 文本
- `README-810.md`：本文件
