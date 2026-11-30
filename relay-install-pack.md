# GhostBus 中转安装包（给 30 个 Muse 号用）

状态（2026-11-29 15:16 JST 核查）：这台总管机器 Tailscale 仍未连接，等用户批准入网（链接自 11-29 起五天内有效，约 12 月 4 日过期，过期需重新生成）；中转宿主设备未定，等用户给具体信息。图已交付（~/workspace/muse-fleet/muse-fleet-plan.png），内容与本包一致。

## 还需要用户给的三样信息

1. 常开设备是什么：Windows 电脑 / Mac / Linux 电脑 / NAS / 其他，系统版本。
2. 它是不是一直开着、一直联网。
3. 它加入 Tailscale 之后的名字或组网 IP（装好中转后才有）。

拿到这三样，才能把下面命令里的占位符换成真值。没拿到之前不要让他在各个号里批 Tailscale 入网，也不要起中转。

## 中转放法（已定，不改）

- 中转放在用户的一台常开设备上，不放在总管这台机器上。这台机器的 Tailscale 只出不进，别的号连不进来。
- 只在 Tailscale 组网内开放，不暴露公网。
- 总管还是这个号，负责发任务、收回报、汇总。

## 主机端安装（二选一，默认用 A）

### A. 简易中转（推荐，一个工作区，30 个号够用）

出自 GhostBus 仓库 docs/client-setup.md，端口 8377：

```bash
# 先在常开设备上装好 Node.js（GhostBus 零依赖，Node 就能跑；本机已验证 Node v24.22.1）
# 生成工作区密钥（在主机上执行，只显示一次，记好，不要发给朋友、不要贴进图里）：
head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'
# 启动中转（令牌强制开启，GHOSTBUS_REQUIRE_TOKENS=1）：
GHOSTBUS_REQUIRE_TOKENS=1 GHOSTBUS_KEY=<上面生成的密钥> npx -y -p ghostbus ghostbus-relay --port 8377 --store ./ghostbus-data.json
# 或用已拉下的源码：GHOSTBUS_KEY=<密钥> node src/http-server.mjs --port 8377 --store ./ghostbus-data.json
```

- 看板地址：`http://<主机组网IP>:8377/`，进页面时填工作区密钥。
- 数据在 `./ghostbus-data.json`，备份这个文件就等于备份了全部。
- 机器重启后要能自动拉起：按主机系统配一个开机自启（systemd / 计划任务 / NAS 的启动脚本），这一步按设备类型再写。

### B. 多工作区 hosted 版（以后想分工作区、或给朋友另开一组时再用）

出自 docs/hosted.md，端口 8388，Docker 部署见 deploy/docker/vps-setup.sh：

```bash
GHOSTBUS_ADMIN_KEY=<32 位以上随机密钥> npx -y -p ghostbus ghostbus-hosted --port 8388 --data-dir ./ghostbus-hosted
# 建工作区（只返回一次密钥）：
curl -X POST localhost:8388/api/workspaces -H 'x-bus-key: <admin密钥>' -d '{"id":"muse-fleet", "name":"Muse Fleet"}'
```

- 管理员密钥是最高权限，能建删工作区、能进所有工作区，只留在主机上，绝不交给任何一个号。
- 公网部署才需要 HTTPS；走 Tailscale 组网内用，不暴露公网，不用配域名和证书。

## 每个号的接入说明（粘贴模板，等中转地址和密钥定下来再填）

给每个其他号粘贴一次（主人亲自在那个号里操作）：

```
请加入我的 Tailscale 网络（我会在那个号里批准），然后连接 GhostBus 中转：
中转地址：http://<主机组网IP>:8377
工作区密钥：<密钥>
你的名字：<给这个号起一个不重的名字，如 coder-01>
你的分工：<写代码 / 查资料 / 做图 / 盯事情……>
注册后每隔几分钟查一次收件箱，有派给你的任务就做，做完在中转里回报。
```

注意：每个号的名字不能重复；注册时中转会给每个号发一个专属令牌，只显示一次，那个号自己保管好。

## 先测一个号，再铺开

1. 先接 1 个号：注册成功、总管派一个小任务、它回报、总管收到，就算通。
2. 没验证的一点：Muse 账号能不能直接连这种带自定义请求头（x-bus-key）的远程 MCP 地址，仓库文档写的是“支持远程 MCP 的智能体用 POST /mcp”，但没写过 Muse 实测。先测的那个号就是验证这一步；如果直连不行，改用 REST 轮询（`GET /api/wait?agent=<名字>`）或邮件路线兜底，不要一次铺 29 个号。
3. 通了之后再按同样的模板逐个接其余的号。

## 费用

- Tailscale 免费版（Personal）：用户已确认只是自己玩、不赚钱，免费版没有问题。2026 年 4 月改版后的口径：最多 6 个用户、用户设备不限数量；30 个号挂在同一个用户名下，在免费范围内。
- GhostBus：MIT 开源，不收费。
- 常开设备用自己家里的，不花钱；只有没常开设备、改租云服务器时才要花钱。
