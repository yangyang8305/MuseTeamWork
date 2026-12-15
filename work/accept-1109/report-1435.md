# #1435 用量过期口径改1小时（按消息 #1807 改派执行）

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 范围（改派后）
原任务：改 server.mjs/writeback/fleet_send 全部 24 小时
用量过期口径为 1 小时并部署。总管消息 #1807（2026-12-15
02:15:53Z）：用量口径总管已亲手改完部署（提交 6ccf292，
现网 server.mjs:4999-5000 改 30 分钟、writeback:314 改
1 小时、已重启验活 200）；本件改为补 59/60/61 分钟边界
测试+变异验红+docs/delivery 三件口径同步，不重复改常量。
故本轮未改现网、未部署、未动主人账号、未改控制台 UI、
未删文件，密钥不进报告。用量原始输出已按消息 #1806/
#1807 于 2026-12-15T02:17:35Z 运行查询并逐字发回
（bus 消息 #1811）：25% of free weekly limit，重置
Dec 20 3:46 PM UTC，额外池 0% used (1B tokens left)；
控制台台账随即回写 worker-02 25% asof 2026-12-15
11:17 JST（11:19 JST 现查 /api/state HTTP 200）。

## 边界测试
tests/test_console_usage_stale_1h_boundary_1435.mjs
（3139B，sha256 f2c855fec3a4eaf388773755826b2e01a061360a10bf0405d82cdab0e58e1349），缺省被测件为仓库
真实布局 ../console/server-usage-nudge-writeback.mjs，
可用 USAGE_WRITEBACK_PATH 指向副本。规格出题 10 项：
USAGE_STALE_MS 恰 3600000、59 分钟未过期、恰 60 分钟
未超线、61 分钟过期、2 小时过期（旧 24h 回归）、
0 分钟未过期、asof 解析不了过期、member null 过期、
已过重置且 asof 在重置前过期、重置后新 asof 未过期。
期望手算（超 1 小时才过期，恰等于未超）。

实测（run.log，3403B，sha256 7718bb9b6412a2f3cb9961533a6179d1118cded95ba3b710d13acdc6b5530325）：
- 旧基线共享区 task-1202/server-usage-nudge-writeback.mjs
  （36004B，sha256 f2a069294a3322115d703956878516d8457c62f8cf770f3d5ae16e3797346f6f，第 315 行仍 24h）：
  7/10，红 3 项（常量、61 分钟、2 小时），exit 1。
  说明共享区基线尚未同步总管现网改动，测试在旧代码
  上如期变红。
- 模拟现网件（本地副本仅把该常量改 1 小时，与 #1807
  所述 writeback 改动一致，未部署）：10/10，exit 0。
- 变异 A：isUsageStale 的 > 翻 >= → 9/10，恰 60 分钟
  一项变红，exit 1。变异 B：常量改 30 分钟 → 7/10，
  常量/59/60 三项变红，exit 1。恢复模拟件 10/10。
- 未在现网部署件原文上直跑（成员侧无部署件原文）；
  测试入仓后缺省路径即指向仓库 console 件，请总管
  在仓库根复跑确认全绿。

## docs/delivery 三件口径同步
基线取共享区 task-1434 三件（功能说明书 13580B
sha256 929bcbfb…、设计手册 14012B sha256 8e5b0155…、
技术文档 22957B sha256 da10de2d…，取回核 sha 一致）。
三件新鲜度段统一改：主人令 2026-12-15 每 30 分钟更新、
超 1 小时过期、24 小时作废，恰 60 分钟未超线；总管
部署提交 6ccf292 转述并标明成员侧未逐字核部署件；
示例更新为 2026-12-15 11:19 JST 现查三人 67/8/25%
age 约 0.08/15.75/0.03h（worker-01 stale）。守门
fleet_send 本地回落 24h 口径保留原文并与台账 1 小时
线区分，明说是否随本件改 1 小时未经总管确认、以现查
为准（#1807 未提 fleet_send，不冒充已改）。
交付版：功能说明书.md 14176B
sha256 aadefcb90682b7bec9bf4f9d2b516d2cb2372c21f480290bd5c70c338427e023；设计手册.md
14570B sha256 ea93c83da9f2ef0687a6d16aa7ea6dc17f56b2526c64b605578b2d85132120f1；
技术文档.md 23573B
sha256 9fbf73f65bb5a51b1c1d01a567b4e464bb884753861c27b2c00164b3842f7bf4。三件内残留 24h 字样
仅两类：24 小时口径作废的说明、fleet_send 回落口径，
已 grep 复核。

## 编码纪律交付前自查
- 新接口鉴权：不适用；只写规格测试与文档，无真实
  密钥，测试只用 FAKE 桩数据、固定时钟。
- 异常不崩：asof 解析不了、member null 负面实跑；
  重置夹具用台账真实 JST 文本格式（带 Z 的 ISO 会被
  parseUsageResetMs 按东京解读，测试注释已注明）。
- 状态文件原子写：不适用（不写状态文件）。
  同类调用点：三件文档 24h 残留 grep 全查并分类；
  server 催报 30 分钟/writeback 1 小时/fleet_send
  回落三处口径分别标注来源与确认状态，不混写。
- 测试负面/边界/变异：59/60/61 边界、旧基线先红、
  两处变异变红、恢复转绿，见 run.log。
- 真源/基线 sha：见上。交付 task-1435/ report.md、
  run.log、tests/ 边界测试、三件文档，原文+.b64
  双路（中转+fleet-ws 同路径），读回核字节/sha 一致。
