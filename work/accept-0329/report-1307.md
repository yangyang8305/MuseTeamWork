# #1307 交付文档三件终核对（1661 回填后）

实测时刻：2026-12-15 03:17–03:18 JST。只读核对，未改
docs/delivery、未改现网、未删文件。动手前已读共享区
coding-discipline.md.b64 解码版（11090B，sha256
90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 对象核对

三件自 fleet-ws task-1303/ 原文与中转 task-1303/*.b64
双路取回，解码后字节/sha 与任务所给一致：

- 功能说明书.md 9251B sha256
  7a227171dc3bde06a0be7633ad7517b8cb02e1c2e6199bc840b405b75ddc566b
- 设计手册.md 8725B sha256
  6ba98ca11681ef34a67ac6daf12394924aa30960e5c7401c7a1cd808b92788e9
- 技术文档.md 14945B sha256
  700682b04c6557603b49846dc0a30f6230ffe35ea546064fdfbc1a7c0de2ba03

注：fleet-ws 上 docs/delivery/ 三件均 404 not found，
故「已合入仓库 docs/delivery/」在本机可达共享区无法
复核（仓库侧需总管核）；本报告核对的是上述双路同 sha
的三件本体。

## 一致项（实测）

- 版本：控制台 8380 根路径 200，526787B，sha256
  d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf，
  与三件所写 console v191/526787B/d8960e68… 一致。
- 端口/服务可达：8377 根路径 200（6559B）、8378
  /list?dir=task-1303 200、8380 / 与 /api/state 均 200；
  /api/state now=2026-12-14T18:18:00Z、seq=14744、
  counts total=1307、relayFiles 1792 件/75133566B。
  三端口均在响应，与文档三服务口径一致；但 systemd
  unit 的 active/failed 状态本机无主机 shell，不能
  独立复核，只能转述文档所引总管回填（02:09 三件
  active、02:59 fleet-console/fleet-ws active running）。
- env 变量名：技术文档 18 个代码读取清单与默认值表
  18 行逐名一致；FLEET_WS_PORT、CONSOLE_TERMINAL_ENABLED
  不在清单内与表注一致。现网端口 8380/8378 与回填的
  FLEET_CONSOLE_PORT=8380、FLEET_WS_PORT=8378 行为
  一致；其余 env 实际值本机无接口可查，未独立复核。
- 恢复演练：fleet-ws
  vm-workspace/muse-fleet/restore-drill-results.json
  361B 复取一致：快照 2026-11-30_185949、恢复任务
  220/head_seq 949 与 manifest 一致、抽样 2/2、
  ok=true、run_at 2026-11-30T20:16:08Z
  （=2026-12-01 05:16 JST），与文档一致。
- trash-cleanup failed 现状旁证一致：.trash/cleanup.log
  207B，最后一行仍停在 2026-12-09T21:00:57Z；
  /api/ws/trash 200 共 2359 条（与文档一致），最旧
  2026-12-10T03:02:31Z，本轮实测超 7 天 0 条。
  unit 本身 failed/timer waiting 本机不可查，转述
  #1661，未写成已修复，文档口径正确。
- 时变数字：技术文档 relayFiles 1845/2000（92.25%，
  asof 2026-12-14T16:38Z）为标时刻示例；本轮现查
  1792/2000=89.6%，已回落到 90% 预警线下。属时变
  差异非错误，但引用时须现查，文档已注明（O1）。

## 不一致 / 需订正项

1. CONSOLE_TERMINAL_ENABLED 代码是否读取，三件口径
   自相矛盾：技术文档配置项节写「TERMINAL_ENABLED /
   CONSOLE_TERMINAL_ENABLED 代码不读，不生效
   （#1277 核定）」，同文件表注又写「本轮未核代码
   是否读取，只记主机 env 实际设置」；功能说明书
   终端节亦写「该变量代码是否读取本轮未核」。
   建议统一为后者（未核），或补代码实查证据后再
   写「不读」。本轮只读核对未查部署版代码，此项
   可由 worker 查可达副本、部署版需总管确认。
2. 归档最新件 task-old-20261214 本机不可复核：
   fleet-ws 根目录 768 件中无 task-old* 命中，
   archive-trigger-latest.json 为
   2026-12-15T01:57:20+09:00、decision=
   insufficient-history，与归档件名无直接对应。
   文档已标出处 #1661，属转述，主机侧需总管核。
3. docs/delivery 合入状态共享区不可见（见上），
   需总管在仓库侧核三件 sha 与本报告一致。

除上述外，未发现版本、端口、env 名、恢复演练、
trash 现状与实测相矛盾之处。

## 仍标未回填项（逐条）

需主机侧（总管）：
- 三 unit After/Wants/Requires 与实际启动顺序（D1）。
- GHOSTBUS_DATA 等其余 env 实际值（D1）。
- 备份目录 ~/ghostbus-backups 最新快照（归档件
  不冒充，文档已明说）。
- fleet-trash-cleanup 修复（待批准另派，未执行）。
- 服务端日志查看命令（设计手册运维）、测试复跑
  命令与套件位置（O4）。
- forecast 服务端超时口径（I4）、部署版写路由
  清单对账（32/34 条）、alerts/silence DELETE
  字段以部署版为准、清理禁删名单位置。
- 巡检处置时限待总管定版（O3）。

可由 worker 查实（未在本轮范围）：
- CONSOLE_TERMINAL_ENABLED / FLEET_WS_PORT 在
  可达 server 副本中是否被读取（部署版仍需总管）。
- 时变数字（relayFiles、用量、trash 条数）现查
  刷新，本报告已给本轮值。

## 密钥扫描

三件扫描令牌类赋值模式与私钥头：0 命中。64 位
十六进制命中仅功能说明书/技术文档第 4 行的
console sha256（公开基线校验值，非密钥）。
env 只列变量名与回填的非令牌值，令牌类无值。

## 编码纪律自查

- 只读实测，数字均标时刻与出处；查不到明说
  （unit 状态、env 实际值、归档件、docs/delivery
  合入），不编造、不以端口可达冒充 unit 状态。
- 未改现网、未删文件、密钥不进报告（只报扫描
  位置与结论）。
- 交付：task-1307/report.md 原文（fleet-ws）+
  .b64（中转）双路，读回解码核 sha 一致（见回报）。
