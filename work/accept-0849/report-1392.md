# #1392 伪测试重写第二十六批：cmdk_825 与 forbidden_overview_1049

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1387 报告队列其后两件（#1267 inventory 口径）：
tests/test_console_cmdk_825.mjs（B 类 12，9084B，
sha256 ec5b3b1acc3641440083e788a80bb17db1169f8fb4cd868b85452042c55991f7）与
tests/test_console_forbidden_overview_1049.mjs（B 类 12，
7555B，sha256 636f6235f5d47eea4fce908a7e2a449d303b7723c4d92bdc5e7b627b005fb3f8）。原件自本地 corpus 镜像取回，
字节与 inventory 一致。被测现行 console 真源本地镜像
526787B sha256 d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf，重写缺省
../console/console.html。原测试未删未改，未改现网、
未部署、密钥不进报告。
队列其后下两件：test_console_review_bulk.mjs（12）、
test_console_review_owner_decision_ui.mjs（12）。

## 逐件伪在哪（实跑见 run.log）
- cmdk_825：绑历史 console-v103/v102 基线、固定
  11 页计数与 diff hunk 检查；原件缺基线 exit 1。
- forbidden_overview_1049：异常区联动与接线精确
  文本查；原件布局缺 console 真源 exit 1。

## 重写（rewritten/，缺省 ../console/console.html）
- test_console_cmdk_825_spec.mjs（6659B，sha256
  a0da99a9c84243ff739dbf800a92a0b854d4169e69861a2767e686b4c1e85c61）6 项：Cmd+K 开关聚焦页签除成员详情加
  三动作、Ctrl+K 与无修饰不打开、过滤空态清空、
  键盘循环回车跳页、动作执行有无模板按钮、Esc
  关闭后不执行。页数由 PAGE_TITLES 推导不写死。
- test_console_forbidden_overview_1049_spec.mjs（4814B，
  sha256 88cdac8cfb345f2da7a1f89629fd41b2538a9a329598962c33c04e13d0d53628）6 项：0 次不计异常、近窗累计分离
  标红最近 JST、24h 恰界/超界/未来、乱序最新与
  异类不计、畸形跳过与未知、actor 转义。

## 实测与变异（run.log，411B，sha256 2284156ca7b96d970f0f92d137609fa737387e04cbc6d434491409516d9f4f0d）
原件两件均 exit 1。重写 6+6=12 全过。变异：无
修饰键 k 也打开 → 1 红；越权窗口 24h 改 1h →
2 红；恢复 12/12 全过。

## 未搬运（明说）
- cmdk 静态样式令牌与 diff 范围检查未搬运，只测
  命令面板行为。
- forbidden 异常区联动与 DOM 接线未搬运，只测
  模型/行文本规格。

## 编码纪律交付前自查
- 新接口鉴权：不适用；只用桩 DOM/桩事件，无真实密钥。
- 异常不崩：无匹配、畸形事件、events 缺失负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1392/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
