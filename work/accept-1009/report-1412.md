# #1412 伪测试重写第三十批：soul 与 spacing_scale_761

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1409 报告队列其后两件（#1267 inventory 口径）：
tests/test_console_soul.mjs（B+C 类 5，14920B，
sha256 9e4fa9124138fb077c1de84d14a05d4e4a228bc10535ca249143321470e7d64f；中转只有 .b64，解码字节与 inventory
14920 一致）与 tests/test_console_spacing_scale_761.mjs
（C 类 2，18817B，sha256 9b916ee8730d23a2f451a7c8c578a11e6ca4a4269a4b4e83de4d1a9a7ce345cf，与 inventory
18817 一致）。被测现行 console 真源 console-v191 解码
526787B sha256 d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf，重写缺省
../console/console.html。原测试未删未改，未改现网、
未部署、密钥不进报告。
队列其后下两件：test_console_state_delta.mjs（C 类 0）、
test_console_state_relayfiles.mjs（C 类 1）。

## 逐件伪在哪（实跑见 run.log）
- soul：绑已不存在的 server-soul.mjs 服务端布局与
  精确错误串/审计计数；原件缺服务端文件 exit 1。
- spacing_scale_761：绑 task-761 布局与 console-v89
  基线 diff/精确计数；原件缺布局 exit 2。

## 重写（rewritten/，缺省 ../console/console.html）
- test_console_soul_spec.mjs（5564B，sha256
  3777482fbab3d621f7d1bea1dcdde3ba0113005928b39486ef7ab5d1f3e79ede）6 项：状态三态与未知、编辑区渲染转义、
  无下发/非字符串全文、接口不可用禁用与消息消费
  一次、保存 payload 与刷新、失败提示与下发 payload。
- test_console_spacing_scale_761_spec.mjs（4244B，sha256
  30ff818ea2d25086aaa3378e336f93efc6646578041ffab68620e1a176457497）6 项：24/16/12/8 四档角色、核心布局基础
  规则全在刻度、四档不塌档、非刻度负面判定。

## 实测与变异（run.log，353B，sha256 928798b4deb3b0b3b72dd92bcfd51204027d541c299e2f315eb012bae465ba1a）
原件 soul exit 1、spacing exit 2。重写 6+6=12 全过。
变异：SOUL 已生效文案改坏 → 1 红；.content 24→20
→ 2 红；恢复 12/12 全过。

## 未搬运（明说）
- soul 服务端落盘/审计/409/回执语义未搬运，只测
  前端状态/渲染/保存/下发规格。
- spacing 全站刻度合规、基线 diff、渲染高度未搬运：
  现行版后续主题/响应式覆盖已偏离刻度（如 .content
  20/28、.task-card 12/14），只核核心基础规则角色。

## 编码纪律交付前自查
- 新接口鉴权：不适用；只用桩 fetch/DOM，无真实密钥。
- 异常不崩：接口不可用、未知状态、非字符串全文、
  保存失败负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1412/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
