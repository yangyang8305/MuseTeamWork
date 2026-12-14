# #1382 伪测试重写第二十四批：alert_level_dual_954 与 deeplink_988

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1380 报告队列其后两件（#1267 inventory 口径）：
tests/test_console_alert_level_dual_954.mjs（B 类 13，
3243B，sha256 0df6ab3bb63162f680df47089f2482730d1bcadef40a0de56390ad1b78b3d7d8）与
tests/test_console_deeplink_988.mjs（B 类 13，5144B，
sha256 d8d5ad5da2db9bc56a02b01a54e1927a27a3ab44edeb52fc5bce3c24259030b4）。原件自本地 corpus 镜像取回，字节与
inventory 一致。被测现行 console 真源本地镜像
526787B sha256 d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf，重写缺省
../console/console.html。原测试未删未改，未改现网、
未部署、密钥不进报告。
队列其后下两件：test_console_inbox_dedup.mjs（13）、
test_fleet_send_baseline_local_path.py（13）。

## 逐件伪在哪（实跑见 run.log）
- alert_level_dual_954：精确文本查覆盖位置与 CSS
  字面（照实现出题）；原件布局下缺 console 真源
  exit 1（ENOENT）。
- deeplink_988：复制按钮/hashchange/404 提示等
  精确文本查与历史布局回落；原件布局下缺
  console.html exit 1（ENOENT）。

## 重写（rewritten/，缺省 ../console/console.html）
- test_console_alert_level_dual_954_spec.mjs（2953B，
  sha256 5b56ea826ca974c3a5381e9087176aa86683c31723740dfc3fac02138791cddb）5 项：严重/注意双编码、未知/空/
  大小写回落注意、文字常显非 title-only、样式
  变量色无散写色值单行对齐。
- test_console_deeplink_988_spec.mjs（4479B，sha256
  730b52cabf643846dce01534efb177e67c168de391e8dccb89f775328835bfd0）7 项：全部页签直达、任务深链往返、无/空
  hash 为 none、坏任务号（含 0/负/小数/前导零）
  回看板、未知页签与损坏格式回总览、复制链接不含
  令牌、hash 同步 replaceState 同值不写无 hist 不抛。

## 实测与变异（run.log，405B，sha256 e04222eb5426c9802452215f705c0c49be4f0b45bc4caa79e91f488b0db1d6b1）
原件两件均 exit 1。重写 5+7=12 全过。变异：未知
等级改判严重 → 1 红；任务号正则放行 0 → 1 红；
恢复 12/12 全过。

## 未搬运（明说）
- alert 的横幅/摘要/告警表/用量突增覆盖位置清单
  未搬运，只测 alertLevelHtml 行为与样式语义。
- deeplink 的 DOM 接线（复制按钮、hashchange、
  404 可见提示）未搬运，只测深链逻辑块行为。

## 编码纪律自查
- 新接口鉴权：不适用；只用桩数据，无真实密钥
  （令牌仅为测试桩字符串 SECRET）。
- 异常不崩：未知等级、损坏 hash、无 hist 负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1382/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
