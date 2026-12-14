# #1356 伪测试重写第十九批：heartbeat_timeline_ui 与 usage_freshness

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1267 B 类队列接 #1351 position_ui/auth_809 后下两件：
tests/test_console_heartbeat_timeline_ui.mjs（16，5952B，
sha256 43fadcd3a6f3c6a5b92b1b4bbdf86dd29db0a203d8f00d7b0e10adf5e2a3803d）、
tests/test_console_usage_freshness.mjs（16，15763B，sha256
182d3c113724229a4549cdb5592cd26e27bb923b44170b02f3321d9abb5071da）。
原件自本地 corpus 镜像取回，字节与 audit 一致。被测 v191
526787B sha256
d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf。
原测试未删未改，未改现网、未部署、密钥不进报告。
队列剩余：ws_versions（16）、trash_ui_776（15）等。

## 逐件伪在哪（实跑见 run.log）
- heartbeat_timeline_ui：绑交付件
  console-heartbeat-timeline.html，现行无此文件，失败 exit 1。
- usage_freshness：绑交付件 console-usage-freshness.html
  与 CDP 高度阈值，现行无此文件，失败 exit 1。

## 重写（rewritten/，各 5 项，缺省 ../console/console.html）
- test_console_heartbeat_timeline_ui_spec.mjs（4166B，sha256
  bfab57fea41b4e4290b17b70c8e70a5af167791e0db72778c6fa454cbe9907d0）
  空态；在岗/缺口点区分；缺口段与分钟；多于 5 段截断注明；
  坏时间/坏段跳过、分钟畸形占位。
- test_console_usage_freshness_spec.mjs（3837B，sha256
  5d2f2218c387e4a2afdc4b0121347eeb61923a871100cb29756a1e868ee911f9）
  阈值量级；新鲜/过期/恰 24 小时边界（东京时间）；未知
  负面（非法日期 2-30 等）；徽标三态；自由文本后缀。

## 实测与变异（run.log，418B，sha256
91c9d813331c72635f882ef23315c68b86c2f958b206bde2563caa183ab0f08b）
原件两件均失败 exit 1。重写 5+5 全过。变异：缺口截断
5→7 → 1 红；stale/fresh 互换 → 3 红；恢复 10/10 全过。

## 未搬运（明说）
- heartbeat 整页假 DOM 渲染断言未搬运。
- usage 高度 CDP 阈值、行数不变断言未搬运。

## 编码纪律自查
- 新接口鉴权：不适用；只用桩数据，无真实密钥。
- 异常不崩：坏时间/非法日期/畸形数据负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1356/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
