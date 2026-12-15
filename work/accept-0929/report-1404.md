# #1404 伪测试重写第二十八批：scan_alerts 与 scrollbar_870

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1397 报告队列其后两件（#1267 inventory 口径）：
tests/test_console_scan_alerts.mjs（C 类 6，8013B，
sha256 8377f2967a30d00c04cd78385b53ad38eddfb4f379778af92106e8f360159375）与
tests/test_console_scrollbar_870.mjs（B 类 6，5470B，
sha256 7857e33a960e6616c26739fb302e2a3fceab5d7fca01cd6a1acfac4bebc288cd）。原件自中转 tests/ 取回，字节与
inventory 一致。被测现行 console 真源本地镜像
526787B sha256 d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf，重写缺省
../console/console.html。原测试未删未改，未改现网、
未部署、密钥不进报告。
队列其后下两件：test_console_search_highlight_850.mjs
（B 类 6）、test_console_silence_get_readonly_788.mjs（C 类 0）。

## 逐件伪在哪（实跑见 run.log）
- scan_alerts：绑 v82 server 基线+716 patch 精确
  计数/fingerprint 前缀出题；原件缺基线 exit 1。
- scrollbar_870：绑 console-v114 基线与全 CSS
  十六进制色白名单精确查；原件缺基线 exit 1。

## 重写（rewritten/，缺省 ../console/console.html）
- test_console_scan_alerts_spec.mjs（4207B，sha256
  5ce4f17b657476af109fa138e5a20b761eb3606f279e26b4a49bd92d01ca78b8）6 项：path 优先、title 解析、旧
  fingerprint 解析剥时刻、非 scan/畸形返回空、
  kind 标签中文/未知转义、历史默认 50 分页。
- test_console_scrollbar_870_spec.mjs（3837B，sha256
  0293ef4a003ff3993cc4c39c187022462f68985897d117a4a24b9353e2c10aa5）6 项：Firefox thin/令牌色、WebKit 细
  尺寸轨道拐角透明、滑块令牌圆角收细、悬停加
  深、只用令牌无十六进制、不预留 gutter 与容器。

## 实测与变异（run.log，368B，sha256 08511c85506bc73b196b8d0bcdde71bc208dda76bb263e073883b7bcbf18c078）
原件两件均 exit 1。重写 6+6=12 全过。变异：
fingerprint 前缀改错 → 1 红；滑块令牌改 --text-2
→ 1 红；恢复 12/12 全过。

## 未搬运（明说）
- scan 服务端 /api/alerts 与审计生成未搬运，只测
  现行 console 告警路径/标签/分页规格。
- scrollbar 基线色表与页面高度口径未搬运，只测
  滚动条令牌规格。

## 编码纪律交付前自查
- 新接口鉴权：不适用；只用桩数据，无真实密钥。
- 异常不崩：畸形告警、未知 kind、非数组历史负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1404/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
